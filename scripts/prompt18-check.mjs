// Prompt 18 (Itzik 2.12.2026): "התוכנית שלי" in the agent zone. On a computer and on a phone (390px), by day and by night:
// 1. a wizard of four steps (income goal, average commission, conversion rates, recruits and work weeks), with a
//    progress bar, "הבא" and "חזרה"; empty, zero and impossible numbers are refused with a reason.
// 2. the goals: cards for a week, a month and a year, each with "איך חישבנו" (the formula in plain words).
// 3. every number the agent typed can be changed with a tap, and the goals follow at once.
// 4. the example conversion rates are marked "ערך לדוגמה"; "התחלה מחדש" asks first; a note says it is not a promise.
// 5. kept through src/zone/data/store.ts only, and still there after a refresh; a manager sees the agent's plan, read only.
// 6. the sums themselves (src/zone/plan/planMath.ts): zero, empty, a rate of zero, never a division by zero.
// Usage: node scripts/prompt18-check.mjs [outDir]     (BASE_GREEN overrides the address)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
// the version of the zone's data is read from the code, so this check does not break when the version is raised
const SCHEMA_NOW = Number((await import('node:fs')).readFileSync(new URL('../src/zone/data/schema.ts', import.meta.url), 'utf8').match(/export const SCHEMA_VERSION = (\d+)/)[1])

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-18'
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--hide-scrollbars'] })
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
    const keys = () => page.evaluate(() => Object.keys(localStorage).sort())
    const INPUT = (f) => `[data-field="${f}"] input`
    /** types into a field as a person does: the field is emptied first */
    const fill = async (f, text) => {
      await page.focus(INPUT(f))
      await page.keyboard.down('Control')
      await page.keyboard.press('KeyA')
      await page.keyboard.up('Control')
      await page.keyboard.press('Backspace')
      if (text !== '') await page.keyboard.type(text)
      await wait(120)
    }
    const val = (f) => page.$eval(INPUT(f), (i) => i.value)
    const err = (f) => page.evaluate((f) => document.querySelector(`[data-field="${f}"] .pl-error`)?.textContent.trim() ?? null, f)
    const next = async () => {
      await page.$eval('[data-act="plan-next"]', (b) => b.click())
      await wait(380)
    }
    const stepNow = () => page.evaluate(() => document.querySelector('[data-plan="wizard"]')?.dataset.step ?? null)
    const example = (f) => page.evaluate((f) => document.querySelector(`[data-example="${f}"]`)?.textContent.trim() ?? null, f)
    const goals = () =>
      page.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll('[data-goal]')].map((c) => [c.dataset.goal, { week: c.querySelector('.pl-big').textContent.trim(), month: c.querySelector('[data-per="month"] dd').textContent.trim(), year: c.querySelector('[data-per="year"] dd').textContent.trim() }]),
        ),
      )
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

    await page.evaluate(() => localStorage.setItem('nadlanup-member-v1', 'office'))
    await go('/app/zone')
    const keysBefore = await keys()
    await page.evaluate((sel) => [...document.querySelectorAll(sel + ' a')].find((a) => a.textContent.trim() === 'התוכנית שלי').click(), phone ? '[data-nav="bottom"]' : '[data-nav="side"]')
    await wait(600)
    // prompt 48: a short opening comes before question 1, and "מתחילים" opens the wizard
    await page.$eval('[data-act="plan-start"]', (b) => b.click())
    await wait(400)

    // =============================================================== 1. the wizard, step 1: the yearly income goal
    const w1 = await page.evaluate(() => {
      const w = document.querySelector('[data-plan="wizard"]')
      const bar = w.querySelector('[role="progressbar"]')
      const input = w.querySelector('[data-field="annualIncome"] input')
      const nx = w.querySelector('[data-act="plan-next"]')
      return {
        step: w.dataset.step,
        progress: bar.querySelector('[data-progress-text]').textContent.replace(/\s+/g, ' ').trim(),
        now: bar.getAttribute('aria-valuenow'),
        max: bar.getAttribute('aria-valuemax'),
        segs: bar.querySelectorAll('.pl-progress-bar i').length,
        q: w.querySelector('h1').textContent.trim(),
        fields: w.querySelectorAll('[data-field]').length,
        mode: input.inputMode,
        dir: getComputedStyle(input).direction,
        named: !!(input.getAttribute('aria-label') || input.labels?.length),
        sign: w.querySelector('.pl-sign')?.textContent.trim(),
        back: !!w.querySelector('[data-act="plan-back"]'),
        next: nx.textContent.trim(),
        nextH: Math.round(nx.getBoundingClientRect().height),
        inputH: Math.round(input.getBoundingClientRect().height),
        note: w.querySelector('[data-plan-note]')?.textContent.trim(),
        soon: !!document.querySelector('[data-soon]'),
      }
    })
    check(`${t}: "התוכנית שלי" opens the wizard, not a "בקרוב" page`, (await path()) === '/app/zone/plan' && w1.step === '1' && !w1.soon, w1.step)
    check(`${t}: step 1 asks one question: the yearly income goal from commissions, in shekels`, w1.fields === 1 && /יעד ההכנסה השנתי/.test(w1.q) && /עמלות/.test(w1.q) && w1.sign === '₪', w1)
    check(`${t}: a progress bar of four, "שלב 1 מתוך 4"`, w1.progress === 'שלב 1 מתוך 4' && w1.now === '1' && w1.max === '4' && w1.segs === 4, w1)
    check(`${t}: step 1 has "הבא" (48px at least) and no "חזרה"`, w1.next === 'הבא' && w1.nextH >= 48 && !w1.back, w1)
    check(`${t}: the field opens the numbers keyboard, is written left to right, has a name, and is 44px at least`, w1.mode === 'numeric' && w1.dir === 'ltr' && w1.named && w1.inputH >= 44, w1)
    check(`${t}: a short note says the plan is a planning tool and not a promise of income`, /כלי תכנון/.test(w1.note ?? '') && /לא הבטחה להכנסה/.test(w1.note ?? ''), w1.note)
    await next()
    check(`${t}: an empty field: "הבא" does not go on, and says why under the field`, (await stepNow()) === '1' && (await err('annualIncome')) === 'צריך להזין מספר' && (await page.evaluate(() => document.activeElement === document.querySelector('[data-field="annualIncome"] input'))), await err('annualIncome'))
    const cErr = await contrastOf(page, '[data-field="annualIncome"] .pl-error')
    check(`${t}: the reason reads clearly`, cErr !== null && cErr >= 4.5, cErr)
    await fill('annualIncome', '0')
    await next()
    check(`${t}: zero: "הבא" does not go on ("הסכום צריך להיות גדול מאפס")`, (await stepNow()) === '1' && (await err('annualIncome')) === 'הסכום צריך להיות גדול מאפס', await err('annualIncome'))
    await fill('annualIncome', 'abc-5')
    check(`${t}: letters and a minus sign are not taken: only figures`, (await val('annualIncome')) === '5', await val('annualIncome'))
    await fill('annualIncome', '600000')
    check(`${t}: the sum is written with a comma for thousands (600,000), and the reason is gone`, (await val('annualIncome')) === '600,000' && (await err('annualIncome')) === '', { v: await val('annualIncome'), e: await err('annualIncome') })
    for (const [name, sel, need] of [
      ['the question', '.pl-q', 3],
      ['the line under it', '.pl-lead', 4.5],
      ['"שלב 1 מתוך 4"', '[data-progress-text]', 4.5],
      ['the typed sum', '[data-field="annualIncome"] input', 4.5],
      ['the note', '[data-plan-note]', 4.5],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: step 1: ${name} reads clearly (${need} to 1 at least)`, c !== null && c >= need, c)
    }
    check(`${t}: step 1 does not scroll sideways`, (await sideways()) <= 0)
    await shot('1-step-income')
    await next()

    // =============================================================== step 2: the average commission
    check(`${t}: "הבא" with a good sum opens step 2 ("שלב 2 מתוך 4"): the average commission for a deal`, (await stepNow()) === '2' && (await page.evaluate(() => /עמלה הממוצעת/.test(document.querySelector('.pl-q').textContent) && document.querySelector('[data-progress-text]').textContent.replace(/\s+/g, ' ').trim() === 'שלב 2 מתוך 4' && document.querySelectorAll('[data-field]').length === 1 && !!document.querySelector('[data-act="plan-back"]'))))
    await next()
    check(`${t}: step 2, empty: does not go on`, (await stepNow()) === '2' && (await err('avgCommission')) === 'צריך להזין מספר')
    await fill('avgCommission', '0')
    await next()
    check(`${t}: step 2, a commission of zero is refused (it would divide by zero)`, (await stepNow()) === '2' && (await err('avgCommission')) === 'הסכום צריך להיות גדול מאפס')
    await fill('avgCommission', '30000')
    await shot('2-step-commission')
    await page.$eval('[data-act="plan-back"]', (b) => b.click())
    await wait(380)
    check(`${t}: "חזרה" goes back to step 1, and the sum that was typed is still there`, (await stepNow()) === '1' && (await val('annualIncome')) === '600,000')
    await next()
    check(`${t}: and forward again: the commission is still there`, (await stepNow()) === '2' && (await val('avgCommission')) === '30,000')
    await next()

    // =============================================================== step 3: the conversion rates, marked as examples
    const w3 = await page.evaluate(() => {
      const w = document.querySelector('[data-plan="wizard"]')
      const labels = [...w.querySelectorAll('.pl-label')].map((l) => l.textContent.trim())
      const steps = [...w.querySelectorAll('.pl-step')]
      return { step: w.dataset.step, labels, small: steps.filter((b) => b.getBoundingClientRect().height < 44 || b.getBoundingClientRect().width < 44).length, steps: steps.length, unnamed: steps.filter((b) => !b.getAttribute('aria-label')).length, text: w.innerText }
    })
    check(`${t}: step 3 asks the two simple questions about the conversion rates`, w3.step === '3' && same(w3.labels, ['מתוך כמה פגישות נסגרת עסקה אחת?', 'מתוך כמה הצגות נכס נקבעת פגישה אחת?']), w3.labels)
    check(`${t}: the two rates start with example values (5 and 3)`, (await val('meetingsPerDeal')) === '5' && (await val('showingsPerMeeting')) === '3')
    const exA = await example('meetingsPerDeal')
    const exB = await example('showingsPerMeeting')
    check(`${t}: each of them is marked clearly "ערך לדוגמה", to be changed to the agent's own`, /^ערך לדוגמה/.test(exA ?? '') && /לפי הנתונים שלך/.test(exA ?? '') && exA === exB, exA)
    check(`${t}: nothing calls the examples market data`, !/נתוני שוק|ממוצע בשוק|ממוצע ארצי|בענף/.test(w3.text))
    check(`${t}: the plus and minus buttons are 44px at least and each has a name`, w3.steps === 4 && w3.small === 0 && w3.unnamed === 0, w3)
    for (const [name, sel] of [
      ['a question of step 3', '.pl-label'],
      ['"ערך לדוגמה"', '[data-example="meetingsPerDeal"]'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly`, c !== null && c >= 4.5, c)
    }
    check(`${t}: step 3 does not scroll sideways`, (await sideways()) <= 0)
    await shot('3-step-rates')
    await fill('meetingsPerDeal', '0')
    await next()
    check(`${t}: a conversion rate of zero is refused ("המספר צריך להיות 1 לפחות")`, (await stepNow()) === '3' && (await err('meetingsPerDeal')) === 'המספר צריך להיות 1 לפחות', await err('meetingsPerDeal'))
    check(`${t}: once a rate was changed it is no longer marked an example; the other one still is`, (await example('meetingsPerDeal')) === null && /^ערך לדוגמה/.test((await example('showingsPerMeeting')) ?? ''))
    await fill('meetingsPerDeal', '1')
    check(`${t}: the minus button stops at 1`, await page.$eval('[data-field="meetingsPerDeal"] [data-step="minus"]', (b) => b.disabled))
    for (let i = 0; i < 4; i++) await page.$eval('[data-field="meetingsPerDeal"] [data-step="plus"]', (b) => b.click())
    await wait(200)
    check(`${t}: the plus button adds one each tap (1 -> 5)`, (await val('meetingsPerDeal')) === '5', await val('meetingsPerDeal'))
    await next()

    // =============================================================== step 4: recruits and work weeks
    const w4 = await page.evaluate(() => ({ step: document.querySelector('[data-plan="wizard"]').dataset.step, labels: [...document.querySelectorAll('.pl-label')].map((l) => l.textContent.trim()), next: document.querySelector('[data-act="plan-next"]').textContent.trim() }))
    check(`${t}: step 4 asks for the yearly recruiting goal and the work weeks in the year`, w4.step === '4' && w4.labels.length === 2 && /לגייס/.test(w4.labels[0]) && /שבועות עבודה/.test(w4.labels[1]) && w4.next === 'לתוכנית שלי', w4)
    check(`${t}: the work weeks start at 46, and the recruiting goal is empty (no number is made up)`, (await val('workWeeks')) === '46' && (await val('recruitsPerYear')) === '')
    await page.reload({ waitUntil: 'networkidle0' })
    await wait(500)
    check(`${t}: a refresh in the middle of the wizard: the same step, and everything typed is still there`, (await stepNow()) === '4' && (await val('workWeeks')) === '46' && (await stored())?.data?.modules?.plan?.inputs?.annualIncome === 600000)
    await next()
    check(`${t}: an empty recruiting goal: does not go on`, (await stepNow()) === '4' && (await err('recruitsPerYear')) === 'צריך להזין מספר')
    await fill('recruitsPerYear', '4')
    await fill('workWeeks', '0')
    await next()
    check(`${t}: zero work weeks are refused (they would divide by zero)`, (await stepNow()) === '4' && (await err('workWeeks')) === 'צריך שבוע עבודה אחד לפחות', await err('workWeeks'))
    await fill('workWeeks', '60')
    await next()
    check(`${t}: more than 52 weeks are refused`, (await stepNow()) === '4' && (await err('workWeeks')) === 'בשנה יש 52 שבועות לכל היותר', await err('workWeeks'))
    await fill('workWeeks', '46')
    check(`${t}: step 4 does not scroll sideways`, (await sideways()) <= 0)
    await shot('4-step-recruits')
    await next()
    await wait(500)

    // =============================================================== 2. the goals
    const WANT = { deals: { week: '0.4', month: '1.7', year: '20' }, meetings: { week: '2.2', month: '8.3', year: '100' }, showings: { week: '6.5', month: '25', year: '300' }, recruits: { week: '0.1', month: '0.3', year: '4' } }
    check(`${t}: the last "הבא" opens the goals`, (await page.evaluate(() => !!document.querySelector('[data-plan="result"]') && !document.querySelector('[data-plan="wizard"]'))))
    const g1 = await goals()
    check(`${t}: four cards (עסקאות, פגישות, הצגות נכס, גיוסים), each with the goal for a week, a month and a year, as the formulas give`, same(g1, WANT), g1)
    const res = await page.evaluate(() => {
      const root = document.querySelector('[data-plan="result"]')
      const cards = [...root.querySelectorAll('[data-goal]')]
      const nums = [...root.querySelectorAll('.pl-num')]
      const hows = cards.map((c) => c.querySelector('[data-act="how"]'))
      return {
        titles: cards.map((c) => c.querySelector('h2').textContent.trim()),
        head: root.querySelector('.pl-head p').textContent.replace(/\s+/g, ' ').trim(),
        hows: hows.map((b) => b.textContent.trim()),
        howSmall: hows.filter((b) => b.getBoundingClientRect().height < 44).length,
        howAbove: cards.every((c) => c.querySelector('[data-act="how"]').getBoundingClientRect().bottom <= c.querySelector('.pl-big').getBoundingClientRect().top + 1),
        closed: hows.every((b) => b.getAttribute('aria-expanded') === 'false') && cards.every((c) => c.querySelector('[data-how]').hidden),
        numLtr: nums.every((n) => getComputedStyle(n).direction === 'ltr' && getComputedStyle(n).unicodeBidi === 'isolate' && getComputedStyle(n).whiteSpace === 'nowrap'),
        numOut: nums.filter((n) => n.getBoundingClientRect().left < 0 || n.getBoundingClientRect().right > innerWidth + 0.5).length,
        cut: [...root.querySelectorAll('h1, h2, p, dd, dt, .pl-row-label, .pl-row-val, button')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim().slice(0, 24)),
        note: root.querySelector('[data-plan-note]')?.textContent.trim(),
        rows: [...root.querySelectorAll('[data-input]')].map((r) => [r.dataset.input, r.querySelector('.pl-row-val')?.textContent.trim()]),
        rowSmall: [...root.querySelectorAll('[data-act="edit"]')].filter((b) => b.getBoundingClientRect().height < 44).length,
        text: root.innerText,
      }
    })
    check(`${t}: the cards are עסקאות, פגישות, הצגות נכס, גיוסים`, same(res.titles, ['עסקאות', 'פגישות', 'הצגות נכס', 'גיוסים']), res.titles)
    check(`${t}: above each number there is "איך חישבנו" (44px at least), closed until it is tapped`, res.hows.every((x) => x === 'איך חישבנו') && res.howSmall === 0 && res.howAbove && res.closed, res)
    check(`${t}: the numbers do not break in the right-to-left page: each is written left to right, on one line, inside the screen`, res.numLtr && res.numOut === 0 && /₪600,000/.test(res.head), { ltr: res.numLtr, out: res.numOut, head: res.head })
    check(`${t}: nothing on the goals screen is cut, and it does not scroll sideways`, res.cut.length === 0 && (await sideways()) <= 0, res.cut)
    check(`${t}: the agent's six numbers are listed as typed`, same(res.rows, [['annualIncome', '₪600,000'], ['avgCommission', '₪30,000'], ['meetingsPerDeal', '5'], ['showingsPerMeeting', '3'], ['recruitsPerYear', '4'], ['workWeeks', '46']]) && res.rowSmall === 0, res.rows)
    check(`${t}: the rate that was never changed is still marked "ערך לדוגמה" on the goals screen; the changed one is not`, /^ערך לדוגמה/.test((await example('showingsPerMeeting')) ?? '') && (await example('meetingsPerDeal')) === null)
    check(`${t}: the note is on the goals screen too: a planning tool, not a promise of income`, /כלי תכנון/.test(res.note ?? '') && /לא הבטחה להכנסה/.test(res.note ?? ''), res.note)
    check(`${t}: no dashes, no promise and no market claim in the words`, !/[–—]/.test(res.text) && !/מובטח|מבטיחים|נתוני שוק/.test(res.text))
    for (const [name, sel, need] of [
      ['the title', '.pl-head h1', 3],
      ['the line under it', '.pl-head p', 4.5],
      ['a card’s name', '.pl-card h2', 4.5],
      ['the big number', '.pl-big', 3],
      ['its unit', '.pl-week span', 4.5],
      ['"בחודש"', '.pl-spread dt', 4.5],
      ['a month’s number', '.pl-spread dd', 4.5],
      ['"איך חישבנו"', '[data-act="how"]', 4.5],
      ['a row’s name', '.pl-row-label', 4.5],
      ['a row’s number', '.pl-row-val', 4.5],
      ['the note', '[data-plan-note]', 4.5],
      ['"התחלה מחדש"', '[data-act="plan-reset"]', 4.5],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: goals: ${name} reads clearly (${need} to 1 at least)`, c !== null && c >= need, c)
    }
    await page.evaluate(() => window.scrollTo(0, 0))
    await shot('5-result')

    // "איך חישבנו": the formula in plain words, with the agent's own numbers
    const how = {}
    for (const id of ['deals', 'meetings', 'showings', 'recruits']) {
      await page.$eval(`[data-goal="${id}"] [data-act="how"]`, (b) => b.click())
      await wait(260)
      how[id] = await page.evaluate((id) => {
        const c = document.querySelector(`[data-goal="${id}"]`)
        const p = c.querySelector('[data-how]')
        return { open: c.querySelector('[data-act="how"]').getAttribute('aria-expanded') === 'true' && !p.hidden, words: [...p.querySelectorAll('li span')].map((s) => s.textContent.trim()), sums: [...p.querySelectorAll('.pl-eq')].map((s) => s.textContent.trim()), dir: [...p.querySelectorAll('.pl-eq')].every((s) => getComputedStyle(s).direction === 'ltr'), out: [...p.querySelectorAll('.pl-eq')].filter((s) => s.getBoundingClientRect().left < 0 || s.getBoundingClientRect().right > innerWidth + 0.5).length }
      }, id)
    }
    check(`${t}: עסקאות: "יעד הכנסה שנתי חלקי עמלה ממוצעת לעסקה = מספר העסקאות בשנה", with 600,000 ÷ 30,000 = 20`, how.deals.open && /^יעד הכנסה שנתי חלקי עמלה ממוצעת לעסקה = מספר העסקאות בשנה/.test(how.deals.words[0]) && same(how.deals.sums, ['600,000 ÷ 30,000 = 20', '20 ÷ 12 = 1.7', '20 ÷ 46 = 0.4']), how.deals)
    check(`${t}: פגישות: deals times meetings for a deal (20 × 5 = 100), then a month and a week`, how.meetings.open && /כפול/.test(how.meetings.words[0]) && same(how.meetings.sums, ['20 × 5 = 100', '100 ÷ 12 = 8.3', '100 ÷ 46 = 2.2']), how.meetings)
    check(`${t}: הצגות נכס: meetings times showings for a meeting (100 × 3 = 300)`, how.showings.open && same(how.showings.sums, ['100 × 3 = 300', '300 ÷ 12 = 25', '300 ÷ 46 = 6.5']), how.showings)
    check(`${t}: גיוסים: the number that was typed, with no sum made of it (4), then a month and a week`, how.recruits.open && /בלי חישוב/.test(how.recruits.words[0]) && same(how.recruits.sums, ['4', '4 ÷ 12 = 0.3', '4 ÷ 46 = 0.1']), how.recruits)
    check(`${t}: every sum is written left to right and stays inside the screen`, Object.values(how).every((h) => h.dir && h.out === 0) && (await sideways()) <= 0)
    for (const [name, sel] of [
      ['the words of a formula', '[data-how="deals"] li span'],
      ['the sum of a formula', '[data-how="deals"] .pl-eq'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly`, c !== null && c >= 4.5, c)
    }
    await shot('6-result-how', '[data-goal="deals"]')
    await page.$eval('[data-goal="deals"] [data-act="how"]', (b) => b.click())
    await wait(200)
    check(`${t}: a second tap on "איך חישבנו" closes it`, await page.$eval('[data-goal="deals"] [data-how]', (p) => p.hidden))

    // =============================================================== 3. a tap on a number opens it, and the goals follow at once
    await page.$eval('[data-input="annualIncome"] [data-act="edit"]', (b) => b.click())
    await wait(300)
    check(`${t}: a tap on a row opens it for a change, with the cursor in it`, await page.evaluate(() => document.activeElement === document.querySelector('[data-input="annualIncome"] input') && document.activeElement.value === '600,000'))
    await fill('annualIncome', '500000')
    const g2 = await goals()
    check(`${t}: the goals change at once, with no button: 500,000 / 30,000 is 16.7, so 17 deals (rounded up), 85 meetings, 255 showings`, g2.deals.year === '17' && g2.meetings.year === '85' && g2.showings.year === '255' && g2.deals.week === '0.4' && g2.meetings.week === '1.8' && g2.recruits.year === '4', g2)
    await page.$eval('[data-goal="deals"] [data-act="how"]', (b) => b.click())
    await wait(220)
    check(`${t}: and the formula says that it was rounded up (16.7 → 17)`, (await page.$eval('[data-goal="deals"] [data-how] .pl-eq', (s) => s.textContent.trim())) === '500,000 ÷ 30,000 = 16.7 → 17')
    await page.$eval('[data-goal="deals"] [data-act="how"]', (b) => b.click())
    await fill('annualIncome', '')
    const g3 = await goals()
    check(`${t}: an emptied field while editing: a reason under it, and the goals keep the last good number (no "NaN", no "Infinity")`, (await err('annualIncome')) === 'צריך להזין מספר' && same(g3, g2) && !/NaN|Infinity|undefined|null/.test(await page.$eval('[data-plan="result"]', (r) => r.innerText)), g3)
    await fill('annualIncome', '0')
    check(`${t}: a zero while editing is not kept either`, (await err('annualIncome')) === 'הסכום צריך להיות גדול מאפס' && (await stored()).data.modules.plan.inputs.annualIncome === 500000)
    await page.$eval('[data-input="annualIncome"] [data-act="edit-done"]', (b) => b.click())
    await wait(250)
    check(`${t}: "סיום" closes the row on the last good number`, (await page.$eval('[data-input="annualIncome"] .pl-row-val', (v) => v.textContent.trim())) === '₪500,000')
    await page.$eval('[data-input="showingsPerMeeting"] [data-act="edit"]', (b) => b.click())
    await wait(250)
    await page.$eval('[data-input="showingsPerMeeting"] [data-step="plus"]', (b) => b.click())
    await wait(200)
    const g4 = await goals()
    check(`${t}: a rate can be changed with plus and minus too, and the goals follow (85 × 4 = 340 showings); it is then no longer "an example"`, g4.showings.year === '340' && (await example('showingsPerMeeting')) === null, g4.showings)
    await page.keyboard.press('Escape')
    await wait(250)

    // =============================================================== 4. kept after a refresh, through the zone's one data layer
    await page.reload({ waitUntil: 'networkidle0' })
    await wait(600)
    const g5 = await goals()
    const env = await stored()
    check(`${t}: after a refresh the goals and the numbers are as they were left`, same(g5, g4) && (await page.$eval('[data-input="annualIncome"] .pl-row-val', (v) => v.textContent.trim())) === '₪500,000', g5.deals)
    check(`${t}: the plan is kept inside the zone's own data (with its version number), marked as demo data`, env?.version === SCHEMA_NOW && env.demo === true && env.data.modules.plan.demo === true && env.data.modules.plan.done === true && same(env.data.modules.plan.inputs, { annualIncome: 500000, avgCommission: 30000, meetingsPerDeal: 5, showingsPerMeeting: 4, recruitsPerYear: 4, workWeeks: 46 }), env?.data?.modules?.plan)
    check(`${t}: only what was typed is kept, never the computed goals`, !/deals|meetings"|showings"|week|month/.test(JSON.stringify({ ...env.data.modules.plan, inputs: 0 })))
    const keysAfter = await keys()
    check(`${t}: no new place of keeping was added: the browser holds the same keys as before the plan (plus the zone's one key)`, keysAfter.filter((k) => !keysBefore.includes(k)).every((k) => k === 'nadlanup-zone'), keysAfter.filter((k) => !keysBefore.includes(k)))

    // =============================================================== 5. "צפייה כמנהל": the same plan, the agent's data, read only
    await page.$eval('[data-role-switch] button[data-role="manager"]', (b) => b.click())
    await wait(600)
    // since prompt 20 "צוות" is the team itself: the way to the plan goes through the agent's card
    const teamAt = await page.evaluate(() => location.pathname.replace(/^.*\/green/, ''))
    await page.$eval('[data-agent="b1"] [data-act="open-agent"]', (a) => a.click())
    await wait(600)
    const toPlan = await page.evaluate(() => ({ link: document.querySelector('[data-act="agent-plan"]')?.textContent.trim() ?? '', h: Math.round(document.querySelector('[data-act="agent-plan"]')?.getBoundingClientRect().height ?? 0) }))
    check(`${t}: in the manager's view, "צוות" has the way to the agent's plan (through the agent's card)`, teamAt === '/app/zone/team' && /^לתוכנית המלאה/.test(toPlan.link) && toPlan.h >= 44, toPlan)
    await page.$eval('[data-act="agent-plan"]', (a) => a.click())
    await wait(600)
    const mg = await page.evaluate(() => {
      const s = document.querySelector('[data-plan-screen]')
      return { view: s?.dataset.view, note: s?.querySelector('[data-plan="viewer"]')?.textContent.replace(/\s+/g, ' ').trim() ?? '', inputs: s?.querySelectorAll('input').length, edits: s?.querySelectorAll('[data-act="edit"], [data-act="plan-reset"], [data-act="plan-next"]').length, rows: s?.querySelectorAll('.pl-row.is-read').length, hows: s?.querySelectorAll('[data-act="how"]').length }
    })
    check(`${t}: the plan screen opens for a manager too (it is not sent away)`, (await path()) === '/app/zone/plan' && mg.view === 'manager', await path())
    check(`${t}: it shows the agent's own goals and numbers`, same(await goals(), g4) && mg.rows === 6, mg)
    check(`${t}: a line says that this is the manager's view and that the data stays the agent's`, /צפייה כמנהל/.test(mg.note) && /נשארים של הסוכן/.test(mg.note), mg.note)
    check(`${t}: a manager cannot change it from here: no fields, no edit, no "התחלה מחדש"; "איך חישבנו" still opens`, mg.inputs === 0 && mg.edits === 0 && mg.hows === 4, mg)
    const cNote = await contrastOf(page, '[data-plan="viewer"]')
    check(`${t}: the manager's line reads clearly`, cNote !== null && cNote >= 4.5, cNote)
    check(`${t}: the manager's view does not scroll sideways, and the agent's data was not touched`, (await sideways()) <= 0 && same((await stored()).data.modules.plan.inputs, env.data.modules.plan.inputs))
    await shot('7-manager-view')
    await page.$eval('[data-role-switch] button[data-role="agent"]', (b) => b.click())
    await wait(500)
    await go('/app/zone/plan')
    check(`${t}: back in the agent's view the plan can be changed again`, (await page.evaluate(() => document.querySelectorAll('[data-act="edit"]').length === 6 && !!document.querySelector('[data-act="plan-reset"]') && !document.querySelector('[data-plan="viewer"]'))))

    // =============================================================== 6. "התחלה מחדש", with a yes before anything is wiped
    await page.$eval('[data-act="plan-reset"]', (b) => b.click())
    await page.waitForSelector('[data-plan="confirm"]', { visible: true, timeout: 5000 }).catch(() => {})
    await wait(350)
    const ask = await page.evaluate(() => {
      const c = document.querySelector('[data-plan="confirm"]')
      return { text: c?.innerText ?? '', yes: c?.querySelector('[data-act="reset-yes"]')?.textContent.trim(), no: c?.querySelector('[data-act="reset-no"]')?.textContent.trim(), small: [...(c?.querySelectorAll('button') ?? [])].filter((b) => b.getBoundingClientRect().height < 44).length, still: !!document.querySelector('[data-plan="result"]') }
    })
    check(`${t}: "התחלה מחדש" asks first, and says what will be wiped and that it cannot be undone`, /יימחקו/.test(ask.text) && /אי אפשר לבטל/.test(ask.text) && ask.yes === 'כן, להתחיל מחדש' && ask.no === 'ביטול' && ask.small === 0 && ask.still, ask)
    check(`${t}: nothing was wiped by the question itself`, (await stored()).data.modules.plan.done === true)
    for (const [name, sel] of [
      ['the question', '[data-plan="confirm"] p'],
      ['"כן, להתחיל מחדש"', '[data-act="reset-yes"]'],
      ['"ביטול"', '[data-act="reset-no"]'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly`, c !== null && c >= 4.5, c)
    }
    await shot('8-reset-confirm')
    await page.$eval('[data-act="reset-no"]', (b) => b.click())
    await wait(450)
    check(`${t}: "ביטול" keeps the plan as it is`, same(await goals(), g4) && (await stored()).data.modules.plan.inputs.annualIncome === 500000)
    await page.$eval('[data-act="plan-reset"]', (b) => b.click())
    await page.waitForSelector('[data-plan="confirm"]', { visible: true, timeout: 5000 }).catch(() => {})
    await wait(300)
    await page.$eval('[data-act="reset-yes"]', (b) => b.click())
    await wait(600)
    const after = await stored()
    check(`${t}: "כן" wipes the plan and opens the wizard from step 1, empty`, (await stepNow()) === '1' && (await val('annualIncome')) === '' && after.data.modules.plan === undefined, after.data.modules)
    check(`${t}: only the plan was wiped: the rest of the zone's data is as it was`, after.version === SCHEMA_NOW && after.data.role === 'agent' && after.data.agents.length === env.data.agents.length)
    await fill('annualIncome', '100000')
    await next()
    await fill('avgCommission', '20000')
    await next()
    check(`${t}: after a new start the two rates are examples again, and marked so`, (await val('meetingsPerDeal')) === '5' && /^ערך לדוגמה/.test((await example('meetingsPerDeal')) ?? '') && /^ערך לדוגמה/.test((await example('showingsPerMeeting')) ?? ''))
    // a manager, while the agent has not finished the wizard
    await page.$eval('[data-role-switch] button[data-role="manager"]', (b) => b.click())
    await wait(500)
    await go('/app/zone/plan')
    check(`${t}: a manager, before the agent finished the wizard: a clear empty screen, not the agent's wizard`, (await page.evaluate(() => !!document.querySelector('[data-plan="empty"]') && !document.querySelector('[data-plan="wizard"]') && document.querySelectorAll('[data-plan-screen] input').length === 0)))

    check(`${t}: no errors in the page`, errors.length === 0, errors.slice(0, 3))
    await page.close()
  }
}

// =============================================================== the sums themselves (src/zone/plan/planMath.ts, as it is)
const M = await import('../src/zone/plan/planMath.ts')
const flat = (r) => [r.deals, r.meetings, r.showings, r.recruits].flatMap((g) => [g.year, g.month, g.week])
const sound = (r) => flat(r).every((v) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0))
const base = { annualIncome: 600000, avgCommission: 30000, meetingsPerDeal: 5, showingsPerMeeting: 3, recruitsPerYear: 4, workWeeks: 46 }
const calc = (over) => M.computePlan({ ...base, ...over })
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)

check('sums: the plain case: 600,000 / 30,000 = 20 deals, x 5 = 100 meetings, x 3 = 300 showings, 4 recruits', eq(calc({}), { deals: { year: 20, month: 1.7, week: 0.4 }, meetings: { year: 100, month: 8.3, week: 2.2 }, showings: { year: 300, month: 25, week: 6.5 }, recruits: { year: 4, month: 0.3, week: 0.1 } }), calc({}))
check('sums: a deal is whole: 500,000 / 30,000 = 16.7 is 17 deals; 1 / 30,000 is 1 deal', calc({ annualIncome: 500000 }).deals.year === 17 && calc({ annualIncome: 1 }).deals.year === 1)
check('sums: a month is the year / 12, a week is the year / the work weeks', calc({ workWeeks: 50 }).deals.week === 0.4 && calc({ workWeeks: 20 }).deals.week === 1 && calc({ workWeeks: 20 }).meetings.month === 8.3)
for (const [name, over] of [
  ['an income goal of zero', { annualIncome: 0 }],
  ['an empty income goal', { annualIncome: null }],
  ['a commission of zero (division by zero)', { avgCommission: 0 }],
  ['an empty commission', { avgCommission: null }],
]) {
  const r = calc(over)
  check(`sums: ${name}: no deals, meetings or showings are given (and no Infinity or NaN); the recruits stand`, sound(r) && r.deals.year === null && r.meetings.year === null && r.showings.year === null && r.deals.week === null && r.recruits.year === 4, r)
}
const z1 = calc({ meetingsPerDeal: 0 })
check('sums: a conversion rate of zero (meetings for a deal): the deals stand, the meetings and the showings are not given', sound(z1) && z1.deals.year === 20 && z1.meetings.year === null && z1.showings.year === null, z1)
const z2 = calc({ showingsPerMeeting: 0 })
check('sums: a conversion rate of zero (showings for a meeting): the deals and the meetings stand, the showings are not given', sound(z2) && z2.meetings.year === 100 && z2.showings.year === null, z2)
const z3 = calc({ workWeeks: 0 })
check('sums: zero work weeks (division by zero): the year and the month stand, the week is not given', sound(z3) && z3.deals.year === 20 && z3.deals.month === 1.7 && z3.deals.week === null && z3.recruits.week === null, z3)
const z4 = calc({ recruitsPerYear: 0 })
check('sums: a recruiting goal of zero is a goal: 0 a year, a month and a week', eq(z4.recruits, { year: 0, month: 0, week: 0 }), z4.recruits)
check('sums: an empty recruiting goal is not given, and touches nothing else', calc({ recruitsPerYear: null }).recruits.year === null && calc({ recruitsPerYear: null }).deals.year === 20)
for (const [name, over] of [
  ['a negative number', { annualIncome: -5, avgCommission: -1, meetingsPerDeal: -2, workWeeks: -4, recruitsPerYear: -1 }],
  ['not a number at all', { annualIncome: NaN, avgCommission: Infinity, meetingsPerDeal: 'x', showingsPerMeeting: undefined, workWeeks: '46', recruitsPerYear: {} }],
  ['everything empty', { annualIncome: null, avgCommission: null, meetingsPerDeal: null, showingsPerMeeting: null, recruitsPerYear: null, workWeeks: null }],
  ['numbers over the limit', { annualIncome: 1e12, avgCommission: 1e9, workWeeks: 400 }],
]) {
  const r = calc(over)
  check(`sums: ${name}: every figure is a sound number or "not given", never Infinity, NaN or a negative`, sound(r), r)
}
const huge = calc({ annualIncome: 99999999, avgCommission: 1, meetingsPerDeal: 999, showingsPerMeeting: 999 })
check('sums: the largest numbers a field takes still give whole, sound numbers', sound(huge) && Number.isSafeInteger(huge.showings.year), huge.showings)
check('sums: what is typed: "600,000" and " 600 000 " are 600000; empty, letters, a minus and a point are not a number', M.parseWhole('600,000') === 600000 && M.parseWhole(' 600 000 ') === 600000 && M.parseWhole('') === null && M.parseWhole('abc') === null && M.parseWhole('-5') === null && M.parseWhole('1.5') === null && M.parseWhole(null) === null)
check('sums: the reasons: empty, zero where it divides, and a rate under 1 are refused; a recruiting goal of 0 is fine', M.fieldError('annualIncome', null) !== null && M.fieldError('avgCommission', 0) !== null && M.fieldError('meetingsPerDeal', 0) !== null && M.fieldError('showingsPerMeeting', 0) !== null && M.fieldError('workWeeks', 0) !== null && M.fieldError('workWeeks', 53) !== null && M.fieldError('recruitsPerYear', 0) === null && M.fieldError('workWeeks', 46) === null)
check('sums: a number is written with a comma for thousands and one figure after the point at most', M.formatNumber(1234567) === '1,234,567' && M.formatNumber(0.4) === '0.4' && M.formatNumber(25) === '25' && M.formatNumber(1000.04) === '1,000' && M.formatNumber(null) === '')
check('sums: the default work weeks are 46, and the two rates are examples (5 and 3)', M.DEFAULT_WEEKS === 46 && M.emptyInputs().workWeeks === 46 && M.emptyInputs().meetingsPerDeal === 5 && M.emptyInputs().showingsPerMeeting === 3 && M.emptyInputs().annualIncome === null && M.emptyInputs().recruitsPerYear === null)
const np = M.normalizePlan({ step: 9, done: true, inputs: { annualIncome: 'x', avgCommission: 30000, workWeeks: -3 } })
check('sums: a broken kept plan is read safely: it is never "done" with a missing number, and the step stays inside the wizard', np.done === false && np.step === 3 && np.inputs.annualIncome === null && np.inputs.workWeeks === 46 && np.demo === true && M.normalizePlan('junk').done === false && M.normalizePlan(null).step === 0, np)

// =============================================================== the code itself
const zoneFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? zoneFiles(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))
const files = zoneFiles('src/zone')
const touching = files.filter((f) => /localStorage|sessionStorage|indexedDB/.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')))
check('code: the plan is kept through src/zone/data/store.ts only: no other file of the zone touches the browser storage', eq(touching, ['src/zone/data/store.ts']), touching)
const schema = readFileSync('src/zone/data/schema.ts', 'utf8')
check('code: the data has a version (2 since this prompt, raised by later ones), with a step that carries version 1 forward', /export const SCHEMA_VERSION = \d+\b/.test(schema) && /1: \(old\) =>/.test(schema))
const math = readFileSync('src/zone/plan/planMath.ts', 'utf8')
check('code: the sums import nothing and call no outside service (no AI, no network)', !/^import /m.test(math) && !/fetch\(|XMLHttpRequest|openai|anthropic/i.test(math + readFileSync('src/zone/plan/PlanScreen.tsx', 'utf8')))
check('code: the example rates are said to be examples and not market data', /EXAMPLES ONLY/.test(math) && /not[\s*]+market data/.test(math))
check('code: no dashes in the words of the plan', !['src/zone/plan/PlanScreen.tsx', 'src/zone/plan/planMath.ts'].some((f) => /['"`>][^'"`<\n]*[–—]/.test(readFileSync(f, 'utf8'))))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed}/${results.length} passed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
await browser.close().catch(() => {})
process.exit(failed ? 1 : 0)
