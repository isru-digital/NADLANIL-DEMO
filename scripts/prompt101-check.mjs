// פרומפט 101: שמירת תמונות אמיתית בשרת (Cloudflare R2, הדלי nadlanup-media).
// מה נבדק:
//  server: העלאה (אורח 401, קובץ לא תקין 400, מעל 3 מגה 413, קצב 429, בלי R2 503), קריאה ציבורית (nosniff, מטמון,
//          path traversal), מחיקה (מתווך אחר 403, בעל התמונה 200), וניקוי תמונות של נכס ופוסט שנמחקו.
//  390-day, 390-night, 1440-day: מתווך מחובר בדפדפן: מסך הסיום של יד 2, כרטיס, עריכה, כישלון ו"לנסות שוב", רענון, ביטול מחיקה.
//  community: התמונות עוברות לקהילה, ל-/p/:id ול-/p/s/:token. demo: הכול נשאר בדפדפן ושום דבר לא נשלח.
// השרת הוא הקוד האמיתי מעל מסד ודלי תמונות בזיכרון. שום בקשה לא יוצאת לשרת החי, ל-D1 או ל-R2 האמיתיים.
// הרצה: node --no-warnings scripts/prompt101-check.mjs [תיקייה]   PART=server,390-day,390-night,1440-day,community,post,demo
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-101'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'server,390-day,390-night,1440-day,community,post,demo').split(',')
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
const MB = 1024 * 1024
const SOON = 'שמירת תמונות בשרת תיפתח בקרוב'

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
  for (const m of [A, B]) db.prepare('INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(m.id, m.name, m.phone, m.email, m.license, 'solo', '', '["חיפה"]', '', 'approved', Date.now(), '')
  return s
}
const A = { id: '101a000000000001', name: 'רון לוי', phone: '050-555-0142', email: 'ron101@example.com', license: '4455667' }
const B = { id: '101a000000000002', name: 'דנה כהן', phone: '052-777-0011', email: 'dana101@example.com', license: '9988776' }
// what must never be seen outside the broker's own CRM
const OWNER = 'משה אברהמי'
const OWNER_PHONE = '052-8887766'
const NOTE = 'הערה פנימית סודית'
const HOUSE = '9173'
const FLAT = '8264'
const propBody = (over = {}) => ({ title: 'דירת 4 חדרים בחיפה', deal_type: 'sale', category: 'home', property_type: 'דירה', city_name: 'חיפה', neighborhood_name: 'נווה שאנן', street_name: 'הגליל', building_no: HOUSE, apartment_no: FLAT, rooms: 4, sqm: 98, price: 1690000, floor: '3', total_floors: 6, features: ['מעלית'], description: 'דירה מוארת', coop_pct: 1, seller_name: OWNER, seller_phone: OWNER_PHONE, seller_notes: NOTE, ...over })
const SECRETS = [OWNER, OWNER_PHONE, OWNER_PHONE.replace('-', ''), NOTE, HOUSE, FLAT]
const leaks = (text) => SECRETS.filter((x) => text.includes(x))

const PNG = readFileSync('public/icons/app-192.png')
const WEBP = readFileSync('public/img/prop-05.webp')
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7), Buffer.from([0xff, 0xd9])])
const KEY = /^u\/[a-zA-Z0-9_-]+\/[0-9]+-[a-f0-9]+\.(jpg|png|webp)$/
const keyOf = (url) => url.slice((LIVE + '/api/media/').length)

const parts = {}
// ================================================================ 1. the server
parts.server = async () => {
  const s = makeServer()
  const a = await s.signIn(A.email)
  const b = await s.signIn(B.email)

  let r = await s.upload(JPG, 'image/jpeg')
  check('העלאה: אורח נחסם (401), ושום דבר לא נשמר', r.status === 401 && s.keys().length === 0, r)
  r = await s.upload(JPG, 'image/jpeg', { token: a, origin: 'https://evil.example' })
  check('העלאה: מאתר אחר נחסמת (403)', r.status === 403 && s.keys().length === 0, r)
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
  const page = '<!doctype html><script>alert(1)</script>'
  for (const [name, bytes, type] of [
    ['SVG', svg, 'image/svg+xml'],
    ['SVG שמוצהר כ-PNG', svg, 'image/png'],
    ['HTML', page, 'text/html'],
    ['HTML שמוצהר כ-JPEG', page, 'image/jpeg'],
    ['GIF', 'GIF89a' + 'x'.repeat(50), 'image/gif'],
    ['PNG אמיתי שמוצהר כ-JPEG', PNG, 'image/jpeg'],
    ['JPEG אמיתי שמוצהר כ-HTML', JPG, 'text/html'],
    ['קובץ ריק', '', 'image/jpeg'],
  ]) {
    r = await s.upload(bytes, type, { token: a })
    check(`העלאה: ${name} נחסם (400)`, r.status === 400 && !!r.data?.error, r)
  }
  const notForm = await s.call('/api/media/upload', { method: 'POST', token: a, body: { file: 'x' } })
  const broken = await s.raw('/api/media/upload', { method: 'POST', token: a, body: 'zzz', headers: { 'content-type': 'multipart/form-data; boundary=q' } })
  const noFile = await s.raw('/api/media/upload', { method: 'POST', token: a, body: (() => (([f]) => (f.append('other', 'x'), f))([new FormData()]))() })
  check('העלאה: גוף שהוא לא טופס, טופס שבור וטופס בלי קובץ נחסמים (400)', notForm.status === 400 && broken.status === 400 && noFile.status === 400, [notForm.status, broken.status, noFile.status])
  const sized = (n) => Buffer.concat([JPG, Buffer.alloc(n - JPG.length)])
  const over = await s.upload(sized(3 * MB + 1), 'image/jpeg', { token: a })
  const wayOver = await s.upload(sized(5 * MB), 'image/jpeg', { token: a })
  check('העלאה: מעל 3 מגה נחסם (413) עם הודעה בעברית, גם כשהקובץ גדול בהרבה', over.status === 413 && wayOver.status === 413 && /3 מגה/.test(over.data.error) && /3 מגה/.test(wayOver.data.error), [over, wayOver])
  check('אחרי כל החסימות: הדלי ריק', s.keys().length === 0, s.keys())
  check('העלאה: בדיוק 3 מגה עובר', (await s.upload(sized(3 * MB), 'image/jpeg', { token: a })).status === 201)

  const up = {}
  for (const [ext, bytes, type] of [['jpg', JPG, 'image/jpeg'], ['png', PNG, 'image/png'], ['webp', WEBP, 'image/webp']]) {
    r = await s.upload(bytes, type, { token: a, name: 'הדירה של משה 0528887766.jpg' })
    up[ext] = r.data
    const kept = s.env.MEDIA_BUCKET.files.get(r.data?.key)
    check(`העלאה: ${ext} תקין נשמר, עם מפתח נקי, בעלים וכתובת מלאה`, r.data?.ok === true && KEY.test(r.data.key) && r.data.key.startsWith(`u/${A.id}/`) && r.data.key.endsWith('.' + ext) && r.data.url === `${LIVE}/api/media/${r.data.key}` && kept?.customMetadata.ownerId === A.id && Buffer.compare(Buffer.from(kept.bytes), bytes) === 0, r)
  }

  // reading
  for (const [ext, bytes, type] of [['jpg', JPG, 'image/jpeg'], ['webp', WEBP, 'image/webp']]) {
    const g = await s.raw(`/api/media/${up[ext].key}`, { origin: '' })
    const got = Buffer.from(await g.arrayBuffer())
    const h = (k) => g.headers.get(k)
    check(`קריאה: ${ext} חוזר בלי חיבור, בית בבית, עם nosniff ומטמון ארוך`, g.status === 200 && Buffer.compare(got, bytes) === 0 && h('content-type') === type && h('x-content-type-options') === 'nosniff' && h('cache-control') === 'public, max-age=31536000, immutable' && h('access-control-allow-origin') === '*', [g.status, [...g.headers]])
  }
  const head = await s.raw(`/api/media/${up.jpg.key}`, { method: 'HEAD', origin: '' })
  check('קריאה: HEAD (מה ששולחת תצוגה מקדימה) עונה 200 בלי גוף', head.status === 200 && head.headers.get('content-type') === 'image/jpeg' && (await head.text()) === '')
  await s.env.MEDIA_BUCKET.put('secret.txt', Buffer.from('secret'))
  const bad = ['../secret.txt', '..%2fsecret.txt', '%2e%2e/secret.txt', 'secret.txt', `u/${A.id}/../../secret.txt`, `u/${A.id}/..%2f..%2fsecret.txt`, `u/${A.id}/1-ab.svg`, `u/${A.id}/1-ab.jpg.html`, `u/${A.id}/1-AB.jpg`, `u/${A.id}/x/1-ab.jpg`, `u/${A.id}/1-ab.jpg%00.png`, `u//1-ab.jpg`, '', `u/${A.id}/`]
  const seen = []
  for (const k of bad) {
    const g = await s.raw(`/api/media/${k}`, { origin: '' })
    const t = await g.text()
    if (g.status === 200 || t.includes('secret')) seen.push([k, g.status])
  }
  check(`קריאה: ${bad.length} מפתחות לא תקינים (path traversal ועוד) לא מחזירים כלום`, seen.length === 0, seen)
  check('קריאה: מפתח תקין שלא קיים: 404', (await s.raw(`/api/media/u/${A.id}/1-ab.jpg`, { origin: '' })).status === 404)
  s.env.MEDIA_BUCKET.files.delete('secret.txt')

  // deleting
  const del = (key, token) => s.call(`/api/media/${key}`, { method: 'DELETE', token })
  const g0 = await del(up.jpg.key)
  const g1 = await del(up.jpg.key, b)
  check('מחיקה: אורח 401, מתווך אחר 403, והתמונה נשארת', g0.status === 401 && g1.status === 403 && s.keys().includes(up.jpg.key), [g0, g1])
  const g2 = await del(up.jpg.key, a)
  check('מחיקה: בעל התמונה 200, והתמונה כבר לא נפתחת', g2.status === 200 && (await s.raw(`/api/media/${up.jpg.key}`, { origin: '' })).status === 404, g2)

  // no bucket, and the brake
  const bucket = s.env.MEDIA_BUCKET
  delete s.env.MEDIA_BUCKET
  const n1 = await s.upload(JPG, 'image/jpeg', { token: a })
  const n2 = await s.raw(`/api/media/${up.png.key}`, { origin: '' })
  const made = await s.call('/api/crm/properties', { method: 'POST', token: a, body: propBody({ photos: [up.png.url] }) })
  const gone = await s.call(`/api/crm/properties/${made.data.property.id}`, { method: 'DELETE', token: a })
  check('בלי R2 מחובר: העלאה וקריאה 503 עם הודעה, ומחיקת נכס ממשיכה לעבוד', n1.status === 503 && /תמונות/.test(n1.data.error) && n2.status === 503 && gone.status === 200, [n1, n2.status, gone])
  s.env.MEDIA_BUCKET = bucket
  await s.call('/api/test/rate', { method: 'DELETE' })
  const codes = []
  for (let i = 0; i < 61; i++) codes.push((await s.upload(JPG, 'image/jpeg', { token: a })).status)
  check('קצב: 60 העלאות בשעה עוברות, ה-61 נחסמת (429), ומתווך אחר לא מושפע', codes.slice(0, 60).every((c) => c === 201) && codes[60] === 429 && (await s.upload(JPG, 'image/jpeg', { token: b })).status === 201, codes.slice(-3))

  // the clean-up
  await s.call('/api/test/rate', { method: 'DELETE' })
  const photo = async (token) => (await s.upload(JPG, 'image/jpeg', { token })).data.url
  const has = (url) => s.keys().includes(keyOf(url))
  const [p1, p2, p3, theirs] = [await photo(a), await photo(a), await photo(a), await photo(b)]
  const one = (await s.call('/api/crm/properties', { method: 'POST', token: a, body: propBody({ photos: [p1, p2, theirs] }) })).data.property
  check('נכס: כתובות התמונות נשמרות ב-photos של הנכס', JSON.stringify(s.photos(one.id)) === JSON.stringify([p1, p2, theirs]))
  await s.call(`/api/crm/properties/${one.id}`, { method: 'PUT', token: a, body: { photos: [p1, theirs] } })
  await s.quiet()
  check('הסרת תמונה מנכס: היא נמחקת מהדלי, והאחרות נשארות', !has(p2) && has(p1) && has(theirs))
  const two = (await s.call('/api/crm/properties', { method: 'POST', token: a, body: propBody({ title: 'נכס שני', photos: [p1, p3] }) })).data.property
  await s.call(`/api/crm/properties/${one.id}`, { method: 'DELETE', token: a })
  await s.quiet()
  check('מחיקת נכס: תמונה שנכס אחר עוד משתמש בה נשארת, ותמונה של מתווך אחר לא נמחקת לעולם', has(p1) && has(theirs))
  await s.call(`/api/crm/properties/${two.id}`, { method: 'DELETE', token: a })
  const back = (await s.call('/api/crm/properties', { method: 'POST', token: a, body: propBody({ title: 'נכס שני', photos: [p1, p3] }) })).data.property
  await s.quiet()
  check('מחיקה ואז "ביטול": הנכס חוזר והתמונות שלו עדיין קיימות', has(p1) && has(p3))
  const post = (await s.call('/api/community/posts', { method: 'POST', token: a, body: { topic: 'coop', title: 'דירה בחיפה', city: 'חיפה', property_id: back.id, image_url: p1, tags: ['~is=property'] } })).data.post
  await s.call(`/api/crm/properties/${back.id}`, { method: 'DELETE', token: a })
  await s.quiet()
  check('מחיקת נכס: תמונה של פוסט שעוד באוויר נשארת, והשאר נמחקות', has(p1) && !has(p3))
  await s.call(`/api/community/posts/${post.id}`, { method: 'DELETE', token: a })
  await s.quiet()
  check('הורדת הפוסט: עכשיו גם היא נמחקת', !has(p1) && has(theirs))
  const story = await s.call('/api/community/posts', { method: 'POST', token: a, body: { topic: 'posts', city: 'חיפה', image_url: await photo(a) } })
  check('קהילה: תמונה בלי מילים (סטורי) מתקבלת, ופוסט ריק לגמרי עדיין נחסם', story.status === 201 && (await s.call('/api/community/posts', { method: 'POST', token: a, body: { topic: 'posts', city: 'חיפה' } })).status === 400, story)
}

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
    if (!req.url().startsWith(LIVE)) return req.continue().catch(() => {})
    const r = await s.fetch(new Request(req.url(), { method: req.method(), headers: req.headers() }))
    return req.respond({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.who === 'demo') localStorage.setItem('nadlanup-demo-v1', '1')
    if (o.who === 'member') localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: o.token, member: o.me, staff: null }))
    localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
  }, { who, mode, token, me: { ...me, work: 'solo', office_name: '', cities: ['חיפה'], areas: '', status: 'approved', license_status: '', registry_name: '' } })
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
const CRM = '/app/crm?v=properties'
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` })
const signed = async (o) => {
  const s = makeServer(o)
  return { s, token: await s.signIn(A.email), tokenB: await s.signIn(B.email) }
}
const uploads = (s) => s.log.filter((l) => l.method === 'POST' && l.path === '/api/media/upload').length
const fromServer = (p) => p.src.startsWith(`${LIVE}/api/media/u/${A.id}/`) && p.w > 0
const CARD = '[data-card]'
const AD = (street) => `דירה למכירה\n${street} 14, כפר גנים, פתח תקווה\n₪2,650,000 · 4 חדרים · קומה 3 מתוך 8 · 105 מ"ר\nhttps://www.yad2.co.il/realestate/item/p101Tok1`
const FLATS = ['public/img/il-ramat-gan-living.webp', 'public/img/il-kitchen.webp', 'public/img/il-bedroom.webp', 'public/img/il-bathroom.webp']
let BIG = ''

for (const [tag, vp, mode] of [['390-day', PHONE, 'day'], ['390-night', PHONE, 'night'], ['1440-day', DESK, 'day']])
  parts[tag] = async () => {
    // long enough for "ביטול" to come before the clean-up, as on the live site
    const { s, token } = await signed({ grace: 1500 })
    const page = await device(s, { token, vp, mode })
    await page.go(CRM, 900)

    // --- the finish screen of an import from Yad2
    await page.tap('[data-act="yad2-import"]')
    await page.waitForSelector('[data-yad2-import][data-step="paste"]', { visible: true })
    await wait(400)
    await page.$eval('[data-smart]', (el, v) => {
      el.dispatchEvent(new Event('paste', { bubbles: true }))
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, AD('הדקל'))
    await page.tap('[data-yad2-import][data-step="preview"] [data-act="save"]')
    await page.waitForSelector('[data-done]', { visible: true })
    await until(() => s.rows('properties').length === 1)
    await wait(600)
    const first = await page.words('[data-done]')
    check(`${tag}: מסך הסיום: "העלאת תמונות לנכס", בלי "${SOON}", ובלי גלילה אופקית`, first.includes('העלאת תמונות לנכס') && !first.includes(SOON) && !(await page.has('[data-note="photos-soon"]')) && (await page.sideways()) <= 0, first)
    await shot(page, `done-${tag}`)

    // the server refuses: said in words, with a way to try again, and nothing is lost
    const bucket = s.env.MEDIA_BUCKET
    delete s.env.MEDIA_BUCKET
    await page.give('[data-f="done-photos"]', [BIG, FLATS[1]])
    await page.waitForSelector('[data-err="done-photos"]', { visible: true, timeout: 15000 })
    const why = await page.words('[data-err="done-photos"]')
    check(`${tag}: העלאה שנכשלה: הודעה בעברית וכפתור "לנסות שוב", המסך נשאר והנכס שמור`, /לא זמינה/.test(why) && why.includes('הנכס עצמו שמור') && why.includes('לנסות שוב') && (await page.has('[data-done]')) && s.rows('properties').length === 1 && (await page.sideways()) <= 0, why)
    await wait(300)
    await shot(page, `done-error-${tag}`)
    s.env.MEDIA_BUCKET = bucket
    s.slow = 500
    await page.tap('[data-act="done-retry"]')
    check(`${tag}: בזמן ההעלאה כתוב "מעלה תמונות..."`, await until(async () => (await page.words('[data-act="done-photos"]')).includes('מעלה תמונות...'), 2000), await page.words('[data-act="done-photos"]'))
    await shot(page, `done-busy-${tag}`)
    await page.waitForFunction(() => !document.querySelector('[data-yad2-import]'), { timeout: 15000 })
    s.slow = 0
    const id = s.rows('properties')[0].id
    await until(() => s.photos(id).length === 2)
    await wait(900)
    let pics = await page.pics(CARD)
    check(`${tag}: "לנסות שוב" מעלה את אותן התמונות: שתיהן על הכרטיס מיד, מהשרת, והכתובות על הנכס במסד`, s.photos(id).length === 2 && s.keys().length === 2 && pics.length === 2 && pics.every(fromServer), [s.photos(id), pics])
    const sizes = pics.map((p) => Math.max(p.w, p.h))
    const weights = [...bucket.files.values()].map((f) => f.bytes.length)
    check(`${tag}: התמונה הגדולה הוקטנה לפני ההעלאה ל-1400 פיקסלים לכל היותר, והקבצים קלים`, Math.max(...sizes) === 1400 && weights.every((w) => w < MB), [sizes, weights])
    await shot(page, `card-${tag}`)

    // --- after a refresh, and on a clean browser of the same broker
    await page.go(CRM, 1200)
    pics = await page.pics(CARD)
    const kept = await page.evaluate(() => JSON.stringify(localStorage))
    check(`${tag}: אחרי רענון התמונות נשארות, ושום תמונה לא יושבת בזיכרון הדפדפן`, pics.length === 2 && pics.every(fromServer) && !kept.includes('data:image/jpeg'), pics)

    // --- the edit form: one comes off, two join (three at most)
    await page.tap('[data-act="edit-property"]')
    await page.waitForSelector('.ga-photos', { visible: true })
    await wait(500)
    const off = s.photos(id)[1]
    await page.$$eval('.ga-photos .ga-photo > button', (els) => els[1].click())
    await wait(150)
    await page.give('[data-f="photos"]', [FLATS[2], FLATS[3], FLATS[0]])
    await until(async () => (await page.$$('.ga-photos .ga-photo')).length === 3, 9000)
    await until(async () => !(await page.$eval('[data-act="save-edit"]', (e) => e.disabled)))
    const form = await page.words('.ga-photos')
    check(`${tag}: טופס העריכה: עד 3 תמונות, ההצגה מיידית, בלי "${SOON}"`, (await page.pics('.ga-photos')).filter(fromServer).length === 3 && form.includes('אפשר להעלות עד 3 תמונות') && !form.includes(SOON) && (await page.sideways()) <= 0, form)
    check(`${tag}: תמונה שהוסרה בטופס לא נמחקת לפני שמירה`, s.keys().includes(keyOf(off)))
    await page.$eval('.ga-photos', (e) => e.scrollIntoView({ block: 'center' }))
    await wait(300)
    await shot(page, `edit-${tag}`)
    await page.tap('[data-act="save-edit"]')
    await until(() => s.photos(id).length === 3)
    await s.quiet()
    check(`${tag}: שמירה: 3 תמונות על הנכס, והתמונה שהוסרה נמחקה גם מהאחסון`, s.photos(id).length === 3 && !s.photos(id).includes(off) && !s.keys().includes(keyOf(off)) && s.keys().length === 3, [s.photos(id), s.keys()])

    // --- a photo that was added and then given up
    await wait(500)
    await page.tap('[data-act="edit-property"]')
    await page.waitForSelector('.ga-photos', { visible: true })
    await wait(400)
    await page.$$eval('.ga-photos .ga-photo > button', (els) => els[2].click())
    await wait(100)
    await page.give('[data-f="photos"]', [FLATS[0]])
    await until(() => s.keys().length === 4)
    await until(async () => (await page.$$('.ga-photos .ga-photo')).length === 3)
    await wait(200)
    await page.tap('[data-act="cancel-edit"]')
    await page.tap('[data-confirm="leave"] [data-act="confirm-yes"]')
    await until(() => s.keys().length === 3)
    check(`${tag}: יציאה בלי לשמור: התמונה החדשה מתנקה, ושל הנכס נשארות`, s.keys().length === 3 && s.photos(id).every((u) => s.keys().includes(keyOf(u))), s.keys())

    // --- deleted, brought back, and deleted for good
    await wait(500)
    const bin = async () => {
      await page.tap('[data-act="delete-property"]')
      await page.tap('[data-confirm="delete"] [data-act="confirm-yes"]')
      await until(() => s.rows('properties').length === 0)
    }
    await bin()
    await page.evaluate(() => [...document.querySelectorAll('button')].filter((x) => x.innerText.trim() === 'ביטול').at(-1)?.click())
    await until(() => s.rows('properties').length === 1)
    await s.quiet()
    await wait(300)
    const again = s.rows('properties')[0]
    pics = await page.pics(CARD)
    check(`${tag}: מחיקה ו"ביטול": הנכס חוזר עם שלוש התמונות, וכולן עדיין באחסון`, !!again && s.photos(again.id).length === 3 && s.keys().length === 3 && pics.length === 3 && pics.every(fromServer), [s.keys().length, pics])
    await bin()
    await s.quiet()
    check(`${tag}: מחיקת הנכס: גם התמונות נמחקות מהאחסון`, s.keys().length === 0, s.keys())
    check(`${tag}: בלי שגיאות ובלי גלילה אופקית`, page.errors.length === 0 && (await page.sideways()) <= 0, page.errors)
    await page.browserContext().close()
  }

// ================================================================ the community, and the pages a buyer opens
parts.community = async () => {
  const { s, token, tokenB } = await signed()
  await s.call('/api/crm/properties', { method: 'POST', token, body: propBody() })
  const id = s.rows('properties')[0].id
  const page = await device(s, { token })
  await page.go(CRM, 1200)
  await page.give('[data-f="card-photo"]', [FLATS[0]])
  await until(() => s.photos(id).length === 1)
  await wait(400)
  check('כרטיס בלי תמונה: "הוספת תמונה" שומרת בשרת, והתמונה מוצגת מיד', s.photos(id).length === 1 && (await page.pics(CARD)).every(fromServer), s.photos(id))
  await page.tap('[data-act="edit-property"]')
  await page.waitForSelector('.ga-photos', { visible: true })
  await wait(400)
  await page.give('[data-f="photos"]', [FLATS[1]])
  await until(async () => (await page.$$('.ga-photos .ga-photo')).length === 2)
  await until(async () => !(await page.$eval('[data-act="save-edit"]', (e) => e.disabled)))
  await page.tap('[data-act="save-edit"]')
  await until(() => s.photos(id).length === 2)
  await wait(600)
  const press = (words, within = 'body') => page.evaluate((w, q) => [...document.querySelectorAll(`${q} button`)].find((b) => b.innerText.trim().includes(w))?.click(), words, within)

  // with the picture turned off: nothing of the photos reaches anyone else
  await press('פרסום בקהילה', CARD)
  await page.waitForSelector('.publish', { visible: true })
  await wait(400)
  await page.evaluate(() => {
    const row = [...document.querySelectorAll('.publish fieldset *')].filter((e) => e.innerText?.includes('תמונת הנכס') && !e.innerText.includes('מחיר') && (e.matches('button, label') || e.querySelector('button, input'))).at(-1)
    ;(row.matches('button, label') ? row : row.querySelector('button, input')).click()
  })
  await wait(200)
  await press('אישור ופרסום', '.modal')
  await until(() => s.rows('community_posts').length === 1, 9000)
  let row = s.rows('community_posts')[0]
  let feed = await s.call('/api/community/posts?cities=חיפה', { token: tokenB })
  check('פרסום עם "תמונת הנכס" כבוי: אף תמונה לא מגיעה למתווכים אחרים', row?.show_image === 0 && !feed.text.includes('/api/media/'), [row, feed.text.slice(0, 500)])
  let link = (await s.call(`/api/community/posts/${row?.id}/buyer-share`, { method: 'POST', token })).data
  check('וגם לא לדף של קונה', !(await s.call(`/api/public/buyer-share/${link?.token}`, { origin: '' })).text.includes('/api/media/'))
  await s.call(`/api/community/posts/${row.id}`, { method: 'DELETE', token })

  // with the picture
  await page.go(CRM, 1300)
  await press('פרסום בקהילה', CARD)
  await page.waitForSelector('.publish', { visible: true })
  await wait(400)
  await press('אישור ופרסום', '.modal')
  await until(() => s.rows('community_posts').some((p) => !p.deleted_at), 9000)
  row = s.rows('community_posts').find((p) => !p.deleted_at)
  check('פרסום בקהילה: הפוסט נשמר עם כתובת התמונה וקשור לנכס', row?.image_url === s.photos(id)[0] && row.property_id === id && row.show_image === 1, row)
  await wait(1200)
  check('הפרסום לא נשלח שוב ושוב', s.log.filter((l) => l.method === 'PATCH' && l.path.includes('/posts/')).length === 0, s.log.filter((l) => l.method === 'PATCH'))
  await page.browserContext().close()

  feed = await s.call('/api/community/posts?cities=חיפה', { token: tokenB })
  check('מתווך אחר מקבל את שתי התמונות, בלי שום פרט של בעל הנכס או מספר בית ודירה', JSON.stringify(feed.data.posts[0].photos) === JSON.stringify(s.photos(id)) && leaks(feed.text).length === 0, [feed.data.posts[0].photos, leaks(feed.text)])
  const b = await device(s, { me: B, token: tokenB, vp: DESK, mode: 'night' })
  await b.go('/app/community', 1800)
  const inFeed = (await b.pics('article')).filter(fromServer)
  check('מתווך אחר רואה את התמונה בפיד', inFeed.length >= 1 && (await b.sideways()) <= 0 && leaks(await b.content()).length === 0, inFeed)
  await shot(b, 'community-1440-night')
  await b.browserContext().close()

  link = (await s.call(`/api/community/posts/${row.id}/buyer-share`, { method: 'POST', token })).data
  for (const [name, path, file, vp, mode] of [['/p/:id', `/p/${id}`, 'p-id-390-day', PHONE, 'day'], ['/p/s/:token', `/p/s/${link.token}`, 'p-s-390-night', PHONE, 'night']]) {
    const buyer = await device(s, { who: 'buyer', vp, mode })
    await buyer.go(path, 1500)
    const pics = (await buyer.pics('#root')).filter(fromServer)
    check(`${name}: הקונה רואה את התמונות מהשרת, בלי חיבור ובלי פרטים פרטיים`, new Set(pics.map((p) => p.src)).size === 2 && leaks(await buyer.content()).length === 0 && (await buyer.sideways()) <= 0 && buyer.errors.length === 0, [pics, leaks(await buyer.content()), buyer.errors])
    await shot(buyer, file)
    await buyer.browserContext().close()
  }
  const og = await s.raw(`/s/${link.token}`, { origin: '', headers: { 'user-agent': 'WhatsApp/2.23' } })
  check('התצוגה המקדימה בוואטסאפ מקבלת את התמונה הראשית', (await og.text()).includes(`<meta property="og:image" content="${s.photos(id)[0]}">`))
}

// ================================================================ a picture of a post of its own
parts.post = async () => {
  const { s, token, tokenB } = await signed()
  const page = await device(s, { token })
  await page.go('/app/community', 1500)
  await page.tap('[data-act="first-post"]')
  await page.waitForSelector('.composer-modal', { visible: true })
  await wait(400)
  await page.tap('.composer-add button[aria-label="תמונה"]')
  const bucket = s.env.MEDIA_BUCKET
  delete s.env.MEDIA_BUCKET
  await page.give('[data-f="post-photo"]', [FLATS[1]])
  await page.waitForSelector('[data-act="photo-retry"]', { visible: true, timeout: 9000 })
  check('פוסט חופשי: העלאה שנכשלה: הודעה בעברית ו"לנסות שוב"', /לא זמינה/.test(await page.words('[data-err="photo"]')))
  s.env.MEDIA_BUCKET = bucket
  await page.tap('[data-act="photo-retry"]')
  await page.waitForSelector('[data-own-photo]', { visible: true, timeout: 9000 })
  await page.give('[data-f="post-photo"]', [FLATS[2]])
  await until(() => s.log.filter((l) => l.method === 'DELETE' && l.path.startsWith('/api/media/')).length === 1)
  check('פוסט חופשי: החלפת תמונה לפני פרסום מנקה את הקודמת', s.keys().length === 1, s.keys())
  await page.evaluate(() => {
    const el = document.querySelector('.composer-modal textarea')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, 'דירה יפה שראיתי היום')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await wait(200)
  await page.tap('[data-act="publish"]')
  await until(() => s.rows('community_posts').length === 1)
  await wait(800)
  const feed = await s.call('/api/community/posts?cities=חיפה', { token: tokenB })
  check('פוסט חופשי: התמונה עולה לשרת ומתווך אחר מקבל אותה', feed.data.posts[0]?.image_url === `${LIVE}/api/media/${s.keys()[0]}` && (await page.pics('article')).some(fromServer) && page.errors.length === 0, [feed.data, page.errors])
  await page.browserContext().close()
}

// ================================================================ the demo: as before, and nothing is sent
parts.demo = async () => {
  const s = makeServer()
  const page = await device(s, { who: 'demo' })
  await page.go(CRM, 1000)
  await page.tap('[data-act="yad2-import"]')
  await page.waitForSelector('[data-yad2-import][data-step="paste"]', { visible: true })
  await wait(400)
  await page.$eval('[data-smart]', (el, v) => {
    el.dispatchEvent(new Event('paste', { bubbles: true }))
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, AD('הדקל'))
  await page.tap('[data-yad2-import][data-step="preview"] [data-act="save"]')
  await page.waitForSelector('[data-done]', { visible: true })
  await wait(400)
  await page.give('[data-f="done-photos"]', [FLATS[0], FLATS[1]])
  await page.waitForFunction(() => !document.querySelector('[data-yad2-import]'), { timeout: 9000 })
  await wait(800)
  const mine = () => page.$$eval(CARD, (els) => [...(els.find((e) => e.innerText.includes('כפר גנים'))?.querySelectorAll('img:not([aria-hidden])') ?? [])].map((e) => e.src.slice(0, 15)))
  const before = await mine()
  await page.go(CRM, 1000)
  const after = await mine()
  check('הדגמה: שתי התמונות נשמרות בדפדפן בלבד, גם אחרי רענון', before.length === 2 && after.length === 2 && after.every((x) => x === 'data:image/jpeg'), [before, after])
  check('הדגמה: אף בקשת תמונה לא יצאה לשרת, בלי שגיאות', uploads(s) === 0 && !s.log.some((l) => l.path.startsWith('/api/media') || l.path.startsWith('/api/crm')) && page.errors.length === 0, [s.log, page.errors])
  await page.browserContext().close()
}

const chosen = Object.keys(parts).filter((x) => want.includes(x))
if (chosen.some((x) => x !== 'server')) {
  await new Promise((ok, no) => door.once('error', no).listen(8787, 'localhost', ok))
  browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
  // a photo of a phone's size, to see that it is made smaller before it goes up
  const p = await browser.newPage()
  await p.setViewport({ width: 2400, height: 1800 })
  await p.setContent(`<body style="margin:0"><img style="width:2400px;height:1800px;object-fit:cover" src="data:image/webp;base64,${readFileSync(FLATS[0]).toString('base64')}">`)
  BIG = join(mkdtempSync(join(tmpdir(), 'p101-')), 'big.jpg')
  writeFileSync(BIG, await p.screenshot({ type: 'jpeg', quality: 90 }))
  await p.close()
}
for (const p of chosen) {
  console.log(`\n--- ${p}`)
  try {
    await parts[p]()
  } catch (e) {
    failed++
    console.log(`FAIL  the part "${p}" stopped: ` + String(e?.stack ?? e).slice(0, 700))
  }
}
if (browser) await closeSafely(browser)
door.close()
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
