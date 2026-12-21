// פרומפט 73: בשורת הפעולות של פוסט בפיד הקהילה יש רק "אהבתי" ו"תגובה", בלי כפתור "שיתוף".
// הבדיקה פותחת את הפיד בטלפון (390) ובמחשב (1440), ביום ובלילה: שני הכפתורים שווים ברוחב וממלאים את הכרטיס, נקראים
// היטב, עובדים, אין חלון שיתוף של פוסט, הלשונית "נכסים" והכפתור "יש לי קונה" נשארו, בלי גלילה הצידה ובלי שגיאות בקונסול.
// הרצה: node scripts/prompt73-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-73'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const wait = (ms) => settle(() => browser, ms)
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail).slice(0, 700) + ']'}`)
}

// the code: the button, its window and its hook are gone, not only hidden
const card = readFileSync('src/components/CommunityCard.tsx', 'utf8')
const actions = readFileSync('src/green/GreenActions.tsx', 'utf8')
check('הקוד: בכרטיס הפוסט אין כפתור שיתוף', !card.includes('data-act="share"') && !card.includes('Share2') && !card.includes('actionSlots.share'))
check('הקוד: חלון השיתוף של פוסט הוסר', !actions.includes('שיתוף עם הקהילה') && !actions.includes('share-words') && !actions.includes("kind === 'share'") && !readFileSync('src/main-green.tsx', 'utf8').includes("kind: 'share'"))

// the rows of actions the page shows, and how each one sits in its card
const rows = (page) =>
  page.evaluate(() => {
    const lum = (c) => {
      const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const bg = (el) => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; const a = c.match(/[\d.]+/g); if (a.length < 4 || +a[3] > 0.9) return c } return 'rgb(255,255,255)' }
    return [...document.querySelectorAll('.fb-actions')].filter((r) => r.getBoundingClientRect().width > 0).map((r) => {
      const R = r.getBoundingClientRect()
      const cardBox = r.closest('article, .fb-card, [id^="ci-"]')?.getBoundingClientRect()
      const btns = [...r.querySelectorAll('button.fb-action')]
      return {
        labels: btns.map((b) => b.textContent.trim()),
        all: [...r.querySelectorAll('button')].filter((b) => !b.closest('[role="menu"]')).map((b) => b.textContent.trim()),
        w: btns.map((b) => Math.round(b.getBoundingClientRect().width)),
        h: btns.map((b) => Math.round(b.getBoundingClientRect().height)),
        tops: btns.map((b) => Math.round(b.getBoundingClientRect().top)),
        // RTL: "אהבתי" is the first, so it stands on the right
        rightFirst: btns.length === 2 && btns[0].getBoundingClientRect().left > btns[1].getBoundingClientRect().left,
        row: Math.round(R.width),
        fills: btns.reduce((s, b) => s + b.getBoundingClientRect().width, 0) / R.width,
        inCard: !cardBox || (R.left >= cardBox.left - 1 && R.right <= cardBox.right + 1),
        contrast: btns.map((b) => { const a = lum(getComputedStyle(b).color), c = lum(bg(b)); return +((Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05)).toFixed(2) }),
        size: btns.map((b) => parseFloat(getComputedStyle(b).fontSize)),
      }
    })
  })
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const [dev, vp] of [['phone', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ['desktop', { width: 1440, height: 900 }]]) {
  for (const mode of ['day', 'night']) {
    const t = `${dev === 'phone' ? 'טלפון 390' : 'מחשב 1440'}, ${mode === 'day' ? 'יום' : 'לילה'}`
    const page = await browser.newPage()
    await page.setViewport(vp)
    const errors = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)))
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
    await page.evaluateOnNewDocument((mode) => {
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-member-v1', 'community')
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode, until: 4e12 }))
    }, mode)
    await page.goto(green + '/app/community', { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForSelector('.fb-actions', { timeout: 30000 }).catch(() => {})
    await wait(1500)

    const list = await rows(page)
    check(`${t}: יש פוסטים בפיד עם שורת פעולות`, list.length >= 2, list.length)
    check(`${t}: בכל שורת פעולות יש בדיוק "אהבתי" ו"תגובה", בסדר הזה`, list.length > 0 && list.every((r) => r.labels.join('|') === 'אהבתי|תגובה' && r.all.join('|') === 'אהבתי|תגובה'), list.find((r) => r.all.join('|') !== 'אהבתי|תגובה'))
    check(`${t}: אין כפתור "שיתוף" בשום פוסט`, (await page.evaluate(() => document.querySelectorAll('.fb-actions [data-act="share"]').length + [...document.querySelectorAll('.fb-actions button')].filter((b) => b.textContent.trim() === 'שיתוף').length)) === 0)
    check(`${t}: שני הכפתורים שווים ברוחב, באותה שורה, ו"אהבתי" מימין`, list.every((r) => Math.abs(r.w[0] - r.w[1]) <= 1 && r.tops[0] === r.tops[1] && r.rightFirst), list.find((r) => Math.abs(r.w[0] - r.w[1]) > 1 || !r.rightFirst))
    check(`${t}: הם ממלאים את רוחב הכרטיס ולא יוצאים ממנו`, list.every((r) => r.fills > 0.95 && r.fills <= 1.001 && r.inCard), list.map((r) => +r.fills.toFixed(3)))
    check(`${t}: כל כפתור בגובה אצבע (40 לפחות) ובכתב של 15 לפחות`, list.every((r) => r.h.every((h) => h >= 40) && r.size.every((s) => s >= 15)), list[0])
    check(`${t}: הכתב נקרא היטב על הרקע (ניגודיות 4.5 לפחות)`, list.every((r) => r.contrast.every((c) => c >= 4.5)), list.map((r) => r.contrast))
    check(`${t}: אין גלילה הצידה`, (await wide(page)) <= 1, await wide(page))

    // a post in view, for the eye
    await page.evaluate(() => document.querySelectorAll('.fb-actions')[1]?.scrollIntoView({ block: 'center' }))
    await wait(500)
    if (mode === 'day' || dev === 'phone') await page.screenshot({ path: `${out}/${dev}-${mode}-post.png` })

    // the two that stayed still work
    const first = '.fb-actions'
    const like = await page.evaluate((sel) => {
      const b = [...document.querySelectorAll(sel)][1].querySelector('.fb-action.like')
      b.click()
      return true
    }, first)
    await wait(500)
    check(`${t}: "אהבתי" עדיין מסמן את הפוסט`, like && (await page.evaluate((sel) => [...document.querySelectorAll(sel)][1].querySelector('.fb-action.like').getAttribute('aria-pressed'), first)) === 'true')
    await page.evaluate((sel) => [...document.querySelectorAll(sel)][1].querySelector('.fb-action.like').click(), first)
    await page.evaluate((sel) => [...document.querySelectorAll(sel)][1].querySelectorAll('button.fb-action')[1].click(), first)
    await wait(800)
    check(`${t}: "תגובה" עדיין פותחת את התגובות`, await page.evaluate(() => !!document.querySelector('.comments')))
    check(`${t}: שום חלון שיתוף של פוסט לא נפתח`, await page.evaluate(() => !document.querySelector('[data-share], [data-f="share-words"]') && !document.body.innerText.includes('שיתוף עם הקהילה')))
    check(`${t}: עם התגובות פתוחות אין גלילה הצידה`, (await wide(page)) <= 1, await wide(page))

    // what was not to be touched: the properties tab and "יש לי קונה"
    await page.goto(green + '/app/community?topic=coop', { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForSelector('.fb-actions', { timeout: 30000 }).catch(() => {})
    await wait(1500)
    const coop = await page.evaluate(() => ({ text: document.body.innerText, add: !!document.querySelector('[data-act="add-property"]') }))
    const coopRows = await rows(page)
    check(`${t}: הלשונית "נכסים" נשארה כמו שהייתה: הכפתור לשיתוף נכס והכפתור "יש לי קונה"`, coop.add && /יש לי קונה|יש לי שוכר/.test(coop.text), coop.add)
    check(`${t}: גם שם שורת הפעולות היא "אהבתי" ו"תגובה", בלי גלילה הצידה`, coopRows.length > 0 && coopRows.every((r) => r.all.join('|') === 'אהבתי|תגובה') && (await wide(page)) <= 1, coopRows.find((r) => r.all.join('|') !== 'אהבתי|תגובה'))
    check(`${t}: אין שגיאות בקונסול`, errors.length === 0, errors.slice(0, 3))
    await page.close()
  }
}

await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
