import { resolveCert } from '../data/certs'
import type { ExamQuestion, Locale, StudyGuide } from '../types'
import { interleaveCards } from './chunks'
import { PRO_INPUT_CAP } from './pricing'
import { buildStudyPack, preferExam, preferGuide } from './studyPack'

export interface GeneratedCard {
  front: string
  back: string
  explanation: string
}

export type SourceType = 'notes' | 'pdf' | 'txt' | 'youtube'

export interface GenerateInput {
  sourceType: SourceType
  text?: string
  youtubeUrl?: string
  title?: string
  cert?: string
  language: Locale
}

export interface GenerateSuccess {
  ok: true
  demo: boolean
  fallback: boolean
  truncated: boolean
  quotaExceeded?: boolean
  signInRequired?: boolean
  offlineFallback?: boolean
  modelTier?: 'pro' | 'standard'
  title: string
  description: string
  cards: GeneratedCard[]
  sourceLabel: string
  language: Locale
  sourceType: SourceType
  examQuestions: ExamQuestion[]
  studyGuide: StudyGuide
}

export interface GenerateFailure {
  ok: false
  detail?: string
  error: 'empty' | 'too_short' | 'bad_url' | 'invalid' | 'too_long' | 'disabled' | 'rate_limited' | 'quota' | 'captions' | 'sign_in_required' | 'ai_failed'
}

export type GenerateResult = GenerateSuccess | GenerateFailure

const MAX_CHARS = PRO_INPUT_CAP
const MIN_CARDS = 3
const MAX_CARDS = 16

function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function cleanLine(line: string): string {
  return line
    .trim()
    .replace(/^[-*•]\s+/, '')
    .replace(/^\d+[.)]\s+/, '')
    .replace(/\*\*/g, '')
    .trim()
}

const TERM_PATTERNS = [/^(.{2,80}?):\s+(.{4,})$/, /^(.{2,80}?)\s+[–—]\s+(.{4,})$/, /^(.{2,80}?)\s+-\s+(.{4,})$/]

function splitTerm(line: string): { front: string; back: string } | null {
  for (const pattern of TERM_PATTERNS) {
    const match = line.match(pattern)
    if (!match) continue
    const front = collapse(match[1])
    const back = collapse(match[2])
    if (front.length >= 2 && back.length >= 4 && front.toLowerCase() !== back.toLowerCase()) {
      return { front, back }
    }
  }
  return null
}

function looksLikeQuestion(line: string): boolean {
  return /\?\s*$/.test(line) || /^(?:q|question|pregunta)\s*[:.)-]/i.test(line)
}

function stripQuestionLabel(line: string): string {
  return collapse(line.replace(/^(?:q|question|pregunta)\s*[:.)-]\s*/i, ''))
}

function stripAnswerLabel(line: string): string {
  return collapse(line.replace(/^(?:a|answer|respuesta)\s*[:.)-]\s*/i, ''))
}

const DEFINITIONS: Array<{ pattern: RegExp; language: Locale }> = [
  { pattern: /^(.{2,70}?)\s+(is|are|means|was|were)\s+(.{8,})$/i, language: 'en' },
  { pattern: /^(.{2,80}?)\s+(es|son|significa|fue|fueron)\s+(.{8,})$/i, language: 'es' },
]

function definitional(sentence: string): { front: string; back: string } | null {
  const clean = collapse(sentence).replace(/[.]+$/, '')
  for (const entry of DEFINITIONS) {
    const match = clean.match(entry.pattern)
    if (!match) continue
    const subject = collapse(match[1])
    const verb = match[2].toLowerCase()
    const rest = collapse(match[3])
    if (subject.length < 2 || subject.length > 70 || rest.length < 8) continue
    const plural = verb === 'are' || verb === 'were' || verb === 'son' || verb === 'fueron'
    const front =
      entry.language === 'es'
        ? `¿Qué ${plural ? 'son' : 'es'} ${subject.replace(/^¿/, '')}?`
        : `What ${plural ? 'are' : 'is'} ${subject}?`
    return { front, back: rest }
  }
  return null
}

function cloze(sentence: string, language: Locale): GeneratedCard | null {
  const clean = collapse(sentence)
  const words = clean.split(' ')
  if (words.length < 8) return null
  const start = Math.min(words.length - 4, Math.max(2, Math.floor(words.length / 3)))
  const span = words.slice(start, start + 3).join(' ')
  const promptWords = words.slice()
  promptWords.splice(start, 3, '______')
  const front =
    language === 'es'
      ? `Completa el espacio: ${promptWords.join(' ')}`
      : `Fill in the blank: ${promptWords.join(' ')}`
  return { front, back: span, explanation: clean }
}

function meaningfulExplanation(front: string, back: string, explanation: string, language: Locale): string {
  const clean = collapse(explanation)
  const echo = `${front}: ${back}`.toLowerCase()
  const swapped = `${back}: ${front}`.toLowerCase()
  const flat = `${front} ${back}`.toLowerCase()
  const lower = clean.toLowerCase()
  if (clean && lower !== echo && lower !== swapped && lower !== flat && lower !== front.toLowerCase() && lower !== back.toLowerCase()) {
    return clean
  }
  return language === 'es'
    ? `${back} La idea sale del texto de origen.`
    : `${back} This comes from the source text.`
}

function makeCard(front: string, back: string, explanation: string, language: Locale): GeneratedCard | null {
  const cleanFront = collapse(front)
  const cleanBack = collapse(back)
  if (cleanFront.length < 2 || cleanBack.length < 2) return null
  if (cleanFront.toLowerCase() === cleanBack.toLowerCase()) return null
  return {
    front: cleanFront.slice(0, 280),
    back: cleanBack.slice(0, 500),
    explanation: meaningfulExplanation(cleanFront, cleanBack, explanation, language).slice(0, 500),
  }
}

const STRUCTURAL = /^(?:chapter|cap[ií]tulo|section|secci[oó]n|unit|unidad|part|parte)\s+\d+\b/i

export function cleanSourceText(raw: string): string {
  let text = raw.replace(/\r\n/g, '\n').replace(/\u00ad/g, '')
  text = text.replace(/([A-Za-zÁÉÍÓÚÜÑáéíóúüñ])-\n\s*([A-Za-zÁÉÍÓÚÜÑáéíóúüñ])/g, '$1$2')
  const lines = text.split('\n')
  const counts = new Map<string, number>()
  for (const line of lines) {
    const key = line.trim().toLowerCase()
    if (key.length >= 6 && key.length <= 90) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const repeated = new Set([...counts.entries()].filter(([, count]) => count >= 3).map(([key]) => key))
  const kept = lines.flatMap((line) => {
    const trimmed = line.trim()
    if (!trimmed) return ['']
    if (repeated.has(trimmed.toLowerCase())) return []
    if (/^(?:page|p[aá]gina|p[aá]g\.?|p\.)\s*\d+$/i.test(trimmed)) return []
    if (/^[-–—]?\s*\d{1,4}\s*[-–—]?$/.test(trimmed)) return []
    if (/\.{3,}\s*\d+\s*$/.test(trimmed)) return []
    const withoutLabel = trimmed.replace(STRUCTURAL, '').replace(/^[:.\-–—]\s*/, '').trim()
    if (!withoutLabel) return []
    if (withoutLabel !== trimmed && STRUCTURAL.test(trimmed) && withoutLabel.length < 4) return []
    return [withoutLabel === trimmed ? line : withoutLabel]
  })
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export function sampleRegions(text: string): string[] {
  if (text.length <= 9_000) return [text]
  const size = Math.min(8_000, Math.max(2_000, Math.floor(text.length / 5)))
  const cuts = [0, Math.max(0, Math.floor(text.length / 2) - Math.floor(size / 2)), Math.max(0, text.length - size)]
  const seen = new Set<number>()
  const slices: string[] = []
  for (const cut of cuts) {
    if (seen.has(cut)) continue
    seen.add(cut)
    slices.push(text.slice(cut, cut + size))
  }
  return slices
}

const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre'

function sentencesOf(text: string): string[] {
  return text
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => collapse(sentence))
    .filter((sentence) => sentence.length >= 16 && sentence.length <= 420)
}

function extractKnowledgeCards(text: string, language: Locale): GeneratedCard[] {
  const cards: GeneratedCard[] = []
  for (const sentence of sentencesOf(text)) {
    const law = sentence.match(
      /\b(The\s+[A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,6}\s+(?:Act|Law|Treaty|Amendment|Code)(?:\s+of\s+\d{4})?)\b/,
    )
    const ley = sentence.match(/\b((?:La|El)\s+(?:Ley|Tratado|Artículo|Articulo)\s+[A-ZÁÉÍÓÚÜÑ0-9][\wÁÉÍÓÚÜÑáéíóúüñ0-9]*(?:\s+[A-ZÁÉÍÓÚÜÑ0-9][\wÁÉÍÓÚÜÑáéíóúüñ0-9]*){0,6})\b/)
    const lawName = law?.[1] || ley?.[1]
    if (lawName) {
      const after = collapse(sentence.slice(sentence.toLowerCase().indexOf(lawName.toLowerCase()) + lawName.length)).replace(/^[\s,;:–—-]+/, '')
      const card = after.length >= 8 ? makeCard(language === 'es' ? `¿Qué establece ${lawName}?` : `What did ${lawName.replace(/^The\s+/i, 'the ')} do?`, after.replace(/[.]+$/, ''), sentence, language) : null
      if (card) cards.push(card)
    }

    const dated = sentence.match(new RegExp(`^(.{6,120}?)\\s+(?:was|were|is|are|fue|fueron|es|son)\\s+(.{2,80}?)\\s+(?:in|on|en|el)\\s+((?:${MONTHS})\\s+\\d{1,2},?\\s+)?(\\d{3,4})\\b`, 'i'))
    if (dated) {
      const subject = collapse(dated[1]).replace(/^(?:the|a|an|el|la|los|las)\s+/i, '')
      const verb = collapse(dated[2])
      const when = collapse(`${dated[3] ?? ''}${dated[4]}`)
      const front = language === 'es' ? `¿Cuándo ${verb} ${subject}?` : `When was ${subject} ${verb}?`
      const card = makeCard(front, when, sentence, language)
      if (card) cards.push(card)
    }

    const process = sentence.match(/^(.{3,80}?)\s+(?:is the process|es el proceso)\s+(?:by which|of|that|mediante el cual|por el cual|de)\s+(.{8,220})$/i)
    if (process) {
      const name = collapse(process[1]).replace(/^(?:the|el|la)\s+/i, '')
      const rest = collapse(process[2]).replace(/[.]+$/, '')
      const card = makeCard(language === 'es' ? `¿Qué es ${name}?` : `What is ${name}?`, rest, sentence, language)
      if (card) cards.push(card)
    }
  }
  return cards
}

function parseCards(text: string, language: Locale): { cards: GeneratedCard[]; inferredTitle: string } {
  const blocks = text
    .replace(/\r\n/g, '\n')
    .replace(/\t/g, ' ')
    .trim()
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
  const cards: GeneratedCard[] = []
  const leftovers: string[] = []
  let inferredTitle = ''

  for (const block of blocks) {
    const rawLines = block.split('\n').map(cleanLine).filter(Boolean)
    if (rawLines.length === 0) continue
    if (rawLines.length === 1 && /^#{1,3}\s+/.test(block.trim())) {
      const title = block.trim().replace(/^#{1,3}\s+/, '')
      if (!inferredTitle) inferredTitle = title
      continue
    }

    const lines = rawLines.map((line) => line.replace(/^#{1,3}\s+/, ''))
    const termMatches = lines.map((line) => splitTerm(line))
    if (termMatches.every((match) => match !== null)) {
      termMatches.forEach((match, index) => {
        const card = makeCard(match!.front, match!.back, lines[index], language)
        if (card) cards.push(card)
      })
      continue
    }

    if (lines.length >= 2 && looksLikeQuestion(lines[0])) {
      const card = makeCard(stripQuestionLabel(lines[0]), stripAnswerLabel(lines.slice(1).join(' ')), block, language)
      if (card) cards.push(card)
      else leftovers.push(block)
      continue
    }

    if (lines.length === 1) {
      const defined = definitional(lines[0])
      const card = defined ? makeCard(defined.front, defined.back, lines[0], language) : null
      if (card) {
        cards.push(card)
        continue
      }
    }

    if (lines.length >= 2 && lines[0].length <= 80 && !/[.?]$/.test(lines[0]) && !looksLikeQuestion(lines[0])) {
      const card = makeCard(lines[0], lines.slice(1).join(' '), block, language)
      if (card) {
        cards.push(card)
        continue
      }
    }

    leftovers.push(block)
  }

  if (cards.length < 4) {
    for (const block of leftovers) {
      const sentences = collapse(block)
        .split(/(?<=[.!?])\s+/)
        .map((sentence) => sentence.trim())
        .filter(Boolean)
      for (const sentence of sentences.length > 0 ? sentences : [block]) {
        const defined = definitional(sentence)
        const card = defined ? makeCard(defined.front, defined.back, sentence, language) : cloze(sentence, language)
        if (card) cards.push(card)
        if (cards.length >= 8) break
      }
      if (cards.length >= 8) break
    }
  }

  const seen = new Set<string>()
  const unique: GeneratedCard[] = []
  for (const card of cards) {
    const key = card.front.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(card)
    if (unique.length >= MAX_CARDS) break
  }
  return { cards: unique, inferredTitle }
}

function fallbackTitle(language: Locale): string {
  return language === 'es' ? 'Mazo de estudio' : 'Study deck'
}

function describe(source: SourceType, count: number, language: Locale): string {
  if (language === 'es') {
    if (source === 'pdf') return `${count} tarjetas extraídas de tu PDF.`
    if (source === 'txt') return `${count} tarjetas extraídas de tu archivo.`
    if (source === 'youtube') return `${count} tarjetas a partir de los subtítulos del video.`
    return `${count} tarjetas extraídas de tus apuntes.`
  }
  if (source === 'pdf') return `${count} cards extracted from your PDF.`
  if (source === 'txt') return `${count} cards extracted from your file.`
  if (source === 'youtube') return `${count} cards from the video captions.`
  return `${count} cards extracted from your notes.`
}

export function generateFromText(
  text: string,
  options: { language: Locale; title?: string; cert?: string },
): { ok: true; title: string; cards: GeneratedCard[]; examQuestions: ExamQuestion[]; studyGuide: StudyGuide } | GenerateFailure {
  if (!text.trim()) return { ok: false, error: 'empty' }
  const cleaned = cleanSourceText(text)
  if (!cleaned.trim()) return { ok: false, error: 'empty' }
  const regions = sampleRegions(cleaned)
  let inferredTitle = ''
  const groups = regions.map((region) => {
    const parsed = parseCards(region, options.language)
    if (!inferredTitle && parsed.inferredTitle) inferredTitle = parsed.inferredTitle
    return [...extractKnowledgeCards(region, options.language), ...parsed.cards]
  })
  const cards = interleaveCards(groups, MAX_CARDS)
  if (cards.length < MIN_CARDS) return { ok: false, error: 'too_short' }
  const title = collapse(options.title || inferredTitle || fallbackTitle(options.language)).slice(0, 80)
  const pack = buildStudyPack({ text: cleaned, language: options.language, title, cards, cert: resolveCert(options.cert, title) })
  return { ok: true, title, cards, examQuestions: pack.examQuestions, studyGuide: pack.studyGuide }
}

export interface LlmDraft {
  title: string
  description?: string
  cards: GeneratedCard[]
  examQuestions?: ExamQuestion[]
  studyGuide?: StudyGuide | null
}

function withPack(
  base: Omit<GenerateSuccess, 'examQuestions' | 'studyGuide'>,
  text: string,
  model?: LlmDraft | null,
  cert?: string,
): GenerateSuccess {
  const local = buildStudyPack({ text, language: base.language, title: base.title, cards: base.cards, cert: resolveCert(cert, base.title) })
  return {
    ...base,
    examQuestions: preferExam(model?.examQuestions, local.examQuestions),
    studyGuide: preferGuide(model?.studyGuide, local.studyGuide),
  }
}

export interface GenerateTools {
  resolveTitle?: (url: string) => Promise<string | null>
  completeWithLlm?: (input: { text: string; language: Locale; title?: string; cert?: string }) => Promise<LlmDraft | null>
}

export async function buildGeneration(input: GenerateInput, tools: GenerateTools = {}): Promise<GenerateResult> {
  if (!input || (input.language !== 'en' && input.language !== 'es')) return { ok: false, error: 'invalid' }
  const language = input.language
  const sourceType = input.sourceType
  if (sourceType !== 'notes' && sourceType !== 'pdf' && sourceType !== 'txt' && sourceType !== 'youtube') {
    return { ok: false, error: 'invalid' }
  }
  if (sourceType === 'youtube') return { ok: false, error: 'disabled' }

  let text = typeof input.text === 'string' ? input.text.replace(/\r\n/g, '\n') : ''
  let truncated = false
  if (text.length > MAX_CHARS) {
    text = text.slice(0, MAX_CHARS)
    truncated = true
  }
  const requestedTitle = typeof input.title === 'string' ? input.title : ''
  const requestedCert = resolveCert(input.cert, requestedTitle)
  const sourceLabel = sourceType === 'pdf' ? 'PDF' : sourceType === 'txt' ? 'TXT' : ''

  const fromModel = async (titleHint: string, label: string): Promise<GenerateResult> => {
    const localFallback = (): GenerateResult => {
      const local = generateFromText(text, {
        language,
        title: requestedTitle || titleHint,
        cert: requestedCert,
      })
      if (!local.ok) {
        return { ok: false, error: 'ai_failed', detail: 'The AI provider failed and the local fallback could not build a usable study pack.' }
      }
      return withPack(
        {
          ok: true,
          demo: false,
          fallback: true,
          truncated,
          title: local.title,
          description: describe(sourceType, local.cards.length, language),
          cards: local.cards.slice(0, MAX_CARDS),
          sourceLabel: label,
          language,
          sourceType,
        },
        text,
        undefined,
        requestedCert,
      )
    }

    let model: LlmDraft | null = null
    try {
      model = tools.completeWithLlm
        ? await tools.completeWithLlm({ text, language, title: requestedTitle || titleHint, cert: requestedCert })
        : null
    } catch (error) {
      console.error('AI generation failed; using local fallback:', error)
      return localFallback()
    }

    if (!model || !Array.isArray(model.cards) || model.cards.length < MIN_CARDS) {
      console.error('AI returned no usable cards; using local fallback:', model && Array.isArray(model.cards) ? model.cards.length : 'no result')
      return localFallback()
    }

    return withPack(
      {
        ok: true,
        demo: false,
        fallback: false,
        truncated,
        title: collapse(requestedTitle || model.title || titleHint || fallbackTitle(language)).slice(0, 80),
        description: model.description || describe(sourceType, model.cards.length, language),
        cards: model.cards.slice(0, MAX_CARDS),
        sourceLabel: label,
        language,
        sourceType,
      },
      text,
      model,
      requestedCert,
    )
  }

  if (!text.trim()) return { ok: false, error: 'empty' }
  return fromModel(requestedTitle, sourceLabel)
}
