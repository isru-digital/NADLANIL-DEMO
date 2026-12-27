// פרומפט 100: מסך הסיום אחרי שמירת נכס מיד 2 ("הנכס נמשך ונשמר!"), ובקשה אחת בלבד לשרת על כל הדבקה.
// מה נבדק, ב-390 וב-1440, ביום ובלילה, אצל מתווך מחובר (שרת אמיתי מעל מסד בזיכרון) ובמצב הדגמה:
//  1. הדבקה אחת (גם בלחיצה כפולה מהירה על "הדבק מהלוח") = בקשה אחת ל-yad2-fetch. הדבקה מחדש, קישור אחר וניסיון
//     חוזר אחרי שגיאה שולחים בקשה נוספת.
//  2. אחרי השמירה: הכותרת, התג, שורת הסיכום ושני הכפתורים, מעל הקפל ובלי גלילה.
//  3. "אולי אחר כך", X, Escape ולחיצה בחוץ: החלונית נסגרת, והנכס מוצג ונשמר פעם אחת.
//  4. "העלאת תמונות לנכס": בוחר הקבצים נפתח ישירות מהלחיצה, והתמונות מתחברות לנכס שנשמר.
// Bright Data לא נקרא באמת (אפס קרדיטים), ושום בקשה לא יוצאת ליד 2, לשרת החי או ל-D1.
// הרצה: node --no-warnings scripts/prompt100-check.mjs [תיקייה]   PART=390-day,390-night,1440-day,1440-night,demo
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-100'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? '390-day,390-night,1440-day,1440-night,demo').split(',')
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

const PICS = ['public/icons/app-192.png', 'public/icons/app-512.png']
const asked = (page) => page.calls.filter((c) => c.path === FETCH).length
const posted = (page) => page.calls.filter((c) => c.method === 'POST' && c.path === '/api/crm/properties').length
/** what the finish screen shows, and where it stands on the screen */
const finish = (page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-done]')
    const modal = box?.closest('.modal')
    const add = box?.querySelector('[data-act="done-photos"]')
    const later = box?.querySelector('[data-act="done-open"]')
    const r = (e) => e?.getBoundingClientRect() ?? { top: -1, bottom: 1e9, height: 0, left: 0, width: 0 }
    const a = r(add)
    return {
      mode: document.documentElement.dataset.mode,
      head: box?.querySelector('h3')?.innerText.trim(),
      badge: box?.querySelector('[data-done-badge]')?.innerText.trim() ?? null,
      sum: [...(box?.querySelectorAll('[data-done-title] span') ?? [])].map((e) => e.innerText.trim()),
      why: box?.innerText.includes('כדי שהנכס ייראה מושלם ב-CRM ובקהילה, כדאי להוסיף עכשיו תמונות משלך.'),
      acts: [add?.innerText.trim(), later?.innerText.trim()],
      n: box?.querySelectorAll('button, label').length,
      tall: Math.min(a.height, r(later).height),
      fold: r(modal).top >= 0 && r(later).bottom <= innerHeight && a.bottom <= innerHeight,
      scroll: modal ? modal.scrollHeight - modal.clientHeight : 99,
      side: Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, modal ? modal.scrollWidth - modal.clientWidth : 99),
      // the tap lands on the file input itself: nothing stands between the finger and the picker
      hit: document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2)?.dataset.f,
      focus: document.activeElement?.hasAttribute('data-head'),
    }
  })
/** the saved property on the board, by its place in the community's list */
const board = (page, street) =>
  page.evaluate((st) => {
    const all = [...document.querySelectorAll('[data-card]')].filter((e) => e.innerText.includes(st))
    const r = all[0]?.getBoundingClientRect()
    return { n: all.length, seen: !!r && r.top < innerHeight && r.bottom > 0, aimed: all[0]?.classList.contains('is-aimed'), img: all[0]?.querySelector('.cr-frame img')?.src.slice(0, 15), photos: all[0]?.querySelector('.ga-card-photos b')?.innerText ?? null, open: document.querySelectorAll('.modal').length }
  }, street)
/** the four ways out of the finish screen, by a real press */
const ways = {
  'אולי אחר כך': (page) => page.click('[data-act="done-open"]'),
  X: (page) => page.click('.modal-head .icon-btn'),
  Escape: (page) => page.keyboard.press('Escape'),
  'לחיצה בחוץ': (page) => page.mouse.click(20, 20),
}
const shut = async (page) => {
  await page.waitForFunction(() => !document.querySelector('[data-yad2-import]'), { timeout: 4000 }).catch(() => {})
  await wait(700)
}
const pickPhotos = async (page) => {
  // a picker that is opened from code (input.click, showPicker) is what an iPhone may refuse: it is counted
  await page.evaluate(() => {
    window.__byCode = 0
    for (const k of ['click', 'showPicker']) {
      const was = HTMLInputElement.prototype[k]
      HTMLInputElement.prototype[k] = function (...a) {
        window.__byCode++
        return was?.apply(this, a)
      }
    }
  })
  const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 4000 }).catch(() => null), page.click('[data-act="done-photos"]')])
  const byCode = await page.evaluate(() => window.__byCode)
  if (chooser) await chooser.accept(PICS)
  return { opened: !!chooser, many: chooser?.isMultiple(), byCode }
}

const parts = {}
for (const [tag, vp, mode, way] of [['390-day', PHONE, 'day', 'אולי אחר כך'], ['390-night', PHONE, 'night', 'X'], ['1440-day', DESK, 'day', 'Escape'], ['1440-night', DESK, 'night', 'לחיצה בחוץ']])
  parts[tag] = async () => {
    const { s, token } = await signed()
    bdSet({ delay: 300 })
    bd.calls.length = 0
    const page = await device(s, { token, vp, mode })
    await page.go(CRM, 900)
    await page.openImport()

    // --- 1. one paste is one asking
    await page.clip(DIRTY)
    await page.$eval('[data-act="paste"]', (e) => (e.click(), e.click()))
    check(`${tag}: לחיצה כפולה מהירה על "הדבק מהלוח": בקשה אחת בלבד, וקריאה אחת לספק`, (await page.until('preview', 6000)) && asked(page) === 1 && bd.calls.length === 1, [await page.step(), asked(page), bd.calls.length])
    await page.tap('[data-act="repaste"]')
    await page.until('paste')
    await page.focus('[data-smart]')
    await page.paste(DIRTY)
    check(`${tag}: "הדבקה מחדש" של אותו קישור, ביד בתיבה: עוד בקשה אחת בדיוק`, (await page.until('preview', 6000)) && asked(page) === 2, [await page.step(), asked(page)])
    if (tag === '390-day') {
      await page.tap('[data-act="repaste"]')
      await page.until('paste')
      bdSet({ mode: 'code', code: 400, say: '' })
      await page.paste(RENT)
      check(`${tag}: קישור אחר: נשלחת בקשה, והכישלון מוצג עם הקוד`, (await page.until('link')) && asked(page) === 3 && /BD-400/.test(await page.txt('[data-diag]')), [await page.step(), asked(page)])
      await page.tap('[data-act="repaste"]')
      await page.until('paste')
      bdSet({ delay: 300 })
      await page.clip(DIRTY)
      await page.click('[data-act="paste"]')
      check(`${tag}: ניסיון חוזר מיד אחרי שגיאה: לא נחסם, בקשה אחת נוספת`, (await page.until('preview', 6000)) && asked(page) === 4, [await page.step(), asked(page)])
    }

    // --- 2. the finish screen
    await page.$eval('[data-act="save"]', (e) => (e.click(), e.click()))
    await page.until('done', 8000)
    await wait(500)
    const f = await finish(page)
    check(`${tag}: מסך הסיום: "הנכס נמשך ונשמר!", התג "מיובא מיד 2" והשורה על התמונות`, f.mode === mode && f.head === 'הנכס נמשך ונשמר!' && f.badge === 'מיובא מיד 2' && f.why && f.focus, f)
    check(`${tag}: שורת הסיכום: סוג הנכס, שכונה ועיר, מחיר`, f.sum.length === 3 && f.sum[0] === 'דירה' && f.sum[1] === 'נווה שאנן, חיפה' && /₪/.test(f.sum[2]) && /1[.,]69/.test(f.sum[2]), f.sum)
    check(`${tag}: בדיוק שני כפתורים, "העלאת תמונות לנכס" ו"אולי אחר כך", בגובה 44px לפחות`, f.n === 2 && f.acts[0] === 'העלאת תמונות לנכס' && f.acts[1] === 'אולי אחר כך' && f.tall >= 44, [f.acts, f.n, f.tall])
    check(`${tag}: הכול מעל הקפל, בלי גלילה בחלונית ובלי גלילה אופקית`, f.fold && f.scroll <= 1 && f.side <= 0, [f.fold, f.scroll, f.side])
    await shot(page, `done-${tag}`)

    // --- 3. out of it, and the saved card
    await ways[way](page)
    await shut(page)
    const b = await board(page, 'הגליל')
    check(`${tag}: ${way}: החלונית נסגרת, והנכס השמור מוצג על המסך פעם אחת`, b.open === 0 && b.n === 1 && b.seen && b.aimed, b)
    check(`${tag}: ${way}: נשמר פעם אחת בלבד (גם אחרי לחיצה כפולה על שמירה)`, s.props(A.id).length === 1 && posted(page) === 1, [s.props(A.id).length, posted(page)])

    // --- 4. another property, and its photos
    bdSet({ delay: 100, rec: RENT_REC })
    await page.openImport()
    await page.paste(RENT)
    await page.until('preview', 6000)
    await page.tap('[data-act="save"]')
    await page.until('done', 8000)
    const f2 = await finish(page)
    check(`${tag}: השכרה: בסיכום המחיר הוא לחודש, והלחיצה נוחתת ישר על שדה הקובץ`, /5,200/.test(f2.sum.at(-1)) && /לחודש/.test(f2.sum.at(-1)) && f2.hit === 'done-photos', [f2.sum, f2.hit])
    const p = await pickPhotos(page)
    check(`${tag}: "העלאת תמונות לנכס": בוחר הקבצים נפתח ישירות מהלחיצה, בלי פתיחה מתוך קוד`, p.opened && p.many && p.byCode === 0, p)
    await shut(page)
    const c = await board(page, 'פלורנטין')
    check(`${tag}: שתי התמונות מחוברות לנכס שנשמר, והכרטיס שלו מוצג`, c.open === 0 && c.n === 1 && c.seen && c.img === 'https://api.nad' && c.photos === '2', c)
    check(`${tag}: הנכס הראשון נשאר בלי תמונה, ובשרת בדיוק שני נכסים`, !(await board(page, 'הגליל')).img?.startsWith('data:') && s.props(A.id).length === 2 && posted(page) === 2, [s.props(A.id).length, posted(page)])
    check(`${tag}: בלי שגיאות, 0 בקשות ליד 2`, page.errors.length === 0 && page.outside.length === 0 && bd.direct.length === 0 && (await page.sideways()) <= 0, [page.errors, page.outside])
    await page.browserContext().close()
  }

parts.demo = async () => {
  for (const [tag, vp, mode] of [['הדגמה 390', PHONE, 'day'], ['הדגמה 1440', DESK, 'night']]) {
    const page = await device(makeServer(), { who: 'demo', vp, mode })
    await page.go(CRM, 900)
    await page.openImport()
    await page.paste(`דירה למכירה\nהדקל 14, כפר גנים, פתח תקווה\n₪2,650,000 · 4 חדרים · קומה 3 מתוך 8 · 105 מ"ר\n${CLEAN}`)
    await page.until('preview')
    await page.tap('[data-act="save"]')
    await page.until('done')
    await wait(400)
    const f = await finish(page)
    check(`${tag}: מסך הסיום נקי, עם סיכום ותג, מעל הקפל ובלי גלילה`, f.head === 'הנכס נמשך ונשמר!' && f.badge === 'מיובא מיד 2' && f.sum[1] === 'כפר גנים, פתח תקווה' && f.n === 2 && f.fold && f.scroll <= 1 && f.side <= 0, f)
    const p = await pickPhotos(page)
    await shut(page)
    const b = await board(page, 'כפר גנים')
    check(`${tag}: התמונות מתחברות לנכס, והוא מוצג פעם אחת`, p.opened && p.byCode === 0 && b.open === 0 && b.n === 1 && b.seen && b.img === 'data:image/jpeg', [p, b])
    // with no link: no mark of Yad2
    await page.openImport()
    await page.paste('דירה למכירה\nהרצל 77, חולון\n₪1,900,000 · 3 חדרים · 80 מ"ר')
    await page.until('preview')
    await page.tap('[data-act="save"]')
    await page.until('done')
    check(`${tag}: נכס בלי קישור של יד 2: בלי התג, ובסיכום רק מה שיש`, (await finish(page)).badge === null && (await finish(page)).sum[1] === 'חולון', await finish(page))
    await page.click('[data-act="done-open"]')
    await shut(page)
    const h = await board(page, 'הרצל 77')
    check(`${tag}: "אולי אחר כך": הנכס מוצג פעם אחת, בלי פנייה לשרת ובלי שגיאות`, h.n === 1 && h.seen && h.open === 0 && asked(page) === 0 && page.errors.length === 0 && page.outside.length === 0, [h, asked(page), page.errors])
    await page.browserContext().close()
  }
}

browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
for (const p of Object.keys(parts).filter((x) => want.includes(x))) {
  print(`\n--- ${p}`)
  try {
    await parts[p]()
  } catch (e) {
    failed++
    print(`FAIL  the part "${p}" stopped: ` + String(e?.stack ?? e).slice(0, 700))
  }
}
await closeSafely(browser)
print(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
