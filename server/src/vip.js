/**
 * Prompt 110: a VIP invitation to the MVP. Staff press one button on a card of the early sign-up, the broker gets a
 * personal e-mail, opens their own page (/kehila/vip) where the details are already filled in, agrees to the terms
 * and is inside the community.
 *
 * The secret of an invitation is made here and handed out once: in the e-mail, and in the answer to the staff member
 * who sent it (to pass on by hand). The database keeps its SHA-256 only. It is never part of an address of this
 * server (the page sends it in the body of a POST), never logged and never part of an error.
 *
 * An invitation lives 14 days and works once. A new one for the same sign-up ends the one before it.
 * The sign-up stays in `community_waitlist`, and from now on it points at the broker in `members` (member_id), so
 * what the sign-up earned (the three friends: `priority_launch_month`) is found from the member.
 * Nothing of the office (`leads`) is read or written here.
 */
import { readBrokerCities } from './cities.js'
import { PUBLIC_SITE, VIP_DAYS, firstName, vipInviteMail } from './referralMail.js'
import { israeliMobile, view, withCodes } from './waitlist.js'

/** the terms a broker agrees to on the page of the invitation. The site shows the same word (src/config/terms.ts) */
export const TERMS_VERSION = 'v2-2026-12-30'

const HOUR = 3600_000
const DAY = 24 * HOUR
const SENDS_A_DAY = 3
const ID = /^[a-f0-9]{16}$/
/** the secret of a link: 32 random bytes, as letters that an address can carry */
const SECRET = /^[A-Za-z0-9_-]{40,64}$/

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const ipOf = (request) => request.headers.get('cf-connecting-ip') ?? 'local'
const listOf = (text) => {
  try {
    const v = JSON.parse(text)
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
/** a phone as it is compared: 05XXXXXXXX for an Israeli mobile however it was typed, the digits alone for any other */
const phoneKey = (v) => israeliMobile(v) || String(v ?? '').replace(/\D/g, '')
/** the site a link leads to: the server's own setting, and never a local or a test address */
const siteOf = (env) => {
  const s = String(env.SITE_URL ?? '').replace(/\/$/, '')
  return /^https:\/\/[^/]+$/.test(s) && !/localhost|127\.0\.0\.1/.test(s) ? s : PUBLIC_SITE
}

/** a broker who already has a place in the community (approved, or waiting for an answer), by address or by phone */
async function memberOf(env, email, phone) {
  const all = (await env.DB.prepare("SELECT id, email, phone, status FROM members WHERE status IN ('approved', 'pending')").all()).results
  const key = phoneKey(phone)
  return all.find((m) => m.email === email) ?? (key ? all.find((m) => phoneKey(m.phone) === key) : null) ?? null
}

const stateOf = (invite, now) => (invite.used_at ? 'used' : invite.revoked_at ? 'revoked' : invite.expires_at < now ? 'expired' : 'open')

/**
 * What the staff screen shows of each sign-up: the last invitation (when, by whom, and where it stands), and the
 * broker it became. One read of each table for the whole list.
 * @returns {Promise<(row: object) => { vip: object | null, member: object | null }>}
 */
export async function vipFacts(env) {
  const now = Date.now()
  const invites = (await env.DB.prepare('SELECT waitlist_id, created_at, expires_at, used_at, revoked_at, sent_by, send_count FROM community_vip_invites ORDER BY created_at, rowid').all()).results
  const members = (await env.DB.prepare('SELECT id, email, phone, status FROM members').all()).results
  const last = new Map()
  const today = new Map()
  for (const i of invites) {
    last.set(i.waitlist_id, i)
    if (i.created_at > now - DAY) today.set(i.waitlist_id, (today.get(i.waitlist_id) ?? 0) + 1)
  }
  return (row) => {
    const i = last.get(row.id)
    const linked = row.member_id ? members.find((m) => m.id === row.member_id) : null
    const key = phoneKey(row.phone)
    const other = linked ? null : members.find((m) => (m.status === 'approved' || m.status === 'pending') && (m.email === row.email || (key && phoneKey(m.phone) === key)))
    return {
      vip: i ? { invited_at: i.created_at, sent_by: i.sent_by, expires_at: i.expires_at, state: stateOf(i, now), send_count: i.send_count, sends_today: today.get(row.id) ?? 0 } : null,
      member: linked ? { status: linked.status, joined_at: row.onboarded_at ?? null, via: 'vip' } : other ? { status: other.status, joined_at: null, via: 'other' } : null,
    }
  }
}

/**
 * POST /api/admin/early-signups/:id/vip-invite (staff only: index.js checks the session before this is called).
 * Makes a new invitation, ends the open one before it, marks the sign-up "הוזמן" and sends the e-mail. The answer
 * carries the link too, for staff to pass on by hand (nothing is ever sent to WhatsApp from here).
 * @param {{ newId: Function, newToken: Function, sha: Function, sendMail: Function }} tools from index.js
 */
export async function vipInviteAdmin(env, id, staff, tools) {
  if (!ID.test(id)) return json({ error: 'מזהה הנרשם לא תקין.' }, 400)
  let row = await env.DB.prepare('SELECT * FROM community_waitlist WHERE id = ?').bind(id).first()
  if (!row) return json({ error: 'הנרשם לא נמצא.' }, 404)
  if (row.member_id || (await memberOf(env, row.email, row.phone))) return json({ error: 'הנרשם הזה כבר חבר בקהילה, ולכן לא נשלחה הזמנה.', code: 'member' }, 409)
  const now = Date.now()
  const sent = (await env.DB.prepare('SELECT COUNT(*) AS n FROM community_vip_invites WHERE waitlist_id = ? AND created_at > ?').bind(id, now - DAY).first())?.n ?? 0
  if (sent >= SENDS_A_DAY) return json({ error: `אפשר לשלוח עד ${SENDS_A_DAY} הזמנות ביום לאותו נרשם. נסו שוב מחר.`, code: 'limit' }, 429)
  row = await withCodes(env, row)
  const all = (await env.DB.prepare('SELECT COUNT(*) AS n FROM community_vip_invites WHERE waitlist_id = ?').bind(id).first())?.n ?? 0

  const secret = tools.newToken()
  await env.DB.batch([
    env.DB.prepare('UPDATE community_vip_invites SET revoked_at = ? WHERE waitlist_id = ? AND used_at IS NULL AND revoked_at IS NULL').bind(now, id),
    env.DB.prepare('INSERT INTO community_vip_invites (id, waitlist_id, token_hash, created_at, expires_at, sent_by, send_count) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(tools.newId(), id, await tools.sha(secret), now, now + VIP_DAYS * DAY, staff.email, all + 1),
    env.DB.prepare("UPDATE community_waitlist SET status = 'invited', updated_by = ?, updated_at = ? WHERE id = ?").bind(staff.name, now, id),
  ])
  const link = `${siteOf(env)}/kehila/vip?t=${secret}`
  // a broker who asked for no more updates gets no e-mail: staff pass the link on by hand
  const mail = row.marketing_opt_out ? 'opt_out' : await tools.sendMail(env, { to: row.email, kind: 'vip_invite', ...vipInviteMail({ row, link }) })
  const fresh = await env.DB.prepare('SELECT * FROM community_waitlist WHERE id = ?').bind(id).first()
  return json({ ok: true, link, mailed: mail === 'sent' || mail === 'test', mail, signup: { ...view(fresh), ...(await vipFacts(env))(fresh) } })
}

const GONE = {
  bad: [404, 'הקישור לא תקין.'],
  expired: [410, 'הקישור פג תוקף.'],
  revoked: [410, 'הקישור הזה הוחלף בקישור חדש יותר.'],
  used: [409, 'הקישור הזה כבר שימש לכניסה.'],
  member: [409, 'כבר יש לך חשבון בקהילה.'],
}
/** an answer about an invitation that cannot be used: which of the five it is, and not a word about anybody */
const gone = (code) => json({ error: GONE[code][1], code }, GONE[code][0])

/** the invitation of a secret, and the sign-up it belongs to. `state` is 'open' only when it can be used now */
async function find(env, secret, tools) {
  if (typeof secret !== 'string' || !SECRET.test(secret)) return { state: 'bad' }
  const invite = await env.DB.prepare('SELECT * FROM community_vip_invites WHERE token_hash = ?').bind(await tools.sha(secret)).first()
  if (!invite) return { state: 'bad' }
  const state = stateOf(invite, Date.now())
  if (state !== 'open') return { state }
  const row = await env.DB.prepare('SELECT * FROM community_waitlist WHERE id = ?').bind(invite.waitlist_id).first()
  if (!row) return { state: 'bad' }
  if (row.member_id || (await memberOf(env, row.email, row.phone))) return { state: 'member' }
  return { state: 'open', invite, row }
}

/**
 * POST /api/vip-invite/lookup (public) { token }: what the page of the invitation shows. Only what that page needs:
 * the name, the phone, the address, the cities, whether the benefit of three friends was earned, and whether a
 * licence number is still missing. There is no "founder number" anywhere in this system, so none is sent.
 */
export async function vipLookup(env, request, tools) {
  if (!(await tools.allowed(env, `viplook:${ipOf(request)}`, 60, HOUR))) return json({ error: 'יותר מדי בקשות. נסו שוב בעוד שעה.', code: 'rate' }, 429)
  const b = await request.json().catch(() => null)
  const got = await find(env, b?.token, tools)
  if (got.state !== 'open') return gone(got.state)
  const { row, invite } = got
  return json({
    ok: true,
    name: row.full_name,
    first_name: firstName(row.full_name),
    phone: row.phone,
    email: row.email,
    cities: listOf(row.cities_json),
    priority: !!row.priority_launch_month,
    license_missing: !/^\d{4,10}$/.test(row.license_no ?? ''),
    expires_at: invite.expires_at,
    terms_version: TERMS_VERSION,
  })
}

/**
 * POST /api/vip-invite/accept (public) { token, name, phone, cities, work, office_name, license?, accept_terms }.
 * The address is the one of the sign-up and cannot be changed here. The licence number is looked up like in the
 * sign-up of the community: found, and the broker is approved (staff invited them); not found, or the registry does
 * not answer, and the request waits for staff like any other, with the usual e-mail to the approvers.
 * The broker, the spent invitation and the link from the sign-up are written in ONE batch, and only while the
 * invitation is still open: a second press, or the same secret sent twice, makes nobody twice.
 * @param {{ allowed: Function, lookupLicense: Function, newId: Function, sha: Function, later?: Function,
 *           memberView: Function, sessionFor: Function, sendWelcome: Function, askApprovers: Function }} tools
 */
export async function vipAccept(env, request, tools) {
  if (!(await tools.allowed(env, `vipacc:${ipOf(request)}`, 10, HOUR))) return json({ error: 'יותר מדי ניסיונות מהמקום הזה. נסו שוב בעוד שעה.', code: 'rate' }, 429)
  const b = await request.json().catch(() => null)
  if (!b || typeof b !== 'object' || Array.isArray(b)) return json({ error: 'הבקשה לא תקינה.' }, 400)
  const got = await find(env, b.token, tools)
  if (got.state !== 'open') return gone(got.state)
  const { row, invite } = got

  const m = {
    name: str(b.name, 80),
    phone: israeliMobile(b.phone),
    work: b.work === 'office' ? 'office' : b.work === 'solo' ? 'solo' : '',
    office_name: str(b.office_name, 80),
    // the number of the sign-up stands; one is taken from the page only when the sign-up has none
    license: /^\d{4,10}$/.test(row.license_no ?? '') ? row.license_no : String(b.license ?? '').replace(/[\s-]/g, '').slice(0, 20),
  }
  const picked = b.cities === undefined || b.cities === null ? { cities: listOf(row.cities_json) } : readBrokerCities(b.cities, { free: true })
  m.cities = (picked.cities ?? []).filter((c) => c.length >= 2)
  const fields = {}
  if (m.name.length < 2) fields.name = 'צריך שם מלא.'
  if (!m.phone) fields.phone = 'צריך מספר נייד ישראלי, למשל 050-1234567.'
  if (picked.error) fields.cities = picked.error
  else if (!m.cities.length) fields.cities = 'בוחרים לפחות עיר אחת.'
  if (!m.work) fields.work = 'בוחרים: במשרד או עצמאי.'
  if (m.work === 'office' && m.office_name.length < 2) fields.office_name = 'מה שם המשרד?'
  if (!/^\d{4,10}$/.test(m.license)) fields.license = 'מספר רישיון תיווך הוא ספרות בלבד.'
  if (b.accept_terms !== true) fields.accept_terms = 'צריך לאשר את התקנון ואת מדיניות הפרטיות.'
  if (Object.keys(fields).length) return json({ error: 'חסרים פרטים.', fields }, 400)
  if (m.work === 'solo') m.office_name = ''

  // a phone that was corrected on the page and belongs to somebody who is in the community already
  const others = (await env.DB.prepare('SELECT id, email, phone, status FROM members').all()).results
  if (others.some((x) => x.email !== row.email && phoneKey(x.phone) === m.phone)) return json({ error: 'חסרים פרטים.', code: 'phone_taken', fields: { phone: 'המספר הזה כבר רשום על שם חבר אחר בקהילה. בדקו את המספר.' } }, 409)
  // an old request of this address that was refused starts over, in its own row (the address is unique there)
  const old = others.find((x) => x.email === row.email && x.status === 'rejected')

  const found = await tools.lookupLicense(env, m.license)
  const approved = found.status === 'verified'
  // found in the registry: the name is the registry's, as in the sign-up of the community
  if (found.name) m.name = found.name
  const now = Date.now()
  const id = old?.id ?? tools.newId()
  const by = `הזמנת VIP (${invite.sent_by})`
  const open = 'EXISTS (SELECT 1 FROM community_vip_invites WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?)'
  const values = [m.name, m.phone, m.license, m.work, m.office_name, JSON.stringify(m.cities), found.status, found.name ?? '', approved ? 'approved' : 'pending', now, approved ? now : null, approved ? by : null, TERMS_VERSION, now]
  const write = old
    ? env.DB.prepare(`UPDATE members SET name=?, phone=?, license=?, work=?, office_name=?, cities=?, areas='', license_status=?, registry_name=?, status=?, reason='', created_at=?, decided_at=?, decided_by=?, terms_version=?, terms_accepted_at=? WHERE id = ? AND status = 'rejected' AND ${open}`).bind(...values, id, invite.id, now)
    : env.DB.prepare(`INSERT INTO members (id, email, name, phone, license, work, office_name, cities, license_status, registry_name, status, created_at, decided_at, decided_by, terms_version, terms_accepted_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${open}`).bind(id, row.email, ...values, invite.id, now)
  let done
  try {
    done = await env.DB.batch([
      write,
      env.DB.prepare(`UPDATE community_waitlist SET member_id = ?, onboarded_at = ? WHERE id = ? AND member_id IS NULL AND ${open}`).bind(id, now, row.id, invite.id, now),
      // last: the two lines above pass only while the invitation is open
      env.DB.prepare('UPDATE community_vip_invites SET used_at = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL').bind(now, invite.id),
    ])
  } catch (e) {
    // the address came into `members` another way at this very moment
    if (/UNIQUE/i.test(String(e?.message ?? e))) return gone('member')
    throw e
  }
  // the same secret a moment before: that one made the broker, and this one makes nothing
  if (done[0]?.meta?.changes !== 1) return gone('used')

  const member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first()
  if (!approved) {
    // waits for staff like any request to join: it is under "בקשות", and the approvers get their usual e-mail
    const ask = Promise.resolve(tools.askApprovers(env, member)).catch(() => null)
    if (tools.later && env.TEST_MODE !== '1') tools.later(ask)
    else await ask
    return json({ ok: true, status: 'pending', name: member.name })
  }
  // in at once, with no link and no code: the session is the same one a sign-in opens. One e-mail, "ברוכים הבאים"
  const session = await tools.sessionFor(env, member)
  const hello = Promise.resolve(tools.sendWelcome(env, member)).catch(() => null)
  if (tools.later && env.TEST_MODE !== '1') tools.later(hello)
  else await hello
  if (!session) return json({ ok: true, status: 'approved', name: member.name, token: null })
  return json({ ok: true, status: 'approved', name: member.name, token: session.token, member: session.member, staff: session.staff })
}
