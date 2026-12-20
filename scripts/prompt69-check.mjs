// פרומפט 69: כל הסטוריז של אותו מתווך הם סטורי אחד מתמשך. נבדק ביום ובלילה, בטלפון 390 ובמחשב 1440, כמתווך מחובר ובדמו:
//  1. מעלים סטורי ועוד סטורי: בפס הסטוריז יש פריט אחד של המתווך, וכל מתווך אחר מופיע פעם אחת.
//  2. נפתח חלון צפייה אחד עם פס לכל סטורי, מהישן לחדש. קדימה ואחורה (לחיצה, כפתור, מקש, טיימר) עוברים בתוך אותו חלון.
//  3. רק אחרי הסטורי האחרון עוברים למתווך הבא, ואחרי המתווך האחרון החלון נסגר.
//  4. אין גלילה הצידה ואין שגיאות קונסול.
// הרצה: node scripts/prompt69-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת). השרת המקומי לא נדרש.
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { CHROME_PATH, closeSafely, guard } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt69'
mkdirSync(out, { recursive: true })
const PHOTOS = ['public/img/prop-05.webp', 'public/img/prop-01.webp'].map((p) => path.resolve(p))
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
// made-up people only
const member = { id: 'm1', name: 'דנה בדיקה', phone: '', email: 'dana@test.local', license: '1', work: 'solo', office_name: '', cities: ['חיפה'], areas: '', status: 'approved', reason: '', is_test: true, created_at: 1, decided_at: 1, decided_by: null }
const WHO = {
  member: { 'nadlanup-session-v1': JSON.stringify({ token: 'local-check', member, staff: null }) },
  demo: { 'nadlanup-demo-v1': '1' },
}

async function visit(vp, mode, keep) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  // the local server is not needed here: a question it did not answer is not an error of the page
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.setViewport(vp)
  await page.evaluateOnNewDocument((m, keep) => {
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 }))
    for (const [k, v] of Object.entries(keep)) localStorage.setItem(k, v)
    const kept = keep['nadlanup-session-v1']
    if (!kept) return
    const real = window.fetch
    window.fetch = (url, ...rest) => {
      if (!String(url?.url ?? url).endsWith('/api/me')) return real(url, ...rest)
      const { member, staff } = JSON.parse(kept)
      return Promise.resolve(new Response(JSON.stringify({ member, staff }), { status: 200, headers: { 'content-type': 'application/json' } }))
    }
  }, mode, keep)
  await page.goto(green + '/app/community', { waitUntil: 'load', timeout: 90000 })
  await page.waitForSelector('.stories [data-story-by]', { timeout: 30000 })
  await wait(700)
  return { page, errors, close: () => ctx.close() }
}
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const row = (page) => page.evaluate(() => ({ by: [...document.querySelectorAll('.stories [data-story-by]')].map((b) => b.dataset.storyBy), add: document.querySelector('.stories > :first-child')?.textContent.trim(), adds: document.querySelectorAll('.stories [data-act="new-story"]').length }))
const press = (page, sel) => page.$eval(sel, (el) => el.click())
async function upload(page, photo, words) {
  await press(page, '[data-act="new-story"]')
  await page.waitForSelector('[data-composer="story"]', { visible: true })
  await wait(350)
  await (await page.$('[data-f="post-photo"]')).uploadFile(photo)
  await page.waitForSelector('[data-own-photo] img', { visible: true, timeout: 15000 })
  await page.type('#composer-text', words)
  await press(page, '[data-composer] [data-act="publish"]')
  await page.waitForSelector('[data-composer]', { hidden: true, timeout: 8000 })
  await wait(900) // the row comes into view
}
const view = (page) =>
  page.evaluate(() => {
    const v = document.querySelector('.story-view')
    if (!v) return null
    const bars = [...v.querySelectorAll('.story-bars i')]
    return {
      n: bars.length,
      state: bars.map((b) => (b.className === 'is-done' ? 'full' : b.className === 'is-now' ? 'now' : 'empty')).join(' '),
      fill: bars.map((b) => +new DOMMatrix(getComputedStyle(b.firstElementChild).transform).a.toFixed(3)),
      seen: bars.every((b) => ((r) => r.width >= 8 && r.height >= 2 && r.top >= 0 && r.left >= 0 && r.right <= innerWidth)(b.getBoundingClientRect())),
      words: v.querySelector('footer h3')?.textContent.trim() ?? '',
      who: v.querySelector('header strong')?.textContent.trim(),
      img: v.querySelector('img')?.src.slice(-60),
      // the empty part of a bar, and the line of the time: light, by day as well as by night
      light: [getComputedStyle(bars[0]).backgroundColor, getComputedStyle(v.querySelector('header div span')).color].map((c) => c.match(/[\d.]+/g).slice(0, 3).every((x) => +x >= 240)),
      ready: !!v.querySelector('img')?.naturalWidth,
      windows: document.querySelectorAll('.story-view').length,
      box: ((r) => [r.left, r.right, r.width, r.height])(v.getBoundingClientRect()),
    }
  })
const until = (page, words) => page.waitForFunction((w) => document.querySelector('.story-view footer h3')?.textContent.trim() === w, { timeout: 2500 }, words).then(() => true, () => false)
const ONE = 'הסטורי הראשון'
const TWO = 'ההמשך של הסטורי'

await (await visit(PHONE, 'day', WHO.demo)).close() // the first load of a cold server is slow

for (const [who, keep] of Object.entries(WHO))
  for (const [dev, vp] of [['phone', PHONE], ['desktop', DESK]])
    for (const mode of ['day', 'night']) {
      const t = `${who} ${dev} ${mode}`
      const { page, errors, close } = await visit(vp, mode, keep)
      const row0 = await row(page)
      check(`${t}: before anything is uploaded, every broker is in the row once`, new Set(row0.by).size === row0.by.length, row0)
      // the demo's own broker may already have a story from before
      const had = row0.by.includes('b1')
      await upload(page, PHOTOS[0], ONE)
      const row1 = await row(page)
      check(`${t}: the first story: one tile of the broker, the first in the row`, row1.by.filter((b) => b === 'b1').length === 1 && row1.by[0] === 'b1' && row1.by.length === row0.by.length + (had ? 0 : 1), row1)
      await upload(page, PHOTOS[1], TWO)
      const row2 = await row(page)
      check(`${t}: a second story: still one tile of the broker, not two, and nobody else moved`, JSON.stringify(row2) === JSON.stringify(row1), [row1, row2])
      check(`${t}: "סטורי חדש" stays a tile of its own, at the start`, row2.adds === 1 && row2.add === 'סטורי חדש', row2)
      check(`${t}: the page does not scroll sideways`, (await wide(page)) <= 1, await wide(page))
      await page.screenshot({ path: `${out}/${who}-${dev}-${mode}-1-row.png` })

      // ---- the window (the line "הסטורי עלה" goes away by itself first)
      await page.waitForFunction(() => !document.querySelector('.toast'), { timeout: 12000 }).catch(() => {})
      const mine = '.stories [data-story-by="b1"]'
      await press(page, mine)
      await page.waitForSelector('.story-view')
      let v = await view(page)
      const n = v.n
      const before = n - 2 // stories the demo's broker had before this check
      check(`${t}: one window, with a bar for every story of the broker${who === 'member' ? ' (2)' : ''}`, v.windows === 1 && v.seen && (who === 'member' ? n === 2 : n >= 2), v)
      for (let i = 0; i < before; i++) {
        await press(page, '.story-tap-next')
        await wait(120)
      }
      check(`${t}: the older story comes first`, await until(page, ONE), await view(page))
      await wait(450)
      v = await view(page)
      const states = (now) => Array.from({ length: n }, (_, i) => (i < now ? 'full' : i === now ? 'now' : 'empty')).join(' ')
      check(`${t}: its bar is the one that fills`, v.state === states(before) && v.fill[before] > 0 && v.fill[before] < 1 && v.fill[n - 1] === 0, v)
      check(`${t}: the empty bars and the line of the time are light on the dark picture`, v.light.every(Boolean), v.light)
      await wait(300)
      check(`${t}: ... and it goes on filling`, (await view(page)).fill[before] > v.fill[before], v.fill)
      check(`${t}: the window is whole on the screen, its picture loaded, nothing scrolls sideways`, v.ready && v.box[0] >= 0 && v.box[1] <= vp.width && (await wide(page)) <= 1, v.box)
      await page.screenshot({ path: `${out}/${who}-${dev}-${mode}-2-one.png` })
      await page.$eval('.story-view', (el) => (el.dataset.same = 'yes'))
      const same = () => page.evaluate(() => document.querySelector('.story-view')?.dataset.same === 'yes')

      // forward: a real tap on the left half, as in every story of a Hebrew app
      const mid = { x: v.box[0] + v.box[2] * 0.2, y: v.box[3] * 0.45 }
      await page.mouse.click(mid.x, mid.y)
      const went = await until(page, TWO)
      await wait(350)
      const w = await view(page)
      check(`${t}: a tap forward shows the second story of the same broker, in the same window`, went && (await same()) && w.who === v.who && w.img !== v.img, w)
      check(`${t}: the bars before it are full and the last one fills`, w.state === states(n - 1) && w.fill.slice(0, -1).every((f) => f === 1) && w.fill[n - 1] < 1, w)
      await page.screenshot({ path: `${out}/${who}-${dev}-${mode}-3-two.png` })

      // back: a tap on the right half, then the keys
      await page.mouse.click(v.box[0] + v.box[2] * 0.8, mid.y)
      const back = await until(page, ONE)
      check(`${t}: a tap back returns to the first story, in the same window`, back && (await same()) && (await view(page)).state === states(before), await view(page))
      await page.keyboard.press('ArrowLeft')
      const k1 = await until(page, TWO)
      await page.keyboard.press('ArrowRight')
      check(`${t}: the arrow keys go forward and back too`, k1 && (await until(page, ONE)))
      if (dev === 'desktop') {
        await page.click('.story-next')
        const b1 = await until(page, TWO)
        await page.click('.story-prev')
        check(`${t}: the round buttons beside the window too`, b1 && (await until(page, ONE)))
      }
      // by itself: five seconds and the next one comes (once for each size is enough)
      if (mode === 'day') {
        const at = Date.now()
        const alone = await page.waitForFunction((w) => document.querySelector('.story-view footer h3')?.textContent.trim() === w, { timeout: 8000 }, TWO).then(() => Date.now() - at, () => 0)
        check(`${t}: with no tap, the second story comes by itself when the bar is full`, alone > 3500 && alone < 7000 && (await same()), alone)
      } else {
        await page.keyboard.press('ArrowLeft')
        await until(page, TWO)
      }

      // only after the last one: the next broker
      await page.keyboard.press('ArrowLeft')
      await page.waitForFunction((w) => document.querySelector('.story-view header strong')?.textContent.trim() !== w, { timeout: 2500 }, v.who).catch(() => {})
      const other = await view(page)
      check(`${t}: after the broker's last story, the next broker, from the first bar`, !!other && other.who !== v.who && other.state.startsWith('now') && !(await same()), other)
      await page.keyboard.press('ArrowRight')
      check(`${t}: and back from there returns to the broker's last story`, await until(page, TWO), await view(page))

      // ---- the last broker of the row: after the last story the window closes
      await page.keyboard.press('Escape')
      await page.waitForSelector('.story-view', { hidden: true })
      await page.$$eval('.stories [data-story-by]', (all) => all[all.length - 1].click())
      await page.waitForSelector('.story-view')
      const last = (await view(page)).n
      let early = false
      for (let i = 0; i < last; i++) {
        if (!(await page.$('.story-view'))) early = true
        await page.keyboard.press('ArrowLeft')
        await wait(150)
      }
      check(`${t}: after the last story of the last broker the window closes`, !early && (await page.waitForSelector('.story-view', { hidden: true, timeout: 2500 }).then(() => true, () => false)), last)

      // ---- kept after the page is loaded again
      await page.reload({ waitUntil: 'load' })
      await page.waitForSelector(mine, { timeout: 30000 })
      const again = await row(page)
      check(`${t}: after the page is loaded again, still one tile of the broker`, again.by.filter((b) => b === 'b1').length === 1, again)
      check(`${t}: no errors in the console`, errors.length === 0, errors.slice(0, 2))
      await close()
    }

console.log(`\n${passed} passed, ${failed} failed\n${failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED'}`)
await closeSafely(browser).catch(() => {})
process.exit(failed ? 1 : 0)
