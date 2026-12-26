import { describe, expect, it } from 'vitest'
import worker from '../../worker/index'
import { handleApi } from './handler'
import { MemoryStore } from './store'

function cookiePair(response: Response): string {
  return (response.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
}

describe('native Capacitor auth', () => {
  it('allows the iOS WebView origin, returns a bearer token, and keeps web cookies HttpOnly Lax', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const web = await handleApi(
      new Request('https://lumen-academy.test/api/auth/signup', {
        method: 'POST',
        headers: { origin: 'https://lumen-academy.test', 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'web@example.com', password: 'lumen-pass-1' }),
      }),
      { APP_URL: 'https://lumen-academy.test' },
      { store, now: () => now },
    )
    expect(web.status).toBe(201)
    expect(await web.json()).not.toHaveProperty('sessionToken')
    expect(web.headers.get('set-cookie')).toContain('SameSite=Lax')
    expect(web.headers.get('set-cookie')).toContain('HttpOnly')

    const native = await handleApi(
      new Request('https://lumen-academy.test/api/auth/signup', {
        method: 'POST',
        headers: {
          origin: 'capacitor://localhost',
          'content-type': 'application/json',
          'x-lumen-client': 'capacitor',
        },
        body: JSON.stringify({ email: 'ios@example.com', password: 'lumen-pass-1' }),
      }),
      { APP_URL: 'https://lumen-academy.test', APP_ENV: 'production', SESSION_SECRET: 'native-test-secret' },
      { store, now: () => now },
    )
    expect(native.status).toBe(201)
    const nativeBody = (await native.json()) as { sessionToken?: string; user?: { email: string } }
    expect(nativeBody.user?.email).toBe('ios@example.com')
    expect(nativeBody.sessionToken).toMatch(/^ses_[0-9a-f]{32}\.[0-9a-f]{64}$/i)
    expect(native.headers.get('set-cookie')).toContain('SameSite=None')
    expect(native.headers.get('set-cookie')).toContain('Secure')

    const me = await handleApi(
      new Request('https://lumen-academy.test/api/auth/me', {
        headers: { authorization: `Bearer ${nativeBody.sessionToken}` },
      }),
      { APP_ENV: 'production', SESSION_SECRET: 'native-test-secret' },
      { store, now: () => now },
    )
    expect(await me.json()).toMatchObject({ user: { email: 'ios@example.com' } })
  })

  it('rejects a foreign browser origin and still answers Capacitor preflight', async () => {
    const blocked = await handleApi(
      new Request('https://lumen-academy.test/api/auth/login', {
        method: 'POST',
        headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'ada@example.com', password: 'lumen-pass-1' }),
      }),
      { APP_URL: 'https://lumen-academy.test' },
    )
    expect(blocked.status).toBe(403)

    const preflight = await worker.fetch(
      new Request('https://lumen-academy.test/api/auth/login', {
        method: 'OPTIONS',
        headers: {
          origin: 'capacitor://localhost',
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type,authorization,x-lumen-client',
        },
      }),
      { APP_URL: 'https://lumen-academy.test' },
    )
    expect(preflight.status).toBe(200)
    expect(preflight.headers.get('access-control-allow-origin')).toBe('capacitor://localhost')
    expect(preflight.headers.get('access-control-allow-credentials')).toBe('true')
    expect(preflight.headers.get('access-control-allow-headers')).toContain('authorization')
  })

  it('does not treat a Supabase JWT as a Lumen session cookie', async () => {
    const store = new MemoryStore()
    const me = await handleApi(
      new Request('https://lumen-academy.test/api/auth/me', {
        headers: { authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.sig' },
      }),
      {},
      { store },
    )
    expect(await me.json()).toMatchObject({ user: null })
    expect(cookiePair(me)).toBe('')
  })
})
