import { describe, expect, it } from 'vitest'
import { addDays, nextStreak, visibleStreak } from './dates'
import { gradeCard, INITIAL_SRS } from './sm2'

const today = '2026-12-17'

describe('SM-2 scheduling', () => {
  it('schedules Good as 1 day, then 6 days, then ease times interval', () => {
    const first = gradeCard(INITIAL_SRS, 'good', today)
    expect(first).toMatchObject({ ease: 2.5, interval: 1, repetitions: 1, lapses: 0, due: '2026-12-18' })

    const second = gradeCard(first, 'good', first.due)
    expect(second).toMatchObject({ ease: 2.5, interval: 6, repetitions: 2, due: addDays(first.due, 6) })

    const third = gradeCard(second, 'good', second.due)
    expect(third).toMatchObject({ ease: 2.5, interval: 15, repetitions: 3, due: addDays(second.due, 15) })
  })

  it('raises ease on Easy and lowers it on Hard', () => {
    const easy = gradeCard(INITIAL_SRS, 'easy', today)
    expect(easy.ease).toBe(2.6)
    expect(easy.interval).toBe(1)

    const hard = gradeCard(INITIAL_SRS, 'hard', today)
    expect(hard.ease).toBe(2.36)
    expect(hard.interval).toBe(1)
    expect(hard.repetitions).toBe(1)
  })

  it('resets a miss and floors ease at 1.3', () => {
    const learned = gradeCard(gradeCard(gradeCard(INITIAL_SRS, 'good', today), 'good', today), 'good', today)
    const missed = gradeCard(learned, 'again', today)
    expect(missed).toMatchObject({ interval: 1, repetitions: 0, lapses: 1, ease: 1.96, due: '2026-12-18' })

    let state = gradeCard(INITIAL_SRS, 'again', today)
    expect(state.ease).toBe(1.96)
    state = gradeCard(state, 'again', today)
    expect(state.ease).toBe(1.42)
    state = gradeCard(state, 'again', today)
    expect(state.ease).toBe(1.3)
    expect(state.lapses).toBe(3)
    expect(state.interval).toBe(1)
  })

  it('keeps a streak across consecutive days and drops a gap', () => {
    expect(addDays('2026-12-17', 20)).toBe('2027-01-06')
    const kept = nextStreak({ streak: 3, lastStudyDate: '2026-12-16' }, today)
    expect(kept).toEqual({ streak: 4, lastStudyDate: today })
    expect(nextStreak(kept, today).streak).toBe(4)
    expect(nextStreak({ streak: 3, lastStudyDate: '2026-12-10' }, today).streak).toBe(1)
    expect(visibleStreak({ streak: 3, lastStudyDate: '2026-12-16' }, today)).toBe(3)
    expect(visibleStreak({ streak: 3, lastStudyDate: '2026-12-10' }, today)).toBe(0)
  })
})
