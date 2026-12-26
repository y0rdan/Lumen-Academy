import { useEffect, type RefObject } from 'react'
import { afterPaint, scrollActionIntoView, scrollQuestionToStart } from './scroll'

export function useRevealActionScroll(active: boolean, ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (!active) return
    return afterPaint(() => scrollActionIntoView(ref.current))
  }, [active, ref])
}

export function useScrollQuestionToStart(
  key: string | number,
  ref?: RefObject<HTMLElement | null>,
  enabled = true,
): void {
  useEffect(() => {
    if (!enabled) return
    return afterPaint(() => {
      scrollQuestionToStart(ref?.current ?? null)
    })
  }, [enabled, key, ref])
}
