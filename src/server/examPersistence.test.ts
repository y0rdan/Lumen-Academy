import { describe, expect, it } from 'vitest'
import { handleApi } from './handler'
import { D1Store, MemoryStore, type D1Database } from './store'

function cookiePair(response: Response): string {
  const raw = response.headers.get('set-cookie') ?? ''
  return raw.split(';')[0] ?? ''
}

const examQuestion = {
  id: 'q1',
  prompt: 'What do mitochondria produce?',
  choices: [
    { id: 'q1:ok', text: 'Most of the cell ATP' },
    { id: 'q1:d0', text: 'DNA only' },
    { id: 'q1:d1', text: 'Cellulose' },
    { id: 'q1:d2', text: 'Ribosomes' },
  ],
  correctChoiceId: 'q1:ok',
  explanation: 'Mitochondria run the Krebs cycle and the electron transport chain.',
  topic: 'Energy',
}

const studyGuide = {
  summary: 'How a cell releases energy from glucose.',
  sections: [
    {
      id: 'sec1',
      title: 'Energy',
      takeaways: ['Mitochondria produce most of the ATP.'],
      terms: [{ term: 'Glycolysis', definition: 'Glucose becomes pyruvate in the cytoplasm.' }],
      formulas: ['Net ATP = 2'],
      examTips: ['Define glycolysis before the ATP count.'],
    },
  ],
}

describe('exam and study guide persistence', () => {
  it('stores the guide, exam questions, attempts, and missed queue on the account', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const signup = await handleApi(
      new Request('http://lumen-academy.test/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'lumen-academy-pass-1' }),
      }),
      {},
      { store, now: () => now },
    )
    const cookie = cookiePair(signup)
    const created = await handleApi(
      new Request('http://lumen-academy.test/api/decks', {
        method: 'POST',
        headers: { cookie },
        body: JSON.stringify({
          id: 'deck-energy',
          title: 'Cellular energy',
          language: 'en',
          source: 'notes',
          cards: [{ id: 'c1', front: 'What do mitochondria do?', back: 'They produce ATP', explanation: 'From the notes.' }],
          examQuestions: [examQuestion],
          studyGuide,
        }),
      }),
      {},
      { store, now: () => now },
    )
    expect(created.status).toBe(201)
    const saved = (await created.json()) as { deck: { examQuestions: unknown[]; studyGuide: { summary: string } } }
    expect(saved.deck.examQuestions).toHaveLength(1)
    expect(saved.deck.studyGuide.summary).toMatch(/glucose/)

    const progress = await handleApi(
      new Request('http://lumen-academy.test/api/progress', {
        method: 'PUT',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          progress: {
            streak: 1,
            lastStudyDate: '2026-12-18',
            reviewsTotal: 0,
            againCount: 0,
            hardCount: 0,
            goodCount: 0,
            easyCount: 0,
            quizAttempts: [],
            examAttempts: [
              {
                id: 'exam-1',
                deckId: 'deck-energy',
                mode: 'timed',
                correct: 3,
                total: 4,
                durationMs: 120000,
                readiness: 62,
                topicStats: [{ topic: 'Energy', correct: 3, total: 4 }],
                missedIds: ['q1'],
                createdAt: '2026-12-18T12:00:00.000Z',
              },
            ],
            missed: [
              {
                id: 'deck-energy:q1',
                deckId: 'deck-energy',
                questionId: 'q1',
                prompt: examQuestion.prompt,
                choices: examQuestion.choices,
                correctChoiceId: examQuestion.correctChoiceId,
                explanation: examQuestion.explanation,
                topic: 'Energy',
                misses: 1,
                lastMissedAt: '2026-12-18T12:00:00.000Z',
              },
            ],
            masteredIds: [],
          },
        }),
      }),
      {},
      { store, now: () => now },
    )
    expect(progress.status).toBe(200)
    const listed = await handleApi(new Request('http://lumen-academy.test/api/decks', { headers: { cookie } }), {}, { store, now: () => now })
    const body = (await listed.json()) as {
      decks: Array<{ id: string; studyGuide: { sections: unknown[] }; examQuestions: unknown[] }>
      progress: { examAttempts: Array<{ readiness: number }>; missed: unknown[] }
    }
    expect(body.decks[0]?.examQuestions).toHaveLength(1)
    expect(body.decks[0]?.studyGuide.sections).toHaveLength(1)
    expect(body.progress.examAttempts[0]?.readiness).toBe(62)
    expect(body.progress.missed).toHaveLength(1)

    const cleared = await handleApi(
      new Request('http://lumen-academy.test/api/progress', {
        method: 'PUT',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          progress: {
            streak: 1,
            lastStudyDate: '2026-12-18',
            reviewsTotal: 0,
            againCount: 0,
            hardCount: 0,
            goodCount: 0,
            easyCount: 0,
            quizAttempts: [],
            examAttempts: body.progress.examAttempts,
            missed: [],
            masteredIds: ['deck-energy:q1'],
          },
        }),
      }),
      {},
      { store, now: () => now },
    )
    const clearedBody = (await cleared.json()) as { progress: { missed: unknown[]; masteredIds: string[] } }
    expect(clearedBody.progress.missed).toEqual([])
    expect(clearedBody.progress.masteredIds).toContain('deck-energy:q1')
  })

  it('keeps another account from reading the exam pack', async () => {
    const store = new MemoryStore()
    const signup = (email: string) =>
      handleApi(
        new Request('http://lumen-academy.test/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({ email, password: 'lumen-academy-pass-1' }),
        }),
        {},
        { store, now: () => 1_700_000_000_000 },
      )
    const ada = cookiePair(await signup('ada@example.com'))
    const bea = cookiePair(await signup('bea@example.com'))
    await handleApi(
      new Request('http://lumen-academy.test/api/decks', {
        method: 'POST',
        headers: { cookie: ada },
        body: JSON.stringify({
          id: 'deck-ada',
          title: 'Private',
          language: 'en',
          source: 'notes',
          cards: [{ id: 'c1', front: 'Term', back: 'Meaning', explanation: 'Notes.' }],
          examQuestions: [examQuestion],
          studyGuide,
        }),
      }),
      {},
      { store, now: () => 1_700_000_000_000 },
    )
    const hidden = await handleApi(new Request('http://lumen-academy.test/api/decks', { headers: { cookie: bea } }), {}, { store, now: () => 1_700_000_000_000 })
    expect(await hidden.json()).toMatchObject({ decks: [] })
  })

  it('writes exam columns and missed rows in D1', async () => {
    const sqls: string[] = []
    const db: D1Database = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              async first() {
                sqls.push(sql)
                return null
              },
              async all() {
                sqls.push(sql)
                return { results: [] }
              },
              async run() {
                sqls.push(`${sql} :: ${JSON.stringify(values)}`)
                return { success: true }
              },
            }
          },
        }
      },
    }
    const store = new D1Store(db)
    await store.insertDeck({
      id: 'deck-1',
      userId: 'user-a',
      title: 'Energy',
      description: '',
      language: 'en',
      source: 'notes',
      sourceLabel: '',
      cert: 'SY0-701',
      demo: false,
      createdAt: '2026-12-18T00:00:00.000Z',
      cards: [
        {
          id: 'c1',
          front: 'ATP',
          back: 'Energy currency',
          explanation: 'Cells use it.',
          ease: 2.5,
          interval: 0,
          repetitions: 0,
          due: '2026-12-18',
          lapses: 0,
        },
      ],
      examQuestions: [examQuestion],
      studyGuide,
    })
    await store.saveProgress('user-a', {
      streak: 1,
      lastStudyDate: '2026-12-18',
      reviewsTotal: 0,
      againCount: 0,
      hardCount: 0,
      goodCount: 0,
      easyCount: 0,
      quizAttempts: [],
      examAttempts: [
        {
          id: 'exam-1',
          deckId: 'deck-1',
          mode: 'practice',
          correct: 1,
          total: 1,
          durationMs: 1000,
          readiness: 40,
          topicStats: [{ topic: 'Energy', correct: 1, total: 1 }],
          missedIds: [],
          createdAt: '2026-12-18T00:00:00.000Z',
        },
      ],
      missed: [
        {
          id: 'deck-1:q1',
          deckId: 'deck-1',
          questionId: 'q1',
          prompt: examQuestion.prompt,
          choices: examQuestion.choices,
          correctChoiceId: examQuestion.correctChoiceId,
          explanation: examQuestion.explanation,
          topic: 'Energy',
          misses: 1,
          lastMissedAt: '2026-12-18T00:00:00.000Z',
        },
      ],
      masteredIds: [],
    })
    const joined = sqls.join('\n')
    expect(joined).toContain('study_guide')
    expect(joined).toContain('exam_questions')
    expect(joined).toContain('INSERT INTO exam_attempts')
    expect(joined).toContain('INSERT INTO missed_questions')
    expect(joined).toContain('exam_attempts_json')
  })
})
