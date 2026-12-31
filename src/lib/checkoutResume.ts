/**
 * Module overview: Checkout resume helpers that restore the intended subscription action after a user returns from the payment flow.
 */

import type { Plan } from '../types'
import { isPriceId, type PriceId } from './pricing'

export function accountHasPaidAccess(plan: Plan | undefined, planStatus?: string | null): boolean {
  if (plan !== 'pro') return false
  if (!planStatus) return true
  return ['active', 'trialing', 'past_due'].includes(planStatus)
}

export function shouldResumeCheckout(input: {
  native: boolean
  signedIn: boolean
  plan: Plan
  planStatus?: string | null
}): boolean {
  if (input.native || !input.signedIn) return false
  if (accountHasPaidAccess(input.plan, input.planStatus) || input.plan === 'pro') return false
  return true
}

export function checkoutIntentPrice(value: unknown): PriceId | null {
  return isPriceId(value) ? value : null
}
