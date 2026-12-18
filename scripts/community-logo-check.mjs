// הלוגו החדש של הקהילה "מתווכים לעסקאות".
// הבדיקה פותחת את הדמו המקומי בלבד, ולא שולחת שום דבר לשרת.
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב ביום ובלילה):
//  1. בכל מקום שבו מופיע הלוגו של הקהילה מוצג הקובץ החדש: ביום הקובץ לרקע בהיר, בלילה הקובץ לרקע כהה.
//     בכותרות הקטנות מוצג עותק בלי שורת ההקדשה, ובמסכי הכניסה, ההרשמה ובכרטיס הגדול הלוגו המלא.
//     המקומות: הכותרת בתוך האפליקציה (חבר קהילה), תפריט הצד במחשב, דף הקהילה (למעלה ולמטה),
//     מסך הכניסה, מסך ההרשמה, מדריך ההתקנה, והכרטיס של הקהילה בדף הבית של המשרד.
//  2. הלוגו נטען, שלם בתוך המסך, לא מכסה כפתורים בכותרת, והקישור שלו מוביל לדף הקהילה.
//  3. הלוגו של NadlanUP (המשרד) לא השתנה: חבר משרד רואה אותו בכותרת, והקבצים שלו לא נגעו בהם.
//  4. אין גלילה הצידה ברוחב 390.
//  5. הקוד: הקבצים המקוריים של הלוגו נשמרו, ה-favicon, השרת ו-yad2 לא שונו.
// הרצה: node scripts/community-logo-check.mjs [outDir]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { execSync } from 'node:child_process'

const BASE_COMMIT = '43da73e'
const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_visual/community-logo-check'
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
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ']'}`
  results.push(line)
  if (!ok) console.error(line)
}
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'

/** every screen with the community's logo: its address, the pictures it shows (whole, or the header one without the dedication) and the lowest height allowed */
const PLACES = [
  ['the top of the app (a community member)', '/app/community', ['header'], 40],
  ['the community page', '/kehila', ['trim', 'header'], 48],
  ['the sign in screen', '/kehila/login', ['trim'], 48],
  ['the sign up screen', '/kehila/join', ['trim'], 48],
  ['the install guide', '/install', ['header'], 48],
  ['the community card on the office home page', '/', ['trim'], 90],
]

/** every community logo that is shown on the page, with what the checks need to know about it */
const logos = () =>
  Promise.all([...document.querySelectorAll('[data-community-logo] img')].map((i) => i.decode().catch(() => null))).then(() =>
    [...document.querySelectorAll('[data-community-logo]')]
      .map((e) => {
        const img = e.querySelector('img')
        const r = img.getBoundingClientRect()
        const a = e.closest('a')
        return {
          mode: e.dataset.communityLogo,
          file: img.currentSrc.split('/').pop(),
          natural: img.naturalWidth,
          alt: img.alt,
          w: Math.round(r.width),
          h: Math.round(r.height),
          left: Math.round(r.left),
          right: Math.round(r.right),
          top: Math.round(r.top + scrollY),
          ratio: r.height ? +(r.width / r.height).toFixed(2) : 0,
          to: a ? a.pathname.replace(/^.*\/green/, '') : null,
          oldMark: !!e.querySelector('.cb-mark, .cb-words'),
        }
      })
      .filter((l) => l.w > 0 && l.h > 0),
  )
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const [d, w, h, mode] of [
  ['phone day', 390, 844, 'day'],
  ['phone night', 390, 844, 'night'],
  ['desktop day', 1280, 900, 'day'],
  ['desktop night', 1280, 900, 'night'],
]) {
  const phone = w < 500
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  const missing = []
  page.on('response', (r) => r.status() >= 400 && /mitavchim|nadlanup/.test(r.url()) && missing.push(r.url()))
  await page.setViewport({ width: w, height: h, isMobile: phone, hasTouch: phone })
  await page.goto(green + '/', { waitUntil: 'load' })
  const setUp = (member) =>
    page.evaluate(
      (m, md, pv) => {
        localStorage.clear()
        localStorage.setItem('nadlanup-member-v1', m)
        localStorage.setItem('nadlanup-demo-v1', '1')
        localStorage.setItem('nadlanup-preview-v1', pv)
        localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: md, until: 4e12 }))
      },
      member,
      mode,
      PREVIEW,
    )
  const go = async (p) => {
    await page.goto(green + p, { waitUntil: 'networkidle0' })
    await wait(600)
  }

  // ------------------------------------------------------------- 1. the new logo, in every place, by day and by night
  await setUp('community')
  for (const [name, path, kinds, minH] of PLACES) {
    const n = kinds.length
    const shape = { trim: 960 / 479, header: 960 / 440 }
    await go(path)
    const l = await page.evaluate(logos)
    const t = `${d}, ${name}`
    check(`${t}: the community's logo is there (${n})`, l.length === n, l)
    check(`${t}: it is the new picture for the ${mode}, loaded, never the old handshake icon`, l.length === n && l.every((x, i) => x.file === `mitavchim-${mode}-${kinds[i]}.png` && x.mode === mode && x.natural === 960 && !x.oldMark), l)
    check(`${t}: its shape is kept (not squeezed) and it is big enough to read`, l.length === n && l.every((x, i) => Math.abs(x.ratio - shape[kinds[i]]) < 0.06 && x.h >= minH), l)
    check(`${t}: it is whole inside the screen`, l.length > 0 && l.every((x) => x.left >= 0 && x.right <= w && x.top >= 0), l)
    check(`${t}: its picture says the community's name for a screen reader`, l.length > 0 && l.every((x) => x.alt === 'מתווכים לעסקאות מבית NadlanUP'), l.map((x) => x.alt))
    check(`${t}: no sideways scroll`, (await sideways(page)) <= 0)
    if (path !== '/') check(`${t}: a tap on the logo at the top leads to the community page`, l[0]?.to === '/kehila', l[0]?.to)
    if (path === '/') await page.evaluate(() => document.querySelector('[data-community-logo]')?.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await wait(250)
    await page.screenshot({ path: `${out}/${d.replace(' ', '-')}-${path === '/' ? 'office-home' : path.slice(1).replace(/\//g, '-')}.png` })
  }

  // ------------------------------------------------------------- 2. inside the app: the bar and its buttons
  await go('/app/community')
  const bar = await page.evaluate((isPhone) => {
    const logo = [...document.querySelectorAll('[data-community-logo] img')].map((i) => i.getBoundingClientRect()).find((r) => r.width > 0)
    const host = document.querySelector(isPhone ? '.topbar' : '.sidebar')
    const hr = host?.getBoundingClientRect()
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
    const others = [...(host?.querySelectorAll('button, a') ?? [])].filter((e) => !e.querySelector('[data-community-logo]')).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)
    return logo && hr ? { inside: logo.top >= hr.top - 0.5 && logo.bottom <= hr.bottom + 0.5 && logo.left >= hr.left && logo.right <= hr.right, covers: others.filter((r) => hit(logo, r)).length, buttons: others.length, logoW: Math.round(logo.width), barH: Math.round(hr.height) } : null
  }, phone)
  check(`${d}: inside the app the logo sits whole inside the ${phone ? 'top bar' : 'side menu'}`, bar?.inside === true, bar)
  check(`${d}: it does not cover or touch any button of the ${phone ? 'top bar' : 'side menu'}`, bar?.covers === 0 && bar.buttons > 0, bar)
  if (phone) {
    const tops = await page.$$eval('.topbar button, .topbar a', (l) => l.map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0).every((r) => r.left >= 0 && r.right <= innerWidth))
    check(`${d}: every button of the top bar is still inside the screen at 390`, tops)
    check(`${d}: the logo leaves most of the bar to the buttons (under a third of the width)`, bar?.logoW <= w / 3, bar?.logoW)
  }

  // ------------------------------------------------------------- 3. the office's own logo did not change
  await setUp('office')
  await go('/app/community')
  const office = await page.evaluate(() => ({
    community: [...document.querySelectorAll('[data-community-logo]')].filter((e) => e.getBoundingClientRect().width > 0).length,
    files: [...document.querySelectorAll('.topbar .logo img, .sidebar .logo img')].filter((i) => i.getBoundingClientRect().width > 0).map((i) => [i.currentSrc.split('/').pop(), i.alt, i.naturalWidth > 0]),
  }))
  const officeFile = mode === 'night' ? 'nadlanup-dark.png' : 'nadlanup-light.png'
  check(`${d}: an office member still sees the NadlanUP logo at the top of the app, not the community's`, office.community === 0 && office.files.length > 0 && office.files.every((f) => f[0] === officeFile && f[1] === 'NadlanUP' && f[2]), office)
  await go('/')
  const home = await page.evaluate(() => ((i) => (i ? [i.currentSrc.split('/').pop(), i.alt, i.naturalWidth > 0] : null))(document.querySelector('header .logo img, .hg-top .logo img, .logo img')))
  check(`${d}: the office home page still opens with the NadlanUP logo`, home?.[0] === officeFile && home[1] === 'NadlanUP' && home[2] === true, home)
  check(`${d}: no logo file is missing and no errors on the pages`, missing.length === 0 && errors.length === 0, [...missing, ...errors].slice(0, 3))
  await ctx.close()
}
await browser.close().catch(() => {})

// ----------------------------------------------------------------- the code
const read = (f) => readFileSync(f, 'utf8')
const brand = read('src/community/CommunityBrand.tsx')
const changed = execSync(`git diff --name-only ${BASE_COMMIT} --`, { encoding: 'utf8' }).split('\n').filter(Boolean)
const untracked = execSync('git ls-files --others --exclude-standard', { encoding: 'utf8' }).split('\n').filter(Boolean)
check('code: the three supplied files are in public/brand, whole (3135 px wide originals were not cut)', ['day', 'night', 'green'].every((n) => existsSync(`public/brand/mitavchim-logo-${n}.png`) && statSync(`public/brand/mitavchim-logo-${n}.png`).size > 400000))
check('code: the site uses cut copies (the whole logo, and the header one without the dedication), and all four are there', ['day', 'night'].every((n) => ['trim', 'header'].every((k) => existsSync(`public/brand/mitavchim-${n}-${k}.png`))) && /brand\/mitavchim-\$\{dark \? 'night' : 'day'\}/.test(brand))
check('code: the logo follows the day and night mode by itself', /useDayNight\(\)\.mode === 'night'/.test(brand))
check('code: the old handshake icon is no longer drawn as the logo', !/Handshake|cb-mark|cb-words/.test(brand))
check("code: the office's logo files, its component and the favicon were not touched (but for the undo button of the toast, prompt 54)", !changed.some((f) => /^public\/brand\/nadlanup|^public\/(logo|favicon|apple-touch-icon|og)|^public\/manifest|^index.*\.html$/.test(f)) && execSync('git diff --name-only 8a4f90f -- src/components/ui.tsx', { encoding: 'utf8' }).trim() === '', changed)
check('code: no file was deleted', execSync(`git diff --name-only --diff-filter=D ${BASE_COMMIT} --`, { encoding: 'utf8' }).trim() === '')
check('code: the server, D1, yad2.ts and its check were not touched', ![...changed, ...untracked].some((f) => /^server\/|yad2/.test(f)), changed)
check('code: no long dashes in what was written', !/[\u2013\u2014]/.test(brand + read('scripts/community-logo-check.mjs').split('no long dashes')[0]))

console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
