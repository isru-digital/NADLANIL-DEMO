// פרומפט 71: בוחרים רחוב לפני שכונה, והשכונה מתמלאת לבד כשהמפה יודעת באיזו שכונה מצוירת הרחוב נמצא.
// הבדיקה פותחת נכס חדש ב-CRM ונכס חדש לפרסום בקהילה, בטלפון (390) ובמחשב (1440), ביום ובלילה: רחוב של שכונה אחת
// ממלא אותה, רחוב אחר מחליף אותה, רחוב שעובר בכמה שכונות מציע רק אותן, רחוב שהמפה לא מכירה ורחוב ידני לא נוגעים
// בשכונה, והסדר הרגיל עיר, שכונה, רחוב עובד כמו קודם. בלי גלילה הצידה ובלי שגיאות בקונסול.
// הרצה: node scripts/prompt71-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-71'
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

// what the files say, so the check follows the data when the maps are rebuilt
const CITY = 'תל אביב'
const index = JSON.parse(readFileSync('src/config/street-hoods-index.json', 'utf8'))
const geo = JSON.parse(readFileSync(`public/geo/${index[CITY]}.json`, 'utf8'))
const of = JSON.parse(readFileSync(`public/geo/streets/${index[CITY]}.json`, 'utf8')).streets
const plain = (n) => /^[א-ת ]+$/.test(n)
const singles = Object.entries(of).filter(([s, h]) => h.length === 1 && plain(s) && s.length > 3)
const [A, hoodA] = [singles[0][0], singles[0][1][0]]
const [B, hoodB] = singles.find(([, h]) => h[0] !== hoodA).flatMap((x) => x)
const [MANY, hoodsMany] = Object.entries(of).find(([s, h]) => h.length > 1 && plain(s) && !h.includes(hoodB))
const UNKNOWN = geo.streets.find((s) => !of[s] && plain(s) && s.length > 4)
const mapped = new Set(geo.map.hoods.map((h) => h.n))
check('הקבצים: שלוש ערים עם התאמה, וכל שכונה בהם היא שכונה מצוירת של העיר', Object.keys(index).join('|') === 'תל אביב|רמת גן|ראשון לציון' && Object.entries(of).every(([s, h]) => geo.streets.includes(s) && h.length >= 1 && h.every((x) => mapped.has(x) && geo.hoods.includes(x))), Object.keys(index))
check('הקבצים: יש רחוב של שכונה אחת, רחוב של שכונה אחרת, רחוב של כמה שכונות ורחוב שהמפה לא מכירה', !!A && !!B && hoodA !== hoodB && hoodsMany.length > 1 && !!UNKNOWN, { A, hoodA, B, hoodB, MANY, hoodsMany, UNKNOWN })

const PP = '.modal [data-places]'
const picker = (page) =>
  page.evaluate((sel) => {
    const p = document.querySelector(sel)
    return (
      p && {
        hood: p.dataset.hoodValue,
        street: p.dataset.streetValue,
        kind: p.querySelector('[data-kind][aria-checked="true"]')?.dataset.kind ?? null,
        rows: [...p.querySelectorAll('[data-pick]')].map((x) => x.dataset.pick),
        near: [...p.querySelectorAll('[data-list="near"] [data-pick]')].map((x) => x.dataset.pick),
        filled: p.querySelector('[data-msg="hood-filled"]')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
        chips: [...p.querySelectorAll('[data-chip]')].map((c) => `${c.dataset.chip}:${c.dataset.name}${c.classList.contains('is-manual') ? ':ידני' : ''}`),
      }
    )
  }, PP)
const tap = (page, sel) => page.evaluate((s) => document.querySelector(s)?.click(), sel)
const type = async (page, text) => {
  await page.$eval(`${PP} .pl-search input`, (el) => {
    el.scrollIntoView({ block: 'center' })
    el.focus()
    el.select()
  })
  await page.keyboard.press('Backspace')
  await page.keyboard.type(text)
  await wait(350)
}
const kind = async (page, k) => {
  await tap(page, `${PP} [data-kind="${k}"]`)
  await wait(150)
}
const pick = async (page, k, name) => {
  await kind(page, k)
  await type(page, name)
  await page.waitForSelector(`${PP} [data-pick="${name}"]`, { timeout: 6000 })
  await tap(page, `${PP} [data-pick="${name}"]`)
  await wait(350)
}
const city = async (page, c) => {
  await page.evaluate((c) => {
    if (!document.querySelector(`.modal [data-city="${c}"]`)) document.querySelector('.modal [data-act="more-cities"]')?.click()
  }, c)
  await wait(250)
  await tap(page, `.modal [data-city="${c}"]`)
  await wait(900)
}
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

const FORMS = [
  ['CRM', '/app/crm?v=properties', '[data-act="new-card"]'],
  ['קהילה', '/app/community?topic=coop', '[data-act="add-property"]'],
]
for (const [dev, vp] of [['phone', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ['desktop', { width: 1440, height: 900 }]]) {
  for (const mode of ['day', 'night']) {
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
    for (const [form, path, opener] of FORMS) {
      const t = `${dev}, ${mode === 'day' ? 'יום' : 'לילה'}, ${form}`
      await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
      await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 40, { timeout: 30000 })
      await wait(1300)
      await tap(page, opener)
      await page.waitForSelector('.ga[data-form="new-property"]', { timeout: 8000 }).catch(() => {})
      check(`${t}: הטופס של נכס חדש נפתח`, !!(await page.$('.ga[data-form="new-property"]')))
      await tap(page, '.ga [data-cat="home"]')
      await wait(350)
      await tap(page, '.ga .pf-kind[data-kind="דירה"]')
      // the form keeps its draft: another city first, so the address starts empty
      await city(page, 'חיפה')
      await city(page, CITY)

      // 1. a city, no neighbourhood, a street of one neighbourhood
      let p = await picker(page)
      check(`${t}: נבחרה עיר, השכונה ריקה, ולשונית "רחוב" פתוחה לבחירה`, p.hood === '' && p.street === '' && p.kind === 'hood', p)
      await kind(page, 'street')
      await type(page, A)
      p = await picker(page)
      check(`${t}: בלי שכונה, רשימת הרחובות היא של העיר`, p.rows.includes(A) && p.rows.every((r) => geo.streets.includes(r)), p.rows.slice(0, 5))
      await tap(page, `${PP} [data-pick="${A}"]`)
      await wait(400)
      p = await picker(page)
      check(`${t}: רחוב של שכונה אחת (${A}) ממלא את השכונה לבד`, p.street === A && p.hood === hoodA, p)
      check(`${t}: ההודעה אומרת שהשכונה מולאה לפי הרחוב, והשכונה אינה "ידני"`, !!p.filled?.includes(hoodA) && p.chips.includes(`hood:${hoodA}`) && p.chips.includes(`street:${A}`), p)
      if (form === 'CRM' && mode === 'day') {
        await page.$eval(PP, (el) => el.scrollIntoView({ block: 'center' }))
        await wait(300)
        await page.screenshot({ path: `${out}/${dev}-day-crm-filled.png` })
      }
      if (form === 'קהילה' && dev === 'phone' && mode === 'night') {
        await page.$eval(PP, (el) => el.scrollIntoView({ block: 'center' }))
        await wait(300)
        await page.screenshot({ path: `${out}/phone-night-community-filled.png` })
      }
      check(`${t}: אין גלילה הצידה אחרי המילוי`, (await wide(page)) <= 1, await wide(page))

      // 2. another street, of another neighbourhood
      await pick(page, 'street', B)
      p = await picker(page)
      check(`${t}: רחוב אחר (${B}) מחליף את השכונה לשכונה שלו`, p.street === B && p.hood === hoodB && !!p.filled?.includes(hoodB), p)

      // a street that runs through several: nothing is guessed, only those are offered
      await pick(page, 'street', MANY)
      p = await picker(page)
      check(`${t}: רחוב של כמה שכונות (${MANY}) לא מנחש: השכונה נשארת, ומוצעות רק השכונות שלו`, p.street === MANY && p.hood === hoodB && p.kind === 'hood' && p.near.join('|') === hoodsMany.join('|') && p.filled === null, p)
      await tap(page, `${PP} [data-list="near"] [data-pick="${hoodsMany[1]}"]`)
      await wait(350)
      p = await picker(page)
      check(`${t}: בחירה באחת מהן קובעת אותה, וההצעה נסגרת`, p.hood === hoodsMany[1] && p.street === MANY && p.near.length === 0, p)
      await tap(page, `${PP} [data-chip="street"] [data-act="remove-chip"]`)
      await wait(250)
      await pick(page, 'street', MANY)
      p = await picker(page)
      check(`${t}: כשאחת מהשכונות של הרחוב כבר נבחרה, היא נשארת ולא מוצע דבר`, p.hood === hoodsMany[1] && p.street === MANY && p.near.length === 0, p)

      // a street the map does not know, and a street added by hand: the neighbourhood is not touched
      await pick(page, 'street', UNKNOWN)
      p = await picker(page)
      check(`${t}: רחוב שהמפה לא מכירה (${UNKNOWN}) לא נוגע בשכונה`, p.street === UNKNOWN && p.hood === hoodsMany[1] && p.filled === null, p)
      await kind(page, 'street')
      await type(page, 'סמטת הבדיקה')
      await tap(page, `${PP} [data-act="manual"]`)
      await wait(350)
      p = await picker(page)
      check(`${t}: רחוב ידני שלא ברשימה לא נוגע בשכונה`, p.street === 'סמטת הבדיקה' && p.hood === hoodsMany[1] && p.chips.includes('street:סמטת הבדיקה:ידני'), p)
      // a name of the list typed in full and added "by hand" is the list's street, with its neighbourhood
      await kind(page, 'street')
      await type(page, A)
      await tap(page, `${PP} [data-act="manual"]`)
      await wait(350)
      p = await picker(page)
      check(`${t}: שם מדויק שהוקלד והוסף ידנית הוא הרחוב שברשימה, עם השכונה שלו`, p.street === A && p.hood === hoodA && p.chips.includes(`street:${A}`), p)

      // 3. the usual order, in a city with no such file and in this one
      await city(page, 'חיפה')
      p = await picker(page)
      check(`${t}: החלפת עיר מאפסת שכונה ורחוב כמו קודם`, p.hood === '' && p.street === '' && p.kind === 'hood' && p.filled === null, p)
      await pick(page, 'hood', 'נווה שאנן')
      p = await picker(page)
      check(`${t}: חיפה: אחרי שכונה התיבה עוברת לרחוב`, p.hood === 'נווה שאנן' && p.kind === 'street', p)
      await pick(page, 'street', 'הרצל')
      p = await picker(page)
      check(`${t}: חיפה: עיר, שכונה, רחוב כרגיל, בלי מילוי אוטומטי`, p.hood === 'נווה שאנן' && p.street === 'הרצל' && p.filled === null && p.near.length === 0, p)
      await city(page, CITY)
      await pick(page, 'hood', hoodB)
      await pick(page, 'street', UNKNOWN)
      p = await picker(page)
      check(`${t}: תל אביב: שכונה ואז רחוב שהמפה לא מכירה נשארים כפי שנבחרו`, p.hood === hoodB && p.street === UNKNOWN, p)
      check(`${t}: אין גלילה הצידה בסוף`, (await wide(page)) <= 1, await wide(page))
    }
    check(`${dev}, ${mode === 'day' ? 'יום' : 'לילה'}: אין שגיאות בקונסול`, errors.length === 0, errors)
    await page.close()
  }
}
console.log(`\n${passed} passed, ${failed} failed\n${failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED'}`)
await closeSafely(browser).catch(() => {})
process.exit(failed ? 1 : 0)
