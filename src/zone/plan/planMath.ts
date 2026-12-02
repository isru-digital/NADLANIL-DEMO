/**
 * "התוכנית שלי" (prompt 18, Itzik 2.12.2026): the sums of the plan, and nothing else.
 *
 * No AI and no invented numbers: every figure on the screen comes from what the agent typed, through the few lines
 * below, and the screen shows each formula in words. This file imports nothing, so the checks run it as it is.
 *
 * The chain:
 *   deals a year     = yearly income goal / average commission        (rounded up: a deal is whole)
 *   meetings a year  = deals a year x meetings for one deal            (rounded up)
 *   showings a year  = meetings a year x showings for one meeting      (rounded up)
 *   recruits a year  = what the agent typed
 *   a month          = a year / 12
 *   a week           = a year / work weeks in the year
 * A missing or impossible input (empty, zero where it divides, not a number) gives `null`, never Infinity or NaN.
 */

export type PlanInputs = {
  /** yearly income goal from commissions, in shekels */
  annualIncome: number | null
  /** average commission for one deal, in shekels */
  avgCommission: number | null
  /** "מתוך כמה פגישות נסגרת עסקה אחת?" */
  meetingsPerDeal: number | null
  /** "מתוך כמה הצגות נכס נקבעת פגישה אחת?" */
  showingsPerMeeting: number | null
  /** how many new agents to recruit in the year */
  recruitsPerYear: number | null
  /** work weeks in the year */
  workWeeks: number | null
}
export type PlanField = keyof PlanInputs

/**
 * What the wizard starts with. The two conversion rates are EXAMPLES ONLY, so the wizard is not empty: they are not
 * market data, and the screen marks them "ערך לדוגמה" until the agent changes them. 46 work weeks is the default
 * that was asked for (52 less holidays and time off), and can be changed.
 */
export const EXAMPLE_RATES = { meetingsPerDeal: 5, showingsPerMeeting: 3 } as const
export const DEFAULT_WEEKS = 46
export const emptyInputs = (): PlanInputs => ({
  annualIncome: null,
  avgCommission: null,
  meetingsPerDeal: EXAMPLE_RATES.meetingsPerDeal,
  showingsPerMeeting: EXAMPLE_RATES.showingsPerMeeting,
  recruitsPerYear: null,
  workWeeks: DEFAULT_WEEKS,
})

/** The most a field takes: wide enough for any real plan, small enough to keep every number readable. */
export const LIMITS: Record<PlanField, { min: number; max: number }> = {
  annualIncome: { min: 1, max: 99_999_999 },
  avgCommission: { min: 1, max: 9_999_999 },
  meetingsPerDeal: { min: 1, max: 999 },
  showingsPerMeeting: { min: 1, max: 999 },
  recruitsPerYear: { min: 0, max: 999 },
  workWeeks: { min: 1, max: 52 },
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** What a person typed, as a whole number, or null when it is empty or not a number. Commas and spaces are fine. */
export function parseWhole(text: unknown): number | null {
  if (isNum(text)) return Math.trunc(text)
  if (typeof text !== 'string') return null
  const clean = text.replace(/[\s,₪]/g, '')
  if (!/^\d+$/.test(clean)) return null
  const n = Number(clean)
  return Number.isSafeInteger(n) ? n : null
}

/** Why a field cannot be used, in plain words, or null when it can. */
export function fieldError(field: PlanField, value: number | null): string | null {
  const { min, max } = LIMITS[field]
  if (!isNum(value)) return 'צריך להזין מספר'
  if (value < min) return min === 0 ? 'המספר לא יכול להיות שלילי' : field === 'workWeeks' ? 'צריך שבוע עבודה אחד לפחות' : field === 'annualIncome' || field === 'avgCommission' ? 'הסכום צריך להיות גדול מאפס' : 'המספר צריך להיות 1 לפחות'
  if (value > max) return field === 'workWeeks' ? 'בשנה יש 52 שבועות לכל היותר' : 'המספר גדול מדי'
  return null
}

export const STEP_FIELDS: PlanField[][] = [['annualIncome'], ['avgCommission'], ['meetingsPerDeal', 'showingsPerMeeting'], ['recruitsPerYear', 'workWeeks']]

/** The fields of a step that cannot be used yet, with the reason for each. Empty when the step is fine. */
export function stepErrors(step: number, inputs: PlanInputs): Partial<Record<PlanField, string>> {
  const out: Partial<Record<PlanField, string>> = {}
  for (const f of STEP_FIELDS[step] ?? []) {
    const e = fieldError(f, inputs[f])
    if (e) out[f] = e
  }
  return out
}
export const allValid = (inputs: PlanInputs) => STEP_FIELDS.every((_, i) => Object.keys(stepErrors(i, inputs)).length === 0)

export type Goal = { year: number | null; month: number | null; week: number | null }
export type PlanResult = { deals: Goal; meetings: Goal; showings: Goal; recruits: Goal }
export type GoalId = keyof PlanResult

/** One figure after the point, so a small weekly number is still a number ("0.4"), and never a long tail. */
const round1 = (n: number) => Math.round(n * 10) / 10
/** x / by, or null when either is missing or the division is by zero. */
const per = (x: number | null, by: number | null): number | null => (isNum(x) && isNum(by) && by > 0 ? round1(x / by) : null)
const usable = (field: PlanField, v: number | null): v is number => fieldError(field, v) === null

export function computePlan(inputs: PlanInputs): PlanResult {
  const weeks = usable('workWeeks', inputs.workWeeks) ? inputs.workWeeks : null
  const goal = (year: number | null): Goal => ({ year, month: per(year, 12), week: per(year, weeks) })

  const deals = usable('annualIncome', inputs.annualIncome) && usable('avgCommission', inputs.avgCommission) ? Math.ceil(inputs.annualIncome / inputs.avgCommission) : null
  const meetings = deals !== null && usable('meetingsPerDeal', inputs.meetingsPerDeal) ? Math.ceil(deals * inputs.meetingsPerDeal) : null
  const showings = meetings !== null && usable('showingsPerMeeting', inputs.showingsPerMeeting) ? Math.ceil(meetings * inputs.showingsPerMeeting) : null
  const recruits = usable('recruitsPerYear', inputs.recruitsPerYear) ? inputs.recruitsPerYear : null

  return { deals: goal(deals), meetings: goal(meetings), showings: goal(showings), recruits: goal(recruits) }
}

/** A number as it is written on the screen: thousands with a comma, at most one figure after the point. */
export function formatNumber(n: number | null): string {
  if (!isNum(n)) return ''
  const [whole, frac] = (Math.round(n * 10) / 10).toString().split('.')
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac ? '.' + frac : '')
}

/** What is kept of the plan (see zone/data/schema.ts). `demo: true` marks it as data of the demo. */
export type PlanData = {
  demo: boolean
  /** the wizard's step, 0 to 3 */
  step: number
  /** true once the wizard was finished: the screen then shows the goals */
  done: boolean
  inputs: PlanInputs
  /** true while a conversion rate is still the example it started with */
  example: { meetingsPerDeal: boolean; showingsPerMeeting: boolean }
  updatedAt: number
}

export const emptyPlan = (): PlanData => ({ demo: true, step: 0, done: false, inputs: emptyInputs(), example: { meetingsPerDeal: true, showingsPerMeeting: true }, updatedAt: 0 })

/** Whatever was read from storage, as a plan that the screen can trust. Anything unusable becomes the empty plan. */
export function normalizePlan(raw: unknown): PlanData {
  const base = emptyPlan()
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Record<string, any>
  const src = r.inputs && typeof r.inputs === 'object' ? r.inputs : null
  if (!src) return base
  const inputs = { ...base.inputs }
  for (const f of Object.keys(inputs) as PlanField[]) {
    const v = src[f]
    inputs[f] = v === null ? null : isNum(v) && v >= 0 ? Math.trunc(v) : base.inputs[f]
  }
  const step = isNum(r.step) ? Math.min(3, Math.max(0, Math.trunc(r.step))) : 0
  return {
    demo: r.demo !== false,
    step,
    done: r.done === true && allValid(inputs),
    inputs,
    example: { meetingsPerDeal: r.example?.meetingsPerDeal !== false, showingsPerMeeting: r.example?.showingsPerMeeting !== false },
    updatedAt: isNum(r.updatedAt) ? r.updatedAt : 0,
  }
}
