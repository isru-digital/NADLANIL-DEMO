// פרומפט 52 - דשבורד הדף האישי: שיתוף הדף, השלמת מה שחסר ואיפוס בטוח.
// הבדיקה פותחת את הדמו המקומי בלבד, ולא שולחת שום דבר לשרת. הכול נכתב רק לאחסון של הדפדפן שלה.
// חלון השיתוף של המכשיר מוחלף כאן בתחליף שרק רושם מה התבקש, כך ששום דבר לא משותף באמת.
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב):
//  1. שיתוף: בטלפון עם תמיכה הכפתור "שיתוף הדף" פותח את חלון השיתוף עם שם הסוכן והקישור, ורק בלחיצה.
//     בלי תמיכה (טלפון בלי navigator.share, ומחשב) הכפתור הוא "העתקת קישור", ואחריו "הקישור הועתק".
//     הכתובת בשורה אחת עם שלוש נקודות, בלי להישפך מהמסך.
//  2. "מה כבר מוכן": לפריט שחסר יש "להוסיף" שפותח את השאלה הנכונה, ואחרי השמירה חוזרים לדשבורד.
//     פריט שהושלם נשאר עם וי, וכשהכול הושלם מופיעה שורה חמה במקום הרשימה.
//  3. איפוס: קישור שקט בתחתית. בלי אישור לא נמחק כלום, "ביטול", נגיעה בחוץ ו-Escape סוגרים בלי למחוק,
//     ורק "כן, למחוק" מאפס.
//  4. אין גלילה הצידה, ניגודיות טובה ביום ובלילה, ומגע של 44 פיקסלים לפחות.
//  5. הקוד: רק הקבצים של הפרומפט שונו. הדף האישי, התצוגה המקדימה, מבנה הנתונים, השרת ו-yad2 לא שונו.
// הרצה: node scripts/prompt52-check.mjs [outDir]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { resolve } from 'node:path'

const BASE_COMMIT = 'cc4e2ca'
const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_visual/p52-check'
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
const KEY = 'nadlanup-agent-v1'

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
    // a button painted with a colour gradient from top to bottom (the site's usual green button): the text sits in
    // its middle, so it is measured against the middle colour of the gradient
    const stops = (getComputedStyle(el).backgroundImage.match(/rgba?\([^)]*\)/g) ?? []).map(rgb).filter((c) => (c[3] ?? 1) === 1)
    const grounds = stops.length ? [stops[Math.floor(stops.length / 2)]] : [bg]
    return Math.min(
      ...grounds.map((under) => {
        const fg = [r * a + under[0] * (1 - a), g * a + under[1] * (1 - a), b * a + under[2] * (1 - a)]
        const [x, y] = [lum(fg), lum(under)].sort((p, q) => q - p)
        return +((x + 0.05) / (y + 0.05)).toFixed(2)
      }),
    )
  }, sel)

for (const [d, w, h, mode, shareKind] of [
  ['phone day', 390, 844, 'day', 'share'], // a phone whose browser has a share window
  ['phone night', 390, 844, 'night', 'none'], // a phone whose browser has none
  ['desktop day', 1280, 900, 'day', 'desktop'],
]) {
  const phone = w < 500
  const ctx = await browser.createBrowserContext()
  await ctx.overridePermissions(new URL(green).origin, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']).catch(() => {})
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  const sent = []
  page.on('request', (r) => /localhost:8787|workers\.dev/.test(r.url()) && r.method() !== 'GET' && sent.push(r.url()))
  await page.setViewport({ width: w, height: h, isMobile: phone, hasTouch: phone })
  // the share window: a stand-in that only records what was asked, or no share at all
  await page.evaluateOnNewDocument((kind) => {
    window.__shared = []
    if (kind === 'share') Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: (data) => (window.__shared.push(data), Promise.resolve()) })
    if (kind === 'none') Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: undefined })
  }, shareKind)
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
  const said = (t) => page.evaluate((x) => document.body.innerText.includes(x), t)
  const items = () => page.$$eval('.ag-checks li', (l) => l.map((li) => ({ label: li.querySelector('b').textContent.trim(), state: li.dataset.check, add: li.querySelector('[data-act="add-missing"]')?.textContent.trim() ?? null, aria: li.querySelector('[data-act="add-missing"]')?.getAttribute('aria-label') ?? null, tick: li.classList.contains('is-ok') })))

  // =============================================================== the page is built, with every answer
  await open()
  await click('.ag-fill', 800)
  await click('.ag-nav .btn-gold', 800) // to the summary
  await click('[data-act="summary-build"]', 600)
  await wait(4300)
  check(`${d}: the page is built and the dashboard opens`, (await has('.ag-dash')) && (await stored()).stage === 'ready')
  check(`${d}: "הדף פעיל, בדמו" stays as it was`, (await text('.ag-dash-head .ag-tag')) === 'הדף פעיל, בדמו')
  check(`${d}: with everything filled, one warm line stands in place of the list`, (await has('[data-all-done]')) && !(await has('.ag-checks')) && /הכול מוכן/.test((await text('[data-all-done]')) ?? ''), await text('[data-all-done]'))
  check(`${d}: that line is readable (4.5 to 1 at least)`, (await contrastOf(page, '[data-all-done]')) >= 4.5, await contrastOf(page, '[data-all-done]'))
  check(`${d}: the buttons at the top are as they were`, (await page.$$eval('.ag-dash-cta .btn', (l) => l.map((b) => b.textContent.trim()).join())) === 'לפתיחת הדף,עריכת התשובות')

  // =============================================================== 1. sharing
  const link = await page.evaluate(() => ({
    row: ((r) => ({ l: r.left, r: r.right }))(document.querySelector('.ag-linkrow').getBoundingClientRect()),
    code: ((c, cs) => ({ text: c.textContent.trim(), lines: Math.round(c.getBoundingClientRect().height / parseFloat(cs.lineHeight)), ws: cs.whiteSpace, to: cs.textOverflow, of: cs.overflowX, l: c.getBoundingClientRect().left, r: c.getBoundingClientRect().right }))(document.querySelector('.ag-linkrow code'), getComputedStyle(document.querySelector('.ag-linkrow code'))),
    btns: [...document.querySelectorAll('.ag-linkrow .btn')].map((b) => ({ text: b.textContent.trim(), act: b.dataset.act, h: b.getBoundingClientRect().height, l: b.getBoundingClientRect().left, r: b.getBoundingClientRect().right })),
    vw: innerWidth,
  }))
  check(`${d}: the address is on one line, ends in three dots, and does not spill out of the screen`, link.code.lines === 1 && link.code.ws === 'nowrap' && link.code.to === 'ellipsis' && link.code.of === 'hidden' && link.code.l >= 0 && link.code.r <= link.vw && /\/agent\//.test(link.code.text), link.code)
  check(`${d}: there is one button next to the address, inside the screen, 44 or more`, link.btns.length === 1 && link.btns[0].h >= 44 && link.btns[0].l >= 0 && link.btns[0].r <= link.vw, link.btns)
  check(`${d}: nothing was shared before a tap (the site sends nothing by itself)`, (await page.evaluate(() => window.__shared.length)) === 0)
  if (shareKind === 'share') {
    check(`${d}: on a phone with a share window the main button is "שיתוף הדף"`, link.btns[0].text === 'שיתוף הדף' && link.btns[0].act === 'share-page', link.btns)
    check(`${d}: its words are readable`, (await contrastOf(page, '[data-act="share-page"]')) >= 4.5, await contrastOf(page, '[data-act="share-page"]'))
    await click('[data-act="share-page"]', 500)
    const sh = await page.evaluate(() => window.__shared)
    check(`${d}: a tap opens the device's share window once, with the agent's name and the link of the page`, sh.length === 1 && /מאיה לנדאו/.test(sh[0].title) && /מאיה לנדאו/.test(sh[0].text) && /\/agent\/[^/]+$/.test(sh[0].url) && sh[0].url === link.code.text, sh)
    check(`${d}: the share carries no phone number and no mail`, !/05\d|@/.test(JSON.stringify(sh)))
  } else {
    check(`${d}: with no share window (${shareKind === 'desktop' ? 'a computer' : 'a phone without one'}) the button is "העתקת קישור"`, link.btns[0].text === 'העתקת קישור' && link.btns[0].act === 'copy-link' && !(await has('[data-act="share-page"]')), link.btns)
    check(`${d}: its words are readable`, (await contrastOf(page, '[data-act="copy-link"]')) >= 4.5, await contrastOf(page, '[data-act="copy-link"]'))
    await click('[data-act="copy-link"]', 600)
    check(`${d}: after the copy a short message says "הקישור הועתק"`, await said('הקישור הועתק'))
    const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => null))
    check(`${d}: and the link itself is what was copied`, clip === null || clip === link.code.text, clip)
    check(`${d}: nothing was shared`, (await page.evaluate(() => window.__shared.length)) === 0)
  }
  check(`${d}: the dashboard does not scroll sideways`, (await sideways()) <= 0)

  // =============================================================== 2. what is missing
  // the picture and the licence are taken out (in this browser's storage only), as for someone who skipped them
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k))
    s.profile.photo = ''
    s.profile.licenseFile = ''
    localStorage.setItem(k, JSON.stringify(s))
  }, KEY)
  await open()
  const it0 = await items()
  check(`${d}: with the picture and the licence missing the list is back, four items`, it0.length === 4 && !(await has('[data-all-done]')), it0)
  check(`${d}: each missing item has a button "להוסיף" with a name of its own`, it0[0].state === 'missing' && it0[0].add === 'להוסיף' && it0[0].aria === 'להוסיף: תמונה' && it0[1].state === 'missing' && it0[1].add === 'להוסיף' && it0[1].aria === 'להוסיף: רישיון מתווך', it0)
  check(`${d}: a finished item keeps its tick and has no button`, it0[2].state === 'ok' && it0[2].tick && it0[2].add === null && it0[3].state === 'ok' && it0[3].add === null, it0)
  check(`${d}: "להוסיף" is big enough for a finger, inside the screen, and readable`, (await tall('[data-act="add-missing"]')) && (await page.$$eval('[data-act="add-missing"]', (l) => l.every((b) => ((r) => r.left >= 0 && r.right <= innerWidth)(b.getBoundingClientRect())))) && (await contrastOf(page, '[data-act="add-missing"]')) >= 4.5)
  check(`${d}: the tick of a finished item is calm green, not red`, await page.$eval('.ag-checks li.is-ok > span', (e) => (([r, g]) => g > r)((getComputedStyle(e).color.match(/[\d.]+/g) ?? []).map(Number))))
  check(`${d}: with missing items there is still no sideways scroll`, (await sideways()) <= 0)
  if (phone) await page.$eval('.ag-checks', (e) => e.scrollIntoView({ block: 'center' }))
  await wait(300)
  await shot('1-dashboard-missing')
  await page.evaluate(() => window.scrollTo(0, 0))

  // the licence: the right question, and back to the dashboard
  await click('.ag-checks li:nth-child(2) [data-act="add-missing"]', 800)
  check(`${d}: "להוסיף" next to the licence opens the question of the licence (3 of 15)`, (await place()) === '3' && (await title()) === 'רישיון מתווך')
  check(`${d}: there the only way on is "שמירה וחזרה לדשבורד"`, (await page.$$eval('.ag-nav .btn', (l) => l.map((b) => b.textContent.trim()).join('|'))) === 'שמירה וחזרה לדשבורד')
  check(`${d}: the page stays built while a question is open`, (await stored()).stage === 'ready')
  await (await page.$('.ag-license input[type="file"]')).uploadFile(resolve('public/img/broker-01.webp'))
  await wait(400)
  await click('[data-act="add-save"]', 800)
  const it1 = await items()
  check(`${d}: after the save the dashboard is back, not the summary and not the next question`, (await has('.ag-dash')) && !(await has('[data-summary]')) && (await place()) === null && (await stored()).stage === 'ready')
  check(`${d}: and the licence now has its tick, with no button`, it1[1]?.state === 'ok' && it1[1].add === null && it1[0].state === 'missing', it1)

  // leaving in the middle of an addition comes back to the dashboard too
  await click('.ag-checks li:nth-child(1) [data-act="add-missing"]', 800)
  check(`${d}: "להוסיף" next to the picture opens the question of the picture (2 of 15)`, (await place()) === '2' && (await title()) === 'תמונה שלך')
  await open()
  check(`${d}: leaving in the middle and coming back shows the dashboard`, (await has('.ag-dash')) && (await place()) === null)
  await click('.ag-checks li:nth-child(1) [data-act="add-missing"]', 800)
  await (await page.$('.ag-step input[type="file"]')).uploadFile(resolve('public/img/broker-01.webp'))
  await wait(1500)
  await click('[data-act="add-save"]', 800)
  check(`${d}: with the picture added too, the warm line replaces the list`, (await has('.ag-dash')) && (await has('[data-all-done]')) && !(await has('.ag-checks')) && !!(await stored()).profile.photo)
  // what prompt 51 built is as it was
  await click('[data-act="edit-answers"]', 800)
  check(`${d}: "עריכת התשובות" still opens the summary (prompt 51)`, (await place()) === 'summary' && (await text('.ag-prog [data-autosaved]')) === 'נשמר אוטומטית')
  await click('[data-act="summary-build"]', 600)
  await wait(4300)

  // =============================================================== 3. the reset
  const rs = await page.evaluate(() => {
    const b = document.querySelector('[data-act="reset"]')
    const all = [...document.querySelectorAll('.ag-dash *')].filter((e) => e.getBoundingClientRect().height > 0)
    const cs = getComputedStyle(b)
    return { text: b.textContent.trim(), last: Math.max(...all.map((e) => e.getBoundingClientRect().bottom)) <= b.getBoundingClientRect().bottom + 1, afterGrid: !!(document.querySelector('.ag-dash-grid').compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING), quiet: (cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent') && cs.borderTopWidth === '0px' && cs.textDecorationLine.includes('underline'), h: b.getBoundingClientRect().height }
  })
  check(`${d}: "איפוס אזור הסוכן" is at the very end of the dashboard`, rs.text === 'איפוס אזור הסוכן' && rs.last && rs.afterGrid, rs)
  check(`${d}: it is a quiet link and not a button that stands out, yet 44 high for a finger and readable`, rs.quiet && rs.h >= 44 && (await contrastOf(page, '[data-act="reset"]')) >= 4.5, [rs, await contrastOf(page, '[data-act="reset"]')])
  const before = JSON.stringify(await stored())
  await click('[data-act="reset"]', 500)
  const dlg = await page.evaluate(() => {
    const dl = document.querySelector('[data-reset-confirm] [role="alertdialog"]')
    if (!dl) return null
    const r = dl.getBoundingClientRect()
    return { title: dl.querySelector('h2').textContent.trim(), btns: [...dl.querySelectorAll('button')].map((b) => b.textContent.trim()), modal: dl.getAttribute('aria-modal'), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, focus: document.activeElement?.dataset.act }
  })
  check(`${d}: a tap on the reset deletes nothing: it opens a question`, dlg !== null && JSON.stringify(await stored()) === before && (await has('.ag-dash')))
  check(`${d}: the question is "למחוק את כל התשובות ולהתחיל מחדש?" with "כן, למחוק" and "ביטול"`, dlg?.title === 'למחוק את כל התשובות ולהתחיל מחדש?' && dlg.btns.includes('כן, למחוק') && dlg.btns.includes('ביטול') && dlg.btns.length === 2 && dlg.modal === 'true', dlg)
  check(`${d}: the window is inside the screen, and the focus starts on "ביטול"`, dlg?.inside && dlg.focus === 'reset-cancel', dlg)
  check(`${d}: its buttons are big enough for a finger`, await tall('[data-reset-confirm] button'))
  for (const [name, sel] of [
    ['the question', '[data-reset-confirm] h2'],
    ['the line under it', '[data-reset-confirm] p'],
    ['"ביטול"', '[data-act="reset-cancel"]'],
    ['"כן, למחוק"', '[data-act="reset-yes"]'],
  ]) {
    const c = await contrastOf(page, sel)
    check(`${d}: ${name} in the window is readable (4.5 to 1 at least)`, c !== null && c >= 4.5, c)
  }
  check(`${d}: with the window open there is no sideways scroll`, (await sideways()) <= 0)
  await shot('2-reset-confirm')
  await click('[data-act="reset-cancel"]', 500)
  check(`${d}: "ביטול" closes the window and deletes nothing`, !(await has('[data-reset-confirm]')) && JSON.stringify(await stored()) === before && (await has('.ag-dash')))
  await click('[data-act="reset"]', 500)
  await page.mouse.click(8, 8)
  await wait(500)
  check(`${d}: a tap outside the window closes it and deletes nothing`, !(await has('[data-reset-confirm]')) && JSON.stringify(await stored()) === before)
  await click('[data-act="reset"]', 500)
  await click('[data-reset-confirm] h2', 400)
  check(`${d}: a tap inside the window does not close it`, await has('[data-reset-confirm]'))
  await page.keyboard.press('Escape')
  await wait(500)
  check(`${d}: Escape closes it and deletes nothing`, !(await has('[data-reset-confirm]')) && JSON.stringify(await stored()) === before && (await has('.ag-dash')))
  await click('[data-act="reset"]', 500)
  await click('[data-act="reset-yes"]', 900)
  const after = await stored()
  check(`${d}: only "כן, למחוק" resets: the answers are gone and the questionnaire starts again at question 1`, !(await has('[data-reset-confirm]')) && !(await has('.ag-dash')) && after.profile.name === '' && after.profile.areas.length === 0 && after.stage === 'onboarding' && (await place()) === '1', after)
  check(`${d}: nothing was sent to the server, and no errors on the pages`, sent.length === 0 && errors.length === 0, [...sent, ...errors].slice(0, 3))
  await ctx.close()
}
await browser.close().catch(() => {})

// ----------------------------------------------------------------- the code
const read = (f) => readFileSync(f, 'utf8')
const ALLOWED = ['src/agent/AgentArea.tsx', 'src/agent/AgentWizard.tsx', 'src/agent/useAgent.ts', 'src/styles/agent.css', 'scripts/prompt52-check.mjs']
const changed = execSync(`git diff --name-only ${BASE_COMMIT} fb30ffe --`, { encoding: 'utf8' }).split('\n').filter(Boolean)
const untracked = execSync(`git diff --name-only --diff-filter=A ${BASE_COMMIT} fb30ffe --`, { encoding: 'utf8' }).split('\n').filter(Boolean)
const added = execSync(`git diff ${BASE_COMMIT} -- src`, { encoding: 'utf8' }).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
check('code: only the files of this prompt were changed (and its check, and the approved lines of agent-check and prompt38-check)', changed.every((f) => ALLOWED.includes(f) || f === 'scripts/agent-check.mjs' || f === 'scripts/prompt38-check.mjs') && untracked.every((f) => ALLOWED.includes(f) || f.startsWith('_visual/') || f === 'tsconfig.tsbuildinfo'), [...changed, ...untracked])
check('code: AgentPage.tsx, agent-page.css, ProfilePreview.tsx and agentData.ts were not touched', !changed.some((f) => /AgentPage\.tsx|agent-page\.css|ProfilePreview\.tsx|agentData\.ts/.test(f)))
check('code: the store of the agent area was not needed and not touched', !changed.includes('src/agent/useAgent.ts'))
check('code: SCHEMA_VERSION stays 8', /SCHEMA_VERSION = 8\b/.test(read('src/zone/data/schema.ts')))
check('code: the server, D1, yad2.ts and its check were not touched', ![...changed, ...untracked].some((f) => /^server\/|yad2/.test(f)))
check('code: no file was deleted', execSync(`git diff --name-only --diff-filter=D ${BASE_COMMIT} --`, { encoding: 'utf8' }).trim() === '')
check('code: no long dashes in what was added', !added.some((l) => /[\u2013\u2014]/.test(l)))
check('code: the share is called from the button only (one call to navigator.share, inside the click handler)', (read('src/agent/AgentArea.tsx').match(/navigator\.share\(/g) ?? []).length === 1 && /onClick=\{share\}/.test(read('src/agent/AgentArea.tsx')))
check('code: what prompt 51 built is still in the wizard', /ככה הדף נראה/.test(read('src/agent/AgentWizard.tsx')) && /נשמר אוטומטית/.test(read('src/agent/AgentWizard.tsx')) && /הכול מוכן\?/.test(read('src/agent/AgentWizard.tsx')))

console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
