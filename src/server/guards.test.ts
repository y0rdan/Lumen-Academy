import { describe, expect, it } from 'vitest'
import { isAllowedYoutubeUrl } from '../lib/youtube'
import { generationDisabled, stripeSignatureMatches } from './guards'

async function sign(secret: string, body: string, timestamp: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${body}`))
  const hex = [...new Uint8Array(mac)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `t=${timestamp},v1=${hex}`
}

describe('YouTube allowlist', () => {
  it('accepts only the public YouTube hosts over https', () => {
    expect(isAllowedYoutubeUrl('https://www.youtube.com/watch?v=abcdefghijk')).toBe(true)
    expect(isAllowedYoutubeUrl('https://youtube.com/watch?v=abcdefghijk')).toBe(true)
    expect(isAllowedYoutubeUrl('https://m.youtube.com/watch?v=abcdefghijk')).toBe(true)
    expect(isAllowedYoutubeUrl('https://youtu.be/abcdefghijk')).toBe(true)
  })

  it('rejects other hosts, credentials, and plain http', () => {
    expect(isAllowedYoutubeUrl('https://evil.example/watch?v=abcdefghijk')).toBe(false)
    expect(isAllowedYoutubeUrl('https://www.youtube.com.evil.example/watch?v=abcdefghijk')).toBe(false)
    expect(isAllowedYoutubeUrl('https://music.youtube.com/watch?v=abcdefghijk')).toBe(false)
    expect(isAllowedYoutubeUrl('http://www.youtube.com/watch?v=abcdefghijk')).toBe(false)
    expect(isAllowedYoutubeUrl('https://user:pass@www.youtube.com/watch?v=abcdefghijk')).toBe(false)
    expect(isAllowedYoutubeUrl('https://127.0.0.1/watch?v=abcdefghijk')).toBe(false)
    expect(isAllowedYoutubeUrl('not a url')).toBe(false)
  })
})

describe('generation kill switch', () => {
  it('treats true, 1, and yes as off', () => {
    expect(generationDisabled({ DISABLE_GENERATION: 'true' })).toBe(true)
    expect(generationDisabled({ DISABLE_GENERATION: ' YES ' })).toBe(true)
    expect(generationDisabled({ DISABLE_GENERATION: '1' })).toBe(true)
    expect(generationDisabled({ DISABLE_GENERATION: 'false' })).toBe(false)
    expect(generationDisabled({})).toBe(false)
  })
})

describe('Stripe signature', () => {
  const secret = 'whsec_test'
  const body = '{"id":"evt_1","type":"checkout.session.completed"}'
  const now = 1_700_000_000_000

  it('accepts a current v1 signature and rejects a missing, stale, or wrong one', async () => {
    const header = await sign(secret, body, now / 1000)
    expect(await stripeSignatureMatches(body, header, secret, now)).toBe(true)
    expect(await stripeSignatureMatches(body, null, secret, now)).toBe(false)
    expect(await stripeSignatureMatches(body, header, '', now)).toBe(false)
    expect(await stripeSignatureMatches(body, header, 'other', now)).toBe(false)
    expect(await stripeSignatureMatches(body, await sign(secret, body, now / 1000 - 301), secret, now)).toBe(false)
    expect(await stripeSignatureMatches(`${body} `, header, secret, now)).toBe(false)
  })
})
