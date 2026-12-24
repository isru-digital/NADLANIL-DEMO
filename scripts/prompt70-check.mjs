// פרומפט 70: פופ-אפ ההצטרפות לאורחים בפיד הקהילה נעול. נבדק ביום ובלילה, בטלפון 390 ובמחשב 1440:
//  1. אחרי 5 שניות האורח עדיין גולל בפיד, והפופ-אפ עוד לא קפץ.
//  2. אחרי 10 שניות בלי לחיצה הפופ-אפ קופץ לבד. לחיצה על פוסט או פעולה לפני כן מקפיצה אותו מיד, עם הכותרת המתאימה.
//  3. אין בו כפתור X. לחיצה על הרקע ומקש Escape לא סוגרים אותו, והפיד מאחור לא נגלל (גלגלת, אצבע, מקשים).
//  4. שני הכפתורים עובדים: "הצטרפות לקהילה בחינם" ו"כבר יש לך חשבון? כניסה לחברים". העיצוב נשאר כמו שהיה.
//  5. מתווך מחובר, סוכן משרד, מנהל ועמוד /demo לא רואים אותו אף פעם.
// הרצה: node scripts/prompt70-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת). השרת המקומי לא נדרש.
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt70'
mkdirSync(out, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
let passed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok ? '  [' + (JSON.stringify(detail) ?? '').slice(0, 400) + ']' : ''}`)
}
let browser
guard(() => browser)
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })

const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const DESK = { width: 1440, height: 900 }
const POP = '[data-guest-join]'
const JOIN = 'הצטרפות לקהילה בחינם'
const LOGIN = 'כבר יש לך חשבון? כניסה לחברים'
const TITLE = { property: 'רוצים לפתוח את הנכס ולדבר עם המתווך?', any: 'הצטרפו לקהילת המתווכים של ישראל' }

async function visit(path, { vp = PHONE, mode = 'day', keep = {} } = {}) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.setViewport(vp)
  await page.evaluateOnNewDocument((mode, keep) => {
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode, until: Date.now() + 9e9 }))
    for (const [k, v] of Object.entries(keep)) localStorage.setItem(k, v)
    // made-up signed-in people: the one question the site asks about them is answered here
    const kept = keep['nadlanup-session-v1']
    if (!kept) return
    const real = window.fetch
    window.fetch = (url, ...rest) => {
      if (!String(url?.url ?? url).endsWith('/api/me')) return real(url, ...rest)
      const { member, staff } = JSON.parse(kept)
      return Promise.resolve(new Response(JSON.stringify({ member, staff }), { status: 200, headers: { 'content-type': 'application/json' } }))
    }
  }, mode, keep)
  await page.goto(green + path, { waitUntil: 'load', timeout: 90000 })
  return { page, errors, close: () => ctx.close() }
}
const feedReady = async (page) => {
  await page.waitForSelector('.ci-wrap', { timeout: 30000 })
  return Date.now()
}
const pops = (page) => page.evaluate((s) => document.querySelectorAll(s).length, POP)
const path = (page) => page.evaluate(() => location.pathname.replace('/NADLANIL-DEMO/green', ''))
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const top = (page) => page.evaluate(() => Math.round(scrollY))
/** the ways a person scrolls: a finger on a phone, a wheel on a computer, and the keys */
async function drag(page, dev, vp) {
  if (dev === 'phone') {
    const x = vp.width / 2
    await page.touchscreen.touchStart(x, 640)
    for (let y = 600; y >= 240; y -= 40) {
      await page.touchscreen.touchMove(x, y)
      await wait(16)
    }
    await page.touchscreen.touchEnd()
  } else {
    await page.mouse.move(vp.width / 2, 500)
    await page.mouse.wheel({ deltaY: 500 })
  }
  await wait(700)
}
/** a real tap or click at a point */
const hit = (page, dev, x, y) => (dev === 'phone' ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
const card = (page) =>
  page.evaluate((s) => {
    const pop = document.querySelector(s)
    if (!pop) return null
    const c = pop.querySelector('.gj-card')
    const r = c.getBoundingClientRect()
    return {
      // everything that can be pressed in it
      acts: [...pop.querySelectorAll('a, button, [role="button"], input, [tabindex]:not(.gj-card)')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
      x: !!pop.querySelector('[data-act="guest-close"], .gj-x') || [...pop.querySelectorAll('[aria-label]')].some((e) => /סגירה|סגור/.test(e.getAttribute('aria-label'))),
      title: pop.querySelector('h2')?.textContent.trim(),
      tag: pop.querySelector('[data-guest-tag]')?.textContent.trim(),
      logo: !!pop.querySelector('[data-community-logo]')?.getClientRects().length,
      boxes: [...pop.querySelectorAll('[data-guest-versus] h3')].map((h) => h.textContent.trim()).join('|'),
      line: pop.querySelector('[data-community-line]')?.textContent.replace(/\s+/g, ' ').trim(),
      gold: getComputedStyle(c).borderTopColor,
      fits: c.scrollHeight - c.clientHeight <= 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
      box: [r.left, r.top, r.right, r.bottom],
      inert: document.getElementById('root').hasAttribute('inert'),
      focusIn: pop.contains(document.activeElement),
    }
  }, POP)
const isGold = (c) => ((m) => m[0] > m[1] && m[1] > m[2] && m[0] - m[2] > 90)(c.match(/[\d.]+/g).map(Number))

/** Every way of getting rid of it, and every way of scrolling behind it. Nothing may work. */
async function locked(t, v, dev, vp) {
  const { page } = v
  await wait(700) // its entrance
  const g = await card(page)
  check(`${t}: the popup has an X, and with it the two ways on and "אחר כך" (prompt 93)`, !!g && g.x && ['הצטרפו בחינם', 'אחר כך', 'כבר יש לך חשבון? כניסה'].every((a) => g.acts.includes(a)), g?.acts)
  if (!g) return
  check(`${t}: the look: the gold frame, the tag, and the invitation film where the two boxes were (prompt 93)`, isGold(g.gold) && g.tag === 'למתווכים בעלי רישיון בלבד' && !!(await page.$(`${POP} [data-invite-video]`)) && g.boxes === '', g)
  check(`${t}: the whole card is on the screen, and nothing scrolls sideways`, g.fits && (await wide(page)) <= 1, g.box)
  const y0 = await top(page)
  // the dimmed feed around the card: its four corners and beside the card
  for (const [x, y] of [[6, 6], [vp.width - 6, 6], [6, vp.height - 6], [vp.width - 6, vp.height - 6], [dev === 'desktop' ? g.box[0] - 60 : 6, vp.height / 2]]) await hit(page, dev, x, y)
  await wait(500)
  check(`${t}: a press on what is behind it closes it (prompt 93; it is opened again for the next step)`, await (async () => { if (!(await pops(page))) { await page.evaluate(() => document.querySelector('.ci-wrap .fb-action')?.click()); await page.waitForSelector(POP, { timeout: 5000 }).catch(() => {}); await wait(600) } await hit(page, dev, 6, vp.height / 2); await wait(600); const closed = (await pops(page)) === 0; await page.evaluate(() => document.querySelector('.ci-wrap .fb-action')?.click()); await page.waitForSelector(POP, { timeout: 5000 }).catch(() => {}); await wait(600); return closed && (await pops(page)) === 1 })() && (await path(page)) === '/app/community')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await wait(500)
  check(`${t}: Escape closes it (prompt 93)`, (await pops(page)) === 0)
  // scrolling: the finger or the wheel, on the dimmed feed and on the card, then the keys, then the page's own call
  if (dev === 'phone') await drag(page, dev, vp)
  else {
    await page.mouse.move(40, 500)
    await page.mouse.wheel({ deltaY: 600 })
    await page.mouse.move(vp.width / 2, vp.height / 2)
    await page.mouse.wheel({ deltaY: 600 })
    await wait(600)
  }
  const y1 = await top(page)
  for (const k of ['PageDown', 'End', 'Space', 'ArrowDown']) await page.keyboard.press(k)
  await wait(600)
  const y2 = await top(page)
  check(`${t}: once it is closed the feed scrolls again, by ${dev === 'phone' ? 'a finger' : 'the wheel'} or by the keys (prompt 93)`, y1 > y0 || y2 > y0, [y0, y1, y2])
  const s = await page.evaluate(() => [getComputedStyle(document.documentElement).overflowY, getComputedStyle(document.body).overflowY])
  check(`${t}: once it is closed the page and its body are free again (prompt 93)`, s.join() !== 'hidden,hidden', s)
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab')
  const after = await card(page)
  check(`${t}: once it is closed it is gone, and the feed is back in the keyboard's way (prompt 93)`, after === null && !(await page.evaluate(() => document.getElementById('root').hasAttribute('inert'))), after)
  check(`${t}: after Escape it is closed: no popup is open (prompt 93)`, (await pops(page)) === 0)
}
async function leave(t, v, act, to) {
  if (!(await pops(v.page))) { await v.page.evaluate(() => document.querySelector('.ci-wrap .fb-action')?.click()); await v.page.waitForSelector(POP, { timeout: 5000 }); await wait(600) } await Promise.all([v.page.waitForNavigation({ waitUntil: 'load' }), v.page.click(`[data-act="${act}"]`)]) // prompt 93: it was closed on the way, so it is opened again first
  await wait(700)
  const there = await v.page.evaluate(() => ({ form: !!document.querySelector('input'), pop: !!document.querySelector('[data-guest-join]'), free: getComputedStyle(document.documentElement).overflowY !== 'hidden' }))
  check(`${t}: "${act === 'guest-join' ? 'הצטרפו בחינם' : 'כבר יש לך חשבון? כניסה'}" opens ${to}, with no popup there and the page free again`, (await path(v.page)) === to && there.form && !there.pop && there.free, [await path(v.page), there])
}

await (await visit('/kehila')).close() // the first load of a cold server is slow

for (const [dev, vp] of [['phone', PHONE], ['desktop', DESK]])
  for (const mode of ['day', 'night']) {
    const t = `${dev} ${mode}`
    // ------------------------------------------------ ten seconds with no tap
    let v = await visit('/app/community', { vp, mode })
    let at = await feedReady(v.page)
    await wait(Math.max(0, 5300 - (Date.now() - at)))
    check(`${t}: after 5 seconds there is still no popup`, (await pops(v.page)) === 0, Date.now() - at)
    await drag(v.page, dev, vp)
    const scrolled = await top(v.page)
    check(`${t}: ... and the guest still scrolls the feed`, scrolled > 150 && (await pops(v.page)) === 0, scrolled)
    await wait(Math.max(0, 8800 - (Date.now() - at)))
    check(`${t}: nor a little before the 10 seconds`, (await pops(v.page)) === 0, Date.now() - at)
    const came = await v.page.waitForSelector(POP, { timeout: 5000 }).then(() => Date.now() - at, () => 0)
    check(`${t}: with no tap it comes up by itself after 10 seconds`, came > 9000 && came < 11800, came)
    const g = await card(v.page)
    check(`${t}: ... with the general title`, g?.title === TITLE.any, g?.title)
    await wait(800) // its entrance
    await v.page.screenshot({ path: `${out}/${dev}-${mode}-locked.png` })
    await locked(`${t}, by the clock`, v, dev, vp)
    check(`${t}: closing it did not throw the feed back to its top (after Escape closed it, this check's own keys scrolled the free feed further down) (prompt 93)`, (await top(v.page)) >= scrolled, [scrolled, await top(v.page)])
    await leave(t, v, 'guest-join', '/kehila/early')
    check(`${t}: no errors on the way`, v.errors.length === 0, v.errors.slice(0, 2))
    await v.close()

    // ------------------------------------------------ a tap before the ten seconds
    v = await visit('/app/community', { vp, mode })
    at = await feedReady(v.page)
    await wait(1500)
    const el = (await v.page.evaluateHandle(() => [...document.querySelectorAll('.ci-property .fb-prop-link')].find((e) => e.getClientRects().length) ?? null)).asElement()
    await el.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await wait(200)
    const b = await el.boundingBox()
    await hit(v.page, dev, b.x + b.width / 2, b.y + b.height / 2)
    const fast = await v.page.waitForSelector(POP, { timeout: 1500 }).then(() => Date.now() - at, () => 0)
    const p = await card(v.page)
    check(`${t}: a tap on a property before the 10 seconds brings it at once, and does nothing else`, fast > 0 && fast < 6000 && (await path(v.page)) === '/app/community' && (await v.page.evaluate(() => document.querySelectorAll('[role="dialog"], .modal').length)) === 1, fast)
    check(`${t}: ... with the title that fits what was tapped`, p?.title === TITLE.property, p?.title)
    await locked(`${t}, by a tap`, v, dev, vp)
    await wait(Math.max(0, 11500 - (Date.now() - at)))
    const late = await card(v.page)
    check(`${t}: it was closed on the way, so when the 10 seconds pass the clock does not bring it back (prompt 93)`, (await pops(v.page)) === 0 && late === null, late?.title)
    await leave(t, v, 'guest-login', '/kehila/login')
    check(`${t}: no errors on the way`, v.errors.length === 0, v.errors.slice(0, 2))
    await v.close()
  }

// ------------------------------------------------ a tap on an action, and on a story (a phone)
for (const [name, sel] of [['"העלאת נכס"', '[data-act="banner-add"]'], ['a story', '[data-story]'], ['the reaction of a post', '.ci-wrap .fb-action']]) {
  const v = await visit('/app/community')
  await feedReady(v.page)
  await wait(1200)
  const el = (await v.page.evaluateHandle((q) => [...document.querySelectorAll(q)].find((e) => e.getClientRects().length) ?? null, sel)).asElement()
  if (!el) {
    check(`${name} is in the feed`, false, sel)
    await v.close()
    continue
  }
  await el.evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }))
  await wait(200)
  const b = await el.boundingBox()
  await v.page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
  const came = await v.page.waitForSelector(POP, { timeout: 1500 }).then(() => true, () => false)
  await v.page.keyboard.press('Escape')
  await wait(400)
  const g = await card(v.page)
  check(`a tap on ${name} brings it at once, Escape closes it, and opened again it has its X (prompt 93)`, came && g === null && (await v.page.evaluate(() => document.querySelectorAll('[role="dialog"], .modal, .story-view').length)) === 0 && (await (async () => { await v.page.evaluate(() => document.querySelector('.ci-wrap .fb-action')?.click()); await v.page.waitForSelector(POP, { timeout: 5000 }).catch(() => {}); return (await card(v.page))?.x === true })()), g?.acts)
  await v.close()
}

// ------------------------------------------------ whoever is in never sees it (all at once: each waits past the 10 seconds)
const member = { id: 'm1', name: 'דנה בדיקה', phone: '', email: 'dana@test.local', license: '1', work: 'solo', office_name: '', cities: ['חיפה'], areas: '', status: 'approved', reason: '', is_test: true, created_at: 1, decided_at: 1, decided_by: null }
const staff = { name: 'צוות בדיקה', email: 'staff@test.local', approver: true }
const as = (m, s) => ({ 'nadlanup-session-v1': JSON.stringify({ token: 'local-check', member: m, staff: s }) })
const PEOPLE = [
  ['a signed-in broker', '/app/community', as(member, null)],
  ['an agent of the office', '/app/community', { ...as({ ...member, work: 'office', office_name: 'NadlanUP' }, null), 'nadlanup-area-of': 'm:m1', 'nadlanup-member-v1': 'office' }],
  ['a manager', '/app/community', as(null, staff)],
  ['the presentation of the demo', '/app/community', { 'nadlanup-demo-v1': '1' }],
  ['the /demo link itself', '/demo', {}],
]
for (const [dev, vp] of [['phone', PHONE], ['desktop', DESK]])
  await Promise.all(
    PEOPLE.map(async ([who, to, keep]) => {
      const v = await visit(to, { vp, keep })
      const seen = []
      // looked at all the way, not only at the end
      const eye = setInterval(() => pops(v.page).then((n) => seen.push(n), () => {}), 500)
      const at = Date.now()
      if (to === '/demo') {
        await wait(2500)
        const start = await v.page.evaluateHandle(() => [...document.querySelectorAll('a, button')].find((e) => /קהילה|כניסה|להתחיל|התחל/.test(e.textContent) && e.getClientRects().length) ?? null)
        if (!(await v.page.$('.ci-wrap')) && start.asElement()) await start.asElement().click().catch(() => {})
        if (!(await v.page.waitForSelector('.ci-wrap', { timeout: 6000 }).catch(() => null))) await v.page.goto(green + '/app/community', { waitUntil: 'load' })
      }
      const feed = await v.page.waitForSelector('.ci-wrap', { timeout: 30000 }).then(() => true, () => false)
      await wait(Math.max(0, 12500 - (Date.now() - at)))
      await v.page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }))
      await v.page.evaluate(() => [...document.querySelectorAll('.wl-room')].find((b) => /נכסים/.test(b.textContent))?.click())
      await wait(900)
      clearInterval(eye)
      const end = await v.page.evaluate(() => ({ y: Math.round(scrollY), moved: location.search.includes('topic='), free: getComputedStyle(document.body).overflowY !== 'hidden' }))
      check(`${who}, ${dev}: the feed is there, and no popup in more than 12 seconds`, feed && seen.length > 15 && seen.every((n) => n === 0) && (await pops(v.page)) === 0, seen)
      check(`${who}, ${dev}: scrolling and a tap work as always`, end.y > 300 && end.moved && end.free, end)
      await v.close()
    }),
  )

console.log(`\n${passed} passed, ${failed} failed\n${failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED'}`)
await closeSafely(browser).catch(() => {})
process.exit(failed ? 1 : 0)
