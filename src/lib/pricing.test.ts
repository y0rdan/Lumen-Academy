import { describe, expect, it } from 'vitest'
import { DEFAULT_PRICE_ID, FREE_INPUT_CAP, MAX_OUTPUT_TOKENS, PRICE_PLANS, PRO_INPUT_CAP, dollars, inputCap, priceCards } from './pricing'

describe('pricing', () => {
  it('offers monthly, a highlighted semester pass, and an annual plan', () => {
    expect(PRICE_PLANS.map((plan) => [plan.id, plan.amountCents, plan.highlight])).toEqual([
      ['monthly', 999, false],
      ['semester', 2999, true],
      ['annual', 5999, false],
    ])
    expect(DEFAULT_PRICE_ID).toBe('semester')
    expect(PRICE_PLANS.find((plan) => plan.id === 'annual')?.equivalentMonthlyCents).toBe(500)
    expect(dollars(999)).toBe('$9.99')
    expect(dollars(2999)).toBe('$29.99')
    expect(dollars(5999)).toBe('$59.99')
    expect(dollars(500)).toBe('$5')
    expect(inputCap('free')).toBe(FREE_INPUT_CAP)
    expect(inputCap('pro')).toBe(PRO_INPUT_CAP)
    expect(MAX_OUTPUT_TOKENS).toBe(8_192)
  })

  it('describes the same prices in English and Spanish, with a summer pause and a popular badge', () => {
    const english = priceCards('en')
    const spanish = priceCards('es')
    expect(english.map((plan) => plan.amount)).toEqual(['$9.99', '$29.99', '$59.99'])
    expect(spanish.map((plan) => plan.amount)).toEqual(english.map((plan) => plan.amount))
    expect(english.find((plan) => plan.highlight)?.id).toBe('semester')
    expect(english.find((plan) => plan.highlight)?.badge).toBe('Most popular')
    expect(spanish.find((plan) => plan.highlight)?.badge).toBe('Más popular')
    expect(english.find((plan) => plan.id === 'monthly')?.note).toBe('Pause for summer')
    expect(spanish.find((plan) => plan.id === 'monthly')?.note).toBe('Pausa para el verano')
    expect(english.find((plan) => plan.id === 'annual')?.note).toBe('$5/month')
    expect(spanish.find((plan) => plan.id === 'annual')?.note).toBe('$5/mes')
    expect(english.find((plan) => plan.id === 'semester')?.name).toMatch(/4/)
    expect(spanish.find((plan) => plan.id === 'semester')?.name).toMatch(/4/)
    expect(english.every((plan) => plan.trial.includes('7'))).toBe(true)
    expect(spanish.every((plan) => plan.trial.includes('7'))).toBe(true)
    expect(english[0]?.trial).toMatch(/Billing starts after 7 days/)
    expect(spanish[0]?.trial).toMatch(/después de 7 días/)
  })
})
