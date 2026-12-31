/**
 * Module overview: Supabase authentication adapter. It translates provider sign-in and session operations into the application's shared authentication contract.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { guestSession, type AuthAdapter } from './types'
import type { Session } from '../types'

export class SupabaseAuthAdapter implements AuthAdapter {
  private readonly supabase: SupabaseClient

  constructor(url: string, anonKey: string) {
    this.supabase = createClient(url, anonKey)
  }

  async getSession(): Promise<Session> {
    const { data, error } = await this.supabase.auth.getSession()
    if (error || !data.session?.user) return guestSession()
    return {
      userId: data.session.user.id,
      email: data.session.user.email ?? null,
      mode: 'supabase',
    }
  }

  async signInWithOtp(email: string) {
    const { error } = await this.supabase.auth.signInWithOtp({ email })
    if (error) return { ok: false, message: error.message }
    return { ok: true, message: 'Check your email for the sign-in link.' }
  }

  async signOut() {
    await this.supabase.auth.signOut()
  }
}
