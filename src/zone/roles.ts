import { useZone, zoneActions } from './data/store'
import type { Role } from './data/schema'

/**
 * The two roles of "אזור הסוכן": an agent of the office, and a manager (אופק ואריאל).
 *
 * IMPORTANT, for the real server: in this demo the role is a switch in the interface ("צפייה כסוכן" / "צפייה
 * כמנהל") and the permissions below only decide what the INTERFACE shows. Anyone can flip the switch, and anyone can
 * change what the browser keeps. This is not security. When a real server exists, the role must come from the
 * signed-in account, and every read and every write must be checked on the SERVER: an agent's request for another
 * agent's data, or for a manager's screen, must be refused there, whatever the browser asks for.
 */
export const ROLE_LABEL: Record<Role, string> = { agent: 'צפייה כסוכן', manager: 'צפייה כמנהל' }

/** What each role may open, in the interface. The server will hold its own copy of this and enforce it. */
export type Permission = 'agent.screens' | 'manager.screens'
const allowed: Record<Role, Permission[]> = {
  agent: ['agent.screens'],
  manager: ['manager.screens'],
}
export const can = (role: Role, p: Permission) => allowed[role].includes(p)

export function useRole() {
  const role = useZone((d) => d.role)
  return { role, isManager: role === 'manager', setRole: zoneActions.setRole }
}
