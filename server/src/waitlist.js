/**
 * The early sign-up of the community "מתווכים לעסקאות" (22.12.2026): a broker leaves their details before the
 * community opens, often from a Facebook ad.
 *
 * Everything here is kept in the table community_waitlist only. It never writes to "leads" (the office's leads) and
 * never to "members" (requests to join): a sign-up here is not a request to join, and nobody can sign in with it.
 * Reading the list and changing a status is for staff only (the door in index.js lets staff alone into /api/admin/).
 *
 * The licence number is looked up in the brokers' registry with the same lookup as the sign-up (index.js). When the
 * registry does not answer, the sign-up is still kept, as 'pending_check'.
 */
import { readBrokerCities } from './cities.js'

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

const HOUR = 3600_000
const STATUSES = ['new', 'verified', 'contacted', 'invited']
const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']

const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const isEmail = (e) => /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(e)

/** An Israeli mobile number, as 05XXXXXXXX, or '' when it is not one. Takes 050-1234567, 0501234567, +972 50 123 4567. */
export function israeliMobile(v) {
  let d = String(v ?? '').replace(/[\s\-().]/g, '')
  if (d.startsWith('+972')) d = '0' + d.slice(4)
  else if (d.startsWith('972')) d = '0' + d.slice(3)
  return /^05\d{8}$/.test(d) ? d : ''
}

/**
 * The cities of work: up to three, each once (prompt 88). A fourth is refused, never cut silently. Nothing sent is
 * "no city", as before; a name of one letter is not a city, as before.
 */
const cityList = (v) => {
  if (v === undefined || v === null) return { cities: [] }
  const got = readBrokerCities(v)
  return got.error ? got : { cities: got.cities.filter((c) => c.length >= 2) }
}
const listOf = (text) => {
  try {
    const v = JSON.parse(text)
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
const view = (row) => ({ ...row, cities: listOf(row.cities_json), consent_privacy: !!row.consent_privacy })

const ALREADY = 'כבר נרשמתם להרשמה המוקדמת. נחזור אליכם בקרוב.'

/**
 * POST /api/early-signup (public).
 * @param {{ allowed: Function, lookupLicense: Function, newId: Function }} tools from index.js
 */
export async function earlySignup(env, request, tools) {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local'
  if (!(await tools.allowed(env, `early:${ip}`, 6, HOUR))) return json({ error: 'יותר מדי הרשמות מהמקום הזה. נסו שוב בעוד שעה.' }, 429)
  const b = await request.json().catch(() => null)
  if (!b || typeof b !== 'object' || Array.isArray(b)) return json({ error: 'הבקשה לא תקינה.' }, 400)

  const s = {
    full_name: str(b.full_name, 80),
    license_no: String(b.license_no ?? '').replace(/[\s-]/g, '').slice(0, 20),
    phone: israeliMobile(b.phone),
    email: str(b.email, 160).toLowerCase(),
  }
  const picked = cityList(b.cities)
  s.cities = picked.cities ?? []
  const errors = {}
  if (s.full_name.length < 2) errors.full_name = 'צריך שם מלא.'
  if (!/^\d{4,10}$/.test(s.license_no)) errors.license_no = 'מספר רישיון תיווך הוא ספרות בלבד.'
  if (!s.phone) errors.phone = 'צריך מספר נייד ישראלי, למשל 050-1234567.'
  if (!isEmail(s.email)) errors.email = 'כתובת המייל לא נראית תקינה.'
  if (picked.error) errors.cities = picked.error
  else if (!s.cities.length) errors.cities = 'בוחרים לפחות עיר אחת.'
  if (b.consent_privacy !== true) errors.consent_privacy = 'צריך לאשר את מדיניות הפרטיות.'
  if (Object.keys(errors).length) return json({ error: 'חסרים פרטים.', fields: errors }, 400)

  const twin = await env.DB.prepare('SELECT id FROM community_waitlist WHERE email = ? OR phone = ?').bind(s.email, s.phone).first()
  if (twin) return json({ error: ALREADY, code: 'already' }, 409)

  // the registry: found, not found, or no answer now (then a check later, and the sign-up is kept)
  const found = await tools.lookupLicense(env, s.license_no)
  const license_status = found.status === 'verified' ? 'verified' : found.status === 'not_found' ? 'not_found' : 'pending_check'
  const utm = Object.fromEntries(UTM.map((k) => [k, str(b[k], 200)]))
  const id = tools.newId()
  try {
    await env.DB.prepare(
      'INSERT INTO community_waitlist (id, full_name, license_no, license_status, phone, email, cities_json, consent_privacy, utm_source, utm_medium, utm_campaign, utm_content, fbclid, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)',
    )
      .bind(id, s.full_name, s.license_no, license_status, s.phone, s.email, JSON.stringify(s.cities), utm.utm_source, utm.utm_medium, utm.utm_campaign, utm.utm_content, str(b.fbclid, 500), Date.now())
      .run()
  } catch (e) {
    // two sign-ups of the same person at the same moment: the second meets the unique index
    if (/UNIQUE/i.test(String(e?.message ?? e))) return json({ error: ALREADY, code: 'already' }, 409)
    throw e
  }
  return json({ ok: true, name: s.full_name })
}

/** /api/admin/early-signups...: staff only (index.js checks the session before it calls this). */
export async function earlySignupsAdmin(env, request, path, staff) {
  if (path === '/api/admin/early-signups' && request.method === 'GET') {
    const rows = (await env.DB.prepare('SELECT * FROM community_waitlist ORDER BY created_at DESC, rowid DESC LIMIT 2000').all()).results
    return json({ signups: rows.map(view) })
  }
  const one = path.match(/^\/api\/admin\/early-signups\/([a-f0-9]{16})\/status$/)
  if (one && request.method === 'POST') {
    const b = await request.json().catch(() => ({}))
    const status = String(b?.status ?? '')
    if (!STATUSES.includes(status)) return json({ error: 'סטטוס לא מוכר.' }, 400)
    // the note is changed only when one was sent
    const notes = b?.notes === undefined ? null : String(b.notes ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 1000)
    const done = await env.DB.prepare('UPDATE community_waitlist SET status = ?, notes = COALESCE(?, notes), updated_by = ?, updated_at = ? WHERE id = ?').bind(status, notes, staff.name, Date.now(), one[1]).run()
    if (done.meta.changes !== 1) return json({ error: 'הנרשם לא נמצא.' }, 404)
    return json({ ok: true, signup: view(await env.DB.prepare('SELECT * FROM community_waitlist WHERE id = ?').bind(one[1]).first()) })
  }
  return json({ error: 'לא נמצא.' }, 404)
}
