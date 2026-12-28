/** Existing dashboard dial formulas. Keep these aligned with the Home metrics. */
export function streakFillPercent(streak: number): number {
  return Math.min(100, Math.round((Math.max(0, streak) / 7) * 100))
}

export function dueTodayFillPercent(dueCards: number): number {
  const due = Math.max(0, dueCards)
  return due === 0 ? 100 : Math.max(0, 100 - Math.min(100, due * 10))
}
