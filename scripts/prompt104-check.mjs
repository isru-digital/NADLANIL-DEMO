// פרומפט 104: הזמנת קולגות בהרשמה המוקדמת (/kehila/early). הפניות, ספירה, פופ-אפ "הזמנת חבר", מיילים והסרה מעדכונים.
// מה נבדק:
//  server: המיגרציה על טבלה ישנה, הרשמה שמייצרת קוד אישי וקישור הסרה, מייל הוולקאם (RTL, כרטיס סרטון, בלי svg, escape,
//          המותג "מתווכים לעסקאות", וכל הקישורים על nadlanup.co.il), 3 פרטי החובה של חבר, חבר 1 דרך ?ref=, חבר 2 לפי
//          טלפון מהפופ-אפ, חבר 3 דרך ?ref= -> 3, עדיפות ומייל הסמל. שיוך לפי מייל של חבר. הרשמה עצמית, כפילות,
//          פרטיות של GET /api/early-signup/referral/:code, הסרה מעדכונים שעוצרת מיילים, והפרדה מהלידים של המשרד.
//  mail: תצוגה של מייל הוולקאם ומייל 3 החברים ב-390 וב-1440, בלי גלילה הצידה.
//  admin: רשימת ההמתנה במסך הניהול מציגה 2/3, "עדיפות חודש 1", ואת רשימת החברים של כל נרשם (הוזמן / הצטרף).
//  390-day, 390-night, 1440-day: מסך התודה, הפופ-אפ עם 3 שדות החובה (נכנס במסך בלי חיתוך), וואטסאפ שנפתח בתוך
//          הלחיצה לפני השמירה (keepalive), העתקת קישור. בכל הטקסטים החדשים אין "קולגה" או "קולגות".
// השרת הוא הקוד האמיתי מעל מסד בזיכרון. שום מייל לא נשלח החוצה ושום בקשה לא יוצאת לשרת החי או ל-D1.
// הרצה: node --no-warnings scripts/prompt104-check.mjs [תיקייה]   PART=server,mail,admin,390-day,390-night,1440-day
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-104'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'server,mail,admin,390-day,390-night,1440-day').split(',')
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
      batch: async (list) => Promise.all(list.map((x) => x.run())),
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
    if (o.who === 'staff') localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: 's104', member: null, staff: { name: 'איציק', email: 'itzik@test.local', approver: true } }))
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
const { earlySignup, earlySignupsAdmin } = await import('../server/src/waitlist.js')
const { message } = await import('../server/src/mail.js')
const { REFERRAL_BADGE_LABEL, WELCOME_VIDEO_URL, WELCOME_VIDEO_THUMB } = await import('../server/src/referralMail.js')

const SITE = 'https://nadlanup.co.il'
const A1 = { full_name: 'אורית שמש', license_no: '2718281', phone: '052-555-0199', email: 'orit104@test.local' }
const friend = (i) => ({ full_name: ['יואב כהן', 'מיכל לוי', 'עדי פרץ', 'נועם דיין', 'שי אלון', 'רוני גל'][i], license_no: String(31000 + i), phone: `054-700-00${10 + i}`, email: `friend${i}@test.local` })
const mobile = (p) => p.replace(/\D/g, '')
/** one sign-up, straight at the server */
async function join(s, person, more = {}) {
  await s.call('/api/test/rate', { method: 'DELETE' })
  return s.call('/api/early-signup', { method: 'POST', body: { ...person, cities: ['חיפה'], consent_privacy: true, ...more } })
}
const row = (s, email) => s.rows('community_waitlist').find((r) => r.email === email)
const box = (s, email) => s.rows('outbox').filter((m) => m.to_email === email)
const info = (s, code) => s.call(`/api/early-signup/referral/${code}`)
const BAD = /[\u2013\u2014]|סוכן|קולג/
/** an address that is not the live site has no place in an e-mail */
const OFF_SITE = /localhost|127\.0\.0\.1|NADLANIL-DEMO|\/green\//
const inviteOf = (s, code, f, more = {}) => s.call('/api/early-signup/invite', { method: 'POST', body: { code, friend_name: f.full_name, friend_phone: f.phone, friend_email: f.email, ...more } })

// ================================================================ 1. the server
parts.server = async () => {
  // --- the migration, over the table as it is on the live database today
  const old = new DatabaseSync(':memory:')
  old.exec(readFileSync('server/migrations/0004-community-waitlist.sql', 'utf8'))
  for (const i of [1, 2, 3]) old.prepare('INSERT INTO community_waitlist (id, full_name, license_no, phone, email, created_at) VALUES (?,?,?,?,?,?)').run(`000000000000000${i}`, `ישן ${i}`, `100${i}`, `050000000${i}`, `old${i}@test.local`, i)
  const sql = readFileSync('server/migrations/0009_waitlist_referrals.sql', 'utf8')
  old.exec(sql)
  const moved = old.prepare('SELECT * FROM community_waitlist ORDER BY id').all()
  check('מיגרציה: שורות קיימות מקבלות קוד אישי וקישור הסרה, שונים לכל שורה', moved.length === 3 && moved.every((r) => /^[a-f0-9]{10}$/.test(r.referral_code) && /^[a-f0-9]{32}$/.test(r.unsubscribe_token)) && new Set(moved.map((r) => r.referral_code)).size === 3 && new Set(moved.map((r) => r.unsubscribe_token)).size === 3, moved)
  check('מיגרציה: שום נתון קיים לא השתנה, והעמודות החדשות מתחילות ב-0', moved.every((r, i) => r.full_name === `ישן ${i + 1}` && r.email === `old${i + 1}@test.local` && r.referral_count === 0 && r.priority_launch_month === 0 && r.marketing_opt_out === 0 && r.referred_by_code === null))
  check('מיגרציה: אין UNIQUE בתוך ADD COLUMN, ויש שני אינדקסים ייחודיים נפרדים', !/ADD COLUMN[^;]*UNIQUE/i.test(sql.replace(/--.*$/gm, '')) && /CREATE UNIQUE INDEX IF NOT EXISTS \w+ ON community_waitlist \(referral_code\) WHERE referral_code IS NOT NULL/.test(sql) && /CREATE UNIQUE INDEX IF NOT EXISTS \w+ ON community_waitlist \(unsubscribe_token\) WHERE unsubscribe_token IS NOT NULL/.test(sql))
  let twice = ''
  try {
    old.prepare('UPDATE community_waitlist SET referral_code = ? WHERE id = ?').run(moved[0].referral_code, moved[1].id)
  } catch (e) {
    twice = String(e.message)
  }
  check('מיגרציה: אותו קוד לשני נרשמים נדחה', /UNIQUE/i.test(twice), twice)
  const fresh = new DatabaseSync(':memory:')
  fresh.exec(readFileSync('server/schema.sql', 'utf8'))
  const cols = (db, t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name).sort().join()
  check('מיגרציה: מביאה בדיוק לעמודות ולטבלה של schema.sql', [...cols(old, 'community_waitlist').split(','), 'member_id', 'onboarded_at'].sort().join() === cols(fresh, 'community_waitlist') && cols(old, 'community_waitlist_invites') === cols(fresh, 'community_waitlist_invites') && ['friend_name', 'friend_phone_normalized', 'friend_email_normalized'].every((c) => cols(old, 'community_waitlist_invites').split(',').includes(c)) && /CREATE INDEX IF NOT EXISTS \w+ ON community_waitlist_invites \(friend_email_normalized/.test(sql), [cols(old, 'community_waitlist'), cols(fresh, 'community_waitlist')])
  check('מיגרציה: לא נוגעת בלידים של המשרד ולא בחברי הקהילה', !/\bleads\b|\bmembers\b/.test(sql.replace(/--.*$/gm, '')))

  // --- a sign-up
  const s = makeServer()
  const members = s.rows('members').length
  const evil = { ...A1, full_name: 'אורית<script>alert(1)</script> "שמש"' }
  const first = await join(s, evil)
  const a = row(s, A1.email)
  check('הרשמה: נוצרים referral_code ו-unsubscribe_token', first.status === 200 && /^[a-f0-9]{10}$/.test(a.referral_code) && /^[a-f0-9]{32}$/.test(a.unsubscribe_token) && a.referral_count === 0 && a.priority_launch_month === 0 && a.referred_by_code === null, a)
  check('הרשמה: התשובה מחזירה רק שם פרטי, ספירה, זכאות וקישור אישי', Object.keys(first.data.referral).sort().join() === 'first_name,link,priority_launch_month,referral_count' && first.data.referral.link === `${SITE}/kehila/early?ref=${a.referral_code}` && !first.text.includes(a.unsubscribe_token), first.data)
  const welcome = box(s, A1.email)
  const w = welcome[0]?.html ?? ''
  check('מייל וולקאם: נשמר מייל אחד למתווך שנרשם, ולא נשלח דבר החוצה', welcome.length === 1 && s.rows('mail_log').at(-1).status === 'test' && s.rows('mail_log').at(-1).kind === 'early_welcome', s.rows('mail_log'))
  check('מייל וולקאם: עברית RTL, טבלאות ו-inline CSS', /<html lang="he" dir="rtl">/.test(w) && /<table role="presentation"/.test(w) && !/<style/i.test(w) && !/class="/.test(w))
  check('מייל וולקאם: כרטיס סרטון עם תמונה וכפתור Play שמוביל לסרטון', /data-video-card/.test(w) && w.includes(`href="${WELCOME_VIDEO_URL}?ref=`) && w.includes(`src="${WELCOME_VIDEO_THUMB}"`) && /\.gif$/.test(WELCOME_VIDEO_THUMB) && /<img\b[^>]*alt="צפייה בסרטון הקהילה"/.test(w))
  check('מייל וולקאם: כפתור "הזמנת חבר בוואטסאפ" פותח https://api.whatsapp.com/send?text=... עם הקישור האישי, והקישור האישי מופיע במייל', /<a href="https:\/\/api\.whatsapp\.com\/send\?text=[^"]+" target="_blank" rel="noopener noreferrer"[^>]*>הזמנת חבר בוואטסאפ<\/a>/.test(w) && decodeURIComponent(w.match(/href="https:\/\/api\.whatsapp\.com\/send\?text=([^"]+)"/)?.[1] ?? '').endsWith(`\n${SITE}/kehila/early?ref=${a.referral_code}`) && !w.includes('early?invite=') && w.includes(`${SITE}/kehila/early?ref=${a.referral_code}`))
  check('מייל וולקאם: קישור "להסרה מעדכונים" עם הטוקן', w.includes(`href="${LIVE}/api/early-signup/unsubscribe?token=${a.unsubscribe_token}"`) && w.includes('להסרה מעדכונים'))
  check('מייל וולקאם: הסבר על הטבת 3 החברים, עם שם הסמל', w.includes(REFERRAL_BADGE_LABEL) && /עדיפות חשיפה לנכסים שלך בקהילה/.test(w) && /מזמינים 3 חברים/.test(w) && w.includes('למי שרוצים') && !/שבחרת|שתבחר/.test(w))
  check('מייל וולקאם: מה שהמשתמש הקליד עובר escape, ואין <svg>', !/<script/i.test(w) && w.includes('אורית&lt;script&gt;') && !/<svg/i.test(w), w.slice(0, 200))
  check('מייל וולקאם: בראש המייל המותג "מתווכים לעסקאות", מבית NadlanUP', /<img src="https:\/\/nadlanup\.co\.il\/brand\/mitavchim-day-trim\.png" alt="מתווכים לעסקאות, מבית NadlanUP"/.test(w) && !/alt="NadlanUP"/.test(w))
  const hrefs = [...w.matchAll(/(?:href|src|background)="([^"]+)"/g)].map((m) => m[1])
  check('מייל וולקאם: כפתור הוואטסאפ על https://api.whatsapp.com/send?text=, וכל שאר הקישורים, הכפתורים והתמונות על https://nadlanup.co.il, אף פעם לא localhost או /NADLANIL-DEMO/green/', hrefs.length >= 6 && hrefs.filter((u) => u.startsWith('https://api.whatsapp.com/send?text=')).length === 1 && hrefs.every((u) => u.startsWith('https://api.whatsapp.com/send?text=') || /^https:\/\/(api\.)?nadlanup\.co\.il\//.test(u)) && !OFF_SITE.test(w) && !OFF_SITE.test(decodeURIComponent(hrefs.find((u) => u.startsWith('https://api.whatsapp.com/')) ?? '')) && !OFF_SITE.test(welcome[0].subject), hrefs)
  check('מייל וולקאם: מקף רגיל בלבד, "מתווך" ולא "סוכן", "חברים" ולא "קולגות"', !BAD.test(w.replace(/<[^>]+>/g, ' ')) && !BAD.test(welcome[0].subject))
  const mime = message({ from: 'a@b.co', fromName: 'NadlanUP', to: 'x@y.co', subject: 'x', html: '<p>x</p>', text: 'x', headers: [['List-Unsubscribe', '<https://api.nadlanup.co.il/u?token=1>'], ['List-Unsubscribe-Post', 'List-Unsubscribe=One-Click']] })
  check('מיילים: נשלחים עם הכותרות List-Unsubscribe ו-List-Unsubscribe-Post', /\r\nList-Unsubscribe: <https:\/\/api\.nadlanup\.co\.il\/u\?token=1>\r\n/.test(mime) && /\r\nList-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n/.test(mime))

  // --- three colleagues
  const f = [0, 1, 2, 3, 4, 5].map(friend)
  const r1 = await join(s, f[0], { ref: a.referral_code })
  check('חבר 1 דרך ?ref=: נספר למזמין, ונרשם מי הביא אותו', r1.status === 200 && row(s, A1.email).referral_count === 1 && row(s, f[0].email).referred_by_code === a.referral_code && row(s, A1.email).priority_launch_month === 0)
  const m1 = box(s, A1.email).at(-1)
  check('חבר 1: המזמין מקבל מייל התקדמות "נשארו לך עוד 2"', box(s, A1.email).length === 2 && /חבר הצטרף דרכך!/.test(m1.html) && !BAD.test(m1.html.replace(/<[^>]+>/g, ' ')) && !OFF_SITE.test(m1.html) && /נשארו לך עוד 2/.test(m1.subject) && m1.html.includes('data-steps="1"') && m1.html.includes('להסרה מעדכונים') && !/<svg/i.test(m1.html), m1.subject)
  check('חבר 1: במייל למזמין אין שום פרט של החבר', ![f[0].full_name, f[0].email, mobile(f[0].phone), f[0].license_no, 'יואב'].some((x) => m1.html.includes(x)))

  await s.call('/api/test/rate', { method: 'DELETE' })
  const inv = await inviteOf(s, a.referral_code, { full_name: '  מיכל   לוי ', phone: '+972 54 700 0011', email: ' Michal.Other@Test.Local ' })
  const invites = () => s.rows('community_waitlist_invites')
  check('הזמנה: שם, טלפון ומייל של החבר נשמרים מנורמלים, והתשובה אומרת רק "נשמר"', inv.status === 200 && JSON.stringify(inv.data) === '{"ok":true}' && invites().length === 1 && invites()[0].friend_name === 'מיכל לוי' && invites()[0].friend_phone_normalized === '0547000011' && invites()[0].friend_email_normalized === 'michal.other@test.local' && invites()[0].inviter_waitlist_id === a.id && invites()[0].inviter_code === a.referral_code && invites()[0].converted_waitlist_id === null, [inv.data, invites()])
  await inviteOf(s, a.referral_code, { full_name: 'מיכל לוי', phone: '054-700-0011', email: 'michal.second@test.local' })
  check('הזמנה: אותו חבר שוב עם אותו טלפון לא יוצר הזמנה שנייה', invites().length === 1 && invites()[0].friend_email_normalized === 'michal.second@test.local')
  await inviteOf(s, a.referral_code, { full_name: 'מיכל לוי', phone: '054-700-0012', email: 'michal.second@test.local' })
  check('הזמנה: אותו חבר שוב עם אותו מייל לא יוצר הזמנה שנייה', invites().length === 1 && invites()[0].friend_phone_normalized === '0547000012')
  await inviteOf(s, a.referral_code, { full_name: 'מיכל לוי', phone: '054-700-0011', email: 'michal.second@test.local' })
  await inviteOf(s, a.referral_code, { full_name: 'מיכל לוי', phone: '054-700-0011', email: 'michal.other@test.local' })
  check('הזמנה: שום מייל ושום הודעה לא נשלחים לחבר מהשרת', s.rows('outbox').length === 3 && !s.rows('outbox').some((m) => /michal|friend1/.test(m.to_email)) && s.rows('mail_log').length === 3)
  const need = async (more) => inviteOf(s, a.referral_code, { full_name: 'גיל רון', phone: '054-700-0077', email: 'gil@test.local' }, more)
  const noName = await need({ friend_name: ' ' })
  const noPhone = await need({ friend_phone: '' })
  const badPhone = await need({ friend_phone: '03-1234567' })
  const noMail = await need({ friend_email: '' })
  const badMail = await need({ friend_email: 'gil@test' })
  const all = await inviteOf(s, a.referral_code, { full_name: '', phone: '', email: '' })
  check('הזמנה: 3 שדות חובה. בלי שם, בלי טלפון נייד תקין או בלי מייל תקין, שום דבר לא נשמר', [noName, noPhone, badPhone, noMail, badMail, all].every((x) => x.status === 400) && noName.data.fields.friend_name && noPhone.data.fields.friend_phone && badPhone.data.fields.friend_phone && noMail.data.fields.friend_email && badMail.data.fields.friend_email && Object.keys(all.data.fields).sort().join() === 'friend_email,friend_name,friend_phone' && invites().length === 1, [noName.data, all.data])
  const selfInv = await need({ friend_phone: A1.phone })
  const selfMail = await need({ friend_email: A1.email.toUpperCase() })
  const noCode = await inviteOf(s, 'aaaaaaaaaa', friend(1))
  const foreign = await s.call('/api/early-signup/invite', { method: 'POST', origin: 'https://evil.example', body: { code: a.referral_code, friend_name: 'גיל', friend_phone: '054-700-0099', friend_email: 'gil@test.local' } })
  check('הזמנה: הטלפון או המייל של המזמין עצמו, קוד לא קיים ומקור זר נדחים', selfInv.status === 400 && selfMail.status === 400 && noCode.status === 404 && foreign.status === 403 && invites().length === 1, [selfInv.status, selfMail.status, noCode.status, foreign.status])

  const r2 = await join(s, f[1])
  check('חבר 2 בלי ?ref=, לפי הטלפון שהוזן בפופ-אפ (המייל שהוזן שונה): נספר, וההזמנה נסגרת', r2.status === 200 && row(s, A1.email).referral_count === 2 && row(s, f[1].email).referred_by_code === a.referral_code && invites()[0].converted_waitlist_id === row(s, f[1].email).id, [row(s, A1.email).referral_count, invites()])
  check('חבר 2: מייל התקדמות "נשאר לך עוד אחד"', /נשאר לך עוד אחד/.test(box(s, A1.email).at(-1).subject) && box(s, A1.email).at(-1).html.includes('data-steps="2"'), box(s, A1.email).at(-1).subject)
  check('אחרי 2: עדיין בלי עדיפות', row(s, A1.email).priority_launch_month === 0 && (await info(s, a.referral_code)).data.priority_launch_month === false)

  const r3 = await join(s, f[2], { ref: a.referral_code.toUpperCase() })
  const top = row(s, A1.email)
  check('חבר 3 דרך ?ref=: הספירה 3, ו-priority_launch_month = 1', r3.status === 200 && top.referral_count === 3 && top.priority_launch_month === 1, top)
  const win = box(s, A1.email).at(-1)
  check('3 חברים: מייל חגיגי עם הסמל ועם האישור המלא', box(s, A1.email).length === 4 && s.rows('mail_log').at(-1).kind === 'early_referral_goal' && win.html.includes('data-badge') && win.html.includes(REFERRAL_BADGE_LABEL) && win.html.includes('הגעת ל-3 חברים!') && win.html.includes('זכית בסמל המיוחד ובחודש ראשון של עדיפות חשיפה לנכסים שלך מרגע ההשקה') && !win.html.includes('עשית את זה') && win.html.includes('data-steps="3"'), win.subject)
  check('3 חברים: המייל RTL, בלי <svg>, עם קישור הסרה, ובלי מקף ארוך או "סוכן"', /dir="rtl"/.test(win.html) && !/<svg/i.test(win.html) && win.html.includes(`unsubscribe?token=${a.unsubscribe_token}`) && !OFF_SITE.test(win.html) && win.html.includes('mitavchim-day-trim.png') && !BAD.test(win.html.replace(/<[^>]+>/g, ' ')) && !/<script/i.test(win.html))
  await join(s, f[3], { ref: a.referral_code })
  check('חבר רביעי: נספר אצלנו, בלי מייל נוסף, והעדיפות נשארת', row(s, A1.email).referral_count === 4 && row(s, A1.email).priority_launch_month === 1 && box(s, A1.email).length === 4)

  // --- nobody counts twice, and nobody is their own colleague
  const before = JSON.stringify(s.rows('community_waitlist').map((r) => [r.id, r.referral_count, r.referral_code]))
  const again = await join(s, evil, { ref: a.referral_code })
  check('הרשמה חוזרת של אותו מתווך: 409, אותו קישור אישי, בלי שורה חדשה ובלי ספירה', again.status === 409 && again.data.code === 'already' && again.data.referral?.link.endsWith(`ref=${a.referral_code}`) && JSON.stringify(s.rows('community_waitlist').map((r) => [r.id, r.referral_count, r.referral_code])) === before, again.data)
  const friendAgain = await join(s, f[0], { ref: a.referral_code })
  const half = await join(s, { ...f[0], phone: '054-999-0000' }, { ref: a.referral_code })
  check('אותו חבר שוב: 409, לא נספר פעם שנייה', friendAgain.status === 409 && half.status === 409 && row(s, A1.email).referral_count === 4)
  check('מי שמקליד רק מייל של נרשם אחר לא מקבל את הקישור שלו', half.data.referral === undefined, half.data)
  const self = await join(s, { full_name: 'אורית שמש', license_no: A1.license_no, phone: '054-123-4567', email: 'orit-other@test.local' }, { ref: a.referral_code })
  check('הרשמה עצמית (אותו מספר רישיון) דרך הקישור של עצמו: לא נספרת', self.status === 200 && row(s, A1.email).referral_count === 4 && row(s, 'orit-other@test.local').referred_by_code === null)
  await inviteOf(s, a.referral_code, { full_name: 'אורית', phone: '054-321-7654', email: 'orit-third@test.local' })
  const selfByPhone = await join(s, { full_name: 'אורית שמש', license_no: A1.license_no, phone: '054-321-7654', email: 'orit-third@test.local' })
  check('הרשמה עצמית (אותו רישיון) עם טלפון ומייל שהוזנו בפופ-אפ: לא נספרת', selfByPhone.status === 200 && row(s, A1.email).referral_count === 4 && row(s, 'orit-third@test.local').referred_by_code === null)
  const stray = await join(s, f[4], { ref: 'zzzzzzzzzz' })
  check('קוד שלא קיים בכתובת: ההרשמה נשמרת, ואף אחד לא מקבל ספירה', stray.status === 200 && row(s, f[4].email).referred_by_code === null)

  // --- a friend who is known only by the e-mail address that was written down
  const e = makeServer()
  await join(e, A1)
  const ea = row(e, A1.email)
  await inviteOf(e, ea.referral_code, { full_name: 'יואב כהן', phone: '054-999-8877', email: ' Friend0@Test.Local ' })
  const byMail = await join(e, f[0])
  const kept = e.rows('community_waitlist_invites')[0]
  check('שיוך לפי מייל: חבר שנרשם בלי ?ref= ובטלפון אחר, עם המייל שהוזן בפופ-אפ, נספר למזמין', byMail.status === 200 && row(e, A1.email).referral_count === 1 && row(e, f[0].email).referred_by_code === ea.referral_code && kept.converted_waitlist_id === row(e, f[0].email).id && box(e, A1.email).length === 2, [row(e, A1.email).referral_count, kept])
  await inviteOf(e, ea.referral_code, { full_name: 'יואב כהן', phone: f[0].phone, email: f[0].email })
  await join(e, f[0])
  check('שיוך לפי מייל: אותו חבר לא נספר פעם שנייה', row(e, A1.email).referral_count === 1 && e.rows('community_waitlist').length === 2)
  await inviteOf(e, ea.referral_code, { full_name: 'אורית', phone: '054-222-3344', email: 'orit-mail@test.local' })
  await join(e, { full_name: 'אורית שמש', license_no: A1.license_no, phone: '054-555-6677', email: 'orit-mail@test.local' })
  check('שיוך לפי מייל: הרשמה עצמית (אותו רישיון) לא נספרת', row(e, A1.email).referral_count === 1 && row(e, 'orit-mail@test.local').referred_by_code === null)
  check('שיוך לפי מייל: לחבר לא נשלח שום מייל לפני שנרשם בעצמו', box(e, f[0].email).length === 1 && box(e, 'orit-mail@test.local').length === 1 && e.rows('outbox').every((m) => [A1.email, f[0].email, 'orit-mail@test.local'].includes(m.to_email)))

  // --- what anybody may read of a broker
  const pub = await info(s, a.referral_code)
  check('GET referral/:code: רק שם פרטי, ספירה עד 3, זכאות וקישור', pub.status === 200 && Object.keys(pub.data).sort().join() === 'first_name,link,priority_launch_month,referral_count' && pub.data.referral_count === 3 && pub.data.priority_launch_month === true, pub.data)
  check('GET referral/:code: בלי מייל, טלפון, רישיון, שם משפחה, טוקן הסרה או פרטי החברים', ![A1.email, mobile(A1.phone), A1.license_no, 'שמש', a.unsubscribe_token, a.id, 'michal', 'מיכל', '0547000011', 'friends', ...f.flatMap((x) => [x.email, mobile(x.phone), x.full_name])].some((x) => pub.text.includes(x)), pub.text)
  check('GET referral/:code: קוד לא קיים או לא תקין מחזיר 404 בלי פרטים', (await info(s, 'aaaaaaaaaa')).status === 404 && (await info(s, "x' OR 1=1")).status === 404)

  // --- "להסרה מעדכונים"
  const B1 = { full_name: 'דנה כהן', license_no: '55001', phone: '053-222-1100', email: 'dana104@test.local' }
  await join(s, B1)
  const bRow = row(s, B1.email)
  const off = await s.raw(`/api/early-signup/unsubscribe?token=${bRow.unsubscribe_token}`, { origin: null })
  const offPage = await off.text()
  check('הסרה: לחיצה אחת מעדכנת marketing_opt_out = 1 ומציגה דף אישור בעברית RTL', off.status === 200 && /text\/html/.test(off.headers.get('content-type')) && /<html lang="he" dir="rtl">/.test(offPage) && offPage.includes('הוסרת מהעדכונים') && row(s, B1.email).marketing_opt_out === 1 && row(s, A1.email).marketing_opt_out === 0 && !BAD.test(offPage))
  const mailsB = box(s, B1.email).length
  await join(s, f[5], { ref: bRow.referral_code })
  check('הסרה: חבר שמצטרף אחריה נספר, אבל מייל התקדמות כבר לא נשלח', row(s, B1.email).referral_count === 1 && box(s, B1.email).length === mailsB && box(s, f[5].email).length === 1)
  const wrong = await s.raw('/api/early-signup/unsubscribe?token=' + 'a'.repeat(32), { origin: null })
  check('הסרה: טוקן שלא קיים מציג דף "הקישור לא תקין" ולא משנה כלום', wrong.status === 404 && (await wrong.text()).includes('הקישור לא תקין') && s.rows('community_waitlist').filter((r) => r.marketing_opt_out).length === 1)
  const post = await s.raw(`/api/early-signup/unsubscribe?token=${a.unsubscribe_token}`, { method: 'POST', origin: null })
  check('הסרה: גם כפתור ההסרה של תוכנת המייל (POST בלחיצה אחת) עובד', post.status === 200 && row(s, A1.email).marketing_opt_out === 1)

  // --- the rest of the house
  check('הפרדה: שום דבר לא נכתב ללידים של המשרד או לחברי הקהילה', s.rows('leads').length === 0 && s.rows('members').length === members)
  const list = await (await earlySignupsAdmin(s.env, new Request('http://x/api/admin/early-signups'), '/api/admin/early-signups', { name: 'איציק' })).json()
  const mineRow = list.signups.find((x) => x.email === A1.email)
  const fr = mineRow.friends
  check('ניהול: לכל נרשם רשימת החברים שלו, עם סטטוס "הצטרף" או "הוזמן"', fr.filter((x) => x.status === 'joined').map((x) => x.name).sort().join() === [f[0], f[1], f[2], f[3]].map((x) => x.full_name).sort().join() && fr.filter((x) => x.status === 'invited').length === 1 && fr.find((x) => x.status === 'invited').name === 'אורית' && list.signups.find((x) => x.email === f[0].email).friends.length === 0, fr)
  check('ניהול: הרשימה מחזירה ספירה ועדיפות לכל נרשם, בלי טוקן ההסרה', mineRow.referral_count === 4 && mineRow.priority_launch_month === true && list.signups.every((x) => !('unsubscribe_token' in x) && typeof x.referral_count === 'number'), mineRow)
  // an e-mail that cannot go out never fails a sign-up
  let n = 0
  const broken = await earlySignup(s.env, new Request('http://x/api/early-signup', { method: 'POST', body: JSON.stringify({ full_name: 'בלי מייל', license_no: '77001', phone: '058-111-2233', email: 'nomail@test.local', cities: ['חיפה'], consent_privacy: true }) }), { allowed: async () => true, lookupLicense: async () => ({ status: 'verified' }), newId: () => `fffffffffffffff${n++}`, sendMail: async () => Promise.reject(new Error('no mail today')) })
  const bare = await earlySignup(s.env, new Request('http://x/api/early-signup', { method: 'POST', body: JSON.stringify({ full_name: 'בלי כלום', license_no: '77002', phone: '058-111-2244', email: 'nokey@test.local', cities: ['חיפה'], consent_privacy: true }) }), { allowed: async () => true, lookupLicense: async () => ({ status: 'verified' }), newId: () => `eeeeeeeeeeeeeee${n++}` })
  check('מייל שנכשל, או סביבה בלי שליחת מיילים: ההרשמה מצליחה בכל מקרה', broken.status === 200 && bare.status === 200 && !!row(s, 'nomail@test.local') && !!row(s, 'nokey@test.local'))
  // too many invitations from one place
  await s.call('/api/test/rate', { method: 'DELETE' })
  let last = 0
  for (let i = 0; i < 31; i++) last = (await s.call('/api/early-signup/invite', { method: 'POST', body: { code: bRow.referral_code, friend_name: `חבר ${i}`, friend_phone: `054-800-00${String(i).padStart(2, '0')}`, friend_email: `many${i}@test.local` } })).status
  check('הזמנות: יותר מ-30 בשעה מאותו מקום נחסמות (429)', last === 429 && s.rows('community_waitlist_invites').filter((x) => x.inviter_waitlist_id === bRow.id).length === 30, last)
}

// ================================================================ 2. the two e-mails, as a mail program draws them
async function crowd(s, n = 3) {
  await join(s, A1)
  const a = row(s, A1.email)
  for (let i = 0; i < n; i++) await join(s, friend(i), { ref: a.referral_code })
  return row(s, A1.email)
}
parts.mail = async () => {
  const s = makeServer()
  await crowd(s)
  const mails = box(s, A1.email)
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  for (const [tag, vp, dark] of [['390-day', PHONE, false], ['390-night', PHONE, true], ['1440-day', DESK, false]]) {
    await page.setViewport(vp)
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }])
    for (const [name, m] of [['welcome', mails[0]], ['win', mails.at(-1)]]) {
      await page.setContent(m.html, { waitUntil: 'load', timeout: 30000 }).catch(() => {})
      await wait(700)
      const d = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, dir: document.documentElement.dir, svg: document.querySelectorAll('svg').length, small: [...document.querySelectorAll('a')].filter((x) => x.innerText.trim() && x.getBoundingClientRect().height < 16).length, text: document.body.innerText }))
      check(`מייל ${name}, ${tag}: RTL, בלי גלילה הצידה ובלי svg`, d.dir === 'rtl' && d.wide <= 0 && d.svg === 0, d)
      const brand = await page.$eval('img[alt^="מתווכים לעסקאות"]', (e) => ({ w: e.naturalWidth, shown: e.getBoundingClientRect().width, first: e === document.querySelector('img') }))
      check(`מייל ${name}, ${tag}: בראש המייל הסמל של "מתווכים לעסקאות", בלי localhost ובלי "קולגות"`, brand.w > 0 && brand.shown > 150 && brand.first && !OFF_SITE.test(d.text) && !BAD.test(d.text), [brand, d.text.match(OFF_SITE)])
      if (name === 'welcome') check(`מייל welcome, ${tag}: כרטיס הסרטון, ההטבה, הכפתור והקישור האישי נראים`, (await page.$eval('[data-video-card] img[alt="צפייה בסרטון הקהילה"]', (e) => e.getBoundingClientRect().width)) >= 200 && ['לצפייה בסרטון הקהילה', 'מזמינים 3 חברים', 'הזמנת חבר בוואטסאפ', 'הקישור האישי שלך', 'https://nadlanup.co.il/kehila/early?ref=', 'להסרה מעדכונים', '0 מתוך 3'].every((x) => d.text.includes(x)), d.text)
      else {
        const lines = await page.evaluate(() => {
          const el = [...document.querySelectorAll('div, td')].filter((x) => x.innerText?.trim() === 'הגעת ל-3 חברים!').at(-1)
          const range = document.createRange()
          range.selectNodeContents(el)
          return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size
        })
        check(`מייל win, ${tag}: הכותרת "הגעת ל-3 חברים!" בשורה אחת`, lines === 1, lines)
      }
      if (name === 'win') check(`מייל win, ${tag}: הסמל והאישור נראים`, (await page.$eval('[data-badge]', (e) => e.innerText)).includes(REFERRAL_BADGE_LABEL) && ['הגעת ל-3 חברים!', '3 מתוך 3', 'להסרה מעדכונים'].every((x) => d.text.includes(x)), d.text)
      await page.screenshot({ path: `${out}/mail-${name}-${tag}.png`, fullPage: true })
    }
  }
  await ctx.close()
}

// ================================================================ 3. the staff's list
parts.admin = async () => {
  const s = makeServer()
  await crowd(s, 3)
  const B1 = { full_name: 'דנה כהן', license_no: '55001', phone: '053-222-1100', email: 'dana104@test.local' }
  await join(s, B1)
  await join(s, friend(4), { ref: row(s, B1.email).referral_code })
  await join(s, friend(5), { ref: row(s, B1.email).referral_code })
  await inviteOf(s, row(s, A1.email).referral_code, { full_name: 'גיל רון', phone: '054-700-0077', email: 'gil@test.local' })
  // the staff's session of this check: the list is the server's own code, the rest of the screen gets empty lists
  const real = s.fetch
  s.fetch = async (request) => {
    const u = new URL(request.url)
    const cors = { 'access-control-allow-origin': request.headers.get('origin') ?? '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' }
    const give = async (res) => new Response(await res.text(), { status: res.status, headers: { 'content-type': 'application/json', ...cors } })
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.headers.get('authorization') !== 'Bearer s104') return real(request)
    if (u.pathname === '/api/me') return give(Response.json({ ok: true, member: null, staff: { name: 'איציק', email: 'itzik@test.local', approver: true } }))
    if (u.pathname.startsWith('/api/admin/early-signups')) return give(await earlySignupsAdmin(s.env, request, u.pathname, { name: 'איציק' }))
    if (u.pathname === '/api/admin/leads') return give(Response.json({ leads: [] }))
    if (u.pathname === '/api/admin/members') return give(Response.json({ members: [], mail: [], mailReady: true }))
    if (u.pathname === '/api/admin/staff') return give(Response.json({ staff: [] }))
    return give(Response.json({ error: 'לא נמצא.' }, { status: 404 }))
  }
  for (const [tag, vp, mode] of [['1440-day', DESK, 'day'], ['390-night', PHONE, 'night']]) {
    const page = await device(s, { who: 'staff', vp, mode })
    await page.go('/kehila/admin#early', 1200)
    await page.waitForSelector('[data-signup]', { timeout: 15000 })
    const cards = await page.$$eval('[data-signup]', (els) => els.map((e) => ({ name: e.querySelector('[data-name]').innerText, n: e.querySelector('[data-referrals]')?.dataset.referrals, words: e.querySelector('[data-referrals]')?.innerText.replace(/\s+/g, ' ').trim(), prio: e.querySelector('[data-priority]')?.innerText.trim() ?? '' })))
    const of = (name) => cards.find((c) => c.name === name)
    check(`ניהול ${tag}: מי שהביא 3 מוצג 3/3 עם התגית "עדיפות חודש 1"`, of(A1.full_name)?.words.includes('3/3') && of(A1.full_name).prio === 'עדיפות חודש 1', of(A1.full_name))
    check(`ניהול ${tag}: מי שהביא 2 מוצג 2/3 בלי תגית, ומי שלא הביא 0/3`, of('דנה כהן')?.words.includes('2/3') && of('דנה כהן').prio === '' && of('יואב כהן')?.words.includes('0/3') && of('יואב כהן').prio === '', [of('דנה כהן'), of('יואב כהן')])
    const lists = await page.$$eval('[data-signup]', (els) => els.map((e) => ({ name: e.querySelector('[data-name]').innerText, friends: [...e.querySelectorAll('[data-friends] li')].map((li) => [li.querySelector('bdi').innerText.trim(), li.dataset.friend, li.querySelector('.es-fstat').innerText.trim()].join('|')) })))
    const fl = (name) => lists.find((c) => c.name === name)?.friends ?? []
    check(`ניהול ${tag}: על הנרשם רשימת החברים שהזמין, לכל אחד "הצטרף" או "הוזמן"`, fl(A1.full_name).length === 4 && fl(A1.full_name).filter((x) => x.endsWith('|joined|הצטרף')).length === 3 && fl(A1.full_name).includes('גיל רון|invited|הוזמן') && fl('דנה כהן').length === 2 && fl('יואב כהן').length === 0, lists)
    check(`ניהול ${tag}: בלי גלילה הצידה, בלי מקף ארוך, בלי "סוכן" ובלי "קולגות"`, (await page.sideways()) <= 0 && !BAD.test(cards.map((c) => c.words).join(' ')) && !BAD.test(await page.words('.es-list, [data-signup]').catch(() => '')))
    await page.tap('.an-tabs [data-view="leads"]')
    await wait(700)
    check(`ניהול ${tag}: בלשונית הלידים של המשרד אין אף נרשם של הרשמה מוקדמת`, !(await page.words()).includes(A1.full_name) && !(await page.words()).includes('עדיפות חודש 1'))
    await page.tap('.an-tabs [data-view="early"]')
    await wait(600)
    await page.$eval(`[data-priority]`, (e) => e.closest('[data-signup]').scrollIntoView({ block: 'center' }))
    await wait(300)
    await shot(page, `admin-${tag}`)
    check(`ניהול ${tag}: אין שגיאות בדף`, page.errors.length === 0, page.errors)
    await page.browserContext().close()
  }
}

// ================================================================ 4. the page: the thank-you card and "הזמנת חבר"
async function signUp(page, person) {
  const fill = async (sel, v) => {
    await page.waitForSelector(sel, { timeout: 10000 })
    await page.$eval(sel, (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, v)
    await wait(80)
  }
  for (const k of ['full_name', 'license_no', 'phone', 'email']) await fill(`[data-f="${k}"]`, person[k])
  await page.tap('[data-f="cities"]')
  await wait(200)
  await fill('[data-f="cities"]', 'חיפ')
  await wait(200)
  await page.tap('[data-city-list] [data-city="חיפה"]')
  await wait(200)
  await page.tap('[data-f="consent"]')
  await page.tap('[data-act="send"]')
  await page.waitForSelector('.ke-done', { timeout: 10000 })
  await wait(500)
}
/** WhatsApp and the request to the server are written down in the order they happen; nothing leaves the page */
const spy = (page) =>
  page.evaluateOnNewDocument(() => {
    window.__seq = []
    window.open = (u, target) => (window.__seq.push(['open', String(u), target]), null)
    const real = window.fetch.bind(window)
    window.fetch = (u, o) => (String(u).includes('/api/early-signup/invite') && window.__seq.push(['fetch', o?.keepalive === true, o?.body]), real(u, o))
    try {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => void (window.__copied = t) } })
    } catch {}
  })
for (const [tag, vp, mode] of [['390-day', PHONE, 'day'], ['390-night', PHONE, 'night'], ['1440-day', DESK, 'day']])
  parts[tag] = async () => {
    const s = makeServer()
    const page = await device(s, { who: 'buyer', vp, mode })
    await spy(page)
    await page.go('/kehila/early', 500)
    await signUp(page, A1)
    const a = row(s, A1.email)
    const link = `https://nadlanup.co.il/kehila/early?ref=${a.referral_code}`
    const done = await page.evaluate(() => {
      const q = (x) => document.querySelector(x)
      return { state: q('.ke-done')?.dataset.state, words: q('.ke-done')?.innerText, btn: q('[data-act="invite-friend"]')?.getBoundingClientRect().height, label: q('[data-act="invite-friend"]')?.innerText.trim(), count: q('[data-count]')?.dataset.count, share: !!q('[data-act="share-wa"]'), wa: document.querySelectorAll('.ke-done a[href*="whatsapp"]').length }
    })
    check(`${tag}: אחרי הרשמה, מסך תודה עם כפתור בולט "הזמנת חבר" וספירה 0/3`, done.state === 'new' && done.label === 'הזמנת חבר' && done.btn >= 44 && done.count === '0' && done.words.includes('0/3') && done.words.includes(REFERRAL_BADGE_LABEL) && done.words.includes('מזמינים 3 חברים'), done)
    check(`${tag}: בלי הלינק "או שיתוף מהיר בוואטסאפ": כל הזמנה עוברת דרך הפופ-אפ`, !done.share && done.wa === 0 && !done.words.includes('שיתוף מהיר'), done)
    check(`${tag}: מייל הוולקאם נוצר למי שנרשם מהדף`, box(s, A1.email).length === 1)
    check(`${tag}: מסך התודה בלי גלילה הצידה, בלי מקף ארוך, בלי "סוכן" ובלי "קולגות"`, (await page.sideways()) <= 0 && !BAD.test(done.words))
    await page.$eval('.ke-done', (e) => e.scrollIntoView({ block: 'center' }))
    await wait(300)
    await shot(page, `thanks-${tag}`)

    // --- the window
    await page.tap('[data-act="invite-friend"]')
    await page.waitForSelector('[data-invite-friend] [role="dialog"]', { visible: true })
    await wait(500)
    const w = await page.evaluate(() => {
      const d = document.querySelector('[data-invite-friend] [role="dialog"]')
      const box = (x) => d.querySelector(x).getBoundingClientRect()
      const D = d.getBoundingClientRect()
      const fields = ['friend-name', 'friend-phone', 'friend-email'].map((f) => `[data-f="${f}"]`)
      const seen = (x) => box(x).top >= D.top - 1 && box(x).bottom <= Math.min(D.bottom, innerHeight) + 1
      return {
        text: d.innerText, progress: d.querySelector('[data-progress]').dataset.progress, now: d.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'),
        inputs: [...d.querySelectorAll('input')].map((i) => [i.dataset.f, i.type, i.getAttribute('aria-required'), i.closest('label').querySelector('span').innerText.trim()].join('|')),
        buttons: [...d.querySelectorAll('button, a')].map((b) => b.dataset.act ?? b.className).join(), mailto: d.querySelectorAll('a[href^="mailto:"]').length,
        sizes: [box('.if-x').height, box('[data-act="invite-wa"]').height, box('[data-act="copy-link"]').height, ...fields.map((f) => box(f).height)], font: Math.min(...fields.map((f) => parseFloat(getComputedStyle(d.querySelector(f)).fontSize))),
        wide: d.scrollWidth - d.clientWidth, inside: d.contains(document.activeElement), modal: d.getAttribute('aria-modal'),
        high: D.height, max: getComputedStyle(d).maxHeight, flow: getComputedStyle(d).overflowY, view: innerHeight, top: D.top, bottom: D.bottom,
        seen: [...fields, '[data-act="invite-wa"]'].map(seen), all: [...fields, '[data-act="invite-wa"]', '[data-act="copy-link"]', '[data-note]'].map(seen), scrolls: d.scrollHeight - d.clientHeight,
      }
    })
    check(`${tag}: הפופ-אפ נפתח עם מד 0/3 וההטבה: סמל וחודש ראשון של עדיפות חשיפה`, w.progress === '0' && w.now === '0' && w.text.includes('0/3') && w.text.includes(`"${REFERRAL_BADGE_LABEL}"`) && w.text.includes('חודש ראשון של עדיפות חשיפה') && w.text.includes('מרגע ההשקה'), w.text)
    check(`${tag}: 3 שדות חובה: שם החבר, טלפון נייד של החבר, מייל של החבר. בלי התגית "לא חובה"`, w.inputs.join() === 'friend-name|text|true|שם החבר,friend-phone|tel|true|טלפון נייד של החבר,friend-email|email|true|מייל של החבר' && !w.text.includes('לא חובה') && !w.text.includes('להשאיר ריק'), w.inputs)
    check(`${tag}: מהפופ-אפ שולחים רק בוואטסאפ או מעתיקים קישור: אין שום כפתור של שליחת מייל לחבר`, w.mailto === 0 && w.buttons === 'close-invite,invite-wa,copy-link' && !/שליחה במייל|שליחת מייל|לשלוח מייל/.test(w.text) && w.text.includes('שליחה בוואטסאפ') && w.text.includes('העתקת הקישור האישי'), w.buttons)
    check(`${tag}: ההערה "השליחה היא ישירות מהוואטסאפ שלך - שום דבר לא נשלח לבד."`, w.text.includes('השליחה היא ישירות מהוואטסאפ שלך - שום דבר לא נשלח לבד.'))
    check(`${tag}: גובה הפופ-אפ עד 90% מהמסך עם גלילה פנימית, והוא לא יוצא מהמסך`, w.high <= w.view * 0.9 + 1 && w.flow === 'auto' && w.top >= -1 && w.bottom <= w.view + 1, [w.high, w.view, w.max, w.flow])
    check(`${tag}: כל 3 השדות וכפתור "שליחה בוואטסאפ" נראים בלי חיתוך ובלי לגלול`, w.seen.every(Boolean), [w.seen, w.scrolls])
    check(`${tag}: כפתורים ושדות בגובה 44 ומעלה, טקסט השדות 16 ומעלה, הפוקוס בתוך החלון ובלי גלילה הצידה`, Math.min(...w.sizes) >= 44 && w.font >= 16 && w.inside && w.wide <= 0 && w.modal === 'true' && (await page.sideways()) <= 0 && !BAD.test(w.text), w)

    const type = async (f, v) => {
      await page.$eval(`[data-f="friend-${f}"]`, (el, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }, v)
      await wait(60)
    }
    const errs = () => page.$$eval('[data-invite-friend] [role="alert"]', (els) => els.map((e) => `${e.dataset.err}: ${e.innerText}`))
    const seq = () => page.evaluate(() => window.__seq)
    const nothing = async () => (await seq()).length === 0 && s.rows('community_waitlist_invites').length === 0
    await page.tap('[data-act="invite-wa"]')
    await wait(200)
    const e0 = await errs()
    check(`${tag}: בלי פרטים: הסבר ליד כל אחד מ-3 השדות, הפוקוס בשדה הראשון, וואטסאפ לא נפתח ושום דבר לא נשמר`, e0.length === 3 && e0[0].startsWith('friend-name: צריך את שם החבר') && e0[1].includes('מספר נייד ישראלי') && e0[2].includes('כתובת המייל') && (await page.evaluate(() => document.activeElement?.dataset.f)) === 'friend-name' && (await nothing()), e0)
    await type('name', 'מיכל לוי')
    await type('phone', '12345')
    await type('email', 'michal@test')
    await page.tap('[data-act="invite-wa"]')
    await wait(200)
    const e1 = await errs()
    check(`${tag}: טלפון לא תקין ומייל לא תקין: הסבר ליד כל שדה, וואטסאפ לא נפתח ושום דבר לא נשמר`, e1.length === 2 && e1[0].startsWith('friend-phone:') && e1[1].startsWith('friend-email:') && (await page.evaluate(() => document.activeElement?.dataset.f)) === 'friend-phone' && (await nothing()), e1)
    await type('phone', '054-700-0011')
    await page.tap('[data-act="invite-wa"]')
    await wait(200)
    check(`${tag}: שם וטלפון בלי מייל תקין: עדיין לא נשלח`, (await errs()).length === 1 && (await nothing()))
    await type('email', ' Michal.Other@Test.Local ')
    await page.tap('[data-act="invite-wa"]')
    await until(() => s.rows('community_waitlist_invites').length === 1, 4000)
    const q1 = await seq()
    const url = q1[0]?.[1] ?? ''
    check(`${tag}: עם 3 הפרטים: וואטסאפ נפתח קודם, בתוך הלחיצה, ורק אז השמירה, עם keepalive`, q1.length === 2 && q1[0][0] === 'open' && q1[0][2] === '_blank' && q1[1][0] === 'fetch' && q1[1][1] === true, q1)
    const sent = JSON.parse(q1[1]?.[2] ?? '{}')
    check(`${tag}: השמירה נושאת את הקוד ואת 3 הפרטים של החבר`, Object.keys(sent).sort().join() === 'code,friend_email,friend_name,friend_phone' && sent.code === a.referral_code && sent.friend_name === 'מיכל לוי' && sent.friend_phone === '0547000011' && sent.friend_email === 'michal.other@test.local', sent)
    check(`${tag}: הקישור הוא api.whatsapp.com/send ישר למספר החבר (972...), עם ההודעה והקישור האישי`, url.startsWith('https://api.whatsapp.com/send?phone=972547000011&text=') && decodeURIComponent(url).includes(link) && /מתווכים לעסקאות/.test(decodeURIComponent(url)) && !/wa\.me/.test(url), url)
    const said = decodeURIComponent(url.split('text=')[1] ?? '')
    check(`${tag}: ההודעה קצרה ופונה לחבר בשמו, עם אימוג'ים שלמים, בלי מקף ארוך, "סוכן" או "קולגה", ובלי המייל שלו`, said.length < 420 && said.startsWith('היי מיכל 👋') && /🤝/u.test(said) && !/\ufffd/.test(said) && !BAD.test(said) && !/michal|@/.test(said), said)
    const kept = s.rows('community_waitlist_invites')[0]
    check(`${tag}: ההזמנה נשמרה בשרת עם שם, טלפון ומייל מנורמלים, ושום מייל לא נשלח לחבר`, kept?.friend_name === 'מיכל לוי' && kept.friend_phone_normalized === '0547000011' && kept.friend_email_normalized === 'michal.other@test.local' && kept.inviter_code === a.referral_code && s.rows('outbox').length === 1 && s.rows('outbox')[0].to_email === A1.email, kept)
    check(`${tag}: אחרי השליחה השדות מתנקים לחבר הבא, והחלון נשאר פתוח`, (await page.$$eval('[data-invite-friend] input', (els) => els.map((e) => e.value).join(''))) === '' && (await errs()).length === 0 && (await page.has('[data-invite-friend]')))
    await page.tap('[data-act="copy-link"]')
    await wait(250)
    check(`${tag}: העתקת הקישור האישי מעתיקה ומראה "הועתק!"`, (await page.evaluate(() => window.__copied)) === link && (await page.words('[data-act="copy-link"]')).trim() === 'הועתק!')
    await page.keyboard.press('Escape')
    await wait(300)
    check(`${tag}: Escape סוגר, הפוקוס חוזר לכפתור והדף חוזר להיגלל`, !(await page.has('[data-invite-friend]')) && (await page.evaluate(() => document.activeElement?.dataset.act)) === 'invite-friend' && (await page.evaluate(() => document.body.style.overflow)) !== 'hidden')
    await page.tap('[data-act="invite-friend"]')
    await page.waitForSelector('[data-invite-friend]', { visible: true })
    await page.tap('[data-act="close-invite"]')
    await wait(250)
    check(`${tag}: X סוגר`, !(await page.has('[data-invite-friend]')))

    // --- two colleagues: one through the link, one by the phone that was typed
    if (tag === '390-day') {
      const f1 = await device(s, { who: 'buyer', vp, mode })
      await f1.go(`/kehila/early?ref=${a.referral_code}&utm_source=whatsapp`, 500)
      await signUp(f1, friend(0))
      check(`${tag}: חבר שנרשם בדף דרך ?ref= נספר למזמין`, row(s, friend(0).email)?.referred_by_code === a.referral_code && row(s, friend(0).email).utm_source === 'whatsapp' && row(s, A1.email).referral_count === 1 && f1.errors.length === 0, f1.errors)
      await f1.browserContext().close()
      const f2 = await device(s, { who: 'buyer', vp, mode })
      await f2.go('/kehila/early', 500)
      await signUp(f2, friend(1))
      check(`${tag}: חבר שנרשם בלי ?ref=, עם הטלפון שהוזן בפופ-אפ, נספר למזמין`, row(s, friend(1).email)?.referred_by_code === a.referral_code && row(s, A1.email).referral_count === 2)
      await f2.browserContext().close()
    } else {
      await join(s, friend(0), { ref: a.referral_code })
      await join(s, friend(1))
    }
    // --- the button of the welcome e-mail
    const back = await device(s, { who: 'buyer', vp, mode })
    await spy(back)
    await back.go(`/kehila/early?invite=${a.referral_code}`, 900)
    await back.waitForSelector('[data-invite-friend] [role="dialog"]', { visible: true, timeout: 10000 })
    await wait(500)
    await back.waitForSelector('[data-f="friend-email"]', { visible: true })
    const o = await back.evaluate(() => ({ progress: document.querySelector('[data-progress]').dataset.progress, text: document.querySelector('[data-invite-friend]').innerText, state: document.querySelector('.ke-done')?.dataset.state, card: document.querySelector('.ke-done')?.innerText, full: document.querySelectorAll('.if-meter li.is-in').length, form: !!document.querySelector('[data-form="early"]') }))
    check(`${tag}: הקישור מהמייל (?invite=) פותח את הפופ-אפ מיד, עם מד 2/3`, o.progress === '2' && o.full === 2 && o.text.includes('2/3') && o.state === 'invite' && o.card.includes('היי אורית') && !o.form && !BAD.test(o.card + o.text), o)
    check(`${tag}: בדף הזה לא מופיעים מייל, טלפון או רישיון של המזמין`, ![A1.email, mobile(A1.phone), A1.license_no, '052-555'].some((x) => (o.card + o.text).includes(x)))
    await shot(back, `popup-${tag}`)
    await back.keyboard.press('Escape')
    const none = await device(s, { who: 'buyer', vp, mode })
    await none.go('/kehila/early?invite=aaaaaaaaaa', 900)
    check(`${tag}: קוד הזמנה שלא קיים: דף ההרשמה הרגיל, בלי פופ-אפ ובלי שגיאה`, (await none.has('[data-form="early"]')) && !(await none.has('[data-invite-friend]')) && none.errors.length === 0)
    await none.browserContext().close()
    check(`${tag}: אין שגיאות בדף`, page.errors.length === 0 && back.errors.length === 0, [page.errors, back.errors])
    await back.browserContext().close()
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
// four lanes: every part has a browser context and a server of its own, so they do not touch each other
const lanes = [['server', 'mail', 'admin'], ['390-day'], ['390-night'], ['1440-day']]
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
