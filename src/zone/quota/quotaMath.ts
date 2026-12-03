/**
 * "מכסת מודעות" (prompt 22, Itzik 3.12.2026): how many ads an agent of the office has, and the alerts of the zone's bell.
 *
 * In the office the ads come from the office. Nobody pays for an ad here, so there are no prices, no packages and no
 * "who pays". "יד 2" and "מדלן" are only a label on a record: nothing is published anywhere and nothing is read from them.
 *
 * The sum is open, and the screens show it ("איך חישבנו"):
 *   what is left = what was given - what was used - what was handed back
 *   What is left never goes under 0: a use is refused at 0, and no more than what is left can be handed back.
 *
 * The rule of the alerts, for the demo:
 *   what is left went down from above 2 to 2 or 1  ->  one alert "נשארו מעט מודעות"
 *   what is left went down to 0                    ->  one alert "המכסה נגמרה"
 *   a manager gave ads                             ->  one alert "נוספו מודעות"
 * While what is left stays at 2 or under, no second "נשארו מעט" is written. Once it rose above 2, the next time it
 * goes down to 2 or under writes a new one.
 *
 * This file runs nothing of its own and imports nothing, so the checks run it as it is.
 */

export const SITES = ['yad2', 'madlan'] as const
export type Site = (typeof SITES)[number]
export const SITE_LABEL: Record<Site, string> = { yad2: 'יד 2', madlan: 'מדלן' }

export const MOVE_KINDS = ['grant', 'use', 'return'] as const
export type MoveKind = (typeof MOVE_KINDS)[number]
export const MOVE_LABEL: Record<MoveKind, string> = { grant: 'הקצאה', use: 'שימוש', return: 'החזר' }

/** One line of an agent's quota. A use is always one ad; a grant and a return carry a whole number above 0. */
export type QuotaMove = {
  id: string
  agentId: string
  kind: MoveKind
  amount: number
  /** the day it is for, "YYYY-MM-DD" */
  date: string
  /** only on a use: the label the agent picked. Never a connection to the site. */
  site: Site | null
  /** only on a use: a short note, never with a phone number */
  note: string
  /** who wrote the line */
  by: 'agent' | 'manager'
  demo: boolean
  createdAt: number
}

export const ALERT_KINDS = ['low', 'out', 'grant'] as const
export type AlertKind = (typeof ALERT_KINDS)[number]

/** One alert of the bell. Its words are made from `kind` and `amount` alone, so it can never carry a client's detail. */
export type QuotaAlert = {
  id: string
  agentId: string
  kind: AlertKind
  /** low: how many are left. grant: how many were added. out: 0. */
  amount: number
  date: string
  createdAt: number
  readAt: number | null
  demo: boolean
}

export type QuotaData = { moves: QuotaMove[]; alerts: QuotaAlert[] }
export const emptyQuota = (): QuotaData => ({ moves: [], alerts: [] })

export const LOW_FROM = 2
export const AMOUNT_MAX = 500
export const NOTE_MAX = 80
export const NOTE_HELP = 'בלי שמות ובלי טלפונים של לקוחות'
export const PUSH_LATER = 'התראה בטלפון תגיע בהמשך'

const isDay = (v: unknown): v is string => {
  if (typeof v !== 'string') return false
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (!m) return false
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12))
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3])
}
export const isQuotaDay = isDay

/** The same rule as the activity note (activity/activityMath.ts, hasPhone): nine figures or more read as a phone. */
export const hasPhone = (text: string) => /(?:\d[\s\-.()+/]*){9,}/.test(text)
export const cleanNote = (text: unknown) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX) : '')

/** Why a note cannot be kept, in plain words, or null when it can. */
export function noteError(text: string): string | null {
  if (hasPhone(text)) return 'נראה שיש כאן מספר טלפון. ההערה נשמרת בלי טלפונים של לקוחות.'
  if (text.replace(/\s+/g, ' ').trim().length > NOTE_MAX) return `ההערה ארוכה מדי. עד ${NOTE_MAX} תווים.`
  return null
}

/** A whole number above 0 from what was typed ("5", " 12 "), or null. "2.5", "0", "-3" and "abc" are not one. */
export function wholeAmount(v: unknown): number | null {
  const text = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : ''
  if (!/^\d{1,6}$/.test(text)) return null
  const n = Number(text)
  return n > 0 ? n : null
}

export type Balance = { granted: number; used: number; returned: number; left: number }
export type QuotaState = 'ok' | 'low' | 'out'

/** The sum of one agent: what was given, used and handed back, and what is left. */
export function balanceOf(moves: QuotaMove[], agentId: string): Balance {
  const b: Balance = { granted: 0, used: 0, returned: 0, left: 0 }
  for (const m of moves) {
    if (m.agentId !== agentId) continue
    if (m.kind === 'grant') b.granted += m.amount
    else if (m.kind === 'use') b.used += m.amount
    else b.returned += m.amount
  }
  b.left = b.granted - b.used - b.returned
  return b
}

export const stateOf = (left: number): QuotaState => (left <= 0 ? 'out' : left <= LOW_FROM ? 'low' : 'ok')
export const STATE_LABEL: Record<QuotaState, string> = { ok: 'יש מודעות', low: 'נשארו מעט מודעות', out: 'המכסה נגמרה' }

/** The lines of one agent, the newest first. */
export const movesOf = (moves: QuotaMove[], agentId: string) => moves.filter((m) => m.agentId === agentId).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.createdAt - a.createdAt))

export type MoveInput = { agentId: string; kind: MoveKind; amount?: unknown; date: string; site?: Site | null; note?: string; by: 'agent' | 'manager' }

/** Why a line cannot be written, in plain words, or null when it can. `today` is "YYYY-MM-DD". */
export function moveError(moves: QuotaMove[], input: MoveInput, today: string): string | null {
  const { left } = balanceOf(moves, input.agentId)
  if (!input.agentId) return 'צריך לבחור סוכן'
  if (!isDay(input.date)) return 'צריך לבחור תאריך'
  if (input.date > today) return 'אפשר לרשום רק עד היום'
  if (input.kind === 'use') {
    if (left <= 0) return 'המכסה נגמרה, ולכן אי אפשר לרשום שימוש.'
    if (input.site !== 'yad2' && input.site !== 'madlan') return 'צריך לבחור יד 2 או מדלן'
    return noteError(input.note ?? '')
  }
  // only a manager gives ads or takes them back (in the demo: the interface only, see roles.ts)
  if (input.by !== 'manager') return 'רק המשרד מקצה ומחזיר מודעות'
  const n = wholeAmount(input.amount)
  if (n === null) return 'צריך מספר שלם גדול מ-0'
  if (n > AMOUNT_MAX) return `עד ${AMOUNT_MAX} מודעות בפעם אחת`
  if (input.kind === 'return' && n > left) return left <= 0 ? 'לא נשארו מודעות להחזיר' : left === 1 ? 'אפשר להחזיר עד מודעה אחת, זה מה שנשאר.' : `אפשר להחזיר עד ${left} מודעות, זה מה שנשאר.`
  return null
}

/** The alerts a change of the sum writes, by the rule at the top of this file. `added` is above 0 only on a grant. */
export function alertsFor(before: number, after: number, added: number): { kind: AlertKind; amount: number }[] {
  const out: { kind: AlertKind; amount: number }[] = []
  if (added > 0) out.push({ kind: 'grant', amount: added })
  if (after < before) {
    if (after <= 0 && before > 0) out.push({ kind: 'out', amount: 0 })
    else if (after > 0 && after <= LOW_FROM && before > LOW_FROM) out.push({ kind: 'low', amount: after })
  }
  return out
}

/** The short words of an alert. A number and nothing else: no name, no phone, no address. */
export function alertText(a: Pick<QuotaAlert, 'kind' | 'amount'>): string {
  if (a.kind === 'out') return 'המכסה נגמרה'
  if (a.kind === 'low') return a.amount === 1 ? 'נשארה מודעה אחת' : `נשארו ${a.amount} מודעות`
  return a.amount === 1 ? 'נוספה מודעה אחת' : `נוספו ${a.amount} מודעות`
}

export type Stamp = { id: string; createdAt: number; demo: boolean }

/**
 * One line is written, with the alerts it brings. Null when the line cannot be written (see moveError).
 * The whole of the rules is here, so the store only hands it a moment, an id and the mark of the demo.
 */
export function applyMove(data: QuotaData, input: MoveInput, today: string, stamp: Stamp): { data: QuotaData; move: QuotaMove; alerts: QuotaAlert[] } | null {
  if (moveError(data.moves, input, today) !== null) return null
  const before = balanceOf(data.moves, input.agentId).left
  const amount = input.kind === 'use' ? 1 : (wholeAmount(input.amount) as number)
  const move: QuotaMove = {
    id: stamp.id,
    agentId: input.agentId,
    kind: input.kind,
    amount,
    date: input.date,
    site: input.kind === 'use' ? (input.site as Site) : null,
    note: input.kind === 'use' ? cleanNote(input.note) : '',
    by: input.by,
    demo: stamp.demo,
    createdAt: stamp.createdAt,
  }
  const after = before + (input.kind === 'grant' ? amount : -amount)
  const alerts: QuotaAlert[] = alertsFor(before, after, input.kind === 'grant' ? amount : 0).map((a, i) => ({ id: `${stamp.id}-al${i}`, agentId: input.agentId, kind: a.kind, amount: a.amount, date: today, createdAt: stamp.createdAt + i, readAt: null, demo: stamp.demo }))
  return { data: { moves: [...data.moves, move], alerts: [...data.alerts, ...alerts] }, move, alerts }
}

/** The alerts of one agent, the newest first. An alert of another agent is never in it. */
export const alertsOf = (alerts: QuotaAlert[], agentId: string) => alerts.filter((a) => a.agentId === agentId).sort((a, b) => b.createdAt - a.createdAt)

/** One alert is marked as read, by the agent it is for. */
export function markRead(data: QuotaData, id: string, agentId: string, at: number): QuotaData {
  if (!data.alerts.some((a) => a.id === id && a.agentId === agentId && a.readAt === null)) return data
  return { ...data, alerts: data.alerts.map((a) => (a.id === id && a.agentId === agentId ? { ...a, readAt: at } : a)) }
}

// ------------------------------------------------------------------ the example quotas of the demo

/** A day key, `n` days before `today`. */
function daysBefore(today: string, n: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today)
  const d = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)) : new Date()
  d.setUTCDate(d.getUTCDate() - n)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

/**
 * The invented quotas of the demo, every line `demo: true`. Given / used / handed back, and what is left:
 *   the agent who is signed in   10 / 4 / 0   6 left   (plenty)
 *   demo-a1                       8 / 3 / 0   5 left   (plenty)
 *   demo-a2                       6 / 4 / 0   2 left   ("נשארו מעט")
 *   demo-a3                       5 / 5 / 0   0 left   ("המכסה נגמרה")
 *   demo-a4                       6 / 1 / 2   3 left   (plenty, with an example of a return)
 * The lines are written through `applyMove`, so the example alerts come from the same rule as the real ones.
 */
export const DEMO_QUOTAS: { who: 'me' | string; granted: number; used: number; returned: number }[] = [
  { who: 'me', granted: 10, used: 4, returned: 0 },
  { who: 'demo-a1', granted: 8, used: 3, returned: 0 },
  { who: 'demo-a2', granted: 6, used: 4, returned: 0 },
  { who: 'demo-a3', granted: 5, used: 5, returned: 0 },
  { who: 'demo-a4', granted: 6, used: 1, returned: 2 },
]

export function seedQuota(meId: string, today: string): QuotaData {
  let data = emptyQuota()
  let n = 0
  const write = (input: MoveInput) => {
    n += 1
    const done = applyMove(data, input, today, { id: `demo-q-${n}`, createdAt: n * 10, demo: true })
    // an example alert carries the day of its line, not the day the demo was opened
    if (done) data = { moves: done.data.moves, alerts: done.data.alerts.map((al) => (done.alerts.some((x) => x.id === al.id) ? { ...al, date: input.date } : al)) }
  }
  for (const q of DEMO_QUOTAS) {
    const agentId = q.who === 'me' ? meId : q.who
    write({ agentId, kind: 'grant', amount: q.granted, date: daysBefore(today, 20), by: 'manager' })
    for (let i = 0; i < q.used; i += 1) write({ agentId, kind: 'use', date: daysBefore(today, 16 - i * 3 > 0 ? 16 - i * 3 : 1), site: i % 2 === 0 ? 'yad2' : 'madlan', note: '', by: 'agent' })
    if (q.returned > 0) write({ agentId, kind: 'return', amount: q.returned, date: daysBefore(today, 2), by: 'manager' })
  }
  return data
}

// ------------------------------------------------------------------ reading what was kept

/**
 * Whatever stood in the quota's slot, as data the screens can trust, or null when it is not a quota at all (the
 * caller then puts the example in). The lines are read in the order they were written, and a line that would take
 * what is left under 0 is dropped.
 */
export function normalizeQuota(raw: unknown): QuotaData | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, any>
  if (!Array.isArray(r.moves)) return null
  const seen = new Set<string>()
  const moves: QuotaMove[] = []
  const left: Record<string, number> = {}
  const rows = (r.moves as any[]).filter((m) => m && typeof m === 'object').sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0))
  for (const m of rows) {
    if (typeof m.id !== 'string' || !m.id || seen.has(m.id) || typeof m.agentId !== 'string' || !m.agentId || !isDay(m.date)) continue
    if (m.kind !== 'grant' && m.kind !== 'use' && m.kind !== 'return') continue
    const amount = m.kind === 'use' ? 1 : wholeAmount(m.amount)
    if (amount === null || amount > AMOUNT_MAX) continue
    const site: Site | null = m.kind === 'use' ? (m.site === 'madlan' ? 'madlan' : m.site === 'yad2' ? 'yad2' : null) : null
    if (m.kind === 'use' && site === null) continue
    const now = left[m.agentId] ?? 0
    const next = now + (m.kind === 'grant' ? amount : -amount)
    if (next < 0) continue
    left[m.agentId] = next
    seen.add(m.id)
    const note = m.kind === 'use' ? cleanNote(m.note) : ''
    moves.push({ id: m.id, agentId: m.agentId, kind: m.kind, amount, date: m.date, site, note: hasPhone(note) ? '' : note, by: m.by === 'manager' ? 'manager' : 'agent', demo: m.demo !== false, createdAt: typeof m.createdAt === 'number' && Number.isFinite(m.createdAt) ? m.createdAt : 0 })
  }
  const alerts: QuotaAlert[] = []
  const seenA = new Set<string>()
  for (const a of Array.isArray(r.alerts) ? (r.alerts as any[]) : []) {
    if (!a || typeof a !== 'object' || typeof a.id !== 'string' || !a.id || seenA.has(a.id) || typeof a.agentId !== 'string' || !a.agentId || !isDay(a.date)) continue
    if (a.kind !== 'low' && a.kind !== 'out' && a.kind !== 'grant') continue
    const amount = a.kind === 'out' ? 0 : wholeAmount(a.amount)
    if (amount === null || (a.kind === 'low' && amount > LOW_FROM)) continue
    seenA.add(a.id)
    alerts.push({ id: a.id, agentId: a.agentId, kind: a.kind, amount, date: a.date, createdAt: typeof a.createdAt === 'number' && Number.isFinite(a.createdAt) ? a.createdAt : 0, readAt: typeof a.readAt === 'number' && Number.isFinite(a.readAt) ? a.readAt : null, demo: a.demo !== false })
  }
  return { moves, alerts }
}
