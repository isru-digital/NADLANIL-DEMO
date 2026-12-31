import { sendMail } from './mail.js'
import { approvalMail, approveConfirmPage, donePage, leadMail, loginMail, rejectFormPage, rejectMail, welcomeMail } from './templates.js'
import { activityOf, dayKey, maskPhone, seen, stats } from './stats.js'
import { crm, publicProperty } from './crm.js'
import { earlySignup, earlySignupsAdmin, inviteFriend, referralInfo, referralProgress, unsubscribe } from './waitlist.js'
import { community } from './community.js'
import { vipAccept, vipInviteAdmin, vipLookup } from './vip.js'
import { publicShare, sharePage } from './shares.js'
import { staleSweep } from './listing.js'
import { dropDevice, pushApi } from './push.js'
import { media, mediaPhoto } from './media.js'
import { readBrokerCities, unlistedOf } from './cities.js'

/**
 * The community's sign-up, for real: a broker asks to join, an approver says yes or no from an e-mail (or from the
 * approvers' screen), and only an approved broker can sign in. Sign-in is by e-mail, with no passwords: the mail has a
 * link, and a 6-digit code for the app on a phone's home screen (Itzik 18.11.2026), where a link opens in the browser
 * instead of in the app. A code lives 10 minutes, works once, belongs to the address that asked for it, and dies
 * after 5 wrong tries; a new code ends the one before.
 *
 * Privacy: brokers' details are in the database only. The public can send a request and nothing else; reading
 * details needs a staff session. Tokens and sessions are kept as SHA-256 only. The Gmail app password is a secret
 * of the Worker and is never in this repository.
 */
const HOUR = 3600_000
const DAY = 24 * HOUR
const DECIDE_HOURS = 72 // the two buttons of an approval e-mail
const LOGIN_MINUTES = 30 // a sign-in link that was asked for
const WELCOME_DAYS = 7 // the sign-in button of the welcome e-mail
const SESSION_DAYS = 30
const CODE_MINUTES = 10 // a sign-in code that was asked for
const CODE_TRIES = 5 // wrong tries before a code is ended

// the addresses the site is served from: GitHub Pages, and the domain nadlanup.co.il on Cloudflare Pages
const SITE_ORIGINS = new Set(['https://isru-digital.github.io', 'https://nadlanup.co.il', 'https://www.nadlanup.co.il', 'https://nadlanup.pages.dev'])
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/

// ---------------------------------------------------------------- small tools
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } })
const html = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' } })

const b64url = (bytes) => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const newToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)))
// six digits, evenly spread (numbers past the last whole million are drawn again)
function newCode() {
  const cap = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000
  for (;;) {
    const n = crypto.getRandomValues(new Uint32Array(1))[0]
    if (n < cap) return String(n % 1_000_000).padStart(6, '0')
  }
}
const codeHash = (email, code) => sha(`code:${email}:${code}`)
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')
async function sha(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const emailOf = (v) => str(v, 160).toLowerCase()
const isEmail = (e) => /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(e)

/** The public view of a broker's own record. */
const memberView = (m) => ({
  id: m.id,
  name: m.name,
  phone: m.phone,
  email: m.email,
  license: m.license,
  work: m.work,
  office_name: m.office_name,
  cities: safeList(m.cities),
  // prompt 118a: the places that were written by hand, for staff to look at ("יישוב לא מהרשימה")
  cities_unlisted: unlistedOf(safeList(m.cities)),
  areas: m.areas,
  status: m.status,
  reason: m.reason,
  is_test: !!m.is_test,
  created_at: m.created_at,
  decided_at: m.decided_at,
  decided_by: m.decided_by,
  license_status: m.license_status ?? '',
  registry_name: m.registry_name ?? '',
})
function safeList(text) {
  try {
    const v = JSON.parse(text)
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/** A simple brake: at most `max` times per `windowMs` for a key. */
async function allowed(env, key, max, windowMs) {
  const now = Date.now()
  const row = await env.DB.prepare('SELECT n, reset_at FROM rate WHERE key = ?').bind(key).first()
  if (!row || row.reset_at < now) {
    await env.DB.prepare('INSERT INTO rate (key, n, reset_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET n = 1, reset_at = excluded.reset_at').bind(key, now + windowMs).run()
    return true
  }
  if (row.n >= max) return false
  await env.DB.prepare('UPDATE rate SET n = n + 1 WHERE key = ?').bind(key).run()
  return true
}

// ---------------------------------------------------------------- the licence number (24.11.2026)
/**
 * A broker's licence number is looked up in the Registrar of Real Estate Brokers of the Ministry of Justice, the
 * open dataset "מאגר מתווכים פעילים" on data.gov.il (resource "רשימת מתווכים מורשים"). The terms of data.gov.il allow
 * this use with the source named. The lookup is made here, on the server, never in the browser.
 *  - found: the name is the registry's, and it is kept as the broker's name
 *  - not found, or a number that is plainly made up (000000): the request still goes on, to a check by hand
 *  - the registry does not answer: the same, a check by hand
 * REGISTRY_API may point elsewhere for local tests (a fake registry); it defaults to data.gov.il.
 */
const REGISTRY_API = 'https://data.gov.il/api/3/action/datastore_search'
const LICENSE_RESOURCE = 'a0f56034-88db-4132-8803-854bcdb01ca1'
const licenseDigits = (v) => String(v ?? '').replace(/[\s-]/g, '')
// all one digit (000000, 1111111), a plain run (1234567) or zero: no registry has these
const madeUp = (d) => /^(\d)\1+$/.test(d) || '0123456789'.includes(d) || '9876543210'.includes(d) || Number(d) === 0

/** @returns {Promise<{status: 'verified' | 'not_found' | 'unavailable', name?: string}>} */
async function lookupLicense(env, digits) {
  if (!/^\d{4,10}$/.test(digits) || madeUp(digits)) return { status: 'not_found' }
  // local tests never ask the real registry: without a fake one to ask, the answer is "unavailable"
  if (env.TEST_MODE === '1' && !env.REGISTRY_API) return { status: 'unavailable' }
  const base = env.REGISTRY_API || REGISTRY_API
  const url = `${base}?resource_id=${LICENSE_RESOURCE}&limit=2&filters=${encodeURIComponent(JSON.stringify({ 'מס רשיון': Number(digits) }))}`
  try {
    const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'NadlanUP licence check' }, signal: AbortSignal.timeout(8000) })
    if (!r.ok) return { status: 'unavailable' }
    const j = await r.json().catch(() => null)
    if (!j?.success || !Array.isArray(j.result?.records)) return { status: 'unavailable' }
    const rec = j.result.records.find((x) => String(x['מס רשיון']) === String(Number(digits)))
    const name = str(rec?.['שם המתווך'], 80)
    return name.length >= 2 ? { status: 'verified', name } : { status: 'not_found' }
  } catch {
    return { status: 'unavailable' }
  }
}

/** The sign-up form asks while the broker types: the name of a licence number, or "not found". */
async function licenseCheck(env, request) {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local'
  if (!(await allowed(env, `lic:${ip}`, 30, HOUR))) return json({ error: 'יותר מדי בדיקות מהמקום הזה. נסו שוב בעוד שעה.' }, 429)
  const b = await request.json().catch(() => null)
  const digits = licenseDigits(b?.license)
  if (!/^\d{4,10}$/.test(digits)) return json({ error: 'מספר רישיון תיווך הוא ספרות בלבד.' }, 400)
  const found = await lookupLicense(env, digits)
  return json({ ok: true, ...found })
}

// ---------------------------------------------------------------- leads (24.11.2026)
/**
 * "מעוניינים לקבל מידע?" on the office page: a name, a phone, a city and a note. It is kept here and an e-mail goes to
 * ONE address only (25.11.2026, Itzik): the server setting LEADS_TO (a Cloudflare secret on the live Worker, a line in
 * server/.dev.vars locally). No address is written in this code, and the staff table plays no part: nobody in it is
 * marked or mailed for a lead. Without LEADS_TO the lead is still kept, and no e-mail goes out.
 * A lead's name and phone are for staff only, and are never shown anywhere public.
 */
const LEAD_STATUS = ['new', 'working', 'closed']
// the one address every lead's e-mail goes to, from the server's settings; '' when it is not set or not an address
const leadsTo = (env) => {
  const a = String(env.LEADS_TO ?? '').trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a) ? a : ''
}
async function newLead(env, request) {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local'
  if (!(await allowed(env, `lead:${ip}`, 5, HOUR))) return json({ error: 'יותר מדי פניות מהמקום הזה. נסו שוב בעוד שעה.' }, 429)
  const b = await request.json().catch(() => null)
  if (!b || typeof b !== 'object') return json({ error: 'הבקשה לא תקינה.' }, 400)
  // a field people never see: a robot that fills it in gets a quiet yes, and nothing is kept
  if (str(b.website, 100)) return json({ ok: true })
  const lead = { name: str(b.name, 80), phone: str(b.phone, 20), city: str(b.city, 40), note: str(b.note, 500) }
  const errors = {}
  if (lead.name.length < 2) errors.name = 'צריך שם.'
  if (lead.phone.replace(/\D/g, '').length < 9) errors.phone = 'מספר הטלפון קצר מדי.'
  if (lead.city.length < 2) errors.city = 'באיזו עיר?'
  if (Object.keys(errors).length) return json({ error: 'חסרים פרטים.', fields: errors }, 400)
  const id = newId()
  const now = Date.now()
  await env.DB.prepare('INSERT INTO leads (id, name, phone, city, note, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, lead.name, lead.phone, lead.city, lead.note, now).run()
  const to = leadsTo(env)
  if (to) await sendMail(env, { to, kind: 'lead', ...leadMail({ site: site(env), person: { name: 'צוות המשרד' }, lead: { ...lead, created_at: now }, test: env.TEST_MODE === '1' }) })
  return json({ ok: true })
}

// ---------------------------------------------------------------- tokens and sessions
async function makeToken(env, kind, { memberId = null, staffEmail = null, ttl }) {
  const token = newToken()
  await env.DB.prepare('INSERT INTO tokens (hash, kind, member_id, staff_email, expires_at) VALUES (?, ?, ?, ?, ?)').bind(await sha(token), kind, memberId, staffEmail, Date.now() + ttl).run()
  return token
}
const findToken = async (env, token, kind) => (token ? env.DB.prepare('SELECT * FROM tokens WHERE hash = ? AND kind = ?').bind(await sha(token), kind).first() : null)

async function sessionOf(env, request) {
  const auth = request.headers.get('authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  if (!token) return null
  const s = await env.DB.prepare('SELECT * FROM sessions WHERE hash = ?').bind(await sha(token)).first()
  if (!s || s.expires_at < Date.now()) return null
  const member = s.member_id ? await env.DB.prepare("SELECT * FROM members WHERE id = ? AND status = 'approved'").bind(s.member_id).first() : null
  const staff = s.staff_email ? await env.DB.prepare('SELECT * FROM staff WHERE email = ?').bind(s.staff_email).first() : null
  // a broker who is no longer approved, or staff who were removed, are signed out
  if (!member && !staff) return null
  return { hash: s.hash, member, staff }
}
const who = (s) => ({ member: s.member ? memberView(s.member) : null, staff: s.staff ? { name: s.staff.name, email: s.staff.email, approver: !!s.staff.approver } : null })

// ---------------------------------------------------------------- the e-mails
const site = (env) => String(env.SITE_URL).replace(/\/$/, '')

/** Sends the approval e-mail to every approver (or only to `onlyTo`), each with his own one-time token. */
async function askApprovers(env, origin, member, onlyTo = null) {
  const list = onlyTo ? [onlyTo] : (await env.DB.prepare('SELECT * FROM staff WHERE approver = 1').all()).results
  const out = []
  for (const approver of list) {
    const token = await makeToken(env, 'decide', { memberId: member.id, staffEmail: approver.email, ttl: DECIDE_HOURS * HOUR })
    const mail = approvalMail({ site: site(env), approver, member, yes: `${origin}/d/${token}?a=yes`, no: `${origin}/d/${token}?a=no`, hours: DECIDE_HOURS })
    out.push(await sendMail(env, { to: approver.email, kind: 'approval', ...mail }))
  }
  return out
}

/** "ברוכים הבאים" to a broker who is approved, with the button that signs them in. */
async function sendWelcome(env, member) {
  const staff = await env.DB.prepare('SELECT email FROM staff WHERE email = ?').bind(member.email).first()
  const token = await makeToken(env, 'login', { memberId: member.id, staffEmail: staff?.email ?? null, ttl: WELCOME_DAYS * DAY })
  return sendMail(env, { to: member.email, kind: 'welcome', ...welcomeMail({ site: site(env), member, enter: `${site(env)}/kehila/enter?t=${token}` }) })
}

/**
 * The decision, made once. The update only passes while the request is still pending, so two approvers (or two
 * clicks) can never both decide: the second one gets `false`.
 */
async function decide(env, member, approved, by, reason = '') {
  const done = await env.DB.prepare("UPDATE members SET status = ?, reason = ?, decided_at = ?, decided_by = ? WHERE id = ? AND status = 'pending'")
    .bind(approved ? 'approved' : 'rejected', approved ? '' : reason, Date.now(), by, member.id)
    .run()
  if (done.meta.changes !== 1) return false
  // every other button of this request is spent
  await env.DB.prepare("UPDATE tokens SET used_at = ? WHERE member_id = ? AND kind = 'decide' AND used_at IS NULL").bind(Date.now(), member.id).run()
  if (approved) {
    await sendWelcome(env, member)
  } else {
    await sendMail(env, { to: member.email, kind: 'reject', ...rejectMail({ site: site(env), member, reason }) })
  }
  return true
}

// ---------------------------------------------------------------- what the public can do
async function register(env, request, origin) {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local'
  if (!(await allowed(env, `reg:${ip}`, 6, HOUR))) return json({ error: 'יותר מדי בקשות מהמקום הזה. נסו שוב בעוד שעה.' }, 429)
  const b = await request.json().catch(() => null)
  if (!b || typeof b !== 'object') return json({ error: 'הבקשה לא תקינה.' }, 400)

  const m = {
    name: str(b.name, 80),
    phone: str(b.phone, 20),
    email: emailOf(b.email),
    license: str(b.license, 20),
    work: b.work === 'office' ? 'office' : b.work === 'solo' ? 'solo' : '',
    office_name: str(b.office_name, 80),
    cities: [],
    areas: str(b.areas, 300),
  }
  // prompt 88: up to three cities, each once. A fourth is refused, never cut silently; nothing sent is "no city", as before
  const picked = b.cities === undefined || b.cities === null ? { cities: [] } : readBrokerCities(b.cities, { free: true })
  m.cities = picked.cities ?? []
  // every field is required
  const errors = {}
  if (m.name.length < 2) errors.name = 'צריך שם מלא.'
  if (m.phone.replace(/\D/g, '').length < 9) errors.phone = 'מספר הטלפון קצר מדי.'
  if (!isEmail(m.email)) errors.email = 'כתובת המייל לא נראית תקינה.'
  if (!/^\d{4,10}$/.test(m.license.replace(/[\s-]/g, ''))) errors.license = 'מספר רישיון תיווך הוא ספרות בלבד.'
  if (!m.work) errors.work = 'בוחרים: במשרד או עצמאי.'
  if (m.work === 'office' && m.office_name.length < 2) errors.office_name = 'מה שם המשרד?'
  if (picked.error) errors.cities = picked.error
  else if (m.cities.length === 0) errors.cities = 'בוחרים לפחות עיר אחת.'
  // the neighbourhoods are optional (Itzik 18.11.2026); at least one city stays required, above
  if (Object.keys(errors).length) return json({ error: 'חסרים פרטים.', fields: errors }, 400)
  if (m.work === 'solo') m.office_name = ''
  m.license = licenseDigits(m.license)
  const found = await lookupLicense(env, m.license)
  m.license_status = found.status
  m.registry_name = found.name ?? ''
  // found in the registry: the name is the registry's, whatever was typed
  if (found.name) m.name = found.name

  const old = await env.DB.prepare('SELECT * FROM members WHERE email = ?').bind(m.email).first()
  // the answer is the same waiting screen whether or not the address was seen before: nothing about a broker leaks
  if (old && old.status === 'pending') return json({ ok: true, name: old.name })
  if (old && old.status === 'approved') {
    // already a member: a sign-in link goes to the address itself
    await sendLogin(env, m.email)
    return json({ ok: true, name: m.name })
  }
  const now = Date.now()
  const id = old?.id ?? newId()
  if (old) {
    // asked again after a rejection: the request starts over
    await env.DB.prepare("UPDATE members SET name=?, phone=?, license=?, work=?, office_name=?, cities=?, areas=?, license_status=?, registry_name=?, status='pending', reason='', created_at=?, decided_at=NULL, decided_by=NULL WHERE id=?")
      .bind(m.name, m.phone, m.license, m.work, m.office_name, JSON.stringify(m.cities), m.areas, m.license_status, m.registry_name, now, id)
      .run()
  } else {
    await env.DB.prepare('INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, license_status, registry_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, m.name, m.phone, m.email, m.license, m.work, m.office_name, JSON.stringify(m.cities), m.areas, m.license_status, m.registry_name, now)
      .run()
  }
  const member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first()
  await askApprovers(env, origin, member)
  return json({ ok: true, name: member.name, license: member.license_status })
}

/** A sign-in link to an approved broker and/or to staff. Says nothing to anyone else. */
async function sendLogin(env, email) {
  const member = await env.DB.prepare("SELECT * FROM members WHERE email = ? AND status = 'approved'").bind(email).first()
  const staff = await env.DB.prepare('SELECT * FROM staff WHERE email = ?').bind(email).first()
  if (!member && !staff) return false
  const memberId = member?.id ?? null
  const staffEmail = staff?.email ?? null
  const token = await makeToken(env, 'login', { memberId, staffEmail, ttl: LOGIN_MINUTES * 60_000 })
  // the code: a new one ends the one before, and its wrong tries start again from zero
  await endCodes(env, memberId, staffEmail)
  await env.DB.prepare('DELETE FROM rate WHERE key = ?').bind(`code-try:${email}`).run()
  const code = newCode()
  await env.DB.prepare("INSERT INTO tokens (hash, kind, member_id, staff_email, expires_at) VALUES (?, 'code', ?, ?, ?)").bind(await codeHash(email, code), memberId, staffEmail, Date.now() + CODE_MINUTES * 60_000).run()
  await sendMail(env, {
    to: email,
    kind: 'login',
    ...loginMail({ site: site(env), name: member?.name ?? staff.name, enter: `${site(env)}/kehila/enter?t=${token}`, minutes: LOGIN_MINUTES, code, codeMinutes: CODE_MINUTES }),
  })
  return true
}

/** Ends every sign-in code still open for this broker and/or staff member. */
const endCodes = (env, memberId, staffEmail) =>
  env.DB.prepare("UPDATE tokens SET used_at = ? WHERE kind = 'code' AND used_at IS NULL AND member_id IS ? AND staff_email IS ?").bind(Date.now(), memberId, staffEmail).run()
async function endCodesOf(env, email) {
  const member = await env.DB.prepare("SELECT id FROM members WHERE email = ? AND status = 'approved'").bind(email).first()
  const staff = await env.DB.prepare('SELECT email FROM staff WHERE email = ?').bind(email).first()
  if (member || staff) await endCodes(env, member?.id ?? null, staff?.email ?? null)
}

async function login(env, request) {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local'
  const b = await request.json().catch(() => null)
  const email = emailOf(b?.email)
  if (!isEmail(email)) return json({ error: 'כתובת המייל לא נראית תקינה.' }, 400)
  if (!(await allowed(env, `login-ip:${ip}`, 20, HOUR)) || !(await allowed(env, `login:${email}`, 5, HOUR))) return json({ error: 'יותר מדי בקשות. נסו שוב בעוד שעה.' }, 429)
  await sendLogin(env, email)
  // the same answer for every address
  return json({ ok: true })
}

/**
 * "כניסת צוות" on the page of the upgrade (Itzik 22.11.2026): while the site is closed, only the partners get in.
 * The code is sent ONLY to an address of the `staff` table. Nothing at all is sent to any other address, not even
 * to an approved broker (that is what /api/login does, and it is untouched).
 * It answers whether a code was sent, because Itzik asked that another address be told, in a gentle word, that the
 * site is still being built. So typing an address does say whether it is one of the staff: the three addresses are
 * work addresses, and the rate limits below (5 an hour for an address, 20 an hour from a place) keep anyone from
 * running through a list.
 */
async function staffLogin(env, request) {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local'
  const b = await request.json().catch(() => null)
  const email = emailOf(b?.email)
  if (!isEmail(email)) return json({ error: 'כתובת המייל לא נראית תקינה.' }, 400)
  if (!(await allowed(env, `login-ip:${ip}`, 20, HOUR)) || !(await allowed(env, `login:${email}`, 5, HOUR))) return json({ error: 'יותר מדי בקשות. נסו שוב בעוד שעה.' }, 429)
  const staff = await env.DB.prepare('SELECT email FROM staff WHERE email = ?').bind(email).first()
  if (!staff) return json({ ok: true, sent: false })
  await sendLogin(env, email)
  return json({ ok: true, sent: true })
}

/** A sign-in link, or the address and its code, is traded for a session, once. */
async function openSession(env, request) {
  const b = await request.json().catch(() => null)
  if (b && b.code !== undefined) return codeSession(env, request, b)
  const t = await findToken(env, str(b?.token, 200), 'login')
  if (!t) return json({ error: 'הקישור לא תקין.', code: 'bad' }, 400)
  if (t.used_at) return json({ error: 'הקישור הזה כבר שימש לכניסה. אפשר לבקש קישור חדש.', code: 'used' }, 400)
  if (t.expires_at < Date.now()) return json({ error: 'הקישור פג. אפשר לבקש קישור חדש.', code: 'expired' }, 400)
  const spent = await env.DB.prepare('UPDATE tokens SET used_at = ? WHERE hash = ? AND used_at IS NULL').bind(Date.now(), t.hash).run()
  if (spent.meta.changes !== 1) return json({ error: 'הקישור הזה כבר שימש לכניסה. אפשר לבקש קישור חדש.', code: 'used' }, 400)
  return startSession(env, t, 'אי אפשר להיכנס עם הקישור הזה.')
}

/** The 6-digit code from the e-mail. Wrong codes count against the address, whether it is known or not. */
async function codeSession(env, request, b) {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local'
  const email = emailOf(b.email)
  const code = String(b.code ?? '').replace(/\D/g, '')
  if (!isEmail(email) || code.length !== 6) return json({ error: 'הקוד הוא 6 ספרות. בודקים במייל ומקלידים שוב.', code: 'format' }, 400)
  if (!(await allowed(env, `code-ip:${ip}`, 40, HOUR))) return json({ error: 'יותר מדי ניסיונות. נסו שוב בעוד שעה.', code: 'rate' }, 429)
  const tryKey = `code-try:${email}`
  const tries = await env.DB.prepare('SELECT n, reset_at FROM rate WHERE key = ?').bind(tryKey).first()
  if (tries && tries.reset_at > Date.now() && tries.n >= CODE_TRIES) return json({ error: 'הקוד בוטל אחרי 5 ניסיונות שגויים. בקשו קוד חדש.', code: 'locked', left: 0 }, 429)

  const t = await env.DB.prepare("SELECT * FROM tokens WHERE hash = ? AND kind = 'code'").bind(await codeHash(email, code)).first()
  if (t && t.used_at) return json({ error: 'הקוד הזה כבר לא בתוקף. בקשו קוד חדש.', code: 'used' }, 400)
  if (t && t.expires_at < Date.now()) return json({ error: `הקוד פג אחרי ${CODE_MINUTES} דקות. בקשו קוד חדש.`, code: 'expired' }, 400)
  if (!t) {
    await allowed(env, tryKey, 1000, CODE_MINUTES * 60_000)
    const n = (await env.DB.prepare('SELECT n FROM rate WHERE key = ?').bind(tryKey).first())?.n ?? CODE_TRIES
    const left = Math.max(0, CODE_TRIES - n)
    if (left === 0) {
      await endCodesOf(env, email)
      return json({ error: 'זה היה הניסיון החמישי, והקוד בוטל. בקשו קוד חדש.', code: 'locked', left }, 400)
    }
    return json({ error: left === 1 ? 'הקוד לא נכון. נשאר עוד ניסיון אחד.' : `הקוד לא נכון. נשארו עוד ${left} ניסיונות.`, code: 'bad', left }, 400)
  }
  const spent = await env.DB.prepare('UPDATE tokens SET used_at = ? WHERE hash = ? AND used_at IS NULL').bind(Date.now(), t.hash).run()
  if (spent.meta.changes !== 1) return json({ error: 'הקוד הזה כבר לא בתוקף. בקשו קוד חדש.', code: 'used' }, 400)
  await env.DB.prepare('DELETE FROM rate WHERE key = ?').bind(tryKey).run()
  return startSession(env, t, 'אי אפשר להיכנס עם הקוד הזה.')
}

/** A new session for the broker and/or staff member a spent link or code belonged to. */
async function startSession(env, t, refused) {
  const token = newToken()
  const now = Date.now()
  await env.DB.prepare('INSERT INTO sessions (hash, member_id, staff_email, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').bind(await sha(token), t.member_id, t.staff_email, now, now + SESSION_DAYS * DAY).run()
  const s = await sessionOf(env, new Request('https://x/', { headers: { authorization: `Bearer ${token}` } }))
  if (!s) return json({ error: refused, code: 'bad' }, 403)
  if (s.member) await seen(env, s.member.id, true)
  return json({ ok: true, token, ...who(s) })
}

/**
 * Prompt 110: the session of a broker who came in with a VIP invitation, with no link and no code. It is the same
 * session a sign-in opens (the same table, the same 30 days), and the page keeps it the same way.
 * @returns {Promise<{ token: string, member: object | null, staff: object | null } | null>}
 */
async function sessionFor(env, member) {
  const staff = await env.DB.prepare('SELECT email FROM staff WHERE email = ?').bind(member.email).first()
  const res = await startSession(env, { member_id: member.id, staff_email: staff?.email ?? null }, '')
  return res.ok ? res.json() : null
}

// ---------------------------------------------------------------- the two buttons of an approval e-mail
async function decisionPage(env, request, origin, token, url) {
  const t = await findToken(env, token, 'decide')
  const admin = { href: `${site(env)}/kehila/admin`, label: 'למסך הניהול' }
  if (!t) return html(donePage({ site: site(env), title: 'הקישור לא תקין', text: 'הקישור הזה לא מוכר. אפשר לטפל בבקשות ממסך הניהול.', mark: '!', grey: true, link: admin }), 404)
  const member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(t.member_id).first()
  if (!member) return html(donePage({ site: site(env), title: 'הבקשה לא נמצאה', text: 'הבקשה הזו כבר לא קיימת.', mark: '!', grey: true, link: admin }), 404)
  if (member.status !== 'pending') {
    const what = member.status === 'approved' ? 'אושרה' : 'נדחתה'
    return html(donePage({ site: site(env), title: 'הבקשה כבר טופלה', text: `הבקשה של ${member.name} ${what}${member.decided_by ? ` על ידי ${member.decided_by}` : ''}.`, mark: '✓', grey: true, link: admin }))
  }
  // a spent button of a request that is waiting again: the broker signed up again after a rejection, and the
  // approvers got a new e-mail with new buttons
  if (t.used_at) return html(donePage({ site: site(env), title: 'הקישור הזה כבר לא בתוקף', text: `${member.name} נרשם שוב, ולכן נשלח מייל חדש עם כפתורים חדשים. אפשר לטפל בבקשה גם ממסך הניהול.`, mark: '!', grey: true, link: admin }), 410)
  if (t.expires_at < Date.now()) return html(donePage({ site: site(env), title: 'הקישור פג', text: `הכפתורים במייל בתוקף ל-${DECIDE_HOURS} שעות. הבקשה של ${member.name} עדיין ממתינה, ואפשר לטפל בה ממסך הניהול.`, mark: '!', grey: true, link: admin }), 410)

  const staff = await env.DB.prepare('SELECT * FROM staff WHERE email = ?').bind(t.staff_email).first()
  if (!staff) return html(donePage({ site: site(env), title: 'אין הרשאה', text: 'הכתובת שאליה נשלח המייל כבר לא ברשימת המאשרים.', mark: '!', grey: true }), 403)
  const action = `${origin}/d/${token}`

  if (request.method === 'GET') {
    return html(url.searchParams.get('a') === 'no' ? rejectFormPage({ site: site(env), member, action }) : approveConfirmPage({ site: site(env), member, action }))
  }
  const form = await request.formData().catch(() => null)
  const a = form?.get('a')
  if (a === 'yes') {
    const ok = await decide(env, member, true, staff.name)
    if (!ok) return html(donePage({ site: site(env), title: 'הבקשה כבר טופלה', text: `מישהו כבר טיפל בבקשה של ${member.name}.`, grey: true, link: admin }))
    return html(donePage({ site: site(env), title: `${member.name} אושר`, text: 'נשלח אליו מייל "ברוכים הבאים" עם כפתור כניסה. מעכשיו הוא יכול להיכנס לקהילה.' }))
  }
  if (a === 'no') {
    const reason = String(form.get('reason') ?? '').trim().slice(0, 600)
    if (reason.length < 3) return html(rejectFormPage({ site: site(env), member, action, reason, error: 'צריך לכתוב סיבה קצרה.' }), 400)
    const ok = await decide(env, member, false, staff.name, reason)
    if (!ok) return html(donePage({ site: site(env), title: 'הבקשה כבר טופלה', text: `מישהו כבר טיפל בבקשה של ${member.name}.`, grey: true, link: admin }))
    return html(donePage({ site: site(env), title: 'הבקשה נדחתה', text: `נשלח אל ${member.name} מייל מנומס עם הסיבה שכתבת.`, mark: '✓', grey: true }))
  }
  return html(donePage({ site: site(env), title: 'הבקשה לא תקינה', text: 'אפשר לחזור למייל ולנסות שוב.', mark: '!', grey: true }), 400)
}

// ---------------------------------------------------------------- the approvers' screen
async function admin(env, request, origin, path, s) {
  // the early sign-up of the community (waitlist.js): its own table, apart from the leads below
  // prompt 110: "הזמנת VIP ל-MVP" from a card of that list (vip.js)
  const vip = path.match(/^\/api\/admin\/early-signups\/([^/]+)\/vip-invite$/)
  if (vip && request.method === 'POST') return vipInviteAdmin(env, vip[1], s.staff, { newId, newToken, sha, sendMail })
  if (path === '/api/admin/early-signups' || path.startsWith('/api/admin/early-signups/')) return earlySignupsAdmin(env, request, path, s.staff)
  const method = request.method
  const body = method === 'GET' || method === 'DELETE' ? null : await request.json().catch(() => ({}))

  if (path === '/api/admin/members' && method === 'GET') {
    const rows = (await env.DB.prepare('SELECT * FROM members ORDER BY created_at DESC LIMIT 500').all()).results
    const mail = (await env.DB.prepare('SELECT to_email, kind, status, error, created_at FROM mail_log ORDER BY id DESC LIMIT 12').all()).results
    // the general list never carries a full phone number: it is in a broker's own details only
    return json({ members: rows.map((m) => ({ ...memberView(m), phone: maskPhone(m.phone) })), mail, mailReady: env.TEST_MODE === '1' || !!env.GMAIL_APP_PASSWORD, decideHours: DECIDE_HOURS })
  }
  if (path === '/api/admin/stats' && method === 'GET') return json(await stats(env))

  const one = path.match(/^\/api\/admin\/members\/([a-f0-9]{16})(?:\/(approve|reject|resend))?$/)
  if (one) {
    const member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(one[1]).first()
    if (!member) return json({ error: 'הבקשה לא נמצאה.' }, 404)
    // one broker's full details (the full phone is here only)
    if (!one[2] && method === 'GET') return json({ member: memberView(member), activity: await activityOf(env, member.id) })
    if (one[2] === 'approve' && method === 'POST') {
      const ok = await decide(env, member, true, s.staff.name)
      return ok ? json({ ok: true }) : json({ error: 'הבקשה כבר טופלה.', code: 'handled' }, 409)
    }
    if (one[2] === 'reject' && method === 'POST') {
      const reason = String(body?.reason ?? '').trim().slice(0, 600)
      if (reason.length < 3) return json({ error: 'צריך לכתוב סיבה קצרה.' }, 400)
      const ok = await decide(env, member, false, s.staff.name, reason)
      return ok ? json({ ok: true }) : json({ error: 'הבקשה כבר טופלה.', code: 'handled' }, 409)
    }
    if (one[2] === 'resend' && method === 'POST') {
      if (member.status !== 'pending') return json({ error: 'הבקשה כבר טופלה.', code: 'handled' }, 409)
      const sent = await askApprovers(env, origin, member)
      return json({ ok: true, sent })
    }
    if (!one[2] && method === 'DELETE') {
      // only a test registrant can be removed: a real request stays on record
      if (!member.is_test) return json({ error: 'אפשר למחוק רק נרשם בדיקה.' }, 400)
      await env.DB.batch([
        env.DB.prepare('DELETE FROM tokens WHERE member_id = ?').bind(member.id),
        env.DB.prepare('DELETE FROM sessions WHERE member_id = ?').bind(member.id),
        env.DB.prepare('DELETE FROM activity WHERE member_id = ?').bind(member.id),
        env.DB.prepare('DELETE FROM visits WHERE member_id = ?').bind(member.id),
        env.DB.prepare('DELETE FROM members WHERE id = ?').bind(member.id),
      ])
      return json({ ok: true })
    }
  }

  // a test registrant: a full request made from this screen, to try the whole way through
  if (path === '/api/admin/test' && method === 'POST') {
    const name = str(body?.name, 80)
    const email = emailOf(body?.email)
    if (name.length < 2) return json({ error: 'צריך שם.' }, 400)
    if (!isEmail(email)) return json({ error: 'כתובת המייל לא נראית תקינה.' }, 400)
    const old = await env.DB.prepare('SELECT * FROM members WHERE email = ?').bind(email).first()
    if (old && !old.is_test) return json({ error: 'הכתובת הזו שייכת לבקשה אמיתית. בחרו כתובת אחרת.' }, 409)
    if (old) {
      await env.DB.batch(['tokens', 'sessions', 'activity', 'visits'].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE member_id = ?`).bind(old.id)).concat(env.DB.prepare('DELETE FROM members WHERE id = ?').bind(old.id)))
    }
    const id = newId()
    await env.DB.prepare("INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, is_test, created_at) VALUES (?, ?, '050-555-0100', ?, '0000000', 'solo', '', ?, 'נרשם בדיקה', 1, ?)")
      .bind(id, name, email, JSON.stringify(['תל אביב']), Date.now())
      .run()
    const member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first()
    // by default the approval e-mail of a test goes only to whoever made it, so the other approvers are not disturbed
    const sent = await askApprovers(env, origin, member, body?.to_all ? null : s.staff)
    return json({ ok: true, member: memberView(member), sent })
  }

  // incoming leads (24.11.2026): staff only, with the full phone, to call back
  if (path === '/api/admin/leads' && method === 'GET') {
    const rows = (await env.DB.prepare('SELECT * FROM leads ORDER BY created_at DESC LIMIT 500').all()).results
    return json({ leads: rows, mail_to: leadsTo(env) })
  }
  const lead = path.match(/^\/api\/admin\/leads\/([a-f0-9]{16})\/status$/)
  if (lead && method === 'POST') {
    const status = String(body?.status ?? '')
    if (!LEAD_STATUS.includes(status)) return json({ error: 'סטטוס לא מוכר.' }, 400)
    const done = await env.DB.prepare('UPDATE leads SET status = ?, updated_at = ?, updated_by = ? WHERE id = ?').bind(status, Date.now(), s.staff.name, lead[1]).run()
    return done.meta.changes === 1 ? json({ ok: true }) : json({ error: 'הליד לא נמצא.' }, 404)
  }

  // the list of approvers: one place to add Ariel
  if (path === '/api/admin/staff' && method === 'GET') {
    return json({ staff: (await env.DB.prepare('SELECT email, name, approver, gets_leads, test_inbox FROM staff ORDER BY created_at').all()).results.map((x) => ({ ...x, approver: !!x.approver, gets_leads: !!x.gets_leads, test_inbox: !!x.test_inbox })) })
  }
  if (path === '/api/admin/staff' && method === 'POST') {
    const name = str(body?.name, 60)
    const email = emailOf(body?.email)
    if (name.length < 2 || !isEmail(email)) return json({ error: 'צריך שם וכתובת מייל תקינה.' }, 400)
    // who gets the lead e-mails, and the one inbox of a test: kept as they were unless this asks to change them
    const flag = (v) => (v === true ? 1 : v === false ? 0 : null)
    await env.DB.prepare('INSERT INTO staff (email, name, approver, created_at, gets_leads, test_inbox) VALUES (?, ?, ?, ?, COALESCE(?, 0), COALESCE(?, 0)) ON CONFLICT(email) DO UPDATE SET name = excluded.name, approver = excluded.approver, gets_leads = COALESCE(?, gets_leads), test_inbox = COALESCE(?, test_inbox)')
      .bind(email, name, body?.approver === false ? 0 : 1, Date.now(), flag(body?.gets_leads), flag(body?.test_inbox), flag(body?.gets_leads), flag(body?.test_inbox))
      .run()
    return json({ ok: true })
  }
  if (path === '/api/admin/staff' && method === 'DELETE') {
    const email = emailOf(new URL(request.url).searchParams.get('email'))
    if (email === s.staff.email) return json({ error: 'אי אפשר להסיר את עצמך.' }, 400)
    await env.DB.batch([env.DB.prepare('DELETE FROM staff WHERE email = ?').bind(email), env.DB.prepare('DELETE FROM sessions WHERE staff_email = ? AND member_id IS NULL').bind(email)])
    return json({ ok: true })
  }
  return json({ error: 'לא נמצא.' }, 404)
}

// ---------------------------------------------------------------- the door
export default {
  // prompt 108: once a day (wrangler.toml, 07:00 UTC): reminders for properties that went quiet, and the ones nobody
  // answered for go down from the feed. Safe to run twice.
  async scheduled(event, env, ctx) {
    const run = staleSweep(env).catch((e) => console.log(`listing: daily run failed err=${e?.name ?? 'Error'}`))
    if (ctx?.waitUntil) ctx.waitUntil(run)
    else await run
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, '') || '/'
    const origin = url.origin
    const from = request.headers.get('origin') ?? ''
    const okOrigin = SITE_ORIGINS.has(from) || (env.TEST_MODE === '1' && LOCAL.test(from))
    const cors = okOrigin ? { 'access-control-allow-origin': from, vary: 'Origin', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS', 'access-control-max-age': '86400' } : {}
    const withCors = (res) => {
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v)
      return res
    }

    // work that goes on after the answer left (a notice to a phone): it never holds the answer and never fails it
    const later = (work) => {
      const quiet = Promise.resolve(work).catch(() => null)
      if (ctx?.waitUntil) ctx.waitUntil(quiet)
    }

    try {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

      // the two buttons of an approval e-mail (pages, opened straight from the mail program)
      const d = path.match(/^\/d\/([A-Za-z0-9_-]{20,})$/)
      if (d && (request.method === 'GET' || request.method === 'POST')) return await decisionPage(env, request, origin, d[1], url)

      // prompt 90: the link a broker sends to a buyer. A small page with the words of WhatsApp's preview, and on to the site
      const sh = path.match(/^\/s\/([^/]+)$/)
      if (sh && request.method === 'GET') return await sharePage(env, request, origin, sh[1])

      // prompt 101: a broker's photo. Public, and with headers of its own
      const photo = mediaPhoto(env, request, path)
      if (photo) return await photo

      if (path === '/' || path === '/api') return withCors(json({ ok: true, service: 'nadlanup community sign-up' }))

      // prompt 104: "להסרה מעדכונים" of an e-mail of the early sign-up. A page, opened straight from the mail program
      // (and the one-click POST of List-Unsubscribe), so it stands before the check of where a request came from
      if (path === '/api/early-signup/unsubscribe' && (request.method === 'GET' || request.method === 'POST')) return await unsubscribe(env, url)

      // anything that changes something must come from the site itself
      if (path.startsWith('/api/') && request.method !== 'GET' && !okOrigin) return json({ error: 'מקור הבקשה לא מורשה.' }, 403)

      // the page of a property that a client opens: the public details only (crm.js)
      const pub = path.match(/^\/api\/public\/property\/([^/]+)$/)
      if (pub && request.method === 'GET') return withCors(await publicProperty(env, pub[1]))
      // and the property of a shared post as a buyer may see it: the public fields and the broker who sent it (shares.js)
      const bs = path.match(/^\/api\/public\/buyer-share\/([^/]+)$/)
      if (bs && request.method === 'GET') return withCors(await publicShare(env, bs[1]))

      if (path === '/api/register' && request.method === 'POST') return withCors(await register(env, request, origin))
      if (path === '/api/license' && request.method === 'POST') return withCors(await licenseCheck(env, request))
      if (path === '/api/leads' && request.method === 'POST') return withCors(await newLead(env, request))
      if (path === '/api/early-signup' && request.method === 'POST') return withCors(await earlySignup(env, request, { allowed, lookupLicense, newId, sendMail, later }))
      // prompt 104: a broker of the early sign-up invites colleagues
      if (path === '/api/early-signup/invite' && request.method === 'POST') return withCors(await inviteFriend(env, request, { allowed, newId }))
      const rf = path.match(/^\/api\/early-signup\/referral\/([^/]+)$/)
      if (rf && request.method === 'GET') return withCors(await referralInfo(env, request, rf[1], { allowed }))
      // prompt 109: the page of the film: the count and the link alone, with no name
      const rp = path.match(/^\/api\/early-signup\/progress\/([^/]+)$/)
      if (rp && request.method === 'GET') return withCors(await referralProgress(env, request, rp[1], { allowed }))
      // prompt 110: the page of a VIP invitation. The secret of the link comes in the body, never in the address
      if (path === '/api/vip-invite/lookup' && request.method === 'POST') return withCors(await vipLookup(env, request, { allowed, sha }))
      if (path === '/api/vip-invite/accept' && request.method === 'POST')
        return withCors(await vipAccept(env, request, { allowed, lookupLicense, newId, sha, later, sessionFor, sendWelcome, askApprovers: (e, member) => askApprovers(e, origin, member) }))
      if (path === '/api/login' && request.method === 'POST') return withCors(await login(env, request))
      if (path === '/api/staff-login' && request.method === 'POST') return withCors(await staffLogin(env, request))
      if (path === '/api/session' && request.method === 'POST') return withCors(await openSession(env, request))

      // local testing only: the e-mails that would have gone out
      if (path === '/api/test/outbox' && env.TEST_MODE === '1') {
        if (request.method === 'DELETE') {
          await env.DB.batch(['outbox', 'members', 'tokens', 'sessions', 'mail_log', 'rate', 'activity', 'visits', 'properties', 'clients', 'community_waitlist', 'community_waitlist_invites', 'community_vip_invites', 'leads', 'community_posts', 'community_comments', 'community_likes', 'community_chats', 'community_messages', 'member_profiles'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)))
          return withCors(json({ ok: true }))
        }
        return withCors(json({ outbox: (await env.DB.prepare('SELECT * FROM outbox ORDER BY id').all()).results }))
      }
      if (path === '/api/test/expire' && env.TEST_MODE === '1' && request.method === 'POST') {
        // makes every unused link old, to check what an expired link does
        await env.DB.prepare('UPDATE tokens SET expires_at = 1 WHERE used_at IS NULL').run()
        return withCors(json({ ok: true }))
      }
      if (path === '/api/test/backdate' && env.TEST_MODE === '1' && request.method === 'POST') {
        // local testing only: moves a request back in time and gives a broker visits on past days, so the
        // screen's numbers and chart can be checked against known values
        const b = await request.json().catch(() => ({}))
        const m = await env.DB.prepare('SELECT * FROM members WHERE email = ?').bind(emailOf(b.email)).first()
        if (!m) return withCors(json({ error: 'not found' }, 404))
        const now = Date.now()
        const created = now - Number(b.created_days_ago ?? 0) * DAY - Number(b.created_minutes_ago ?? 0) * 60_000
        const decided = b.decided_hours_after == null ? m.decided_at : created + Number(b.decided_hours_after) * HOUR
        await env.DB.prepare('UPDATE members SET created_at = ?, decided_at = ? WHERE id = ?').bind(created, decided, m.id).run()
        for (const ago of b.visits_days_ago ?? []) {
          const at = now - Number(ago) * DAY
          await env.DB.batch([
            env.DB.prepare('INSERT OR IGNORE INTO visits (member_id, day, first_at) VALUES (?, ?, ?)').bind(m.id, dayKey(at), at),
            env.DB.prepare('INSERT INTO activity (member_id, first_at, last_at, signins) VALUES (?, ?, ?, 0) ON CONFLICT(member_id) DO UPDATE SET first_at = MIN(first_at, excluded.first_at), last_at = MAX(last_at, excluded.last_at)').bind(m.id, at, at),
          ])
        }
        return withCors(json({ ok: true }))
      }
      if (path === '/api/test/community-age' && env.TEST_MODE === '1' && request.method === 'POST') {
        // local testing only: makes a post older by some hours, to check the 24 hours between two lifts
        const b = await request.json().catch(() => ({}))
        const by = Number(b.hours ?? 0) * HOUR
        await env.DB.prepare('UPDATE community_posts SET created_at = created_at - ?, bumped_at = bumped_at - ? WHERE id = ?').bind(by, by, String(b.post_id ?? '')).run()
        return withCors(json({ ok: true }))
      }
      if (path === '/api/test/rate' && env.TEST_MODE === '1' && request.method === 'DELETE') {
        await env.DB.prepare('DELETE FROM rate').run()
        return withCors(json({ ok: true }))
      }

      const s = await sessionOf(env, request)
      if (path === '/api/me' && request.method === 'GET') {
        // the site asks this each time a signed-in broker opens the community: that is a visit
        if (s?.member) await seen(env, s.member.id)
        return withCors(s ? json({ ok: true, ...who(s) }) : json({ error: 'לא מחוברים.' }, 401))
      }
      if (path === '/api/logout' && request.method === 'POST') {
        if (s) await env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(s.hash).run()
        // prompt 89: the notices of this device go with the session, so the next one to sign in here gets nothing of it
        if (s?.member) {
          const b = await request.json().catch(() => null)
          if (typeof b?.push_endpoint === 'string') await dropDevice(env, s.member.id, b.push_endpoint).catch(() => 0)
        }
        return withCors(json({ ok: true }))
      }
      if (path.startsWith('/api/crm/')) {
        // a broker's own properties and clients: an approved broker only, and only his own (crm.js)
        if (!s?.member) return withCors(json({ error: 'האזור הזה פתוח למתווכים מחוברים בלבד.' }, s ? 403 : 401))
        return withCors(await crm(env, request, path, s.member, { later }))
      }
      if (path.startsWith('/api/media/')) return withCors(await media(env, request, path, origin, s, { allowed }))
      // prompt 89: notices on the phone (push.js). The public key is for everybody; the rest is for a signed-in broker
      if (path.startsWith('/api/push/')) return withCors(await pushApi(env, request, path, s, { allowed }))
      if (path.startsWith('/api/community/')) {
        // the community itself: signed-in brokers; staff may only take a post or a comment down (community.js)
        if (!s) return withCors(json({ error: 'האזור הזה פתוח למתווכים מחוברים בלבד.' }, 401))
        return withCors(await community(env, request, path, s, { allowed, later }))
      }
      if (path.startsWith('/api/admin/')) {
        // brokers' details are for staff only
        if (!s?.staff) return withCors(json({ error: 'המסך הזה פתוח למאשרים בלבד.' }, s ? 403 : 401))
        return withCors(await admin(env, request, origin, path, s))
      }
      return withCors(json({ error: 'לא נמצא.' }, 404))
    } catch (e) {
      // never leak details of a failure to the outside
      console.error('server error', e?.message ?? e)
      return withCors(json({ error: 'משהו השתבש בשרת. נסו שוב בעוד רגע.' }, 500))
    }
  },
}
