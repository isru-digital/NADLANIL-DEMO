// פרומפט 66: לוגו הקהילה החדש במצב לילה (הבית השמאלי, היד והחץ מלאים בלבן).
// הבדיקה פותחת את הדמו המקומי בלבד, ולא שולחת שום דבר לשרת.
// מה נבדק כאן:
//  1. שלושת קובצי הלילה קיימים, הרקע שלהם שקוף בפינות, אין הילה ירוקה כהה בקצוות, והבית, היד והחץ באמת מלאים בלבן.
//  2. במצב לילה, בטלפון 390 ובמחשב: הלוגו נטען ומוצג בכותרת, בכניסה, בהרשמה ובדף הקהילה, עם ה-alt הנכון,
//     בלי רקע מרובע, בלי לכסות כפתורים ובלי גלילה הצידה. בכותרת בטלפון הוא באמצע הגובה.
//     בדף הקונה הרקע כהה בלילה, וכל הטקסטים קריאים (ניגודיות 4.5 ומעלה). דף בעל הנכס תמיד בהיר, ולכן מציג תמיד את לוגו היום.
//  3. קובצי היום, הלוגו של NadlanUP וה-favicon לא השתנו, וביום עדיין מוצג לוגו היום.
// הרצה: node scripts/prompt66-check.mjs [outDir]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const BASE = 'c2e9a8b' // the last commit before this prompt
const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_visual/prompt66-check'
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: (await import('./chrome-path.mjs')).CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'], protocolTimeout: 240000 })
process.on('unhandledRejection', async (e) => {
  console.error('CRASH', e)
  await browser.close().catch(() => {})
  process.exit(2)
})
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : '  [' + JSON.stringify(detail) + ']'}`
  results.push(line)
  if (!ok) console.error(line)
}
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'
const ALT = 'מתווכים לעסקאות מבית NadlanUP'

// ================================================================ 1. the files themselves
const px = await browser.newPage()
// places inside the mark, as a share of the mark's own box (the whole logo is cut to the same box in all three files)
const read = (file) =>
  px.evaluate(async (src) => {
    const i = new Image()
    i.src = src
    await i.decode()
    const c = document.createElement('canvas')
    c.width = i.naturalWidth
    c.height = i.naturalHeight
    const g = c.getContext('2d', { willReadFrequently: true })
    g.drawImage(i, 0, 0)
    const { data: d } = g.getImageData(0, 0, c.width, c.height)
    const at = (x, y) => [...d.slice((y * c.width + x) * 4, (y * c.width + x) * 4 + 4)]
    let clear = 0, dark = 0, white = 0, minX = c.width, maxX = 0, minY = c.height, maxY = 0
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++) {
        const k = (y * c.width + x) * 4
        const a = d[k + 3]
        if (a === 0) clear++
        // a half clear pixel of the old dark green would be the halo
        if (a > 60 && Math.max(d[k], d[k + 1], d[k + 2]) < 110) dark++
        if (a > 250 && Math.min(d[k], d[k + 1], d[k + 2]) > 235) white++
        if (a > 128) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y) }
      }
    const unit = (maxX - minX) / 957 // 957: the width of the logo in the cut files
    const spot = (x, y) => at(Math.round(minX + x * unit), Math.round(minY + y * unit))
    return {
      w: c.width, h: c.height, box: [minX, minY, maxX, maxY],
      corners: [at(0, 0), at(c.width - 1, 0), at(0, c.height - 1), at(c.width - 1, c.height - 1)].map((p) => p[3]),
      clear: clear / (c.width * c.height), dark, white: white / (c.width * c.height),
      house: spot(336, 150), hand: spot(400, 170), arrow: spot(772, 85), rightHouse: spot(662, 140),
    }
  }, `data:image/png;base64,${readFileSync(file).toString('base64')}`)
const isWhite = (p) => p[3] === 255 && Math.min(p[0], p[1], p[2]) > 235
for (const [name, w] of [['mitavchim-logo-night', 3135], ['mitavchim-night-trim', 960], ['mitavchim-night-header', 960]]) {
  const file = `public/brand/${name}.png`
  check(`file ${name}: it is there`, existsSync(file))
  const f = await read(file)
  check(`file ${name}: ${w} px wide, and all four corners are fully clear`, f.w === w && f.corners.every((a) => a === 0), f)
  check(`file ${name}: the background is gone (over half of the picture is clear) and no dark green is left at the edges`, f.clear > 0.5 && f.dark === 0, f)
  check(`file ${name}: the left house, the hand and the arrow are filled with white, and the right house is light green`, isWhite(f.house) && isWhite(f.hand) && isWhite(f.arrow) && f.rightHouse[3] === 255 && f.rightHouse[1] > f.rightHouse[0] + 30 && f.rightHouse[1] > 130, f)
}
const trim = await read('public/brand/mitavchim-night-trim.png')
const header = await read('public/brand/mitavchim-night-header.png')
check('the cut files are tight, and the same size as the day files (479 and 440), so nothing moves between day and night', trim.h === 479 && header.h === 440 && trim.box[0] <= 4 && trim.box[2] >= 955 && trim.box[1] <= 6 && trim.box[3] >= 472 && header.box[3] >= 430, [trim.box, header.box])
await px.close()

// ================================================================ 2. on the screens
const PLACES = [
  ['header', '/app/community', 'header'],
  ['sign-in', '/kehila/login', 'trim'],
  ['sign-up', '/kehila/join', 'trim'],
  ['community-page', '/kehila', 'trim'],
  ['buyer-page', '/n/p?t=%D7%93%D7%99%D7%A8%D7%AA%204%20%D7%97%D7%93%D7%A8%D7%99%D7%9D&c=%D7%97%D7%99%D7%A4%D7%94&p=2000000&r=4&n=%D7%9E%D7%90%D7%99%D7%94', 'header'],
  ['owner-page', '/o/p', 'header'],
]
for (const [d, w, h, asked] of [
  ['phone', 390, 844, 'night'],
  ['desktop', 1280, 900, 'night'],
  ['phone', 390, 844, 'day'],
]) {
  const phone = w < 500
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewport({ width: w, height: h, isMobile: phone, hasTouch: phone, deviceScaleFactor: 2 })
  await page.goto(green + '/', { waitUntil: 'load' })
  await page.evaluate(
    (md, pv) => {
      localStorage.clear()
      localStorage.setItem('nadlanup-member-v1', 'community')
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-preview-v1', pv)
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: md, until: 4e12 }))
    },
    asked,
    PREVIEW,
  )
  for (const [name, path, kind] of PLACES) {
    // the pages of a broker's client (the owner's page) are always light: alwaysDay in config/dayNight.ts
    const mode = name === 'owner-page' ? 'day' : asked
    const t = `${d} ${asked}, ${name}`
    await page.goto(green + path, { waitUntil: 'networkidle0' })
    await wait(600)
    const l = await page.evaluate(async () => {
      const e = [...document.querySelectorAll('[data-community-logo]')].find((x) => x.getBoundingClientRect().width > 0)
      const img = e?.querySelector('img')
      if (!img) return null
      await img.decode().catch(() => null)
      const r = img.getBoundingClientRect()
      const none = (x) => { const s = getComputedStyle(x); return s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.backgroundImage === 'none' && s.boxShadow === 'none' && s.borderTopWidth === '0px' }
      const own = e.closest('a')
      const hit = [...document.querySelectorAll('button, a')].filter((b) => b !== own && !b.contains(e)).map((b) => [b, b.getBoundingClientRect()]).filter(([b, q]) => q.width > 0 && getComputedStyle(b).visibility !== 'hidden' && q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1)
      return { file: img.currentSrc.split('/').pop(), natural: img.naturalWidth, alt: img.alt, w: Math.round(r.width), h: Math.round(r.height), left: r.left, right: r.right, top: r.top, ratio: r.width / r.height, want: img.naturalWidth / img.naturalHeight, plain: none(img) && none(e), hit: hit.map(([b]) => b.textContent.trim().slice(0, 30)), over: document.documentElement.scrollWidth - document.documentElement.clientWidth }
    })
    check(`${t}: the ${mode} logo is loaded and shown`, l?.file === `mitavchim-${mode}-${kind}.png` && l.natural === 960, l)
    check(`${t}: the words for a screen reader are right`, l?.alt === ALT, l?.alt)
    check(`${t}: at least 44px high, in its own shape, whole inside the screen`, !!l && l.h >= 44 && Math.abs(l.ratio - l.want) < 0.05 && l.left >= 0 && l.right <= w && l.top >= 0, l)
    check(`${t}: no square behind it, and it lies over no button`, !!l && l.plain && l.hit.length === 0, l)
    check(`${t}: no sideways scroll`, !!l && l.over <= 0, l?.over)
    if (name === 'header' && phone) {
      const gap = await page.evaluate(() => { const b = document.querySelector('.topbar').getBoundingClientRect(); const i = document.querySelector('.topbar [data-community-logo] img').getBoundingClientRect(); return [i.top - b.top, b.bottom - i.bottom] })
      check(`${t}: the logo is in the middle of the bar, not stuck to its top`, Math.abs(gap[0] - gap[1]) <= 2 && gap[0] >= 2, gap)
    }
    if (/^(buyer|owner)-page$/.test(name)) {
      const low = await page.evaluate(() => {
        const rgb = (s) => (s.match(/[\d.]+/g) ?? []).map(Number)
        const lum = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
        const own = document.querySelector('.own')
        // the page by day is a soft gradient: its darkest tone is taken
        const behind = (e) => { const stack = []; for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); const a = c.length > 3 ? c[3] : 1; if (a > 0) stack.push([c, a]); if (a === 1) break; if (x === own) { stack.push([[230, 246, 238], 1]); break } } return stack.reduceRight((p, [c, a]) => p.map((v, i) => v * (1 - a) + c[i] * a), [0, 0, 0]) }
        const bad = []
        for (const e of own.querySelectorAll('.own-main *')) {
          if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !e.getBoundingClientRect().width || e.closest('.avatar, [class*="avatar"]')) continue
          const a = lum(rgb(getComputedStyle(e).color).slice(0, 3)), b = lum(behind(e)), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
          if (k < 4.5) bad.push([e.textContent.trim().slice(0, 30), +k.toFixed(2)])
        }
        return { bad, page: lum(behind(own)) }
      })
      check(`${t}: the page is ${mode === 'night' ? 'dark' : 'light'}, like the logo on it`, mode === 'night' ? low.page < 0.05 : low.page > 0.7, low.page)
      if (mode === 'night') check(`${t}: every word on it is readable (4.5 or more)`, low.bad.length === 0, low.bad)
    }
    await page.screenshot({ path: `${out}/${d}-${asked}-${name}.png` })
  }
  check(`${d} ${asked}: no errors on the pages`, errors.length === 0, errors.slice(0, 3))
  await ctx.close()
}
await browser.close().catch(() => {})

// ================================================================ 3. what must not change
const run = (c) => execSync(c, { encoding: 'utf8' })
const changed = run(`git diff --name-only ${BASE}`).split('\n').concat(run('git ls-files --others --exclude-standard').split('\n')).filter(Boolean)
check('code: the three day files did not change', !changed.some((f) => /mitavchim-(logo-day|day-trim|day-header)\.png$/.test(f)), changed)
check("code: the NadlanUP logo and the favicon did not change", !changed.some((f) => /^public\/brand\/nadlanup|^public\/(logo|favicon|apple-touch-icon|og)|^public\/manifest/.test(f)), changed)
check('code: the server, yad2.ts and the yad2-import check were not touched', !changed.some((f) => /^server\/|yad2/.test(f)), changed)
check('code: no file was deleted', run(`git diff --name-only --diff-filter=D ${BASE}`).trim() === '')

console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
