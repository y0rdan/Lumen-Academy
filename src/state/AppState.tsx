import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createAuthAdapter, guestSession } from '../auth'
import { createSeed } from '../data/samples'
import { fetchMe, startCheckout, syncGuest, signOut as apiSignOut, type AccountUser } from '../lib/accountApi'
import { shouldResumeCheckout } from '../lib/checkoutResume'
import { nextStreak, todayISO } from '../lib/dates'
import { DeckLimitError, assertCanAdd } from '../lib/limits'
import { isNativeApp } from '../lib/native'
import { DEFAULT_PRICE_ID, type PriceId } from '../lib/pricing'
import type { MessageKey } from '../i18n'
import { clearMissed, recordMisses } from '../lib/missed'
import { gradeCard } from '../lib/sm2'
import { AccountRepository } from '../storage/accountRepository'
import { peekLocalSnapshot } from '../storage/localRepository'
import { createRepository, type StorageMode } from '../storage'
import type { StudyRepository } from '../storage/types'
import type { Card, Deck, ExamAttempt, Grade, Locale, MissedQuestion, Plan, Progress, QuizAttempt, Session, Snapshot } from '../types'

export interface StudyOutcome {
  quiz?: QuizAttempt
  exam?: ExamAttempt
  addMissed?: MissedQuestion[]
  clearMissed?: Array<{ deckId: string; questionId: string }>
}

export type AuthView = 'signin' | 'signup' | 'forgot' | 'reset' | 'account'

interface AppValue {
  ready: boolean
  error: boolean
  reload: () => void
  mode: StorageMode
  session: Session
  decks: Deck[]
  progress: Progress
  locale: Locale
  plan: Plan
  upgradeOpen: boolean
  upgradePrice: PriceId
  checkoutIntent: PriceId | null
  checkoutResuming: boolean
  upgradeCheckoutError: MessageKey | null
  authOpen: boolean
  authView: AuthView
  resetToken: string
  notice: string | null
  openUpgrade: (priceId?: PriceId) => void
  closeUpgrade: () => void
  rememberCheckoutIntent: (priceId: PriceId) => void
  clearCheckoutIntent: () => void
  openAuth: (view?: AuthView, token?: string) => void
  closeAuth: () => void
  clearNotice: () => void
  setLanguage: (locale: Locale) => void
  adoptAccount: (user: AccountUser) => Promise<void>
  signOutAccount: () => Promise<void>
  addDeck: (deck: Deck) => Promise<'ok' | 'limit'>
  deleteDeck: (id: string) => Promise<void>
  renameDeck: (id: string, title: string) => Promise<void>
  resetProgress: () => Promise<void>
  grade: (deckId: string, cardId: string, grade: Grade) => { interval: number; due: string }
  recordQuiz: (attempt: QuizAttempt) => void
  recordOutcome: (outcome: StudyOutcome) => void
  resetDemo: () => Promise<void>
}

const AppContext = createContext<AppValue | null>(null)

const emptyProgress: Progress = {
  streak: 0,
  longestStreak: 0,
  lastStudyDate: null,
  reviewsTotal: 0,
  againCount: 0,
  hardCount: 0,
  goodCount: 0,
  easyCount: 0,
  quizAttempts: [],
  examAttempts: [],
  missed: [],
  masteredIds: [],
}

const LANGUAGE_PREFERENCE_KEY = 'lumen-academy.language-preference.v1'

function applyBrowserLanguage(snapshot: Snapshot): Snapshot {
  const preference = localStorage.getItem(LANGUAGE_PREFERENCE_KEY)
  if (preference === 'manual') return snapshot

  // Preserve an existing Spanish choice from before automatic detection was added.
  if (snapshot.settings.language === 'es') {
    localStorage.setItem(LANGUAGE_PREFERENCE_KEY, 'manual')
    return snapshot
  }

  const browserLanguages = [...(navigator.languages ?? []), navigator.language].filter(Boolean)
  const preferredLanguage = browserLanguages.find((language) => /^(?:es|en)(?:[-_]|$)/i.test(language))
  const locale: Locale = preferredLanguage && /^es(?:[-_]|$)/i.test(preferredLanguage) ? 'es' : 'en'
  return snapshot.settings.language === locale
    ? snapshot
    : { ...snapshot, settings: { ...snapshot.settings, language: locale } }
}

function hydrate(snapshot: Snapshot): Snapshot {
  return {
    ...snapshot,
    // The sample deck only lives on the demo page, never in a user's library.
    decks: snapshot.decks.filter((deck) => deck.source !== 'starter'),
    progress: {
      ...snapshot.progress,
      examAttempts: snapshot.progress.examAttempts ?? [],
      longestStreak: Math.max(snapshot.progress.longestStreak ?? 0, snapshot.progress.streak),
      missed: snapshot.progress.missed ?? [],
      masteredIds: snapshot.progress.masteredIds ?? [],
    },
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [mode, setMode] = useState<StorageMode>('local')
  const [session, setSession] = useState<Session>(guestSession())
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(false)
  const [upgradeOpen, setUpgradeOpen] = useState(false)
  const [upgradePrice, setUpgradePrice] = useState<PriceId>(DEFAULT_PRICE_ID)
  const [checkoutIntent, setCheckoutIntent] = useState<PriceId | null>(null)
  const [checkoutResuming, setCheckoutResuming] = useState(false)
  const [upgradeCheckoutError, setUpgradeCheckoutError] = useState<MessageKey | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [authView, setAuthView] = useState<AuthView>('signin')
  const [resetToken, setResetToken] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [loadId, setLoadId] = useState(0)
  const snapshotRef = useRef<Snapshot | null>(null)
  const repoRef = useRef<StudyRepository | null>(null)

  const commit = (next: Snapshot) => {
    snapshotRef.current = next
    setSnapshot(next)
  }

  useEffect(() => {
    let cancelled = false
    if (loadId === 0) setReady(false)
    setError(false)
    void (async () => {
      try {
        const account = await fetchMe().catch(() => null)
        if (account) {
          const local = peekLocalSnapshot()
          const marker = `lumen-academy.synced.${account.id}`
          if (local && !localStorage.getItem(marker) && local.decks.some((deck) => deck.source !== 'starter')) {
            const synced = await syncGuest(local).catch(() => ({ imported: 0, skipped: 0 }))
            localStorage.setItem(marker, '1')
            if (!cancelled && synced.imported > 0) {
              setNotice(synced.skipped > 0 ? `partial:${synced.imported}:${synced.skipped}` : 'synced')
            }
          }
          const repo = new AccountRepository()
          repo.setPlan(account.plan === 'pro' && ['active', 'trialing', 'past_due'].includes(account.planStatus) ? 'pro' : 'free')
          const loaded = applyBrowserLanguage(hydrate(await repo.load()))
          loaded.settings.plan = account.plan === 'pro' && ['active', 'trialing', 'past_due'].includes(account.planStatus) ? 'pro' : 'free'
          if (cancelled) return
          await repo.saveSettings(loaded.settings)
          repoRef.current = repo
          snapshotRef.current = loaded
          setMode('account')
          setSession({ userId: account.id, email: account.email, mode: 'account', plan: loaded.settings.plan, planStatus: account.planStatus })
          setSnapshot(loaded)
          setReady(true)
          return
        }
        if (loadId > 0) {
          setReady(true)
          setError(false)
          return
        }
        const [{ repo, mode: storageMode }, nextSession] = await Promise.all([
          createRepository(),
          createAuthAdapter()
            .getSession()
            .catch(() => guestSession()),
        ])
        const loaded = applyBrowserLanguage(hydrate(await repo.load()))
        if (cancelled) return
        await repo.saveSettings(loaded.settings)
        repoRef.current = repo
        snapshotRef.current = loaded
        setMode(storageMode)
        setSession(nextSession)
        setSnapshot(loaded)
        setReady(true)
      } catch {
        if (!cancelled) {
          if (loadId > 0) {
            setReady(true)
            setError(false)
          } else {
            setError(true)
            setReady(false)
          }
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [loadId])

  const setLanguage = (locale: Locale) => {
    const current = snapshotRef.current
    const repo = repoRef.current
    if (!current || !repo) return
    const next = { ...current, settings: { ...current.settings, language: locale } }
    localStorage.setItem(LANGUAGE_PREFERENCE_KEY, 'manual')
    commit(next)
    void repo.saveSettings(next.settings)
  }

  const adoptAccount = async (user: AccountUser) => {
    const local = peekLocalSnapshot()
    if (local) {
      const synced = await syncGuest(local).catch(() => ({ imported: 0, skipped: 0 }))
      localStorage.setItem(`lumen-academy.synced.${user.id}`, '1')
      setNotice(synced.skipped > 0 ? `partial:${synced.imported}:${synced.skipped}` : synced.imported > 0 ? 'synced' : null)
    }
    const repo = new AccountRepository()
    const pro = user.plan === 'pro' && ['active', 'trialing', 'past_due'].includes(user.planStatus)
    repo.setPlan(pro ? 'pro' : 'free')
    const loaded = applyBrowserLanguage(hydrate(await repo.load()))
    loaded.settings.language = snapshotRef.current?.settings.language ?? loaded.settings.language
    loaded.settings.plan = pro ? 'pro' : 'free'
    repoRef.current = repo
    setMode('account')
    setSession({ userId: user.id, email: user.email, mode: 'account', plan: loaded.settings.plan, planStatus: user.planStatus })
    commit(loaded)
    setAuthOpen(false)
    if (
      checkoutIntent &&
      shouldResumeCheckout({
        native: isNativeApp(),
        signedIn: true,
        plan: pro ? 'pro' : 'free',
        planStatus: user.planStatus,
      })
    ) {
      const priceId = checkoutIntent
      setUpgradePrice(priceId)
      setUpgradeOpen(true)
      setUpgradeCheckoutError(null)
      setCheckoutResuming(true)
      const result = await startCheckout(priceId)
      setCheckoutResuming(false)
      if (result.ok) {
        setCheckoutIntent(null)
        window.location.assign(result.url)
        return
      }
      if (result.error === 'unauthorized') {
        setUpgradeOpen(false)
        setAuthView('signin')
        setAuthOpen(true)
        return
      }
      setCheckoutIntent(null)
      setUpgradeCheckoutError(
        result.error === 'price_unavailable' ? 'priceUnavailable' : result.error === 'retry' || result.error === 'failed' ? 'checkoutRetry' : 'billingDisabled',
      )
      return
    }
    setCheckoutIntent(null)
    setCheckoutResuming(false)
    setUpgradeCheckoutError(null)
    if (pro) setUpgradeOpen(false)
  }

  const signOutAccount = async () => {
    await apiSignOut()
    const { repo, mode: storageMode } = await createRepository()
    const loaded = applyBrowserLanguage(hydrate(await repo.load()))
    await repo.saveSettings(loaded.settings)
    repoRef.current = repo
    setMode(storageMode)
    setSession(guestSession())
    commit(loaded)
    setAuthOpen(false)
    setCheckoutIntent(null)
    setCheckoutResuming(false)
    setUpgradeCheckoutError(null)
  }

  const addDeck = async (deck: Deck): Promise<'ok' | 'limit'> => {
    const current = snapshotRef.current
    const repo = repoRef.current
    if (!current || !repo) return 'limit'
    try {
      assertCanAdd(current.decks, current.settings.plan, deck)
    } catch (err) {
      if (err instanceof DeckLimitError) return 'limit'
      throw err
    }
    commit({ ...current, decks: [deck, ...current.decks.filter((item) => item.id !== deck.id)] })
    await repo.addDeck(deck)
    return 'ok'
  }

  const deleteDeck = async (id: string) => {
    const current = snapshotRef.current
    const repo = repoRef.current
    if (!current || !repo) return
    commit({ ...current, decks: current.decks.filter((deck) => deck.id !== id) })
    await repo.deleteDeck(id)
  }

  const renameDeck = async (id: string, title: string) => {
    const current = snapshotRef.current
    const repo = repoRef.current
    const nextTitle = title.trim().slice(0, 120)
    if (!current || !repo || !nextTitle) return
    const decks = current.decks.map((deck) => (deck.id === id ? { ...deck, title: nextTitle } : deck))
    commit({ ...current, decks })
    const deck = decks.find((item) => item.id === id)
    if (deck) await repo.updateDeck(deck)
  }

  const resetProgress = async () => {
    const current = snapshotRef.current
    const repo = repoRef.current
    if (!current || !repo) return
    const today = todayISO()
    const decks = current.decks.map((deck) => ({
      ...deck,
      cards: deck.cards.map((card) => ({ ...card, ease: 2.5, interval: 0, repetitions: 0, lapses: 0, due: today })),
    }))
    commit({ ...current, decks, progress: { ...emptyProgress } })
    await repo.resetProgress()
  }

  const grade = (deckId: string, cardId: string, rating: Grade) => {
    const current = snapshotRef.current
    const repo = repoRef.current
    const today = todayISO()
    if (!current || !repo) return { interval: 1, due: today }
    const deck = current.decks.find((item) => item.id === deckId)
    const card = deck?.cards.find((item) => item.id === cardId)
    if (!card) return { interval: 1, due: today }
    const scheduled = gradeCard(card, rating, today)
    const nextCard: Card = { ...card, ...scheduled }
    const streak = nextStreak(current.progress, today)
    const progress: Progress = {
      ...current.progress,
      streak: streak.streak,
      longestStreak: Math.max(current.progress.longestStreak ?? 0, streak.streak),
      lastStudyDate: streak.lastStudyDate,
      reviewsTotal: current.progress.reviewsTotal + 1,
      againCount: current.progress.againCount + (rating === 'again' ? 1 : 0),
      hardCount: current.progress.hardCount + (rating === 'hard' ? 1 : 0),
      goodCount: current.progress.goodCount + (rating === 'good' ? 1 : 0),
      easyCount: current.progress.easyCount + (rating === 'easy' ? 1 : 0),
    }
    commit({
      ...current,
      progress,
      decks: current.decks.map((item) =>
        item.id === deckId
          ? { ...item, cards: item.cards.map((existing) => (existing.id === cardId ? nextCard : existing)) }
          : item,
      ),
    })
    void repo.updateCard(deckId, nextCard)
    void repo.saveProgress(progress)
    return { interval: scheduled.interval, due: scheduled.due }
  }

  const recordOutcome = (outcome: StudyOutcome) => {
    const current = snapshotRef.current
    const repo = repoRef.current
    if (!current || !repo) return
    const added = outcome.addMissed ?? []
    const cleared = outcome.clearMissed ?? []
    let missed = recordMisses(current.progress.missed ?? [], added)
    missed = clearMissed(missed, cleared)
    const dropMastered = new Set(added.map((item) => `${item.deckId}:${item.questionId}`))
    const masteredIds = [
      ...new Set([
        ...(current.progress.masteredIds ?? []).filter((id) => !dropMastered.has(id)),
        ...cleared.map((item) => `${item.deckId}:${item.questionId}`),
      ]),
    ].slice(0, 400)
    const studied = Boolean(outcome.quiz || outcome.exam || (outcome.addMissed && outcome.addMissed.length > 0) || (outcome.clearMissed && outcome.clearMissed.length > 0))
    const streak = studied ? nextStreak(current.progress, todayISO()) : { streak: current.progress.streak, lastStudyDate: current.progress.lastStudyDate }
    const progress: Progress = {
      ...current.progress,
      streak: streak.streak,
      longestStreak: Math.max(current.progress.longestStreak ?? 0, streak.streak),
      lastStudyDate: streak.lastStudyDate,
      quizAttempts: outcome.quiz
        ? [outcome.quiz, ...current.progress.quizAttempts.filter((item) => item.id !== outcome.quiz?.id)].slice(0, 20)
        : current.progress.quizAttempts,
      examAttempts: outcome.exam
        ? [outcome.exam, ...(current.progress.examAttempts ?? []).filter((item) => item.id !== outcome.exam?.id)].slice(0, 30)
        : (current.progress.examAttempts ?? []),
      missed,
      masteredIds,
    }
    commit({ ...current, progress })
    void repo.saveProgress(progress)
    if (outcome.quiz) void repo.recordQuiz(outcome.quiz)
  }

  const recordQuiz = (attempt: QuizAttempt) => recordOutcome({ quiz: attempt })

  const resetDemo = async () => {
    const repo = repoRef.current
    if (!repo) return
    const fresh = hydrate(createSeed())
    commit(fresh)
    await repo.replaceAll(fresh)
  }

  const accountPro = session.mode === 'account' && session.plan === 'pro'
  const plan: Plan = accountPro ? 'pro' : 'free'

  const value: AppValue = {
    ready,
    error,
    reload: () => setLoadId((id) => id + 1),
    mode,
    session,
    decks: snapshot?.decks ?? [],
    progress: snapshot?.progress ?? emptyProgress,
    locale: snapshot?.settings.language ?? 'en',
    plan,
    upgradeOpen,
    upgradePrice,
    checkoutIntent,
    checkoutResuming,
    upgradeCheckoutError,
    authOpen,
    authView,
    resetToken,
    notice,
    openUpgrade: (priceId?: PriceId) => {
      if (plan === 'pro') return
      setUpgradePrice(priceId ?? DEFAULT_PRICE_ID)
      setUpgradeOpen(true)
    },
    closeUpgrade: () => {
      setUpgradeOpen(false)
      setCheckoutResuming(false)
      setUpgradeCheckoutError(null)
    },
    rememberCheckoutIntent: (priceId: PriceId) => {
      setCheckoutIntent(priceId)
      setUpgradePrice(priceId)
      setUpgradeCheckoutError(null)
    },
    clearCheckoutIntent: () => {
      setCheckoutIntent(null)
    },
    openAuth: (view: AuthView = 'signin', token = '') => {
      setAuthView(view)
      setResetToken(token)
      setAuthOpen(true)
    },
    closeAuth: () => {
      setAuthOpen(false)
      setCheckoutIntent(null)
    },
    clearNotice: () => setNotice(null),
    setLanguage,
    adoptAccount,
    signOutAccount,
    addDeck,
    deleteDeck,
    renameDeck,
    resetProgress,
    grade,
    recordQuiz,
    recordOutcome,
    resetDemo,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp must be used inside AppProvider')
  return value
}
