import type { PriceId } from '../lib/pricing'
import { isPriceId } from '../lib/pricing'
import type { ApiEnv } from './guards'
import { json } from './http'
import { readUser } from './session'
import type { AppStore, UserRecord } from './store'
import { userIsPro } from './store'

const BILLING_MESSAGE = 'Billing is not configured'
export const TRIAL_PERIOD_DAYS = 7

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

export function hadPriorTrialOrSubscription(user: UserRecord): boolean {
  if (user.stripeSubscriptionId) return true
  if (user.plan === 'pro') return true
  return Boolean(user.planStatus && user.planStatus !== 'none')
}

export function trialEligibleFromUser(user: UserRecord): boolean {
  return !hadPriorTrialOrSubscription(user)
}

function disabled(): Response {
  return json({ ok: false, error: 'billing_disabled', message: BILLING_MESSAGE, charged: false }, 503)
}

async function stripeRequest(
  env: ApiEnv,
  fetchImpl: typeof fetch,
  method: 'GET' | 'POST',
  path: string,
  fields?: Record<string, string>,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const response = await fetchImpl(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      ...(method === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: method === 'POST' && fields ? new URLSearchParams(fields).toString() : undefined,
  })
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
  return { ok: response.ok, status: response.status, data }
}

async function stripeForm(
  env: ApiEnv,
  fetchImpl: typeof fetch,
  path: string,
  fields: Record<string, string>,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  return stripeRequest(env, fetchImpl, 'POST', path, fields)
}

async function stripeGet(
  env: ApiEnv,
  fetchImpl: typeof fetch,
  path: string,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  return stripeRequest(env, fetchImpl, 'GET', path)
}

function listData(payload: Record<string, unknown>): Record<string, unknown>[] {
  if (!Array.isArray(payload.data)) return []
  return payload.data.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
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

async function customerHasSubscription(
  env: ApiEnv,
  fetchImpl: typeof fetch,
  customerId: string,
): Promise<boolean | null> {
  const listed = await stripeGet(
    env,
    fetchImpl,
    `subscriptions?customer=${encodeURIComponent(customerId)}&status=all&limit=100`,
  )
  if (!listed.ok) return null
  return listData(listed.data).length > 0
}

async function emailHasPriorSubscription(
  env: ApiEnv,
  fetchImpl: typeof fetch,
  email: string,
  currentCustomerId: string,
): Promise<boolean | null> {
  const listed = await stripeGet(env, fetchImpl, `customers?email=${encodeURIComponent(email)}&limit=100`)
  if (!listed.ok) return null
  for (const customer of listData(listed.data)) {
    const id = typeof customer.id === 'string' ? customer.id : ''
    if (!id.startsWith('cus_') || id === currentCustomerId) continue
    const hasSubscription = await customerHasSubscription(env, fetchImpl, id)
    if (hasSubscription === null) return null
    if (hasSubscription) return true
  }
  return false
}

async function priceIsRecurring(env: ApiEnv, fetchImpl: typeof fetch, priceId: string): Promise<boolean | null> {
  const price = await stripeGet(env, fetchImpl, `prices/${encodeURIComponent(priceId)}`)
  if (!price.ok) return null
  if (price.data.type === 'one_time') return false
  if (price.data.type === 'recurring' || price.data.recurring) return true
  return null
}

async function shouldOfferTrial(
  env: ApiEnv,
  fetchImpl: typeof fetch,
  user: UserRecord,
  customerId: string,
  recurring: boolean,
): Promise<boolean> {
  if (!recurring) return false
  if (hadPriorTrialOrSubscription(user)) return false
  const currentHasSubscription = await customerHasSubscription(env, fetchImpl, customerId)
  if (currentHasSubscription !== false) return false
  const emailHasSubscription = await emailHasPriorSubscription(env, fetchImpl, user.email, customerId)
  return emailHasSubscription === false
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
    const recurring = await priceIsRecurring(env, deps.fetchImpl, price)
    const offerTrial = recurring === true && (await shouldOfferTrial(env, deps.fetchImpl, user, customer, true))
    const origin = new URL(request.url).origin
    const fields: Record<string, string> = {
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
    }
    if (offerTrial) {
      fields.payment_method_collection = 'always'
      fields['subscription_data[trial_period_days]'] = String(TRIAL_PERIOD_DAYS)
    }
    const session = await stripeForm(env, deps.fetchImpl, 'checkout/sessions', fields)
    const url = typeof session.data.url === 'string' ? session.data.url : ''
    if (!session.ok || !url) return json({ ok: false, error: 'stripe_error', charged: false }, 502)
    return json({ ok: true, url, charged: false, priceId, trial: offerTrial })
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

function unixIso(value: unknown): string | null {
  return typeof value === 'number' && Number.isFinite(value) ? new Date(value * 1000).toISOString() : null
}

function checkoutPlanStatus(object: StripeObject): string {
  if (text(object.payment_status) === 'no_payment_required') return 'trialing'
  return 'active'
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
    const planStatus = checkoutPlanStatus(object)
    await store.updateUser(user.id, {
      stripeCustomerId: customer || user.stripeCustomerId,
      stripeSubscriptionId: subscription || user.stripeSubscriptionId,
      plan: 'pro',
      planStatus,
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
    const periodEnd = unixIso(object.current_period_end) || unixIso(object.trial_end) || user.currentPeriodEnd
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
