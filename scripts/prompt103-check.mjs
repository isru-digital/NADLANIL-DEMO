// פרומפט 103: חלונית פרטי נכס ב-CRM, "עדכון מחיר" מהיר עם הקפצה, שיוך רחוב לשכונה, וניקוי מספר בית ודירה כבר בשרת.
// מה נבדק:
//  server: עדכון מחיר ובעלות (401, 404), מחיר זהה ולא תקין, הקפצה, מחיר מוסתר, נכס לא מפורסם, וה-JSON הגולמי של /p/:id ו-/p/s/:token.
//  unit: כללי הניקוי של השרת ושל הדפדפן נותנים אותה תשובה, וקריאת מחיר מודבק עם פסיקים ורווחים.
//  street: "קורצ'ק יאנוש" תחת "רמת אליהו": בחירה, איות אחר, מספר בית, עריכת נכס קיים, והנעילה שנשארה.
//  390-day, 390-night, 1440-day: מצב הדגמה: חלונית הפרטים, כפתורים פנימיים, מעבר לעדכון מחיר, הפיד. signed: מתווך מחובר.
// השרת הוא הקוד האמיתי מעל מסד בזיכרון. שום בקשה לא יוצאת לשרת החי או ל-D1.
// הרצה: node --no-warnings scripts/prompt103-check.mjs [תיקייה]   PART=server,unit,street,390-day,390-night,1440-day,signed
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-103'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'server,unit,street,390-day,390-night,1440-day,signed').split(',')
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
    if (!req.url().startsWith(LIVE)) return req.continue().catch(() => {})
    const r = await s.fetch(new Request(req.url(), { method: req.method(), headers: req.headers() }))
    return req.respond({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.who === 'demo') localStorage.setItem('nadlanup-demo-v1', '1')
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
const KEY = 'brokers-demo-state-v5'
const STREET = "קורצ'ק יאנוש"
const HOOD = 'רמת אליהו'
const RISHON = 'ראשון לציון'
const TAG = 'עדכון מחיר'
const digits = (t) => String(t ?? '').replace(/\D/g, '')
const PROPERTY = { title: `דירת 4 חדרים, ${STREET} 9173`, deal_type: 'sale', category: 'home', property_type: 'דירה', city_name: RISHON, neighborhood_name: HOOD, street_name: `${STREET} 9173`, building_no: '9173', apartment_no: '8264', rooms: 4, sqm: 98, price: 2500000, floor: '3', total_floors: 8, parking: 1, features: ['ממ"ד', 'מעלית'], description: `ברחוב ${STREET} 9173 דירה 8264. 4 חדרים, 98 מ"ר, קומה 3`, coop_pct: 1, seller_name: 'משה אברהמי', seller_phone: '052-8887766', seller_notes: 'גמיש על מועד הפינוי' }
const LEAK = ['9173', '8264', 'משה אברהמי', '8887766', 'גמיש על מועד']
/** a property of the CRM, and its post in the community when it is asked for */
async function seed(s, token, { post = true, show = 1, ...over } = {}) {
  const id = (await s.call('/api/crm/properties', { method: 'POST', token, body: { ...PROPERTY, ...over } })).data.property.id
  const made = !post ? null : (await s.call('/api/community/posts', { method: 'POST', token, body: { topic: 'coop', title: 'דירת 4 חדרים בראשון לציון', city: RISHON, neighborhood: HOOD, street: over.street_name ?? PROPERTY.street_name, property_type: 'דירה', price: PROPERTY.price, rooms: 4, sqm: 98, show_price: show, property_id: id, tags: ['~is=property', '~deal=sale', '~group=home', '~floor=3', 'ממ"ד'] } })).data.post
  return { id, post: made }
}
const crmPrice = (s, id) => s.rows('properties').find((p) => p.id === id).price
const postRow = (s, id) => s.rows('community_posts').find((p) => p.id === id)

// ================================================================ 1. the server
parts.server = async () => {
  const s = makeServer()
  const token = await s.signIn(A.email)
  const tokenB = await s.signIn(B.email)
  const one = await seed(s, token)
  const newer = await seed(s, token, { street_name: 'הרצל' })
  await seed(s, token, { street_name: 'הרצל', show: 1 })
  const alone = await seed(s, token, { post: false })
  const hidden = await seed(s, token, { show: 0 })
  // the first post is the oldest: a lift has to be seen
  s.db.prepare('UPDATE community_posts SET created_at = created_at - 7200000 WHERE id = ?').run(one.post.id)
  const set = (id, price, who = token) => s.call(`/api/crm/properties/${id}/price`, { method: 'POST', body: { price }, ...(who ? { token: who } : {}) })
  const feed = async (who) => (await s.call(`/api/community/posts?cities=${encodeURIComponent(RISHON)}`, { token: who })).data.posts
  const before = JSON.stringify([s.rows('properties'), s.rows('community_posts')])

  check('שרת: בלי התחברות 401', (await set(one.id, 2450000, '')).status === 401)
  const other = await set(one.id, 2450000, tokenB)
  check('שרת: נכס של מתווך אחר 404, בלי שום פרט ממנו', other.status === 404 && !LEAK.some((x) => other.text.includes(x)), other)
  check('שרת: מזהה שלא קיים 404', (await set('zzzzzzzz', 2450000)).status === 404)
  for (const bad of [0, -5, 2.5, '2450000', 'abc', null, 3_000_000_000]) check(`שרת: מחיר לא תקין (${JSON.stringify(bad)}) נדחה ב-400`, (await set(one.id, bad)).status === 400)
  const same = await set(one.id, 2500000)
  check('שרת: מחיר זהה נדחה ב-409', same.status === 409 && same.data.code === 'same_price', same)
  check('שרת: GET על נתיב המחיר לא קיים', (await s.call(`/api/crm/properties/${one.id}/price`, { token })).status === 404)
  check('שרת: אחרי כל הדחיות שום דבר לא השתנה, ואין הקפצת סרק', JSON.stringify([s.rows('properties'), s.rows('community_posts')]) === before)

  check('שרת: לפני העדכון הפוסט לא ראשון בפיד', (await feed(tokenB))[0].id !== one.post.id)
  const ok = await set(one.id, 2450000)
  const row = postRow(s, one.post.id)
  check('שרת: המחיר התעדכן ב-CRM ובפוסט יחד', ok.status === 200 && ok.data.property.price === 2450000 && crmPrice(s, one.id) === 2450000 && row.price === 2450000, ok)
  const top = (await feed(tokenB))[0]
  check('שרת: הפוסט ראשון בפיד של מתווך אחר, עם המחיר החדש וסימון העדכון', top.id === one.post.id && top.price === 2450000 && top.tags.filter((t) => /^~priceat=\d+$/.test(t)).length === 1, top)
  check('שרת: נרשם בהיסטוריה "בוצעה, עם עדכון מחיר", ושאר התגיות נשמרו', JSON.parse(row.bump_history_json).at(-1).status === 'בוצעה, עם עדכון מחיר' && top.tags.includes('ממ"ד') && top.tags.includes('~is=property'), row)
  check('שרת: מה שיוצא למתווך אחר בלי פרטי המוכר ובלי ההערות', !['משה אברהמי', '8887766', 'גמיש על מועד', '8264'].some((x) => JSON.stringify(top).includes(x)))
  await set(one.id, 2440000)
  check('שרת: עדכון שני מחליף את הסימון ולא מוסיף עוד אחד', JSON.parse(postRow(s, one.post.id).tags_json).filter((t) => t.startsWith('~priceat=')).length === 1)
  const twice = await Promise.all([set(one.id, 2430000), set(one.id, 2430000)])
  check('שרת: שתי לחיצות יחד מקפיצות פעם אחת', twice.map((r) => r.status).sort().join() === '200,409' && JSON.parse(postRow(s, one.post.id).bump_history_json).length === 3, twice.map((r) => r.status))
  check('שרת: נכסים אחרים לא נגעו', postRow(s, newer.post.id).price === 2500000 && postRow(s, newer.post.id).bumped_at === null)

  const posts = s.rows('community_posts').length
  const lone = await set(alone.id, 2300000)
  check('שרת: נכס שלא מפורסם מתעדכן רק ב-CRM ולא מתפרסם', lone.status === 200 && lone.data.posts.length === 0 && crmPrice(s, alone.id) === 2300000 && s.rows('community_posts').length === posts, lone.data)
  s.db.prepare('UPDATE community_posts SET deleted_at = 1 WHERE id = ?').run(newer.post.id)
  await set(newer.id, 2200000)
  check('שרת: פוסט שירד מהקהילה לא חוזר', postRow(s, newer.post.id).deleted_at === 1 && postRow(s, newer.post.id).price === 2500000)
  await set(hidden.id, 2345678)
  const veiled = await feed(tokenB)
  check('שרת: מחיר מוסתר: הפוסט הוקפץ, והמחיר לא יוצא בשום שדה', veiled[0].id === hidden.post.id && veiled[0].price === null && veiled[0].show_price === false && !JSON.stringify(veiled).includes('2345678'), veiled[0])

  // --- the raw JSON of the two public pages
  const pub = await s.call(`/api/public/property/${one.id}`, { origin: null })
  check('/p/:id: ה-JSON הגולמי בלי מספר בית, דירה, שם מוכר, טלפון והערות', pub.status === 200 && !LEAK.some((x) => pub.text.includes(x)) && !/building|apartment|seller|source_url|external/.test(pub.text), pub.text)
  check('/p/:id: שם הרחוב, "4 חדרים", "98 מ"ר" ו"קומה 3" נשארו', pub.data.property.street_name === STREET && pub.data.property.title === `דירת 4 חדרים, ${STREET}` && /4 חדרים, 98 מ"ר, קומה 3/.test(pub.data.property.description), pub.data.property)
  const share = await s.call(`/api/community/posts/${one.post.id}/buyer-share`, { method: 'POST', token: tokenB })
  const sent = await s.call(`/api/public/buyer-share/${share.data.token}`, { origin: null })
  check('/p/s/:token: ה-JSON הגולמי בלי מספר בית, דירה ופרטי מוכר, ושם הרחוב נשאר', sent.status === 200 && !LEAK.some((x) => sent.text.includes(x)) && sent.data.property.street === STREET, sent.text)
  const CASES = { 'הדקל 14א': 'הדקל', 'הרצל 8/4': 'הרצל', 'הרצל דירה 5': 'הרצל', 'הרצל 12 דירה 5': 'הרצל', 'ה-5 במאי': 'ה-5 במאי', 'ה-5 במאי 12': 'ה-5 במאי', 'צ"ג בנות': 'צ"ג בנות', 'צ"ג בנות 3': 'צ"ג בנות' }
  for (const [from, to] of Object.entries(CASES)) {
    s.db.prepare('UPDATE properties SET street_name = ?, title = ?, description = ? WHERE id = ?').run(from, 'דירת 4 חדרים', '4 חדרים, 98 מ"ר, קומה 3, ברחוב הרצל 12 דירה 5', one.id)
    s.db.prepare('UPDATE community_posts SET street = ? WHERE id = ?').run(from, one.post.id)
    const p = (await s.call(`/api/public/property/${one.id}`, { origin: null })).data.property
    const b = (await s.call(`/api/public/buyer-share/${share.data.token}`, { origin: null })).data.property
    check(`שני הדפים: "${from}" יוצא מהשרת "${to}"`, p.street_name === to && b.street === to && p.title === 'דירת 4 חדרים' && p.description === '4 חדרים, 98 מ"ר, קומה 3, ברחוב הרצל', [p.street_name, b.street, p.description])
  }
}

// ================================================================ 2. one rule in the server and in the browser
parts.unit = async () => {
  const page = await device(makeServer(), { who: 'demo' })
  await page.go('/app/community', 200)
  const STREETS = ['ה-5 במאי', 'ה-5 במאי 12', 'צ"ג בנות', 'צ"ג בנות 3', 'הדקל 14א', 'הדקל 14 א', 'הרצל 8/4', 'הרצל 12, קומה 3, דירה 5', "הרצל דירה ג'", '14 הדקל', 'כיכר 12 השבטים', 'כ"ט בנובמבר', 'רחוב 101', 'בית לחם', `${STREET} 8`, '']
  const TEXTS = ['דירת 4 חדרים', '98 מ"ר, קומה 3', 'ברחוב הרצל 12 דירה 5', 'ברחוב הדקל 14א, דירה 5, קומה 3. מרפסת 12 מ"ר', 'דירה 120 מ"ר בבניין 8 קומות', 'הדקל 14', 'מחיר 2,450,000 ₪', '']
  const mine = await import('../server/src/cleanAddress.js')
  const got = await own(page, async (base, [streets, texts]) => {
    const m = await import(`${base}/src/config/cleanAddress.ts`)
    return [streets.map((x) => m.cleanStreet(x)), texts.map((x) => m.hideNumbers(x, 'הדקל 14'))]
  }, [STREETS, TEXTS])
  const here = [STREETS.map((x) => mine.cleanStreet(x)), TEXTS.map((x) => mine.hideNumbers(x, 'הדקל 14'))]
  check('השרת והדפדפן מנקים כתובות באותה צורה בדיוק', JSON.stringify(got) === JSON.stringify(here), [got, here])
  const code = (f) => { const t = readFileSync(f, 'utf8').replace(/\r/g, ''); return t.slice(t.indexOf('/** words that only lead')).replace(/: string \| undefined \| null|\): string|: string/g, (m) => (m === '): string' ? ')' : '')) }
  check('שני קובצי הכללים זהים שורה בשורה', code('server/src/cleanAddress.js') === code('src/config/cleanAddress.ts'))
  const READ = { '2,450,000': 2450000, ' 2 450 000 ₪ ': 2450000, '6500': 6500, '\u200f2,450,000\u200e': 2450000, '0': 0, '-5': 0, '2.5': 0, 'abc': 0, '': 0, '2,450,000.50': 0 }
  const read = await own(page, async (base, list) => {
    const m = await import(`${base}/src/crm/PriceUpdate.tsx`)
    return list.map((x) => m.readPrice(x).price ?? 0)
  }, Object.keys(READ))
  Object.entries(READ).forEach(([k, v], i) => check(`קריאת מחיר: ${JSON.stringify(k)} ${v ? `הוא ${v}` : 'נדחה'}`, read[i] === v, read[i]))
  const st = await own(page, async (base, [street, hood]) => {
    const m = await import(`${base}/src/config/places.ts`)
    const [p, h] = await Promise.all([m.loadPlaces('ראשון לציון'), m.loadHoodStreets('ראשון לציון')])
    const say = (s, x = hood) => m.streetState(h, p.streets, [x], s)
    const away = Object.keys(h.of).find((s) => !h.of[s].includes(hood))
    return { spelled: [street, 'קורצ׳ק יאנוש', "יאנוש קורצ'אק", 'יאנוש קורצאק', 'קורצ"ק  יאנוש', `${street} 8`, `${street} 14א`, "יאנוש קורצ'אק 8/4", `רחוב ${street}`].map((s) => [s, say(s)]), away: say(away), none: say('רחוב שלא קיים'), other: say(street, 'קדמת ראשון'), find: [m.findStreets(p.streets, "יאנוש קורצ'אק")[0], m.findStreets(p.streets, 'קורצאק')[0]] }
  }, [STREET, HOOD])
  for (const [s, v] of st.spelled) check(`רחוב: "${s}" ברמת אליהו משויך`, v === 'ok', v)
  check('רחוב: הנעילה נשארה: רחוב של שכונה אחרת ורחוב שלא קיים נדחים', st.away === 'bad' && st.none === 'bad' && st.other === 'bad', st)
  check('רחוב: חיפוש בסדר מילים או באיות אחר מוצא את השם הרשמי', st.find.every((x) => x === STREET), st.find)
  await page.browserContext().close()
}

// ================================================================ 3. the street in the form
parts.street = async () => {
  for (const [tag, vp, mode] of [['390-day', PHONE, 'day'], ['390-night', PHONE, 'night'], ['1440-day', DESK, 'day']]) {
    const page = await device(makeServer(), { who: 'demo', vp, mode })
    const open = async (street) => {
      await page.go('/app/crm?v=properties', 300)
      await page.evaluate((st, city, hood) => localStorage.setItem('nadlanup-crm-draft-v1', JSON.stringify({ card: { kind: 'property', category: 'home', ptype: 'דירה', deal: 'sale', city, hood, street: st, houseNo: '', aptNo: '', rooms: '4', sqm: '98', price: '2450000', coopPct: 1, extras: [], notes: '' }, client: 'משה', photos: [], at: Date.now() })), street, RISHON, HOOD)
      await page.go('/app/crm?v=properties', 300)
      await page.tap('[data-act="new-card"]')
      await page.waitForSelector('[data-form="new-property"] .pl-city', { visible: true, timeout: 10000 })
      await wait(900)
    }
    const field = () => page.evaluate(() => ({ t: document.querySelector('.pl').innerText, chip: document.querySelector('[data-chip="street"]')?.dataset.name, loose: !!document.querySelector('[data-chip="street"][data-loose], [data-msg="street-loose"], [data-msg="street-unverified"]') }))
    await open('')
    await page.tap('[data-kind="street"]')
    await page.waitForSelector('[data-f="street-search"]', { visible: true, timeout: 10000 })
    await page.type('[data-f="street-search"]', 'קורצ')
    await wait(300)
    check(`${tag}: הרחוב מופיע בקבוצת הרחובות של ${HOOD}`, await page.evaluate((n) => [...document.querySelectorAll('[data-pick]')].some((e) => e.dataset.pick === n && e.dataset.g === 'main'), STREET))
    await page.evaluate((n) => [...document.querySelectorAll('[data-pick]')].find((e) => e.dataset.pick === n).click(), STREET)
    await wait(400)
    const f = await field()
    check(`${tag}: נכס חדש: אחרי הבחירה אין "לא שויך"`, f.chip === STREET && !f.loose && !f.t.includes('לא שויך'), f)
    check(`${tag}: טופס הנכס בלי גלילה אופקית`, (await page.sideways()) <= 0)
    await page.$eval('.pl', (e) => e.scrollIntoView({ block: 'center' }))
    await wait(300)
    await shot(page, `street-${tag}`)
    if (tag === '390-day') {
      for (const s of [`${STREET} 8`, "יאנוש קורצ'אק"]) {
        await open(s)
        const g = await field()
        check(`${tag}: טיוטה עם "${s}": אין "לא שויך"`, !g.loose && !g.t.includes('לא שויך'), g)
      }
      // a property that was already saved
      await page.evaluate((k, st, city, hood) => {
        localStorage.removeItem('nadlanup-crm-draft-v1')
        const v = JSON.parse(localStorage.getItem(k))
        v.crm = v.crm.map((c) => (c.id === 'c1' ? { ...c, city, area: `${city} - ${hood}`, neighborhood: hood, street: st } : c))
        localStorage.setItem(k, JSON.stringify(v))
      }, KEY, `${STREET} 8`, RISHON, HOOD)
      await page.go('/app/crm?v=properties', 500)
      await page.tap('[data-card="c1"] [data-act="edit-property"]')
      await page.waitForSelector('[data-form="edit-property"] .pl-city', { visible: true })
      await wait(900)
      const e = await field()
      check(`${tag}: עריכת נכס קיים עם מספר בית בשם הרחוב: אין "לא שויך"`, e.chip === `${STREET} 8` && !e.loose && !e.t.includes('לא שויך'), e)
    }
    check(`${tag}: אין שגיאות בדף הטופס`, page.errors.length === 0, page.errors)
    await page.browserContext().close()
  }
}

// ================================================================ 4. the demo's CRM and feed
const dialogs = (page) => page.$$eval('.modal[role="dialog"]', (els) => els.map((e) => e.getAttribute('aria-label')))
const contrast = (page, sel) =>
  page.$eval(sel, (el) => {
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const chain = []
    for (let e = el; e; e = e.parentElement) chain.unshift(getComputedStyle(e).backgroundColor)
    c.fillStyle = '#fff'
    c.fillRect(0, 0, 1, 1)
    for (const b of chain) ((c.fillStyle = b), c.fillRect(0, 0, 1, 1))
    const bg = [...c.getImageData(0, 0, 1, 1).data]
    c.fillStyle = getComputedStyle(el).color
    c.fillRect(0, 0, 1, 1)
    const fg = [...c.getImageData(0, 0, 1, 1).data]
    const l = (p) => [0.2126, 0.7152, 0.0722].reduce((s, w, i) => s + w * ((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))(p[i] / 255), 0)
    const [a, b] = [l(bg), l(fg)].sort((x, y) => y - x)
    return (a + 0.05) / (b + 0.05)
  })
for (const [tag, vp, mode] of [['390-day', PHONE, 'day'], ['390-night', PHONE, 'night'], ['1440-day', DESK, 'day']])
  parts[tag] = async () => {
    const page = await device(makeServer(), { who: 'demo', vp, mode })
    await page.go('/app/crm?v=properties', 700)
    // c1: everything there is to know, and it is up in the community. cm2: almost nothing
    await page.evaluate((k, st, city, hood) => {
      const v = JSON.parse(localStorage.getItem(k))
      const photos = ['img/hero.webp', ...v.crm.map((c) => c.image)].filter((p, i, l) => p && l.indexOf(p) === i && p !== 'img/hero.webp').slice(0, 3)
      v.crm = v.crm.map((c) =>
        c.id === 'c1' ? { ...c, title: 'דירת 4 חדרים מוארת', city, area: `${city} - ${hood}`, neighborhood: hood, street: st, houseNo: '9173', aptNo: '8264', showHouseNo: false, rooms: '4', sqm: 98, floor: '3', floors: 8, parking: 1, extras: ['ממ"ד', 'מעלית', 'מרפסת'], price: 2500000, deal: 'sale', ptype: 'דירה', category: 'home', condition: 'משופצת', coopPct: 1, desc: 'דירה מוארת עם מרפסת לכיוון מערב.\nקרובה לגן ולבית ספר.', client: 'משה אברהמי', ownerId: undefined, sellerPhone: '052-8887766', note: 'גמיש על מועד הפינוי', sourceUrl: 'https://www.yad2.co.il/realestate/item/abcd1234', image: photos[0], images: photos } : c.id === 'cm2' ? { ...c, client: 'בעל הנכס', note: '' } : c,
      )
      const mine = v.items.find((i) => i.id === 'p14')
      v.items = v.items.map((i) => (i === mine ? { ...i, sourceId: 'c1', city, title: 'דירת 4 חדרים מוארת', at: Date.now() - 3 * 864e5, bumpedAt: undefined, priceUpdatedAt: undefined, property: { ...i.property, area: `${city} - ${hood}`, street: st, houseNo: undefined, price: 2500000, showPrice: true } } : i))
      v.publishedIds = { ...v.publishedIds, c1: 'coop' }
      localStorage.setItem(k, JSON.stringify(v))
    }, KEY, STREET, RISHON, HOOD)
    const state = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY)
    await page.go('/app/crm?v=properties', 800)
    const CARD = '[data-card="c1"]'
    const card = await page.$eval(`${CARD} [data-act="update-price"]`, (b) => { const r = b.getBoundingClientRect(); const p = b.parentElement.querySelector('strong').getBoundingClientRect(); return { t: b.innerText.trim(), h: r.height, near: Math.abs(r.top + r.height / 2 - p.top - p.height / 2) } })
    check(`${tag}: "עדכון מחיר" עומד ליד המחיר בכרטיס, בגובה 44`, card.t === TAG && card.h >= 44 && card.near < 30, card)

    // --- a real tap on the card
    await page.$eval(`${CARD} .kan-meta`, (e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await wait(500)
    const at = await page.$eval(`${CARD} .kan-meta`, (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })
    await (vp === PHONE ? page.touchscreen.tap(...at) : page.mouse.click(...at))
    await page.waitForSelector('[data-details="c1"]', { visible: true, timeout: 5000 })
    await wait(500)
    const d = await page.evaluate(() => {
      const q = (s) => document.querySelector(`[data-details] ${s}`)
      const foot = [...document.querySelectorAll('.pd-act, .pd .pu-btn, .modal-head .icon-btn')].map((e) => e.getBoundingClientRect().height)
      const body = document.querySelector('.pd-body')
      return { t: document.querySelector('.modal').innerText, mine: q('[data-pd="private"]')?.innerText ?? '', out: [...document.querySelectorAll('[data-details] .pd-top, [data-details] .pd-facts')].map((e) => e.innerText).join(' '), pics: document.querySelectorAll('.pd-thumbs img').length, big: q('.pd-photo img')?.naturalWidth ?? 0, foot: Math.min(...foot), scrolls: body.scrollHeight > body.clientHeight, inView: document.querySelector('.pd-foot').getBoundingClientRect().bottom <= innerHeight + 1 }
    })
    check(`${tag}: לחיצה על הכרטיס פותחת את הפרטים: חדרים, מ"ר, קומה, חניה, תוספות, מחיר ותיאור`, ['4', '98 מ"ר', '3 מתוך 8', 'חניה אחת', 'ממ"ד', 'מעלית', 'מרפסת', '2,500,000', 'קרובה לגן', 'משופצת'].every((x) => d.t.includes(x)), d.t)
    check(`${tag}: "פרטי שלך בלבד": כתובת מלאה, מוכר, טלפון והערות, ורק שם`, ['פרטי שלך בלבד', `${STREET} 9173, דירה 8264`, 'משה אברהמי', '052-8887766', 'גמיש על מועד'].every((x) => d.mine.includes(x)) && !LEAK.some((x) => d.out.includes(x)), [d.mine, d.out])
    check(`${tag}: גלריה, "מיובא מיד 2" וסטטוס הפרסום`, d.pics > 1 && d.big > 0 && d.t.includes('מיובא מיד 2') && d.t.includes('פורסם בקהילה'), d)
    check(`${tag}: כל כפתורי הפעולה שם, בגובה 44 ומעלה, ותמיד בתצוגה`, ['עריכה', TAG, 'תמונות', 'צפייה בקהילה', 'שיתוף לקונה'].every((x) => d.t.includes(x)) && d.foot >= 44 && d.inView, d)
    check(`${tag}: בחלונית אין גלילה אופקית, אין מקף ארוך ואין "סוכן"`, (await page.sideways()) <= 0 && !/[\u2013\u2014]|סוכן/.test(d.t), await page.sideways())
    await shot(page, `details-${tag}`)
    if (vp === PHONE) {
      await page.$eval('.pd-body', (e) => (e.scrollTop = 1e6))
      await wait(200)
      await shot(page, `details-private-${tag}`)
    }
    for (const sel of ['.pd-status.is-on', '.pd-mine dt', '.pd .pu-btn']) check(`${tag}: ניגודיות קריאה (${sel})`, (await contrast(page, sel)) >= 4.5, await contrast(page, sel))
    const closed = () => until(async () => (await dialogs(page)).length === 0, 3000)
    await page.keyboard.press('Escape')
    check(`${tag}: Escape סוגר, והפוקוס חוזר לכרטיס`, (await closed()) && (await page.evaluate(() => document.activeElement?.closest('[data-card]')?.dataset.card === 'c1')) && (await page.evaluate(() => document.body.style.overflow)) !== 'hidden')
    await page.tap(`${CARD} .kan-open`)
    await page.waitForSelector('[data-details="c1"]', { visible: true })
    await wait(400)
    await page.tap('.modal-head .icon-btn')
    check(`${tag}: X סוגר`, await closed())

    // --- what is inside the card does only its own work
    for (const [name, sel, ready] of [['עריכה', '[data-act="edit-property"]', '[data-form="edit-property"]'], ['שיתוף', '[data-act="send-to-buyer"]', '.modal .sh'], ['מחיקה', '[data-act="delete-property"]', '.cf'], ['היסטוריית הקפצות', '[data-act="bump-history"]', '[data-bump-history]'], [TAG, '[data-act="update-price"]', '[data-price-window]']]) {
      await page.tap(`${CARD} ${sel}`)
      await page.waitForSelector(ready, { visible: true, timeout: 5000 })
      await wait(350)
      // a press inside a window that the card opened is not a press on the card either
      await page.$eval(ready, (e) => e.click())
      await wait(150)
      check(`${tag}: "${name}" בכרטיס פותח רק את שלו, בלי חלונית הפרטים`, !(await page.has('[data-details]')) && (await dialogs(page)).length === 1, await dialogs(page))
      await page.keyboard.press('Escape')
      await closed()
    }
    await page.tap('[data-card="cm2"] .kan-publish')
    await page.waitForSelector('.publish-wrap', { visible: true })
    await wait(350)
    check(`${tag}: "פרסום בקהילה" בכרטיס פותח רק את הפרסום`, !(await page.has('[data-details]')) && (await dialogs(page)).length === 1)
    await page.keyboard.press('Escape')
    await closed()

    // --- a property with almost nothing
    await page.tap('[data-card="cm2"] .kan-open')
    await page.waitForSelector('[data-details="cm2"]', { visible: true })
    await wait(450)
    const bare = await page.evaluate(() => ({ gallery: !!document.querySelector('[data-pd="gallery"]'), desc: !!document.querySelector('[data-pd="desc"]'), mine: !!document.querySelector('[data-pd="private"]'), empty: [...document.querySelectorAll('.pd dd, .pd section, .pd dl')].filter((e) => !e.innerText.trim()).length, t: document.querySelector('.pd').innerText }))
    check(`${tag}: נכס עם מעט פרטים: בלי גלריה, תיאור, פרטי מוכר או קוביות ריקות`, !bare.gallery && !bare.desc && !bare.mine && !bare.empty && !/undefined|null|NaN/.test(bare.t) && bare.t.includes('לא פורסם בקהילה'), bare)
    await page.tap('[data-act="pd-publish"]')
    await page.waitForSelector('.publish-wrap', { visible: true })
    await wait(600)
    check(`${tag}: פרסום מתוך החלונית: רק חלון הפרסום נשאר`, (await dialogs(page)).join() === 'פרסום בקהילה', await dialogs(page))
    await page.keyboard.press('Escape')
    await closed()
    for (const [name, act, ready] of [['עריכה', 'pd-edit', '[data-form="edit-property"]'], ['שיתוף לקונה', 'pd-send', '.modal .sh']]) {
      await page.tap(`${CARD} .kan-open`)
      await page.waitForSelector('[data-details="c1"]', { visible: true })
      await wait(350)
      await page.tap(`[data-act="${act}"]`)
      await page.waitForSelector(ready, { visible: true, timeout: 5000 })
      await wait(600)
      check(`${tag}: ${name} מתוך החלונית: חלון אחד בלבד`, (await dialogs(page)).length === 1 && !(await page.has('[data-details]')), await dialogs(page))
      await page.keyboard.press('Escape')
      check(`${tag}: ${name}: אחרי סגירה הדף חוזר להיגלל`, (await closed()) && (await page.evaluate(() => document.body.style.overflow)) !== 'hidden')
    }

    // --- the new price, out of the details
    await page.tap(`${CARD} .kan-open`)
    await page.waitForSelector('[data-details="c1"]', { visible: true })
    await wait(350)
    await page.tap('[data-details] [data-act="update-price"]')
    await page.waitForSelector('[data-price-window="c1"]', { visible: true })
    await wait(600)
    const w = await page.evaluate(() => ({ t: document.querySelector('[data-price-window]').innerText, at: document.activeElement?.dataset.f }))
    check(`${tag}: מעבר ל"עדכון מחיר": חלון אחד, המחיר הנוכחי, ההסבר על ההקפצה והפוקוס בשדה`, (await dialogs(page)).join() === TAG && w.t.includes('2,500,000') && w.t.includes(`הפוסט בקהילה יעודכן ויוקפץ לראש הפיד עם תגית "${TAG}"`) && w.at === 'new-price', [w, await dialogs(page)])
    const paste = (v) => page.$eval('[data-f="new-price"]', (e, x) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, x); e.dispatchEvent(new Event('input', { bubbles: true })) }, v)
    for (const [bad, why] of [['', 'כותבים מחיר'], ['0', 'גדול מ-0'], ['2.5', 'מספר שלם'], ['2,500,000', 'זה כבר המחיר']]) {
      await paste(bad)
      await page.tap('[data-act="save-price"]')
      await wait(120)
      const err = await page.words('[data-err="price"]')
      check(`${tag}: "${bad}" נדחה עם הסבר ליד השדה, ושום דבר לא נשמר`, err.includes(why) && (await state()).crm.find((c) => c.id === 'c1').price === 2500000, err)
    }
    await paste('2 450 000')
    await wait(150)
    check(`${tag}: מחיר שהודבק עם רווחים מוצג עם פסיקים, והשגיאה נעלמת`, (await page.$eval('[data-f="new-price"]', (e) => e.value)) === '2,450,000' && !(await page.has('[data-err="price"]')))
    check(`${tag}: חלון המחיר בלי גלילה אופקית`, (await page.sideways()) <= 0)
    await shot(page, `price-${tag}`)
    await page.tap('[data-act="save-price"]')
    check(`${tag}: אחרי השמירה החלון נסגר והכרטיס מראה את המחיר החדש`, (await closed()) && digits(await page.words(`${CARD} .kan-price strong`)) === '2450000', await page.words(`${CARD} .kan-price`))
    // a property that is not in the community
    const n = (await state()).items.length
    await page.tap('[data-card="cm2"] [data-act="update-price"]')
    await page.waitForSelector('[data-price-window="cm2"]', { visible: true })
    await wait(300)
    const quiet = !(await page.has('[data-note="lift"]'))
    await paste('1,190,000')
    await page.tap('[data-act="save-price"]')
    await closed()
    const after = await state()
    check(`${tag}: נכס שלא מפורסם: בלי הסבר על הקפצה, מתעדכן רק ב-CRM ולא מתפרסם`, quiet && after.crm.find((c) => c.id === 'cm2').price === 1190000 && after.items.length === n && !after.publishedIds.cm2)

    // --- the feed
    await page.go('/app/community', 900)
    const top = await page.evaluate(() => { const a = document.querySelector('.ci-list article'); return { id: a.id, tag: a.querySelector('[data-price-updated]')?.textContent.trim(), price: a.querySelector('.fb-facts strong')?.textContent } })
    check(`${tag}: הפוסט בראש הפיד עם "${TAG}" והמחיר החדש`, top.id === 'ci-p14' && top.tag === TAG && digits(top.price) === '2450000', top)
    check(`${tag}: התגית קריאה, והפיד בלי גלילה אופקית`, (await contrast(page, '#ci-p14 [data-price-updated]')) >= 4.5 && (await page.sideways()) <= 0, await contrast(page, '#ci-p14 [data-price-updated]'))
    await page.$eval('#ci-p14', (a) => window.scrollTo({ top: a.getBoundingClientRect().top + scrollY - 90 }))
    await wait(500)
    await shot(page, `feed-${tag}`)
    check(`${tag}: אין שגיאות בדף`, page.errors.length === 0, page.errors)
    await page.browserContext().close()
  }

// ================================================================ 5. a signed-in broker, over the server's own code
parts.signed = async () => {
  const s = makeServer()
  const token = await s.signIn(A.email)
  const tokenB = await s.signIn(B.email)
  const one = await seed(s, token)
  const hidden = await seed(s, token, { show: 0, title: 'דירה עם מחיר מוסתר' })
  s.db.prepare('UPDATE community_posts SET created_at = created_at - 7200000').run()
  const later = await seed(s, token, { title: 'דירה חדשה יותר' })
  const page = await device(s, { token })
  await page.go('/app/crm?v=properties', 1500)
  const reprice = async (id, sum) => {
    await page.tap(`[data-card="${id}"] .kan-open`)
    await page.waitForSelector(`[data-details="${id}"]`, { visible: true })
    await wait(350)
    const t = await page.words('.modal')
    await page.tap('[data-details] [data-act="update-price"]')
    await page.waitForSelector(`[data-price-window="${id}"]`, { visible: true })
    await wait(400)
    const note = await page.words('[data-price-window]')
    await page.type('[data-f="new-price"]', sum)
    await page.tap('[data-act="save-price"]')
    await until(async () => (await dialogs(page)).length === 0, 5000)
    return [t, note]
  }
  const order = () => page.$$eval('[data-card]', (els) => els.map((e) => e.dataset.card).join())
  const was = await order()
  s.log.length = 0
  const [words] = await reprice(one.id, '2,450,000')
  await wait(700)
  check('מחובר: החלונית מציגה את פרטי הנכס מהשרת, כולל הפרטיים', ['משה אברהמי', '052-8887766', 'פרטי שלך בלבד', 'פורסם בקהילה'].every((x) => words.includes(x)), words)
  const writes = s.log.filter((l) => l.method !== 'GET' && l.method !== 'OPTIONS').map((l) => l.method + ' ' + l.path)
  check('מחובר: בקשה אחת בלבד לשרת, בלי שמירה כפולה', writes.join() === `POST /api/crm/properties/${one.id}/price`, writes)
  check('מחובר: המחיר נשמר ב-CRM ובפוסט, והכרטיס נשאר במקומו בלוח', crmPrice(s, one.id) === 2450000 && postRow(s, one.post.id).price === 2450000 && digits(await page.words(`[data-card="${one.id}"] .kan-price strong`)) === '2450000' && (await order()) === was)
  const b = await device(s, { me: B, token: tokenB })
  await b.go('/app/community', 1300)
  const top = await b.evaluate(() => { const a = document.querySelector('.ci-list article'); return { id: a.id, tag: a.querySelector('[data-price-updated]')?.textContent.trim(), t: a.innerText } })
  check(`מחובר: מתווך אחר רואה את הפוסט ראשון, עם "${TAG}"`, top.id === `ci-${one.post.id}` && top.tag === TAG && top.t.includes('2,450,000'), top)
  await b.browserContext().close()
  live = s
  const [, note] = await reprice(hidden.id, '2345678')
  check('מחובר: מחיר מוסתר: ההסבר אומר שהוא יישאר מוסתר', note.includes('יישאר מוסתר'), note)
  const c = await device(s, { me: B, token: tokenB, vp: DESK })
  await c.go('/app/community', 1300)
  const veil = await c.evaluate(() => ({ first: document.querySelector('.ci-list article').id, tag: document.querySelector('.ci-list article [data-price-updated]')?.textContent.trim(), html: document.documentElement.outerHTML }))
  check('מחובר: מחיר מוסתר: הפוסט הוקפץ עם התגית, והמחיר לא נמצא בדף של מתווך אחר', veil.first === `ci-${hidden.post.id}` && veil.tag === TAG && !/2345678|2,345,678/.test(veil.html), [veil.first, veil.tag])
  await c.browserContext().close()
  // the server does not answer: it is said at the field, and the price stays
  const real = s.fetch
  s.fetch = async (r) => (r.url.endsWith('/price') && r.method === 'POST' ? new Response('{}', { status: 500, headers: { 'content-type': 'application/json', 'access-control-allow-origin': 'http://localhost:5240' } }) : real(r))
  await page.tap(`[data-card="${later.id}"] [data-act="update-price"]`)
  await page.waitForSelector('[data-price-window]', { visible: true })
  await wait(300)
  await page.type('[data-f="new-price"]', '2100000')
  await page.tap('[data-act="save-price"]')
  await wait(500)
  check('מחובר: השרת לא ענה: החלון נשאר עם הסבר, והמחיר לא השתנה', (await page.words('[data-err="price"]')).includes('המחיר לא עודכן') && digits(await page.words(`[data-card="${later.id}"] .kan-price strong`)) === '2500000')
  s.fetch = real
  check('מחובר: אין שגיאות בדף', page.errors.length === 0, page.errors)
  await page.browserContext().close()
}

const chosen = Object.keys(parts).filter((x) => want.includes(x))
await new Promise((ok, no) => door.once('error', no).listen(8787, 'localhost', ok))
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
// the dev server may still be cold after a build: one page is opened before anything is measured
const first = await browser.newPage()
await first.goto(green + '/app/crm?v=properties', { waitUntil: 'domcontentloaded', timeout: 60000 })
await first.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 90000 })
await first.close()
// three lanes: every part has a browser context and a server of its own, so they do not touch each other
const lanes = [['server', 'unit', 'street', 'signed'], ['390-day', '1440-day'], ['390-night']]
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
