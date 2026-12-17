// פרומפט 62 - טיימר ספירה לאחור להקפצה הבאה, בשיתוף נכס ובהקפצה.
// מה נבדק כאן, בטלפון (390) ובמחשב (1440), ביום ובלילה:
//  1. אחרי שיתוף נכס בקהילה מופיע מיד "הקפצה הבאה בעוד 23:59": בפוסט בפיד, בשורה של הנכס בחלון
//     "הנכסים הקיימים שלי" ובכרטיס הנכס ב-CRM.
//  2. הטיימר מחושב מהזמן השמור של השיתוף או ההקפצה (אותו כלל של 24 שעות), ולכן נכון גם אחרי רענון.
//  3. הטיימר מתעדכן לבד כל דקה, וכשהזמן נגמר הוא מתחלף לבד לכפתור "הקפצה" פעיל, בלי רענון.
//  4. לחיצה על "הקפצה" מקפיצה את הנכס, ההודעה "הנכס הוקפץ לראש הפיד" נשארת, והטיימר חוזר ל-23:59.
//  5. לחיצה מוקדמת עדיין אומרת מתי אפשר ולא משנה כלום.
//  6. התצוגה נקייה: הטיימר לא מסתיר מחיר או כתובת, בלי גלילה הצידה, כרטיסים באותו גודל, ניגודיות טובה.
// הבדיקה רצה על המחשב בלבד, עם נתוני הדמו, ולא שולחת שום דבר לשרת.
// הרצה: node scripts/prompt62-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-62'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const wait = (ms) => settle(() => browser, ms)
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) + ']'}`
  results.push(line)
  if (!ok) console.error(line)
}
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'
const STATE = 'brokers-demo-state-v5'
const HOUR = 3600000
const DAY = 24 * HOUR
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const DESK = { width: 1440, height: 900 }
const FRESH = /^23:5\d$/

/** the contrast of an element's words against the ground under it (solid grounds) */
const contrast = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return 0
    const rgb = (c) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    let bg = [255, 255, 255]
    const chain = []
    for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor)
    for (const c of chain) {
      const v = rgb(c)
      if (v.length === 4 && v[3] === 0) continue
      const a = v[3] ?? 1
      bg = [0, 1, 2].map((i) => v[i] * a + bg[i] * (1 - a))
    }
    const fg = rgb(getComputedStyle(el).color)
    const [x, y] = [lum(fg), lum(bg)].sort((p, q) => q - p)
    return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100
  }, sel)

for (const [t, vp, mode] of [
  ['phone day', PHONE, 'day'],
  ['phone night', PHONE, 'night'],
  ['desktop day', DESK, 'day'],
  ['desktop night', DESK, 'night'],
]) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  const sent = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
  page.on('request', (r) => r.method() !== 'GET' && !/^(data|blob):/.test(r.url()) && sent.push(`${r.method()} ${r.url()}`))
  await page.setViewport(vp)
  await page.goto(green + '/', { waitUntil: 'load' })
  await page.evaluate(
    (m, p) => {
      localStorage.clear()
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-preview-v1', p)
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 }))
      localStorage.setItem('nadlanup-member-v1', 'office')
      localStorage.setItem('nadlanup-map-flat', '1')
    },
    mode,
    PREVIEW,
  )
  const go = async (p, ms = 900) => {
    await page.goto(green + p, { waitUntil: 'networkidle0' })
    await wait(ms)
  }
  const shot = (n) => page.screenshot({ path: `${out}/${t.replace(' ', '-')}-${n}.png` })
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  const toast = () => page.evaluate(() => document.querySelector('.toast')?.textContent.trim() ?? null)
  const state = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), STATE)
  /** sets the post's own stored times, as if it was shared or lifted then */
  const setTimes = (postId, at, bumpedAt) =>
    page.evaluate(
      (k, id, a, b) => {
        const s = JSON.parse(localStorage.getItem(k))
        s.items = s.items.map((it) => (it.id === id ? { ...it, at: a, bumpedAt: b ?? undefined, fresh: false } : it))
        localStorage.setItem(k, JSON.stringify(s))
      },
      STATE,
      postId,
      at,
      bumpedAt ?? null,
    )
  const openPicker = async () => {
    await page.waitForSelector('[data-act="pick-property"]', { visible: true, timeout: 12000 })
    await page.$eval('[data-act="pick-property"]', (b) => b.click())
    await page.waitForSelector('[data-picker="property"] .pk-list', { visible: true, timeout: 8000 })
    await wait(600)
  }
  /** what a bump button shows */
  const bumpOf = (sel) =>
    page.evaluate((s) => {
      const b = document.querySelector(s)
      if (!b) return null
      const r = b.getBoundingClientRect()
      return {
        ready: b.dataset.ready,
        left: b.dataset.left ?? null,
        time: b.querySelector('.bump-clock-time')?.textContent.trim() ?? null,
        words: b.querySelector('.bump-clock-words')?.textContent.trim() ?? null,
        text: b.textContent.trim(),
        timer: !!b.querySelector('[data-bump-timer]'),
        label: b.getAttribute('aria-label'),
        h: Math.round(r.height),
        w: Math.round(r.width),
        clipped: b.scrollWidth > b.clientWidth + 1,
      }
    }, sel)

  // ================================================================= 1. share a property, the countdown starts
  await go('/app/community?topic=coop')
  await openPicker()
  const id = await page.$eval('[data-picker="property"] .pk-list > li:first-child [data-pick]', (b) => b.dataset.pick)
  await page.$eval('[data-picker="property"] .pk-list > li:first-child [data-pick]', (b) => b.click())
  await wait(1300)
  const post = (await state()).items.find((it) => it.sourceId === id && it.authorId === 'b1')
  check(`${t}: the property was shared, and the post keeps the moment it was shared`, !!post && typeof post.at === 'number' && Date.now() - post.at < 60000, post && { at: post.at })
  const FEED = `#ci-${post?.id} [data-act="bump"]`
  const feed1 = await bumpOf(FEED)
  check(`${t}: right after sharing, the post in the feed says "הקפצה הבאה בעוד 23:59"`, !!feed1 && feed1.ready === '0' && feed1.timer && feed1.words === 'הקפצה הבאה בעוד' && FRESH.test(feed1.time ?? ''), feed1)
  check(`${t}: the countdown is said in words to a screen reader`, !!feed1?.label && /^הקפצה הבאה בעוד 23 שעות ו-5\d דקות$/.test(feed1.label), feed1?.label)
  check(`${t}: the feed's button is a thumb's size and whole`, !!feed1 && feed1.h >= 44 && !feed1.clipped, feed1)

  // ================================================================= 2. the list "הנכסים הקיימים שלי"
  await go('/app/community?topic=coop')
  await openPicker()
  const ROW = `[data-picker="property"] [data-pick="${id}"]`
  const PICK = `${ROW} [data-act="bump"]`
  const row1 = await bumpOf(PICK)
  check(`${t}: in "הנכסים הקיימים שלי" the shared row shows the countdown`, !!row1 && row1.ready === '0' && row1.timer && FRESH.test(row1.time ?? '') && row1.h >= 44, row1)
  const geo = await page.evaluate((r) => {
    const row = document.querySelector(r)
    const b = row.querySelector('[data-act="bump"]').getBoundingClientRect()
    const meet = (el) => {
      if (!el) return false
      const x = el.getBoundingClientRect()
      return !(x.right <= b.left || x.left >= b.right || x.bottom <= b.top || x.top >= b.bottom)
    }
    const rr = row.getBoundingClientRect()
    return {
      price: meet(row.querySelector('.pk-text strong')),
      address: meet(row.querySelector('.pk-text small')),
      title: meet(row.querySelector('.pk-text b')),
      inside: b.left >= rr.left && b.right <= rr.right && b.top >= rr.top && b.bottom <= rr.bottom,
      overflow: row.scrollWidth > row.clientWidth + 1,
    }
  }, ROW)
  check(`${t}: the countdown does not lie over the price, the address or the name, and stays inside its row`, !geo.price && !geo.address && !geo.title && geo.inside && !geo.overflow, geo)
  const cTime = await contrast(page, `${PICK} .bump-clock-time`)
  const cWords = await contrast(page, `${PICK} .bump-clock-words`)
  check(`${t}: the countdown reads in the list (4.5:1 or more)`, cTime >= 4.5 && cWords >= 4.5, { cTime, cWords })
  if (vp === PHONE) await shot('1-list-timer')
  // pressed early: it says when, and nothing moves
  await page.$eval(PICK, (b) => b.click())
  await wait(500)
  const early = { toast: await toast(), bumped: (await state()).items.find((it) => it.id === post.id).bumpedAt ?? null }
  check(`${t}: pressed early, it says when it will be possible, and nothing is lifted`, early.toast === 'אפשר להקפיץ שוב בעוד 24 שעות' && early.bumped === null, early)
  await page.keyboard.press('Escape')
  await wait(300)

  // ================================================================= 3. after a refresh: from the stored time
  await setTimes(post.id, Date.now() - 2 * HOUR - 30000)
  await go('/app/community?topic=coop')
  const feed2 = await bumpOf(FEED)
  check(`${t}: after a refresh the countdown comes from the stored time (shared 2 hours ago: 21:59)`, feed2?.ready === '0' && /^21:5\d$/.test(feed2?.time ?? ''), feed2)
  await openPicker()
  const row2 = await bumpOf(PICK)
  check(`${t}: and the list says the same`, row2?.ready === '0' && row2?.time === feed2?.time, { row2, feed2 })
  await page.keyboard.press('Escape')
  await wait(300)

  // ================================================================= 4. it ticks by itself, every minute
  await setTimes(post.id, Date.now() - DAY + 2 * 60000 + 4000)
  await go('/app/community?topic=coop', 300)
  const tick1 = await bumpOf(FEED)
  await wait(6500)
  const tick2 = await bumpOf(FEED)
  check(`${t}: the countdown moves on by itself when the minute changes (00:02, then 00:01), with no refresh`, tick1?.time === '00:02' && tick2?.time === '00:01' && tick2?.ready === '0', { tick1: tick1?.time, tick2: tick2?.time })

  // ================================================================= 5. the time is up: "הקפצה" is back, and works
  await setTimes(post.id, Date.now() - DAY + 9000)
  await go('/app/community?topic=coop', 300)
  await openPicker()
  const end1 = await bumpOf(PICK)
  await wait(9500)
  const end2 = await bumpOf(PICK)
  check(`${t}: when the time is up the countdown turns by itself into "הקפצה", ready`, end1?.ready === '0' && end1?.time === '00:01' && end2?.ready === '1' && end2?.text === 'הקפצה' && !end2?.timer, { end1, end2 })
  await page.$eval(PICK, (b) => b.click())
  await wait(600)
  const lift = { toast: await toast(), bumped: (await state()).items.find((it) => it.id === post.id).bumpedAt ?? null, now: await bumpOf(PICK) }
  check(`${t}: "הקפצה" lifts the property, says "הנכס הוקפץ לראש הפיד", and the countdown starts again at 23:59`, lift.toast === 'הנכס הוקפץ לראש הפיד' && !!lift.bumped && Date.now() - lift.bumped < 60000 && lift.now?.ready === '0' && FRESH.test(lift.now?.time ?? ''), lift)
  if (vp === PHONE && mode === 'day') await shot('2-list-after-lift')
  await page.keyboard.press('Escape')
  await wait(300)

  // ================================================================= 6. the CRM card
  await go('/app/crm?v=properties', 1200)
  const CARD = `[data-card="${id}"]`
  const CRM = `${CARD} .kan-actions [data-act="bump"]`
  const crm1 = await bumpOf(CRM)
  check(`${t}: the CRM card of the shared property shows the countdown beside "פורסם בקהילה"`, !!crm1 && crm1.ready === '0' && crm1.words === 'הקפצה הבאה בעוד' && FRESH.test(crm1.time ?? '') && crm1.h >= 44 && !crm1.clipped, crm1)
  const board = await page.evaluate((c) => {
    const a = document.querySelector(`${c} .kan-actions`)
    const kids = [...a.children].map((k) => k.getBoundingClientRect())
    const ar = a.getBoundingClientRect()
    const hs = [...document.querySelectorAll('.kan-flat .kan-card')].map((x) => Math.round(x.getBoundingClientRect().height))
    return {
      oneLine: kids.every((k) => Math.abs(k.top - kids[0].top) < 2),
      inside: kids.every((k) => k.left >= ar.left - 1 && k.right <= ar.right + 1),
      apart: kids.length === 2 && (kids[0].left >= kids[1].right || kids[1].left >= kids[0].right),
      price: !!document.querySelector(`${c} .kan-price strong`)?.textContent.trim(),
      equal: new Set(hs).size === 1,
      hs: hs.join(','),
      others: [...document.querySelectorAll('.kan-flat .kan-card')].filter((x) => x.dataset.card !== c.match(/"(.+)"/)[1]).some((x) => x.querySelector('[data-act="bump"]')),
    }
  }, CARD)
  check(`${t}: in the card it sits on the same line as "פורסם בקהילה", apart from it and inside the card`, board.oneLine && board.inside && board.apart, board)
  check(`${t}: every card stays the same size, the price is still there, and an unshared card has no countdown`, board.equal && board.price && !board.others, board)
  const cCrm = await contrast(page, `${CRM} .bump-clock-time`)
  const cCrmW = await contrast(page, `${CRM} .bump-clock-words`)
  check(`${t}: the countdown reads in the CRM (4.5:1 or more)`, cCrm >= 4.5 && cCrmW >= 4.5, { cCrm, cCrmW })
  check(`${t}: the CRM does not scroll sideways`, (await sideways()) <= 0)
  if (vp === PHONE) {
    await page.$eval(CARD, (c) => c.querySelector('.kan-price').scrollIntoView({ block: 'center' }))
    await wait(400)
    await shot('3-crm-timer')
  }
  // the time is up in the CRM too: "הקפצה" works from the card
  await setTimes(post.id, Date.now() - 3 * DAY, Date.now() - DAY - 1000)
  await go('/app/crm?v=properties', 1200)
  const crm2 = await bumpOf(CRM)
  check(`${t}: a day after the lift the card shows "הקפצה", ready`, crm2?.ready === '1' && crm2?.text === 'הקפצה', crm2)
  await page.$eval(CRM, (b) => b.click())
  await wait(600)
  const crmLift = { toast: await toast(), bumped: (await state()).items.find((it) => it.id === post.id).bumpedAt, now: await bumpOf(CRM) }
  check(`${t}: "הקפצה" in the card lifts it, says "הנכס הוקפץ לראש הפיד", and the countdown is back`, crmLift.toast === 'הנכס הוקפץ לראש הפיד' && Date.now() - crmLift.bumped < 60000 && crmLift.now?.ready === '0' && FRESH.test(crmLift.now?.time ?? ''), crmLift)

  // ================================================================= 7. the post in the feed
  await setTimes(post.id, Date.now() - 3 * DAY, Date.now() - 25 * HOUR)
  await go('/app/community?topic=coop')
  const f3 = await bumpOf(FEED)
  check(`${t}: in the feed, a day after the lift, "הקפצה" is ready`, f3?.ready === '1' && f3?.text === 'הקפצה', f3)
  await page.$eval(FEED, (b) => b.click())
  await wait(700)
  const fl = { toast: await toast(), first: await page.evaluate(() => document.querySelector('.ci-list article')?.id), now: await bumpOf(FEED) }
  check(`${t}: from the feed it lifts the post to the top, and the countdown starts again`, fl.toast === 'הפוסט עלה לראש הפיד' && fl.first === `ci-${post.id}` && fl.now?.ready === '0' && FRESH.test(fl.now?.time ?? ''), fl)
  const others = await page.evaluate(() => [...document.querySelectorAll('.ci-list article')].filter((a) => !a.querySelector('.ci-mine')).some((a) => a.querySelector('[data-act="bump"], [data-bump-timer]')))
  check(`${t}: another broker's post has no countdown and no "הקפצה"`, others === false)
  const cFeed = await contrast(page, `${FEED} .bump-clock-time`)
  check(`${t}: the countdown reads in the feed (4.5:1 or more), and nothing scrolls sideways`, cFeed >= 4.5 && (await sideways()) <= 0, cFeed)

  check(`${t}: nothing was sent to the server, and no errors on the pages`, sent.length === 0 && errors.length === 0, [...sent, ...errors].slice(0, 3))
  await ctx.close()
}
await closeSafely(browser)

// ================================================================= the code
const read = (f) => readFileSync(f, 'utf8')
const BASE = 'd8a2d13'
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const own = git('log --diff-filter=A --format=%h -- scripts/prompt62-check.mjs').split('\n').filter(Boolean).pop() ?? ''
const changed = [...git(`diff --name-only ${BASE} ${own} --`).split('\n'), ...(own ? [] : git('ls-files --others --exclude-standard').split('\n'))].filter(Boolean)
check('code: the server, D1, yad2.ts, its check and the construction page were not touched', !changed.some((f) => /^server\/|yad2|construction/.test(f)), changed)
check('code: no file was deleted', git(`diff --name-only --diff-filter=D ${BASE} ${own} --`) === '')
check('code: the rule of the lift was not changed (24 hours, the same store action)', /export const BUMP_GAP = 24 \* 60 \* 60 \* 1000/.test(read('src/data/demo.ts')) && !git(`diff ${BASE} ${own} -- src/data/demo.ts src/store.tsx`))
const timer = read('src/community/BumpButton.tsx')
check('code: the countdown counts from the post\'s own stored time, with the same rule', /bumpReadyAt\(post\)/.test(timer) && /canBump\(post/.test(timer) && /bumpItem\(post\.id\)/.test(timer) && !/localStorage/.test(timer))
const css = read('src/styles/bump-timer.css')
check('code: no new colors, only the existing ones', !/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i.test(css))
const mine = ['src/community/BumpButton.tsx', 'src/styles/bump-timer.css', 'scripts/prompt62-check.mjs']
check('code: no long dashes in the new files', !mine.some((f) => [8211, 8212].some((n) => read(f).includes(String.fromCharCode(n)))))
check('code: the word "סוכן" is not in the new files', !mine.slice(0, 2).some((f) => read(f).includes('סוכן')))

console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
