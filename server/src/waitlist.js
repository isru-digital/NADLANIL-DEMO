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
import { readBrokerCities, unlistedOf } from './cities.js'
import { PUBLIC_SITE, REFERRAL_GOAL, earlyWelcomeMail, firstName, referralProgressMail } from './referralMail.js'
import { donePage } from './templates.js'
import { vipFacts } from './vip.js'

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

const HOUR = 3600_000
const STATUSES = ['new', 'verified', 'contacted', 'invited']
const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']

const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
/**
 * An address as it is kept and as mail is sent to it: no spaces around it, small letters, and none of the marks
 * nobody sees (direction marks, zero-width spaces) that come along when an address is pasted from WhatsApp or from
 * a Hebrew page. With one of those inside, the address looks right and no mail ever reaches it (prompt 106).
 */
const mailOf = (v) => str(String(v ?? '').replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ''), 160).toLowerCase()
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
  const got = readBrokerCities(v, { free: true })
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
/** what staff read. The secret of "להסרה מעדכונים" is nobody's to read */
export const view = ({ unsubscribe_token, ...row }) => ({ ...row, cities: listOf(row.cities_json), cities_unlisted: unlistedOf(listOf(row.cities_json)), consent_privacy: !!row.consent_privacy, referral_count: row.referral_count ?? 0, priority_launch_month: !!row.priority_launch_month, marketing_opt_out: !!row.marketing_opt_out })

// ---------------------------------------------------------------- prompt 104: inviting colleagues
const DAY = 24 * HOUR
const CODE = /^[a-f0-9]{10}$/
const TOKEN = /^[a-f0-9]{32}$/
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('')
const ipOf = (request) => request.headers.get('cf-connecting-ip') ?? 'local'

/** A row from before the migration's own fill, or one that somehow has no code: it gets its code and token now. */
export async function withCodes(env, row) {
  if (!row || (row.referral_code && row.unsubscribe_token)) return row
  await env.DB.prepare('UPDATE community_waitlist SET referral_code = COALESCE(referral_code, ?), unsubscribe_token = COALESCE(unsubscribe_token, ?) WHERE id = ?').bind(hex(5), hex(16), row.id).run()
  return env.DB.prepare('SELECT * FROM community_waitlist WHERE id = ?').bind(row.id).first()
}
const byCode = (env, code) => (CODE.test(code) ? env.DB.prepare('SELECT * FROM community_waitlist WHERE referral_code = ?').bind(code).first() : null)

/**
 * All that anybody outside may know of a broker's invitations: a first name, a count that stops at three, whether the
 * benefit was reached, and the link. Never an address, a phone, a licence number, or anything of the colleagues.
 */
const referralView = (env, row) => ({
  first_name: firstName(row.full_name),
  referral_count: Math.max(0, Math.min(REFERRAL_GOAL, row.referral_count ?? 0)),
  priority_launch_month: !!row.priority_launch_month,
  link: `${PUBLIC_SITE}/kehila/early?ref=${row.referral_code}`,
})

/**
 * GET /api/early-signup/progress/:code (public, prompt 109): what the page of the film, /kehila/welcome, shows under
 * it: how many friends, out of how many, and the link. Never a name, an address or a phone: that page is opened from
 * an e-mail, and an e-mail gets forwarded.
 */
export async function referralProgress(env, request, code, tools) {
  if (!(await tools.allowed(env, `refinfo:${ipOf(request)}`, 120, HOUR))) return json({ error: 'יותר מדי בקשות. נסו שוב בעוד שעה.' }, 429)
  const row = await byCode(env, String(code).toLowerCase())
  if (!row) return json({ error: 'הקישור לא נמצא.' }, 404)
  return json({ referral_count: Math.max(0, Math.min(REFERRAL_GOAL, row.referral_count ?? 0)), goal: REFERRAL_GOAL, link: `${PUBLIC_SITE}/kehila/early?ref=${row.referral_code}` })
}

/** the same person: never counted as their own colleague */
const samePerson = (a, s) => a.email === s.email || a.phone === s.phone || a.license_no === s.license_no

/** GET /api/early-signup/referral/:code (public): what "הזמנת חבר" shows when it is opened from the welcome e-mail. */
export async function referralInfo(env, request, code, tools) {
  if (!(await tools.allowed(env, `refinfo:${ipOf(request)}`, 120, HOUR))) return json({ error: 'יותר מדי בקשות. נסו שוב בעוד שעה.' }, 429)
  const row = await byCode(env, String(code).toLowerCase())
  if (!row) return json({ error: 'הקישור לא נמצא.' }, 404)
  return json(referralView(env, row))
}

/**
 * POST /api/early-signup/invite (public) { code, friend_name, friend_phone, friend_email }: the friend a broker is
 * about to write to in WhatsApp. All three are needed. Nothing is ever sent to that phone or address from here: no
 * e-mail, no message. The answer says only "kept": never whether that friend is already signed up, or who else
 * invited them.
 */
export async function inviteFriend(env, request, tools) {
  if (!(await tools.allowed(env, `invite:${ipOf(request)}`, 30, HOUR))) return json({ error: 'יותר מדי הזמנות מהמקום הזה. נסו שוב בעוד שעה.' }, 429)
  const b = await request.json().catch(() => null)
  if (!b || typeof b !== 'object' || Array.isArray(b)) return json({ error: 'הבקשה לא תקינה.' }, 400)
  const inviter = await byCode(env, String(b.code ?? '').toLowerCase())
  if (!inviter) return json({ error: 'הקישור לא נמצא.' }, 404)
  const name = str(b.friend_name, 80)
  const phone = israeliMobile(b.friend_phone)
  const email = mailOf(b.friend_email)
  const fields = {}
  if (name.length < 2) fields.friend_name = 'צריך את שם החבר.'
  if (!phone) fields.friend_phone = 'צריך מספר נייד ישראלי, למשל 050-1234567.'
  else if (phone === inviter.phone) fields.friend_phone = 'זה המספר שלך. מזינים מספר של חבר.'
  if (!isEmail(email)) fields.friend_email = 'כתובת המייל לא נראית תקינה.'
  else if (email === inviter.email) fields.friend_email = 'זה המייל שלך. מזינים מייל של חבר.'
  if (Object.keys(fields).length) return json({ error: 'חסרים פרטים.', fields }, 400)
  if (!(await tools.allowed(env, `invitec:${inviter.id}`, 40, DAY))) return json({ error: 'הגעתם למספר ההזמנות להיום. נסו שוב מחר.' }, 429)
  const now = Date.now()
  // the same friend again (the same phone or the same address): the open invitation is only made fresh
  const open = await env.DB.prepare('SELECT id FROM community_waitlist_invites WHERE inviter_waitlist_id = ? AND converted_waitlist_id IS NULL AND (friend_phone_normalized = ? OR friend_email_normalized = ?) ORDER BY created_at DESC LIMIT 1').bind(inviter.id, phone, email).first()
  if (open) await env.DB.prepare('UPDATE community_waitlist_invites SET friend_name = ?, friend_phone_normalized = ?, friend_email_normalized = ?, created_at = ? WHERE id = ?').bind(name, phone, email, now, open.id).run()
  else await env.DB.prepare('INSERT INTO community_waitlist_invites (id, inviter_waitlist_id, inviter_code, friend_name, friend_phone_normalized, friend_email_normalized, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(tools.newId(), inviter.id, inviter.referral_code, name, phone, email, now).run()
  return json({ ok: true })
}

/**
 * /api/early-signup/unsubscribe?token=... : "להסרה מעדכונים" of an e-mail, in one click. A page, not JSON.
 * It only ever turns updates off, and says the same whether it was already off.
 */
export async function unsubscribe(env, url) {
  const token = String(url.searchParams.get('token') ?? '').toLowerCase()
  const done = TOKEN.test(token) ? await env.DB.prepare('UPDATE community_waitlist SET marketing_opt_out = 1 WHERE unsubscribe_token = ?').bind(token).run() : { meta: { changes: 0 } }
  const ok = done.meta.changes > 0
  const html = ok
    ? donePage({ site: PUBLIC_SITE, title: 'הוסרת מהעדכונים', text: 'לא נשלח אליך יותר עדכונים במייל על הזמנת חברים. ההרשמה המוקדמת שלך נשארת כמו שהיא.' })
    : donePage({ site: PUBLIC_SITE, title: 'הקישור לא תקין', text: 'לא מצאנו את הקישור הזה. אפשר לנסות שוב מהמייל האחרון שקיבלת.', mark: '!', grey: true })
  return new Response(html, { status: ok ? 200 : 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } })
}

/** Who brought this sign-up: the code of the address first, and with none, the last open invitation of this phone or of this e-mail address. */
async function inviterOf(env, s, ref) {
  let inviter = await byCode(env, ref)
  if (inviter && samePerson(inviter, s)) inviter = null
  if (inviter) return inviter
  const invite = await env.DB.prepare('SELECT inviter_waitlist_id FROM community_waitlist_invites WHERE (friend_phone_normalized = ? OR friend_email_normalized = ?) AND converted_waitlist_id IS NULL ORDER BY created_at DESC, rowid DESC LIMIT 1').bind(s.phone, s.email).first()
  if (!invite) return null
  inviter = await withCodes(env, await env.DB.prepare('SELECT * FROM community_waitlist WHERE id = ?').bind(invite.inviter_waitlist_id).first())
  return inviter && !samePerson(inviter, s) ? inviter : null
}

/**
 * After a colleague is in: the broker's count is counted again from the rows themselves (so nothing is ever counted
 * twice), the third one turns the first month of priority on, and the open invitations of that phone are closed.
 * @returns the broker's row as it is now
 */
async function credit(env, inviter, friend) {
  await env.DB.prepare(
    `UPDATE community_waitlist SET
       referral_count = (SELECT COUNT(*) FROM community_waitlist f WHERE f.referred_by_code = ?),
       priority_launch_month = CASE WHEN (SELECT COUNT(*) FROM community_waitlist f WHERE f.referred_by_code = ?) >= ? THEN 1 ELSE priority_launch_month END
     WHERE id = ?`,
  )
    .bind(inviter.referral_code, inviter.referral_code, REFERRAL_GOAL, inviter.id)
    .run()
  await env.DB.prepare('UPDATE community_waitlist_invites SET converted_waitlist_id = ? WHERE (friend_phone_normalized = ? OR friend_email_normalized = ?) AND converted_waitlist_id IS NULL').bind(friend.id, friend.phone, friend.email).run()
  return env.DB.prepare('SELECT * FROM community_waitlist WHERE id = ?').bind(inviter.id).first()
}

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
    email: mailOf(b.email),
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

  const twin = await env.DB.prepare('SELECT * FROM community_waitlist WHERE email = ? OR phone = ?').bind(s.email, s.phone).first()
  if (twin) {
    // prompt 104: the same broker again keeps the link they have, and nothing is counted. The link is handed back
    // only to whoever typed both the address and the phone of that sign-up
    const mine = twin.email === s.email && twin.phone === s.phone ? await withCodes(env, twin) : null
    return json({ error: ALREADY, code: 'already', ...(mine ? { referral: referralView(env, mine) } : {}) }, 409)
  }
  const inviter = await inviterOf(env, s, String(b.ref ?? '').toLowerCase())

  // the registry: found, not found, or no answer now (then a check later, and the sign-up is kept)
  const found = await tools.lookupLicense(env, s.license_no)
  const license_status = found.status === 'verified' ? 'verified' : found.status === 'not_found' ? 'not_found' : 'pending_check'
  const utm = Object.fromEntries(UTM.map((k) => [k, str(b[k], 200)]))
  const id = tools.newId()
  const row = { id, full_name: s.full_name, phone: s.phone, email: s.email, referral_code: hex(5), unsubscribe_token: hex(16), referral_count: 0, priority_launch_month: 0 }
  try {
    await env.DB.prepare(
      'INSERT INTO community_waitlist (id, full_name, license_no, license_status, phone, email, cities_json, consent_privacy, utm_source, utm_medium, utm_campaign, utm_content, fbclid, created_at, referral_code, unsubscribe_token, referred_by_code) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(id, s.full_name, s.license_no, license_status, s.phone, s.email, JSON.stringify(s.cities), utm.utm_source, utm.utm_medium, utm.utm_campaign, utm.utm_content, str(b.fbclid, 500), Date.now(), row.referral_code, row.unsubscribe_token, inviter?.referral_code ?? null)
      .run()
  } catch (e) {
    // two sign-ups of the same person at the same moment: the second meets the unique index
    if (/UNIQUE/i.test(String(e?.message ?? e))) return json({ error: ALREADY, code: 'already' }, 409)
    throw e
  }
  const brought = inviter ? await credit(env, inviter, row) : null

  // the e-mails: the welcome to the new broker, and to whoever brought them a word on their progress (up to the
  // third colleague, and never to someone who asked for no updates). A sign-up never waits for an e-mail and never
  // fails with it: on the live server they go out after the answer left.
  if (tools.sendMail) {
    const mails = async () => {
      await tools.sendMail(env, { to: s.email, kind: 'early_welcome', ...earlyWelcomeMail({ row }) })
      if (brought && !brought.marketing_opt_out && brought.referral_count >= 1 && brought.referral_count <= REFERRAL_GOAL)
        await tools.sendMail(env, { to: brought.email, kind: brought.referral_count >= REFERRAL_GOAL ? 'early_referral_goal' : 'early_referral', ...referralProgressMail({ row: brought, count: brought.referral_count }) })
    }
    // sendMail never throws and writes its own outcome to mail_log. Anything else that breaks here (a template,
    // the database) is said in the Worker's log, with no address in it
    const quiet = mails().catch((e) => void console.error(`early sign-up mail failed: ${String(e?.message ?? e).slice(0, 200).replace(/[^\s<>@]+@[^\s<>@]+/g, '<address>')}`))
    if (tools.later && env.TEST_MODE !== '1') tools.later(quiet)
    else await quiet
  }
  return json({ ok: true, name: s.full_name, referral: referralView(env, row) })
}

/** /api/admin/early-signups...: staff only (index.js checks the session before it calls this). */
export async function earlySignupsAdmin(env, request, path, staff) {
  if (path === '/api/admin/early-signups' && request.method === 'GET') {
    const rows = (await env.DB.prepare('SELECT * FROM community_waitlist ORDER BY created_at DESC, rowid DESC LIMIT 2000').all()).results
    // prompt 104: the friends of each broker. "הצטרף": signed up and counted for this broker. "הוזמן": written down in
    // "הזמנת חבר" and not signed up yet. Staff only, like the rest of this list
    const open = (await env.DB.prepare('SELECT inviter_waitlist_id, friend_name, friend_phone_normalized, friend_email_normalized FROM community_waitlist_invites WHERE converted_waitlist_id IS NULL ORDER BY created_at DESC LIMIT 5000').all()).results
    const friends = (row) => [
      ...rows.filter((f) => row.referral_code && f.referred_by_code === row.referral_code).map((f) => ({ name: f.full_name, phone: f.phone, email: f.email, status: 'joined' })),
      ...open.filter((i) => i.inviter_waitlist_id === row.id).map((i) => ({ name: i.friend_name, phone: i.friend_phone_normalized, email: i.friend_email_normalized, status: 'invited' })),
    ]
    // prompt 110: the VIP invitation of each sign-up, and the broker it became
    const facts = await vipFacts(env)
    return json({ signups: rows.map((row) => ({ ...view(row), friends: friends(row), ...facts(row) })) })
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
    const now = await env.DB.prepare('SELECT * FROM community_waitlist WHERE id = ?').bind(one[1]).first()
    return json({ ok: true, signup: { ...view(now), ...(await vipFacts(env))(now) } })
  }
  // prompt 105: a sign-up is deleted for good, staff only. Only this list and its invitations are touched: never
  // `members`, never the office's `leads`. Everything goes in ONE batch (a transaction on D1), so nothing is left
  // half done:
  //   1. the invitations this broker wrote down go with them
  //   2. an invitation of another broker that this sign-up had closed is open again ("הוזמן")
  //   3. whoever signed up through this broker no longer points at a code that is gone
  //   4. the sign-up itself
  //   5. whoever brought this sign-up is counted again from the rows that are left. A priority that was already
  //      given (and promised by e-mail) stays, the way credit() never takes one back
  const gone = path.match(/^\/api\/admin\/early-signups\/([^/]+)$/)
  if (gone && request.method === 'DELETE') {
    const id = gone[1]
    if (!/^[a-f0-9]{16}$/.test(id)) return json({ error: 'מזהה הנרשם לא תקין.' }, 400)
    const row = await env.DB.prepare('SELECT * FROM community_waitlist WHERE id = ?').bind(id).first()
    if (!row) return json({ error: 'הנרשם לא נמצא.' }, 404)
    const inviter = row.referred_by_code ? await byCode(env, row.referred_by_code) : null
    const steps = [
      // prompt 110: the VIP invitations of this sign-up go with it, so no link of theirs is left to open
      env.DB.prepare('DELETE FROM community_vip_invites WHERE waitlist_id = ?').bind(id),
      env.DB.prepare('DELETE FROM community_waitlist_invites WHERE inviter_waitlist_id = ?').bind(id),
      env.DB.prepare('UPDATE community_waitlist_invites SET converted_waitlist_id = NULL WHERE converted_waitlist_id = ?').bind(id),
    ]
    if (row.referral_code) steps.push(env.DB.prepare('UPDATE community_waitlist SET referred_by_code = NULL WHERE referred_by_code = ? AND id <> ?').bind(row.referral_code, id))
    steps.push(env.DB.prepare('DELETE FROM community_waitlist WHERE id = ?').bind(id))
    if (inviter && inviter.id !== id) steps.push(env.DB.prepare('UPDATE community_waitlist SET referral_count = (SELECT COUNT(*) FROM community_waitlist f WHERE f.referred_by_code = ?) WHERE id = ?').bind(inviter.referral_code, inviter.id))
    await env.DB.batch(steps)
    return json({ ok: true, deletedId: id })
  }
  return json({ error: 'לא נמצא.' }, 404)
}
