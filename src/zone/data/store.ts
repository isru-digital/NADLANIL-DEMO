import { useSyncExternalStore } from 'react'
import { SCHEMA_VERSION, defaultSettings, normalizeSettings, seed, seedAdQuota, seedLearningData, seedTeam, upgrade } from './schema'
import type { BellKind, ModuleId, PlanDefaultField, Role, TeamData, ZoneData, ZoneEnvelope, ZoneSettings } from './schema'
import { emptyPlan } from '../plan/planMath'
import type { PlanData } from '../plan/planMath'
import { cleanNote, dayKey, emptyActivity, hasPhone, isDayKey, newId } from '../activity/activityMath'
import type { ActivityData, ActivityEntry, ActivityType } from '../activity/activityMath'
import { cleanMessage, messageError } from '../team/teamMath'
import type { TeamMessage } from '../team/teamMath'
import { ACTIVITY_OF, applyEdit, cleanText, draftErrors, emptyCalendar, isPast, newMeetingId, nowOf, occurrenceDays, removeFrom, repeatError, NOTE_MAX as MEET_NOTE_MAX, PLACE_MAX } from '../calendar/calendarMath'
import type { CalendarData, Meeting, MeetingDraft, MeetingPatch, Repeat, Scope } from '../calendar/calendarMath'
import { applyMove, markRead } from '../quota/quotaMath'
import type { MoveInput, QuotaAlert, QuotaData, QuotaMove } from '../quota/quotaMath'
import { saveChapter, saveCourse, saveLesson, setCourseHidden, setLessonDone, setLessonHidden, setMandatory, setProfileDone } from '../learn/learnMath'
import type { LearningData } from '../learn/learnMath'

/**
 * The ONE data layer of "אזור הסוכן" (prompt 17, Itzik 1.12.2026).
 *
 * Every screen of the zone reads and writes through this file: `useZone(...)` to read, `zoneActions` to write. No
 * screen touches localStorage by itself. The day a real server exists, only the `adapter` below is replaced (by one
 * that calls the server), and the screens stay as they are. That is also why every write returns a Promise: a server
 * answers later, and the screens are already written to wait.
 */

/** Where the zone's data lives. Today: this browser. Later: the office's server. */
export type ZoneAdapter = {
  load(): ZoneEnvelope | null
  save(env: ZoneEnvelope): void
  clear(): void
}

/** One key for the whole zone. The version is inside the data (see schema.ts), not in the key's name. */
export const ZONE_KEY = 'nadlanup-zone'

const browserAdapter: ZoneAdapter = {
  load() {
    try {
      const text = localStorage.getItem(ZONE_KEY)
      return text ? upgrade(JSON.parse(text)) : null
    } catch {
      return null
    }
  },
  save(env) {
    try {
      localStorage.setItem(ZONE_KEY, JSON.stringify(env))
    } catch {
      /* storage unavailable: the data lasts until the page is closed */
    }
  },
  clear() {
    try {
      localStorage.removeItem(ZONE_KEY)
    } catch {
      /* nothing to clear */
    }
  },
}

const adapter: ZoneAdapter = browserAdapter

const fresh = (): ZoneEnvelope => ({ version: SCHEMA_VERSION, demo: true, savedAt: Date.now(), data: seed() })

let env: ZoneEnvelope = adapter.load() ?? fresh()
const listeners = new Set<() => void>()

function commit(data: ZoneData) {
  env = { ...env, version: SCHEMA_VERSION, savedAt: Date.now(), data }
  adapter.save(env)
  listeners.forEach((l) => l())
}

const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

/** Read from the zone's data. The selector must return something stable (a field of the data, not a new object). */
export function useZone<T>(select: (data: ZoneData) => T): T {
  return useSyncExternalStore(subscribe, () => select(env.data))
}

/** True while the zone shows example data: the screens write "נתוני דמו" from this, never from a constant. */
export function useZoneIsDemo(): boolean {
  return useSyncExternalStore(subscribe, () => env.demo)
}

export const zoneActions = {
  async setRole(role: Role) {
    if (env.data.role !== role) commit({ ...env.data, role })
  },
  /** A module writes its own slot through here, and nothing else of the data. */
  /** "התוכנית שלי": the wizard and the goals screen keep the plan through here, marked as demo data. */
  async setPlan(plan: PlanData) {
    commit({ ...env.data, modules: { ...env.data.modules, plan: { ...plan, demo: env.demo, updatedAt: Date.now() } } })
  },
  /** "התחלה מחדש" of the plan: only the plan goes back to empty, the rest of the zone stays. */
  async resetPlan() {
    const { plan: _gone, ...rest } = env.data.modules
    commit({ ...env.data, modules: rest })
  },
  /**
   * "רישום פעילות": one new record. The record is handed back so the screen can offer "ביטול".
   * A note with a phone number in it is never kept (the screen refuses it first; this is the second lock).
   */
  async addActivity(input: { type: ActivityType; date: string; note?: string; agentId: string }): Promise<ActivityEntry | null> {
    if (!isDayKey(input.date)) return null
    const note = cleanNote(input.note)
    const entry: ActivityEntry = { id: newId(), type: input.type, date: input.date, note: hasPhone(note) ? '' : note, agentId: input.agentId, demo: env.demo, createdAt: Date.now() }
    const now = env.data.modules.activity ?? emptyActivity()
    commit({ ...env.data, modules: { ...env.data.modules, activity: { entries: [...now.entries, entry] } } })
    return entry
  },
  /** A change to one record: its kind, its day or its note. Nothing else of it can change. */
  async updateActivity(id: string, patch: { type?: ActivityType; date?: string; note?: string }) {
    const now = env.data.modules.activity ?? emptyActivity()
    if (patch.date !== undefined && !isDayKey(patch.date)) return
    if (patch.note !== undefined && hasPhone(patch.note)) return
    const entries = now.entries.map((e) => (e.id === id ? { ...e, ...(patch.type ? { type: patch.type } : {}), ...(patch.date ? { date: patch.date } : {}), ...(patch.note !== undefined ? { note: cleanNote(patch.note) } : {}) } : e))
    commit({ ...env.data, modules: { ...env.data.modules, activity: { entries } } })
  },
  /** One record is removed, by its id, and no other. */
  async removeActivity(id: string) {
    const now = env.data.modules.activity ?? emptyActivity()
    if (!now.entries.some((e) => e.id === id)) return
    commit({ ...env.data, modules: { ...env.data.modules, activity: { entries: now.entries.filter((e) => e.id !== id) } } })
  },
  /**
   * "הודעה לסוכן": a manager writes one short message to one agent. A message with a phone number in it, an empty
   * one or one that is too long is never kept (the screen refuses it first; this is the second lock).
   *
   * IMPORTANT, for the real server: in this demo the permissions are in the interface only. Nothing here checks
   * that the one who writes is a manager, or that the one who marks "קראתי" is the agent the message is for:
   * the screens simply do not offer it to anyone else. A real server must enforce both on its own side, and must
   * hand an agent only the messages that were written to them (see roles.ts).
   */
  async sendTeamMessage(input: { toAgentId: string; text: string }): Promise<TeamMessage | null> {
    const text = cleanMessage(input.text)
    if (!input.toAgentId || messageError(text) !== null) return null
    const message: TeamMessage = { id: newId().replace(/^act-/, 'msg-'), toAgentId: input.toAgentId, text, date: dayKey(), createdAt: Date.now(), readAt: null, demo: env.demo }
    const now = env.data.modules.team ?? seedTeam()
    commit({ ...env.data, modules: { ...env.data.modules, team: { ...now, messages: [...now.messages, message] } } })
    return message
  },
  /** "קראתי": the agent the message is for marks it, and it leaves their home. The message itself is kept. */
  async markMessageRead(id: string, agentId: string) {
    const now = env.data.modules.team ?? seedTeam()
    if (!now.messages.some((m) => m.id === id && m.toAgentId === agentId && m.readAt === null)) return
    const messages = now.messages.map((m) => (m.id === id && m.toAgentId === agentId ? { ...m, readAt: Date.now() } : m))
    commit({ ...env.data, modules: { ...env.data.modules, team: { ...now, messages } } })
  },
  /**
   * "קביעת פגישה": one meeting, or a weekly series (a row for each time, sharing one `seriesId`). The rows are handed
   * back. A place or a note with a phone number in it, hours that do not hold, or a series that cannot be made are
   * never kept (the screen refuses them first; this is the second lock).
   *
   * IMPORTANT, for the real server: as everywhere in the zone, the permissions are in the interface only. Nothing
   * here checks that the one who writes into an agent's calendar is that agent or a manager, that only a manager
   * sets `byManager`, or that a manager is never handed an agent's note: the screens simply do not offer it. A real
   * server must enforce all of it on its own side (see roles.ts).
   */
  async addMeetings(input: { draft: MeetingDraft; repeat: Repeat; agentId: string; byManager?: boolean }): Promise<Meeting[] | null> {
    const d = input.draft
    if (!input.agentId || Object.keys(draftErrors(d)).length > 0 || d.type === null || repeatError(d.date, input.repeat) !== null) return null
    const days = occurrenceDays(d.date, input.repeat)
    const seriesId = days.length > 1 ? newMeetingId('series') : null
    const createdAt = Date.now()
    const rows: Meeting[] = days.map((date, i) => ({ id: newMeetingId(), agentId: input.agentId, type: d.type!, date, start: d.start, end: d.end, place: cleanText(d.place, PLACE_MAX), note: input.byManager ? '' : cleanText(d.note, MEET_NOTE_MAX), seriesId, byManager: input.byManager === true, loggedActivityId: null, demo: env.demo, createdAt: createdAt + i }))
    const now = env.data.modules.calendar ?? emptyCalendar()
    commit({ ...env.data, modules: { ...env.data.modules, calendar: { meetings: [...now.meetings, ...rows] } } })
    return rows
  },
  /** A change to a meeting: that time alone ('one'), or every time of its series ('series'). */
  async updateMeeting(id: string, draft: MeetingDraft, scope: Scope): Promise<boolean> {
    const now = env.data.modules.calendar ?? emptyCalendar()
    const target = now.meetings.find((m) => m.id === id)
    if (!target || Object.keys(draftErrors(draft)).length > 0 || draft.type === null) return false
    const patch: MeetingPatch = { type: draft.type, date: draft.date, start: draft.start, end: draft.end, place: cleanText(draft.place, PLACE_MAX), ...(target.byManager ? {} : { note: cleanText(draft.note, MEET_NOTE_MAX) }) }
    commit({ ...env.data, modules: { ...env.data.modules, calendar: { meetings: applyEdit(now.meetings, id, patch, scope) } } })
    return true
  },
  /** A meeting is removed: that time alone, or every time of its series. The records of "הפעילות שלי" stay. */
  async removeMeeting(id: string, scope: Scope) {
    const now = env.data.modules.calendar ?? emptyCalendar()
    if (!now.meetings.some((m) => m.id === id)) return
    commit({ ...env.data, modules: { ...env.data.modules, calendar: { meetings: removeFrom(now.meetings, id, scope) } } })
  },
  /**
   * "רישום כפעילות": a meeting that passed is written into "הפעילות שלי" by its kind (a meeting or a showing), on
   * the day it happened, and the meeting remembers the record. A meeting whose record still exists is never written
   * a second time. The note is not copied.
   */
  async logMeetingAsActivity(id: string): Promise<ActivityEntry | null> {
    const cal = env.data.modules.calendar ?? emptyCalendar()
    const act = env.data.modules.activity ?? emptyActivity()
    const m = cal.meetings.find((x) => x.id === id)
    const type = m ? ACTIVITY_OF[m.type] : null
    if (!m || !type || !isPast(m, nowOf())) return null
    if (m.loggedActivityId && act.entries.some((e) => e.id === m.loggedActivityId)) return null
    const entry: ActivityEntry = { id: newId(), type, date: m.date, note: '', agentId: m.agentId, demo: env.demo, createdAt: Date.now() }
    commit({ ...env.data, modules: { ...env.data.modules, activity: { entries: [...act.entries, entry] }, calendar: { meetings: cal.meetings.map((x) => (x.id === id ? { ...x, loggedActivityId: entry.id } : x)) } } })
    return entry
  },
  /**
   * "מכסת מודעות": one line of an agent's quota (ads the office gave, an ad that was used, ads handed back), with the
   * alerts it brings to that agent's bell. The line and its alerts are handed back, or null when it cannot be
   * written: a use at 0, a return of more than what is left, a number that is not whole and above 0, a note with a
   * phone number in it (the screen refuses them first; this is the second lock, see quota/quotaMath.ts).
   *
   * IMPORTANT, for the real server: as everywhere in the zone, the permissions are in the interface only. Nothing
   * here checks that the one who gives or takes back ads is really a manager, or that an agent writes a use only
   * into their own quota: `by` is whatever the screen says. A real server must take the role from the signed-in
   * account, enforce all of it on its own side, and keep what is left from going under 0 there (see roles.ts).
   */
  async addQuotaMove(input: MoveInput): Promise<{ move: QuotaMove; alerts: QuotaAlert[] } | null> {
    const now = env.data.modules.adQuota ?? seedAdQuota()
    const done = applyMove(now, input, dayKey(), { id: newId().replace(/^act-/, 'qm-'), createdAt: Date.now(), demo: env.demo })
    if (!done) return null
    commit({ ...env.data, modules: { ...env.data.modules, adQuota: done.data } })
    return { move: done.move, alerts: done.alerts }
  },
  /** An alert of the bell is marked as read, by the agent it is for. The alert itself is kept. */
  async markAlertRead(id: string, agentId: string) {
    const now = env.data.modules.adQuota ?? seedAdQuota()
    const next = markRead(now, id, agentId, Date.now())
    if (next !== now) commit({ ...env.data, modules: { ...env.data.modules, adQuota: next } })
  },
  /**
   * "למידה" and "ניהול תוכן": every change to the courses and to what an agent finished goes through here. `change`
   * is one of the pure steps of learn/learnMath.ts; a step that refuses (a name or a text with a phone number in it,
   * an empty name, a lesson an agent cannot see) hands back null and nothing is kept. True when it was kept.
   *
   * IMPORTANT, for the real server: as everywhere in the zone, the permissions are in the interface only. Nothing
   * here checks that the one who adds, edits, hides or marks "חובה לקליטה" is really a manager, or that an agent
   * marks a lesson or the profile step only for themself: the screens simply do not offer it to anyone else. A real
   * server must take the role from the signed-in account and enforce all of it on its own side, must never hand an
   * agent a hidden course or lesson, and must hand a manager only the three steps of an agent (see roles.ts).
   */
  async changeLearning(change: (data: LearningData, ids: { newId: string; demo: boolean }) => LearningData | null): Promise<boolean> {
    const now = env.data.modules.learning ?? seedLearningData()
    const next = change(now, { newId: newId().replace(/^act-/, 'ln-'), demo: env.demo })
    if (!next) return false
    if (next !== now) commit({ ...env.data, modules: { ...env.data.modules, learning: next } })
    return true
  },
  saveCourse: (input: { id?: string; title: string }) => zoneActions.changeLearning((d, x) => saveCourse(d, input, x.newId, x.demo)),
  saveChapter: (input: { courseId: string; id?: string; title: string }) => zoneActions.changeLearning((d, x) => saveChapter(d, input, x.newId)),
  saveLesson: (input: { courseId: string; chapterId: string; id?: string; title: string; text: string }) => zoneActions.changeLearning((d, x) => saveLesson(d, input, x.newId, x.demo)),
  setLessonMandatory: (lessonId: string, on: boolean) => zoneActions.changeLearning((d) => setMandatory(d, lessonId, on)),
  setLessonHidden: (lessonId: string, on: boolean) => zoneActions.changeLearning((d) => setLessonHidden(d, lessonId, on)),
  setCourseHidden: (courseId: string, on: boolean) => zoneActions.changeLearning((d) => setCourseHidden(d, courseId, on)),
  /** "סיימתי את השיעור", or taking the mark back. */
  setLessonDone: (lessonId: string, agentId: string, on: boolean) => zoneActions.changeLearning((d) => setLessonDone(d, agentId, lessonId, on)),
  /** "סיימתי" on the profile step of a new agent. */
  setProfileStepDone: (agentId: string) => zoneActions.changeLearning((d) => setProfileDone(d, agentId)),
  async setModule(id: Exclude<ModuleId, 'plan' | 'activity' | 'team' | 'calendar' | 'adQuota' | 'learning' | 'settings'>, value: unknown) {
    commit({ ...env.data, modules: { ...env.data.modules, [id]: value } })
  },
  /**
   * "הגדרות" (prompt 47): a manager's change to the plan's starting numbers or to the kinds of the bell. Only what was
   * handed over changes; a number out of its limits is dropped by normalizeSettings and the field goes back to empty.
   *
   * IMPORTANT, for the real server: as everywhere in the zone, nothing here checks who is asking (see roles.ts).
   */
  async setSettings(patch: { planDefaults?: Partial<Record<PlanDefaultField, number | null>>; bell?: Partial<Record<BellKind, boolean>> }) {
    const now = env.data.modules.settings ?? defaultSettings()
    const settings = normalizeSettings({ ...now, planDefaults: { ...now.planDefaults, ...patch.planDefaults }, bell: { ...now.bell, ...patch.bell }, demo: env.demo, updatedAt: Date.now() })
    commit({ ...env.data, modules: { ...env.data.modules, settings } })
  },
  /** "איפוס הדמו": back to the example data. */
  async reset() {
    adapter.clear()
    env = fresh()
    listeners.forEach((l) => l())
  },
}

const NO_PLAN = emptyPlan()
/** The agent's plan. Before anything was typed it is the empty plan (the same object each time). */
export function usePlan(): PlanData {
  return useZone((d) => d.modules.plan ?? startingPlan(d.modules.settings))
}

/**
 * The plan an agent with no plan starts from (prompt 47): the empty plan, with the numbers a manager set in "הגדרות"
 * already in their fields. The same object is handed back for the same settings, so the screens do not redraw for nothing.
 */
let started: { of: ZoneSettings; plan: PlanData } | null = null
function startingPlan(settings: ZoneSettings | undefined): PlanData {
  if (!settings) return NO_PLAN
  if (started?.of === settings) return started.plan
  const d = settings.planDefaults
  const any = d.annualIncome !== null || d.avgCommission !== null || d.recruitsPerYear !== null
  const plan: PlanData = any ? { ...NO_PLAN, inputs: { ...NO_PLAN.inputs, ...(d.annualIncome !== null ? { annualIncome: d.annualIncome } : {}), ...(d.avgCommission !== null ? { avgCommission: d.avgCommission } : {}), ...(d.recruitsPerYear !== null ? { recruitsPerYear: d.recruitsPerYear } : {}) } } : NO_PLAN
  started = { of: settings, plan }
  return plan
}

const NO_SETTINGS: ZoneSettings = defaultSettings()
/** "הגדרות": what a manager set. Before anything was changed it is the default (the same object each time). */
export function useSettings(): ZoneSettings {
  return useZone((d) => d.modules.settings ?? NO_SETTINGS)
}

const NO_ACTIVITY: ActivityData = emptyActivity()
/** The records of "הפעילות שלי". Before anything was written it is the empty list (the same object each time). */
export function useActivity(): ActivityData {
  return useZone((d) => d.modules.activity ?? NO_ACTIVITY)
}

const NO_TEAM: TeamData = seedTeam()
/** "צוות": the example agents' plans and the managers' messages (the same object each time until something changes). */
export function useTeam(): TeamData {
  return useZone((d) => d.modules.team ?? NO_TEAM)
}

const NO_CALENDAR: CalendarData = emptyCalendar()
/** "יומן ופגישות": every meeting that is kept. Before anything was set it is the empty calendar (the same object each time). */
export function useCalendar(): CalendarData {
  return useZone((d) => d.modules.calendar ?? NO_CALENDAR)
}

const NO_QUOTA: QuotaData = seedAdQuota()
/** "מכסת מודעות": every line of every agent's quota, and the alerts (the same object each time until something changes). */
export function useQuota(): QuotaData {
  return useZone((d) => d.modules.adQuota ?? NO_QUOTA)
}

const NO_LEARNING: LearningData = seedLearningData()
/** "למידה": the courses, what each agent finished and the profile step (the same object each time until something changes). */
export function useLearning(): LearningData {
  return useZone((d) => d.modules.learning ?? NO_LEARNING)
}

/** For code outside React (and for the checks): what the zone holds now. */
export const zoneSnapshot = () => env
