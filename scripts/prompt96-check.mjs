// פרומפט 96: שלושה באגים שנתפסו באייפון (Safari והדפדפן של וואטסאפ) באתר החי.
// מה נבדק כאן:
//  1. אימייל: כתובת עם תווי כיווניות נסתרים ורווח עוברת בהרשמה המוקדמת (/kehila/early) ונשלחת לשרת נקייה, וכך גם
//     בכניסה (/kehila/login). שגיאה של שדה נעלמת מיד כשמשנים אותו, ושגיאות של שדות אחרים נשארות. בשלושת הטפסים
//     שדה האימייל בלי אות גדולה אוטומטית, בלי תיקון אוטומטי ובלי בדיקת איות.
//  2. התפריט התחתון (.bottom-nav) בפיד, אורח, 390: צמוד לתחתית החלון גם אחרי גלילה של 1200, בלי טשטוש רקע,
//     בלי אב שמזיז אותו, וגם אחרי פתיחה וסגירה של חלון האורח. הגוף עם overflow-x: clip ובלי גלילה אופקית.
//  3. הסרטון בחלון האורח ב-390x664, 390x844 ו-1440x900: רוחב אמיתי ביחס 9:16, בתוך הכרטיס. הסרטון בדף הבית לא השתנה.
// חשוב: הבדיקה רצה על Chrome. הבאגים עצמם הם של WebKit באייפון, ו-Chrome לא משחזר אותם. אם Playwright WebKit מותקן,
// חלק 3 רץ גם עליו; אם לא, יש על זה שורת NOTE. שום בקשה לא יוצאת לשרת החי: כל קריאה לשרת נענית כאן.
// הרצה: node --no-warnings scripts/prompt96-check.mjs [תיקיית צילומים]
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, guard } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-96'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 700) + ']'}`)
}
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const SHORT = { width: 390, height: 664, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
const DIRTY = '\u200Eran9maoz@gmail.com\u200F '
const CLEAN = 'ran9maoz@gmail.com'

// ---- the code itself
const read = (p) => readFileSync(p, 'utf8')
const helper = read('src/auth/cleanEmail.ts')
check('cleanEmail takes out direction marks, zero-width characters and the hard space, and trims', /\\u200B-\\u200F/.test(helper) && /\\u202A-\\u202E/.test(helper) && /\\u2066-\\u2069/.test(helper) && /\\uFEFF/.test(helper) && /\\u00A0/.test(helper) && /\.trim\(\)/.test(helper))
for (const f of ['src/community/EarlySignup.tsx', 'src/auth/Access.tsx', 'src/auth/SignUp.tsx']) {
  const s = read(f)
  check(`${f} checks and sends the cleaned address`, (s.match(/cleanEmail\(/g) ?? []).length >= 1 && /import \{ cleanEmail \}/.test(s) && !/test\(email\.trim\(\)\)/.test(s))
}
const shell = read('src/styles/shell.css')
const navRule = shell.slice(shell.lastIndexOf('.bottom-nav {'), shell.indexOf('}', shell.lastIndexOf('.bottom-nav {')))
check('shell.css: the bar at the bottom has no backdrop-filter, and has top: auto, bottom/left/right: 0 and translate3d', !/backdrop-filter/.test(navRule) && /position: fixed/.test(navRule) && /top: auto/.test(navRule) && /bottom: 0/.test(navRule) && /left: 0/.test(navRule) && /right: 0/.test(navRule) && /[^-]transform: translate3d\(0, 0, 0\)/.test(navRule) && /-webkit-transform: translate3d\(0, 0, 0\)/.test(navRule), navRule)
const civ = read('src/styles/invite-video.css')
check('invite-video.css: the screen of the window gets its width from the height, 9:16, not width: auto', /\.civ\.is-by-height \.civ-screen \{\s*width: min\(calc\(var\(--civ-h\) \* 9 \/ 16\), calc\(100vw - 64px\)\);\s*height: auto;\s*aspect-ratio: 9 \/ 16;/.test(civ))
const gjCss = read('src/styles/guest-join.css')
check('guest-join.css: the height is given in vh first, and in dvh only where the browser knows it', /--civ-h: min\(56vh, 440px\)/.test(gjCss) && /--civ-h: min\(66vh, 500px\)/.test(gjCss) && (gjCss.match(/@supports \(height: 1dvh\)/g) ?? []).length === 2 && /--civ-h: min\(56dvh, 440px\)/.test(gjCss) && /--civ-h: min\(66dvh, 500px\)/.test(gjCss))

browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
/** a page of its own, with a server that answers here; answers(path, body) may give { status, data } */
const open = async (vp, mode, answers = () => null) => {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  page.errors = []
  page.sent = []
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 200)))
  await page.setViewport(vp)
  await page.setRequestInterception(true)
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: CORS }).catch(() => {})
    let body = null
    try {
      body = JSON.parse(req.postData() ?? 'null')
    } catch {}
    if (req.method() === 'POST') page.sent.push({ path: url.pathname, body })
    const a = answers(url.pathname, body) ?? { status: 200, data: { ok: true, properties: [], clients: [], posts: [], items: [], chats: [], members: [], unread: 0, profile: null, enabled: false } }
    return req.respond({ status: a.status, headers: CORS, contentType: 'application/json', body: JSON.stringify(a.data) }).catch(() => {})
  })
  await page.evaluateOnNewDocument((m) => localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 })), mode)
  page.go = async (path, sel, ms = 900) => {
    await page.goto(green + path, { waitUntil: 'load', timeout: 90000 })
    await page.waitForSelector(sel, { timeout: 40000 })
    await sleep(ms)
  }
  page.done = () => ctx.close().catch(() => {})
  return page
}
// React keeps its own copy of a field's value, so the value goes in through the element's own setter
const put = (page, sel, value) =>
  page.$eval(
    sel,
    (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    },
    value,
  )
const errs = (page) => page.$$eval('[data-err]', (l) => l.map((e) => e.dataset.err).sort())
const city = async (page) => {
  await page.click('[data-f="cities"]')
  await page.type('[data-f="cities"]', 'חיפה')
  await page.waitForSelector('[data-city-list] [role="option"]', { timeout: 5000 })
  await page.click('[data-city-list] [role="option"]')
  await sleep(200)
}
const send = async (page) => {
  await page.$eval('[data-act="send"]', (b) => b.click())
  await sleep(500)
}

// ---------------------------------------------------------------- 1. the address and the red lines
{
  // a good address with hidden marks goes through, clean
  let page = await open(PHONE, 'night', (path) => (path === '/api/early-signup' ? { status: 200, data: { ok: true, name: 'רן' } } : null))
  await page.go('/kehila/early', '[data-form="early"]')
  await put(page, '[data-f="full_name"]', 'רן בדיקה')
  await put(page, '[data-f="license_no"]', '3141592')
  await put(page, '[data-f="phone"]', '050-1234567')
  await put(page, '[data-f="email"]', DIRTY)
  const raw = await page.$eval('[data-f="email"]', (e) => [...e.value].map((c) => c.charCodeAt(0).toString(16)))
  check('early: the field really holds the hidden marks (200e and 200f) before it is sent', raw.includes('200e') && raw.includes('200f'), raw)
  await city(page)
  await page.$eval('[data-f="consent"]', (c) => c.click())
  await send(page)
  check('early: an address with hidden direction marks and a space passes the check (no red line on it)', !(await errs(page)).includes('email'), await errs(page))
  await page.waitForSelector('[data-state="new"]', { timeout: 5000 }).catch(() => {})
  const body = page.sent.find((s) => s.path === '/api/early-signup')?.body
  check('early: the form was sent, and the address reached the server clean', !!(await page.$('[data-state="new"]')) && body?.email === CLEAN, body?.email && [...body.email].map((c) => c.charCodeAt(0).toString(16)))
  check('early: no page errors', page.errors.length === 0, page.errors)
  await page.done()

  // two red lines, one field put right: only its line goes
  page = await open(PHONE, 'night')
  await page.go('/kehila/early', '[data-form="early"]')
  await put(page, '[data-f="full_name"]', 'רן בדיקה')
  await put(page, '[data-f="license_no"]', '3141592')
  await put(page, '[data-f="phone"]', '050-1234567')
  await put(page, '[data-f="email"]', 'ran9maoz')
  await page.$eval('[data-f="consent"]', (c) => c.click())
  await send(page)
  check('early: a bad address and no city give exactly two red lines: email and cities', JSON.stringify(await errs(page)) === JSON.stringify(['cities', 'email']), await errs(page))
  check('early: nothing was sent to the server', page.sent.length === 0, page.sent)
  await put(page, '[data-f="email"]', DIRTY)
  await sleep(150)
  check('early: changing the address takes its red line away at once, and the line of the cities stays', JSON.stringify(await errs(page)) === JSON.stringify(['cities']), await errs(page))
  check('early: the field of the address is no longer marked as wrong, the cities still are', (await page.$eval('[data-f="email"]', (e) => e.getAttribute('aria-invalid'))) === null && !!(await page.$('[data-city-combo].is-bad')))
  await page.$eval('[data-f="email"]', (e) => e.scrollIntoView({ block: 'center' }))
  await sleep(200)
  await page.screenshot({ path: `${out}/1-early-phone-night.png` })
  await city(page)
  check('early: picking a city takes the last red line away', (await errs(page)).length === 0, await errs(page))
  await page.done()

  // the server's own red lines: the line over the button goes with the first change, the other field keeps its line
  page = await open(PHONE, 'day', (path) => (path === '/api/early-signup' ? { status: 400, data: { fields: { phone: 'המספר לא תקין.', email: 'הכתובת לא תקינה.' } } } : null))
  await page.go('/kehila/early', '[data-form="early"]')
  await put(page, '[data-f="full_name"]', 'רן בדיקה')
  await put(page, '[data-f="license_no"]', '3141592')
  await put(page, '[data-f="phone"]', '050-1234567')
  await put(page, '[data-f="email"]', CLEAN)
  await city(page)
  await page.$eval('[data-f="consent"]', (c) => c.click())
  await send(page)
  await page.waitForSelector('[data-fail]', { timeout: 5000 }).catch(() => {})
  check('early: when the server sends two fields back, both get a red line and there is a line over the button', JSON.stringify(await errs(page)) === JSON.stringify(['email', 'phone']) && !!(await page.$('[data-fail]')), await errs(page))
  await put(page, '[data-f="phone"]', '050-1234568')
  await sleep(150)
  check('early: changing the phone clears its line and the line over the button, and leaves the line of the address', JSON.stringify(await errs(page)) === JSON.stringify(['email']) && !(await page.$('[data-fail]')), [await errs(page), !!(await page.$('[data-fail]'))])
  await page.done()

  // the members' door
  page = await open(PHONE, 'day', (path) => (path === '/api/login' ? { status: 200, data: { ok: true } } : null))
  await page.go('/kehila/login', '[data-f="email"]')
  await put(page, '[data-f="email"]', DIRTY)
  await page.$eval('[data-f="email"]', (e) => e.form.requestSubmit())
  await sleep(700)
  const login = page.sent.find((s) => s.path === '/api/login')?.body
  check('login: the same address passes the check and reaches the server clean', login?.email === CLEAN, [login, await page.evaluate(() => document.querySelector('[role="alert"]')?.textContent)])
  await page.done()

  // the three fields of an address
  for (const path of ['/kehila/early', '/kehila/login', '/kehila/join']) {
    page = await open(PHONE, 'day')
    await page.go(path, '[data-f="email"]', 300)
    const a = await page.$eval('[data-f="email"]', (e) => [e.getAttribute('autocapitalize'), e.getAttribute('autocorrect'), e.getAttribute('spellcheck'), e.type])
    check(`${path}: the field of the address has autocapitalize="none", autocorrect="off" and spellcheck="false"`, JSON.stringify(a) === JSON.stringify(['none', 'off', 'false', 'email']), a)
    await page.done()
  }
}

// ---------------------------------------------------------------- 2. the bar at the bottom
const navLook = (page) =>
  page.evaluate(() => {
    const nav = document.querySelector('.bottom-nav')
    const cs = getComputedStyle(nav)
    const r = nav.getBoundingClientRect()
    const up = []
    for (let e = nav.parentElement; e; e = e.parentElement) {
      const c = getComputedStyle(e)
      const bad = ['transform', 'filter', 'backdropFilter', 'webkitBackdropFilter', 'perspective', 'contain'].filter((k) => c[k] && c[k] !== 'none')
      if (/transform|filter|perspective/.test(c.willChange)) bad.push('willChange')
      if (bad.length) up.push([e.tagName + '.' + e.className, bad])
    }
    return {
      shown: cs.display !== 'none',
      position: cs.position,
      blur: [cs.backdropFilter, cs.webkitBackdropFilter].filter((v) => v && v !== 'none'),
      transform: cs.transform,
      top: r.top,
      bottom: r.bottom,
      left: r.left,
      right: r.right,
      vh: innerHeight,
      vw: innerWidth,
      y: scrollY,
      up,
      bodyX: getComputedStyle(document.body).overflowX,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      lock: [document.documentElement.style.overflow, document.body.style.overflow],
    }
  })
const atBottom = (n) => n.shown && n.position === 'fixed' && Math.abs(n.bottom - n.vh) <= 2 && n.left === 0 && n.right === n.vw && n.top > n.vh - 120
{
  const page = await open(PHONE, 'day')
  await page.go('/app/community', '.bottom-nav', 1500)
  let n = await navLook(page)
  check('bar: a guest on a phone sees the bar, fixed, tight to the bottom of the window', atBottom(n), n)
  check('bar: no blur behind it (backdrop-filter is none)', n.blur.length === 0, n.blur)
  check('bar: it has a layer of its own (translate3d)', n.transform !== 'none', n.transform)
  check('bar: none of its parents has transform, filter, backdrop-filter, perspective or contain', n.up.length === 0, n.up)
  check('bar: the body clips sideways (overflow-x: clip), and nothing scrolls sideways', n.bodyX === 'clip' && n.sideways <= 1, [n.bodyX, n.sideways])
  await page.evaluate(() => window.scrollTo(0, 1200))
  await sleep(500)
  n = await navLook(page)
  check('bar: after scrolling 1200 down the feed it is still tight to the bottom of the window', n.y >= 1100 && atBottom(n), n)
  await page.screenshot({ path: `${out}/2-feed-phone-day-scrolled.png` })
  // open the guest's window with a tap on a post, then close it
  const spot = await page.evaluate(() => {
    const e = [...document.querySelectorAll('.ci-wrap')].find((x) => ((r) => r.top > 80 && r.bottom < innerHeight - 120)(x.getBoundingClientRect())) ?? document.querySelector('.ci-wrap')
    e.scrollIntoView({ block: 'center', behavior: 'instant' })
    const r = e.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.click(spot.x, spot.y)
  const popped = !!(await page.waitForSelector('[data-guest-join]', { timeout: 5000 }).catch(() => null))
  await sleep(600)
  const locked = await navLook(page)
  check('bar: a tap on a post opens the guest window, and the page behind it is held still', popped && locked.lock.join() === 'hidden,hidden', [popped, locked.lock])
  await page.$eval('[data-act="guest-close"]', (b) => b.click())
  await page.waitForFunction(() => !document.querySelector('[data-guest-join]'), { timeout: 5000 }).catch(() => {})
  await sleep(500)
  n = await navLook(page)
  check('bar: closing the window gives html and body back clean', n.lock.join() === ',' && n.bodyX === 'clip', [n.lock, n.bodyX])
  check('bar: after the window is closed the bar is still tight to the bottom, with the feed still scrolled (the tap brought a post to the middle)', n.y >= 300 && atBottom(n), n)
  const y0 = n.y
  await page.evaluate(() => window.scrollBy(0, 400))
  await sleep(400)
  n = await navLook(page)
  check('bar: the page scrolls again, and the bar stays where it is', n.y > y0 + 200 && atBottom(n), [y0, n.y, n.bottom, n.vh])
  check('bar: no page errors', page.errors.length === 0, page.errors)
  await page.done()

  const desk = await open(DESK, 'day')
  await desk.go('/app/community', '#root main', 1200)
  const d = await desk.evaluate(() => ({ nav: getComputedStyle(document.querySelector('.bottom-nav')).display, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth }))
  check('bar: on a computer there is no bar at the bottom, as before, and nothing scrolls sideways', d.nav === 'none' && d.sideways <= 1, d)
  await desk.done()
}

// ---------------------------------------------------------------- 3. the film in the guest window
const filmLook = (root) => {
  const box = (e) => {
    const r = e.getBoundingClientRect()
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }
  }
  const g = document.querySelector(root)
  const screen = g.querySelector('.civ-screen')
  const card = document.querySelector('.gj-card')
  return {
    screen: box(screen),
    phone: box(g.querySelector('.civ-phone')),
    civ: box(g.querySelector('.civ')),
    card: card ? { ...box(card), scrolls: card.scrollHeight - card.clientHeight } : null,
    poster: ((i) => (i ? [i.complete, i.naturalWidth, Math.round(i.getBoundingClientRect().width)] : null))(screen.querySelector('[data-poster]')),
    vw: innerWidth,
    vh: innerHeight,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }
}
const POPS = [
  ['phone 390x664', SHORT, 170],
  ['phone 390x844', PHONE, 170],
  ['desk 1440x900', DESK, 220],
]
const judge = (t, f, min) => {
  const s = f.screen
  check(`${t}: the screen of the film has a real width (${min} or more), not a thin strip`, s.w >= min && s.h >= min * 1.6, s)
  check(`${t}: it is 9:16 (off by 0.04 at most)`, Math.abs(s.w / s.h - 9 / 16) <= 0.04, [s.w, s.h, s.w / s.h])
  check(`${t}: the frame of the phone and the block around it hold it whole, they do not squeeze it`, f.phone.w >= s.w + 13 && f.phone.w <= s.w + 16 && f.civ.w >= f.phone.w - 1, [s.w, f.phone.w, f.civ.w])
  check(`${t}: the film is inside the card, side to side and top to bottom`, s.l >= f.card.l && s.r <= f.card.r && s.t >= f.card.t && s.b <= f.card.b, [s, f.card])
  check(`${t}: the card is whole inside the window of the browser`, f.card.l >= 0 && f.card.r <= f.vw && f.card.t >= 0 && f.card.b <= f.vh, [f.card, f.vw, f.vh])
  check(`${t}: the picture of the film is loaded and fills the screen`, !!f.poster && f.poster[0] && f.poster[1] > 0 && Math.abs(f.poster[2] - Math.round(s.w)) <= 1, f.poster)
  check(`${t}: nothing scrolls sideways`, f.sideways <= 1, f.sideways)
}
for (const [t, vp, min] of POPS)
  for (const mode of vp === PHONE ? ['day', 'night'] : ['day']) {
    const page = await open(vp, mode)
    await page.go('/app/community', '.ci-wrap', 1500)
    const spot = await page.evaluate(() => {
      const e = document.querySelector('.ci-wrap')
      e.scrollIntoView({ block: 'center', behavior: 'instant' })
      const r = e.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await page.mouse.click(spot.x, spot.y)
    const popped = !!(await page.waitForSelector('[data-guest-join] .civ-screen', { timeout: 6000 }).catch(() => null))
    check(`${t} ${mode}: the guest window opens with the film in it`, popped)
    if (popped) {
      await page.waitForFunction(() => ((i) => !i || (i.complete && i.naturalWidth))(document.querySelector('[data-guest-join] [data-poster]')), { timeout: 15000 }).catch(() => {})
      await sleep(900)
      judge(`${t} ${mode}`, await page.evaluate(filmLook, '[data-guest-join]'), min)
      if (mode === 'day' && vp !== PHONE) await page.screenshot({ path: `${out}/3-popup-${vp === SHORT ? 'phone-390x664' : 'desk-1440'}-day.png` })
      if (vp === PHONE) await page.screenshot({ path: `${out}/3-popup-phone-390x844-${mode}.png` })
    }
    check(`${t} ${mode}: no page errors`, page.errors.length === 0, page.errors)
    await page.done()
  }

// the film of the home page is as it was
for (const [t, vp, lo, hi] of [
  ['phone', PHONE, 280, 300],
  ['desk', DESK, 322, 326],
]) {
  const page = await open(vp, 'day')
  await page.go('/kehila', '.khv-film .civ-screen', 1500)
  const s = await page.$eval('.khv-film .civ-screen', (e) => ((r) => ({ w: r.width, h: r.height }))(e.getBoundingClientRect()))
  check(`home ${t}: the film of the home page is as it was (${lo} to ${hi} wide, 9:16)`, s.w >= lo && s.w <= hi && Math.abs(s.w / s.h - 9 / 16) <= 0.01, s)
  await page.done()
}
await browser.close()

// ---------------------------------------------------------------- the same window on WebKit, when Playwright has it
let webkit = null
try {
  webkit = (await import('playwright')).webkit
} catch {}
if (!webkit) console.log('NOTE  Playwright WebKit is not installed here, so the guest window was measured on Chrome only (the bug itself is WebKit\'s)')
else {
  const wk = await webkit.launch().catch((e) => (console.log('NOTE  Playwright is here but WebKit did not start: ' + String(e).slice(0, 160)), null))
  for (const [t, vp, min] of wk ? POPS : []) {
    const ctx = await wk.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor ?? 1, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch })
    await ctx.route('http://localhost:8787/**', (r) => r.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ ok: true, posts: [], items: [], members: [] }) }))
    const page = await ctx.newPage()
    await page.goto(green + '/app/community', { waitUntil: 'load', timeout: 90000 })
    await page.waitForSelector('.ci-wrap', { timeout: 40000 })
    await sleep(1500)
    await page.locator('.ci-wrap').first().click({ position: { x: 40, y: 40 } })
    const popped = !!(await page.waitForSelector('[data-guest-join] .civ-screen', { timeout: 6000 }).catch(() => null))
    check(`WebKit, ${t}: the guest window opens with the film in it`, popped)
    if (popped) {
      await sleep(1500)
      judge(`WebKit, ${t}`, await page.evaluate(filmLook, '[data-guest-join]'), min)
      await page.screenshot({ path: `${out}/3-popup-webkit-${vp.width}x${vp.height}.png` })
    }
    await ctx.close()
  }
  await wk?.close()
}

console.log(`\n${passed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
