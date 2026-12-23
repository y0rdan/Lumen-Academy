import { LocalStorageRepository } from './localRepository'
import type { StudyRepository } from './types'

export type StorageMode = 'local' | 'supabase' | 'account'

export async function createRepository(): Promise<{ repo: StudyRepository; mode: StorageMode }> {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY
  if (url && key) {
    try {
      const { createSupabaseRepository } = await import('./supabaseRepository')
      return { repo: await createSupabaseRepository(url, key), mode: 'supabase' }
    } catch {
      return { repo: new LocalStorageRepository(), mode: 'local' }
    }
  }
  return { repo: new LocalStorageRepository(), mode: 'local' }
}
