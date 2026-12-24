// פרומפט 95: התגית השלישית שליד הסרטון בראש דף הבית של "מתווכים לעסקאות" (/kehila).
// מה נבדק כאן, ביום ובלילה, בטלפון 390, במחשב 1440 וברוחבי הביניים 981, 1199 ו-1200 (1200 הוא הרוחב הקטן ביותר שבו התגיות צפות לצד הסרטון):
//  1. ברשימת התגיות (ul.khv-film-tags) אין יותר "סרטון של", והתגית השלישית היא בדיוק "שיתוף נכסים וקונים"
//     עם אייקון SVG אחד (מוסתר מקורא מסך) באותו גודל ועובי קו כמו בשתי התגיות האחרות.
//  2. שתי התגיות האחרות נשארו: "רישיון תיווך בתוקף" ו"חינם למתווכים".
//  3. תגית האורך 0:44 בתוך מסגרת הסרטון עדיין שם, והקבוע שלה נשאר בקוד.
//     התגיות צפות לצד הסרטון מ-1200 ומעלה. מתחת לזה (981 ו-1199 נבדקים) הן בשורות מתחת לסרטון, כמו בטלפון.
//  4. התגית בשורה אחת, לא עולה על הטקסט שמימין, לא על הסרטון ולא על תגית אחרת, לא יוצאת מהמסך, ואין גלילה אופקית.
// שום בקשה לא יוצאת לשרת החי. הרצה: node --no-warnings scripts/prompt95-check.mjs [תיקיית צילומים]
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, guard } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-95'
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
const VIEWS = [
  ['phone', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ['w981', { width: 981, height: 900 }],
  ['w1199', { width: 1199, height: 900 }],
  ['w1200', { width: 1200, height: 900 }],
  ['desk', { width: 1440, height: 900 }],
]
const NEW = 'שיתוף נכסים וקונים'

check('the length of the film is still a constant in config/communityVideo.ts', /export const INVITE_VIDEO_LENGTH = /.test(readFileSync('src/config/communityVideo.ts', 'utf8')))
check('the frame of the film still shows it', /data-length/.test(readFileSync('src/components/CommunityInviteVideo.tsx', 'utf8')))
check('the demo post with "סרטון של דקה" is still in data/demo.ts', /סרטון של דקה/.test(readFileSync('src/data/demo.ts', 'utf8')))

browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
for (const [dev, vp] of VIEWS)
  for (const mode of ['day', 'night']) {
    const t = `${dev} ${mode}`
    const ctx = await browser.createBrowserContext()
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
    await page.setViewport(vp)
    await page.evaluateOnNewDocument((m) => localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 })), mode)
    await page.goto(green + '/kehila', { waitUntil: 'load', timeout: 90000 })
    await page.waitForSelector('.khv-film-tags li.is-3', { timeout: 30000 })
    await page.waitForFunction(() => [...document.querySelectorAll('[data-invite-video] [data-poster]')].every((i) => i.complete && i.naturalWidth), { timeout: 30000 }).catch(() => {})
    await sleep(1600) // the entrance of the hero
    const s = await page.evaluate(() => {
      const box = (e) => {
        const r = e.getBoundingClientRect()
        return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }
      }
      const ul = document.querySelector('.khv-film-tags')
      const tags = [...ul.querySelectorAll('li')].map((li) => {
        const svgs = [...li.querySelectorAll('svg')]
        const g = svgs[0]
        const cs = getComputedStyle(li)
        return {
          cls: li.className,
          text: li.innerText.replace(/\s+/g, ' ').trim(),
          box: box(li),
          svgs: svgs.length,
          shapes: g ? g.querySelectorAll('path, circle, rect, line, polyline').length : 0,
          hidden: g?.getAttribute('aria-hidden'),
          icon: g ? [Math.round(g.getBoundingClientRect().width), Math.round(g.getBoundingClientRect().height), g.getAttribute('stroke-width')] : null,
          lines: Math.round(li.getBoundingClientRect().height / parseFloat(cs.minHeight)),
          spill: li.scrollWidth - li.clientWidth,
          dir: cs.direction,
          bdi: li.querySelectorAll('bdi').length,
        }
      })
      const civ = document.querySelector('[data-invite-video]')
      const screen = civ.querySelector('[data-poster]') ?? civ
      const len = civ.querySelector('[data-length]')
      return {
        tags,
        ulText: ul.innerText.replace(/\s+/g, ' ').trim(),
        copy: box(document.querySelector('.khv-copy')),
        words: [...document.querySelectorAll('.khv-copy h1, .khv-copy p, .khv-copy li, .khv-copy a, .khv-copy .kh-from')].map(box),
        screen: box(screen),
        length: len ? { text: len.textContent.trim(), dir: len.getAttribute('dir') } : null,
        vw: innerWidth,
        sideways: document.documentElement.scrollWidth - innerWidth,
        pageText: document.body.innerText,
      }
    })
    const hit = (a, b) => a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1
    const [one, two, three] = s.tags
    check(`${t}: no "סרטון של" in the tags beside the film`, !/סרטון של/.test(s.ulText), s.ulText)
    check(`${t}: three tags, the third is li.is-3 and says exactly "${NEW}"`, s.tags.length === 3 && three?.cls === 'is-3' && three.text === NEW && three.bdi === 0, s.tags.map((g) => [g.cls, g.text]))
    check(`${t}: its icon is one SVG with a drawing in it, hidden from screen readers`, three?.svgs === 1 && three.shapes > 0 && three.hidden === 'true', three)
    check(`${t}: the icon has the size and the line weight of the other two`, !!three?.icon && JSON.stringify(three.icon) === JSON.stringify(one.icon) && JSON.stringify(three.icon) === JSON.stringify(two.icon), s.tags.map((g) => g.icon))
    check(`${t}: the other two tags are as they were`, one?.cls === 'is-1' && one.text === 'רישיון תיווך בתוקף' && two?.cls === 'is-2' && two.text === 'חינם למתווכים', [one?.text, two?.text])
    check(`${t}: the frame of the film still shows 0:44 in dir="ltr"`, s.length?.text === '0:44' && s.length.dir === 'ltr', s.length)
    check(`${t}: the new tag is on one line, right to left, and its words do not spill out of it`, three.lines === 1 && three.spill <= 0 && three.dir === 'rtl' && three.box.h >= 36 && three.box.h <= 40, three)
    check(`${t}: every tag is whole on the screen`, s.tags.every((g) => g.box.l >= 0 && g.box.r <= s.vw && g.box.w > 0), s.tags.map((g) => [g.box.l, g.box.r, s.vw]))
    check(`${t}: no tag is over the film`, s.tags.every((g) => !hit(g.box, s.screen)), [s.tags.map((g) => g.box), s.screen])
    check(`${t}: no tag touches another tag`, !hit(one.box, two.box) && !hit(one.box, three.box) && !hit(two.box, three.box), s.tags.map((g) => g.box))
    check(`${t}: no tag is over the words of the hero`, s.tags.every((g) => s.words.every((w) => !hit(g.box, w))), s.tags.map((g) => g.box))
    const floats = vp.width >= 1200
    if (floats) {
      check(`${t}: the tags float beside the film: the first and the new one between the film and the words, the second on its far side`, three.box.l >= s.screen.r && one.box.l >= s.screen.r && two.box.r <= s.screen.l, [s.tags.map((g) => [g.box.l, g.box.r]), s.screen.l, s.screen.r, s.copy.l])
      const gap = (g) => Math.min(...s.words.filter((w) => w.t < g.box.b + 10 && w.b > g.box.t - 10).map((w) => w.l), s.vw) - g.box.r
      check(`${t}: 16 or more between each of the two and the words beside it, and the second keeps 16 from the edge of the screen`, gap(one) >= 16 && gap(three) >= 16 && two.box.l >= 16, [gap(one), gap(three), two.box.l])
    } else {
      check(`${t}: the tags sit in rows under the film, inside its column`, s.tags.every((g) => g.box.t >= s.screen.b), [s.tags.map((g) => g.box.t), s.screen.b])
    }
    check(`${t}: nothing scrolls sideways`, s.sideways <= 1, s.sideways)
    check(`${t}: no page errors`, errors.length === 0, errors)
    if (dev !== 'phone' || mode === 'day') {
      await page.screenshot({ path: `${out}/${dev}-${mode}.png` })
      const f = s.screen
      const x = Math.max(0, Math.min(...s.tags.map((g) => g.box.l), f.l) - 24)
      const y = Math.max(0, f.t - 24)
      const r = Math.min(s.vw, Math.max(...s.tags.map((g) => g.box.r), f.r) + 24)
      const b = Math.max(...s.tags.map((g) => g.box.b), f.b) + 24
      await page.screenshot({ path: `${out}/${dev}-${mode}-film.png`, clip: { x, y, width: r - x, height: Math.min(b - y, 2000) } }).catch(() => {})
    }
    await ctx.close()
  }
await browser.close()
console.log(`\n${passed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
