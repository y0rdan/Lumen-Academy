/**
 * Module overview: Shared authentication interfaces and user/session types used by all authentication adapters.
 */

import type { Session } from '../types'

export interface AuthAdapter {
  getSession(): Promise<Session>
  signInWithOtp(email: string): Promise<{ ok: boolean; message: string }>
  signOut(): Promise<void>
}

export function guestSession(): Session {
  return { userId: 'guest', email: null, mode: 'guest' }
}
