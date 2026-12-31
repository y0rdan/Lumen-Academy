/**
 * Module overview: Authentication provider selection and public exports. It keeps callers independent of the concrete authentication implementation.
 */

import { GuestAuthAdapter } from './guestAuth'
import { SupabaseAuthAdapter } from './supabaseAuth'
import type { AuthAdapter } from './types'

export function createAuthAdapter(): AuthAdapter {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY
  if (url && key) return new SupabaseAuthAdapter(url, key)
  return new GuestAuthAdapter()
}

export { guestSession } from './types'
