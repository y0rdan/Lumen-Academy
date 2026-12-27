import { describe, expect, it, vi } from 'vitest'
import { handleApi } from './handler'
import { applyStripeEvent, hadPriorTrialOrSubscription, TRIAL_PERIOD_DAYS } from './billing'
import { MemoryStore, userIsPro, type UserRecord } from './store'

function cookiePair(response: Response): string {
  const raw = response.headers.get('set-cookie') ?? ''
  return raw.split(';')[0] ?? ''
}

async function stripeHeader(secret: string, body: string, timestamp: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${body}`))
  const hex = [...new Uint8Array(mac)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `t=${timestamp},v1=${hex}`
}

function user(patch: Partial<UserRecord> = {}): UserRecord {
  return {
    id: 'usr_1',
    email: 'ada@example.com',
    passwordHash: 'hash',
    passwordSalt: 'salt',
    passwordIterations: 100_000,
    plan: 'free',
    planStatus: 'none',
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    currentPeriodEnd: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...patch,
  }
}

function stripeMock(options: {
  priceType?: 'recurring' | 'one_time'
  subscriptions?: unknown[]
  emailCustomers?: unknown[]
  emailSubscriptions?: unknown[]
  checkoutBody?: { value: string }
}) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const href = String(input)
    if (href.endsWith('/v1/customers') && init?.method === 'POST') {
      return new Response(JSON.stringify({ id: 'cus_new' }), { status: 200 })
    }
    if (href.includes('/v1/prices/')) {
      return new Response(JSON.stringify({ id: 'price_monthly', type: options.priceType ?? 'recurring' }), { status: 200 })
    }
    if (href.includes('/v1/customers?')) {
      return new Response(JSON.stringify({ data: options.emailCustomers ?? [] }), { status: 200 })
    }
    if (href.includes('/v1/subscriptions')) {
      const forEmailCustomer = href.includes('cus_old')
      return new Response(JSON.stringify({ data: forEmailCustomer ? (options.emailSubscriptions ?? []) : (options.subscriptions ?? []) }), {
        status: 200,
      })
    }
    if (options.checkoutBody) options.checkoutBody.value = String(init?.body ?? '')
    return new Response(JSON.stringify({ url: 'https://checkout.stripe.com/trial' }), { status: 200 })
  })
}

async function signup(store: MemoryStore, now: number) {
  return handleApi(
    new Request('http://lumen-academy.test/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email: 'ada@example.com', password: 'lumen-academy-pass-1' }),
    }),
    {},
    { store, now: () => now },
  )
}

describe('pro free trial', () => {
  it('starts a 7-day trial on a first recurring checkout and requires a payment method', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const created = await signup(store, now)
    const checkoutBody = { value: '' }
    const response = await handleApi(
      new Request('http://lumen-academy.test/api/billing/checkout', {
        method: 'POST',
        headers: { cookie: cookiePair(created) },
        body: JSON.stringify({ priceId: 'monthly' }),
      }),
      { STRIPE_SECRET_KEY: 'sk_test_placeholder', STRIPE_PRICE_ID_PRO_MONTHLY: 'price_monthly' },
      { store, fetchImpl: stripeMock({ checkoutBody }), now: () => now },
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ ok: true, trial: true, charged: false })
    expect(checkoutBody.value).toContain(`subscription_data%5Btrial_period_days%5D=${TRIAL_PERIOD_DAYS}`)
    expect(checkoutBody.value).toContain('payment_method_collection=always')
    expect(checkoutBody.value).toContain('mode=subscription')
  })

  it('skips the trial when the account already had a subscription', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const created = await signup(store, now)
    const me = (await created.json()) as { user: { id: string } }
    await store.updateUser(me.user.id, {
      stripeCustomerId: 'cus_existing',
      stripeSubscriptionId: 'sub_old',
      planStatus: 'canceled',
    })
    const checkoutBody = { value: '' }
    const response = await handleApi(
      new Request('http://lumen-academy.test/api/billing/checkout', {
        method: 'POST',
        headers: { cookie: cookiePair(created) },
        body: JSON.stringify({ priceId: 'monthly' }),
      }),
      { STRIPE_SECRET_KEY: 'sk_test_placeholder', STRIPE_PRICE_ID_PRO_MONTHLY: 'price_monthly' },
      { store, fetchImpl: stripeMock({ checkoutBody, subscriptions: [{ id: 'sub_old' }] }), now: () => now },
    )
    expect(await response.json()).toMatchObject({ ok: true, trial: false })
    expect(checkoutBody.value).not.toContain('trial_period_days')
  })

  it('skips the trial when Stripe already has a subscription for that email', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const created = await signup(store, now)
    const checkoutBody = { value: '' }
    const response = await handleApi(
      new Request('http://lumen-academy.test/api/billing/checkout', {
        method: 'POST',
        headers: { cookie: cookiePair(created) },
        body: JSON.stringify({ priceId: 'annual' }),
      }),
      { STRIPE_SECRET_KEY: 'sk_test_placeholder', STRIPE_PRICE_ID_PRO_ANNUAL: 'price_annual' },
      {
        store,
        fetchImpl: stripeMock({
          checkoutBody,
          emailCustomers: [{ id: 'cus_old' }],
          emailSubscriptions: [{ id: 'sub_prior', status: 'canceled' }],
        }),
        now: () => now,
      },
    )
    expect(await response.json()).toMatchObject({ ok: true, trial: false })
    expect(checkoutBody.value).not.toContain('trial_period_days')
  })

  it('leaves a one-time price without a trial', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const created = await signup(store, now)
    const checkoutBody = { value: '' }
    const response = await handleApi(
      new Request('http://lumen-academy.test/api/billing/checkout', {
        method: 'POST',
        headers: { cookie: cookiePair(created) },
        body: JSON.stringify({ priceId: 'semester' }),
      }),
      {
        STRIPE_SECRET_KEY: 'sk_test_placeholder',
        STRIPE_PRICE_ID_PRO_SEMESTER: 'price_semester',
      },
      { store, fetchImpl: stripeMock({ checkoutBody, priceType: 'one_time' }), now: () => now },
    )
    expect(await response.json()).toMatchObject({ ok: true, trial: false })
    expect(checkoutBody.value).not.toContain('trial_period_days')
    expect(checkoutBody.value).toContain('mode=subscription')
  })

  it('grants Pro while Stripe reports trialing and follows existing rules after conversion or cancel', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    await store.createUser(user())
    await applyStripeEvent(
      store,
      {
        id: 'evt_trial',
        type: 'checkout.session.completed',
        data: {
          object: {
            client_reference_id: 'usr_1',
            customer: 'cus_1',
            subscription: 'sub_1',
            payment_status: 'no_payment_required',
          },
        },
      },
      now,
    )
    const trialing = await store.findUserById('usr_1')
    expect(trialing).toMatchObject({ plan: 'pro', planStatus: 'trialing' })
    expect(trialing && userIsPro(trialing)).toBe(true)
    expect(trialing && hadPriorTrialOrSubscription(trialing)).toBe(true)

    await applyStripeEvent(
      store,
      {
        id: 'evt_active',
        type: 'customer.subscription.updated',
        data: { object: { id: 'sub_1', customer: 'cus_1', status: 'active', current_period_end: 1_700_600_000, metadata: { user_id: 'usr_1' } } },
      },
      now,
    )
    expect(await store.findUserById('usr_1')).toMatchObject({ plan: 'pro', planStatus: 'active' })

    await applyStripeEvent(
      store,
      {
        id: 'evt_past_due',
        type: 'customer.subscription.updated',
        data: { object: { id: 'sub_1', customer: 'cus_1', status: 'past_due', metadata: { user_id: 'usr_1' } } },
      },
      now,
    )
    expect(await store.findUserById('usr_1')).toMatchObject({ plan: 'pro', planStatus: 'past_due' })

    await applyStripeEvent(
      store,
      {
        id: 'evt_unpaid',
        type: 'customer.subscription.updated',
        data: { object: { id: 'sub_1', customer: 'cus_1', status: 'unpaid', metadata: { user_id: 'usr_1' } } },
      },
      now,
    )
    const unpaid = await store.findUserById('usr_1')
    expect(unpaid).toMatchObject({ plan: 'free', planStatus: 'unpaid' })
    expect(unpaid && userIsPro(unpaid)).toBe(false)

    await applyStripeEvent(
      store,
      {
        id: 'evt_cancel',
        type: 'customer.subscription.deleted',
        data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled', metadata: { user_id: 'usr_1' } } },
      },
      now,
    )
    expect(await store.findUserById('usr_1')).toMatchObject({ plan: 'free', planStatus: 'canceled' })
  })

  it('exposes trial eligibility and trialing access on the session user', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const created = await signup(store, now)
    const cookie = cookiePair(created)
    const before = await handleApi(new Request('http://lumen-academy.test/api/auth/me', { headers: { cookie } }), {}, { store, now: () => now })
    expect(await before.json()).toMatchObject({ user: { plan: 'free', trialEligible: true } })

    const me = (await created.json()) as { user: { id: string } }
    const payload = JSON.stringify({
      id: 'evt_trial_session',
      type: 'customer.subscription.created',
      data: {
        object: {
          id: 'sub_trial',
          customer: 'cus_trial',
          status: 'trialing',
          trial_end: 1_700_604_800,
          current_period_end: 1_700_604_800,
          metadata: { user_id: me.user.id },
        },
      },
    })
    const header = await stripeHeader('whsec_liveish', payload, now / 1000)
    const webhook = await handleApi(
      new Request('http://lumen-academy.test/api/billing/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': header },
        body: payload,
      }),
      { STRIPE_WEBHOOK_SECRET: 'whsec_liveish' },
      { store, now: () => now },
    )
    expect(await webhook.json()).toMatchObject({ ok: true, duplicate: false })
    const after = await handleApi(new Request('http://lumen-academy.test/api/auth/me', { headers: { cookie } }), {}, { store, now: () => now })
    expect(await after.json()).toMatchObject({
      user: { plan: 'pro', planStatus: 'trialing', trialEligible: false, currentPeriodEnd: '2023-11-21T22:13:20.000Z' },
    })
  })
})
