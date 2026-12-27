// פרומפט 77: ה-CRM של מתווך מחובר עובד מול השרת (/api/crm/properties, /api/crm/clients): טעינה, יצירה, עריכה, מחיקה,
// "ביטול", תקלה בלי לאבד שינוי, ותמונות שלא נשלחות. דף הנכס הקצר /p/:id (קיים, 404, תקלה), והקישור הקצר בהודעת
// וואטסאפ לנכס ששמור בשרת בלבד. מצב הדמו נשאר בדפדפן ולא פונה לשרת.
// השרת כאן הוא הקוד האמיתי של server/src/crm.js, מעל מסד זמני בזיכרון (לא D1 ולא השרת החי).
// הרצה: node --no-warnings scripts/prompt77-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'
import { crm, publicProperty } from '../server/src/crm.js'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-77'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const wait = (ms) => settle(() => browser, ms)
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 900) + ']'}`)
}
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }
const STATE = 'brokers-demo-state-v5'
const SHORT = 'https://nadlanup.co.il/p/'

// ---------------------------------------------------------------- the server: its real code over a database in memory
const member = { id: 'm77', name: 'נועם לדוגמה', phone: '050-555-0177', email: 'noam@example.com', license: '1234567', work: 'office', office_name: 'משרד לדוגמה', cities: ['תל אביב'], areas: '', status: 'approved', reason: '', is_test: true, created_at: 1, decided_at: 1, decided_by: 'בדיקה' }
function makeServer() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('server/schema.sql', 'utf8'))
  db.exec(readFileSync('server/migrations/0003-crm-properties-clients.sql', 'utf8'))
  db.prepare('INSERT INTO members (id, name, phone, email, license, work, office_name, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)').run(member.id, member.name, member.phone, member.email, member.license, member.work, member.office_name, 'approved', 1)
  const env = {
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
    },
  }
  const s = { log: [], mode: 'up', slow: 0, rows: (t) => db.prepare(`SELECT * FROM ${t} ORDER BY created_at`).all() }
  s.api = (path, method = 'GET', body) => crm(env, new Request('http://x' + path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }), path, member).then((r) => r.json())
  s.answer = async (path, method, body, auth) => {
    if (path === '/api/me') return Response.json({ member, staff: null })
    if (path.startsWith('/api/public/property/')) return publicProperty(env, decodeURIComponent(path.split('/').pop()))
    if (!path.startsWith('/api/crm/')) return Response.json({ error: 'לא נמצא.' }, { status: 404 })
    if (auth !== 'Bearer t77') return Response.json({ error: 'צריך להתחבר.' }, { status: 401 })
    return crm(env, new Request('http://x' + path, { method, ...(body ? { body } : {}) }), path, member)
  }
  return s
}
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS' }

/** a browser of its own ("a device"), wired to a server */
async function device(server, { vp = PHONE, mode = 'day', demo = false, visitor = false, seed } = {}) {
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
    server.log.push({ method, path: url.pathname, body: body ? JSON.parse(body) : null, auth: req.headers().authorization ?? '' })
    if (server.slow) await new Promise((r) => setTimeout(r, server.slow))
    if (server.mode === 'down') return req.abort('connectionrefused').catch(() => {})
    if (server.mode === 'broken') return req.respond({ status: 500, headers: CORS, contentType: 'application/json', body: '{}' }).catch(() => {})
    const res = await server.answer(url.pathname, method, body, req.headers().authorization)
    // the row was written, and the answer was lost on the way back
    if (server.mode === 'lost' && method === 'POST') return req.abort('connectionreset').catch(() => {})
    return req.respond({ status: res.status, headers: CORS, contentType: 'application/json', body: await res.text() }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.demo) localStorage.setItem('nadlanup-demo-v1', '1')
    else if (!o.visitor) localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: 't77', member: o.member, staff: null }))
    localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
  }, { demo, visitor, member, mode })
  page.go = async (path, ms = 700) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
    await wait(ms)
  }
  page.tap = async (sel, ms = 350) => {
    await page.waitForSelector(sel, { timeout: 8000 })
    await page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
    await wait(ms)
  }
  page.fill = async (sel, v) => {
    await page.waitForSelector(sel, { timeout: 8000 })
    await page.$eval(sel, (el, v) => {
      Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, v)
    await wait(200)
  }
  page.has = (sel) => page.$(sel).then((x) => !!x)
  page.words = (sel = '#root') => page.$eval(sel, (e) => e.innerText).catch(() => '')
  page.wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  if (seed) {
    await page.go('/p/zzzzzzzz')
    await seed(page)
  }
  return page
}
/** waits until something about the server is true */
const until = async (is, ms = 6000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) if (is()) return true
  return false
}
const did = (s, method, path) => s.log.filter((l) => l.method === method && l.path.startsWith(path))
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const PRICE = '[data-form="edit-property"] input[data-f="price"], [data-form="edit-property"] [data-f="price"] input'
/** the new property form keeps a draft in the browser: a filled one is put there, and the form opens on it */
const draft = (page, card, client = '', photos = []) =>
  page.evaluate((d) => localStorage.setItem('nadlanup-crm-draft-v1', JSON.stringify({ ...d, at: Date.now() })), { card: { kind: 'property', category: 'home', street: '', houseNo: '', aptNo: '', extras: [], notes: '', ...card }, client, photos })

const A = { title: 'דירת 4 חדרים בתל אביב', deal_type: 'sale', category: 'home', property_type: 'דירה', city_name: 'תל אביב', neighborhood_name: 'נוה צדק', street_name: 'הרצל 17', building_no: '17', apartment_no: '9', floor: '3', rooms: 4, sqm: 112, price: 3450000, parking: 2, condition: 'משופצת', urban_renewal: true, features: ['מרפסת שמש', 'מעלית', 'ממ"ד'], description: 'דירה מוארת עם נוף פתוח.\nקרובה לים ולפארק.', seller_name: 'יוסי המוכר', seller_phone: '054-7771234', seller_notes: 'הערה פנימית סודית', status: 'active' }
const SECRETS = ['יוסי', '7771234', 'הערה פנימית', 'הרצל 17', 'דירה 9', 'undefined', 'null', 'NaN']

const parts = {}
// ================================================================ 1. the properties
parts.properties = async () => {
  const srv = makeServer()
  const a = (await srv.api('/api/crm/properties', 'POST', A)).property
  srv.slow = 1500
  const page = await device(srv)
  await page.goto(green + '/app/crm?v=properties', { waitUntil: 'domcontentloaded', timeout: 60000 })
  const loading = await page.waitForSelector('[data-server="loading"]', { timeout: 30000 }).then(() => page.words(), () => '')
  check('נכסים: בזמן הקריאה מהשרת מוצג מצב טעינה, ולא "אין נכסים להצגה"', loading.includes('טוענים את הנכסים שלך') && !loading.includes('אין נכסים להצגה'), loading.slice(0, 300))
  await page.waitForSelector(`[data-card="${a.id}"]`, { timeout: 12000 }).catch(() => {})
  srv.slow = 0
  await wait(500)
  let words = await page.words(`[data-card="${a.id}"]`)
  check('נכסים: הנכס מהשרת מופיע על הלוח עם הפרטים שלו, והטעינה נעלמת', /דירת 4 חדרים בתל אביב/.test(words) && /הרצל/.test(words) && !(await page.has('[data-server]')), words)
  check('נכסים: הקריאה לשרת נעשית עם ההתחברות של המתווך', did(srv, 'GET', '/api/crm/properties').length > 0 && did(srv, 'GET', '/api/crm/').every((l) => l.auth === 'Bearer t77'))
  check('נכסים: טעינה לבדה לא שולחת שום שינוי לשרת', !srv.log.some((l) => l.path.startsWith('/api/crm') && l.method !== 'GET'), srv.log)
  check('נכסים: בכרטיס יש "הוספת תמונה", בלי ההודעה ששמירת תמונות תיפתח בקרוב', (await page.words(`[data-card="${a.id}"]`)).includes('הוספת תמונה') && !(await page.words()).includes('תיפתח בקרוב'))
  await page.$eval(`[data-card="${a.id}"]`, (e) => e.scrollIntoView({ block: 'center' }))
  await wait(300)
  await page.screenshot({ path: `${out}/crm-properties-phone-day.png` })

  // a new property, with a photo of this device
  await draft(page, { ptype: 'פנטהאוז', deal: 'sale', city: 'חולון', hood: 'אגרובנק', street: 'סוקולוב', houseNo: '5', aptNo: '3', rooms: '5', sqm: '140', price: '4200000', coopPct: 0.5, parking: 1, extras: ['מעלית'], notes: 'מפתח אצל השכן', desc: 'נוף פתוח' }, 'רות המוכרת', [PIC])
  await page.tap('[data-act="new-card"]', 700)
  check('נכס חדש: ליד התמונות בטופס אין הודעה ששמירת תמונות תיפתח בקרוב', (await page.has('[data-form="new-property"] .ga-photos')) && !(await page.words('[data-form="new-property"] .ga-photos')).includes('תיפתח בקרוב'))
  await page.$eval('[data-form="new-property"] .ga-photos', (e) => e.scrollIntoView({ block: 'center' }))
  await wait(200)
  await page.screenshot({ path: `${out}/form-photos-phone-day.png` })
  await page.tap('.modal .ga-go', 500)
  const sent = await until(() => srv.rows('properties').length === 2)
  const row = srv.rows('properties').find((r) => r.id !== a.id)
  check('נכס חדש: נשמר בשרת עם כל הפרטים, גם כשיש לו תמונה', sent && row.city_name === 'חולון' && row.street_name === 'סוקולוב' && row.building_no === '5' && row.rooms === 5 && row.sqm === 140 && row.price === 4200000 && row.property_type === 'פנטהאוז' && row.seller_name === 'רות המוכרת' && /מפתח אצל השכן/.test(row.seller_notes) && row.coop_pct === 0.5 && row.city_id !== '', row)
  check('נכס חדש: התמונה עצמה לא נשלחת לשרת, והנכס נשמר גם בלעדיה', !JSON.stringify(srv.log).includes('data:image') && row?.photos_json === '[]')
  const mine = await page.$$eval('[data-card]', (els, was) => els.map((e) => e.dataset.card).find((x) => x !== was), a.id)
  check('נכס חדש: התמונה נשארת על הכרטיס בדפדפן הזה', await page.$eval(`[data-card="${mine}"] [data-frame="photo"] img`, (i) => i.src.startsWith('data:image')).catch(() => false))

  // an edit sends only what was changed
  await page.tap(`[data-card="${mine}"] [data-act="edit-property"]`, 700)
  await page.fill(PRICE, '4100000')
  await page.tap('[data-act="save-edit"]', 500)
  await until(() => srv.rows('properties').some((r) => r.price === 4100000))
  const put = did(srv, 'PUT', '/api/crm/properties/').at(-1)
  check('עריכת נכס: המחיר החדש נשמר בשרת, ונשלח רק מה שהשתנה', put?.path.endsWith(row.id) && put.body.price === 4100000 && Object.keys(put.body).length === 1, put)
  check('עריכת נכס: לא נוצר נכס כפול', srv.rows('properties').length === 2)

  // delete, and "ביטול"
  await page.tap(`[data-card="${mine}"] [data-act="delete-property"]`, 400)
  await page.tap('[data-act="confirm-yes"]', 300)
  check('מחיקת נכס: הנכס נמחק מהשרת', (await until(() => srv.rows('properties').length === 1)) && srv.rows('properties')[0].id === a.id)
  await page.evaluate(() => [...document.querySelectorAll('[class*="toast"] button')].find((b) => b.textContent.trim() === 'ביטול')?.click())
  check('מחיקת נכס: "ביטול" מחזיר אותו גם לשרת, עם המחיר המעודכן', await until(() => srv.rows('properties').some((r) => r.city_name === 'חולון' && r.price === 4100000)), srv.rows('properties').map((r) => [r.id, r.city_name, r.price]))
  await wait(300)

  // another device gets the same list, and sends nothing back
  const n = srv.log.length
  const other = await device(srv, { vp: DESK, mode: 'night' })
  await other.go('/app/crm?v=properties', 900)
  words = await other.words()
  const wrote = srv.log.slice(n).filter((l) => l.path.startsWith('/api/crm') && l.method !== 'GET')
  check('מכשיר אחר: שני הנכסים מגיעים מהשרת, ושום דבר לא נכתב בחזרה', /חולון/.test(words) && /תל אביב/.test(words) && (await other.$$('[data-card]')).length === 2 && !wrote.length, wrote)
  check('מחשב 1440 לילה: אין גלילה הצידה בלוח הנכסים', (await other.wide()) <= 0, await other.wide())
  await other.screenshot({ path: `${out}/crm-properties-desktop-night.png` })
  await page.go('/app/crm?v=properties')
  check('אחרי רענון: שני הנכסים כאן, פעם אחת כל אחד', (await page.$$('[data-card]')).length === 2 && srv.rows('properties').length === 2)
  check('טלפון 390 יום: אין גלילה הצידה בלוח הנכסים', (await page.wide()) <= 0, await page.wide())
  check('נכסים: אין שגיאות בדף', !page.errors.length && !other.errors.length, [...page.errors, ...other.errors])
}

// ================================================================ 2. the clients
parts.clients = async () => {
  const srv = makeServer()
  await srv.api('/api/crm/clients', 'POST', { name: 'דנה כהן', phone: '050-555-0188', client_type: 'buyer', deal_type: 'sale', property_group: 'home', cities: ['תל אביב'], min_rooms: 3, max_rooms: 4, max_budget: 3600000, notes: 'מעדיפה בוקר' })
  srv.slow = 1500
  const page = await device(srv, { mode: 'night' })
  await page.goto(green + '/app/crm', { waitUntil: 'domcontentloaded', timeout: 60000 })
  const loading = await page.waitForSelector('[data-server="loading"]', { timeout: 30000 }).then(() => page.words(), () => '')
  check('לקוחות: בזמן הקריאה מהשרת מוצג מצב טעינה, ולא "לא נמצאו לקוחות"', loading.includes('טוענים את הלקוחות שלך') && !loading.includes('לא נמצאו לקוחות'), loading.slice(0, 300))
  await page.screenshot({ path: `${out}/crm-loading-phone-night.png` })
  await page.waitForSelector('.ct-table tbody tr', { timeout: 12000 }).catch(() => {})
  srv.slow = 0
  await wait(400)
  const words = await page.words('.ct-table')
  check('לקוחות: הלקוחה מהשרת בטבלה, עם הטלפון ועם שורה על מה שהיא מחפשת', /דנה כהן/.test(words) && /050-555-0188/.test(words) && /תל אביב/.test(words), words)

  await page.tap('[data-act="new-client"]', 600)
  await page.fill('[data-form="new-client"] [data-f="name"]', 'אבי לוי')
  await page.$$eval('[data-form="new-client"] [role="radio"]', (b) => b.find((x) => x.textContent.trim() === 'מוכר')?.click())
  await wait(300)
  await page.fill('[data-form="new-client"] input[type="tel"]', '052-555-0190')
  await page.tap('[data-act="add-client"]', 500)
  let ok = await until(() => srv.rows('clients').length === 2)
  const row = srv.rows('clients').find((r) => r.name === 'אבי לוי')
  check('לקוח חדש: נשמר בשרת עם השם, הסוג והטלפון', ok && row?.client_type === 'seller' && row.phone === '052-555-0190' && row.deal_type === 'sale', row)

  const line = await page.$$eval('.ct-table tbody tr', (t) => t.find((x) => x.innerText.includes('אבי לוי'))?.dataset.id)
  await page.tap(`tr[data-id="${line}"] .ct-name button`, 700)
  await page.$$eval('.modal button', (b) => b.find((x) => /^הער/.test(x.textContent.trim()))?.click())
  await wait(300)
  await page.fill('.ct-note-area', 'לחזור ביום ראשון')
  ok = await until(() => srv.rows('clients').some((r) => r.notes === 'לחזור ביום ראשון'))
  check('עריכת לקוח: ההערה נשמרת בשרת, ונשלח רק מה שהשתנה', ok && Object.keys(did(srv, 'PUT', '/api/crm/clients/').at(-1)?.body ?? {}).join() === 'notes', did(srv, 'PUT', '/api/crm/clients/'))
  await page.tap('[data-act="delete-client"]', 400)
  await page.tap('[data-act="confirm-yes"]', 300)
  ok = await until(() => srv.rows('clients').length === 1)
  check('מחיקת לקוח: נמחק מהשרת, והלקוחה השנייה נשארת', ok && srv.rows('clients')[0].name === 'דנה כהן')

  // a seller who came with a property: each knows the other, also on another device
  const c = (await srv.api('/api/crm/clients', 'POST', { name: 'רותי המוכרת', client_type: 'seller', looking_for: 'דירה בחולון, למכירה' })).client
  const p = (await srv.api('/api/crm/properties', 'POST', { title: 'דירה בחולון', deal_type: 'sale', city_name: 'חולון', price: 100, seller_client_id: c.id, seller_name: 'רותי המוכרת' })).property
  await page.go('/app/crm')
  await page.tap(`tr[data-id="${c.id}"] .ct-name button`, 700)
  check('לקוח ונכס שלו: בכרטיס הלקוח מהשרת מופיע הנכס שלו', await page.has(`[data-property-of="${p.id}"]`))
  check('לקוחות: אין גלילה הצידה בטלפון ואין שגיאות בדף', (await page.wide()) <= 0 && !page.errors.length, page.errors)
}

// ================================================================ 3. when the server does not answer
parts.trouble = async () => {
  const srv = makeServer()
  const a = (await srv.api('/api/crm/properties', 'POST', A)).property
  const page = await device(srv)
  await page.go('/app/crm?v=properties')
  const edit = async (price) => {
    await page.tap(`[data-card="${a.id}"] [data-act="edit-property"]`, 700)
    await page.fill(PRICE, String(price))
    await page.tap('[data-act="save-edit"]', 700)
  }
  srv.mode = 'down'
  await edit(3300000)
  let note = await page.words('[data-server="error"]')
  check('תקלה: כשאין חיבור כתוב בעברית שהשינוי לא נשמר בשרת, ושהוא לא הלך לאיבוד', /השינוי לא נשמר בשרת/.test(note) && /אין חיבור לשרת/.test(note) && /לא הלך לאיבוד/.test(note), note)
  check('תקלה: יש כפתור "לנסות שוב" בגובה 44 לפחות, ואין גלילה הצידה', (await page.$eval('[data-act="server-retry"]', (b) => b.getBoundingClientRect().height)) >= 44 && (await page.wide()) <= 0)
  await page.$eval('[data-server="error"]', (e) => e.scrollIntoView({ block: 'center' }))
  await page.screenshot({ path: `${out}/crm-error-phone-day.png` })
  await page.go('/app/crm?v=properties')
  note = await page.words()
  check('תקלה: גם אחרי רענון השינוי עדיין על הכרטיס, עם ההודעה', /3[.,]3/.test(await page.words(`[data-card="${a.id}"]`)) && /לא הצלחנו לטעון|לא נשמר/.test(note), await page.words(`[data-card="${a.id}"]`))
  srv.mode = 'up'
  await page.tap('[data-act="server-retry"]', 500)
  const saved = await until(() => srv.rows('properties')[0].price === 3300000)
  await wait(300)
  check('תקלה: "לנסות שוב" שולח את השינוי, וההודעה נעלמת', saved && !(await page.has('[data-server]')))

  srv.mode = 'broken'
  await edit(3200000)
  check('תקלה: כשהשרת עונה בשגיאה כתוב שהוא לא הצליח לענות', /השרת לא הצליח לענות/.test(await page.words('[data-server="error"]')))
  srv.mode = 'up'
  await page.tap('[data-act="server-retry"]', 500)
  await until(() => srv.rows('properties')[0].price === 3200000)

  // the answer of a new property is lost on the way: it is not created a second time
  srv.mode = 'lost'
  await draft(page, { ptype: 'דירה', deal: 'rent', city: 'בת ים', hood: 'רמת יוסף', rooms: '3', sqm: '70', price: '5200', coopPct: 0 })
  await page.tap('[data-act="new-card"]', 700)
  await page.tap('.modal .ga-go', 700)
  srv.mode = 'up'
  if (await page.has('[data-act="server-retry"]')) await page.tap('[data-act="server-retry"]', 800)
  check('תקלה: תשובה שהלכה לאיבוד לא יוצרת נכס כפול', srv.rows('properties').filter((r) => r.city_name === 'בת ים').length === 1 && did(srv, 'POST', '/api/crm/properties').length === 1 && !(await page.has('[data-server]')), srv.rows('properties').map((r) => r.title))
  check('תקלה: אין שגיאות בדף', !page.errors.length, page.errors)

  // what a broker kept in the browser before the server existed goes up, once
  const srv2 = makeServer()
  const old = await device(srv2, {
    seed: (p) => p.evaluate((k) => {
      const s = JSON.parse(localStorage.getItem(k))
      s.crm = [{ id: 'n1', kind: 'property', title: 'דירה ישנה', area: 'חולון', rooms: '3', price: 2000000, status: 'new', client: 'בעל הנכס', note: '', updated: 'נוסף עכשיו', city: 'חולון' }]
      localStorage.setItem(k, JSON.stringify(s))
    }, STATE),
  })
  await old.go('/app/crm?v=properties')
  await until(() => srv2.rows('properties').length === 1)
  await old.go('/app/crm?v=properties')
  check('נכס שנשמר בדפדפן לפני החיבור לשרת עולה לשרת פעם אחת, ולא נעלם', srv2.rows('properties').length === 1 && srv2.rows('properties')[0].title === 'דירה ישנה' && (await old.$$('[data-card]')).length === 1, srv2.rows('properties').map((r) => r.title))
}

// ================================================================ 4. /p/:id
parts.page = async () => {
  const srv = makeServer()
  const a = (await srv.api('/api/crm/properties', 'POST', A)).property
  for (const [vp, dev] of [[PHONE, 'phone'], [DESK, 'desktop']])
    for (const mode of ['day', 'night']) {
      const t = `דף הנכס, ${dev === 'phone' ? 'טלפון 390' : 'מחשב 1440'}, ${mode === 'day' ? 'יום' : 'לילה'}`
      const page = await device(srv, { vp, mode, visitor: true })
      await page.go(`/p/${a.id}`)
      const words = await page.words()
      const missing = ['דירת 4 חדרים בתל אביב', '3,450,000', 'נוה צדק', 'הרצל', '4 חדרים · 112 מ"ר', '2 חניות', 'משופצת', 'התחדשות עירונית', 'מרפסת שמש', 'קרובה לים', 'למכירה'].filter((x) => !words.includes(x))
      check(`${t}: הנכס מוצג עם הכותרת, המחיר, המיקום, הגודל, החניה, המצב, המאפיינים והתיאור`, !missing.length, missing)
      const html = await page.$eval('[data-page="public-property"]', (e) => e.outerHTML)
      const leaks = SECRETS.filter((x) => words.includes(x) || (/[א-ת]/.test(x) && html.includes(x)))
      check(`${t}: אין פרט של המוכר, מספר בניין או מספר דירה`, !leaks.length, leaks)
      const wa = await page.$eval('[data-act="ask-broker"]', (e) => ({ href: e.href, h: e.getBoundingClientRect().height, top: e.getBoundingClientRect().top, bottom: e.getBoundingClientRect().bottom, view: innerHeight }))
      const said = decodeURIComponent(wa.href)
      check(`${t}: כפתור הפנייה פותח וואטסאפ למתווך עם שם הנכס והקישור הקצר, בגובה 44 לפחות ונראה בלי לגלול`, wa.href.startsWith('https://api.whatsapp.com/send?phone=972505550177&') && said.includes('דירת 4 חדרים בתל אביב') && said.endsWith(SHORT + a.id) && wa.h >= 44 && wa.top >= 0 && wa.bottom <= wa.view, wa)
      check(`${t}: שם המתווך והמשרד מוצגים, ואין גלילה הצידה`, words.includes(member.name) && words.includes(member.office_name) && (await page.wide()) <= 0, await page.wide())
      // every part is really seen: in its own place, not covered, not cut, and none over another
      const laid = await page.evaluate(async () => {
        const bar = document.querySelector('[data-contact]')
        const parts = [...document.querySelectorAll('.pubp-main > *')].filter((e) => e !== bar)
        const box = (e) => e.getBoundingClientRect()
        const bad = []
        parts.forEach((e, i) => parts.slice(i + 1).forEach((o) => {
          const [a, b] = [box(e), box(o)]
          if (a.bottom > b.top + 1 && b.bottom > a.top + 1 && a.right > b.left + 1 && b.right > a.left + 1) bad.push(`${e.className} / ${o.className}`)
        }))
        for (const e of document.querySelectorAll('[data-public-title], [data-public-price], [data-fact] dd, .pubp-extras li, .pubp-words, [data-broker-name]')) {
          e.scrollIntoView({ block: 'center', behavior: 'instant' })
          const r = box(e)
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
          if (!top || !(e.contains(top) || top.contains(e)) || top.classList.contains('pubp')) bad.push('covered: ' + e.innerText.slice(0, 30))
          if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') bad.push('cut: ' + e.innerText.slice(0, 30))
        }
        const logo = document.querySelector('.pubp-photo img').getBoundingClientRect(), frame = document.querySelector('.pubp-photo').getBoundingClientRect(), tag = document.querySelector('.pubp-photo em').getBoundingClientRect()
        if (Math.abs((logo.left + logo.right) / 2 - (frame.left + frame.right) / 2) > 4 || logo.top < tag.bottom) bad.push('the logo is not in the middle of its frame')
        scrollTo({ top: 0, behavior: 'instant' })
        return bad
      })
      check(`${t}: כל חלקי הדף נראים, כל אחד במקומו, בלי חלק שמכסה חלק אחר ובלי טקסט חתוך`, !laid.length, laid)
      const over = await page.evaluate(() => {
        const s = document.querySelector('.dn')?.getBoundingClientRect(), b = document.querySelector('[data-contact]').getBoundingClientRect()
        return s ? !(s.bottom <= b.top || s.top >= b.bottom || s.right <= b.left || s.left >= b.right) : false
      })
      check(`${t}: מתג היום והלילה לא יושב על כפתור הפנייה, הדף מימין לשמאל, ואין שגיאות`, !over && !page.errors.length && (await page.$eval('html', (h) => h.dir)) === 'rtl', page.errors)
      await page.screenshot({ path: `${out}/p-${dev}-${mode}.png` })
      if (dev === 'phone') await page.screenshot({ path: `${out}/p-${dev}-${mode}-full.png`, fullPage: true })
      if (mode === 'day') {
        await page.go('/p/abcdefgh')
        const none = await page.words()
        check(`${t}: נכס שלא קיים: מסך מסודר בעברית, בלי כפתור פנייה ובלי גלילה הצידה`, /הנכס לא נמצא/.test(none) && !(await page.has('[data-contact]')) && (await page.wide()) <= 0 && page.url().endsWith('/p/abcdefgh'), none)
        await page.screenshot({ path: `${out}/p-404-${dev}.png` })
      }
    }
  const page = await device(srv, { visitor: true })
  srv.mode = 'down'
  await page.go(`/p/${a.id}`)
  const bad = await page.words()
  srv.mode = 'up'
  await page.tap('[data-act="reload-property"]', 700)
  check('דף הנכס: כשאין חיבור כתוב בעברית מה קרה, ו"לנסות שוב" טוען את הנכס', /לא הצלחנו לטעון את הנכס/.test(bad) && (await page.has('[data-public-title]')), bad)
  await page.go('/n/p?t=דירה+לדוגמה&c=חולון&p=1000000')
  check('הנתיב הישן /n/p עדיין עובד', await page.has('[data-buyer-title]'))
}

// ================================================================ 5. the link in the WhatsApp message
parts.whatsapp = async () => {
  const srv = makeServer()
  const a = (await srv.api('/api/crm/properties', 'POST', A)).property
  await srv.api('/api/crm/clients', 'POST', { name: 'דנה כהן', phone: '050-555-0188', client_type: 'buyer', cities: ['תל אביב'], max_budget: 3600000 })
  for (const mode of ['day', 'night']) {
    const page = await device(srv, { mode })
    await page.go('/app/crm?v=properties')
    await page.tap(`[data-card="${a.id}"] [data-act="send-to-buyer"]`, 800)
    const text = () => page.$eval('[data-wa-text]', (e) => e.dataset.waText)
    const one = await text()
    const t = mode === 'day' ? 'יום' : 'לילה'
    check(`וואטסאפ, ${t}: נכס ששמור בשרת: ההודעה ללקוח נגמרת בקישור הקצר`, one.endsWith(`\nלפרטים ותמונות: ${SHORT}${a.id}`), one)
    check(`וואטסאפ, ${t}: הקישור גם במה שנפתח בוואטסאפ, ואין בהודעה פרט של המוכר, מספר בניין או מספר דירה`, decodeURIComponent(await page.$eval('[data-act="open-whatsapp"]', (e) => e.dataset.waLink)).endsWith(SHORT + a.id) && !SECRETS.some((x) => one.includes(x)), one)
    await page.$eval('[data-url]', (e) => e.scrollIntoView({ block: 'center' }))
    await wait(200)
    await page.screenshot({ path: `${out}/whatsapp-link-phone-${mode}.png` })
    await page.tap('[data-send-mode="group"]')
    const all = await text()
    check(`וואטסאפ, ${t}: גם בהודעה לקבוצה יש קישור קצר אחד, ואין גלילה הצידה`, all.split(SHORT + a.id).length === 2 && (await page.wide()) <= 0 && !page.errors.length, all)
  }
  // a property that could not be sent yet has no address to give
  const page = await device(srv)
  await page.go('/app/crm?v=properties')
  srv.mode = 'down'
  await draft(page, { ptype: 'דירה', deal: 'sale', city: 'חולון', hood: 'קריית שרת', rooms: '3', sqm: '80', price: '2100000', coopPct: 0 })
  await page.tap('[data-act="new-card"]', 700)
  await page.tap('.modal .ga-go', 700)
  const fresh = await page.$$eval('[data-card]', (els, was) => els.map((e) => e.dataset.card).find((x) => x !== was), a.id)
  await page.tap(`[data-card="${fresh}"] [data-act="send-to-buyer"]`, 800)
  check('וואטסאפ: נכס שעוד לא הגיע לשרת נשלח בלי קישור', !/https?:/.test(await page.$eval('[data-wa-text]', (e) => e.dataset.waText)))

  // the demo stays in the browser
  const srv2 = makeServer()
  const demo = await device(srv2, { demo: true })
  await demo.go('/app/crm?v=properties')
  await demo.tap('[data-card] [data-act="send-to-buyer"]', 800)
  const msg = await demo.$eval('[data-wa-text]', (e) => e.dataset.waText)
  check('דמו: ההודעה של נכס דמו נשארת בלי קישור', !/https?:|לפרטים ותמונות/.test(msg), msg)
  check('דמו: ה-CRM לא פונה לשרת, ואין בו הערות של השרת', !srv2.log.some((l) => l.path.startsWith('/api/crm')) && !(await demo.has('[data-server], [data-note="photos-soon"]')) && !demo.errors.length, srv2.log)
}

const only = process.env.PART?.split(',') ?? Object.keys(parts)
// two parts at a time: each has browsers of its own, and more than that is too much for the computer
const line = only.map((k) => async () => {
  try {
    await parts[k]()
  } catch (e) {
    check(`החלק "${k}" רץ עד הסוף`, false, String(e).slice(0, 400))
  }
})
await Promise.all([0, 1].map(async () => {
  while (line.length) await line.shift()()
}))
await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
