/**
 * "דוח חודשי" (prompt 24, Itzik 4.12.2026): how a month of an agent is read against the monthly goals of their own
 * plan. The same rules as the managers' screen "צוות" (team/teamMath.ts), for a month instead of a week.
 *
 * The sum is open, and the screen shows it ("איך חישבנו"):
 *   the monthly goal        = the goal for a month that the plan already holds (a year / 12, see plan/planMath.ts).
 *                             It is handed in here as it is, and never worked out a second way.
 *   for every kind of activity with a monthly goal above zero:
 *     expected until today  = monthly goal x days of the month that passed (the 1st until today, today included)
 *                             / days in the month.   In a month that already ended: the whole monthly goal.
 *     the kind's percent    = what was written in the month / expected until today   (counted up to 100, no more)
 *   the month's percent     = the average of those kinds
 *   green from 80, yellow from 50 to 79, red under 50.
 *   grey "עוד אין תוכנית": the wizard was not finished. This is never red.
 *   grey "החודש התחיל": on the 1st and the 2nd of the month that runs now. No red on those days.
 * A goal of zero (or a missing one) is left out of the average and is never divided by.
 *
 * A month is "2026-12": the first seven letters of a day key (activity/activityMath.ts, dayKey and monthOf), so it
 * follows the clock of whoever is looking and never UTC. Nothing here reads a clock.
 * The purpose is help, not supervision: the words on the screen are "צריך חיזוק", never a blame.
 * This file runs nothing of its own and imports nothing, so the checks run it as it is.
 */

export const KINDS = ['meeting', 'showing', 'deal', 'recruit'] as const
export type Kind = (typeof KINDS)[number]

export type MonthGoals = Record<Kind, number | null>
export type MonthCounts = Record<Kind, number>

export type Light = 'green' | 'yellow' | 'red' | 'no-plan' | 'month-start' | 'no-goals'

export const GREEN_FROM = 80
export const YELLOW_FROM = 50
/** On these first days of the running month no colour is shown yet. */
export const START_DAYS = 2

// ------------------------------------------------------------------ months

const pad = (n: number) => String(n).padStart(2, '0')
const parts = (month: unknown): { y: number; m: number } | null => {
  if (typeof month !== 'string') return null
  const hit = /^(\d{4})-(\d{2})$/.exec(month)
  if (!hit) return null
  const [y, m] = [Number(hit[1]), Number(hit[2])]
  return m >= 1 && m <= 12 && y >= 1 ? { y, m } : null
}

export const isMonth = (month: unknown): month is string => parts(month) !== null

/** How many days a month has: 28 to 31. 0 when it is not a month. */
export function daysInMonth(month: string): number {
  const p = parts(month)
  if (!p) return 0
  if (p.m === 2) return (p.y % 4 === 0 && p.y % 100 !== 0) || p.y % 400 === 0 ? 29 : 28
  return [4, 6, 9, 11].includes(p.m) ? 30 : 31
}

/** The month that is `by` months after the given one (before it, when negative). */
export function addMonths(month: string, by: number): string {
  const p = parts(month)
  if (!p) return month
  const n = p.y * 12 + (p.m - 1) + Math.trunc(by)
  return `${String(Math.floor(n / 12)).padStart(4, '0')}-${pad((n % 12) + 1)}`
}

const MONTH_NAMES = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר']
/** A month as it is written on the screen: "דצמבר 2026". */
export function monthLabel(month: string): string {
  const p = parts(month)
  return p ? `${MONTH_NAMES[p.m - 1]} ${p.y}` : ''
}

/** The day of the month of a day key: 4 for "2026-12-04". */
export const dayOfMonth = (dayKey: string) => Number(dayKey.slice(8, 10)) || 1

/**
 * The month the screen shows: what was asked for, unless it is not a month or it did not begin yet. Then it is the
 * month that runs now. A month that did not begin is never shown.
 */
export const shownMonth = (asked: unknown, currentMonth: string) => (isMonth(asked) && asked <= currentMonth ? asked : currentMonth)

/** True when there is a later month to move to: only up to the month that runs now. */
export const canGoNext = (month: string, currentMonth: string) => month < currentMonth

// ------------------------------------------------------------------ the sums

export const zeroCounts = (): MonthCounts => ({ meeting: 0, showing: 0, deal: 0, recruit: 0 })

/**
 * How many records of each kind an agent has in one month. `monthOf` is the zone's own (activity/activityMath.ts): the
 * month of a record is read from its day key, the day as the agent's clock had it, and never from a moment in UTC.
 */
export function countMonth(entries: readonly { type: string; date: string; agentId: string }[], month: string, agentId: string, monthOf: (dayKey: string) => string): MonthCounts {
  const out = zeroCounts()
  for (const e of entries) if (e.agentId === agentId && monthOf(e.date) === month && e.type in out) out[e.type as Kind] += 1
  return out
}

const isGoal = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
const whole = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.trunc(v) : 0)

/** How many days of the shown month passed, today included. A month that ended: all its days. */
export function daysPassed(month: string, today: string): number {
  const all = daysInMonth(month)
  if (month < today.slice(0, 7)) return all
  if (month > today.slice(0, 7)) return 0
  return Math.min(all, Math.max(1, dayOfMonth(today)))
}

/**
 * monthly goal x days passed / days in the month, or null when there is nothing to expect: no goal (missing, zero,
 * not a number), or a month that did not begin. In a month that ended this is the whole monthly goal.
 */
export function expectedSoFar(goal: number | null | undefined, month: string, today: string): number | null {
  const all = daysInMonth(month)
  const passed = daysPassed(month, today)
  if (!isGoal(goal) || all === 0 || passed === 0) return null
  return passed === all ? goal : (goal * passed) / all
}

export type StatusRow = {
  kind: Kind
  goal: number | null
  /** what was expected until today, or null when the kind has no monthly goal */
  expected: number | null
  count: number
  /** 0 to 100, or null when the kind is left out of the sum */
  percent: number | null
  counted: boolean
}

export type MonthStatus = {
  light: Light
  /** the average of the counted kinds, 0 to 100, or null when there is nothing to measure (no plan, no goals) */
  percent: number | null
  /** days of the month that passed, today included */
  days: number
  daysInMonth: number
  /** true for a month that already ended */
  ended: boolean
  rows: StatusRow[]
  /** how many kinds entered the average */
  counted: number
  /** how many records the month holds, of every kind */
  total: number
}

/** The colour of a percent, on a day that shows colours. */
export const lightOf = (percent: number): 'green' | 'yellow' | 'red' => (percent >= GREEN_FROM ? 'green' : percent >= YELLOW_FROM ? 'yellow' : 'red')

/**
 * One month of one agent. `planDone` is false until the wizard was finished; `today` is a day key and `month` the
 * month that is shown. Every number here is shown on the screen as it is, so a person can follow it with a pencil.
 */
export function monthStatus(input: { planDone: boolean; goals: MonthGoals | null; counts: MonthCounts; month: string; today: string }): MonthStatus {
  const all = daysInMonth(input.month)
  const days = daysPassed(input.month, input.today)
  const ended = input.month < input.today.slice(0, 7)
  const rows: StatusRow[] = KINDS.map((kind) => {
    const goal = input.planDone && input.goals && isGoal(input.goals[kind]) ? input.goals[kind] : null
    const expected = expectedSoFar(goal, input.month, input.today)
    const count = whole(input.counts[kind])
    // `expected` is above zero whenever it is not null, so this never divides by zero
    const percent = expected === null ? null : Math.min(100, Math.round((count / expected) * 100))
    return { kind, goal, expected, count, percent, counted: percent !== null }
  })
  const total = rows.reduce((sum, r) => sum + r.count, 0)
  const base = { days, daysInMonth: all, ended, rows, total }
  if (!input.planDone || !input.goals) return { ...base, light: 'no-plan', percent: null, counted: 0 }
  const counted = rows.filter((r) => r.counted)
  if (counted.length === 0) return { ...base, light: 'no-goals', percent: null, counted: 0 }
  const percent = Math.round(counted.reduce((sum, r) => sum + (r.percent as number), 0) / counted.length)
  // the 1st and the 2nd of the month that runs now: the month only began, no colour yet. The percent is still shown
  const light: Light = !ended && days <= START_DAYS ? 'month-start' : lightOf(percent)
  return { ...base, light, percent, counted: counted.length }
}

/** One figure after the point, as the screen writes a number that was expected: 4.2 */
export const round1 = (n: number) => Math.round(n * 10) / 10
