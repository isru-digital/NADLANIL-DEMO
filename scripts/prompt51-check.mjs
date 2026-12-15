// פרומפט 51 - אשף בניית הדף האישי: תצוגה מקדימה בטלפון וסיכום לפני בנייה.
// הבדיקה פותחת את הדמו המקומי בלבד, ולא שולחת שום דבר לשרת. התשובות נכתבות רק לאחסון של הדפדפן שלה,
// דרך האשף עצמו (כולל "דמו מהיר: למלא את הכול בדוגמה" שכבר קיים בו).
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב):
//  1. הכפתור הצף "ככה הדף נראה": אין אותו בשאלה 1, יש אותו משאלה 2 והלאה ובסיכום. הוא פותח חלון תחתון
//     עם אותה תצוגה, והחלון נסגר בכפתור הסגירה, בנגיעה מחוץ לחלון, בהחלקה למטה וב-Escape.
//     הוא לא מכסה את "הבא" ו"הקודם" ולא את הסרגל התחתון, בשום מקום בגלילה. במחשב התצוגה בצד כמו היום.
//  2. הסיכום "הכול מוכן?": 15 שורות עם כל התשובות, "לא מולא" בצבע שקט ולא אדום, ורק משם בונים את הדף.
//  3. "עריכה" מובילה לשאלה הנכונה, ואחרי השמירה חוזרים ישר לסיכום. מי שיוצא באמצע עריכה חוזר לסיכום.
//  4. "עריכת התשובות" בדשבורד פותח את הסיכום ולא את שאלה 1.
//  5. "נשמר אוטומטית" ליד מד ההתקדמות, ומי שיוצא באמצע חוזר לשאלה שעצר בה.
//  6. אין גלילה הצידה ברוחב 390, ניגודיות טובה ביום ובלילה, ומגע של 44 פיקסלים לפחות.
//  7. הקוד: רק הקבצים של הפרומפט שונו. AgentPage.tsx, agent-page.css, agentData.ts, השרת ו-yad2 לא שונו.
// הרצה: node scripts/prompt51-check.mjs [outDir]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const BASE_COMMIT = 'a0c1e37'
const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_visual/p51-check'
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
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'
const KEY = 'nadlanup-agent-v1'
const LABELS = ['שם', 'תמונה', 'רישיון מתווך', 'שנות ניסיון', 'אזורים', 'התמחויות', 'לקוחות', 'שפות', 'סגנון עבודה', 'שלוש מילים', 'העסקה שהכי גאים בה', 'המשפט הראשון ללקוח', 'מחוץ לעבודה', 'תמונות נוספות', 'יצירת קשר']

/** the contrast of an element's text against the first solid background under it (WCAG ratio) */
const contrastOf = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const rgb = (c) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const chain = []
    for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor)
    let bg = [255, 255, 255]
    for (const c of chain) {
      const [r, g, b, a = 1] = rgb(c)
      if (c === 'transparent' || a === 0) continue
      bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]
    }
    const [r, g, b, a = 1] = rgb(getComputedStyle(el).color)
    const fg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]
    const [x, y] = [lum(fg), lum(bg)].sort((p, q) => q - p)
    return +((x + 0.05) / (y + 0.05)).toFixed(2)
  }, sel)

for (const [d, w, h, mode] of [
  ['phone day', 390, 844, 'day'],
  ['phone night', 390, 844, 'night'],
  ['desktop day', 1280, 900, 'day'],
]) {
  const phone = w < 500
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  const sent = []
  page.on('request', (r) => /localhost:8787|workers\.dev/.test(r.url()) && r.method() !== 'GET' && sent.push(r.url()))
  await page.setViewport({ width: w, height: h, isMobile: phone, hasTouch: phone })
  await page.goto(green + '/', { waitUntil: 'load' })
  await page.evaluate(
    (md, pv) => {
      localStorage.clear()
      localStorage.setItem('nadlanup-member-v1', 'office')
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-preview-v1', pv)
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: md, until: 4e12 }))
    },
    mode,
    PREVIEW,
  )
  const open = async () => {
    await page.goto(green + '/app/agent', { waitUntil: 'networkidle0' })
    await wait(700)
  }
  const shot = (n) => page.screenshot({ path: `${out}/${d.replace(' ', '-')}-${n}.png` })
  const click = async (sel, ms = 520) => {
    await page.$eval(sel, (e) => e.click())
    await wait(ms)
  }
  const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
  const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null, sel)
  const stored = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY)
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  const place = () => page.evaluate(() => document.querySelector('[data-wizard-place]')?.dataset.wizardPlace ?? null)
  const title = () => text('.ag-step h2')
  const tall = (sel, min = 44) => page.$$eval(sel, (l, m) => l.length > 0 && l.every((e) => e.getBoundingClientRect().height >= m), min)
  const write = async (sel, value) => {
    await page.$eval(
      sel,
      (el, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      },
      value,
    )
    await wait(200)
  }
  /** the floating button: is it shown, where, and what it sits on (the buttons of the wizard, the bottom bar) */
  const peek = () =>
    page.evaluate(() => {
      const b = document.querySelector('[data-act="preview-open"]')
      if (!b || getComputedStyle(b).display === 'none') return { shown: false }
      const r = b.getBoundingClientRect()
      const hit = (x) => x.width > 0 && r.left < x.right && x.left < r.right && r.top < x.bottom && x.top < r.bottom
      const rects = (sel) => [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect())
      const bar = document.querySelector('.bottom-nav')
      const barR = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect() : null
      return { shown: true, text: b.textContent.trim(), h: Math.round(r.height), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, onNav: rects('.ag-nav .btn').filter(hit).length, onBar: barR ? hit(barR) : false, aboveBar: barR ? Math.round(barR.top - r.bottom) : null }
    })
  /** the button, looked at along the whole scroll of the page: it never sits on a button of the wizard */
  const peekAlong = async () => {
    const worst = { onNav: 0, onBar: 0, outside: 0, steps: 0 }
    const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)
    for (let y = 0; y <= end + 40; y += 60) {
      await page.evaluate((t) => window.scrollTo(0, t), y)
      await wait(140)
      const p = await peek()
      worst.steps++
      worst.onNav += p.onNav ?? 0
      worst.onBar += p.onBar ? 1 : 0
      worst.outside += p.inside ? 0 : 1
    }
    await page.evaluate(() => window.scrollTo(0, 0))
    await wait(200)
    return worst
  }
  const sheet = () =>
    page.evaluate(() => {
      const s = document.querySelector('[data-preview-sheet] .ag-sheet')
      if (!s) return null
      const r = s.getBoundingClientRect()
      const body = s.querySelector('[data-sheet-scroll]')
      return { role: s.getAttribute('role'), modal: s.getAttribute('aria-modal'), name: s.querySelector('.agp-mini h3')?.textContent.trim(), card: !!s.querySelector('.agp-mini'), map: !!s.querySelector('.agp-mini-map'), bottom: Math.round(innerHeight - r.bottom), top: Math.round(r.top), w: Math.round(r.width), scrolls: getComputedStyle(body).overflowY, pageLocked: document.body.style.overflow === 'hidden', title: s.querySelector('.ag-sheet-head b')?.textContent.trim() }
    })
  const rows = () =>
    page.$$eval('[data-summary] [data-sum-row]', (l) => l.map((r) => ({ n: +r.dataset.sumRow, filled: r.dataset.filled, label: r.querySelector('small').textContent.trim(), value: (r.querySelector('[data-sum-value]') ?? r.querySelector('[data-sum-empty]')).textContent.replace(/\s+/g, ' ').trim(), edit: r.querySelector('[data-act="summary-edit"]').textContent.trim(), aria: r.querySelector('[data-act="summary-edit"]').getAttribute('aria-label') })))

  // =============================================================== 1. the first question: no floating button yet
  await open()
  check(`${d}: the questionnaire opens at question 1 of 15`, (await place()) === '1' && (await title()) === 'איך קוראים לך?')
  check(`${d}: "נשמר אוטומטית" is written next to the progress`, (await text('.ag-prog [data-autosaved]')) === 'נשמר אוטומטית')
  check(`${d}: question 1 has no floating button (nothing to look at yet)`, !(await has('[data-act="preview-open"]')))
  await write('.ag-field input', 'דנה בדיקה')
  await click('.ag-nav .btn-gold', 700)

  // =============================================================== 2. from question 2: the button and the sheet
  const p2 = await peek()
  check(`${d}: question 2 follows`, (await place()) === '2')
  if (phone) {
    check(`${d}: from question 2 the floating button "ככה הדף נראה" is there, inside the screen`, p2.shown && p2.text === 'ככה הדף נראה' && p2.inside, p2)
    check(`${d}: it is big enough for a finger (44 at least)`, p2.h >= 44, p2.h)
    check(`${d}: at rest it covers no button of the questionnaire and not the bottom bar, and sits above the bar`, p2.onNav === 0 && p2.onBar === false && p2.aboveBar >= 6, p2)
    const along = await peekAlong()
    check(`${d}: along the whole scroll of question 2 it never sits on "הבא", "הקודם" or "לדלג", nor on the bottom bar`, along.onNav === 0 && along.onBar === 0 && along.outside === 0 && along.steps > 3, along)
    check(`${d}: its words are readable (4.5 to 1 at least)`, (await contrastOf(page, '[data-act="preview-open"]')) >= 4.5, await contrastOf(page, '[data-act="preview-open"]'))
    check(`${d}: the preview beside the questions stays hidden on a phone`, await page.$eval('.ag-wiz-side', (e) => getComputedStyle(e).display === 'none'))
    await shot('1-question-with-button')

    // the sheet opens with the same card
    await click('[data-act="preview-open"]', 700)
    const s1 = await sheet()
    check(`${d}: a tap opens a sheet at the bottom of the screen, a dialog, as wide as the phone`, s1 !== null && s1.role === 'dialog' && s1.modal === 'true' && Math.abs(s1.bottom) <= 1 && s1.top > 20 && s1.w === w, s1)
    check(`${d}: it shows the same preview card, with the name that was just written and the map`, s1?.card && s1.name === 'דנה בדיקה' && s1.map && s1.title === 'הדף שלכם, בזמן אמת', s1)
    check(`${d}: its content scrolls inside it, and the page behind does not scroll`, s1?.scrolls === 'auto' && s1.pageLocked === true, s1)
    check(`${d}: the button says the sheet is open (for a screen reader)`, (await page.$eval('[data-act="preview-open"]', (b) => b.getAttribute('aria-expanded'))) === 'true')
    check(`${d}: the close button is big enough for a finger, and has a name`, (await tall('[data-act="preview-close"]')) && (await page.$eval('[data-act="preview-close"]', (b) => b.getAttribute('aria-label'))) === 'סגירת התצוגה')
    check(`${d}: the sheet's title and its small line are readable`, (await contrastOf(page, '.ag-sheet-head b')) >= 4.5 && (await contrastOf(page, '.ag-sheet-note')) >= 4.5, [await contrastOf(page, '.ag-sheet-head b'), await contrastOf(page, '.ag-sheet-note')])
    check(`${d}: with the sheet open there is no sideways scroll`, (await sideways()) <= 0)
    await shot('2-sheet-open')
    // closing: the button
    await click('[data-act="preview-close"]', 650)
    check(`${d}: the close button closes it, and the page scrolls again`, !(await has('[data-preview-sheet]')) && (await page.evaluate(() => document.body.style.overflow)) !== 'hidden')
    // closing: a tap outside
    await click('[data-act="preview-open"]', 650)
    await page.mouse.click(w / 2, 14)
    await wait(650)
    check(`${d}: a tap outside the sheet closes it`, !(await has('[data-preview-sheet]')))
    // a tap inside does not close
    await click('[data-act="preview-open"]', 650)
    await click('[data-sheet-scroll]', 500)
    check(`${d}: a tap inside the sheet does not close it`, await has('[data-preview-sheet]'))
    // closing: a swipe down on its top
    const grip = await page.$eval('[data-sheet-grip]', (e) => ((r) => [r.left + r.width / 2, r.top + 12])(e.getBoundingClientRect()))
    await page.mouse.move(grip[0], grip[1])
    await page.mouse.down()
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(grip[0], grip[1] + i * 30)
      await wait(24)
    }
    await page.mouse.up()
    await wait(750)
    check(`${d}: a swipe down on the top of the sheet closes it`, !(await has('[data-preview-sheet]')))
    // closing: Escape
    await click('[data-act="preview-open"]', 650)
    await page.keyboard.press('Escape')
    await wait(650)
    check(`${d}: Escape closes it as well`, !(await has('[data-preview-sheet]')))
  } else {
    check(`${d}: on a computer there is no floating button`, p2.shown === false)
    check(`${d}: on a computer the preview stays beside the questions, as it was`, await page.$eval('.ag-wiz-side', (e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 300 && !!e.querySelector('.agp-mini') && e.querySelector('.ag-side-title').textContent.trim() === 'הדף שלכם, בזמן אמת'))
  }

  // =============================================================== 3. leaving in the middle and coming back
  await click('.ag-nav .btn-quiet', 600) // the picture is skipped
  await click('.ag-nav .btn-quiet', 600) // the licence is skipped
  check(`${d}: two skips later the questionnaire is at question 4`, (await place()) === '4')
  await page.goto(green + '/app/community', { waitUntil: 'networkidle0' })
  await open()
  check(`${d}: after leaving and coming back the questionnaire continues at question 4, with the name kept`, (await place()) === '4' && (await stored()).profile.name === 'דנה בדיקה' && (await stored()).step === 3)

  // =============================================================== 4. the summary
  await click('.ag-fill', 800) // the wizard's own quick fill: the last question, with the example answers
  check(`${d}: the last question is 15 of 15`, (await place()) === '15' && (await title()) === 'איך מגיעים אליכם?')
  check(`${d}: the last question does not build the page: its button leads to the summary`, (await text('.ag-nav .btn-gold')) === 'לסיכום' && !(await has('[data-act="summary-build"]')))
  await click('.ag-nav .btn-gold', 800)
  const r0 = await rows()
  const st0 = await stored()
  check(`${d}: after question 15 comes the screen "הכול מוכן?"`, (await place()) === 'summary' && (await title()) === 'הכול מוכן?' && st0.step === 15 && st0.stage === 'onboarding')
  check(`${d}: it lists all 15 answers, in the order of the questions`, eq(r0.map((r) => r.label), LABELS) && eq(r0.map((r) => r.n), LABELS.map((_, i) => i + 1)), r0.map((r) => r.label))
  const val = (n) => r0[n - 1]?.value ?? ''
  check(`${d}: the name, the areas, the specialities and the languages are the ones that were given`, val(1).includes('מאיה לנדאו') && val(5) === 'תל אביב והמרכז, השרון ונתניה, ירושלים והסביבה' && val(6) === 'יוקרה, דירות מגורים, תושבי חוץ' && val(8) === 'עברית, אנגלית, צרפתית', [val(1), val(5), val(6), val(8)])
  check(`${d}: the picture, the licence, the years, the clients and the way of work are there too`, val(2) === 'נבחרה תמונה' && val(3).includes('123456') && val(4) === '11 שנים' && val(7) === 'משפחות, משקיעים, תושבי חוץ' && val(9) === 'אישי וחם' && (await has('[data-sum-row="2"] img')), [val(2), val(3), val(4), val(7), val(9)])
  check(`${d}: the three words, the deal, the first line, the free time and the phone are there too`, val(10) === 'סבלנית, מדויקת, כנה' && val(11).includes('משפחה שחיפשה שנתיים') && val(12) === 'קודם נבין מה באמת חשוב לכם בבית.' && val(13).includes('ריצה בבוקר') && val(15).includes('050-1234567'), [val(10), val(12), val(15)])
  const empty = await page.evaluate(() => {
    const e = document.querySelector('[data-sum-row="14"] [data-sum-empty]')
    const [r, g, b] = (getComputedStyle(e).color.match(/[\d.]+/g) ?? []).map(Number)
    return { text: e?.textContent.trim(), red: r > 150 && r > g * 1.5 && r > b * 1.5, style: getComputedStyle(e).fontStyle }
  })
  check(`${d}: an answer that was not given says "לא מולא", in a quiet colour and not in red`, r0[13]?.filled === 'no' && empty.text === 'לא מולא' && empty.red === false, empty)
  check(`${d}: every row has a button "עריכה" with a name of its own, big enough for a finger`, r0.every((r, i) => r.edit === 'עריכה' && r.aria === `עריכה: ${LABELS[i]}`) && (await tall('[data-act="summary-edit"]')))
  check(`${d}: the rows fit the screen: no button of "עריכה" is cut`, await page.$$eval('[data-act="summary-edit"]', (l) => l.every((b) => ((r) => r.left >= 0 && r.right <= innerWidth)(b.getBoundingClientRect()))))
  check(`${d}: the build button is on the summary, open, and nothing is missing`, (await text('[data-act="summary-build"]')) === 'לבנות את הדף' && (await page.$eval('[data-act="summary-build"]', (b) => b.disabled)) === false && !(await has('[data-sum-missing]')))
  check(`${d}: the summary keeps "נשמר אוטומטית", and the quick fill is not offered on it`, (await text('.ag-prog [data-autosaved]')) === 'נשמר אוטומטית' && !(await has('.ag-fill')))
  check(`${d}: the summary does not scroll sideways`, (await sideways()) <= 0)
  for (const [name, sel] of [
    ['the title', '[data-summary] h2'],
    ['the name of a row', '[data-sum-row] small'],
    ['an answer', '[data-sum-row] [data-sum-value]'],
    ['"לא מולא"', '[data-sum-row] [data-sum-empty]'],
    ['"עריכה"', '[data-act="summary-edit"]'],
    ['"נשמר אוטומטית"', '.ag-prog [data-autosaved]'],
  ]) {
    const c = await contrastOf(page, sel)
    check(`${d}: ${name} on the summary is readable (4.5 to 1 at least)`, c !== null && c >= 4.5, c)
  }
  if (phone) {
    const ps = await peek()
    check(`${d}: the floating button is on the summary too, on no button of the wizard`, ps.shown && ps.onNav === 0 && ps.onBar === false, ps)
    const along = await peekAlong()
    check(`${d}: along the whole scroll of the summary it never sits on "הקודם" or "לבנות את הדף", nor on the bottom bar`, along.onNav === 0 && along.onBar === 0 && along.outside === 0, along)
    await click('[data-act="preview-open"]', 650)
    check(`${d}: from the summary the sheet shows the page of the answers`, (await sheet())?.name === 'מאיה לנדאו')
    await click('[data-act="preview-close"]', 650)
  }
  await shot('3-summary')

  // =============================================================== 5. "עריכה": the right question, and back
  await click('[data-sum-row="5"] [data-act="summary-edit"]', 800)
  check(`${d}: "עריכה" next to the areas opens the question of the areas (5 of 15)`, (await place()) === '5' && (await title()) === 'איפה אתם עובדים?')
  check(`${d}: there the only way on is "שמירה וחזרה לסיכום": no "הבא", no "הקודם", no skip`, (await page.$$eval('.ag-nav .btn', (l) => l.map((b) => b.textContent.trim()))).join('|') === 'שמירה וחזרה לסיכום')
  check(`${d}: the place in the questionnaire stays the summary while a question is fixed`, (await stored()).step === 15)
  await page.evaluate(() => [...document.querySelectorAll('.ag-chips .ag-chip')].find((c) => c.textContent.trim() === 'אילת')?.click())
  await wait(300)
  if (phone) check(`${d}: the floating button does not sit on "שמירה וחזרה לסיכום"`, (await peekAlong()).onNav === 0)
  await shot('4-edit-question')
  await click('[data-act="edit-save"]', 800)
  const r1 = await rows()
  check(`${d}: after the save the summary is back at once, not the next question`, (await place()) === 'summary' && (await title()) === 'הכול מוכן?')
  check(`${d}: and it shows the new answer: "אילת" joined the areas`, r1[4]?.value === 'תל אביב והמרכז, השרון ונתניה, ירושלים והסביבה, אילת' && (await stored()).profile.areas.includes('eilat'), r1[4]?.value)
  await click('[data-sum-row="1"] [data-act="summary-edit"]', 800)
  check(`${d}: "עריכה" next to the name opens question 1`, (await place()) === '1' && (await title()) === 'איך קוראים לך?')
  await click('[data-act="edit-save"]', 800)
  await click('[data-sum-row="15"] [data-act="summary-edit"]', 800)
  check(`${d}: "עריכה" next to the phone opens question 15`, (await place()) === '15' && (await title()) === 'איך מגיעים אליכם?')
  // leaving in the middle of a fix
  await open()
  check(`${d}: leaving in the middle of a fix and coming back opens the summary, not a question`, (await place()) === 'summary')

  // an answer that must be there is emptied: the page cannot be built, and it is said quietly
  await click('[data-sum-row="15"] [data-act="summary-edit"]', 800)
  await write('.ag-field input[inputmode="tel"]', '')
  await click('[data-act="edit-save"]', 800)
  const miss = await page.evaluate(() => {
    const m = document.querySelector('[data-sum-missing]')
    const [r, g, b] = (m ? getComputedStyle(m).color.match(/[\d.]+/g) : []).map(Number)
    return { text: m?.textContent.replace(/\s+/g, ' ').trim(), red: r > 150 && r > g * 1.5 && r > b * 1.5, disabled: document.querySelector('[data-act="summary-build"]').disabled }
  })
  check(`${d}: without a phone the page cannot be built, and one quiet line says what is left (no red)`, miss.disabled === true && /נשאר למלא: יצירת קשר/.test(miss.text ?? '') && miss.red === false, miss)
  check(`${d}: that line is readable`, (await contrastOf(page, '[data-sum-missing]')) >= 4.5)
  await click('[data-sum-row="15"] [data-act="summary-edit"]', 800)
  await write('.ag-field input[inputmode="tel"]', '050-1234567')
  await click('[data-act="edit-save"]', 800)
  check(`${d}: with the phone back the build button opens again`, (await page.$eval('[data-act="summary-build"]', (b) => b.disabled)) === false && !(await has('[data-sum-missing]')))

  // "הקודם" on the summary goes back to the last question, and "לסיכום" returns
  await click('[data-act="summary-back"]', 800)
  check(`${d}: "הקודם" on the summary goes back to question 15`, (await place()) === '15' && (await stored()).step === 14)
  await click('.ag-nav .btn-gold', 800)

  // =============================================================== 6. building, and the dashboard
  await click('[data-act="summary-build"]', 600)
  check(`${d}: "לבנות את הדף" on the summary starts the build`, await has('.ag-making'))
  await wait(4300)
  check(`${d}: the page is built: the dashboard opens`, (await has('.ag-dash')) && (await stored()).stage === 'ready')
  check(`${d}: the dashboard has no floating button`, !(await has('[data-act="preview-open"]')))
  await click('[data-act="edit-answers"]', 900)
  check(`${d}: "עריכת התשובות" on the dashboard opens the summary, not question 1`, (await place()) === 'summary' && (await title()) === 'הכול מוכן?' && (await rows()).length === 15 && (await text('[data-act="edit-answers"]')) === null)
  check(`${d}: the answers are still there`, (await rows())[0]?.value.includes('מאיה לנדאו'))
  await shot('5-summary-from-dashboard')
  check(`${d}: nothing was sent to the server, and no errors on the pages`, sent.length === 0 && errors.length === 0, [...sent, ...errors].slice(0, 3))
  await ctx.close()
}
await browser.close().catch(() => {})

// ----------------------------------------------------------------- the code
const read = (f) => readFileSync(f, 'utf8')
const ALLOWED = ['src/agent/AgentWizard.tsx', 'src/agent/AgentArea.tsx', 'src/agent/ProfilePreview.tsx', 'src/styles/agent.css']
const changed = execSync(`git diff --name-only ${BASE_COMMIT} cc4e2ca --`, { encoding: 'utf8' }).split('\n').filter(Boolean)
const untracked = execSync(`git diff --name-only --diff-filter=A ${BASE_COMMIT} cc4e2ca --`, { encoding: 'utf8' }).split('\n').filter(Boolean)
const added = execSync(`git diff ${BASE_COMMIT} -- ${ALLOWED.join(' ')}`, { encoding: 'utf8' }).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
check('code: only the files of this prompt were changed (and its check)', changed.every((f) => ALLOWED.includes(f) || f === 'scripts/prompt51-check.mjs' || f === 'scripts/agent-check.mjs') && untracked.every((f) => f === 'scripts/prompt51-check.mjs' || f.startsWith('_visual/') || f === 'tsconfig.tsbuildinfo'), [...changed, ...untracked])
check('code: AgentPage.tsx, agent-page.css, agentData.ts and useAgent.ts were not touched', !changed.some((f) => /AgentPage\.tsx|agent-page\.css|agentData\.ts|useAgent\.ts/.test(f)))
check('code: the content of the preview card was not changed', !changed.includes('src/agent/ProfilePreview.tsx'))
check('code: SCHEMA_VERSION stays 8', /SCHEMA_VERSION = 8\b/.test(read('src/zone/data/schema.ts')))
check('code: the server, D1, yad2.ts and its check were not touched', ![...changed, ...untracked].some((f) => /^server\/|yad2/.test(f)))
// agent-check: one line only, approved (question 15 leads to the summary, and the page is built from there)
check('code: in agent-check exactly one line was changed', execSync(`git diff --numstat ${BASE_COMMIT} cc4e2ca -- scripts/agent-check.mjs`, { encoding: 'utf8' }).trim().startsWith('1\t1\t'))
check('code: no file was deleted', execSync(`git diff --name-only --diff-filter=D ${BASE_COMMIT} --`, { encoding: 'utf8' }).trim() === '')
check('code: no long dashes in what was added', !added.some((l) => /[\u2013\u2014]/.test(l)))
check('code: the sheet respects "reduce motion", and the summary is kept as the place in the questionnaire', /useReducedMotion/.test(read('src/agent/AgentWizard.tsx')) && /SUMMARY_STEP/.test(read('src/agent/AgentArea.tsx')))

console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
