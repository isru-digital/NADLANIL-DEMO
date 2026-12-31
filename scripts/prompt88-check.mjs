// פרומפט 88: מתווך עובד בעד 3 ערים. הבדיקה מכסה את הכלל בשרת (הרשמה, הרשמה מוקדמת, פרופיל, רשומות ישנות עם 4+ ערים,
// מסך הניהול) ואת המסכים (עריכת פרופיל, /kehila/join, /kehila/early, "הערים שלי" בפיד במצב הדגמה), כולל התאמה מלאה
// בין נירמול שמות הערים באתר (src/config/brokerCities.ts) לנירמול בשרת (server/src/cities.js).
// השרת כאן הוא הקוד האמיתי של server/src מעל מסד זמני בזיכרון (לא D1 החי ולא השרת החי).
// הרצה: node --no-warnings scripts/prompt88-check.mjs [תיקיית צילומים]     PART=server,parity,profile,veteran,early,register,demo,shots
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'
import { registerHooks } from 'node:module'

// the Worker's mail file asks for Cloudflare's own sockets; in test mode no mail leaves, so an empty stand-in is enough
registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')
const { community } = await import('../server/src/community.js')
const srvCities = await import('../server/src/cities.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-88'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'server,parity,profile,veteran,early,register,demo,shots').split(',')
let browser
guard(() => browser)
const wait = (ms) => (browser ? settle(() => browser, ms) : new Promise((r) => setTimeout(r, ms)))
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 900) + ']'}`)
}
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }
const TOO_MANY = 'אפשר לבחור עד 3 יישובים.'
const FULL = 'אפשר לבחור עד 3 יישובים. כדי להוסיף עיר אחרת, יש להסיר עיר שנבחרה.'
const over = (n) => `נבחרו ${n} מתוך 3 ערים - כדי לשמור שינוי בערים, יש להסיר ערים עד ל-3 לכל היותר.`
const count = (n) => `עד 3 יישובים (נבחרו ${n}/3)`
const HEBREW = /[\u0590-\u05FF]/
const until = async (is, ms = 7000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) if (await is()) return true
  return false
}

// ---------------------------------------------------------------- the server: its real code over a database in memory
function makeServer() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('server/schema.sql', 'utf8'))
  const env = {
    TEST_MODE: '1',
    SITE_URL: 'http://localhost:5240',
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
  const s = { db, env, log: [], refuse: false, rows: (t) => db.prepare(`SELECT * FROM ${t}`).all() }
  /** one call to the Worker itself, the way a browser on the local site makes it */
  s.call = async (path, { method = 'GET', body, token } = {}) => {
    const headers = { origin: 'http://localhost:5240', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }
    const res = await worker.fetch(new Request('http://localhost:8787' + path, { method, headers, ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) }), env)
    const text = await res.text()
    let data = null
    try {
      data = JSON.parse(text)
    } catch {
      /* not JSON */
    }
    return { status: res.status, data, text }
  }
  s.fresh = () => s.call('/api/test/rate', { method: 'DELETE' })
  s.signIn = async (email) => {
    await s.fresh()
    await s.call('/api/login', { method: 'POST', body: { email } })
    const code = s.rows('outbox').filter((m) => m.to_email === email).at(-1)?.subject.match(/^(\d{6})/)?.[1]
    return (await s.call('/api/session', { method: 'POST', body: { email, code } })).data
  }
  s.member = (m) =>
    db.prepare('INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(m.id, m.name, m.phone, m.email, m.license, m.work, m.office_name, JSON.stringify(m.cities), m.areas ?? '', m.status ?? 'approved', Date.now())
  return s
}

// ================================================================ the server's own doors
const parts = {}
parts.server = async () => {
  const s = makeServer()
  s.db.prepare('INSERT INTO staff (email, name, approver, created_at) VALUES (?,?,1,?)').run('staff88@test.local', 'בודק', Date.now())
  const four = ['תל אביב', 'רמת גן', 'חיפה', 'אשדוד']
  const three = ['תל אביב', 'רמת גן', 'חיפה']
  const twins = ['תל אביב', 'תל-אביב', 'תל אביב-יפו', '  רמת   גן ', 'קרית אונו', 'קריית אונו']
  const badTypes = { 'מחרוזת במקום רשימה': 'תל אביב', 'אובייקט': { 0: 'תל אביב' }, 'מספר': 5, 'null בתוך הרשימה': ['תל אביב', null], 'מספר בתוך הרשימה': ['תל אביב', 7], 'שם ריק בתוך הרשימה': ['תל אביב', '   '], 'אובייקט בתוך הרשימה': [{ name: 'תל אביב' }], 'שם של 41 תווים': ['א'.repeat(41)] }

  // ---- POST /api/register
  const reg = (i, cities) => ({ name: 'בדיקה שמונים ושמונה', phone: '050-555-0188', email: `reg88-${i}@test.local`, license: '1234567', work: 'solo', office_name: '', ...(cities === undefined ? {} : { cities }), areas: '' })
  const post = async (path, body) => (await s.fresh(), s.call(path, { method: 'POST', body }))
  let r = await post('/api/register', reg('four', four))
  check('register: 4 ערים שונות נדחות ב-400 עם ההודעה בעברית, באותו פורמט שגיאות (error + fields)', r.status === 400 && r.data?.fields?.cities === TOO_MANY && r.data?.error === 'חסרים פרטים.', r.data)
  check('register: 4 ערים לא יוצרות שורה במסד', s.rows('members').length === 0, s.rows('members').length)
  for (const [what, v] of Object.entries(badTypes)) {
    r = await post('/api/register', reg('bad', v))
    check(`register: ${what} נדחה ב-400 בעברית, בלי שורה`, r.status === 400 && HEBREW.test(r.data?.fields?.cities ?? '') && s.rows('members').length === 0, r.data)
  }
  r = await post('/api/register', reg('none', []))
  const r2 = await post('/api/register', reg('none', undefined))
  check('register: 0 ערים נשאר כמו שהיה ("בוחרים לפחות עיר אחת.")', r.status === 400 && r.data.fields.cities === 'בוחרים לפחות עיר אחת.' && r2.status === 400 && r2.data.fields.cities === 'בוחרים לפחות עיר אחת.', [r.data, r2.data])
  r = await post('/api/register', reg('three', three))
  let row = s.rows('members').find((m) => m.email === 'reg88-three@test.local')
  check('register: 3 ערים נשמרות', r.status === 200 && JSON.parse(row?.cities ?? '[]').join('|') === three.join('|'), [r.data, row?.cities])
  r = await post('/api/register', reg('twins', twins))
  row = s.rows('members').find((m) => m.email === 'reg88-twins@test.local')
  check('register: כפילויות באיות מתאחדות לעיר אחת, והשם נשמר נקי ולא כ-slug', r.status === 200 && row?.cities === JSON.stringify(['תל אביב', 'רמת גן', 'קרית אונו']), [r.data, row?.cities])

  // ---- POST /api/early-signup
  const early = (i, cities) => ({ full_name: 'בדיקה מוקדמת', license_no: '1234567', phone: `050-55501${String(i).padStart(2, '0')}`, email: `audit-max3-${i}@invalid.test`, ...(cities === undefined ? {} : { cities }), consent_privacy: true })
  r = await post('/api/early-signup', early(1, four))
  check('early-signup: 4 ערים שונות נדחות ב-400 עם ההודעה בעברית, באותו פורמט (error + fields)', r.status === 400 && r.data?.fields?.cities === TOO_MANY && r.data?.error === 'חסרים פרטים.', r.data)
  check('early-signup: 4 ערים לא יוצרות שורה במסד', s.rows('community_waitlist').length === 0)
  for (const [what, v] of Object.entries(badTypes)) {
    r = await post('/api/early-signup', early(2, v))
    check(`early-signup: ${what} נדחה ב-400 בעברית, בלי שורה`, r.status === 400 && HEBREW.test(r.data?.fields?.cities ?? '') && s.rows('community_waitlist').length === 0, r.data)
  }
  r = await post('/api/early-signup', early(3, []))
  check('early-signup: 0 ערים נשאר כמו שהיה ("בוחרים לפחות עיר אחת.")', r.status === 400 && r.data.fields.cities === 'בוחרים לפחות עיר אחת.', r.data)
  r = await post('/api/early-signup', early(4, three))
  check('early-signup: 3 ערים נשמרות', r.status === 200 && s.rows('community_waitlist').at(-1)?.cities_json === JSON.stringify(three), [r.data, s.rows('community_waitlist').at(-1)?.cities_json])
  r = await post('/api/early-signup', early(5, twins))
  check('early-signup: כפילויות באיות מתאחדות, והשם נשמר נקי', r.status === 200 && s.rows('community_waitlist').at(-1)?.cities_json === JSON.stringify(['תל אביב', 'רמת גן', 'קרית אונו']), s.rows('community_waitlist').at(-1)?.cities_json)

  // ---- PATCH /api/community/profile
  r = await s.call('/api/community/profile', { method: 'PATCH', body: { tagline: 'x' } })
  check('profile: בלי סשן 401', r.status === 401, r.status)
  const staff = (await s.signIn('staff88@test.local'))?.token
  const threeId = s.rows('members').find((m) => m.email === 'reg88-three@test.local')?.id
  r = await s.call(`/api/admin/members/${threeId}/approve`, { method: 'POST', token: staff })
  const me = (await s.signIn('reg88-three@test.local'))?.token
  check('profile: מתווך שאושר נכנס', !!staff && r.status === 200 && !!me, [r.status, !!me])
  const patch = (body, token = me) => s.call('/api/community/profile', { method: 'PATCH', token, body })
  r = await patch({ tagline: 'מומחה לצפון' })
  check('profile: עדכון חלקי בלי cities מצליח, והערים נשארות', r.status === 200 && r.data.profile.tagline === 'מומחה לצפון' && r.data.profile.cities.join('|') === three.join('|'), r.data)
  r = await patch({ cities: four })
  check('profile: 4 ערים שונות נדחות ב-400 עם ההודעה בעברית', r.status === 400 && r.data?.fields?.cities === TOO_MANY, r.data)
  check('profile: אחרי הדחייה שום עיר לא נשמרה', (s.rows('member_profiles')[0]?.cities_json ?? '[]') === '[]', s.rows('member_profiles'))
  for (const [what, v] of Object.entries(badTypes)) {
    r = await patch({ cities: v })
    check(`profile: ${what} נדחה ב-400 בעברית`, r.status === 400 && HEBREW.test(r.data?.fields?.cities ?? ''), r.data)
  }
  r = await patch({ cities: [] })
  check('profile: רשימה ריקה נשארת כמו שהיתה (400 "חסר")', r.status === 400 && r.data.fields.cities === 'חסר', r.data)
  r = await patch({ cities: ['חיפה', 'נשר', 'טירת כרמל'] })
  check('profile: 3 ערים נשמרות', r.status === 200 && r.data.profile.cities.join('|') === 'חיפה|נשר|טירת כרמל', r.data)
  r = await patch({ cities: twins })
  check('profile: כפילויות באיות מתאחדות, והשם נשמר נקי', r.status === 200 && s.rows('member_profiles')[0].cities_json === JSON.stringify(['תל אביב', 'רמת גן', 'קרית אונו']), s.rows('member_profiles')[0]?.cities_json)

  // ---- old rows with more than three cities: nothing falls, nothing is cut
  const five = ['תל אביב', 'רמת גן', 'גבעתיים', 'הרצליה', 'רעננה']
  s.member({ id: '88e0000000000e01', name: 'ותיק בדיקה', phone: '050-555-0171', email: 'old88@test.local', license: '7654321', work: 'solo', office_name: '', cities: five })
  s.member({ id: '88e0000000000e02', name: 'ממתין ותיק', phone: '050-555-0172', email: 'wait88@test.local', license: '7654322', work: 'solo', office_name: '', cities: four, status: 'pending' })
  const old = (await s.signIn('old88@test.local'))?.token
  r = await s.call('/api/community/profile', { token: old })
  check('רשומה ישנה עם 5 ערים: GET profile מחזיר את כולן (מ-members.cities)', r.status === 200 && r.data.profile.cities.join('|') === five.join('|'), r.data)
  r = await s.call('/api/community/posts?limit=20&cities=' + encodeURIComponent(five.join(',')), { token: old })
  check('רשומה ישנה עם 5 ערים: GET posts לא נופל', r.status === 200 && Array.isArray(r.data.posts), r.data)
  r = await patch({ tagline: 'ותיק בשטח' }, old)
  check('רשומה ישנה: עדכון שורת אפיון בלי cities מצליח, ו-5 הערים נשארות', r.status === 200 && r.data.profile.cities.length === 5 && JSON.parse(s.rows('members').find((m) => m.id === '88e0000000000e01').cities).length === 5, r.data)
  r = await patch({ cities: five }, old)
  check('רשומה ישנה: שליחה של 5 ערים נדחית ב-400', r.status === 400 && r.data.fields.cities === TOO_MANY, r.data)
  r = await patch({ cities: five.slice(0, 3) }, old)
  check('רשומה ישנה: אחרי ירידה ל-3 השמירה מצליחה', r.status === 200 && r.data.profile.cities.length === 3, r.data)
  r = await s.call('/api/admin/members', { token: staff })
  const waiting = r.data?.members?.find((m) => m.id === '88e0000000000e02')
  check('מסך הניהול: הרשימה נטענת עם בקשה ישנה של 4 ערים, וכולן מוצגות', r.status === 200 && waiting?.cities?.length === 4, waiting)
  r = await s.call('/api/admin/members/88e0000000000e02/approve', { method: 'POST', token: staff })
  check('מסך הניהול: אישור של בקשה ישנה עם 4 ערים מצליח, והערים לא נחתכות', r.status === 200 && JSON.parse(s.rows('members').find((m) => m.id === '88e0000000000e02').cities).length === 4, r.data)
  s.db.prepare("INSERT INTO community_waitlist (id, full_name, license_no, phone, email, cities_json, consent_privacy, created_at) VALUES ('88f0000000000f01', 'מוקדם ותיק', '1234567', '0505550199', 'early-old88@test.local', ?, 1, ?)").run(JSON.stringify(four), Date.now())
  r = await s.call('/api/admin/early-signups', { token: staff })
  check('מסך הניהול: רשימת ההרשמה המוקדמת נטענת עם נרשם ישן של 4 ערים', r.status === 200 && r.data.signups.find((x) => x.id === '88f0000000000f01')?.cities.length === 4, r.data?.signups?.length)
  r = await s.call('/api/admin/early-signups/88f0000000000f01/status', { method: 'POST', token: staff, body: { status: 'contacted' } })
  check('מסך הניהול: שינוי סטטוס לנרשם ישן של 4 ערים מצליח', r.status === 200 && r.data.signup.cities.length === 4, r.data)

  // ---- what another broker sees stays the closed list
  r = await s.call('/api/community/members', { token: me })
  const keys = [...new Set((r.data?.members ?? []).flatMap((m) => Object.keys(m)))].sort().join()
  check('פרטיות: רשימת המתווכים מחזירה רק id, שם, שורת אפיון וערים, בלי מייל ובלי טלפון', r.status === 200 && keys === 'cities,display_name,id,tagline' && !/@test\.local|050-555/.test(r.text), keys)
  r = await s.call('/api/admin/members', { token: me })
  check('הרשאות: מתווך לא פותח את מסך הניהול', r.status === 403 || r.status === 401, r.status)
}

// ================================================================ the browser
const person = (id, name, cities, areas = '') => ({ id, name, phone: '050-555-01' + id.slice(-2), email: `${id}@example.com`, license: '12345' + id.slice(-2), work: 'solo', office_name: '', cities, areas, status: 'approved', license_status: '', registry_name: '' })
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' }
/** a browser of its own; with `who`, a signed-in broker whose calls reach the server's real code */
async function device(server, people, { who = '', vp = PHONE, mode = 'day', demo = false } = {}) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  page.errors = []
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text()) && page.errors.push(m.text().slice(0, 250)))
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  await page.setRequestInterception(true)
  page.on('request', async (req) => {
    const url = new URL(req.url())
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    const method = req.method()
    if (method === 'OPTIONS') return req.respond({ status: 204, headers: CORS }).catch(() => {})
    const body = req.postData()
    const path = url.pathname
    server.log.push({ who, method, path, body: body ? JSON.parse(body) : null })
    const m = people[(req.headers().authorization ?? '').replace('Bearer ', '')]
    let res
    if (path === '/api/me') res = m ? Response.json({ member: m, staff: null }) : Response.json({ error: 'צריך להתחבר.' }, { status: 401 })
    else if (path === '/api/community/profile' && method === 'PATCH' && server.refuse) res = Response.json({ error: 'יש פרט לא תקין.', fields: { cities: TOO_MANY } }, { status: 400 })
    else if (path.startsWith('/api/community/') && m) res = await community(server.env, new Request('http://x' + path + url.search, { method, ...(body ? { body } : {}) }), path, { member: server.db.prepare('SELECT * FROM members WHERE id = ?').get(m.id), staff: null }, { allowed: async () => true })
    else if (path.startsWith('/api/community/') || path.startsWith('/api/crm/')) res = Response.json({ error: 'צריך להתחבר.' }, { status: 401 })
    else res = await worker.fetch(new Request('http://localhost:8787' + path + url.search, { method, headers: { origin: 'http://localhost:5240', 'content-type': 'application/json' }, ...(body ? { body } : {}) }), server.env)
    server.log.at(-1).status = res.status
    return req.respond({ status: res.status, headers: CORS, contentType: 'application/json', body: await res.text() }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.demo) localStorage.setItem('nadlanup-demo-v1', '1')
    else if (o.who) localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: o.who, member: o.member, staff: null }))
    localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
  }, { demo, who, member: people[who] ?? null, mode })
  page.go = async (path, ms = 1100) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
    await wait(ms)
  }
  /** a real press on the thing, without a scroll of the page (the way the app's own buttons are pressed in a check) */
  page.tap = async (sel, ms = 350) => {
    await page.waitForSelector(sel, { timeout: 8000 })
    await page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
    await wait(ms)
  }
  page.fill = async (sel, v) => {
    await page.waitForSelector(sel, { timeout: 8000 })
    await page.$eval(sel, (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, v)
    await wait(250)
  }
  /** Enter inside a box, as the keyboard sends it */
  page.enter = async (sel) => {
    await page.focus(sel)
    await page.keyboard.press('Enter')
    await wait(300)
  }
  page.words = (sel = '#root') => page.$eval(sel, (e) => e.innerText).catch(() => '')
  /** what the field of the cities shows now, inside `root` */
  page.cities = (root) =>
    page.evaluate((root) => {
      const box = document.querySelector(root)
      if (!box) return null
      const q = (s) => [...box.querySelectorAll(s)]
      const note = box.querySelector('[data-msg="city-limit"]')
      return {
        count: box.querySelector('[data-city-count]')?.textContent.trim() ?? '',
        tags: q('[data-picked-city]').map((t) => t.dataset.pickedCity),
        tagsWithX: q('[data-picked-city] button[aria-label^="הסרת"]').length,
        on: q('[data-city][aria-checked="true"]').map((b) => b.dataset.city),
        open: q('[data-city][aria-checked="false"]:not([aria-disabled="true"])').map((b) => b.dataset.city),
        shut: q('[data-city][aria-checked="false"][aria-disabled="true"]').map((b) => b.dataset.city),
        dim: q('[data-city][aria-disabled="true"]').every((b) => Number(getComputedStyle(b).opacity) < 0.7),
        note: note?.textContent.trim() ?? '',
        live: note?.closest('[aria-live]')?.getAttribute('aria-live') ?? '',
        hits: q('[data-city-hit]').map((h) => ({ c: h.dataset.cityHit, on: h.getAttribute('aria-pressed') === 'true', shut: h.getAttribute('aria-disabled') === 'true' })),
      }
    }, root)
  return page
}
/** the feed is narrowed to one more city, from the search screen (the way a phone does it) */
const narrow = async (page, city) => {
  await page.tap('[data-act="open-search"]', 700)
  await page.tap(`[data-cities] [data-city="${city}"]`, 400)
  await page.keyboard.press('Escape')
  await wait(500)
}
const openEdit = async (page) => {
  await page.go('/app/community', 1500)
  await page.tap('[data-act="me-edit"]', 900)
  await page.waitForSelector('[data-profile-edit]', { timeout: 8000 })
}
const EDIT = '[data-profile-edit]'
const FIND = '[data-city-find="profile"] [data-f="city-find-all"]'
/** nothing of the field is cut or pushed out of the phone's width, and the save bar hides neither the note nor the neighbourhoods */
const fits = (page) =>
  page.evaluate(async () => {
    const form = document.querySelector('[data-profile-edit]')
    const modal = form.closest('.modal') ?? form.parentElement
    const scroller = [form, ...(function* (e) { while ((e = e.parentElement)) yield e })(form)].find((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) ?? modal
    const vw = document.documentElement.clientWidth
    const inside = (el) => { const r = el.getBoundingClientRect(); return r.left >= -0.5 && r.right <= vw + 0.5 && r.width > 0 }
    const field = form.querySelector('[data-picked-cities]').closest('fieldset')
    const parts = [...field.querySelectorAll('[data-picked-city], [data-city], [data-f="city-find-all"], [data-msg="city-limit"], [data-city-count]')]
    const cut = parts.filter((el) => !inside(el) || el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.trim().slice(0, 30) || el.tagName)
    // the hint inside the search box ("חיפוש עיר, כל הערים בישראל") is measured as it is drawn: it must fit the box
    const box = form.querySelector('[data-f="city-find-all"]')
    const cs = getComputedStyle(box)
    const pen = document.createElement('canvas').getContext('2d')
    pen.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
    const hint = { text: box.placeholder, needs: Math.ceil(pen.measureText(box.placeholder).width), has: Math.floor(box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)), boxWidth: Math.round(box.getBoundingClientRect().width), fieldWidth: Math.round(field.getBoundingClientRect().width) }
    const foot = () => form.querySelector('.pfe-foot').getBoundingClientRect().top
    const note = form.querySelector('[data-msg="city-limit"]')
    note.scrollIntoView({ block: 'nearest' })
    await new Promise((r) => setTimeout(r, 250))
    const noteClear = note.getBoundingClientRect().bottom <= foot() + 0.5
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' })
    await new Promise((r) => setTimeout(r, 900))
    const hoods = form.querySelector('.pfe-hoods')
    const atEnd = Math.abs(scroller.scrollTop + scroller.clientHeight - scroller.scrollHeight) < 3
    const hoodsClear = hoods.getBoundingClientRect().bottom <= foot() + 0.5
    return { hint, cut, wide: document.documentElement.scrollWidth - vw, modalWide: scroller.scrollWidth - scroller.clientWidth, noteClear, hoodsClear, atEnd, rtl: getComputedStyle(form).direction }
  })

// ---------------------------------------------------------------- the site's rule and the server's rule answer the same
parts.parity = async () => {
  const s = makeServer()
  const page = await device(s, {}, { vp: DESK })
  await page.go('/kehila/early', 600)
  const CASES = ['תל אביב', 'תל-אביב', 'תל אביב-יפו', 'תל אביב - יפו', 'תל־אביב', '  תל   אביב  ', 'קרית אונו', 'קריית אונו', 'קריית-אונו', 'קרית  גת', "ג'לג'וליה", 'ג׳לג׳וליה', 'מודיעין-מכבים-רעות', 'נוה ירק', 'נווה ירק', 'באר שבע', 'באר-שבע', 'כפר סבא\u00a0', 'רמת\tגן', '']
  const LISTS = [['תל אביב', 'תל-אביב', 'תל אביב-יפו'], ['קרית אונו', 'קריית אונו', 'רמת גן'], ['  חיפה ', 'חיפה', 'נשר', '', 'טירת כרמל'], []]
  const client = await page.evaluate(async (base, CASES, LISTS) => {
    const m = await import(/* @vite-ignore */ `${base}/src/config/brokerCities.ts`)
    return { max: m.MAX_BROKER_CITIES, nameMax: m.CITY_NAME_MAX, keys: CASES.map(m.cityKey), clean: CASES.map(m.cleanCity), unique: LISTS.map(m.uniqueCities), full: m.CITIES_FULL, over: m.citiesOver(5), count: m.cityCount(2) }
  }, green, CASES, LISTS).catch((e) => ({ error: String(e) }))
  const server = { max: srvCities.MAX_BROKER_CITIES, nameMax: srvCities.CITY_NAME_MAX, keys: CASES.map(srvCities.cityKey), clean: CASES.map(srvCities.cleanCity), unique: LISTS.map(srvCities.uniqueCities) }
  check('נירמול: המפתח של כל שם זהה באתר ובשרת', JSON.stringify(client.keys) === JSON.stringify(server.keys), [client.error ?? client.keys, server.keys])
  check('נירמול: השם הנקי וההסרה של כפילויות זהים באתר ובשרת', JSON.stringify(client.clean) === JSON.stringify(server.clean) && JSON.stringify(client.unique) === JSON.stringify(server.unique), [client.unique, server.unique])
  check('נירמול: אותו מקסימום (3 ערים) ואותו אורך שם (40) באתר ובשרת', client.max === 3 && server.max === 3 && client.nameMax === 40 && server.nameMax === 40, [client.max, server.max])
  const k = Object.fromEntries(CASES.map((c, i) => [c, server.keys[i]]))
  check('נירמול: "תל אביב", "תל-אביב" ו"תל אביב-יפו" הם עיר אחת', new Set([k['תל אביב'], k['תל-אביב'], k['תל אביב-יפו'], k['תל אביב - יפו'], k['תל־אביב'], k['  תל   אביב  ']]).size === 1, k)
  check('נירמול: "קרית" ו"קריית", גרש וגרשיים, מקף ורווחים כפולים מתאחדים', k['קרית אונו'] === k['קריית אונו'] && k['קריית-אונו'] === k['קרית אונו'] && k["ג'לג'וליה"] === k['ג׳לג׳וליה'] && k['באר שבע'] === k['באר-שבע'] && k['קרית  גת'] === 'קרית גת', k)
  check('נירמול: ערים שונות נשארות שונות', new Set([k['תל אביב'], k['קרית אונו'], k['באר שבע'], k['נוה ירק']]).size === 4 && k['נוה ירק'] === k['נווה ירק'], k)
  check('נירמול: השם נשמר כפי שנכתב (נקי), לא כ-slug', server.unique[1].join('|') === 'קרית אונו|רמת גן' && server.unique[2].join('|') === 'חיפה|נשר|טירת כרמל', server.unique)
  check('הטקסטים שבמסך הם אלה שבפרומפט', client.full === FULL && client.over === over(5) && client.count === count(2), [client.full, client.over, client.count])
  await page.close()
}

// ---------------------------------------------------------------- "עריכת פרופיל" of a signed-in broker
parts.profile = async () => {
  const s = makeServer()
  const people = { p1: person('88a0000000000a01', 'אורי בדיקה', ['תל אביב']) }
  s.member(people.p1)
  for (const [vp, name] of [[PHONE, 'טלפון 390'], [DESK, 'מחשב 1440']]) {
    s.db.exec('DELETE FROM member_profiles')
    const page = await device(s, people, { who: 'p1', vp })
    await openEdit(page)
    let c = await page.cities(EDIT)
    check(`${name}: עיר אחת: המונה "${count(1)}", והעיר כצ'יפ עם X`, c.count === count(1) && c.tags.join() === 'תל אביב' && c.tagsWithX === 1 && !c.note, c)
    await page.tap(`${EDIT} [data-city="רמת גן"]`)
    c = await page.cities(EDIT)
    check(`${name}: שתי ערים: "${count(2)}", שתיהן כצ'יפים, שאר הכפתורים פתוחים`, c.count === count(2) && c.tags.join() === 'תל אביב,רמת גן' && c.shut.length === 0 && c.open.length > 3 && !c.note, c)
    // a third one from the search: a city that is not among the quick buttons
    const quick = [...c.on, ...c.open]
    const far = ['אילת', 'צפת', 'דימונה'].filter((x) => !quick.includes(x))
    await page.fill(FIND, far[0])
    await page.tap(`${EDIT} [data-city-hit="${far[0]}"]`)
    c = await page.cities(EDIT)
    check(`${name}: עיר שלישית מהחיפוש (לא מהכפתורים המהירים) מופיעה כצ'יפ עם X, והמונה "${count(3)}"`, c.count === count(3) && c.tags.join() === `תל אביב,רמת גן,${far[0]}` && c.tagsWithX === 3, c)
    check(`${name}: ב-3 ערים כל הכפתורים שלא נבחרו נעולים ומעומעמים`, c.open.length === 0 && c.shut.length > 3 && c.dim, c)
    check(`${name}: ההודעה מתחת לשדה, עם aria-live="polite"`, c.note === FULL && c.live === 'polite', [c.note, c.live])
    await page.tap(`${EDIT} [data-city="${c.shut[0]}"]`)
    let d = await page.cities(EDIT)
    check(`${name}: לחיצה על כפתור נעול לא מוסיפה עיר רביעית`, d.tags.length === 3 && d.count === count(3) && d.note === FULL, d)
    await page.fill(FIND, far[1])
    d = await page.cities(EDIT)
    const hit = d.hits.find((h) => h.c === far[1])
    check(`${name}: בחיפוש, עיר שלא נבחרה מסומנת כנעולה`, !!hit && hit.shut && !hit.on, d.hits)
    await page.tap(`${EDIT} [data-city-hit="${far[1]}"]`)
    d = await page.cities(EDIT)
    check(`${name}: לחיצה על תוצאת חיפוש לא מוסיפה עיר רביעית, וההודעה מוצגת`, d.tags.length === 3 && !d.tags.includes(far[1]) && d.note === FULL, d)
    await page.enter(FIND)
    d = await page.cities(EDIT)
    check(`${name}: Enter בתיבת החיפוש לא מוסיף עיר רביעית, והחלון נשאר פתוח`, d?.tags.length === 3 && !d.tags.includes(far[1]), d)
    if (vp === PHONE) {
      await page.fill(FIND, '')
      const f = await fits(page)
      check('טלפון 390: שום צ\'יפ, כפתור עיר, תיבת החיפוש או ההודעה לא נחתכים, ואין גלילה אופקית', f.cut.length === 0 && f.wide <= 0 && f.modalWide <= 1 && f.rtl === 'rtl', f)
      check('טלפון 390: תיבת החיפוש ברוחב מלא, והכיתוב "חיפוש עיר, כל הערים בישראל" נכנס בה במלואו', f.hint.text === 'חיפוש עיר, כל הערים בישראל' && f.hint.needs <= f.hint.has && f.hint.boxWidth >= f.hint.fieldWidth - 2, f.hint)
      check('טלפון 390: כפתור "שמירה" הדביק לא מסתיר את ההודעה ולא את "שכונות עבודה" (גלילה חלקה עד הסוף)', f.noteClear && f.hoodsClear && f.atEnd, f)
    }
    // one off: the others open again at once
    await page.tap(`${EDIT} [data-picked-city="רמת גן"] button`)
    d = await page.cities(EDIT)
    check(`${name}: הסרת עיר ב-X מורידה ל-"${count(2)}", ההודעה נעלמת ושאר הערים נפתחות מיד`, d.count === count(2) && d.tags.join() === `תל אביב,${far[0]}` && d.shut.length === 0 && d.open.length > 3 && !d.note, d)
    await page.fill(FIND, far[1])
    await page.tap(`${EDIT} [data-city-hit="${far[1]}"]`)
    d = await page.cities(EDIT)
    check(`${name}: אחרי ההסרה אפשר לבחור עיר אחרת מהחיפוש`, d.tags.join() === `תל אביב,${far[0]},${far[1]}` && d.count === count(3), d)
    // the server says no: the words are shown inside the window, which stays open with what was picked
    s.refuse = true
    await page.tap('[data-act="save-profile"]', 900)
    const said = await page.words(`${EDIT} [data-err="save"]`)
    d = await page.cities(EDIT)
    check(`${name}: 400 מהשרת מוצג בעברית בתוך החלון, החלון נשאר פתוח והבחירות נשמרות`, said.includes(TOO_MANY) && d?.tags.join() === `תל אביב,${far[0]},${far[1]}`, [said, d?.tags])
    s.refuse = false
    await page.tap('[data-act="save-profile"]', 1000)
    await until(() => s.rows('member_profiles').length === 1)
    const closed = await until(async () => !(await page.$(EDIT)), 4000)
    check(`${name}: עם 3 ערים השמירה מצליחה, והן נשמרות בשרת`, closed && s.rows('member_profiles')[0]?.cities_json === JSON.stringify(['תל אביב', far[0], far[1]]), s.rows('member_profiles'))
    check(`${name}: בלי שגיאות בדפדפן`, page.errors.length === 0, page.errors)
    await page.close()
  }

  // ---- taking a city off: its own neighbourhoods go, a twin name of a city that stays is kept, the feed's filter is cleaned
  const idx = JSON.parse(readFileSync('src/config/geo-index.json', 'utf8'))
  const hoodsOf = (c) => JSON.parse(readFileSync(`public/geo/${idx[c].code}.json`, 'utf8')).hoods
  const [X, Y] = ['רמת גן', 'גבעתיים']
  const [hx, hy] = [hoodsOf(X), hoodsOf(Y)]
  const twin = hx.find((h) => hy.includes(h))
  const onlyX = hx.find((h) => !hy.includes(h))
  const onlyY = hy.find((h) => !hx.includes(h))
  const s2 = makeServer()
  const people2 = { p2: person('88b0000000000b02', 'דנה בדיקה', [X, Y], [twin, onlyX, onlyY].join(', ')) }
  s2.member(people2.p2)
  const page = await device(s2, people2, { who: 'p2', vp: PHONE })
  await page.go('/app/community', 1500)
  // the feed is narrowed to X alone
  await narrow(page, X)
  const chipsBefore = await page.$$eval('[data-city-chip]', (l) => l.map((e) => e.dataset.cityChip))
  check(`הכנה: הפיד מסונן לעיר ${X} בלבד`, chipsBefore.join() === X, chipsBefore)
  await page.tap('[data-act="me-edit"]', 1200)
  await page.waitForSelector(`${EDIT} [data-chip="hood"]`, { timeout: 8000 }).catch(() => {})
  const chips = () => page.$$eval(`${EDIT} [data-chip="hood"]`, (l) => l.map((e) => e.dataset.name))
  const before = await chips()
  check(`הכנה: שלוש שכונות עבודה שמורות ("${twin}" שקיימת בשתי הערים, אחת רק של ${X}, אחת רק של ${Y})`, [twin, onlyX, onlyY].every((h) => before.includes(h)), before)
  await page.tap(`${EDIT} [data-picked-city="${X}"] button`, 900)
  const after = await chips()
  check(`הסרת ${X}: השכונה שרק שלה ("${onlyX}") נמחקת`, !after.includes(onlyX), after)
  check(`הסרת ${X}: השכונה "${twin}" שקיימת גם ב${Y} נשארת, וגם "${onlyY}"`, after.includes(twin) && after.includes(onlyY), after)
  const words = await page.words(`${EDIT} .pfe-hoods`)
  check(`הסרת ${X}: אין ב"שכונות עבודה" תגית של העיר שהוסרה`, !words.includes(X), words.slice(0, 200))
  await page.tap('[data-act="save-profile"]', 1200)
  await until(() => s2.rows('member_profiles').length === 1)
  const patched = s2.log.filter((l) => l.method === 'PATCH' && l.path === '/api/community/profile').at(-1)
  check('השמירה שולחת את הערים (הן השתנו), והשרת שומר עיר אחת', patched?.body?.cities?.join() === Y && s2.rows('member_profiles')[0]?.cities_json === JSON.stringify([Y]), patched)
  await wait(900)
  const feed = await page.evaluate(() => ({ chips: [...document.querySelectorAll('[data-city-chip]')].map((e) => e.dataset.cityChip), text: document.querySelector('#root').innerText.length, bar: document.querySelector('[data-city-bar]')?.innerText.trim() ?? '' }))
  check(`אחרי השמירה הפילטר של הפיד לא מצביע על ${X}: בלי צ'יפ ישן ובלי מסך שבור`, !feed.chips.includes(X) && feed.text > 200 && !feed.bar.includes(X) && page.errors.length === 0, [feed, page.errors])
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('nadlanup-profile-v1:')) ?? '') ?? '{}'))
  check('השכונות שנשמרו במכשיר הן רק של העיר שנשארה', kept.cities?.join() === Y && !kept.areas?.includes(onlyX) && kept.areas?.includes(twin), kept)
  await page.close()
}

// ---------------------------------------------------------------- a broker who had more than three cities before the rule
parts.veteran = async () => {
  const five = ['תל אביב', 'רמת גן', 'גבעתיים', 'הרצליה', 'רעננה']
  const s = makeServer()
  const people = { v1: person('88c0000000000c03', 'ותיק בדיקה', five) }
  s.member(people.v1)
  const page = await device(s, people, { who: 'v1', vp: PHONE })
  await openEdit(page)
  let c = await page.cities(EDIT)
  check('ותיק עם 5 ערים: כל החמש מוצגות כצ\'יפים עם X, בלי מחיקה שקטה', c.tags.join() === five.join() && c.tagsWithX === 5 && c.count === count(5), c)
  check('ותיק: ההודעה אומרת כמה נבחרו ומה צריך לעשות', c.note === over(5) && c.live === 'polite', c.note)
  check('ותיק: אי אפשר להוסיף עיר, כל מה שלא נבחר נעול', c.open.length === 0 && c.shut.length > 0, c)
  await page.tap(`${EDIT} [data-city="${c.shut[0]}"]`)
  await page.fill(FIND, 'אילת')
  await page.tap(`${EDIT} [data-city-hit="אילת"]`)
  await page.enter(FIND)
  c = await page.cities(EDIT)
  check('ותיק: לחיצה על כפתור, על תוצאת חיפוש ו-Enter לא מוסיפים עיר שישית', c.tags.join() === five.join(), c.tags)
  // a phone and a line, with the cities untouched: it is saved
  await page.fill(FIND, '')
  await page.fill(`${EDIT} [data-f="phone"]`, '052-555-0123')
  await page.fill(`${EDIT} [data-f="tagline"]`, 'ותיק בשטח')
  await page.tap('[data-act="save-profile"]', 1200)
  const closed = await until(async () => !(await page.$(EDIT)), 4000)
  const sent = s.log.filter((l) => l.method === 'PATCH' && l.path === '/api/community/profile')
  check('ותיק: עדכון טלפון ושורת אפיון בלי שינוי ערים נשמר', closed && sent.length === 1 && sent[0].status === 200, sent)
  check('ותיק: הבקשה לשרת לא כוללת cities', sent[0] && !('cities' in sent[0].body), sent[0]?.body)
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('nadlanup-profile-v1:')) ?? '') ?? '{}'))
  check('ותיק: 5 הערים נשארות במכשיר ובשרת, והטלפון נשמר', kept.cities?.join() === five.join() && kept.phone === '052-555-0123' && JSON.parse(s.rows('members')[0].cities).length === 5 && (s.rows('member_profiles')[0]?.cities_json ?? '[]') === '[]', [kept.cities, s.rows('member_profiles')])
  // after a reload the five are still there
  await openEdit(page)
  c = await page.cities(EDIT)
  check('ותיק: אחרי טעינה מחדש עדיין 5 ערים', c.tags.join() === five.join(), c.tags)
  // a change that stays above three is not saved
  await page.tap(`${EDIT} [data-picked-city="רעננה"] button`)
  c = await page.cities(EDIT)
  check('ותיק: הסרה חופשית: ירד ל-4, ועדיין אי אפשר להוסיף', c.tags.length === 4 && c.note === over(4) && c.open.length === 0, c)
  const n = sent.length
  await page.tap('[data-act="save-profile"]', 900)
  const err = await page.words(`${EDIT} [data-err="cities"]`)
  const still = !!(await page.$(EDIT))
  check('ותיק: שינוי ערים שנשאר מעל 3 לא נשמר, עם הודעה ברורה, ובלי פנייה לשרת', still && err === over(4) && s.log.filter((l) => l.method === 'PATCH').length === n, [err, still])
  await page.tap(`${EDIT} [data-picked-city="הרצליה"] button`)
  c = await page.cities(EDIT)
  check('ותיק: ב-3 ערים ההודעה חוזרת להיות הרגילה', c.tags.length === 3 && c.count === count(3) && c.note === FULL, c)
  await page.tap('[data-act="save-profile"]', 1200)
  await until(() => s.rows('member_profiles')[0]?.cities_json !== '[]')
  check('ותיק: אחרי הסרה ל-3 השמירה מצליחה, והשרת שומר 3 ערים', !(await page.$(EDIT)) && s.rows('member_profiles')[0]?.cities_json === JSON.stringify(five.slice(0, 3)), s.rows('member_profiles'))
  check('ותיק: בלי שגיאות בדפדפן', page.errors.length === 0, page.errors)
  await page.close()
}

// ---------------------------------------------------------------- /kehila/early
const KE = '[data-city-combo]'
const comboState = (page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-city-combo]')
    const field = box.closest('.ke-field')
    const note = field.querySelector('[data-msg="city-limit"]')
    const opts = [...box.querySelectorAll('[data-city-list] [data-city]')]
    return {
      count: field.querySelector('[data-city-count]')?.textContent.trim() ?? '',
      tags: [...box.querySelectorAll('[data-city-tag]')].map((t) => t.dataset.cityTag),
      tagsWithX: box.querySelectorAll('[data-city-tag] button[aria-label^="הסרת"]').length,
      shut: opts.filter((o) => o.getAttribute('aria-disabled') === 'true').length,
      open: opts.filter((o) => o.getAttribute('aria-disabled') !== 'true' && o.getAttribute('aria-selected') !== 'true').length,
      note: note?.textContent.trim() ?? '',
      live: note?.closest('[aria-live]')?.getAttribute('aria-live') ?? '',
    }
  })
parts.early = async () => {
  const s = makeServer()
  const page = await device(s, {}, { vp: PHONE })
  await page.go('/kehila/early', 900)
  const pick = async (c) => {
    await page.focus('#ke-cities')
    await page.fill('#ke-cities', c)
    await page.tap(`${KE} [data-city-list] [data-city="${c}"]`, 300)
  }
  let c = await comboState(page).catch((e) => ({ error: String(e) }))
  check(`early: לפני בחירה המונה "${count(0)}"`, c.count === count(0) && !c.note, c)
  for (const city of ['חיפה', 'נשר', 'אילת']) await pick(city)
  c = await comboState(page)
  check(`early: 3 ערים כתגיות עם X, והמונה "${count(3)}"`, c.tags.join() === 'חיפה,נשר,אילת' && c.tagsWithX === 3 && c.count === count(3), c)
  check('early: ההודעה מתחת לשדה, עם aria-live="polite"', c.note === FULL && c.live === 'polite', c)
  await page.focus('#ke-cities')
  await page.fill('#ke-cities', 'צפת')
  c = await comboState(page)
  check('early: ב-3 ערים כל עיר שלא נבחרה ברשימה נעולה', c.shut > 0 && c.open === 0, c)
  await page.tap(`${KE} [data-city-list] [data-city="צפת"]`, 300)
  await page.focus('#ke-cities')
  await page.fill('#ke-cities', 'צפת')
  await page.keyboard.press('Enter')
  await wait(300)
  c = await comboState(page)
  check('early: לחיצה ו-Enter על עיר רביעית לא מוסיפים אותה', c.tags.join() === 'חיפה,נשר,אילת', c.tags)
  const wide = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const field = document.querySelector('[data-city-combo]').closest('.ke-field')
    return { wide: document.documentElement.scrollWidth - vw, cut: [...field.querySelectorAll('[data-city-tag], [data-msg="city-limit"], [data-city-count], #ke-cities')].filter((el) => { const r = el.getBoundingClientRect(); return r.left < -0.5 || r.right > vw + 0.5 }).length }
  })
  check('early, טלפון 390: התגיות, המונה וההודעה לא נחתכים, ואין גלילה אופקית', wide.wide <= 0 && wide.cut === 0, wide)
  await page.keyboard.press('Escape')
  await page.tap(`${KE} [data-city-tag="נשר"] button`, 300)
  await page.focus('#ke-cities')
  await page.fill('#ke-cities', '')
  await page.fill('#ke-cities', 'צפת')
  c = await comboState(page)
  check('early: הסרת עיר פותחת מחדש את הרשימה, וההודעה נעלמת', c.tags.join() === 'חיפה,אילת' && c.shut === 0 && c.open > 0 && !c.note && c.count === count(2), c)
  await page.tap(`${KE} [data-city-list] [data-city="צפת"]`, 300)
  // the whole way: three cities reach the server and are kept
  await page.keyboard.press('Escape')
  await page.fill('[data-f="full_name"]', 'בדיקה מוקדמת')
  await page.fill('[data-f="license_no"]', '1234567')
  await page.fill('[data-f="phone"]', '050-5550188')
  await page.fill('[data-f="email"]', 'audit-max3-ui@invalid.test')
  await page.$eval('[data-f="consent"]', (e) => e.click())
  await s.fresh()
  await page.$eval('form', (f) => f.requestSubmit())
  await until(() => s.rows('community_waitlist').length === 1, 6000)
  check('early: טופס עם 3 ערים נשלח ונשמר במסד המקומי עם 3 הערים', s.rows('community_waitlist')[0]?.cities_json === JSON.stringify(['חיפה', 'אילת', 'צפת']), [s.rows('community_waitlist'), s.log.at(-1)])
  check('early: בלי שגיאות בדפדפן', page.errors.length === 0, page.errors)
  await page.close()
}

// ---------------------------------------------------------------- /kehila/join (the request to join)
parts.register = async () => {
  const s = makeServer()
  const page = await device(s, {}, { vp: PHONE })
  await page.go('/kehila/join', 900)
  const ROOT = '.au'
  const SFIND = '[data-city-find="signup"] [data-f="city-find-all"]'
  const there = await page.waitForSelector(`${ROOT} [data-city]`, { timeout: 8000 }).then(() => true, () => false)
  check('register: בדף ההרשמה יש בוחר ערים', there)
  if (!there) return page.close()
  let c = await page.cities(ROOT)
  check(`register: לפני בחירה המונה "${count(0)}"`, c.count === count(0) && c.tags.length === 0 && !c.note, c)
  await page.tap(`${ROOT} [data-city="${c.open[0]}"]`)
  await page.tap(`${ROOT} [data-city="${c.open[1]}"]`)
  await page.fill(SFIND, 'אילת')
  await page.tap(`${ROOT} [data-city-hit="אילת"]`)
  let d = await page.cities(ROOT)
  check(`register: 3 ערים (אחת מהחיפוש) כצ'יפים עם X, והמונה "${count(3)}"`, d.tags.join() === `${c.open[0]},${c.open[1]},אילת` && d.tagsWithX === 3 && d.count === count(3), d)
  check('register: כפתורי הערים שלא נבחרו נעולים, וההודעה מוצגת עם aria-live', d.open.length === 0 && d.shut.length > 3 && d.dim && d.note === FULL && d.live === 'polite', d)
  await page.tap(`${ROOT} [data-city="${d.shut[0]}"]`)
  await page.fill(SFIND, 'צפת')
  await page.tap(`${ROOT} [data-city-hit="צפת"]`)
  await page.enter(SFIND)
  d = await page.cities(ROOT)
  check('register: כפתור, תוצאת חיפוש ו-Enter לא מוסיפים עיר רביעית', d.tags.length === 3 && !d.tags.includes('צפת'), d.tags)
  await page.tap(`${ROOT} [data-picked-city="אילת"] button`)
  d = await page.cities(ROOT)
  check('register: הסרת עיר פותחת מחדש את הבחירה', d.tags.length === 2 && d.shut.length === 0 && !d.note && d.count === count(2), d)
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  check('register, טלפון 390: אין גלילה אופקית ואין שגיאות בדפדפן', wide <= 0 && page.errors.length === 0, [wide, page.errors])
  await page.close()
}

// ---------------------------------------------------------------- the example user: "הערים שלי" of the feed, kept in this browser
parts.demo = async () => {
  const s = makeServer()
  const page = await device(s, {}, { vp: PHONE, demo: true })
  await page.go('/app/community', 1500)
  const win = () =>
    page.evaluate(() => {
      const list = document.querySelector('[data-city-list]')
      if (!list) return null
      const box = list.closest('.modal-body')
      const opts = [...list.querySelectorAll('.city-opt')]
      const name = (o) => o.textContent.replace(/\d+$/, '').trim()
      return {
        count: box.querySelector('[data-city-count]')?.textContent.trim() ?? '',
        on: opts.filter((o) => o.getAttribute('aria-checked') === 'true').map(name),
        open: opts.filter((o) => o.getAttribute('aria-checked') !== 'true' && o.getAttribute('aria-disabled') !== 'true').map(name),
        shut: opts.filter((o) => o.getAttribute('aria-checked') !== 'true' && o.getAttribute('aria-disabled') === 'true').map(name),
        note: box.querySelector('[data-msg="city-limit"]')?.textContent.trim() ?? '',
        live: box.querySelector('[data-msg="city-limit"]')?.closest('[aria-live]')?.getAttribute('aria-live') ?? '',
      }
    })
  const press = async (c) => {
    await page.evaluate((c) => [...document.querySelectorAll('[data-city-list] .city-opt')].find((o) => o.textContent.replace(/\d+$/, '').trim() === c)?.click(), c)
    await wait(250)
  }
  const openWin = async () => {
    await page.tap('[data-act="add-city"]', 600)
  }
  // one city from the search screen, and from there "הוספת עיר" opens "הערים שלי"
  const a = await page.evaluate(() => JSON.parse(localStorage.getItem('brokers-demo-state-v5') ?? '{}').myCities?.[0] ?? '')
  const first = a || 'תל אביב'
  if (!a) await narrow(page, first)
  await openWin()
  let w = await win()
  check(`הדגמה: בחלון "הערים שלי" יש מונה, "${count(w?.on.length ?? 0)}"`, !!w && w.count === count(w.on.length), w)
  // down to one, then two, three
  for (const c of w.on.slice(1)) await press(c)
  w = await win()
  const [b, c3, d4] = w.open
  await press(b)
  w = await win()
  check(`הדגמה: שתי ערים: "${count(2)}", והשאר פתוחות`, w.count === count(2) && w.on.length === 2 && w.shut.length === 0 && !w.note, w)
  await press(c3)
  w = await win()
  check(`הדגמה: שלוש ערים: "${count(3)}", השאר נעולות, וההודעה מוצגת עם aria-live`, w.count === count(3) && w.on.length === 3 && w.open.length === 0 && w.shut.length > 0 && w.note === FULL && w.live === 'polite', w)
  await press(d4)
  w = await win()
  check('הדגמה: לחיצה על עיר רביעית בחלון לא מוסיפה אותה', w.on.length === 3 && !w.on.includes(d4), w.on)
  await page.fill('[data-f="city-find"]', 'אילת')
  await press('אילת')
  w = await win()
  await page.fill('[data-f="city-find"]', '')
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('brokers-demo-state-v5') ?? '{}').myCities ?? [])
  check('הדגמה: גם עיר רביעית מהחיפוש שבחלון נעולה ולא מתווספת', w.shut.includes('אילת') && w.count === count(3) && !stored.includes('אילת'), [w, stored])
  check('הדגמה: במכשיר נשמרו 3 ערים בלבד (localStorage)', stored.length === 3, stored)
  // the same three in the search screen: the other cities are shut there too, with the same line
  await page.keyboard.press('Escape')
  await wait(400)
  await page.tap('[data-act="open-search"]', 700)
  const inSearch = await page.evaluate(() => {
    const box = document.querySelector('[data-cities]')
    const chips = [...box.querySelectorAll('[data-city]:not([data-city=""])')]
    return { on: chips.filter((c) => c.getAttribute('aria-checked') === 'true').length, open: chips.filter((c) => c.getAttribute('aria-checked') !== 'true' && c.getAttribute('aria-disabled') !== 'true').length, note: box.parentElement.querySelector('[data-msg="city-limit"]')?.textContent.trim() ?? '' }
  })
  await page.tap(`[data-cities] [data-city="${d4}"]`, 300)
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('brokers-demo-state-v5') ?? '{}').myCities ?? [])
  check('הדגמה: גם במסך החיפוש של הפיד עיר רביעית נעולה, עם אותה הודעה', inSearch.on === 3 && inSearch.open === 0 && inSearch.note === FULL && after.length === 3 && !after.includes(d4), [inSearch, after])
  await page.keyboard.press('Escape')
  await wait(400)
  await openWin()
  await press(b)
  w = await win()
  check('הדגמה: הסרת עיר פותחת מחדש את הבחירה, וההודעה נעלמת', w.on.length === 2 && w.shut.length === 0 && w.open.length > 0 && !w.note && w.count === count(2), w)
  // four cities that were kept in this browser before the rule: all shown, none added, any can be taken off
  await page.evaluate((four) => {
    const st = JSON.parse(localStorage.getItem('brokers-demo-state-v5') ?? '{}')
    localStorage.setItem('brokers-demo-state-v5', JSON.stringify({ ...st, myCities: four }))
  }, [first, b, c3, d4])
  await page.go('/app/community', 1500)
  await openWin()
  w = await win()
  check('הדגמה, 4 ערים שנשמרו במכשיר לפני הכלל: כולן מוצגות, בלי מחיקה שקטה', w.on.length === 4 && w.count === count(4) && w.note === over(4), w)
  await press(w.shut[0])
  w = await win()
  check('הדגמה, 4 ערים שמורות: אי אפשר להוסיף חמישית', w.on.length === 4 && w.open.length === 0, w)
  await press(d4)
  w = await win()
  check('הדגמה, 4 ערים שמורות: הסרה חופשית, וב-3 ההודעה הרגילה', w.on.length === 3 && w.note === FULL, w)
  check('הדגמה: אין פנייה לשרת, ואין שגיאות בדפדפן', s.log.filter((l) => l.path.startsWith('/api/community')).length === 0 && page.errors.length === 0, [s.log.length, page.errors])
  await page.close()
}

// ---------------------------------------------------------------- the pictures
parts.shots = async () => {
  const s = makeServer()
  const people = { p1: person('88d0000000000d04', 'אורי בדיקה', ['תל אביב', 'רמת גן']) }
  s.member(people.p1)
  for (const [vp, mode, file] of [[PHONE, 'day', '1-profile-3-cities-day-390'], [PHONE, 'night', '2-profile-3-cities-night-390'], [DESK, 'day', '3-profile-3-cities-1440']]) {
    const page = await device(s, people, { who: 'p1', vp, mode })
    await openEdit(page)
    await page.fill(FIND, 'אילת')
    await page.tap(`${EDIT} [data-city-hit="אילת"]`)
    await page.fill(FIND, '')
    await page.$eval(`${EDIT} [data-picked-cities]`, (e) => e.closest('fieldset').scrollIntoView({ block: 'start' }))
    await wait(600)
    await page.screenshot({ path: `${out}/${file}.png` })
    const seen = await page.evaluate(() => {
      const foot = document.querySelector('.pfe-foot').getBoundingClientRect()
      const note = document.querySelector('[data-msg="city-limit"]').getBoundingClientRect()
      const cnt = document.querySelector('[data-profile-edit] [data-city-count]')
      return { count: cnt.textContent.trim(), countSeen: cnt.getBoundingClientRect().top >= 0, noteAboveSave: note.bottom <= foot.top + 0.5 && note.top >= 0, save: foot.top < innerHeight }
    })
    check(`צילום ${file}: רואים 3/3, את ההודעה ואת כפתור "שמירה", והכפתור לא מסתיר את הטקסט`, seen.count === count(3) && seen.countSeen && seen.noteAboveSave && seen.save, seen)
    await page.close()
  }
  const page = await device(s, {}, { vp: PHONE })
  await page.go('/kehila/early', 900)
  for (const c of ['תל אביב', 'רמת גן', 'אילת']) {
    await page.focus('#ke-cities')
    await page.fill('#ke-cities', c)
    await page.tap(`${KE} [data-city-list] [data-city="${c}"]`, 300)
  }
  await page.keyboard.press('Escape')
  await page.$eval('h1, h2', (e) => e.blur?.())
  await page.$eval(KE, (e) => e.closest('.ke-field').scrollIntoView({ block: 'center' }))
  await wait(600)
  await page.screenshot({ path: `${out}/4-early-3-cities-390.png` })
  const c = await comboState(page)
  check('צילום 4-early-3-cities-390: 3 ערים נבחרו, עם המונה וההודעה', c.tags.length === 3 && c.count === count(3) && c.note === FULL, c)
  await page.close()
}

// ================================================================ the run
const started = Date.now()
if (want.some((p) => p !== 'server')) browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
for (const p of want) {
  if (!parts[p]) continue
  console.log(`\n--- ${p}`)
  try {
    await parts[p]()
  } catch (e) {
    check(`החלק "${p}" רץ עד הסוף`, false, String(e?.stack ?? e).slice(0, 700))
  }
}
if (browser) await closeSafely(browser)
console.log(`\n${failed === 0 ? `ALL CHECKS PASSED (${passed})` : `${failed} FAILED, ${passed} passed`}   ${Math.round((Date.now() - started) / 1000)}s`)
process.exit(failed ? 1 : 0)
