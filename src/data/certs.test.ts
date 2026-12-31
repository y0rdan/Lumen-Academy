/**
 * Module overview: Tests validating the certification data definitions and expected metadata.
 */

import { describe, expect, it } from 'vitest'
import sql0001 from '../../migrations/0001_init.sql?raw'
import sql0002 from '../../migrations/0002_exam_study_guide.sql?raw'
import sql0003 from '../../migrations/0003_password_iterations.sql?raw'
import sql0004 from '../../migrations/0004_deck_cert.sql?raw'

const sql = [sql0001, sql0002, sql0003, sql0004].join('\n')
import { createDemoSnapshot, createSeed, isLegacySeed, SAMPLE_NOTES_EN } from './samples'
import { CERTIFICATIONS, certFromDeckName, normalizeCert, officialDomains, resolveCert } from './certs'
import { readinessForCert } from '../lib/certBoard'
import { generateFromText } from '../lib/generate'
import { EXAM_QUESTION_CAP } from '../lib/studyPack'
import { parseExamQuestions } from '../lib/studyPersist'

const CODES = ['CISSP', 'SY0-701', 'CySA+', 'Network+', 'CEH', 'SC-200', 'SC-300', 'SC-100', 'AZ-500', 'AWS-SEC', 'GOOGLE']

function question(index: number) {
  const id = `q${index}`
  return {
    id,
    prompt: `Which control ${index} limits access to the role that needs it?`,
    choices: [0, 1, 2, 3].map((choice) => ({
      id: choice === 0 ? `${id}:ok` : `${id}:d${choice}`,
      text: `Distinct choice ${index}-${choice} for this item`,
    })),
    correctChoiceId: `${id}:ok`,
    explanation: 'Least privilege is the matching control.',
    topic: 'General Security Concepts',
  }
}

describe('certification catalog', () => {
  it('lists the cybersecurity exams and stores their codes', () => {
    expect(CERTIFICATIONS.map((item) => item.code)).toEqual(CODES)
    expect(normalizeCert('SY0-701')).toBe('SY0-701')
    expect(normalizeCert('  CISSP  ')).toBe('CISSP')
    expect(normalizeCert('sc-100')).toBe('SC-100')
    expect(normalizeCert('biology')).toBe('')
    expect(normalizeCert(null)).toBe('')
    for (const code of CODES) expect(officialDomains(code, 'en').length).toBeGreaterThan(0)
  })

  it('recognizes exam names in deck titles without treating ordinary titles as exams', () => {
    expect(certFromDeckName('sc-100')).toBe('SC-100')
    expect(certFromDeckName('SC-300')).toBe('SC-300')
    expect(certFromDeckName('Microsoft sc 100 notes')).toBe('SC-100')
    expect(certFromDeckName('Security+ basics')).toBe('SY0-701')
    expect(certFromDeckName('comptia security plus')).toBe('SY0-701')
    expect(certFromDeckName('Cellular respiration')).toBe('')
    expect(certFromDeckName('Synapses')).toBe('')
    expect(certFromDeckName('Google classroom notes')).toBe('')
    expect(resolveCert('', 'sc-100')).toBe('SC-100')
    expect(resolveCert('AZ-500', 'Synapses')).toBe('AZ-500')
    expect(resolveCert('sy0-701', 'Cellular respiration')).toBe('SY0-701')
  })

  it('maps generated questions onto the chosen exam domains', () => {
    const result = generateFromText(SAMPLE_NOTES_EN, { language: 'en', title: 'Security+', cert: 'SY0-701' })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const domains = new Set(officialDomains('SY0-701', 'en'))
    expect(result.examQuestions.length).toBeGreaterThanOrEqual(4)
    for (const item of result.examQuestions) expect(domains.has(item.topic)).toBe(true)
  })

  it('keeps at least 20 exam questions and drops the rest', () => {
    const kept = parseExamQuestions(Array.from({ length: EXAM_QUESTION_CAP + 1 }, (_, index) => question(index + 1)))
    expect(EXAM_QUESTION_CAP).toBeGreaterThanOrEqual(20)
    expect(kept).toHaveLength(EXAM_QUESTION_CAP)
    expect(kept[0]?.id).toBe('q1')
    expect(kept.at(-1)?.id).toBe(`q${EXAM_QUESTION_CAP}`)
  })

  it('scores readiness for the sample Security+ deck and leaves other exams at zero', () => {
    const snap = createDemoSnapshot('2026-12-18')
    expect(snap.decks).toHaveLength(1)
    expect(snap.decks[0]?.cert).toBe('SY0-701')
    expect(snap.decks.some((deck) => /cellular|revoluci/i.test(deck.title))).toBe(false)
    const score = readinessForCert('SY0-701', snap.decks, snap.progress)
    expect(score).toBeGreaterThan(0)
    expect(readinessForCert('CISSP', snap.decks, snap.progress)).toBe(0)
  })

  it('starts new users with no decks and recognizes the old seeded dashboard', () => {
    expect(createSeed().decks).toHaveLength(0)
    expect(isLegacySeed(createSeed())).toBe(false)
    expect(isLegacySeed(createDemoSnapshot('2026-12-18'))).toBe(true)
  })

  it('creates the cert column in the fresh-database migration', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS users/)
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS decks/)
    expect(sql).toMatch(/cert TEXT NOT NULL DEFAULT ''/)
    expect(sql).toMatch(/study_guide TEXT/)
    expect(sql).toMatch(/exam_questions TEXT/)
    expect(sql).toMatch(/password_iterations INTEGER NOT NULL DEFAULT 100000/)
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS exam_attempts/)
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS missed_questions/)
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS stripe_events/)
    expect(sql).not.toMatch(/\b(DROP|TRUNCATE)\b/i)
  })
})
