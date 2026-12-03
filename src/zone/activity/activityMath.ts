/**
 * "הפעילות שלי" (prompt 19, Itzik 2.12.2026): the records of what the agent did, and the sums of the week.
 *
 * One record = one thing that was done on one day: a meeting, a showing, a deal that closed, or a recruit. These are
 * the same four as the goals of "התוכנית שלי". A record never holds a client's name or phone: the note is short, a
 * phone number in it is refused, and nothing is copied from the CRM.
 * This file imports nothing, so the checks run it as it is.
 *
 * Dates are kept as a day key, "2026-12-02", in the agent's own clock. The week starts on Sunday.
 */

export const ACTIVITY_TYPES = ['meeting', 'showing', 'deal', 'recruit'] as const
export type ActivityType = (typeof ACTIVITY_TYPES)[number]

/** Which goal of the plan each kind of record counts toward (see plan/planMath.ts, PlanResult). */
export const GOAL_OF: Record<ActivityType, 'meetings' | 'showings' | 'deals' | 'recruits'> = {
  meeting: 'meetings',
  showing: 'showings',
  deal: 'deals',
  recruit: 'recruits',
}

export type ActivityEntry = {
  id: string
  type: ActivityType
  /** the day it was done, "YYYY-MM-DD" */
  date: string
  /** a short note, may be empty. Never a client's name or phone. */
  note: string
  /** whose record it is: the managers' screen (prompt 20) sums the records by this */
  agentId: string
  /** true for a record of the demo */
  demo: boolean
  createdAt: number
}

export type ActivityData = { entries: ActivityEntry[] }
export const emptyActivity = (): ActivityData => ({ entries: [] })

export const NOTE_MAX = 80

// ------------------------------------------------------------------ days and weeks

const pad = (n: number) => String(n).padStart(2, '0')
/** The day key of a moment, by the clock of whoever is looking. */
export const dayKey = (d: Date = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** A day key as a moment at noon UTC, so adding days never trips on a clock change. Null when it is not a real day. */
function toUtc(key: unknown): Date | null {
  if (typeof key !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d, 12))
  // "2026-02-31" rolls over to March: that is not a real day
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date : null
}
const fromUtc = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`

export const isDayKey = (key: unknown): key is string => toUtc(key) !== null

/** The day that is `days` after the given one (before it, when negative). */
export function addDays(key: string, days: number): string {
  const d = toUtc(key)
  if (!d) return key
  d.setUTCDate(d.getUTCDate() + days)
  return fromUtc(d)
}

/** 0 for Sunday ... 6 for Saturday. */
export const weekdayOf = (key: string) => toUtc(key)?.getUTCDay() ?? 0

/** The Sunday that opens the week of the given day. */
export const weekStart = (key: string) => addDays(key, -weekdayOf(key))
/** Sunday to Saturday of the week of the given day. */
export const weekRange = (key: string) => {
  const from = weekStart(key)
  return { from, to: addDays(from, 6) }
}
export const inRange = (key: string, range: { from: string; to: string }) => key >= range.from && key <= range.to
/** "2026-12" of a day: the same for every day of one month. */
export const monthOf = (key: string) => key.slice(0, 7)

/** A day as it is written on the screen: 2.12.2026 */
export function formatDay(key: string, withYear = true): string {
  const d = toUtc(key)
  if (!d) return ''
  return `${d.getUTCDate()}.${d.getUTCMonth() + 1}${withYear ? '.' + d.getUTCFullYear() : ''}`
}
const DAY_NAMES = ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'שבת']
export const dayName = (key: string) => DAY_NAMES[weekdayOf(key)]

// ------------------------------------------------------------------ the note

/**
 * True when the text holds something that reads as a phone number: nine figures or more in a row, with or without
 * spaces, dashes, points, brackets or a plus between them (052-1234567, 03 123 4567, +972 52 123 4567).
 * A price or a date is not caught: "1,500,000" is broken by its commas and "02.12.2026" has only eight figures.
 */
export const hasPhone = (text: string) => /(?:\d[\s\-.()+/]*){9,}/.test(text)

/** Why a note cannot be kept, in plain words, or null when it can. */
export function noteError(text: string): string | null {
  if (hasPhone(text)) return 'נראה שיש כאן מספר טלפון. ההערה נשמרת בלי טלפונים של לקוחות.'
  if (text.trim().length > NOTE_MAX) return `ההערה ארוכה מדי. עד ${NOTE_MAX} תווים.`
  return null
}
export const cleanNote = (text: unknown) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX) : '')

// ------------------------------------------------------------------ the sums

export type Counts = Record<ActivityType, number>
export const zeroCounts = (): Counts => ({ meeting: 0, showing: 0, deal: 0, recruit: 0 })

/** How many records of each kind an agent has between two days (both included). */
export function countIn(entries: ActivityEntry[], range: { from: string; to: string }, agentId?: string): Counts {
  const out = zeroCounts()
  for (const e of entries) if (inRange(e.date, range) && (agentId === undefined || e.agentId === agentId)) out[e.type] += 1
  return out
}

export type Progress = {
  count: number
  /** the weekly goal, or null when there is none (no plan yet, or a goal of zero) */
  goal: number | null
  /** 0 to 100 for the bar, or null when there is no goal to measure against */
  percent: number | null
  reached: boolean
}

/**
 * Where a count stands against a weekly goal. A goal that is missing, zero or not a number gives no bar and is never
 * divided by; a count above the goal fills the bar and stops at 100.
 */
export function progressOf(count: number, goal: number | null | undefined): Progress {
  const n = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0
  if (typeof goal !== 'number' || !Number.isFinite(goal) || goal <= 0) return { count: n, goal: null, percent: null, reached: false }
  return { count: n, goal, percent: Math.min(100, Math.round((n / goal) * 100)), reached: n >= goal }
}

// ------------------------------------------------------------------ what is kept

const isType = (v: unknown): v is ActivityType => (ACTIVITY_TYPES as readonly string[]).includes(v as string)

/** Whatever was read from storage, as records the screens can trust. A record that cannot be used is dropped. */
export function normalizeActivity(raw: unknown): ActivityData {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as any).entries) ? ((raw as any).entries as unknown[]) : []
  const seen = new Set<string>()
  const entries: ActivityEntry[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const r = item as Record<string, any>
    if (typeof r.id !== 'string' || !r.id || seen.has(r.id) || !isType(r.type) || !isDayKey(r.date)) continue
    seen.add(r.id)
    const note = cleanNote(r.note)
    entries.push({
      id: r.id,
      type: r.type,
      date: r.date,
      note: hasPhone(note) ? '' : note,
      agentId: typeof r.agentId === 'string' ? r.agentId : '',
      demo: r.demo !== false,
      createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : 0,
    })
  }
  return { entries }
}

/** Newest day first, and inside a day the record that was written last comes first. */
export const sortEntries = (entries: ActivityEntry[]) => [...entries].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1))

let counter = 0
export const newId = () => `act-${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`
