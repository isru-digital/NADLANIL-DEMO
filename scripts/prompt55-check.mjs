// פרומפט 55: הסלוגן של הקהילה, "בוואטסאפ ההודעה שלך נעלמת. אצלנו היא ממשיכה לעבוד בשבילך."
// הבדיקה מוודאת שהמשפט המדויק מופיע בשני המקומות, בטלפון (390) ובמחשב (1440), ביום ובלילה, קטן ועדין ובלי פס ובלי רקע:
// בעמוד הקהילה מתחת ל"מבית NadlanUP" ומעל התגיות, ובהרשמה בתוך הכרטיס מתחת לכותרת, בגודל 14.
// חלק ראשון אפור, חלק שני ירוק ביום וזהב בלילה, קריא, עד 2 שורות בטלפון, והכפתור הצף לא מכסה את "כניסה לחברים".
// הרצה: node scripts/prompt55-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-55'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const wait = (ms) => settle(() => browser, ms)
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail).slice(0, 500) + ']'}`)
}
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'
const QUIET = 'בוואטסאפ ההודעה שלך נעלמת.'
const STRONG = 'אצלנו היא ממשיכה לעבוד בשבילך.'
const LINE = `${QUIET} ${STRONG}`

/** a page as a visitor sees it; `calm` is a device that asks for less motion */
const open = async (vp, mode, path, calm = false, before = {}) => {
  const page = await browser.newPage()
  await page.setViewport(vp)
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: calm ? 'reduce' : 'no-preference' }])
  await page.evaluateOnNewDocument(
    (m, p, more) => {
      localStorage.setItem('nadlanup-preview-v1', p)
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 }))
      for (const [k, v] of Object.entries(more)) localStorage.setItem(k, v)
      window.__shift = 0
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (e.sources?.some((s) => s.node?.closest?.('[data-community-line]') || s.node?.querySelector?.('[data-community-line]'))) window.__shift += e.value
      }).observe({ type: 'layout-shift', buffered: true })
    },
    mode,
    PREVIEW,
    before,
  )
  await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
  return page
}

const read = (page) =>
  page.evaluate(() => {
    const all = [...document.querySelectorAll('[data-community-line]')]
    const el = all[0]
    if (!el) return { n: 0 }
    const part = (sel) => {
      const x = el.querySelector(sel)
      const s = getComputedStyle(x)
      const r = x.getBoundingClientRect()
      return { text: x.textContent, color: (s.color.match(/[\d.]+/g) ?? []).map(Number).slice(0, 3), weight: +s.fontWeight, size: parseFloat(s.fontSize), lines: Math.round(r.height / parseFloat(s.lineHeight)), top: r.top, left: r.left, right: r.right }
    }
    const box = (sel) => {
      const r = document.querySelector(sel)?.getBoundingClientRect()
      return r && { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
    }
    const s = getComputedStyle(el)
    const quiet = part('span')
    const strong = part('em')
    const line = getComputedStyle(el, '::before')
    return {
      n: all.length,
      text: el.textContent.trim(),
      quiet,
      strong,
      lines: quiet.lines + strong.lines - (Math.abs(quiet.top - strong.top) < 2 ? 1 : 0),
      dir: s.direction,
      font: s.fontFamily,
      siteFont: getComputedStyle(document.querySelector('h1')).fontFamily,
      opacity: +s.opacity,
      anim: s.animationName,
      bare: s.backgroundImage === 'none' && /, 0\)$|transparent/.test(s.backgroundColor) && parseFloat(s.borderTopWidth) === 0 && s.boxShadow === 'none',
      sign: { w: parseFloat(line.width), h: parseFloat(line.height), color: line.backgroundColor },
      me: box('[data-community-line]'),
      from: box('.kh-from'),
      tags: box('.kh-sub'),
      card: box('form.au-card'),
      title: box('form.au-card h1'),
      lead: box('form.au-card .au-lead'),
      enter: box('.kh-cta .khv-ghost'),
      enterSeen: (() => {
        const a = document.querySelector('.kh-cta .khv-ghost')
        if (!a) return null
        const r = a.getBoundingClientRect()
        // at nine points of the button, what is on top is the button itself
        return [0.1, 0.5, 0.9].every((x) => [0.15, 0.5, 0.85].every((y) => a.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y))))
      })(),
      wide: document.documentElement.scrollWidth - innerWidth,
      shift: window.__shift,
    }
  })

const lum = (c) => {
  const [r, g, b] = c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** the real ground under the words: photographed with the words hidden, and the worst pixel of it counts */
const worstContrast = async (page, colors) => {
  await page.addStyleTag({ content: '[data-community-line] * { visibility: hidden !important } [data-community-line]::before { visibility: hidden !important }' })
  const r = await page.evaluate(() => {
    const b = document.querySelector('[data-community-line]').getBoundingClientRect()
    return { x: b.x + scrollX, y: b.y + scrollY, width: b.width, height: b.height }
  })
  const shot = await page.screenshot({ clip: r, encoding: 'base64' })
  const grounds = await page.evaluate(async (b64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const x = c.getContext('2d')
    x.drawImage(img, 0, 0)
    const d = x.getImageData(0, 0, c.width, c.height).data
    const seen = new Set()
    for (let i = 0; i < d.length; i += 4) seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`)
    return [...seen].map((s) => s.split(',').map(Number))
  }, shot)
  return colors.map((c) => +Math.min(...grounds.map((g) => (Math.max(lum(c), lum(g)) + 0.05) / (Math.min(lum(c), lum(g)) + 0.05))).toFixed(2))
}
/** gold: red over green over blue, and clearly apart. green: green leads */
const isGold = ([r, g, b]) => r > g && g > b && r - b > 90
const isGreen = ([r, g, b]) => g > r + 40 && g > b + 15
const isGrey = (c) => Math.max(...c) - Math.min(...c) <= 35

const SCREENS = { phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, desktop: { width: 1440, height: 900 } }
const PLACES = { community: '/kehila', signup: '/kehila/join' }
for (const [d, vp] of Object.entries(SCREENS))
  for (const mode of ['day', 'night']) {
    for (const [place, path] of Object.entries(PLACES)) {
      const t = `${d}, ${mode}, ${place}`
      const page = await open(vp, mode, path)
      await page.waitForSelector('[data-community-line]', { timeout: 30000 }).catch(() => {})
      await wait(1800)
      const g = await read(page)
      check(`${t}: the sentence is there once, word for word`, g.n === 1 && g.text === LINE, g.text ?? g.n)
      if (!g.n) continue
      check(`${t}: its two parts are the quiet one and the one in colour`, g.quiet.text === QUIET && g.strong.text === STRONG, [g.quiet.text, g.strong.text])
      if (place === 'community') {
        check(`${t}: it stands under "מבית NadlanUP" and above the tags`, g.from.bottom <= g.me.top && g.me.bottom <= g.tags.top, [g.from, g.me, g.tags])
        check(`${t}: small: 15 to 16 on a phone, a little more on a computer`, d === 'phone' ? g.strong.size >= 15 && g.strong.size <= 16 : g.strong.size > 16 && g.strong.size <= 20, g.strong.size)
        check(`${t}: the floating day and night button does not cover "כניסה לחברים"`, g.enterSeen === true, g.enter)
      } else {
        check(`${t}: it is inside the card, right under its title and above the rest`, g.me.top >= g.title.bottom && g.me.bottom <= g.lead.top && g.me.left >= g.card.left && g.me.right <= g.card.right, [g.card, g.title, g.me, g.lead])
        check(`${t}: its size is 14`, g.quiet.size === 14 && g.strong.size === 14, [g.quiet.size, g.strong.size])
      }
      check(`${t}: regular weight, and medium for the second part, in the site's own font`, g.quiet.weight === 400 && g.strong.weight === 500 && g.font === g.siteFont, [g.quiet.weight, g.strong.weight, g.font, g.siteFont])
      check(`${t}: the first part is a calm grey, the second is ${mode === 'day' ? 'green' : 'gold'}`, isGrey(g.quiet.color) && (mode === 'day' ? isGreen : isGold)(g.strong.color), [g.quiet.color, g.strong.color])
      check(`${t}: no band, no ground and no frame, only a short thin gold line`, g.bare && g.sign.w <= 60 && g.sign.h <= 2 && isGold(g.sign.color.match(/\d+/g).map(Number)), [g.bare, g.sign])
      check(`${t}: two lines at most`, g.lines <= 2, g.lines)
      check(`${t}: right to left, whole inside the screen, and nothing scrolls sideways`, g.dir === 'rtl' && g.wide <= 0 && [g.quiet, g.strong].every((x) => x.left >= 0 && x.right <= vp.width), g)
      check(`${t}: after the entrance it is fully shown, and the page did not jump`, g.opacity === 1 && g.shift < 0.02, [g.opacity, g.shift])
      await page.screenshot({ path: `${out}/${d}-${mode}-${place}.png` })
      const c = await worstContrast(page, [g.quiet.color, g.strong.color])
      check(`${t}: both parts read well on what is really behind them (4.5:1 or more)`, c.every((x) => x >= 4.5), c)
      await closeSafely(page).catch(() => {})
    }
  }

// ---- less motion
for (const [place, path] of Object.entries(PLACES)) {
  const page = await open(SCREENS.phone, 'day', path, true)
  await page.waitForSelector('[data-community-line]')
  const g = await read(page)
  check(`less motion, ${place}: the sentence is simply there, with no animation`, g.anim === 'none' && g.opacity === 1, [g.anim, g.opacity])
  await closeSafely(page).catch(() => {})
}

// ---- the code
const files = ['src/community/CommunityLine.tsx', 'src/styles/community-line.css'].map((f) => readFileSync(f, 'utf8'))
const words = readFileSync('src/config/community.ts', 'utf8')
check('code: the sentence is written in one place only', words.includes(QUIET) && words.includes(STRONG) && files.every((f) => !f.includes('בוואטסאפ')))
check('code: no long dashes in the new files', files.every((f) => ![8211, 8212].some((c) => f.includes(String.fromCharCode(c)))))

console.log(`\n${passed} passed, ${failed} failed\n${failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED'}`)
await closeSafely(browser).catch(() => {})
process.exit(failed ? 1 : 0)
