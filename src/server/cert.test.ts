import { describe, expect, it } from 'vitest'
import { handleApi } from './handler'
import { MemoryStore } from './store'
import { EXAM_QUESTION_CAP } from '../lib/studyPack'

function cookiePair(response: Response): string {
  const raw = response.headers.get('set-cookie') ?? ''
  return raw.split(';')[0] ?? ''
}

function examQuestion(index: number) {
  const id = `q${index}`
  return {
    id,
    prompt: `Scenario ${index}: which control should the analyst apply first?`,
    choices: [0, 1, 2, 3].map((choice) => ({
      id: choice === 0 ? `${id}:ok` : `${id}:d${choice}`,
      text: `Option ${index}-${choice}`,
    })),
    correctChoiceId: `${id}:ok`,
    explanation: 'The source names this control.',
    topic: 'Security Operations',
  }
}

describe('deck certification field', () => {
  it('stores a known exam code on the deck and blanks an unknown one', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const signup = await handleApi(
      new Request('http://aegis-academy.test/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'aegis-academy-pass-1' }),
      }),
      {},
      { store, now: () => now },
    )
    const cookie = cookiePair(signup)
    expect(cookie.startsWith('aegis-academy_session=')).toBe(true)

    const created = await handleApi(
      new Request('http://aegis-academy.test/api/decks', {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          id: 'deck-sec',
          title: 'Security+ notes',
          language: 'en',
          source: 'notes',
          cert: 'SY0-701',
          cards: [{ id: 'c1', front: 'What is phishing?', back: 'A social engineering attack', explanation: 'It steals credentials.' }],
          examQuestions: Array.from({ length: EXAM_QUESTION_CAP + 3 }, (_, index) => examQuestion(index + 1)),
        }),
      }),
      {},
      { store, now: () => now },
    )
    expect(created.status).toBe(201)
    const saved = (await created.json()) as { deck: { cert: string; examQuestions: unknown[] } }
    expect(saved.deck.cert).toBe('SY0-701')
    expect(saved.deck.examQuestions).toHaveLength(EXAM_QUESTION_CAP)

    const unknown = await handleApi(
      new Request('http://aegis-academy.test/api/decks', {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          id: 'deck-other',
          title: 'Unlisted exam',
          language: 'en',
          source: 'notes',
          cert: 'BIO-101',
          cards: [{ id: 'c2', front: 'What is a firewall?', back: 'A traffic filter', explanation: 'It enforces policy.' }],
        }),
      }),
      {},
      { store, now: () => now },
    )
    expect(unknown.status).toBe(201)
    const blank = (await unknown.json()) as { deck: { cert: string } }
    expect(blank.deck.cert).toBe('')

    const listed = await handleApi(new Request('http://aegis-academy.test/api/decks', { headers: { cookie } }), {}, { store, now: () => now })
    const body = (await listed.json()) as { decks: Array<{ id: string; cert: string; examQuestions: unknown[] }> }
    const security = body.decks.find((deck) => deck.id === 'deck-sec')
    expect(security?.cert).toBe('SY0-701')
    expect(security?.examQuestions).toHaveLength(EXAM_QUESTION_CAP)
  })
})
