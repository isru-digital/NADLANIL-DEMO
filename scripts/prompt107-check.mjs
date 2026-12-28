// פרומפט 107: "ייבוא מיד 2" בטופס פרסום הנכס מהפיד של הקהילה, אותו ייבוא של ה-CRM (קוד משותף אחד).
// מה נבדק, ב-390 וב-1440, ביום ובלילה, אצל מתווך מחובר (השרת האמיתי מעל מסד בזיכרון) ובמצב הדגמה:
//  1. בטופס אין יותר "העתקת קישור מודעה מיד 2", ובמקומו "ייבוא מיד 2" ליד "למלא מהודעת וואטסאפ".
//  2. קישור לא תקין, קישור שאינו מיד 2 ושליפה שנכשלה: שגיאה ברורה בעברית, ושום שדה שכבר מולא לא נמחק.
//  3. ייבוא מוצלח: "מייבא מיד 2...", לחיצה כפולה = בקשה אחת, השדות מתמלאים, נכתב כמה פרטים מולאו ומה חסר.
//  4. פרסום: הנכס נשמר עם אותו סימון מקור של ה-CRM, והתגית "מיובא מיד 2" מופיעה בפוסט, אצל מתווך אחר ובדף
//     הציבורי, בלי מספר בית, בלי הקישור ובלי פרטי מוכר.
//  5. הייבוא מיד 2 ב-CRM עצמו עובד כמו קודם.
// Bright Data לא נקרא באמת (אפס קרדיטים), ושום בקשה לא יוצאת ליד 2, לשרת החי או ל-D1.
// הרצה: node --no-warnings scripts/prompt107-check.mjs [תיקייה]   PART=server,390-day,390-night,1440-day,1440-night,crm,demo
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-107'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'server,390-day,390-night,1440-day,1440-night,crm,demo').split(',')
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
    // prompt 101: the upload of a photo and the photo itself are answered here (the real way is in prompt101-check)
    if (url.pathname.startsWith('/api/media/') && req.method() !== 'OPTIONS')
      return req
        .respond(
          req.method() === 'POST'
            ? { status: 201, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ ok: true, url: `https://api.nadlanup.co.il/api/media/u/${A.id}/${Date.now()}-ab.png` }) }
            : { status: 200, contentType: 'image/png', body: readFileSync(PICS[0]) },
        )
        .catch(() => {})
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


// ---------------------------------------------------------------- prompt 107: each ad has its own answer, so the lanes do not step on one another
const FAIL_AD = 'https://www.yad2.co.il/realestate/item/p107failTok'
// an ad only the lane "part" asks for, so its askings can be counted while other lanes work
const DUP_AD = 'https://www.yad2.co.il/realestate/item/p107dupTok'
const outFor = (mark) => bd.calls.filter((c) => c.body.includes(mark)).length
const NOT_YAD2 = 'https://www.madlan.co.il/listings/abc12345'
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url
  if (/yad2\.co\.il/i.test(new URL(url).host)) {
    bd.direct.push(url)
    throw new Error('the check never opens Yad2')
  }
  if (!url.startsWith('https://api.brightdata.com/')) return realFetch(input, init)
  const sent = String(init.body ?? '')
  bd.calls.push({ url, body: sent })
  await sleep(700)
  if (sent.includes('p107failTok')) return reply({ error: `bad key ${KEY}` }, 500)
  return reply([sent.includes('p98rentTok') ? RENT_REC : SALE_REC])
}
const asked = (page) => page.calls.filter((c) => c.path === FETCH).length
const DRAFT = 'nadlanup-crm-draft-v1'
const draft = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), DRAFT)
/** the form that publishes a property from the feed */
const openForm = async (page) => {
  await page.go('/app/community', 2200)
  await page.evaluate(() => [...document.querySelectorAll('[data-act="banner-add"], [data-act="add-property"]')].find((e) => e.getClientRects().length)?.click())
  await page.waitForSelector('.ga[data-form="new-property"]', { visible: true, timeout: 10000 })
  await wait(500)
}
const panel = (page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-yad2-fill]')
    const go = box?.querySelector('[data-act="y2-go"]')
    const modal = box?.closest('.modal')
    return {
      open: !!box,
      go: go?.innerText.trim(),
      off: !!go?.disabled,
      busy: box?.getAttribute('aria-busy'),
      err: box?.querySelector('[data-y2-error]')?.innerText.trim() ?? '',
      alert: box?.querySelector('[data-y2-error]')?.getAttribute('role'),
      text: box?.querySelector('[data-f="y2-link"]')?.value ?? '',
      tall: Math.min(...[...(box?.querySelectorAll('button') ?? [])].map((b) => b.getBoundingClientRect().height)),
      side: Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, modal ? modal.scrollWidth - modal.clientWidth : 99),
      mode: document.documentElement.dataset.mode,
    }
  })
const until = async (page, fn, ms = 6000, ...args) => {
  const end = Date.now() + ms
  for (;;) {
    const v = await fn(...args)
    if (v || Date.now() > end) return v
    await sleep(150)
  }
}

// ================================================================ the server alone
async function serverPart() {
  const { s, token, tokenB } = await signed()
  const mk = async (over) => (await s.call('/api/crm/properties', { method: 'POST', token, body: propBody(over) })).data.property
  const y = await mk({ source_url: DIRTY, building_no: '20', apartment_no: '7', owner_name: 'משה אברהמי', owner_phone: '052-8887766' })
  const n = await mk({ title: 'דירת 3 חדרים בחיפה', street_name: 'הנשיא' })
  check('שרת: נכס עם קישור יד 2 נשמר עם סימון המקור של ה-CRM (external_source = yad2), ונכס רגיל בלי', s.props(A.id)[0].external_source === 'yad2' && s.props(A.id)[0].source_url === CLEAN && !s.props(A.id)[1].external_source, s.props(A.id).map((p) => [p.external_source, p.source_url]))
  const post = async (p) => (await s.call('/api/community/posts', { method: 'POST', token, body: { topic: 'coop', property_id: p.id, title: p.title, body: 'נכס חדש אצלי.', city: 'חיפה', neighborhood: 'נווה שאנן', street: p.street_name, price: 1690000, rooms: 4, sqm: 98, property_type: 'דירה', commission_pct: 50, show_price: true, show_image: false } }))
  const py = await post(y)
  const pn = await post(n)
  check('שרת: הפוסט של הנכס המיובא חוזר עם imported = true, ושל הנכס הרגיל עם false', py.status === 201 && py.data.post.imported === true && pn.data.post.imported === false, [py.status, py.data?.post?.imported, pn.data?.post?.imported, py.data?.error])
  const feed = await s.call('/api/community/posts', { token: tokenB })
  const seen = feed.data.posts.find((p) => p.id === py.data.post.id)
  const raw = JSON.stringify(feed.data)
  check('שרת: מתווך אחר רואה בפיד את הסימון (כן / לא בלבד)', seen?.imported === true && feed.data.posts.find((p) => p.id === pn.data.post.id)?.imported === false)
  check('שרת: בפיד של מתווך אחר אין הקישור ליד 2, אין מספר בית או דירה ואין פרטי מוכר', !/yad2\.co\.il|source_url|external_|משה אברהמי|8887766|building_no|apartment_no/.test(raw) && !/הגליל\s*20/.test(raw), raw.match(/yad2\.co\.il|source_url|external_\w+|building_no/g))
  const pub = await s.call(`/api/public/property/${y.id}`, { origin: 'http://localhost:5240' })
  const pubN = await s.call(`/api/public/property/${n.id}`, { origin: 'http://localhost:5240' })
  check('שרת: הדף הציבורי מקבל imported = true לנכס המיובא ו-false לנכס רגיל', pub.status === 200 && pub.data.property.imported === true && pubN.data.property.imported === false, [pub.status, pub.data?.property?.imported, pubN.data?.property?.imported])
  check('שרת: בדף הציבורי אין הקישור, אין מספר בית או דירה ואין פרטי בעל הנכס', !/yad2\.co\.il|source_url|external_|משה אברהמי|8887766|building_no|apartment_no/.test(pub.text) && pub.data.property.street_name === 'הגליל', pub.text.slice(0, 300))
}

// ================================================================ the form of the feed, at one size and one mode
async function feedPart(name, vp, mode) {
  const { s, token, tokenB } = await signed()
  const page = await device(s, { token, vp, mode })
  const t = (x) => `${name}: ${x}`
  await openForm(page)
  const first = await page.evaluate(() => {
    const ga = document.querySelector('.ga')
    const row = [...ga.querySelectorAll('.ga-fill-from > button')]
    return { text: ga.innerText, row: row.map((b) => b.innerText.trim()), act: row[0]?.dataset.act, tall: Math.min(...row.map((b) => b.getBoundingClientRect().height)), svg: row.every((b) => !!b.querySelector('svg')), mode: document.documentElement.dataset.mode }
  })
  check(t('בטופס אין יותר "העתקת קישור מודעה מיד 2"'), !first.text.includes('העתקת קישור מודעה') && !(await page.$('[data-act="ad-fill"], [data-f="ad-text"]')), first.row)
  check(t('במקומו "ייבוא מיד 2", ליד "למלא מהודעת וואטסאפ", שניהם עם אייקון ובגובה 44 לפחות'), first.row.join('|') === 'ייבוא מיד 2|למלא מהודעת וואטסאפ' && first.act === 'from-yad2' && first.tall >= 44 && first.svg && first.mode === mode, first)

  // what the broker filled before the import
  await page.tap('.ga [data-cat="home"]')
  await page.tap('.ga [data-deal="rent"]')
  await page.type2('.ga [data-f="price"]', '4321')
  await wait(700)
  const before = (await draft(page))?.card
  await page.tap('[data-act="from-yad2"]')
  await page.waitForSelector('[data-yad2-fill]', { visible: true })
  await wait(350)
  const p0 = await panel(page)
  check(t('הבלוק נפתח בתוך הטופס: שדה לקישור, "ייבוא" ו"הדבק מהלוח", כפתורים בגובה 44 לפחות, בלי גלילה לצדדים'), p0.open && p0.go === 'ייבוא' && !p0.off && p0.tall >= 44 && p0.side <= 0 && (await page.txt('[data-yad2-fill]')).includes('הדבק מהלוח') && (await page.$eval('[data-f="y2-link"]', (e) => document.activeElement === e)), p0)
  await shot(page, `${name}-1-form`)

  // nothing, a link that is not of Yad2, a broken link
  await page.tap('[data-act="y2-go"]')
  await wait(250)
  const e0 = await panel(page)
  await page.type2('[data-f="y2-link"]', NOT_YAD2)
  await page.tap('[data-act="y2-go"]')
  await wait(250)
  const e1 = await panel(page)
  await page.type2('[data-f="y2-link"]', 'https://www.yad2.co.il/realestate/forsale?city=4000')
  await page.tap('[data-act="y2-go"]')
  await wait(250)
  const e2 = await panel(page)
  const kept = (await draft(page))?.card
  check(t('שדה ריק: שגיאה ברורה, בלי בקשה לשרת'), e0.err.includes('מדביקים כאן קישור של מודעה מיד 2') && e0.alert === 'alert' && asked(page) === 0, e0.err)
  check(t('קישור שאינו מיד 2: "זה לא קישור של יד 2", בלי בקשה לשרת, והקישור שהוקלד נשאר בתיבה'), e1.err.includes('זה לא קישור של יד 2') && e1.text === NOT_YAD2 && asked(page) === 0 && e1.open, e1.err)
  check(t('קישור של יד 2 שאינו מודעה: שגיאה ברורה, בלי בקשה לשרת'), /לא של מודעה אחת|לא זיהינו/.test(e2.err) && asked(page) === 0, e2.err)
  check(t('אחרי השגיאות: מה שכבר מולא בטופס נשאר (השכרה, 4321, מגורים), והשגיאה אומרת זאת'), kept?.deal === 'rent' && kept?.price === '4321' && kept?.category === 'home' && JSON.stringify(kept) === JSON.stringify(before) && e1.err.includes('מה שכבר מילאתם בטופס נשאר כמו שהוא'), kept)

  // a bringing that fails on the way
  await page.type2('[data-f="y2-link"]', FAIL_AD)
  await page.tap('[data-act="y2-go"]')
  await until(page, async () => (await panel(page)).err, 6000)
  const e3 = await panel(page)
  const kept2 = (await draft(page))?.card
  check(t('שליפה שנכשלה: שגיאה בעברית עם דרך להמשיך, בלי המפתח, והטופס לא נמחק'), e3.err.includes('לא הצלחנו למשוך את פרטי המודעה') && !e3.err.includes(KEY) && !e3.off && asked(page) === 1 && JSON.stringify(kept2) === JSON.stringify(before), e3)

  // the real thing: two quick presses and an Enter are one asking
  await page.type2('[data-f="y2-link"]', DIRTY)
  await page.evaluate(() => {
    const b = document.querySelector('[data-act="y2-go"]')
    b.click()
    b.click()
  })
  // read at once, while the asking is on its way; then an Enter and one more press, which must do nothing
  const busy = await panel(page)
  const cancel = !!(await page.$('[data-act="y2-cancel"]'))
  await page.evaluate(() => {
    document.querySelector('[data-f="y2-link"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    document.querySelector('[data-act="y2-go"]')?.click()
  })
  check(t('בזמן הייבוא: "מייבא מיד 2...", הכפתור מושבת, יש "ביטול"'), busy.go === 'מייבא מיד 2...' && busy.off && busy.busy === 'true' && cancel, busy)
  await page.waitForSelector('[data-ad-done]', { visible: true, timeout: 8000 }).catch(() => {})
  await wait(1300)
  check(t('לחיצה כפולה, Enter ולחיצה נוספת = בקשה אחת בלבד לשרת'), asked(page) === 2, asked(page))
  const d = await draft(page)
  const c = d?.card ?? {}
  check(t('הטופס התמלא: מגורים, דירה, מכירה, חיפה, נווה שאנן, הגליל, 4 חדרים, 98 מ"ר, 1,690,000, חניה אחת'), c.category === 'home' && c.ptype === 'דירה' && c.deal === 'sale' && c.city === 'חיפה' && c.hood === 'נווה שאנן' && c.street === 'הגליל' && c.rooms === '4' && c.sqm === '98' && c.price === '1690000' && c.parking === 1, c)
  check(t('מאפיינים ותיאור מולאו, בלי טלפון, מייל או שם של מוכר'), c.extras?.includes('מעלית') && c.extras?.includes('מיזוג') && c.desc?.includes('דירה מוארת ושקטה') && !/8887766|seller@|אברהמי/.test(JSON.stringify(c)), [c.extras, c.desc])
  check(t('מספר הבית של המודעה (20) לא נכנס לטופס, ו"להציג מספר בניין" כבוי'), c.houseNo === '' && c.showHouseNo === false && !/\b20\b/.test(c.street), [c.houseNo, c.street])
  check(t('המקור נשמר עם הטיוטה: הקישור הנקי (בלי utm), והקומה 3 מתוך 6'), d?.ad?.sourceUrl === CLEAN && d?.ad?.floor === '3' && d?.ad?.floors === 6, d?.ad)
  const done = await page.evaluate(() => {
    const b = document.querySelector('[data-ad-done]')
    return { text: b?.innerText ?? '', badge: b?.querySelector('[data-source-badge]')?.innerText.trim(), n: b?.dataset.filled, chips: [...(b?.querySelectorAll('[data-filled-list] li') ?? [])].map((e) => e.innerText.trim()), role: b?.getAttribute('role'), panel: !!document.querySelector('[data-yad2-fill]'), side: document.documentElement.scrollWidth - document.documentElement.clientWidth, modalSide: (() => { const m = b?.closest('.modal'); return m ? m.scrollWidth - m.clientWidth : 99 })() }
  })
  check(t('אחרי הייבוא: התגית "מיובא מיד 2", "מולאו 9 מתוך 9 פרטים", הבלוק נסגר, בלי גלילה לצדדים'), done.badge === 'מיובא מיד 2' && done.text.includes('מולאו 9 מתוך 9 פרטים מהמודעה') && done.chips.length === 9 && done.role === 'status' && !done.panel && done.side <= 0 && done.modalSide <= 0, done)
  check(t('הטופס מזכיר שתמונות לא נלקחות מהמודעה, ואף בקשה לא יצאה ליד 2'), (await page.txt('[data-note="own-photos"]')).includes('את התמונות מהמודעה ביד 2 אנחנו לא לוקחים') && page.outside.length === 0 && bd.direct.length === 0, page.outside)
  await page.$eval('[data-ad-done]', (e) => e.scrollIntoView({ block: 'start' }))
  await wait(300)
  await shot(page, `${name}-2-filled`)

  // on to the community
  await page.evaluate(() => document.querySelector('.ga [data-f="coop"] button')?.click())
  await wait(300)
  await page.tap('.ga .ga-go[data-publish="now"]')
  await page.waitForFunction(() => location.search.includes('item='), { timeout: 8000 }).catch(() => {})
  await wait(1800)
  // the window that says whether a buyer already matches the new property stands over the feed: it is closed first
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'הבנתי' && b.getClientRects().length)?.click())
  await wait(700)
  const up = await page.evaluate(() => {
    const badge = document.querySelector('.fb [data-source-badge]')
    const card = badge?.closest('.fb')
    card?.scrollIntoView({ block: 'center' })
    const r = badge?.getBoundingClientRect()
    return { url: location.search, open: !!document.querySelector('.ga[data-form]'), badge: badge?.innerText.trim(), text: card?.innerText ?? '', n: document.querySelectorAll('.fb [data-source-badge]').length, wide: r ? r.width : 0, side: document.documentElement.scrollWidth - document.documentElement.clientWidth, miss: [...document.querySelectorAll('.ga .is-missing')].map((e) => e.dataset.f) }
  })
  check(t('"שמירה ופרסום בקהילה": הטופס נסגר, והפוסט בפיד עם התגית "מיובא מיד 2" בראשו'), up.url.includes('item=') && !up.open && up.badge === 'מיובא מיד 2' && up.n === 1 && up.text.includes('נווה שאנן'), up)
  check(t('בפוסט אין מספר בית, אין קישור ליד 2 ואין פרטי מוכר, ואין גלילה לצדדים'), !/הגליל\s*20|yad2|8887766|אברהמי/.test(up.text) && up.side <= 0, up.text.slice(0, 300))
  await wait(400)
  await shot(page, `${name}-3-post`)

  // what the server keeps
  const row = await until(page, async () => s.props(A.id).find((p) => p.source_url), 9000)
  const postRow = await until(page, async () => s.rows('community_posts').find((p) => p.property_id), 9000)
  check(t('שרת: הנכס נשמר עם אותו סימון מקור של ה-CRM (קישור נקי, external_source = yad2), עם הקומה, ובלי מספר בית'), row?.source_url === CLEAN && row?.external_source === 'yad2' && String(row?.floor) === '3' && row?.total_floors === 6 && !row?.building_no && s.props(A.id).length === 1, row && [row.source_url, row.external_source, row.floor, row.total_floors, row.building_no])
  check(t('שרת: הפוסט קשור לנכס, ונוצר פוסט אחד בלבד'), !!postRow && postRow.property_id === row?.id && s.rows('community_posts').length === 1, s.rows('community_posts').map((p) => p.property_id))
  const feed = await s.call('/api/community/posts', { token: tokenB })
  const raw = JSON.stringify(feed.data)
  check(t('שרת: מתווך אחר מקבל את הפוסט עם imported, בלי הקישור, בלי מספר בית ובלי פרטי מוכר'), feed.data?.posts?.[0]?.imported === true && !/yad2\.co\.il|source_url|8887766|אברהמי/.test(raw) && !/הגליל\s*20/.test(raw), raw.slice(0, 300))
  // after a fresh load the mark comes from the server
  await page.go('/app/community', 2600)
  check(t('אחרי טעינה מחדש התגית עדיין על הפוסט (מגיעה מהשרת)'), (await page.$$eval('.fb [data-source-badge]', (els) => els.map((e) => e.innerText.trim())).catch(() => [])).join() === 'מיובא מיד 2')
  if (name === '390-day' || name === '1440-night') {
    // the same feed in another broker's browser, and the public page of the property
    const other = await device(s, { token: tokenB, vp, mode })
    await other.evaluateOnNewDocument((me) => localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: me.token, member: me.m, staff: null })), { token: tokenB, m: { ...B, work: 'solo', office_name: '', cities: ['חיפה'], areas: '', status: 'approved', license_status: '', registry_name: '' } })
    await other.go('/app/community', 2600)
    const theirs = await other.evaluate(() => { const b = document.querySelector('.fb [data-source-badge]'); return { badge: b?.innerText.trim(), text: b?.closest('.fb')?.innerText ?? '' } })
    check(t('מתווך אחר רואה את התגית "מיובא מיד 2" על הפוסט, בלי מספר בית ובלי קישור'), theirs.badge === 'מיובא מיד 2' && !/הגליל\s*20|yad2/.test(theirs.text), theirs)
    await other.go(`/p/${row?.id}`, 1800)
    const pub = await other.evaluate(() => ({ badge: document.querySelector('[data-source-badge]')?.innerText.trim(), title: document.querySelector('[data-public-title]')?.innerText ?? '', text: document.body.innerText, side: document.documentElement.scrollWidth - document.documentElement.clientWidth }))
    check(t('הדף הציבורי של הנכס: התגית "מיובא מיד 2" בראשו, בלי מספר בית, בלי קישור ליד 2 ובלי פרטי מוכר'), pub.badge === 'מיובא מיד 2' && !!pub.title && !/הגליל\s*20|yad2\.co\.il|8887766|אברהמי/.test(pub.text) && pub.side <= 0, pub.text.slice(0, 200))
    await shot(other, `${name}-4-public`)
    check(t('אין שגיאות בדף של המתווך האחר'), other.errors.length === 0, other.errors)
    await other.browserContext().close()
  }
  check(t('אין שגיאות בדף'), page.errors.length === 0, page.errors)
  await page.browserContext().close()
}

// ================================================================ an ad that says only part, a cancel, an ad I already hold
async function partPart() {
  const { s, token } = await signed()
  const page = await device(s, { token, vp: PHONE })
  await openForm(page)
  await page.tap('[data-act="from-yad2"]')
  await page.waitForSelector('[data-yad2-fill]', { visible: true })
  // a cancel in the middle: the answer that comes later fills nothing
  await page.type2('[data-f="y2-link"]', RENT)
  await page.tap('[data-act="y2-go"]')
  await wait(200)
  await page.tap('[data-act="y2-cancel"]')
  await wait(1500)
  const stopped = await panel(page)
  check('חלקי: "ביטול" באמצע עוצר את הייבוא, הטופס לא מתמלא, ואפשר לייבא שוב', stopped.open && stopped.go === 'ייבוא' && !stopped.off && !(await page.$('[data-ad-done]')) && stopped.text === RENT, stopped)
  await page.tap('[data-act="y2-go"]')
  await page.waitForSelector('[data-ad-done]', { visible: true, timeout: 8000 }).catch(() => {})
  await wait(900)
  const d = await draft(page)
  const done = await page.evaluate(() => { const b = document.querySelector('[data-ad-done]'); return { text: b?.innerText ?? '', miss: b?.querySelector('[data-missing-line]')?.innerText ?? '', n: b?.dataset.filled } })
  check('חלקי: מודעה בלי רחוב ממלאת את מה שנמצא (השכרה, תל אביב, פלורנטין, 5,200)', d?.card?.deal === 'rent' && d?.card?.city === 'תל אביב' && d?.card?.hood === 'פלורנטין' && d?.card?.price === '5200' && d?.card?.street === '', d?.card)
  check('חלקי: נכתב כמה פרטים מולאו, מה לא נמצא, ושאפשר להשלים לפני הפרסום', /מולאו \d מתוך 9 פרטים מהמודעה/.test(done.text) && Number(done.n) < 9 && done.miss.includes('רחוב') && done.miss.includes('אפשר לעבור על הטופס ולהשלים לפני הפרסום') && done.text.includes('זו מודעת השכרה'), done)
  // the same ad again, after it was saved: the server says it is already mine, and asks nothing outside
  await s.call('/api/crm/properties', { method: 'POST', token, body: propBody({ source_url: DUP_AD }) })
  const calls = outFor('p107dupTok')
  await page.tap('[data-act="from-yad2"]')
  await page.waitForSelector('[data-yad2-fill]', { visible: true })
  await page.type2('[data-f="y2-link"]', DUP_AD)
  await page.tap('[data-act="y2-go"]')
  await page.waitForSelector('[data-y2-dup]', { visible: true, timeout: 6000 }).catch(() => {})
  check('מודעה שכבר אצלי ב-CRM: נאמר בבירור, בלי קריאה החוצה, עם "לייבא בכל זאת"', (await page.txt('[data-y2-dup]')).includes('המודעה הזאת כבר נמצאת אצלך ב-CRM') && !!(await page.$('[data-act="y2-force"]')) && outFor('p107dupTok') === calls && calls === 0, await page.txt('[data-yad2-fill]'))
  await page.tap('[data-act="y2-force"]')
  await page.waitForFunction(() => !document.querySelector('[data-yad2-fill]'), { timeout: 8000 }).catch(() => {})
  await wait(900)
  check('"לייבא בכל זאת" מביא את המודעה וממלא את הטופס', (await draft(page))?.card?.city === 'חיפה' && outFor('p107dupTok') === 1, [(await draft(page))?.card?.city, outFor('p107dupTok')])
  check('חלקי: אין שגיאות בדף', page.errors.length === 0, page.errors)
  await page.browserContext().close()
}

// ================================================================ the CRM's own import, as it was
async function crmPart() {
  const { s, token } = await signed()
  const page = await device(s, { token, vp: DESK })
  await page.go(CRM)
  check('CRM: הכפתור "ייבוא מיד 2" במקומו', (await page.txt('[data-act="yad2-import"]')) === 'ייבוא מיד 2')
  await page.openImport()
  await page.paste(DIRTY)
  const fetching = await page.waitForSelector('[data-yad2-import][data-step="fetch"] [data-fetching] h3', { timeout: 2500 }).then((h) => h.evaluate((e) => e.innerText)).catch(() => '')
  check('CRM: הדבקת קישור מציגה "מושך פרטי מודעה מיד 2..."', fetching.includes('מושך פרטי מודעה מיד 2'), fetching)
  const ok = await page.until('preview', 8000)
  const f = await page.form()
  check('CRM: התצוגה המקדימה מלאה באותם פרטים (חיפה, נווה שאנן, הגליל, 4, 98, 1,690,000, קומה 3)', ok && f.city === 'חיפה' && f.hood === 'נווה שאנן' && f.street === 'הגליל' && f.rooms === '4' && f.sqm === '98' && f.price === '1,690,000' && f.floor === '3' && asked(page) === 1, f)
  check('CRM: התגית "מיובא מיד 2" בתצוגה המקדימה', (await page.txt('[data-summary] [data-source-badge]')) === 'מיובא מיד 2')
  await page.tap('[data-act="save"]')
  const saved = await page.until('done', 6000)
  const row = s.props(A.id)[0]
  check('CRM: הנכס נשמר, עם מסך הסיום והתגית, ובשרת עם אותו סימון מקור', saved && (await page.txt('[data-done-badge]')) === 'מיובא מיד 2' && row?.source_url === CLEAN && row?.external_source === 'yad2' && s.props(A.id).length === 1, row && [row.source_url, row.external_source])
  await page.tap('[data-act="done-open"]')
  await wait(1200)
  check('CRM: על כרטיס הנכס בלוח מופיעה התגית "מיובא מיד 2"', (await page.$$eval('[data-card] [data-source-badge]', (els) => els.map((e) => e.innerText.trim())).catch(() => [])).includes('מיובא מיד 2'))
  // pasted words are read in the browser, as before
  await page.openImport()
  await page.paste(AD_TEXT)
  const prev = await page.until('preview', 4000)
  check('CRM: טקסט מודבק עדיין נקרא בדפדפן, בלי בקשה לשרת', prev && (await page.form()).city === 'חיפה' && asked(page) === 1, await page.form())
  check('CRM: אין שגיאות בדף', page.errors.length === 0, page.errors)
  await page.browserContext().close()
}

// ================================================================ the presentation: nothing is asked of any server
async function demoPart() {
  const s = makeServer()
  const page = await device(s, { who: 'demo', vp: PHONE })
  await openForm(page)
  await page.tap('[data-act="from-yad2"]')
  await page.waitForSelector('[data-yad2-fill]', { visible: true })
  await page.type2('[data-f="y2-link"]', CLEAN)
  await page.tap('[data-act="y2-go"]')
  await wait(400)
  check('הדגמה: קישור לבד לא נשלף (אין שרת), ונאמר שאפשר להדביק את הטקסט של המודעה', (await panel(page)).err.includes('ייבוא מקישור עובד אחרי התחברות') && asked(page) === 0, (await panel(page)).err)
  await page.type2('[data-f="y2-link"]', `דירה למכירה\nהגליל 20, נווה שאנן, חיפה\n₪2,650,000 · 4 חדרים · קומה 3 מתוך 8 · 105 מ"ר\nלפרטים 052-1112233\n${CLEAN}`)
  await page.tap('[data-act="y2-go"]')
  await page.waitForSelector('[data-ad-done]', { visible: true, timeout: 5000 }).catch(() => {})
  await wait(900)
  const d = await draft(page)
  check('הדגמה: טקסט של מודעה עם קישור ממלא את הטופס בדפדפן (חיפה, 4 חדרים, 105 מ"ר, 2,650,000)', d?.card?.city === 'חיפה' && d?.card?.rooms === '4' && d?.card?.sqm === '105' && d?.card?.price === '2650000' && asked(page) === 0, d?.card)
  check('הדגמה: מספר הבית (20) הולך לשדה הפרטי שלו, הטלפון לא נשמר בשום מקום, והמקור נשמר', d?.card?.street === 'הגליל' && d?.card?.houseNo === '20' && d?.card?.showHouseNo === false && !JSON.stringify(d).includes('1112233') && d?.ad?.sourceUrl === CLEAN && (await page.txt('[data-ad-done]')).includes('מספר הטלפון שבטקסט לא נשמר'), d)
  await page.evaluate(() => document.querySelector('.ga [data-f="coop"] button')?.click())
  await wait(300)
  await page.tap('.ga .ga-go[data-publish="now"]')
  await page.waitForFunction(() => location.search.includes('item='), { timeout: 8000 }).catch(() => {})
  await wait(1500)
  const up = await page.evaluate(() => { const b = document.querySelector('.fb [data-source-badge]'); return { badge: b?.innerText.trim(), text: b?.closest('.fb')?.innerText ?? '', open: !!document.querySelector('.ga[data-form]'), url: location.search, warn: [...document.querySelectorAll('.ga [role="alert"], .ga .is-missing, .ga .field-err')].map((e) => (e.dataset.f ?? '') + ':' + e.innerText.slice(0, 80)) } })
  check('הדגמה: הפוסט עולה עם התגית "מיובא מיד 2", בלי מספר הבית', up.badge === 'מיובא מיד 2' && up.text.includes('נווה שאנן') && !/הגליל\s*20/.test(up.text) && !up.text.includes('1112233'), up)
  check('הדגמה: שום בקשה לא יצאה לשרת או ליד 2, ואין שגיאות', asked(page) === 0 && page.outside.length === 0 && page.errors.length === 0, [page.calls.length, page.errors])
  await page.browserContext().close()
}

// ---------------------------------------------------------------- the run: the server first, then the browsers in lanes
if (want.includes('server')) await serverPart().catch((e) => check('the part "server" stopped', false, String(e?.stack ?? e).slice(0, 600)))
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const parts = {
  '390-day': () => feedPart('390-day', PHONE, 'day'),
  '390-night': () => feedPart('390-night', PHONE, 'night'),
  '1440-day': () => feedPart('1440-day', DESK, 'day'),
  '1440-night': () => feedPart('1440-night', DESK, 'night'),
  crm: crmPart,
  part: partPart,
  demo: demoPart,
}
const lanes = [['390-day', 'crm'], ['390-night', '1440-day'], ['1440-night', 'part', 'demo']]
if (want.includes('390-day') && !want.includes('part')) want.push('part')
await Promise.all(
  lanes.map(async (lane) => {
    for (const name of lane) {
      if (!want.includes(name)) continue
      await parts[name]().catch((e) => check(`the part "${name}" stopped`, false, String(e?.stack ?? e).slice(0, 600)))
    }
  }),
)
await closeSafely(browser)
console.log = print
console.log(`\n${passed} passed, ${failed} failed`)
console.log(`Bright Data: ${bd.calls.length} mocked calls, 0 real ones. Yad2 opened: ${bd.direct.length}`)
process.exit(failed ? 1 : 0)
