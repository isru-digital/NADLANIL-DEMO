// Prompt 19 (Itzik 2.12.2026): "רישום פעילות", the card "השבוע שלי" and the screen "הפעילות שלי" in the agent zone.
// On a computer and on a phone (390px), by day and by night:
// 1. a clear button "רישום פעילות" on the agent's home (on a phone it floats above the bottom bar, never on it).
// 2. two taps write a record for today: the button, then one of four kinds. A short "נרשם" shows, with "ביטול".
// 3. "הוספת פרטים": today, yesterday or another day, and a short note that refuses a phone number.
// 4. "השבוע שלי": a bar for each kind against the weekly goal of the plan; without a plan, a way to the wizard.
// 5. "הפעילות שלי": the list by day, a filter (השבוע, החודש, הכול), editing and deleting one record, with a question first.
// 6. kept through src/zone/data/store.ts only, version 3, with a step from version 2 that keeps the plan.
// 7. the sums themselves (src/zone/activity/activityMath.ts): the week starts on Sunday, a goal of zero is never divided by.
// Usage: node scripts/prompt19-check.mjs [outDir]     (BASE_GREEN overrides the address)
import puppeteer from 'puppeteer-core'
import { closeSafely, settle } from './chrome-path.mjs'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
// the version of the zone's data is read from the code, so this check does not break when the version is raised
const SCHEMA_NOW = Number((await import('node:fs')).readFileSync(new URL('../src/zone/data/schema.ts', import.meta.url), 'utf8').match(/export const SCHEMA_VERSION = (\d+)/)[1])

const M = await import('../src/zone/activity/activityMath.ts')
const P = await import('../src/zone/plan/planMath.ts')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-19'
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: (await import('./chrome-path.mjs')).CHROME_PATH, headless: 'new', protocolTimeout: 300000, args: ['--hide-scrollbars'] })
process.on('unhandledRejection', async (e) => {
  console.error('CRASH', e)
  await browser.close().catch(() => {})
  process.exit(2)
})
const wait = (ms) => settle(() => browser, ms) // prompt 53: the short wait, and then until the page has settled
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ']'}`
  results.push(line)
  if (!ok) console.error(line)
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'
const ME = 'b1'
const BAD_WORDS = /מעקב|פיקוח|ביצועים/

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
    return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100
  }, sel)

const PLAN = {
  demo: true,
  step: 3,
  done: true,
  inputs: { annualIncome: 600000, avgCommission: 30000, meetingsPerDeal: 5, showingsPerMeeting: 3, recruitsPerYear: 0, workWeeks: 46 },
  example: { meetingsPerDeal: false, showingsPerMeeting: false },
  updatedAt: 1,
}
const GOALS = P.computePlan(PLAN.inputs)

for (const dev of [
  { name: 'desktop', vp: { width: 1440, height: 900 } },
  { name: 'phone', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
]) {
  const d = dev.name
  const phone = d === 'phone'
  for (const mode of ['day', 'night']) {
    const t = `${d} ${mode}`
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
    await page.evaluateOnNewDocument(() => {
      try {
        localStorage.setItem('nadlanup-demo-v1', '1')
      } catch {}
    })
    await page.setViewport(dev.vp)
    await page.goto(green + '/', { waitUntil: 'load' })
    await page.evaluate(
      (m, p) => {
        localStorage.clear()
        localStorage.setItem('nadlanup-demo-v1', '1')
        localStorage.setItem('nadlanup-preview-v1', p)
        localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 }))
        localStorage.setItem('nadlanup-member-v1', 'office')
      },
      mode,
      PREVIEW,
    )
    const shot = async (name, sel) => {
      if (sel) await page.$eval(sel, (el) => el.scrollIntoView({ block: 'center', behavior: 'instant' })).catch(() => {})
      await wait(350)
      await page.screenshot({ path: `${out}/${d}-${mode}-${name}.png` })
    }
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const path = () => page.evaluate(() => location.pathname.replace(/^.*\/green/, ''))
    const go = async (p) => {
      await page.goto(green + p, { waitUntil: 'networkidle0' })
      await wait(450)
    }
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('nadlanup-zone') ?? 'null'))
    const entries = async () => (await stored())?.data?.modules?.activity?.entries ?? []
    const click = async (sel, ms = 420) => {
      await page.$eval(sel, (b) => b.click())
      await wait(ms)
    }
    const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
    const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null, sel)
    const BTN = `[data-log-btn="${phone ? 'fab' : 'inline'}"]`
    const openLog = () => click(BTN, 480)
    const typeNote = async (value) => {
      await page.focus('[data-log-note]')
      await page.keyboard.down('Control')
      await page.keyboard.press('KeyA')
      await page.keyboard.up('Control')
      await page.keyboard.press('Backspace')
      if (value) await page.keyboard.type(value)
      await wait(150)
    }
    const setDate = async (v) => {
      await page.$eval(
        '[data-log-date]',
        (i, v) => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, v)
          i.dispatchEvent(new Event('input', { bubbles: true }))
          i.dispatchEvent(new Event('change', { bubbles: true }))
        },
        v,
      )
      await wait(150)
    }
    const today = M.dayKey()
    const yesterday = M.addDays(today, -1)
    const week = M.weekRange(today)

    // =============================================================== 1. the home, before a plan and before any record
    await go('/app/zone')
    const home = await page.evaluate((phone) => {
      const box = (el) => {
        if (!el) return null
        const r = el.getBoundingClientRect()
        const s = getComputedStyle(el)
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height), w: Math.round(r.width), shown: s.display !== 'none' && r.width > 0 }
      }
      const card = document.querySelector('.ac-week')
      const build = card?.querySelector('[data-act="build-plan"]')
      return {
        inline: box(document.querySelector('[data-log-btn="inline"]')),
        fab: box(document.querySelector('[data-log-btn="fab"]')),
        fabText: document.querySelector('[data-log-btn="fab"]')?.textContent.trim(),
        inlineText: document.querySelector('[data-log-btn="inline"]')?.textContent.trim(),
        inHero: !!document.querySelector('.zn-hero [data-log-btn="inline"]'),
        nav: box(document.querySelector('[data-nav="bottom"]')),
        vw: innerWidth,
        week: card?.dataset.week,
        title: card?.querySelector('h2')?.textContent.trim(),
        range: card?.querySelector('[data-week-range]')?.textContent.replace(/\s+/g, ' ').trim(),
        rows: card?.querySelectorAll('[data-week-row]').length,
        build: build?.textContent.trim(),
        buildTo: build?.getAttribute('href'),
        buildH: build ? Math.round(build.getBoundingClientRect().height) : 0,
        foot: card?.querySelector('[data-week-foot]')?.dataset.weekFoot,
        footText: card?.querySelector('[data-week-foot]')?.textContent.trim(),
        all: card?.querySelector('[data-act="all-activity"]')?.textContent.trim(),
        body: document.querySelector('[data-zone-home]')?.innerText ?? '',
        phone,
      }
    }, phone)
    if (phone) {
      check(`${t}: on a phone "רישום פעילות" floats, with its words on it, 44px at least`, home.fab?.shown && home.fabText === 'רישום פעילות' && home.fab.h >= 44 && !home.inline?.shown, home.fab)
      check(`${t}: the floating button is above the bottom bar and never on it, and inside the screen`, home.fab.bottom <= home.nav.top - 4 && home.fab.left >= 0 && home.fab.right <= home.vw, { fab: home.fab, nav: home.nav })
    } else {
      check(`${t}: on a computer "רישום פעילות" is a clear button in the home's opening, 44px at least, and nothing floats`, home.inline?.shown && home.inHero && home.inlineText === 'רישום פעילות' && home.inline.h >= 44 && !home.fab?.shown, home.inline)
    }
    check(`${t}: the home has the card "השבוע שלי", and it says which week: from Sunday to Saturday`, home.title === 'השבוע שלי' && home.range === `מיום ראשון ${M.formatDay(week.from, false)} עד שבת ${M.formatDay(week.to, false)}`, home.range)
    check(`${t}: without a plan there are no bars: a card with "בניית התוכנית שלי" that leads to the wizard`, home.week === 'no-plan' && home.rows === 0 && home.build === 'בניית התוכנית שלי' && /\/app\/zone\/plan$/.test(home.buildTo ?? '') && home.buildH >= 44, home)
    check(`${t}: a week with no record gets a warm line, not a blaming one`, home.foot === 'empty' && /בסדר גמור/.test(home.footText ?? '') && !/לא עמדת|חסר|פיגור|איחור/.test(home.footText ?? ''), home.footText)
    check(`${t}: the home does not say "מעקב", "פיקוח" or "ביצועים"`, !BAD_WORDS.test(home.body), home.body.match(BAD_WORDS)?.[0])
    check(`${t}: the home does not scroll sideways`, (await sideways()) <= 0, await sideways())
    for (const [name, sel, need] of [
      ['the card title', '.ac-week h2', 3],
      ['the week line', '[data-week-range]', 4.5],
      ['the no-plan line', '.ac-noplan p', 4.5],
      ['the warm line', '[data-week-foot]', 4.5],
      ['the link to all the activity', '[data-act="all-activity"]', 4.5],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: home, ${name} reads clearly`, c !== null && c >= need, c)
    }
    await shot('1-home-no-plan', '.ac-week')

    // =============================================================== 2. two taps: the button, then a kind
    await openLog()
    const sheet = await page.evaluate(() => {
      const s = document.querySelector('[data-log="sheet"]')
      const types = [...(s?.querySelectorAll('[data-log-type]') ?? [])]
      const more = s?.querySelector('[data-act="log-details"]')
      const dialog = s?.closest('[role="dialog"]')
      const r = dialog?.getBoundingClientRect()
      return {
        open: !!s,
        details: s?.dataset.details,
        types: types.map((b) => [b.dataset.logType, b.textContent.trim()]),
        sizes: types.map((b) => Math.round(Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height))),
        more: more?.textContent.trim(),
        moreH: more ? Math.round(more.getBoundingClientRect().height) : 0,
        moreAfter: more && types.length ? more.getBoundingClientRect().top >= types[types.length - 1].getBoundingClientRect().bottom - 1 : false,
        fields: !!s?.querySelector('[data-log="fields"]'),
        title: dialog?.querySelector('h2, h3')?.textContent.trim(),
        atBottom: r ? Math.round(innerHeight - r.bottom) : null,
        fits: r ? r.left >= 0 && r.right <= innerWidth && r.top >= 0 : false,
      }
    })
    check(`${t}: the button opens a window with the four kinds, the same as the goals of the plan`, sheet.open && eq(sheet.types, [['meeting', 'פגישה'], ['showing', 'הצגת נכס'], ['deal', 'עסקה שנסגרה'], ['recruit', 'גיוס']]), sheet.types)
    check(`${t}: each kind is a big target (88px at least), and the window fits the screen`, sheet.sizes.every((s) => s >= 88) && sheet.fits, sheet)
    if (phone) check(`${t}: on a phone the window comes up from the bottom`, sheet.atBottom !== null && sheet.atBottom <= 2, sheet.atBottom)
    check(`${t}: under the four kinds there is a small "הוספת פרטים" (44px at least), and the details are closed until it is pressed`, sheet.more === 'הוספת פרטים' && sheet.moreAfter && sheet.moreH >= 44 && !sheet.fields && sheet.details === 'off', sheet)
    for (const [name, sel] of [
      ['a kind', '[data-log-type="meeting"] strong'],
      ['"הוספת פרטים"', '[data-act="log-details"]'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: the window, ${name} reads clearly`, c !== null && c >= 4.5, c)
    }
    await shot('2-log-sheet')
    await click('[data-log-type="meeting"]', 520)
    const first = await entries()
    const env1 = await stored()
    const toast1 = await page.evaluate(() => {
      const el = document.querySelector('[data-toast]')
      const undo = el?.querySelector('[data-act="log-undo"]')
      const box = (x) => {
        if (!x) return null
        const r = x.getBoundingClientRect()
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height) }
      }
      return {
        kind: el?.dataset.toast,
        text: el?.querySelector('strong')?.textContent.trim(),
        undo: undo?.textContent.trim(),
        undoH: box(undo)?.h,
        live: el?.closest('[aria-live]')?.getAttribute('aria-live'),
        box: box(el),
        nav: box(document.querySelector('[data-nav="bottom"]')),
        fab: box(document.querySelector('[data-log-btn="fab"]')),
        vw: innerWidth,
        sheet: !!document.querySelector('[data-log="sheet"]'),
      }
    })
    check(`${t}: two taps (the button, then "פגישה") write one record for today and close the window`, first.length === 1 && first[0].type === 'meeting' && first[0].date === today && !toast1.sheet, first)
    check(`${t}: the record has an id, a kind, a day, a note and the agent it belongs to, and is marked as demo data`, typeof first[0]?.id === 'string' && first[0].id.length > 4 && first[0].note === '' && first[0].agentId === ME && first[0].demo === true && typeof first[0].createdAt === 'number', first[0])
    check(`${t}: the data is kept with its version number (7 since prompt 23)`, env1?.version === SCHEMA_NOW && env1.demo === true, env1?.version)
    check(`${t}: a short "נרשם" shows, with "ביטול" (44px at least), and is read out politely`, toast1.kind === 'logged' && toast1.text === 'נרשם: פגישה' && toast1.undo === 'ביטול' && toast1.undoH >= 44 && toast1.live === 'polite', toast1)
    check(`${t}: the message is inside the screen${phone ? ', above the floating button and the bottom bar' : ''}`, toast1.box && toast1.box.left >= 0 && toast1.box.right <= toast1.vw && (!phone || (toast1.box.bottom <= toast1.fab.top && toast1.box.bottom <= toast1.nav.top)), toast1)
    for (const [name, sel] of [
      ['the message', '[data-toast] strong'],
      ['"ביטול"', '[data-act="log-undo"]'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly`, c !== null && c >= 4.5, c)
    }
    await shot('3-logged-toast')
    const footSome = await page.evaluate(() => ({ kind: document.querySelector('[data-week-foot]')?.dataset.weekFoot, text: document.querySelector('[data-week-foot]')?.textContent.replace(/\s+/g, ' ').trim() }))
    check(`${t}: without a plan the record still counts: the card says one was written`, footSome.kind === 'some' && /נרשמה פעילות אחת/.test(footSome.text ?? ''), footSome.text)

    // =============================================================== 3. "ביטול"
    await click('[data-act="log-undo"]', 420)
    const afterUndo = await entries()
    const toast2 = await page.evaluate(() => ({ kind: document.querySelector('[data-toast]')?.dataset.toast, text: document.querySelector('[data-toast] strong')?.textContent.trim(), undo: !!document.querySelector('[data-act="log-undo"]') }))
    check(`${t}: "ביטול" takes the record back, and says so`, afterUndo.length === 0 && toast2.kind === 'undone' && toast2.text === 'הרישום בוטל' && !toast2.undo, { n: afterUndo.length, toast2 })
    check(`${t}: after "ביטול" the card is back to the warm line of an empty week`, (await page.evaluate(() => document.querySelector('[data-week-foot]')?.dataset.weekFoot)) === 'empty')
    await openLog()
    await click('[data-log-type="recruit"]', 520)
    check(`${t}: a second record is written (a recruit), with "ביטול" on offer`, (await entries()).length === 1 && (await has('[data-act="log-undo"]')))
    await wait(5300)
    check(`${t}: "ביטול" is offered for a few seconds only: then the message goes and the record stays`, !(await has('[data-toast]')) && (await entries()).length === 1 && (await entries())[0].type === 'recruit')

    // =============================================================== 4. "הוספת פרטים": the day and the note
    await openLog()
    await click('[data-act="log-details"]', 380)
    const det = await page.evaluate(() => {
      const s = document.querySelector('[data-log="sheet"]')
      const note = s.querySelector('[data-log-note]')
      return {
        details: s.dataset.details,
        days: [...s.querySelectorAll('[data-log-day]')].map((b) => [b.dataset.logDay, b.textContent.trim(), b.getAttribute('aria-pressed')]),
        dayH: Math.min(...[...s.querySelectorAll('[data-log-day]')].map((b) => Math.round(b.getBoundingClientRect().height))),
        help: s.querySelector('[data-log-help]')?.textContent.trim(),
        named: !!note?.labels?.length,
        noteH: note ? Math.round(note.getBoundingClientRect().height) : 0,
        noteFont: note ? parseFloat(getComputedStyle(note).fontSize) : 0,
        save: s.querySelector('[data-act="log-save"]')?.textContent.trim(),
        picked: [...s.querySelectorAll('[data-log-type]')].map((b) => b.getAttribute('aria-pressed')),
        date: !!s.querySelector('[data-log-date]'),
      }
    })
    check(`${t}: "הוספת פרטים" opens the day (היום, אתמול, תאריך אחר), with today chosen`, det.details === 'on' && eq(det.days, [['today', 'היום', 'true'], ['yesterday', 'אתמול', 'false'], ['other', 'תאריך אחר', 'false']]) && det.dayH >= 44 && !det.date, det.days)
    check(`${t}: the note has a name, a height of 44px at least, letters of 16px at least, and the help line "בלי שמות ובלי טלפונים של לקוחות"`, det.named && det.noteH >= 44 && det.noteFont >= 16 && det.help === 'בלי שמות ובלי טלפונים של לקוחות', det)
    check(`${t}: with the details open, a kind is chosen and not written at once: no kind is chosen yet`, det.picked.every((p) => p === 'false') && det.save === 'רישום הפעילות', det.picked)
    const cHelp = await contrastOf(page, '[data-log-help]')
    check(`${t}: the help line reads clearly`, cHelp !== null && cHelp >= 4.5, cHelp)
    const before = (await entries()).length
    await click('[data-act="log-save"]', 300)
    check(`${t}: saving with no kind chosen writes nothing and says what is missing`, (await entries()).length === before && (await text('[data-log-error="type"]')) === 'צריך לבחור סוג פעילות')
    await click('[data-log-type="showing"]', 200)
    check(`${t}: a tap on a kind chooses it, and still writes nothing`, (await page.$eval('[data-log-type="showing"]', (b) => b.getAttribute('aria-pressed'))) === 'true' && (await entries()).length === before && !(await has('[data-log-error="type"]')))
    for (const phoneText of ['לחזור אל 052-1234567', '+972 52 123 4567', '03 123 4567', '0521234567']) {
      await typeNote(phoneText)
      const typed = await page.$eval('[data-log-note]', (i) => i.value)
      await click('[data-act="log-save"]', 300)
      check(`${t}: a note with a phone number ("${phoneText}") is refused: nothing is written, and the reason is under the field`, typed === phoneText && (await entries()).length === before && /מספר טלפון/.test((await text('[data-log-error="note"]')) ?? '') && (await has('[data-log="sheet"]')), { typed, e: await text('[data-log-error="note"]') })
    }
    const cErr = await contrastOf(page, '[data-log-error="note"]')
    check(`${t}: the reason reads clearly`, cErr !== null && cErr >= 4.5, cErr)
    await shot('4-log-details', '[data-log-note]')
    await typeNote('דירת 4 חדרים, קומה 3, מחיר 2,450,000')
    check(`${t}: a note with a price and a floor is not mistaken for a phone number`, !(await has('[data-log-error="note"]')) && (await page.$eval('[data-log-note]', (i) => i.value)) === 'דירת 4 חדרים, קומה 3, מחיר 2,450,000')
    await click('[data-log-day="yesterday"]', 200)
    await click('[data-act="log-save"]', 520)
    let list = await entries()
    const withNote = list.find((e) => e.type === 'showing')
    check(`${t}: with details: the record is written for yesterday, with its note`, list.length === before + 1 && withNote?.date === yesterday && withNote.note === 'דירת 4 חדרים, קומה 3, מחיר 2,450,000' && withNote.agentId === ME && (await text('[data-toast] strong')) === 'נרשם: הצגת נכס', withNote)
    // another day, and a day that did not happen yet
    await openLog()
    await click('[data-act="log-details"]', 380)
    await click('[data-log-type="deal"]', 200)
    await click('[data-log-day="other"]', 250)
    const dateInput = await page.evaluate(() => {
      const i = document.querySelector('[data-log-date]')
      return i ? { type: i.type, max: i.max, h: Math.round(i.getBoundingClientRect().height), named: !!i.labels?.length } : null
    })
    // the date field is the browser's own: in a Hebrew browser Chrome lays its figures out by itself, whatever the page asks
    check(`${t}: "תאריך אחר" opens the browser's own date field, with a name, 44px at least, that ends today`, dateInput?.type === 'date' && dateInput.max === today && dateInput.h >= 44 && dateInput.named, dateInput)
    await setDate(M.addDays(today, 1))
    await click('[data-act="log-save"]', 300)
    check(`${t}: a day that did not happen yet is refused, with a reason`, (await entries()).length === before + 1 && /שכבר הייתה/.test((await text('[data-log-error="date"]')) ?? ''), await text('[data-log-error="date"]'))
    const otherDay = M.addDays(today, -40)
    await setDate(otherDay)
    await click('[data-act="log-save"]', 520)
    list = await entries()
    check(`${t}: another day (40 days back) is written as that day`, list.length === before + 2 && list.find((e) => e.type === 'deal')?.date === otherDay, list.map((e) => [e.type, e.date]))

    // =============================================================== 5. kept after a refresh
    await page.reload({ waitUntil: 'networkidle0' })
    await wait(450)
    check(`${t}: after a refresh the records are all there`, eq(await entries(), list) && (await path()) === '/app/zone')

    // =============================================================== 6. "השבוע שלי" with a plan
    // Two days before the week, not one: on a Sunday the day before the week is yesterday, which the list
    // writes as "אתמול" with no date, so the date check below failed every Sunday. Two days back is never
    // today or yesterday on any day of the week, so it is always written as a date. "אתמול" is checked below.
    const dayBefore = M.addDays(week.from, -2)
    const mk = (id, type, date, agentId = ME, note = '') => ({ id, type, date, note, agentId, demo: true, createdAt: 1000 + Number(id.replace(/\D/g, '')) })
    const SEED = [
      mk('s1', 'showing', today),
      mk('s2', 'showing', today),
      mk('s3', 'showing', today, ME, 'סיור ערב'),
      mk('s4', 'showing', week.from),
      mk('s5', 'showing', dayBefore),
      mk('s6', 'showing', dayBefore),
      mk('s7', 'showing', today, 'b2'),
      mk('m1', 'meeting', today),
      mk('d1', 'deal', today),
    ]
    await page.evaluate(
      (plan, seed) => {
        const env = JSON.parse(localStorage.getItem('nadlanup-zone'))
        env.data.modules.plan = plan
        env.data.modules.activity = { entries: seed }
        localStorage.setItem('nadlanup-zone', JSON.stringify(env))
      },
      PLAN,
      SEED,
    )
    await page.reload({ waitUntil: 'networkidle0' })
    await wait(500)
    const wk = await page.evaluate(() => {
      const card = document.querySelector('.ac-week')
      return {
        week: card.dataset.week,
        noplan: !!card.querySelector('[data-week-noplan]'),
        text: card.innerText,
        rows: Object.fromEntries(
          [...card.querySelectorAll('[data-week-row]')].map((r) => {
            const bar = r.querySelector('[data-week-bar]')
            const fill = bar?.querySelector('i')
            return [
              r.dataset.weekRow,
              {
                label: r.querySelector('strong').textContent.trim(),
                val: r.querySelector('[data-week-val]').textContent.replace(/\s+/g, ' ').trim(),
                now: bar ? Number(bar.getAttribute('aria-valuenow')) : null,
                named: bar ? !!bar.getAttribute('aria-label') : null,
                fill: bar && fill ? Math.round((fill.getBoundingClientRect().width / bar.getBoundingClientRect().width) * 100) : null,
                fromRight: bar && fill ? Math.abs(fill.getBoundingClientRect().right - bar.getBoundingClientRect().right) < 1.5 : null,
                reached: r.dataset.reached,
                mark: r.querySelector('[data-week-reached]')?.textContent.trim() ?? null,
                none: r.querySelector('[data-week-nogoal]')?.textContent.trim() ?? null,
              },
            ]
          }),
        ),
        nums: [...card.querySelectorAll('.ac-num')].map((n) => [getComputedStyle(n).direction, getComputedStyle(n).unicodeBidi, n.getBoundingClientRect().height < 40]),
        foot: card.querySelector('[data-week-foot]').textContent.replace(/\s+/g, ' ').trim(),
      }
    })
    const exp = { showing: 4, meeting: 1, deal: 1, recruit: 0 }
    const pct = (type, goal) => Math.min(100, Math.round((exp[type] / goal) * 100))
    check(`${t}: with a plan the card shows a row for each of the four kinds, and the way to the wizard is gone`, wk.week === 'plan' && !wk.noplan && eq(Object.keys(wk.rows), ['meeting', 'showing', 'deal', 'recruit']) && eq(Object.values(wk.rows).map((r) => r.label), ['פגישות', 'הצגות נכס', 'עסקאות שנסגרו', 'גיוסים']), wk.rows)
    check(`${t}: showings: 4 this week against the plan's weekly goal ("4 מתוך 6.5"): a record of last week and a record of another agent are not counted`, GOALS.showings.week === 6.5 && wk.rows.showing.val === '4 מתוך 6.5' && wk.rows.showing.now === pct('showing', 6.5), wk.rows.showing)
    check(`${t}: meetings: "1 מתוך ${P.formatNumber(GOALS.meetings.week)}", and the bar is as full as the share`, wk.rows.meeting.val === `1 מתוך ${P.formatNumber(GOALS.meetings.week)}` && wk.rows.meeting.now === pct('meeting', GOALS.meetings.week) && Math.abs(wk.rows.meeting.fill - wk.rows.meeting.now) <= 2, wk.rows.meeting)
    check(`${t}: the bars have a name for a screen reader, and fill from the right, as Hebrew reads`, Object.values(wk.rows).every((r) => r.now === null || (r.named && r.fromRight)), wk.rows)
    check(`${t}: deals: 1 against a weekly goal of ${GOALS.deals.week}: the bar is full, stops at 100, and the goal is marked as reached, in words and not by colour alone`, wk.rows.deal.now === 100 && wk.rows.deal.fill === 100 && wk.rows.deal.reached === 'yes' && wk.rows.deal.mark === 'היעד השבועי הושג', wk.rows.deal)
    check(`${t}: a goal that is not reached yet carries no mark`, wk.rows.showing.reached === 'no' && wk.rows.showing.mark === null && wk.rows.meeting.mark === null)
    check(`${t}: a goal of zero (recruits): no bar, no division, a plain "אין יעד שבועי בתוכנית", and never reached`, GOALS.recruits.week === 0 && wk.rows.recruit.now === null && wk.rows.recruit.val === '0 נרשמו' && wk.rows.recruit.none === 'אין יעד שבועי בתוכנית' && wk.rows.recruit.reached === 'no', wk.rows.recruit)
    check(`${t}: no "NaN", "Infinity" or "undefined" anywhere in the card`, !/NaN|Infinity|undefined|null/.test(wk.text), wk.text.match(/NaN|Infinity|undefined|null/)?.[0])
    check(`${t}: every number in the card is written left to right and stays whole inside the Hebrew line`, wk.nums.length >= 8 && wk.nums.every(([dir, bidi, oneLine]) => dir === 'ltr' && /isolate/.test(bidi) && oneLine), wk.nums)
    check(`${t}: the card sums the week in a warm line ("נרשמו 6 פעילויות")`, /יפה, השבוע כבר נרשמו 6 פעילויות/.test(wk.foot), wk.foot)
    check(`${t}: the card does not say "מעקב", "פיקוח" or "ביצועים", and the home does not scroll sideways`, !BAD_WORDS.test(wk.text) && (await sideways()) <= 0)
    for (const [name, sel] of [
      ['a row name', '[data-week-row="showing"] strong'],
      ['a row number', '[data-week-row="showing"] [data-week-val]'],
      ['"אין יעד שבועי"', '[data-week-nogoal]'],
      ['"היעד השבועי הושג"', '[data-week-reached]'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: the card, ${name} reads clearly`, c !== null && c >= 4.5, c)
    }
    await shot('5-home-week', '.ac-week')
    // a new record moves the bar at once
    await openLog()
    await click('[data-log-type="showing"]', 520)
    const moved = await page.evaluate(() => ({ val: document.querySelector('[data-week-row="showing"] [data-week-val]').textContent.replace(/\s+/g, ' ').trim(), now: Number(document.querySelector('[data-week-row="showing"] [data-week-bar]').getAttribute('aria-valuenow')) }))
    check(`${t}: a new record moves its bar at once (5 מתוך 6.5)`, moved.val === '5 מתוך 6.5' && moved.now === Math.round((5 / 6.5) * 100), moved)
    await click('[data-act="log-undo"]', 420)
    check(`${t}: and "ביטול" moves it back (4 מתוך 6.5)`, (await text('[data-week-row="showing"] [data-week-val]')) === '4 מתוך 6.5')

    // =============================================================== 7. the screen "הפעילות שלי"
    await click('[data-act="all-activity"]', 650)
    const mine = M.sortEntries(SEED.filter((e) => e.agentId === ME))
    const inWeek = mine.filter((e) => M.inRange(e.date, week))
    const inMonth = mine.filter((e) => M.monthOf(e.date) === M.monthOf(today))
    const screen = () =>
      page.evaluate(() => {
        const root = document.querySelector('[data-activity-screen]')
        return {
          h1: root?.querySelector('h1')?.textContent.trim(),
          soon: !!document.querySelector('[data-soon]'),
          now: root?.dataset.filterNow,
          filters: [...(root?.querySelectorAll('[data-filter]') ?? [])].map((b) => [b.dataset.filter, b.textContent.trim(), b.getAttribute('aria-pressed')]),
          filterH: Math.min(...[...(root?.querySelectorAll('[data-filter]') ?? [])].map((b) => Math.round(b.getBoundingClientRect().height))),
          days: [...(root?.querySelectorAll('[data-day]') ?? [])].map((s) => [s.dataset.day, s.querySelector('h2').textContent.replace(/\s+/g, ' ').trim()]),
          ids: [...(root?.querySelectorAll('[data-entry]') ?? [])].map((e) => e.dataset.entry),
          sum: root?.querySelector('[data-activity-sum]')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
          empty: root?.querySelector('[data-activity-empty]')?.textContent.trim() ?? null,
          btns: Math.min(...[...(root?.querySelectorAll('.ac-ico-btn') ?? [])].map((b) => Math.round(Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height)))),
          named: [...(root?.querySelectorAll('.ac-ico-btn') ?? [])].every((b) => (b.getAttribute('aria-label') ?? '').length > 5),
          text: root?.innerText ?? '',
        }
      })
    let sc = await screen()
    check(`${t}: the card's link opens the screen "הפעילות שלי", not a "בקרוב" page`, (await path()) === '/app/zone/activity' && sc.h1 === 'הפעילות שלי' && !sc.soon, sc.h1)
    check(`${t}: a simple filter: השבוע, החודש, הכול (44px at least), and it opens on this week`, eq(sc.filters, [['week', 'השבוע', 'true'], ['month', 'החודש', 'false'], ['all', 'הכול', 'false']]) && sc.filterH >= 44 && sc.now === 'week', sc.filters)
    check(`${t}: "השבוע" lists this week's records of this agent only, the newest day first`, eq(sc.ids, inWeek.map((e) => e.id)) && sc.days[0][0] === today && sc.days[0][1] === 'היום' && !sc.ids.includes('s7'), sc.ids)
    check(`${t}: the list says how many ("${inWeek.length} פעילויות השבוע")`, sc.sum === `${inWeek.length} פעילויות השבוע`, sc.sum)
    check(`${t}: every record has two named buttons, editing and deleting, 44px at least each`, sc.btns >= 44 && sc.named, sc.btns)
    check(`${t}: the screen does not say "מעקב", "פיקוח" or "ביצועים", and does not scroll sideways`, !BAD_WORDS.test(sc.text) && (await sideways()) <= 0)
    check(`${t}: a note is shown with its record`, (await text('[data-entry="s3"] [data-entry-note]')) === 'סיור ערב')
    for (const [name, sel, need] of [
      ['the title', '[data-activity-screen] h1', 3],
      ['the line under it', '.ac-head p', 4.5],
      ['a filter', '[data-filter="month"]', 4.5],
      ['the chosen filter', '[data-filter="week"]', 4.5],
      ['a day', '[data-day] h2', 4.5],
      ['a record', '[data-entry] strong', 4.5],
      ['a note', '[data-entry-note]', 4.5],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: "הפעילות שלי", ${name} reads clearly`, c !== null && c >= need, c)
    }
    await shot('6-my-activity')
    await click('[data-filter="month"]', 320)
    sc = await screen()
    check(`${t}: "החודש" lists the records of this calendar month`, sc.now === 'month' && eq(sc.ids, inMonth.map((e) => e.id)), sc.ids)
    await click('[data-filter="all"]', 320)
    sc = await screen()
    check(`${t}: "הכול" lists every record of this agent, grouped by day, the newest day first`, eq(sc.ids, mine.map((e) => e.id)) && eq(sc.days.map((x) => x[0]), [...new Set(mine.map((e) => e.date))]) && sc.sum === `${mine.length} פעילויות בסך הכול`, sc.days)
    const dayNums = await page.evaluate(() => [...document.querySelectorAll('[data-day] h2 .ac-num')].map((n) => [n.textContent, getComputedStyle(n).direction]))
    check(`${t}: a date in the list is written left to right (${M.formatDay(dayBefore)})`, dayNums.length >= 1 && dayNums.every(([txt, dir]) => /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(txt) && dir === 'ltr'), dayNums)

    // editing one record
    await click('[data-entry="s3"] [data-act="entry-edit"]', 480)
    const ed = await page.evaluate(() => {
      const m = document.querySelector('[data-activity="edit"]')
      return { open: !!m, picked: [...(m?.querySelectorAll('[data-log-type]') ?? [])].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.logType), note: m?.querySelector('[data-log-note]')?.value, help: m?.querySelector('[data-log-help]')?.textContent.trim() }
    })
    check(`${t}: editing opens the record as it is: its kind, its day and its note, with the same help line`, ed.open && eq(ed.picked, ['showing']) && ed.note === 'סיור ערב' && ed.help === 'בלי שמות ובלי טלפונים של לקוחות', ed)
    await shot('7-edit')
    await typeNote('נייד 054 765 4321')
    await click('[data-act="edit-save"]', 320)
    check(`${t}: editing also refuses a phone number in the note: nothing changes`, (await has('[data-activity="edit"]')) && /מספר טלפון/.test((await text('[data-log-error="note"]')) ?? '') && (await entries()).find((e) => e.id === 's3').note === 'סיור ערב')
    await typeNote('סיור ערב, שני מתעניינים')
    await click('[data-log-type="meeting"]', 200)
    await click('[data-log-day="yesterday"]', 200)
    await click('[data-act="edit-save"]', 520)
    let now = await entries()
    const changed = now.find((e) => e.id === 's3')
    check(`${t}: saving changes that one record (kind, day and note) and no other`, !(await has('[data-activity="edit"]')) && changed.type === 'meeting' && changed.date === yesterday && changed.note === 'סיור ערב, שני מתעניינים' && changed.agentId === ME && eq(now.filter((e) => e.id !== 's3'), SEED.filter((e) => e.id !== 's3')), changed)
    check(`${t}: the list follows: the record now stands under its new day`, (await page.evaluate(() => document.querySelector('[data-entry="s3"]')?.closest('[data-day]')?.dataset.day)) === yesterday)
    const yDay = await page.evaluate(() => document.querySelector('[data-entry="s3"]')?.closest('[data-day]')?.querySelector('h2')?.textContent.replace(/\s+/g, ' ').trim())
    check(`${t}: yesterday's day in the list is written "אתמול", with no date`, yDay === 'אתמול', yDay)

    // deleting one record, with a question first
    await click('[data-entry="s1"] [data-act="entry-delete"]', 480)
    const conf = await page.evaluate(() => {
      const m = document.querySelector('[data-activity="confirm"]')
      const dialog = m?.closest('[role="dialog"]')
      return { open: !!m, title: dialog?.querySelector('h2, h3')?.textContent.trim(), text: m?.querySelector('p')?.textContent.replace(/\s+/g, ' ').trim(), yes: m?.querySelector('[data-act="delete-yes"]')?.textContent.trim(), no: m?.querySelector('[data-act="delete-no"]')?.textContent.trim(), h: Math.min(...[...(m?.querySelectorAll('button') ?? [])].map((b) => Math.round(b.getBoundingClientRect().height))) }
    })
    check(`${t}: deleting asks first: "למחוק את הרשומה?", which record, and two answers (44px at least)`, conf.open && conf.title === 'למחוק את הרשומה?' && /הצגת נכס/.test(conf.text ?? '') && conf.text.includes(M.formatDay(today)) && conf.yes === 'כן, למחוק' && conf.no === 'ביטול' && conf.h >= 44 && (await entries()).length === now.length, conf)
    const cYes = await contrastOf(page, '[data-act="delete-yes"]')
    const cTxt = await contrastOf(page, '[data-activity="confirm"] p')
    check(`${t}: the question and its answers read clearly`, cYes >= 4.5 && cTxt >= 4.5, { cYes, cTxt })
    await shot('8-delete-confirm')
    await click('[data-act="delete-no"]', 420)
    check(`${t}: "ביטול" deletes nothing`, (await entries()).length === now.length && !(await has('[data-activity="confirm"]')))
    await click('[data-entry="s1"] [data-act="entry-delete"]', 480)
    await click('[data-act="delete-yes"]', 520)
    const after = await entries()
    check(`${t}: "כן, למחוק" deletes that one record only`, after.length === now.length - 1 && !after.some((e) => e.id === 's1') && eq(after, now.filter((e) => e.id !== 's1')) && !(await has('[data-entry="s1"]')), after.map((e) => e.id))
    check(`${t}: the plan was not touched by any of this`, eq((await stored()).data.modules.plan.inputs, PLAN.inputs) && (await stored()).data.modules.plan.done === true)
    await page.reload({ waitUntil: 'networkidle0' })
    await wait(450)
    check(`${t}: after a refresh: the same records, on the same screen`, eq(await entries(), after) && (await path()) === '/app/zone/activity')
    if (phone) {
      const fabHere = await page.evaluate(() => {
        const f = document.querySelector('[data-log-btn="fab"]').getBoundingClientRect()
        const n = document.querySelector('[data-nav="bottom"]').getBoundingClientRect()
        return { shown: f.width > 0, clear: f.bottom <= n.top - 4 }
      })
      check(`${t}: "רישום פעילות" floats on this screen too, above the bottom bar`, fabHere.shown && fabHere.clear, fabHere)
    }

    // an empty list gets a warm line
    await page.evaluate(() => {
      const env = JSON.parse(localStorage.getItem('nadlanup-zone'))
      env.data.modules.activity = { entries: [] }
      localStorage.setItem('nadlanup-zone', JSON.stringify(env))
    })
    await page.reload({ waitUntil: 'networkidle0' })
    await wait(450)
    sc = await screen()
    check(`${t}: an empty week on "הפעילות שלי" gets a warm line, never an empty page and never blame`, /בסדר גמור/.test(sc.empty ?? '') && sc.ids.length === 0 && !BAD_WORDS.test(sc.text), sc.empty)
    const cEmpty = await contrastOf(page, '[data-activity-empty] p')
    check(`${t}: the warm line reads clearly`, cEmpty !== null && cEmpty >= 4.5, cEmpty)

    // =============================================================== 8. from version 2 to version 3
    await page.evaluate(
      (plan) =>
        localStorage.setItem(
          'nadlanup-zone',
          JSON.stringify({ version: 2, demo: true, savedAt: 1, data: { role: 'agent', agents: [{ id: 'x', name: 'בדיקה', city: '', role: 'agent', demo: true }], modules: { plan, activity: { kept: 7 }, dashboard: { keep: 1 } } } }),
        ),
      PLAN,
    )
    await go('/app/zone')
    const v2 = await page.evaluate(() => ({ week: document.querySelector('.ac-week')?.dataset.week, val: document.querySelector('[data-week-row="showing"] [data-week-val]')?.textContent.replace(/\s+/g, ' ').trim() }))
    check(`${t}: data written by version 2 opens: the plan that was kept gives the card its goals`, v2.week === 'plan' && v2.val === '0 מתוך 6.5', v2)
    await openLog()
    await click('[data-log-type="deal"]', 520)
    const up = await stored()
    check(`${t}: after a record the data is carried to the version of today, and the plan of version 2 is whole`, up.version === SCHEMA_NOW && eq(up.data.modules.plan.inputs, PLAN.inputs) && up.data.modules.plan.done === true && eq(up.data.modules.plan.example, PLAN.example), up.data.modules.plan)
    check(`${t}: the rest of version 2 is carried over (the agents, another module's slot), and what stood in the activity slot and was not records is dropped`, up.data.agents?.[0]?.id === 'x' && up.data.modules.dashboard?.keep === 1 && Array.isArray(up.data.modules.activity.entries) && up.data.modules.activity.entries.length === 1 && up.data.modules.activity.kept === undefined, up.data.modules.activity)

    // =============================================================== 9. the managers' screen is not built here
    await page.evaluate(() => {
      const env = JSON.parse(localStorage.getItem('nadlanup-zone'))
      env.data.role = 'manager'
      localStorage.setItem('nadlanup-zone', JSON.stringify(env))
    })
    await go('/app/zone/activity')
    check(`${t}: "צפייה כמנהל": the agent's activity screen is not shown (the managers' screen is a later step)`, (await path()) === '/app/zone/team' && !(await has('[data-activity-screen]')), await path())
    check(`${t}: no errors on the way`, errors.length === 0, errors.slice(0, 3))
    await page.close()
  }
}

// =============================================================== the sums themselves
const SUN = 0
const dow = (key) => new Date(key + 'T12:00:00Z').getUTCDay()
check('weeks: 2.12.2026 is a Wednesday, and its week starts on Sunday 29.11.2026 and ends on Saturday 5.12.2026 (the week crosses a month)', dow('2026-12-02') === 3 && M.weekStart('2026-12-02') === '2026-11-29' && eq(M.weekRange('2026-12-02'), { from: '2026-11-29', to: '2026-12-05' }))
check('weeks: a Sunday opens its own week, and the Saturday after it closes the same week', M.weekStart('2026-11-29') === '2026-11-29' && M.weekStart('2026-12-05') === '2026-11-29' && M.weekStart('2026-12-06') === '2026-12-06')
check('weeks: the week of 1.1.2027 (a Friday) starts on Sunday 27.12.2026: the week crosses a year', dow('2027-01-01') === 5 && M.weekStart('2027-01-01') === '2026-12-27' && eq(M.weekRange('2027-01-01'), { from: '2026-12-27', to: '2027-01-02' }) && M.weekStart('2026-12-31') === '2026-12-27')
check('weeks: a leap year: the week of Saturday 2.3.2024 starts on Sunday 25.2.2024 and holds 29.2', M.weekStart('2024-03-02') === '2024-02-25' && M.inRange('2024-02-29', M.weekRange('2024-03-02')) && M.addDays('2024-02-28', 1) === '2024-02-29' && M.addDays('2023-02-28', 1) === '2023-03-01')
{
  let ok = true
  let bad = ''
  for (let day = '2025-12-20'; day <= '2027-01-15'; day = M.addDays(day, 1)) {
    const start = M.weekStart(day)
    const gap = Math.round((new Date(day + 'T12:00:00Z') - new Date(start + 'T12:00:00Z')) / 864e5)
    if (dow(start) !== SUN || gap < 0 || gap > 6 || gap !== dow(day) || M.weekRange(day).to !== M.addDays(start, 6) || dow(M.weekRange(day).to) !== 6) {
      ok = false
      bad = day
      break
    }
  }
  check('weeks: for every day from 20.12.2025 to 15.1.2027 the week starts on the Sunday on or before it and ends on the Saturday after', ok, bad)
}
check('days: a day key is read as written, and a day that does not exist is refused', M.isDayKey('2026-12-02') && !M.isDayKey('2026-02-31') && !M.isDayKey('2026-13-01') && !M.isDayKey('2.12.2026') && !M.isDayKey('') && !M.isDayKey(null) && M.formatDay('2026-12-02') === '2.12.2026' && M.formatDay('2026-12-02', false) === '2.12' && M.dayName('2026-12-02') === 'יום רביעי' && M.dayName('2026-12-05') === 'שבת' && M.monthOf('2026-12-02') === '2026-12')
check('days: the day key of a moment follows the clock of whoever is looking', M.dayKey(new Date(2026, 11, 2, 23, 59)) === '2026-12-02' && M.dayKey(new Date(2027, 0, 1, 0, 1)) === '2027-01-01')

const pr = (c, g) => M.progressOf(c, g)
check('progress: 3 of 6.5 is 46 of 100, not reached; 7 of 6.5 is full, stops at 100, reached', eq(pr(3, 6.5), { count: 3, goal: 6.5, percent: 46, reached: false }) && eq(pr(7, 6.5), { count: 7, goal: 6.5, percent: 100, reached: true }) && pr(1, 0.4).percent === 100 && pr(0, 0.4).percent === 0)
for (const [name, goal] of [
  ['a goal of zero', 0],
  ['no goal (no plan)', null],
  ['a missing goal', undefined],
  ['a goal that is not a number', NaN],
  ['an endless goal', Infinity],
  ['a negative goal', -3],
]) {
  const p = pr(4, goal)
  check(`progress: ${name}: no bar, never divided by, never reached, and the count is still given`, p.percent === null && p.goal === null && p.reached === false && p.count === 4, p)
}
check('progress: a broken count is read as zero, never as NaN', eq(pr(NaN, 5), { count: 0, goal: 5, percent: 0, reached: false }) && pr(-2, 5).count === 0 && pr(Infinity, 5).count === 0)

const yes = ['052-1234567', '0521234567', '+972 52 123 4567', '03 123 4567', '(03) 123-4567', 'התקשרו 054.765.4321 בערב', '09-7654321']
const no = ['', 'סיור בדירת 4 חדרים', 'מחיר 2,450,000', 'מחיר 1500000', 'ב 02.12.2026', 'ב 2/12/2026 בשעה 10:30', 'קומה 3 מתוך 12, 95 מטר', 'דירה 14 בניין 7']
check('note: a phone number is caught in every common way of writing it', yes.every((s) => M.hasPhone(s) && M.noteError(s) !== null), yes.filter((s) => !M.hasPhone(s)))
check('note: a price, a date, an hour, a floor and a size are not mistaken for a phone number', no.every((s) => !M.hasPhone(s) && M.noteError(s) === null), no.filter((s) => M.hasPhone(s)))
check('note: a note is short: more than 80 characters is refused, and what is kept is trimmed', M.NOTE_MAX === 80 && M.noteError('א'.repeat(81)) !== null && M.noteError('א'.repeat(80)) === null && M.cleanNote('  שלום   עולם  ') === 'שלום עולם' && M.cleanNote(null) === '' && M.cleanNote('א'.repeat(200)).length === 80)

const E = (id, type, date, agentId = 'b1') => ({ id, type, date, note: '', agentId, demo: true, createdAt: 1 })
const sample = [E('1', 'meeting', '2026-11-29'), E('2', 'meeting', '2026-12-05'), E('3', 'meeting', '2026-11-28'), E('4', 'meeting', '2026-12-06'), E('5', 'deal', '2026-12-02'), E('6', 'meeting', '2026-12-02', 'b2')]
check('sums: the week counts Sunday to Saturday, both included, and the days around it are out', eq(M.countIn(sample, M.weekRange('2026-12-02'), 'b1'), { meeting: 2, showing: 0, deal: 1, recruit: 0 }))
check('sums: every record carries its agent, so the records can be summed for one agent or for all of them', eq(M.countIn(sample, M.weekRange('2026-12-02'), 'b2'), { meeting: 1, showing: 0, deal: 0, recruit: 0 }) && M.countIn(sample, M.weekRange('2026-12-02')).meeting === 3)
check('sums: the four kinds are the four goals of the plan', eq([...M.ACTIVITY_TYPES], ['meeting', 'showing', 'deal', 'recruit']) && eq(M.ACTIVITY_TYPES.map((x) => M.GOAL_OF[x]), ['meetings', 'showings', 'deals', 'recruits']) && M.ACTIVITY_TYPES.every((x) => M.GOAL_OF[x] in GOALS))

const norm = M.normalizeActivity({ entries: [E('a', 'meeting', '2026-12-02'), E('a', 'deal', '2026-12-02'), { id: 'b', type: 'call', date: '2026-12-02' }, { id: 'c', type: 'deal', date: '2026-02-31' }, null, 'x', { id: 'd', type: 'recruit', date: '2026-12-01', note: 'טלפון 0521234567' }, { type: 'deal', date: '2026-12-01' }] })
check('kept: broken records are dropped (an unknown kind, a day that does not exist, a repeated id, no id), and a phone number that got into a note is not kept', eq(norm.entries.map((e) => e.id), ['a', 'd']) && norm.entries[0].type === 'meeting' && norm.entries[1].note === '' && norm.entries[1].demo === true && norm.entries[1].agentId === '', norm.entries)
check('kept: anything that is not a list of records is read as no records', eq(M.normalizeActivity(null), { entries: [] }) && eq(M.normalizeActivity({ kept: 7 }), { entries: [] }) && eq(M.normalizeActivity('junk'), { entries: [] }) && eq(M.normalizeActivity({ entries: 'x' }), { entries: [] }))
const ids = new Set(Array.from({ length: 500 }, () => M.newId()))
check('kept: a new record gets an id of its own', ids.size === 500)
const sorted = M.sortEntries([{ ...E('1', 'deal', '2026-12-01'), createdAt: 5 }, { ...E('2', 'deal', '2026-12-02'), createdAt: 1 }, { ...E('3', 'deal', '2026-12-02'), createdAt: 9 }])
check('kept: the list is the newest day first, and inside a day the last one written first', eq(sorted.map((e) => e.id), ['3', '2', '1']))

// =============================================================== the code itself
const zoneFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? zoneFiles(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))
const files = zoneFiles('src/zone')
const bare = (f) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
const touching = files.filter((f) => /localStorage|sessionStorage|indexedDB/.test(bare(f)))
check('code: the records are kept through src/zone/data/store.ts only: no other file of the zone touches the browser storage', eq(touching, ['src/zone/data/store.ts']), touching)
const schema = readFileSync('src/zone/data/schema.ts', 'utf8')
check('code: the data has a version (3 since this prompt, raised by later ones), with a step from version 2 that reads the activity slot and leaves the plan as it is', /export const SCHEMA_VERSION = \d+\b/.test(schema) && /2: \(old\) =>[\s\S]{0,200}normalizeActivity/.test(schema) && /1: \(old\) =>/.test(schema))
const math = readFileSync('src/zone/activity/activityMath.ts', 'utf8')
const ui = readFileSync('src/zone/activity/Activity.tsx', 'utf8')
const css = readFileSync('src/styles/zone-activity.css', 'utf8')
check('code: the sums import nothing and call no outside service', !/^import /m.test(math) && !/fetch\(|XMLHttpRequest/i.test(math + ui))
check('code: nothing is taken from the CRM: the activity files import no CRM file', !/from ['"][^'"]*(crm|lead|client|customer)[^'"]*['"]/i.test(math + ui))
check('code: the words "מעקב", "פיקוח" and "ביצועים" are not in the activity files', !BAD_WORDS.test(bare('src/zone/activity/Activity.tsx') + bare('src/zone/activity/activityMath.ts')))
check('code: no dashes in the words of the activity screens', ![ui, math].some((s) => /['"`>][^'"`<\n]*[–—]/.test(s)) && !/[–—]/.test(css))
check('code: the store has one action for a new record, one for a change and one for deleting a single record', /async addActivity\(/.test(readFileSync('src/zone/data/store.ts', 'utf8')) && /async updateActivity\(/.test(readFileSync('src/zone/data/store.ts', 'utf8')) && /async removeActivity\(id: string\)/.test(readFileSync('src/zone/data/store.ts', 'utf8')))
check('code: the moving parts stand still for whoever asked for less motion', /prefers-reduced-motion: reduce/.test(css))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed}/${results.length} passed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
await closeSafely(browser)
process.exit(failed ? 1 : 0)
