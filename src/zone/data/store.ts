import { useSyncExternalStore } from 'react'
import { SCHEMA_VERSION, seed, seedTeam, upgrade } from './schema'
import type { ModuleId, Role, TeamData, ZoneData, ZoneEnvelope } from './schema'
import { emptyPlan } from '../plan/planMath'
import type { PlanData } from '../plan/planMath'
import { cleanNote, dayKey, emptyActivity, hasPhone, isDayKey, newId } from '../activity/activityMath'
import type { ActivityData, ActivityEntry, ActivityType } from '../activity/activityMath'
import { cleanMessage, messageError } from '../team/teamMath'
import type { TeamMessage } from '../team/teamMath'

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
  async setModule(id: Exclude<ModuleId, 'plan' | 'activity' | 'team'>, value: unknown) {
    commit({ ...env.data, modules: { ...env.data.modules, [id]: value } })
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
  return useZone((d) => d.modules.plan ?? NO_PLAN)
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

/** For code outside React (and for the checks): what the zone holds now. */
export const zoneSnapshot = () => env
