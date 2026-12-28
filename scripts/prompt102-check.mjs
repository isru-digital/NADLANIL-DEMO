// פרומפט 102: ניקוי ה-CRM, "הפניות בין מתווכים", לוגו לפיד, הסתרת "עסקאות שנסגרו", נוסח אחיד לקונה, עמוד החיפוש ומפה.
// מה נבדק:
//  unit: ניקוי מספרי בית ודירה (יאנוש קורצ'אק 8, הדקל 14א, הרצל 12 דירה 5, צ"ג בנות נשאר שלם), ונוסח אחד לפיד ול-CRM.
//  390-day, 390-night, 1440-day, 1440-night: CRM נקי, תפריט השיתוף, שורת הסינון, חיפוש בלי חיתוך, לוגו, חלונית השיתוף, גלילה.
//  signed: מתווך מחובר מול השרת: קישור אישי, /p/:id ו-/p/s/:token בלי מספר בית ודירה, פוסט ישן של "עסקאות שנסגרו".
//  map: בת ים בלי כפתור מפה ובלי מסגרת, חיפה עם מפה. landing: בדפי הנחיתה הלוגו נשאר כרגיל.
// השרת הוא הקוד האמיתי מעל מסד בזיכרון. שום בקשה לא יוצאת לשרת החי או ל-D1.
// הרצה: node --no-warnings scripts/prompt102-check.mjs [תיקייה]   PART=unit,390-day,390-night,1440-day,1440-night,signed,map,landing
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-102'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'unit,390-day,390-night,1440-day,1440-night,signed,map,landing').split(',')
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
  for (const m of [A, B]) db.prepare('INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(m.id, m.name, m.phone, m.email, m.license, 'solo', '', '["חיפה"]', '', 'approved', Date.now(), '')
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
const parts = {}
/** the site's own code, as the dev server gives it */
const own = (page, fn, arg) => page.evaluate(fn, green.replace(/^https?:\/\/[^/]+/, ''), arg)
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` })
const OLD_NAME = 'מתווך בעיר אחרת'
const NEW_NAME = 'הפניות בין מתווכים'
const WINS = /עסקאות שנסגרו|עסקה שנסגרה/
const HELLO = 'מצאתי נכס שנראה לי מתאים בדיוק למה שחיפשת:'

// ================================================================ 1. the street's name, and the one message
parts.unit = async () => {
  const page = await device(makeServer(), { who: 'demo' })
  await page.go('/app/community', 200)
  const STREETS = {
    "יאנוש קורצ'אק 8": "יאנוש קורצ'אק", "קורצ'ק יאנוש 8/4": "קורצ'ק יאנוש", 'הדקל 14א': 'הדקל', 'הדקל 14 א': 'הדקל', 'הרצל 12 דירה 5': 'הרצל', 'הרצל 12, קומה 3, דירה 5': 'הרצל',
    'הרצל בית 12': 'הרצל', "הרצל מס' 9": 'הרצל', "הרצל דירה ג'": 'הרצל', 'הדקל-14': 'הדקל', '14 הדקל': 'הדקל', 'שדרות רוטשילד 45/2': 'שדרות רוטשילד', 'בית הכרם 5': 'בית הכרם',
    'צ"ג בנות': 'צ"ג בנות', 'צ"ג בנות 3': 'צ"ג בנות', 'ה-5 במאי': 'ה-5 במאי', 'ה-5 במאי 12': 'ה-5 במאי', 'כיכר 12 השבטים': 'כיכר 12 השבטים', 'כ"ט בנובמבר': 'כ"ט בנובמבר', 'בית לחם': 'בית לחם', 'רחוב 101': '', '': '',
  }
  const got = await own(page, async (base, list) => {
    const m = await import(`${base}/src/config/cleanAddress.ts`)
    return list.map((x) => m.cleanStreet(x))
  }, Object.keys(STREETS))
  Object.entries(STREETS).forEach(([from, to], i) => check(`רחוב: "${from}" יוצא "${to}"`, got[i] === to, got[i]))
  const TEXTS = [
    ['דירת 4 חדרים בחיפה', 'הגליל', 'דירת 4 חדרים בחיפה'],
    ['דירה 120 מ"ר בבניין 8 קומות', '', 'דירה 120 מ"ר בבניין 8 קומות'],
    ['ברחוב הדקל 14א, דירה 5, קומה 3. מרפסת 12 מ"ר', 'הדקל 14א', 'ברחוב הדקל, קומה 3. מרפסת 12 מ"ר'],
    ['דירה מוארת, הדקל 14', 'הדקל', 'דירה מוארת, הדקל'],
  ]
  const words = await own(page, async (base, list) => {
    const m = await import(`${base}/src/config/cleanAddress.ts`)
    return list.map(([t, s]) => m.hideNumbers(t, s))
  }, TEXTS)
  TEXTS.forEach(([from, , to], i) => check(`מילים חופשיות: "${from}" יוצא "${to}"`, words[i] === to, words[i]))

  const r = await own(page, async (base) => {
    const f = await import(`${base}/src/community/shareText.ts`)
    const c = await import(`${base}/src/crm/sendProperty.ts`)
    const link = 'https://api.nadlanup.co.il/s/TOKEN'
    const shared = { deal: 'sale', group: 'home', type: 'דירה', city: 'חולון', neighborhood: 'אגרובנק', street: "יאנוש קורצ'אק 8", rooms: 4, sqm: 98, floor: '3', parking: 1, elevator: true, renewal: false, extras: ['משופצת', 'ממ"ד'], price: 2650000, photos: [] }
    const card = { id: 'x', kind: 'property', title: 'דירת 4 חדרים', city: 'חולון', area: 'חולון', neighborhood: 'אגרובנק', street: "יאנוש קורצ'אק 8", houseNo: '8', aptNo: '4', rooms: '4', sqm: 98, floor: '3', parking: 1, condition: 'משופצת', extras: ['מעלית', 'ממ"ד'], price: 2650000, deal: 'sale', ptype: 'דירה', category: 'home', desc: 'דירה מוארת', client: 'משה אברהמי' }
    const bare = f.buyerMessage({ ...shared, street: '', neighborhood: '', rooms: null, sqm: null, floor: '', parking: 0, elevator: false, extras: [], price: null }, {})
    return { feed: f.buyerMessage(shared, { link }), crm: c.messageFor(c.fromCard(card), { mode: 'client', link }), bare, wa: f.waShare('היי 👋'), group: c.messageFor(c.fromCard(card), { mode: 'group', me: 'רון' }) }
  })
  const WANT = ['היי 👋', HELLO, '', '🏠 *דירת 4 חדרים למכירה*', "📍 רח' יאנוש קורצ'אק, שכונת אגרובנק, חולון", '📐 4 חדרים · 98 מ"ר · קומה 3', '🚗 חניה אחת', '✨ משופצת', '✅ מעלית · ממ"ד', '💰 *2,650,000 ₪*', '', 'לפרטים ותמונות: https://api.nadlanup.co.il/s/TOKEN'].join('\n')
  check('הנוסח מהפיד: שורה לכל פרט, עם האימוג\'ים, הקישור האישי ובלי מספר בית', r.feed === WANT, r.feed)
  check('הנוסח מה-CRM זהה לנוסח מהפיד, אות באות', r.crm === r.feed, r.crm)
  check('נכס בלי פרטים ובלי מחיר: אין שורות ריקות מתוכן ואין "0 ₪"', !/📐|🚗|✨|✅|💰|undefined|null/.test(r.bare) && r.bare.includes('📍 חולון'), r.bare)
  check('הקישור לוואטסאפ שומר על האימוג\'ים באייפון (בלי wa.me)', r.wa.startsWith('https://api.whatsapp.com/send?text=') && decodeURIComponent(r.wa).endsWith('היי 👋'), r.wa)
  check('הודעה לקבוצה: גם בה אין מספר בית', !/קורצ'אק 8|דירה 4\b/.test(r.group), r.group)
  await page.browserContext().close()
}

// ================================================================ 2. the screens of the demo
for (const [tag, vp, mode] of [['390-day', PHONE, 'day'], ['390-night', PHONE, 'night'], ['1440-day', DESK, 'day'], ['1440-night', DESK, 'night']])
  parts[tag] = async () => {
    const page = await device(makeServer(), { who: 'demo', vp, mode })
    // --- the CRM
    for (const [name, path] of [['לקוחות', '/app/crm'], ['נכסים', '/app/crm?v=properties']]) {
      await page.go(path, 900)
      const t = await page.words('#main')
      const locked = await page.evaluate(() => ['[data-crm-activity]', '.ct-locked-types', '.ct-office', '[data-act="crm-log-locked"]'].filter((s) => document.querySelector(s)))
      check(`${tag}: CRM ${name}: שלושת האלמנטים הנעולים לא מוצגים`, !locked.length && !/זמין במשרד|רישום פעילות|אנשי מקצוע/.test(t), [locked, t.slice(0, 400)])
      check(`${tag}: CRM ${name}: "היסטוריית פרסומים" נשארה, ואין גלילה אופקית`, t.includes('היסטוריית פרסומים') && (await page.sideways()) <= 0, await page.sideways())
      if (name === 'לקוחות') {
        const chips = await page.$$eval('.ct-types .ct-chip', (els) => els.map((e) => e.innerText.replace(/[\d\s]+/g, '')))
        check(`${tag}: CRM לקוחות: חמשת הפילטרים הפעילים נשארו`, chips.join() === 'קונים,מוכרים,שוכרים,משכירים,הפניות', chips)
        const top = await page.$eval('.ct-table tbody tr', (e) => e.getBoundingClientRect().top)
        check(`${tag}: CRM לקוחות: הלקוח הראשון נראה בלי גלילה`, top < vp.height - (vp === PHONE ? 100 : 60), top)
        await shot(page, `crm-clients-${tag}`)
      } else check(`${tag}: CRM נכסים: ההודעה על פרטיות בעל הנכס נשארה`, /בעל הנכס/.test(t), t.slice(0, 500))
    }
    // --- the logo: from the CRM to the feed, and on the feed to its top
    const logo = vp === PHONE ? '.topbar-brand' : '.sidebar-brand'
    await page.tap(logo)
    await until(() => page.url().includes('/app/community'))
    await wait(900)
    check(`${tag}: לוגו: מה-CRM מגיעים לפיד, לא ללובי`, new URL(page.url()).pathname.endsWith('/app/community') && (await page.has('[data-rooms]')), page.url())
    await page.evaluate(() => window.scrollTo(0, 1500))
    await wait(250)
    const low = await page.evaluate(() => scrollY)
    await page.tap(logo)
    const rose = await until(() => page.evaluate(() => scrollY < 5))
    check(`${tag}: לוגו: כשכבר בפיד, גוללים לראש העמוד`, low > 500 && rose && new URL(page.url()).pathname.endsWith('/app/community'), [low, page.url()])

    // --- the names and the rooms
    const row = await page.$$eval('[data-rooms] [data-room]', (els) => els.map((e) => [e.dataset.room, e.innerText.trim()]))
    check(`${tag}: שורת הסינון: "${NEW_NAME}" עם אותו מזהה, ובלי "עסקאות שנסגרו"`, row.some(([id, t]) => id === 'referrals' && (t.includes(NEW_NAME) || t.includes('הפניות'))) && !row.some(([id, t]) => id === 'wins' || WINS.test(t)), row)
    const rail = await page.words('.comm-rail')
    check(`${tag}: רשימת הנושאים בצד: השם החדש ובלי "עסקאות שנסגרו"`, !WINS.test(rail) && !rail.includes(OLD_NAME) && (vp === PHONE || rail.includes(NEW_NAME)), rail)
    // each room by its old address: the ids did not change, so what was published is where it was
    const tagsIn = async (id) => {
      await page.go(`/app/community?topic=${id}`, 500)
      return page.$$eval('article .fb-topic', (els) => [...new Set(els.map((e) => e.innerText.trim()).filter(Boolean))])
    }
    const refTags = await tagsIn('referrals')
    check(`${tag}: תגית בראש פוסט: פוסטים קיימים של הפניות מוצגים בשם החדש`, refTags.join() === NEW_NAME, refTags)
    const winTags = await tagsIn('wins')
    check(`${tag}: פוסטים ישנים של עסקאות לא נעלמו: בכתובת של החדר הם מוצגים`, winTags.length === 1 && WINS.test(winTags[0]), winTags)
    await page.go('/app/community', 500)
    await page.tap('[data-act="share"]')
    await page.waitForSelector('[data-share-sheet]', { visible: true })
    await wait(500)
    const sheet = await page.words('[data-share-sheet]')
    check(`${tag}: תפריט השיתוף: "${NEW_NAME}", בלי השם הישן ובלי "עסקה שנסגרה"`, sheet.includes(NEW_NAME) && !sheet.includes(OLD_NAME) && !WINS.test(sheet) && !(await page.has('[data-intent="win"]')) && (await page.sideways()) <= 0, sheet)
    await shot(page, `share-menu-${tag}`)
    await page.tap('[data-intent="referral"]')
    await wait(900)
    const titles = await page.$$eval('.modal h2, .modal h3', (els) => els.map((e) => e.innerText.trim()))
    check(`${tag}: כותרת טופס ההפניה: "${NEW_NAME}"`, titles.includes(NEW_NAME) && !titles.includes(OLD_NAME), titles)

    // --- the search
    await page.go('/app/community', 700)
    await page.evaluate(() => document.querySelector('button[aria-label^="חיפוש בקהילה"]').click())
    await page.waitForSelector('[data-search-screen]', { visible: true })
    await wait(600)
    const look = () => page.evaluate(() => {
      const box = (e) => e.getBoundingClientRect()
      const body = document.querySelector('[data-search-body]')
      const list = document.querySelector('.fsr-chips')
      const chips = [...list.querySelectorAll('.fsr-chip')]
      const hint = document.querySelector('.fsr-found')
      const hits = chips.filter((a, i) => chips.some((b, j) => j > i && box(a).left < box(b).right - 1 && box(b).left < box(a).right - 1 && box(a).top < box(b).bottom - 1 && box(b).top < box(a).bottom - 1))
      const before = body.scrollTop
      body.scrollTop = 1e6
      const end = { last: box([...body.children].at(-1)).bottom, foot: box(document.querySelector('.fsr-foot')).top }
      body.scrollTop = before
      return { n: chips.length, cut: list.scrollHeight - list.clientHeight, out: chips.filter((c) => c.scrollWidth > c.clientWidth + 1 || box(c).left < box(body).left - 1 || box(c).right > box(body).right + 1).length, last: Math.max(...chips.map((c) => box(c).bottom)), hint: box(hint).top, hits: hits.length, end, field: box(document.querySelector('.fsr-field')).bottom, first: box(body).top }
    })
    const v = await look()
    check(`${tag}: חיפוש: כל ${v.n} הערים מוצגות במלואן, בלי חיתוך ובלי חפיפה ביניהן`, v.n > 3 && v.cut <= 0 && v.out === 0 && v.hits === 0, v)
    check(`${tag}: חיפוש: הטקסט "כותבים עיר..." מתחיל מתחת לעיר האחרונה`, v.hint >= v.last + 8 && (await page.words('.fsr-found')).includes('כותבים עיר, שם של מתווך או נכס'), v)
    check(`${tag}: חיפוש: שום דבר לא נחתך מאחורי הכפתור או השדה, ואין גלילה אופקית`, v.end.last <= v.end.foot + 1 && v.first >= v.field && (await page.sideways()) <= 0, v)
    await shot(page, `search-${tag}`)
    await page.type('[data-f="search"]', 'חיפה')
    await wait(300)
    const found = await page.evaluate(() => ({ results: document.querySelector('.fsr-found').getBoundingClientRect().top, cities: document.querySelector('.fsr-cities').getBoundingClientRect().top, at: document.activeElement?.outerHTML.slice(0, 160), n: document.querySelectorAll('.fsr-hit').length }))
    check(`${tag}: חיפוש: בזמן הקלדה התוצאות עומדות מעל הערים, והשדה נשאר בפוקוס`, found.n > 0 && found.results < found.cities && (await page.evaluate(() => document.activeElement?.dataset.f === 'search')), found)

    // --- the window "שיתוף לקונה"
    await page.go('/app/community?topic=coop', 900)
    await page.tap('[data-act="buyer-share"]')
    await page.waitForSelector('[data-share-text]', { visible: true })
    await wait(600)
    const text = await page.$eval('[data-share-text]', (e) => e.value)
    check(`${tag}: "שיתוף לקונה": הנוסח המעוצב`, text.startsWith(`היי 👋\n${HELLO}\n\n🏠 *`) && /\n📍 .+\n📐 /.test(text) && text.includes('💰') && !text.includes('יכול להיות שמצאתי'), text)
    check(`${tag}: "שיתוף לקונה": אין מספר בשורת הכתובת, ואין גלילה אופקית`, !/\d/.test(text.match(/📍.*/)[0]) && (await page.sideways()) <= 0, text)
    check(`${tag}: "שיתוף לקונה": כל שורה מתחילה מימין, גם שורת המחיר`, await page.$eval('[data-share-text]', (e) => getComputedStyle(e).direction === 'rtl' && getComputedStyle(e).unicodeBidi !== 'plaintext'))
    await shot(page, `buyer-share-${tag}`)
    await page.$eval('[data-share-text]', (e) => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(e, 'נוסח שלי')
      e.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await wait(150)
    check(`${tag}: "שיתוף לקונה": עריכה ידנית נכנסת לקישור הוואטסאפ`, decodeURIComponent(await page.$eval('[data-act="share-wa"]', (e) => e.href)).endsWith('text=נוסח שלי'))
    check(`${tag}: אין שגיאות בדף`, page.errors.length === 0, page.errors)
    await page.browserContext().close()
  }

// ================================================================ 3. a signed-in broker, over the server's own code
parts.signed = async () => {
  const s = makeServer()
  const token = await s.signIn(A.email)
  const tokenB = await s.signIn(B.email)
  const STREET = "יאנוש קורצ'אק 9173"
  const made = await s.call('/api/crm/properties', { method: 'POST', token, body: { title: `דירת 4 חדרים, ${STREET}`, deal_type: 'sale', category: 'home', property_type: 'דירה', city_name: 'חיפה', neighborhood_name: 'נווה שאנן', street_name: STREET, building_no: '9173', apartment_no: '8264', rooms: 4, sqm: 98, price: 1690000, floor: '3', total_floors: 6, features: ['מעלית'], description: `ברחוב ${STREET}, דירה 8264. דירה מוארת עם מרפסת 12 מ"ר`, coop_pct: 1, seller_name: 'משה אברהמי', seller_phone: '052-8887766' } })
  const id = made.data.property.id
  const post = (await s.call('/api/community/posts', { method: 'POST', token, body: { topic: 'coop', title: 'דירת 4 חדרים בחיפה', city: 'חיפה', neighborhood: 'נווה שאנן', street: STREET, property_type: 'דירה', price: 1690000, rooms: 4, sqm: 98, show_price: 1, property_id: id, tags: ['~is=property', '~deal=sale', '~group=home', '~floor=3', '~parking=1', '~elev=1'] } })).data.post
  await s.call('/api/community/posts', { method: 'POST', token, body: { topic: 'wins', body: 'סגרנו עסקה בנווה שאנן', city: 'חיפה' } })
  await s.call('/api/community/posts', { method: 'POST', token, body: { topic: 'referrals', body: 'קונה שמחפש בחיפה', city: 'חיפה' } })
  const LEAK = ['9173', '8264', 'משה אברהמי', '8887766']
  const b = await device(s, { me: B, token: tokenB })
  await b.go('/app/community', 1500)
  const tags = await b.$$eval('.fb-topic', (els) => els.map((e) => e.innerText.trim()))
  check('מחובר: פוסטים קיימים בשרת מוצגים, גם של הפניות (בשם החדש) וגם של עסקאות', tags.includes(NEW_NAME) && tags.some((t) => WINS.test(t)), tags)
  await b.go('/app/community?topic=wins', 900)
  check('מחובר: קישור ישן לחדר העסקאות עדיין נפתח, בלי הזמנה לפוסט חדש', (await b.words('#main')).includes('סגרנו עסקה בנווה שאנן') && !(await b.words('.topic-head')).includes('פוסט חדש'), await b.words('.topic-head'))
  await b.go('/app/community?topic=coop', 900)
  await b.tap('[data-act="buyer-share"]')
  await b.waitForSelector('[data-share-text]', { visible: true })
  await wait(400)
  const text = await b.$eval('[data-share-text]', (e) => e.value)
  const link = text.match(/https:\/\/\S+/)?.[0] ?? ''
  check('מחובר: "שיתוף לקונה" עם קישור אישי, רחוב בלי מספר, ובלי שום פרט פרטי', /\/s\/[\w-]{22,}$/.test(link) && text.includes("📍 רח' יאנוש קורצ'אק, שכונת נווה שאנן, חיפה") && !LEAK.some((x) => text.includes(x)), text)
  await b.browserContext().close()
  const tok = link.split('/s/')[1]
  for (const [name, path, act, vp, mode] of [['/p/:id', `/p/${id}`, 'ask-broker', PHONE, 'day'], ['/p/s/:token', `/p/s/${tok}`, 'wa-sharer', DESK, 'night']]) {
    const buyer = await device(s, { who: 'buyer', vp, mode })
    await buyer.go(path, 900)
    const seen = await buyer.evaluate(() => document.querySelector('#root').outerHTML + document.title)
    const hello = decodeURIComponent(await buyer.$eval(`[data-act="${act}"]`, (e) => e.href))
    check(`${name}: אין מספר בית או דירה בשום מקום בדף, ושם הרחוב נשאר`, !LEAK.some((x) => seen.includes(x)) && (await buyer.words('[data-fact="place"]')).includes("יאנוש קורצ'אק"), LEAK.filter((x) => seen.includes(x)))
    check(`${name}: ההודעה למתווך מסתיימת ב"ואשמח לתאם סיור בנכס."`, hello.includes('ואשמח לתאם סיור בנכס.') && !hello.includes('ואשמח לפרטים') && /היי (רון לוי|דנה כהן)/.test(hello) && !LEAK.some((x) => hello.includes(x)), hello)
    check(`${name}: בלי גלילה אופקית ובלי שגיאות`, (await buyer.sideways()) <= 0 && buyer.errors.length === 0, buyer.errors)
    if (name === '/p/:id') check('/p/:id: "4 חדרים" ו"מרפסת 12 מ"ר" לא נפגעו', /4 חדרים/.test(await buyer.words('h1')) && (await buyer.words('.pubp-words')).includes('מרפסת 12 מ"ר'), await buyer.words('.pubp-words'))
    await shot(buyer, name === '/p/:id' ? 'p-id-390-day' : 'p-s-1440-night')
    await buyer.browserContext().close()
  }
  void post
}

// ================================================================ 4. the map
parts.map = async () => {
  const page = await device(makeServer(), { who: 'demo' })
  /** the form of a new property opens on a draft that is kept in the browser: here, one with the city already picked */
  const pickCity = async (city) => {
    await page.go('/app/crm?v=properties', 500)
    await page.evaluate((c) => localStorage.setItem('nadlanup-crm-draft-v1', JSON.stringify({ card: { kind: 'property', category: 'home', ptype: 'דירה', deal: 'sale', city: c, hood: '', street: '', houseNo: '', aptNo: '', rooms: '3', sqm: '80', price: '2000000', extras: [], notes: '' }, client: '', photos: [], at: Date.now() })), city)
    await page.go('/app/crm?v=properties', 500)
    await page.evaluate(() => [...document.querySelectorAll('#main button')].find((b) => b.innerText.includes('כרטיס חדש')).click())
    await page.waitForSelector('[data-form="new-property"] .pl-city', { visible: true, timeout: 10000 })
    await wait(1300)
    await page.$eval('[data-form="new-property"] .pl-city', (e) => e.scrollIntoView({ block: 'center' }))
    await wait(300)
  }
  await pickCity('בת ים')
  const bat = await page.evaluate(() => ({ city: document.querySelector('.pl-city')?.innerText, btn: !!document.querySelector('[data-act="open-map"]'), map: !!document.querySelector('[data-hood-map], .hm, .hm-stage'), t: document.body.innerText }))
  check('בת ים: אין כפתור מפה, אין מסגרת ואין "אין גבול שכונה במפה"', bat.city === 'בת ים' && !bat.btn && !bat.map && !bat.t.includes('אין גבול שכונה'), { ...bat, t: '' })
  const wide = await page.evaluate(() => {
    const pl = document.querySelector('[data-form="new-property"] .pl')
    return pl.parentElement.clientWidth - pl.getBoundingClientRect().width
  })
  check('בת ים: שדה השכונה ברוחב מלא, בלי מרווח ריק במקום המפה, ובלי גלילה אופקית', wide < 40 && (await page.sideways()) <= 0, wide)
  await shot(page, 'map-bat-yam-390-day')
  await pickCity('חיפה')
  check('חיפה: כפתור המפה נשאר ופותח מפה', await (async () => {
    if (!(await page.has('[data-act="open-map"]'))) return false
    await page.tap('[data-act="open-map"]')
    return until(() => page.has('[data-hood-map="חיפה"]'))
  })())
  await page.browserContext().close()
}

// ================================================================ 5. the landing pages keep their own logo
parts.landing = async () => {
  const page = await device(makeServer(), { who: 'buyer' })
  for (const path of ['/kehila/', '/kehila/early', '/kehila/join']) {
    await page.go(path, 500)
    const links = await page.evaluate(() => [...document.querySelectorAll('.cb-logo')].map((e) => e.closest('a')?.getAttribute('href') ?? ''))
    check(`${path}: יש לוגו, והוא לא מוביל לתוך האפליקציה`, links.length > 0 && !links.some((h) => h.includes('/app')), links)
  }
  await page.browserContext().close()
}

const chosen = Object.keys(parts).filter((x) => want.includes(x))
await new Promise((ok, no) => door.once('error', no).listen(8787, 'localhost', ok))
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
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
