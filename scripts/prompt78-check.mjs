// פרומפט 78: דף הנחיתה של ההרשמה המוקדמת לקהילה /kehila/early (טקסטים, פריסה במחשב ובטלפון, רשימת הערים הנפתחת כולל
// הקלדת "ג" ובחירת כמה ערים, שליחה עם פרטי הקמפיין, כפילות, שיתוף בוואטסאפ, fbq), הקובץ dist/kehila/early/index.html
// עם תגיות השיתוף, והלשונית "הרשמה מוקדמת" במסך הניהול והפרדתה מ"לידים למשרד".
// השרת כאן הוא הקוד האמיתי של server/src/waitlist.js מעל מסד זמני בזיכרון (לא D1 ולא השרת החי).
// הרצה: node --no-warnings scripts/prompt78-check.mjs [תיקיית צילומים]    PART=page,phone,admin,dist מריץ חלק אחד
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'
import { earlySignup, earlySignupsAdmin } from '../server/src/waitlist.js'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-78'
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
const CITIES = JSON.parse(readFileSync('src/config/cities-il.json', 'utf8'))
const CAMPAIGN = '?utm_source=facebook&utm_medium=paid_social&utm_campaign=early-dec&utm_content=video-a&fbclid=IwAR_test78'
const STAFF = { name: 'איציק', email: 'itzik@test.local', approver: true }

// ---------------------------------------------------------------- the server: its real code over a database in memory
function makeServer() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('server/schema.sql', 'utf8'))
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
  const s = { log: [], mode: 'up', license: 'verified', rows: () => db.prepare('SELECT * FROM community_waitlist ORDER BY created_at, rowid').all() }
  let n = 0
  const tools = { allowed: async () => true, lookupLicense: async () => ({ status: s.license }), newId: () => (++n).toString(16).padStart(16, '0') }
  const req = (path, method, body) => new Request('http://x' + path, { method, ...(body ? { body } : {}) })
  s.signup = (body) => earlySignup(env, req('/api/early-signup', 'POST', JSON.stringify(body)), tools)
  s.answer = async (path, method, body, auth) => {
    if (path === '/api/early-signup' && method === 'POST') return earlySignup(env, req(path, method, body), tools)
    if (path === '/api/me') return Response.json({ ok: true, member: null, staff: STAFF })
    if (path.startsWith('/api/admin/')) {
      if (auth !== 'Bearer s78') return Response.json({ error: 'המסך הזה פתוח למאשרים בלבד.' }, { status: 401 })
      if (path.startsWith('/api/admin/early-signups')) return earlySignupsAdmin(env, req(path, method, body), path, STAFF)
      // the office's leads: another list, with a lead of its own
      if (path === '/api/admin/leads') return Response.json({ leads: [{ id: 'aaaaaaaaaaaaaaaa', name: 'ליד של המשרד', phone: '052-888-0001', city: 'חולון', note: 'מעוניין במידע על המשרד', status: 'new', created_at: Date.now() - 3600_000, updated_at: null, updated_by: null }], mail_to: '' })
      if (path === '/api/admin/members') return Response.json({ members: [], mail: [], mailReady: true })
      if (path === '/api/admin/staff') return Response.json({ staff: [] })
    }
    return Response.json({ error: 'לא נמצא.' }, { status: 404 })
  }
  return s
}
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS' }

async function device(server, { vp = PHONE, staff = false, fbq = false } = {}) {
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
    server.log.push({ method, path: url.pathname, body: body ? JSON.parse(body) : null })
    if (server.mode === 'down') return req.abort('connectionrefused').catch(() => {})
    const res = await server.answer(url.pathname, method, body, req.headers().authorization)
    return req.respond({ status: res.status, headers: CORS, contentType: 'application/json', body: await res.text() }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.staff) localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: 's78', member: null, staff: o.staff }))
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: 'day', until: 4e12 }))
    if (o.fbq) {
      window.__fbq = []
      window.fbq = (...a) => window.__fbq.push(a)
    }
    // what "העתקת טלפון" and "ייצוא CSV" hand over
    window.__copied = []
    try {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => void window.__copied.push(t) } })
    } catch {}
    window.__files = []
    const make = URL.createObjectURL.bind(URL)
    // the first three bytes too: reading a file as text drops the mark Excel needs
    URL.createObjectURL = (b) => (b.arrayBuffer().then((buf) => window.__files.push({ mark: [...new Uint8Array(buf.slice(0, 3))].join(), text: new TextDecoder().decode(buf) })), make(b))
  }, { staff: staff ? STAFF : null, fbq })
  page.go = async (path, ms = 600) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
    await wait(ms)
  }
  page.tap = async (sel, ms = 300) => {
    await page.waitForSelector(sel, { timeout: 8000 })
    await page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center', behavior: 'instant' }); el.click() })
    await wait(ms)
  }
  page.fill = async (sel, v) => {
    await page.waitForSelector(sel, { timeout: 8000 })
    await page.$eval(sel, (el, v) => {
      Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, v)
    await wait(150)
  }
  page.has = (sel) => page.$(sel).then((x) => !!x)
  page.words = (sel = '#root') => page.$eval(sel, (e) => e.innerText).catch(() => '')
  page.wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  return page
}
const person = { full_name: 'אורית שמש', license_no: '2718281', phone: '052-555-0199', email: 'orit@test.local' }
/** fills the four fields that are typed */
async function typeIn(page, p = person) {
  await page.fill('[data-f="full_name"]', p.full_name)
  await page.fill('[data-f="license_no"]', p.license_no)
  await page.fill('[data-f="phone"]', p.phone)
  await page.fill('[data-f="email"]', p.email)
}
/** opens the cities' list, types, and picks a city by a press */
async function pickCity(page, typed, city) {
  await page.tap('[data-f="cities"]', 200)
  await page.fill('[data-f="cities"]', typed)
  await page.tap(`[data-city-list] [data-city="${city}"]`, 200)
}
const tags = (page) => page.$$eval('[data-city-tag]', (l) => l.map((e) => e.dataset.cityTag))

const parts = {
  // ---------------------------------------------------------------- the page on a computer: words, form, cities, sending
  async page() {
    const srv = makeServer()
    const page = await device(srv, { vp: DESK, fbq: true })
    await page.go('/kehila/early' + CAMPAIGN)
    const t = await page.evaluate(() => {
      const q = (s) => document.querySelector(s)
      const box = (s) => q(s).getBoundingClientRect().toJSON()
      return {
        logo: q('.ke-pitch [data-community-logo] img')?.alt,
        logoSeen: q('.ke-pitch [data-community-logo] img')?.naturalWidth > 0,
        pill: q('[data-pill]').innerText.trim(),
        dot: getComputedStyle(q('[data-pill] i')).width,
        h1: q('[data-title]').innerText.replace(/\s+/g, ' ').trim(),
        mark: q('[data-title] mark').innerText,
        markColor: getComputedStyle(q('[data-title] mark')).color,
        h1Color: getComputedStyle(q('[data-title]')).color,
        sub: q('[data-sub]').innerText.trim(),
        value: q('[data-value]').innerText.trim(),
        card: [q('.ke-card h2').innerText, q('.ke-lead').innerText],
        labels: [...document.querySelectorAll('.ke-field > span, .ke-field > label')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
        holders: ['full_name', 'license_no', 'phone', 'email'].map((f) => q(`[data-f="${f}"]`).placeholder),
        send: q('[data-act="send"]').innerText.trim(),
        pitch: box('.ke-pitch'), side: box('.ke-card'), val: box('[data-value]'),
        bg: getComputedStyle(q('.ke')).backgroundImage.includes('gradient'),
        dn: [...document.querySelectorAll('.dn')].every((e) => getComputedStyle(e).display === 'none'),
        title: document.title,
        privacy: q('[data-link="privacy"]').getAttribute('href'),
        check: q('[data-f="consent"]').type + ':' + q('[data-f="consent"]').checked,
      }
    })
    check('דף: לוגו הקהילה "מתווכים לעסקאות מבית NadlanUP" מוצג', t.logo === 'מתווכים לעסקאות מבית NadlanUP' && t.logoSeen, t.logo)
    check('דף: התגית "הרשמה מוקדמת פתוחה" עם נקודה לפניה', t.pill === 'הרשמה מוקדמת פתוחה' && t.dot === '8px', [t.pill, t.dot])
    check('דף: הכותרת מדויקת, והמילה "בקרוב." בירוק מנטה בהיר', t.h1 === 'הקהילה נפתחת בקרוב. תהיו בפנים מהיום הראשון.' && t.mark === 'בקרוב.' && t.markColor === 'rgb(159, 240, 201)' && t.h1Color !== t.markColor, [t.h1, t.mark, t.markColor])
    check('דף: תת-הכותרת מדויקת', t.sub === 'קהילת שיתופי הפעולה של מתווכי ישראל. השאירו פרטים עכשיו, ונכניס את כל הנרשמים המאומתים ביחד, ביום הפתיחה.', t.sub)
    check('דף: שורת הערך מדויקת', t.value === 'שיתופי פעולה מסודרים בין מתווכים, עם עמלה מוגדרת מראש', t.value)
    check('דף: כרטיס הטופס עם הכותרת, תת-הטקסט, השדות (ריקים, בלי טקסט דוגמה) והכפתור', t.card[0] === 'הרשמה מוקדמת' && t.card[1] === 'לוקח 20 שניות. נאמת את הרישיון ונעדכן אתכם.' && t.labels.join('|') === 'שם מלא|מספר רישיון תיווך|טלפון נייד|אימייל|אזורי עבודה עד 3 יישובים (נבחרו 0/3)' && t.holders.join('|') === '|||' && t.send === 'להרשמה מוקדמת', [t.card, t.labels, t.holders, t.send])
    check('דף, מחשב 1440: שתי עמודות, הכותרות מימין וכרטיס הטופס משמאל, ושורת הערך בתחתית עמודת הכותרות', t.pitch.left >= t.side.right && t.val.top >= t.pitch.bottom && t.val.left >= t.side.right, [t.pitch, t.side, t.val])
    check('דף: רקע ירוק כהה משלו, ומתג יום ולילה לא מופיע עליו', t.bg && t.dn)
    check('דף: צ\'קבוקס חובה, לא מסומן מראש, עם קישור למדיניות הפרטיות', t.check === 'checkbox:false' && /\/privacy$/.test(t.privacy), [t.check, t.privacy])
    check('דף: כותרת הלשונית בדפדפן', t.title === 'הרשמה מוקדמת | מתווכים לעסקאות', t.title)
    check('דף, מחשב: אין גלילה הצידה', (await page.wide()) <= 0)
    await page.screenshot({ path: `${out}/early-desktop.png` })

    // a form with nothing in it
    await page.tap('[data-act="send"]')
    const errs = await page.$$eval('[data-err]', (l) => l.map((e) => e.dataset.err))
    check('שליחה ריקה: שגיאה ליד כל שדה חובה, ושום דבר לא נשלח לשרת', errs.join() === 'full_name,license_no,phone,email,cities,consent_privacy' && srv.log.length === 0, [errs, srv.log.length])

    // the cities
    await page.tap('[data-f="cities"]', 250)
    const all = await page.$$eval('[data-city-list] [data-city]', (l) => l.map((e) => e.dataset.city))
    check('ערים: לחיצה על השדה פותחת רשימה של כל הערים והמועצות', all.length === CITIES.length && all.length > 150 && all.includes('תל אביב - יפו') === CITIES.includes('תל אביב - יפו'), all.length)
    await page.keyboard.type('ג')
    await wait(250)
    const g = await page.$$eval('[data-city-list] [data-city]', (l) => l.map((e) => e.dataset.city))
    const starts = CITIES.filter((c) => c.startsWith('ג'))
    const firstOther = g.findIndex((c) => !c.startsWith('ג'))
    check('ערים: הקלדת "ג" ממיינת לפי הכלל של פרומפט 118: קודם שמות שמתחילים ב-ג ואחריהם שמות שמכילים ג, ובתוך כל קבוצה לפי גודל היישוב', ((list) => { const people = new Map(list.places.map((p) => [p[0], p[2]])); list.regions.forEach((r, i) => people.set(`${r} (אזור)`, list.places.reduce((n, p) => n + (p[3] === i ? p[2] : 0), 0))); const head = firstOther < 0 ? g : g.slice(0, firstOther); const tail = firstOther < 0 ? [] : g.slice(firstOther); const bySize = (l) => l.every((c, i) => i === 0 || people.get(l[i - 1]) >= people.get(c)); return g.length > 20 && g.every((c) => people.has(c)) && head.length > 3 && head.every((c) => c.startsWith('ג')) && tail.every((c) => c.includes('ג') && !c.startsWith('ג')) && bySize(head) && bySize(tail) && g[0] === 'גבעתיים' && starts.filter((c) => !g.includes(c)).every((c) => people.get(c) <= people.get(head.at(-1))) })(JSON.parse(readFileSync('public/geo/localities.json', 'utf8'))), [g.slice(0, 14), starts.length, firstOther])
    await page.tap('[data-city-list] [data-city="גבעתיים"]', 200)
    await page.keyboard.type('חולו')
    await wait(200)
    await page.keyboard.press('Enter')
    await wait(200)
    await pickCity(page, 'בת', 'בת ים')
    check('ערים: בחירה בלחיצה וב-Enter, וכל עיר שנבחרה היא תגית', (await tags(page)).join() === 'גבעתיים,חולון,בת ים', await tags(page))
    await page.tap('[data-city-tag="חולון"] button', 200)
    check('ערים: ה-X של תגית מסיר את העיר', (await tags(page)).join() === 'גבעתיים,בת ים', await tags(page))
    await page.tap('[data-f="cities"]', 200)
    const ticked = await page.$$eval('[data-city-list] [aria-selected="true"]', (l) => l.map((e) => e.dataset.city))
    check('ערים: ברשימה הפתוחה הערים שנבחרו מסומנות', ticked.sort().join() === ['בת ים', 'גבעתיים'].sort().join(), ticked)
    await page.fill('[data-f="cities"]', 'קקקקק')
    check('ערים: חיפוש בלי תוצאה מקבל הודעה מסודרת', await page.has('[data-city-list] [data-none]'))
    await page.fill('[data-f="cities"]', '')
    await page.keyboard.press('Escape')
    await wait(150)
    check('ערים: Escape סוגר את הרשימה', !(await page.has('[data-city-list]')))

    // sending
    await typeIn(page)
    await page.tap('[data-f="consent"]')
    await page.tap('[data-act="send"]', 700)
    const row = srv.rows()[0]
    const sent = srv.log.find((l) => l.path === '/api/early-signup')?.body
    check('שליחה: נשלחת אל POST /api/early-signup עם כל הפרטים והערים', !!sent && sent.full_name === person.full_name && sent.license_no === person.license_no && sent.cities.join() === 'גבעתיים,בת ים' && sent.consent_privacy === true, sent)
    check('שליחה: פרטי הקמפיין מהכתובת (UTM ו-fbclid) נשלחים ונשמרים', row?.utm_source === 'facebook' && row?.utm_medium === 'paid_social' && row?.utm_campaign === 'early-dec' && row?.utm_content === 'video-a' && row?.fbclid === 'IwAR_test78', row)
    check('שליחה: נשמר נרשם אחד, עם הטלפון והערים', srv.rows().length === 1 && row.phone === '0525550199' && row.cities_json === '["גבעתיים","בת ים"]' && row.license_status === 'verified', row)
    const done = await page.evaluate(() => ({ state: document.querySelector('.ke-done')?.dataset.state, words: document.querySelector('.ke-done')?.innerText, invite: document.querySelector('[data-act="invite-friend"]')?.innerText.trim(), share: !!document.querySelector('[data-act="share-wa"]'), form: !!document.querySelector('[data-form="early"]'), fbq: window.__fbq }))
    check('אחרי שליחה: מסך אישור ברור במקום הטופס', done.state === 'new' && /נרשמתם/.test(done.words) && !done.form, done.words)
    check('אחרי שליחה: כפתור "הזמנת חבר" במקום הלינק הישן של שיתוף בוואטסאפ', done.invite === 'הזמנת חבר' && !done.share, done)
    check('אחרי שליחה: fbq("track", "Lead") הופעל פעם אחת', JSON.stringify(done.fbq) === '[["track","Lead"]]', done.fbq)
    await page.screenshot({ path: `${out}/early-done-desktop.png` })
    check('דף, מחשב: אין שגיאות בדף', page.errors.length === 0, page.errors)

    // the same person again, from another device, with no pixel on the page
    const again = await device(srv, { vp: DESK })
    await again.go('/kehila/early')
    await typeIn(again, { ...person, email: 'other@test.local', phone: '+972 52 555 0199' })
    await pickCity(again, 'חיפ', 'חיפה')
    await again.tap('[data-f="consent"]')
    await again.tap('[data-act="send"]', 700)
    const twin = await again.evaluate(() => ({ state: document.querySelector('.ke-done')?.dataset.state, words: document.querySelector('.ke-done')?.innerText ?? '', share: !!document.querySelector('[data-act="share-wa"]') }))
    check('כפילות: אותו טלפון שוב מקבל מסך "כבר נרשמתם להרשמה המוקדמת", עם שיתוף, ולא נשמר נרשם שני', twin.state === 'already' && twin.words.includes('כבר נרשמתם להרשמה המוקדמת') && twin.share && srv.rows().length === 1, twin)
    check('בלי fbq בדף: ההרשמה עובדת בלי שגיאה ובלי פיקסל מומצא', again.errors.length === 0 && (await again.evaluate(() => typeof window.fbq)) === 'undefined', again.errors)

    // with no campaign in the address nothing of one is sent; and a server that does not answer loses nothing
    const plain = await device(srv, { vp: DESK })
    await plain.go('/kehila/early')
    await typeIn(plain, { full_name: 'נועה בר', license_no: '1618033', phone: '054-555-0111', email: 'noa@test.local' })
    await pickCity(plain, 'ג', 'גדרה')
    await plain.tap('[data-f="consent"]')
    srv.mode = 'down'
    await plain.tap('[data-act="send"]', 900)
    const down = await plain.evaluate(() => ({ fail: document.querySelector('[data-fail]')?.innerText ?? '', name: document.querySelector('[data-f="full_name"]')?.value, tags: document.querySelectorAll('[data-city-tag]').length }))
    check('תקלה: כשאין חיבור לשרת מוצגת הודעה בעברית, והטופס נשאר מלא', /אין חיבור לשרת/.test(down.fail) && down.name === 'נועה בר' && down.tags === 1, down)
    srv.mode = 'up'
    await plain.tap('[data-act="send"]', 700)
    const noMarks = srv.log.filter((l) => l.path === '/api/early-signup').at(-1).body
    check('בלי קמפיין בכתובת: לא נשלח שום פרט קמפיין, וההרשמה נשמרת', !('utm_source' in noMarks) && !('fbclid' in noMarks) && srv.rows().length === 2 && srv.rows()[1].utm_source === '', noMarks)

    // the privacy page
    await plain.go('/privacy')
    check('מדיניות הפרטיות: הקישור מוביל לדף קיים בעברית', (await plain.has('[data-privacy] h1')) && /מדיניות פרטיות/.test(await plain.words('[data-privacy] h1')) && (await plain.wide()) <= 0)
  },

  // ---------------------------------------------------------------- the page on a phone
  async phone() {
    const srv = makeServer()
    const page = await device(srv, { vp: PHONE })
    await page.go('/kehila/early' + CAMPAIGN)
    const t = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect().toJSON()
      const small = [...document.querySelectorAll('.ke-input, [data-act="send"], .cc-field')].filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.className)
      return { logo: box('.ke-pitch [data-community-logo]'), h1: box('[data-title]'), sub: box('[data-sub]'), card: box('.ke-card'), val: box('[data-value]'), small, w: innerWidth, fonts: [...document.querySelectorAll('.ke-input, .cc-type input')].map((e) => parseFloat(getComputedStyle(e).fontSize)) }
    })
    check('טלפון 390: עמודה אחת: לוגו, כותרות, ומיד מתחת כרטיס הטופס', t.logo.top < t.h1.top && t.h1.bottom <= t.sub.top + 1 && t.sub.bottom <= t.card.top && t.card.top - t.sub.bottom < 60 && t.card.width > t.w - 60, t)
    check('טלפון 390: שורת הערך בתחתית, מתחת לכרטיס', t.val.top >= t.card.bottom, [t.val.top, t.card.bottom])
    check('טלפון 390: שדות וכפתור בגובה 44 לפחות, וטקסט השדות 16 (בלי זום באייפון)', t.small.length === 0 && t.fonts.every((f) => f >= 16), [t.small, t.fonts])
    check('טלפון 390: אין גלילה הצידה', (await page.wide()) <= 0)
    await page.screenshot({ path: `${out}/early-phone.png` })
    await page.screenshot({ path: `${out}/early-phone-full.png`, fullPage: true })

    await page.tap('[data-f="cities"]', 250)
    await page.keyboard.type('ג')
    await wait(300)
    const list = await page.evaluate(() => {
      const l = document.querySelector('[data-city-list]').getBoundingClientRect()
      const rows = [...document.querySelectorAll('[data-city-list] [data-city]')]
      return { left: l.left, right: l.right, w: innerWidth, first: rows.slice(0, 5).map((e) => e.dataset.city), h: Math.min(...rows.map((e) => e.getBoundingClientRect().height)), scrolls: document.querySelector('[data-city-list]').scrollHeight > l.height }
    })
    check('טלפון 390: רשימת הערים נפתחת בתוך המסך, עם ערים ב-ג בראש, שורות בגובה 44 וגלילה בתוך הרשימה', list.left >= 0 && list.right <= list.w && list.first.every((c) => c.startsWith('ג')) && list.h >= 44 && list.scrolls, list)
    await page.$eval('[data-city-combo]', (e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
    await page.evaluate(() => scrollBy(0, -90))
    await wait(200)
    await page.screenshot({ path: `${out}/early-cities-gimel-phone.png` })
    await page.tap('[data-city-list] [data-city="גבעתיים"]', 200)
    await pickCity(page, 'ג', 'גבעת שמואל')
    await pickCity(page, 'רמת', 'רמת גן')
    check('טלפון 390: כמה ערים נבחרות, כתגיות בתוך המסך', (await tags(page)).join() === 'גבעתיים,גבעת שמואל,רמת גן' && (await page.wide()) <= 0, await tags(page))
    await page.touchscreen.tap(195, 12)
    await wait(250)
    check('טלפון 390: לחיצה מחוץ לרשימה סוגרת אותה', !(await page.has('[data-city-list]')))
    await typeIn(page)
    await page.tap('[data-f="consent"]')
    await page.tap('[data-act="send"]', 700)
    check('טלפון 390: ההרשמה נשמרת עם שלוש הערים ופרטי הקמפיין', srv.rows().length === 1 && srv.rows()[0].cities_json === '["גבעתיים","גבעת שמואל","רמת גן"]' && srv.rows()[0].utm_campaign === 'early-dec', srv.rows()[0])
    check('טלפון 390: מסך האישור בלי גלילה הצידה ובלי שגיאות', (await page.has('.ke-done[data-state="new"]')) && (await page.wide()) <= 0 && page.errors.length === 0, page.errors)
    await page.screenshot({ path: `${out}/early-done-phone.png` })
  },

  // ---------------------------------------------------------------- the file Facebook and WhatsApp read
  async dist() {
    if (process.env.SKIP_BUILD !== '1') execSync('npm run build:site', { stdio: 'ignore', env: { ...process.env, VITE_BASE: '/' } })
    const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
    const meta = (html, key) => html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1]
    const e = read('dist/kehila/early/index.html')
    check('בנייה: נוצר dist/kehila/early/index.html', e.length > 500)
    check('בנייה: og:title ו-og:description של ההרשמה המוקדמת', meta(e, 'og:title') === 'הקהילה נפתחת בקרוב - הרשמה מוקדמת למתווכים' && /מתווכי ישראל/.test(meta(e, 'og:description') ?? ''), [meta(e, 'og:title'), meta(e, 'og:description')])
    check('בנייה: og:image הוא og-kehila.jpg ו-og:url הוא https://nadlanup.co.il/kehila/early', meta(e, 'og:image') === 'https://nadlanup.co.il/og-kehila.jpg' && meta(e, 'og:url') === 'https://nadlanup.co.il/kehila/early' && existsSync('dist/og-kehila.jpg'), [meta(e, 'og:image'), meta(e, 'og:url')])
    check('בנייה: כותרת הדף, ואותם קבצי האתר כמו דף הבית', e.includes('<title>הרשמה מוקדמת | מתווכים לעסקאות</title>') && /src="\/assets\/[^"]+\.js"/.test(e) && e.match(/src="\/assets\/[^"]+\.js"/)?.[0] === read('dist/index.html').match(/src="\/assets\/[^"]+\.js"/)?.[0])
    const k = read('dist/kehila/index.html')
    check('בנייה: דף הקהילה ודף הבית נשארו עם התגיות שלהם', meta(k, 'og:url') === 'https://nadlanup.co.il/kehila' && meta(k, 'og:title') === 'מתווכים לעסקאות - הקהילה החינמית למתווכים בישראל' && meta(read('dist/index.html'), 'og:url') === 'https://nadlanup.co.il/', [meta(k, 'og:url'), meta(k, 'og:title')])
    check('בנייה: אין מזהה פיקסל של פייסבוק בקוד (רק שימוש ב-fbq אם הוא קיים)', !/fbq\(\s*['"]init['"]/.test(e) && !/connect\.facebook\.net/.test(e))
  },

  // ---------------------------------------------------------------- the admin's tab
  async admin() {
    const srv = makeServer()
    srv.license = 'verified'
    await srv.signup({ ...person, cities: ['חולון', 'בת ים'], consent_privacy: true, utm_source: 'facebook', utm_medium: 'paid_social', utm_campaign: 'early-dec', utm_content: 'video-a', fbclid: 'IwAR_x' })
    await wait(15)
    srv.license = 'not_found'
    await srv.signup({ full_name: 'נועה בר', license_no: '1618033', phone: '054-555-0111', email: 'noa@test.local', cities: ['חיפה'], consent_privacy: true })
    await wait(15)
    srv.license = 'unavailable'
    await srv.signup({ full_name: 'דוד לוי', license_no: '3141592', phone: '050-555-0122', email: 'david@test.local', cities: ['גבעתיים', 'רמת גן'], consent_privacy: true, fbclid: 'IwAR_y' })

    for (const [dev, vp] of [['מחשב 1440', DESK], ['טלפון 390', PHONE]]) {
      const page = await device(srv, { vp, staff: true })
      await page.go('/kehila/admin#early', 900)
      await page.waitForSelector('[data-signup]', { timeout: 10000 })
      const nav = await page.evaluate(() => {
        const tabs = [...document.querySelectorAll('.an-tabs [data-view]')]
        return {
          labels: tabs.map((b) => b.querySelector('.an-long').textContent),
          seen: tabs.map((b) => [...b.querySelectorAll('.an-long, .an-short')].find((e) => getComputedStyle(e).display !== 'none')?.textContent),
          inside: tabs.every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5 && r.width > 40 }),
          on: document.querySelector('.an-tabs .is-on')?.dataset.view,
          badge: document.querySelector('[data-early-new]')?.dataset.earlyNew,
          leadsBadge: document.querySelector('[data-leads-new]')?.dataset.leadsNew,
        }
      })
      if (vp === DESK) {
        check('ניהול: לשונית "הרשמה מוקדמת" נפרדת, ולשונית הלידים נקראת "לידים למשרד"', nav.labels.join('|') === 'סקירה|בקשות|הרשמה מוקדמת|לידים למשרד|מתווכים|פילוח|צוות וכלים' && nav.on === 'early', nav.labels)
        check('ניהול: על כל לשונית המונה שלה: 3 נרשמים חדשים, וליד אחד למשרד', nav.badge === '3' && nav.leadsBadge === '1', nav)
      } else check('ניהול, טלפון 390: שבע הלשוניות בסרגל התחתון, כולן בתוך המסך, והשתיים בשמות שונים', nav.inside && nav.seen.length === 7 && nav.seen[2] === 'מוקדמת' && nav.seen[3] === 'לידי משרד', nav)
      const view = await page.evaluate(() => ({
        title: document.querySelector('[data-panel="early"] h2').innerText,
        nums: [document.querySelector('[data-num="new"]').innerText, document.querySelector('[data-num="all"]').innerText],
        names: [...document.querySelectorAll('[data-signup] [data-name]')].map((e) => e.innerText),
        lic: [...document.querySelectorAll('[data-signup] [data-license-status]')].map((e) => e.dataset.licenseStatus + ':' + e.innerText.trim()),
        cities: [...document.querySelectorAll('[data-signup] [data-cities]')].map((e) => [...e.querySelectorAll('li')].map((x) => x.innerText).join()),
        source: [...document.querySelectorAll('[data-signup]')].map((e) => e.querySelector('[data-source] bdi')?.innerText ?? ''),
        phones: [...document.querySelectorAll('[data-signup] [data-phone] bdi')].map((e) => e.innerText),
        chips: [...document.querySelectorAll('.es-filter [data-filter]')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
        low: [...document.querySelectorAll('.es-chip, .es-call, .es-copy, .es-status button, [data-act="save-note"], [data-act="csv"]')].filter((e) => e.getBoundingClientRect().height < 44).length,
      }))
      check(`ניהול, ${dev}: מונה חדשים וסך הכול, והנרשמים מהחדש לישן`, view.title === 'הרשמה מוקדמת לקהילה' && view.nums.join() === (vp === DESK ? '3,3' : '2,3') && view.names.join() === 'דוד לוי,נועה בר,אורית שמש', view)
      check(`ניהול, ${dev}: תגית סטטוס הרישיון מרשם המתווכים לכל נרשם`, view.lic.join('|') === 'pending_check:רישיון ממתין לבדיקה|not_found:רישיון לא נמצא ברשם|verified:רישיון נמצא ברשם המתווכים', view.lic)
      check(`ניהול, ${dev}: הערים, הטלפון ומקור הקמפיין (רק למי שהגיע מקמפיין)`, view.cities.join('|') === 'גבעתיים,רמת גן|חיפה|חולון,בת ים' && view.phones.join() === '050-5550122,054-5550111,052-5550199' && view.source.join('|') === 'פייסבוק||פייסבוק · paid_social · early-dec · video-a', view)
      check(`ניהול, ${dev}: סינון לפי סטטוס: הכול, חדש, אומת, בטיפול, הוזמן, וכפתורים בגובה 44`, view.chips.join('|') === (vp === DESK ? 'הכול 3|חדש 3|אומת 0|בטיפול 0|הוזמן 0' : 'הכול 3|חדש 2|אומת 0|בטיפול 0|הוזמן 1') && view.low === 0, [view.chips, view.low])
      check(`ניהול, ${dev}: אין גלילה הצידה`, (await page.wide()) <= 0)
      await page.screenshot({ path: `${out}/admin-early-${vp === DESK ? 'desktop' : 'phone'}.png` })

      if (vp === DESK) {
        const found = {}
        for (const [by, q] of [['שם', 'נועה'], ['טלפון', '052-555'], ['מייל', 'david@'], ['רישיון', '2718281'], ['עיר', 'חיפה'], ['עיר נוספת', 'בת ים']]) {
          await page.fill('[data-f="early-search"]', q)
          found[by] = await page.$$eval('[data-signup] [data-name]', (l) => l.map((e) => e.innerText).join())
        }
        check('ניהול: חיפוש לפי שם, טלפון, מייל, רישיון ועיר', JSON.stringify(found) === JSON.stringify({ שם: 'נועה בר', טלפון: 'אורית שמש', מייל: 'דוד לוי', רישיון: 'אורית שמש', עיר: 'נועה בר', 'עיר נוספת': 'אורית שמש' }), found)
        await page.fill('[data-f="early-search"]', 'אין כזה')
        check('ניהול: חיפוש בלי תוצאה מקבל הודעה וכפתור ניקוי', await page.has('[data-empty="search"] [data-act="clear-search"]'))
        await page.tap('[data-act="clear-search"]')

        // status and note
        const orit = srv.rows().find((r) => r.email === 'orit@test.local').id
        const card = `[data-signup="${orit}"]`
        await page.tap(`${card} .es-status [data-v="verified"]`, 500)
        let row = srv.rows().find((r) => r.id === orit)
        const post = srv.log.filter((l) => l.method === 'POST').at(-1)
        check('ניהול: עדכון סטטוס נשמר בשרת דרך /api/admin/early-signups/:id/status, עם מי שעדכן', row.status === 'verified' && row.updated_by === 'איציק' && post.path === `/api/admin/early-signups/${orit}/status` && !srv.log.some((l) => l.method === 'POST' && l.path.includes('/leads/')), [row.status, post.path])
        const after = await page.evaluate(() => ({ nums: [document.querySelector('[data-num="new"]').innerText, document.querySelector('[data-num="all"]').innerText], chips: [...document.querySelectorAll('.es-filter [data-filter]')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).join('|'), badge: document.querySelector('[data-early-new]')?.dataset.earlyNew }))
        check('ניהול: אחרי העדכון המונים מתעדכנים: 2 חדשים מתוך 3', after.nums.join() === '2,3' && after.chips === 'הכול 3|חדש 2|אומת 1|בטיפול 0|הוזמן 0' && after.badge === '2', after)
        await page.tap('.es-filter [data-filter="verified"]')
        const only = await page.$$eval('[data-signup] [data-name]', (l) => l.map((e) => e.innerText).join())
        await page.tap('.es-filter [data-filter="invited"]')
        const none = await page.has('[data-empty="status"]')
        await page.tap('.es-filter [data-filter="all"]')
        check('ניהול: הסינון מציג רק את הסטטוס שנבחר, וסטטוס ריק מקבל הודעה', only === 'אורית שמש' && none, [only, none])
        await page.fill(`${card} [data-f="note"]`, 'דיברנו, לחזור ביום הפתיחה')
        await page.tap(`${card} [data-act="save-note"]`, 500)
        row = srv.rows().find((r) => r.id === orit)
        check('ניהול: הערה פנימית נשמרת בשרת, והסטטוס לא משתנה', row.notes === 'דיברנו, לחזור ביום הפתיחה' && row.status === 'verified' && /ההערה נשמרה/.test(await page.words(`${card} [data-by]`)), row.notes)
        for (const st of ['contacted', 'invited']) await page.tap(`${card} .es-status [data-v="${st}"]`, 450)
        row = srv.rows().find((r) => r.id === orit)
        check('ניהול: גם "בטיפול" ו"הוזמן" נשמרים, וההערה נשארת', row.status === 'invited' && row.notes === 'דיברנו, לחזור ביום הפתיחה', row)

        await page.tap(`${card} [data-act="copy-phone"]`)
        check('ניהול: כפתור העתקת הטלפון מעתיק את המספר', (await page.evaluate(() => window.__copied)).join() === '052-5550199' && /הועתק/.test(await page.words(`${card} [data-act="copy-phone"]`)))
        await page.tap('[data-act="csv"]', 500)
        const file = (await page.evaluate(() => window.__files))[0] ?? { mark: '', text: '' }
        const lines = file.text.replace(/^\uFEFF/, '').split('\r\n')
        check('ניהול: ייצוא CSV: קובץ שנפתח בעברית, שורת כותרות ושורה לכל נרשם', file.mark === '239,187,191' && lines.length === 4 && lines[0].startsWith('תאריך הרשמה,שם מלא,מספר רישיון') && lines.some((l) => l.includes('אורית שמש') && l.includes('052-5550199') && l.includes('חולון | בת ים') && l.includes('הוזמן') && l.includes('early-dec')), [lines.length, lines])

        // the office's leads are another tab, with another list
        await page.tap('.an-tabs [data-view="leads"]', 700)
        const leads = await page.evaluate(() => ({ title: document.querySelector('[data-panel="leads"] .lds-title')?.innerText, words: document.querySelector('#dk-view').innerText, early: !!document.querySelector('[data-panel="early"]') }))
        check('הפרדה: בלשונית "לידים למשרד" מופיע רק הליד של המשרד, ואף נרשם של הקהילה', leads.title === 'לידים למשרד' && leads.words.includes('ליד של המשרד') && !/אורית שמש|נועה בר|דוד לוי/.test(leads.words) && !leads.early, leads.title)
        await page.tap('.an-tabs [data-view="early"]', 700)
        const back = await page.words('#dk-view')
        check('הפרדה: בלשונית "הרשמה מוקדמת" מופיעים רק הנרשמים של הקהילה, ולא הליד של המשרד', back.includes('אורית שמש') && !back.includes('ליד של המשרד') && back.includes('רשימה נפרדת מהלידים למשרד'))
      }
      check(`ניהול, ${dev}: אין שגיאות בדף`, page.errors.length === 0, page.errors)
    }
    // whoever is not staff gets nothing of the list
    const res = await srv.answer('/api/admin/early-signups', 'GET', null, 'Bearer other')
    check('הרשאות: בלי התחברות של צוות הרשימה חסומה (401), ואין בה שום פרט', res.status === 401 && !(await res.text()).includes('אורית'))
  },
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
