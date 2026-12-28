import { useSyncExternalStore } from 'react'
import { asMember, call } from '../auth/session'
import type { Reply } from '../auth/session'

/**
 * Prompt 77 (21.12.2026): the CRM of a real, approved broker lives on the server (/api/crm/properties and
 * /api/crm/clients). The demo, a guest and staff with no broker's card never reach this file's work: `onServer` is
 * false for them, and everything stays in the browser as it always was.
 *
 * How it works, in one paragraph. The screens keep reading and changing the two lists they always did (store.tsx and
 * clients.ts), so nothing waits for the network. Each list tells this file when it changed (`seen`), and what changed
 * is sent. A change that is not on the server yet is remembered (`todo`), also over a reload, until the server says
 * yes; when it says no the broker is told, and the change stays on the screen with "לנסות שוב". A card keeps the id
 * it was born with in this browser, and `ids` knows which row of the server it is, so posts, owners and open windows
 * that point at a card never have to be rewritten.
 */
export const onServer = !!asMember

export type Kind = 'client' | 'property'
export type Row = Record<string, unknown> & { id: string; created_at: number; updated_at: number }
export type Body = Record<string, unknown>
type Item = { id: string }
type Op = 'save' | 'delete'
/** what a list gives this file: how to read it, how to write it, and how one of it looks on the server */
export type Side<T extends Item> = {
  get: () => T[]
  put: (merge: (now: T[]) => T[]) => void
  body: (x: T) => Body
  /** the server's row as a card. `was`: the card this browser already has, for what the server has no field for */
  read: (row: Row, id: string, was?: T) => T
}

const PATH: Record<Kind, string> = { client: '/api/crm/clients', property: '/api/crm/properties' }
const ONE: Record<Kind, string> = { client: 'client', property: 'property' }
const MANY: Record<Kind, string> = { client: 'clients', property: 'properties' }
// a property names its owner by the client's row, so the clients always go first
const KINDS: Kind[] = ['client', 'property']

// ---------------------------------------------------------------- what is remembered in this browser
type Kept = { ids: Record<Kind, Record<string, string>>; todo: Record<Kind, Record<string, Op>> }
const KEY = `nadlanup-crm-sync-v1:${asMember?.id ?? ''}`
const empty = (): Kept => ({ ids: { client: {}, property: {} }, todo: { client: {}, property: {} } })
function readKept(): Kept | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Kept> | null
    const e = empty()
    return v ? { ids: { ...e.ids, ...v.ids }, todo: { ...e.todo, ...v.todo } } : null
  } catch {
    return null
  }
}
const first = (onServer && readKept()) || empty()
/** card id -> row id */
let ids = first.ids
/** what this tab still has to send */
const todo = first.todo
/** what the server is known to hold, as the text of a body: a card that says the same has nothing to send */
const base: Record<Kind, Map<string, string>> = { client: new Map(), property: new Map() }

/** Writes one change over what is kept now, so two open tabs do not erase each other's. */
function keep(change: (k: Kept) => void) {
  const now = readKept() ?? { ids, todo: structuredClone(todo) }
  change(now)
  ids = now.ids
  try {
    localStorage.setItem(KEY, JSON.stringify(now))
  } catch {
    /* no room: it is remembered until the page is closed */
  }
}
const setTodo = (kind: Kind, id: string, op: Op | null) => {
  if (op) todo[kind][id] = op
  else delete todo[kind][id]
  keep((k) => {
    if (op) k.todo[kind][id] = op
    else delete k.todo[kind][id]
  })
}
const setId = (kind: Kind, id: string, row: string | null) => {
  if (row) ids[kind][id] = row
  else delete ids[kind][id]
  keep((k) => {
    if (row) k.ids[kind][id] = row
    else delete k.ids[kind][id]
  })
}

/** The server's id of a card, or null while it is only in this browser (always null in the demo). */
export const serverId = (kind: Kind, id?: string): string | null => (onServer && id ? (ids[kind][id] ?? null) : null)
/** and the other way: which card of this browser a row is */
export const cardOfRow = (kind: Kind, row: string) => Object.keys(ids[kind]).find((k) => ids[kind][k] === row) ?? row

// ---------------------------------------------------------------- what the screens show
export type ServerState = { phase: 'off' | 'idle' | 'loading' | 'ready' | 'failed'; busy: boolean; left: number; error: string }
let state: ServerState = { phase: onServer ? 'idle' : 'off', busy: false, left: 0, error: '' }
const listeners = new Set<() => void>()
const show = (p: Partial<ServerState>) => {
  state = { ...state, ...p, left: Object.keys(todo.client).length + Object.keys(todo.property).length }
  listeners.forEach((l) => l())
}
const subscribe = (cb: () => void) => {
  listeners.add(cb)
  begin()
  return () => listeners.delete(cb)
}
export const useServerCrm = () => useSyncExternalStore(subscribe, () => state)

let say: (text: string) => void = () => {}
/** the site's own message at the bottom of the screen, for a failure that happens outside the CRM's screens */
export const onServerTrouble = (tell: (text: string) => void) => {
  say = tell
}

const why = (r: Reply<unknown>) =>
  r.status === 0
    ? 'אין חיבור לשרת.'
    : r.status === 401 || r.status === 403
      ? 'ההתחברות הסתיימה. צריך להתחבר שוב.'
      : r.status === 400
        ? (r.data.error ?? 'יש פרט לא תקין.')
        : 'השרת לא הצליח לענות.'

// ---------------------------------------------------------------- the two lists
const sides: Partial<Record<Kind, Side<Item>>> = {}
const last: Partial<Record<Kind, Item[]>> = {}
export function connect<T extends Item>(kind: Kind, side: Side<T>) {
  if (onServer) sides[kind] = side as unknown as Side<Item>
}

/**
 * A list as it is now. What is different from the last time, and is not what the server already says, has to be sent.
 * `quiet`: the change was made in another tab, which sends it by itself.
 */
export function seen(kind: Kind, list: Item[], quiet = false) {
  if (!onServer) return
  const was = last[kind]
  last[kind] = list
  if (!was || was === list || quiet) return
  const before = new Map(was.map((x) => [x.id, x]))
  const now = new Map(list.map((x) => [x.id, x]))
  let any = false
  for (const x of list) {
    if (before.get(x.id) === x || base[kind].get(x.id) === text(kind, x)) continue
    setTodo(kind, x.id, 'save')
    any = true
  }
  for (const x of was) {
    if (now.has(x.id) || (!ids[kind][x.id] && !todo[kind][x.id])) continue
    setTodo(kind, x.id, 'delete')
    any = true
  }
  if (any) void run()
}
const text = (kind: Kind, x: Item) => JSON.stringify(sides[kind]!.body(x))

// ---------------------------------------------------------------- reading the server
const plain = (v: unknown) => (v === null || v === undefined || v === false || v === '' ? 0 : typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v)
/** The server cuts very long words and lists: a row that is the beginning of the card's own is still the same. */
function sameField(row: unknown, mine: unknown) {
  if (Array.isArray(row) && Array.isArray(mine)) {
    const all = [...new Set(mine.map(plain))]
    return JSON.stringify(row.map(plain)) === JSON.stringify(row.length >= 20 ? all.slice(0, row.length) : all)
  }
  const a = plain(row)
  const b = plain(mine)
  return a === b || (typeof a === 'string' && typeof b === 'string' && a.length >= 12 && a.length < b.length && b.startsWith(a))
}
const same = (row: Row, body: Body) => Object.entries(body).every(([k, v]) => sameField(row[k], v))

function take(kind: Kind, rows: Row[]) {
  const side = sides[kind]
  if (!side) return
  const mine = side.get()
  const cardOf = new Map(Object.entries(ids[kind]).map(([card, row]) => [row, card]))
  const next = { ...ids[kind] }
  // a card that was sent, and the answer never came back: its row is here, and it is not sent a second time
  for (const x of mine) {
    if (next[x.id]) continue
    const row = rows.find((r) => !cardOf.has(r.id) && same(r, side.body(x)))
    if (row) {
      next[x.id] = row.id
      cardOf.set(row.id, x.id)
    }
  }
  for (const r of rows) {
    if (cardOf.has(r.id)) continue
    next[r.id] = r.id
    cardOf.set(r.id, r.id)
  }
  // rows that are not there any more (deleted on another device)
  const live = new Set(rows.map((r) => r.id))
  for (const [card, row] of Object.entries(next)) {
    if (live.has(row)) continue
    delete next[card]
    base[kind].delete(card)
    if (todo[kind][card] === 'delete') setTodo(kind, card, null)
  }
  const had = ids[kind]
  ids[kind] = next
  keep((k) => {
    k.ids[kind] = next
  })
  // a change that waited for a card this browser no longer holds (its storage was full): the server's card is the truth
  const here = new Set(mine.map((x) => x.id))
  for (const id of Object.keys(todo[kind])) if (todo[kind][id] === 'save' && !here.has(id)) setTodo(kind, id, null)
  // cards from before the server existed, or that never got there, are sent now
  for (const x of mine) if (!next[x.id] && !had[x.id]) setTodo(kind, x.id, 'save')

  const newest = [...rows].sort((a, b) => b.created_at - a.created_at)
  const merge = (now: Item[]) => {
    const byId = new Map(now.map((x) => [x.id, x]))
    // what waits to be sent, and a card that was added this very moment
    const out: Item[] = now.filter((x) => !next[x.id] && (todo[kind][x.id] === 'save' || !here.has(x.id)))
    for (const r of newest) {
      const id = cardOf.get(r.id)!
      const was = byId.get(id)
      if (todo[kind][id]) {
        if (was) out.push(was)
        continue
      }
      out.push(was && same(r, side.body(was)) ? was : side.read(r, id, was))
    }
    return out
  }
  const after = new Map(merge(mine).map((x) => [x.id, x]))
  for (const r of rows) {
    const id = cardOf.get(r.id)!
    const x = todo[kind][id] ? side.read(r, id) : after.get(id)
    if (x) base[kind].set(id, text(kind, x))
  }
  side.put(merge)
}

async function load() {
  show({ phase: 'loading', error: '' })
  const kinds = KINDS.filter((k) => sides[k])
  const got = await Promise.all(kinds.map((k) => call<Record<string, unknown>>(PATH[k])))
  const bad = got.find((r, i) => !r.ok || !Array.isArray(r.data[MANY[kinds[i]]]))
  if (bad) {
    show({ phase: 'failed', error: `לא הצלחנו לטעון את ה-CRM מהשרת. ${why(bad)}` })
    return false
  }
  got.forEach((r, i) => take(kinds[i], r.data[MANY[kinds[i]]] as Row[]))
  show({ phase: 'ready' })
  return true
}

// ---------------------------------------------------------------- sending
/** Sends one card as it is now. Gives back what went wrong, or null. */
async function send(kind: Kind, id: string): Promise<Reply<unknown> | null> {
  const side = sides[kind]
  // a card can change again while it is on its way: it is sent until what the server holds is what is on the screen
  while (side && todo[kind][id]) {
    const op = todo[kind][id]
    const row = ids[kind][id]
    if (op === 'delete') {
      if (row) {
        const r = await call(`${PATH[kind]}/${row}`, { method: 'DELETE' })
        if (!r.ok && r.status !== 404) return r
        setId(kind, id, null)
        base[kind].delete(id)
        owned(kind, id)
      }
      // "ביטול" may have brought it back meanwhile
      if (todo[kind][id] === 'delete') setTodo(kind, id, null)
      continue
    }
    const x = side.get().find((i) => i.id === id)
    if (!x) {
      setTodo(kind, id, null)
      return null
    }
    const body = side.body(x)
    const now = JSON.stringify(body)
    const was = base[kind].get(id)
    if (row && was === now) {
      setTodo(kind, id, null)
      return null
    }
    const old = was ? (JSON.parse(was) as Body) : null
    const changed = old && row ? Object.fromEntries(Object.entries(body).filter(([k, v]) => JSON.stringify(old[k]) !== JSON.stringify(v))) : body
    // a card that is already this broker's own is sent as it is: "the same ad twice" is asked only at the import (prompt 92)
    const r = await call<Record<string, { id: string }>>(row ? `${PATH[kind]}/${row}` : PATH[kind], { method: row ? 'PUT' : 'POST', body: row || kind !== 'property' ? changed : { ...changed, allowDuplicate: true } })
    if (row && r.status === 404) {
      // it was deleted on another device while it was edited here: the edit is not lost, the card goes up again
      setId(kind, id, null)
      base[kind].delete(id)
      continue
    }
    if (!r.ok) return r
    base[kind].set(id, now)
    const made = r.data[ONE[kind]]?.id
    if (!row) {
      if (!made) return { ...r, ok: false, status: 500 }
      setId(kind, id, made)
      owned(kind, id)
    }
  }
  return null
}
/**
 * Prompt 92: a row the server has just answered with (an import that was saved or updated there directly) becomes a
 * card of the list at once, with nothing left to send. Gives back the card.
 */
export function adopt<T extends Item>(kind: Kind, row: Row): T | null {
  const side = sides[kind]
  if (!side) return null
  const id = cardOfRow(kind, row.id)
  const card = side.read(row, id, side.get().find((x) => x.id === id))
  setId(kind, id, row.id)
  setTodo(kind, id, null)
  base[kind].set(id, text(kind, card))
  side.put((now) => [card, ...now.filter((x) => x.id !== id)])
  return card as T
}

/**
 * Prompt 103: the server changed one thing of a card by itself (a new price, with the post it lifts). The card gets it
 * in its own place on the board, and that thing alone counts as sent: another change that still waits goes on waiting.
 */
export function settle<T extends Item>(kind: Kind, id: string, sentNow: Body, patch: Partial<T>) {
  const side = sides[kind]
  const was = base[kind].get(id)
  if (was) base[kind].set(id, JSON.stringify({ ...(JSON.parse(was) as Body), ...sentNow }))
  side?.put((now) => now.map((x) => (x.id === id ? { ...x, ...patch } : x)))
}

/** a client who got a row of their own (or lost it): the properties that name them say so too */
function owned(kind: Kind, id: string) {
  if (kind !== 'client') return
  for (const p of sides.property?.get() ?? []) if ((p as Item & { ownerId?: string }).ownerId === id && ids.property[p.id]) setTodo('property', p.id, 'save')
}

async function flush() {
  let trouble: Reply<unknown> | null = null
  for (const kind of KINDS) {
    // the last of the list first: the newest card is created last, and stays the first on the board
    const order = new Map((sides[kind]?.get() ?? []).map((x, i) => [x.id, i]))
    const waiting = Object.keys(todo[kind]).sort((a, b) => (order.get(b) ?? 0) - (order.get(a) ?? 0))
    for (const id of waiting) {
      const bad = await send(kind, id)
      if (!bad) continue
      trouble = bad
      // a card with a wrong detail does not hold the others; with no server there is nobody to ask
      if (bad.status !== 400) break
    }
    if (trouble && trouble.status !== 400) break
  }
  if (!trouble) return show({ error: '' })
  const error = `השינוי לא נשמר בשרת. ${why(trouble)}`
  show({ error })
  say(`${error} הוא שמור בינתיים בדפדפן הזה.`)
}

const locked = (job: () => Promise<void>): Promise<unknown> => (navigator.locks ? navigator.locks.request(KEY, job) : job())
let running = false
let again = false
let reload = false
async function run() {
  if (!onServer) return
  if (running) {
    again = true
    return
  }
  running = true
  show({ busy: true })
  do {
    again = false
    await locked(async () => {
      if (reload || state.phase !== 'ready') {
        reload = false
        if (!(await load())) {
          if (state.left) say(`השינוי לא נשמר בשרת. ${state.error} הוא שמור בינתיים בדפדפן הזה.`)
          return
        }
      }
      await flush()
    })
  } while (again && state.phase === 'ready')
  running = false
  show({ busy: false })
}
/** the first screen that shows the CRM's lists asks for them, once */
function begin() {
  if (state.phase === 'idle' && !running) queueMicrotask(() => state.phase === 'idle' && void run())
}
/** "לנסות שוב": reads the server again and sends what is waiting */
export function retryServer() {
  reload = true
  void run()
}
if (onServer) {
  window.addEventListener('online', () => (state.phase === 'failed' || state.left > 0) && retryServer())
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) ids = readKept()?.ids ?? ids
  })
}
