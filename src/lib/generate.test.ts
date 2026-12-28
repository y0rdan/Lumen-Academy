import { describe, expect, it } from 'vitest'
import { SAMPLE_NOTES_EN, SAMPLE_NOTES_ES } from '../data/samples'
import { buildGeneration, cleanSourceText, generateFromText } from './generate'

const notes = `Mitochondria: Organelles that produce ATP through cellular respiration.

Krebs cycle - Reactions in the mitochondrial matrix that oxidize acetyl-CoA.

Glycolysis: The breakdown of glucose into pyruvate.

What is ATP?
A molecule that stores and transfers energy in cells.`

describe('deck generation fallback', () => {
  it('turns terms and a question into cards without a model', () => {
    const result = generateFromText(notes, { language: 'en' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.cards.length).toBeGreaterThanOrEqual(4)
    expect(result.cards.some((card) => /mitochondria/i.test(card.front))).toBe(true)
    const atp = result.cards.find((card) => /ATP/.test(card.front))
    expect(atp?.back.toLowerCase()).toContain('energy')
  })

  it('builds the sample notes that the create screen can insert', () => {
    const result = generateFromText(SAMPLE_NOTES_EN, { language: 'en', title: 'Synapses' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.title).toBe('Synapses')
    expect(result.cards.length).toBeGreaterThanOrEqual(4)
    expect(result.cards.some((card) => /firewall|phishing|cia/i.test(`${card.front} ${card.back}`))).toBe(true)
    expect(result.cards.some((card) => /MFA/.test(card.front))).toBe(true)
  })

  it('parses the Spanish sample notes', () => {
    const result = generateFromText(SAMPLE_NOTES_ES, { language: 'es', title: 'Sinapsis' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.title).toBe('Sinapsis')
    expect(result.cards.some((card) => /MFA/i.test(card.front))).toBe(true)
  })

  it('rejects empty and too-short notes', () => {
    expect(generateFromText('   ', { language: 'es' })).toEqual({ ok: false, error: 'empty' })
    expect(generateFromText('Only one term: too little.', { language: 'en' })).toEqual({
      ok: false,
      error: 'too_short',
    })
  })

  it('does not invent a YouTube deck when no captions were provided', async () => {
    const result = await buildGeneration(
      { sourceType: 'youtube', language: 'en', youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ' },
      { resolveTitle: async () => 'Photosynthesis basics' },
    )
    expect(result).toEqual({ ok: false, error: 'captions' })
    if (result.ok) expect(result.cards).toHaveLength(0)
  })

  it('passes the deck title and resolved exam code into the model call', async () => {
    const seen: Array<{ title?: string; cert?: string }> = []
    const result = await buildGeneration(
      { sourceType: 'notes', language: 'en', text: notes, title: 'sc-100' },
      {
        completeWithLlm: async (input) => {
          seen.push({ title: input.title, cert: input.cert })
          return {
            title: 'sc-100',
            cards: [
              { front: 'One', back: 'First answer', explanation: 'From the source.' },
              { front: 'Two', back: 'Second answer', explanation: 'Also from the source.' },
              { front: 'Three', back: 'Third answer', explanation: 'Still from the source.' },
            ],
          }
        },
      },
    )
    expect(result.ok).toBe(true)
    expect(seen).toEqual([{ title: 'sc-100', cert: 'SC-100' }])
  })

  it('falls back locally when the model throws', async () => {
    const result = await buildGeneration(
      { sourceType: 'notes', language: 'en', text: notes, title: 'Cell biology' },
      {
        completeWithLlm: async () => {
          throw new Error('model unavailable')
        },
      },
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.fallback).toBe(true)
    expect(result.cards.length).toBeGreaterThanOrEqual(4)
  })

  it('cleans PDF noise and samples definitions, laws, and dates across a long document', () => {
    const noise = 'Biology Textbook\nPage 12\nChapter 1\nContents .......... 4\n'
    const gap = 'Note.\n'.repeat(8_000)
    const start = `${noise.repeat(4)}Photosynthesis: The process plants use to convert light into chemical energy.

photo-
synthesis keeps the hyphen join visible as photosynthesis later.

The Treaty of Paris was signed in 1783.
`
    const middle = `The Civil Rights Act of 1964 banned segregation in public accommodations.

La mitosis es el proceso mediante el cual una celula divide su nucleo.
`
    const end = `Glycolysis: The breakdown of glucose into pyruvate in the cytoplasm.

The Declaration of Independence was signed in 1776.
`
    const text = `${start}${gap}${middle}${gap}${end}`
    expect(text.length).toBeGreaterThan(65_000)
    const cleaned = cleanSourceText(text)
    expect(cleaned.toLowerCase()).toContain('photosynthesis')
    expect(cleaned).not.toMatch(/^Page 12$/m)
    expect(cleaned).not.toMatch(/Biology Textbook/)
    const result = generateFromText(text, { language: 'en', title: 'Survey' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const blob = result.cards.map((card) => `${card.front} ${card.back} ${card.explanation}`).join('\n')
    expect(blob).toMatch(/photosynthesis/i)
    expect(blob).toMatch(/Civil Rights Act of 1964|1964/i)
    expect(blob).toMatch(/glycolysis|1776/i)
    for (const card of result.cards) {
      expect(card.front.toLowerCase()).not.toBe(card.back.toLowerCase())
      expect(card.explanation.toLowerCase()).not.toBe(`${card.front}: ${card.back}`.toLowerCase())
    }
  })

  it('uses pasted captions as the YouTube source', async () => {
    const result = await buildGeneration({
      sourceType: 'youtube',
      language: 'es',
      youtubeUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
      text: SAMPLE_NOTES_EN,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.demo).toBe(false)
    expect(result.fallback).toBe(true)
    expect(result.cards.some((card) => /firewall|phishing|mfa/i.test(card.front))).toBe(true)
  })
})
