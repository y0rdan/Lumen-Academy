import { mapTopicToDomain } from '../data/certs'
import type { ExamQuestion, GuideSection, Locale, StudyGuide } from '../types'
import { isNearDuplicate, normalizeForDedupe } from './chunks'
import { seededShuffle } from './seed'

export interface PackCard {
  front: string
  back: string
  explanation: string
}

export interface StudyPack {
  examQuestions: ExamQuestion[]
  studyGuide: StudyGuide
}

export const EXAM_QUESTION_CAP = 20
const MAX_QUESTIONS = EXAM_QUESTION_CAP
const MAX_SECTIONS = 8

function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function clip(value: string, max: number): string {
  const clean = collapse(value)
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`
}

function stableId(prefix: string, text: string): string {
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `${prefix}_${(hash >>> 0).toString(36)}`
}

function cleanLine(line: string): string {
  return line
    .trim()
    .replace(/^[-*•]\s+/, '')
    .replace(/^\d+[.)]\s+/, '')
    .replace(/^#{1,3}\s+/, '')
    .replace(/\*\*/g, '')
    .trim()
}

function splitTerm(line: string): { term: string; definition: string } | null {
  const match = line.match(/^(.{2,80}?)\s*(?::|[–—-])\s+(.{4,})$/)
  if (!match) return null
  const term = collapse(match[1])
  const definition = collapse(match[2])
  if (term.length < 2 || definition.length < 4 || term.toLowerCase() === definition.toLowerCase()) return null
  return { term, definition }
}

function looksLikeQuestion(line: string): boolean {
  return /\?\s*$/.test(line) || /^(?:q|question|pregunta)\s*[:.)-]/i.test(line)
}

function isHeadingCandidate(raw: string): boolean {
  const text = raw.replace(/^#{1,3}\s+/, '').trim()
  if (text.length < 3 || text.length > 60) return false
  if (/[.!?]$/.test(text)) return false
  if (splitTerm(text)) return false
  if (/^#{1,3}\s+/.test(raw)) return true
  if (/^(?:chapter|cap[ií]tulo|section|secci[oó]n|unit|unidad|part|parte|tema)\b/i.test(text)) return true
  const words = text.split(/\s+/)
  return words.length <= 6 && !/\d{3,}/.test(text)
}

function looksLikeFormula(line: string): boolean {
  if (line.length < 3 || line.length > 180) return false
  if (/https?:\/\//i.test(line)) return false
  return /[=≈≠≤≥→]|formula|ecuaci[oó]n|\b(?:ATP|NADH|CO2|CO₂)\b.*\d|\d+\s*(?:ATP|NADH|kcal|mol)\b/i.test(line)
}

function chunk<T>(items: T[], size: number): T[][] {
  const groups: T[][] = []
  for (let index = 0; index < items.length; index += size) groups.push(items.slice(index, index + size))
  return groups
}

interface LooseTerm {
  term: string
  definition: string
  source: string
}

interface RawSection {
  title: string
  lines: string[]
}

function blocksOf(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
}

function parseOutline(text: string): { sections: RawSection[]; loose: LooseTerm[] } {
  const blocks = blocksOf(text)
  const sections: RawSection[] = []
  const loose: LooseTerm[] = []
  let current: RawSection | null = null

  const flush = () => {
    if (current && (current.title || current.lines.length > 0)) sections.push(current)
    current = null
  }

  for (let index = 0; index < blocks.length; index += 1) {
    const rawLines = blocks[index].split('\n').map((line) => line.trim()).filter(Boolean)
    const lines = rawLines.map(cleanLine).filter(Boolean)
    if (lines.length === 0) continue
    const heading = rawLines.length === 1 && isHeadingCandidate(rawLines[0]) && index < blocks.length - 1
    if (heading) {
      flush()
      current = { title: cleanLine(rawLines[0]), lines: [] }
      continue
    }
    const terms = lines.map((line) => splitTerm(line))
    if (terms.every((term) => term !== null)) {
      const packed = terms.filter((term): term is { term: string; definition: string } => term !== null)
      if (current) current.lines.push(...lines)
      else packed.forEach((term) => loose.push({ ...term, source: `${term.term}: ${term.definition}` }))
      continue
    }
    if (!current) current = { title: '', lines: [] }
    current.lines.push(...lines)
  }
  flush()
  return { sections, loose }
}

function sentences(lines: string[]): string[] {
  return lines
    .flatMap((line) => collapse(line).split(/(?<=[.!?])\s+/))
    .map((sentence) => collapse(sentence))
    .filter((sentence) => sentence.length >= 12)
}

function examTips(language: Locale, terms: string[], formulas: string[]): string[] {
  const tips: string[] = []
  if (terms[0]) {
    tips.push(
      language === 'es'
        ? `En el examen, define «${terms[0]}» antes de explicar el ejemplo.`
        : `On the exam, define “${terms[0]}” before you explain the example.`,
    )
  }
  if (formulas[0]) {
    tips.push(
      language === 'es' ? `Memoriza esta relación: ${formulas[0]}` : `Memorize this relationship: ${formulas[0]}`,
    )
  }
  if (terms[1]) {
    tips.push(
      language === 'es'
        ? `No confundas «${terms[0]}» con «${terms[1]}».`
        : `Do not mix up “${terms[0]}” and “${terms[1]}”.`,
    )
  }
  if (tips.length === 0) {
    tips.push(
      language === 'es'
        ? 'Tapa la nota clave y dilo con tus palabras. Si no sale, vuelve a esta sección.'
        : 'Cover the key note and say it back. If you cannot, review this section again.',
    )
  }
  return tips.slice(0, 3)
}

function sectionFrom(title: string, lines: string[], loose: LooseTerm[], language: Locale, index: number): GuideSection {
  const terms: LooseTerm[] = [...loose]
  const other: string[] = []
  for (const line of lines) {
    const term = splitTerm(line)
    if (term) terms.push({ ...term, source: line })
    else other.push(line)
  }
  const uniqueTerms: LooseTerm[] = []
  const seen = new Set<string>()
  for (const term of terms) {
    const key = term.term.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    uniqueTerms.push(term)
    if (uniqueTerms.length >= 6) break
  }
  const formulas = [...lines, ...uniqueTerms.map((term) => term.definition)].map(collapse).filter(looksLikeFormula).slice(0, 4)
  const takeaways = [
    ...uniqueTerms.map((term) => clip(`${term.term}: ${term.definition}`, 220)),
    ...sentences(other).map((sentence) => clip(sentence, 220)),
  ].slice(0, 5)
  const heading = title || uniqueTerms[0]?.term || (language === 'es' ? 'Notas clave' : 'Key notes')
  return {
    id: stableId('sec', `${heading}:${index}`),
    title: clip(heading, 80),
    takeaways: takeaways.length > 0 ? takeaways : [clip(lines[0] || heading, 220)],
    terms: uniqueTerms.map((term) => ({ term: clip(term.term, 80), definition: clip(term.definition, 280) })),
    formulas: [...new Set(formulas.map((formula) => clip(formula, 180)))],
    examTips: examTips(
      language,
      uniqueTerms.map((term) => term.term),
      formulas,
    ),
  }
}

function guideFromCards(cards: PackCard[], language: Locale, title: string): StudyGuide {
  const sections = cards.slice(0, MAX_SECTIONS).map((card, index) => {
    const heading = shortLabel(card.front) || title || coreTopic(language)
    return sectionFrom(heading, [`${heading}: ${collapse(card.back)}`], [], language, index)
  })
  return summarize(language, title, sections.length > 0 ? sections : [sectionFrom(title, [], [], language, 0)])
}

function summarize(language: Locale, title: string, sections: GuideSection[]): StudyGuide {
  const names = sections.map((section) => section.title).filter(Boolean).slice(0, 4)
  const topicList = names.join(', ')
  const summary =
    language === 'es'
      ? `Esta guía resume ${topicList || title || 'el material'}. Lee las notas clave y luego compruébalas en el simulador de examen.`
      : `This guide covers ${topicList || title || 'the source'}. Read the key notes, then test them in the exam simulator.`
  return { summary: clip(summary, 500), sections: sections.slice(0, MAX_SECTIONS) }
}

function coreTopic(language: Locale): string {
  return language === 'es' ? 'Ideas clave' : 'Core ideas'
}

function shortLabel(front: string): string {
  const text = collapse(front)
  const patterns = [
    /^what (?:do|does) (?:the |a |an )?(.{2,48}?) (?:do|release|need|mean|use|produce)\b/i,
    /^why (?:do|does) (?:the |a |an )?(.{2,48}?) (?:need|require|use|happen|matter)\b/i,
    /^how (?:do|does) (?:the |a |an )?(.{2,48}?) (?:make|work|happen|run)\b/i,
    /^what (?:is|are) (?:the |a |an )?(.{2,48}?)(?:\s+for|\?|$)/i,
    /^¿(?:qué|cual|cuál) (?:es|son|hace|hacen) (?:el |la |los |las )?(.{2,48}?)(?:\?|$)/i,
  ]
  const finish = (value: string) => {
    const clean = clip(value, 48)
    return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : clean
  }
  for (const pattern of patterns) {
    const match = text.match(pattern)
    if (match?.[1]) return finish(match[1])
  }
  return finish(text.replace(/[?¿]+$/g, ''))
}

function questionPrompt(front: string, language: Locale): string {
  const clean = collapse(front)
  if (looksLikeQuestion(clean)) return clip(clean, 280)
  return language === 'es' ? `¿Qué describe mejor «${clip(clean, 80)}»?` : `Which statement best describes ${clip(clean, 80)}?`
}

interface Fact {
  prompt: string
  answer: string
  explanation: string
  topic: string
}

function factsFromGuide(guide: StudyGuide, cards: PackCard[], language: Locale): Fact[] {
  const facts: Fact[] = []
  const seen = new Set<string>()
  const push = (fact: Fact) => {
    const key = fact.prompt.toLowerCase()
    if (seen.has(key) || fact.answer.length < 2) return
    seen.add(key)
    facts.push(fact)
  }
  for (const section of guide.sections) {
    for (const term of section.terms) {
      push({
        prompt: questionPrompt(language === 'es' ? `¿Qué es ${term.term}?` : `What is ${term.term}?`, language),
        answer: term.definition,
        explanation: `${term.term}: ${term.definition}`,
        topic: section.title || coreTopic(language),
      })
    }
    for (const takeaway of section.takeaways) {
      const term = splitTerm(takeaway)
      if (!term) continue
      push({
        prompt: questionPrompt(language === 'es' ? `¿Qué es ${term.term}?` : `What is ${term.term}?`, language),
        answer: term.definition,
        explanation: takeaway,
        topic: section.title || coreTopic(language),
      })
    }
  }
  for (const card of cards) {
    const blob = `${card.front} ${card.back}`.toLowerCase()
    const match = guide.sections.find((section) =>
      section.terms.some((term) => blob.includes(term.term.toLowerCase()) || blob.includes(term.definition.toLowerCase().slice(0, 40))),
    )
    push({
      prompt: questionPrompt(card.front, language),
      answer: collapse(card.back),
      explanation: collapse(card.explanation) || collapse(card.back),
      topic: match?.title || guide.sections[0]?.title || coreTopic(language),
    })
  }
  return facts.slice(0, MAX_QUESTIONS)
}

function filler(language: Locale, topic: string, index: number): string {
  const bank =
    language === 'es'
      ? [
          `Un detalle de otro tema, no de ${topic}.`,
          `Lo contrario de lo que dicen las notas sobre ${topic}.`,
          `Un ejemplo que el material no usa para ${topic}.`,
        ]
      : [
          `A detail from outside ${topic}, not what the notes say.`,
          `The reverse of the relationship the notes give for ${topic}.`,
          `An example the source does not use for ${topic}.`,
        ]
  return bank[index % bank.length]
}

/** Drops questions whose prompt or correct answer repeats an earlier one, so small decks never ask the same thing twice. */
export function dedupeExamQuestions(questions: ExamQuestion[]): ExamQuestion[] {
  const out: ExamQuestion[] = []
  const answers = new Set<string>()
  for (const question of questions) {
    const answer = question.choices.find((choice) => choice.id === question.correctChoiceId)?.text.trim().toLowerCase() ?? ''
    if (out.some((existing) => existing.id === question.id || isNearDuplicate(existing.prompt, question.prompt))) continue
    if (answer && answers.has(answer)) continue
    if (answer) answers.add(answer)
    out.push(question)
  }
  return out
}

export function buildExamQuestions(facts: Fact[], language: Locale): ExamQuestion[] {
  const answers = [...new Set(facts.map((fact) => collapse(fact.answer)).filter((answer) => answer.length >= 2))]
  const built = facts.slice(0, MAX_QUESTIONS).map((fact) => {
    const answer = clip(fact.answer, 280)
    const pool = answers.filter((item) => item.toLowerCase() !== answer.toLowerCase()).map((item) => clip(item, 280))
    const distractors = seededShuffle(pool, fact.prompt).filter((item, index, list) => list.indexOf(item) === index)
    let fillerIndex = 0
    while (distractors.length < 3 && fillerIndex < 6) {
      const extra = filler(language, fact.topic, fillerIndex)
      fillerIndex += 1
      if (extra.toLowerCase() !== answer.toLowerCase() && !distractors.includes(extra)) distractors.push(extra)
    }
    const id = stableId('q', fact.prompt)
    const choices = seededShuffle(
      [
        { id: `${id}:ok`, text: answer },
        ...distractors.slice(0, 3).map((text, index) => ({ id: `${id}:d${index}`, text })),
      ],
      `${fact.prompt}:choices`,
    ).slice(0, 4)
    while (choices.length < 4) {
      choices.push({ id: `${id}:p${choices.length}`, text: filler(language, fact.topic, choices.length) })
    }
    return {
      id,
      prompt: clip(fact.prompt, 300),
      choices,
      correctChoiceId: `${id}:ok`,
      explanation: clip(fact.explanation || answer, 500),
      topic: clip(fact.topic || coreTopic(language), 80),
    }
  })
  return dedupeExamQuestions(built)
}

export function buildStudyPack(options: { text: string; language: Locale; title?: string; cards?: PackCard[]; cert?: string }): StudyPack {
  const language = options.language === 'es' ? 'es' : 'en'
  const title = collapse(options.title ?? '')
  const cards = options.cards ?? []
  const parsed = parseOutline(options.text || '')
  let sections = parsed.sections
    .map((section, index) => sectionFrom(section.title, section.lines, [], language, index))
    .filter((section) => section.takeaways.length > 0 || section.terms.length > 0)
  if (parsed.loose.length > 0) {
    const groups = chunk(parsed.loose, 3).slice(0, MAX_SECTIONS)
    sections.push(
      ...groups.map((group, index) =>
        sectionFrom(
          group[0]?.term || title,
          group.map((term) => `${term.term}: ${term.definition}`),
          group,
          language,
          sections.length + index,
        ),
      ),
    )
  }
  sections = sections.slice(0, MAX_SECTIONS)
  const hasStructure = parsed.sections.some((section) => section.title) || parsed.loose.length > 0
  let studyGuide = hasStructure && sections.length > 0 ? summarize(language, title, sections) : null
  if (!studyGuide && cards.length > 0) studyGuide = guideFromCards(cards, language, title)
  if (!studyGuide) {
    studyGuide = summarize(language, title, [
      sectionFrom(title || coreTopic(language), options.text ? [options.text] : [], [], language, 0),
    ])
  }
  const built = buildExamQuestions(factsFromGuide(studyGuide, cards, language), language)
  const examQuestions = options.cert
    ? built.map((question, index) => ({
        ...question,
        topic: mapTopicToDomain(options.cert ?? '', `${question.topic} ${question.prompt} ${question.explanation}`, index, language) || question.topic,
      }))
    : built
  return { examQuestions, studyGuide }
}

export function isExamQuestion(value: ExamQuestion | null): value is ExamQuestion {
  if (!value) return false
  if (value.prompt.length < 8 || value.topic.length < 2 || value.explanation.length < 2) return false
  if (value.choices.length !== 4) return false
  const texts = new Set(value.choices.map((choice) => choice.text.toLowerCase()))
  if (texts.size !== 4) return false
  return value.choices.some((choice) => choice.id === value.correctChoiceId)
}

export function preferExam(model: ExamQuestion[] | undefined, local: ExamQuestion[]): ExamQuestion[] {
  const valid = mergeExamQuestions([(model ?? []).filter(isExamQuestion)])
  if (valid.length >= 3) return valid.slice(0, MAX_QUESTIONS)
  const merged = [...valid]
  for (const question of dedupeExamQuestions(local)) {
    if (!isExamQuestion(question) || merged.some((existing) => isNearDuplicate(existing.prompt, question.prompt))) continue
    merged.push(question)
    if (merged.length >= MAX_QUESTIONS) break
  }
  return merged
}

export function preferGuide(model: StudyGuide | null | undefined, local: StudyGuide): StudyGuide {
  if (!model || !model.summary.trim() || model.sections.length === 0) return local
  const sections = model.sections.filter((section) => section.title.trim() && (section.takeaways.length > 0 || section.terms.length > 0))
  if (sections.length === 0) return local
  return { summary: clip(model.summary, 500), sections: sections.slice(0, MAX_SECTIONS) }
}

export function mergeExamQuestions(groups: ExamQuestion[][], cap = MAX_QUESTIONS): ExamQuestion[] {
  const out: ExamQuestion[] = []
  const longest = groups.reduce((max, group) => Math.max(max, group.length), 0)
  for (let index = 0; index < longest && out.length < cap; index += 1) {
    for (const group of groups) {
      const question = group[index]
      if (!question || !isExamQuestion(question)) continue
      if (out.some((existing) => isNearDuplicate(existing.prompt, question.prompt))) continue
      out.push(question)
      if (out.length >= cap) break
    }
  }
  return out
}

export function mergeStudyGuides(guides: Array<StudyGuide | null | undefined>): StudyGuide | null {
  const usable = guides.filter((guide): guide is StudyGuide => Boolean(guide && guide.summary.trim() && guide.sections.length > 0))
  if (usable.length === 0) return null
  const sections: GuideSection[] = []
  const seen = new Set<string>()
  for (const guide of usable) {
    for (const section of guide.sections) {
      const key = section.title.trim().toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      sections.push(section)
      if (sections.length >= MAX_SECTIONS) break
    }
    if (sections.length >= MAX_SECTIONS) break
  }
  if (sections.length === 0) return null
  return { summary: clip(usable[0].summary, 500), sections }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

function stringList(value: unknown, max: number, itemMax: number): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const text = clip(item, itemMax)
    if (text.length < 2) continue
    out.push(text)
    if (out.length >= max) break
  }
  return out
}

export function readModelExtras(value: unknown): { examQuestions: ExamQuestion[]; studyGuide: StudyGuide | null } {
  const record = asRecord(value)
  if (!record) return { examQuestions: [], studyGuide: null }
  const examQuestions: ExamQuestion[] = []
  const rawQuestions = Array.isArray(record.examQuestions) ? record.examQuestions : []
  for (const item of rawQuestions) {
    const question = asRecord(item)
    if (!question || typeof question.prompt !== 'string') continue
    const prompt = clip(question.prompt, 300)
    const choiceSource = Array.isArray(question.choices) ? question.choices : []
    const texts: string[] = []
    for (const choice of choiceSource) {
      const text = typeof choice === 'string' ? choice : typeof asRecord(choice)?.text === 'string' ? String(asRecord(choice)?.text) : ''
      const clean = clip(text, 280)
      if (clean.length < 2 || texts.some((existing) => existing.toLowerCase() === clean.toLowerCase())) continue
      texts.push(clean)
    }
    if (texts.length !== 4 || prompt.length < 8) continue
    if (typeof question.correctIndex !== 'number' || !Number.isInteger(question.correctIndex)) continue
    const correctIndex = question.correctIndex
    if (correctIndex < 0 || correctIndex >= texts.length) continue
    const correctText = texts[correctIndex] ?? ''
    if (!correctText || isNearDuplicate(correctText, prompt) || normalizeForDedupe(correctText) === normalizeForDedupe(prompt)) continue
    const id = stableId('q', prompt)
    const choices = texts.map((text, index) => ({ id: index === correctIndex ? `${id}:ok` : `${id}:d${index}`, text }))
    const explanation = typeof question.explanation === 'string' ? clip(question.explanation, 500) : texts[correctIndex]
    const topic = typeof question.topic === 'string' && question.topic.trim() ? clip(question.topic, 80) : 'Core ideas'
    const built: ExamQuestion = {
      id,
      prompt,
      choices,
      correctChoiceId: `${id}:ok`,
      explanation: explanation || texts[correctIndex],
      topic,
    }
    if (isExamQuestion(built) && !examQuestions.some((existing) => isNearDuplicate(existing.prompt, built.prompt))) {
      examQuestions.push(built)
    }
    if (examQuestions.length >= MAX_QUESTIONS) break
  }

  const guideRecord = asRecord(record.studyGuide)
  let studyGuide: StudyGuide | null = null
  if (guideRecord && typeof guideRecord.summary === 'string') {
    const sections: GuideSection[] = []
    const rawSections = Array.isArray(guideRecord.sections) ? guideRecord.sections : []
    for (const item of rawSections) {
      const section = asRecord(item)
      if (!section || typeof section.title !== 'string' || !section.title.trim()) continue
      const terms: Array<{ term: string; definition: string }> = []
      if (Array.isArray(section.terms)) {
        for (const termValue of section.terms) {
          const term = asRecord(termValue)
          if (!term || typeof term.term !== 'string' || typeof term.definition !== 'string') continue
          const name = clip(term.term, 80)
          const definition = clip(term.definition, 280)
          if (name.length < 2 || definition.length < 2) continue
          terms.push({ term: name, definition })
          if (terms.length >= 6) break
        }
      }
      const takeaways = stringList(section.takeaways, 5, 220)
      if (takeaways.length === 0 && terms.length === 0) continue
      const title = clip(section.title, 80)
      sections.push({
        id: stableId('sec', title),
        title,
        takeaways: takeaways.length > 0 ? takeaways : terms.slice(0, 3).map((term) => `${term.term}: ${term.definition}`),
        terms,
        formulas: stringList(section.formulas, 4, 180),
        examTips: stringList(section.examTips, 3, 240),
      })
      if (sections.length >= MAX_SECTIONS) break
    }
    if (sections.length > 0) studyGuide = { summary: clip(guideRecord.summary, 500), sections }
  }
  return { examQuestions, studyGuide }
}

export function ensurePack(deck: {
  title: string
  language: Locale
  cards: PackCard[]
  examQuestions?: ExamQuestion[]
  studyGuide?: StudyGuide | null
}): StudyPack {
  const storedExam = (deck.examQuestions ?? []).filter(isExamQuestion)
  const storedGuide = deck.studyGuide && deck.studyGuide.sections.length > 0 ? deck.studyGuide : null
  if (storedExam.length >= 3 && storedGuide) return { examQuestions: storedExam, studyGuide: storedGuide }
  const text = deck.cards.map((card) => `${card.front}\n${card.back}\n${card.explanation}`).join('\n\n')
  const built = buildStudyPack({ text, language: deck.language, title: deck.title, cards: deck.cards })
  return {
    examQuestions: storedExam.length >= 3 ? storedExam : built.examQuestions,
    studyGuide: storedGuide ?? built.studyGuide,
  }
}
