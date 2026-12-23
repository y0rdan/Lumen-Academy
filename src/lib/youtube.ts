export interface YoutubeVideo {
  id: string
  url: string
}

const ID = /^[\w-]{11}$/

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'])

export function isAllowedYoutubeUrl(input: string): boolean {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    return false
  }
  if (url.protocol !== 'https:') return false
  if (url.username || url.password) return false
  return YOUTUBE_HOSTS.has(url.hostname.toLowerCase())
}

export function parseYoutubeUrl(input: string): YoutubeVideo | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^www\./, '').toLowerCase()
  let id: string | null = null
  if (host === 'youtu.be') {
    id = url.pathname.split('/').filter(Boolean)[0] ?? null
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v')
    const shorts = url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)
    if (shorts) id = shorts[1]
  }
  if (!id || !ID.test(id)) return null
  return { id, url: `https://www.youtube.com/watch?v=${id}` }
}
