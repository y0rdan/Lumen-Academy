export interface ChunkCard {
  front: string
  back: string
  explanation: string
}

export const CHUNK_TRIGGER = 15_000
export const CHUNK_SIZE = 14_000
export const MERGED_CARD_CAP = 15

export function selectSourceChunks(text: string): string[] {
  if (text.length <= CHUNK_TRIGGER) return [text]
  const size = Math.min(CHUNK_SIZE, text.length)
  const starts = [0, Math.floor((text.length - size) / 2), Math.max(0, text.length - size)]
  const chosen: number[] = []
  for (const start of starts) {
    const clamped = Math.max(0, Math.min(start, text.length - 1))
    if (chosen.some((existing) => Math.abs(existing - clamped) < 400)) continue
    chosen.push(clamped)
    if (chosen.length === 3) break
  }
  return chosen.map((start) => text.slice(start, start + size))
}

export function interleaveCards(groups: ChunkCard[][], cap = MERGED_CARD_CAP): ChunkCard[] {
  const seen = new Set<string>()
  const out: ChunkCard[] = []
  const longest = groups.reduce((max, group) => Math.max(max, group.length), 0)
  for (let index = 0; index < longest && out.length < cap; index += 1) {
    for (const group of groups) {
      const card = group[index]
      if (!card) continue
      const front = card.front.trim()
      const back = card.back.trim()
      if (front.length < 2 || back.length < 2) continue
      if (front.toLowerCase() === back.toLowerCase()) continue
      const key = `${front.toLowerCase()}|${back.toLowerCase()}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ front, back, explanation: card.explanation.trim() || back })
      if (out.length >= cap) break
    }
  }
  return out
}
