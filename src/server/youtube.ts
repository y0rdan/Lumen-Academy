import { parseYoutubeUrl } from '../lib/youtube'
import {
  extractJsonObject,
  normalizeTrackLanguage,
  parseJson3Transcript,
  parseXmlTranscript,
  parseVttTranscript,
  cleanTranscript,
  readCaptionTracks,
  selectCaptionTrack,
  type TranscriptFailure,
  type TranscriptResult,
} from '../lib/youtubeTranscript'

const FETCH_TIMEOUT_MS = 8_000
const PAGE_CAP = 2_000_000
const TRACK_CAP = 1_500_000

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

function allowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return host === 'www.youtube.com' || host === 'youtube.com' || host === 'm.youtube.com'
}

export function safeYoutubeUrl(input: string, kind: 'watch' | 'player' | 'timedtext'): URL | null {
  let url: URL
  try {
    url = new URL(input)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  if (!allowedHost(url.hostname)) return null
  if (kind === 'watch' && url.pathname !== '/watch') return null
  if (kind === 'player' && url.pathname !== '/youtubei/v1/player') return null
  if (kind === 'timedtext' && url.pathname !== '/api/timedtext') return null
  return url
}

async function readCapped(response: Response, max: number): Promise<string> {
  if (!response.body) return (await response.text()).slice(0, max)
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (total < max) {
      const step = await reader.read()
      if (step.done || !step.value) break
      const room = max - total
      chunks.push(step.value.byteLength > room ? step.value.slice(0, room) : step.value)
      total += Math.min(step.value.byteLength, room)
      if (step.value.byteLength > room) break
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
  const merged = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0))
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder().decode(merged)
}

async function youtubeFetch(url: URL, init: RequestInit, fetchImpl: typeof fetch, depth = 0): Promise<Response | 'timeout' | 'blocked'> {
  if (depth > 2) return 'blocked'
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const response = await fetchImpl(url.toString(), {
      ...init,
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'user-agent': USER_AGENT,
        'accept-language': 'en,es;q=0.9',
        cookie: 'SOCS=CAI',
        ...(init.headers ?? {}),
      },
    })
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) return 'blocked'
      const kind = url.pathname === '/api/timedtext' ? 'timedtext' : url.pathname === '/watch' ? 'watch' : 'player'
      const next = safeYoutubeUrl(new URL(location, url).toString(), kind)
      if (!next) return 'blocked'
      return youtubeFetch(next, init, fetchImpl, depth + 1)
    }
    return response
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return 'timeout'
    return 'blocked'
  } finally {
    clearTimeout(timer)
  }
}

function trackUrl(baseUrl: string, format: 'json3' | 'xml'): URL | null {
  const absolute = baseUrl.startsWith('http') ? baseUrl : `https://www.youtube.com${baseUrl.startsWith('/') ? '' : '/'}${baseUrl}`
  const url = safeYoutubeUrl(absolute, 'timedtext')
  if (!url) return null
  if (format === 'json3') url.searchParams.set('fmt', 'json3')
  else url.searchParams.delete('fmt')
  return url
}

async function loadPlayer(videoId: string, language: 'en' | 'es', fetchImpl: typeof fetch): Promise<{ ok: true; player: unknown } | TranscriptFailure> {
  const watch = safeYoutubeUrl(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=${language}`, 'watch')
  if (!watch) return { ok: false, error: 'bad_url' }
  let embedded: unknown = null
  const page = await youtubeFetch(watch, { method: 'GET' }, fetchImpl)
  if (page === 'timeout') return { ok: false, error: 'timeout' }
  if (page !== 'blocked' && page.ok) {
    const html = await readCapped(page, PAGE_CAP)
    embedded = extractJsonObject(html, 'ytInitialPlayerResponse')
    if (embedded && readCaptionTracks(embedded).tracks.length > 0) return { ok: true, player: embedded }
  }
  const player = safeYoutubeUrl('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', 'player')
  if (!player) return { ok: false, error: 'blocked' }
  const innertube = await youtubeFetch(
    player,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        videoId,
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20241218.01.00',
            hl: language,
          },
        },
      }),
    },
    fetchImpl,
  )
  if (innertube === 'timeout') return embedded ? { ok: true, player: embedded } : { ok: false, error: 'timeout' }
  if (innertube === 'blocked' || !('ok' in innertube) || !innertube.ok) {
    return embedded ? { ok: true, player: embedded } : { ok: false, error: 'blocked' }
  }
  try {
    const parsed = (await innertube.json()) as unknown
    if (readCaptionTracks(parsed).tracks.length > 0 || !embedded) return { ok: true, player: parsed }
    return { ok: true, player: embedded }
  } catch {
    return embedded ? { ok: true, player: embedded } : { ok: false, error: 'blocked' }
  }
}

async function fetchDirectTranscript(
  videoId: string,
  language: 'en' | 'es',
  fetchImpl: typeof fetch,
): Promise<{ ok: true; text: string; language: string; truncated: boolean } | null> {
  const candidates = [
    `https://www.youtube.com/api/timedtext?v=${encodeURIComponent(videoId)}&lang=${language}&fmt=json3`,
    `https://www.youtube.com/api/timedtext?v=${encodeURIComponent(videoId)}&lang=${language}&kind=asr&fmt=json3`,
    `https://www.youtube.com/api/timedtext?v=${encodeURIComponent(videoId)}&lang=${language}&fmt=vtt`,
    `https://www.youtube.com/api/timedtext?v=${encodeURIComponent(videoId)}&lang=${language}&kind=asr&fmt=vtt`,
    `https://www.youtube.com/api/timedtext?v=${encodeURIComponent(videoId)}&lang=${language}`,
    `https://www.youtube.com/api/timedtext?v=${encodeURIComponent(videoId)}&lang=${language === 'en' ? 'en-US' : 'es-419'}&fmt=json3`,
  ]
  for (const candidate of candidates) {
    const url = safeYoutubeUrl(candidate, 'timedtext')
    if (!url) continue
    const response = await youtubeFetch(
      url,
      { method: 'GET', headers: { accept: 'application/json, text/xml, */*', referer: `https://www.youtube.com/watch?v=${videoId}` } },
      fetchImpl,
    )
    if (response === 'timeout' || response === 'blocked' || !response.ok) continue
    const body = await readCapped(response, TRACK_CAP)
    const trimmed = body.trim()
    let raw = ''
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        raw = parseJson3Transcript(JSON.parse(trimmed) as unknown)
      } catch {
        raw = ''
      }
    } else if (/^WEBVTT\b/i.test(trimmed)) {
      raw = parseVttTranscript(body)
    } else {
      raw = parseXmlTranscript(body)
    }
    const cleaned = cleanTranscript(raw)
    if (cleaned.text.length >= 40) {
      return { ok: true, text: cleaned.text, language, truncated: cleaned.truncated }
    }
  }
  return null
}

export async function fetchYoutubeTranscript(
  input: string,
  options: { language?: 'en' | 'es'; fetchImpl?: typeof fetch } = {},
): Promise<TranscriptResult> {
  const video = parseYoutubeUrl(input)
  if (!video) return { ok: false, error: 'bad_url' }
  const language = options.language === 'es' ? 'es' : 'en'
  const fetchImpl = options.fetchImpl ?? fetch
  const loaded = await loadPlayer(video.id, language, fetchImpl)
  if (!loaded.ok) {
    const direct = await fetchDirectTranscript(video.id, language, fetchImpl)
    if (direct) {
      return {
        ok: true,
        title: '',
        text: direct.text,
        language: direct.language,
        autoGenerated: true,
        truncated: direct.truncated,
      }
    }
    return loaded
  }
  const read = readCaptionTracks(loaded.player)
  const safeTracks = read.tracks.filter((track) => trackUrl(track.baseUrl, 'json3'))
  const chosen = selectCaptionTrack(safeTracks, language)
  if (!chosen) {
    const direct = await fetchDirectTranscript(video.id, language, fetchImpl)
    if (direct) {
      return {
        ok: true,
        title: read.title,
        text: direct.text,
        language: direct.language,
        autoGenerated: true,
        truncated: direct.truncated,
      }
    }
    return { ok: false, error: read.playable ? 'no_captions' : 'unavailable' }
  }
  const jsonUrl = trackUrl(chosen.baseUrl, 'json3')
  if (!jsonUrl) return { ok: false, error: 'no_captions' }
  const timed = await youtubeFetch(jsonUrl, { method: 'GET', headers: { accept: 'application/json, text/xml, */*' } }, fetchImpl)
  if (timed === 'timeout') return { ok: false, error: 'timeout' }
  if (timed === 'blocked' || !('ok' in timed) || !timed.ok) return { ok: false, error: 'blocked' }
  const body = await readCapped(timed, TRACK_CAP)
  let raw = ''
  const trimmed = body.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      raw = parseJson3Transcript(JSON.parse(trimmed) as unknown)
    } catch {
      raw = ''
    }
  }
  if (!raw.trim()) {
    const xmlUrl = trackUrl(chosen.baseUrl, 'xml')
    if (xmlUrl && xmlUrl.toString() !== jsonUrl.toString() && !trimmed.startsWith('<')) {
      const xmlResponse = await youtubeFetch(xmlUrl, { method: 'GET' }, fetchImpl)
      if (xmlResponse !== 'timeout' && xmlResponse !== 'blocked' && xmlResponse.ok) {
        raw = parseXmlTranscript(await readCapped(xmlResponse, TRACK_CAP))
      }
    } else {
      raw = parseXmlTranscript(body)
    }
  }
  const cleaned = cleanTranscript(raw)
  if (cleaned.text.length < 40) return { ok: false, error: 'no_captions' }
  return {
    ok: true,
    title: read.title.slice(0, 120),
    text: cleaned.text,
    language: normalizeTrackLanguage(chosen.languageCode),
    autoGenerated: chosen.autoGenerated,
    truncated: cleaned.truncated,
  }
}
