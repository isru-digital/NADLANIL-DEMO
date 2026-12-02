/**
 * "אזור הסוכן" (prompt 17, Itzik 1.12.2026): the shape of everything the agent zone keeps.
 *
 * The data has a version number. When the shape changes: raise SCHEMA_VERSION by one and add one step to
 * `migrations` that turns the shape before it into the new one. Whatever a browser already holds is then carried
 * forward step by step, and nothing a person entered is lost.
 */
export const SCHEMA_VERSION = 1

/** The two roles of the office's area. In the demo the role is a switch; see roles.ts for what a real server must do. */
export type Role = 'agent' | 'manager'

/** The modules that will be built one at a time. Each one gets its own slot in the data, empty until it is built. */
export const MODULE_IDS = ['plan', 'activity', 'dashboard', 'team', 'calendar', 'adQuota', 'alerts', 'learning', 'onboarding', 'report', 'sources'] as const
export type ModuleId = (typeof MODULE_IDS)[number]

/** An agent of the office as the zone knows them. `demo: true` marks an invented example, never a real person. */
export type ZoneAgent = {
  id: string
  name: string
  city: string
  role: Role
  demo: boolean
}

export type ZoneData = {
  /** who is looking, in the demo (interface only, see roles.ts) */
  role: Role
  /** the office's people */
  agents: ZoneAgent[]
  /** one slot per module; a module defines its own shape when it is built (and raises SCHEMA_VERSION) */
  modules: Partial<Record<ModuleId, unknown>>
}

/** What is actually written to storage: the data, wrapped with its version and a clear mark that it is demo data. */
export type ZoneEnvelope = {
  version: number
  /** true while the zone runs on example data in the browser; a real server will hand back `false` */
  demo: boolean
  savedAt: number
  data: ZoneData
}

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
    modules: {},
  }
}

/**
 * migrations[n] turns data of version n into data of version n + 1. Empty for now: version 1 is the first shape.
 * Example for the day the plan module arrives:
 *   1: (old) => ({ ...old, modules: { ...old.modules, plan: { goals: [] } } }),
 */
export const migrations: Record<number, (old: any) => any> = {}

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
      modules: data.modules && typeof data.modules === 'object' ? data.modules : {},
    },
  }
}
