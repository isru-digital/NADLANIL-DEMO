// פרומפט 105: מחיקה לצמיתות של נרשם מרשימת ההמתנה (community_waitlist) במסך הניהול, עם פופ-אפ אישור לפני המחיקה.
// מה נבדק:
//  server: CORS (OPTIONS) מתיר DELETE, מחיקה בלי הרשאת צוות נדחית, 400 על מזהה לא תקין, 404 על נרשם שלא קיים,
//          ומחיקה אחת שמנקה הכול: הנרשם, ההזמנות שכתב, הזמנה של מזמין שחוזרת ל"הוזמן", מי שנרשם דרכו, וספירת המזמין.
//          members ו-leads לא משתנים, ושום מייל לא נשלח.
//  390-day, 390-night, 1440-day, 1440-night: כפתור "מחיקה" מול "שמירת הערה", פופ-אפ האישור, ביטול (הנרשם נשאר),
//          שגיאת שרת בתוך הפופ-אפ, "מוחק..." שנועל את החלון, ומחיקה שמעדכנת את הרשימה והמונים. מצב ריק אחרי מחיקה.
// השרת הוא הקוד האמיתי מעל מסד בזיכרון עם נרשמי דמה בלבד. שום בקשה לא יוצאת לשרת החי או ל-D1 החי.
// הרצה: node --no-warnings scripts/prompt105-check.mjs [תיקייה]   PART=server,390-day,390-night,1440-day,1440-night
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-105'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'server,390-day,390-night,1440-day,1440-night').split(',')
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
const until = async (is, ms = 6000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) if (await is()) return true
  return false
}
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }
/** the address the Worker is asked at: the live one, answered here */
const LIVE = 'https://api.nadlanup.co.il'
// ---------------------------------------------------------------- the server, over a database and a bucket in memory
function makeBucket() {
  const files = new Map()
  return {
    files,
    put: async (key, bytes, o = {}) => void files.set(key, { bytes: new Uint8Array(bytes), ...o }),
    head: async (key) => (files.has(key) ? { key, size: files.get(key).bytes.length, httpMetadata: files.get(key).httpMetadata, customMetadata: files.get(key).customMetadata } : null),
    get: async (key) => (files.has(key) ? { key, size: files.get(key).bytes.length, body: new Blob([files.get(key).bytes]).stream(), customMetadata: files.get(key).customMetadata } : null),
    delete: async (key) => void files.delete(key),
  }
}
function makeServer({ grace = 40 } = {}) {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('server/schema.sql', 'utf8'))
  const env = {
    TEST_MODE: '1',
    SITE_URL: 'http://localhost:5240/NADLANIL-DEMO/green',
    SHARE_URL: LIVE,
    MAIL_FROM: 'test@test.local',
    MAIL_NAME: 'NadlanUP',
    MEDIA_GRACE_MS: String(grace),
    MEDIA_BUCKET: makeBucket(),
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
  const s = { db, env, log: [], slow: 0, rows: (t) => db.prepare(`SELECT * FROM ${t}`).all(), keys: () => [...env.MEDIA_BUCKET.files.keys()] }
  s.fetch = async (request) => {
    const u = new URL(request.url)
    s.log.push({ method: request.method, path: u.pathname, auth: !!request.headers.get('authorization') })
    if (s.slow && u.pathname === '/api/media/upload' && request.method === 'POST') await sleep(s.slow)
    return worker.fetch(request, env, { waitUntil: (p) => works.push(p) })
  }
  /** everything the server does after its answers is over */
  s.quiet = async () => {
    while (works.length) await works.shift()
  }
  s.raw = (path, { method = 'GET', body, token, origin = 'http://localhost:5240', headers = {} } = {}) => s.fetch(new Request(LIVE + path, { method, redirect: 'manual', headers: { ...(origin ? { origin } : {}), 'user-agent': 'Mozilla/5.0 check', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, ...(body !== undefined ? { body, duplex: 'half' } : {}) }))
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
  s.upload = async (bytes, type, { token, name = 'x.jpg', origin } = {}) => {
    const form = new FormData()
    form.append('file', new Blob([bytes], { type }), name)
    const res = await s.raw('/api/media/upload', { method: 'POST', body: form, token, ...(origin ? { origin } : {}) })
    return { status: res.status, data: await res.json().catch(() => null) }
  }
  s.signIn = async (email) => {
    await s.call('/api/test/rate', { method: 'DELETE' })
    await s.call('/api/login', { method: 'POST', body: { email } })
    const code = s.rows('outbox').filter((m) => m.to_email === email).at(-1)?.subject.match(/^(\d{6})/)?.[1]
    return (await s.call('/api/session', { method: 'POST', body: { email, code } })).data?.token
  }
  s.photos = (id) => JSON.parse(db.prepare('SELECT photos_json FROM properties WHERE id = ?').get(id)?.photos_json ?? 'null')
  for (const m of [A, B]) db.prepare('INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(m.id, m.name, m.phone, m.email, m.license, 'solo', '', '["ראשון לציון"]', '', 'approved', Date.now(), '')
  return s
}
const A = { id: '101a000000000001', name: 'רון לוי', phone: '050-555-0142', email: 'ron101@example.com', license: '4455667' }
const B = { id: '101a000000000002', name: 'דנה כהן', phone: '052-777-0011', email: 'dana101@example.com', license: '9988776' }
// ================================================================ the browser
let live = null
const door = createServer(async (req, res) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = Buffer.concat(chunks)
  const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !['host', 'connection', 'content-length', 'transfer-encoding'].includes(k)))
  const r = await live.fetch(new Request(LIVE + req.url, { method: req.method, headers, redirect: 'manual', ...(body.length ? { body } : {}) }))
  res.writeHead(r.status, Object.fromEntries(r.headers))
  res.end(Buffer.from(await r.arrayBuffer()))
})

/** a browser of its own. `who`: 'member' (signed in as `me`), 'demo' or 'buyer' (nobody). */
async function device(s, { who = 'member', me = A, token = '', vp = PHONE, mode = 'day' } = {}) {
  live = s
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  await page.setRequestInterception(true)
  page.on('request', async (req) => {
    // a photo's own address is the live one: it is answered by the server of this check, like all the rest
    const to = req.url().startsWith(LIVE) ? req.url() : req.url().startsWith('http://localhost:8787') ? LIVE + req.url().slice('http://localhost:8787'.length) : ''
    if (!to) return req.continue().catch(() => {})
    const body = req.postData()
    const r = await s.fetch(new Request(to, { method: req.method(), headers: req.headers(), ...(body ? { body } : {}) }))
    return req.respond({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.who === 'demo') localStorage.setItem('nadlanup-demo-v1', '1')
    if (o.who === 'staff') localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: 's105', member: null, staff: { name: 'איציק', email: 'itzik@test.local', approver: true } }))
    if (o.who === 'member') localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: o.token, member: o.me, staff: null }))
    localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
  }, { who, mode, token, me: { ...me, work: 'solo', office_name: '', cities: ['ראשון לציון'], areas: '', status: 'approved', license_status: '', registry_name: '' } })
  page.go = async (path, ms = 1200) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
    await wait(ms)
  }
  page.sideways = () => page.evaluate(() => Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, ...[...document.querySelectorAll('.modal')].map((m) => m.scrollWidth - m.clientWidth)))
  page.tap = async (sel) => {
    await page.waitForSelector(sel, { visible: true, timeout: 10000 })
    await page.$eval(sel, (e) => e.click())
  }
  page.words = (sel = 'body') => page.$eval(sel, (e) => e.innerText).catch(() => '')
  page.has = (sel) => page.$(sel).then(Boolean)
  /** the photos inside an element: where each is from, and whether it really opened */
  page.pics = (sel) => page.$$eval(`${sel} img`, (els) => els.filter((e) => !/brand\//.test(e.src) && !e.hasAttribute('aria-hidden')).map((e) => ({ src: e.src, w: e.naturalWidth, h: e.naturalHeight })))
  page.give = async (sel, files) => (await page.waitForSelector(sel, { timeout: 10000 })).uploadFile(...files)
  return page
}
const parts = {}
/** the site's own code, as the dev server gives it */
const own = (page, fn, arg) => page.evaluate(fn, green.replace(/^https?:\/\/[^/]+/, ''), arg)
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` })
import { createHash } from 'node:crypto'
const STAFF = 's105'
const A1 = { full_name: 'אורית שמש', license_no: '2718281', phone: '052-555-0199', email: 'orit105@test.local' }
const friend = (i) => ({ full_name: ['יואב כהן', 'מיכל לוי', 'עדי פרץ', 'נועם דיין', 'שי אלון', 'רוני גל'][i], license_no: String(31000 + i), phone: `054-700-00${10 + i}`, email: `friend${i}@test.local` })
const BAD = /[\u2013\u2014]|סוכן/
async function join(s, person, more = {}) {
  await s.call('/api/test/rate', { method: 'DELETE' })
  return s.call('/api/early-signup', { method: 'POST', body: { ...person, cities: ['חיפה'], consent_privacy: true, ...more } })
}
const row = (s, email) => s.rows('community_waitlist').find((r) => r.email === email)
const invite = (s, code, f) => s.call('/api/early-signup/invite', { method: 'POST', body: { code, friend_name: f.full_name, friend_phone: f.phone, friend_email: f.email } })
const del = (s, id, o = {}) => s.call(`/api/admin/early-signups/${id}`, { method: 'DELETE', token: STAFF, ...o })
const list = async (s) => (await s.call('/api/admin/early-signups', { token: STAFF })).data.signups
/**
 * Dummy sign-ups only, in a database in memory, with a real staff session (the server checks it as it does live):
 * אורית brought יואב (by an invitation she wrote down), מיכל and עדי (by her link). יואב wrote down an invitation
 * of his own and brought נועם.
 */
async function world() {
  const s = makeServer()
  s.db.exec('PRAGMA foreign_keys = ON')
  s.db.prepare('INSERT INTO staff (email, name, approver, created_at) VALUES (?, ?, 1, ?)').run('itzik@test.local', 'איציק', Date.now())
  s.db.prepare('INSERT INTO sessions (hash, member_id, staff_email, created_at, expires_at) VALUES (?, NULL, ?, ?, ?)').run(createHash('sha256').update(STAFF).digest('hex'), 'itzik@test.local', Date.now(), Date.now() + 864e5)
  await join(s, A1)
  const a = row(s, A1.email)
  await invite(s, a.referral_code, friend(0))
  await join(s, friend(0))
  await join(s, friend(1), { ref: a.referral_code })
  await join(s, friend(2), { ref: a.referral_code })
  const y = row(s, friend(0).email)
  await invite(s, y.referral_code, { full_name: 'גיל רון', phone: '054-700-0077', email: 'gil@test.local' })
  await join(s, friend(3), { ref: y.referral_code })
  // what the checks of the screen switch on: a server that fails, and a server that takes its time
  const real = s.fetch
  s.fetch = async (request) => {
    if (request.method === 'DELETE' && new URL(request.url).pathname.startsWith('/api/admin/early-signups/')) {
      if (s.failDelete) return new Response(JSON.stringify({ error: 'השרת לא זמין כרגע. הנרשם לא נמחק.' }), { status: 500, headers: { 'content-type': 'application/json', 'access-control-allow-origin': request.headers.get('origin') ?? '*' } })
      if (s.slowDelete) await sleep(s.slowDelete)
    }
    const res = await real(request)
    // the table never holds a sign-up with no phone and no address, so the screen is shown one: only the list is changed
    if (s.blank && request.method === 'GET' && new URL(request.url).pathname === '/api/admin/early-signups' && res.status === 200) {
      const data = await res.json()
      return new Response(JSON.stringify({ ...data, signups: data.signups.map((x) => (x.id === s.blank ? { ...x, phone: '', email: '' } : x)) }), { status: 200, headers: res.headers })
    }
    return res
  }
  return s
}
const snap = (s, t, skip = () => false) => JSON.stringify(s.rows(t).filter((r) => !skip(r)))

// ================================================================ 1. the server
parts.server = async () => {
  const s = await world()
  const a = row(s, A1.email)
  const y = row(s, friend(0).email)
  check('התחלה: למזמינה 3 חברים ועדיפות, ליואב הזמנה משלו וחבר אחד', a.referral_count === 3 && a.priority_launch_month === 1 && y.referred_by_code === a.referral_code && y.referral_count === 1 && s.rows('community_waitlist_invites').length === 2 && s.rows('community_waitlist').length === 5, [a, s.rows('community_waitlist_invites')])

  // --- the browser may ask
  for (const origin of ['https://nadlanup.co.il', 'http://localhost:5240']) {
    const pre = await s.raw(`/api/admin/early-signups/${y.id}`, { method: 'OPTIONS', origin, headers: { 'access-control-request-method': 'DELETE', 'access-control-request-headers': 'authorization' } })
    check(`CORS: בקשת OPTIONS מ-${origin} מאשרת את המתודה DELETE ואת הכותרת authorization`, pre.status < 300 && /\bDELETE\b/.test(pre.headers.get('access-control-allow-methods') ?? '') && pre.headers.get('access-control-allow-origin') === origin && /authorization/i.test(pre.headers.get('access-control-allow-headers') ?? ''), [pre.status, Object.fromEntries(pre.headers)])
  }
  const evil = await s.raw(`/api/admin/early-signups/${y.id}`, { method: 'OPTIONS', origin: 'https://evil.example', headers: { 'access-control-request-method': 'DELETE' } })
  check('CORS: מקור זר לא מקבל אישור', evil.headers.get('access-control-allow-origin') !== 'https://evil.example')

  // --- staff only
  const before = snap(s, 'community_waitlist') + snap(s, 'community_waitlist_invites')
  const none = await s.call(`/api/admin/early-signups/${y.id}`, { method: 'DELETE' })
  const wrong = await del(s, y.id, { token: 'not-a-session' })
  const broker = await del(s, y.id, { token: await s.signIn(A.email) })
  const stranger = await s.call(`/api/admin/early-signups/${y.id}`, { method: 'DELETE', token: STAFF, origin: 'https://evil.example' })
  check('הרשאות: בלי התחברות, עם טוקן לא קיים, מתווך רגיל ומקור זר נדחים (401/403), ושום דבר לא נמחק', [none, wrong, broker, stranger].every((r) => [401, 403].includes(r.status)) && snap(s, 'community_waitlist') + snap(s, 'community_waitlist_invites') === before, [none.status, wrong.status, broker.status, stranger.status])

  // --- the id
  const bad = []
  for (const id of ['abc', '12', '-5', '0', 'ZZZZZZZZZZZZZZZZ', y.id + 'a', y.id.slice(1), y.id.toUpperCase(), encodeURIComponent("1' OR '1'='1"), '%20']) bad.push((await del(s, id)).status)
  check('מזהה לא תקין: 400, ושום דבר לא נמחק', bad.every((x) => x === 400) && snap(s, 'community_waitlist') + snap(s, 'community_waitlist_invites') === before, bad)
  const missing = await del(s, 'aaaaaaaaaaaaaaaa')
  check('נרשם שלא קיים: 404', missing.status === 404 && missing.data.error === 'הנרשם לא נמצא.' && snap(s, 'community_waitlist') === snap(s, 'community_waitlist'))
  check('GET על כתובת המחיקה לא מוחק', (await s.call(`/api/admin/early-signups/${y.id}`, { token: STAFF })).status === 404 && !!row(s, friend(0).email))

  // --- one friend is deleted
  const others = (r) => r.id === y.id || r.id === a.id || r.email === friend(3).email
  const keep = { rest: snap(s, 'community_waitlist', others), members: snap(s, 'members'), leads: snap(s, 'leads'), mails: s.rows('outbox').length, log: s.rows('mail_log').length }
  const done = await del(s, y.id)
  check('מחיקה: התשובה היא { ok: true, deletedId }', done.status === 200 && JSON.stringify(done.data) === JSON.stringify({ ok: true, deletedId: y.id }), done.data)
  const all = s.rows('community_waitlist')
  check('מחיקה: הנרשם נמחק לחלוטין מהמסד', all.length === 4 && !all.some((r) => r.id === y.id || r.email === friend(0).email || r.phone === '0547000010' || r.license_no === friend(0).license_no || r.referral_code === y.referral_code))
  const inv = s.rows('community_waitlist_invites')
  check('מחיקה: ההזמנות שהנרשם כתב נמחקו', !inv.some((i) => i.inviter_waitlist_id === y.id || i.inviter_code === y.referral_code || i.friend_email_normalized === 'gil@test.local'), inv)
  check('מחיקה: ההזמנה של המזמינה חזרה ל"הוזמן", בלי קישור לנרשם שנמחק', inv.length === 1 && inv[0].inviter_waitlist_id === a.id && inv[0].friend_phone_normalized === '0547000010' && inv[0].converted_waitlist_id === null, inv)
  check('מחיקה: מי שנרשם דרך הנרשם שנמחק נשאר, בלי הצבעה על קוד שכבר לא קיים', row(s, friend(3).email)?.referred_by_code === null && !all.some((r) => r.referred_by_code === y.referral_code))
  const a2 = row(s, A1.email)
  check('מחיקה: ספירת המזמינה חושבה מחדש מהשורות שנותרו (3 -> 2)', a2.referral_count === 2 && a2.referral_count === all.filter((r) => r.referred_by_code === a.referral_code).length, a2)
  check('מחיקה: עדיפות שכבר ניתנה והובטחה במייל נשארת, כמו בלוגיקה הקיימת', a2.priority_launch_month === 1)
  check('מחיקה: שאר הנרשמים לא השתנו, ו-members ו-leads לא נגעו', snap(s, 'community_waitlist', others) === keep.rest && snap(s, 'members') === keep.members && snap(s, 'leads') === keep.leads)
  check('מחיקה: שום מייל לא נשלח', s.rows('outbox').length === keep.mails && s.rows('mail_log').length === keep.log)
  check('מחיקה: בלי שגיאת Foreign Key ובלי שאריות', s.db.prepare('PRAGMA foreign_key_check').all().length === 0 && s.db.prepare('SELECT COUNT(*) n FROM community_waitlist_invites i WHERE i.inviter_waitlist_id NOT IN (SELECT id FROM community_waitlist) OR (i.converted_waitlist_id IS NOT NULL AND i.converted_waitlist_id NOT IN (SELECT id FROM community_waitlist))').get().n === 0 && s.db.prepare('SELECT COUNT(*) n FROM community_waitlist w WHERE w.referred_by_code IS NOT NULL AND w.referred_by_code NOT IN (SELECT referral_code FROM community_waitlist)').get().n === 0)
  check('מחיקה: אותה מחיקה שוב מחזירה 404', (await del(s, y.id)).status === 404 && s.rows('community_waitlist').length === 4)
  const seen = await list(s)
  const card = seen.find((x) => x.id === a.id)
  check('רשימת הניהול אחרי המחיקה: בלי הנרשם, ואצל המזמינה 2 שהצטרפו ואחד שחזר ל"הוזמן"', seen.length === 4 && !seen.some((x) => x.id === y.id) && card.referral_count === 2 && card.friends.filter((f) => f.status === 'joined').length === 2 && card.friends.filter((f) => f.status === 'invited').map((f) => f.name).join() === 'יואב כהן', card)
  // the same friend may sign up again, and counts again once
  await join(s, friend(0))
  check('אחרי מחיקה: אותו חבר יכול להירשם מחדש, ונספר פעם אחת', row(s, friend(0).email)?.referred_by_code === a.referral_code && row(s, A1.email).referral_count === 3 && s.rows('community_waitlist_invites')[0].converted_waitlist_id === row(s, friend(0).email).id)

  // --- the one who invited is deleted
  const gone = await del(s, a.id)
  const left = s.rows('community_waitlist')
  check('מחיקת המזמינה עצמה: ההזמנות שלה נמחקו, והחברים שלה נשארו בלי הצבעה אליה', gone.status === 200 && left.length === 4 && !left.some((r) => r.id === a.id) && left.every((r) => r.referred_by_code === null) && s.rows('community_waitlist_invites').length === 0, [left.map((r) => r.referred_by_code), s.rows('community_waitlist_invites')])
  // --- a sign-up with nothing around it, and the rest of the screen's addresses
  const lone = row(s, friend(3).email)
  const st = await s.call(`/api/admin/early-signups/${lone.id}/status`, { method: 'POST', token: STAFF, body: { status: 'verified' } })
  check('שאר נתיבי הניהול עובדים כמו קודם (עדכון סטטוס)', st.status === 200 && row(s, friend(3).email).status === 'verified')
  check('מחיקת נרשם בלי שום קשר: נמחק נקי', (await del(s, lone.id)).status === 200 && s.rows('community_waitlist').length === 3 && s.rows('members').length === JSON.parse(keep.members).length)
  // --- one batch: a step that fails leaves everything as it was
  const victim = row(s, friend(1).email)
  const real = s.env.DB.prepare
  s.env.DB.prepare = (sql) => (/^DELETE FROM community_waitlist WHERE id/.test(sql) ? { bind: () => ({ run: async () => Promise.reject(new Error('disk')) }) } : real(sql))
  await invite(s, victim.referral_code, { full_name: 'גיל רון', phone: '054-700-0077', email: 'gil@test.local' })
  const half = snap(s, 'community_waitlist') + snap(s, 'community_waitlist_invites')
  const broke = await del(s, victim.id).catch((e) => ({ status: 500, threw: String(e) }))
  s.env.DB.prepare = real
  check('אטומי: כששלב אחד נכשל, שום שלב לא נשמר (ההזמנות והנרשם נשארים)', broke.status >= 500 && snap(s, 'community_waitlist') + snap(s, 'community_waitlist_invites') === half && s.rows('community_waitlist_invites').length === 1, broke)
  const src = readFileSync('server/src/waitlist.js', 'utf8')
  const block = src.slice(src.indexOf("request.method === 'DELETE'"), src.indexOf("request.method === 'DELETE'") + 1700)
  check('קוד: המחיקה עוברת ב-D1 batch אחד, ונוגעת רק ב-community_waitlist וב-community_waitlist_invites', (block.match(/env\.DB\.batch\(/g) ?? []).length === 1 && !/\b(members|leads|properties|sessions)\b/.test(block.replace(/\/\/.*$/gm, '')) && !/\.run\(\)/.test(block))
}

// ================================================================ 2. the screen
for (const [tag, vp, mode] of [['390-day', PHONE, 'day'], ['390-night', PHONE, 'night'], ['1440-day', DESK, 'day'], ['1440-night', DESK, 'night']])
  parts[tag] = async () => {
    const s = await world()
    // two more dummies: a very long name with no phone, and one alone in the status "הוזמן"
    const add = (id, name, phone, email, status) => s.db.prepare("INSERT INTO community_waitlist (id, full_name, license_no, license_status, phone, email, cities_json, consent_privacy, status, notes, created_at, referral_code, unsubscribe_token) VALUES (?, ?, ?, 'pending_check', ?, ?, '[\"חיפה\"]', 1, ?, '', ?, ?, ?)").run(id, name, '9' + id.slice(-5), phone, email, status, Date.now() - 5000, id.slice(0, 10), id + id)
    const LONG = 'אלכסנדרה-מרגריטה בן-אליעזר רוזנצווייג-אברמוביץ מהמשרד הצפוני של חיפה והקריות'
    add('d1d1d1d1d1d1d1d1', LONG, '', 'long-name@test.local', 'new')
    add('d2d2d2d2d2d2d2d2', 'בלי פרטים', '0521112244', 'bare@test.local', 'new')
    s.blank = 'd2d2d2d2d2d2d2d2'
    add('d3d3d3d3d3d3d3d3', 'ליאור בדיקה', '0521112233', 'lior@test.local', 'invited')
    const a = row(s, A1.email)
    const y = row(s, friend(0).email)
    const page = await device(s, { who: 'staff', vp, mode })
    await page.evaluateOnNewDocument(() => {
      window.__confirm = 0
      window.confirm = () => (window.__confirm++, true)
    })
    await page.go('/kehila/admin#early', 1200)
    await page.waitForSelector('[data-signup]', { timeout: 15000 })
    const card = (id) => `[data-signup="${id}"]`
    const nums = () => page.evaluate(() => ({ all: document.querySelector('[data-num="all"]').innerText.trim(), fresh: document.querySelector('[data-num="new"]').innerText.trim(), chips: [...document.querySelectorAll('[data-filter] b')].map((b) => b.innerText.trim()).join(), cards: document.querySelectorAll('[data-signup]').length }))
    const deletes = () => s.log.filter((l) => l.method === 'DELETE' && l.path.startsWith('/api/admin/early-signups/')).length
    const n0 = await nums()
    check(`${tag}: הרשימה נטענת עם 8 נרשמי דמה`, n0.all === '8' && n0.cards === 8 && n0.chips === '8,7,0,0,1', n0)

    // --- the button, where it sits
    const lay = await page.$$eval('[data-signup]', (els) =>
      els.map((e) => {
        const b = (x) => e.querySelector(x).getBoundingClientRect()
        const del = e.querySelector('[data-act="delete-signup"]')
        const d = b('[data-act="delete-signup"]'), sv = b('[data-act="save-note"]'), st = b('.es-status'), ph = b('.es-acts'), c = e.getBoundingClientRect()
        return { text: del.innerText.trim(), icon: !!del.querySelector('svg'), h: d.height, w: d.width, sameRow: Math.abs(d.top + d.height / 2 - (sv.top + sv.height / 2)) < 3, saveRight: sv.left > d.right, far: d.top - Math.max(st.bottom, ph.bottom), atEnds: sv.right > c.right - 30 && d.left < c.left + 30, inside: d.left >= c.left && d.right <= c.right, label: del.getAttribute('aria-label'), last: del.closest('.es-note-row') === e.querySelector('.es-note').lastElementChild, color: getComputedStyle(del).color, bg: getComputedStyle(del).backgroundColor }
      }),
    )
    check(`${tag}: בכל כרטיס כפתור "מחיקה" עם אייקון פח, בגובה 44 ומעלה`, lay.length === 8 && lay.every((l) => l.text === 'מחיקה' && l.icon && l.h >= 44 && l.w >= 44 && /^מחיקת .+ מרשימת ההמתנה$/.test(l.label)), lay[0])
    check(`${tag}: בשורה התחתונה: "שמירת הערה" בימין ו"מחיקה" בשמאל, בקצוות הכרטיס`, lay.every((l) => l.sameRow && l.saveRight && l.atEnds && l.inside && l.last), lay[0])
    check(`${tag}: הכפתור רחוק מכפתורי הסטטוס והטלפון (לפחות 80px מתחתיהם), אדום עדין בלי רקע מלא`, lay.every((l) => l.far >= 80 && /rgba?\(0, 0, 0, 0\)|transparent/.test(l.bg)), [lay[0].far, lay[0].bg, lay[0].color])
    check(`${tag}: הרשימה בלי גלילה הצידה`, (await page.sideways()) <= 0)
    await page.$eval(`${card(y.id)} [data-act="delete-signup"]`, (e) => e.scrollIntoView({ block: 'center' }))
    await wait(300)
    await shot(page, `1-card-${tag}`)

    // --- the window that asks first
    const dialog = '[data-delete-signup] [role="alertdialog"]'
    const open = async (id) => {
      await page.tap(`${card(id)} [data-act="delete-signup"]`)
      await page.waitForSelector(dialog, { visible: true })
      await wait(350)
    }
    const look = () =>
      page.evaluate((sel) => {
        const d = document.querySelector(sel)
        const r = d.getBoundingClientRect()
        const btn = [...d.querySelectorAll('button')]
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + 20)
        return { title: d.querySelector('h3').innerText.trim(), text: d.querySelector('[data-text]').innerText.replace(/\s+/g, ' ').trim(), warn: d.querySelector('[data-warn]').innerText.trim(), buttons: btn.map((b) => b.innerText.trim()).join('|'), sizes: btn.map((b) => b.getBoundingClientRect().height), focus: document.activeElement?.dataset.act, modal: d.getAttribute('aria-modal'), centered: Math.abs(r.left + r.width / 2 - innerWidth / 2) < 2 && Math.abs(r.top + r.height / 2 - innerHeight / 2) < 30, fits: r.left >= 8 && r.right <= innerWidth - 8 && r.top >= 0 && r.bottom <= innerHeight, wide: d.scrollWidth - d.clientWidth, onTop: d.contains(top), inBody: d.parentElement.parentElement === document.body, yes: getComputedStyle(d.querySelector('[data-act="confirm-delete"]')).backgroundColor, lines: Math.round(d.querySelector('[data-text]').getBoundingClientRect().height / parseFloat(getComputedStyle(d.querySelector('[data-text]')).lineHeight)) }
      }, dialog)
    await open(y.id)
    const w = await look()
    check(`${tag}: לחיצה על "מחיקה" פותחת פופ-אפ אישור, ולא מוחקת ולא משתמשת ב-window.confirm`, w.title === 'מחיקת נרשם לצמיתות' && deletes() === 0 && (await page.evaluate(() => window.__confirm)) === 0 && !!row(s, friend(0).email), w)
    check(`${tag}: הטקסט מציג את השם המלא ואת הטלפון`, w.text === 'למחוק את יואב כהן (054-7000010) מרשימת ההמתנה?', w.text)
    check(`${tag}: שורת האזהרה`, w.warn === 'הפעולה מוחקת את הנרשם לצמיתות ואי אפשר לשחזר.', w.warn)
    check(`${tag}: שני כפתורים: "ביטול" (ברירת מחדל, עם הפוקוס) ו"כן, למחוק לצמיתות" (אדום בולט)`, w.buttons === 'ביטול|כן, למחוק לצמיתות' && w.focus === 'cancel-delete' && /rgb\((1[5-9]\d|2\d\d), (\d|[1-4]\d), (\d|[1-4]\d)\)/.test(w.yes) && Math.min(...w.sizes) >= 44, [w.buttons, w.focus, w.yes, w.sizes])
    check(`${tag}: הפופ-אפ ממורכז, מעל כל שכבה, בתוך המסך ובלי גלילה הצידה`, w.centered && w.fits && w.onTop && w.inBody && w.modal === 'true' && w.wide <= 0 && (await page.sideways()) <= 0 && !BAD.test(w.title + w.text + w.warn), w)
    await shot(page, `2-confirm-${tag}`)
    await page.keyboard.press('Enter')
    await wait(400)
    check(`${tag}: Enter מתוך הרגל הוא "ביטול": הפופ-אפ נסגר והנרשם נשאר`, !(await page.has(dialog)) && deletes() === 0 && (await nums()).all === '8' && (await page.evaluate(() => document.activeElement?.dataset.act)) === 'delete-signup')
    await open(y.id)
    await page.tap('[data-act="cancel-delete"]')
    await wait(250)
    check(`${tag}: "ביטול" סוגר, והנרשם נשאר ברשימה ובמסד`, !(await page.has(dialog)) && (await page.has(card(y.id))) && deletes() === 0 && !!row(s, friend(0).email))
    await open(y.id)
    await page.keyboard.press('Escape')
    await wait(250)
    const esc = !(await page.has(dialog))
    await open(y.id)
    await page.mouse.click(4, 4)
    await wait(250)
    check(`${tag}: Escape ולחיצה מחוץ לפופ-אפ סוגרים בלי למחוק`, esc && !(await page.has(dialog)) && deletes() === 0 && (await nums()).cards === 8)

    // --- names and details that are not the usual
    await open('d1d1d1d1d1d1d1d1')
    const long = await look()
    check(`${tag}: שם ארוך נשבר לשורות בלי לצאת מהחלון, ובלי טלפון מוצג המייל`, long.text === `למחוק את ${LONG} (long-name@test.local) מרשימת ההמתנה?` && long.wide <= 0 && long.fits && long.lines >= 2 && (await page.sideways()) <= 0, long)
    await page.keyboard.press('Escape')
    await wait(200)
    await open('d2d2d2d2d2d2d2d2')
    const bare = await look()
    check(`${tag}: בלי טלפון ובלי מייל: אין סוגריים ריקים`, bare.text === 'למחוק את בלי פרטים מרשימת ההמתנה?' && !/[()]/.test(bare.text), bare.text)
    await page.keyboard.press('Escape')
    await wait(200)

    // --- the server fails
    s.failDelete = true
    await open(y.id)
    await page.tap('[data-act="confirm-delete"]')
    await page.waitForSelector(`${dialog} [role="alert"]`, { visible: true, timeout: 8000 })
    const fail = await page.evaluate((sel) => ({ words: document.querySelector(`${sel} [role="alert"]`).innerText.trim(), off: [...document.querySelectorAll(`${sel} button`)].some((b) => b.disabled), yes: document.querySelector('[data-act="confirm-delete"]').innerText.trim(), fits: document.querySelector(sel).getBoundingClientRect().bottom <= innerHeight }), dialog)
    check(`${tag}: שגיאת שרת: הודעה ברורה בעברית בתוך הפופ-אפ, הכרטיס נשאר, ואפשר לנסות שוב או לבטל`, fail.words === 'השרת לא זמין כרגע. הנרשם לא נמחק.' && !fail.off && fail.yes === 'כן, למחוק לצמיתות' && fail.fits && (await page.has(card(y.id))) && (await nums()).all === '8' && !!row(s, friend(0).email) && !(await page.has('[data-toast]')), fail)
    s.failDelete = false

    // --- the real thing, on a server that takes its time
    s.slowDelete = 900
    await page.tap('[data-act="confirm-delete"]')
    await wait(200)
    const mid = await page.evaluate((sel) => ({ off: [...document.querySelectorAll(`${sel} button`)].every((b) => b.disabled), yes: document.querySelector('[data-act="confirm-delete"]').innerText.trim(), busy: document.querySelector(sel).getAttribute('aria-busy'), fail: !!document.querySelector(`${sel} [role="alert"]`) }), dialog)
    await page.keyboard.press('Escape')
    await page.mouse.click(4, 4)
    await wait(150)
    check(`${tag}: בזמן השליחה: "מוחק...", שני הכפתורים מושבתים, ו-Escape או לחיצה בחוץ לא סוגרים`, mid.off && mid.yes === 'מוחק...' && mid.busy === 'true' && !mid.fail && (await page.has(dialog)), mid)
    await page.waitForSelector('[data-toast="deleted"]', { visible: true, timeout: 8000 })
    s.slowDelete = 0
    await wait(300)
    const n1 = await nums()
    check(`${tag}: אחרי אישור: הפופ-אפ נסגר, הכרטיס נעלם, ומוצגת ההודעה "הנרשם נמחק"`, !(await page.has(dialog)) && !(await page.has(card(y.id))) && (await page.words('[data-toast="deleted"]')).trim() === 'הנרשם נמחק' && deletes() === 1 && !row(s, friend(0).email))
    check(`${tag}: המונים התעדכנו מהשרת: סך הכול 8 -> 7, וגם מוני הסטטוסים`, n1.all === '7' && n1.fresh === '6' && n1.chips === '7,6,0,0,1' && n1.cards === 7, n1)
    const inviter = await page.$eval(card(a.id), (e) => ({ ref: e.querySelector('[data-referrals]').innerText.replace(/\s+/g, ' ').trim(), friends: [...e.querySelectorAll('[data-friends] li')].map((li) => `${li.querySelector('bdi').innerText.trim()}|${li.dataset.friend}`).sort().join() }))
    check(`${tag}: כרטיס המזמינה התעדכן מיד: 2/3, והחבר שנמחק חזר ל"הוזמן"`, inviter.ref.includes('2/3') && inviter.friends === 'יואב כהן|invited,מיכל לוי|joined,עדי פרץ|joined' && row(s, A1.email).referral_count === 2, inviter)
    check(`${tag}: מי שנרשם דרך הנרשם שנמחק נשאר ברשימה`, await page.has(card(row(s, friend(3).email).id)))
    check(`${tag}: אחרי המחיקה אין גלילה הצידה והדף חוזר להיגלל`, (await page.sideways()) <= 0 && (await page.evaluate(() => document.body.style.overflow)) !== 'hidden')
    await page.evaluate(() => window.scrollTo(0, 0))
    await wait(250)
    await shot(page, `3-after-${tag}`)

    // --- the last one of a status
    await page.tap('[data-filter="invited"]')
    await wait(300)
    check(`${tag}: בסינון "הוזמן" נרשם אחד`, (await nums()).cards === 1 && (await page.has(card('d3d3d3d3d3d3d3d3'))))
    await open('d3d3d3d3d3d3d3d3')
    await page.tap('[data-act="confirm-delete"]')
    await page.waitForSelector('[data-empty]', { timeout: 8000 })
    await wait(300)
    const empty = await page.evaluate(() => ({ kind: document.querySelector('[data-empty]').dataset.empty, words: document.querySelector('[data-empty]').innerText.trim(), all: document.querySelector('[data-num="all"]').innerText.trim(), chips: [...document.querySelectorAll('[data-filter] b')].map((b) => b.innerText.trim()).join(), dialog: !!document.querySelector('[data-delete-signup]') }))
    check(`${tag}: מחיקת האחרון בסינון: מצב ריק תקין, והמונים מעודכנים`, empty.kind === 'status' && empty.words.includes('אין נרשמים בסטטוס הזה') && empty.all === '6' && empty.chips === '6,6,0,0,0' && !empty.dialog && s.rows('community_waitlist').length === 6, empty)
    check(`${tag}: window.confirm לא נקרא אף פעם, ואין שגיאות בדף`, (await page.evaluate(() => window.__confirm)) === 0 && page.errors.length === 0, page.errors)
    check(`${tag}: שום דבר לא נכתב ללידים של המשרד או לחברי הקהילה`, s.rows('leads').length === 0 && s.rows('members').length === 2)
    await page.browserContext().close()
  }

const chosen = Object.keys(parts).filter((x) => want.includes(x))
await new Promise((ok, no) => door.once('error', no).listen(8787, 'localhost', ok))
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
// the dev server may still be cold after a build: one page is opened before anything is measured
const first = await browser.newPage()
await first.goto(green + '/kehila/early', { waitUntil: 'domcontentloaded', timeout: 60000 })
await first.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 90000 })
await first.close()
// five lanes: every part has a browser context and a server of its own, so they do not touch each other
const lanes = [['server'], ['390-day'], ['390-night'], ['1440-day'], ['1440-night']]
await Promise.all(
  lanes.map(async (lane) => {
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
door.close()
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
