// פרומפט 83: מסכי הקהילה של מתווך מחובר עובדים מול /api/community/* (פיד, פרסום, לייק, תגובות, צ'אט אמיתי בין שני
// מתווכים, פרופיל, ערים ורשימת מתווכים), ומצב אורח / הדגמה נשאר בדפדפן בלי לפנות לשרת.
// השרת כאן הוא הקוד האמיתי של server/src/community.js ו-server/src/crm.js, מעל מסד זמני בזיכרון (לא D1 ולא השרת החי).
// הרצה: node --no-warnings scripts/prompt83-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת, PART בוחר חלק)
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'
import { crm } from '../server/src/crm.js'
import { community } from '../server/src/community.js'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-83'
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

// ---------------------------------------------------------------- the server: its real code over a database in memory
const person = (id, name, cities) => ({ id, name, phone: '050-555-01' + id.slice(-2), email: `${id}@example.com`, license: '12345' + id.slice(-2), work: 'solo', office_name: '', cities, areas: '', status: 'approved', reason: '', is_test: false, created_at: 1, decided_at: 1, decided_by: 'בדיקה' })
// a member's id on the server is 16 letters of hex
const PEOPLE = { tA: person('83a0000000000a01', 'אורי בדיקה', ['תל אביב']), tB: person('83b0000000000b02', 'דנה בדיקה', ['תל אביב']), tC: person('83c0000000000c03', 'גל בדיקה', []) }
function makeServer() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('server/schema.sql', 'utf8'))
  for (const m of Object.values(PEOPLE)) db.prepare('INSERT INTO members (id, name, phone, email, license, work, office_name, cities, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)').run(m.id, m.name, m.phone, m.email, m.license, m.work, m.office_name, JSON.stringify(m.cities), 'approved', 1)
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
      batch: async (list) => Promise.all(list.map((x) => x.run())),
    },
  }
  const s = { log: [], mode: 'up', db, rows: (t) => db.prepare(`SELECT * FROM ${t}`).all() }
  s.answer = async (url, method, body, auth) => {
    const path = url.pathname
    const m = PEOPLE[(auth ?? '').replace('Bearer ', '')]
    if (!m || s.mode === 'expired') return Response.json({ error: 'צריך להתחבר.' }, { status: 401 })
    if (path === '/api/me') return Response.json({ member: m, staff: null })
    const req = new Request('http://x' + path + url.search, { method, ...(body ? { body } : {}) })
    const row = db.prepare('SELECT * FROM members WHERE id = ?').get(m.id)
    if (path.startsWith('/api/crm/')) return crm(env, req, path, row)
    if (path.startsWith('/api/community/')) return community(env, req, path, { member: row, staff: null }, { allowed: async () => true })
    return Response.json({ error: 'לא נמצא.' }, { status: 404 })
  }
  return s
}
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' }

/** a browser of its own ("a device") of one broker, wired to the server */
async function device(server, { who = 'tA', vp = PHONE, mode = 'day', demo = false, visitor = false } = {}) {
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
    server.log.push({ who, method, path: url.pathname, search: url.search, body: body ? JSON.parse(body) : null, raw: body ?? '' })
    if (server.mode === 'down') return req.abort('connectionrefused').catch(() => {})
    const res = await server.answer(url, method, body, req.headers().authorization)
    server.log.at(-1).status = res.status
    return req.respond({ status: res.status, headers: CORS, contentType: 'application/json', body: await res.text() }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.demo) localStorage.setItem('nadlanup-demo-v1', '1')
    else if (!o.visitor) localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: o.who, member: o.member, staff: null }))
    localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
  }, { demo, visitor, who, member: PEOPLE[who], mode })
  page.go = async (path, ms = 1100) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 }).catch(async (e) => {
      const seen = await page.evaluate(() => ({ html: document.querySelector('#root')?.innerHTML.slice(0, 300), ready: document.readyState })).catch((x) => String(x))
      throw new Error(`${path} לא נטען (${who}, רוחב ${vp.width}): ${page.errors.join(' | ') || e} ${JSON.stringify(seen)}`)
    })
    await wait(ms)
  }
  page.tap = async (sel, ms = 400) => {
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
  /** a click on something inside the post that carries these words */
  page.inPost = (words, pick, ms = 500) =>
    page.evaluate((w, p) => {
      const card = [...document.querySelectorAll('article')].find((a) => a.innerText.includes(w))
      if (!card) return 'no post'
      card.scrollIntoView({ block: 'center' })
      const el = p.startsWith('text:') ? [...card.querySelectorAll('button')].find((b) => b.innerText.trim().includes(p.slice(5))) : card.querySelector(p)
      if (!el) return 'no ' + p
      el.click()
      return ''
    }, words, pick).then(async (r) => (await wait(ms), r))
  return page
}
const until = async (is, ms = 7000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) if (await is()) return true
  return false
}
const sent = (s, method, path) => s.log.filter((l) => l.method === method && l.path.startsWith(path))
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const draft = (page, card, photos = []) =>
  page.evaluate((d) => localStorage.setItem('nadlanup-crm-draft-v1', JSON.stringify({ ...d, at: Date.now() })), { card: { kind: 'property', category: 'home', street: '', houseNo: '', aptNo: '', extras: [], notes: '', ...card }, client: '', photos })
const POST = 'מחפש שותף לעסקה בתל אביב, פרטים בהודעה'
const COMMENT = 'יש לי לקוח שמתאים, אכתוב לך'
const MSG = 'היי דנה, נדבר היום על הנכס?'
const TAGLINE = 'מומחה לדירות יוקרה'
const SLUG = /^[a-z][a-z0-9_-]{0,39}$/
/** the words of the example feed: none of them may reach a real broker's screen */
const DEMO_WORDS = ['יונתן שגב', 'בדמו התשובות', 'דוגמה']

const parts = {}
// ================================================================ 1. two brokers, the whole way
parts.flow = async () => {
  const srv = makeServer()
  const a = await device(srv, { who: 'tA', vp: PHONE, mode: 'day' })
  const b = await device(srv, { who: 'tB', vp: DESK, mode: 'night' })

  // the six rooms, by the server's own rule for a topic
  const src = readFileSync('src/community/live.ts', 'utf8')
  const map = src.match(/TOPIC_SLUG[^=]*=\s*\{([^}]*)\}/)?.[1] ?? ''
  const slugs = [...map.matchAll(/(\w+):\s*'([^']*)'/g)].map((m) => m[2])
  check('נושאים: לכל אחד מ-6 הנושאים יש מזהה באנגלית קטנה שעובר את הבדיקה של השרת', slugs.length === 6 && new Set(slugs).size === 6 && slugs.every((x) => SLUG.test(x)), slugs)

  await a.go('/app/community', 1500)
  let words = await a.words()
  check('פיד ריק: מתווך מחובר רואה מצב ריק נקי ומזמין, בלי פוסטים של הדגמה', (await a.has('[data-feed="empty"]')) && words.includes('הקהילה מתחילה כאן') && !(await a.has('.ci-wrap')) && !DEMO_WORDS.some((w) => words.includes(w)), words.slice(0, 400))
  check('פיד: נטען מהשרת עם הערים של המתווך, ושום דבר לא נכתב בטעינה', sent(srv, 'GET', '/api/community/posts').some((l) => decodeURIComponent(l.search).includes('cities=תל אביב')) && sent(srv, 'GET', '/api/community/posts').some((l) => l.search.includes('mine=1')) && !srv.log.some((l) => l.path.startsWith('/api/community') && l.method !== 'GET'), srv.log.map((l) => l.method + l.path + l.search))
  check('טלפון 390 יום: אין גלילה הצידה בפיד הריק', (await a.wide()) <= 0, await a.wide())
  await a.screenshot({ path: `${out}/feed-empty-phone-day.png` })

  // a free post
  await a.tap('[data-act="first-post"]', 600)
  await a.fill('.composer-modal textarea', POST)
  await a.tap('[data-act="publish"]', 600)
  await until(() => srv.rows('community_posts').length === 1)
  let rows = srv.rows('community_posts')
  check('פוסט חופשי: נשמר בשרת של א\' עם הנושא באנגלית קטנה', rows.length === 1 && rows[0].member_id === PEOPLE.tA.id && rows[0].body === POST && rows[0].topic === 'posts' && rows[0].city === 'תל אביב', rows)
  check('פוסט חופשי: מופיע בפיד של א\'', (await a.words()).includes(POST))

  // a property of the CRM with a photo that lives only in this browser (data:)
  await draft(a, { ptype: 'דירה', deal: 'sale', city: 'תל אביב', hood: 'נוה צדק', street: 'שבזי', houseNo: '17', aptNo: '9', rooms: '4', sqm: '110', price: '5200000', coopPct: 1, owner: 'יוסי בעלים', ownerPhone: '052-7771234', notes: 'הערה פנימית סודית' }, [PIC])
  await a.go('/app/community?topic=coop', 1300)
  await draft(a, { ptype: 'דירה', deal: 'sale', city: 'תל אביב', hood: 'נוה צדק', street: 'שבזי', houseNo: '17', aptNo: '9', rooms: '4', sqm: '110', price: '5200000', coopPct: 1, owner: 'יוסי בעלים', ownerPhone: '052-7771234', notes: 'הערה פנימית סודית' }, [PIC])
  await a.tap('[data-act="add-property"]', 900)
  await a.tap('.modal .ga-go', 700)
  if (process.env.DEBUG) console.log('אחרי שמירת הנכס:', await a.evaluate(() => [...document.querySelectorAll('.modal [role="alert"], .modal [class*="err"], .modal [aria-invalid="true"]')].map((e) => e.className + ': ' + (e.innerText || e.getAttribute('data-f'))).join(' | ')), '###', (await a.words('.modal')).slice(-500))
  await until(() => srv.rows('community_posts').length === 2, 12000)
  rows = srv.rows('community_posts')
  const prop = rows.find((r) => r.property_id)
  const card = srv.rows('properties')[0]
  check('נכס מה-CRM: מתפרסם בקהילה עם property_id של הנכס בשרת, בלי לקרוס על תמונת data:', !!prop && !!card && prop.property_id === card.id && prop.topic === 'coop' && prop.city === 'תל אביב' && prop.price === 5200000 && a.errors.length === 0, { rows, card, errors: a.errors, log: srv.log.filter((l) => l.method !== 'GET').map((l) => [l.method, l.path, l.status, l.raw.slice(0, 160)].join(' ')) })
  const posts = sent(srv, 'POST', '/api/community/posts')
  check('נכס מה-CRM: image_url לא נשלח כ-data:, ושום data: לא מגיע לשרת הקהילה', posts.length === 2 && posts.every((l) => !l.raw.includes('data:')) && (prop?.image_url ?? '') === '', posts.map((l) => l.body?.image_url))
  check('כל פוסט שנשלח: topic באנגלית קטנה לפי הבדיקה של השרת', posts.every((l) => SLUG.test(l.body.topic)), posts.map((l) => l.body.topic))
  const leak = JSON.stringify(posts.map((l) => l.body))
  check('נכס מה-CRM: שם בעל הנכס, הטלפון שלו, ההערה, מספר הבניין והדירה לא נשלחים לקהילה', !['יוסי', '7771234', 'הערה פנימית', '"17"', 'שבזי 17', 'דירה 9'].some((x) => leak.includes(x)) && !/"(street)":"[^"]*\d/.test(leak), leak.slice(0, 600))
  await wait(600)
  check('נכס מה-CRM: התמונה נשארת על הפוסט במכשיר של א\'', await a.evaluate(() => [...document.querySelectorAll('article img')].some((i) => i.src.startsWith('data:image/png'))))

  // B sees both, likes and comments
  await b.go('/app/community', 1600)
  words = await b.words()
  check('ב\' רואה את הפוסט ואת הנכס של א\' עם השם שלו, בלי פוסטים של הדגמה', words.includes(POST) && words.includes('אורי בדיקה') && words.includes('נוה צדק') && (await b.$$('.ci-wrap')).length === 2 && !DEMO_WORDS.some((w) => words.includes(w)), words.slice(0, 500))
  check('ב\' לא רואה פרטים של בעל הנכס, טלפון של מתווך או מספר בניין', !['יוסי', '7771234', 'הערה פנימית', 'שבזי 17', '050-555'].some((x) => words.includes(x)), words.slice(0, 500))
  check('מחשב 1440 לילה: אין גלילה הצידה בפיד האמיתי', (await b.wide()) <= 0, await b.wide())
  await b.screenshot({ path: `${out}/feed-desktop-night.png` })
  const liked = await b.inPost(POST, 'text:אהבתי', 700)
  await until(() => srv.rows('community_likes').length === 1)
  check('לייק: ב\' מסמן, והלייק נשמר בשרת', liked === '' && srv.rows('community_likes').length === 1 && srv.rows('community_likes')[0].member_id === PEOPLE.tB.id, [liked, srv.rows('community_likes')])
  const freeId = rows.find((r) => !r.property_id).id
  const opened = await b.inPost(POST, 'text:תגובות', 900)
  await b.fill(`[id="reply-${freeId}"]`, COMMENT)
  await b.$eval(`[id="reply-${freeId}"]`, (el) => el.form.requestSubmit())
  await until(() => srv.rows('community_comments').length === 1)
  check('תגובה: ב\' מגיב, והתגובה נשמרת בשרת ומופיעה אצלו', opened === '' && srv.rows('community_comments')[0]?.body === COMMENT && (await until(async () => (await b.words()).includes(COMMENT), 3000)), [opened, srv.rows('community_comments')])

  // A sees the like and the comment
  await a.go('/app/community', 1500)
  await a.inPost(POST, 'text:תגובות', 1200)
  words = await a.words()
  check('א\' רואה את התגובה של ב\' ואת הלייק על הפוסט שלו', words.includes(COMMENT) && words.includes('דנה בדיקה') && /1\s*תגובות/.test(words), words.slice(0, 600))
  check('א\' לא יכול למחוק תגובה של ב\'', !(await a.has('[data-act="delete-comment"]')))
  check('טלפון 390 יום: אין גלילה הצידה בפיד עם תגובות', (await a.wide()) <= 0, await a.wide())
  await a.screenshot({ path: `${out}/feed-phone-day.png` })

  // B deletes the comment
  await b.tap('[data-act="delete-comment"]', 600)
  const gone = await until(async () => (await (await srv.answer(new URL(`http://x/api/community/posts/${freeId}/comments`), 'GET', null, 'Bearer tA')).json()).comments.length === 0)
  check('ב\' מוחק את התגובה שלו: היא יורדת מהשרת ומהמסך', gone && !(await b.words()).includes(COMMENT))

  // a real chat: A writes to B from the list of brokers
  await a.go('/app/brokers', 1400)
  words = await a.words()
  check('רשימת מתווכים אצל א\': המתווכים המאושרים מהשרת, בלי מתווכי הדגמה ובלי טלפון או מייל', words.includes('דנה בדיקה') && words.includes('גל בדיקה') && !words.includes('יונתן שגב') && !/050-555|@example/.test(words) && (await a.$$('.lv-broker')).length === 3, words.slice(0, 400))
  await a.tap(`[data-member="${PEOPLE.tB.id}"] [data-act="message-member"]`, 1200)
  await a.fill('[data-f="chat-input"]', MSG)
  await a.tap('[data-act="send-chat"]', 800)
  await until(() => srv.rows('community_messages').length === 1)
  check('צ\'אט: ההודעה של א\' נשמרת בשרת ומופיעה אצלו', srv.rows('community_messages')[0]?.body === MSG && (await a.$$('[data-live-chat] [data-msg="me"]')).length === 1, { words: await a.words('[data-live-chat]'), log: srv.log.filter((l) => l.path.includes('chats')).map((l) => [l.method, l.path, l.status, l.raw].join(' ')) })
  check('טלפון 390 יום: אין גלילה הצידה בחלון הצ\'אט', (await a.wide()) <= 0, await a.wide())
  await a.screenshot({ path: `${out}/chat-phone-day.png` })

  // B: the badge, the list, the message, and nothing answers by itself
  await b.go('/app/chats', 1500)
  const badge = await b.$eval('[data-nav-badge]', (e) => e.innerText.trim()).catch(() => 'none')
  const row = await b.$eval('[data-chat-row]', (e) => ({ unread: e.dataset.unread, text: e.innerText })).catch(() => null)
  check('ב\': תגית 1 על "צ\'אטים", והשיחה ברשימה עם תצוגה מקדימה והודעה שלא נקראה', badge === '1' && row?.unread === '1' && row.text.includes(MSG) && row.text.includes('אורי בדיקה'), { badge, row })
  await b.tap('[data-chat-row]', 1500)
  words = await b.words('[data-live-chat]')
  check('ב\' רואה את ההודעה של א\' בחלון הצ\'אט', words.includes(MSG) && (await b.$$('[data-live-chat] [data-msg="them"]')).length === 1, words)
  check('ב\': התגית מתאפסת אחרי שהשיחה נפתחה', await until(async () => !(await b.has('[data-nav-badge]')), 5000))
  check('מחשב 1440 לילה: אין גלילה הצידה בצ\'אט', (await b.wide()) <= 0, await b.wide())
  await b.screenshot({ path: `${out}/chat-desktop-night.png` })
  await wait(4500)
  check('בלי בוט: אחרי כמה שניות אין שום הודעה אוטומטית, לא בשרת ולא על המסך', srv.rows('community_messages').length === 1 && (await b.$$('[data-live-chat] [data-msg]')).length === 1 && (await a.$$('[data-live-chat] [data-msg]')).length === 1 && !(await b.words('[data-live-chat]')).includes('אוטומטית'), srv.rows('community_messages'))
  check('א\' רואה שההודעה נקראה אחרי הרענון העדין, בלי רענון דף', await until(async () => (await a.$eval('[data-read]', (e) => e.dataset.read).catch(() => '')) === 'yes', 20000))

  // the profile: a line and a city, kept on the server
  const a2 = await device(srv, { who: 'tA', vp: DESK, mode: 'day' })
  await a2.go('/app/community', 1500)
  await a2.tap('[data-act="me-edit"]', 800)
  await a2.fill('[data-f="tagline"]', TAGLINE)
  const city = await a2.$eval('[data-city][aria-checked="false"]', (e) => (e.click(), e.dataset.city))
  await wait(300)
  await a2.tap('[data-act="save-profile"]', 900)
  await until(() => srv.rows('member_profiles').length === 1)
  const prof = srv.rows('member_profiles')[0]
  check('פרופיל: האפיון והערים של א\' נשמרים בשרת', prof?.tagline === TAGLINE && JSON.parse(prof?.cities_json ?? '[]').includes(city) && JSON.parse(prof.cities_json).includes('תל אביב'), prof)
  check('פרופיל: אחרי השמירה הפיד נקרא שוב עם העיר החדשה', await until(() => sent(srv, 'GET', '/api/community/posts').some((l) => decodeURIComponent(l.search).includes(city))))
  await b.go('/app/brokers', 1500)
  const seen = await b.$eval(`[data-member="${PEOPLE.tA.id}"]`, (e) => e.innerText).catch(() => '')
  check('ב\' רואה ברשימת המתווכים את האפיון ואת הערים של א\' מהשרת', seen.includes(TAGLINE) && seen.includes(city) && seen.includes('תל אביב'), seen)
  check('מחשב 1440 לילה: אין גלילה הצידה ברשימת המתווכים', (await b.wide()) <= 0, await b.wide())
  await b.screenshot({ path: `${out}/members-desktop-night.png` })
  // a browser that never saw A: the cities come back from the server
  const a3 = await device(srv, { who: 'tA', vp: PHONE, mode: 'night' })
  await a3.go('/app/community', 1600)
  const kept = await a3.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('nadlanup-profile-v1:')) ?? '') ?? '{}'))
  check('אחרי רענון במכשיר נקי: הערים והאפיון של א\' חוזרים מהשרת', kept.cities?.includes(city) && kept.cities.includes('תל אביב') && kept.tagline === TAGLINE && sent(srv, 'GET', '/api/community/posts').at(-1) && decodeURIComponent(sent(srv, 'GET', '/api/community/posts').filter((l) => !l.search.includes('mine')).at(-1).search).includes(city), kept)
  check('טלפון 390 לילה: אין גלילה הצידה בפיד', (await a3.wide()) <= 0, await a3.wide())
  await a3.screenshot({ path: `${out}/feed-phone-night.png` })
  await a3.go('/app/brokers', 1400)
  check('טלפון 390 לילה: אין גלילה הצידה ברשימת המתווכים', (await a3.wide()) <= 0, await a3.wide())
  await a3.screenshot({ path: `${out}/members-phone-night.png` })
  await a3.go('/app/chats', 1400)
  await a3.tap('[data-chat-row]', 1300)
  check('טלפון 390 לילה: אין גלילה הצידה בצ\'אט', (await a3.wide()) <= 0, await a3.wide())
  await a3.screenshot({ path: `${out}/chat-phone-night.png` })
  // the same three screens on a computer by day
  await a2.go('/app/community', 1500)
  check('מחשב 1440 יום: אין גלילה הצידה בפיד', (await a2.wide()) <= 0, await a2.wide())
  await a2.screenshot({ path: `${out}/feed-desktop-day.png` })
  await a2.go('/app/brokers', 1400)
  check('מחשב 1440 יום: אין גלילה הצידה ברשימת המתווכים', (await a2.wide()) <= 0, await a2.wide())
  await a2.screenshot({ path: `${out}/members-desktop-day.png` })
  await a2.go('/app/chats', 1400)
  await a2.tap('[data-chat-row]', 1300)
  check('מחשב 1440 יום: אין גלילה הצידה בצ\'אט', (await a2.wide()) <= 0, await a2.wide())
  await a2.screenshot({ path: `${out}/chat-desktop-day.png` })
  await b.go('/app/brokers', 1300)
  const bp = await device(srv, { who: 'tB', vp: PHONE, mode: 'day' })
  await bp.go('/app/brokers', 1400)
  await bp.screenshot({ path: `${out}/members-phone-day.png` })
  const errs = [...a.errors, ...b.errors, ...a2.errors, ...a3.errors, ...bp.errors]
  check('כל הזרימה עברה בלי שגיאות בדפדפן', errs.length === 0, errs)
}

// ================================================================ 2. a broker with no cities is never locked out
parts.nocities = async () => {
  const srv = makeServer()
  // a post of A, straight on the server
  await srv.answer(new URL('http://x/api/community/posts'), 'POST', JSON.stringify({ topic: 'posts', body: POST, city: 'חיפה' }), 'Bearer tA')
  const c = await device(srv, { who: 'tC', vp: PHONE, mode: 'day' })
  await c.go('/app/community', 1600)
  const words = await c.words()
  const gets = sent(srv, 'GET', '/api/community/posts').filter((l) => !l.search.includes('mine'))
  check('מתווך בלי ערים ב-member_profiles: הפיד נטען לכל הארץ, בלי סינון ערים', gets.length > 0 && gets.every((l) => !l.search.includes('cities=')), gets.map((l) => l.search))
  check('מתווך בלי ערים: רואה את הפוסטים ולא נחסם מאף עיר', words.includes(POST) && !(await c.has('[data-live="failed"], [data-live="expired"]')) && !/העיר נעולה|עיר נעולה/.test(words), words.slice(0, 400))
  const cities = await c.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('nadlanup-profile-v1:')) ?? '') ?? '{}').cities ?? [])
  check('מתווך בלי ערים: לא נכתבה לו רשימת ערים ריקה שנועלת', cities.length === 0 && srv.rows('member_profiles').length === 0, cities)
  check('מתווך בלי ערים: בלי שגיאות בדפדפן ובלי גלילה הצידה', c.errors.length === 0 && (await c.wide()) <= 0, c.errors)

  // the session ran out, and the server is down
  srv.mode = 'expired'
  const x = await device(srv, { who: 'tA', vp: PHONE, mode: 'day' })
  await x.go('/app/community', 1600).catch(() => {})
  const at = x.url()
  const w = await x.words()
  check('סשן שפג (401): הודעה ברורה עם כפתור התחברות מחדש, ולא טעינה אינסופית', (/\/kehila\/login/.test(at) || ((await x.has('[data-live="expired"] [data-act="sign-in-again"]')) && w.includes('ההתחברות הסתיימה'))) && !(await x.has('[data-live="loading"]')), { at, w: w.slice(0, 300) })
  await x.screenshot({ path: `${out}/expired-phone-day.png` })
  srv.mode = 'down'
  const d = await device(srv, { who: 'tA', vp: PHONE, mode: 'day' })
  await d.go('/app/community', 1800)
  check('שרת לא זמין: הודעת שגיאה בעברית עם "לנסות שוב", בלי פוסטים מזויפים', (await d.has('[data-live="failed"] [data-act="live-retry"]')) && !(await d.has('.ci-wrap')) && (await d.words()).includes('לא הצלחנו לטעון'), (await d.words()).slice(0, 300))
  srv.mode = 'up'
  await d.tap('[data-act="live-retry"]', 1500)
  check('שרת חזר: "לנסות שוב" טוען את הפיד האמיתי', (await d.words()).includes(POST) && !(await d.has('[data-live="failed"]')))
}

// ================================================================ 3. the demo and a guest stay as they were
parts.demo = async () => {
  const srv = makeServer()
  for (const [name, opts] of [['הדגמה', { demo: true }], ['אורח', { visitor: true }]]) {
    for (const [vpName, vp] of [['טלפון 390', PHONE], ['מחשב 1440', DESK]]) {
      const p = await device(srv, { ...opts, vp })
      await p.go('/app/community', 1500)
      const n = (await p.$$('.ci-wrap')).length
      check(`${name}, ${vpName}: הפיד של ההדגמה מוצג כרגיל, בלי מצבי השרת`, n >= 3 && !(await p.has('[data-live], [data-feed="empty"]')), n)
      check(`${name}, ${vpName}: אין גלילה הצידה ואין שגיאות בדפדפן`, (await p.wide()) <= 0 && p.errors.length === 0, [await p.wide(), p.errors])
      if (opts.demo) {
        await p.go('/app/brokers', 1200)
        check(`${name}, ${vpName}: רשימת המתווכים של ההדגמה מוצגת כרגיל`, (await p.$$('.broker-card')).length > 3 && !(await p.has('[data-act="message-member"]')) && (await p.wide()) <= 0, [(await p.$$('.broker-card')).length, await p.wide()])
        await p.go('/app/chats', 1200)
        check(`${name}, ${vpName}: מסך הצ'אטים של ההדגמה נפתח כרגיל`, (await p.words()).includes("צ'אטים") && !(await p.has('[data-live]')) && (await p.wide()) <= 0 && p.errors.length === 0, p.errors)
      }
    }
  }
  check('הדגמה ואורח: אף קריאה לא יוצאת אל /api/community', !srv.log.some((l) => l.path.startsWith('/api/community')), srv.log.map((l) => l.path))
}

const only = process.env.PART?.split(',') ?? Object.keys(parts)
for (const k of only) {
  try {
    await parts[k]()
  } catch (e) {
    check(`החלק "${k}" רץ עד הסוף`, false, String(e).slice(0, 500))
  }
}
await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
