import type { PriceId } from '../lib/pricing'
import { isPriceId } from '../lib/pricing'
import type { ApiEnv } from './guards'
import { json } from './http'
import { readUser } from './session'
import type { AppStore, UserRecord } from './store'
import { userIsPro } from './store'

const BILLING_MESSAGE = 'Billing is not configured'

export function billingConfigured(env: ApiEnv): boolean {
  return Boolean(
    env.STRIPE_SECRET_KEY?.trim() &&
      (env.STRIPE_PRICE_ID_PRO_MONTHLY?.trim() || env.STRIPE_PRICE_ID_PRO_ANNUAL?.trim() || env.STRIPE_PRICE_ID_PRO_SEMESTER?.trim()),
  )
}

export function priceEnv(env: ApiEnv, priceId: PriceId): string | null {
  if (priceId === 'monthly') return env.STRIPE_PRICE_ID_PRO_MONTHLY?.trim() || null
  if (priceId === 'annual') return env.STRIPE_PRICE_ID_PRO_ANNUAL?.trim() || null
  return env.STRIPE_PRICE_ID_PRO_SEMESTER?.trim() || null
}

function disabled(): Response {
  return json({ ok: false, error: 'billing_disabled', message: BILLING_MESSAGE, charged: false }, 503)
}

async function stripeForm(
  env: ApiEnv,
  fetchImpl: typeof fetch,
  path: string,
  fields: Record<string, string>,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const response = await fetchImpl(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(fields).toString(),
  })
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
  return { ok: response.ok, status: response.status, data }
}

async function ensureCustomer(
  env: ApiEnv,
  fetchImpl: typeof fetch,
  store: AppStore,
  user: UserRecord,
  now: number,
): Promise<string | null> {
  if (user.stripeCustomerId) return user.stripeCustomerId
  const created = await stripeForm(env, fetchImpl, 'customers', {
    email: user.email,
    'metadata[user_id]': user.id,
  })
  const id = typeof created.data.id === 'string' ? created.data.id : ''
  if (!created.ok || !id.startsWith('cus_')) return null
  await store.updateUser(user.id, { stripeCustomerId: id, updatedAt: new Date(now).toISOString() })
  return id
}

export async function handleBillingRoutes(
  request: Request,
  env: ApiEnv,
  store: AppStore,
  pathname: string,
  deps: { fetchImpl: typeof fetch; now: number },
): Promise<Response | null> {
  if (pathname === '/api/billing/checkout' && request.method === 'POST') {
    if (!env.STRIPE_SECRET_KEY?.trim()) return disabled()
    const user = await readUser(request, env, store, deps.now)
    if (!user) return json({ ok: false, error: 'unauthorized', charged: false }, 401)
    let priceId: PriceId = 'monthly'
    try {
      const body = (await request.json()) as { priceId?: unknown }
      if (isPriceId(body?.priceId)) priceId = body.priceId
    } catch {
      priceId = 'monthly'
    }
    const price = priceEnv(env, priceId)
    if (!price) {
      return json(
        { ok: false, error: priceId === 'semester' && billingConfigured(env) ? 'price_unavailable' : 'billing_disabled', message: BILLING_MESSAGE, charged: false },
        503,
      )
    }
    const customer = await ensureCustomer(env, deps.fetchImpl, store, user, deps.now)
    if (!customer) return json({ ok: false, error: 'stripe_error', charged: false }, 502)
    const origin = new URL(request.url).origin
    const session = await stripeForm(env, deps.fetchImpl, 'checkout/sessions', {
      mode: 'subscription',
      customer,
      client_reference_id: user.id,
      'metadata[user_id]': user.id,
      'line_items[0][price]': price,
      'line_items[0][quantity]': '1',
      allow_promotion_codes: 'true',
      success_url: `${origin}/?checkout=success`,
      cancel_url: `${origin}/?checkout=cancel`,
      'subscription_data[metadata][user_id]': user.id,
    })
    const url = typeof session.data.url === 'string' ? session.data.url : ''
    if (!session.ok || !url) return json({ ok: false, error: 'stripe_error', charged: false }, 502)
    return json({ ok: true, url, charged: false, priceId })
  }

  if (pathname === '/api/billing/portal' && request.method === 'POST') {
    if (!env.STRIPE_SECRET_KEY?.trim() || !billingConfigured(env)) return disabled()
    const user = await readUser(request, env, store, deps.now)
    if (!user) return json({ ok: false, error: 'unauthorized', charged: false }, 401)
    if (!user.stripeCustomerId) return json({ ok: false, error: 'billing_disabled', message: BILLING_MESSAGE, charged: false }, 409)
    const origin = new URL(request.url).origin
    const session = await stripeForm(env, deps.fetchImpl, 'billing_portal/sessions', {
      customer: user.stripeCustomerId,
      return_url: `${origin}/`,
    })
    const url = typeof session.data.url === 'string' ? session.data.url : ''
    if (!session.ok || !url) return json({ ok: false, error: 'stripe_error', charged: false }, 502)
    return json({ ok: true, url, charged: false })
  }

  if (pathname === '/api/billing/webhook' && request.method === 'POST') {
    return null
  }

  return null
}

type StripeObject = Record<string, unknown>

function asObject(value: unknown): StripeObject | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as StripeObject
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export async function applyStripeEvent(store: AppStore, event: { id: string; type: string; data?: { object?: unknown } }, now: number): Promise<void> {
  const object = asObject(event.data?.object)
  if (!object) return
  const updatedAt = new Date(now).toISOString()
  if (event.type === 'checkout.session.completed') {
    const userId = text(object.client_reference_id) || text(asObject(object.metadata)?.user_id)
    const customer = text(object.customer)
    const subscription = text(object.subscription)
    if (!userId) return
    const user = await store.findUserById(userId)
    if (!user) return
    await store.updateUser(user.id, {
      stripeCustomerId: customer || user.stripeCustomerId,
      stripeSubscriptionId: subscription || user.stripeSubscriptionId,
      plan: 'pro',
      planStatus: 'active',
      updatedAt,
    })
    return
  }
  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.created' || event.type === 'customer.subscription.deleted') {
    const customer = text(object.customer)
    const userId = text(asObject(object.metadata)?.user_id)
    const user = (userId ? await store.findUserById(userId) : null) ?? (customer ? await store.findUserByStripeCustomer(customer) : null)
    if (!user) return
    const status = event.type === 'customer.subscription.deleted' ? 'canceled' : text(object.status) || 'canceled'
    const pro = status === 'active' || status === 'trialing' || status === 'past_due'
    const periodEnd = typeof object.current_period_end === 'number' ? new Date(object.current_period_end * 1000).toISOString() : user.currentPeriodEnd
    await store.updateUser(user.id, {
      stripeCustomerId: customer || user.stripeCustomerId,
      stripeSubscriptionId: text(object.id) || user.stripeSubscriptionId,
      plan: pro ? 'pro' : 'free',
      planStatus: status,
      currentPeriodEnd: periodEnd,
      updatedAt,
    })
  }
}

export function proFromUser(user: UserRecord | null): 'free' | 'pro' {
  return user && userIsPro(user) ? 'pro' : 'free'
}
