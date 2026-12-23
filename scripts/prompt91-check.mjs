// פרומפט 91: ניקיון בטיחות קצר, שלושה תיקונים.
// 1. ההדמיה "משוך נכסים מיד 2" (נכסים מומצאים) לא מוצגת ולא פועלת לחשבון מחובר, גם לא לרגע בזמן שהסשן נבדק מול השרת,
//    ושום נכס מומצא לא נשלח לשרת. לאורח ולמצב הדגמה בלי חשבון היא נשארת כמו שהייתה.
// 2. שורת הקרדיט הישנה "נבנה על ידי ISRU-E איציק עוזיאל" לא קיימת יותר, והקרדיט עם הלוגו מופיע פעם אחת בתחתית
//    דף הטיזר ודף הבית של המשרד (דף המשרד נבדק מקומית בלבד: הבדיקה מגישה לדפדפן שלה את מתג ההשקה כבוי).
// 3. בדף הקונה /p/s/:token מתג בהיר / כהה יושב בשורה העליונה של הדף ולא מכסה את "גודל" או שום פרט אחר
//    (טלפון 390 ומחשב 1440, יום ולילה, בלי גלילה אופקית).
// השרת כאן מדומה כולו בתוך הבדיקה: שום בקשה לא מגיעה לשרת החי או ל-D1.
// הרצה: node --no-warnings scripts/prompt91-check.mjs [תיקיית צילומים]     PART=yad2,credit,buyer,shots
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-91'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'yad2,credit,buyer,shots').split(',')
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
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' }
const OLD_CREDIT = 'נבנה על ידי'
const YAD2 = '[data-act="yad2"]'
const ME = { id: '91a0000000000001', name: 'חשבון בדיקה', phone: '050-555-0191', email: 'info@isru.co.il', license: '1234567', work: 'solo', office_name: '', cities: ['חיפה'], areas: '', status: 'approved', license_status: '', registry_name: '' }
const TOKEN = 'p91sharetokenp91sharetok'
const SHARE = {
  ok: true,
  property: { deal: 'sale', group: 'home', type: 'דירה', city: 'חיפה', neighborhood: 'נווה שאנן', street: 'הרצל', rooms: 4, sqm: 98, floor: '3 מתוך 6', parking: 1, elevator: true, renewal: false, extras: ['ממ"ד', 'מרפסת', 'מחסן'], price: 1690000, photos: ['/NADLANIL-DEMO/green/img/il-haifa-carmel.webp', '/NADLANIL-DEMO/green/img/il-kitchen.webp'] },
  sharer: { name: 'רון לוי', phone: '972505550142' },
}

/**
 * A browser of its own. `who`: 'guest' (nobody), 'demo' (a presentation, nobody signed in), 'member' (a signed-in
 * broker), 'member-demo' (a signed-in broker inside a presentation). `meDelay` holds the server's answer about the
 * session, the way a slow network does. `office`: the launch switch is served to this browser as off (local only).
 */
async function device({ who = 'guest', vp = PHONE, mode = 'day', meDelay = 0, office = false } = {}) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  page.errors = []
  page.calls = []
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  await page.setRequestInterception(true)
  page.on('request', async (req) => {
    const url = new URL(req.url())
    if (office && url.pathname.endsWith('/src/config/launchMode.ts')) {
      // the office's home, on this machine only: the same file, with the switch read as off
      const res = await fetch(req.url())
      const body = (await res.text()).replace(/NADLANUP_TEASER_MODE = true/, 'NADLANUP_TEASER_MODE = false')
      return req.respond({ status: 200, contentType: 'text/javascript', body }).catch(() => {})
    }
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    const method = req.method()
    if (method === 'OPTIONS') return req.respond({ status: 204, headers: CORS }).catch(() => {})
    const path = url.pathname
    const signed = who.startsWith('member') && req.headers().authorization === 'Bearer tok91'
    page.calls.push({ method, path, body: req.postData() ?? '' })
    let data = { error: 'צריך להתחבר.' }
    let status = 401
    if (path === `/api/public/buyer-share/${TOKEN}`) [status, data] = [200, SHARE]
    else if (path === '/api/me' && signed) {
      if (meDelay) await new Promise((r) => setTimeout(r, meDelay))
      ;[status, data] = [200, { member: ME, staff: null }]
    } else if (signed && method === 'GET') [status, data] = [200, { ok: true, properties: [], clients: [], posts: [], items: [], chats: [], members: [], unread: 0, profile: null }]
    else if (signed) [status, data] = [200, { ok: true }]
    return req.respond({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(data) }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.who === 'demo') localStorage.setItem('nadlanup-demo-v1', '1')
    if (o.who.startsWith('member')) localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: 'tok91', member: o.me, staff: null }))
    if (o.who === 'member-demo') sessionStorage.setItem('nadlanup-demo-v1', '1')
    if (o.who !== 'guest') localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
    // from the very first element on: was the button ever in the page, even for one frame?
    window.__yad2Seen = 0
    new MutationObserver(() => {
      if (document.querySelector('[data-act="yad2"]')) window.__yad2Seen++
    }).observe(document, { childList: true, subtree: true })
  }, { who, mode, me: ME })
  page.go = async (path, ms = 1200) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
    await wait(ms)
  }
  page.words = (sel = 'body') => page.$eval(sel, (e) => e.innerText).catch(() => '')
  page.sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  return page
}
const CRM = '/app/crm'

const parts = {}
// ================================================================ 1. "משוך נכסים מיד 2"
parts.yad2 = async () => {
  // a visitor and a presentation keep the simulation, exactly as it was
  for (const who of ['guest', 'demo']) {
    const page = await device({ who })
    await page.go(CRM)
    const has = await page.$(YAD2)
    if (who === 'demo') {
      check('מצב הדגמה בלי חשבון: הכפתור "משוך נכסים מיד 2" עדיין מוצג', !!has && (await page.$eval(YAD2, (e) => e.innerText.trim())) === 'משוך נכסים מיד 2')
      await page.$eval(YAD2, (e) => e.click())
      await wait(500)
      check('מצב הדגמה: לחיצה פותחת את חלון ההדמיה', (await page.words()).includes('משיכת נכסים מיד 2'))
    } else {
      check('אורח: המסך נטען בלי שגיאות (ההדמיה לא נוגעת בו)', page.errors.length === 0, page.errors)
    }
    await page.browserContext().close()
  }

  // a signed-in account, with the server slow to answer about the session
  for (const [name, opts] of [
    ['חשבון מחובר (info@isru.co.il)', { who: 'member' }],
    ['חשבון מחובר בזמן שהסשן עדיין נבדק מול השרת (3 שניות)', { who: 'member', meDelay: 3000 }],
    ['חשבון מחובר בתוך מצב הדגמה', { who: 'member-demo' }],
    ['חשבון מחובר, מחשב 1440', { who: 'member', vp: DESK }],
  ]) {
    const page = await device(opts)
    await page.goto(green + CRM, { waitUntil: 'domcontentloaded', timeout: 60000 })
    // while the session is still on its way: looked at again and again, from the first paint
    const early = []
    for (let i = 0; i < 12; i++) {
      early.push(await page.evaluate((sel) => !!document.querySelector(sel), YAD2).catch(() => false))
      await new Promise((r) => setTimeout(r, 150))
    }
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
    await wait(opts.meDelay ? 3200 : 1500)
    const seen = await page.evaluate(() => window.__yad2Seen)
    const onCrm = await page.$('[data-act="new-client"]')
    check(`${name}: מסך ה-CRM מוצג`, !!onCrm, await page.evaluate(() => location.pathname))
    check(`${name}: הכפתור לא מוצג, ולא הופיע אפילו לרגע בזמן הטעינה`, (await page.$(YAD2)) === null && seen === 0 && early.every((x) => !x), { seen, early })
    const words = await page.words()
    check(`${name}: אין בעמוד "משוך נכסים מיד 2" ואין חלון הדמיה`, !words.includes('משוך נכסים מיד 2') && !words.includes('משיכת נכסים מיד 2'))
    // nothing that can start it: no control of the page leads to the simulation
    const tried = await page.evaluate(() => {
      for (const el of document.querySelectorAll('button, a, [role="button"]')) if (/יד\s*2/.test(el.textContent ?? '')) return el.textContent.trim().slice(0, 60)
      return ''
    })
    check(`${name}: אין בעמוד אף כפתור או קישור שמפעיל משיכה מיד 2`, tried === '', tried)
    const wrote = page.calls.filter((c) => c.method !== 'GET' && (c.body.includes('נמשך מיד 2') || c.body.includes('בסימולציה')))
    check(`${name}: שום נכס מומצא לא נשלח לשרת`, wrote.length === 0, wrote.map((c) => c.path))
    check(`${name}: בלי שגיאות בעמוד`, page.errors.length === 0, page.errors)
    await page.browserContext().close()
  }

  const src = readFileSync('src/crm/ClientsTable.tsx', 'utf8')
  check('בקוד: הכפתור, פתיחת החלון ושמירת הנכסים תלויים כולם באותו תנאי (אין חשבון על המכשיר)', /const YAD2_DEMO = !session/.test(src) && /\{YAD2_DEMO && \(\s*<button[^>]*data-act="yad2"/.test(src) && /open=\{pulling && YAD2_DEMO\}/.test(src) && /if \(!YAD2_DEMO\) return setPulling\(false\)/.test(src))
  check('בקוד: הסשן נקרא מהמכשיר לפני הציור הראשון (קבוע של המודול, לא תוצאה של קריאה לשרת)', /export const session: Session \| null = read\(\)/.test(readFileSync('src/auth/session.ts', 'utf8')))
  check('קוד ההדמיה לאורחים לא נמחק', /function Yad2\(/.test(src) && /yad2Demo/.test(src))
}

// ================================================================ 2. the credit of ISRU-E
const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]))
const credit = (page) =>
  page.evaluate((old) => {
    const all = [...document.querySelectorAll('[data-credit]')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
    const last = all.at(-1)
    const r = last?.getBoundingClientRect()
    return {
      shown: all.length,
      places: all.map((e) => e.dataset.credit),
      logo: all.filter((e) => e.querySelector('img')).length,
      text: last?.innerText.trim() ?? '',
      old: document.body.innerText.includes(old),
      isru: (document.body.innerText.match(/ISRU-E/g) ?? []).length,
      atEnd: !!r && r.bottom + window.scrollY >= document.documentElement.scrollHeight - 140,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  }, OLD_CREDIT)
parts.credit = async () => {
  const files = walk('src').filter((f) => /\.(tsx?|css)$/.test(f))
  const still = files.filter((f) => readFileSync(f, 'utf8').includes(OLD_CREDIT) || readFileSync(f, 'utf8').includes('איציק עוזיאל'))
  check('בקוד: השורה הישנה "נבנה על ידי ISRU-E איציק עוזיאל" לא קיימת באף קובץ', still.length === 0, still)
  check('בקוד: רכיב הקרדיט עם הלוגו (פרומפט 80) במקומו, פעם אחת בשורש האתר', readFileSync('src/components/BuiltBy.tsx', 'utf8').includes('המערכת פותחה ע"י') && (readFileSync('src/bootstrap.tsx', 'utf8').match(/<BuiltBy \/>/g) ?? []).length === 1)

  for (const [name, opts, isOffice] of [
    ['דף הטיזר, טלפון 390', { vp: PHONE }, false],
    ['דף הטיזר, מחשב 1440', { vp: DESK }, false],
    ['דף הבית של המשרד (מקומי), טלפון 390', { vp: PHONE, office: true }, true],
    ['דף הבית של המשרד (מקומי), מחשב 1440', { vp: DESK, office: true }, true],
    ['דף הבית של המשרד (מקומי), לילה 390', { vp: PHONE, office: true, mode: 'night' }, true],
  ]) {
    const page = await device(opts)
    await page.go('/', 1500)
    const words = await page.words()
    check(`${name}: זה הדף הנכון`, isOffice ? !words.includes('בונים פה שינוי') && !!(await page.$('.foot-note')) : words.includes('בונים פה שינוי'), words.slice(0, 80))
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await wait(500)
    const c = await credit(page)
    check(`${name}: אין שורת קרדיט ישנה כפולה`, !c.old, c)
    check(`${name}: הקרדיט עם הלוגו מופיע פעם אחת בדיוק, בתחתית העמוד`, c.shown === 1 && c.logo === 1 && c.places[0] === 'page' && c.text.includes('ISRU-E') && c.atEnd, c)
    check(`${name}: בלי גלילה אופקית`, c.sideways <= 0, c.sideways)
    await page.browserContext().close()
  }
}

// ================================================================ 3. the buyer's page
/** where the light/dark control is, and whether it sits on anything of the page */
const modeBox = (page) =>
  page.evaluate(() => {
    const hit = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5
    const btn = document.querySelector('[data-act="mode"]')
    const float = [...document.querySelectorAll('nav.dn')].filter((e) => e.getClientRects().length)
    const size = document.querySelector('.pubp-facts [data-fact="size"]')
    if (!btn) return { btn: false, float: float.length, size: !!size }
    const b = btn.getBoundingClientRect()
    // everything of the page that holds words or a picture, apart from the control itself and what holds it
    const parts = [...document.querySelectorAll('[data-page="buyer-share"] *')].filter((e) => !btn.contains(e) && !e.contains(btn) && e.getClientRects().length && (e.children.length === 0 || e.matches('a, button, dt, dd, li, h1, h2, p, img')))
    const over = parts.filter((e) => hit(b, e.getBoundingClientRect())).map((e) => `${e.tagName.toLowerCase()}.${e.className}`.slice(0, 50))
    const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
    return {
      btn: true,
      float: float.length,
      size: !!size,
      overSize: !!size && hit(b, size.getBoundingClientRect()),
      over,
      w: Math.round(b.width),
      h: Math.round(b.height),
      free: !!top && (top === btn || btn.contains(top)),
      inView: b.left >= 0 && b.right <= innerWidth && b.top >= 0,
      fixed: getComputedStyle(btn).position === 'fixed',
      pressed: btn.getAttribute('aria-pressed'),
      label: btn.getAttribute('aria-label'),
      mode: document.documentElement.dataset.mode,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  })
parts.buyer = async () => {
  for (const [name, vp, mode] of [
    ['טלפון 390, יום', PHONE, 'day'],
    ['טלפון 390, לילה', PHONE, 'night'],
    ['מחשב 1440, יום', DESK, 'day'],
    ['מחשב 1440, לילה', DESK, 'night'],
  ]) {
    const page = await device({ vp, mode })
    await page.go(`/p/s/${TOKEN}`, 1500)
    await page.waitForSelector('[data-page="buyer-share"][data-state="ready"]', { timeout: 15000 })
    const m = await modeBox(page)
    check(`${name}: בעמוד מוצגת התווית "גודל" ומתג בהיר / כהה`, m.btn && m.size && m.mode === mode && (await page.$eval('[data-fact="size"] dt', (e) => e.textContent.trim())) === 'גודל', m)
    check(`${name}: המתג לא עולה על "גודל" ולא על שום פרט אחר של העמוד`, m.overSize === false && m.over.length === 0, m.over)
    check(`${name}: אין יותר מתג צף מעל העמוד, והמתג הוא חלק מהשורה העליונה`, m.float === 0 && !m.fixed, m)
    check(`${name}: המתג נוח ללחיצה (44 פיקסלים לפחות), גלוי ולא מוסתר`, m.h >= 44 && m.w >= 44 && m.free && m.inView, m)
    check(`${name}: בלי גלילה אופקית`, m.sideways <= 0, m.sideways)
    // scrolled all the way down, where the float used to sit on the details
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await wait(400)
    const low = await page.evaluate(() => {
      const size = document.querySelector('.pubp-facts [data-fact="size"] dt')
      if (!size) return { found: false }
      size.scrollIntoView({ block: 'end' })
      const r = size.getBoundingClientRect()
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return { found: true, clear: !!top && (top === size || size.contains(top) || top.contains(size)), cover: top ? `${top.tagName.toLowerCase()}.${top.className}`.slice(0, 50) : '' }
    })
    check(`${name}: גם בגלילה לתחתית שום דבר לא מכסה את "גודל"`, low.found && low.clear, low)
    // and it works
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.$eval('[data-act="mode"]', (e) => e.click())
    await wait(500)
    const after = await modeBox(page)
    check(`${name}: לחיצה על המתג מחליפה בין בהיר לכהה`, after.mode === (mode === 'day' ? 'night' : 'day') && after.pressed === (mode === 'day' ? 'true' : 'false') && after.over.length === 0, after)
    check(`${name}: בלי שגיאות בעמוד`, page.errors.length === 0, page.errors)
    await page.browserContext().close()
  }
  // the clean state of a dead link has the control too, and other public pages keep the float they had
  const gone = await device({ vp: PHONE })
  await gone.go('/p/s/doesnotexistdoesnotexist0', 1200)
  const g = await modeBox(gone)
  check('קישור שלא קיים: אותו מתג בשורה העליונה, בלי מתג צף ובלי גלילה אופקית', g.btn && g.float === 0 && g.sideways <= 0 && g.over.length === 0, g)
  await gone.browserContext().close()
  const teaser = await device({ vp: PHONE })
  await teaser.go('/', 1000)
  check('שאר העמודים לא השתנו: בדף הטיזר המתג הצף נשאר', (await teaser.$('nav.dn')) !== null && (await teaser.$('[data-act="mode"]')) === null)
  await teaser.browserContext().close()
}

// ================================================================ the screenshots
parts.shots = async () => {
  for (const mode of ['day', 'night']) {
    const page = await device({ vp: PHONE, mode })
    await page.go(`/p/s/${TOKEN}`, 1500)
    await page.waitForSelector('[data-state="ready"]', { timeout: 15000 })
    await page.screenshot({ path: `${out}/1-buyer-390-${mode}-top.png` })
    await page.$eval('.pubp-facts', (e) => e.scrollIntoView({ block: 'center' }))
    await wait(500)
    await page.screenshot({ path: `${out}/2-buyer-390-${mode}-facts.png` })
    check(`צילום: דף הקונה בטלפון 390, ${mode === 'day' ? 'יום' : 'לילה'}`, (await page.sideways()) <= 0)
    await page.browserContext().close()
  }
  const crm = await device({ who: 'member', vp: PHONE })
  await crm.go(CRM, 1800)
  await crm.screenshot({ path: `${out}/3-crm-signed-in-390.png` })
  check('צילום: CRM של חשבון מחובר בלי כפתור ההדמיה', (await crm.$(YAD2)) === null && (await crm.$('[data-act="new-client"]')) !== null)
  await crm.browserContext().close()
  const crmDesk = await device({ who: 'member', vp: DESK })
  await crmDesk.go(CRM, 1800)
  await crmDesk.screenshot({ path: `${out}/4-crm-signed-in-1440.png` })
  await crmDesk.browserContext().close()
  for (const [name, vp] of [['390', PHONE], ['1440', DESK]]) {
    const office = await device({ vp, office: true })
    await office.go('/', 1500)
    await office.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await wait(900)
    await office.screenshot({ path: `${out}/5-office-foot-${name}.png` })
    const c = await credit(office)
    check(`צילום: תחתית דף המשרד עם קרדיט יחיד (${name})`, c.shown === 1 && !c.old, c)
    await office.browserContext().close()
  }
}

// ================================================================ the run
const started = Date.now()
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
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
