// פרומפט 90: "שיתוף לקונה". מתווך בקהילה שולח פוסט נכס לקונה שלו, בשם שלו. הבדיקה מכסה את השרת (יצירת קישור רק עם
// חיבור, אותו קישור לאותו מתווך ופוסט, סירוב לפוסט שאינו נכס, קישור שפג או פוסט שנמחק), אי-זליגה (בתשובת השרת, בדף
// התצוגה המקדימה של וואטסאפ ובעמוד הקונה אין שום פרט של המתווך המפרסם, של בעל הנכס, של עמלה או של מספר בניין ודירה),
// את עמוד הקונה /p/s/:token במצב הטיזר, ואת החלון "שיתוף לקונה" בפיד (טלפון 390 יום ולילה, מחשב 1440, מצב הדגמה).
// השרת כאן הוא הקוד האמיתי של server/src מעל מסד זמני בזיכרון (לא D1 החי ולא השרת החי).
// הרצה: node --no-warnings scripts/prompt90-check.mjs [תיקיית צילומים]     PART=server,leak,page,modal,demo,shots
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'
import { registerHooks } from 'node:module'

// the Worker's mail file asks for Cloudflare's own sockets; in test mode no mail leaves, so an empty stand-in is enough
registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')
const { community } = await import('../server/src/community.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-90'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'server,leak,page,modal,demo,shots').split(',')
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
const GONE = 'הנכס הזה כבר לא זמין או שהקישור פג תוקף'
const WA_BOT = 'WhatsApp/2.23.20.0 A'
const IMG = '/NADLANIL-DEMO/green/img/'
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
  const s = { db, env, log: [], rows: (t) => db.prepare(`SELECT * FROM ${t}`).all() }
  /** one call to the Worker itself, the way a browser on the local site makes it */
  s.call = async (path, { method = 'GET', body, token, agent, origin = 'http://localhost:5240' } = {}) => {
    const headers = { ...(origin ? { origin } : {}), ...(agent ? { 'user-agent': agent } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }
    const res = await worker.fetch(new Request('http://localhost:8787' + path, { method, headers, redirect: 'manual', ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }), env)
    const text = await res.text()
    let data = null
    try {
      data = JSON.parse(text)
    } catch {
      /* not JSON */
    }
    return { status: res.status, data, text, headers: res.headers }
  }
  s.signIn = async (email) => {
    await s.call('/api/test/rate', { method: 'DELETE' })
    await s.call('/api/login', { method: 'POST', body: { email } })
    const code = s.rows('outbox').filter((m) => m.to_email === email).at(-1)?.subject.match(/^(\d{6})/)?.[1]
    return (await s.call('/api/session', { method: 'POST', body: { email, code } })).data?.token
  }
  s.member = (m) => {
    db.prepare('INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(m.id, m.name, m.phone, m.email, m.license, 'solo', '', JSON.stringify(m.cities), '', m.status ?? 'approved', Date.now(), m.license_status ?? '')
    if (m.display) db.prepare('INSERT INTO member_profiles (member_id, display_name, tagline, cities_json, updated_at) VALUES (?,?,?,?,?)').run(m.id, m.display, '', '[]', Date.now())
  }
  let n = 0
  s.post = (p) => {
    const id = p.id ?? `90a${String(++n).padStart(13, '0')}`
    const now = Date.now() - n * 1000
    db.prepare('INSERT INTO community_posts (id, member_id, property_id, topic, title, body, city, neighborhood, street, price, rooms, sqm, property_type, commission_pct, full_coop, tags_json, show_price, show_image, image_url, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
      id, p.by, p.property_id ?? null, p.topic ?? 'coop', p.title ?? '', p.body ?? '', p.city ?? 'חיפה', p.neighborhood ?? '', p.street ?? '', p.price ?? null, p.rooms ?? null, p.sqm ?? null, p.type ?? '', p.pct ?? null, 0, JSON.stringify(p.tags ?? ['~is=property']), p.show_price ?? 1, p.show_image ?? 1, p.image ?? '', now, now,
    )
    return id
  }
  return s
}

// the people of the check. Everything of the PUBLISHER and of the OWNER is a secret a buyer must never get
const PUB = { id: '90b0000000000001', name: 'דנה מפרסמת-סודית', phone: '052-7770011', email: 'publisher-secret@example.com', license: '9988776', cities: ['חיפה'] }
const SENDER = { id: '90b0000000000002', name: 'רון השולח', phone: '050-555-0142', email: 'sender@example.com', license: '4455667', cities: ['חיפה'] }
const NOPHONE = { id: '90b0000000000003', name: 'גיל בלי-טלפון', phone: '12345', email: 'nophone@example.com', license: '1122334', cities: ['חיפה'] }
const SECRETS = ['דנה', 'מפרסמת', '7770011', 'publisher-secret', '9988776', 'יוסי', 'כהן', '1112233', '50/50', 'עמל', 'שת"פ', 'הערה', 'גמיש', 'sender@example.com', '4455667', 'הרצל 12', 'דירה 7', 'building', 'apartment', 'seller', 'commission', 'member_id', 'license', 'email']
const leaks = (text) => SECRETS.filter((x) => text.includes(x))
/** the post that carries every secret there is, in every free field a broker can write in */
function secretPost(s, more = {}) {
  s.db.prepare("INSERT OR IGNORE INTO properties (id, member_id, title, deal_type, city_name, street_name, building_no, apartment_no, show_building_no, price, photos_json, seller_name, seller_phone, seller_notes, created_at, updated_at) VALUES ('90prop01', ?, 'נכס', 'sale', 'חיפה', 'הרצל', '12', '7', 1, 1690000, ?, 'יוסי כהן', '054-1112233', 'הערה פנימית: גמיש במחיר', 1, 1)").run(PUB.id, JSON.stringify([`${IMG}il-bedroom.webp`, 'https://images.example.com/a.jpg', 'http://plain.example.com/b.jpg', 'data:image/png;base64,AAAA', 'blob:http://localhost/1', 'https://localhost/c.jpg']))
  return s.post({
    by: PUB.id,
    property_id: '90prop01',
    title: 'דירה מהממת 50/50 התקשרו 052-7770011',
    body: 'שת"פ 50/50 עמלה 2%. בעל הנכס יוסי כהן 054-1112233. הערה פנימית: גמיש.',
    city: 'חיפה',
    neighborhood: 'נווה שאנן & "הגבעה"',
    street: 'הרצל 12 דירה 7',
    price: 1690000,
    rooms: 4,
    sqm: 98,
    type: 'דירה',
    pct: 0.5,
    tags: ['~is=property', '~floor=3 מתוך 6', '~parking=1', '~elev=1', 'ממ"ד', 'מרפסת', '50/50', 'עמלה 2%', 'שת"פ מלא', 'יוסי 054-1112233'],
    image: `${IMG}il-haifa-carmel.webp`,
    ...more,
  })
}

// ================================================================ the server's own doors
const parts = {}
parts.server = async () => {
  const s = makeServer()
  for (const m of [PUB, SENDER, NOPHONE]) s.member(m)
  const post = secretPost(s)
  const plain = s.post({ by: PUB.id, topic: 'posts', title: 'שאלה', body: 'מישהו מכיר שמאי?', tags: ['~is=post'] })
  const search = s.post({ by: PUB.id, topic: 'seeking', title: 'מחפש לקונה', tags: ['~is=search'], rooms: 3, price: 2000000 })
  const old = s.post({ by: PUB.id, topic: 'coop', type: 'דירה', tags: [] })
  const path = (id) => `/api/community/posts/${id}/buyer-share`

  // the table: the migration alone makes the same table as the local schema
  const mig = new DatabaseSync(':memory:')
  mig.exec(readFileSync('server/migrations/0006_community_shares.sql', 'utf8'))
  const cols = (d) => d.prepare('PRAGMA table_info(community_property_shares)').all().map((c) => `${c.name}:${c.type}:${c.pk}`).join(',')
  check('מיגרציה 0006: יוצרת את הטבלה community_property_shares עם אותן עמודות כמו בסכמה המקומית', cols(mig) === cols(s.db) && cols(mig).startsWith('token:TEXT:1,post_id:TEXT:0,sharer_member_id:TEXT:0,created_at:INTEGER:0,expires_at:INTEGER:0,views:INTEGER:0'), cols(mig))
  check('מיגרציה 0006: תוספת בלבד, בלי DROP, ALTER או DELETE', !/\b(DROP|ALTER|DELETE|UPDATE)\b/i.test(readFileSync('server/migrations/0006_community_shares.sql', 'utf8').replace(/^--.*$/gm, '')))

  const none = await s.call(path(post), { method: 'POST' })
  check('יצירת קישור בלי חיבור: 401, ולא נוצרה שורה', none.status === 401 && s.rows('community_property_shares').length === 0, none)
  const fake = await s.call(path(post), { method: 'POST', token: 'not-a-real-token' })
  check('יצירת קישור עם טוקן חיבור מזויף: 401', fake.status === 401, fake.status)
  const far = await s.call(path(post), { method: 'POST', token: 'x', origin: 'https://evil.example.com' })
  check('יצירת קישור מאתר אחר: נדחית (403)', far.status === 403, far.status)

  const token = await s.signIn(SENDER.email)
  check('חיבור של המתווך השולח הצליח', typeof token === 'string' && token.length > 10)
  const a = await s.call(path(post), { method: 'POST', token })
  check('יצירת קישור עם חיבור: 200 עם token, buyerUrl ו-ogUrl', a.status === 200 && /^[A-Za-z0-9_-]{22,}$/.test(a.data?.token ?? '') && a.data.buyerUrl === `${s.env.SITE_URL}/p/s/${a.data.token}` && a.data.ogUrl === `http://localhost:8787/s/${a.data.token}`, a.data)
  const row = s.rows('community_property_shares')[0]
  const days = (row.expires_at - row.created_at) / 86400000
  check('השורה שומרת את הפוסט, את המתווך השולח ותוקף של 30 יום', row.post_id === post && row.sharer_member_id === SENDER.id && days === 30 && row.views === 0, row)
  check('הטוקן אקראי באורך 16 בתים ומעלה (24 תווים של base64url)', row.token.length >= 22 && row.token === a.data.token)
  const b = await s.call(path(post), { method: 'POST', token })
  check('אותו מתווך ואותו פוסט שוב: אותו טוקן, בלי שורה כפולה', b.status === 200 && b.data.token === a.data.token && s.rows('community_property_shares').length === 1, b.data?.token)
  const token2 = await s.signIn(NOPHONE.email)
  const c = await s.call(path(post), { method: 'POST', token: token2 })
  check('מתווך אחר על אותו פוסט: טוקן משלו', c.status === 200 && c.data.token !== a.data.token && s.rows('community_property_shares').length === 2)

  check('פוסט כללי (לא נכס): 400', (await s.call(path(plain), { method: 'POST', token })).status === 400)
  check('פוסט "מחפש לקונה" (לא נכס): 400', (await s.call(path(search), { method: 'POST', token })).status === 400)
  check('פוסט נכס ישן בלי סימון (בנושא הנכסים): 200', (await s.call(path(old), { method: 'POST', token })).status === 200)
  check('פוסט שלא קיים: 404', (await s.call(path('90affffffffffff0'), { method: 'POST', token })).status === 404)
  check('מזהה פוסט לא תקין: 404', (await s.call(path('x%27%20OR%201=1'), { method: 'POST', token })).status === 404)
  check('GET על כתובת היצירה: לא יוצר כלום (404)', (await s.call(path(post), { token })).status === 404)

  // the limit of new links in an hour: a link that exists is still given, a new one is not made
  const before = s.rows('community_property_shares').length
  s.db.prepare("INSERT INTO rate (key, n, reset_at) VALUES (?, 40, ?) ON CONFLICT(key) DO UPDATE SET n = 40, reset_at = excluded.reset_at").run(`c-share:${SENDER.id}`, Date.now() + 3600000)
  const fresh = s.post({ by: PUB.id, type: 'דירה' })
  const limited = await s.call(path(fresh), { method: 'POST', token })
  const again = await s.call(path(post), { method: 'POST', token })
  check('מגבלת קצב: קישור חדש מעבר למכסה נדחה (429) בלי שורה, וקישור קיים עדיין מוחזר', limited.status === 429 && again.status === 200 && again.data.token === a.data.token && s.rows('community_property_shares').length === before, { limited: limited.status, again: again.status })
  s.db.prepare('DELETE FROM rate').run()

  // the buyer's side
  const pub = (t) => s.call(`/api/public/buyer-share/${t}`, { origin: '' })
  const g = await pub(a.data.token)
  check('קריאת הקישור בלי חיבור: 200 עם הנכס והמתווך השולח', g.status === 200 && g.data?.property?.city === 'חיפה' && g.data?.sharer?.name === SENDER.name, g.data)
  check('כל קריאה של עמוד הקונה מעלה את views ב-1', (await pub(a.data.token)).status === 200 && s.rows('community_property_shares').find((r) => r.token === a.data.token).views === 2)
  check('הטלפון של השולח מנורמל ל-972', g.data.sharer.phone === '972505550142', g.data.sharer)
  check('מתווך שולח בלי טלפון תקין: phone ריק', (await pub(c.data.token)).data.sharer.phone === '')
  check('על המתווך השולח חוזרים רק name ו-phone', Object.keys(g.data.sharer).sort().join() === 'name,phone', Object.keys(g.data.sharer))
  check('טוקן שלא קיים: 404 נקי', await pub('AAAAAAAAAAAAAAAAAAAAAAAA').then((r) => r.status === 404 && !r.data.property && r.data.error.includes(GONE)))
  check('טוקן לא תקין: 404 נקי', await pub('..%2F..%2Fapi%2Fme').then((r) => r.status === 404 && !r.data?.property))

  // the small page of the preview
  const og = await s.call(`/s/${a.data.token}`, { agent: WA_BOT, origin: '' })
  const meta = (name) => og.text.match(new RegExp(`<meta property="og:${name}" content="([^"]*)"`))?.[1] ?? null
  check('GET /s/:token לוואטסאפ: 200 עם HTML', og.status === 200 && (og.headers.get('content-type') ?? '').startsWith('text/html'), og.status)
  check('og:title מתאר את הנכס', meta('title')?.includes('דירה 4 חדרים בחיפה'), meta('title'))
  check('og:description עם הגודל, המחיר ושם השולח', ['4 חדרים', '98 מ&#34;ר', 'קומה 3 מתוך 6', '1,690,000', SENDER.name].every((x) => meta('description')?.includes(x)), meta('description'))
  check('og:image היא תמונה ציבורית בכתובת מלאה', meta('image') === `http://localhost:5240${IMG}il-haifa-carmel.webp`, meta('image'))
  check('og:url היא כתובת הקישור עצמו', meta('url') === `http://localhost:8787/s/${a.data.token}`, meta('url'))
  check('הדף מעביר אל עמוד הקונה באתר', og.text.includes(`<meta http-equiv="refresh" content="0;url=${s.env.SITE_URL}/p/s/${a.data.token}">`))
  check('הדף לא לאינדוקס, לא נשמר במטמון ובלי קוד שרץ', og.headers.get('x-robots-tag') === 'noindex' && og.headers.get('cache-control') === 'no-store' && !/<script/i.test(og.text) && (og.headers.get('content-security-policy') ?? '').includes("default-src 'none'"))
  check('קריאת הדף של וואטסאפ לא מעלה את views', s.rows('community_property_shares').find((r) => r.token === a.data.token).views === 2)
  const human = await s.call(`/s/${a.data.token}`, { agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', origin: '' })
  check('אדם שפותח את הקישור: מועבר ישר (302) אל /p/s/:token באתר', human.status === 302 && human.headers.get('location') === `${s.env.SITE_URL}/p/s/${a.data.token}`, { s: human.status, l: human.headers.get('location') })

  // a link whose time is up
  s.db.prepare('UPDATE community_property_shares SET expires_at = ? WHERE token = ?').run(Date.now() - 1000, a.data.token)
  const exp = await pub(a.data.token)
  check('קישור שפג תוקפו: 410 נקי בלי פרטי הנכס', exp.status === 410 && !exp.data.property && !exp.data.sharer && exp.data.error.includes(GONE), exp)
  const expOg = await s.call(`/s/${a.data.token}`, { agent: WA_BOT, origin: '' })
  check('קישור שפג: גם דף התצוגה המקדימה 410 בלי פרטי הנכס', expOg.status === 410 && !expOg.text.includes('חיפה') && !expOg.text.includes('1,690,000') && !/og:image/.test(expOg.text), expOg.status)
  const renew = await s.call(path(post), { method: 'POST', token })
  check('אחרי שפג התוקף: בקשה חדשה יוצרת טוקן חדש', renew.status === 200 && renew.data.token !== a.data.token)

  // a post that was taken down, a publisher or a sender who is no longer approved
  s.db.prepare('UPDATE community_posts SET deleted_at = ? WHERE id = ?').run(Date.now(), post)
  const del = await pub(renew.data.token)
  check('פוסט שנמחק: 410 נקי בלי פרטי הנכס', del.status === 410 && !del.data.property && del.text.length < 200, del)
  check('פוסט שנמחק: אי אפשר ליצור לו קישור (404)', (await s.call(path(post), { method: 'POST', token })).status === 404)
  s.db.prepare('UPDATE community_posts SET deleted_at = NULL WHERE id = ?').run(post)
  s.db.prepare("UPDATE members SET status = 'rejected' WHERE id = ?").run(SENDER.id)
  check('מתווך שולח שכבר לא מאושר: הקישור שלו 410', (await pub(renew.data.token)).status === 410)
  s.db.prepare("UPDATE members SET status = 'approved' WHERE id = ?").run(SENDER.id)
  s.db.prepare("UPDATE members SET status = 'rejected' WHERE id = ?").run(PUB.id)
  check('מתווך מפרסם שכבר לא מאושר: הקישור 410', (await pub(renew.data.token)).status === 410)
  check('טבלת leads של המשרד לא נגעה: ריקה', s.rows('leads').length === 0)
}

// ================================================================ nothing leaks
parts.leak = async () => {
  const s = makeServer()
  for (const m of [PUB, { ...SENDER, display: 'רון <script>alert(1)</script> "השולח" & בניו' }]) s.member(m)
  const post = secretPost(s)
  const token = await s.signIn(SENDER.email)
  const made = await s.call(`/api/community/posts/${post}/buyer-share`, { method: 'POST', token })
  const got = await s.call(`/api/public/buyer-share/${made.data.token}`, { origin: '' })
  const og = await s.call(`/s/${made.data.token}`, { agent: WA_BOT, origin: '' })
  const p = got.data.property

  for (const [name, text] of [['תשובת יצירת הקישור', made.text], ['GET /api/public/buyer-share', got.text], ['דף התצוגה המקדימה /s/:token', og.text]])
    check(`${name}: אין שם, טלפון, מייל או רישיון של המפרסם, פרטי מוכר, הערות, עמלה, "50/50", או מספר בניין ודירה`, leaks(text).length === 0, leaks(text))
  check('הרחוב יוצא בלי מספר בניין ובלי מספר דירה', p.street === 'הרצל', p.street)
  check('התוספות: רק סימונים נקיים (בלי "50/50", עמלה, שת"פ או טלפון)', p.extras.join() === 'ממ"ד,מרפסת', p.extras)
  check('רשימת השדות של הנכס סגורה', Object.keys(p).sort().join() === 'city,deal,elevator,extras,floor,group,neighborhood,parking,photos,price,renewal,rooms,sqm,street,type', Object.keys(p))
  check('אין title ואין body של הפוסט בשום תשובה', !('title' in p) && !('body' in p) && !got.text.includes('מהממת') && !og.text.includes('מהממת'))
  check('התמונות: רק https או נתיב של האתר, בלי http, data:, blob: או מכונה מקומית', p.photos.length === 3 && p.photos.every((x) => /^(https:\/\/images\.example\.com\/|http:\/\/localhost:5240\/NADLANIL-DEMO\/green\/img\/)/.test(x)) && !/data:|blob:|plain\.example|https:\/\/localhost/.test(got.text), p.photos)

  // escaping, in the page of the preview
  check('XSS: שם השולח עם תגית script יוצא מוברח, בלי תגית חיה', !/<script/i.test(og.text) && og.text.includes('&#60;script&#62;alert(1)&#60;/script&#62;'), og.text.match(/og:description[^>]*/)?.[0])
  check('XSS: מירכאות ו-& בשם השכונה מוברחים בתוך המאפיין', og.text.includes('נווה שאנן &#38; &#34;הגבעה&#34;') && !/content="[^"]*"[^ >/]/.test(og.text.replace(/\n/g, ' ').replace(/content="[^"]*"/g, 'content=""')), og.text.match(/og:title[^>]*/)?.[0])
  const tags = [...og.text.matchAll(/<(\w+)/g)].map((m) => m[1].toLowerCase())
  check('בדף אין שום תגית מלבד html, head, meta, title, body, p, a', tags.every((t) => ['html', 'head', 'meta', 'title', 'body', 'p', 'a'].includes(t)), [...new Set(tags)])

  // what its writer hides stays hidden
  const hidden = secretPost(s, { show_price: 0, show_image: 0 })
  const h = await s.call(`/api/community/posts/${hidden}/buyer-share`, { method: 'POST', token })
  const hp = (await s.call(`/api/public/buyer-share/${h.data.token}`, { origin: '' })).data.property
  const hog = await s.call(`/s/${h.data.token}`, { agent: WA_BOT, origin: '' })
  check('מחיר שהמפרסם לא מציג: לא יוצא לקונה ולא לתצוגה המקדימה', hp.price === null && !hog.text.includes('1,690,000') && !hog.text.includes('מחיר'), hp.price)
  check('תמונה שהמפרסם לא מציג: בלי תמונות ובלי og:image', hp.photos.length === 0 && !/og:image/.test(hog.text), hp.photos)

  // a link cannot be made up: the name and the phone never come from the address
  const forged = await s.call(`/api/public/buyer-share/${made.data.token}?name=${encodeURIComponent('מתחזה')}&phone=0501234567`, { origin: '' })
  check('פרמטרים חופשיים בכתובת (name, phone) לא משנים את מה שמוצג', forged.status === 200 && forged.data.sharer.phone === '972505550142' && !forged.text.includes('מתחזה') && !forged.text.includes('501234567'), forged.data?.sharer)
  const forgedOg = await s.call(`/s/${made.data.token}?name=${encodeURIComponent('מתחזה')}&phone=0501234567`, { agent: WA_BOT, origin: '' })
  check('גם בדף התצוגה המקדימה פרמטרים חופשיים לא מופיעים', !forgedOg.text.includes('מתחזה') && !forgedOg.text.includes('501234567'))
}

// ================================================================ the browser
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' }
const asMember = (m) => ({ id: m.id, name: m.name, phone: m.phone, email: m.email, license: m.license, work: 'solo', office_name: '', cities: m.cities, areas: '', status: 'approved', license_status: '', registry_name: '' })
/** a browser of its own; with `who`, a signed-in broker whose calls reach the server's real code */
async function device(server, people, { who = '', vp = PHONE, mode = 'day', demo = false, share = 'stub' } = {}) {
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
    server.log.push({ who, method, path, auth: !!req.headers().authorization })
    const m = people[(req.headers().authorization ?? '').replace('Bearer ', '')]
    let res
    if (path === '/api/me') res = m ? Response.json({ member: asMember(m), staff: null }) : Response.json({ error: 'צריך להתחבר.' }, { status: 401 })
    else if (path.startsWith('/api/community/') && m) res = await community(server.env, new Request('http://localhost:8787' + path + url.search, { method, ...(body ? { body } : {}) }), path, { member: server.db.prepare('SELECT * FROM members WHERE id = ?').get(m.id), staff: null }, { allowed: async () => true })
    else if (path.startsWith('/api/community/') || path.startsWith('/api/crm/')) res = Response.json({ error: 'צריך להתחבר.' }, { status: 401 })
    else res = await worker.fetch(new Request('http://localhost:8787' + path + url.search, { method, headers: { origin: 'http://localhost:5240', 'content-type': 'application/json' }, ...(body ? { body } : {}) }), server.env)
    server.log.at(-1).status = res.status
    return req.respond({ status: res.status, headers: CORS, contentType: 'application/json', body: await res.text() }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.demo) localStorage.setItem('nadlanup-demo-v1', '1')
    else if (o.who) localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: o.who, member: o.member, staff: null }))
    if (o.demo || o.who) localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
    // the phone's own sharing window: the check only notes what the site hands to it
    if (o.share === 'stub') {
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: (d) => !d?.files || d.files.every((f) => f instanceof File) })
      Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => void (window.__shared = { text: d.text ?? '', files: (d.files ?? []).map((f) => ({ name: f.name, type: f.type, size: f.size })) }) })
    } else if (o.share === 'none') {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })
    }
  }, { demo, who, member: people[who] ? asMember(people[who]) : null, mode, share })
  page.go = async (path, ms = 1100) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
    await wait(ms)
  }
  page.tap = async (sel, ms = 350) => {
    await page.waitForSelector(sel, { timeout: 8000 })
    await page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
    await wait(ms)
  }
  page.words = (sel = '#root') => page.$eval(sel, (e) => e.innerText).catch(() => '')
  page.sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  return page
}

/** what the buyer's page shows now */
const pageState = (page) =>
  page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const all = (s) => [...document.querySelectorAll(s)]
    const shown = (el) => !!el && el.getClientRects().length > 0
    const credit = q('[data-credit="page"]')
    return {
      path: location.pathname,
      state: q('[data-page="buyer-share"]')?.dataset.state ?? '',
      title: q('[data-share-title]')?.textContent ?? '',
      price: q('[data-share-price]')?.textContent ?? '',
      from: q('[data-sharer]')?.innerText ?? '',
      wa: q('[data-act="wa-sharer"]')?.href ?? '',
      tel: q('[data-act="call-sharer"]')?.getAttribute('href') ?? '',
      contactH: all('[data-contact] a').map((a) => Math.round(a.getBoundingClientRect().height)),
      links: all('a[href]').map((a) => a.getAttribute('href')),
      fab: shown(q('[data-ifab]')),
      photo: q('[data-share-photo]') ? { ok: q('[data-share-photo]').naturalWidth > 0 } : null,
      broken: all('img').filter((i) => shown(i) && i.complete && i.naturalWidth === 0).length,
      thumbs: all('.pubp-thumbs button').length,
      noPhotos: shown(q('[data-no-photos]')),
      facts: Object.fromEntries(all('[data-fact]').map((f) => [f.dataset.fact, f.querySelector('dd').textContent])),
      extras: all('.pubp-extras li').map((l) => l.textContent.trim()),
      credit: credit ? getComputedStyle(credit).position : '',
      empty: q('[data-empty]')?.dataset.empty ?? '',
      text: document.body.innerText,
      // the page itself as it was built, without the site's own head and code
      html: document.querySelector('[data-page="buyer-share"]')?.outerHTML ?? '',
      doc: document.title,
      robots: q('meta[name="robots"]')?.content ?? '',
    }
  })

parts.page = async () => {
  const s = makeServer()
  for (const m of [PUB, SENDER, NOPHONE]) s.member(m)
  const mk = async (post, by) => (await community(s.env, new Request(`http://localhost:8787/api/community/posts/${post}/buyer-share`, { method: 'POST' }), `/api/community/posts/${post}/buyer-share`, { member: s.db.prepare('SELECT * FROM members WHERE id = ?').get(by), staff: null }, { allowed: async () => true })).json()
  const full = await mk(secretPost(s), SENDER.id)
  const bare = await mk(s.post({ by: PUB.id, type: 'דירת גן', city: 'חיפה', neighborhood: 'אחוזה', rooms: 5, price: 2400000, tags: ['~is=property', '~deal=rent'] }), SENDER.id)
  const broke = await mk(s.post({ by: PUB.id, type: 'דירה', city: 'חיפה', rooms: 3, image: `${IMG}no-such-picture-90.webp` }), SENDER.id)
  const quiet = await mk(s.post({ by: PUB.id, type: 'דירה', city: 'חיפה', rooms: 3, price: 1500000 }), NOPHONE.id)
  const empty = await mk(s.post({ by: PUB.id, city: '', type: '' }), SENDER.id)

  const src = readFileSync('src/config/launchMode.ts', 'utf8')
  check('מצב הטיזר פעיל בבדיקה, ו-/p/s/:token רשום בנתיבים הפתוחים', /NADLANUP_TEASER_MODE = true/.test(src) && src.includes('/p/s/:token'))

  const page = await device(s, {}, { vp: PHONE })
  await page.go(`/p/s/${full.token}`, 1500)
  let st = await pageState(page)
  check('עמוד הקונה במצב טיזר: נשאר ב-/p/s/:token ולא מופנה ל-/', st.path.endsWith(`/p/s/${full.token}`) && st.state === 'ready', st.path)
  check('הכותרת והמחיר מהשדות המובנים', st.title === 'דירה 4 חדרים בחיפה, נווה שאנן & "הגבעה"' && st.price.includes('1,690,000'), { t: st.title, p: st.price })
  check('"נשלח אליך על ידי" עם שם המתווך השולח', st.from.includes('נשלח אליך על ידי:') && st.from.includes(SENDER.name), st.from)
  check('"הודעה בוואטסאפ" אל הטלפון של השולח, מנורמל ל-972', st.wa.startsWith('https://wa.me/972505550142?text=') && decodeURIComponent(st.wa.split('text=')[1]).includes(`היי ${SENDER.name}`), st.wa)
  check('"חיוג" אל הטלפון של השולח', st.tel === 'tel:+972505550142', st.tel)
  check('כפתורי הקשר בגובה 44px ומעלה', st.contactH.length === 2 && st.contactH.every((h) => h >= 44), st.contactH)
  check('בעמוד אין קישור פנימי של הקהילה או הניהול: רק וואטסאפ וחיוג', st.links.length === 2 && st.links.every((h) => /^(https:\/\/wa\.me\/|tel:)/.test(h)), st.links)
  check('בלי הכפתור הצף "הזמנת קולגה"', !st.fab && !st.text.includes('הזמנת קולגה'))
  check('בלי "0% עמלה למשרד"', !st.text.includes('עמלה'))
  check('גלריה: התמונה הראשית נטענה, עם תמונות קטנות, ובלי תמונה שבורה', st.photo?.ok && st.broken === 0, { p: st.photo, b: st.broken, t: st.thumbs })
  check('הפרטים הציבוריים: מיקום בלי מספר בית, גודל, קומה, חניה, מעלית', st.facts.place?.includes('הרצל') && !/\d/.test(st.facts.place) && st.facts.size === '4 חדרים · 98 מ"ר' && st.facts.floor === '3 מתוך 6' && st.facts.parking === 'חניה אחת' && st.facts.elevator === 'יש', st.facts)
  check('התוספות: ממ"ד ומרפסת בלבד', st.extras.join() === 'ממ"ד,מרפסת', st.extras)
  check('בעמוד אין שום פרט של המפרסם, של בעל הנכס, של עמלה או של מספר בניין ודירה', leaks(st.text).length === 0 && leaks(st.html).length === 0, { text: leaks(st.text), html: leaks(st.html) })
  check('קרדיט ISRU-E בתחתית הדף, לא צף', st.credit !== '' && st.credit !== 'fixed' && st.credit !== 'sticky', st.credit)
  check('העמוד לא לאינדוקס, והכותרת בלשונית היא הנכס', st.robots.includes('noindex') && st.doc.includes('דירה 4 חדרים בחיפה'), st.doc)
  check('טלפון 390: בלי גלילה אופקית ובלי שגיאות', (await page.sideways()) <= 0 && page.errors.length === 0, { w: await page.sideways(), e: page.errors })
  check('השרת לא קיבל חיבור מעמוד הקונה', s.log.filter((l) => l.path.includes('buyer-share')).every((l) => !l.auth), s.log.slice(-3))

  // free parameters of the address change nothing
  await page.go(`/p/s/${full.token}?name=${encodeURIComponent('מתחזה')}&phone=0501234567`, 1200)
  st = await pageState(page)
  check('קישור עם ?name= ו-?phone=: עדיין השולח האמיתי, בלי השם והטלפון שבכתובת', st.from.includes(SENDER.name) && !st.text.includes('מתחזה') && st.tel === 'tel:+972505550142' && !st.wa.includes('501234567'), st.from)

  await page.go(`/p/s/${bare.token}`, 1200)
  st = await pageState(page)
  check('נכס בלי תמונות: מצב נקי במקום הגלריה, בלי תמונה שבורה', st.noPhotos && st.photo === null && st.broken === 0 && st.thumbs === 0, st)
  check('נכס להשכרה: המחיר לחודש, והכותרת בלי שדות ריקים', st.price.includes('2,400,000') && st.price.includes('לחודש') && st.title === 'דירת גן 5 חדרים בחיפה, אחוזה' && !/null|undefined|NaN/.test(st.text), { p: st.price, t: st.title })
  check('שדות ריקים לא מוצגים (אין קומה, חניה או מעלית)', !('floor' in st.facts) && !('parking' in st.facts) && !('elevator' in st.facts) && st.facts.size === '5 חדרים', st.facts)

  await page.go(`/p/s/${broke.token}`, 1800)
  st = await pageState(page)
  check('תמונה שלא נטענת: עוברים למצב הנקי, לעולם לא תמונה שבורה', st.noPhotos && st.broken === 0, { n: st.noPhotos, b: st.broken })

  await page.go(`/p/s/${quiet.token}`, 1200)
  st = await pageState(page)
  check('מתווך שולח בלי טלפון: בלי כפתורי וואטסאפ וחיוג, עם שורת הסבר', st.wa === '' && st.tel === '' && st.links.length === 0 && st.text.includes(`עונים אל ${NOPHONE.name}`), st.links)

  await page.go(`/p/s/${empty.token}`, 1200)
  st = await pageState(page)
  check('נכס כמעט בלי פרטים: הכותרת "נכס", בלי null, undefined או "0 חדרים"', st.title === 'נכס' && !/null|undefined|NaN|0 חדרים/.test(st.text) && st.price === '', st.title)

  s.db.prepare('UPDATE community_property_shares SET expires_at = 1 WHERE token = ?').run(quiet.token)
  for (const [name, t] of [['קישור שפג תוקפו', quiet.token], ['טוקן שלא קיים', 'BBBBBBBBBBBBBBBBBBBBBBBB'], ['טוקן לא תקין', 'x']]) {
    await page.go(`/p/s/${t}`, 1200)
    st = await pageState(page)
    check(`${name}: עמוד נקי "${GONE}", בלי פרטים ובלי קישורים`, st.empty === 'gone' && st.text.includes(GONE) && !st.text.includes('חיפה') && !st.text.includes(NOPHONE.name) && st.links.length === 0 && !st.fab, st.text.slice(0, 200))
  }
  await page.close()

  for (const [mode, vp, name] of [['night', PHONE, 'טלפון 390 לילה'], ['day', DESK, 'מחשב 1440 יום'], ['night', DESK, 'מחשב 1440 לילה']]) {
    const p2 = await device(s, {}, { vp, mode })
    await p2.go(`/p/s/${full.token}`, 1500)
    const x = await pageState(p2)
    const cols = await p2.evaluate(() => {
      const [a, b] = [document.querySelector('.bsp-media').getBoundingClientRect(), document.querySelector('.bsp-info').getBoundingClientRect()]
      return { side: Math.abs(a.top - b.top) < 40 && a.right <= b.left + 1 ? 'rtl-two' : Math.abs(a.top - b.top) < 40 ? 'two' : 'one', night: document.documentElement.dataset.mode }
    })
    check(`${name}: העמוד מלא, בלי גלילה אופקית, בלי שגיאות`, x.state === 'ready' && x.photo?.ok && (await p2.sideways()) <= 0 && p2.errors.length === 0 && cols.night === mode, { w: await p2.sideways(), e: p2.errors, cols })
    if (vp === DESK) check(`${name}: שתי עמודות, התמונות לצד הפרטים`, cols.side !== 'one', cols)
    await p2.close()
  }
}

// ---------------------------------------------------------------- the window on a post
const FEED = '/app/community'
const CARD = (id) => `#ci-${id}`
const openShare = async (page, id) => {
  await page.waitForSelector(`${CARD(id)} [data-act="buyer-share"]`, { timeout: 20000 })
  await page.tap(`${CARD(id)} [data-act="buyer-share"]`, 500)
  await page.waitForSelector('[data-buyer-share][data-state="ready"] [data-share-text]', { timeout: 10000 })
  await wait(700)
}
const shareState = (page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-buyer-share]')
    const modal = box?.closest('.modal')?.getBoundingClientRect()
    const q = (s) => box?.querySelector(s)
    return {
      text: q('[data-share-text]')?.value ?? '',
      wa: q('[data-act="share-wa"]')?.href ?? '',
      waTarget: q('[data-act="share-wa"]')?.target ?? '',
      buttons: [...(box?.querySelectorAll('.bshare-acts .btn') ?? [])].map((b) => ({ t: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height) })),
      files: Number(q('[data-act="share-photos"]')?.dataset.shareFiles ?? -1),
      hint: q('.bshare-hint')?.textContent.trim() ?? '',
      foot: q('.bshare-foot')?.textContent.trim() ?? '',
      demo: q('[data-note="demo"]')?.textContent.trim() ?? '',
      noPhotos: q('[data-note="no-photos"]')?.textContent.trim() ?? '',
      said: q('[data-share-said]')?.textContent.trim() ?? '',
      copied: q('[data-act="share-copy"]')?.hasAttribute('data-copied') ?? false,
      inside: modal ? modal.left >= -1 && modal.right <= innerWidth + 1 : false,
      font: q('[data-share-text]') ? parseFloat(getComputedStyle(q('[data-share-text]')).fontSize) : 0,
      title: box?.closest('.modal')?.querySelector('h2')?.textContent ?? '',
      dir: box ? getComputedStyle(box).direction : '',
    }
  })
const typeIn = (page, v) =>
  page.$eval('[data-share-text]', (el, v) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, v)

/** `mine`: with a property of the sender's own too (the site then shows its own "match" window over the feed once) */
function feedServer(mine = true) {
  const s = makeServer()
  for (const m of [PUB, SENDER]) s.member(m)
  const posts = {
    secret: secretPost(s),
    bare: s.post({ by: PUB.id, type: 'דירת גן', city: 'חיפה', neighborhood: 'אחוזה', rooms: 5, tags: ['~is=property'], show_price: 0, price: 2400000 }),
    mine: mine && s.post({ by: SENDER.id, type: 'פנטהאוז', city: 'חיפה', neighborhood: 'כרמל צרפתי', rooms: 5, sqm: 160, price: 4200000, tags: ['~is=property', '~floor=8 מתוך 8', 'מרפסת'], image: `${IMG}il-kitchen.webp` }),
    plain: s.post({ by: PUB.id, topic: 'posts', title: 'שאלה לקהילה', body: 'מישהו מכיר שמאי טוב בחיפה?', tags: ['~is=post'] }),
  }
  return { s, posts, people: { tok: SENDER } }
}

parts.modal = async () => {
  const { s, posts, people } = feedServer()
  const page = await device(s, people, { who: 'tok', vp: PHONE })
  await page.browserContext().overridePermissions(new URL(green).origin, ['clipboard-read', 'clipboard-write']).catch(() => {})
  await page.go(FEED, 1800)
  await page.waitForSelector(CARD(posts.secret), { timeout: 20000 })
  const btns = await page.evaluate((ids) => Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, { n: document.querySelectorAll(`#ci-${id} [data-act="buyer-share"]`).length, t: document.querySelector(`#ci-${id} [data-act="buyer-share"]`)?.textContent.trim() ?? '', h: Math.round(document.querySelector(`#ci-${id} [data-act="buyer-share"]`)?.getBoundingClientRect().height ?? 0), icon: !!document.querySelector(`#ci-${id} [data-act="buyer-share"] svg`) }])), posts)
  check('כפתור "שיתוף לקונה" עם אייקון על פוסט נכס של מתווך אחר', btns.secret.n === 1 && btns.secret.t === 'שיתוף לקונה' && btns.secret.icon, btns.secret)
  check('הכפתור גם על פוסט נכס שלי, ואין אותו על פוסט כללי', btns.mine.n === 1 && btns.bare.n === 1 && btns.plain.n === 0, btns)
  check('הכפתור בגובה 40px ומעלה בטלפון', btns.secret.h >= 40, btns.secret.h)

  await openShare(page, posts.secret)
  let st = await shareState(page)
  const row = s.rows('community_property_shares')[0]
  const want = ['היי, יכול להיות שמצאתי לך נכס שיתאים לך:', 'דירה בחיפה, נווה שאנן & "הגבעה" (הרצל)', '4 חדרים | 98 מ"ר | קומה 3 מתוך 6', 'מעלית, חניה, מרפסת, ממ"ד', 'מחיר: 1,690,000 ₪', '', `לצפייה בפרטים ובתמונות: http://localhost:8787/s/${row?.token}`, '', 'אם זה יכול לעניין אותך, אשמח לשמוע ממך.', SENDER.name].join('\n')
  check('החלון נפתח בעברית מימין לשמאל, עם הכותרת "שיתוף לקונה"', st.title === 'שיתוף לקונה' && st.dir === 'rtl' && st.inside, st)
  check('הנוסח המוכן: בדיוק השורות מהשדות המובנים, עם הקישור האישי', st.text === ['היי 👋', 'מצאתי נכס שנראה לי מתאים בדיוק למה שחיפשת:', '', '🏠 *דירת 4 חדרים למכירה*', `📍 רח' הרצל, שכונת נווה שאנן & "הגבעה", חיפה`, '📐 4 חדרים · 98 מ"ר · קומה 3 מתוך 6', '🚗 חניה אחת', '✅ מעלית · ממ"ד · מרפסת', '💰 *1,690,000 ₪*', '', `לפרטים ותמונות: http://localhost:8787/s/${row?.token}`].join('\n'), st.text)
  check('הנוסח בלי null, undefined, NaN או "0 חדרים"', !/null|undefined|NaN|(^|\s)0 חדרים/.test(st.text))
  check('הנוסח בלי שום פרט של המפרסם, של בעל הנכס, של עמלה או של מספר בניין ודירה', leaks(st.text).length === 0, leaks(st.text))
  check('הקישור בהודעה הוא הקישור האישי מהשרת (נוצרה שורה אחת למתווך ולפוסט)', s.rows('community_property_shares').length === 1 && row.sharer_member_id === SENDER.id && row.post_id === posts.secret)
  check('"שליחה בוואטסאפ": api.whatsapp.com תקין עם הנוסח המלא, נפתח בלשונית חדשה', st.wa.startsWith('https://api.whatsapp.com/send?text=') && new URL(st.wa).searchParams.get('text') === st.text && st.waTarget === '_blank', st.wa.slice(0, 80))
  check('שלוש פעולות ברורות, בגובה 44px ומעלה', st.buttons.map((b) => b.t).join('|') === 'שליחה בוואטסאפ|שיתוף עם תמונות (נייד)|העתקת הודעה וקישור' && st.buttons.every((b) => b.h >= 44), st.buttons)
  check('הערת הבדיקה והשורה בתחתית החלון', st.hint === 'לפני שליחה כדאי לבדוק את הנוסח ולוודא שאין פרטים פנימיים.' && st.foot === 'מומלץ לוודא עמידה בכללי השיתוף וזכויות התמונות.', { h: st.hint, f: st.foot })
  check('לנכס עם תמונות אין תזכורת "אין תמונות", ואין הערת הדגמה לחשבון מחובר', st.noPhotos === '' && st.demo === '')
  check('שדה הנוסח באות של 16px ומעלה, והחלון בלי גלילה אופקית', st.font >= 16 && (await page.sideways()) <= 0, { f: st.font, w: await page.sideways() })

  // live editing
  const edited = st.text.replace('היי,', 'שלום יעל,') + '\nנדבר מחר?'
  await typeIn(page, edited)
  await wait(250)
  st = await shareState(page)
  check('עריכה חיה: הנוסח שנערך הוא מה שנשלח לוואטסאפ', st.text === edited && decodeURIComponent(st.wa.split('text=')[1]) === edited, st.wa.slice(-60))

  // copying
  await page.tap('[data-act="share-copy"]', 500)
  st = await shareState(page)
  const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => null))
  check('"העתקת הודעה וקישור": הודעת הצלחה קצרה', st.copied && st.buttons[2].t === 'הועתק' && st.said === 'ההודעה והקישור הועתקו.', st)
  check('ללוח הועתק הנוסח שנערך, עם הקישור', clip === null ? st.copied : clip.replace(/\r\n/g, '\n') === edited, clip)

  // the phone's sharing window, with pictures
  await until(async () => (await shareState(page)).files > 0, 6000)
  st = await shareState(page)
  await page.tap('[data-act="share-photos"]', 600)
  const shared = await page.evaluate(() => window.__shared ?? null)
  check('"שיתוף עם תמונות": חלון השיתוף של הטלפון מקבל את הנוסח וקבצי תמונה', shared?.text === edited && shared.files.length >= 1 && shared.files.every((f) => f.type.startsWith('image/') && f.size > 1000), { st: st.files, shared })
  check('בנוסח המשותף אין כתובות blob: או localhost של תמונות', !/blob:|data:image/.test(shared?.text ?? '') && !/img\//.test(shared?.text ?? ''))
  check('פתיחת החלון ושלוש הפעולות לא שלחו שום דבר לשרת מלבד יצירת הקישור', s.log.filter((l) => l.method !== 'GET').every((l) => l.path.endsWith('/buyer-share')), s.log.filter((l) => l.method !== 'GET'))

  // closing and opening again: the same link
  await page.keyboard.press('Escape')
  await wait(600)
  check('Escape סוגר את החלון', (await page.$('[data-buyer-share]')) === null)
  await openShare(page, posts.secret)
  st = await shareState(page)
  check('פתיחה חוזרת: אותו קישור אישי, בלי שורה כפולה', st.text.includes(`/s/${row.token}`) && s.rows('community_property_shares').length === 1)
  await page.keyboard.press('Escape')
  await wait(500)

  // a property with no picture and a hidden price
  await openShare(page, posts.bare)
  st = await shareState(page)
  const t2 = s.rows('community_property_shares').find((r) => r.post_id === posts.bare)?.token
  check('נכס בלי תמונות ובלי מחיר מוצג: שורות ריקות מדולגות', st.text === ['היי 👋', 'מצאתי נכס שנראה לי מתאים בדיוק למה שחיפשת:', '', '🏠 *דירת גן 5 חדרים למכירה*', '📍 שכונת אחוזה, חיפה', '📐 5 חדרים', '', `לפרטים ותמונות: http://localhost:8787/s/${t2}`].join('\n'), st.text)
  check('תזכורת עדינה כשאין תמונות שמורות', st.noPhotos === 'לנכס זה אין כרגע תמונות שמורות - ההודעה והקישור יישלחו עם כל הפרטים.', st.noPhotos)
  await page.evaluate(() => delete window.__shared)
  await page.tap('[data-act="share-photos"]', 600)
  const s2 = await page.evaluate(() => window.__shared ?? null)
  check('"שיתוף עם תמונות" בלי תמונות: נופל לשיתוף של הנוסח והקישור, בלי קבצים ובלי שגיאה', s2?.text === st.text && s2.files.length === 0 && page.errors.length === 0, { s2, e: page.errors })
  await page.keyboard.press('Escape')
  await wait(500)

  // my own property
  await openShare(page, posts.mine)
  st = await shareState(page)
  check('פוסט נכס שלי: נוסח מלא עם קישור אישי', st.text.includes('🏠 *פנטהאוז 5 חדרים למכירה*\n📍 שכונת כרמל צרפתי, חיפה') && st.text.includes('📐 5 חדרים · 160 מ"ר · קומה 8 מתוך 8') && st.text.includes('💰 *4,200,000 ₪*') && /\/s\/[A-Za-z0-9_-]{22,}/.test(st.text), st.text)
  check('אין שגיאות בדפדפן', page.errors.length === 0, page.errors)
  await page.close()

  // a browser with no sharing window, and a picture that cannot be read
  const p2 = await device(s, people, { who: 'tok', vp: PHONE, share: 'none' })
  await p2.go(FEED, 1800)
  await openShare(p2, posts.secret)
  await p2.tap('[data-act="share-photos"]', 700)
  const f = await shareState(p2)
  check('דפדפן בלי חלון שיתוף: נופל בחן להעתקה עם הסבר, בלי שגיאה', f.said.startsWith('בדפדפן הזה אין חלון שיתוף.') && p2.errors.length === 0, { said: f.said, e: p2.errors })
  await p2.close()

  // a refused call: the window says so and offers to try again
  const p3 = await device(s, people, { who: 'tok', vp: PHONE })
  await p3.go(FEED, 1800)
  await p3.waitForSelector(`${CARD(posts.secret)} [data-act="buyer-share"]`, { timeout: 20000 })
  s.db.prepare('UPDATE community_posts SET deleted_at = ? WHERE id = ?').run(Date.now(), posts.secret)
  await p3.tap(`${CARD(posts.secret)} [data-act="buyer-share"]`, 900)
  const failedBox = await p3.evaluate(() => ({ state: document.querySelector('[data-buyer-share]')?.dataset.state, text: document.querySelector('[data-buyer-share]')?.innerText ?? '' }))
  check('פוסט שנמחק בינתיים: החלון מסביר ולא מציג נוסח', failedBox.state === 'failed' && failedBox.text.includes('הפוסט כבר לא נמצא בקהילה.'), failedBox)
  s.db.prepare('UPDATE community_posts SET deleted_at = NULL WHERE id = ?').run(posts.secret)
  await p3.close()

  for (const [mode, vp, name] of [['night', PHONE, 'טלפון 390 לילה'], ['day', DESK, 'מחשב 1440 יום']]) {
    const p4 = await device(s, people, { who: 'tok', vp, mode })
    await p4.go(FEED, 1800)
    await openShare(p4, posts.secret)
    const x = await shareState(p4)
    const mod = await p4.evaluate(() => ({ mode: document.documentElement.dataset.mode, fits: document.querySelector('.modal').getBoundingClientRect().bottom <= innerHeight + 1, w: Math.round(document.querySelector('.modal').getBoundingClientRect().width) }))
    check(`${name}: החלון פתוח עם הנוסח ושלוש הפעולות, בלי גלילה אופקית ובלי שגיאות`, x.text.startsWith('היי 👋\nמצאתי נכס') && x.text.includes('לפרטים ותמונות: ') && x.buttons.length === 3 && x.inside && mod.mode === mode && mod.fits && (await p4.sideways()) <= 0 && p4.errors.length === 0, { mod, e: p4.errors })
    await p4.close()
  }
}

// ---------------------------------------------------------------- the presentation of the demo
parts.demo = async () => {
  const s = makeServer()
  const page = await device(s, {}, { demo: true, vp: PHONE })
  await page.go(FEED, 2000)
  await page.waitForSelector('[data-act="buyer-share"]', { timeout: 20000 })
  await page.tap('[data-act="buyer-share"]', 600)
  await page.waitForSelector('[data-buyer-share][data-state="ready"] [data-share-text]', { timeout: 10000 })
  const st = await shareState(page)
  check('מצב הדגמה: תצוגת הדגמה עם הערה שקישור חי נוצר רק בחשבון מחובר', st.demo.includes('קישור אישי חי נוצר רק בחשבון מחובר'), st.demo)
  check('מצב הדגמה: נוסח מוכן בלי קישור, בלי null או undefined', st.text.startsWith('היי 👋\nמצאתי נכס שנראה לי מתאים בדיוק למה שחיפשת:\n\n🏠 *') && !/https?:|null|undefined|NaN/.test(st.text) && st.text.split('\n').length >= 4, st.text)
  check('מצב הדגמה: הרחוב בלי מספר בית', !/\(\D*\d+\D*\)/.test(st.text.split('\n')[1] ?? ''), st.text.split('\n')[1])
  check('מצב הדגמה: לא נשלחה בקשה ליצירת קישור, ולא נוצרה שורה', s.log.every((l) => !l.path.includes('buyer-share')) && s.rows('community_property_shares').length === 0, s.log.filter((l) => l.path.includes('buyer-share')))
  check('מצב הדגמה: api.whatsapp.com תקין עם הנוסח', st.wa === `https://api.whatsapp.com/send?text=${encodeURIComponent(st.text)}`)
  check('מצב הדגמה: בלי גלילה אופקית ובלי שגיאות', (await page.sideways()) <= 0 && page.errors.length === 0, page.errors)
  await page.close()
}

// ---------------------------------------------------------------- the screenshots
parts.shots = async () => {
  const { s, posts, people } = feedServer(false)
  for (const [mode, file] of [['day', '1-share-window-day-390'], ['night', '2-share-window-night-390']]) {
    const page = await device(s, people, { who: 'tok', vp: PHONE, mode })
    await page.go(FEED, 1800)
    await openShare(page, posts.secret)
    await wait(500)
    await page.screenshot({ path: `${out}/${file}.png` })
    const x = await shareState(page)
    const over = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"], .modal-scrim')].filter((e) => e.getClientRects().length && !e.querySelector('[data-buyer-share]') && !e.closest('.modal-scrim')?.querySelector('[data-buyer-share]')).length)
    check(`צילום ${file}: החלון פתוח עם ההודעה המוכנה ושלושת הכפתורים, ושום חלון אחר לא מכסה אותו`, x.text.startsWith('היי 👋\nמצאתי נכס') && x.text.includes('לפרטים ותמונות: ') && x.buttons.length === 3 && over === 0, { b: x.buttons, over })
    // the rest of the window, under the fold of a phone
    await page.$eval('[data-buyer-share] .bshare-acts', (e) => e.scrollIntoView({ block: 'center' }))
    await wait(400)
    await page.screenshot({ path: `${out}/${file}-buttons.png` })
    await page.close()
  }
  const mk = async (post) => (await community(s.env, new Request(`http://localhost:8787/api/community/posts/${post}/buyer-share`, { method: 'POST' }), `/api/community/posts/${post}/buyer-share`, { member: s.db.prepare('SELECT * FROM members WHERE id = ?').get(SENDER.id), staff: null }, { allowed: async () => true })).json()
  const full = await mk(posts.secret)
  const bare = await mk(posts.bare)
  for (const [vp, token, file, full_] of [[PHONE, full.token, '3-buyer-page-390', false], [PHONE, full.token, '3-buyer-page-390-full', true], [DESK, full.token, '4-buyer-page-1440', false], [PHONE, bare.token, '5-buyer-page-no-photos-390', false]]) {
    const page = await device(s, {}, { vp })
    await page.go(`/p/s/${token}`, 1800)
    await page.screenshot({ path: `${out}/${file}.png`, fullPage: full_ })
    const x = await pageState(page)
    check(`צילום ${file}: עמוד הקונה עם ייחוס למתווך השולח`, x.state === 'ready' && x.from.includes(SENDER.name) && (token === bare.token ? x.noPhotos : x.photo?.ok), x.from)
    await page.close()
  }
}

// ================================================================ the run
const started = Date.now()
if (want.some((p) => !['server', 'leak'].includes(p))) browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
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
