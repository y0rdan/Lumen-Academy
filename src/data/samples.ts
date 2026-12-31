/**
 * Module overview: Sample study material used for previews, demonstrations, or starter content.
 */

import { addDays } from '../lib/dates'
import type { Card, Deck, ExamQuestion, Snapshot, StudyGuide } from '../types'
export const SAMPLE_NOTES_EN = `Photosynthesis: Plants convert light energy, carbon dioxide, and water into glucose and oxygen.
Chlorophyll: The pigment that absorbs light for photosynthesis.
Cellular respiration: Cells break down glucose to release usable energy.
What does ATP provide?
Cells use ATP as a readily available source of energy.
Where does photosynthesis occur?
In the chloroplasts of plant cells.`
export const SAMPLE_NOTES_ES = `Fotosíntesis: Las plantas convierten luz, dióxido de carbono y agua en glucosa y oxígeno.
Clorofila: El pigmento que absorbe luz para la fotosíntesis.
Respiración celular: Las células descomponen glucosa para liberar energía utilizable.
¿Qué proporciona el ATP?
El ATP es una fuente de energía disponible para las células.
¿Dónde ocurre la fotosíntesis?
En los cloroplastos de las células vegetales.`
export const DEMO_NOTES = `CIA triad: Confidentiality, integrity, and availability.
Phishing: A social engineering attack that tricks a user into revealing credentials.
Firewall - A control that filters traffic between networks based on policy.
Least privilege: Users receive only the access their role requires.
What is MFA?
Using two or more factors to prove identity.`
function card(
  id: string,
  front: string,
  back: string,
  explanation: string,
  today: string,
  schedule?: { interval: number; repetitions: number; ease: number; dueIn: number },
): Card {
  return {
    id,
    front,
    back,
    explanation,
    ease: schedule?.ease ?? 2.5,
    interval: schedule?.interval ?? 0,
    repetitions: schedule?.repetitions ?? 0,
    due: schedule ? addDays(today, schedule.dueIn) : today,
    lapses: 0,
  }
}
function choice(id: string, text: string) {
  return { id, text }
}
function question(
  id: string,
  prompt: string,
  correct: string,
  wrong: [string, string, string],
  explanation: string,
  topic: string,
): ExamQuestion {
  return {
    id,
    prompt,
    choices: [choice(`${id}-a`, correct), choice(`${id}-b`, wrong[0]), choice(`${id}-c`, wrong[1]), choice(`${id}-d`, wrong[2])],
    correctChoiceId: `${id}-a`,
    explanation,
    topic,
  }
}
const securityQuestions: ExamQuestion[] = [
  question(
    'sec-q1',
    'A help-desk lead wants each analyst to open only the tickets and tools their role needs. Which principle is this?',
    'Least privilege',
    ['Security through obscurity', 'Implicit trust of internal users', 'Open access for faster response'],
    'Least privilege limits an account to the access the job requires, which is a general security concept.',
    'General Security Concepts',
  ),
  question(
    'sec-q2',
    'An employee receives an email that spoofs the payroll portal and asks for a password. Which attack is this?',
    'Phishing',
    ['A distributed denial of service', 'A VLAN hopping attack', 'A cold-boot attack'],
    'Phishing is social engineering that tricks a person into revealing credentials.',
    'Threats, Vulnerabilities, and Mitigations',
  ),
  question(
    'sec-q3',
    'A company places a control that allows or blocks traffic between the office network and the internet according to policy. What is that control?',
    'A firewall',
    ['A password manager', 'A warm site', 'A badge reader'],
    'A firewall filters network traffic using a ruleset. That is security architecture.',
    'Security Architecture',
  ),
  question(
    'sec-q4',
    'The SOC wants an authentication check that asks for a password and a phone prompt. What should they require?',
    'Multi-factor authentication',
    ['A single shared administrator password', 'Security questions only', 'Disabling all logging'],
    'MFA proves identity with two or more factors and is part of security operations.',
    'Security Operations',
  ),
  question(
    'sec-q5',
    'Leadership asks which security goals a control should protect. Which trio names those goals?',
    'Confidentiality, integrity, and availability',
    ['Cost, inventory, and accounting', 'Latency, bandwidth, and jitter', 'Backup, branding, and billing'],
    'The CIA triad is the core set of security goals in Security+.',
    'General Security Concepts',
  ),
  question(
    'sec-q6',
    'Malware encrypts file shares and demands payment. Which threat is that?',
    'Ransomware',
    ['A cable tester', 'A warm spare router', 'A certificate revocation list'],
    'Ransomware encrypts data and demands payment. Mitigations include backups and least privilege.',
    'Threats, Vulnerabilities, and Mitigations',
  ),
  question(
    'sec-q7',
    'After a phishing click, the on-call analyst follows a written set of steps to contain the mailbox. What is that document?',
    'An incident response playbook',
    ['A vendor invoice', 'A floor plan', 'A cable inventory'],
    'A playbook is the operational procedure the SOC follows during an incident.',
    'Security Operations',
  ),
  question(
    'sec-q8',
    'The security program requires annual policy acknowledgment and phishing practice for every employee. What is that activity?',
    'Security awareness and oversight',
    ['Packet crafting', 'Disk imaging of every laptop each hour', 'Disabling MFA for contractors'],
    'Awareness training and policy acknowledgment are program management and oversight.',
    'Security Program Management and Oversight',
  ),
]
const securityGuide: StudyGuide = {
  summary:
    'Security+ SY0-701 basics: the CIA triad, phishing and ransomware, firewalls, least privilege, MFA, and the playbook a security program uses to respond.',
  sections: [
    {
      id: 'sec-concepts',
      title: 'General Security Concepts',
      takeaways: [
        'Confidentiality, integrity, and availability are the three goals.',
        'Least privilege gives a role only the access it needs.',
      ],
      terms: [
        { term: 'CIA triad', definition: 'Confidentiality, integrity, and availability.' },
        { term: 'Least privilege', definition: 'Access is limited to what the role requires.' },
      ],
      formulas: [],
      examTips: ['If a stem limits access to a job role, the answer is least privilege.'],
    },
    {
      id: 'sec-threats',
      title: 'Threats, Vulnerabilities, and Mitigations',
      takeaways: ['Phishing steals credentials through a fake message.', 'Ransomware encrypts data and demands payment.'],
      terms: [
        { term: 'Phishing', definition: 'Social engineering that tricks a user into revealing credentials.' },
        { term: 'Ransomware', definition: 'Malware that encrypts files and demands payment.' },
      ],
      formulas: [],
      examTips: ['A spoofed payroll portal is phishing, not a network outage.'],
    },
    {
      id: 'sec-ops',
      title: 'Security Architecture and Operations',
      takeaways: ['A firewall filters traffic by policy.', 'MFA uses two or more factors.', 'A playbook lists incident steps.'],
      terms: [
        { term: 'Firewall', definition: 'A control that filters traffic between networks.' },
        { term: 'MFA', definition: 'Authentication with two or more factors.' },
      ],
      formulas: [],
      examTips: ['Password plus a phone prompt is MFA. A written response procedure is a playbook.'],
    },
  ],
}
export function createSampleDeck(today: string): Deck {
  const later = { interval: 6, repetitions: 2, ease: 2.6, dueIn: 4 }
  return {
    id: 'starter-security-plus',
    title: 'Security+ basics',
    description: 'SY0-701 starter: CIA triad, phishing, firewalls, least privilege, MFA, and incident playbooks.',
    language: 'en',
    source: 'starter',
    sourceLabel: 'Starter',
    cert: 'SY0-701',
    demo: false,
    createdAt: '2026-12-01T15:00:00.000Z',
    cards: [
      card('sec-1', 'What does the CIA triad name?', 'Confidentiality, integrity, and availability.', 'These are the three goals a security control is meant to protect.', today),
      card('sec-2', 'What is phishing?', 'A social engineering attack that tricks a user into revealing credentials.', 'A spoofed payroll or bank page is the usual lure.', today),
      card('sec-3', 'What does a firewall do?', 'It filters traffic between networks based on policy.', 'Rules allow or block flows. That is a security architecture control.', today),
      card('sec-4', 'What is least privilege?', 'Users receive only the access their role requires.', 'Extra standing access is a common way an account gets abused.', today),
      card('sec-5', 'What is MFA?', 'Using two or more factors to prove identity.', 'A password plus a phone prompt is the common pair.', today),
      card('sec-6', 'What is ransomware?', 'Malware that encrypts data and demands payment.', 'Backups and least privilege limit the blast radius.', today, later),
      card('sec-7', 'What is an incident response playbook?', 'A written set of steps for containing and recovering from an incident.', 'The SOC follows it instead of inventing the response during the event.', today, later),
      card('sec-8', 'Why does a security program run awareness training?', 'So people recognize phishing and follow policy.', 'Program management includes policy, oversight, and practice.', today, later),
    ],
    examQuestions: securityQuestions,
    studyGuide: securityGuide,
  }
}
/** Progress and deck shown only on the demo page. New accounts start empty. */
export function createDemoSnapshot(today: string): Snapshot {
  const yesterday = addDays(today, -1)
  return {
    settings: { language: 'en', plan: 'free' },
    progress: {
      streak: 3,
      lastStudyDate: yesterday,
      reviewsTotal: 24,
      againCount: 2,
      hardCount: 4,
      goodCount: 14,
      easyCount: 4,
      quizAttempts: [
        {
          id: 'seed-quiz-security',
          deckId: 'starter-security-plus',
          correct: 7,
          total: 8,
          durationMs: 96_000,
          createdAt: `${yesterday}T16:00:00.000Z`,
        },
      ],
      examAttempts: [
        {
          id: 'seed-exam-security',
          deckId: 'starter-security-plus',
          mode: 'practice',
          correct: 6,
          total: 8,
          durationMs: 420_000,
          readiness: 81,
          topicStats: [
            { topic: 'General Security Concepts', correct: 2, total: 2 },
            { topic: 'Threats, Vulnerabilities, and Mitigations', correct: 1, total: 2 },
            { topic: 'Security Architecture', correct: 1, total: 1 },
            { topic: 'Security Operations', correct: 1, total: 2 },
            { topic: 'Security Program Management and Oversight', correct: 1, total: 1 },
          ],
          missedIds: ['sec-q2', 'sec-q7'],
          createdAt: `${yesterday}T18:30:00.000Z`,
        },
      ],
      missed: [],
      masteredIds: [],
    },
    decks: [createSampleDeck(today)],
  }
}

export function createSeed(): Snapshot {
  return {
    settings: { language: 'en', plan: 'free' },
    progress: {
      streak: 0,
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
    },
    decks: [],
  }
}

/** True when a stored snapshot is the untouched demo content that older versions seeded on first run. */
export function isLegacySeed(snap: Snapshot): boolean {
  return (
    snap.decks.length === 1 &&
    snap.decks[0]?.id === 'starter-security-plus' &&
    snap.progress.reviewsTotal === 24 &&
    snap.progress.quizAttempts.every((attempt) => attempt.id.startsWith('seed-')) &&
    (snap.progress.examAttempts ?? []).every((attempt) => attempt.id.startsWith('seed-'))
  )
}
