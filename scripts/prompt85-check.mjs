// פרומפט 85: עמוד הבית כעמוד טיזינג ("בונים פה שינוי", "המהפך של עולם התיווך", "ב-ק-ר-ו-ב") מאחורי מתג אחד,
// NADLANUP_TEASER_MODE. הבדיקה עוברת על העמוד בטלפון 390 ובמחשב 1440 (קו הרקיע, הכפתור לקהילה ששומר את פרטי הקמפיין,
// הכניסה לחברים, כרטיסיות "בקרוב", הפוטר), על כך שכתובות המשרד מובילות לטיזינג ושכתובות הקהילה והמערכת נטענות כרגיל,
// על כך שקוד המשרד לא נמחק, ועל תגיות השיתוף אחרי בנייה (גם של /kehila ושל /kehila/early). השרת כאן מדומה.
// הרצה: node scripts/prompt85-check.mjs [תיקיית צילומים]    PART=phone,desk,routes,code,dist מריץ חלק אחד
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-85'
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
const TITLE = 'NadlanUP - המהפך של עולם התיווך | בקרוב'
const DESC = 'בונים פה שינוי. בינתיים - קהילת מתווכים לעסקאות כבר פתוחה בחינם.'
const MARKS = '?utm_source=tiktok&utm_campaign=teaser&fbclid=abc123'
const MEMBER = { id: 'a850000000000001', name: 'נועם לדוגמה', phone: '050-555-0185', email: 'noam@example.com', license: '1234567', work: 'independent', office_name: '', cities: ['תל אביב'], areas: '', status: 'approved', reason: '', is_test: true, created_at: 1, decided_at: 1, decided_by: 'בדיקה' }

/** a visitor, unless demo (the open demo) or member (a signed-in broker) is asked for */
async function device({ vp, mode = 'day', demo = false, member = false, calm = false }) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  if (calm) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  page.errors = []
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text()) && page.errors.push(m.text().slice(0, 250)))
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  await page.setRequestInterception(true)
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: CORS }).catch(() => {})
    const body = member && url.pathname === '/api/me' ? { member: MEMBER, staff: null } : { error: 'לא נמצא.' }
    return req.respond({ status: body.error ? 404 : 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.demo) {
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-member-v1', 'community')
    }
    if (o.member) localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: 't85', member: o.member, staff: null }))
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
  }, { mode, demo, member: member ? MEMBER : null })
  page.go = async (to, ms = 900) => {
    await page.goto(green + to, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 40, { timeout: 40000 })
    await wait(ms)
  }
  page.has = (sel) => page.$(sel).then((x) => !!x)
  page.wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  page.where = () => { const u = new URL(page.url()); return { path: u.pathname.replace(/^\/NADLANIL-DEMO\/green/, '') || '/', search: u.search } }
  page.shot = (name, more = {}) => page.screenshot({ path: `${out}/${name}.png`, ...more })
  return page
}

/** what the teaser shows now */
const teaser = (page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-teaser]')
    if (!root) return null
    const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((v) => { const s = +v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2) }
    // the canvas at its lightest: the middle of the strongest green glow, well over what is really painted
    const CANVAS = 'rgb(9, 64, 47)'
    const ink = (sel) => ratio(getComputedStyle(root.querySelector(sel)).color, CANVAS)
    const box = (sel) => { const r = root.querySelector(sel)?.getBoundingClientRect(); return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) } : null }
    const sky = root.querySelector('[data-skyline]')
    const lines = [...sky.querySelectorAll('.tz-lines path')]
    const a = (sel) => { const el = root.querySelector(sel); const u = new URL(el.href); return { path: u.pathname, search: u.search, text: el.innerText.replace(/\s+/g, ' ').trim() } }
    const credits = [...document.querySelectorAll('[data-credit]')].filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none')
    const all = document.body.innerText
    return {
      all,
      title: document.title,
      tag: root.querySelector('.tz-tag').innerText.trim(),
      h1: root.querySelector('h1').innerText.trim(),
      soon: root.querySelector('.tz-soon').innerText.trim(),
      logo: { alt: root.querySelector('.tz-top img').alt, ok: root.querySelector('.tz-top img').naturalWidth > 0 },
      sky: { ...box('[data-skyline]'), shown: getComputedStyle(sky).display !== 'none' && getComputedStyle(sky).visibility !== 'hidden', paths: lines.length, drawn: lines.every((p) => parseFloat(getComputedStyle(p).strokeDashoffset) === 0), moving: getComputedStyle(lines[1]).animationName, stroke: getComputedStyle(lines[1]).stroke },
      go: { ...a('[data-act="teaser-join"]'), box: box('[data-act="teaser-join"]') },
      login: { ...a('[data-act="teaser-login"]'), box: box('[data-act="teaser-login"]') },
      bridge: root.querySelector('.tz-bridge p').innerText.trim(),
      locked: [...root.querySelectorAll('.tz-locked li')].map((li) => ({ name: li.querySelector('span').innerText.trim(), lock: !!li.querySelector('svg.lucide-lock'), soon: li.querySelector('em').innerText.trim() })),
      privacy: [...root.querySelectorAll('.tz-foot a')].map((e) => ({ path: new URL(e.href).pathname, text: e.innerText.trim() })),
      credits: credits.map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      isru: all.split('ISRU-E').length - 1,
      inks: { h1: ink('h1'), tag: ink('.tz-tag'), bridge: ink('.tz-bridge p'), login: ink('.tz-in'), loginWord: ink('.tz-in strong'), locked: ink('.tz-locked span'), soonTag: ink('.tz-locked em'), privacy: ink('.tz-foot a'), button: ratio(getComputedStyle(root.querySelector('.tz-go')).color, 'rgb(16, 185, 129)') },
      canvas: lum(getComputedStyle(root).backgroundColor),
      tall: window.innerHeight,
    }
  })

async function home(t, vp, phone) {
  const page = await device({ vp })
  await page.go('/' + MARKS, 4600)
  const z = await teaser(page)
  check(`${t}: עמוד הבית הוא הטיזינג: "בונים פה שינוי", "המהפך של עולם התיווך", "ב-ק-ר-ו-ב"`, !!z && z.tag === 'בונים פה שינוי' && z.h1 === 'המהפך של עולם התיווך' && z.soon === 'ב-ק-ר-ו-ב', z && [z.tag, z.h1, z.soon])
  if (!z) return page.browserContext().close()
  check(`${t}: לוגו NadlanUP למעלה, וכותרת הלשונית של הטיזינג`, z.logo.ok && z.logo.alt === 'NadlanUP' && z.title === TITLE, [z.logo, z.title])
  check(`${t}: ה-SVG של קו הרקיע קיים, נראה, וכל הקווים שלו צוירו עד הסוף`, z.sky.shown && z.sky.w >= (phone ? 380 : 700) && z.sky.h >= (phone ? 110 : 200) && z.sky.paths >= 12 && z.sky.drawn && z.sky.stroke !== 'none', z.sky)
  check(`${t}: בלי גלילה הצידה`, (await page.wide()) <= 0, await page.wide())
  check(`${t}: הכפתור הראשי "הצטרפו לקהילה עכשיו" מוביל ל-/kehila/early ושומר את פרטי הקמפיין`, z.go.text === 'הצטרפו לקהילה עכשיו' && z.go.path.endsWith('/kehila/early') && z.go.search === MARKS && z.go.box.h >= 48, z.go)
  check(`${t}: הקישור המשני "כבר חברים בקהילה? כניסה" מוביל ל-/kehila/login`, z.login.text === 'כבר חברים בקהילה? כניסה' && z.login.path.endsWith('/kehila/login') && z.login.box.h >= 44, z.login)
  check(`${t}: המשפט של הגשר לקהילה`, z.bridge === 'בינתיים - קהילת מתווכים לעסקאות כבר פתוחה בחינם.', z.bridge)
  if (phone) check(`${t}: הכפתור לקהילה והכניסה לחברים מעל הקיפול, מתחת לשרטוט ולכותרות`, z.go.box.bottom <= z.tall && z.login.box.bottom <= z.tall && z.sky.top >= 0 && z.sky.bottom <= z.go.box.top + 60, [z.go.box, z.login.box, z.sky, z.tall])
  check(`${t}: שלוש כרטיסיות עם מנעול ו"בקרוב"`, z.locked.length === 3 && z.locked.every((c) => c.lock && c.soon === 'בקרוב' && c.name.length > 3), z.locked)
  check(`${t}: בפוטר קישור אחד למדיניות פרטיות (/privacy)`, z.privacy.length === 1 && z.privacy[0].path.endsWith('/privacy') && z.privacy[0].text === 'מדיניות פרטיות', z.privacy)
  check(`${t}: קרדיט ISRU-E אחד בלבד בעמוד`, z.credits.length === 1 && z.credits[0].includes('ISRU-E') && z.isru === 1, [z.credits, z.isru])
  check(`${t}: שום דבר מהמשרד לא נחשף, בלי "סוכן" ובלי מקף ארוך`, !/סוכן|משרד|עמלה|₪|%|מחיר|[–—]/.test(z.all), z.all.slice(0, 400))
  check(`${t}: קנבס כהה, וכל הכיתובים בניגודיות 4.5 ומעלה`, z.canvas < 0.02 && Object.values(z.inks).every((v) => v >= 4.5), [z.canvas, z.inks])
  await page.shot(phone ? '1-teaser-top-390' : 'teaser-top-1440')
  if (phone) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await wait(500)
    await page.shot('2-teaser-bottom-390')
    await page.evaluate(() => window.scrollTo(0, 0))
    await wait(300)
  } else {
    // the whole page in one picture: the window grows to the page, so what floats stays in its corner
    const tall = await page.evaluate(() => document.documentElement.scrollHeight)
    await page.setViewport({ ...vp, height: tall })
    await wait(400)
    await page.shot('3-teaser-full-1440')
    await page.setViewport(vp)
    await wait(300)
  }

  // the way to the community: one press, and the campaign's marks arrive with it
  await (await page.$('[data-act="teaser-join"]')).click()
  await page.waitForFunction(() => !document.querySelector('[data-teaser]') && document.querySelector('#root')?.innerText.trim().length > 40, { timeout: 20000 }).catch(() => {})
  await wait(1200)
  const at = page.where()
  check(`${t}: לחיצה על הכפתור מגיעה ל-/kehila/early עם פרטי הקמפיין, והעמוד שם נטען`, at.path === '/kehila/early' && at.search === MARKS && !(await page.has('[data-teaser]')) && (await page.has('.ke')), at)
  check(`${t}: גם שם בלי גלילה הצידה`, (await page.wide()) <= 0)
  if (phone) await page.shot('4-early-after-click-390')
  await page.goBack()
  await wait(900)
  await (await page.$('[data-act="teaser-login"]')).click()
  await wait(1500)
  check(`${t}: הקישור המשני מגיע לעמוד הכניסה`, page.where().path === '/kehila/login' && !(await page.has('[data-teaser]')), page.where())
  check(`${t}: אין שגיאות במסך`, page.errors.length === 0, page.errors)
  await page.browserContext().close()

  // night: the same dark canvas, and the same contrast
  const night = await device({ vp, mode: 'night' })
  await night.go('/', 4600)
  const n = await teaser(night)
  check(`${t}, לילה: הטיזינג כהה וחד גם במצב לילה`, !!n && (await night.evaluate(() => document.documentElement.dataset.mode)) === 'night' && n.canvas < 0.02 && Object.values(n.inks).every((v) => v >= 4.5) && n.sky.drawn && (await night.wide()) <= 0, n && [n.canvas, n.inks])
  await night.shot(`teaser-top-${phone ? 390 : 1440}-night`)
  await night.browserContext().close()

  if (!phone) return
  // less motion asked: the skyline stands built at once
  const calm = await device({ vp, calm: true })
  await calm.go('/', 300)
  const c = await teaser(calm)
  check(`${t}: עם "פחות תנועה" קו הרקיע בנוי מיד, בלי אנימציה`, !!c && c.sky.drawn && c.sky.moving === 'none', c?.sky)
  await calm.browserContext().close()
  // a broker who is signed in is not sent to sign in again
  const mine = await device({ vp, member: true })
  await mine.go('/', 600)
  const m = await teaser(mine)
  check(`${t}: למתווך מחובר הקישור המשני מוביל ישר ל-/app`, !!m && m.login.path.endsWith('/app'), m?.login)
  await mine.browserContext().close()
}

async function routes() {
  const t = 'נתיבים'
  const page = await device({ vp: PHONE })
  // the office's addresses lead to the teaser, with the campaign's marks
  for (const to of ['/join', '/join/office', '/office', '/upgrade', '/about', '/agent/dana-levi', '/no-such-page']) {
    await page.goto(green + to + (to === '/no-such-page' ? '' : MARKS), { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForSelector('[data-teaser]', { timeout: 20000 }).catch(() => {})
    await wait(400)
    const at = page.where()
    check(`${t}: ${to} מוביל לטיזינג${to === '/no-such-page' ? '' : ', עם פרטי הקמפיין'}`, at.path === '/' && (to === '/no-such-page' || at.search === MARKS) && (await page.has('[data-teaser]')), at)
  }
  // the community and the system open as always
  const open = [
    ['/kehila', 'מתווכים לעסקאות'],
    ['/kehila/early', ''],
    ['/kehila/login', ''],
    ['/kehila/admin', ''],
    ['/kehila/join', ''],
    ['/privacy', 'פרטיות'],
    ['/p/abcd2345', ''],
    ['/install', ''],
  ]
  for (const [to, word] of open) {
    await page.goto(green + to, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 40, { timeout: 30000 }).catch(() => {})
    await wait(700)
    const at = page.where()
    const text = await page.evaluate(() => document.querySelector('#root').innerText)
    check(`${t}: ${to} נטען כרגיל, בלי טיזינג`, at.path === to && !(await page.has('[data-teaser]')) && text.trim().length > 40 && text.includes(word), [at, text.slice(0, 120)])
  }
  await page.goto(green + '/app', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await wait(2500)
  check(`${t}: /app למבקר לא נחסם על ידי הטיזינג`, page.where().path.startsWith('/app') || page.where().path.startsWith('/kehila'), page.where())
  check(`${t}: /app למבקר בלי טיזינג על המסך`, !(await page.has('[data-teaser]')))
  check(`${t}: אין שגיאות במסך`, page.errors.length === 0, page.errors)
  await page.browserContext().close()

  const demo = await device({ vp: PHONE, demo: true })
  for (const to of ['/app', '/app/community', '/app/chats', '/app/brokers', '/app/crm']) {
    await demo.go(to, 700)
    check(`${t}: ${to} בדמו נטען כרגיל, עם הסרגל של האפליקציה`, demo.where().path.startsWith('/app') && (await demo.has('.shell')) && !(await demo.has('[data-teaser]')), demo.where())
  }
  // inside the app: the office's own screens lead to the teaser, and so does the call to them in the account's menu
  for (const to of ['/app/office', '/app/office/leads', '/app/agent']) {
    await demo.goto(green + to, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await demo.waitForSelector('[data-teaser]', { timeout: 20000 }).catch(() => {})
    await wait(400)
    check(`${t}: ${to} (מסך של המשרד בתוך האפליקציה) מוביל לטיזינג`, demo.where().path === '/' && (await demo.has('[data-teaser]')), demo.where())
  }
  await demo.go('/app/community', 900)
  const post = await demo.evaluate(() => document.querySelector('[data-upgrade="post"]')?.innerText.replace(/\s+/g, ' ').trim() ?? null)
  check(`${t}: גם בשורת המשרד שבפיד לא כתוב "0% עמלה למשרד"`, post === null || (post.includes('NadlanUP - ב-ק-ר-ו-ב') && !post.includes('עמלה')), post)
  // the account's button is drawn twice (the phone's bar and the computer's): the one on the screen is pressed
  await demo.evaluate(() => [...document.querySelectorAll('[data-act="open-profile"]')].find((b) => b.getClientRects().length > 0)?.click())
  await demo.waitForSelector('[data-profile-menu] [data-upgrade="menu"]', { timeout: 9000 }).catch(() => {})
  await wait(500)
  const row = await demo.evaluate(() => {
    const a = document.querySelector('[data-profile-menu] [data-upgrade="menu"]')
    return a ? { name: a.querySelector('b').innerText.trim(), line: a.querySelector('small').innerText.trim(), path: new URL(a.href).pathname, window: document.querySelector('[data-profile-menu]').innerText } : null
  })
  check(`${t}: ב"החשבון שלי" מתחת ל"בדיקת התאמה למשרד" כתוב "NadlanUP - ב-ק-ר-ו-ב"`, !!row && row.name === 'בדיקת התאמה למשרד' && row.line === 'NadlanUP - ב-ק-ר-ו-ב', row)
  check(`${t}: "0% עמלה למשרד" לא נחשף בחלון החשבון`, !!row && !/עמלה|0%|100%/.test(row.window), row?.window)
  await demo.shot('account-menu-390')
  await demo.evaluate(() => document.querySelector('[data-profile-menu] [data-upgrade="menu"]')?.click())
  await demo.waitForSelector('[data-teaser]', { timeout: 15000 }).catch(() => {})
  await wait(500)
  check(`${t}: לחיצה על "בדיקת התאמה למשרד" מגיעה ישר לעמוד הטיזינג (/)`, demo.where().path === '/' && (await demo.has('[data-teaser]')) && !(await demo.has('[data-profile-menu]')), demo.where())
  check(`${t}: אין שגיאות במסך בתוך האפליקציה`, demo.errors.length === 0, demo.errors)
  await demo.browserContext().close()
}

function code() {
  const t = 'קוד'
  const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
  const flag = read('src/config/launchMode.ts')
  check(`${t}: המתג NADLANUP_TEASER_MODE קיים בקובץ אחד, ודולק`, /^export const NADLANUP_TEASER_MODE = true$/m.test(flag), flag.slice(0, 200))
  const entry = read('src/main-green.tsx')
  const config = read('vite.config.ts')
  check(`${t}: הראוטר ותגיות השיתוף קוראים את אותו מתג`, entry.includes("from './config/launchMode'") && entry.includes('NADLANUP_TEASER_MODE ? <Teaser /> : <HomeGreen />') && config.includes("from './src/config/launchMode'"))
  const kept = { 'src/pages/HomeGreen.tsx': '<HomeGreen />', 'src/join/JoinChoice.tsx': '<JoinChoice />', 'src/join/JoinOffice.tsx': '<JoinOffice />', 'src/office/OfficeStory.tsx': '<OfficeStory standalone />', 'src/pages/About.tsx': '<About />', 'src/pages/Upgrade.tsx': '<Upgrade />', 'src/agent/AgentPage.tsx': '<AgentPage />' }
  const gone = Object.entries(kept).filter(([f, tag]) => read(f).length < 1500 || !entry.includes(tag)).map(([f]) => f)
  check(`${t}: עמודי המשרד הישנים (עמוד הבית, ההצטרפות, המשרד, אודות, שדרוג, עמוד המתווך) קיימים בקבצים ומחוברים לראוטר`, gone.length === 0, gone)
  check(`${t}: הנוסח הקודם של תגיות השיתוף שמור בקובץ הבנייה`, config.includes("title: 'NadlanUP | הדבר הבא בעולם המתווכים'") && config.includes("ogTitle: 'קהילת מתווכים לעסקאות'"))
  check(`${t}: השורה המקורית של המשרד ("0% עמלה למשרד, 100% עמלה למתווך") שמורה ליד המתג וחוזרת איתו`, /OFFICE_CALL_LINE = NADLANUP_TEASER_MODE \? 'NadlanUP - ב-ק-ר-ו-ב' : '0% עמלה למשרד, 100% עמלה למתווך'/.test(flag) && ['<AgentArea />', '<OfficeHub />', '<OfficeScreen />'].every((x) => entry.includes(x)))
  const added = ['src/pages/Teaser.tsx', 'src/styles/teaser.css', 'src/config/launchMode.ts'].map(read).join('\n')
  check(`${t}: ניסוח: בלי מקף ארוך ובלי "סוכן" בקבצים החדשים`, added.length > 3000 && !/[–—]/.test(added) && !added.includes('סוכן'))
}

/** the built site: what WhatsApp reads of each address before any script runs */
function dist() {
  const t = 'בנייה'
  const dir = mkdtempSync(path.join(os.tmpdir(), 'nadlanup-85-'))
  try {
    execSync(`npx vite build --mode site --outDir "${dir}" --emptyOutDir`, { stdio: 'pipe', env: { ...process.env, VITE_BASE: '/' } })
    const tags = (f) => {
      const html = readFileSync(path.join(dir, f), 'utf8')
      const meta = (k) => html.match(new RegExp(`${k}" content="([^"]*)"`))?.[1]
      return { title: html.match(/<title>([^<]*)<\/title>/)?.[1], ogTitle: meta('og:title'), ogDesc: meta('og:description'), desc: meta('name="description'), url: meta('og:url'), image: meta('og:image') }
    }
    const main = tags('index.html')
    check(`${t}: שיתוף של העמוד הראשי מציג את הטיזינג, בלי מילה על המשרד`, main.title === TITLE && main.ogTitle === TITLE && main.ogDesc === DESC && main.desc === DESC && main.url === 'https://nadlanup.co.il/' && !/משרד|עמלה|סוכן/.test(Object.values(main).join(' ')), main)
    const kehila = tags('kehila/index.html')
    check(`${t}: תגיות השיתוף של /kehila כמו שהיו`, kehila.title === 'מתווכים לעסקאות | הקהילה החינמית למתווכים בישראל' && kehila.ogTitle === 'מתווכים לעסקאות - הקהילה החינמית למתווכים בישראל' && kehila.url === 'https://nadlanup.co.il/kehila', kehila)
    const early = tags('kehila/early/index.html')
    check(`${t}: תגיות השיתוף של /kehila/early כמו שהיו`, early.title === 'הרשמה מוקדמת | מתווכים לעסקאות' && early.ogTitle === 'הקהילה נפתחת בקרוב - הרשמה מוקדמת למתווכים' && early.ogDesc === 'קהילת שיתופי הפעולה של מתווכי ישראל. משאירים פרטים עכשיו ונכנסים ביום הפתיחה.' && early.url === 'https://nadlanup.co.il/kehila/early', early)
  } catch (e) {
    check(`${t}: הבנייה רצה עד הסוף`, false, String(e.stderr ?? e).slice(-600))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const parts = { phone: () => home('טלפון 390', PHONE, true), desk: () => home('מחשב 1440', DESK, false), routes, code, dist }
for (const k of process.env.PART?.split(',') ?? Object.keys(parts)) {
  try {
    await parts[k]()
  } catch (e) {
    check(`החלק "${k}" רץ עד הסוף`, false, String(e.stack ?? e).slice(0, 700))
  }
}
await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
