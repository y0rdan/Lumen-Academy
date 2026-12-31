/**
 * Module overview: Internationalization entry points and locale helpers used to select and access translated messages.
 */

import { messages, type MessageKey } from './messages'
import type { Locale } from '../types'

export type { MessageKey }

export function t(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  let text = messages[locale][key]
  if (!vars) return text
  for (const [name, value] of Object.entries(vars)) {
    text = text.replaceAll(`{${name}}`, String(value))
  }
  return text
}
