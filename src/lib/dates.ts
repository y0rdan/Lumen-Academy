export function todayISO(now = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  date.setDate(date.getDate() + days)
  return todayISO(date)
}

export function isDue(due: string, today: string): boolean {
  return due <= today
}

export function nextStreak(
  prev: { streak: number; lastStudyDate: string | null },
  today: string,
): { streak: number; lastStudyDate: string } {
  if (prev.lastStudyDate === today) {
    return { streak: Math.max(1, prev.streak), lastStudyDate: today }
  }
  if (prev.lastStudyDate === addDays(today, -1)) {
    return { streak: Math.max(1, prev.streak) + 1, lastStudyDate: today }
  }
  return { streak: 1, lastStudyDate: today }
}

export function visibleStreak(
  prev: { streak: number; lastStudyDate: string | null },
  today: string,
): number {
  if (!prev.lastStudyDate) return 0
  if (prev.lastStudyDate === today || prev.lastStudyDate === addDays(today, -1)) {
    return prev.streak
  }
  return 0
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function greetingKey(hour: number): 'greetingMorning' | 'greetingAfternoon' | 'greetingEvening' {
  if (hour < 12) return 'greetingMorning'
  if (hour < 18) return 'greetingAfternoon'
  return 'greetingEvening'
}
