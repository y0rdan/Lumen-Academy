import { t, type MessageKey } from '../i18n'
import type { Locale } from '../types'

export type PriceId = 'monthly' | 'semester' | 'annual'

export interface PricePlan {
  id: PriceId
  amountCents: number
  period: 'month' | 'term' | 'year'
  highlight: boolean
  equivalentMonthlyCents?: number
}

export const PRICE_PLANS: readonly PricePlan[] = [
  { id: 'monthly', amountCents: 999, period: 'month', highlight: false },
  { id: 'semester', amountCents: 2999, period: 'term', highlight: true },
  { id: 'annual', amountCents: 5999, period: 'year', highlight: false, equivalentMonthlyCents: 500 },
]

export const DEFAULT_PRICE_ID: PriceId = 'semester'
export const FREE_INPUT_CAP = 20_000
export const PRO_INPUT_CAP = 80_000
export const MAX_OUTPUT_TOKENS = 8_192
export const FREE_MONTHLY_GENERATIONS = 30
export const PRO_MONTHLY_GENERATIONS = 400

export function isPriceId(value: unknown): value is PriceId {
  return PRICE_PLANS.some((plan) => plan.id === value)
}

export function dollars(cents: number): string {
  const value = cents / 100
  return Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`
}

export function inputCap(plan: 'free' | 'pro'): number {
  return plan === 'pro' ? PRO_INPUT_CAP : FREE_INPUT_CAP
}

const PLAN_NAME: Record<PriceId, MessageKey> = {
  monthly: 'planMonthly',
  semester: 'planSemester',
  annual: 'planAnnual',
}

const PLAN_DETAIL: Record<PriceId, MessageKey> = {
  monthly: 'planMonthlyDetail',
  semester: 'planSemesterDetail',
  annual: 'planAnnualDetail',
}

export interface PriceCard {
  id: PriceId
  amount: string
  cadence: string
  highlight: boolean
  badge: string | null
  name: string
  detail: string
  note: string
  trial: string
}

export function priceCards(locale: Locale): PriceCard[] {
  return PRICE_PLANS.map((plan) => ({
    id: plan.id,
    amount: dollars(plan.amountCents),
    cadence:
      plan.period === 'year' ? t(locale, 'perYear') : plan.period === 'month' ? t(locale, 'perMonth') : t(locale, 'semesterTerm'),
    highlight: plan.highlight,
    badge: plan.highlight ? t(locale, 'popularBadge') : null,
    name: t(locale, PLAN_NAME[plan.id]),
    detail: t(locale, PLAN_DETAIL[plan.id]),
    note:
      plan.id === 'monthly' ? t(locale, 'pauseSummer') : plan.id === 'annual' ? t(locale, 'annualEquivalent') : t(locale, 'semesterTerm'),
    trial: t(locale, 'trialNote'),
  }))
}
