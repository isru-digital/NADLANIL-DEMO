/**
 * "צוות" (prompt 20, Itzik 3.12.2026): how the week of an agent is read against their own plan, and the short
 * messages a manager writes to an agent.
 *
 * The sum is open, and the screen shows it for every agent ("איך חישבנו"):
 *   for every kind of activity with a weekly goal above zero:
 *     expected until today = weekly goal x days of the week that passed (Sunday until today, today included) / 7
 *     the kind's percent   = what was written this week / expected until today   (counted up to 100, no more)
 *   the agent's percent    = the average of those kinds
 *   green from 80, yellow from 50 to 79, red under 50.
 *   grey "עוד אין תוכנית": the wizard was not finished. This is never red.
 *   grey "השבוע התחיל": on Sunday and on Monday. No red on those days.
 * A goal of zero (or a missing one) is left out of the average and is never divided by.
 *
 * The purpose is help, not supervision: the words on the screen are "צריך חיזוק", never a blame.
 * This file runs nothing of its own and imports nothing, so the checks run it as it is.
 */

export const KINDS = ['meeting', 'showing', 'deal', 'recruit'] as const
export type Kind = (typeof KINDS)[number]

export type WeekGoals = Record<Kind, number | null>
export type WeekCounts = Record<Kind, number>

export type Light = 'green' | 'yellow' | 'red' | 'no-plan' | 'week-start' | 'no-goals'

export const GREEN_FROM = 80
export const YELLOW_FROM = 50

/** How many days of the week passed, today included: 1 on Sunday ... 7 on Saturday. `weekday` is 0 for Sunday. */
export function daysPassed(weekday: number): number {
  const d = Number.isFinite(weekday) ? Math.trunc(weekday) : 0
  return Math.min(7, Math.max(1, d + 1))
}

const isGoal = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
const whole = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.trunc(v) : 0)

/** weekly goal x days passed / 7, or null when there is no goal to expect anything from (missing, zero, not a number). */
export function expectedSoFar(goal: number | null | undefined, weekday: number): number | null {
  return isGoal(goal) ? (goal * daysPassed(weekday)) / 7 : null
}

export type StatusRow = {
  kind: Kind
  goal: number | null
  /** what was expected until today, or null when the kind has no weekly goal */
  expected: number | null
  count: number
  /** 0 to 100, or null when the kind is left out of the sum */
  percent: number | null
  counted: boolean
}

export type WeekStatus = {
  light: Light
  /** the average of the counted kinds, 0 to 100, or null when there is nothing to measure (no plan, no goals) */
  percent: number | null
  days: number
  rows: StatusRow[]
  /** how many kinds entered the average */
  counted: number
}

/** The colour of a percent, on a day that shows colours. */
export const lightOf = (percent: number): 'green' | 'yellow' | 'red' => (percent >= GREEN_FROM ? 'green' : percent >= YELLOW_FROM ? 'yellow' : 'red')

/**
 * The week of one agent. `planDone` is false until the wizard was finished; `weekday` is 0 for Sunday.
 * Every number here is shown on the screen as it is, so a person can follow the sum with a pencil.
 */
export function weekStatus(input: { planDone: boolean; weekday: number; goals: WeekGoals | null; counts: WeekCounts }): WeekStatus {
  const days = daysPassed(input.weekday)
  const rows: StatusRow[] = KINDS.map((kind) => {
    const goal = input.planDone && input.goals && isGoal(input.goals[kind]) ? input.goals[kind] : null
    const expected = expectedSoFar(goal, input.weekday)
    const count = whole(input.counts[kind])
    // `expected` is above zero whenever it is not null, so this never divides by zero
    const percent = expected === null ? null : Math.min(100, Math.round((count / expected) * 100))
    return { kind, goal, expected, count, percent, counted: percent !== null }
  })
  if (!input.planDone || !input.goals) return { light: 'no-plan', percent: null, days, rows, counted: 0 }
  const counted = rows.filter((r) => r.counted)
  if (counted.length === 0) return { light: 'no-goals', percent: null, days, rows, counted: 0 }
  const percent = Math.round(counted.reduce((sum, r) => sum + (r.percent as number), 0) / counted.length)
  // Sunday and Monday: the week only began, nobody is shown a colour yet
  const light: Light = days <= 2 ? 'week-start' : lightOf(percent)
  return { light, percent, days, rows, counted: counted.length }
}

export type TeamSummary = Record<Light, number>
/** How many agents stand in each state: the small line at the top of the screen. */
export function summarize(lights: Light[]): TeamSummary {
  const out: TeamSummary = { green: 0, yellow: 0, red: 0, 'no-plan': 0, 'week-start': 0, 'no-goals': 0 }
  for (const l of lights) if (l in out) out[l] += 1
  return out
}

// ------------------------------------------------------------------ the example agents of the demo

/**
 * The invented agents of the demo have no records of their own. Their week is made on the spot from their example
 * plan and from a pace: 1 means "everything that was expected until today", 0.3 means "three tenths of it".
 * That way the example of a green, a yellow and a red agent stays the same on every day the demo is opened.
 */
export const DEMO_PACE: Record<string, WeekCounts> = {
  'demo-a1': { meeting: 1, showing: 1, deal: 1, recruit: 1 },
  'demo-a2': { meeting: 1, showing: 1, deal: 0, recruit: 0 },
  'demo-a3': { meeting: 0.3, showing: 0.3, deal: 0, recruit: 0 },
}

/** How many records of each kind an example agent has this week, from their goals and their pace. */
export function demoCounts(goals: WeekGoals | null, weekday: number, pace: WeekCounts | undefined): WeekCounts {
  const out: WeekCounts = { meeting: 0, showing: 0, deal: 0, recruit: 0 }
  if (!goals || !pace) return out
  for (const kind of KINDS) {
    const expected = expectedSoFar(goals[kind], weekday)
    const p = pace[kind]
    if (expected === null || !(p > 0)) continue
    out[kind] = p >= 1 ? Math.ceil(expected) : Math.floor(expected * p)
  }
  return out
}

export type DemoEntry = { id: string; type: Kind; date: string; note: string; agentId: string; demo: boolean; createdAt: number }
/**
 * The records behind those counts, spread over the days of the week that passed (`days`, oldest first).
 * They carry no note at all, and `demo: true`.
 */
export function demoEntries(agentId: string, counts: WeekCounts, days: string[]): DemoEntry[] {
  const out: DemoEntry[] = []
  if (days.length === 0) return out
  let n = 0
  for (const kind of KINDS)
    for (let i = 0; i < counts[kind]; i += 1) {
      out.push({ id: `demo-${agentId}-${kind}-${i}`, type: kind, date: days[(i + n) % days.length], note: '', agentId, demo: true, createdAt: n * 100 + i })
      n += 1
    }
  return out
}

// ------------------------------------------------------------------ "הודעה לסוכן"

export const MESSAGE_MAX = 150

export type TeamMessage = {
  id: string
  /** the one agent the message is for. Nobody else is shown it. */
  toAgentId: string
  text: string
  /** the day it was written, "YYYY-MM-DD" */
  date: string
  createdAt: number
  /** when the agent marked "קראתי", or null while it still waits on their home */
  readAt: number | null
  /** true for a message of the demo */
  demo: boolean
}

/** The same rule as the activity note (activity/activityMath.ts, hasPhone): nine figures or more read as a phone. */
export const hasPhone = (text: string) => /(?:\d[\s\-.()+/]*){9,}/.test(text)

export const cleanMessage = (text: unknown) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '')

/** Why a message cannot be sent, in plain words, or null when it can. */
export function messageError(text: string): string | null {
  const clean = cleanMessage(text)
  if (!clean) return 'צריך לכתוב הודעה'
  if (hasPhone(clean)) return 'נראה שיש כאן מספר טלפון. ההודעה נשלחת בלי טלפונים.'
  if (clean.length > MESSAGE_MAX) return `ההודעה ארוכה מדי. עד ${MESSAGE_MAX} תווים.`
  return null
}

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** Whatever was read from storage, as messages the screens can trust. A message that cannot be used is dropped. */
export function normalizeMessages(raw: unknown): TeamMessage[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: TeamMessage[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const r = item as Record<string, any>
    const text = cleanMessage(r.text)
    if (typeof r.id !== 'string' || !r.id || seen.has(r.id) || typeof r.toAgentId !== 'string' || !r.toAgentId || !isDay(r.date)) continue
    if (messageError(text) !== null) continue
    seen.add(r.id)
    out.push({
      id: r.id,
      toAgentId: r.toAgentId,
      text,
      date: r.date,
      createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : 0,
      readAt: typeof r.readAt === 'number' && Number.isFinite(r.readAt) ? r.readAt : null,
      demo: r.demo !== false,
    })
  }
  return out
}

/** Every message that was written to one agent, the newest first. A message to another agent is never in it. */
export const messagesTo = (messages: TeamMessage[], agentId: string) => messages.filter((m) => m.toAgentId === agentId).sort((a, b) => b.createdAt - a.createdAt)
/** What still waits on the agent's home: their own messages that were not marked "קראתי". */
export const unreadFor = (messages: TeamMessage[], agentId: string) => messagesTo(messages, agentId).filter((m) => m.readAt === null)
