export type Locale = 'en' | 'es'
export type Plan = 'free' | 'pro'
export type DeckSource = 'starter' | 'notes' | 'pdf' | 'txt' | 'youtube' | 'test'
export type Grade = 'again' | 'hard' | 'good' | 'easy'

export interface Card {
  id: string
  front: string
  back: string
  explanation: string
  ease: number
  interval: number
  repetitions: number
  due: string
  lapses: number
}

export interface ExamChoice {
  id: string
  text: string
}

export interface ExamQuestion {
  id: string
  prompt: string
  choices: ExamChoice[]
  correctChoiceId: string
  explanation: string
  topic: string
}

export interface GuideTerm {
  term: string
  definition: string
}

export interface GuideSection {
  id: string
  title: string
  takeaways: string[]
  terms: GuideTerm[]
  formulas: string[]
  examTips: string[]
}

export interface StudyGuide {
  summary: string
  sections: GuideSection[]
}

export interface TopicStat {
  topic: string
  correct: number
  total: number
}

export type ExamMode = 'practice' | 'timed'

export interface ExamAttempt {
  id: string
  deckId: string | null
  mode: ExamMode
  correct: number
  total: number
  durationMs: number
  readiness: number
  topicStats: TopicStat[]
  missedIds: string[]
  createdAt: string
}

export interface MissedQuestion {
  id: string
  deckId: string
  questionId: string
  prompt: string
  choices: ExamChoice[]
  correctChoiceId: string
  explanation: string
  topic: string
  misses: number
  lastMissedAt: string
}

export interface Deck {
  id: string
  title: string
  description: string
  language: Locale
  source: DeckSource
  sourceLabel: string
  cert: string
  demo: boolean
  createdAt: string
  cards: Card[]
  examQuestions?: ExamQuestion[]
  studyGuide?: StudyGuide | null
}

export interface QuizAttempt {
  id: string
  deckId: string | null
  correct: number
  total: number
  durationMs: number
  createdAt: string
}

export interface Progress {
  streak: number
  longestStreak?: number
  lastStudyDate: string | null
  reviewsTotal: number
  againCount: number
  hardCount: number
  goodCount: number
  easyCount: number
  quizAttempts: QuizAttempt[]
  examAttempts?: ExamAttempt[]
  missed?: MissedQuestion[]
  masteredIds?: string[]
}

export interface Settings {
  language: Locale
  plan: Plan
}

export interface Snapshot {
  decks: Deck[]
  progress: Progress
  settings: Settings
}

export interface Session {
  userId: string
  email: string | null
  mode: 'guest' | 'supabase' | 'account'
  plan?: Plan
  planStatus?: string
}
