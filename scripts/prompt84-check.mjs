// פרומפט 84: כפתור צף "הזמנת קולגה" בטלפון בלבד (עד 767px) וחלון שיתוף שעולה מלמטה. הבדיקה עוברת על הכפתור בתוך
// האפליקציה ובעמוד הקהילה הציבורי, על ההתכווצות בגלילה, על ההסתרה (צ'אט, חלון, תפריט "עוד", שדה הקלדה), על החלון
// עצמו (וואטסאפ, שיתוף, העתקה, סגירה) ועל כך שבמחשב הכפתור לא קיים והכפתור שבתפריט הצד נשאר. השרת כאן מדומה.
// הרצה: node scripts/prompt84-check.mjs [תיקיית צילומים]    PART=phone,night,stubs,public,desk מריץ חלק אחד
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-84'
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
const EARLY = 'https://nadlanup.co.il/kehila/early'
const TEXT = `היי, אני בקהילת "מתווכים לעסקאות", קהילת שיתופי הפעולה של מתווכי ישראל. ההצטרפות חינם למתווכים, שווה להירשם:\n${EARLY}`
const WA = `https://api.whatsapp.com/send?text=${encodeURIComponent(TEXT)}`

/** demo: the open demo with the example broker; otherwise a visitor. cut: no navigator.share and no clipboard; stub: both, recorded */
async function device({ vp, mode = 'day', demo = true, tools = 'cut' }) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  page.errors = []
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text()) && page.errors.push(m.text().slice(0, 250)))
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  await page.setRequestInterception(true)
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: CORS }).catch(() => {})
    return req.respond({ status: 404, headers: CORS, contentType: 'application/json', body: JSON.stringify({ error: 'לא נמצא.' }) }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.demo) {
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-member-v1', 'community')
    }
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
    if (o.tools === 'cut') {
      delete Navigator.prototype.share
      Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined, configurable: true })
    } else {
      Navigator.prototype.share = (d) => ((window.__shared = d), Promise.reject(new DOMException('בוטל', 'AbortError')))
      Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => ({ writeText: (t) => ((window.__copied = t), Promise.resolve()) }), configurable: true })
    }
  }, { mode, demo, tools })
  page.go = async (path, ms = 900) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 40, { timeout: 40000 })
    await wait(ms)
  }
  page.tap = async (sel, ms = 450) => {
    await page.waitForSelector(sel, { timeout: 9000 })
    await page.$eval(sel, (el) => el.click())
    await wait(ms)
  }
  // a real press, as a finger does it (the old way of copying needs one)
  page.press = async (sel, ms = 450) => {
    await page.waitForSelector(sel, { timeout: 9000 })
    await (await page.$(sel)).click()
    await wait(ms)
  }
  page.has = (sel) => page.$(sel).then((x) => !!x)
  page.words = (sel) => page.$eval(sel, (el) => el.innerText.replace(/\s+/g, ' ').trim()).catch(() => '')
  page.wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  page.scroll = async (y) => { await page.evaluate((v) => window.scrollTo(0, v), y); await wait(500) }
  page.shot = (name) => page.screenshot({ path: `${out}/${name}.png` })
  return page
}

/** the floating button as it is on the screen now */
const fab = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-ifab]')
    if (!el) return null
    const s = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    const nav = document.querySelector('.bottom-nav')
    const others = [...document.querySelectorAll('body *')]
      .filter((e) => !e.closest('[data-ifab]') && getComputedStyle(e).position === 'fixed' && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden')
      .map((e) => ({ c: String(e.className).slice(0, 30), r: e.getBoundingClientRect() }))
      .filter(({ r: o }) => o.width > 0 && o.height > 0 && o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top)
      .map((x) => x.c)
    return {
      state: el.dataset.state,
      shown: s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0.9,
      left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: Math.round(r.width), h: Math.round(r.height),
      label: el.getAttribute('aria-label'),
      text: el.innerText.trim(),
      textWide: Math.round(el.querySelector('.ifab-t').getBoundingClientRect().width),
      navTop: nav && getComputedStyle(nav).display !== 'none' ? nav.getBoundingClientRect().top : null,
      z: +s.zIndex,
      others,
      border: s.borderTopColor,
      glow: getComputedStyle(el, '::after').animationIterationCount,
      tall: window.innerHeight,
    }
  })
const sheetOpen = (page) => page.has('[data-isheet] [role="dialog"]')
const bodyLock = (page) => page.evaluate(() => document.body.style.overflow)

async function phone() {
  const t = 'טלפון'
  const page = await device({ vp: PHONE })
  await page.go('/app/community')
  let f = await fab(page)
  check(`${t}: הכפתור הצף מופיע בתוך האפליקציה, פתוח, עם הכיתוב "הזמנת קולגה"`, !!f && f.shown && f.state === 'open' && f.text === 'הזמנת קולגה' && f.label === 'הזמנת קולגה לקהילה', f)
  check(`${t}: בצד שמאל למטה, מעל הסרגל התחתון ובלי לגעת בו`, f.left >= 8 && f.left <= 24 && f.right < 195 && f.navTop !== null && f.navTop - f.bottom >= 8 && f.navTop - f.bottom <= 20, f)
  check(`${t}: לא חופף לשום כפתור או סרגל צף אחר`, f.others.length === 0, f.others)
  check(`${t}: בלי גלילה הצידה`, (await page.wide()) <= 0)
  check(`${t}: גובה 48, מתחת לסרגלים ולחלונות (z-index קטן משל הסרגל)`, f.h === 48 && f.z > 0 && f.z < 40, f)
  check(`${t}: ההברקה בכניסה רצה פעמיים בלבד`, f.glow === '2', f.glow)
  await page.shot('1-fab-open-390-day')

  await page.scroll(700)
  f = await fab(page)
  check(`${t}: בגלילה למטה הכפתור מתכווץ לעיגול 48 על 48 עם האייקון בלבד, והשם לקורא מסך נשאר`, f.state === 'small' && f.w === 48 && f.h === 48 && f.textWide === 0 && f.label === 'הזמנת קולגה לקהילה' && f.shown, f)
  check(`${t}: גם מכווץ הוא מעל הסרגל ובלי חפיפה`, f.navTop - f.bottom >= 8 && f.others.length === 0, f)
  await page.shot('2-fab-small-390-day')
  await page.scroll(560)
  f = await fab(page)
  check(`${t}: בגלילה למעלה הכפתור נפתח שוב`, f.state === 'open' && f.w > 100, f)
  await page.scroll(700)
  await page.scroll(0)
  f = await fab(page)
  check(`${t}: בראש העמוד הכפתור פתוח`, f.state === 'open' && f.w > 100, f)

  // ------------------------------------------------ steps aside: the "עוד" menu, a field, a chat
  await page.tap('.bottom-nav button[aria-haspopup="dialog"]')
  f = await fab(page)
  const inMenu = await page.$eval('.modal [data-act="invite-colleague"]', (a) => ({ href: a.href, text: a.innerText.replace(/\s+/g, ' ').trim() })).catch(() => null)
  check(`${t}: כשתפריט "עוד" פתוח הכפתור הצף מוסתר`, !f.shown && f.state === 'hidden', f)
  check(`${t}: "הזמנת קולגה לקהילה" בתפריט "עוד" נשאר במקומו, עם אותו קישור`, !!inMenu && inMenu.text.includes('הזמנת קולגה לקהילה') && inMenu.href === WA, inMenu)
  await page.keyboard.press('Escape')
  await wait(500)
  check(`${t}: אחרי סגירת התפריט הכפתור חוזר`, (await fab(page)).shown)

  await page.go('/app/brokers')
  check(`${t}: הכפתור מופיע גם במסך המתווכים`, (await fab(page)).shown)
  await page.focus('input[type="search"]')
  await wait(450)
  check(`${t}: כששדה טקסט בפוקוס הכפתור מוסתר`, !(await fab(page)).shown)
  await page.evaluate(() => document.activeElement.blur())
  await wait(450)
  check(`${t}: כשיוצאים מהשדה הכפתור חוזר`, (await fab(page)).shown)

  await page.go('/app/brokers?profile=b3')
  check(`${t}: כשחלון פרופיל (מודאל) פתוח הכפתור מוסתר`, !(await fab(page)).shown)
  // a chat, the way the demo opens one: from a property of another broker
  const other = await page.evaluate(() => JSON.parse(localStorage.getItem('brokers-demo-state-v5')).items.find((i) => i.property && i.authorId !== 'b1').id)
  await page.go(`/app/property/${other}`)
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /צ'אט|הודעה/.test(b.textContent))?.click())
  await wait(700)
  f = await fab(page)
  check(`${t}: בתוך שיחת צ'אט פתוחה הכפתור מוסתר`, (await page.evaluate(() => document.body.classList.contains('has-chat'))) && !f.shown, f)

  // ------------------------------------------------ the sheet
  await page.go('/app/community')
  await page.press('[data-ifab]', 600)
  check(`${t}: לחיצה פותחת את חלון השיתוף מלמטה`, await sheetOpen(page))
  const sh = await page.evaluate(() => {
    const el = document.querySelector('[data-isheet] [role="dialog"]')
    const r = el.getBoundingClientRect()
    const wa = el.querySelector('[data-act="ifab-wa"]')
    return {
      top: r.top, bottom: Math.round(r.bottom), w: Math.round(r.width), tall: window.innerHeight,
      modal: el.getAttribute('aria-modal'),
      title: el.querySelector('h2').innerText.trim(),
      sub: el.querySelector('.isheet-sub').innerText.trim(),
      all: el.innerText,
      wa: { href: wa.href, target: wa.target, rel: wa.rel, text: wa.innerText.trim(), h: Math.round(wa.getBoundingClientRect().height) },
      share: !!el.querySelector('[data-act="ifab-share"]'),
      link: el.querySelector('[data-ifab-link]').innerText.trim(),
      copy: el.querySelector('[data-act="ifab-copy"]').innerText.replace(/\s+/g, ' ').trim(),
      x: el.querySelector('[data-act="ifab-close"]').getAttribute('aria-label'),
      grab: !!el.querySelector('.isheet-grab i'),
      blur: getComputedStyle(document.querySelector('.isheet-scrim')).backdropFilter,
    }
  })
  check(`${t}: החלון יושב בתחתית המסך לכל הרוחב, עם ידית, כפתור סגירה ורקע מטושטש`, sh.bottom === sh.tall && sh.w === 390 && sh.top > 250 && sh.modal === 'true' && sh.grab && sh.x === 'סגירה' && sh.blur.includes('blur'), [sh.top, sh.bottom, sh.w, sh.modal, sh.grab, sh.x, sh.blur])
  check(`${t}: כותרת ושורת משנה כמו שביקשת`, sh.title === 'הזמינו קולגה לקהילה' && sh.sub === 'יותר מתווכים בקהילה - יותר שיתופי פעולה ועסקאות.', sh)
  check(`${t}: כפתור וואטסאפ: api.whatsapp.com/send בחלון חדש, עם ההודעה והקישור של "הזמנת קולגה לקהילה"`, sh.wa.href === WA && sh.wa.href === inMenu?.href && sh.wa.target === '_blank' && sh.wa.rel === 'noopener noreferrer' && sh.wa.text === 'שיתוף מהיר בוואטסאפ' && sh.wa.h >= 48, sh.wa)
  check(`${t}: בלי navigator.share אין כפתור "אפליקציות נוספות"`, sh.share === false)
  check(`${t}: כפתור העתקה עם הקישור הנקי`, sh.copy.includes('העתקת קישור הזמנה') && sh.link === 'nadlanup.co.il/kehila/early', sh)
  check(`${t}: בחלון אין "סוכן" ואין מקף ארוך`, !sh.all.includes('סוכן') && !/[–—]/.test(sh.all), sh.all)
  f = await fab(page)
  check(`${t}: כשהחלון פתוח הכפתור הצף מוסתר, והרקע לא נגלל`, !f.shown && (await bodyLock(page)) === 'hidden', f)
  check(`${t}: החלון בלי גלילה הצידה`, (await page.wide()) <= 0)
  await page.shot('3-sheet-390-day')

  await page.press('[data-act="ifab-copy"]', 250)
  check(`${t}: העתקה גם בלי navigator.clipboard (הדרך הישנה), ומיד כתוב "הועתק"`, (await page.words('[data-act="ifab-copy"]')).includes('הועתק') && !(await page.has('[data-ifab-failed]')), await page.words('[data-isheet]'))
  await wait(2300)
  check(`${t}: אחרי 2 שניות "הועתק" נעלם`, !(await page.words('[data-act="ifab-copy"]')).includes('הועתק'))

  await page.press('[data-act="ifab-close"]', 500)
  check(`${t}: כפתור הסגירה סוגר, הגלילה חוזרת והכפתור הצף חוזר`, !(await sheetOpen(page)) && (await bodyLock(page)) === '' && (await fab(page)).shown)
  await page.scroll(300)
  check(`${t}: אחרי הסגירה העמוד נגלל`, (await page.evaluate(() => window.scrollY)) === 300)
  await page.scroll(0)
  await page.press('[data-ifab]', 600)
  await page.keyboard.press('Escape')
  await wait(500)
  check(`${t}: Escape סוגר ומשחרר את הגלילה`, !(await sheetOpen(page)) && (await bodyLock(page)) === '')
  await page.press('[data-ifab]', 600)
  await page.mouse.click(195, 90)
  await wait(500)
  check(`${t}: לחיצה על הרקע סוגרת ומשחררת את הגלילה`, !(await sheetOpen(page)) && (await bodyLock(page)) === '')
  await page.press('[data-ifab]', 600)
  await page.tap('.bottom-nav a[href$="/app/brokers"]', 700)
  check(`${t}: מעבר עמוד כשהחלון פתוח סוגר אותו ומשחרר את הגלילה`, page.url().includes('/app/brokers') && !(await sheetOpen(page)) && (await bodyLock(page)) === '' && (await fab(page)).shown)

  // the edge of "phone only"
  await page.setViewport({ ...PHONE, width: 767 })
  await wait(400)
  check(`${t}: ברוחב 767 הכפתור עוד קיים`, !!(await fab(page))?.shown)
  await page.setViewport({ ...PHONE, width: 768 })
  await wait(400)
  check(`${t}: ברוחב 768 הכפתור כבר לא קיים בכלל`, !(await page.has('[data-ifab]')))
  check(`${t}: אין שגיאות במסך`, page.errors.length === 0, page.errors)
  await page.browserContext().close()
}

async function night() {
  const t = 'טלפון, לילה'
  const page = await device({ vp: PHONE, mode: 'night' })
  await page.go('/app/community')
  const f = await fab(page)
  const alpha = +(f.border.match(/[\d.]+\)$/)?.[0].slice(0, -1) ?? 1)
  check(`${t}: הכפתור מופיע מעל הסרגל, עם מסגרת בהירה`, (await page.evaluate(() => document.documentElement.dataset.mode)) === 'night' && f.shown && f.state === 'open' && f.navTop - f.bottom >= 8 && f.others.length === 0 && alpha >= 0.3, f)
  check(`${t}: בלי גלילה הצידה`, (await page.wide()) <= 0)
  await page.shot('4-fab-open-390-night')
  await page.press('[data-ifab]', 600)
  const colors = await page.evaluate(() => {
    const el = document.querySelector('[data-isheet] [role="dialog"]')
    const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number); return (r + g + b) / 3 }
    return { bg: lum(getComputedStyle(el).backgroundColor), ink: lum(getComputedStyle(el.querySelector('h2')).color) }
  })
  check(`${t}: חלון השיתוף כהה עם כתב בהיר`, (await sheetOpen(page)) && colors.bg < 90 && colors.ink > 180, colors)
  await page.shot('5-sheet-390-night')
  check(`${t}: אין שגיאות במסך`, page.errors.length === 0, page.errors)
  await page.browserContext().close()
}

async function stubs() {
  const t = 'טלפון, דפדפן עם שיתוף'
  const page = await device({ vp: PHONE, tools: 'stub' })
  await page.go('/app/community')
  await page.press('[data-ifab]', 600)
  check(`${t}: כש-navigator.share קיים מופיע "שיתוף דרך אפליקציות נוספות"`, (await page.words('[data-act="ifab-share"]')) === 'שיתוף דרך אפליקציות נוספות')
  await page.press('[data-act="ifab-share"]', 400)
  const shared = await page.evaluate(() => window.__shared)
  check(`${t}: השיתוף שולח את אותה הודעה עם הקישור`, shared?.text === TEXT, shared)
  check(`${t}: ביטול של המשתמש (AbortError) עובר בשקט: בלי הודעה ובלי שגיאה, והחלון נשאר`, (await sheetOpen(page)) && !(await page.has('[data-ifab-failed]')) && page.errors.length === 0, page.errors)
  await page.press('[data-act="ifab-copy"]', 250)
  check(`${t}: ההעתקה שמה בלוח את קישור ההזמנה, וכתוב "הועתק"`, (await page.evaluate(() => window.__copied)) === EARLY && (await page.words('[data-act="ifab-copy"]')).includes('הועתק'))
  await page.browserContext().close()

  // whoever asked the phone for less motion gets no shine
  const calm = await device({ vp: PHONE })
  await calm.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await calm.go('/app/community')
  const still = await calm.evaluate(() => ({ a: getComputedStyle(document.querySelector('[data-ifab]')).animationName, b: getComputedStyle(document.querySelector('[data-ifab]'), '::after').content }))
  check(`${t}: עם "פחות תנועה" אין פעימה ואין הברקה`, still.a === 'none' && still.b === 'none', still)
  await calm.browserContext().close()
}

async function publicPages() {
  const t = 'טלפון, עמודים ציבוריים'
  const page = await device({ vp: PHONE, demo: false })
  await page.go('/kehila')
  const f = await fab(page)
  check(`${t}: ב-/kehila הכפתור מופיע בצד שמאל, 16px מעל תחתית המסך`, !!f && f.shown && f.state === 'open' && f.navTop === null && Math.round(f.tall - f.bottom) === 16 && f.left >= 8 && f.right < 195, f)
  check(`${t}: ב-/kehila הוא לא חופף לשום כפתור צף אחר (גם לא למתג יום ולילה), ואין גלילה הצידה`, f.others.length === 0 && (await page.wide()) <= 0, f?.others)
  const dn = await page.evaluate(() => { const r = document.querySelector('.dn')?.getBoundingClientRect(); return r ? { left: r.left, right: r.right, shown: r.width > 0 } : null })
  check(`${t}: מתג יום ולילה נשאר על המסך ועובד`, !!dn && dn.shown && dn.left >= 0 && dn.right <= 390, dn)
  await page.shot('kehila-390-day')
  await page.press('[data-ifab]', 600)
  check(`${t}: גם ב-/kehila הלחיצה פותחת את חלון השיתוף`, (await sheetOpen(page)) && (await page.$eval('[data-act="ifab-wa"]', (a) => a.href)) === WA)
  for (const path of ['/kehila/early', '/kehila/login', '/kehila/admin', '/privacy', '/p/abcd2345']) {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await wait(1500)
    check(`${t}: ב-${path} אין כפתור צף`, !(await page.has('[data-ifab]')) && (await bodyLock(page)) === '')
  }
  check(`${t}: אין שגיאות במסך`, page.errors.length === 0, page.errors)
  await page.browserContext().close()
}

async function desk() {
  const t = 'מחשב'
  const page = await device({ vp: DESK })
  await page.go('/app/community')
  check(`${t}: הכפתור הצף לא קיים בכלל`, !(await page.has('[data-ifab]')) && !(await page.has('[data-isheet]')))
  const side = await page.$eval('.sidebar [data-act="invite-colleague"]', (a) => { const r = a.getBoundingClientRect(); return { href: a.href, text: a.innerText.replace(/\s+/g, ' ').trim(), shown: r.width > 0 && r.height > 0 && getComputedStyle(a).visibility !== 'hidden', target: a.target } }).catch(() => null)
  check(`${t}: "הזמנת קולגה לקהילה" בתפריט הצד נשאר תקין`, !!side && side.shown && side.text.includes('הזמנת קולגה לקהילה') && side.href === WA && side.target === '_blank', side)
  check(`${t}: בלי גלילה הצידה`, (await page.wide()) <= 0)
  await page.shot('6-no-fab-1440')
  await page.go('/kehila')
  check(`${t}: גם ב-/kehila אין כפתור צף`, !(await page.has('[data-ifab]')))
  check(`${t}: אין שגיאות במסך`, page.errors.length === 0, page.errors)
  await page.browserContext().close()
}

const parts = { phone, night, stubs, public: publicPages, desk }
for (const k of process.env.PART?.split(',') ?? Object.keys(parts)) {
  try {
    await parts[k]()
  } catch (e) {
    check(`החלק "${k}" רץ עד הסוף`, false, String(e.stack ?? e).slice(0, 700))
  }
}
// wording: no long dash and no "סוכן" in what this prompt added
const added = ['src/community/InviteFab.tsx', 'src/styles/invite-fab.css'].map((f) => readFileSync(f, 'utf8')).join('\n')
check('ניסוח: בלי מקף ארוך ובלי "סוכן" בקבצים החדשים', !/[–—]/.test(added) && !added.includes('סוכן'))
await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
