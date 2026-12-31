import { describe, expect, it } from 'vitest'
import { SAMPLE_NOTES_EN, SAMPLE_NOTES_ES } from '../data/samples'
import { buildGeneration, generateFromText } from './generate'
import { buildStudyPack, dedupeExamQuestions, mergeExamQuestions, mergeStudyGuides, readModelExtras } from './studyPack'

const formulaNotes = `Cellular respiration

Glycolysis: The breakdown of glucose into pyruvate in the cytoplasm.

Net ATP = 2 from glycolysis, before the mitochondria start.

Krebs cycle

Krebs cycle - Reactions in the mitochondrial matrix that oxidize acetyl-CoA.

The electron transport chain uses oxygen as the final electron acceptor.`

describe('local study guide and exam extractor', () => {
  it('builds a guide and four-choice exam questions from English notes', () => {
    const result = generateFromText(SAMPLE_NOTES_EN, { language: 'en', title: 'Synapses' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.studyGuide.summary.length).toBeGreaterThan(20)
    expect(result.studyGuide.sections.length).toBeGreaterThan(0)
    const blob = JSON.stringify(result.studyGuide)
    expect(blob.toLowerCase()).toMatch(/photosynthesis|chlorophyll|atp/)
    expect(result.studyGuide.sections.some((section) => section.takeaways.length > 0)).toBe(true)
    expect(result.studyGuide.sections.some((section) => section.terms.length > 0)).toBe(true)
    expect(result.studyGuide.sections.some((section) => section.examTips.length > 0)).toBe(true)
    expect(result.examQuestions.length).toBeGreaterThanOrEqual(4)
    for (const question of result.examQuestions) {
      expect(question.choices).toHaveLength(4)
      expect(new Set(question.choices.map((choice) => choice.text.toLowerCase())).size).toBe(4)
      expect(question.choices.some((choice) => choice.id === question.correctChoiceId)).toBe(true)
      expect(question.explanation.length).toBeGreaterThan(4)
      expect(question.topic.length).toBeGreaterThan(1)
      expect(question.choices.some((choice) => /outside|reverse of the relationship/i.test(choice.text))).toBe(false)
    }
  })

  it('builds the same pack in Spanish and keeps formulas as rules', () => {
    const spanish = generateFromText(SAMPLE_NOTES_ES, { language: 'es', title: 'Sinapsis' })
    expect(spanish.ok).toBe(true)
    if (!spanish.ok) return
    expect(spanish.studyGuide.summary).toMatch(/guía|examen/i)
    expect(spanish.examQuestions.some((question) => /¿/.test(question.prompt))).toBe(true)

    const noted = generateFromText(formulaNotes, { language: 'en', title: 'Respiration' })
    expect(noted.ok).toBe(true)
    if (!noted.ok) return
    expect(noted.studyGuide.sections.some((section) => /glycolysis|krebs/i.test(section.title))).toBe(true)
    expect(noted.studyGuide.sections.some((section) => section.formulas.some((formula) => /ATP\s*=\s*2/i.test(formula)))).toBe(true)
    expect(noted.studyGuide.sections.some((section) => section.examTips.length > 0)).toBe(true)
  })

  it('does not silently build a local pack when remote AI is unavailable', async () => {
    const result = await buildGeneration(
      { sourceType: 'notes', language: 'en', text: SAMPLE_NOTES_EN, title: 'Synapses' },
      { completeWithLlm: async () => null },
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error).toBe('ai_failed')
  })

  it('prefers model exam questions and guide, including a single call', async () => {
    const modelQuestion = {
      id: 'q_model',
      prompt: 'Where is the Krebs cycle located?',
      choices: [
        { id: 'q_model:ok', text: 'In the mitochondrial matrix' },
        { id: 'q_model:d1', text: 'In the nucleus' },
        { id: 'q_model:d2', text: 'On the cell membrane only' },
        { id: 'q_model:d3', text: 'Inside the ribosome' },
      ],
      correctChoiceId: 'q_model:ok',
      explanation: 'The notes place the Krebs cycle in the mitochondrial matrix.',
      topic: 'Krebs cycle',
    }
    const result = await buildGeneration(
      { sourceType: 'pdf', language: 'en', text: SAMPLE_NOTES_EN, title: 'Synapses' },
      {
        completeWithLlm: async () => ({
          title: 'Synapses',
          description: 'Model pack',
          cards: [
            { front: 'What is a synapse?', back: 'A junction between neurons', explanation: 'From the source.' },
            { front: 'What is myelin?', back: 'An insulating sheath', explanation: 'From the source.' },
            { front: 'What is plasticity?', back: 'Rewiring with practice', explanation: 'From the source.' },
          ],
          examQuestions: [modelQuestion, { ...modelQuestion, id: 'q2', prompt: 'What does myelin do in an axon?' }, { ...modelQuestion, id: 'q3', prompt: 'What is a neurotransmitter?' }],
          studyGuide: {
            summary: 'Model summary of synapses and signaling.',
            sections: [
              {
                id: 'sec_model',
                title: 'Synaptic signaling',
                takeaways: ['A synapse passes a signal to another cell.'],
                terms: [{ term: 'Synapse', definition: 'The junction where a neuron passes a signal.' }],
                formulas: [],
                examTips: ['Define synapse before the example.'],
              },
            ],
          },
        }),
      },
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.fallback).toBe(false)
    expect(result.examQuestions.some((question) => question.topic === 'Krebs cycle')).toBe(true)
    expect(result.studyGuide.summary).toMatch(/Model summary/)
    expect(result.studyGuide.sections[0]?.title).toBe('Synaptic signaling')
  })

  it('merges exam questions and guide sections from parallel chunks', () => {
    const first = readModelExtras({
      examQuestions: [
        {
          prompt: 'What is glycolysis?',
          choices: ['Splitting glucose', 'Copying DNA', 'Building a membrane', 'Storing fat'],
          correctIndex: 0,
          explanation: 'Glycolysis splits glucose.',
          topic: 'Glycolysis',
        },
      ],
      studyGuide: {
        summary: 'Energy from glucose.',
        sections: [{ title: 'Glycolysis', takeaways: ['It happens in the cytoplasm.'], terms: [], formulas: ['Net ATP = 2'], examTips: ['Memorize the ATP yield.'] }],
      },
    })
    const second = readModelExtras({
      examQuestions: [
        {
          prompt: 'Where does the Krebs cycle run?',
          choices: ['Nucleus', 'Cytosol only', 'Matrix', 'Cell wall'],
          correctIndex: 2,
          explanation: 'It runs in the matrix.',
          topic: 'Krebs cycle',
        },
      ],
      studyGuide: {
        summary: 'Later stages.',
        sections: [{ title: 'Krebs cycle', takeaways: ['It oxidizes acetyl-CoA.'], terms: [{ term: 'Acetyl-CoA', definition: 'Fuel for the cycle.' }], formulas: [], examTips: [] }],
      },
    })
    expect(second.examQuestions[0]?.choices.find((choice) => choice.id === second.examQuestions[0]?.correctChoiceId)?.text).toBe('Matrix')
    const questions = mergeExamQuestions([first.examQuestions, second.examQuestions])
    const guide = mergeStudyGuides([first.studyGuide, second.studyGuide])
    expect(questions.map((question) => question.topic)).toEqual(['Glycolysis', 'Krebs cycle'])
    expect(guide?.sections.map((section) => section.title)).toEqual(['Glycolysis', 'Krebs cycle'])
    expect(guide?.summary).toMatch(/glucose/)
  })

  it('drops questions with a missing or non-integer correctIndex and answers that repeat the prompt', () => {
    const extras = readModelExtras({
      examQuestions: [
        {
          prompt: 'What is glycolysis in cells?',
          choices: ['Splitting glucose', 'Copying DNA', 'Building a membrane', 'Storing fat'],
          explanation: 'Missing index.',
          topic: 'Glycolysis',
        },
        {
          prompt: 'Where does the Krebs cycle run?',
          choices: ['Matrix', 'Nucleus', 'Cytosol only', 'Cell wall'],
          correctIndex: 1.5,
          explanation: 'Not an integer.',
          topic: 'Krebs cycle',
        },
        {
          prompt: 'What is a firewall used for?',
          choices: ['What is a firewall used for?', 'A password manager', 'A warm site', 'A badge reader'],
          correctIndex: 0,
          explanation: 'Repeats the prompt.',
          topic: 'Network',
        },
        {
          prompt: 'Which pigment absorbs light for photosynthesis?',
          choices: ['Chlorophyll', 'Hemoglobin', 'Keratin', 'Collagen'],
          correctIndex: 0,
          explanation: 'Chlorophyll captures light.',
          topic: 'Photosynthesis',
        },
      ],
    })
    expect(extras.examQuestions).toHaveLength(1)
    expect(extras.examQuestions[0]?.prompt).toMatch(/pigment/)
  })

  it('drops near-duplicate exam prompts when merging chunks', () => {
    const first = readModelExtras({
      examQuestions: [
        {
          prompt: 'What is a firewall?',
          choices: ['A traffic filter', 'A password manager', 'A warm site', 'A badge reader'],
          correctIndex: 0,
          explanation: 'It filters traffic.',
          topic: 'Network',
        },
      ],
    })
    const second = readModelExtras({
      examQuestions: [
        {
          prompt: 'What is a firewall',
          choices: ['Filters traffic by policy', 'Stores passwords', 'A spare site', 'A door badge'],
          correctIndex: 0,
          explanation: 'Policy filter.',
          topic: 'Network',
        },
      ],
    })
    expect(mergeExamQuestions([first.examQuestions, second.examQuestions])).toHaveLength(1)
  })

  it('turns question-and-answer cards into short topic sections', () => {
    const pack = buildStudyPack({
      text: '',
      language: 'en',
      title: 'Cells',
      cards: [
        { front: 'What do mitochondria do in a eukaryotic cell?', back: 'They produce most of the cell ATP.', explanation: 'Mitochondria run respiration.' },
        { front: 'What does the Krebs cycle release?', back: 'Carbon dioxide and NADH.', explanation: 'The cycle is in the matrix.' },
        { front: 'Why does cellular respiration need oxygen?', back: 'Oxygen is the final electron acceptor.', explanation: 'The chain stops without it.' },
      ],
    })
    expect(pack.studyGuide.sections.map((section) => section.title)).toEqual(['Mitochondria', 'Krebs cycle', 'Cellular respiration'])
    expect(pack.examQuestions.every((question) => question.choices)).toBe(true)
    expect(new Set(pack.examQuestions.map((question) => question.topic))).toEqual(new Set(['Mitochondria', 'Krebs cycle', 'Cellular respiration']))
  })

  it('refuses a YouTube link that has no transcript instead of building placeholder notes', async () => {
    const result = await buildGeneration(
      { sourceType: 'youtube', language: 'es', youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ' },
      { resolveTitle: async () => 'Fotosíntesis' },
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error).toBe('disabled')
    expect(result).not.toHaveProperty('cards')
  })
})

describe('exam question dedupe', () => {
  it('never repeats a question in small decks', () => {
    const pack = buildStudyPack({
      text: 'Firewall: filters network traffic.\nFirewall: filters network traffic.\nMFA: needs two factors.',
      language: 'en',
      cards: [{ front: 'What is a firewall?', back: 'filters network traffic.', explanation: '' }],
    })
    const prompts = pack.examQuestions.map((q) => q.prompt.toLowerCase())
    expect(new Set(prompts).size).toBe(prompts.length)
    const answers = pack.examQuestions.map((q) => q.choices.find((c) => c.id === q.correctChoiceId)?.text.toLowerCase())
    expect(new Set(answers).size).toBe(answers.length)
    expect(dedupeExamQuestions([...pack.examQuestions, ...pack.examQuestions])).toHaveLength(pack.examQuestions.length)
  })
})
