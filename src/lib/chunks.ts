/**
 * Module overview: Text and content chunking helpers used to split large source material into manageable units for processing.
 */

export interface ChunkCard {
  front: string
  back: string
  explanation: string
}

export const CHUNK_TRIGGER = 15_000
export const CHUNK_SIZE = 14_000
export const CHUNK_OVERLAP = 400
export const MAX_PARALLEL_CHUNKS = 3
export const MERGED_CARD_CAP = 15

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'that',
  'with',
  'from',
  'this',
  'what',
  'when',
  'which',
  'does',
  'into',
  'your',
  'about',
  'una',
  'uno',
  'los',
  'las',
  'del',
  'por',
  'con',
  'para',
  'que',
  'como',
])

export function normalizeForDedupe(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function contentTokens(value: string): string[] {
  return normalizeForDedupe(value)
    .split(' ')
    .filter((token) => token.length > 0 && !STOP_WORDS.has(token))
}

export function isNearDuplicate(left: string, right: string): boolean {
  const a = normalizeForDedupe(left)
  const b = normalizeForDedupe(right)
  if (!a || !b) return false
  if (a === b) return true
  if (a.length >= 12 && b.length >= 12 && (a.includes(b) || b.includes(a))) {
    const shorter = Math.min(a.length, b.length)
    const longer = Math.max(a.length, b.length)
    if (shorter / longer >= 0.72) return true
  }
  const leftTokens = new Set(contentTokens(left))
  const rightTokens = new Set(contentTokens(right))
  if (leftTokens.size === 0 || rightTokens.size === 0) return false
  let overlap = 0
  for (const token of leftTokens) {
    if (rightTokens.has(token)) overlap += 1
  }
  const union = leftTokens.size + rightTokens.size - overlap
  const jaccard = union === 0 ? 0 : overlap / union
  const minSize = Math.min(leftTokens.size, rightTokens.size)
  return jaccard >= 0.72 || (minSize >= 3 && overlap / minSize >= 0.86)
}

export function selectSourceChunks(text: string): string[] {
  if (text.length <= CHUNK_TRIGGER) return [text]
  const count = Math.min(MAX_PARALLEL_CHUNKS, Math.max(2, Math.ceil(text.length / CHUNK_SIZE)))
  const overlap = Math.min(CHUNK_OVERLAP, Math.floor(text.length / 20))
  const span = Math.ceil((text.length + overlap * (count - 1)) / count)
  const chunks: string[] = []
  let start = 0
  for (let index = 0; index < count; index += 1) {
    const end = index === count - 1 ? text.length : Math.min(text.length, start + span)
    chunks.push(text.slice(start, end))
    if (end >= text.length) break
    start = Math.max(0, end - overlap)
  }
  return chunks
}

export function interleaveCards(groups: ChunkCard[][], cap = MERGED_CARD_CAP): ChunkCard[] {
  const kept: ChunkCard[] = []
  const longest = groups.reduce((max, group) => Math.max(max, group.length), 0)
  for (let index = 0; index < longest && kept.length < cap; index += 1) {
    for (const group of groups) {
      const card = group[index]
      if (!card) continue
      const front = card.front.trim()
      const back = card.back.trim()
      if (front.length < 2 || back.length < 2) continue
      if (front.toLowerCase() === back.toLowerCase()) continue
      if (
        kept.some(
          (existing) =>
            isNearDuplicate(existing.front, front),
        )
      ) {
        continue
      }
      kept.push({ front, back, explanation: card.explanation.trim() || back })
      if (kept.length >= cap) break
    }
  }
  return kept
}
