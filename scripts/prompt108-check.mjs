// פרומפט 108: סטטוס לנכס בקהילה (אקטואלי / מוקפא / נמכר), תזכורת אחרי 30 יום בלי הקפצה, והורדה מהפיד אחרי 14 יום נוספים.
// החלק "server" רץ עם שעון מדומה מעל מסד בזיכרון (הקוד האמיתי של השרת), ובודק:
//  1. רק בעל הנכס משנה סטטוס (מתווך אחר מקבל 403), ונכס מוקפא או נמכר יורד מהפיד ונשאר ב-CRM עם הפוסט והתגובות.
//  2. יום 29 בלי תזכורת, יום 30 תזכורת אחת, הרצה חוזרת לא שולחת עוד אחת.
//  3. הקפצה, עדכון מחיר, עריכה ו"הנכס עדיין אקטואלי" מאפסים את הספירה. שמירה שלא שינתה דבר לא מאפסת.
//  4. יום 44 בלי פעילות: הנכס מוקפא, נשמר auto_removed_at, ושום פרט או תמונה לא נמחקים.
//  5. נכס שהיה קיים לפני מיגרציה 0010 לא מקבל תזכורת ולא יורד ביום השחרור (המיגרציה עצמה מורצת כאן על מסד ישן).
//  6. דף ציבורי של נכס מוקפא או נמכר: "הנכס כבר לא זמין", בלי מחיר ובלי פרטים.
// החלקים של הדפדפן (390 ו-1440, יום ולילה) בודקים את המסכים: כרטיס ב-CRM עם בחירת סטטוס וסינון, התראת 30 יום עם
// 3 הכפתורים, "יירד מהפיד בעוד X ימים" בפוסט, והדף הציבורי של נכס שכבר לא זמין.
// שום בקשה לא יוצאת לשרת החי או ל-D1, ושום Push אמיתי לא נשלח.
// הרצה: node --no-warnings scripts/prompt108-check.mjs [תיקייה]   PART=server,390-day,390-night,1440-day,1440-night,demo
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')
const { staleSweep, whereOf, STALE_AFTER, REMOVE_AFTER } = await import('../server/src/listing.js')
const { sendPush } = await import('../server/src/push.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-108'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'server,390-day,390-night,1440-day,1440-night,demo').split(',')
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
const DAY = 24 * 3600_000

// ---------------------------------------------------------------- the clock of the server part
const realNow = Date.now.bind(Date)
let shift = 0
Date.now = () => realNow() + shift
// the lines the daily run writes are kept here, to be read (numbers only)
const lines = []
const print = console.log
console.log = (...a) => (/^(listing|push):/.test(String(a[0])) ? lines.push(a.map(String).join(' ')) : print(...a))

// ---------------------------------------------------------------- the server: its real code over a database in memory
const SCHEMA = readFileSync('server/schema.sql', 'utf8')
const MIGRATION = readFileSync('server/migrations/0010_listing_status.sql', 'utf8')
/** the schema as it was before migration 0010: the four columns and the index are not there yet */
const OLD_SCHEMA = SCHEMA.replace(/^.*(migrations\/0010|listing_status|last_active_at|stale_reminder_sent_at|auto_removed_at).*\r?\n/gm, '').replace(/(external_id\s+TEXT),(\s*--[^\n]*\r?\n\);)/, '$1 $2')
function makeServer(schema = SCHEMA) {
  const db = new DatabaseSync(':memory:')
  db.exec(schema)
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
  const s = { db, env, rows: (t) => db.prepare(`SELECT * FROM ${t}`).all() }
  s.fetch = (request) => worker.fetch(request, env, { waitUntil: () => {} })
  s.call = async (path, { method = 'GET', body, token, origin = 'http://localhost:5240', agent = 'Mozilla/5.0 check' } = {}) => {
    const headers = { ...(origin ? { origin } : {}), 'user-agent': agent, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }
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
  s.prop = (id) => db.prepare('SELECT * FROM properties WHERE id = ?').get(id)
  s.postRow = (id) => db.prepare('SELECT * FROM community_posts WHERE id = ?').get(id)
  s.set = (id, cols) => db.prepare(`UPDATE properties SET ${Object.keys(cols).map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(cols), id)
  return s
}

const A = { id: '08a0000000000001', name: 'רון לוי', phone: '050-555-0142', email: 'ron108@example.com', license: '4455667' }
const B = { id: '08a0000000000002', name: 'דנה כהן', phone: '052-777-0011', email: 'dana108@example.com', license: '9988776' }
const OWNER = 'משה אברהמי'
const OWNER_PHONE = '052-8887766'
const propBody = (over = {}) => ({ title: 'דירת 4 חדרים בחיפה', deal_type: 'sale', category: 'home', property_type: 'דירה', city_name: 'חיפה', neighborhood_name: 'נווה שאנן', street_name: 'הגליל', building_no: '20', apartment_no: '7', rooms: 4, sqm: 98, price: 1690000, floor: '3', total_floors: 6, features: ['מעלית'], description: 'דירה מוארת עם נוף פתוח', photos: ['https://api.nadlanup.co.il/api/media/u/08a0000000000001/1-ab.png'], seller_name: OWNER, seller_phone: OWNER_PHONE, ...over })
const postBody = (p, over = {}) => ({ topic: 'coop', property_id: p.id, title: p.title, body: 'נכס חדש אצלי.', city: 'חיפה', neighborhood: 'נווה שאנן', street: p.street_name, price: p.price, rooms: 4, sqm: 98, property_type: 'דירה', commission_pct: 50, show_price: true, show_image: true, ...over })
const signed = async (schema) => {
  const s = makeServer(schema)
  s.member(A)
  s.member(B)
  return { s, token: await s.signIn(A.email), tokenB: await s.signIn(B.email) }
}
const LISTING = (id) => `/api/crm/properties/${id}/listing`

// ================================================================ the server alone, with a clock that moves
async function serverPart() {
  shift = 0
  const { s, token: t0, tokenB: tb0 } = await signed()
  let token = t0
  let tokenB = tb0
  /** the clock moves to `days` after the start; a session lasts 30 days, so both brokers sign in again */
  const start = Date.now()
  const at = async (days) => {
    shift = start + days * DAY - realNow()
    token = await s.signIn(A.email)
    tokenB = await s.signIn(B.email)
  }
  const sweep = () => staleSweep(s.env, Date.now())
  const mk = async (over) => (await s.call('/api/crm/properties', { method: 'POST', token, body: propBody(over) })).data.property
  const publish = async (p, over) => (await s.call('/api/community/posts', { method: 'POST', token, body: postBody(p, over) })).data.post
  const feedOf = async (tok) => (await s.call('/api/community/posts', { token: tok })).data.posts
  const mine = async () => (await s.call('/api/crm/properties', { token })).data.properties

  // ---- 1. the status, and who may change it
  const p1 = await mk()
  const post1 = await publish(p1)
  const free = (await s.call('/api/community/posts', { method: 'POST', token, body: { topic: 'knowledge', title: 'שאלה על חוזה', body: 'מי מכיר עורך דין טוב בחיפה?', city: 'חיפה' } })).data.post
  await s.call(`/api/community/posts/${post1.id}/comments`, { method: 'POST', token: tokenB, body: { body: 'יש לי קונה מתאים' } })
  check('שרת: נכס חדש נוצר כאקטואלי, עם last_active_at של עכשיו', p1.listing_status === 'active' && Math.abs(s.prop(p1.id).last_active_at - Date.now()) < 5000 && s.prop(p1.id).stale_reminder_sent_at === null, [p1.listing_status, s.prop(p1.id).last_active_at])
  check('שרת: העמודה status של שלבי ה-CRM לא השתנתה', s.prop(p1.id).status === 'new' && p1.status === 'new', s.prop(p1.id).status)
  const byB = await s.call(LISTING(p1.id), { method: 'POST', token: tokenB, body: { status: 'frozen' } })
  check('שרת: מתווך אחר שמנסה לשנות סטטוס מקבל 403, והנכס נשאר אקטואלי', byB.status === 403 && s.prop(p1.id).listing_status === 'active', [byB.status, s.prop(p1.id).listing_status])
  const noOne = await s.call(LISTING(p1.id), { method: 'POST', body: { status: 'frozen' } })
  check('שרת: בלי התחברות אי אפשר לשנות סטטוס', noOne.status === 401 || noOne.status === 403, noOne.status)
  check('שרת: סטטוס לא מוכר נדחה (400), ונכס שלא קיים הוא 404', (await s.call(LISTING(p1.id), { method: 'POST', token, body: { status: 'closed' } })).status === 400 && (await s.call(LISTING('zzzzzzzz'), { method: 'POST', token, body: { status: 'frozen' } })).status === 404)
  check('שרת: אי אפשר לשנות סטטוס דרך שמירה רגילה של הנכס', (await s.call(`/api/crm/properties/${p1.id}`, { method: 'PUT', token, body: propBody({ listing_status: 'sold' }) })).status === 200 && s.prop(p1.id).listing_status === 'active')

  for (const status of ['frozen', 'sold']) {
    const r = await s.call(LISTING(p1.id), { method: 'POST', token, body: { status } })
    const feedB = await feedOf(tokenB)
    const feedA = await feedOf(token)
    const card = (await mine()).find((x) => x.id === p1.id)
    const word = status === 'frozen' ? 'מוקפא' : 'נמכר'
    check(`שרת: ${word} - הבעלים משנה (200) והנכס חוזר עם הסטטוס החדש`, r.status === 200 && r.data.property.listing_status === status, [r.status, r.data?.property?.listing_status])
    check(`שרת: ${word} - הפוסט ירד מהפיד של מתווך אחר, ופוסט בלי נכס נשאר`, !feedB.some((x) => x.id === post1.id) && feedB.some((x) => x.id === free.id), feedB.map((x) => x.id))
    check(`שרת: ${word} - הנכס נשאר ב-CRM עם כל הפרטים והתמונות`, card?.listing_status === status && card.price === 1690000 && card.photos.length === 1 && card.seller_name === OWNER && card.building_no === '20', card)
    check(`שרת: ${word} - הפוסט לא נמחק (deleted_at ריק) והתגובה עליו נשארה`, s.postRow(post1.id).deleted_at === null && s.rows('community_comments').filter((c) => c.post_id === post1.id && !c.deleted_at).length === 1)
    check(`שרת: ${word} - הבעלים עדיין מקבל את הפוסט שלו, מסומן, ואף אחד אחר לא מקבל את הסימון`, feedA.find((x) => x.id === post1.id)?.listing_status === status && !JSON.stringify(feedB).includes('listing_status'), feedA.find((x) => x.id === post1.id)?.listing_status)
    const pub = await s.call(`/api/public/property/${p1.id}`)
    check(`שרת: ${word} - הדף הציבורי /p/:id עונה "הנכס כבר לא זמין" בלי מחיר, תמונות או פרטים`, pub.status === 410 && pub.data.error === 'הנכס כבר לא זמין.' && !/1690000|media|הגליל|נוף פתוח|property/.test(pub.text.replace('"code":"unavailable"', '')), [pub.status, pub.text])
  }
  await s.call(LISTING(p1.id), { method: 'POST', token, body: { status: 'active' } })
  const share = (await s.call(`/api/community/posts/${post1.id}/buyer-share`, { method: 'POST', token: tokenB, body: {} })).data
  const tokenOfShare = String(share?.buyerUrl ?? share?.url ?? '').split('/').pop()
  const shareOk = await s.call(`/api/public/buyer-share/${tokenOfShare}`)
  await s.call(LISTING(p1.id), { method: 'POST', token, body: { status: 'frozen' } })
  const shareGone = await s.call(`/api/public/buyer-share/${tokenOfShare}`)
  const bot = await s.call(`/s/${tokenOfShare}`, { agent: 'WhatsApp/2.23', origin: '' })
  check('שרת: הקישור לקונה /p/s/:token עובד כשהנכס אקטואלי, ואחרי הקפאה עונה 410 בלי מחיר ובלי פרטים', shareOk.status === 200 && shareGone.status === 410 && !/1690000|media|הגליל|property/.test(shareGone.text), [shareOk.status, shareGone.status, shareGone.text.slice(0, 200)])
  check('שרת: גם התצוגה המקדימה של הקישור בוואטסאפ לא מציגה מחיר או פרטים של נכס מוקפא', /הנכס כבר לא זמין/.test(bot.text) && !/1,690,000|1690000|og:image|חדרים/.test(bot.text), bot.text.slice(0, 300))

  // ---- back to active: the same post, with its comment, at the top
  await at(2)
  const back = await s.call(LISTING(p1.id), { method: 'POST', token, body: { status: 'active' } })
  const feedBack = await feedOf(tokenB)
  check('שרת: חזרה לאקטואלי מחזירה לפיד את אותו פוסט, עם התגובה שלו', back.status === 200 && feedBack.find((x) => x.id === post1.id)?.comments_count === 1, feedBack.map((x) => [x.id, x.comments_count]))
  check('שרת: חזרה לאקטואלי מאפסת את הספירה ומעלה את הפוסט לראש הפיד', Math.abs(s.prop(p1.id).last_active_at - Date.now()) < 5000 && feedBack[0].id === post1.id && s.postRow(post1.id).bumped_at === s.prop(p1.id).last_active_at, [feedBack[0]?.id])

  // ---- 2. day 29, day 30, and a second run
  shift = 0
  const { s: s2, token: t2 } = await signed()
  Object.assign(s, s2)
  token = t2
  const start2 = Date.now()
  const day = async (days) => {
    shift = start2 + days * DAY - realNow()
    token = await s.signIn(A.email)
    tokenB = await s.signIn(B.email)
  }
  const q = await mk({ title: 'דירת 3 חדרים בחיפה', street_name: 'הגליל 20' })
  const qPost = await publish(q)
  const quiet = await mk({ title: 'נכס שלא פורסם', street_name: 'הנשיא' })
  const soldOne = await mk({ title: 'נכס שנמכר', street_name: 'מוריה' })
  await publish(soldOne)
  await s.call(LISTING(soldOne.id), { method: 'POST', token, body: { status: 'sold' } })
  await s.call('/api/community/posts', { method: 'POST', token, body: { topic: 'knowledge', title: 'פוסט בלי נכס', body: 'שאלה כללית', city: 'חיפה' } })
  const postsBefore = s.rows('community_posts').length

  await day(29)
  const d29 = await sweep()
  check('יום 29: אין תזכורת ושום נכס לא ירד', d29.reminded === 0 && d29.removed === 0 && s.prop(q.id).stale_reminder_sent_at === null, d29)
  await day(30)
  const d30 = await sweep()
  check('יום 30: תזכורת אחת בדיוק, לנכס האקטואלי שיש לו פוסט בפיד', d30.reminded === 1 && d30.removed === 0 && s.prop(q.id).stale_reminder_sent_at === Date.now() - 0 || Math.abs(s.prop(q.id).stale_reminder_sent_at - Date.now()) < 5000, [d30, s.prop(q.id).stale_reminder_sent_at])
  check('יום 30: נכס שלא פורסם בפיד ונכס שנמכר לא מקבלים תזכורת', s.prop(quiet.id).stale_reminder_sent_at === null && s.prop(soldOne.id).stale_reminder_sent_at === null)
  const again = await sweep()
  const again2 = await sweep()
  check('יום 30: הרצה חוזרת באותו יום (פעמיים) לא שולחת תזכורת נוספת', again.reminded === 0 && again.removed === 0 && again2.reminded === 0, [again, again2])
  const cardQ = (await mine()).find((x) => x.id === q.id)
  check('יום 30: הנכס חוזר ל-CRM עם מועד התזכורת ועם היום שבו יירד (14 יום אחריה)', cardQ.stale_reminder_sent_at === s.prop(q.id).stale_reminder_sent_at && cardQ.stale_remove_at === cardQ.stale_reminder_sent_at + REMOVE_AFTER && cardQ.listing_status === 'active', cardQ)
  const mineQ = (await feedOf(token)).find((x) => x.id === qPost.id)
  check('יום 30: הפוסט שלי חוזר עם היום שבו יירד, ומתווך אחר לא מקבל אותו', mineQ?.stale_remove_at === cardQ.stale_remove_at && !JSON.stringify(await feedOf(tokenB)).includes('stale_remove_at'), mineQ?.stale_remove_at)
  check('הלוג של הריצה היומית: מספרים בלבד, בלי שם, כתובת או מזהה', lines.filter((l) => l.startsWith('listing:')).length >= 4 && lines.filter((l) => l.startsWith('listing:')).every((l) => /^listing: daily run, reminders=\d+ removed=\d+$/.test(l)), lines.slice(-3))
  const W = (street_name, city_name) => whereOf({ street_name, city_name })
  check('סבב 2, נוסח: "ברחוב הגליל, חיפה", בלי מספר בית', W('הגליל 20', 'חיפה') === 'ברחוב הגליל, חיפה' && W('הגליל 20א', 'חיפה') === 'ברחוב הגליל, חיפה', W('הגליל 20', 'חיפה'))
  check('סבב 2, נוסח: בלי שם רחוב כותבים רק "בחיפה", ורחוב ששמו כבר אומר מה הוא לא מקבל "רחוב" נוסף', W('', 'חיפה') === 'בחיפה' && W('שדרות הנשיא 5', 'חיפה') === 'בשדרות הנשיא, חיפה' && W('רחוב הגפן', 'חיפה') === 'ברחוב הגפן, חיפה' && W('', '') === '', [W('', 'חיפה'), W('שדרות הנשיא 5', 'חיפה'), W('רחוב הגפן', 'חיפה')])
  const SRC = readFileSync('server/src/listing.js', 'utf8')
  check('סבב 2, נוסח: שתי הודעות ה-Push (תזכורת והורדה) נבנות מאותו ניסוח', (SRC.match(/body: `הנכס (שלך )?\$\{whereOf\(row\)/g) ?? []).length === 2 && !/placeOf/.test(SRC))
  const pushed = await sendPush(s.env, A.id, 'listing', { title: 'x', body: 'y' })
  check('Push: סוג ההתראה החדש מוכר לשרת (בלי מפתח בבדיקה שום דבר לא נשלח באמת)', pushed.skipped === 'no-key' && (await sendPush(s.env, A.id, 'nope', { title: 'x', body: 'y' })).skipped === 'bad-call', pushed)

  // ---- 3. what starts the 30 days again
  const waiting = () => s.prop(q.id).stale_reminder_sent_at
  const remindAgain = async () => {
    s.set(q.id, { stale_reminder_sent_at: Date.now() - DAY, last_active_at: Date.now() - 31 * DAY })
  }
  // a save that changed nothing is not activity
  const same = await s.call(`/api/crm/properties/${q.id}`, { method: 'PUT', token, body: propBody({ title: 'דירת 3 חדרים בחיפה', street_name: 'הגליל 20' }) })
  check('שמירה של הנכס שלא שינתה דבר לא מאפסת את הספירה', same.status === 200 && waiting() !== null, [same.status, waiting()])
  const bump = await s.call(`/api/community/posts/${qPost.id}/bump`, { method: 'POST', token })
  check('הקפצה ידנית מאפסת: last_active_at מתעדכן והתזכורת מתבטלת', bump.status === 200 && waiting() === null && Math.abs(s.prop(q.id).last_active_at - Date.now()) < 5000, [bump.status, waiting()])
  await remindAgain()
  const price = await s.call(`/api/crm/properties/${q.id}/price`, { method: 'POST', token, body: { price: 1650000 } })
  check('עדכון מחיר מאפס את הספירה', price.status === 200 && waiting() === null && Math.abs(s.prop(q.id).last_active_at - Date.now()) < 5000, [price.status, waiting()])
  await remindAgain()
  const edit = await s.call(`/api/crm/properties/${q.id}`, { method: 'PUT', token, body: propBody({ title: 'דירת 3 חדרים בחיפה', street_name: 'הגליל 20', price: 1650000, description: 'דירה מוארת, משופצת' }) })
  check('עריכת הנכס ב-CRM מאפסת את הספירה', edit.status === 200 && waiting() === null && Math.abs(s.prop(q.id).last_active_at - Date.now()) < 5000, [edit.status, waiting()])
  await remindAgain()
  const editPost = await s.call(`/api/community/posts/${qPost.id}`, { method: 'PATCH', token, body: { body: 'עדכון: הנכס פנוי מיד.' } })
  check('עריכת הפוסט בפיד מאפסת את הספירה בנכס המקושר', editPost.status === 200 && waiting() === null && Math.abs(s.prop(q.id).last_active_at - Date.now()) < 5000, [editPost.status, waiting()])
  await remindAgain()
  // the post was lifted a moment ago (the price): a lift by hand is refused, "עדיין אקטואלי" is not
  const tooSoon = await s.call(`/api/community/posts/${qPost.id}/bump`, { method: 'POST', token })
  const before = s.postRow(qPost.id).bumped_at
  shift += 60_000
  const still = await s.call(LISTING(q.id), { method: 'POST', token, body: { status: 'active' } })
  check('"הנכס עדיין אקטואלי" מקפיץ גם כשעברו פחות מ-24 שעות, ומאפס את הספירה', tooSoon.status === 429 && still.status === 200 && s.postRow(qPost.id).bumped_at > before && waiting() === null && still.data.posts?.[0]?.id === qPost.id && still.data.property.stale_remove_at === null, [tooSoon.status, still.status, waiting()])
  const after = await sweep()
  check('אחרי האיפוס הריצה היומית לא מזכירה ולא מורידה', after.reminded === 0 && after.removed === 0, after)

  // ---- 4. day 44 with no activity
  shift = 0
  const { s: s3, token: t3 } = await signed()
  Object.assign(s, s3)
  token = t3
  const start3 = Date.now()
  const day3 = async (days) => {
    shift = start3 + days * DAY - realNow()
    token = await s.signIn(A.email)
    tokenB = await s.signIn(B.email)
  }
  const z = await mk()
  const zPost = await publish(z)
  await s.call(`/api/community/posts/${zPost.id}/comments`, { method: 'POST', token: await s.signIn(B.email), body: { body: 'מעניין אותי' } })
  await day3(30)
  await sweep()
  await day3(43)
  const d43 = await sweep()
  check('יום 43: הנכס עדיין בפיד (13 יום אחרי התזכורת)', d43.removed === 0 && s.prop(z.id).listing_status === 'active' && (await feedOf(tokenB)).some((x) => x.id === zPost.id), d43)
  await day3(44)
  const d44 = await sweep()
  const zRow = s.prop(z.id)
  check('יום 44: הנכס הופך למוקפא ונשמר auto_removed_at', d44.removed === 1 && d44.reminded === 0 && zRow.listing_status === 'frozen' && Math.abs(zRow.auto_removed_at - Date.now()) < 5000, [d44, zRow.listing_status, zRow.auto_removed_at])
  check('יום 44: הנכס ירד מהפיד של מתווך אחר', !(await feedOf(tokenB)).some((x) => x.id === zPost.id))
  check('יום 44: שום דבר לא נמחק - הנכס עם הפרטים והתמונות, הפוסט והתגובה', zRow.price === 1690000 && zRow.photos_json.includes('media') && zRow.seller_name === OWNER && s.postRow(zPost.id).deleted_at === null && s.rows('community_comments').length === 1 && s.rows('properties').length === 1)
  const d44b = await sweep()
  check('יום 44: הרצה חוזרת לא מורידה שוב ולא משנה את auto_removed_at', d44b.removed === 0 && d44b.reminded === 0 && s.prop(z.id).auto_removed_at === zRow.auto_removed_at, d44b)
  const zCard = (await mine()).find((x) => x.id === z.id)
  check('יום 44: ה-CRM מקבל את הנכס כמוקפא עם מועד ההורדה האוטומטית (ממנו נבנית ההתראה בפעמון)', zCard.listing_status === 'frozen' && zCard.auto_removed_at === zRow.auto_removed_at && zCard.stale_remove_at === null, zCard)
  await day3(60)
  const d60 = await sweep()
  check('נכס מוקפא לא מקבל תזכורות נוספות', d60.reminded === 0 && d60.removed === 0, d60)
  const ret = await s.call(LISTING(z.id), { method: 'POST', token, body: { status: 'active' } })
  check('החזרה בלחיצה אחת: הנכס שוב אקטואלי, בפיד, ו-auto_removed_at מתנקה', ret.status === 200 && s.prop(z.id).listing_status === 'active' && s.prop(z.id).auto_removed_at === null && (await feedOf(tokenB)).find((x) => x.id === zPost.id)?.comments_count === 1)

  // ---- round 2: sharing and price of a property that is off the feed, and what another broker can reach
  shift = 0
  const { s: s4, token: t4, tokenB: tb4 } = await signed()
  Object.assign(s, s4)
  token = t4
  tokenB = tb4
  const r = await mk({ title: 'דירה לבדיקת סבב 2', street_name: 'הגליל 20' })
  const rPost = await publish(r)
  await s.call(`/api/community/posts/${rPost.id}/comments`, { method: 'POST', token: tokenB, body: { body: 'תגובה סודית של סבב 2' } })
  const shareB = (await s.call(`/api/community/posts/${rPost.id}/buyer-share`, { method: 'POST', token: tokenB, body: {} })).data
  const shareTok = String(shareB?.buyerUrl ?? shareB?.url ?? '').split('/').pop()
  const SECRET = /דירה לבדיקת סבב 2|תגובה סודית|1690000|1650000|הגליל|משה אברהמי|8887766/
  for (const status of ['frozen', 'sold']) {
    const word = status === 'frozen' ? 'מוקפא' : 'נמכר'
    await s.call(LISTING(r.id), { method: 'POST', token, body: { status } })
    // every way the feed is asked for: plain, by topic, by city, by cities, with a cursor far ahead
    const asks = ['', '?topic=coop', `?city=${encodeURIComponent('חיפה')}`, `?cities=${encodeURIComponent('חיפה,תל אביב')}`, '?topic=coop&cities=' + encodeURIComponent('חיפה'), '?limit=50', `?cursor=${Date.now() + DAY}-ffffffffffffffff`]
    const got = []
    for (const q of asks) got.push(await s.call(`/api/community/posts${q}`, { token: tokenB }))
    check(`סבב 2, אבטחה (${word}): מתווך אחר לא מקבל את הפוסט בשום שאילתה של הפיד, גם לא בגוף התשובה`, got.every((g) => g.status === 200 && !g.text.includes(rPost.id) && !SECRET.test(g.text)), got.map((g) => [g.status, g.text.includes(rPost.id)]))
    const cm = await s.call(`/api/community/posts/${rPost.id}/comments`, { token: tokenB })
    const like = await s.call(`/api/community/posts/${rPost.id}/like`, { method: 'POST', token: tokenB })
    const write = await s.call(`/api/community/posts/${rPost.id}/comments`, { method: 'POST', token: tokenB, body: { body: 'עוד תגובה' } })
    const link = await s.call(`/api/community/posts/${rPost.id}/buyer-share`, { method: 'POST', token: tokenB, body: {} })
    const lift = await s.call(`/api/community/posts/${rPost.id}/bump`, { method: 'POST', token: tokenB })
    check(`סבב 2, אבטחה (${word}): תגובות, לייק, תגובה חדשה וקישור לקונה נדחים למתווך אחר (404), בלי פרט מהנכס`, [cm, like, write, link].every((x) => x.status === 404 && !SECRET.test(x.text)) && lift.status !== 200 && !SECRET.test(lift.text), [cm.status, like.status, write.status, link.status, lift.status])
    const others = [await s.call('/api/crm/properties', { token: tokenB }), await s.call('/api/community/chats', { token: tokenB }), await s.call('/api/community/members', { token: tokenB }), await s.call('/api/community/profile', { token: tokenB })]
    check(`סבב 2, אבטחה (${word}): גם ה-CRM, הצ'אטים, רשימת המתווכים והפרופיל של מתווך אחר לא מחזירים את הנכס`, others.every((x) => !x.text.includes(rPost.id) && !x.text.includes(r.id) && !SECRET.test(x.text)), others.map((x) => x.status))
    const own = (await feedOf(token)).find((x) => x.id === rPost.id)
    const ownCm = await s.call(`/api/community/posts/${rPost.id}/comments`, { token })
    check(`סבב 2, אבטחה (${word}): רק הבעלים מקבל את הפוסט שלו, מסומן, ואת התגובות עליו`, own?.listing_status === status && ownCm.status === 200 && ownCm.data.comments.length === 1 && s.rows('community_comments').length === 1 && s.rows('community_likes').length === 0, [own?.listing_status, ownCm.status])
    const myLink = await s.call(`/api/community/posts/${rPost.id}/buyer-share`, { method: 'POST', token, body: {} })
    check(`סבב 2, שיתוף (${word}): בקשת הבעלים לקישור שיתוף חדש נדחית (409) עם הסבר ברור`, myLink.status === 409 && myLink.data.code === 'not_listed' && myLink.data.error === 'הנכס לא מוצג בפיד. כדי לשתף אותו, יש להחזיר אותו לאקטואלי.' && s.rows('community_property_shares').length === 1, [myLink.status, myLink.data])
    const was = { bumped: s.postRow(rPost.id).bumped_at, active: s.prop(r.id).last_active_at, history: s.postRow(rPost.id).bump_history_json, postPrice: s.postRow(rPost.id).price }
    shift += 120_000
    const newPrice = status === 'frozen' ? 1650000 : 1600000
    const priced = await s.call(`/api/crm/properties/${r.id}/price`, { method: 'POST', token, body: { price: newPrice } })
    check(`סבב 2, מחיר (${word}): עדכון מחיר נשמר בנכס אבל לא מקפיץ את הפוסט ולא מאפס את הספירה`, priced.status === 200 && s.prop(r.id).price === newPrice && s.postRow(rPost.id).bumped_at === was.bumped && s.postRow(rPost.id).bump_history_json === was.history && s.prop(r.id).last_active_at === was.active && (priced.data.posts ?? []).length === 0 && s.prop(r.id).listing_status === status, [priced.status, s.prop(r.id).price, s.postRow(rPost.id).bumped_at === was.bumped, s.prop(r.id).last_active_at === was.active])
    const myLift = await s.call(`/api/community/posts/${rPost.id}/bump`, { method: 'POST', token, body: { price: 1500000 } })
    check(`סבב 2, מחיר (${word}): גם הקפצה ידנית עם מחיר נדחית (409), והפוסט לא זז`, myLift.status === 409 && myLift.data.code === 'not_listed' && s.postRow(rPost.id).bumped_at === was.bumped && s.postRow(rPost.id).price === was.postPrice, [myLift.status, myLift.data])
    const pub = await s.call(`/api/public/property/${r.id}`)
    check(`סבב 2, דף לקונה (${word}): /p/:id מחזיר את שם המתווך בעל הנכס והטלפון שלו, ושום פרט מהנכס`, pub.status === 410 && pub.data.code === 'unavailable' && pub.data.broker?.name === A.name && pub.data.broker.phone === A.phone && JSON.stringify(Object.keys(pub.data).sort()) === '["broker","code","error"]' && !SECRET.test(pub.text) && !/media|photos|price|street|seller|building/.test(pub.text), pub.text)
    const bs = await s.call(`/api/public/buyer-share/${shareTok}`)
    check(`סבב 2, דף לקונה (${word}): /p/s/:token מחזיר את המתווך ששלח את הקישור (לא את בעל הנכס), ושום פרט מהנכס`, bs.status === 410 && bs.data.code === 'unavailable' && bs.data.broker?.name === B.name && bs.data.broker.phone === '972527770011' && JSON.stringify(Object.keys(bs.data).sort()) === '["broker","code","error"]' && !SECRET.test(bs.text) && !bs.text.includes(A.name) && !/media|photos|price|street/.test(bs.text), bs.text)
  }
  await s.call(LISTING(r.id), { method: 'POST', token, body: { status: 'active' } })
  const okAgain = await s.call(`/api/community/posts/${rPost.id}/buyer-share`, { method: 'POST', token, body: {} })
  const seenAgain = await s.call(`/api/community/posts/${rPost.id}/comments`, { token: tokenB })
  check('סבב 2: אחרי חזרה לאקטואלי שוב אפשר ליצור קישור שיתוף, ומתווך אחר שוב רואה את התגובות', okAgain.status === 200 && seenAgain.status === 200 && seenAgain.data.comments.length === 1, [okAgain.status, seenAgain.status])

  // ---- 5. a property from before the migration: the real file runs on an old database
  shift = 0
  const old = makeServer(OLD_SCHEMA)
  old.member(A)
  const cols = old.db.prepare('PRAGMA table_info(properties)').all().map((c) => c.name)
  check('מיגרציה: המסד הישן של הבדיקה באמת בלי ארבע העמודות', !cols.includes('listing_status') && !cols.includes('last_active_at') && cols.includes('status') && cols.includes('external_id'), cols.slice(-6))
  const long = Date.now() - 200 * DAY
  old.db.prepare("INSERT INTO properties (id, member_id, deal_type, city_name, street_name, price, status, created_at, updated_at) VALUES ('oldprop1', ?, 'sale', 'חיפה', 'הגליל', 1500000, 'tour', ?, ?)").run(A.id, long, long)
  old.db.prepare("INSERT INTO community_posts (id, member_id, property_id, topic, title, city, created_at, updated_at) VALUES ('0ld0000000000001', ?, 'oldprop1', 'coop', 'נכס ותיק', 'חיפה', ?, ?)").run(A.id, long, long)
  const leadsBefore = JSON.stringify(old.rows('leads')) + JSON.stringify(old.rows('members'))
  old.db.exec(MIGRATION)
  const row = old.prop('oldprop1')
  check('מיגרציה: נכס קיים מקבל active ו-last_active_at של מועד ההרצה (לא תאריך הפרסום)', row.listing_status === 'active' && Math.abs(row.last_active_at - realNow()) < 5000 && row.stale_reminder_sent_at === null && row.auto_removed_at === null, row)
  check('מיגרציה: העמודה status, המחיר והתאריכים של הנכס לא השתנו, וטבלאות leads ו-members לא נגעו', row.status === 'tour' && row.price === 1500000 && row.created_at === long && JSON.stringify(old.rows('leads')) + JSON.stringify(old.rows('members')) === leadsBefore && !/\bleads\b|\bmembers\b/.test(MIGRATION.replace(/--.*$/gm, '')))
  const day0 = await staleSweep(old.env, Date.now())
  check('יום השחרור: נכס ותיק (פורסם לפני 200 יום) לא מקבל תזכורת ולא יורד', day0.reminded === 0 && day0.removed === 0 && old.prop('oldprop1').listing_status === 'active', day0)
  const day29 = await staleSweep(old.env, Date.now() + 29 * DAY)
  const day30 = await staleSweep(old.env, Date.now() + 30 * DAY + 60_000)
  check('נכס ותיק: 29 יום אחרי המיגרציה עדיין שקט, ו-30 יום אחריה תזכורת אחת', day29.reminded === 0 && day30.reminded === 1 && day30.removed === 0, [day29, day30])
  check('המיגרציה לא נוגעת בפוסטים: שום פוסט לא נמחק ולא שונה', old.rows('community_posts').length === 1 && old.postRow('0ld0000000000001').deleted_at === null && old.postRow('0ld0000000000001').updated_at === long)
  check('קבועים: 30 יום עד התזכורת ו-14 יום נוספים עד ההורדה', STALE_AFTER === 30 * DAY && REMOVE_AFTER === 14 * DAY)
  void postsBefore
  void quiet
  shift = 0
}

// ================================================================ the screens
// the picture of every property in this check: a quiet drawing, made here
const PIC = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#dfeee6"/><stop offset="1" stop-color="#b9d8c8"/></linearGradient></defs><rect width="800" height="450" fill="url(#g)"/><path d="M330 280v-70l70-55 70 55v70h-45v-45h-50v45z" fill="#0f7a4d" opacity=".55"/></svg>'
/** a browser of its own. `who`: 'member' (signed in as A on the server above), 'demo', or 'guest' (nobody) */
async function device(s, { who = 'member', token = '', vp = PHONE, mode = 'day', me = A } = {}) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  page.errors = []
  page.calls = []
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  page.on('dialog', (d) => {
    page.errors.push('dialog: ' + d.message())
    void d.dismiss()
  })
  await page.setRequestInterception(true)
  page.on('request', async (req) => {
    const url = new URL(req.url())
    if (url.pathname.startsWith('/api/media/') && req.method() !== 'OPTIONS') return req.respond({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: PIC }).catch(() => {})
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    const method = req.method()
    if (method !== 'OPTIONS') page.calls.push({ method, path: url.pathname, body: req.postData() ?? '' })
    if (!s) return req.respond({ status: 503, body: '{}' }).catch(() => {})
    const res = await s.fetch(new Request(req.url(), { method, headers: req.headers(), ...(req.postData() ? { body: req.postData() } : {}) }))
    const headers = {}
    res.headers.forEach((v, k) => (headers[k] = v))
    return req.respond({ status: res.status, headers, body: await res.text() }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.who === 'demo') localStorage.setItem('nadlanup-demo-v1', '1')
    if (o.who === 'member') localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: o.token, member: o.me, staff: null }))
    if (o.who !== 'guest') localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
  }, { who, mode, token, me: { ...me, work: 'solo', office_name: '', cities: ['חיפה'], areas: '', status: 'approved', license_status: '', registry_name: '' } })
  page.go = async (path, ms = 1500) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
    await wait(ms)
  }
  page.sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  /** a press on the first one of these that is on the screen */
  page.tap = async (sel) => {
    await page.waitForFunction((q) => [...document.querySelectorAll(q)].some((e) => e.getClientRects().length), { timeout: 10000 }, sel)
    await page.evaluate((q) => [...document.querySelectorAll(q)].find((e) => e.getClientRects().length).click(), sel)
  }
  page.gotIt = () => page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'הבנתי' && b.getClientRects().length)?.click())
  return page
}
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` })
const until = async (fn, ms = 7000) => {
  const end = realNow() + ms
  for (;;) {
    const v = await fn()
    if (v || realNow() > end) return v
    await sleep(150)
  }
}
/** the card of the board that carries this title */
const cardOf = (page, title) =>
  page.evaluate((t) => {
    const card = [...document.querySelectorAll('[data-card]')].find((c) => c.querySelector('h3')?.innerText.trim() === t)
    if (!card) return null
    const r = card.getBoundingClientRect()
    return {
      listing: card.dataset.listing,
      tag: card.querySelector('[data-listing-tag]')?.innerText.trim() ?? '',
      warn: card.querySelector('[data-stale] .ls-warn')?.innerText.trim() ?? '',
      why: card.querySelector('.ls-why')?.innerText.trim() ?? '',
      acts: [...card.querySelectorAll('[data-stale-acts] button')].map((b) => b.innerText.trim()),
      tall: Math.min(...[...card.querySelectorAll('.ls button')].map((b) => b.getBoundingClientRect().height)),
      on: card.querySelector('.ls-opt.is-on')?.innerText.trim() ?? '',
      opts: [...card.querySelectorAll('.ls-opt')].map((b) => b.innerText.trim()),
      off: !!card.querySelector('[data-off-feed]'),
      removed: card.querySelector('[data-removed]')?.innerText ?? '',
      over: Math.round(Math.max(0, r.right - window.innerWidth, -r.left)),
      inner: card.scrollWidth - card.clientWidth,
    }
  }, title)
const pressOn = (page, title, sel) =>
  page.evaluate((t, q) => {
    const card = [...document.querySelectorAll('[data-card]')].find((c) => c.querySelector('h3')?.innerText.trim() === t)
    const b = card?.querySelector(q)
    b?.scrollIntoView({ block: 'center' })
    b?.click()
    return !!b
  }, title, sel)
const feedTitles = (page) => page.$$eval('article.fb', (els) => els.map((e) => e.querySelector('.fb-prop h3, .fb-embed h3, h3')?.innerText.trim() ?? e.innerText.slice(0, 40)))
const CRM = '/app/crm?v=properties'
const T = { stale: 'דירה ישנה בהגליל', fresh: 'דירה חדשה בנשיא', frozen: 'דירה מוקפאת במוריה', sold: 'דירה שנמכרה בחורב', down: 'דירה שירדה בטשרניחובסקי', other: 'דירה של מתווך אחר', rent: 'דירה להשכרה בגפן' }

async function screens(vp, mode, tag) {
  const t = (name) => `${tag}: ${name}`
  shift = 0
  const { s, token, tokenB } = await signed()
  const mk = async (title, street, tok = token) => (await s.call('/api/crm/properties', { method: 'POST', token: tok, body: propBody({ title, street_name: street }) })).data.property
  const publish = async (p, tok = token) => (await s.call('/api/community/posts', { method: 'POST', token: tok, body: postBody(p, { show_image: false }) })).data.post
  const P = {}
  const posts = {}
  for (const [k, street] of [['stale', 'הגליל'], ['fresh', 'הנשיא'], ['frozen', 'מוריה'], ['sold', 'חורב'], ['down', 'טשרניחובסקי']]) {
    P[k] = await mk(T[k], street)
    posts[k] = await publish(P[k])
  }
  P.rent = (await s.call('/api/crm/properties', { method: 'POST', token, body: propBody({ title: T.rent, street_name: 'הגפן', deal_type: 'rent', price: 5200 }) })).data.property
  posts.rent = await publish(P.rent)
  // a link another broker sent a buyer while the property was still offered
  const share = (await s.call(`/api/community/posts/${posts.fresh.id}/buyer-share`, { method: 'POST', token: tokenB, body: {} })).data
  P.other = await mk(T.other, 'הגפן', tokenB)
  posts.other = await publish(P.other, tokenB)
  await s.call(`/api/community/posts/${posts.frozen.id}/comments`, { method: 'POST', token: tokenB, body: { body: 'יש לי קונה' } })
  await s.call(LISTING(P.frozen.id), { method: 'POST', token, body: { status: 'frozen' } })
  await s.call(LISTING(P.sold.id), { method: 'POST', token, body: { status: 'sold' } })
  await s.call(LISTING(P.rent.id), { method: 'POST', token, body: { status: 'sold' } })
  // 31 quiet days for one, and a reminder nobody answered for 14 days for another: the daily run does the rest
  s.set(P.stale.id, { last_active_at: Date.now() - 31 * DAY })
  s.set(P.down.id, { last_active_at: Date.now() - 46 * DAY, stale_reminder_sent_at: Date.now() - 14 * DAY - 60_000 })
  const run = await staleSweep(s.env, Date.now())
  check(t('הריצה היומית: תזכורת אחת ונכס אחד שירד'), run.reminded === 1 && run.removed === 1, run)

  const page = await device(s, { token, vp, mode })

  // ---- 1. the board of the CRM: the filter and the cards
  await page.go(CRM, 2400)
  await page.gotIt()
  await page.waitForSelector('[data-listing-filter]', { timeout: 15000 }).catch(() => {})
  await until(async () => (await page.$$('[data-card]')).length === 6)
  const chips = await page.$$eval('[data-listing-filter] [data-listing-pick]', (els) => els.map((e) => [e.dataset.listingPick, e.innerText.replace(/\s+/g, ' ').trim(), e.getAttribute('aria-pressed')]))
  check(t('סבב 2, CRM: סינון לפי סטטוס - הכול / אקטואלי / מוקפא / "נמכר / הושכר", עם המספרים'), JSON.stringify(chips) === JSON.stringify([['all', 'הכול 6', 'true'], ['active', 'אקטואלי 2', 'false'], ['frozen', 'מוקפא 2', 'false'], ['sold', 'נמכר / הושכר 2', 'false']]), chips)
  const stale = await cardOf(page, T.stale)
  check(t('CRM: בכרטיס של נכס שקט - "יירד מהפיד בעוד 14 ימים", השאלה ו-3 הכפתורים'), stale?.warn === 'יירד מהפיד בעוד 14 ימים' && /לא הוקפץ 30 יום/.test(stale.why) && stale.acts.join('|') === 'הנכס עדיין אקטואלי|להקפיא|נמכר', stale)
  check(t('CRM: בכל כרטיס בורר סטטוס עם שלוש האפשרויות, והנוכחית מסומנת'), stale?.opts.join('|') === 'אקטואלי|מוקפא|נמכר' && stale.on === 'אקטואלי' && (await cardOf(page, T.frozen))?.on === 'מוקפא' && (await cardOf(page, T.sold))?.on === 'נמכר', stale?.opts)
  const frozen = await cardOf(page, T.frozen)
  const sold = await cardOf(page, T.sold)
  check(t('CRM: תגית "מוקפא" ותגית "נמכר" על הכרטיסים, והם מסומנים "לא מוצג בפיד"'), frozen?.tag === 'מוקפא' && sold?.tag === 'נמכר' && frozen.off && sold.off && !stale.tag && !stale.off, [frozen, sold])
  const down = await cardOf(page, T.down)
  check(t('CRM: נכס שירד אוטומטית - מוקפא, עם ההסבר ועם "להחזיר לפיד"'), down?.tag === 'מוקפא' && /ירד מהפיד כי לא הוקפץ\. אפשר להחזיר אותו בלחיצה אחת\./.test(down.removed) && /להחזיר לפיד/.test(down.removed), down)
  check(t(`CRM: הכפתורים בגובה נוח למגע (${vp.isMobile ? 44 : 40} לפחות), ושום כרטיס לא חורג לרוחב`), Math.min(stale.tall, frozen.tall) >= (vp.isMobile ? 43.5 : 39.5) && (await page.sideways()) <= 1 && stale.over === 0 && stale.inner <= 1, [stale.tall, frozen.tall, await page.sideways(), stale.over, stale.inner])
  const colours = await page.evaluate(() => {
    const c = (q) => getComputedStyle(document.querySelector(q)).color
    return { frozen: c('[data-listing-tag="frozen"]'), sold: c('[data-listing-tag="sold"]'), warn: c('.ls-warn'), mode: document.documentElement.dataset.mode }
  })
  check(t('צבעים: מוקפא באפור, נמכר בכתום-זהב, האזהרה בצהוב עדין, שלושה צבעים שונים'), new Set([colours.frozen, colours.sold, colours.warn]).size === 3 && colours.mode === mode, colours)
  await page.evaluate((title) => [...document.querySelectorAll('[data-card]')].find((c) => c.querySelector('h3')?.innerText.trim() === title)?.querySelector('.ls')?.scrollIntoView({ block: 'center' }), T.stale)
  await wait(350)
  await page.gotIt()
  await wait(500)
  await shot(page, `${tag}-1-crm-card`)

  // ---- round 2: a frozen or sold card has no sharing and no price button, and a rental says "הושכר"
  const acts = (title) =>
    page.evaluate((x) => {
      const card = [...document.querySelectorAll('[data-card]')].find((c) => c.querySelector('h3')?.innerText.trim() === x)
      const has = (q) => !!card?.querySelector(q)
      return { price: has('[data-act="update-price"]'), wa: has('[data-act="send-to-buyer"]'), owner: has('[data-act="owner-link"]'), note: card?.querySelector('[data-off-note]')?.innerText.trim() ?? '', text: card?.innerText ?? '', tag: card?.querySelector('[data-listing-tag]')?.innerText.trim() ?? '', opts: [...(card?.querySelectorAll('.ls-opt') ?? [])].map((b) => b.innerText.trim()), on: card?.querySelector('.ls-opt.is-on')?.innerText.trim() ?? '' }
    }, title)
  const NOTE = 'הנכס לא מוצג בפיד. כדי לשתף אותו, יש להחזיר אותו לאקטואלי.'
  const aOn = await acts(T.stale)
  const aFrozen = await acts(T.frozen)
  const aSold = await acts(T.sold)
  check(t('סבב 2, CRM: בנכס אקטואלי יש "עדכון מחיר", "שיתוף בוואטסאפ" ו"הוכחת פרסום לבעל הנכס", ואין שורת הסבר'), aOn.price && aOn.wa && aOn.owner && !aOn.note, aOn)
  for (const [word, a] of [['מוקפא', aFrozen], ['נמכר', aSold]])
    check(t(`סבב 2, CRM: בנכס ${word} שלושת הכפתורים מוסתרים, ובמקומם שורת ההסבר`), !a.price && !a.wa && !a.owner && a.note === NOTE && !/שיתוף בוואטסאפ|הוכחת פרסום|עדכון מחיר/.test(a.text), a)
  const aRent = await acts(T.rent)
  check(t('סבב 2, השכרה: התגית והבורר אומרים "הושכר", ובנכס למכירה נשאר "נמכר"'), aRent.tag === 'הושכר' && aRent.opts.join('|') === 'אקטואלי|מוקפא|הושכר' && aRent.on === 'הושכר' && aSold.tag === 'נמכר' && aSold.opts.join('|') === 'אקטואלי|מוקפא|נמכר' && s.prop(P.rent.id).listing_status === 'sold', [aRent.tag, aRent.opts, aSold.tag])
  await page.evaluate((x) => [...document.querySelectorAll('[data-card]')].find((c) => c.querySelector('h3')?.innerText.trim() === x)?.querySelector('[data-off-note]')?.scrollIntoView({ block: 'center' }), T.frozen)
  await wait(450)
  if (process.env.DEBUG108) print('DBG ' + JSON.stringify(await page.evaluate((x) => { const card = [...document.querySelectorAll('[data-card]')].find((c) => c.querySelector('h3')?.innerText.trim() === x); const walk = (el, d) => [...el.children].flatMap((c) => [[d, c.tagName, c.className.toString().slice(0, 40), Math.round(c.getBoundingClientRect().height)], ...(d < 2 ? walk(c, d + 1) : [])]); return [Math.round(card.getBoundingClientRect().height), getComputedStyle(card).minHeight, getComputedStyle(card).display, walk(card, 0)] }, T.frozen)))
  await shot(page, `${tag}-r2-2-crm-frozen`)
  await page.evaluate((x) => [...document.querySelectorAll('[data-card]')].find((c) => c.querySelector('h3')?.innerText.trim() === x)?.querySelector('.ls')?.scrollIntoView({ block: 'center' }), T.rent)
  await wait(450)
  await shot(page, `${tag}-r2-3-rent`)
  // the window of a frozen property
  await pressOn(page, T.frozen, '[data-act="open-details"]')
  await page.waitForSelector('[data-details]', { visible: true, timeout: 8000 }).catch(() => {})
  await wait(500)
  const fw = await page.evaluate(() => {
    const d = document.querySelector('[data-details]')
    const fab = document.querySelector('.ifab')
    const r = fab?.getBoundingClientRect()
    const top = r && r.width && getComputedStyle(fab).visibility !== 'hidden' ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null
    return { send: !!d?.querySelector('[data-act="pd-send"]'), view: !!d?.querySelector('[data-act="pd-view"]'), price: !!d?.querySelector('[data-act="update-price"]'), note: d?.querySelector('[data-off-note]')?.innerText.trim() ?? '', fabOver: !!top?.closest('.ifab'), side: d ? d.closest('.modal').scrollWidth - d.closest('.modal').clientWidth : 99 }
  })
  check(t('סבב 2, חלון פרטי הנכס המוקפא: בלי "שיתוף לקונה", בלי "עדכון מחיר", עם שורת ההסבר'), !fw.send && !fw.view && !fw.price && fw.note === NOTE && fw.side <= 1, fw)
  check(t('סבב 2, כפתור צף: לא מכסה שום דבר כשחלון פתוח'), !fw.fabOver, fw)
  await page.keyboard.press('Escape')
  await wait(500)
  await page.evaluate(() => document.querySelector('[data-listing-filter]')?.scrollIntoView({ block: 'start' }))
  await page.tap('[data-listing-pick="frozen"]')
  await wait(500)
  const only = await page.$$eval('[data-card]', (els) => els.map((e) => e.dataset.listing))
  check(t('CRM: הסינון "מוקפא" מציג רק את שני המוקפאים'), only.length === 2 && only.every((x) => x === 'frozen'), only)
  await page.evaluate(() => {
    document.querySelector('[data-listing-filter]')?.scrollIntoView({ block: 'start' })
    window.scrollBy(0, -150)
  })
  await wait(400)
  await shot(page, `${tag}-1b-crm-filter`)
  await page.tap('[data-listing-pick="sold"]')
  await wait(400)
  check(t('CRM: הסינון "נמכר / הושכר" מציג רק את הנמכר ואת המושכר'), (await page.$$eval('[data-card]', (els) => els.map((e) => e.dataset.listing))).join() === 'sold,sold')

  // ---- sold -> active asks first
  await pressOn(page, T.sold, '[data-act="ls-set-active"]')
  await page.waitForSelector('[data-confirm="listing-back"]', { visible: true, timeout: 8000 }).catch(() => {})
  await wait(350)
  const ask = await page.evaluate(() => document.querySelector('[data-confirm="listing-back"]')?.closest('.modal')?.innerText ?? '')
  check(t('נמכר -> אקטואלי: קודם פופ-אפ אישור, ועדיין לא יצאה בקשה'), /להחזיר את הנכס לאקטואלי\?/.test(ask) && s.prop(P.sold.id).listing_status === 'sold', ask.slice(0, 200))
  await page.tap('[data-confirm="listing-back"] [data-act="confirm-no"]')
  await wait(500)
  check(t('נמכר -> אקטואלי: "להשאיר כנמכר" לא משנה דבר'), s.prop(P.sold.id).listing_status === 'sold' && !(await page.$('[data-confirm="listing-back"]')))
  await pressOn(page, T.sold, '[data-act="ls-set-active"]')
  await page.waitForSelector('[data-confirm="listing-back"]', { visible: true, timeout: 8000 }).catch(() => {})
  await wait(300)
  await page.tap('[data-confirm="listing-back"] [data-act="confirm-yes"]')
  await until(() => s.prop(P.sold.id).listing_status === 'active')
  check(t('נמכר -> אקטואלי: אחרי אישור הנכס אקטואלי בשרת, ושוב בפיד של מתווך אחר'), s.prop(P.sold.id).listing_status === 'active' && (await s.call('/api/community/posts', { token: tokenB })).data.posts.some((x) => x.id === posts.sold.id))
  await page.tap('[data-listing-pick="all"]')
  await wait(500)

  // ---- frozen -> active is one press; active -> frozen from the card
  await pressOn(page, T.frozen, '[data-act="ls-set-active"]')
  await until(() => s.prop(P.frozen.id).listing_status === 'active')
  await wait(500)
  const thawed = await cardOf(page, T.frozen)
  const feedB = (await s.call('/api/community/posts', { token: tokenB })).data.posts
  check(t('מוקפא -> אקטואלי בלחיצה אחת, בלי פופ-אפ: התגית יורדת מהכרטיס'), s.prop(P.frozen.id).listing_status === 'active' && thawed?.on === 'אקטואלי' && !thawed.tag && !thawed.off && !(await page.$('[data-confirm="listing-back"]')), thawed)
  check(t('מוקפא -> אקטואלי: אותו פוסט חוזר לפיד עם התגובה שלו, והספירה מתאפסת'), feedB.find((x) => x.id === posts.frozen.id)?.comments_count === 1 && Math.abs(s.prop(P.frozen.id).last_active_at - Date.now()) < 20000, feedB.map((x) => x.id))
  await pressOn(page, T.fresh, '[data-act="ls-set-frozen"]')
  await until(() => s.prop(P.fresh.id).listing_status === 'frozen')
  await wait(500)
  check(t('אקטואלי -> מוקפא מהכרטיס: נשמר בשרת, והתגית מופיעה'), s.prop(P.fresh.id).listing_status === 'frozen' && (await cardOf(page, T.fresh))?.tag === 'מוקפא' && s.postRow(posts.fresh.id).deleted_at === null, await cardOf(page, T.fresh))
  await pressOn(page, T.fresh, '[data-act="ls-set-active"]')
  await until(() => s.prop(P.fresh.id).listing_status === 'active')

  // ---- the window of the property
  await pressOn(page, T.stale, '[data-act="open-details"]')
  await page.waitForSelector('[data-details]', { visible: true, timeout: 8000 }).catch(() => {})
  await wait(500)
  const win = await page.evaluate(() => {
    const d = document.querySelector('[data-details]')
    const m = d?.closest('.modal')
    return { warn: d?.querySelector('.ls-warn')?.innerText.trim(), acts: [...(d?.querySelectorAll('[data-stale-acts] button') ?? [])].map((b) => b.innerText.trim()), opts: [...(d?.querySelectorAll('.ls-opt') ?? [])].map((b) => b.innerText.trim()), side: m ? m.scrollWidth - m.clientWidth : 99 }
  })
  check(t('חלון פרטי הנכס: האזהרה, 3 הכפתורים ובורר הסטטוס, בלי גלילה לרוחב'), win.warn === 'יירד מהפיד בעוד 14 ימים' && win.acts.length === 3 && win.opts.join('|') === 'אקטואלי|מוקפא|נמכר' && win.side <= 1, win)
  await page.evaluate(() => document.querySelector('[data-details] .ls')?.scrollIntoView({ block: 'center' }))
  await wait(300)
  await shot(page, `${tag}-1c-crm-details`)
  await page.keyboard.press('Escape')
  await wait(500)

  // ---- 2. the feed: my post with the warning, the bell and its window
  await page.go('/app/community', 2800)
  await page.gotIt()
  await wait(400)
  const feed = await page.evaluate((titles) => {
    const all = [...document.querySelectorAll('article.fb')]
    const has = (x) => all.some((a) => a.textContent.includes(x))
    const mine = all.find((a) => a.textContent.includes(titles.stale))
    const line = mine?.querySelector('[data-post-stale]')
    return {
      stale: has(titles.stale),
      down: has(titles.down),
      other: has(titles.other),
      line: line?.querySelector('.ls-warn')?.textContent.trim(),
      still: line?.querySelector('[data-act="ls-still"]')?.textContent.trim(),
      lines: document.querySelectorAll('[data-post-stale]').length,
      bell: document.querySelector('[data-act="open-notices"] .bell-count, .bell .bell-count')?.innerText.trim(),
      side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      over: line ? Math.round(Math.max(0, line.getBoundingClientRect().right - window.innerWidth, -line.getBoundingClientRect().left)) : 99,
    }
  }, T)
  check(t('פיד: בפוסט שלי מופיע "יירד מהפיד בעוד 14 ימים" עם "הנכס עדיין אקטואלי", ורק בפוסט הזה'), feed.stale && feed.line === 'יירד מהפיד בעוד 14 ימים' && feed.still === 'הנכס עדיין אקטואלי' && feed.lines === 1, feed)
  check(t('פיד: נכס שירד אוטומטית לא מוצג בפיד, ופוסט של מתווך אחר מוצג'), !feed.down && feed.other, feed)
  check(t('פיד: הפעמון סופר את שתי ההתראות, ואין גלילה לרוחב'), feed.bell === '2' && feed.side <= 1 && feed.over === 0, feed)
  // the cards below the screen take their real height only when they come near it: twice, so the post stays in place
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => document.querySelector('[data-post-stale]')?.closest('article')?.scrollIntoView({ block: 'center' }))
    await wait(450)
  }
  await page.evaluate(() => document.querySelector('[data-post-stale]')?.scrollIntoView({ block: 'center' }))
  await wait(450)
  await shot(page, `${tag}-3-feed-post`)
  if (vp.isMobile) {
    // round 2: the last post of the feed scrolls clear of the floating button
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await wait(350)
    }
    const end = await page.evaluate(() => {
      const fab = document.querySelector('.ifab')
      const f = fab.getBoundingClientRect()
      const shown = f.width > 0 && getComputedStyle(fab).visibility !== 'hidden' && getComputedStyle(fab).opacity !== '0'
      const last = [...document.querySelectorAll('article.fb')].filter((e) => e.getClientRects().length).pop()
      const hit = [...(last?.querySelectorAll('button, a') ?? [])].filter((b) => {
        const r = b.getBoundingClientRect()
        return r.width && r.bottom > f.top && r.top < f.bottom && r.right > f.left && r.left < f.right
      })
      return { shown, fabTop: Math.round(f.top), lastBottom: Math.round(last?.getBoundingClientRect().bottom ?? -1), hit: hit.map((b) => b.innerText.trim() || b.getAttribute('aria-label')), buttons: last?.querySelectorAll('button, a').length ?? 0 }
    })
    check(t('סבב 2, כפתור צף: נשאר על המסך, ובסוף הפיד הוא לא מכסה שום כפתור של הפוסט האחרון'), end.shown && end.buttons > 2 && end.hit.length === 0 && end.lastBottom <= end.fabTop, end)
    await shot(page, `${tag}-r2-5-feed-fab`)
    // and "שיתוף לקונה" of my own post can be brought above it
    const mineBtn = await page.evaluate((title) => {
      const a = [...document.querySelectorAll('article.fb')].find((x) => x.textContent.includes(title))
      const b = a?.querySelector('[data-act="buyer-share"]')
      b?.scrollIntoView({ block: 'center' })
      const f = document.querySelector('.ifab').getBoundingClientRect()
      const r = b?.getBoundingClientRect()
      return r ? { free: !(r.bottom > f.top && r.top < f.bottom && r.right > f.left && r.left < f.right), top: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('[data-act]')?.dataset.act } : null
    }, T.stale)
    check(t('סבב 2, כפתור צף: "שיתוף לקונה" בפוסט שלי נלחץ בלי שהכפתור הצף מכסה אותו'), mineBtn?.free && mineBtn.top === 'buyer-share', mineBtn)
  }
  const otherSees = await device(s, { token: tokenB, vp, mode, me: B })
  await otherSees.go('/app/community', 2600)
  const theirs = await otherSees.evaluate((titles) => ({ text: document.querySelector('#root').textContent, lines: document.querySelectorAll('[data-post-stale]').length, stale: document.querySelector('#root').textContent.includes(titles.stale), down: document.querySelector('#root').textContent.includes(titles.down) }), T)
  check(t('פיד של מתווך אחר: רואה את הנכס השקט בלי שורת האזהרה, ולא רואה את הנכס שירד'), theirs.stale && !theirs.down && theirs.lines === 0 && !/יירד מהפיד/.test(theirs.text), [theirs.stale, theirs.down, theirs.lines])
  await otherSees.browserContext().close()

  if (!vp.isMobile) {
    const side = await page.evaluate(() => {
      const box = [...document.querySelectorAll('[data-listing-notices]')].find((b) => !b.closest('.modal') && b.getClientRects().length)
      const r = box?.getBoundingClientRect()
      return box ? { text: box.innerText, n: box.querySelectorAll('[data-notice]').length, inner: Math.max(...[...box.querySelectorAll('li')].map((li) => li.scrollWidth - li.clientWidth)), out: Math.round(Math.max(0, r.right - window.innerWidth, -r.left)), acts: box.querySelectorAll('[data-stale-acts] button').length } : null
    })
    check(t('דסקטופ: שתי ההתראות מופיעות גם בעמודת הצד של הפיד, עם הכפתורים ובלי חריגה'), side?.n === 2 && side.acts === 3 && side.inner <= 1 && side.out === 0 && /הנכס שלך ברחוב הגליל, חיפה לא הוקפץ/.test(side.text) && /הנכס ברחוב טשרניחובסקי, חיפה ירד/.test(side.text), side)
  }
  await page.tap('[data-act="open-notices"], .fbx-round.bell')
  await page.waitForSelector('.modal [data-listing-notices]', { visible: true, timeout: 8000 }).catch(() => {})
  await wait(500)
  const bell = await page.evaluate(() => {
    const box = document.querySelector('.modal [data-listing-notices]')
    const m = box?.closest('.modal')
    const st = box?.querySelector('[data-notice="stale"]')
    const rm = box?.querySelector('[data-notice="removed"]')
    return {
      stale: st?.querySelector('p')?.innerText.trim(),
      acts: [...(st?.querySelectorAll('[data-stale-acts] button') ?? [])].map((b) => b.innerText.trim()),
      tall: Math.min(...[...(st?.querySelectorAll('button') ?? [])].map((b) => b.getBoundingClientRect().height)),
      removed: rm?.querySelector('p')?.innerText.trim(),
      back: rm?.querySelector('[data-act="ls-return"]')?.innerText.trim(),
      side: m ? m.scrollWidth - m.clientWidth : 99,
      all: box?.innerText ?? '',
    }
  })
  check(t('התראת 30 יום: "הנכס שלך ברחוב הגליל, חיפה לא הוקפץ 30 יום. הוא עדיין רלוונטי?"'), bell.stale === 'הנכס שלך ברחוב הגליל, חיפה לא הוקפץ 30 יום. הוא עדיין רלוונטי?', bell.stale)
  check(t('התראת 30 יום: 3 הכפתורים - "הנכס עדיין אקטואלי", "להקפיא", "נמכר", בגובה 44 לפחות'), bell.acts.join('|') === 'הנכס עדיין אקטואלי|להקפיא|נמכר' && bell.tall >= 43.5, [bell.acts, bell.tall])
  check(t('התראת ההורדה: "הנכס ברחוב טשרניחובסקי, חיפה ירד מהפיד כי לא הוקפץ. אפשר להחזיר אותו בלחיצה אחת."'), bell.removed === 'הנכס ברחוב טשרניחובסקי, חיפה ירד מהפיד כי לא הוקפץ. אפשר להחזיר אותו בלחיצה אחת.' && bell.back === 'להחזיר לפיד', [bell.removed, bell.back])
  check(t('ההתראות: בלי מספר בית או דירה, בלי שם ובלי טלפון של בעל הנכס, ובלי גלילה לרוחב'), !/\b20\b|דירה 7|משה אברהמי|8887766/.test(bell.all) && bell.side <= 1, bell.all.slice(0, 300))
  await shot(page, `${tag}-r2-1-notice`)

  // ---- "להחזיר לפיד" from the bell, then "הנכס עדיין אקטואלי"
  await page.tap('.modal [data-notice="removed"] [data-act="ls-return"]')
  await until(() => s.prop(P.down.id).listing_status === 'active')
  await wait(600)
  check(t('"להחזיר לפיד" מההתראה: הנכס שוב אקטואלי, auto_removed_at התנקה, וההתראה נעלמה'), s.prop(P.down.id).listing_status === 'active' && s.prop(P.down.id).auto_removed_at === null && !(await page.$('[data-notice="removed"]')))
  const liftedBefore = s.postRow(posts.stale.id).bumped_at
  await page.tap('.modal [data-notice="stale"] [data-act="ls-still"]')
  await until(() => s.prop(P.stale.id).stale_reminder_sent_at === null)
  await wait(700)
  check(t('"הנכס עדיין אקטואלי" מההתראה: הספירה מתאפסת, הפוסט מוקפץ, וההתראה נעלמת'), s.prop(P.stale.id).stale_reminder_sent_at === null && Math.abs(s.prop(P.stale.id).last_active_at - Date.now()) < 20000 && (s.postRow(posts.stale.id).bumped_at ?? 0) > (liftedBefore ?? 0) && !(await page.$('[data-notice="stale"]')), [s.prop(P.stale.id).stale_reminder_sent_at, s.postRow(posts.stale.id).bumped_at])
  await page.keyboard.press('Escape')
  await wait(600)
  const afterStill = await page.evaluate((titles) => ({ lines: document.querySelectorAll('[data-post-stale]').length, down: [...document.querySelectorAll('article.fb')].some((a) => a.textContent.includes(titles.down)), bell: document.querySelector('.bell .bell-count')?.innerText.trim() ?? '' }), T)
  check(t('אחרי התשובה: שורת האזהרה ירדה מהפוסט, הנכס שהוחזר שוב בפיד, והפעמון התרוקן'), afterStill.lines === 0 && afterStill.down && afterStill.bell === '', afterStill)

  // ---- the menu "..." of my post
  const deletes = () => page.calls.filter((c) => c.method === 'DELETE' && c.path.startsWith('/api/community/posts/')).length
  const menu = await page.evaluate((title) => {
    const a = [...document.querySelectorAll('article.fb')].find((x) => x.textContent.includes(title))
    a?.scrollIntoView({ block: 'center' })
    a?.querySelector('.fb-menu > button')?.click()
    return !!a
  }, T.fresh)
  await wait(450)
  const items = await page.$$eval('.fb-pop [role="menuitem"]', (els) => els.map((e) => e.innerText.trim()))
  check(t('תפריט "..." בפוסט שלי: "להקפיא את הנכס" ו"סימון כנמכר"'), menu && items.includes('להקפיא את הנכס') && items.includes('סימון כנמכר'), items)
  await page.evaluate(() => [...document.querySelectorAll('.fb-pop [role="menuitem"]')].find((e) => e.innerText.trim() === 'להקפיא את הנכס')?.click())
  await until(() => s.prop(P.fresh.id).listing_status === 'frozen')
  await wait(900)
  const gone = await page.evaluate((title) => [...document.querySelectorAll('article.fb')].some((a) => a.textContent.includes(title)), T.fresh)
  check(t('הקפאה מהתפריט: הפוסט יורד מהפיד שלי, אבל לא נמחק בשרת (אין בקשת מחיקה, deleted_at ריק)'), !gone && s.prop(P.fresh.id).listing_status === 'frozen' && s.postRow(posts.fresh.id).deleted_at === null && deletes() === 0, [gone, s.postRow(posts.fresh.id).deleted_at, deletes()])
  // a post of another broker has no such lines in its menu
  await page.evaluate((title) => [...document.querySelectorAll('article.fb')].find((x) => x.textContent.includes(title))?.querySelector('.fb-menu > button')?.click(), T.other)
  await wait(400)
  check(t('תפריט "..." בפוסט של מתווך אחר: בלי שינוי סטטוס'), !(await page.$$eval('.fb-pop [role="menuitem"]', (els) => els.map((e) => e.innerText.trim()))).some((x) => /להקפיא|נמכר/.test(x)))
  await page.go('/app/community', 2600)
  await page.gotIt()
  check(t('אחרי טעינה מחדש: הפוסט המוקפא עדיין לא בפיד, ועדיין לא נמחק'), !(await page.evaluate((title) => [...document.querySelectorAll('article.fb')].some((a) => a.textContent.includes(title)), T.fresh)) && s.postRow(posts.fresh.id).deleted_at === null && deletes() === 0 && s.rows('community_posts').every((r) => r.deleted_at === null))

  // ---- 4. the public pages of a property that is no longer offered: for buyers, so nothing leads to the community
  await s.call(LISTING(P.sold.id), { method: 'POST', token, body: { status: 'sold' } })
  const guest = await device(s, { who: 'guest', vp, mode })
  const HELLO = 'היי, ראיתי נכס שכבר לא זמין ואשמח לשמוע על נכסים דומים.'
  const offPage = () =>
    guest.evaluate(() => {
      const box = document.querySelector('[data-empty="unavailable"]')
      const ask = box?.querySelector('[data-act="ask-broker-off"]')
      return { h1: box?.querySelector('h1')?.innerText.trim(), broker: box?.querySelector('[data-off-broker] strong')?.innerText.trim() ?? '', seen: (() => { const el = box?.querySelector('[data-off-broker] strong'); if (!el) return 0; const n = (c) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number); const lum = (c) => { const [r, g, b] = n(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }; const a = lum(getComputedStyle(el).color); const b2 = lum(getComputedStyle(box).backgroundColor); return (Math.max(a, b2) + 0.05) / (Math.min(a, b2) + 0.05) })(), ask: ask?.innerText.trim() ?? '', href: ask?.getAttribute('href') ?? '', tall: ask?.getBoundingClientRect().height ?? 0, more: !!document.querySelector('[data-act="more-properties"]'), links: [...(document.querySelector('main')?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href')), text: document.querySelector('main')?.innerText ?? '', imgs: document.querySelectorAll('main img').length, side: document.documentElement.scrollWidth - document.documentElement.clientWidth, mode: document.documentElement.dataset.mode }
    })
  const clean = (x) => !/1,690,000|1690000|5,200|₪|חדרים|מ"ר|הנשיא|חורב|הגפן|נוף פתוח|משה אברהמי|8887766|\b20\b/.test(x.text) && x.imgs === 0 && x.side <= 1 && x.mode === mode
  const said = (x, phone) => {
    try {
      const u = new URL(x.href)
      return /wa\.me|whatsapp/.test(u.host) && x.href.includes(phone) && decodeURIComponent(u.search.replace(/\+/g, ' ')).includes(HELLO)
    } catch {
      return false
    }
  }
  for (const [name, path] of [['/p/:id של נכס מוקפא', `/p/${P.fresh.id}`], ['/p/:id של נכס שנמכר', `/p/${P.sold.id}`]]) {
    await guest.go(path, 1500)
    const pub = await offPage()
    check(t(`סבב 2, דף ציבורי ${name}: "הנכס כבר לא זמין", בלי "לנכסים נוספים בקהילה" ובלי שום קישור לקהילה`), pub.h1 === 'הנכס כבר לא זמין' && !pub.more && !/בקהילה/.test(pub.text) && pub.links.length === 1 && !pub.links.some((h) => /kehila|\/app/.test(h ?? '')), pub)
    check(t(`סבב 2, דף ציבורי ${name}: שם המתווך בעל הנכס וכפתור "לפנייה למתווך בוואטסאפ" עם ההודעה המוכנה`), pub.broker === A.name && pub.seen >= 4.5 && pub.ask === 'לפנייה למתווך בוואטסאפ' && said(pub, '972505550142') && pub.tall >= 44, [pub.broker, pub.seen, pub.ask, pub.href, pub.tall])
    check(t(`דף ציבורי ${name}: בלי מחיר, בלי תמונות, בלי כתובת ובלי פרטי מוכר, ובלי גלילה לרוחב`), clean(pub), pub.text.slice(0, 200))
  }
  await shot(guest, `${tag}-r2-4-public-unavailable`)
  if (share?.buyerUrl || share?.url) {
    await guest.go(`/p/s/${String(share.buyerUrl ?? share.url).split('/').pop()}`, 1500)
    const bs = await offPage()
    check(t('סבב 2, דף הקונה /p/s/:token של נכס מוקפא: שם המתווך ששלח את הקישור, כפתור הפנייה אליו, ובלי קישור לקהילה'), bs.h1 === 'הנכס כבר לא זמין' && bs.broker === B.name && bs.seen >= 4.5 && bs.ask === 'לפנייה למתווך בוואטסאפ' && said(bs, '972527770011') && !bs.more && !bs.text.includes(A.name) && bs.links.length === 1, bs)
    check(t('דף הקונה /p/s/:token של נכס מוקפא: בלי מחיר ובלי פרטים'), clean(bs), bs.text.slice(0, 200))
    await shot(guest, `${tag}-r2-4b-buyer-link-unavailable`)
  } else check(t('דף הקונה /p/s/:token: נוצר קישור לבדיקה'), false, share)
  // ---- round 3: one top line on both buyer pages, the community's logo as a picture only
  const topOf = () =>
    guest.evaluate(() => {
      const top = document.querySelector('[data-buyer-top]')
      const img = top?.querySelector('img')
      const r = img?.getBoundingClientRect()
      return top
        ? { tops: document.querySelectorAll('header').length, text: top.innerText.trim(), imgs: top.querySelectorAll('img').length, src: (img?.getAttribute('src') ?? '').replace(/^.*\//, ''), alt: img?.alt ?? '', links: top.querySelectorAll('a').length, inLink: !!img?.closest('a'), pointer: img ? getComputedStyle(img.closest('[data-buyer-brand]')).cursor : '', w: Math.round(r?.width ?? 0), h: Math.round(r?.height ?? 0), shown: !!img && img.complete && img.naturalWidth > 0, pad: getComputedStyle(top).padding, max: getComputedStyle(top).maxWidth, oldMark: !!document.querySelector('.bsp-brand'), state: document.querySelector('[data-state]')?.dataset.state, side: document.documentElement.scrollWidth - document.documentElement.clientWidth }
        : null
    })
  const shareLive = (await s.call(`/api/community/posts/${posts.stale.id}/buyer-share`, { method: 'POST', token: tokenB, body: {} })).data
  const tokOf = (x) => String(x?.buyerUrl ?? x?.url ?? '').split('/').pop()
  const tops = {}
  for (const [key, name, path, state, file] of [
    ['idOff', '/p/:id של נכס לא זמין', `/p/${P.sold.id}`, 'off', 'r3-1-p-id-unavailable'],
    ['tokOff', '/p/s/:token של נכס לא זמין', `/p/s/${tokOf(share)}`, 'off', 'r3-2-p-s-unavailable'],
    ['idOn', '/p/:id של נכס פעיל', `/p/${P.stale.id}`, 'ready', 'r3-3-p-id-active'],
    ['tokOn', '/p/s/:token של נכס פעיל', `/p/s/${tokOf(shareLive)}`, 'ready', ''],
  ]) {
    await guest.go(path, 1600)
    const top = (tops[key] = await topOf())
    check(t(`סבב 3, ${name}: בראש הדף הלוגו של "מתווכים לעסקאות", בלי הכיתוב "NadlanUP"`), top?.state === state && top.tops === 1 && top.imgs === 1 && /^mitavchim-(day|night)-header\.png$/.test(top.src) && top.src.includes(mode) && top.shown && /מתווכים לעסקאות/.test(top.alt) && !/NadlanUP/i.test(top.text) && !top.oldMark && top.side <= 1, top)
    check(t(`סבב 3, ${name}: הלוגו תמונה בלבד, לא עטוף בקישור ולא מוביל לשום מקום`), top?.links === 0 && !top.inLink && top.pointer !== 'pointer', top)
    if (file) await shot(guest, `${tag}-${file}`)
  }
  const sig = (x) => JSON.stringify([x?.src, x?.w, x?.h, x?.pad, x?.max])
  check(t('סבב 3: אותו ראש דף בדיוק בשני הנתיבים, בנכס פעיל ובנכס לא זמין (אותה תמונה, אותו גודל, אותם שוליים)'), !!tops.idOff && new Set(Object.values(tops).map(sig)).size === 1, Object.values(tops).map(sig))
  // the click on the logo goes nowhere
  const before = guest.url()
  await guest.evaluate(() => document.querySelector('[data-buyer-top] img')?.click())
  await wait(400)
  check(t('סבב 3: לחיצה על הלוגו לא מעבירה לשום דף'), guest.url() === before, [before, guest.url()])

  // ---- round 4: the small light / dark button in the top line of both buyer pages, no floating switch, and the join banner
  const r4 = () =>
    guest.evaluate(() => {
      const top = document.querySelector('[data-buyer-top]')
      const btn = top?.querySelector('button[data-act="mode"]')
      const b = btn?.getBoundingClientRect()
      const join = document.querySelector('[data-join-block]')
      return {
        state: document.querySelector('[data-state]')?.dataset.state,
        float: document.querySelectorAll('nav.dn, .dn').length,
        btns: top?.querySelectorAll('button').length ?? 0,
        h: Math.round(b?.height ?? 0),
        inView: !!b && b.top >= 0 && b.left >= 0 && b.right <= innerWidth && b.width > 0,
        label: btn?.getAttribute('aria-label') ?? '',
        word: btn?.innerText.trim() ?? '',
        mode: document.documentElement.dataset.mode,
        join: !!join,
        joinText: join?.innerText ?? '',
        joinHref: join?.querySelector('a')?.getAttribute('href') ?? '',
        side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }
    })
  for (const [name, path, state, id, file] of [
    ['/p/:id של נכס פעיל', `/p/${P.stale.id}`, 'ready', true, 'r4-1-p-id-active'],
    ['/p/s/:token של נכס פעיל', `/p/s/${tokOf(shareLive)}`, 'ready', false, 'r4-2-p-s-active'],
    ['/p/:id של נכס לא זמין', `/p/${P.sold.id}`, 'off', true, ''],
    ['/p/s/:token של נכס לא זמין', `/p/s/${tokOf(share)}`, 'off', false, ''],
  ]) {
    await guest.go(path, 1600)
    const a = await r4()
    check(t(`סבב 4, ${name}: אין מתג צף, ויש כפתור "בהיר / כהה" אחד בראש הדף, בגובה 44 לפחות`), a.state === state && a.float === 0 && a.btns === 1 && a.h >= 44 && a.inView && /מעבר לתצוגה/.test(a.label) && a.word === (mode === 'night' ? 'כהה' : 'בהיר') && a.side <= 1, a)
    // the button works: one tap changes the look, a second one brings it back
    await guest.evaluate(() => document.querySelector('[data-buyer-top] button[data-act="mode"]')?.click())
    await wait(250)
    const flipped = await r4()
    await guest.evaluate(() => document.querySelector('[data-buyer-top] button[data-act="mode"]')?.click())
    await wait(250)
    const back = await r4()
    check(t(`סבב 4, ${name}: הכפתור בראש הדף מחליף תצוגה וחוזר`), !!a.mode && flipped.mode !== a.mode && back.mode === a.mode && flipped.float === 0, [a.mode, flipped.mode, back.mode])
    if (!id) check(t(`סבב 4, ${name}: אין באנר גיוס לקהילה`), !a.join && !/להצטרפות לקהילה|קהילת המתווכים/.test(await guest.evaluate(() => document.body.innerText)), a)
    else if (state === 'ready') {
      check(t(`סבב 4, ${name}: הבאנר נשאר, בלשון ניטרלית, בלי "הצטרף" ובלי "ותתחיל", ומוביל להרשמה המוקדמת`), a.join && !/הצטרף|ותתחיל/.test(a.joinText) && !/[\u2013\u2014]/.test(a.joinText) && a.joinText.includes('מתווכים? הקהילה של מתווכים לעסקאות עוזרת להתאים נכסים לקונים ולסגור יותר עסקאות. ההצטרפות חינמית.') && a.joinHref.endsWith('/kehila/early'), a)
    } else check(t(`סבב 4, ${name}: בדף של נכס לא זמין אין באנר גיוס (כמו בסבב 2)`), !a.join, a)
    if (file) {
      await shot(guest, `${tag}-${file}-top`)
      await guest.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await wait(400)
      await shot(guest, `${tag}-${file}-bottom`)
      await guest.evaluate(() => window.scrollTo(0, 0))
    }
  }

  // a broker with no phone: the words stay, the button does not
  s.db.prepare("UPDATE members SET phone = '' WHERE id = ?").run(A.id)
  await guest.go(`/p/${P.sold.id}`, 1500)
  const noPhone = await offPage()
  check(t('סבב 2, דף ציבורי: למתווך בלי טלפון מוצג רק הטקסט, בלי כפתור'), noPhone.h1 === 'הנכס כבר לא זמין' && noPhone.broker === A.name && !noPhone.ask && noPhone.links.length === 0, noPhone)
  s.db.prepare('UPDATE members SET phone = ? WHERE id = ?').run(A.phone, A.id)

  // ---- round 2: a rental with a reminder waiting says "הושכר" on its third button
  await s.call(LISTING(P.rent.id), { method: 'POST', token, body: { status: 'active' } })
  s.set(P.rent.id, { last_active_at: Date.now() - 31 * DAY, stale_reminder_sent_at: Date.now() - DAY })
  await page.go(CRM, 2400)
  await page.gotIt()
  await until(async () => (await cardOf(page, T.rent))?.acts.length === 3)
  const rentCard = await cardOf(page, T.rent)
  check(t('סבב 2, השכרה: בתזכורת של נכס להשכרה הכפתור השלישי הוא "הושכר"'), rentCard?.acts.join('|') === 'הנכס עדיין אקטואלי|להקפיא|הושכר' && rentCard.opts.join('|') === 'אקטואלי|מוקפא|הושכר', rentCard)
  if (vp.isMobile) {
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await wait(300)
    }
    const crmEnd = await page.evaluate(() => {
      const f = document.querySelector('.ifab').getBoundingClientRect()
      const last = [...document.querySelectorAll('[data-card]')].pop()
      const hit = [...last.querySelectorAll('button, a')].filter((b) => {
        const r = b.getBoundingClientRect()
        return r.width && r.bottom > f.top && r.top < f.bottom && r.right > f.left && r.left < f.right
      })
      return { hit: hit.map((b) => b.innerText.trim() || b.getAttribute('aria-label')), n: last.querySelectorAll('button, a').length, fab: f.width > 0 }
    })
    check(t('סבב 2, כפתור צף: גם בסוף ה-CRM הוא לא מכסה שום כפתור של הכרטיס האחרון'), crmEnd.fab && crmEnd.n > 2 && crmEnd.hit.length === 0, crmEnd)
  }
  check(t('שום שגיאה בדפדפן לאורך כל המסלול'), page.errors.length === 0 && guest.errors.length === 0, [...page.errors, ...guest.errors])
  await guest.browserContext().close()
  await page.browserContext().close()
}

// ---- the presentation (no server): the status is kept in this browser
async function demoPart() {
  const page = await device(null, { who: 'demo', vp: PHONE, mode: 'day' })
  await page.go(CRM, 2400)
  const first = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('[data-card]')]
    const card = cards.find((c) => c.querySelector('.kan-published')) ?? cards[0]
    return card ? { n: cards.length, pub: cards.filter((c) => c.querySelector('.kan-published')).length,  title: card.querySelector('h3').innerText.trim(), opts: [...card.querySelectorAll('.ls-opt')].map((b) => b.innerText.trim()), on: card.querySelector('.ls-opt.is-on')?.innerText.trim() } : null
  })
  check('הדגמה: גם בלי שרת יש בכרטיס בורר סטטוס, והנכס אקטואלי', first?.opts.join('|') === 'אקטואלי|מוקפא|נמכר' && first.on === 'אקטואלי', first ?? (await page.evaluate(() => [location.href, document.querySelector('#root').innerText.slice(0, 300)])))
  if (first) {
    await pressOn(page, first.title, '[data-act="ls-set-frozen"]')
    await wait(700)
    const after = await cardOf(page, first.title)
    check('הדגמה: הקפאה מסמנת את הכרטיס "מוקפא", והבורר עובר למוקפא', after?.tag === 'מוקפא' && after.on === 'מוקפא' && after.listing === 'frozen', after)
    await page.tap('[data-listing-pick="frozen"]')
    await wait(500)
    check('הדגמה: הסינון "מוקפא" מציג את הכרטיס הזה בלבד', (await page.$$eval('[data-card]', (els) => els.map((e) => e.dataset.listing))).join() === 'frozen')
    await page.tap('[data-listing-pick="all"]')
    await page.go(CRM, 2200)
    check('הדגמה: הסטטוס נשמר בדפדפן גם אחרי טעינה מחדש', (await cardOf(page, first.title))?.tag === 'מוקפא')
    await pressOn(page, first.title, '[data-act="ls-set-sold"]')
    await wait(600)
    await pressOn(page, first.title, '[data-act="ls-set-active"]')
    await page.waitForSelector('[data-confirm="listing-back"]', { visible: true, timeout: 8000 }).catch(() => {})
    await wait(300)
    const asked = !!(await page.$('[data-confirm="listing-back"]'))
    await page.tap('[data-confirm="listing-back"] [data-act="confirm-yes"]').catch(() => {})
    await wait(700)
    const end = await cardOf(page, first.title)
    check('הדגמה: מנמכר לאקטואלי שואלים קודם, ואחרי אישור הכרטיס שוב אקטואלי בלי תגית', asked && end?.on === 'אקטואלי' && !end.tag, [asked, end])
  }
  check('הדגמה: שום בקשה לא יצאה לשרת ושום שגיאה בדפדפן', page.calls.filter((c) => /listing/.test(c.path)).length === 0 && page.errors.length === 0, page.errors)
  await page.browserContext().close()
}

// ================================================================ the run
if (want.includes('server')) await serverPart()
shift = 0
const lanes = [
  ['390-day', () => screens(PHONE, 'day', '390-day')],
  ['390-night', () => screens(PHONE, 'night', '390-night')],
  ['1440-day', () => screens(DESK, 'day', '1440-day')],
  ['1440-night', () => screens(DESK, 'night', '1440-night')],
  ['demo', demoPart],
].filter(([name]) => want.includes(name))
if (lanes.length) {
  browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: true, args: ['--no-sandbox', '--disable-gpu', '--force-color-profile=srgb'] })
  // two at a time: each lane has a server and a browser of its own
  for (let i = 0; i < lanes.length; i += 3)
    await Promise.all(
      lanes.slice(i, i + 3).map(([name, run]) =>
        run().catch((e) => check(`${name}: המסלול הגיע עד הסוף`, false, String(e?.message ?? e).slice(0, 400))),
      ),
    )
  await closeSafely(browser)
}
console.log = print
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
