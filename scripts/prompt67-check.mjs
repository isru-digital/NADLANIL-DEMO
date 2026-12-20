// פרומפט 67: כניסה ישירה לפיד כאורח, ופופ-אפ ההצטרפות. מה נבדק, בטלפון 390 ובמחשב 1440, ביום ובלילה:
//  1. אורח לא מחובר נכנס ישר לפיד ורואה אותו, בלי שגיאות, בלי המשתמש לדוגמה ובלי טלפונים. שאר המסכים נשארים כמו שהיו.
//  2. לחיצה על כל דבר מקפיצה מיד את הפופ-אפ ועוצרת את הפעולה. אחרי סגירה הלחיצה הבאה מקפיצה שוב, ותמיד פופ-אפ אחד.
//  3. בלי לחיצה הפופ-אפ קופץ לבד אחרי 5 שניות, וגלילה לא מקפיצה אותו.
//  4. בפופ-אפ: תגית הרישיון, הלוגו, שתי התיבות "בוואטסאפ" ו"אצלנו", המשפט המדויק, כפתור להרשמה וקישור לכניסה.
//     הכול קריא ובתוך המסך, גם כשהדפדפן של הטלפון לוקח חלק מהגובה (390 על 664), בלי גלילה פנימית.
//     הכותרת לפי מה שנלחץ: נכס, בקשת קונה, שיתוף, או הנוסח הכללי (טיימר וכל השאר). הניסוח ניטרלי.
//  5. מתווך מחובר, סוכן משרד, מנהל והדגמה לא מקבלים את הפופ-אפ אף פעם.
//  6. אין גלילה הצידה.
// הרצה: node scripts/prompt67-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת). השרת המקומי לא נדרש, ולא מפריע אם הוא פועל.
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt67'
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
const TITLE = {
  property: 'רוצים לפתוח את הנכס ולדבר עם המתווך?',
  seeking: 'יש לכם נכס מתאים? כנסו להציע אותו ישירות',
  share: 'הצטרפו כדי לשתף נכסים ולסגור עסקאות',
  any: 'הצטרפו לקהילת המתווכים של ישראל',
}
const LINE = 'בוואטסאפ ההודעה שלך נעלמת. אצלנו היא ממשיכה לעבוד בשבילך.'

/** A fresh browser, with what this visitor keeps in it. `at` is the moment the feed was first seen. */
async function visit(path, { vp = PHONE, mode = 'day', keep = {}, reduce = false } = {}) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION/.test(m.text()) && errors.push(m.text()))
  await page.setViewport(vp)
  if (reduce) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await page.evaluateOnNewDocument((mode, keep) => {
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode, until: Date.now() + 9e9 }))
    for (const [k, v] of Object.entries(keep)) localStorage.setItem(k, v)
    // the signed-in people of this check are made up, and a local server that is running does not know them: the one
    // question the site asks about them ("does this session still hold?") is answered here, the same with or without it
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
const path = (page) => page.evaluate(() => location.pathname.replace('/NADLANIL-DEMO/green', '') + location.search)
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const gone = (page) => page.waitForFunction((s) => !document.querySelector(s), { timeout: 4000 }, POP)

await (await visit('/kehila')).close() // the first load of a cold server is slow

for (const [dev, vp] of [['phone', PHONE], ['desktop', DESK]])
  for (const mode of ['day', 'night']) {
    const t = `${dev} ${mode}`
    // ------------------------------------------------ 1. straight into the feed; 3. five seconds
    let v = await visit('/app/community', { vp, mode })
    let at = await feedReady(v.page)
    await wait(900)
    await v.page.screenshot({ path: `${out}/${dev}-${mode}-1-feed.png` })
    const f = await v.page.evaluate(() => ({
      posts: document.querySelectorAll('.ci-wrap').length,
      locked: !!document.querySelector('[data-state="locked"]'),
      text: document.body.innerText,
      labels: [...document.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label')).join(' '),
      tel: document.querySelectorAll('a[href^="tel:"], a[href*="wa.me"]').length,
    }))
    check(`${t}: a guest lands in the feed and sees the posts, with no door in the way`, (await path(v.page)) === '/app/community' && f.posts >= 10 && !f.locked, [await path(v.page), f.posts, f.locked])
    check(`${t}: the guest is not shown as the example user`, !/מאיה לנדאו/.test(f.text + f.labels), f.labels.slice(0, 200))
    check(`${t}: no phone number and no client's name in the feed`, f.tel === 0 && !/0\d{1,2}[- ]?\d{7}|05\d[- ]?\d{3}[- ]?\d{4}/.test(f.text) && !/רון ומיכל/.test(f.text), f.tel)
    check(`${t}: the feed does not scroll sideways`, (await wide(v.page)) <= 1, await wide(v.page))
    check(`${t}: no popup in the first seconds`, (await pops(v.page)) === 0)
    await v.page.evaluate(() => window.scrollTo(0, 700))
    await wait(600)
    const scrolled = await v.page.evaluate(() => scrollY)
    check(`${t}: the feed scrolls, and scrolling does not bring the popup`, scrolled > 400 && (await pops(v.page)) === 0, scrolled)
    await v.page.waitForSelector(POP, { timeout: 8000 })
    const after = Date.now() - at
    check(`${t}: with no tap the popup comes up by itself after about 5 seconds`, after > 4000 && after < 6500, after)
    await wait(700)
    await v.page.screenshot({ path: `${out}/${dev}-${mode}-2-popup.png` })

    // ------------------------------------------------ 4. what is in it
    const g = await v.page.evaluate((s) => {
      const lum = (c) => {
        const [r, g, b] = c.map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number)
      const ratio = (a, b) => ((x, y) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05))(lum(a), lum(b))
      const pop = document.querySelector(s)
      const card = pop.querySelector('.gj-card')
      const grounds = getComputedStyle(card).backgroundImage.match(/rgba?\([^)]+\)/g).map(rgb)
      const on = (sel, ground) => Math.min(...(getComputedStyle(card.querySelector(ground)).backgroundImage.match(/rgba?\([^)]+\)/g) ?? [getComputedStyle(card.querySelector(ground)).backgroundColor]).map((b) => ratio(rgb(getComputedStyle(card.querySelector(sel)).color), rgb(b))))
      const worst = (sel) => Math.min(...grounds.map((b) => ratio(rgb(getComputedStyle(card.querySelector(sel)).color), b)))
      const join = card.querySelector('[data-act="guest-join"]')
      const login = card.querySelector('[data-act="guest-login"]')
      const x = card.querySelector('[data-act="guest-close"]')
      const box = (e) => (({ left, right, top, bottom, width, height }) => ({ left, right, top, bottom, width, height }))(e.getBoundingClientRect())
      const logo = card.querySelector('[data-community-logo]')
      const jb = getComputedStyle(join).backgroundImage.match(/rgba?\([^)]+\)/g).map(rgb)
      return {
        blur: getComputedStyle(pop).backdropFilter,
        logo: logo?.dataset.communityLogo,
        logoOk: logo?.querySelector('img').naturalWidth > 0,
        title: card.querySelector('h2').textContent.trim(),
        line: card.querySelector('[data-community-line]').textContent.replace(/\s+/g, ' ').trim(),
        strong: rgb(getComputedStyle(card.querySelector('.cline em')).color),
        tag: [card.querySelector('[data-guest-tag]').textContent.trim(), !!card.querySelector('[data-guest-tag] svg')],
        order: [...card.children].map((e) => e.dataset.act ?? e.tagName.toLowerCase() + (e.hasAttribute('data-guest-tag') ? '-tag' : e.hasAttribute('data-community-logo') ? '-logo' : e.hasAttribute('data-guest-versus') ? '-versus' : e.hasAttribute('data-community-line') ? '-line' : '')).join(' '),
        boxes: [...card.querySelectorAll('[data-box]')].map((b) => ({ id: b.dataset.box, words: b.innerText.replace(/\s+/g, ' ').trim(), spill: b.scrollWidth - b.clientWidth, ...box(b) })),
        photo: card.querySelector('.gj-prop img').naturalWidth > 0,
        noList: !card.querySelector('.gj-gains, .gj-trust'),
        words: card.innerText,
        joinText: join.textContent.trim(),
        join: join.pathname,
        loginText: login.textContent.trim(),
        login: login.pathname,
        contrast: { title: worst('h2'), quiet: worst('.cline span'), strong: worst('.cline em'), login: worst('.gj-login'), wa: on('.is-wa h3', '.is-wa'), waFoot: on('.is-wa .gj-foot', '.is-wa'), us: on('.is-us h3', '.is-us'), usFoot: on('.is-us .gj-foot', '.is-us'), prop: on('.gj-prop strong', '.gj-prop'), match: on('.gj-prop em', '.gj-prop em'), join: Math.min(...jb.map((b) => ratio(rgb(getComputedStyle(join).color), b))) },
        card: box(card),
        tap: [join, login, x].map((e) => box(e)),
        clipped: card.scrollHeight - card.clientHeight,
        wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        w: innerWidth,
        h: innerHeight,
        focus: document.activeElement === card,
        long: [8211, 8212].some((c) => card.innerText.includes(String.fromCharCode(c))),
      }
    }, POP)
    check(`${t}: the community's logo, the one of this mode, loaded`, g.logo === mode && g.logoOk, [g.logo, g.logoOk])
    check(`${t}: after 5 seconds the title is the general one`, g.title === TITLE.any, g.title)
    check(`${t}: the sentence, word for word, its second part in gold`, g.line === LINE && g.strong[0] > g.strong[1] && g.strong[1] > g.strong[2] + 40, [g.line, g.strong])
    check(`${t}: the tag "למתווכים בעלי רישיון בלבד", with its shield`, g.tag[0] === 'למתווכים בעלי רישיון בלבד' && g.tag[1], g.tag)
    check(`${t}: the order: tag, logo, title, the two boxes, the sentence, the button, the link`, g.order === 'guest-close span-tag span-logo h2 div-versus p-line guest-join guest-login', g.order)
    const [wa, us] = g.boxes
    check(`${t}: the box "בוואטסאפ": the message, and "נעלמת תוך דקות"`, wa.id === 'whatsapp' && wa.words === 'בוואטסאפ דירת 4 חדרים... נעלמת תוך דקות', wa)
    check(`${t}: the box "אצלנו": a property's card, "התאמה אוטומטית", and "ממשיכה לעבוד בשבילך"`, us.id === 'ours' && us.words === 'אצלנו דירת 4 חדרים התאמה אוטומטית ממשיכה לעבוד בשבילך' && g.photo, us)
    check(`${t}: side by side, WhatsApp on the right, one size, with air between, nothing spills`, g.boxes.length === 2 && wa.left > us.right + 7 && Math.abs(wa.top - us.top) < 1 && Math.abs(wa.height - us.height) < 1 && Math.abs(wa.width - us.width) < 1 && wa.spill <= 0 && us.spill <= 0, g.boxes)
    check(`${t}: the three old lines are gone, and the wording is neutral`, g.noList && !/הצטרף|כבר רשום|רשומה/.test(g.words) && !g.words.includes('סוכן'), g.words)
    check(`${t}: "הצטרפות לקהילה בחינם" leads to the sign-up form`, g.joinText === 'הצטרפות לקהילה בחינם' && g.join.endsWith('/kehila/join'), [g.joinText, g.join])
    check(`${t}: "כבר יש לך חשבון? כניסה לחברים" leads to the sign-in screen`, g.loginText === 'כבר יש לך חשבון? כניסה לחברים' && g.login.endsWith('/kehila/login'), [g.loginText, g.login])
    check(`${t}: no long dashes`, !g.long)
    check(`${t}: the feed is blurred behind it`, /blur\(/.test(g.blur), g.blur)
    check(`${t}: every word reads well (4.5:1 or more)`, Object.values(g.contrast).every((c) => c >= 4.5), g.contrast)
    check(`${t}: in the middle of the screen, whole, with nothing cut`, g.clipped <= 0 && g.card.top >= 0 && g.card.bottom <= g.h && Math.abs(g.card.left - (g.w - g.card.right)) <= 1 && Math.abs(g.card.top - (g.h - g.card.bottom)) <= 2, [g.card, g.clipped])
    check(`${t}: the buttons are big enough for a thumb (44)`, g.tap.every((b) => b.height >= 44 && b.width >= 44), g.tap)
    check(`${t}: nothing scrolls sideways with it open, and the keyboard is inside it`, g.wide <= 1 && g.focus, [g.wide, g.focus])
    check(`${t}: no errors`, v.errors.length === 0, v.errors)
    await v.close()

    // ------------------------------------------------ 2. a tap brings it at once
    v = await visit('/app/community', { vp, mode })
    at = await feedReady(v.page)
    await wait(400)
    const targets = [
      ['a property', '.ci-property .fb-prop-link', 'property'],
      ['the search', '[data-act="open-search"]', 'any'],
      ["a buyer's request", '.ci-search .fb-text, .ci-search [data-search-what]', 'seeking'],
      ['"הצעת נכס" on a request', '.ci-search [data-act="offer-property"]', 'seeking'],
      ['"העלאת נכס"', '[data-act="banner-add"]', 'share'],
      ['the line of sharing', '.wl-share-field', 'share'],
      ['"שיתוף" of a post', '.ci-property [data-act="share"]', 'share'],
      ['a room of the feed', '.wl-room:nth-of-type(2)', 'any'],
      ['another screen of the menu', dev === 'phone' ? '.bottom-nav a[href$="/app/crm"]' : '.side-nav a[href$="/app/crm"]', 'any'],
      ['a story', '[data-story]', 'any'],
      ['a post that is neither', '.ci-post .fb-text', 'any'],
    ]
    for (const [i, [name, sel, why]] of targets.entries()) {
      const el = (await v.page.evaluateHandle((q) => [...document.querySelectorAll(q)].find((e) => e.getClientRects().length) ?? null, sel)).asElement()
      if (!el) {
        check(`${t}: ${name} is in the feed`, false, sel)
        continue
      }
      await el.evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }))
      await wait(150)
      const b = await el.boundingBox()
      const [x, y] = [b.x + b.width / 2, b.y + b.height / 2]
      const began = Date.now()
      if (dev === 'phone') await v.page.touchscreen.tap(x, y)
      else await v.page.mouse.click(x, y)
      const came = await v.page.waitForSelector(POP, { timeout: 1500 }).then(() => true, () => false)
      const took = Date.now() - began
      const s = await v.page.evaluate((p) => ({ n: document.querySelectorAll(p).length, dialogs: document.querySelectorAll('[role="dialog"], .modal').length, title: document.querySelector(`${p} h2`)?.textContent.trim() }), POP)
      check(`${t}: a tap on ${name} brings the popup at once, and does nothing else`, came && s.n === 1 && s.dialogs === 1 && (await path(v.page)) === '/app/community', [came, took, s, await path(v.page)])
      if (i === 0) check(`${t}: that was before the 5 seconds passed`, Date.now() - at < 5000, Date.now() - at)
      check(`${t}: ... with the title that fits it`, s.title === TITLE[why], s.title)
      await wait(600)
      const fits = await v.page.evaluate(() => ((c) => c.scrollHeight - c.clientHeight)(document.querySelector('.gj-card')))
      check(`${t}: ... and the whole card still fits`, fits <= 0, fits)
      if (why !== 'any' && i < 5) await v.page.screenshot({ path: `${out}/${dev}-${mode}-3-${why}.png` })
      if (i % 2) await v.page.keyboard.press('Escape')
      else await v.page.click('[data-act="guest-close"]')
      check(`${t}: closed, the feed is there again`, await gone(v.page).then(() => true, () => false))
    }
    await wait(5200)
    check(`${t}: after it was closed it waits for a tap, the clock does not bring it again`, (await pops(v.page)) === 0)
    await v.page.evaluate(() => document.querySelector('.ci-wrap button').click())
    await v.page.waitForSelector(POP, { timeout: 1500 })
    await wait(400)
    // the way on, for real
    await Promise.all([v.page.waitForNavigation({ waitUntil: 'load' }), v.page.click(mode === 'day' ? '[data-act="guest-join"]' : '[data-act="guest-login"]')])
    await wait(700)
    const there = await v.page.evaluate(() => ({ form: !!document.querySelector('input'), pop: !!document.querySelector('[data-guest-join]') }))
    check(`${t}: the ${mode === 'day' ? 'button opens the sign-up form' : 'link opens the sign-in screen'}, with no popup there`, (await path(v.page)) === (mode === 'day' ? '/kehila/join' : '/kehila/login') && there.form && !there.pop, [await path(v.page), there])
    check(`${t}: no errors on the way`, v.errors.length === 0, v.errors)
    await v.close()
  }

// ------------------------------------------------ the ways in, and what did not change for a visitor
for (const mode of ['day', 'night']) {
  // a phone whose browser keeps its bars on the screen
  const v = await visit('/app/community', { mode, vp: { ...PHONE, height: 664 } })
  await v.page.waitForSelector(POP, { timeout: 12000 })
  await wait(700)
  const c = await v.page.evaluate(() => ((c, r) => ({ over: c.scrollHeight - c.clientHeight, top: r.top, bottom: r.bottom, h: innerHeight }))(document.querySelector('.gj-card'), document.querySelector('.gj-card').getBoundingClientRect()))
  check(`390 by 664, ${mode}: the whole card is on the screen with no scrolling inside`, c.over <= 0 && c.top >= 0 && c.bottom <= c.h, c)
  await v.page.screenshot({ path: `${out}/short-${mode}.png` })
  await v.close()
}
{
  let v = await visit('/app')
  await feedReady(v.page)
  check('/app leads a guest to the feed too', (await path(v.page)) === '/app/community')
  await v.close()
  v = await visit('/', { vp: DESK })
  await v.page.waitForSelector('.hg-nav-links')
  await v.page.evaluate(() => [...document.querySelectorAll('.hg-nav-links a')].find((a) => a.textContent.trim() === 'הקהילה').click())
  await feedReady(v.page)
  await wait(400)
  check('"הקהילה" on the home page leads a guest straight to the feed, as a guest', (await path(v.page)) === '/app/community' && !(await v.page.evaluate(() => document.body.innerText.includes('מאיה לנדאו'))))
  await v.page.goBack()
  await v.page.waitForSelector('.hg-nav-links', { timeout: 15000 })
  await wait(5600)
  check('"back" returns to the home page, and no popup follows there', (await pops(v.page)) === 0 && (await path(v.page)) === '/')
  check('... with no errors', v.errors.length === 0, v.errors)
  await v.close()
  for (const [p, sel] of [['/kehila', '.kh-hero'], ['/kehila/join', 'input'], ['/kehila/login', 'input'], ['/office', 'main, .jo, h1'], ['/kehila/admin', '[data-state="admin-locked"]'], ['/app/crm', '[data-state="locked"]'], ['/app/office', '[data-state="locked"]'], ['/b/demo', 'h1']]) {
    v = await visit(p)
    const ok = await v.page.waitForSelector(sel, { timeout: 15000 }).then(() => true, () => false)
    await v.page.evaluate(() => document.querySelector('h1')?.click())
    check(`${p}: opens as before for a visitor, with no popup`, ok && (await path(v.page)) === p && (await pops(v.page)) === 0, [ok, await path(v.page)])
    await v.close()
  }
  v = await visit('/app/community', { reduce: true })
  await v.page.waitForSelector(POP, { timeout: 12000 })
  await wait(60) // past the first drawing, and well before a movement of 0.38 seconds would end
  const move = await v.page.evaluate(() => getComputedStyle(document.querySelector('.gj-card')).transform)
  check('less motion: the popup comes without moving', move === 'none' || move === 'matrix(1, 0, 0, 1, 0, 0)', move)
  await v.close()
}

// ------------------------------------------------ 5. whoever is in never sees it
const member = { id: 'm1', name: 'דנה בדיקה', phone: '', email: 'dana@test.local', license: '1', work: 'solo', office_name: '', cities: ['חיפה'], areas: '', status: 'approved', reason: '', is_test: true, created_at: 1, decided_at: 1, decided_by: null }
const staff = { name: 'צוות בדיקה', email: 'staff@test.local', approver: true }
const as = (m, s) => ({ 'nadlanup-session-v1': JSON.stringify({ token: 'local-check', member: m, staff: s }) })
const PEOPLE = [
  ['a signed-in broker', as(member, null), {}],
  ['an agent of the office', { ...as({ ...member, work: 'office', office_name: 'NadlanUP' }, null), 'nadlanup-area-of': 'm:m1', 'nadlanup-member-v1': 'office' }, {}],
  ['a manager', as(null, staff), {}],
  ['the presentation of the demo', { 'nadlanup-demo-v1': '1' }, {}],
]
for (const [who, keep] of PEOPLE)
  for (const [dev, vp] of [['phone', PHONE], ['desktop', DESK]]) {
    const v = await visit('/app/community', { vp, keep })
    const at = await feedReady(v.page)
    await wait(500)
    await v.page.evaluate(() => [...document.querySelectorAll('.wl-room')].find((b) => /נכסים/.test(b.textContent)).click())
    await wait(700)
    const moved = await path(v.page)
    check(`${who}, ${dev}: a tap works as always, with no popup`, moved.includes('topic=') && (await pops(v.page)) === 0, moved)
    await wait(Math.max(0, 6200 - (Date.now() - at)))
    check(`${who}, ${dev}: no popup after 5 seconds either`, (await pops(v.page)) === 0)
    await v.page.evaluate(() => document.querySelector('a[href$="/app/crm"]').click())
    await wait(700)
    check(`${who}, ${dev}: the CRM opens as before`, (await path(v.page)).startsWith('/app/crm') && (await pops(v.page)) === 0, await path(v.page))
    check(`${who}, ${dev}: no errors`, v.errors.length === 0, v.errors)
    await v.close()
  }

const src = ['src/community/GuestJoin.tsx', 'src/styles/guest-join.css'].map((f) => readFileSync(f, 'utf8'))
check('code: no long dashes in the new files', src.every((f) => ![8211, 8212].some((c) => f.includes(String.fromCharCode(c)))))

await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
