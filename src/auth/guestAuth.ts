import { guestSession, type AuthAdapter } from './types'

export class GuestAuthAdapter implements AuthAdapter {
  async getSession() {
    return guestSession()
  }

  async signInWithOtp() {
    return {
      ok: false,
      message: 'Email sign-in is ready for the Supabase adapter. This demo stays on this device.',
    }
  }

  async signOut() {
    return undefined
  }
}
