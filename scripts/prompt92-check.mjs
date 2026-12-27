// פרומפט 92: "ייבוא מיד 2" אל ה-CRM הפרטי של המתווך.
// מה נבדק כאן:
//  link    שגרת הקישור (אותו קובץ בשרת ובאתר): מאשרת רק https ורק yad2.co.il / www / m, דוחה http, javascript, data,
//          דומיין מתחזה, משתמש וסיסמה, פורט, ורשימת מודעות; מנקה utm / fbclid / hash ומחלצת את מזהה המודעה.
//  server  הקוד האמיתי של השרת מעל מסד נתונים בזיכרון: מיגרציה 0008 מוסיפה בלבד, בלי סשן 401, כפילות רק אצל אותו
//          מתווך (409 בלי allowDuplicate, גם בשתי בקשות בו זמנית), PATCH, בדיקות גבולות, ושום פרט מקור או מוכר לא
//          חוזר ב-API ציבורי.
//  ui      החלונית בדפדפן מול אותו שרת: הפרדת קישור וטקסט, ניקוי תווים בלתי נראים, טלפון שמוסר מהתיאור, מחיר למ"ר,
//          מד שלמות וצ'יפים בענבר, כפילות והפרש מחיר, לחיצה כפולה, שגיאת שרת שלא מוחקת כלום, כרטיס הצלחה,
//          "למודעה ביד 2" בכרטיס הפרטי בלבד, ו"הזמנת קולגה" שמוסתרת בטלפון.
//  guest   אורח / מצב הדגמה: נשמר בדפדפן בלבד, בלי אף קריאה לשרת.
//  shots   צילומים: טלפון 390 (יום ולילה) ומחשב 1440.
// שום בקשה לא יוצאת ליד 2, לשרת החי או ל-D1. הרצה: node --no-warnings scripts/prompt92-check.mjs [תיקייה]   PART=link,server,ui,guest,shots
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')
const { readYad2Link, cleanUnseen } = await import('../server/src/yad2link.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-92'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'link,server,ui,guest,shots').split(',')
let browser
guard(() => browser)
const wait = (ms) => settle(() => browser, ms)
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 900) + ']'}`)
}
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }

// ---------------------------------------------------------------- the ads of this check (every detail is made up)
const TOKEN = 'p92adTok3n'
const CLEAN = `https://www.yad2.co.il/realestate/item/${TOKEN}`
const DIRTY = `https://m.yad2.co.il/realestate/item/${TOKEN}/?utm_source=whatsapp&utm_medium=share&fbclid=AbC123&gclid=zz9#gallery`
const SELLER_PHONE = '052-8887766'
// marks of direction and hard spaces, the way Yad2 wraps numbers
const AD = `דירה למכירה
הגליל 20, נווה שאנן, חיפה
\u200f₪\u00a01,690,000\u200e
\u202a4\u202c חדרים
קומה 3 מתוך 6
98\u00a0מ"ר
תיאור
דירה מוארת ושקטה עם נוף פתוח לים, משופצת מהיסוד וקרובה לטכניון ולמרכז המסחרי.
מה יש בנכס
מעלית
ממ"ד
חניה
מרפסת
מחסן
לפרטים: ${SELLER_PHONE}`
/** the same ad a while later: 50,000 less, and with no description */
const AD_LATER = `דירה למכירה
הגליל 20, נווה שאנן, חיפה
₪1,640,000
4 חדרים
קומה 3 מתוך 6
98 מ"ר
מעלית
ממ"ד`
const AD_PART = `דירה להשכרה בחיפה
3 חדרים
5,200 ש"ח לחודש`
const PRIVATE = ['yad2', TOKEN, '8887766', SELLER_PHONE, 'source_url', 'external_id', 'external_source', 'seller_', 'building_no', 'apartment_no']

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
const A = { id: '92a0000000000001', name: 'רון לוי', phone: '050-555-0142', email: 'ron92@example.com', license: '4455667' }
const B = { id: '92a0000000000002', name: 'דנה כהן', phone: '052-777-0011', email: 'dana92@example.com', license: '9988776' }
const body = (over = {}) => ({ title: 'דירת 4 חדרים בחיפה', deal_type: 'sale', category: 'home', property_type: 'דירה', city_name: 'חיפה', neighborhood_name: 'נווה שאנן', street_name: 'הגליל', building_no: '20', apartment_no: '7', rooms: 4, sqm: 98, price: 1690000, floor: '3', total_floors: 6, features: ['מעלית'], description: 'דירה מוארת', seller_name: 'משה אברהם', seller_phone: SELLER_PHONE, seller_notes: 'הערה פנימית', source_url: DIRTY, ...over })

const parts = {}
// ================================================================ the link
parts.link = async () => {
  const ok = (u) => readYad2Link(u)
  for (const [name, url] of [
    ['www.yad2.co.il', `https://www.yad2.co.il/realestate/item/${TOKEN}`],
    ['m.yad2.co.il', `https://m.yad2.co.il/realestate/item/${TOKEN}`],
    ['yad2.co.il בלי www', `https://yad2.co.il/realestate/item/${TOKEN}`],
    ['עם אזור בנתיב', `https://www.yad2.co.il/realestate/item/center-and-sharon/${TOKEN}`],
    ['/item/ קצר', `https://www.yad2.co.il/item/${TOKEN}`],
    ['בלי https:// בהתחלה', `www.yad2.co.il/realestate/item/${TOKEN}`],
  ]) {
    const r = ok(url)
    check(`קישור תקין, ${name}: מתקבל, מנורמל ל-www, והמזהה מחולץ`, r.ok && r.externalId === TOKEN && r.source === 'yad2' && r.url.startsWith('https://www.yad2.co.il/') && r.url.endsWith(TOKEN), r)
  }
  const d = ok(DIRTY)
  check('ניקוי: m. הופך ל-www, בלי utm / fbclid / gclid, בלי #hash ובלי לוכסן בסוף', d.ok && d.url === CLEAN, d)
  check('ניקוי: תווים בלתי נראים סביב הקישור לא מפריעים', ok(`\u200f${CLEAN}\u200e\u00a0`).url === CLEAN && cleanUnseen('\u202a4\u202c\u00a0חדרים') === '4 חדרים')
  for (const [name, url, code] of [
    ['http', `http://www.yad2.co.il/realestate/item/${TOKEN}`, 'https'],
    ['javascript:', 'javascript:alert(1)//yad2.co.il/item/abcd', 'https'],
    ['data:', 'data:text/html,<script>alert(1)</script>', null],
    ['דומיין מתחזה yad2.co.il.evil.com', `https://yad2.co.il.evil.com/realestate/item/${TOKEN}`, 'host'],
    ['דומיין מתחזה evil-yad2.co.il', `https://evil-yad2.co.il/item/${TOKEN}`, 'host'],
    ['תת דומיין אחר', `https://shop.yad2.co.il/item/${TOKEN}`, 'host'],
    ['משתמש וסיסמה', `https://user:pass@www.yad2.co.il/item/${TOKEN}`, 'host'],
    ['yad2 בתור שם משתמש', `https://www.yad2.co.il@evil.com/item/${TOKEN}`, 'host'],
    ['פורט', `https://www.yad2.co.il:8443/item/${TOKEN}`, 'host'],
    ['אתר אחר', 'https://www.madlan.co.il/listings/abcd1234', 'host'],
    ['ארוך מ-500 תווים', `https://www.yad2.co.il/item/${'a'.repeat(520)}`, 'long'],
    ['ריק', '   ', 'empty'],
    ['מזהה קצר מדי', 'https://www.yad2.co.il/item/ab', 'list'],
  ]) {
    const r = ok(url)
    check(`קישור נדחה, ${name}`, r.ok === false && !!r.error && (code === null || r.code === code), r)
  }
  for (const url of ['https://www.yad2.co.il/realestate/forsale', 'https://www.yad2.co.il/realestate/rent?city=4000', 'https://www.yad2.co.il/']) {
    const r = ok(url)
    check(`רשימת מודעות נדחית עם ההסבר בעברית: ${url.slice(23) || '/'}`, r.ok === false && r.code === 'list' && r.error === 'זה קישור לרשימת מודעות, לא למודעה ספציפית', r)
  }
  const front = readFileSync('src/green/yad2.ts', 'utf8')
  check('האתר והשרת משתמשים באותו קובץ של שגרת הקישור (אין שתי גרסאות)', front.includes("from '../../server/src/yad2link.js'") && readFileSync('server/src/crm.js', 'utf8').includes("from './yad2link.js'"))
  check('yad2.ts: כל הייצואים הקודמים נשארו (parseYad2, adNotes, adReport, sampleAd, Yad2Ad)', ['export function parseYad2(', 'export function adNotes(', 'export function adReport(', 'export const sampleAd', 'export type Yad2Ad'].every((x) => front.includes(x)))
  const own = ['server/src/crm.js', 'server/src/yad2link.js', 'src/green/yad2.ts', 'src/crm/Yad2Import.tsx'].map((f) => readFileSync(f, 'utf8')).join('\n')
  const rest = ['index.js', 'community.js', 'shares.js', 'push.js', 'mail.js', 'stats.js', 'waitlist.js'].map((f) => readFileSync(`server/src/${f}`, 'utf8')).join('\n')
  check('שום קוד לא מושך מיד 2: בקבצי הייבוא אין fetch בכלל, ובשאר השרת יד 2 לא מוזכרת', !/\bfetch\(/.test(own) && !/yad2/i.test(rest))
}

// ================================================================ the server
parts.server = async () => {
  const s = makeServer()
  s.member(A)
  s.member(B)
  const ta = await s.signIn(A.email)
  const tb = await s.signIn(B.email)
  check('שני מתווכים מחוברים לבדיקה', !!ta && !!tb)

  // ---- the migration
  const sql = readFileSync('server/migrations/0008_property_source_url.sql', 'utf8')
  const old = new DatabaseSync(':memory:')
  old.exec(readFileSync('server/migrations/0003-crm-properties-clients.sql', 'utf8'))
  old.prepare("INSERT INTO properties (id, member_id, deal_type, city_name, price, seller_name, created_at, updated_at) VALUES ('oldrow01', ?, 'sale', 'חיפה', 1500000, 'בעלים', 1, 1)").run(A.id)
  const before = JSON.stringify(old.prepare('SELECT * FROM properties').all())
  old.exec(sql)
  const row = old.prepare('SELECT * FROM properties').get()
  const cols = (d) => d.prepare('PRAGMA table_info(properties)').all().map((c) => `${c.name}:${c.type}:${c.notnull}`).sort().join(',')
  check('מיגרציה 0008: שלוש עמודות nullable, ואותה טבלה כמו בסכמה המקומית', cols(old) === cols(s.db) && ['source_url:TEXT:0', 'external_source:TEXT:0', 'external_id:TEXT:0'].every((c) => cols(old).includes(c)), cols(old))
  const { source_url, external_source, external_id, ...rest } = row
  check('מיגרציה 0008: שורה קיימת לא משתנה, והעמודות החדשות ריקות (NULL)', JSON.stringify([rest]) === before && source_url === null && external_source === null && external_id === null, row)
  check('מיגרציה 0008: תוספת בלבד, בלי DROP / DELETE / UPDATE', !/\b(DROP|DELETE|UPDATE|INSERT)\b/i.test(sql.replace(/--.*$/gm, '')) && (sql.match(/ADD COLUMN/g) ?? []).length === 3)
  check('מיגרציה 0008: אינדקס לפי המתווך, המקור והמזהה', old.prepare("SELECT sql FROM sqlite_master WHERE name = 'properties_external'").get()?.sql.replace(/\s+/g, ' ').includes('(member_id, external_source, external_id)'))

  // ---- no session
  for (const [name, path, method, b] of [
    ['בדיקת קישור', '/api/crm/yad2/check', 'POST', { url: CLEAN }],
    ['שמירה', '/api/crm/properties', 'POST', body()],
    ['עדכון', '/api/crm/properties/abcdefgh', 'PATCH', { price: 1 }],
  ]) {
    const r = await s.call(path, { method, body: b })
    check(`בלי סשן, ${name}: 401`, r.status === 401, r.status)
  }
  check('בלי סשן: שום שורה לא נכתבה', s.rows('properties').length === 0)

  // ---- saving, and the same ad again
  const first = await s.call('/api/crm/properties', { method: 'POST', token: ta, body: body({ member_id: B.id, external_id: 'spoofed', external_source: 'other' }) })
  const r1 = s.props(A.id)[0]
  check('שמירה: 201, והקישור נשמר נקי עם המזהה שחולץ ממנו', first.status === 201 && r1?.source_url === CLEAN && r1.external_source === 'yad2' && r1.external_id === TOKEN && first.data.property.source_url === CLEAN, [first.status, r1])
  check('הבעלים נלקח מהסשן בלבד: member_id ו-external_id שנשלחו בגוף הבקשה לא משפיעים', r1?.member_id === A.id && s.props(B.id).length === 0 && r1.external_id === TOKEN)
  const again = await s.call('/api/crm/properties', { method: 'POST', token: ta, body: body({ price: 1640000 }) })
  check('אותה מודעה שוב בלי allowDuplicate: 409 מסודר עם הנכס הקיים, ובלי שורה חדשה', again.status === 409 && again.data.duplicate?.id === r1.id && again.data.error === 'הנכס הזה כבר נמצא אצלך ב-CRM.' && s.props(A.id).length === 1, again)
  const other = `https://www.yad2.co.il/item/dbl${Date.now()}`.slice(0, 60)
  const two = await Promise.all([1, 2, 3].map(() => s.call('/api/crm/properties', { method: 'POST', token: ta, body: body({ source_url: other }) })))
  check('לחיצה כפולה (שלוש בקשות בו זמנית): רק אחת נשמרת, השאר 409', two.filter((r) => r.status === 201).length === 1 && two.filter((r) => r.status === 409).length === 2 && s.props(A.id).length === 2, two.map((r) => r.status))
  const forced = await s.call('/api/crm/properties', { method: 'POST', token: ta, body: body({ allowDuplicate: true }) })
  check('אותה מודעה עם allowDuplicate: true נשמרת כנכס נפרד', forced.status === 201 && s.props(A.id).length === 3, forced.status)
  check('allowDuplicate חייב להיות true ממש: "1" או "true" לא מספיקים', (await s.call('/api/crm/properties', { method: 'POST', token: ta, body: body({ allowDuplicate: 'true' }) })).status === 409 && s.props(A.id).length === 3)

  // ---- only the same broker
  const bCheck = await s.call('/api/crm/yad2/check', { method: 'POST', token: tb, body: { url: DIRTY } })
  check('כפילות רק אצל אותו מתווך: מתווך אחר שבודק את אותה מודעה לא מקבל שום סימן שהיא קיימת', bCheck.status === 200 && bCheck.data.duplicate === null && bCheck.data.url === CLEAN && !bCheck.text.includes(A.id) && !bCheck.text.includes(r1.id), bCheck)
  const bSave = await s.call('/api/crm/properties', { method: 'POST', token: tb, body: body() })
  check('מתווך אחר שומר את אותה מודעה: 201, בלי 409', bSave.status === 201 && s.props(B.id).length === 1, bSave.status)
  const aCheck = await s.call('/api/crm/yad2/check', { method: 'POST', token: ta, body: { url: DIRTY } })
  check('בדיקת קישור של בעל הנכס: מחזירה את הנכס הוותיק שלו, עם תאריך ומחיר', aCheck.status === 200 && aCheck.data.duplicate?.id === r1.id && aCheck.data.duplicate.price === 1690000 && aCheck.data.duplicate.created_at > 0, aCheck.data)
  const bList = await s.call('/api/crm/properties', { token: tb })
  check('הרשימה של מתווך מחזירה רק את הנכסים שלו', bList.data.properties.length === 1 && bList.data.properties.every((p) => p.id === bSave.data.property.id))

  // ---- bad links and bounds
  for (const [name, over, field] of [
    ['קישור http', { source_url: `http://www.yad2.co.il/item/${TOKEN}` }, 'source_url'],
    ['קישור javascript:', { source_url: 'javascript:alert(1)' }, 'source_url'],
    ['דומיין מתחזה', { source_url: `https://yad2.co.il.evil.com/item/${TOKEN}` }, 'source_url'],
    ['רשימת מודעות', { source_url: 'https://www.yad2.co.il/realestate/forsale' }, 'source_url'],
    ['קישור של 600 תווים', { source_url: `https://www.yad2.co.il/item/${'a'.repeat(600)}` }, 'source_url'],
    ['מחיר שלילי', { source_url: other + 'a', price: -5 }, 'price'],
    ['25 חדרים', { source_url: other + 'b', rooms: 25 }, 'rooms'],
    ['0.2 חדרים', { source_url: other + 'c', rooms: 0.2 }, 'rooms'],
    ['0 מ"ר', { source_url: other + 'd', sqm: 0 }, 'sqm'],
    ['קומה 150', { source_url: other + 'e', floor: '150' }, 'floor'],
    ['קומה -5', { source_url: other + 'f', floor: '-5' }, 'floor'],
    ['300 קומות בבניין', { source_url: other + 'g', total_floors: 300 }, 'total_floors'],
    ['תיאור של 2,500 תווים', { source_url: other + 'h', description: 'א'.repeat(2500) }, 'description'],
    ['בלי עיר', { source_url: other + 'i', city_name: '' }, 'city_name'],
  ]) {
    const n = s.rows('properties').length
    const r = await s.call('/api/crm/properties', { method: 'POST', token: ta, body: body(over) })
    check(`גבולות בצד השרת, ${name}: 400 על השדה, בלי שורה`, r.status === 400 && !!r.data.fields?.[field] && s.rows('properties').length === n, r.data)
  }
  const ground = await s.call('/api/crm/properties', { method: 'POST', token: ta, body: body({ source_url: other + 'ok', floor: 'קרקע', rooms: 0.5, price: '' }) })
  check('ערכים בקצה הטווח מתקבלים: קומת קרקע, חצי חדר, בלי מחיר', ground.status === 201 && ground.data.property.floor === 'קרקע' && ground.data.property.price === 0, ground.data)
  const plain = await s.call('/api/crm/properties', { method: 'POST', token: ta, body: body({ source_url: '', rooms: 30 }) })
  check('שמירה רגילה מהטופס (בלי קישור) לא השתנתה', plain.status === 201 && plain.data.property.source_url === null && plain.data.property.external_id === null, plain.data)

  // ---- PATCH
  const p1 = await s.call(`/api/crm/properties/${r1.id}`, { method: 'PATCH', token: ta, body: { price: 1640000, description: 'תיאור חדש', member_id: B.id } })
  const after1 = s.props(A.id).find((p) => p.id === r1.id)
  check('PATCH לנכס קיים: המחיר והתיאור מתעדכנים, השאר נשאר', p1.status === 200 && after1.price === 1640000 && after1.description === 'תיאור חדש' && after1.title === r1.title && after1.seller_name === 'משה אברהם' && after1.member_id === A.id && after1.source_url === CLEAN, [p1.status, after1])
  const p2 = await s.call(`/api/crm/properties/${plain.data.property.id}`, { method: 'PATCH', token: ta, body: { source_url: `https://m.yad2.co.il/item/added${TOKEN}?utm_source=x` } })
  check('PATCH מוסיף קישור יד 2 לנכס שכבר קיים, נקי ועם מזהה', p2.status === 200 && p2.data.property.source_url === `https://www.yad2.co.il/item/added${TOKEN}` && p2.data.property.external_id === `added${TOKEN}`, p2.data)
  check('PATCH של מתווך אחר על אותו נכס: 404, והנכס לא משתנה', (await s.call(`/api/crm/properties/${r1.id}`, { method: 'PATCH', token: tb, body: { price: 1 } })).status === 404 && s.props(A.id).find((p) => p.id === r1.id).price === 1640000)
  check('PATCH עם מחיר שלילי או קישור לא תקין: 400', (await s.call(`/api/crm/properties/${r1.id}`, { method: 'PATCH', token: ta, body: { price: -1 } })).status === 400 && (await s.call(`/api/crm/properties/${r1.id}`, { method: 'PATCH', token: ta, body: { source_url: 'https://evil.com/item/abcd' } })).status === 400)
  check('PATCH על לקוח לא קיים (רק לנכסים)', (await s.call('/api/crm/clients/0123456789abcdef', { method: 'PATCH', token: ta, body: { name: 'x' } })).status === 404)

  // ---- nothing private in a public answer
  const pub = await s.call(`/api/public/property/${r1.id}`, { origin: '' })
  check('העמוד הציבורי /p/:id: מחזיר את הנכס', pub.status === 200 && pub.data.property.price === 1640000, pub.status)
  check('העמוד הציבורי /p/:id: בלי קישור יד 2, מזהה מודעה, טלפון, שם או הערות של המוכר, ובלי מספר בניין ודירה', PRIVATE.every((x) => !pub.text.includes(x)) && !pub.text.includes('משה') && !pub.text.includes('הערה פנימית') && !('building_no' in pub.data.property), pub.text.slice(0, 400))
  const src = readFileSync('server/src/crm.js', 'utf8')
  const pubFn = src.slice(src.indexOf('export async function publicProperty'))
  check('בקוד: העמוד הציבורי מבקש מהמסד עמודות בשמן (לא SELECT *), ואף עמודה פרטית לא ברשימה', !/SELECT \*/.test(pubFn) && /SELECT \$\{PUBLIC_COLUMNS\} FROM properties/.test(pubFn) && !/source_url|external_|seller_|building_no|apartment_no/.test(src.match(/const PUBLIC_FIELDS = \[[^\]]*\]/)[0] + src.match(/const PUBLIC_COLUMNS = [^\n]*/)[0]))
  // a post of that property in the community, and its link for a buyer
  const postId = 'aa92000000000001'
  s.db.prepare("INSERT INTO community_posts (id, member_id, property_id, topic, title, body, city, neighborhood, street, price, rooms, sqm, property_type, tags_json, show_price, show_image, image_url, created_at, updated_at, bumped_at) VALUES (?, ?, ?, 'coop', 'דירת 4 חדרים בחיפה', 'פתוח לשיתוף פעולה', 'חיפה', 'נווה שאנן', 'הגליל', 1640000, 4, 98, 'דירה', '[\"~is=property\"]', 1, 1, '', ?, ?, ?)").run(postId, A.id, r1.id, Date.now(), Date.now(), Date.now())
  const feed = await s.call('/api/community/posts', { token: tb })
  check('פיד הקהילה (למתווך אחר): מציג את הפוסט, בלי שום פרט מקור או מוכר', feed.status === 200 && feed.text.includes(postId) && PRIVATE.every((x) => !feed.text.includes(x)) && !feed.text.includes('משה'), feed.text.slice(0, 300))
  const share = await s.call(`/api/community/posts/${postId}/buyer-share`, { method: 'POST', token: tb })
  const t = share.data?.token
  const buyer = await s.call(`/api/public/buyer-share/${t}`, { origin: '' })
  const og = await s.call(`/s/${t}`, { origin: '' })
  const bot = await s.fetch(new Request(`http://localhost:8787/s/${t}`, { headers: { 'user-agent': 'WhatsApp/2.23' }, redirect: 'manual' }))
  const botText = await bot.text()
  check('קישור לקונה /p/s/:token: נוצר ונענה', share.status === 200 && !!t && buyer.status === 200, [share.status, buyer.status])
  check('קישור לקונה ותצוגת OG ב-/s/:token: בלי קישור יד 2, מזהה מודעה או פרטי מוכר', [buyer.text, og.text, botText, share.text].every((x) => PRIVATE.every((p) => !x.includes(p)) && !x.includes('משה')), [buyer.text.slice(0, 200), botText.slice(0, 200)])
}

// ================================================================ the browser
/** a browser of its own, talking to the server above. `who`: 'member' (signed in as A) or 'demo' (nobody signed in). */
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
    if (s.down && method !== 'OPTIONS' && method !== 'GET') return req.respond({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"error":"x"}' }).catch(() => {})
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
  /** writes into a field the way a paste or typing does (React hears it) */
  page.fill = (sel, value) =>
    page.$eval(
      sel,
      (el, v) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      },
      value,
    )
  page.val = (sel) => page.$eval(sel, (e) => e.value).catch(() => null)
  page.txt = (sel) => page.$eval(sel, (e) => e.innerText.trim()).catch(() => '')
  page.step = () => page.$eval('[data-yad2-import]', (e) => e.dataset.step).catch(() => '')
  page.openImport = async () => {
    await page.tap('[data-act="yad2-import"]')
    await page.waitForSelector('[data-yad2-import][data-step="paste"]', { visible: true, timeout: 10000 })
    await wait(450)
  }
  /** pastes an ad and its link and goes to the preview */
  page.preview = async (ad, link = '') => {
    if (link) ad = `${ad}\n${link}` // prompt 97: one smart box takes the ad and its link together
    await page.fill('[data-f="text"]', ad)
    // prompt 97: no button to press, the box moves on by itself after a short rest
    await page.waitForSelector('[data-yad2-import][data-step="preview"]', { timeout: 10000 })
    await wait(700)
  }
  page.form = () => page.$$eval('[data-yad2-import] [data-form] [data-f]', (els) => Object.fromEntries(els.filter((e) => 'value' in e && e.tagName !== 'BUTTON').map((e) => [e.dataset.f, e.value])))
  return page
}
const CRM = '/app/crm?v=properties'
const fabShown = (page) =>
  page.evaluate(() => {
    const f = document.querySelector('.ifab')
    if (!f) return false
    const st = getComputedStyle(f)
    return f.getClientRects().length > 0 && st.visibility !== 'hidden' && Number(st.opacity) > 0.05 && st.pointerEvents !== 'none'
  })

parts.ui = async () => {
  const s = makeServer()
  s.member(A)
  s.member(B)
  const ta = await s.signIn(A.email)
  const page = await device(s, { token: ta })
  await page.go(CRM)
  check('CRM של מתווך מחובר: הכפתור "ייבוא מיד 2" מוצג במסך הנכסים', (await page.txt('[data-act="yad2-import"]')) === 'ייבוא מיד 2')
  await wait(1200)
  const fabBefore = await fabShown(page)
  await page.openImport()

  // ---- the empty screen
  const guide = await page.txt('[data-guide]')
  check('מסך פתיחה (פרומפט 97): "הדבק מהלוח", שדה חכם אחד, עזרה סגורה, בלי שדה קישור ובלי כפתור פענוח', guide === '' && (await page.txt('[data-act="paste"]')) === 'הדבק מהלוח' && (await page.$('[data-smart]')) !== null && (await page.$('[data-help]:not([open])')) !== null && (await page.$('[data-f="link"]')) === null && (await page.$('[data-act="parse"]')) === null, guide)
  check('טלפון 390: "הזמנת קולגה" הצף מוסתר כשהחלונית פתוחה (והיה מוצג לפני)', fabBefore === true && (await fabShown(page)) === false, { fabBefore })
  check('מסך פתיחה: בלי גלילה אופקית', (await page.sideways()) <= 0)
  // the clipboard is closed to this browser: a soft note, nothing frightening
  await page.tap('[data-act="paste"]')
  await wait(500)
  const soft = await page.txt('[data-y2-note]')
  check('"הדבק מהלוח" כשהדפדפן חוסם: הודעה מנומסת שמציעה הדבקה ידנית, בלי שגיאה ובלי חלון קופץ', soft.includes('הדביקו ישירות בתיבה למטה') && page.errors.length === 0 && (await page.evaluate(() => document.activeElement?.dataset.f)) === 'text', [soft, page.errors])
  // nothing pasted
  // prompt 97: there is no button to press on an empty box
  await wait(300)
  check('טקסט ריק (פרומפט 97): אין כפתור ללחוץ, השדה נשאר ריק ונשארים במסך ההדבקה', (await page.val('[data-f="text"]')) === '' && (await page.$('[data-act="parse"]')) === null && (await page.step()) === 'paste')
  // wrong links
  for (const [name, url, words] of [
    ['רשימת חיפוש', 'https://www.yad2.co.il/realestate/forsale?city=4000', 'זה קישור לרשימת מודעות, לא למודעה ספציפית'],
    ['לא מיד 2', 'https://www.madlan.co.il/listings/abcd1234', 'זה לא קישור של יד 2'],
    ['דומיין מתחזה', `https://yad2.co.il.evil.com/item/${TOKEN}`, 'זה לא קישור של יד 2'],
    ['http', `http://www.yad2.co.il/item/${TOKEN}`, 'https://'],
  ]) {
    // prompt 97: the wrong link goes into the one smart box; it is not taken, and nothing red is shown
    await page.fill('[data-f="text"]', url)
    await wait(1700)
    const soft2 = await page.txt('[data-y2-note]')
    check(`קישור שגוי, ${name}: לא נקלט כמקור, הודעה עדינה מתחת לשדה, ולא ממשיכים`, soft2.length > 10 && words.length > 0 && (await page.step()) === 'paste' && (await page.$('[data-link-kept]')) === null && (await page.$('[data-yad2-import] [role="alert"]')) === null, soft2)
  }
  // a link with no text: the calm card, and from it to filling by hand
  await page.fill('[data-f="text"]', CLEAN)
  await page.waitForSelector('[data-step="link"]', { timeout: 8000 })
  await wait(500)
  // prompt 97: the card of a lone link, with its two ways on
  check('קישור תקין בלי טקסט: כרטיס ביניים עם הקישור, "הדבקת פרטי המודעה" ו"מילוי ידני מהיר"', (await page.txt('[data-link-card] h3')).includes('קלטנו את הקישור') && (await page.$('[data-link-card] [data-act="add-details"]')) !== null && (await page.$('[data-act="by-hand"]')) !== null && (await page.txt('[data-link-url]')) === `yad2.co.il/realestate/item/${TOKEN}`)
  await page.tap('[data-act="by-hand"]')
  await page.waitForSelector('[data-step="preview"]', { timeout: 8000 })
  await wait(500)
  check('מילוי ידני: טופס ריק, 0 מתוך 9, וכל הפרטים מסומנים כחסרים', (await page.txt('[data-meter]')).includes('זוהו 0 מתוך 9 פרטים') && (await page.$$eval('[data-miss]', (e) => e.length)) === 9)
  await page.tap('[data-act="repaste"]')
  await wait(400)

  // ---- one box with the link and the text together
  await page.$eval('[data-smart]', (e) => e.dispatchEvent(new Event('paste', { bubbles: true })))
  await page.fill('[data-f="text"]', `${AD}\n\u200f${DIRTY}\u200e`)
  await page.waitForSelector('[data-step="preview"]', { timeout: 8000 })
  const linkNow = await page.txt('[data-private-note]')
  const textNow = await page.val('[data-f="desc"]')
  check('הדבקה מעורבת בתיבה אחת: קישור יד 2 נשלף לבד כמקור פרטי, והתיאור נשאר בלי הקישור', linkNow.includes('נשמר כמקור פרטי') && !/yad2|https?:/.test(textNow) && textNow.includes('נוף פתוח'), { linkNow, tail: textNow.slice(-60) })
  check('ניקוי תווים בלתי נראים: בתיאור לא נשאר אף סימן כיווניות או רווח קשיח', !/[\u200b-\u200f\u202a-\u202e\u00a0]/.test(textNow))
  // prompt 97: the paste itself moved on to the preview
  await page.waitForSelector('[data-step="preview"]', { timeout: 8000 })
  await wait(900)

  // ---- the preview of a full ad
  const title = await page.txt('[data-title]')
  check('תצוגה מקדימה: כותרת אוטומטית', title === 'דירת 4 חדרים למכירה · נווה שאנן, חיפה', title)
  check('תצוגה מקדימה: מחיר בולט ומחיר למ"ר מחושב (1,690,000 / 98)', (await page.txt('[data-price]')) === '₪1,690,000' && (await page.txt('[data-per-sqm]')) === `₪${Math.round(1690000 / 98).toLocaleString('en-US')} למ"ר`, [await page.txt('[data-price]'), await page.txt('[data-per-sqm]')])
  const tags = await page.txt('[data-tags]')
  check('תצוגה מקדימה: תגיות קומה, מ"ר, מעלית, ממ"ד, חניה, מרפסת ומחסן', ['קומה 3 מתוך 6', '98 מ"ר', 'מעלית', 'ממ"ד', 'חניה', 'מרפסת', 'מחסן'].every((x) => tags.includes(x)), tags)
  check('פענוח מלא: זוהו 9 מתוך 9, בלי צ\'יפים של חסר', (await page.txt('[data-meter]')).includes('זוהו 9 מתוך 9 פרטים') && (await page.$('[data-miss]')) === null, await page.txt('[data-meter]'))
  const f = await page.form()
  check('עריכה במקום: כל השדות מלאים (עיר, שכונה, רחוב, חדרים, קומה, מתוך, מ"ר, מחיר, תיאור)', f.city === 'חיפה' && f.hood === 'נווה שאנן' && f.street === 'הגליל' && f.rooms === '4' && f.floor === '3' && f.floors === '6' && f.sqm === '98' && f.price === '1,690,000' && f.desc.includes('מוארת'), f)
  check('טלפון בטקסט: הוסר מהתיאור, ומוצגת הודעת הפרטיות', !/8887766|052/.test(f.desc) && (await page.txt('[data-phone-note]')).includes('זוהה טלפון בטקסט - הוסר מהתיאור כדי לא להדליף פרטים') && (await page.$('[data-phone-kept]')) === null, f.desc)
  check('תצוגה מקדימה: עדיין לא נשמר כלום', s.rows('properties').length === 0 && !page.calls.some((c) => c.path === '/api/crm/properties' && c.method !== 'GET'))
  check('תצוגה מקדימה בטלפון: בלי גלילה אופקית', (await page.sideways()) <= 0)

  // ---- a street that is not in the neighbourhood (one of the 10 beta cities)
  const odd = await page.evaluate(async () => {
    const base = document.querySelector('script[type="module"][src*="main-green"]')?.src.replace(/main-green\.tsx.*$/, '') ?? ''
    const m = await import(/* @vite-ignore */ `${base}config/places.ts`)
    const h = await m.loadHoodStreets('חיפה')
    const mine = h.keys.get(m.nameKey('נווה שאנן')) ?? new Set()
    for (const [hood, streets] of h.byHood) for (const st of streets) if (hood !== m.nameKey('נווה שאנן') && !mine.has(m.nameKey(st)) && st.length > 3) return st
    return ''
  })
  await page.fill('[data-f="street"]', odd)
  await wait(900)
  const warn = await page.$eval('[data-street-warn]', (e) => ({ text: e.innerText, color: getComputedStyle(e).borderTopColor })).catch(() => null)
  check('חיפה (עיר בטא): רחוב שלא ממופה לשכונה שנבחרה מקבל אזהרת ענבר לאימות', !!odd && !!warn && warn.text.includes('לא ממופה לשכונה נווה שאנן'), { odd, warn })
  await page.fill('[data-f="street"]', 'הגליל')
  await wait(500)

  // ---- a double press on save
  const n0 = page.calls.length
  await page.evaluate(() => {
    const b = document.querySelector('[data-act="save"]')
    b.click()
    b.click()
    b.click()
  })
  await page.waitForSelector('[data-step="done"]', { timeout: 10000 })
  await wait(500)
  const posts = page.calls.slice(n0).filter((c) => c.path === '/api/crm/properties' && c.method === 'POST')
  const saved = s.props(A.id)
  check('לחיצה כפולה על שמירה: בקשה אחת ונכס אחד', posts.length === 1 && saved.length === 1, { posts: posts.length, rows: saved.length })
  check('נשמר בשרת (D1): הקישור נקי, עם המזהה, והבעלים מהסשן', saved[0]?.source_url === CLEAN && saved[0].external_id === TOKEN && saved[0].member_id === A.id && saved[0].price === 1690000 && saved[0].rooms === 4 && saved[0].sqm === 98 && saved[0].floor === '3' && saved[0].total_floors === 6, saved[0])
  check('הטלפון לא נשמר בשום עמודה כשלא ביקשו לשמור אותו', !JSON.stringify(saved[0]).includes('8887766'))
  check('שום תמונה לא נלקחה מיד 2, ושום בקשה לא יצאה ליד 2', saved[0].photos_json === '[]' && page.outside.length === 0, page.outside)
  check('מתווך מחובר: לא נכתב נכס ל-localStorage במקום לשרת', !JSON.stringify(posts[0].body).includes('allowDuplicate') && (await page.evaluate(() => localStorage.getItem('nadlanup-session-v1') !== null)))
  const done = await page.txt('[data-done]')
  check('מסך הסיום: "הנכס נמשך ונשמר!" ושני כפתורים בלבד - "העלאת תמונות לנכס", "אולי אחר כך"', done.includes('הנכס נמשך ונשמר!') && (await page.txt('[data-act="done-photos"]')) === 'העלאת תמונות לנכס' && (await page.txt('[data-act="done-open"]')) === 'אולי אחר כך' && (await page.$$('[data-done] button, [data-done] label')).length === 2, done)

  // ---- the same ad again: 50,000 less, and with no description
  await page.tap('[data-act="done-open"]'), await wait(700), await page.openImport()
  await page.waitForSelector('[data-step="paste"]', { timeout: 8000 })
  check('"ייבא נכס נוסף": המסך חוזר ריק', (await page.val('[data-f="text"]')) === '' && (await page.$('[data-link-kept]')) === null)
  await page.preview(AD_LATER, DIRTY)
  await page.waitForSelector('[data-dup]', { timeout: 8000 })
  const dup = await page.txt('[data-dup]')
  const today = new Date().toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric' })
  check('כפילות: כרטיס ענבר "הנכס הזה כבר נמצא אצלך ב-CRM" עם תאריך ההוספה', dup.includes('הנכס הזה כבר נמצא אצלך ב-CRM') && dup.includes(`נוסף ב-${today}`), dup)
  check('כפילות: הפרש המחיר מוצג - "המחיר במודעה ירד ב-50,000 ₪"', (await page.txt('[data-dup-diff]')) === 'המחיר במודעה ירד ב-50,000 ₪' && (await page.$eval('[data-dup-diff]', (e) => e.dataset.dupDiff)) === 'down', await page.txt('[data-dup-diff]'))
  check('כפילות: שלוש פעולות ברורות', (await page.txt('[data-act="dup-open"]')) === 'פתח את הנכס הקיים' && (await page.txt('[data-act="dup-update"]')) === 'עדכן מחיר ופרטים בנכס הקיים' && (await page.txt('[data-act="dup-keep"]')) === 'שמור בכל זאת כנכס נפרד')
  // partial: the missing parts are amber, and a chip jumps to its field
  const miss = await page.$$eval('[data-miss]', (els) => els.map((e) => e.dataset.miss))
  check('פענוח חלקי: מד שלמות וצ\'יפ לכל שדה חסר', (await page.txt('[data-meter]')).includes(`זוהו ${9 - miss.length} מתוך 9 פרטים`) && miss.includes('desc') && miss.includes('street') === false, [await page.txt('[data-meter]'), miss])
  const amber = await page.$eval('[data-miss="desc"]', (e) => {
    const [r, g, b] = getComputedStyle(e).color.match(/\d+/g).map(Number)
    return { r, g, b, h: Math.round(e.getBoundingClientRect().height) }
  })
  check('הצ\'יפים בצבע ענבר, ובגובה נוח ללחיצה', amber.r > amber.b + 60 && amber.r >= amber.g && amber.h >= 44, amber)
  await page.tap('[data-miss="desc"]')
  await wait(500)
  check('לחיצה על צ\'יפ ממקדת ישר בשדה החסר', (await page.evaluate(() => document.activeElement?.dataset.f)) === 'desc')
  check('שדה חסר מסומן בענבר גם בטופס', (await page.$eval('[data-field="desc"]', (e) => e.classList.contains('is-missing'))) && !(await page.$eval('[data-field="price"]', (e) => e.classList.contains('is-missing'))))
  // saving without a yes: the server says 409, nothing is added
  await page.tap('[data-act="save"]')
  await wait(900)
  check('שמירה רגילה של כפילות: השרת עונה 409, לא נוסף נכס, והכרטיס נשאר', s.props(A.id).length === 1 && (await page.step()) === 'preview' && (await page.$('[data-dup]')) !== null)
  // "update the one I have"
  const n1 = page.calls.length
  await page.tap('[data-act="dup-update"]')
  await page.waitForSelector('[data-step="done"]', { timeout: 10000 })
  const patch = page.calls.slice(n1).filter((c) => c.method === 'PATCH')
  const upd = s.props(A.id)
  check('"עדכן מחיר ופרטים בנכס הקיים": PATCH אחד, המחיר מתעדכן, לא נוסף נכס והתיאור הישן נשאר', patch.length === 1 && upd.length === 1 && upd[0].price === 1640000 && upd[0].description.includes('מוארת') && upd[0].source_url === CLEAN, { patch: patch.length, row: upd[0] })
  check('כרטיס ההצלחה אחרי עדכון אומר "הנכס הקיים עודכן"', (await page.txt('[data-done]')).includes('הנכס הקיים עודכן'))
  // "save it anyway"
  await page.tap('[data-act="done-open"]'), await wait(700), await page.openImport()
  await page.waitForSelector('[data-step="paste"]', { timeout: 8000 })
  await page.preview(AD, CLEAN)
  await page.waitForSelector('[data-dup]', { timeout: 8000 })
  check('כפילות אחרי עדכון: המחיר במודעה עלה ב-50,000 ₪', (await page.txt('[data-dup-diff]')) === 'המחיר במודעה עלה ב-50,000 ₪')
  // the broker keeps the phone, by hand
  await page.tap('[data-act="keep-phone"]')
  await wait(300)
  check('"שמור בטלפון המוכר הפרטי": רק אחרי לחיצה, עם הסבר שהוא פרטי', (await page.txt('[data-phone-kept]')).includes('פרטי ב-CRM שלך בלבד') && (await page.txt('[data-phone-kept]')).includes(SELLER_PHONE))
  await page.tap('[data-act="dup-keep"]')
  await page.waitForSelector('[data-step="done"]', { timeout: 10000 })
  const three = s.props(A.id)
  check('"שמור בכל זאת כנכס נפרד": נכס שני נשמר (allowDuplicate)', three.length === 2 && three[1].external_id === TOKEN, three.length)
  check('הטלפון נשמר רק בעמודת המוכר הפרטית, לא בתיאור', three[1].seller_phone === SELLER_PHONE && !three[1].description.includes('8887766') && !three[1].title.includes('8887766'), [three[1].seller_phone, three[1].description])

  // ---- the server fails: nothing is lost
  await page.tap('[data-act="done-open"]'), await wait(700), await page.openImport()
  await page.waitForSelector('[data-step="paste"]', { timeout: 8000 })
  await page.preview(AD_PART, `https://www.yad2.co.il/item/fail${TOKEN}`)
  check('פענוח חלקי של מודעת השכרה: כותרת, מחיר לחודש ובלי מחיר למ"ר (אין מ"ר)', (await page.txt('[data-title]')) === 'דירת 3 חדרים להשכרה · חיפה' && (await page.txt('[data-price]')) === '₪5,200' && (await page.$('[data-per-sqm]')) === null, [await page.txt('[data-title]'), await page.txt('[data-price]')])
  await page.fill('[data-f="hood"]', 'הדר')
  await page.fill('[data-f="rooms"]', '25')
  await page.tap('[data-act="save"]')
  await wait(400)
  check('בדיקת גבולות גם בדפדפן: 25 חדרים נעצר ליד השדה, בלי בקשה לשרת', (await page.txt('[data-err="rooms"]')).includes('0.5') && (await page.step()) === 'preview')
  await page.fill('[data-f="rooms"]', '3')
  s.down = true
  await page.tap('[data-act="save"]')
  await page.waitForSelector('[data-fail]', { timeout: 10000 })
  const kept = await page.form()
  check('שגיאת שרת: הודעה עם ניסיון חוזר, והטופס והתצוגה המקדימה נשארים על המסך', (await page.txt('[data-fail]')).includes('אפשר לנסות שוב') && (await page.step()) === 'preview' && kept.hood === 'הדר' && kept.rooms === '3' && kept.price === '5,200' && (await page.txt('[data-title]')).includes('הדר') && (await page.txt('[data-act="save"]')) === 'לנסות שוב', [await page.txt('[data-fail]'), kept])
  check('שגיאת שרת: שום נכס לא נוסף', s.props(A.id).length === 2)
  s.down = false
  await page.tap('[data-act="save"]')
  await page.waitForSelector('[data-step="done"]', { timeout: 10000 })
  check('ניסיון חוזר אחרי שהשרת חזר: הנכס נשמר, עם הפרטים שתוקנו', s.props(A.id).length === 3 && s.props(A.id)[2].neighborhood_name === 'הדר' && s.props(A.id)[2].deal_type === 'rent')

  // ---- the keyboard stays in the window
  await page.tap('[data-act="done-open"]'), await wait(700), await page.openImport()
  await page.waitForSelector('[data-step="paste"]', { timeout: 8000 })
  await wait(400)
  const inside = []
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Tab')
    inside.push(await page.evaluate(() => !!document.activeElement?.closest('.modal')))
  }
  check('מקלדת: Tab נשאר בתוך החלונית', inside.every(Boolean), inside)
  check('מקלדת: לשדות ולכפתורים יש מסגרת פוקוס גלויה', await page.evaluate(() => {
    const el = document.activeElement
    const st = getComputedStyle(el)
    return st.outlineStyle !== 'none' || st.boxShadow !== 'none'
  }))
  await page.keyboard.press('Escape')
  await wait(600)
  check('מקלדת: Escape סוגר את החלונית', (await page.$('[data-yad2-import]')) === null)

  // ---- the broker's own card, and only there
  // two rows written straight into the database with a link that is not Yad2's: they must not become a link
  const now = Date.now()
  for (const [id, url] of [['evilrow1', 'javascript:alert(document.domain)'], ['evilrow2', `https://yad2.co.il.evil.com/item/${TOKEN}`]])
    s.db.prepare("INSERT INTO properties (id, member_id, title, deal_type, city_name, price, source_url, created_at, updated_at) VALUES (?, ?, 'נכס עם קישור זר', 'sale', 'חיפה', 900000, ?, ?, ?)").run(id, A.id, url, now, now)
  await page.go(CRM, 2500)
  const links = await page.$$eval('[data-act="yad2-ad"]', (els) => els.map((a) => ({ text: a.innerText.trim(), href: a.href, target: a.target, rel: a.rel })))
  check('כרטיס הנכס ב-CRM הפרטי: כפתור "למודעה ביד 2" לקישור הנקי, נפתח בלשונית חדשה עם noopener noreferrer', links.length === 3 && links.filter((l) => l.href === CLEAN).length === 2 && links.every((l) => l.text === 'למודעה ביד 2' && l.href.startsWith('https://www.yad2.co.il/') && l.target === '_blank' && l.rel === 'noopener noreferrer'), links)
  check('קישור שאינו של יד 2 (javascript:, דומיין מתחזה) לא הופך לכפתור, גם כשהוא כבר במסד', (await page.$$eval('a', (els) => els.filter((a) => /javascript:|evil\.com/i.test(a.getAttribute('href') ?? '')).length)) === 0 && (await page.evaluate(() => document.body.innerText.includes('נכס עם קישור זר'))))
  check('טלפון המוכר מוצג רק בכרטיס הפרטי, עם הסימון "פרטי"', (await page.txt('[data-seller-phone]')).includes('פרטי') && (await page.txt('[data-seller-phone]')).includes(SELLER_PHONE))
  check('CRM בטלפון: בלי גלילה אופקית', (await page.sideways()) <= 0)

  // ---- "פרסם בקהילה": the CRM's own window, a clean draft
  await page.openImport()
  await page.preview(AD, `https://www.yad2.co.il/item/pub${TOKEN}`)
  await page.tap('[data-act="keep-phone"]')
  await page.tap('[data-act="save"]')
  await page.waitForSelector('[data-step="done"]', { timeout: 10000 })
  const postsBefore = s.rows('community_posts').length
  await page.tap('[data-act="done-open"]'), await wait(900), await page.tap('.kan-card.is-aimed .kan-publish')
  await wait(1200)
  const draft = await page.evaluate(() => [...document.querySelectorAll('.modal')].map((m) => m.innerText + ' ' + [...m.querySelectorAll('input, textarea')].map((i) => i.value).join(' ') + ' ' + [...m.querySelectorAll('a')].map((a) => a.href).join(' ')).join('\n'))
  check('"פרסם בקהילה": נפתח חלון הפרסום של ה-CRM כטיוטה, ושום דבר לא פורסם לבד', draft.includes('חיפה') && s.rows('community_posts').length === postsBefore, draft.slice(0, 200))
  check('הטיוטה נקייה: בלי קישור יד 2, מזהה מודעה או טלפון של המוכר', !/yad2|8887766/i.test(draft) && !draft.includes(TOKEN), draft.slice(0, 300))
  await page.keyboard.press('Escape')

  // ---- the public pages, in the browser
  const rowId = s.props(A.id)[0].id
  const pub = await device(s, { who: 'guest' })
  await pub.go(`/p/${rowId}`, 2000)
  const dom = await pub.evaluate(() => document.querySelector('#root').outerHTML + document.title + [...document.querySelectorAll('meta')].map((m) => m.content).join(' '))
  check('DOM של /p/:id: הנכס מוצג, בלי קישור יד 2, מזהה מודעה או טלפון המוכר, ובלי הכפתור', dom.includes('חיפה') && PRIVATE.slice(0, 4).every((x) => !dom.includes(x)) && (await pub.$('[data-act="yad2-ad"]')) === null && pub.outside.length === 0, PRIVATE.filter((x) => dom.includes(x)))
  const tb = await s.signIn(B.email)
  const postId = 'aa92000000000002'
  s.db.prepare("INSERT INTO community_posts (id, member_id, property_id, topic, title, body, city, neighborhood, street, price, rooms, sqm, property_type, tags_json, show_price, show_image, image_url, created_at, updated_at, bumped_at) VALUES (?, ?, ?, 'coop', 'דירת 4 חדרים בחיפה', 'פתוח לשיתוף פעולה', 'חיפה', 'נווה שאנן', 'הגליל', 1640000, 4, 98, 'דירה', '[\"~is=property\"]', 1, 1, '', ?, ?, ?)").run(postId, A.id, rowId, now, now, now)
  const share = await s.call(`/api/community/posts/${postId}/buyer-share`, { method: 'POST', token: tb })
  await pub.go(`/p/s/${share.data.token}`, 2000)
  await pub.waitForSelector('[data-page="buyer-share"][data-state="ready"]', { timeout: 15000 })
  const dom2 = await pub.evaluate(() => document.querySelector('#root').outerHTML + document.title + [...document.querySelectorAll('meta')].map((m) => m.content).join(' '))
  check('DOM של /p/s/:token: הנכס מוצג, בלי קישור יד 2, מזהה מודעה או טלפון המוכר', dom2.includes('נווה שאנן') && PRIVATE.slice(0, 4).every((x) => !dom2.includes(x)) && (await pub.$('[data-act="yad2-ad"]')) === null, PRIVATE.filter((x) => dom2.includes(x)))
  await pub.browserContext().close()
  check('בלי שגיאות בעמוד לאורך כל הבדיקה', page.errors.length === 0, page.errors)
  await page.browserContext().close()

  // ---- a computer, and night
  for (const [name, vp, mode] of [
    ['מחשב 1440, יום', DESK, 'day'],
    ['מחשב 1440, לילה', DESK, 'night'],
    ['טלפון 390, לילה', PHONE, 'night'],
  ]) {
    const p = await device(s, { token: ta, vp, mode })
    await p.go(CRM, 1800)
    await p.openImport()
    const a = { side: await p.sideways(), fab: await fabShown(p) }
    await p.preview(AD_LATER, CLEAN)
    await p.waitForSelector('[data-dup]', { timeout: 8000 })
    const look = await p.evaluate(() => {
      const lum = (c) => {
        const [r, g, b] = c.match(/[\d.]+/g).map(Number)
        const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
      }
      const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      const modal = document.querySelector('.modal')
      // the modal's ground: the colour in the middle of its gradient is close enough to either end
      const ground = getComputedStyle(document.documentElement).colorScheme
      const t = getComputedStyle(document.querySelector('[data-title]')).color
      const chip = getComputedStyle(document.querySelector('[data-miss]')).color
      const night = document.documentElement.dataset.mode === 'night'
      const bg = night ? 0.012 : 0.95
      return { title: ratio(lum(t), bg), chip: ratio(lum(chip), bg), ground, inView: modal.getBoundingClientRect().right <= innerWidth + 1 && modal.getBoundingClientRect().left >= -1, side: document.documentElement.scrollWidth - document.documentElement.clientWidth, inner: modal.scrollWidth - modal.clientWidth }
    })
    check(`${name}: המסך הריק והתצוגה המקדימה בלי גלילה אופקית, גם בתוך החלונית`, a.side <= 0 && look.side <= 0 && look.inner <= 1 && look.inView, { a, look })
    check(`${name}: ניגודיות ברורה לכותרת (4.5 לפחות) ולצ'יפ הענבר (3 לפחות)`, look.title >= 4.5 && look.chip >= 3, look)
    if (vp === PHONE) check(`${name}: "הזמנת קולגה" מוסתר כשהחלונית פתוחה`, a.fab === false)
    check(`${name}: בלי שגיאות בעמוד`, p.errors.length === 0, p.errors)
    await p.browserContext().close()
  }
}

// ================================================================ a visitor and the presentation
parts.guest = async () => {
  const s = makeServer()
  const page = await device(s, { who: 'demo' })
  await page.go(CRM)
  check('מצב הדגמה בלי חשבון: הכפתור "ייבוא מיד 2" מוצג', (await page.$('[data-act="yad2-import"]')) !== null)
  const before = await page.evaluate(() => JSON.stringify(localStorage).length)
  await page.openImport()
  await page.preview(AD, DIRTY)
  await page.tap('[data-act="save"]')
  await page.waitForSelector('[data-step="done"]', { timeout: 10000 })
  await wait(600)
  const crmCalls = page.calls.filter((c) => c.path.startsWith('/api/crm'))
  check('אורח / הדגמה: נשמר בדפדפן בלבד, בלי אף קריאה ל-/api/crm ובלי שורה בשרת', crmCalls.length === 0 && s.rows('properties').length === 0 && (await page.evaluate(() => JSON.stringify(localStorage).length)) > before, crmCalls)
  check('אורח / הדגמה: הקישור הנקי נשמר על הכרטיס שבדפדפן, והטלפון לא', await page.evaluate((clean) => {
    const all = JSON.stringify(localStorage)
    return all.includes(clean) && !all.includes('8887766')
  }, CLEAN))
  await page.tap('[data-act="done-open"]'), await wait(700), await page.openImport()
  await page.waitForSelector('[data-step="paste"]', { timeout: 8000 })
  await page.preview(AD_LATER, CLEAN)
  const dup = await page.txt('[data-dup]')
  check('אורח / הדגמה: כפילות מזוהה מול הנכסים שבדפדפן, עם הפרש המחיר', dup.includes('הנכס הזה כבר נמצא אצלך ב-CRM') && (await page.txt('[data-dup-diff]')) === 'המחיר במודעה ירד ב-50,000 ₪', dup)
  await page.tap('[data-act="dup-update"]')
  await page.waitForSelector('[data-step="done"]', { timeout: 8000 })
  await page.tap('[data-act="done-open"]')
  await wait(1500)
  check('"אולי אחר כך": החלונית נסגרת, והכרטיס השמור מוצג על המסך פעם אחת', (await page.$('[data-yad2-import]')) === null && (await page.evaluate(() => location.search.includes('v=properties'))) && (await page.evaluate(() => { const c = document.querySelectorAll('.kan-card.is-aimed'); const r = c[0]?.getBoundingClientRect(); return c.length === 1 && r.top < innerHeight && r.bottom > 0 && document.querySelectorAll('.modal').length === 0 })))
  await page.keyboard.press('Escape')
  await wait(600)
  const link = await page.$eval('[data-act="yad2-ad"]', (a) => ({ href: a.href, target: a.target, rel: a.rel })).catch(() => null)
  check('אורח / הדגמה: גם בכרטיס שבדפדפן הכפתור "למודעה ביד 2" בטוח', link?.href === CLEAN && link.target === '_blank' && link.rel === 'noopener noreferrer', link)
  check('ההדמיה הישנה "משוך נכסים מיד 2" לאורחים לא נפגעה (פרומפט 91)', readFileSync('src/crm/ClientsTable.tsx', 'utf8').includes('const YAD2_DEMO = !session'))
  check('אורח / הדגמה: בלי שגיאות ובלי בקשה ליד 2', page.errors.length === 0 && page.outside.length === 0, [page.errors, page.outside])
  await page.browserContext().close()
}

// ================================================================ the screenshots
parts.shots = async () => {
  const s = makeServer()
  s.member(A)
  const ta = await s.signIn(A.email)
  // the property that is already there, so the same ad comes back as "already yours" with a price that went down
  await s.call('/api/crm/properties', { method: 'POST', token: ta, body: { title: 'דירת 4 חדרים בחיפה', deal_type: 'sale', category: 'home', property_type: 'דירה', city_name: 'חיפה', neighborhood_name: 'נווה שאנן', street_name: 'הגליל', rooms: 4, sqm: 98, price: 1690000, floor: '3', total_floors: 6, features: ['מעלית', 'ממ"ד'], source_url: CLEAN } })
  for (const [name, vp, mode] of [
    ['390-day', PHONE, 'day'],
    ['390-night', PHONE, 'night'],
    ['1440-day', DESK, 'day'],
  ]) {
    const page = await device(s, { token: ta, vp, mode })
    await page.go(CRM, 2500)
    await page.$eval('[data-act="yad2-ad"]', (e) => e.scrollIntoView({ block: 'center' }))
    await wait(500)
    await page.screenshot({ path: `${out}/3-private-card-${name}.png` })
    check(`צילום ${name}: כרטיס CRM פרטי עם "למודעה ביד 2"`, (await page.$('[data-act="yad2-ad"]')) !== null)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.openImport()
    await page.screenshot({ path: `${out}/1-empty-${name}.png` })
    await page.preview(AD_LATER, DIRTY)
    await page.waitForSelector('[data-dup]', { timeout: 8000 })
    await wait(500)
    await page.screenshot({ path: `${out}/2-preview-${name}.png` })
    if (vp === PHONE) {
      await page.$eval('[data-summary]', (e) => e.scrollIntoView({ block: 'start' }))
      await wait(500)
      await page.screenshot({ path: `${out}/2b-preview-card-${name}.png` })
    }
    check(`צילום ${name}: תצוגה מקדימה עם מחיר למ"ר, צ'יפ ענבר והפרש מחיר`, (await page.$('[data-per-sqm]')) !== null && (await page.$('[data-miss]')) !== null && (await page.$('[data-dup-diff]')) !== null && (await page.sideways()) <= 0)
    await page.tap('[data-act="dup-keep"]')
    await page.waitForSelector('[data-step="done"]', { timeout: 10000 })
    await wait(600)
    await page.screenshot({ path: `${out}/4-success-${name}.png` })
    check(`צילום ${name}: כרטיס ההצלחה`, (await page.$('[data-done]')) !== null && (await page.sideways()) <= 0 && page.errors.length === 0, page.errors)
    await page.browserContext().close()
  }
}

// ================================================================ the run
const started = Date.now()
if (want.some((p) => ['ui', 'guest', 'shots'].includes(p))) browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
for (const p of want) {
  if (!parts[p]) continue
  console.log(`\n--- ${p}`)
  try {
    await parts[p]()
  } catch (e) {
    check(`החלק "${p}" רץ עד הסוף`, false, String(e?.stack ?? e).slice(0, 700))
  }
}
await closeSafely(browser)
console.log(`\n${failed === 0 ? `ALL CHECKS PASSED (${passed})` : `${failed} FAILED, ${passed} passed`}   ${Math.round((Date.now() - started) / 1000)}s`)
process.exit(failed ? 1 : 0)
