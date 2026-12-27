// פרומפט 98: שליפת פרטי מודעה מקישור של יד 2 דרך Bright Data, והתג "מיובא מיד 2".
// פרומפט 99: זמני ההמתנה, קוד אבחון קצר (diag) בכל כישלון, שורת לוג אחת בטוחה לכל שליפה, והתג בחלק העליון.
// Bright Data לא נקרא כאן באמת: fetch של הבדיקה עונה במקומו, עם דף שבנוי כמו __NEXT_DATA__ של מודעה ביד 2.
// אף קרדיט לא נשרף, ושום בקשה לא יוצאת ליד 2, לשרת החי או ל-D1.
// מה נבדק:
//  server  הקוד האמיתי של השרת מעל מסד נתונים בזיכרון: 401 לאורח, 400 לכל קישור שאינו מודעה של יד 2 (לפני שפונים
//          החוצה), כפילות מוקדמת בלי קריאה החוצה, 503 בלי מפתח, 429 אחרי 20 בשעה, תשובה מיידית (200) ותשובה
//          מאוחרת (202 ואז snapshot), חילוץ מלא של מכירה והשכרה, ואפס דליפה של הדף, המפרסם, התמונות או המפתח.
//  fall    נפילה רגועה לכרטיס הביניים של פרומפט 97: בלי מפתח, שליפה שנכשלה, מודעה שנמחקה, כפילות, ביטול,
//          הדבקה חדשה באמצע, ומצב הדגמה.
//  ui      הזרימה המלאה ב-390 (יום ולילה) וב-1440: קישור -> טעינה -> תצוגה מקדימה מלאה עם "מיובא מיד 2" -> שמירה ->
//          התג בכרטיס הנכס ב-CRM. הצילומים נשמרים כאן.
// הרצה: node --no-warnings scripts/prompt98-check.mjs [תיקייה]   PART=server,fall,ui
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')
const { readRecord, adObject, WAITS } = await import('../server/src/yad2fetch.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-98'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'server,fall,ui').split(',')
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
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }

// ---------------------------------------------------------------- the ads of this check (every detail is made up)
const KEY = 'bd-check-KEY-do-not-leak-98'
const TOKEN = 'p98adTok3n'
const CLEAN = `https://www.yad2.co.il/realestate/item/${TOKEN}`
const DIRTY = `https://m.yad2.co.il/realestate/item/${TOKEN}/?utm_source=whatsapp&fbclid=AbC123#gallery`
const RENT = 'https://www.yad2.co.il/realestate/item/p98rentTok'
const SHORT = 'https://www.yad2.co.il/s/Qw8eRt2'
const SELLER = 'משה אברהמי'
const SELLER_PHONE = '052-8887766'
const AD_TEXT = `דירה להשכרה בחיפה
3 חדרים
5,200 ש"ח לחודש`
/** the page of an ad, the way Yad2 builds it: the ad is one of the queries inside __NEXT_DATA__ */
const pageOf = (ad) =>
  `<!doctype html><html lang="he"><head><title>x</title></head><body><div id="__next">page of the ad</div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: { pageProps: { dehydratedState: { queries: [{ queryKey: ['feed'], state: { data: { items: [1, 2, 3] } } }, { queryKey: ['item', 'x'], state: { data: ad } }] } } },
    page: '/realestate/item/[token]',
  })}</script></body></html>`
const SALE_AD = {
  token: TOKEN,
  subcategoryId: 1,
  price: 1690000,
  address: { city: { text: 'חיפה', id: '4000' }, area: { text: 'חיפה והסביבה' }, neighborhood: { text: 'נווה שאנן' }, street: { text: 'הגליל', id: '512' }, house: { number: 20, floor: 3 }, coords: { lat: 32.78, lon: 35.01 } },
  additionalDetails: { property: { text: 'דירה', id: 1 }, roomsCount: 4, squareMeter: 98, squareMeterBuild: 104, buildingTopFloor: 6, parkingSpacesCount: 1, balconiesCount: 1 },
  inProperty: { includeAirconditioner: true, includeSecurityRoom: true, includeElevator: true, includeBalcony: true, isRenovated: true, includeBars: true, includeFurniture: false, includeBoiler: true, includeShelter: false, includeWarehouse: false },
  metaData: { description: `דירה מוארת ושקטה עם נוף פתוח לים, משופצת מהיסוד.\nלפרטים: ${SELLER_PHONE} או +972-52-8887766, seller@example.com`, images: ['https://img.yad2.co.il/Pic/202612/a1.jpeg', 'https://img.yad2.co.il/Pic/202612/a2.jpeg'], coverImage: 'https://img.yad2.co.il/Pic/202612/cover.jpeg' },
  customer: { name: SELLER, phone: SELLER_PHONE, agencyName: 'תיווך אברהמי', id: 778899 },
}
const RENT_AD = {
  token: 'p98rentTok',
  subcategoryId: 2,
  price: '5,200',
  address: { city: { text: 'תל אביב יפו' }, neighborhood: { text: 'פלורנטין' }, street: { id: '904' }, house: { floor: 0 } },
  additionalDetails: { property: { text: 'דירת גן' }, roomsCount: 2.5, squareMeterBuild: 60, buildingTopFloor: 4, parkingSpacesCount: 0 },
  inProperty: { includeFurniture: true, includeShelter: true, includeAirconditioner: false, includeElevator: false },
  metaData: { description: 'דירת גן מרוהטת, כניסה מיידית.', images: ['https://img.yad2.co.il/Pic/202612/r1.jpeg'] },
  customer: { name: 'דנה שכירות', phone: '03-5551234' },
}
const SALE_REC = { url: CLEAN, final_url: `${CLEAN}?opened-from=feed`, page_title: 'דירה למכירה בחיפה, נווה שאנן | יד2', markdown: `# דירה למכירה\n${SELLER} ${SELLER_PHONE}`, page_html: pageOf(SALE_AD) }
const RENT_REC = { url: RENT, final_url: RENT, page_title: 'דירת גן להשכרה בתל אביב יפו | יד2', markdown: 'דירת גן להשכרה', page_html: pageOf(RENT_AD) }
/** everything that must never come back from the server or be drawn on the page */
const SECRET = [KEY, 'page_html', '__NEXT_DATA__', '__next', 'customer', SELLER, 'אברהמי', '8887766', '5551234', 'seller@example.com', 'img.yad2', 'coverImage', 'images', 'coords', 'snapshot']
const leaks = (text) => SECRET.filter((x) => text.includes(x))

// ---------------------------------------------------------------- Bright Data, answered here (no credit is spent)
const realFetch = globalThis.fetch
// the one line the Worker writes for each bringing is kept here instead of being printed
const lines = []
const print = console.log
console.log = (...a) => (String(a[0]).startsWith('yad2-fetch ') ? lines.push(a.map(String).join(' ')) : print(...a))
const bd = { calls: [], direct: [], mode: 'sync', delay: 0, rec: SALE_REC, polls: 0 }
const reply = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url
  if (/yad2\.co\.il/i.test(new URL(url).host)) {
    bd.direct.push(url)
    throw new Error('the check never opens Yad2')
  }
  if (!url.startsWith('https://api.brightdata.com/')) return realFetch(input, init)
  bd.calls.push({ url, method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body ?? '' })
  if (bd.delay) await sleep(bd.delay)
  if (bd.mode === 'hang') return new Promise((_, no) => init.signal?.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError'))))
  if (bd.mode === 'code') return new Response(bd.say, { status: bd.code })
  if (bd.mode === 'throw') throw new Error(`network is down, key ${KEY}`)
  if (bd.mode === 'error') return reply({ error: `bad key ${KEY}` }, 500)
  if (bd.mode === 'gone') return reply([{ url: CLEAN, error: 'Page not found', error_code: 'dead_page' }])
  if (url.includes('/snapshot/')) {
    bd.polls++
    if (bd.mode === 'never') return reply({ status: 'building', message: 'Snapshot is building, try again in 10s' }, bd.polls % 2 ? 202 : 409)
    return bd.polls < 2 ? reply({ status: 'running', message: 'Snapshot is not ready yet' }, 202) : reply([bd.rec])
  }
  if (bd.mode === 'async' || bd.mode === 'never') return reply({ snapshot_id: 's_m98abc123' }, 202)
  return reply(bd.mode === 'object' ? bd.rec : [bd.rec])
}
const bdSet = (over = {}) => Object.assign(bd, { mode: 'sync', delay: 0, rec: SALE_REC, polls: 0, code: 0, say: '' }, over)

// ---------------------------------------------------------------- the server: its real code over a database in memory
function makeServer() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('server/schema.sql', 'utf8'))
  const env = {
    TEST_MODE: '1',
    SITE_URL: 'http://localhost:5240/NADLANIL-DEMO/green',
    SHARE_URL: 'https://api.nadlanup.co.il',
    MAIL_FROM: 'test@test.local',
    MAIL_NAME: 'NadlanUP',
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
  const s = { db, env, down: false, seen: [], rows: (t) => db.prepare(`SELECT * FROM ${t}`).all() }
  s.fetch = (request) => worker.fetch(request, env, { waitUntil: () => {} })
  s.call = async (path, { method = 'GET', body, token, origin = 'http://localhost:5240' } = {}) => {
    const headers = { ...(origin ? { origin } : {}), 'user-agent': 'Mozilla/5.0 check', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }
    const res = await s.fetch(new Request('http://localhost:8787' + path, { method, headers, redirect: 'manual', ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }))
    const text = await res.text()
    let data = null
    try {
      data = JSON.parse(text)
    } catch {
      /* not JSON */
    }
    return { status: res.status, data, text }
  }
  s.signIn = async (email) => {
    await s.call('/api/test/rate', { method: 'DELETE' })
    await s.call('/api/login', { method: 'POST', body: { email } })
    const code = s.rows('outbox').filter((m) => m.to_email === email).at(-1)?.subject.match(/^(\d{6})/)?.[1]
    return (await s.call('/api/session', { method: 'POST', body: { email, code } })).data?.token
  }
  s.member = (m) => db.prepare('INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(m.id, m.name, m.phone, m.email, m.license, 'solo', '', '["חיפה"]', '', 'approved', Date.now(), '')
  s.props = (memberId) => db.prepare('SELECT * FROM properties WHERE member_id = ? ORDER BY created_at, rowid').all(memberId)
  return s
}

const A = { id: '98a0000000000001', name: 'רון לוי', phone: '050-555-0142', email: 'ron98@example.com', license: '4455667' }
const B = { id: '98a0000000000002', name: 'דנה כהן', phone: '052-777-0011', email: 'dana98@example.com', license: '9988776' }
const propBody = (over = {}) => ({ title: 'דירת 4 חדרים בחיפה', deal_type: 'sale', category: 'home', property_type: 'דירה', city_name: 'חיפה', neighborhood_name: 'נווה שאנן', street_name: 'הגליל', rooms: 4, sqm: 98, price: 1690000, floor: '3', total_floors: 6, features: ['מעלית'], description: 'דירה מוארת', ...over })
const FETCH = '/api/crm/properties/yad2-fetch'

/** a browser of its own. `who`: 'member' (signed in as A, an empty CRM on the server above) or 'demo'. */
async function device(s, { who = 'member', token = '', vp = PHONE, mode = 'day' } = {}) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  page.errors = []
  page.calls = []
  page.outside = []
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  page.on('dialog', (d) => {
    page.errors.push('dialog: ' + d.message())
    void d.dismiss()
  })
  await page.setRequestInterception(true)
  page.on('request', async (req) => {
    const url = new URL(req.url())
    if (/yad2\.co\.il/i.test(url.host)) {
      page.outside.push(req.url())
      return req.abort().catch(() => {})
    }
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    const method = req.method()
    if (method !== 'OPTIONS') page.calls.push({ method, path: url.pathname, body: req.postData() ?? '' })
    const res = await s.fetch(new Request(req.url(), { method, headers: req.headers(), ...(req.postData() ? { body: req.postData() } : {}) }))
    const headers = {}
    res.headers.forEach((v, k) => (headers[k] = v))
    return req.respond({ status: res.status, headers, body: await res.text() }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.who === 'demo') localStorage.setItem('nadlanup-demo-v1', '1')
    if (o.who === 'member') localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: o.token, member: o.me, staff: null }))
    localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
    // the clipboard of this check: null = the browser refuses, a string = what is on it
    window.__clip = null
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: () => (window.__clip === null ? Promise.reject(new Error('blocked')) : Promise.resolve(window.__clip)), writeText: () => Promise.resolve() } })
  }, { who, mode, token, me: { ...A, work: 'solo', office_name: '', cities: ['חיפה'], areas: '', status: 'approved', license_status: '', registry_name: '' } })
  page.go = async (path, ms = 1500) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
    await wait(ms)
  }
  page.sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  page.tap = async (sel) => {
    await page.waitForSelector(sel, { visible: true, timeout: 10000 })
    await page.$eval(sel, (e) => e.click())
  }
  page.clip = (v) => page.evaluate((x) => void (window.__clip = x), v)
  const write = (el, v, asPaste) => {
    if (asPaste) el.dispatchEvent(new Event('paste', { bubbles: true }))
    Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  /** a paste by hand into the smart box (the paste event, then the new value) */
  page.paste = (v) => page.$eval('[data-smart]', write, v, true)
  /** typing: the value changes with no paste before it */
  page.type2 = (sel, v) => page.$eval(sel, write, v, false)
  page.txt = (sel) => page.$eval(sel, (e) => e.innerText.trim()).catch(() => '')
  page.step = () => page.$eval('[data-yad2-import]', (e) => e.dataset.step).catch(() => '')
  page.until = async (step, ms = 3000) => {
    await page.waitForSelector(`[data-yad2-import][data-step="${step}"]`, { timeout: ms }).catch(() => {})
    await wait(500)
    return (await page.step()) === step
  }
  page.openImport = async () => {
    await page.tap('[data-act="yad2-import"]')
    await page.waitForSelector('[data-yad2-import][data-step="paste"]', { visible: true, timeout: 10000 })
    await wait(450)
  }
  page.form = () => page.$$eval('[data-yad2-import] [data-form] [data-f]', (els) => Object.fromEntries(els.filter((e) => 'value' in e && e.tagName !== 'BUTTON').map((e) => [e.dataset.f, e.value])))
  page.red = () => page.$$eval('[data-yad2-import] [role="alert"], [data-yad2-import] .y2-err, [data-yad2-import] .y2-fail', (els) => els.map((e) => e.innerText))
  return page
}
const CRM = '/app/crm?v=properties'
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` })
const signed = async (withKey = true) => {
  const s = makeServer()
  if (withKey) s.env.BRIGHTDATA_API_KEY = KEY
  s.env.BRIGHTDATA_POLL_MS = '60'
  s.env.BRIGHTDATA_POLL_FOR_MS = '400'
  s.member(A)
  s.member(B)
  return { s, token: await s.signIn(A.email), tokenB: await s.signIn(B.email) }
}

const parts = {}
// ================================================================ the server
parts.server = async () => {
  const logged = []
  const keep = { log: console.log, error: console.error, warn: console.warn }
  console.error = (...a) => logged.push(a.map(String).join(' '))
  console.warn = (...a) => logged.push(a.map(String).join(' '))
  const all = []
  let { s, token, tokenB } = await signed(false)
  const ask = async (body, t = token) => {
    const r = await s.call(FETCH, { method: 'POST', token: t, body })
    all.push(r.text)
    return r
  }

  // --- who may ask, and for what
  bdSet()
  let r = await s.call(FETCH, { method: 'POST', body: { url: CLEAN } })
  check('אורח בלי session: 401, ושום פנייה החוצה', r.status === 401 && bd.calls.length === 0, [r.status, bd.calls.length])
  r = await s.call(FETCH, { method: 'GET', token })
  check('GET במקום POST: לא נענה כשליפה', r.status === 404 && bd.calls.length === 0, r.status)
  r = await ask({ url: CLEAN })
  check('בלי BRIGHTDATA_API_KEY: 503 מסודר { ok: false, reason: "unavailable" }, בלי קריסה ובלי פנייה החוצה', r.status === 503 && r.data?.ok === false && r.data?.reason === 'unavailable' && bd.calls.length === 0, [r.status, r.data])
  s.env.BRIGHTDATA_API_KEY = KEY
  for (const [name, url] of [
    ['אתר אחר', 'https://www.madlan.co.il/listings/abcd1234'],
    ['דומיין מתחזה', `https://yad2.co.il.evil.com/realestate/item/${TOKEN}`],
    ['כתובת פנימית', 'http://169.254.169.254/latest/meta-data/'],
    ['localhost', 'http://localhost:8787/api/admin'],
    ['משתמש בכתובת', `https://www.yad2.co.il@evil.com/realestate/item/${TOKEN}`],
    ['פורט', `https://www.yad2.co.il:8443/realestate/item/${TOKEN}`],
    ['http', `http://www.yad2.co.il/realestate/item/${TOKEN}`],
    ['רשימת מודעות', 'https://www.yad2.co.il/realestate/forsale?city=4000'],
    ['קישור קצר עם ".."', 'https://www.yad2.co.il/s/../api/x'],
    ['file:', 'file:///etc/passwd'],
    ['ריק', ''],
    ['לא מחרוזת', { a: 1 }],
  ]) {
    r = await ask({ url })
    check(`SSRF, ${name}: 400 לפני שפונים החוצה`, r.status === 400 && bd.calls.length === 0, [r.status, bd.calls.length])
  }

  // --- a whole ad for sale, answered at once
  bdSet()
  r = await ask({ url: DIRTY })
  const ad = r.data?.ad ?? {}
  check('מכירה, תשובה מיידית (200): השליפה הצליחה', r.status === 200 && r.data?.ok === true, [r.status, r.data?.reason])
  const call0 = bd.calls[0] ?? {}
  check('הפנייה ל-Bright Data: POST לכתובת הנכונה, עם המפתח בכותרת ורק הקישור הנקי של יד 2 בגוף', bd.calls.length === 1 && call0.method === 'POST' && call0.url === 'https://api.brightdata.com/datasets/v3/scrape?dataset_id=gd_m6gjtfmeh43we6cqc&notify=false&include_errors=true' && call0.headers.authorization === `Bearer ${KEY}` && call0.headers['content-type'] === 'application/json' && call0.body === JSON.stringify({ input: [{ url: CLEAN, country: 'IL' }] }), [bd.calls.length, call0.url, call0.body])
  check('מכירה: סוג עסקה, סוג נכס, עיר, שכונה ורחוב', ad.deal_type === 'sale' && ad.category === 'home' && ad.property_type === 'דירה' && ad.city_name === 'חיפה' && ad.neighborhood_name === 'נווה שאנן' && ad.street_name === 'הגליל', ad)
  check('מכירה: מחיר, חדרים, מ"ר, קומה, מתוך כמה קומות וחניות', ad.price === 1690000 && ad.rooms === 4 && ad.sqm === 98 && ad.floor === '3' && ad.total_floors === 6 && ad.parking === 1, ad)
  check('מכירה: התוספות מדויקות (רק מה שמסומן במודעה, ועוד חניה ממספר החניות)', JSON.stringify([...(ad.features ?? [])].sort()) === JSON.stringify(['דוד שמש', 'חניה', 'מזגן', 'מעלית', 'מרפסת', 'משופצת', 'ממ"ד', 'סורגים'].sort()), ad.features)
  check('מכירה: התיאור הגיע, בלי אף מספר טלפון ובלי כתובת מייל', /דירה מוארת ושקטה/.test(ad.description) && !/\d{3}[-\s]?\d{4}/.test(ad.description) && !ad.description.includes('@'), ad.description)
  check('מכירה: המקור הוא הקישור הנקי של המודעה (בלי opened-from), ואין כפילות', r.data.source_url === CLEAN && r.data.duplicate === null, [r.data.source_url, r.data.duplicate])
  check('התשובה מכילה רק את השדות המותרים', JSON.stringify(Object.keys(r.data).sort()) === JSON.stringify(['ad', 'duplicate', 'ok', 'source_url']) && JSON.stringify(Object.keys(ad).sort()) === JSON.stringify(['category', 'city_name', 'deal_type', 'description', 'features', 'floor', 'neighborhood_name', 'parking', 'price', 'property_type', 'rooms', 'sqm', 'street_name', 'total_floors']), [Object.keys(r.data), Object.keys(ad)])
  check('אפס דליפה: בלי הדף הגולמי, בלי המפרסם, בלי תמונות של יד 2 ובלי המפתח', leaks(r.text).length === 0, leaks(r.text))

  // --- an ad for rent, answered late (202, then the snapshot)
  bdSet({ mode: 'async', rec: RENT_REC })
  bd.calls.length = 0
  r = await ask({ url: RENT })
  const rent = r.data?.ad ?? {}
  check('השכרה, תשובה מאוחרת: 202 עם snapshot_id, ואז GET ל-snapshot עד שהוא מוכן', r.status === 200 && r.data?.ok === true && bd.calls.length === 3 && bd.calls[1].method === 'GET' && bd.calls[1].url === 'https://api.brightdata.com/datasets/v3/snapshot/s_m98abc123?format=json' && bd.calls[1].headers.authorization === `Bearer ${KEY}`, [r.status, r.data?.reason, bd.calls.map((c) => c.url)])
  check('השכרה: זוהתה כהשכרה (מהכותרת ומהמספר של המודעה, בלי /rent בכתובת)', rent.deal_type === 'rent', rent.deal_type)
  check('השכרה: עיר, שכונה, רחוב ריק כשיש רק מזהה, סוג הנכס', rent.city_name === 'תל אביב יפו' && rent.neighborhood_name === 'פלורנטין' && rent.street_name === '' && rent.property_type === 'דירת גן', rent)
  check('השכרה: מחיר שנכתב עם פסיק, חצי חדר, מ"ר בנוי כשאין מ"ר, קומת קרקע, בלי חניה', rent.price === 5200 && rent.rooms === 2.5 && rent.sqm === 60 && rent.floor === 'קרקע' && rent.total_floors === 4 && rent.parking === 0, rent)
  check('השכרה: תוספות מדויקות (ריהוט ומקלט בלבד)', JSON.stringify([...(rent.features ?? [])].sort()) === JSON.stringify(['מקלט', 'ריהוט'].sort()), rent.features)
  check('השכרה: אפס דליפה', leaks(r.text).length === 0, leaks(r.text))
  // the three signs of the deal, each alone
  const dealOf = (over, adOver = {}) => readRecord({ final_url: CLEAN, page_title: '', markdown: '', ...over, page_html: pageOf({ ...SALE_AD, subcategoryId: undefined, ...adOver }) }).ad?.deal_type
  check('סוג עסקה: /rent בכתובת מכריע גם מול כותרת של מכירה', dealOf({ final_url: 'https://www.yad2.co.il/realestate/item/rent/abcd1234', page_title: 'למכירה' }) === 'rent')
  check('סוג עסקה: "להשכרה" בכותרת לבדה, המספר של המודעה לבדו, ובלי אף סימן (מכירה)', dealOf({ page_title: 'דירה להשכרה' }) === 'rent' && dealOf({}, { subcategoryId: 2 }) === 'rent' && dealOf({}) === 'sale')
  check('דף בלי __NEXT_DATA__ ודף עם JSON שבור: לא נמצאה מודעה, בלי קריסה', adObject('<html><body>nothing</body></html>') === null && adObject('<script id="__NEXT_DATA__">{broken</script>') === null && adObject(undefined) === null)

  // --- a single object instead of a list, and the page's own words when there is no ad inside the page
  bdSet({ mode: 'object' })
  r = await ask({ url: CLEAN, force: true })
  check('תשובה של אובייקט אחד (לא מערך): נקראת באותה צורה', r.status === 200 && r.data?.ad?.city_name === 'חיפה', [r.status, r.data?.reason])
  bdSet({ rec: { url: CLEAN, final_url: CLEAN, page_title: 'דירה להשכרה', markdown: `${AD_TEXT}\nלפרטים ${SELLER_PHONE}` } })
  r = await ask({ url: CLEAN, force: true })
  check('אין __NEXT_DATA__: חוזר הטקסט של הדף לפרסר הקיים, בלי טלפון', r.status === 200 && r.data?.ok === true && !r.data.ad && /3 חדרים/.test(r.data.text) && !r.data.text.includes('8887766'), [r.status, r.data])

  // --- the ad is gone, the provider fails
  bdSet({ mode: 'gone' })
  r = await ask({ url: CLEAN, force: true })
  check('מודעה שנמחקה (רשומת שגיאה בלי דף): { ok: false, reason: "not_found" }', r.status === 404 && r.data?.ok === false && r.data?.reason === 'not_found', [r.status, r.data])
  bdSet({ rec: { ...SALE_REC, final_url: 'https://www.yad2.co.il/realestate/forsale' } })
  r = await ask({ url: CLEAN, force: true })
  check('המודעה הופנתה לרשימת מודעות: not_found, והפרטים של הדף לא חוזרים', r.status === 404 && r.data?.reason === 'not_found' && !r.text.includes('חיפה'), [r.status, r.data])
  bdSet({ rec: { ...SALE_REC, final_url: 'https://evil.example.com/item/x' } })
  r = await ask({ url: CLEAN, force: true })
  check('הדף הסתיים באתר אחר: not_found', r.status === 404 && r.data?.reason === 'not_found', [r.status, r.data])
  bdSet({ mode: 'error' })
  r = await ask({ url: CLEAN, force: true })
  check('הספק החזיר 500: { ok: false, reason: "failed" }, והמפתח לא בתשובה', r.status === 502 && r.data?.reason === 'failed' && leaks(r.text).length === 0, [r.status, r.text])
  bdSet({ mode: 'throw' })
  r = await ask({ url: CLEAN, force: true })
  check('הרשת נפלה באמצע: failed, בלי קריסה ובלי המפתח בתשובה', r.status === 502 && r.data?.reason === 'failed' && leaks(r.text).length === 0, [r.status, r.text])

  // --- prompt 99: how long it waits, the short code of every failure, and one safe line in the log
  check('זמני ההמתנה: 65 שניות לפנייה הראשונה, ואז בדיקה כל 5 שניות עד 35 שניות', WAITS.ask === 65_000 && WAITS.every === 5_000 && WAITS.poll === 35_000, WAITS)
  await s.call('/api/test/rate', { method: 'DELETE' })
  const lineOf = () => JSON.parse((lines.at(-1) ?? 'yad2-fetch {}').slice('yad2-fetch '.length))
  const fails = [
    ['מפתח שגוי', { mode: 'code', code: 401, say: `Invalid credentials ${KEY}` }, 'BD-401', 502, 'failed'],
    ['אין קרדיט', { mode: 'code', code: 402, say: 'Payment required' }, 'BD-402', 502, 'failed'],
    ['קלט שנדחה', { mode: 'code', code: 400, say: JSON.stringify({ error: `Invalid input provided for ${CLEAN}, call ${SELLER_PHONE} ${'x'.repeat(300)}`, code: 'validation_error' }) }, 'BD-400', 502, 'failed'],
    ['שגיאה אצל הספק', { mode: 'code', code: 500, say: `<html><body>${SELLER}</body></html>` }, 'BD-500', 502, 'failed'],
    ['הרשת נפלה', { mode: 'throw' }, 'BD-NET', 502, 'failed'],
    ['תשובה ריקה', { mode: 'code', code: 200, say: '[]' }, 'BD-NO-DATA', 502, 'failed'],
    ['רשומה בלי דף', { mode: 'gone' }, 'BD-NO-HTML', 404, 'not_found'],
    ['דף בלי מודעה', { rec: { url: CLEAN, final_url: CLEAN, page_html: '<html>captcha</html>' } }, 'BD-NO-DATA', 404, 'not_found'],
    ['הפניה לרשימה', { rec: { ...SALE_REC, final_url: 'https://www.yad2.co.il/realestate/forsale' } }, 'BD-REDIRECT', 404, 'not_found'],
    ['snapshot שלא מוכן בזמן (202 ו-409)', { mode: 'never' }, 'BD-TIMEOUT', 502, 'failed'],
  ]
  for (const [name, mode, code, http, reason] of fails) {
    bdSet(mode)
    const n = lines.length
    r = await ask({ url: CLEAN, force: true })
    const l = lineOf()
    check(`diag, ${name}: ${code} בתשובה ובלוג, שורה אחת, בלי דליפה`, r.status === http && r.data?.ok === false && r.data?.reason === reason && r.data?.diag === code && lines.length === n + 1 && l.diag === code && typeof l.ms === 'number' && typeof l.status === 'number' && (l.note ?? '').length <= 120 && leaks(r.text).length === 0, [r.status, r.data, lines.at(-1)])
  }
  bdSet({ mode: 'hang' })
  s.env.BRIGHTDATA_ASK_MS = '150'
  r = await ask({ url: CLEAN, force: true })
  delete s.env.BRIGHTDATA_ASK_MS
  check('diag, הספק לא ענה בזמן: BD-TIMEOUT', r.status === 502 && r.data?.reason === 'failed' && r.data?.diag === 'BD-TIMEOUT' && lineOf().diag === 'BD-TIMEOUT', [r.status, r.data, lines.at(-1)])
  bdSet()
  r = await ask({ url: CLEAN, force: true })
  check('שליפה שהצליחה: בלי diag בתשובה, ובלוג סטטוס 200, זמן ושמות השדות בלבד', r.data?.ok === true && !('diag' in r.data) && lineOf().status === 200 && lineOf().diag === 'OK' && lineOf().fields === 'url,final_url,page_title,markdown,page_html', lines.at(-1))
  const inLog = lines.join('\n')
  check('כל הלוג: בלי המפתח, בלי תוכן הדף, בלי המפרסם, בלי טלפון, בלי תמונות ובלי הקישור', [KEY, SELLER, '8887766', '5551234', 'img.yad2', '<html', '<body', TOKEN, 'yad2.co.il', 'חיפה'].every((x) => !inLog.includes(x)), [KEY, SELLER, '8887766', '<html', TOKEN, 'yad2.co.il', 'חיפה'].filter((x) => inLog.includes(x)))
  await s.call('/api/test/rate', { method: 'DELETE' })

  // --- an early duplicate costs nothing
  const saved = await s.call('/api/crm/properties', { method: 'POST', token, body: propBody({ source_url: CLEAN }) })
  bdSet()
  bd.calls.length = 0
  r = await ask({ url: DIRTY })
  check('כפילות מוקדמת: הקישור כבר ב-CRM של המתווך, חוזר duplicate בלי קריאה ל-Bright Data', saved.data?.property?.id && r.status === 200 && r.data?.ok === false && r.data?.reason === 'duplicate' && r.data?.duplicate?.id === saved.data.property.id && bd.calls.length === 0, [saved.status, r.data, bd.calls.length])
  r = await ask({ url: DIRTY }, tokenB)
  check('כפילות נבדקת רק אצל אותו מתווך: מתווכת אחרת מקבלת את המודעה, בלי כפילות', r.status === 200 && r.data?.ok === true && r.data.duplicate === null && bd.calls.length === 1, [r.status, r.data?.reason])
  r = await ask({ url: DIRTY, force: true })
  check('force: true אחרי כפילות: נשלף בכל זאת, והכפילות עדיין מדווחת', r.status === 200 && r.data?.ok === true && r.data.ad?.price === 1690000 && r.data.duplicate?.id === saved.data.property.id && bd.calls.length === 2, [r.status, r.data?.reason, bd.calls.length])
  // a short link that is sent on to the full ad
  bd.calls.length = 0
  r = await ask({ url: 'yad2.co.il/s/Qw8eRt2?utm=1' })
  check('קישור קצר שהופנה למודעה מלאה: המקור הוא הקישור המלא, והכפילות מזוהה לפיו', r.status === 200 && r.data?.ok === true && r.data.source_url === CLEAN && r.data.duplicate?.id === saved.data.property.id && JSON.parse(bd.calls[0].body).input[0].url === SHORT, [r.data?.source_url, r.data?.duplicate?.id, bd.calls[0]?.body])
  bdSet({ rec: { ...SALE_REC, final_url: SHORT, url: SHORT } })
  r = await ask({ url: SHORT })
  check('קישור קצר שלא הופנה: המקור נשאר הקישור הקצר הנקי', r.status === 200 && r.data.source_url === SHORT && r.data.duplicate === null, [r.data?.source_url])

  // --- the brake of the hour
  await s.call('/api/test/rate', { method: 'DELETE' })
  bdSet()
  bd.calls.length = 0
  const codes = []
  for (let i = 0; i < 21; i++) codes.push((await ask({ url: RENT })).status)
  r = await ask({ url: RENT })
  check('עד 20 שליפות בשעה למתווך: ה-21 נדחית ב-429, ולא יוצאת החוצה', codes.slice(0, 20).every((c) => c === 200) && codes[20] === 429 && r.status === 429 && bd.calls.length === 20, [codes.join(','), bd.calls.length])
  check('429: הודעה ברורה בעברית', r.data?.ok === false && r.data?.reason === 'rate' && /20 שליפות בשעה/.test(r.data.error) && /[א-ת]/.test(r.data.error), r.data)
  r = await ask({ url: RENT }, tokenB)
  check('המגבלה היא למתווך: מתווכת אחרת עדיין שולפת', r.status === 200, r.status)
  r = await ask({ url: DIRTY })
  check('גם אחרי המגבלה: כפילות מוקדמת עדיין נענית (היא לא עולה שליפה)', r.status === 200 && r.data?.reason === 'duplicate', [r.status, r.data?.reason])

  // --- nothing private anywhere
  const pub = await s.call(`/api/public/property/${saved.data.property.id}`, { origin: '' })
  check('הדף הציבורי של הנכס: בלי קישור יד 2 ובלי מזהה המודעה', pub.status === 200 && !/yad2|source_url|external/i.test(pub.text) && !pub.text.includes(TOKEN), pub.text.slice(0, 300))
  Object.assign(console, keep)
  check('בכל התשובות של השרת בחלק הזה: אפס דליפה של הדף, המפרסם, התמונות או המפתח', all.every((t) => leaks(t).length === 0), all.map(leaks).filter((l) => l.length))
  check('שום דבר לא נכתב ללוג עם המפתח, ושום בקשה ישירה ליד 2', logged.every((l) => !l.includes(KEY)) && bd.direct.length === 0, [logged.filter((l) => l.includes(KEY)).length, bd.direct])
}

// ================================================================ falling back to the card of prompt 97
parts.fall = async () => {
  // --- no key on the server
  let { s, token } = await signed(false)
  bdSet()
  bd.calls.length = 0
  let page = await device(s, { token })
  await page.go(CRM)
  await page.openImport()
  await page.paste(DIRTY)
  check('בלי מפתח בשרת: יורדים לכרטיס הביניים של פרומפט 97', await page.until('link'), await page.step())
  const card = await page.evaluate(() => ({
    head: document.querySelector('[data-link-card] h3')?.innerText.trim(),
    acts: [...document.querySelectorAll('[data-link-card] .y2-link-acts button')].map((b) => `${b.dataset.act}:${b.innerText.trim()}`),
    url: document.querySelector('[data-link-url]')?.innerText.trim(),
  }))
  check('כרטיס הביניים בדיוק כמו בפרומפט 97: הכותרת, הקישור ושני הכפתורים', card.head === 'קלטנו את הקישור ושמרנו אותו כמקור פרטי' && card.url === `yad2.co.il/realestate/item/${TOKEN}` && card.acts.join('|') === 'add-details:הדבקת פרטי המודעה|by-hand:מילוי ידני מהיר', card)
  check('בלי מפתח: השרת נשאל פעם אחת, שום פנייה ל-Bright Data, בלי שגיאה אדומה', page.calls.filter((c) => c.path === FETCH).length === 1 && bd.calls.length === 0 && (await page.red()).length === 0 && page.errors.length === 0, [page.calls.filter((c) => c.path === FETCH).length, bd.calls.length, page.errors])
  await page.browserContext().close()

  // --- with a key: the provider fails, the ad is gone
  ;({ s, token } = await signed())
  page = await device(s, { token })
  await page.go(CRM)
  await page.openImport()
  for (const [name, mode, code] of [['מפתח שגוי', { mode: 'code', code: 401, say: 'Invalid credentials' }, 'BD-401'], ['הספק לא ענה בזמן', { mode: 'never' }, 'BD-TIMEOUT'], ['הספק נכשל', { mode: 'error' }, 'BD-500'], ['המודעה נמחקה', { mode: 'gone' }, 'BD-NO-HTML']]) {
    bdSet(mode)
    await page.paste(DIRTY)
    check(`${name}: כרטיס הביניים, בלי שגיאה אדומה`, (await page.until('link')) && (await page.red()).length === 0 && (await page.$('[data-link-card] [data-act="by-hand"]')) !== null, [await page.step(), await page.red()])
    const quiet = await page.evaluate(() => {
      const e = document.querySelector('[data-link-card] [data-diag]')
      const last = document.querySelector('[data-link-card] [data-act="repaste"]')
      return { text: e?.innerText.trim(), size: e ? parseFloat(getComputedStyle(e).fontSize) : 0, below: !!e && e.getBoundingClientRect().top >= last.getBoundingClientRect().bottom }
    })
    check(`${name}: שורה קטנה בתחתית הכרטיס: "קוד: ${code}"`, quiet.text === `קוד: ${code}` && quiet.size <= 12.5 && quiet.below && (await page.sideways()) <= 0, quiet)
    if (code === 'BD-401') await shot(page, 'fallback-code-390-day')
    await page.tap('[data-act="repaste"]')
    await page.until('paste')
  }

  // --- cancel, and an answer that comes late
  bdSet({ delay: 2500 })
  await page.paste(DIRTY)
  check('שליפה איטית: מסך הטעינה מוצג', await page.until('fetch', 1500), await page.step())
  await page.tap('[data-act="cancel-fetch"]')
  check('"ביטול": חוזרים לכרטיס הביניים', await page.until('link', 1500), await page.step())
  await wait(3000)
  check('התשובה המאוחרת של השליפה שבוטלה לא דורסת כלום', (await page.step()) === 'link', await page.step())
  // --- a new paste in the middle
  await page.tap('[data-act="repaste"]')
  await page.until('paste')
  await page.paste(DIRTY)
  await page.until('fetch', 1500)
  await page.tap('[data-act="by-hand"]')
  check('"מעבר למילוי ידני" באמצע השליפה: טופס ריק עם הקישור שמור', (await page.until('preview', 1500)) && (await page.form()).city === '' && /נשמר כמקור פרטי/.test(await page.txt('[data-private-note]')), [await page.step(), await page.form()])
  await wait(3000)
  check('התשובה המאוחרת לא ממלאת את הטופס שנפתח ידנית', (await page.step()) === 'preview' && (await page.form()).city === '' && (await page.form()).price === '', await page.form())
  await page.tap('[data-act="repaste"]')
  await page.until('paste')
  await page.paste(RENT)
  await page.until('fetch', 1500)
  await page.tap('[data-act="cancel-fetch"]')
  await page.until('link', 1500)
  await page.tap('[data-act="repaste"]')
  await page.until('paste')
  const before = bd.calls.length
  await page.paste(`${AD_TEXT}\n${DIRTY}`)
  check('טקסט מלא של מודעה (עם קישור): מפוענח במקום, בלי לקרוא לשרת ובלי Bright Data', (await page.until('preview', 1500)) && (await page.form()).rooms === '3' && bd.calls.length === before, [await page.step(), bd.calls.length - before])
  await wait(3000)
  check('אחרי הדבקה חדשה: תשובות ישנות לא דורסות את מה שפוענח מהטקסט', (await page.form()).rooms === '3' && (await page.form()).price === '5,200', await page.form())

  // --- an early duplicate, and "bring it anyway"
  bdSet()
  await s.call('/api/crm/properties', { method: 'POST', token, body: propBody({ source_url: CLEAN }) })
  await page.tap('[data-act="repaste"]')
  await page.until('paste')
  const n0 = bd.calls.length
  await page.paste(DIRTY)
  check('כפילות אינה כישלון: בלי שורת קוד', (await page.until('link')) && (await page.$('[data-diag]')) === null)
  check('קישור שכבר קיים ב-CRM: כרטיס הביניים עם אזהרת כפילות, בלי קריאה ל-Bright Data', (await page.until('link')) && /כבר נמצא אצלך ב-CRM/.test(await page.txt('[data-link-card] [data-dup]')) && bd.calls.length === n0, [await page.step(), bd.calls.length - n0])
  check('בכפילות: "פתח את הנכס הקיים" ו"למשוך את הפרטים בכל זאת"', (await page.$('[data-link-card] [data-act="dup-open"]')) !== null && (await page.txt('[data-act="fetch-force"]')) === 'למשוך את הפרטים בכל זאת')
  await page.tap('[data-act="fetch-force"]')
  check('"למשוך את הפרטים בכל זאת": נשלף, והתצוגה המקדימה מלאה עם אזהרת הכפילות', (await page.until('preview', 5000)) && (await page.form()).city === 'חיפה' && (await page.$('[data-dup]')) !== null && bd.calls.length === n0 + 1, [await page.step(), bd.calls.length - n0])

  // --- the brake of the hour, said softly
  s.db.prepare("INSERT INTO rate (key, n, reset_at) VALUES (?, 20, ?) ON CONFLICT(key) DO UPDATE SET n = 20, reset_at = excluded.reset_at").run(`yad2-fetch:${A.id}`, Date.now() + 3_600_000)
  await page.tap('[data-act="repaste"]')
  await page.until('paste')
  await page.paste(RENT)
  check('מעבר למגבלה של השעה: כרטיס הביניים עם הסבר עדין בעברית, בלי שגיאה אדומה', (await page.until('link')) && /20 שליפות בשעה/.test(await page.txt('[data-pull-note]')) && (await page.red()).length === 0, [await page.step(), await page.txt('[data-pull-note]')])
  // --- closing the window in the middle
  await s.call('/api/test/rate', { method: 'DELETE' })
  bdSet({ delay: 2000, rec: RENT_REC })
  await page.tap('[data-act="repaste"]')
  await page.until('paste')
  await page.paste(RENT)
  await page.until('fetch', 1500)
  await page.keyboard.press('Escape')
  await wait(2800)
  check('סגירת החלונית באמצע שליפה: בלי שגיאות, והחלונית נשארת סגורה', page.errors.length === 0 && (await page.$('[data-yad2-import]')) === null, [page.errors, await page.step()])
  check('כל החלק: 0 בקשות ל-yad2.co.il מהדפדפן ומהשרת', page.outside.length === 0 && bd.direct.length === 0, [page.outside, bd.direct])
  await page.browserContext().close()

  // --- the presentation, nobody signed in
  bdSet()
  const n1 = bd.calls.length
  const demo = await device(s, { who: 'demo' })
  await demo.go(CRM)
  await demo.openImport()
  await demo.paste(DIRTY)
  check('מצב הדגמה (לא מחובר): כרטיס הביניים מיד, בלי קריאה לשרת ובלי Bright Data', (await demo.until('link', 1500)) && demo.calls.every((c) => c.path !== FETCH) && bd.calls.length === n1 && demo.errors.length === 0, [await demo.step(), demo.calls.map((c) => c.path)])
  await demo.browserContext().close()
}

// ================================================================ the whole flow, and the pictures
parts.ui = async () => {
  for (const [tag, vp, mode] of [['390-day', PHONE, 'day'], ['390-night', PHONE, 'night'], ['1440-day', DESK, 'day']]) {
    const { s, token } = await signed()
    bdSet({ delay: 1500 })
    bd.calls.length = 0
    const page = await device(s, { token, vp, mode })
    await page.go(CRM)
    await page.openImport()
    await page.paste(`${DIRTY}`)
    check(`${tag}: הדבקת קישור בלבד: מסך טעינה`, await page.until('fetch', 1200), await page.step())
    const load = await page.evaluate(() => {
      const box = document.querySelector('[data-fetching]')
      const btn = box?.querySelector('[data-act="by-hand"]')
      return { mode: document.documentElement.dataset.mode, head: box?.querySelector('h3')?.innerText.trim(), text: box?.innerText, spin: !!box?.querySelector('.y2-spin'), btn: btn?.innerText.trim(), btnH: btn?.getBoundingClientRect().height, btnBottom: btn?.getBoundingClientRect().bottom, vh: innerHeight, live: box?.getAttribute('aria-live') }
    })
    check(`${tag}: "מושך פרטי מודעה מיד 2...", ספינר, "זה יכול לקחת 15-30 שניות..." וכפתור "מעבר למילוי ידני"`, load.mode === mode && load.head === 'מושך פרטי מודעה מיד 2...' && load.spin && load.text.includes('זה יכול לקחת 15-30 שניות...') && load.btn === 'מעבר למילוי ידני' && load.btnH >= 44 && load.btnBottom <= load.vh && load.live === 'polite', load)
    check(`${tag}: מסך הטעינה בלי גלילה אופקית`, (await page.sideways()) <= 0)
    if (tag === '390-day') await shot(page, 'loading-390-day')
    check(`${tag}: עוברים לבד לתצוגה המקדימה`, await page.until('preview', 6000), await page.step())
    const f = await page.form()
    check(`${tag}: הטופס מלא מהמודעה: עיר, שכונה, רחוב, חדרים, קומה, מתוך, מ"ר ומחיר`, f.city === 'חיפה' && f.hood === 'נווה שאנן' && f.street === 'הגליל' && f.rooms === '4' && f.floor === '3' && f.floors === '6' && f.sqm === '98' && f.price === '1,690,000', f)
    const pv = await page.evaluate(() => {
      const box = document.querySelector('[data-yad2-import]')
      const badge = box.querySelector('[data-summary] [data-source-badge]')
      return {
        badge: badge?.innerText.trim(),
        badgeSeen: badge?.checkVisibility() === true,
        badgeTop: !!badge && badge.getBoundingClientRect().bottom <= box.querySelector('[data-title]').getBoundingClientRect().top,
        title: box.querySelector('[data-title]')?.innerText,
        meter: box.querySelector('[data-meter]')?.innerText,
        found: box.querySelectorAll('[data-found] li').length,
        tags: [...box.querySelectorAll('[data-tags] li')].map((e) => e.innerText.trim()),
        on: [...box.querySelectorAll('[data-extra][aria-pressed="true"]')].map((e) => e.dataset.extra),
        desc: box.querySelector('[data-f="desc"]')?.value,
        deal: box.querySelector('[data-deal][aria-pressed="true"]')?.dataset.deal,
        note: box.querySelector('[data-private-note]')?.innerText,
        imgs: [...document.querySelectorAll('img')].map((i) => i.currentSrc || i.src).filter((u) => /yad2/i.test(u)).length,
        phoneNote: box.querySelector('[data-phone-note]') !== null,
        all: box.innerText,
      }
    })
    check(`${tag}: התג "מיובא מיד 2" בחלק העליון של התצוגה המקדימה, מעל הכותרת`, pv.badge === 'מיובא מיד 2' && pv.badgeSeen && pv.badgeTop, [pv.badge, pv.badgeTop])
    check(`${tag}: כותרת של מכירה, "זוהו 9 מתוך 9" וצ'יפים ירוקים`, /דירת 4 חדרים למכירה/.test(pv.title) && pv.deal === 'sale' && /זוהו\s*9\s*מתוך\s*9/.test(pv.meter) && pv.found === 9, [pv.title, pv.meter, pv.found])
    check(`${tag}: התוספות שה-CRM מכיר מסומנות, חניה פעם אחת, והשאר נשמרות בשורה בתיאור`, JSON.stringify([...pv.on].sort()) === JSON.stringify(['מיזוג', 'מעלית', 'מרפסת שמש', 'משופצת', 'ממ"ד'].sort()) && pv.tags.filter((t) => t === 'חניה').length === 1 && /עוד בנכס: .*סורגים/.test(pv.desc) && /דוד שמש/.test(pv.desc), [pv.on, pv.tags, pv.desc])
    check(`${tag}: בתיאור אין טלפון, ואין הצעה לשמור טלפון של מפרסם`, /דירה מוארת ושקטה/.test(pv.desc) && !/8887766/.test(pv.all + pv.desc) && pv.phoneNote === false, pv.desc)
    check(`${tag}: בדף אין שם של מפרסם, אין תמונה של יד 2, והמפתח לא הגיע לדפדפן`, pv.imgs === 0 && leaks(pv.all + pv.desc).length === 0 && (await page.evaluate((k) => !document.documentElement.outerHTML.includes(k) && !JSON.stringify(localStorage).includes(k), KEY)), leaks(pv.all))
    check(`${tag}: התצוגה המקדימה בלי גלילה אופקית`, (await page.sideways()) <= 0)
    const reply98 = page.calls.filter((c) => c.path === FETCH)
    check(`${tag}: בקשה אחת לשרת עם הקישור הנקי, וקריאה אחת ל-Bright Data`, reply98.length === 1 && JSON.parse(reply98[0].body).url === CLEAN && bd.calls.length === 1, [reply98, bd.calls.length])
    await shot(page, `preview-${tag}`)
    await page.tap('[data-act="save"]')
    check(`${tag}: שמירה: כרטיס ההצלחה`, await page.until('done', 8000), [await page.step(), await page.red()])
    const row = s.props(A.id)[0] ?? {}
    check(`${tag}: בשרת: הנכס נשמר עם הקישור הנקי כמקור פרטי, בלי טלפון של מוכר ובלי תמונות`, s.props(A.id).length === 1 && row.source_url === CLEAN && row.external_id === TOKEN && row.city_name === 'חיפה' && row.price === 1690000 && row.total_floors === 6 && !row.seller_phone && !row.seller_name && !/yad2/i.test(String(row.images ?? '')), row)
    await page.tap('[data-act="done-open"]')
    await page.waitForSelector('.kan-top [data-source-badge]', { timeout: 8000 }).catch(() => {})
    await wait(700)
    // the window that edits the property opens over the card: it is closed, and the card itself is looked at
    await page.keyboard.press('Escape')
    await wait(600)
    await page.$eval('.kan-top [data-source-badge]', (e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })).catch(() => {})
    await wait(500)
    const saved = await page.evaluate(() => {
      const badge = document.querySelector('.kan-top [data-source-badge]')
      const card = badge?.closest('[data-card]')
      const r = badge?.getBoundingClientRect()
      const top = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null
      return { badge: badge?.innerText.trim(), link: card?.querySelector('[data-source] [data-act="yad2-ad"]')?.href, seen: !!badge && top === badge, n: card?.querySelectorAll('[data-source-badge]').length, above: !!badge && r.bottom <= card.querySelector('h3').getBoundingClientRect().top }
    })
    check(`${tag}: בכרטיס הנכס השמור ב-CRM: התג "מיובא מיד 2" פעם אחת בחלק העליון, מעל הכותרת, ו"למודעה ביד 2" נשאר למטה`, saved.badge === 'מיובא מיד 2' && saved.seen && saved.above && saved.n === 1 && saved.link === CLEAN, saved)
    check(`${tag}: כרטיס הנכס בלי גלילה אופקית`, (await page.sideways()) <= 0)
    if (tag === '390-day') {
      await wait(400)
      await shot(page, 'crm-card-390-day')
    }
    check(`${tag}: בלי שגיאות בדף, 0 בקשות ל-yad2.co.il`, page.errors.length === 0 && page.outside.length === 0 && bd.direct.length === 0, [page.errors, page.outside])
    await page.browserContext().close()
  }
  console.log(`      screenshots in ${out}`)
}

if (want.some((p) => ['fall', 'ui'].includes(p))) browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
for (const p of ['server', 'fall', 'ui']) {
  if (!want.includes(p)) continue
  console.log(`\n--- ${p}`)
  try {
    await parts[p]()
  } catch (e) {
    failed++
    console.log(`FAIL  the part "${p}" stopped: ` + String(e?.stack ?? e).slice(0, 700))
  }
}
if (browser) await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
