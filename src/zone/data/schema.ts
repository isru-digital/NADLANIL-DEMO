/**
 * "אזור הסוכן" (prompt 17, Itzik 1.12.2026): the shape of everything the agent zone keeps.
 *
 * The data has a version number. When the shape changes: raise SCHEMA_VERSION by one and add one step to
 * `migrations` that turns the shape before it into the new one. Whatever a browser already holds is then carried
 * forward step by step, and nothing a person entered is lost.
 */
export const SCHEMA_VERSION = 8

import { LIMITS, normalizePlan } from '../plan/planMath'
import type { PlanData } from '../plan/planMath'
import { normalizeActivity } from '../activity/activityMath'
import type { ActivityData } from '../activity/activityMath'
import { normalizeMessages } from '../team/teamMath'
import type { TeamMessage } from '../team/teamMath'
import { normalizeCalendar } from '../calendar/calendarMath'
import type { CalendarData } from '../calendar/calendarMath'
import { normalizeQuota, seedQuota } from '../quota/quotaMath'
import type { QuotaData } from '../quota/quotaMath'
import { normalizeLearning, seedLearning } from '../learn/learnMath'
import type { LearningData } from '../learn/learnMath'
import { CURRENT_BROKER_ID } from '../../config'

/** The two roles of the office's area. In the demo the role is a switch; see roles.ts for what a real server must do. */
export type Role = 'agent' | 'manager'

/** The modules that will be built one at a time. Each one gets its own slot in the data, empty until it is built. */
export const MODULE_IDS = ['plan', 'activity', 'dashboard', 'team', 'calendar', 'adQuota', 'alerts', 'learning', 'onboarding', 'report', 'sources', 'settings'] as const
export type ModuleId = (typeof MODULE_IDS)[number]

/** An agent of the office as the zone knows them. `demo: true` marks an invented example, never a real person. */
export type ZoneAgent = {
  id: string
  name: string
  city: string
  role: Role
  demo: boolean
}

/**
 * "צוות" (version 4): the example plans of the demo's invented agents, and the short messages a manager wrote.
 * The plan and the records of the agent who is signed in are NOT here: they stay in their own slots, untouched.
 */
export type TeamData = {
  /** by agent id: the plan of an example agent. An agent with no plan here did not finish the wizard yet. */
  plans: Record<string, PlanData>
  messages: TeamMessage[]
}

/**
 * "הגדרות" (version 8, prompt 47): what a manager set for the office, kept in this browser like the rest of the demo.
 *   planDefaults: the numbers the wizard of "התוכנית שלי" starts with, for an agent who has no plan yet. A field that
 *   is null has no default: the wizard starts empty there, as it always did.
 *   bell: which kinds of alerts the bell shows. A kind that is off is not written off: it only stays out of the bell.
 * Who is a manager and who is an agent is NOT here: that needs a real server (see roles.ts).
 */
export const PLAN_DEFAULT_FIELDS = ['annualIncome', 'avgCommission', 'recruitsPerYear'] as const
export type PlanDefaultField = (typeof PLAN_DEFAULT_FIELDS)[number]
export const BELL_KINDS = ['low', 'out', 'grant', 'message'] as const
export type BellKind = (typeof BELL_KINDS)[number]
export type ZoneSettings = {
  demo: boolean
  planDefaults: Record<PlanDefaultField, number | null>
  bell: Record<BellKind, boolean>
  updatedAt: number
}
export const defaultSettings = (): ZoneSettings => ({
  demo: true,
  planDefaults: { annualIncome: null, avgCommission: null, recruitsPerYear: null },
  bell: { low: true, out: true, grant: true, message: true },
  updatedAt: 0,
})

/** Whatever stood in the settings' slot, as settings the screens can trust. What cannot be used falls back to the default. */
export function normalizeSettings(raw: unknown): ZoneSettings {
  const base = defaultSettings()
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Record<string, any>
  const planDefaults = { ...base.planDefaults }
  for (const f of PLAN_DEFAULT_FIELDS) {
    const v = r.planDefaults?.[f]
    if (typeof v === 'number' && Number.isFinite(v) && Math.trunc(v) >= LIMITS[f].min && Math.trunc(v) <= LIMITS[f].max) planDefaults[f] = Math.trunc(v)
  }
  const bell = { ...base.bell }
  for (const k of BELL_KINDS) if (r.bell?.[k] === false) bell[k] = false
  return { demo: r.demo !== false, planDefaults, bell, updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : 0 }
}

export type ZoneData = {
  /** who is looking, in the demo (interface only, see roles.ts) */
  role: Role
  /** the office's people */
  agents: ZoneAgent[]
  /** one slot per module; a module defines its own shape when it is built (and raises SCHEMA_VERSION) */
  modules: Partial<Record<Exclude<ModuleId, 'plan' | 'activity' | 'team' | 'calendar' | 'adQuota' | 'learning' | 'settings'>, unknown>> & {
    /** "התוכנית שלי" (version 2): what the agent typed in the wizard. The goals are computed, never kept. */
    plan?: PlanData
    /** "הפעילות שלי" (version 3): one record for each thing the agent did. The sums of the week are computed, never kept. */
    activity?: ActivityData
    /** "צוות" (version 4): the example agents' plans, and the messages from a manager to an agent. */
    team?: TeamData
    /** "יומן ופגישות" (version 5): the meetings, a row for each time. The example agents' week is computed, never kept. */
    calendar?: CalendarData
    /** "מכסת מודעות" (version 6): the lines of every agent's quota, and the alerts of the bell. What is left is computed, never kept. */
    adQuota?: QuotaData
    /** "למידה" and "קליטה למשרד" (version 7): the courses, what each agent marked as finished, and the profile step. The progress is computed, never kept. */
    learning?: LearningData
    /** "הגדרות" (version 8): the plan's starting numbers and the bell's kinds. Not there until a manager changes something. */
    settings?: ZoneSettings
  }
}

/** What is actually written to storage: the data, wrapped with its version and a clear mark that it is demo data. */
export type ZoneEnvelope = {
  version: number
  /** true while the zone runs on example data in the browser; a real server will hand back `false` */
  demo: boolean
  savedAt: number
  data: ZoneData
}

const examplePlan = (annualIncome: number, avgCommission: number, recruitsPerYear: number): PlanData =>
  normalizePlan({ demo: true, step: 3, done: true, inputs: { annualIncome, avgCommission, meetingsPerDeal: 5, showingsPerMeeting: 3, recruitsPerYear, workWeeks: 46 }, example: { meetingsPerDeal: true, showingsPerMeeting: true }, updatedAt: 0 })

/**
 * The example plans of the demo's agents. Three have a plan (their week comes out green, yellow and red, see
 * team/teamMath.ts, DEMO_PACE) and the fourth, demo-a4, has none: "עוד אין תוכנית". All invented, all `demo: true`.
 */
export function seedTeam(): TeamData {
  return {
    plans: {
      'demo-a1': examplePlan(600_000, 30_000, 4),
      'demo-a2': examplePlan(480_000, 24_000, 0),
      'demo-a3': examplePlan(900_000, 30_000, 2),
    },
    messages: [],
  }
}

/** Whatever stood in the team's slot, as data the screens can trust. What cannot be used falls back to the example. */
export function normalizeTeam(raw: unknown): TeamData {
  const base = seedTeam()
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Record<string, any>
  const plans: Record<string, PlanData> = {}
  const src = r.plans && typeof r.plans === 'object' ? (r.plans as Record<string, unknown>) : base.plans
  for (const id of Object.keys(src)) if (src[id] && typeof src[id] === 'object') plans[id] = normalizePlan(src[id])
  return { plans, messages: normalizeMessages(r.messages) }
}

const pad2 = (n: number) => String(n).padStart(2, '0')
const todayKey = (d: Date = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`

/** The example quotas of the demo (quota/quotaMath.ts, DEMO_QUOTAS), for the agent who is signed in and the invented ones. */
export const seedAdQuota = (): QuotaData => seedQuota(CURRENT_BROKER_ID, todayKey())
/** Whatever stood in the quota's slot, as data the screens can trust. What is not a quota at all becomes the example. */
export const normalizeAdQuota = (raw: unknown): QuotaData => normalizeQuota(raw) ?? seedAdQuota()

/** The example courses of the demo and what the agents finished (learn/learnMath.ts, seedLearning). */
export const seedLearningData = (): LearningData => seedLearning(CURRENT_BROKER_ID)
/** Whatever stood in the learning slot, as data the screens can trust. What is not that at all becomes the example. */
export const normalizeLearningData = (raw: unknown): LearningData => normalizeLearning(raw) ?? seedLearningData()

/** The example data of the demo. Every record carries `demo: true`: the names are invented. */
export function seed(): ZoneData {
  return {
    role: 'agent',
    agents: [
      { id: 'demo-a1', name: 'נועם שגיא', city: 'נתניה', role: 'agent', demo: true },
      { id: 'demo-a2', name: 'טל אברהמי', city: 'חיפה', role: 'agent', demo: true },
      { id: 'demo-a3', name: 'עדי מזרחי', city: 'ראשון לציון', role: 'agent', demo: true },
      { id: 'demo-a4', name: 'שחר לוין', city: 'באר שבע', role: 'agent', demo: true },
    ],
    modules: { team: seedTeam(), adQuota: seedAdQuota(), learning: seedLearningData() },
  }
}

/**
 * migrations[n] turns data of version n into data of version n + 1.
 *   1 -> 2 (prompt 18): the plan module got its shape. Whatever stood in its slot is read as a plan, or dropped if it
 *   is not one. Everything else of the data is carried over as it is.
 *   2 -> 3 (prompt 19): the activity module got its shape, a list of records. Whatever stood in its slot is read as
 *   records, or dropped if it is not. The plan that was kept is carried over untouched.
 *   3 -> 4 (prompt 20): the team module got its shape: the example agents' plans and the managers' messages.
 *   Whatever stood in its slot is read as that, or replaced by the example. The plan and the records that were
 *   kept are carried over untouched.
 *   4 -> 5 (prompt 21): the calendar module got its shape, a list of meetings. Whatever stood in its slot is read
 *   as meetings, or becomes an empty calendar. The plan, the records and the team's slot are carried over untouched.
 *   5 -> 6 (prompt 22): the quota module got its shape: the lines of every agent's quota and the alerts of the bell.
 *   Whatever stood in its slot is read as that, or replaced by the example quotas. The plan, the records, the
 *   messages and the meetings are carried over untouched.
 *   6 -> 7 (prompt 23): the learning module got its shape: the courses, what each agent finished, and the profile
 *   step of a new agent. Whatever stood in its slot is read as that, or replaced by the example courses. The plan,
 *   the records, the messages, the meetings, the quotas and the alerts are carried over untouched.
 *   7 -> 8 (prompt 47): the settings got their shape: the plan's starting numbers and the kinds of the bell. Whatever
 *   stood in the slot is read as that; a browser that has no such slot keeps none, and the screens use the default.
 *   Everything else is carried over untouched.
 */
export const migrations: Record<number, (old: any) => any> = {
  1: (old) => {
    const modules = { ...(old?.modules ?? {}) }
    if ('plan' in modules) modules.plan = normalizePlan(modules.plan)
    return { ...old, modules }
  },
  2: (old) => {
    const modules = { ...(old?.modules ?? {}) }
    if ('activity' in modules) modules.activity = normalizeActivity(modules.activity)
    return { ...old, modules }
  },
  3: (old) => {
    const modules = { ...(old?.modules ?? {}) }
    modules.team = normalizeTeam(modules.team)
    return { ...old, modules }
  },
  4: (old) => {
    const modules = { ...(old?.modules ?? {}) }
    modules.calendar = normalizeCalendar(modules.calendar)
    return { ...old, modules }
  },
  5: (old) => {
    const modules = { ...(old?.modules ?? {}) }
    modules.adQuota = normalizeAdQuota(modules.adQuota)
    return { ...old, modules }
  },
  6: (old) => {
    const modules = { ...(old?.modules ?? {}) }
    modules.learning = normalizeLearningData(modules.learning)
    return { ...old, modules }
  },
  7: (old) => {
    const modules = { ...(old?.modules ?? {}) }
    if ('settings' in modules) modules.settings = normalizeSettings(modules.settings)
    return { ...old, modules }
  },
}

/** Brings whatever was read from storage up to the current version, or says it cannot be used (null). */
export function upgrade(raw: unknown): ZoneEnvelope | null {
  if (!raw || typeof raw !== 'object') return null
  const env = raw as Partial<ZoneEnvelope>
  if (typeof env.version !== 'number' || !env.data || typeof env.data !== 'object') return null
  // data written by a newer build than this one: do not guess at its shape, start from the example data
  if (env.version > SCHEMA_VERSION) return null
  let { version, data } = env as ZoneEnvelope
  while (version < SCHEMA_VERSION) {
    const step = migrations[version]
    if (!step) return null
    data = step(data)
    version += 1
  }
  const base = seed()
  return {
    version,
    demo: env.demo !== false,
    savedAt: typeof env.savedAt === 'number' ? env.savedAt : Date.now(),
    data: {
      role: data.role === 'manager' ? 'manager' : 'agent',
      agents: Array.isArray(data.agents) ? data.agents : base.agents,
      modules: data.modules && typeof data.modules === 'object' ? { ...data.modules, ...(data.modules.plan !== undefined ? { plan: normalizePlan(data.modules.plan) } : {}), ...(data.modules.activity !== undefined ? { activity: normalizeActivity(data.modules.activity) } : {}), team: normalizeTeam(data.modules.team), calendar: normalizeCalendar(data.modules.calendar), adQuota: normalizeAdQuota(data.modules.adQuota), learning: normalizeLearningData(data.modules.learning), ...(data.modules.settings !== undefined ? { settings: normalizeSettings(data.modules.settings) } : {}) } : { team: seedTeam(), adQuota: seedAdQuota(), learning: seedLearningData() },
    },
  }
}
