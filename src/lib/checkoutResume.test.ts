import { describe, expect, it } from 'vitest'
import { accountHasPaidAccess, checkoutIntentPrice, shouldResumeCheckout } from './checkoutResume'

describe('checkout resume after sign-in', () => {
  it('resumes checkout for a signed-in free web user', () => {
    expect(shouldResumeCheckout({ native: false, signedIn: true, plan: 'free', planStatus: 'none' })).toBe(true)
  })

  it('does not start checkout for Pro, trialing, or native users', () => {
    expect(accountHasPaidAccess('pro', 'trialing')).toBe(true)
    expect(shouldResumeCheckout({ native: false, signedIn: true, plan: 'pro', planStatus: 'trialing' })).toBe(false)
    expect(shouldResumeCheckout({ native: false, signedIn: true, plan: 'pro', planStatus: 'active' })).toBe(false)
    expect(shouldResumeCheckout({ native: true, signedIn: true, plan: 'free', planStatus: 'none' })).toBe(false)
    expect(shouldResumeCheckout({ native: false, signedIn: false, plan: 'free' })).toBe(false)
  })

  it('keeps only known price ids as the remembered checkout intent', () => {
    expect(checkoutIntentPrice('annual')).toBe('annual')
    expect(checkoutIntentPrice('semester')).toBe('semester')
    expect(checkoutIntentPrice('weekly')).toBeNull()
  })
})
