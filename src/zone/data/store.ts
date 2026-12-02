import { useSyncExternalStore } from 'react'
import { SCHEMA_VERSION, seed, upgrade } from './schema'
import type { ModuleId, Role, ZoneData, ZoneEnvelope } from './schema'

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
  async setModule(id: ModuleId, value: unknown) {
    commit({ ...env.data, modules: { ...env.data.modules, [id]: value } })
  },
  /** "איפוס הדמו": back to the example data. */
  async reset() {
    adapter.clear()
    env = fresh()
    listeners.forEach((l) => l())
  },
}

/** For code outside React (and for the checks): what the zone holds now. */
export const zoneSnapshot = () => env
