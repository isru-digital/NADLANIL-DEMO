// פרומפט 68: הכפתור "הצצה לפיד הקהילה" בעמוד הקהילה (/kehila). מה נבדק, בטלפון 390 ובמחשב 1440, ביום ובלילה:
//  1. הכפתור מופיע בראש העמוד ובקישורים שבתחתית, קריא, בגובה נוח לאגודל, ושום דבר לא מכסה אותו.
//  2. לחיצה עליו כאורח מעבירה ישר לפיד, הפיד מוצג, ופופ-אפ ההצטרפות קופץ לבד וגם בלחיצה.
//  3. "הצטרפות לקהילה" נשאר הכפתור הראשי, ו"כניסה לחברים" קיים. שניהם עובדים.
//  4. אין גלילה הצידה, אין חפיפה בין הכפתורים, והטקסטים האחרים בראש העמוד לא השתנו.
// הרצה: node scripts/prompt68-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת). השרת המקומי לא נדרש.
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt68'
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
const PEEK = 'הצצה לפיד הקהילה'
const POP = '[data-guest-join]'

/** The community's page in a fresh browser: nobody is signed in. */
async function visit(vp, mode = 'day') {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewport(vp)
  await page.evaluateOnNewDocument((m) => localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 })), mode)
  await page.goto(green + '/kehila', { waitUntil: 'load', timeout: 90000 })
  await page.waitForSelector('.kh-cta a')
  await wait(1600) // the entrance of the head of the page
  return { page, errors, close: () => ctx.close() }
}
const path = (page) => page.evaluate(() => location.pathname.replace('/NADLANIL-DEMO/green', ''))
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
/** a real tap on the middle of a button or a link, by its words */
const tap = async (page, box, words) => {
  const at = await page.evaluate((box, words) => {
    const a = [...document.querySelectorAll(box + ' a')].find((x) => x.textContent.trim().startsWith(words))
    if (!a) return null
    const seen = a.getBoundingClientRect()
    if (seen.top < 0 || seen.bottom > innerHeight) a.scrollIntoView({ block: 'center', behavior: 'instant' })
    const r = a.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, box, words)
  if (at) await page.mouse.click(at.x, at.y)
  return !!at
}
const reaches = (page, to) => page.waitForFunction((to) => location.pathname.endsWith(to), { timeout: 15000 }, to).then(() => true, () => false)

const look = (page) =>
  page.evaluate(() => {
    const lum = (c) => {
      const [r, g, b] = c.map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    // any colour the browser writes, as plain numbers
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
    const rgb = (c) => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = c
      ctx.fillRect(0, 0, 1, 1)
      return [...ctx.getImageData(0, 0, 1, 1).data]
    }
    const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
    const t = (s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim()
    return {
      buttons: [...document.querySelectorAll('.kh-cta a')].map((a) => {
        const r = a.getBoundingClientRect()
        const s = getComputedStyle(a)
        const bg = rgb(s.backgroundColor)
        return {
          text: a.textContent.trim(),
          to: a.pathname.replace('/NADLANIL-DEMO/green', ''),
          left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height,
          spill: a.scrollWidth - a.clientWidth,
          solid: bg[3] === 255,
          bg,
          border: rgb(s.borderTopColor).slice(0, 3),
          contrast: +ratio(rgb(s.color).slice(0, 3), bg.slice(0, 3)).toFixed(2),
          icon: !!a.querySelector('svg'),
          // at nine points of the button, what is on top is the button itself
          seen: [0.1, 0.5, 0.9].every((x) => [0.15, 0.5, 0.85].every((y) => a.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)))),
        }
      }),
      note: document.querySelector('.kh-note').getBoundingClientRect().top,
      foot: [...document.querySelectorAll('.kh-foot nav a')].map((a) => [a.textContent.replace(/\s+/g, ' ').trim(), a.pathname.replace('/NADLANIL-DEMO/green', '') || '/']),
      logo: document.querySelector('.kh-brand img')?.alt,
      words: [t('.khv-kicker'), t('.kh-hero h1'), t('.kh-from'), t('[data-community-line]'), [...document.querySelectorAll('.kh-sub li')].map((l) => l.textContent.trim()).join('|'), t('.kh-desc'), t('.kh-note')],
    }
  })
const WORDS = [
  'הקהילה החינמית של המתווכים',
  'מתווכים לעסקאות',
  'מבית', // prompt 94: the name is now the logo picture (alt="NadlanUP"); its alt and loading are checked in prompt94-check.mjs
  'בוואטסאפ ההודעה שלך נעלמת. אצלנו היא ממשיכה לעבוד בשבילך.',
  'נכסים|קונים|שיתופי פעולה',
  'הקהילה החינמית שמחברת בין מתווכים מכל הארץ, לשיתוף נכסים, איתור קונים, התייעצויות ויצירת הזדמנויות עסקיות.',
  'ההצטרפות באישור: נרשמים, הצוות מאשר, ומקבלים מייל עם כניסה.',
]
const isGold = ([r, g, b]) => r > g && g > b && r - b > 90
const apart = (a, b) => a.right <= b.left - 8 || b.right <= a.left - 8 || a.bottom <= b.top - 8 || b.bottom <= a.top - 8

await (await visit(PHONE)).close() // the first load of a cold server is slow

for (const [dev, vp] of [['phone', PHONE], ['desktop', DESK]])
  for (const mode of ['day', 'night']) {
    const t = `${dev} ${mode}`
    let v = await visit(vp, mode)
    const g = await look(v.page)
    await v.page.screenshot({ path: `${out}/${dev}-${mode}-1-head.png` })
    const [join, peek, login] = [g.buttons.find((b) => b.text === 'הצטרפו בחינם'), g.buttons.find((b) => b.text === PEEK), g.buttons.find((b) => b.text === 'כניסה לחברים')]
    check(`${t}: the head has three buttons: joining, "${PEEK}" and "כניסה לחברים"`, g.buttons.length === 3 && !!join && !!peek && !!login, g.buttons.map((b) => b.text))
    if (!join || !peek || !login) continue
    check(`${t}: each leads where it says`, join.to === '/kehila/early' && peek.to === '/app/community' && login.to === '/kehila/login', [join.to, peek.to, login.to])
    check(`${t}: joining comes first and is the widest, the look at the feed is second, the members' door third`, join.top < peek.top && join.top < login.top && join.w > peek.w && peek.w > login.w, g.buttons.map((b) => [b.text, b.top, b.w]))
    check(`${t}: the new button has an icon and a gold frame, and its words read well (4.5:1 or more)`, peek.icon && isGold(peek.border) && peek.solid && peek.contrast >= 4.5, peek)
    check(`${t}: the other two read well too`, join.contrast >= 4.5 && login.contrast >= 4.5, [join.contrast, login.contrast])
    check(`${t}: all three are easy to press (48 or more), nothing spills out of them`, g.buttons.every((b) => b.h >= 48 && b.w >= 100 && b.spill <= 0), g.buttons.map((b) => [b.w, b.h, b.spill]))
    check(`${t}: at least 8 between one button and the next, and nothing under them is touched`, apart(join, peek) && apart(peek, login) && apart(join, login) && g.buttons.every((b) => b.bottom <= g.note - 8), g.buttons)
    check(`${t}: all three are on the first screen, whole, and nothing covers them`, g.buttons.every((b) => b.seen && b.left >= 0 && b.right <= vp.width && b.bottom <= vp.height), g.buttons.map((b) => [b.text, b.seen, b.bottom]))
    check(`${t}: the links at the foot have it as well, beside the ones that were there`, JSON.stringify(g.foot) === JSON.stringify([['הצטרפות', '/kehila/join'], [PEEK, '/app/community'], ['כניסה', '/kehila/login'], ['לאתר NadlanUP', '/']]), g.foot)
    check(`${t}: the logo and all the other words of the head are as they were`, g.logo === 'מתווכים לעסקאות מבית NadlanUP' && JSON.stringify(g.words) === JSON.stringify(WORDS), [g.logo, g.words])
    check(`${t}: nothing scrolls sideways`, (await wide(v.page)) <= 1, await wide(v.page))

    // ---- a look at the feed, and the invitation over it
    await tap(v.page, '.kh-cta', PEEK)
    const there = await reaches(v.page, '/app/community')
    const at = Date.now()
    const feed = await v.page.waitForSelector('.ci-wrap', { timeout: 30000 }).then(() => true, () => false)
    await wait(900)
    const f = await v.page.evaluate((s) => ({ posts: document.querySelectorAll('.ci-wrap').length, locked: !!document.querySelector('[data-state="locked"]'), pops: document.querySelectorAll(s).length }), POP)
    check(`${t}: a tap on it leads a guest straight to the feed, with the posts and no door`, there && feed && (await path(v.page)) === '/app/community' && f.posts >= 10 && !f.locked && f.pops === 0, [await path(v.page), f])
    check(`${t}: the feed does not scroll sideways`, (await wide(v.page)) <= 1)
    const popped = await v.page.waitForSelector(POP, { timeout: 14000 }).then(() => Date.now() - at, () => 0)
    check(`${t}: the invitation to join comes up over the feed by itself, after 10 seconds`, popped > 8500 && popped < 13000, popped)
    await wait(600)
    await v.page.screenshot({ path: `${out}/${dev}-${mode}-2-feed.png` })
    check(`${t}: no page errors on the way`, v.errors.length === 0, v.errors.slice(0, 2))
    // back on the phone or in the browser brings the community's page again
    await v.page.goBack({ waitUntil: 'load' }).catch(() => {})
    check(`${t}: "back" returns to the community's page`, (await reaches(v.page, '/kehila')) && !!(await v.page.waitForSelector('.khv-peek', { timeout: 15000 }).catch(() => null)), await path(v.page))
    await v.close()

    // ---- the link at the foot, and a tap inside the feed
    v = await visit(vp, mode)
    await tap(v.page, '.kh-foot', PEEK)
    const foot = (await reaches(v.page, '/app/community')) && !!(await v.page.waitForSelector('.ci-wrap', { timeout: 30000 }).catch(() => null))
    check(`${t}: the link at the foot leads to the feed too`, foot, await path(v.page))
    await wait(500)
    await v.page.evaluate(() => document.querySelector('.ci-wrap').scrollIntoView({ block: 'center', behavior: 'instant' }))
    const spot = await v.page.evaluate(() => ((r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.querySelector('.ci-wrap').getBoundingClientRect()))
    await v.page.mouse.click(spot.x, spot.y)
    check(`${t}: a tap on a post there brings the invitation at once`, !!(await v.page.waitForSelector(POP, { timeout: 1500 }).catch(() => null)))
    await v.close()

    // ---- the two that were there
    for (const [words, to] of [['הצטרפו בחינם', '/kehila/early'], ['כניסה לחברים', '/kehila/login']]) {
      v = await visit(vp, mode)
      await tap(v.page, '.kh-cta', words)
      check(`${t}: "${words}" still works`, await reaches(v.page, to), await path(v.page))
      await v.close()
    }
  }

// ---- a phone whose browser takes part of the height, and narrower phones
for (const [w, h] of [[390, 664], [360, 740], [320, 640]]) {
  const v = await visit({ ...PHONE, width: w, height: h })
  await v.page.evaluate(() => document.querySelector('.kh-cta').scrollIntoView({ block: 'center', behavior: 'instant' }))
  await wait(400)
  const g = await look(v.page)
  check(`${w} by ${h}: after a short scroll all three are whole, apart, and nothing covers them`, g.buttons.length === 3 && g.buttons.every((b) => b.seen && b.spill <= 0 && b.h >= 48) && g.buttons.every((a, i) => g.buttons.slice(i + 1).every((b) => apart(a, b))), g.buttons.map((b) => [b.text, b.seen, b.spill, b.top]))
  check(`${w} by ${h}: nothing scrolls sideways`, (await wide(v.page)) <= 1)
  await v.close()
}

console.log(`\n${passed} passed, ${failed} failed\n${failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED'}`)
await closeSafely(browser).catch(() => {})
process.exit(failed ? 1 : 0)
