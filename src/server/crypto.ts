// OWASP suggests 600,000 PBKDF2-SHA256 iterations. Deployed Cloudflare Workers
// still reject anything above 100,000 (`NotSupportedError: iteration counts
// above 100000 are not supported`). That cap dates from a 50ms CPU budget.
// The free plan is now 10ms of CPU per request, so 600,000 would also be
// killed there even if the cap were lifted. New hashes request 600,000 and
// fall back to 100,000 when the runtime refuses. The stored iteration count
// is whatever actually ran, so existing 100,000 hashes keep verifying.
export const PBKDF2_TARGET = 600_000
export const PBKDF2_PLATFORM_MAX = 100_000
export const PBKDF2_LEGACY = 100_000
const PBKDF2_BITS = 256
const SALT_BYTES = 16

export function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim().toLowerCase()
  if (clean.length % 2 !== 0 || !/^[0-9a-f]*$/.test(clean)) return new Uint8Array(0)
  const bytes = new Uint8Array(clean.length / 2)
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(clean.slice(index * 2, index * 2 + 2), 16)
  }
  return bytes
}

export function timingSafeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left)
  const b = new TextEncoder().encode(right)
  const length = Math.max(a.length, b.length)
  let diff = a.length === b.length ? 0 : 1
  for (let index = 0; index < length; index += 1) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0)
  }
  return diff === 0
}

export function randomId(prefix = ''): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const hex = toHex(bytes)
  return prefix ? `${prefix}_${hex}` : hex
}

export function randomToken(bytes = 32): string {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)))
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return toHex(digest)
}

export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return toHex(mac)
}

function iterationRejected(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return error.name === 'NotSupportedError' || /iteration/i.test(error.message)
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    PBKDF2_BITS,
  )
  return toHex(bits)
}

export async function hashPassword(
  password: string,
  saltHex?: string,
  iterations = PBKDF2_TARGET,
): Promise<{ hash: string; salt: string; iterations: number }> {
  const salt = saltHex ? fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  if (salt.length !== SALT_BYTES) throw new Error('invalid_salt')
  const requested = Math.max(1, Math.round(iterations))
  try {
    return { hash: await derive(password, salt, requested), salt: toHex(salt), iterations: requested }
  } catch (error) {
    if (requested > PBKDF2_PLATFORM_MAX && iterationRejected(error)) {
      return { hash: await derive(password, salt, PBKDF2_PLATFORM_MAX), salt: toHex(salt), iterations: PBKDF2_PLATFORM_MAX }
    }
    throw error
  }
}

export async function verifyPassword(password: string, hash: string, salt: string, iterations = PBKDF2_LEGACY): Promise<boolean> {
  try {
    const bytes = fromHex(salt)
    if (bytes.length !== SALT_BYTES) return false
    const next = await derive(password, bytes, Math.max(1, Math.round(iterations)))
    return timingSafeEqual(next, hash)
  } catch {
    return false
  }
}
