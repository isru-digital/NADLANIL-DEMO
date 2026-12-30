// פרומפט 110: הזמנת VIP ל-MVP. כפתור בכרטיס של נרשם מוקדם, מייל הזמנה אישי, דף הזמנה אישי (/kehila/vip) וכניסה לקהילה.
// מה נבדק:
//  server: הרשאות (401/403, 400, 404), הזמנה שנשמרת כגיבוב בלבד, שליחה חוזרת שמבטלת את הקודמת, עד 3 ביום, "כבר חבר" (409),
//          מי שהסיר את עצמו מדיוור (בלי מייל, עם קישור), lookup לכל מצב של קישור בלי פרטים אישיים בשגיאות, accept: תקנון חובה,
//          טלפון של חבר אחר, רישיון שנמצא (חבר מאושר + סשן + מייל ברוכים הבאים אחד), רישיון שלא נמצא (ממתין + הודעה לצוות),
//          שליחה כפולה, מחיקת נרשם שמוחקת את ההזמנות שלו, CORS, והטוקן שלא מופיע בשום כתובת של בקשה.
//  mail:   הכפתור מוביל לדף ההזמנה ב-nadlanup.co.il, שורת ההטבה רק לזכאים, בלי "סוכן" ובלי מקף ארוך.
//  390-day, 390-night, 1440-day, 1440-night: כפתור בכרטיס, פופ-אפ אישור, ביטול שלא שולח, אישור ששולח ומעדכן את הכרטיס,
//          דף ההזמנה עם הטבה ובלי, הטוקן שיורד משורת הכתובת, מסך הצלחה, "ממתין לאישור", קישור שפג וכל מצבי השגיאה. /terms ו-/privacy.
// השרת הוא הקוד האמיתי מעל מסד בזיכרון עם נרשמי דמה בלבד, ומרשם רישיונות מדומה. שום בקשה לא יוצאת לשרת החי, ל-D1 החי או למייל.
// הרצה: node --no-warnings scripts/prompt110-check.mjs [תיקייה]   PART=server,mail,390-day,390-night,1440-day,1440-night
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')
const { vipInviteMail } = await import('../server/src/referralMail.js')
const { TERMS_VERSION } = await import('../server/src/vip.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-110'
mkdirSync(out, { recursive: true })
const chosen = (process.env.PART ?? 'server,mail,390-day,390-night,1440-day,1440-night').split(',')
let browser
guard(() => browser)
const wait = (ms) => settle(() => browser, ms)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 900) + ']'}`)
}
const until = async (is, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) if (await is()) return true
  return false
}
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }
const LIVE = 'https://api.nadlanup.co.il'
const SITE = 'https://nadlanup.co.il'
const STAFF = 's110'
const BAD = /[\u2013\u2014]|סוכן/
const sha = (v) => createHash('sha256').update(v).digest('hex')

// ---------------------------------------------------------------- a registry of licences that exists only here
const REGISTRY = 'http://registry.test/search'
const known = new Map()
const realFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input)
  if (!url.startsWith(REGISTRY)) return realFetch(input, init)
  const n = String(JSON.parse(new URL(url).searchParams.get('filters'))['מס רשיון'])
  return new Response(JSON.stringify({ success: true, result: { records: known.has(n) ? [{ 'מס רשיון': Number(n), 'שם המתווך': known.get(n) }] : [] } }), { headers: { 'content-type': 'application/json' } })
}

// ---------------------------------------------------------------- the server, over a database in memory
function makeServer() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('server/schema.sql', 'utf8'))
  const env = {
    TEST_MODE: '1',
    SITE_URL: 'http://localhost:5240/NADLANIL-DEMO/green',
    SHARE_URL: LIVE,
    MAIL_FROM: 'test@test.local',
    MAIL_NAME: 'NadlanUP',
    REGISTRY_API: REGISTRY,
    DB: {
      prepare: (sql) => {
        const st = db.prepare(sql)
        let args = []
        const me = {
          bind: (...a) => ((args = a), me),
          all: async () => ({ results: st.all(...args) }),
          first: async () => st.get(...args) ?? null,
          run: async () => ({ meta: { changes: Number(st.run(...args).changes) } }),
        }
        return me
      },
      batch: async (list) => {
        db.exec('BEGIN')
        try {
          const done = []
          for (const x of list) done.push(await x.run())
          db.exec('COMMIT')
          return done
        } catch (e) {
          db.exec('ROLLBACK')
          throw e
        }
      },
    },
  }
  const works = []
  const s = { db, env, log: [], rows: (t) => db.prepare(`SELECT * FROM ${t}`).all() }
  s.fetch = async (request) => {
    const u = new URL(request.url)
    s.log.push({ method: request.method, url: request.url, path: u.pathname })
    if (s.failAccept && u.pathname === '/api/vip-invite/accept' && request.method === 'POST') return new Response(JSON.stringify({ error: 'boom' }), { status: 500, headers: { 'content-type': 'application/json', 'access-control-allow-origin': request.headers.get('origin') ?? '*' } })
    if (s.slow && /vip-invite/.test(u.pathname) && request.method === 'POST') await sleep(s.slow)
    const res = await worker.fetch(request, env, { waitUntil: (p) => works.push(p) })
    while (works.length) await works.shift()
    return res
  }
  s.raw = (path, { method = 'GET', body, token, origin = 'http://localhost:5240', headers = {} } = {}) => s.fetch(new Request(LIVE + path, { method, redirect: 'manual', headers: { ...(origin ? { origin } : {}), 'user-agent': 'Mozilla/5.0 check', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, ...(body !== undefined ? { body } : {}) }))
  s.call = async (path, { body, ...o } = {}) => {
    const res = await s.raw(path, { ...o, ...(body !== undefined ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) })
    const text = await res.text()
    let data = null
    try {
      data = JSON.parse(text)
    } catch {
      /* not JSON */
    }
    return { status: res.status, data, text }
  }
  s.calm = () => s.call('/api/test/rate', { method: 'DELETE' })
  s.signIn = async (email) => {
    await s.calm()
    await s.call('/api/login', { method: 'POST', body: { email } })
    const code = s.rows('outbox').filter((m) => m.to_email === email).at(-1)?.subject.match(/^(\d{6})/)?.[1]
    return (await s.call('/api/session', { method: 'POST', body: { email, code } })).data?.token
  }
  for (const m of [A, B]) db.prepare("INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status) VALUES (?,?,?,?,?,'solo','','[\"חיפה\"]','','approved',?,'')").run(m.id, m.name, m.phone, m.email, m.license, Date.now())
  db.prepare('INSERT INTO staff (email, name, approver, created_at) VALUES (?, ?, 1, ?)').run('itzik@test.local', 'איציק', Date.now())
  db.prepare('INSERT INTO sessions (hash, member_id, staff_email, created_at, expires_at) VALUES (?, NULL, ?, ?, ?)').run(sha(STAFF), 'itzik@test.local', Date.now(), Date.now() + 864e5)
  return s
}
// two brokers who are in the community already. The phone of the first is kept as it was typed, with hyphens
const A = { id: '110a000000000001', name: 'רון לוי', phone: '050-555-0142', email: 'ron110@example.com', license: '4455667' }
const B = { id: '110a000000000002', name: 'דנה כהן', phone: '052-777-0011', email: 'dana110@example.com', license: '9988776' }

let serial = 0
/** a dummy sign-up of the early list. `inRegistry`: whether the fake registry knows its licence number */
async function join(s, name, { inRegistry = true, ref, city = 'חיפה', phone, registryName } = {}) {
  serial++
  const p = { full_name: name, license_no: String(5200000 + serial * 7), phone: phone ?? `054-71${String(10000 + serial).slice(1)}0`, email: `vip${serial}@test.local` }
  if (inRegistry) known.set(p.license_no, registryName ?? name)
  await s.calm()
  const r = await s.call('/api/early-signup', { method: 'POST', body: { ...p, cities: [city], consent_privacy: true, ...(ref ? { ref } : {}) } })
  const row = s.rows('community_waitlist').find((x) => x.email === p.email)
  if (!row) throw new Error('the dummy sign-up was not made: ' + r.text.slice(0, 200))
  return row
}
const fresh = (s, id) => s.rows('community_waitlist').find((r) => r.id === id)
const send = (s, id, o = {}) => s.call(`/api/admin/early-signups/${id}/vip-invite`, { method: 'POST', token: STAFF, body: {}, ...o })
const secretOf = (link) => new URL(link).searchParams.get('t')
const lookup = (s, token) => s.call('/api/vip-invite/lookup', { method: 'POST', body: { token } })
const good = (row, more = {}) => ({ name: row.full_name, phone: row.phone, cities: JSON.parse(row.cities_json), work: 'solo', office_name: '', accept_terms: true, ...more })
const accept = (s, token, body) => s.call('/api/vip-invite/accept', { method: 'POST', body: { token, ...body } })
const list = async (s) => (await s.call('/api/admin/early-signups', { token: STAFF })).data.signups
const snap = (s, t) => JSON.stringify(s.rows(t))
const mailsTo = (s, email) => s.rows('outbox').filter((m) => m.to_email === email)
const kinds = (s, email) => s.rows('mail_log').filter((m) => JSON.stringify(m).includes(email)).map((m) => m.kind)
/** a broker with three friends: the benefit is theirs */
async function winner(s, name) {
  const w = await join(s, name)
  for (const f of ['חבר ראשון', 'חבר שני', 'חבר שלישי']) await join(s, f, { ref: w.referral_code })
  return fresh(s, w.id)
}

const parts = {}
// ================================================================ 1. the server
parts.server = async () => {
  const s = makeServer()
  const orit = await winner(s, 'אורית שמש')
  const yoav = await join(s, 'יואב כהן')
  check('התחלה: לאורית 3 חברים והטבה, ליואב אין', orit.priority_launch_month === 1 && yoav.priority_launch_month === 0, [orit.priority_launch_month, yoav.priority_launch_month])
  const leads = snap(s, 'leads')

  // --- the browser may ask, from the live site
  for (const path of ['/api/vip-invite/lookup', '/api/vip-invite/accept', `/api/admin/early-signups/${yoav.id}/vip-invite`]) {
    const pre = await s.raw(path, { method: 'OPTIONS', origin: SITE, headers: { 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type, authorization' } })
    check(`CORS: OPTIONS מ-nadlanup.co.il אל ${path.replace(yoav.id, ':id')} מאשר POST עם content-type`, pre.status < 300 && /\bPOST\b/.test(pre.headers.get('access-control-allow-methods') ?? '') && pre.headers.get('access-control-allow-origin') === SITE && /content-type/i.test(pre.headers.get('access-control-allow-headers') ?? ''), [pre.status, Object.fromEntries(pre.headers)])
  }
  const cors = await s.raw('/api/vip-invite/lookup', { method: 'POST', origin: SITE, body: JSON.stringify({ token: 'x' }), headers: { 'content-type': 'application/json' } })
  check('CORS: התשובה ל-POST מ-nadlanup.co.il נושאת את כותרת המקור', cors.headers.get('access-control-allow-origin') === SITE, Object.fromEntries(cors.headers))
  const evil = await s.raw('/api/vip-invite/lookup', { method: 'POST', origin: 'https://evil.example', body: JSON.stringify({ token: 'x' }), headers: { 'content-type': 'application/json' } })
  check('CORS: מקור זר לא מקבל אישור', evil.headers.get('access-control-allow-origin') !== 'https://evil.example', evil.status)

  // --- staff only
  const none = await s.call(`/api/admin/early-signups/${yoav.id}/vip-invite`, { method: 'POST', body: {} })
  const wrong = await send(s, yoav.id, { token: 'not-a-session' })
  const broker = await send(s, yoav.id, { token: await s.signIn(A.email) })
  check('הרשאות: בלי התחברות 401, טוקן לא קיים 401, מתווך רגיל 403, ושום הזמנה לא נוצרה', none.status === 401 && wrong.status === 401 && broker.status === 403 && s.rows('community_vip_invites').length === 0 && !mailsTo(s, yoav.email).some((m) => m.html.includes('/kehila/vip')), [none.status, wrong.status, broker.status])
  const bad = []
  for (const id of ['abc', '12', 'ZZZZZZZZZZZZZZZZ', yoav.id + 'a', yoav.id.slice(1), yoav.id.toUpperCase(), encodeURIComponent("1' OR '1'='1")]) bad.push((await send(s, id)).status)
  check('מזהה לא תקין: 400', bad.every((x) => x === 400), bad)
  const missing = await send(s, 'aaaaaaaaaaaaaaaa')
  check('נרשם שלא קיים: 404', missing.status === 404 && missing.data.error === 'הנרשם לא נמצא.', missing)
  check('GET על כתובת ההזמנה לא שולח כלום', (await s.call(`/api/admin/early-signups/${yoav.id}/vip-invite`, { token: STAFF })).status >= 400 && s.rows('community_vip_invites').length === 0)

  // --- the first invitation
  const t0 = Date.now()
  const one = await send(s, orit.id)
  const k1 = secretOf(one.data?.link ?? 'http://x/')
  const inv1 = s.rows('community_vip_invites')[0]
  check('שליחה: 200, והתשובה מחזירה קישור אישי לדף ההזמנה ב-nadlanup.co.il', one.status === 200 && one.data.ok && one.data.mailed === true && one.data.link.startsWith(`${SITE}/kehila/vip?t=`) && /^[A-Za-z0-9_-]{40,}$/.test(k1), one.data)
  check('שליחה: נשמר רק הגיבוב של הטוקן', s.rows('community_vip_invites').length === 1 && inv1.token_hash === sha(k1) && !['community_vip_invites', 'community_waitlist', 'mail_log', 'rate', 'sessions', 'members'].some((t) => snap(s, t).includes(k1)), inv1)
  check('שליחה: ההזמנה תקפה 14 יום, עם מי ששלח ומתי', inv1.waitlist_id === orit.id && inv1.sent_by === 'itzik@test.local' && inv1.created_at >= t0 && Math.abs(inv1.expires_at - inv1.created_at - 14 * 864e5) < 1000 && inv1.used_at === null && inv1.revoked_at === null && inv1.send_count === 1, inv1)
  check('שליחה: הנרשם מסומן "הוזמן"', fresh(s, orit.id).status === 'invited' && fresh(s, orit.id).updated_by === 'איציק', fresh(s, orit.id))
  const m1 = mailsTo(s, orit.email).at(-1)
  check('שליחה: מייל אחד נשלח לנרשם, עם הנושא האישי והקישור', mailsTo(s, orit.email).filter((m) => m.html.includes('/kehila/vip?t=')).length === 1 && m1.subject === 'אורית, נבחרת לכניסה ראשונה לקהילה 🎉' && m1.html.includes(`${SITE}/kehila/vip?t=${k1}`) && kinds(s, orit.email).includes('vip_invite'), m1?.subject)
  check('שליחה: התשובה כוללת את מצב הכרטיס המעודכן', one.data.signup?.status === 'invited' && one.data.signup.vip?.state === 'open' && one.data.signup.vip.sent_by === 'itzik@test.local' && one.data.signup.member === null, one.data.signup)

  // --- again: the one before is over
  const two = await send(s, orit.id)
  const k2 = secretOf(two.data.link)
  const invs = s.rows('community_vip_invites')
  check('שליחה חוזרת: ההזמנה הקודמת בוטלה (revoked_at) והחדשה פתוחה', two.status === 200 && k2 !== k1 && invs.length === 2 && invs[0].revoked_at > 0 && invs[1].revoked_at === null && invs[1].token_hash === sha(k2) && invs[1].send_count === 2, invs)
  check('שליחה חוזרת: הקישור הישן עונה "הוחלף", החדש עובד', (await lookup(s, k1)).data.code === 'revoked' && (await lookup(s, k2)).status === 200)
  const three = await send(s, orit.id)
  const four = await send(s, orit.id)
  check('הגבלה: שלישית עוברת, רביעית באותו יום נדחית (429) ולא יוצרת הזמנה', three.status === 200 && four.status === 429 && four.data.code === 'limit' && !four.data.link && s.rows('community_vip_invites').length === 3 && mailsTo(s, orit.email).filter((m) => m.html.includes('/kehila/vip?t=')).length === 3, [three.status, four.status, four.data])
  check('הגבלה: הקישור האחרון נשאר בתוקף אחרי הדחייה', (await lookup(s, secretOf(three.data.link))).status === 200)
  s.db.prepare('UPDATE community_vip_invites SET created_at = created_at - ? WHERE waitlist_id = ?').run(25 * 3600_000, orit.id)
  const next = await send(s, orit.id)
  check('הגבלה: אחרי יממה אפשר לשלוח שוב', next.status === 200 && s.rows('community_vip_invites').length === 4, next.status)
  const kOrit = secretOf(next.data.link)

  // --- already in the community
  const twin = await join(s, 'רון לוי', { phone: '0505550142' })
  const mailsBefore = s.rows('outbox').length
  const dup = await send(s, twin.id)
  check('כבר חבר (אותו טלפון, כתוב אחרת ב-members): 409 עם הודעה ברורה, בלי הזמנה ובלי מייל', dup.status === 409 && dup.data.code === 'member' && /כבר חבר/.test(dup.data.error) && !dup.data.link && !s.rows('community_vip_invites').some((i) => i.waitlist_id === twin.id) && s.rows('outbox').length === mailsBefore && fresh(s, twin.id).status !== 'invited', dup)
  const twin2 = await join(s, 'דנה כהן')
  s.db.prepare('UPDATE community_waitlist SET email = ? WHERE id = ?').run(B.email, twin2.id)
  check('כבר חבר (אותו מייל): 409', (await send(s, twin2.id)).status === 409)

  // --- asked for no more e-mails
  const quiet = await join(s, 'נועם דיין')
  s.db.prepare('UPDATE community_waitlist SET marketing_opt_out = 1 WHERE id = ?').run(quiet.id)
  const q = await send(s, quiet.id)
  check('הסיר את עצמו מדיוור: לא נשלח מייל, חוזר רק קישור עם הסיבה', q.status === 200 && q.data.mailed === false && q.data.mail === 'opt_out' && q.data.link.startsWith(`${SITE}/kehila/vip?t=`) && !mailsTo(s, quiet.email).some((m) => m.html.includes('/kehila/vip')) && !kinds(s, quiet.email).includes('vip_invite') && (await lookup(s, secretOf(q.data.link))).status === 200, q.data)
  check('הסיר את עצמו מדיוור: הרשימה של הניהול מסמנת זאת', (await list(s)).find((x) => x.id === quiet.id)?.marketing_opt_out === true)

  // --- lookup
  const ok = await lookup(s, kOrit)
  check('lookup: קישור תקין מחזיר רק מה שהדף צריך', ok.status === 200 && ok.data.name === 'אורית שמש' && ok.data.first_name === 'אורית' && ok.data.phone === orit.phone && ok.data.email === orit.email && ok.data.cities.join() === 'חיפה' && ok.data.priority === true && ok.data.license_missing === false && Object.keys(ok.data).sort().join() === 'cities,email,expires_at,first_name,license_missing,name,ok,phone,priority,terms_version', ok.data)
  check('lookup: אין בתשובה מספר רישיון, הערות, קוד הפניה או מספר מייסד', !/license_no|notes|referral|founder|unsubscribe/.test(ok.text) && !ok.text.includes(orit.license_no) && !ok.text.includes(orit.referral_code))
  const yv = await send(s, yoav.id)
  const kYoav = secretOf(yv.data.link)
  check('lookup: מי שלא זכה בהטבה מקבל priority=false', (await lookup(s, kYoav)).data.priority === false)
  const personal = (r) => [orit, yoav, quiet].some((p) => r.text.includes(p.email) || r.text.includes(p.phone) || r.text.includes(p.full_name))
  const unknown = await lookup(s, 'A'.repeat(43))
  const junk = [await lookup(s, ''), await lookup(s, 'short'), await lookup(s, undefined), await lookup(s, { a: 1 }), await lookup(s, "x' OR '1'='1"), await s.call('/api/vip-invite/lookup', { method: 'POST', body: 'not json' })]
  check('lookup: קישור לא מוכר או משובש: 404 "לא תקין", בלי פרטים אישיים', unknown.status === 404 && unknown.data.code === 'bad' && junk.every((r) => r.status === 404 && r.data.code === 'bad') && ![unknown, ...junk].some(personal), [unknown.data, junk.map((r) => r.status)])
  const old = await join(s, 'עדי פרץ')
  const kOld = secretOf((await send(s, old.id)).data.link)
  s.db.prepare('UPDATE community_vip_invites SET expires_at = ? WHERE token_hash = ?').run(Date.now() - 1000, sha(kOld))
  const expired = await lookup(s, kOld)
  const revoked = await lookup(s, k1)
  check('lookup: קישור שפג: 410 "פג תוקף"; קישור שבוטל: 410 "הוחלף"; תשובה שונה לכל מצב, בלי פרטים אישיים', expired.status === 410 && expired.data.code === 'expired' && revoked.status === 410 && revoked.data.code === 'revoked' && expired.data.error !== revoked.data.error && revoked.data.error !== unknown.data.error && !personal(expired) && !personal(revoked) && Object.keys(expired.data).sort().join() === 'code,error', [expired.data, revoked.data])
  check('accept: קישור שפג או בוטל לא יוצר חבר', (await accept(s, kOld, good(old))).data.code === 'expired' && (await accept(s, k1, good(orit))).data.code === 'revoked' && s.rows('members').length === 2)

  // --- accept: what is refused
  const count = () => s.rows('members').length
  const noTerms = [await accept(s, kOrit, good(orit, { accept_terms: false })), await accept(s, kOrit, good(orit, { accept_terms: undefined })), await accept(s, kOrit, good(orit, { accept_terms: 'true' })), await accept(s, kOrit, good(orit, { accept_terms: 1 }))]
  check('accept: בלי אישור התקנון: 400, ושום חבר לא נוצר', noTerms.every((r) => r.status === 400 && r.data.fields?.accept_terms) && count() === 2, noTerms.map((r) => [r.status, r.data]))
  await s.calm()
  const badIn = {
    name: await accept(s, kOrit, good(orit, { name: ' ' })),
    phone: await accept(s, kOrit, good(orit, { phone: '03-5551234' })),
    work: await accept(s, kOrit, good(orit, { work: 'boss' })),
    office_name: await accept(s, kOrit, good(orit, { work: 'office', office_name: '' })),
    cities: await accept(s, kOrit, good(orit, { cities: [] })),
  }
  check('accept: שם ריק, טלפון לא ישראלי נייד, בלי "במשרד או עצמאי", משרד בלי שם, בלי ערים: 400 עם השדה', Object.entries(badIn).every(([f, r]) => r.status === 400 && r.data.fields?.[f]) && count() === 2, Object.fromEntries(Object.entries(badIn).map(([f, r]) => [f, [r.status, r.data.fields]])))
  await s.calm()
  const taken = [await accept(s, kOrit, good(orit, { phone: '0505550142' })), await accept(s, kOrit, good(orit, { phone: '+972-52-777-0011' }))]
  check('accept: טלפון ששייך לחבר אחר (גם כשנכתב אחרת): 409 עם שגיאה ברורה, שום דבר לא נוצר וההזמנה נשארת פתוחה', taken.every((r) => r.status === 409 && r.data.code === 'phone_taken' && /חבר אחר/.test(r.data.fields.phone)) && count() === 2 && (await lookup(s, kOrit)).status === 200 && fresh(s, orit.id).member_id === null, taken.map((r) => r.data))

  // --- accept: a licence that the registry knows
  await s.calm()
  const mailCount = s.rows('outbox').length
  const t1 = Date.now()
  const inn = await accept(s, kOrit, good(orit, { name: 'אורית שמש-לוי', phone: '054-999-8877', cities: ['חיפה', 'נשר'], work: 'office', office_name: 'שמש נכסים', email: 'hacker@evil.example', license: '1111' }))
  const mem = s.rows('members').find((m) => m.email === orit.email)
  check('accept (רישיון נמצא): 200, חבר מאושר, עם טוקן של סשן', inn.status === 200 && inn.data.status === 'approved' && typeof inn.data.token === 'string' && inn.data.token.length > 30 && inn.data.member?.email === orit.email && inn.data.member.status === 'approved', inn.data)
  check('accept: החבר נוצר ב-members עם הפרטים המתוקנים, המייל של ההרשמה והרישיון של ההרשמה', !!mem && mem.status === 'approved' && mem.phone === '0549998877' && mem.work === 'office' && mem.office_name === 'שמש נכסים' && mem.cities === JSON.stringify(['חיפה', 'נשר']) && mem.license === orit.license_no && mem.license_status === 'verified' && !snap(s, 'members').includes('hacker@evil.example'), mem)
  check('accept: שם שנמצא במרשם הוא השם שנשמר (כמו בהרשמה הרגילה לקהילה)', mem.name === 'אורית שמש' && mem.registry_name === 'אורית שמש', [mem.name, mem.registry_name])
  check('accept: אושר בשם ההזמנה, עם מי ששלח אותה', mem.decided_at >= t1 && /הזמנת VIP/.test(mem.decided_by) && mem.decided_by.includes('itzik@test.local'), mem.decided_by)
  check('accept: גרסת התקנון ומועד האישור נשמרים ב-members', mem.terms_version === TERMS_VERSION && mem.terms_version === readFileSync('src/config/terms.ts', 'utf8').match(/TERMS_VERSION = '([^']+)'/)?.[1] && mem.terms_accepted_at >= t1, [mem.terms_version, mem.terms_accepted_at])
  const w = fresh(s, orit.id)
  check('accept: community_waitlist מקבל member_id ו-onboarded_at, וההזמנה מסומנת כמנוצלת', w.member_id === mem.id && w.onboarded_at >= t1 && s.rows('community_vip_invites').find((i) => i.token_hash === sha(kOrit)).used_at >= t1, w)
  const perk = s.db.prepare('SELECT w.priority_launch_month AS p, w.referral_count AS n FROM members m JOIN community_waitlist w ON w.member_id = m.id WHERE m.id = ?').get(mem.id)
  check('accept: הטבת 3 החברים לא אבדה, והיא נמצאת מהחבר דרך member_id', perk?.p === 1 && perk.n === 3 && w.referral_code === orit.referral_code, perk)
  const me = await s.call('/api/me', { token: inn.data.token })
  check('accept: הסשן אמיתי (נשמר כגיבוב, 30 יום) ועובד מול השרת', me.status === 200 && s.rows('sessions').some((x) => x.hash === sha(inn.data.token) && x.member_id === mem.id && x.expires_at > Date.now() + 29 * 864e5) && !snap(s, 'sessions').includes(inn.data.token), me.status)
  const after = s.rows('outbox').slice(mailCount)
  check('accept: נשלח מייל "ברוכים הבאים" אחד בלבד, בלי מייל קוד התחברות', after.length === 1 && after[0].to_email === orit.email && /ברוכים הבאים|ברוך/.test(after[0].subject + after[0].html) && kinds(s, orit.email).filter((k) => k === 'welcome').length === 1 && !kinds(s, orit.email).includes('login'), after.map((m) => [m.to_email, m.subject]))

  // --- the same secret again
  const again = await accept(s, kOrit, good(orit))
  check('שליחה כפולה של אותו טוקן: 409 "כבר שימש", ולא נוצר חבר שני', again.status === 409 && ['used', 'member'].includes(again.data.code) && s.rows('members').filter((m) => m.email === orit.email).length === 1 && count() === 3, again.data)
  const usedLook = await lookup(s, kOrit)
  check('lookup: קישור שכבר שימש: 409 "כבר שימש", בלי פרטים אישיים', usedLook.status === 409 && usedLook.data.code === 'used' && !personal(usedLook), usedLook.data)
  await s.calm()
  const both = await Promise.all([accept(s, kYoav, good(yoav)), accept(s, kYoav, good(yoav))])
  check('לחיצה כפולה (שתי בקשות יחד): חבר אחד בלבד, ומייל ברוכים הבאים אחד', both.filter((r) => r.status === 200).length === 1 && both.filter((r) => r.status === 409).length === 1 && s.rows('members').filter((m) => m.email === yoav.email).length === 1 && kinds(s, yoav.email).filter((k) => k === 'welcome').length === 1, both.map((r) => [r.status, r.data.code ?? r.data.status]))
  check('אחרי שהצטרף: הזמנה חדשה לאותו נרשם נדחית (כבר חבר)', (await send(s, orit.id)).status === 409)

  // --- accept: a licence the registry does not know
  const michal = await join(s, 'מיכל לוי', { inRegistry: false })
  const kM = secretOf((await send(s, michal.id)).data.link)
  await s.calm()
  const nMail = s.rows('outbox').length
  const pend = await accept(s, kM, good(michal))
  const pm = s.rows('members').find((m) => m.email === michal.email)
  check('accept (רישיון לא נמצא): החבר נוצר כממתין, בלי סשן', pend.status === 200 && pend.data.status === 'pending' && !('token' in pend.data) && !('member' in pend.data) && pm?.status === 'pending' && pm.license_status === 'not_found' && pm.decided_at === null && !s.rows('sessions').some((x) => x.member_id === pm.id), [pend.data, pm])
  const told = s.rows('outbox').slice(nMail)
  check('accept (ממתין): הצוות מקבל את הודעת הבקשה הרגילה, והמתווך לא מקבל מייל ברוכים הבאים', told.length === 1 && told[0].to_email === 'itzik@test.local' && told[0].html.includes('מיכל לוי') && !kinds(s, michal.email).includes('welcome'), told.map((m) => [m.to_email, m.subject]))
  const reqs = await s.call('/api/admin/members', { token: STAFF })
  check('accept (ממתין): הבקשה מופיעה בניהול תחת "בקשות"', reqs.status === 200 && JSON.stringify(reqs.data).includes(michal.email), reqs.status)
  check('accept (ממתין): הנרשם מקושר לחבר, וההזמנה נוצלה', fresh(s, michal.id).member_id === pm.id && (await lookup(s, kM)).data.code === 'used')
  const down = await join(s, 'שי אלון')
  const kD = secretOf((await send(s, down.id)).data.link)
  delete s.env.REGISTRY_API
  await s.calm()
  const off = await accept(s, kD, good(down))
  s.env.REGISTRY_API = REGISTRY
  check('accept (המרשם לא זמין): ממתין, בלי סשן', off.status === 200 && off.data.status === 'pending' && !off.data.token && s.rows('members').find((m) => m.email === down.email)?.status === 'pending', off.data)

  // --- registered another way while the invitation was open
  const late = await join(s, 'רוני גל')
  const kL = secretOf((await send(s, late.id)).data.link)
  s.db.prepare("INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status) VALUES ('110a000000000009', 'רוני גל', ?, ?, '777123', 'solo', '', '[]', '', 'approved', ?, '')").run(late.phone, late.email, Date.now())
  await s.calm()
  const lateLook = await lookup(s, kL)
  const lateAcc = await accept(s, kL, good(late))
  check('נרשם בינתיים בדרך אחרת: "כבר יש לך חשבון" (409), בלי חבר כפול ובלי פרטים אישיים', lateLook.status === 409 && lateLook.data.code === 'member' && lateAcc.status === 409 && lateAcc.data.code === 'member' && s.rows('members').filter((m) => m.email === late.email).length === 1 && !personal(lateLook), [lateLook.data, lateAcc.data])

  // --- a request that was refused once starts over in its own row
  const back = await join(s, 'גל חוזר')
  s.db.prepare("INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status, reason) VALUES ('110a00000000000a', 'גל', ?, ?, '1', 'solo', '', '[]', '', 'rejected', 1, '', 'x')").run(back.phone, back.email)
  await s.calm()
  const re = await accept(s, secretOf((await send(s, back.id)).data.link), good(back))
  check('בקשה ישנה שנדחתה: ההזמנה מחדשת את אותה שורה, בלי כפילות', re.status === 200 && re.data.status === 'approved' && s.rows('members').filter((m) => m.email === back.email).length === 1 && s.rows('members').find((m) => m.email === back.email).id === '110a00000000000a' && fresh(s, back.id).member_id === '110a00000000000a', re.data)

  // --- the list of the staff screen
  const all = await list(s)
  const of = (r) => all.find((x) => x.id === r.id)
  check('רשימת הניהול: מי שהצטרף, מי שממתין, מי שכבר חבר ומי שהוזמן', of(orit).member?.status === 'approved' && of(orit).member.via === 'vip' && of(orit).member.joined_at > 0 && of(michal).member?.status === 'pending' && of(twin).member?.via === 'other' && of(old).vip?.state === 'expired' && of(quiet).vip?.state === 'open' && of(quiet).member === null, [of(orit).member, of(michal).member, of(twin).member, of(old).vip])
  check('רשימת הניהול: שום טוקן או גיבוב לא נשלח למסך', !/token_hash|"token"/.test(JSON.stringify(all)) && !s.rows('community_vip_invites').some((i) => JSON.stringify(all).includes(i.token_hash)))

  // --- ten an hour from one place
  await s.calm()
  const many = []
  for (let i = 0; i < 12; i++) many.push((await accept(s, 'B'.repeat(43), {})).status)
  check('accept: עד 10 ניסיונות בשעה מאותו מקום, ואז 429', many.slice(0, 10).every((x) => x === 404) && many[10] === 429 && many[11] === 429, many)
  await s.calm()

  // --- deleting a sign-up takes its invitations with it
  const gone = await join(s, 'נמחק בדיקה')
  await send(s, gone.id)
  const kG = secretOf((await send(s, gone.id)).data.link)
  const othersBefore = s.rows('community_vip_invites').filter((i) => i.waitlist_id !== gone.id).length
  const del = await s.call(`/api/admin/early-signups/${gone.id}`, { method: 'DELETE', token: STAFF })
  check('מחיקת נרשם (פרומפט 105): ההזמנות שלו נמחקות, של אחרים נשארות, והקישור שלו כבר לא מוכר', del.status === 200 && !s.rows('community_vip_invites').some((i) => i.waitlist_id === gone.id) && s.rows('community_vip_invites').filter((i) => i.waitlist_id !== gone.id).length === othersBefore && (await lookup(s, kG)).data.code === 'bad', del.data)

  // --- nothing of the secret in an address, a log or an error
  const secrets = [k1, k2, kOrit, kYoav, kOld, kM, kD, kL, kG]
  check('הטוקן לא מופיע באף כתובת של בקשה ל-API', !s.log.some((l) => secrets.some((k) => l.url.includes(k)) || /[?&]t=/.test(l.url)), s.log.filter((l) => /[?&]t=/.test(l.url)).slice(0, 2))
  const src = readFileSync('server/src/vip.js', 'utf8')
  check('קוד: vip.js לא כותב ללוג, ולא מחזיר את הטוקן בשגיאה', !/console\.(log|warn|error|info)/.test(src) && ![expired, revoked, usedLook, unknown, again].some((r) => secrets.some((k) => r.text.includes(k))))
  check('קוד: TERMS_VERSION זהה בשרת ובאתר, והוא הגרסה שכתובה ב-src/config/terms.ts', /^v\d+-\d{4}-\d{2}-\d{2}$/.test(TERMS_VERSION) && readFileSync('src/config/terms.ts', 'utf8').match(/TERMS_VERSION = '([^']+)'/)?.[1] === TERMS_VERSION && readFileSync('server/src/vip.js', 'utf8').match(/TERMS_VERSION = '([^']+)'/)?.[1] === TERMS_VERSION, TERMS_VERSION)
  check('הטבלה leads של המשרד לא השתנתה', snap(s, 'leads') === leads)
  const mig = readFileSync('server/migrations/0011_vip_invites.sql', 'utf8')
  check('מיגרציה 0011: רק תוספות (CREATE / ADD COLUMN / INDEX), בלי מחיקה ובלי leads', !/\b(DROP|DELETE|UPDATE|RENAME)\b/i.test(mig.replace(/--.*$/gm, '')) && !/\bleads\b/.test(mig.replace(/--.*$/gm, '')) && /CREATE TABLE IF NOT EXISTS community_vip_invites/.test(mig) && !/\btoken\s+TEXT/i.test(mig))
}

// ================================================================ 2. the e-mail
parts.mail = async () => {
  const row = { full_name: 'אורית שמש', email: 'orit@test.local', unsubscribe_token: 'u'.repeat(32), referral_code: 'abc123', priority_launch_month: 1 }
  const link = `${SITE}/kehila/vip?t=${'k'.repeat(43)}`
  const win = vipInviteMail({ row, link })
  const plain = vipInviteMail({ row: { ...row, priority_launch_month: 0 }, link })
  const href = win.html.match(/<a[^>]*data-cta="vip"[^>]*>/)?.[0] ?? ''
  check('מייל: הנושא אישי, עם השם הפרטי', win.subject === 'אורית, נבחרת לכניסה ראשונה לקהילה 🎉', win.subject)
  check('מייל: הכפתור "לכניסה האישית שלי" מוביל לדף ההזמנה ב-nadlanup.co.il', href.includes(`href="${link}"`) && /לכניסה האישית שלי/.test(win.html) && (win.html.match(/data-cta="vip"/g) ?? []).length === 1, href)
  check('מייל: שלוש השורות של מה מחכה בפנים', ['שיתוף נכסים בין מתווכים', 'התאמת נכסים לקונים', 'CRM אישי'].every((t) => win.html.includes(t) && win.text.includes(t)))
  check('מייל: שורת ההטבה רק למי שזכה', win.html.includes('data-vip-benefit') && /עדיפות/.test(win.html) && /עדיפות/.test(win.text) && !plain.html.includes('data-vip-benefit') && !/עדיפות/.test(plain.html) && !/עדיפות/.test(plain.text))
  check('מייל: "הקישור אישי ותקף ל-14 יום." ב-HTML ובטקסט', win.html.includes('הקישור אישי ותקף ל-14 יום.') && win.text.includes('הקישור אישי ותקף ל-14 יום.'))
  check('מייל: גרסת טקסט תואמת עם הקישור', win.text.includes(link) && win.text.includes('אורית') && plain.text.includes(link))
  check('מייל: RTL, בלי "סוכן", בלי מקף ארוך ובלי localhost', /dir="rtl"/.test(win.html) && ![win, plain].some((m) => BAD.test(m.html + m.text + m.subject) || /localhost|127\.0\.0\.1/.test(m.html + m.text)))
  check('מייל: מוכן למצב כהה של Gmail (color-scheme) ורוחב שמתאים לנייד', /color-scheme/.test(win.html) && /max-width/.test(win.html))
}

// ================================================================ 3. the screens
async function device(s, { who = 'nobody', vp = PHONE, mode = 'day' } = {}) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  page.errors = []
  page.asked = []
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  await page.setRequestInterception(true)
  page.on('request', async (req) => {
    page.asked.push(req.url())
    const to = req.url().startsWith(LIVE) ? req.url() : req.url().startsWith('http://localhost:8787') ? LIVE + req.url().slice('http://localhost:8787'.length) : ''
    if (!to) return req.continue().catch(() => {})
    const body = req.postData()
    const r = await s.fetch(new Request(to, { method: req.method(), headers: req.headers(), ...(body ? { body } : {}) }))
    return req.respond({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.who === 'staff') localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: o.staff, member: null, staff: { name: 'איציק', email: 'itzik@test.local', approver: true } }))
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
    window.__clip = []
    try {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => void window.__clip.push(t) } })
    } catch {
      /* the page still has its own fallback */
    }
  }, { who, mode, staff: STAFF })
  page.go = async (path, ms = 900) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
    await wait(ms)
  }
  page.sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  page.tap = async (sel) => {
    await page.waitForSelector(sel, { visible: true, timeout: 10000 })
    await page.$eval(sel, (e) => e.click())
  }
  page.words = (sel = 'body') => page.$eval(sel, (e) => e.innerText).catch(() => '')
  page.has = (sel) => page.$(sel).then(Boolean)
  page.state = () => page.$eval('[data-page="vip"]', (e) => e.dataset.state).catch(() => '')
  page.shot = async (name, sel) => {
    // twice: the list may still move under the first scroll
    for (let i = 0; sel && i < 2; i++) {
      await page.$eval(sel, (e) => e.scrollIntoView({ block: 'center' })).catch(() => {})
      await wait(300)
    }
    await page.screenshot({ path: `${out}/${name}.png` })
  }
  page.done = () => ctx.close().catch(() => {})
  return page
}
/** opens the page of an invitation, and waits until it is no longer loading */
async function openInvite(page, link) {
  await page.go(`/kehila/vip?t=${secretOf(link)}`, 300)
  await until(async () => (await page.state()) !== 'wait' && (await page.state()) !== '')
}
const fill = async (page, sel, text) => {
  await page.$eval(sel, (e) => e.focus())
  await page.$eval(sel, (e) => e.select?.())
  await page.keyboard.press('Backspace')
  await page.type(sel, text)
}

for (const [tag, vp, mode] of [['390-day', PHONE, 'day'], ['390-night', PHONE, 'night'], ['1440-day', DESK, 'day'], ['1440-night', DESK, 'night']])
  parts[tag] = async () => {
    const full = tag === '390-day'
    const T = (n) => `${tag}: ${n}`
    const s = makeServer()
    const orit = await winner(s, 'אורית שמש')
    const yoav = await join(s, 'יואב כהן', { city: 'תל אביב' })
    const michal = await join(s, 'מיכל לוי', { inRegistry: false })
    const adi = await join(s, 'עדי פרץ')
    const quiet = await join(s, 'נועם דיין')
    s.db.prepare('UPDATE community_waitlist SET marketing_opt_out = 1 WHERE id = ?').run(quiet.id)
    const twin = await join(s, 'רון לוי', { phone: '0505550142' })
    const card = (r) => `li.es-card[data-signup="${r.id}"]`

    // ---------------- the staff screen
    const admin = await device(s, { who: 'staff', vp, mode })
    await admin.go('/kehila/admin#early', 1200)
    await admin.waitForSelector(card(orit), { timeout: 15000 })
    const btn = `${card(orit)} [data-act="vip-invite"]`
    const geo = await admin.$eval(card(orit), (li) => {
      const b = li.querySelector('[data-act="vip-invite"]').getBoundingClientRect()
      const d = li.querySelector('[data-act="delete-signup"], [data-act="delete"]')?.getBoundingClientRect()
      return { text: li.querySelector('[data-act="vip-invite"]').innerText.trim(), h: b.height, w: b.width, gap: d ? Math.abs(d.top - b.bottom) : -1 }
    })
    check(T('בכרטיס יש כפתור בולט "הזמנת VIP ל-MVP", בגובה מגע ורחוק מכפתור המחיקה'), geo.text === 'הזמנת VIP ל-MVP' && geo.h >= 44 && geo.gap >= 60, geo)
    if (mode === 'night') {
      const look = await admin.$eval(btn, (b) => ({ bg: getComputedStyle(b).backgroundImage, border: getComputedStyle(b).borderTopColor, bw: getComputedStyle(b).borderTopWidth, color: getComputedStyle(b).color, call: getComputedStyle(b.closest('li').querySelector('a[href^="tel:"]') ?? b).backgroundColor }))
      check(T('מצב לילה: כפתור ה-VIP בהיר (ירוק בהיר, מסגרת זהב, טקסט כהה) והוא הבולט בכרטיס'), look.bg.includes('rgb(47, 208, 143)') && look.border === 'rgb(242, 207, 107)' && look.bw === '2px' && look.color === 'rgb(4, 20, 14)', look)
    }
    check(T('מי שכבר חבר מקבל תג "כבר חבר" במקום הכפתור'), (await admin.words(`${card(twin)} [data-vip-tag="member"]`)).includes('כבר חבר') && !(await admin.has(`${card(twin)} [data-act="vip-invite"]`)))
    check(T('מי שהסיר את עצמו מדיוור: הכפתור רק יוצר קישור, עם הסבר קצר'), (await admin.words(`${card(quiet)} [data-act="vip-invite"]`)).trim() === 'קישור VIP להעתקה' && /לא נשלח מייל/.test(await admin.words(`${card(quiet)} [data-vip-optout-note]`)))
    await admin.shot(`${tag}-1-card`, `${card(orit)} .es-vip`)

    await admin.tap(btn)
    await admin.waitForSelector('[data-vip-confirm]', { visible: true })
    await wait(350)
    const pop = await admin.words('[data-vip-confirm]')
    check(T('פופ-אפ אישור מעוצב: שם, מייל, זכאות להטבה ותצוגה מקדימה של המייל'), pop.includes('אורית שמש') && pop.includes(orit.email) && /זכאי/.test(pop) && pop.includes('אורית, נבחרת לכניסה ראשונה לקהילה') && pop.includes('לכניסה האישית שלי') && (await admin.$eval('[data-vip-confirm] [role="dialog"]', (e) => e.getAttribute('aria-modal'))) === 'true', pop.slice(0, 300))
    check(T('בפופ-אפ שני כפתורים: "ביטול" ו"שליחת ההזמנה", בלי גלילה לצדדים'), (await admin.words('[data-act="cancel-vip"]')).trim() === 'ביטול' && (await admin.words('[data-act="confirm-vip"]')).trim() === 'שליחת ההזמנה' && (await admin.sideways()) <= 1 && (await admin.$eval('[data-vip-confirm] [role="dialog"]', (e) => e.getBoundingClientRect().right <= innerWidth + 1 && e.getBoundingClientRect().left >= -1)))
    await admin.shot(`${tag}-2-popup`)
    await admin.tap('[data-act="cancel-vip"]')
    await until(async () => !(await admin.has('[data-vip-confirm]')))
    check(T('"ביטול" סוגר את החלון ולא שולח כלום'), !(await admin.has('[data-vip-confirm]')) && s.rows('community_vip_invites').length === 0 && !mailsTo(s, orit.email).some((m) => m.html.includes('/kehila/vip')) && fresh(s, orit.id).status !== 'invited')
    if (full) {
      await admin.tap(btn)
      await admin.waitForSelector('[data-vip-confirm]', { visible: true })
      await admin.keyboard.press('Escape')
      await until(async () => !(await admin.has('[data-vip-confirm]')))
      check(T('Escape סוגר את החלון ולא שולח, והמיקוד חוזר לכפתור'), !(await admin.has('[data-vip-confirm]')) && s.rows('community_vip_invites').length === 0 && (await admin.evaluate(() => document.activeElement?.getAttribute('data-act'))) === 'vip-invite')
    }

    s.slow = 700
    await admin.tap(btn)
    await admin.waitForSelector('[data-vip-confirm]', { visible: true })
    await admin.tap('[data-act="confirm-vip"]')
    await sleep(250)
    const busy = await admin.evaluate(() => ({ text: document.querySelector('[data-act="confirm-vip"]')?.innerText.trim(), a: document.querySelector('[data-act="confirm-vip"]')?.disabled, b: document.querySelector('[data-act="cancel-vip"]')?.disabled }))
    check(T('בזמן השליחה: "שולח..." ושני הכפתורים מנוטרלים'), busy.text === 'שולח...' && busy.a === true && busy.b === true, busy)
    await until(async () => !(await admin.has('[data-vip-confirm]')), 10000)
    s.slow = 0
    await until(async () => admin.has(`${card(orit)} [data-vip-tag="invited"]`))
    const toast = await admin.words('[data-toast="vip"]')
    const tagText = await admin.words(`${card(orit)} [data-vip-tag="invited"]`)
    check(T('אחרי השליחה: הודעת "ההזמנה נשלחה", ונוצרה הזמנה אחת עם מייל אחד'), toast.includes('ההזמנה נשלחה') && s.rows('community_vip_invites').length === 1 && mailsTo(s, orit.email).filter((m) => m.html.includes('/kehila/vip?t=')).length === 1, toast)
    const il = new Date(s.rows('community_vip_invites')[0].created_at).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', year: 'numeric' })
    const hm = new Date(s.rows('community_vip_invites')[0].created_at).toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' })
    const bd = await admin.$$eval(`${card(orit)} [data-vip-tag="invited"] bdi`, (bs) => bs.map((b) => [b.dir, b.innerText.trim()]))
    check(T('הכרטיס מציג "הוזמן ל-MVP ב-{תאריך} בשעה {שעה}" בשעון ישראל, כשהתאריך והשעה עטופים ב-bdi משמאל לימין'), tagText.replace(/\s+/g, ' ').includes(`הוזמן ל-MVP ב-${il} בשעה ${hm}`) && !tagText.includes(',') && bd.length === 2 && bd.every((b) => b[0] === 'ltr') && bd[0][1] === il && bd[1][1] === hm, [tagText, bd])
    if (vp.isMobile) {
      await wait(450)
      const tg = await admin.evaluate(() => {
        const t = document.querySelector('[data-toast="vip"]')?.getBoundingClientRect()
        const n = document.querySelector('[data-nav="tabs"]').getBoundingClientRect()
        return t ? { gap: Math.round(n.top - t.bottom), h: Math.round(t.height), w: Math.round(t.width), through: getComputedStyle(document.querySelector('[data-toast="vip"]')).pointerEvents } : null
      })
      check(T('"ההזמנה נשלחה" בנייד: פס דק שיושב בדיוק מעל סרגל הניווט התחתון, ולחיצה עוברת דרכו'), !!tg && Math.abs(tg.gap) <= 1 && tg.h <= 44 && tg.w >= 380 && tg.through === 'none', tg)
    }
    check(T('בכרטיס: "העתקת קישור לוואטסאפ" ו"שליחה חוזרת", וכפתור ההזמנה הראשון ירד'), (await admin.words(`${card(orit)} [data-act="copy-vip-link"]`)).trim() === 'העתקת קישור לוואטסאפ' && (await admin.words(`${card(orit)} [data-act="vip-resend"]`)).trim() === 'שליחה חוזרת' && !(await admin.has(btn)))
    check(T('המונים והלשוניות התרעננו מהשרת (הסטטוס עבר ל"הוזמן")'), (await admin.$eval(card(orit), (e) => e.dataset.status)) === 'invited' && s.log.filter((l) => l.method === 'GET' && l.path === '/api/admin/early-signups').length >= 2)
    await admin.tap(`${card(orit)} [data-act="copy-vip-link"]`)
    await until(async () => (await admin.evaluate(() => window.__clip.length)) > 0, 3000)
    const clip = await admin.evaluate(() => window.__clip.at(-1) ?? '')
    const mailLink = mailsTo(s, orit.email).at(-1).html.match(/href="(https:\/\/nadlanup\.co\.il\/kehila\/vip\?t=[^"]+)"/)?.[1]
    check(T('העתקת הקישור: הקישור האישי שנשלח במייל, לדף ההזמנה ב-nadlanup.co.il'), clip.startsWith(`${SITE}/kehila/vip?t=`) && clip === mailLink && s.rows('community_vip_invites')[0].token_hash === sha(secretOf(clip)), clip.slice(0, 40))
    await wait(2400)
    await admin.shot(`${tag}-3-invited`, `${card(orit)} .es-vip`)
    check(T('מסך הניהול: בלי גלילה לצדדים ובלי שגיאות'), (await admin.sideways()) <= 1 && !admin.errors.length, admin.errors)
    if (full) {
      // an opt-out: the window says so, and no e-mail leaves
      await admin.tap(`${card(quiet)} [data-act="vip-invite"]`)
      await admin.waitForSelector('[data-vip-confirm]', { visible: true })
      const qpop = await admin.words('[data-vip-confirm]')
      check(T('הסיר מדיוור: הפופ-אפ מסביר שלא יישלח מייל, והכפתור "יצירת קישור"'), /לא יישלח מייל/.test(qpop) && !(await admin.has('[data-mail-preview]')) && (await admin.words('[data-act="confirm-vip"]')).trim() === 'יצירת קישור')
      await admin.tap('[data-act="confirm-vip"]')
      await until(async () => admin.has(`${card(quiet)} [data-act="copy-vip-link"]`))
      check(T('הסיר מדיוור: נוצר קישור להעתקה, בלי מייל'), (await admin.words('[data-toast="vip"]')).includes('הקישור מוכן להעתקה') && !mailsTo(s, quiet.email).some((m) => m.html.includes('/kehila/vip')) && s.rows('community_vip_invites').some((i) => i.waitlist_id === quiet.id))
      // a server that refuses: the window stays, with the reason
      s.db.prepare("INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status) VALUES ('110a00000000000b', 'עדי', '03-1', ?, '1', 'solo', '', '[]', '', 'approved', 1, '')").run(adi.email)
      await admin.tap(`${card(adi)} [data-act="vip-invite"]`)
      await admin.waitForSelector('[data-vip-confirm]', { visible: true })
      await admin.tap('[data-act="confirm-vip"]')
      await until(async () => admin.has('[data-vip-confirm] [data-fail]'))
      check(T('שגיאה מהשרת (נהיה חבר בינתיים): מוצגת בתוך החלון, ושום הזמנה לא נוצרה'), /כבר חבר/.test(await admin.words('[data-vip-confirm] [data-fail]')) && !s.rows('community_vip_invites').some((i) => i.waitlist_id === adi.id))
      await admin.tap('[data-act="cancel-vip"]')
      s.db.prepare("DELETE FROM members WHERE id = '110a00000000000b'").run()
    }

    // ---------------- the e-mail, as it is drawn
    const mailPage = await browser.newPage()
    await mailPage.setViewport(vp)
    if (mode === 'night') await mailPage.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }])
    await mailPage.setContent(mailsTo(s, orit.email).at(-1).html, { waitUntil: 'domcontentloaded' })
    await sleep(300)
    const mg = await mailPage.evaluate(() => ({ side: document.documentElement.scrollWidth - document.documentElement.clientWidth, cta: document.querySelector('[data-cta="vip"]')?.getBoundingClientRect().height ?? 0, dir: document.querySelector('[dir="rtl"]') !== null, benefit: !!document.querySelector('[data-vip-benefit]') }))
    check(T('המייל המעוצב: RTL, כפתור גדול, שורת ההטבה למי שזכה, בלי גלילה לצדדים'), mg.side <= 1 && mg.cta >= 44 && mg.dir && mg.benefit, mg)
    await mailPage.screenshot({ path: `${out}/${tag}-4-mail.png`, fullPage: true })
    await mailPage.close()

    // ---------------- the page of the invitation, with the benefit
    const page = await device(s, { vp, mode })
    await openInvite(page, clip)
    const k = secretOf(clip)
    const addr = await page.evaluate(() => ({ href: location.href, search: location.search, len: history.length, stored: JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + document.cookie, robots: document.querySelector('meta[name="robots"][data-vip]')?.content, ref: document.querySelector('meta[name="referrer"]')?.content }))
    check(T('דף ההזמנה: הטוקן ירד משורת הכתובת ולא נשמר בדפדפן'), !addr.href.includes(k) && addr.search === '' && !addr.stored.includes(k), addr.href)
    if (full) {
      const slash = await device(s, { vp, mode })
      await slash.go(`/kehila/vip/?t=${'Z'.repeat(43)}`, 300)
      await until(async () => (await slash.state()) === 'bad')
      check(T('/kehila/vip/ (עם לוכסן בסוף, כמו באתר החי): הדף נטען, בלי כפתור צף, והטוקן יורד מהכתובת'), (await slash.state()) === 'bad' && !(await slash.has('nav.dn')) && !slash.url().includes('t='), slash.url())
      await slash.done()
    }
    check(T('דף ההזמנה: noindex ו-Referrer-Policy: no-referrer'), /noindex/.test(addr.robots ?? '') && addr.ref === 'no-referrer', [addr.robots, addr.ref])
    check(T('דף ההזמנה: הטוקן נשלח רק בגוף הבקשה, ולא באף כתובת של בקשה'), !page.asked.slice(1).some((u) => u.includes(k)) && !s.log.some((l) => l.url.includes(k)) && s.log.some((l) => l.path === '/api/vip-invite/lookup' && l.method === 'POST'))
    const hello = await page.words('[data-hello]')
    const cardWords = await page.words('[data-vip-card]')
    check(T('פתיחה אישית וכרטיס חבר מייסד עם השם והעיר, בלי מספר מייסד'), hello.includes('אורית') && cardWords.includes('אורית שמש') && cardWords.includes('חיפה') && !/\d/.test(cardWords) && !/מספר|#/.test(cardWords), cardWords)
    check(T('תג ההטבה מופיע למי שזכה: "מתווך מוביל" ו"עדיפות חשיפה בחודש הראשון"'), (await page.words('[data-card-badge]')).includes('מתווך מוביל') && (await page.words('[data-card-badge]')).includes('עדיפות חשיפה בחודש הראשון'))
    const pre = await page.evaluate(() => ({ name: document.querySelector('#vip-name').value, phone: document.querySelector('#vip-phone').value, mail: document.querySelector('#vip-mail').value, ro: document.querySelector('#vip-mail').readOnly, lic: !!document.querySelector('#vip-license'), office: !!document.querySelector('#vip-office'), chips: document.querySelector('.vip-form').innerText }))
    check(T('הפרטים ממולאים מראש (שם, טלפון, עיר), המייל נעול, ואין שדה רישיון כי הוא קיים'), pre.name === 'אורית שמש' && pre.phone.replace(/\D/g, '') === orit.phone && pre.mail === orit.email && pre.ro === true && !pre.lic && !pre.office && pre.chips.includes('חיפה'), pre)
    const links = await page.$$eval('.vip-agree a', (as) => as.map((a) => ({ href: a.getAttribute('href'), target: a.target, rel: a.rel, text: a.innerText.trim() })))
    check(T('תיבת הסימון: "קראתי ואני מאשר/ת את התקנון ומדיניות הפרטיות", עם קישורים ל-/terms ול-/privacy בלשונית חדשה'), /קראתי ואני מאשר\/ת את\s+התקנון\s+ואת\s+מדיניות הפרטיות/.test(await page.words('.vip-agree label')) && links.length === 2 && links[0].href.endsWith('/terms') && links[1].href.endsWith('/privacy') && links.every((l) => l.target === '_blank' && /noreferrer/.test(l.rel)), links)
    const txt = await page.words('[data-page="vip"]')
    check(T('דף ההזמנה: בלי "סוכן", בלי מקף ארוך, בלי גלילה לצדדים, עם קרדיט ISRU-E בתחתית ובלי תג צף'), !BAD.test(txt) && (await page.sideways()) <= 1 && /ISRU/i.test(await page.words('body')) && !(await page.has('.dn-switch.is-floating, [data-floating-badge]')), (await page.sideways()))
    await wait(1700)
    await page.shot(`${tag}-5a-invite-benefit`)
    await page.screenshot({ path: `${out}/${tag}-5a-invite-benefit-full.png`, fullPage: true })

    if (full) {
      // what the form refuses, with nothing sent
      const before = s.log.filter((l) => l.path === '/api/vip-invite/accept').length
      await page.tap('[data-act="vip-enter"]')
      await wait(200)
      const errs = await page.$$eval('[data-err]', (es) => es.map((e) => e.dataset.err))
      check(T('שליחה בלי "במשרד או עצמאי" ובלי אישור התקנון: שגיאה ליד כל שדה, ושום בקשה לא יוצאת'), errs.includes('work') && errs.includes('accept_terms') && s.log.filter((l) => l.path === '/api/vip-invite/accept').length === before && (await page.evaluate(() => document.activeElement?.getAttribute('data-f'))) === 'work', errs)
      await page.tap('[data-work="office"]')
      check(T('"במשרד" פותח שדה לשם המשרד, "עצמאי" סוגר אותו'), (await page.has('#vip-office')) && (await page.tap('[data-work="solo"]'), await wait(100), !(await page.has('#vip-office'))))
      // a phone of another member: said beside the field, and what was typed stays
      await page.tap('[data-work="office"]')
      await fill(page, '#vip-office', 'שמש נכסים')
      await fill(page, '#vip-phone', '052-777-0011')
      await page.tap('.vip-agree input')
      await page.tap('[data-act="vip-enter"]')
      await until(async () => page.has('[data-err="phone"]'))
      const kept = await page.evaluate(() => ({ office: document.querySelector('#vip-office')?.value, phone: document.querySelector('#vip-phone').value, agree: document.querySelector('.vip-agree input').checked, state: document.querySelector('[data-page="vip"]').dataset.state }))
      check(T('טלפון של חבר אחר: שגיאה ברורה ליד השדה, מה שמולא נשאר, ושום חבר לא נוצר'), /חבר אחר/.test(await page.words('[data-err="phone"]')) && kept.office === 'שמש נכסים' && kept.agree && kept.state === 'form' && s.rows('members').length === 2, kept)
      await page.shot(`${tag}-8-phone-taken`, '[data-err="phone"]')
      // the server fails: a line that says so, and nothing that was filled in is lost
      await fill(page, '#vip-phone', orit.phone)
      s.failAccept = true
      await page.tap('[data-act="vip-enter"]')
      await until(async () => page.has('[data-fail]'))
      const kept2 = await page.evaluate(() => ({ office: document.querySelector('#vip-office')?.value, name: document.querySelector('#vip-name').value, agree: document.querySelector('.vip-agree input').checked }))
      check(T('שגיאת שרת: הודעה ברורה, בלי למחוק את מה שמולא'), /נשאר כאן/.test(await page.words('[data-fail]')) && kept2.office === 'שמש נכסים' && kept2.name === 'אורית שמש' && kept2.agree && s.rows('members').length === 2, kept2)
      await page.shot(`${tag}-8-server-error`, '[data-fail]')
      s.failAccept = false
      await page.tap('[data-work="solo"]')
    } else {
      await page.tap('[data-work="solo"]')
      await page.tap('.vip-agree input')
    }

    // ---------------- in
    s.slow = 900
    await page.tap('[data-act="vip-enter"]')
    await sleep(300)
    const going = await page.evaluate(() => ({ text: document.querySelector('[data-act="vip-enter"]')?.innerText.trim(), off: document.querySelector('[data-act="vip-enter"]')?.disabled }))
    check(T('בזמן השליחה: "רגע, מכינים לך את הכניסה..." והכפתור מנוטרל'), going.text === 'רגע, מכינים לך את הכניסה...' && going.off === true, going)
    await until(async () => (await page.state()) === 'in', 10000)
    s.slow = 0
    await wait(450)
    const done = await page.words('[data-done="in"]')
    const kept3 = await page.evaluate(() => JSON.parse(localStorage.getItem('nadlanup-session-v1') ?? 'null'))
    check(T('הצלחה: מסך "ברוכים הבאים לקהילה" עם קונפטי עדין'), done.includes('ברוכים הבאים לקהילה') && (await page.$$eval('.vip-confetti i', (e) => e.length)) > 10, done)
    const mem = s.rows('members').find((m) => m.email === orit.email)
    check(T('הצלחה: הסשן נשמר כמו בהתחברות רגילה, והחבר מאושר'), !!kept3?.token && kept3.member?.email === orit.email && kept3.staff === null && mem?.status === 'approved' && mem.terms_version === TERMS_VERSION && s.rows('sessions').some((x) => x.hash === sha(kept3.token)), kept3?.member)
    await page.shot(`${tag}-6a-welcome`)
    const moved = await until(async () => /\/app\/?$/.test(new URL(page.url()).pathname), 9000)
    await wait(1200)
    check(T('הצלחה: מעבר אוטומטי ל-/app, מחוברים, בלי מסך התחברות'), moved && !/\/kehila\/login/.test(page.url()) && (await page.evaluate(() => !!JSON.parse(localStorage.getItem('nadlanup-session-v1') ?? 'null')?.token)), page.url())
    check(T('דף ההזמנה: בלי שגיאות בדפדפן, והטוקן לא הופיע באף כתובת'), !page.errors.length && !page.asked.slice(1).some((u) => u.includes(k)), page.errors)
    await page.done()

    // the card of the staff screen, after the broker came in
    await admin.reload({ waitUntil: 'domcontentloaded' })
    await wait(1000)
    await admin.waitForSelector(card(orit), { timeout: 15000 })
    const joined = await admin.words(`${card(orit)} [data-vip-tag="joined"]`)
    check(T('ניהול אחרי הכניסה: "הצטרף ל-MVP ב-{תאריך}", ובלי כפתור הזמנה'), joined.includes('הצטרף ל-MVP ב-') && /\d{2}[./]\d{2}[./]\d{4}\s+בשעה\s+\d{2}:\d{2}/.test(joined) && !joined.includes(',') && !(await admin.has(`${card(orit)} [data-act="vip-invite"]`)) && !(await admin.has(`${card(orit)} [data-act="vip-resend"]`)), joined)
    if (full) await admin.shot(`${tag}-9-card-joined`, `${card(orit)} .es-vip`)

    // ---------------- without the benefit
    const y = await device(s, { vp, mode })
    await openInvite(y, (await send(s, yoav.id)).data.link)
    check(T('בלי הטבה: כרטיס עם שם ועיר, ובלי תג ההטבה'), (await y.words('[data-vip-card]')).includes('יואב כהן') && (await y.words('[data-vip-card]')).includes('תל אביב') && !(await y.has('[data-card-badge]')) && !/עדיפות|מתווך מוביל/.test(await y.words('[data-page="vip"]')))
    await wait(1700)
    await y.shot(`${tag}-5b-invite-plain`)
    {
      // the address as the live site serves it, with a slash at its end: the whole page, and no switch floats on it
      const sl = await device(s, { vp, mode })
      await sl.go(`/kehila/vip/?t=${secretOf((await send(s, yoav.id)).data.link)}`, 300)
      await until(async () => (await sl.state()) === 'form')
      await wait(1700)
      check(T('/kehila/vip/ עם הזמנה תקפה (לוכסן בסוף): הדף המלא, כפתור בהיר/כהה בראש הדף ובלי כפתור צף'), (await sl.state()) === 'form' && new URL(sl.url()).pathname.endsWith('/kehila/vip/') && !sl.url().includes('t=') && (await sl.has('[data-buyer-top] .bsp-mode')) && !(await sl.has('nav.dn')), sl.url())
      await sl.shot(`${tag}-11-vip-slash`)
      await sl.done()
    }
    if (full) {
      await y.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
      const calm = await y.evaluate(() => ['.vip-card', '.vip-card-name', '.vip-form'].map((q) => getComputedStyle(document.querySelector(q)).animationName).concat(getComputedStyle(document.querySelector('.vip-card-shine')).display))
      check(T('prefers-reduced-motion: האנימציות כבויות'), calm.slice(0, 3).every((a) => a === 'none') && calm[3] === 'none', calm)
      await y.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }])
      // the page is opened from a link and survives a reload: with the secret gone from the address, it says so
      await y.reload({ waitUntil: 'domcontentloaded' })
      await until(async () => (await y.state()) === 'bad')
      check(T('רענון: הדף נטען ישירות (לא 404), ובלי טוקן מציג "הקישור לא תקין"'), (await y.state()) === 'bad' && (await y.words('[data-done="gone"]')).includes('הקישור לא תקין'))
    }
    await y.done()

    // ---------------- waits for staff
    const m = await device(s, { vp, mode })
    await openInvite(m, (await send(s, michal.id)).data.link)
    await m.tap('[data-work="solo"]')
    await m.tap('.vip-agree input')
    await m.tap('[data-act="vip-enter"]')
    await until(async () => (await m.state()) === 'pending', 10000)
    await wait(500)
    const pend = await m.words('[data-done="pending"]')
    check(T('רישיון לא נמצא: מסך "קיבלנו! נבדוק את הרישיון ונעדכן במייל", בלי כניסה'), pend.includes('קיבלנו!') && pend.includes('נבדוק את הרישיון ונעדכן במייל') && pend.includes('לדף הבית של הקהילה') && /\/kehila\/$/.test(await m.$eval('[data-act="vip-home"]', (a) => a.getAttribute('href'))) && !(await m.has('[data-act="vip-app"]')) && (await m.evaluate(() => localStorage.getItem('nadlanup-session-v1'))) === null && s.rows('members').find((x) => x.email === michal.email)?.status === 'pending' && !/\/app/.test(m.url()), pend)
    await m.shot(`${tag}-6b-pending`)
    await m.done()
    if (full) {
      await admin.reload({ waitUntil: 'domcontentloaded' })
    await wait(1000)
      await admin.waitForSelector(card(michal), { timeout: 15000 })
      check(T('ניהול: מי שממתין מוצג "ממתין לאישור רישיון", בלי כפתור הזמנה'), (await admin.words(`${card(michal)} [data-vip-tag="pending"]`)).includes('ממתין לאישור רישיון') && !(await admin.has(`${card(michal)} [data-act="vip-invite"]`)))
    }

    // ---------------- a link that is over
    const e = await device(s, { vp, mode })
    const adiLink = (await send(s, adi.id)).data.link
    s.db.prepare('UPDATE community_vip_invites SET expires_at = ? WHERE waitlist_id = ?').run(Date.now() - 1000, adi.id)
    await openInvite(e, adiLink)
    const ex = await e.words('[data-done="gone"]')
    check(T('קישור שפג: "הקישור פג תוקף", "בקשו מאיתנו קישור חדש" עם מייל ליצירת קשר, ובלי פרטים אישיים'), (await e.state()) === 'expired' && ex.includes('הקישור פג תוקף') && ex.includes('בקשו מאיתנו קישור חדש, ונשלח לך קישור חדש.') && !ex.includes('ונשלח אותו מיד') && ex.includes('nadlanup.office@gmail.com') && (await e.$eval('[data-act="vip-mail"]', (a) => a.getAttribute('href'))) === `mailto:nadlanup.office@gmail.com?subject=${encodeURIComponent('בקשה לקישור הזמנה חדש')}` && (await e.$eval('[data-act="vip-mail"]', (a) => a.classList.contains('is-go') && a.getBoundingClientRect().height >= 44 && a.scrollWidth <= a.clientWidth + 1)) && !ex.includes('עדי') && !(await e.has('[data-form]')), ex)
    await wait(400)
    await e.shot(`${tag}-7-expired`)
    if (full) {
      const states = {}
      const see = async (name, link) => {
        await openInvite(e, link)
        states[name] = { state: await e.state(), text: await e.words('[data-done="gone"]'), login: await e.$eval('[data-act="vip-login"]', (a) => a.getAttribute('href')).catch(() => ''), form: await e.has('[data-form]') }
        await wait(300)
        await e.shot(`${tag}-8-${name}`)
      }
      await see('bad', `${SITE}/kehila/vip?t=${'Z'.repeat(43)}`)
      await see('used', clip)
      const first = (await send(s, quiet.id)).data.link
      await send(s, quiet.id)
      await see('revoked', first)
      const lateRow = await join(s, 'רוני גל')
      const lateLink = (await send(s, lateRow.id)).data.link
      s.db.prepare("INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status) VALUES ('110a00000000000c', 'רוני גל', '03-2', ?, '1', 'solo', '', '[]', '', 'approved', 1, '')").run(lateRow.email)
      await see('member', lateLink)
      check(T('קישור לא תקין: מסך נקי עם מייל ליצירת קשר'), states.bad.state === 'bad' && states.bad.text.includes('הקישור לא תקין') && !states.bad.form, states.bad)
      check(T('קישור שכבר שימש: מסך עם כפתור התחברות'), states.used.state === 'used' && states.used.text.includes('כבר שימש') && states.used.login.endsWith('/kehila/login') && !states.used.form, states.used)
      check(T('קישור שהוחלף: מסך משלו'), states.revoked.state === 'revoked' && states.revoked.text.includes('הוחלף'), states.revoked)
      check(T('כבר חבר: "כבר יש לך חשבון בקהילה" עם כפתור התחברות'), states.member.state === 'member' && states.member.text.includes('כבר יש לך חשבון בקהילה') && states.member.login.endsWith('/kehila/login'), states.member)
      check(T('מסכי השגיאה: בלי "סוכן", בלי מקף ארוך, בלי פרטים אישיים ובלי גלילה לצדדים'), !Object.values(states).some((x) => BAD.test(x.text) || /@test\.local|05\d{8}/.test(x.text)) && (await e.sideways()) <= 1)

    }
    // ---------------- /terms and /privacy (round 2: version 1, nothing of the draft on the page, the switch at the top)
    const MAIL = 'nadlanup.office@gmail.com'
    const clean = (t) => !/\[להשלים|טיוטה|nadlanupcontact|[\[\]]/.test(t) && !BAD.test(t)
    const mails = (t) => t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/g) ?? []
    for (const where of ['terms', 'privacy']) {
      await e.go(`/${where}`, 600)
      {
        // the live site sends /terms to /terms/: the page is the same one, and no switch floats there either
        await e.go(`/${where}/`, 500)
        check(T(`/${where}/ (עם לוכסן בסוף, כמו באתר החי): אותו דף, בלי כפתור צף`), new URL(e.url()).pathname.endsWith(`/${where}/`) && (await e.has('.pv-top .bsp-mode')) && !(await e.has('nav.dn')), e.url())
        if (where === 'terms') await e.shot(`${tag}-11-terms-slash`)
        await e.go(`/${where}`, 500)
      }
      const words = await e.words('.pv')
      const html = await e.$eval('.pv', (x) => x.innerHTML)
      check(T(`/${where}: אין "[להשלים", "טיוטה", "nadlanupcontact" או סוגריים מרובעים גלויים`), clean(words) && !/להשלים|טיוטה|nadlanupcontact|data-draft|pv-draft/.test(html), words.match(/.{0,30}(\[|\]|טיוטה).{0,30}/)?.[0])
      check(T(`/${where}: כל המיילים בדף הם nadlanup.office@gmail.com`), mails(words).every((m) => m === MAIL) && mails(html).every((m) => m === MAIL) && (where === 'privacy' || mails(words).length === 5), mails(words))
      const top = await e.evaluate(() => {
        const b = document.querySelector('.pv-top .bsp-mode')?.getBoundingClientRect()
        return { top: b?.top ?? -1, h: b?.height ?? 0, floating: !!document.querySelector('nav.dn'), fixed: [...document.querySelectorAll('body *')].filter((x) => getComputedStyle(x).position === 'fixed' && x.getBoundingClientRect().height > 0 && x.getBoundingClientRect().top > innerHeight / 2).length }
      })
      check(T(`/${where}: כפתור בהיר/כהה בראש הדף, בלי כפתור צף שמסתיר טקסט`), top.top >= 0 && top.top < 160 && top.h >= 44 && !top.floating && top.fixed === 0 && (await e.sideways()) <= 1, top)
      if (where === 'terms') {
        check(T('/terms: RTL, גרסה 2, ועם הערכים שהושלמו'), (await e.$eval('.pv', (x) => x.dir)) === 'rtl' && (await e.$eval('.pv', (x) => x.dataset.terms)) === TERMS_VERSION && words.includes('גרסה 2') && !/תאריך עדכון אחרון|תאריך פרסום/.test(words) && ['נדלנאפ, שותפות מס\' 558652871', 'מתווכי מקרקעין בעלי רישיון תקף בלבד', 'לרבות פנקס המתווכים', '500 ש"ח', 'עד 2 ימי עסקים', '14 ימי עסקים', '7 שנים', 'המוסמכים בראשון לציון', 'כתובת: פיק"א 13, ראשון לציון'].every((v) => words.includes(v)), words.slice(0, 200))
        const sec = (n) => words.split('\n').find((l) => l.trim().startsWith(n)) ?? ''
        check(T('/terms 1.2: השותפות עם שמות השותפים'), sec('1.2.').includes("נדלנאפ, שותפות מס' 558652871, ששותפיה הם אופק בקשי כהן ואריאל סיבוני, פיק\"א 13, ראשון לציון"), sec('1.2.'))
        check(T('/terms: הביטויים "או למי שמותר לו לעסוק בתיווך" ו"אם יתבקש" לא מופיעים'), !words.includes('או למי שמותר לו לעסוק בתיווך') && !words.includes('אם יתבקש') && sec('5.2.').includes('בעלי רישיון תקף בלבד') && sec('5.3.').includes('ומוסר את מספר רישיון התיווך שלו'), [sec('5.2.'), sec('5.3.')])
        const ltr = await e.$$eval('.pv bdi[data-ltr]', (bs) => bs.map((b) => [b.dir, b.textContent]))
        // as it is drawn: inside each bdi the first letter stands to the left of the last one (on one line), a path opens with its slash,
        // and the brackets around it stay outside the bdi
        const drawn = await e.$$eval('.pv bdi[data-ltr]', (bs) =>
          bs.map((b) => {
            const t = b.firstChild
            const text = b.textContent
            const at = (i) => { const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 1); return r.getBoundingClientRect() }
            const first = at(0), last = at(text.length - 1)
            const prev = b.previousSibling?.textContent ?? '', next = b.nextSibling?.textContent ?? ''
            return { text, dir: getComputedStyle(b).direction, oneLine: Math.abs(first.top - last.top) < 4, leftToRight: first.left < last.left, brackets: /[()]/.test(text), wrapped: prev.endsWith('(') && next.startsWith(')') }
          }),
        )
        const paths = drawn.filter((d) => !d.text.includes('@') && !d.text.startsWith('http'))
        check(T('/terms כפי שמצויר: כל נתיב מתחיל בלוכסן, הלוכסן הראשון משמאל, והסוגריים מחוץ ל-bdi'), paths.length === 3 && paths.every((d) => d.text.startsWith('/') && d.dir === 'ltr' && d.wrapped && !d.brackets && (!d.oneLine || d.leftToRight)) && paths.some((d) => d.oneLine) && drawn.every((d) => d.dir === 'ltr' && !d.brackets && (!d.oneLine || d.leftToRight)), drawn)
        {
          // section 1.1 alone, for the eye
          const p11 = await e.evaluateHandle(() => [...document.querySelectorAll('.pv p, .pv li')].find((x) => x.textContent.trim().startsWith('1.1.')))
          await p11.asElement().evaluate((x) => x.scrollIntoView({ block: 'center' }))
          await wait(250)
          await p11.asElement().screenshot({ path: `${out}/${tag}-12-terms-1-1.png` })
        }
        check(T('/terms: כל נתיב, כתובת אתר ומייל עטופים ב-bdi משמאל לימין'), ltr.every((b) => b[0] === 'ltr') && ['/kehila/early', '/kehila', '/app', 'https://nadlanup.co.il', MAIL].every((v) => ltr.some((b) => b[1] === v)) && !/[\s(]\/[a-z]/.test(await e.$eval('.pv', (x) => [...x.querySelectorAll('p, li, h1, h2, h3')].map((el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ')).join(' '))), ltr.slice(0, 8))
        check(T('/terms: כל 23 הסעיפים של התקנון בדף'), (await e.$$eval('.pv h2', (hs) => hs.length)) === 23 && words.includes('23. יצירת קשר') && words.includes('1. כללי'))
        await e.shot(`${tag}-10-terms`)
        if (full) {
          const before = await e.evaluate(() => document.documentElement.dataset.mode)
          await e.tap('.pv-top .bsp-mode')
          await wait(200)
          check(T('/terms: הכפתור שבראש הדף מחליף בין בהיר לכהה'), (await e.evaluate(() => document.documentElement.dataset.mode)) !== before)
          await e.tap('.pv-top .bsp-mode')
        }
      } else {
        check(T('/privacy: מה שנכתב על ההרשמה המוקדמת נשאר, עם החלק על חברות בקהילה'), words.includes('להרשמה המוקדמת') && words.includes('חברות בקהילה') && words.includes("צ'אטים") && words.includes('שיתוף נכס עם קונים') && (await e.has('[data-privacy-member]')) && (await e.has('[data-link="terms"]')))
        await e.shot(`${tag}-10-privacy`)
      }
    }
    check(T('מסכי הקישור: בלי שגיאות בדפדפן'), !e.errors.length, e.errors)
    await e.done()
    await admin.done()
  }

// ================================================================ the run
const screens = chosen.some((p) => /^\d/.test(p))
if (screens) {
  browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: true, args: ['--no-sandbox', '--hide-scrollbars'] })
  // the dev server may still be cold after a build: one page is opened before anything is measured
  const first = await browser.newPage()
  await first.goto(green + '/kehila/vip', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await first.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 90000 })
  await first.close()
}
await Promise.all(
  [['server', 'mail'], ['390-day'], ['390-night'], ['1440-day'], ['1440-night']].map(async (lane) => {
    for (const p of lane.filter((x) => chosen.includes(x))) {
      const from = Date.now()
      try {
        await parts[p]()
      } catch (e) {
        failed++
        console.log(`FAIL  the part "${p}" stopped: ` + String(e?.stack ?? e).slice(0, 700))
      }
      console.log(`--- ${p}: ${Math.round((Date.now() - from) / 1000)}s`)
    }
  }),
)
if (browser) await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
