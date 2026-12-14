// Prompt 20 (Itzik 3.12.2026): the managers' screen "צוות" in the agent zone.
// On a computer and on a phone (390px), by day and by night:
// 1. "צוות": a card for every agent with name, city, the state of the week and the percent against what was expected.
// 2. the state is an open sum: green from 80, yellow 50 to 79, red under 50, grey "עוד אין תוכנית", grey "השבוע התחיל"
//    on Sunday and Monday, a goal of zero left out and never divided by.
// 3. "איך חישבנו" above every card: the formula and that agent's numbers.
// 4. a small summary of the team at the top, with no blaming words ("צריך חיזוק").
// 5. the card of an agent: the plan for reading only, the four bars of the week, the week's records by day and kind,
//    never the agent's note.
// 6. "הודעה לסוכן": up to 150 characters, dated, no phone numbers; it shows on that agent's home until "קראתי", and
//    the history stays for the manager. An agent never sees a message that was written to another agent.
// 7. at least four example agents in different states, all marked as demo.
// 8. kept through src/zone/data/store.ts only, version 4, with a step from version 3 that keeps the plan and the records.
// The clock of the page is set by the check, so every day of the week (and the turn of a year) is looked at.
// Usage: node scripts/prompt20-check.mjs [outDir]     (BASE_GREEN overrides the address)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
// the version of the zone's data is read from the code, so this check does not break when the version is raised
const SCHEMA_NOW = Number((await import('node:fs')).readFileSync(new URL('../src/zone/data/schema.ts', import.meta.url), 'utf8').match(/export const SCHEMA_VERSION = (\d+)/)[1])

const M = await import('../src/zone/activity/activityMath.ts')
const P = await import('../src/zone/plan/planMath.ts')
const T = await import('../src/zone/team/teamMath.ts')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-20'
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
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'
const ME = 'b1'
const BAD_WORDS = /מעקב|פיקוח|ביצועים|לא עומד|נכשל|כישלון|איחור/
const AGENTS = [
  { id: 'demo-a1', name: 'נועם שגיא', city: 'נתניה', role: 'agent', demo: true },
  { id: 'demo-a2', name: 'טל אברהמי', city: 'חיפה', role: 'agent', demo: true },
  { id: 'demo-a3', name: 'עדי מזרחי', city: 'ראשון לציון', role: 'agent', demo: true },
  { id: 'demo-a4', name: 'שחר לוין', city: 'באר שבע', role: 'agent', demo: true },
]
const inputsOf = (annualIncome, avgCommission, recruitsPerYear) => ({ annualIncome, avgCommission, meetingsPerDeal: 5, showingsPerMeeting: 3, recruitsPerYear, workWeeks: 46 })
// the example plans of the demo, as they are written in src/zone/data/schema.ts (seedTeam)
const DEMO_INPUTS = { 'demo-a1': inputsOf(600000, 30000, 4), 'demo-a2': inputsOf(480000, 24000, 0), 'demo-a3': inputsOf(900000, 30000, 2) }
const weeklyOf = (inputs) => {
  const g = P.computePlan(inputs)
  return { meeting: g.meetings.week, showing: g.showings.week, deal: g.deals.week, recruit: g.recruits.week }
}
/** what the screen must show for an example agent on a weekday (0 is Sunday) */
const demoStatus = (id, weekday) => {
  const goals = DEMO_INPUTS[id] ? weeklyOf(DEMO_INPUTS[id]) : null
  return T.weekStatus({ planDone: !!goals, weekday, goals, counts: T.demoCounts(goals, weekday, T.DEMO_PACE[id]) })
}
const MY_PLAN = { demo: true, step: 3, done: true, inputs: inputsOf(600000, 30000, 0), example: { meetingsPerDeal: false, showingsPerMeeting: false }, updatedAt: 1 }
const MY_WEEKLY = weeklyOf(MY_PLAN.inputs)
const SECRET = 'הערה פרטית של הסוכן'
const entry = (id, type, date, note = '') => ({ id, type, date, note, agentId: ME, demo: true, createdAt: Number(id.replace(/\D/g, '')) || 1 })
const at = (y, m, d) => new Date(y, m - 1, d, 12, 0, 0).getTime()
const THURSDAY = at(2026, 12, 3)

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
      // the page's clock: the check writes the moment under "p20-now", and time goes on from there
      const Real = Date
      const set = () => {
        try {
          return Number(localStorage.getItem('p20-now') || 0)
        } catch {
          return 0
        }
      }
      const base = Real.now()
      const now = () => (set() ? set() + (Real.now() - base) : Real.now())
      class Fake extends Real {
        constructor(...a) {
          if (a.length === 0) super(now())
          else super(...a)
        }
        static now() {
          return now()
        }
      }
      window.Date = Fake
    })
    await page.setViewport(dev.vp)
    await page.goto(green + '/', { waitUntil: 'load' })
    await page.evaluate(
      (m, p) => {
        localStorage.clear()
        localStorage.setItem('nadlanup-demo-v1', '1')
        localStorage.setItem('nadlanup-preview-v1', p)
        localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 }))
        localStorage.setItem('nadlanup-member-v1', 'office')
      },
      mode,
      PREVIEW,
    )
    const shot = async (name, sel) => {
      if (sel) await page.$eval(sel, (el) => el.scrollIntoView({ block: 'start', behavior: 'instant' })).catch(() => {})
      else await page.evaluate(() => window.scrollTo(0, 0))
      await wait(350)
      await page.screenshot({ path: `${out}/${d}-${mode}-${name}.png` })
    }
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const path = () => page.evaluate(() => (location.pathname + location.search).replace(/^.*\/green/, ''))
    const go = async (p) => {
      await page.goto(green + p, { waitUntil: 'networkidle0' })
      await wait(450)
    }
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('nadlanup-zone') ?? 'null'))
    const click = async (sel, ms = 420) => {
      await page.$eval(sel, (b) => b.click())
      await wait(ms)
    }
    const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
    const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null, sel)
    const setNow = (ms) => page.evaluate((v) => localStorage.setItem('p20-now', String(v)), ms)
    /** writes the zone's data as the store keeps it, so the next page opens on it */
    const seedZone = (modules, role = 'manager', version = 4) =>
      page.evaluate((env) => localStorage.setItem('nadlanup-zone', JSON.stringify(env)), { version, demo: true, savedAt: 1, data: { role, agents: AGENTS, modules } })
    const cards = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-team-screen] [data-agent]')].map((c) => ({
          id: c.dataset.agent,
          light: c.dataset.light,
          name: c.querySelector('.tm-card-who strong')?.textContent.trim(),
          city: c.querySelector('.tm-card-who small')?.textContent.trim(),
          pill: c.querySelector('.tm-pill')?.textContent.trim(),
          pct: c.querySelector('[data-team-pct]')?.dataset.teamPct ?? null,
          pctText: c.querySelector('.tm-pct-num')?.textContent.trim() ?? null,
          bar: c.querySelector('.tm-bar')?.getAttribute('aria-valuenow') ?? null,
          demo: !!c.querySelector('[data-demo-agent]'),
          howFirst: c.querySelector('[data-act="how"]').getBoundingClientRect().bottom <= c.querySelector('[data-act="open-agent"]').getBoundingClientRect().top + 1,
        })),
      )
    const typeMsg = async (value) => {
      await page.focus('[data-msg-text]')
      await page.keyboard.down('Control')
      await page.keyboard.press('KeyA')
      await page.keyboard.up('Control')
      await page.keyboard.press('Backspace')
      if (value) await page.keyboard.type(value)
      await wait(180)
    }
    const messages = async () => (await stored())?.data?.modules?.team?.messages ?? []

    // ============================================================ 1. the team on a Thursday, as the demo opens
    await setNow(THURSDAY)
    await go('/app/zone')
    await click('[data-role="manager"]', 700)
    check(`${t}: "צפייה כמנהל" opens the screen "צוות"`, (await path()) === '/app/zone/team' && (await text('[data-team-screen] h1')) === 'צוות' && !(await has('[data-soon]')), await path())
    let list = await cards()
    check(`${t}: a card for every agent: the one who is signed in and the four example agents, with name and city`, eq(list.map((c) => c.id), [ME, ...AGENTS.map((a) => a.id)]) && list.every((c) => c.name && c.city) && list[0].name === 'מאיה לנדאו' && eq(list.slice(1).map((c) => [c.name, c.city]), AGENTS.map((a) => [a.name, a.city])), list.map((c) => c.name))
    check(`${t}: the example shows four different states: green, yellow, red and "עוד אין תוכנית"`, eq(list.map((c) => c.light), ['no-plan', 'green', 'yellow', 'red', 'no-plan']), list.map((c) => c.light))
    check(`${t}: every agent of the example is marked as demo`, list.every((c) => c.demo))
    check(`${t}: each state comes with words, not with a colour alone ("צריך חיזוק" for red, never a blame)`, eq(list.map((c) => c.pill), ['עוד אין תוכנית', 'בקצב טוב', 'בדרך, עוד קצת', 'צריך חיזוק', 'עוד אין תוכנית']), list.map((c) => c.pill))
    for (const id of ['demo-a1', 'demo-a2', 'demo-a3']) {
      const want = demoStatus(id, 4)
      const c = list.find((x) => x.id === id)
      check(`${t}: ${id}: the percent on the card (${c.pctText}) is the sum of the open formula, and the bar carries the same number`, Number(c.pct) === want.percent && c.pctText === `${want.percent}%` && Number(c.bar) === want.percent && c.light === want.light, { card: c.pct, want: want.percent })
    }
    check(`${t}: an agent without a plan gets no percent and no bar: it is not counted as red`, list.filter((c) => c.light === 'no-plan').every((c) => c.pct === null && c.bar === null))
    check(`${t}: "איך חישבנו" stands above every card`, list.every((c) => c.howFirst))
    check(`${t}: the summary of the team at the top: "1 ירוק, 1 צהוב, 1 אדום, 2 עוד אין תוכנית"`, (await text('[data-team-sum]')) === '1 ירוק, 1 צהוב, 1 אדום, 2 עוד אין תוכנית', await text('[data-team-sum]'))
    const bodyText = await text('[data-team-screen]')
    check(`${t}: no blaming or supervising words on the screen`, !BAD_WORDS.test(bodyText), bodyText.match(BAD_WORDS)?.[0])
    check(`${t}: the screen does not scroll sideways`, (await sideways()) <= 0, await sideways())
    const sizes = await page.evaluate(() => [...document.querySelectorAll('[data-team-screen] :is([data-act="how"], [data-act="open-agent"])')].map((b) => Math.round(Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height))))
    check(`${t}: every button of the cards is at least 44px for a finger`, sizes.length === 10 && sizes.every((s) => s >= 44), sizes)
    if (!phone) {
      const cols = await page.evaluate(() => new Set([...document.querySelectorAll('.tm-card')].map((c) => Math.round(c.getBoundingClientRect().left))).size)
      check(`${t}: on a computer the cards stand side by side`, cols >= 2, cols)
    } else {
      const widths = await page.evaluate(() => [...document.querySelectorAll('.tm-card')].map((c) => Math.round(c.getBoundingClientRect().width)))
      check(`${t}: on a phone each card takes the width of the screen, one under the other`, widths.every((w) => w >= 340 && w <= 390), widths)
    }
    for (const [name, sel, need] of [
      ['the title', '[data-team-screen] h1', 4.5],
      ['the line under it', '.tm-head > p:not(.tm-sum)', 4.5],
      ['the summary', '[data-team-sum]', 4.5],
      ['the green state', '.tm-pill[data-light="green"]', 4.5],
      ['the yellow state', '.tm-pill[data-light="yellow"]', 4.5],
      ['the red state', '.tm-pill[data-light="red"]', 4.5],
      ['the grey state', '.tm-pill[data-light="no-plan"]', 4.5],
      ['a name', '.tm-card-who strong', 4.5],
      ['a city', '.tm-card-who small', 4.5],
      ['the percent', '.tm-pct-num', 4.5],
      ['"מהצפוי עד היום"', '.tm-pct p span', 4.5],
      ['"איך חישבנו"', '[data-act="how"]', 4.5],
      ['the demo mark', '[data-demo-agent]', 4.5],
      ['the words of a card without a plan', '[data-team-none]', 4.5],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly (${c})`, c !== null && c >= need, c)
    }
    await shot('1-team')

    // ============================================================ 2. "איך חישבנו"
    await click('[data-agent="demo-a2"] [data-act="how"]')
    const how = await page.evaluate(() => {
      const p = document.querySelector('[data-team-how="demo-a2"]')
      if (!p) return null
      return {
        expanded: document.querySelector('[data-agent="demo-a2"] [data-act="how"]').getAttribute('aria-expanded'),
        formula: p.querySelector('[data-how="formula"]')?.textContent.replace(/\s+/g, ' ').trim(),
        rows: [...p.querySelectorAll('[data-how-row]')].map((r) => [r.dataset.howRow, r.dataset.counted, r.textContent.replace(/\s+/g, ' ').trim()]),
        average: p.querySelector('[data-how="average"]')?.textContent.replace(/\s+/g, ' ').trim(),
        scale: p.querySelector('[data-how="scale"]')?.textContent.replace(/\s+/g, ' ').trim(),
        ltr: [...p.querySelectorAll('.ac-num')].every((n) => getComputedStyle(n).direction === 'ltr' && getComputedStyle(n).unicodeBidi === 'isolate' && n.getAttribute('dir') === 'ltr'),
        nums: p.querySelectorAll('.ac-num').length,
      }
    })
    const a2 = demoStatus('demo-a2', 4)
    check(`${t}: "איך חישבנו" opens the formula in words: weekly goal, times the days that passed (5 of 7), divided by 7`, how?.expanded === 'true' && /היעד השבועי, כפול מספר הימים שעברו השבוע \(5 מתוך 7, מיום ראשון ועד היום\), חלקי 7/.test(how.formula ?? ''), how?.formula)
    check(`${t}: and the numbers of that agent, a line for each kind: goal, expected until today, what was written, percent`, how?.rows.length === 4 && a2.rows.filter((r) => r.counted).every((r) => { const line = how.rows.find((x) => x[0] === r.kind)?.[2] ?? ''; return line.includes(`יעד שבועי ${P.formatNumber(r.goal)}`) && line.includes(`נרשמו ${r.count}`) && line.endsWith(`${r.percent}%`) }), how?.rows)
    check(`${t}: a kind with a goal of zero is said to be left out of the sum`, how?.rows.find((r) => r[0] === 'recruit')?.[1] === 'no' && /לא נכנס לחישוב/.test(how.rows.find((r) => r[0] === 'recruit')?.[2] ?? ''), how?.rows.find((r) => r[0] === 'recruit'))
    check(`${t}: the average is written out: "(100 + 100 + 0) / 3 = 67%"`, how?.average?.includes('(100 + 100 + 0) / 3 = 67%') && a2.percent === 67, how?.average)
    check(`${t}: and the scale of the colours: green from 80%, yellow 50% to 79%, red under 50%`, /ירוק מ-80%, צהוב מ-50% עד 79%, אדום מתחת ל-50%/.test(how?.scale ?? ''), how?.scale)
    check(`${t}: every number of the sum is written left to right, so Hebrew around it never breaks it (${how?.nums} numbers)`, how?.ltr === true && how.nums >= 12)
    check(`${t}: the opened sum does not scroll sideways`, (await sideways()) <= 0)
    for (const [name, sel] of [
      ['the formula', '[data-how="formula"]'],
      ['a line of the sum', '[data-how-row="meeting"] span'],
      ['a line that is left out', '[data-how-row="recruit"] span'],
      ['the average', '[data-how="average"]'],
      ['the note', '.tm-how-note'],
    ]) {
      const c = await contrastOf(page, `[data-team-how="demo-a2"] ${sel}`)
      check(`${t}: ${name} of "איך חישבנו" reads clearly (${c})`, c !== null && c >= 4.5, c)
    }
    await shot('2-how-we-calculated', '[data-agent="demo-a2"]')
    await click('[data-agent="demo-a4"] [data-act="how"]')
    check(`${t}: for an agent without a plan "איך חישבנו" says there is nothing to compute, and that it is not red`, /עוד אין תוכנית, ולכן אין מול מה לחשב\. זה לא נספר כאדום\./.test((await text('[data-team-how="demo-a4"]')) ?? ''))
    await click('[data-agent="demo-a2"] [data-act="how"]')
    check(`${t}: a second tap closes the sum`, !(await has('[data-team-how="demo-a2"]')))

    // ============================================================ 3. the card of an agent
    await click('[data-agent="demo-a1"] [data-act="open-agent"]', 700)
    check(`${t}: a tap on an agent opens that agent's card, with an address of its own`, (await path()) === '/app/zone/team?agent=demo-a1' && (await text('[data-team-agent] h1')) === 'נועם שגיא', await path())
    const a1 = demoStatus('demo-a1', 4)
    const a1Counts = T.demoCounts(weeklyOf(DEMO_INPUTS['demo-a1']), 4, T.DEMO_PACE['demo-a1'])
    const card = await page.evaluate(() => ({
      rows: [...document.querySelectorAll('[data-team="week"] [data-week-row]')].map((r) => [r.dataset.weekRow, Number(r.dataset.count), r.dataset.goal]),
      bars: document.querySelectorAll('[data-team="week"] [data-week-bar]').length,
      pct: document.querySelector('[data-team="week"] [data-team-pct]')?.dataset.teamPct,
      goals: [...document.querySelectorAll('[data-team="plan"] [data-goal]')].map((g) => [g.dataset.goal, g.querySelector('.ac-num').textContent.trim()]),
      planLine: document.querySelector('.tm-plan-line')?.textContent.replace(/\s+/g, ' ').trim(),
      planLink: document.querySelector('[data-act="agent-plan"]')?.getAttribute('href'),
      days: [...document.querySelectorAll('[data-team="activity"] [data-day]')].map((x) => x.dataset.day),
      kinds: [...document.querySelectorAll('[data-team-entry]')].map((x) => x.dataset.teamEntry),
      lead: document.querySelector('[data-team="activity"] .tm-sec-lead')?.textContent.trim(),
      historyEmpty: !!document.querySelector('[data-history-empty]'),
      inputs: document.querySelectorAll('[data-team-agent] :is(input, textarea, [data-act="entry-edit"], [data-act="entry-delete"], [data-act="plan-reset"])').length,
    }))
    const w1 = weeklyOf(DEMO_INPUTS['demo-a1'])
    check(`${t}: the card shows the week with four bars, one for each kind, against the weekly goals`, card.rows.length === 4 && card.bars === 4 && eq(card.rows.map((r) => [r[0], r[1], Number(r[2])]), M.ACTIVITY_TYPES.map((k) => [k, a1Counts[k], w1[k]])) && Number(card.pct) === a1.percent, card.rows)
    check(`${t}: the plan, for reading only: the yearly goal and the four weekly goals, and the way to the whole plan`, card.planLine?.includes('₪600,000') && eq(card.goals, M.ACTIVITY_TYPES.map((k) => [k, P.formatNumber(w1[k])])) && card.planLink?.endsWith('/app/zone/plan?agent=demo-a1') && card.inputs === 0, card)
    const total = M.ACTIVITY_TYPES.reduce((s, k) => s + a1Counts[k], 0)
    check(`${t}: the records of the week, by day (newest first) and kind: ${total} of them, all inside this week`, card.kinds.length === total && card.days.length > 0 && eq(card.days, [...card.days].sort().reverse()) && card.days.every((x) => x >= '2026-11-29' && x <= '2026-12-03'), card.days)
    check(`${t}: the card says that notes and clients' details are not shown, and the history is still empty`, /ההערות של הסוכן ופרטי הלקוחות לא מוצגים/.test(card.lead ?? '') && card.historyEmpty)
    check(`${t}: the card has "הודעה לסוכן", big enough for a finger`, (await text('[data-act="msg-open"]')) === 'הודעה לסוכן' && (await page.$eval('[data-act="msg-open"]', (b) => b.getBoundingClientRect().height)) >= 44)
    check(`${t}: the card does not scroll sideways, and says nothing blaming`, (await sideways()) <= 0 && !BAD_WORDS.test(await text('[data-team-agent]')))
    for (const [name, sel] of [
      ['the name', '[data-team-agent] h1'],
      ['the city', '.tm-agent-who p'],
      ['a title of a part', '.tm-sec h2'],
      ['a weekly goal', '.tm-goals .ac-num'],
      ['the name of a goal', '.tm-goals span'],
      ['a day of the list', '.tm-day h3'],
      ['a record of the list', '[data-team-entry]'],
      ['the line about notes', '.tm-sec-lead'],
      ['the empty history', '[data-history-empty]'],
      ['the way to the plan', '[data-act="agent-plan"]'],
      ['"חזרה לצוות"', '[data-act="team-back"]'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} on the card reads clearly (${c})`, c !== null && c >= 4.5, c)
    }
    await shot('3-agent-card')

    await click('[data-act="agent-plan"]', 800)
    const pl = await page.evaluate(() => ({ view: document.querySelector('[data-plan-screen]')?.dataset.view, viewer: document.querySelector('[data-plan="viewer"]')?.textContent.replace(/\s+/g, ' ').trim(), edit: document.querySelectorAll('[data-plan-screen] :is(input, [data-act="plan-reset"])').length, cards: document.querySelectorAll('[data-plan="result"] .pl-cards > li').length }))
    check(`${t}: the whole plan of that agent opens for reading only, with the agent's name and nothing to change`, (await path()) === '/app/zone/plan?agent=demo-a1' && pl.view === 'manager' && /התוכנית של נועם שגיא/.test(pl.viewer ?? '') && pl.edit === 0 && pl.cards === 4, pl)
    await go('/app/zone/team?agent=demo-a4')
    const a4 = await page.evaluate(() => ({ none: !!document.querySelector('[data-plan-none]'), bars: document.querySelectorAll('[data-week-bar]').length, light: document.querySelector('[data-team-agent]')?.dataset.light, empty: !!document.querySelector('[data-acts-empty]'), msg: !!document.querySelector('[data-act="msg-open"]') }))
    check(`${t}: the card of an agent without a plan says so gently, shows no bars, and still offers a message`, a4.none && a4.bars === 0 && a4.light === 'no-plan' && a4.empty && a4.msg, a4)
    await click('[data-act="team-back"]', 600)
    check(`${t}: "חזרה לצוות" leads back to the team`, (await path()) === '/app/zone/team' && (await has('[data-team-screen]')), await path())

    // ============================================================ 4. the agent who is signed in: own plan, own records, never the note
    const myEntries = [
      entry('e1', 'meeting', '2026-11-29', SECRET),
      entry('e2', 'meeting', '2026-12-01'),
      entry('e3', 'showing', '2026-12-02', SECRET),
      entry('e4', 'showing', '2026-12-03'),
      entry('e5', 'showing', '2026-12-03'),
      entry('e6', 'deal', '2026-11-28', SECRET), // the Saturday before: last week
      { ...entry('e7', 'meeting', '2026-12-02'), agentId: 'someone-else' },
    ]
    await seedZone({ plan: MY_PLAN, activity: { entries: myEntries } })
    await go('/app/zone/team')
    const myCounts = { meeting: 2, showing: 3, deal: 0, recruit: 0 }
    const mine = T.weekStatus({ planDone: true, weekday: 4, goals: MY_WEEKLY, counts: myCounts })
    list = await cards()
    check(`${t}: the agent who is signed in is read from their own plan and their own records of this week only (${mine.percent}%, ${mine.light})`, Number(list[0].pct) === mine.percent && list[0].light === mine.light, list[0])
    await click(`[data-agent="${ME}"] [data-act="open-agent"]`, 700)
    const me = await page.evaluate(() => ({ rows: [...document.querySelectorAll('[data-team="week"] [data-week-row]')].map((r) => [r.dataset.weekRow, Number(r.dataset.count)]), kinds: [...document.querySelectorAll('[data-team-entry]')].map((x) => x.dataset.teamEntry), text: document.querySelector('[data-team-agent]').textContent, html: document.querySelector('[data-team-agent]').innerHTML }))
    check(`${t}: the card counts this week's records of that agent, and not last week's or another agent's`, eq(me.rows, Object.entries(myCounts)) && me.kinds.length === 5, me.rows)
    check(`${t}: the note the agent wrote is nowhere on the manager's screen: not in the text and not in the page`, !me.text.includes(SECRET) && !me.html.includes(SECRET) && !/data-entry-note/.test(me.html))

    // ============================================================ 5. "הודעה לסוכן"
    await click('[data-act="msg-open"]', 600)
    const dlg = await page.evaluate(() => ({ title: document.querySelector('.modal h2, .modal-title, [role="dialog"] h2')?.textContent.trim(), date: document.querySelector('[data-msg-date]')?.textContent.replace(/\s+/g, ' ').trim(), help: document.querySelector('[data-msg-help]')?.textContent.replace(/\s+/g, ' ').trim(), count: document.querySelector('[data-msg-count]')?.textContent.replace(/\s+/g, ' ').trim(), label: !!document.querySelector('[data-team="message"] label[for]') }))
    check(`${t}: "הודעה לסוכן" opens with a labelled field, the date of today and the rule: up to 150 characters, no phones`, (await has('[data-team="message"]')) && dlg.label && dlg.date === 'תאריך ההודעה: 3.12.2026' && /עד 150 תווים\. בלי טלפונים/.test(dlg.help ?? '') && dlg.count === '0 / 150', dlg)
    await click('[data-act="msg-send"]')
    check(`${t}: an empty message is not sent, and the reason is said`, (await text('[data-msg-error]')) === 'צריך לכתוב הודעה' && (await messages()).length === 0)
    for (const phoneText of ['אפשר לחזור אליי ב 052-1234567', 'הלקוח מחכה, 03 123 4567', '+972 52 123 4567']) {
      await typeMsg(phoneText)
      const err = await text('[data-msg-error]')
      await click('[data-act="msg-send"]')
      check(`${t}: a message with a phone number is refused ("${phoneText}")`, /נראה שיש כאן מספר טלפון/.test(err ?? '') && (await messages()).length === 0 && (await has('[data-team="message"]')), err)
    }
    const cErr = await contrastOf(page, '[data-msg-error]')
    check(`${t}: the reason reads clearly (${cErr})`, cErr !== null && cErr >= 4.5, cErr)
    await typeMsg('א'.repeat(151))
    await click('[data-act="msg-send"]')
    check(`${t}: a message of 151 characters is refused, and the counter says "151 / 150"`, /ארוכה מדי\. עד 150 תווים/.test((await text('[data-msg-error]')) ?? '') && (await text('[data-msg-count]')) === '151 / 150' && (await messages()).length === 0, await text('[data-msg-count]'))
    const MSG_ME = 'כל הכבוד על ההצגות השבוע. נשב ביום ראשון ב-10:00 לעבור יחד על הפגישות?'
    await typeMsg(MSG_ME)
    check(`${t}: a good message shows no error, and the counter follows the typing`, !(await has('[data-msg-error]')) && (await text('[data-msg-count]')) === `${MSG_ME.length} / 150`, await text('[data-msg-count]'))
    for (const [name, sel] of [
      ['the label', '[data-team="message"] label'],
      ['the typed text', '[data-msg-text]'],
      ['the rule', '[data-msg-help]'],
      ['the counter', '[data-msg-count]'],
      ['the date', '[data-msg-date]'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} of the message reads clearly (${c})`, c !== null && c >= 4.5, c)
    }
    await wait(300)
    await page.screenshot({ path: `${out}/${d}-${mode}-4-message-to-agent.png` })
    await click('[data-act="msg-send"]', 700)
    let msgs = await messages()
    check(`${t}: the message is kept for that agent, with today's date, waiting to be read, marked as demo`, msgs.length === 1 && msgs[0].toAgentId === ME && msgs[0].text === MSG_ME && msgs[0].date === '2026-12-03' && msgs[0].readAt === null && msgs[0].demo === true, msgs)
    const hist = await page.evaluate(() => ({ open: !!document.querySelector('[data-team="message"]'), sent: document.querySelector('[data-msg-sent]')?.textContent.replace(/\s+/g, ' ').trim(), rows: [...document.querySelectorAll('[data-team="history"] [data-msg]')].map((m) => [m.dataset.read, m.textContent.replace(/\s+/g, ' ').trim()]) }))
    check(`${t}: the window closes, "ההודעה נשלחה" shows, and the message stands in "הודעות קודמות" with its date, waiting to be read`, !hist.open && /ההודעה נשלחה/.test(hist.sent ?? '') && hist.rows.length === 1 && hist.rows[0][0] === 'no' && hist.rows[0][1].includes(MSG_ME) && hist.rows[0][1].includes('3.12.2026') && hist.rows[0][1].includes('ממתינה לקריאה'), hist)
    for (const [name, sel] of [
      ['"ההודעה נשלחה"', '[data-msg-sent]'],
      ['a message of the history', '[data-team="history"] [data-msg] p'],
      ['its date and state', '[data-team="history"] [data-msg] small'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly (${c})`, c !== null && c >= 4.5, c)
    }
    await shot('5-sent-and-history', '[data-team="history"]')

    // a message to ANOTHER agent
    const MSG_OTHER = 'נועם, תודה על שבוע חזק. ממשיכים באותו קצב.'
    await go('/app/zone/team?agent=demo-a1')
    await click('[data-act="msg-open"]', 600)
    await typeMsg(MSG_OTHER)
    await click('[data-act="msg-send"]', 700)
    msgs = await messages()
    check(`${t}: a message to another agent is kept for that agent, and each card shows only its own history`, msgs.length === 2 && msgs[1].toAgentId === 'demo-a1' && (await page.evaluate(() => document.querySelectorAll('[data-team="history"] [data-msg]').length)) === 1 && ((await text('[data-team="history"]')) ?? '').includes(MSG_OTHER) && !((await text('[data-team="history"]')) ?? '').includes(MSG_ME))

    // ============================================================ 6. the agent's home
    await click('[data-role="agent"]', 800)
    const home = await page.evaluate(() => ({
      path: location.pathname.replace(/^.*\/green/, ''),
      notes: [...document.querySelectorAll('[data-office-notes] [data-note]')].map((n) => ({ title: n.querySelector('h2').textContent.replace(/\s+/g, ' ').trim(), text: n.querySelector('p').textContent.trim(), ltr: getComputedStyle(n.querySelector('.ac-num')).direction === 'ltr', btn: n.querySelector('[data-act="note-read"]').textContent.trim(), h: Math.round(n.querySelector('[data-act="note-read"]').getBoundingClientRect().height) })),
      before: (() => { const n = document.querySelector('[data-office-notes]'); const w = document.querySelector('.ac-week'); return !!n && !!w && n.getBoundingClientRect().bottom <= w.getBoundingClientRect().top + 1 })(),
      all: document.querySelector('[data-zone-home]').textContent,
    }))
    check(`${t}: on the agent's home a small card shows the message from the office, with its date and "קראתי"`, home.path === '/app/zone' && home.notes.length === 1 && home.notes[0].text === MSG_ME && home.notes[0].title === 'הודעה מהמשרד 3.12.2026' && home.notes[0].ltr && home.notes[0].btn === 'קראתי' && home.notes[0].h >= 44 && home.before, home.notes)
    check(`${t}: an agent does not see a message that was written to another agent`, !home.all.includes(MSG_OTHER) && !home.all.includes('נועם, תודה'))
    check(`${t}: the home with the card does not scroll sideways`, (await sideways()) <= 0)
    for (const [name, sel] of [
      ['the title of the message', '[data-note] h2'],
      ['the message', '[data-note] p'],
      ['"קראתי"', '[data-act="note-read"]'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} on the home reads clearly (${c})`, c !== null && c >= 4.5, c)
    }
    if (phone) {
      const clash = await page.evaluate(() => {
        const n = document.querySelector('[data-act="note-read"]').getBoundingClientRect()
        const f = document.querySelector('[data-log-btn="fab"]').getBoundingClientRect()
        return !(n.right <= f.left || n.left >= f.right || n.bottom <= f.top || n.top >= f.bottom)
      })
      check(`${t}: on a phone "קראתי" is not under the floating button`, !clash)
    }
    await shot('6-agent-home-message')
    await click('[data-act="note-read"]', 500)
    msgs = await messages()
    check(`${t}: "קראתי" takes the card off the home, and the message itself is kept, marked as read`, !(await has('[data-office-notes]')) && msgs.length === 2 && typeof msgs[0].readAt === 'number' && msgs[1].readAt === null, msgs.map((m) => m.readAt))
    await go('/app/zone')
    check(`${t}: after a refresh the read message stays off the home, and everything is still kept`, !(await has('[data-office-notes]')) && (await messages()).length === 2 && (await stored()).version === SCHEMA_NOW)
    await go('/app/zone/team')
    check(`${t}: an agent cannot open "צוות": the address leads back to the agent's home`, (await path()) === '/app/zone' && !(await has('[data-team-screen]')), await path())
    await go('/app/zone/plan?agent=demo-a1')
    check(`${t}: and an agent who types another agent's plan address gets their own plan`, (await page.evaluate(() => document.querySelector('[data-plan-screen]')?.dataset.view)) === 'agent' && !((await text('[data-plan-screen]')) ?? '').includes('נועם שגיא'))
    await go('/app/zone')
    await click('[data-role="manager"]', 800)
    await go(`/app/zone/team?agent=${ME}`)
    const after = await page.evaluate(() => [...document.querySelectorAll('[data-team="history"] [data-msg]')].map((m) => [m.dataset.read, m.textContent.replace(/\s+/g, ' ').trim()]))
    check(`${t}: the manager still sees the earlier message in the history, now marked "נקראה"`, after.length === 1 && after[0][0] === 'yes' && after[0][1].includes(MSG_ME) && after[0][1].includes('נקראה'), after)

    // ============================================================ 7. the days of the week, by the page's clock
    for (const [name, moment, weekday] of [
      ['Sunday', at(2026, 12, 6), 0],
      ['Monday', at(2026, 12, 7), 1],
      ['Tuesday', at(2026, 12, 8), 2],
      ['Saturday', at(2026, 12, 12), 6],
    ]) {
      await setNow(moment)
      await go('/app/zone/team')
      list = await cards()
      const want = [T.weekStatus({ planDone: true, weekday, goals: MY_WEEKLY, counts: { meeting: 0, showing: 0, deal: 0, recruit: 0 } }), ...AGENTS.map((a) => demoStatus(a.id, weekday))]
      check(`${t}: on ${name} every card shows the state and the percent of the open sum`, eq(list.map((c) => [c.light, c.pct === null ? null : Number(c.pct)]), want.map((w) => [w.light, w.percent])), list.map((c) => [c.light, c.pct]))
      if (weekday <= 1) {
        check(`${t}: on ${name} the week only began: no card is red, the ones with a plan say "השבוע התחיל", the one without says "עוד אין תוכנית"`, list.every((c) => c.light !== 'red' && c.light !== 'yellow' && c.light !== 'green') && eq(list.map((c) => c.pill), ['השבוע התחיל', 'השבוע התחיל', 'השבוע התחיל', 'השבוע התחיל', 'עוד אין תוכנית']), list.map((c) => c.pill))
        check(`${t}: on ${name} the summary says so: "4 השבוע התחיל, 1 עוד אין תוכנית"`, (await text('[data-team-sum]')) === '4 השבוע התחיל, 1 עוד אין תוכנית', await text('[data-team-sum]'))
      } else {
        check(`${t}: on ${name} the example agents stand in their three colours, and the signed-in agent with an empty week gets "צריך חיזוק" and not a blame`, eq(list.map((c) => c.light), ['red', 'green', 'yellow', 'red', 'no-plan']) && list[0].pill === 'צריך חיזוק', list.map((c) => c.light))
      }
    }
    await setNow(at(2026, 12, 7))
    await go('/app/zone/team')
    await click('[data-agent="demo-a3"] [data-act="how"]')
    check(`${t}: on Monday "איך חישבנו" explains why no colour is shown yet, and still shows the numbers (2 of 7 days)`, /בימים ראשון ושני השבוע רק התחיל/.test((await text('[data-how="week-start"]')) ?? '') && /\(2 מתוך 7/.test((await text('[data-how="formula"]')) ?? '') && (await has('[data-team-how="demo-a3"] [data-how="average"]')))

    // the turn of a week and of a year: Friday 1.1.2027, the week is 27.12.2026 to 2.1.2027
    await seedZone({ plan: MY_PLAN, activity: { entries: [entry('y1', 'meeting', '2026-12-26'), entry('y2', 'meeting', '2026-12-27'), entry('y3', 'meeting', '2026-12-31'), entry('y4', 'showing', '2027-01-01'), entry('y5', 'showing', '2027-01-03')] } })
    await setNow(at(2027, 1, 1))
    await go(`/app/zone/team?agent=${ME}`)
    const yr = await page.evaluate(() => ({ rows: [...document.querySelectorAll('[data-team="week"] [data-week-row]')].map((r) => [r.dataset.weekRow, Number(r.dataset.count)]), days: [...document.querySelectorAll('[data-team="activity"] [data-day]')].map((x) => x.dataset.day), pct: Number(document.querySelector('[data-team="week"] [data-team-pct]')?.dataset.teamPct) }))
    const yrWant = T.weekStatus({ planDone: true, weekday: 5, goals: MY_WEEKLY, counts: { meeting: 2, showing: 1, deal: 0, recruit: 0 } })
    check(`${t}: across the turn of the year the week is whole: Sunday 27.12.2026 to Saturday 2.1.2027, and only its records count`, eq(yr.rows, [['meeting', 2], ['showing', 1], ['deal', 0], ['recruit', 0]]) && eq(yr.days, ['2027-01-01', '2026-12-31', '2026-12-27']) && yr.pct === yrWant.percent, yr)
    await go('/app/zone/team')
    check(`${t}: and the head of the screen names that week: "27.12 עד שבת 2.1"`, /מיום ראשון 27\.12 עד שבת 2\.1\./.test((await text('.tm-head > p:not(.tm-sum)')) ?? ''), await text('.tm-head > p:not(.tm-sum)'))

    // ============================================================ 8. what is kept: version 4, and the step from version 3
    await setNow(THURSDAY)
    const oldEntries = [entry('m1', 'meeting', '2026-12-01', 'הערה ישנה'), entry('m2', 'deal', '2026-12-02')]
    await seedZone({ plan: MY_PLAN, activity: { entries: oldEntries }, dashboard: { kept: 7 } }, 'agent', 3)
    await go('/app/zone')
    check(`${t}: data that version 3 wrote opens as it was: the plan's week card and the records are on the home`, (await page.evaluate(() => document.querySelector('.ac-week')?.dataset.week)) === 'plan' && (await page.evaluate(() => [...document.querySelectorAll('[data-week-row]')].map((r) => Number(r.dataset.count)))).join() === '1,0,1,0')
    await click('[data-role="manager"]', 800)
    const env = await stored()
    check(`${t}: it is carried to the version of today with the plan and the records untouched, and whatever else was kept`, env?.version === SCHEMA_NOW && eq(env.data.modules.plan.inputs, MY_PLAN.inputs) && env.data.modules.plan.done === true && eq(env.data.modules.activity.entries, oldEntries) && env.data.modules.dashboard?.kept === 7 && env.demo === true, env?.version)
    check(`${t}: and the team's slot holds the example plans of three agents (the fourth has none) and no messages yet`, eq(Object.keys(env.data.modules.team.plans), ['demo-a1', 'demo-a2', 'demo-a3']) && Object.entries(DEMO_INPUTS).every(([id, inputs]) => eq(env.data.modules.team.plans[id].inputs, inputs) && env.data.modules.team.plans[id].done === true && env.data.modules.team.plans[id].demo === true) && eq(env.data.modules.team.messages, []))
    list = await cards()
    check(`${t}: after the step the team opens with all five cards`, list.length === 5 && eq(list.slice(1).map((c) => c.light), ['green', 'yellow', 'red', 'no-plan']), list.map((c) => c.light))
    await seedZone({ plan: MY_PLAN, team: 'not a team' }, 'manager', 3)
    await go('/app/zone/team')
    check(`${t}: something unusable in the team's slot is replaced by the example, and the screen opens`, (await cards()).length === 5 && eq((await cards()).slice(1).map((c) => c.light), ['green', 'yellow', 'red', 'no-plan']))
    await seedZone({ plan: MY_PLAN, team: { plans: {}, messages: [{ id: 'x1', toAgentId: ME, text: 'טלפון 052-1234567', date: '2026-12-03', createdAt: 1, readAt: null }, { id: 'x2', toAgentId: ME, text: 'הודעה טובה', date: '2026-12-03', createdAt: 2, readAt: null }] } }, 'agent', 4)
    await go('/app/zone')
    check(`${t}: a kept message with a phone number in it is never shown: only the clean one reaches the home`, (await page.evaluate(() => [...document.querySelectorAll('[data-note] p')].map((p) => p.textContent.trim()))).join('|') === 'הודעה טובה')

    check(`${t}: no errors in the page`, errors.length === 0, errors.slice(0, 3))
    await page.close()
  }
}

// ==================================================================== the sums themselves (src/zone/team/teamMath.ts)
const flat = (goal) => ({ meeting: goal, showing: null, deal: null, recruit: null })
const one = (count) => ({ meeting: count, showing: 0, deal: 0, recruit: 0 })
const stat = (weekday, goals, counts, planDone = true) => T.weekStatus({ planDone, weekday, goals, counts })

check('math: the days that passed: 1 on Sunday, 5 on Thursday, 7 on Saturday', eq([0, 1, 2, 3, 4, 5, 6].map(T.daysPassed), [1, 2, 3, 4, 5, 6, 7]))
check('math: expected until today = weekly goal x days passed / 7 (goal 7: 1 on Sunday, 3 on Tuesday, 7 on Saturday)', T.expectedSoFar(7, 0) === 1 && T.expectedSoFar(7, 2) === 3 && T.expectedSoFar(7, 6) === 7 && Math.abs(T.expectedSoFar(2.2, 4) - (2.2 * 5) / 7) < 1e-9)
for (const [count, percent, light] of [
  [70, 100, 'green'],
  [56, 80, 'green'],
  [55, 79, 'yellow'],
  [35, 50, 'yellow'],
  [34, 49, 'red'],
  [0, 0, 'red'],
]) {
  const s = stat(6, flat(70), one(count))
  check(`math: ${count} of an expected 70 is ${percent}%: ${light}`, s.percent === percent && s.light === light, s)
}
check('math: the edges of the colours: 80 is green, 79 is yellow, 50 is yellow, 49 is red', eq([80, 79, 50, 49, 100, 0].map(T.lightOf), ['green', 'yellow', 'yellow', 'red', 'green', 'red']))
check('math: a kind above what was expected counts as 100, no more: one strong kind does not hide an empty one', eq(stat(6, { meeting: 10, showing: 10, deal: null, recruit: null }, { meeting: 50, showing: 0, deal: 0, recruit: 0 }).percent, 50))
check('math: the agent\'s percent is the average of the kinds that have a goal', stat(6, { meeting: 10, showing: 10, deal: 10, recruit: 10 }, { meeting: 10, showing: 5, deal: 0, recruit: 5 }).percent === 50 && stat(6, { meeting: 10, showing: 10, deal: 10, recruit: 0 }, { meeting: 10, showing: 10, deal: 4, recruit: 99 }).percent === 80)
for (const weekday of [0, 1]) {
  const lights = [0, 1, 5, 70, 500].map((c) => stat(weekday, flat(70), one(c)).light)
  check(`math: on ${weekday === 0 ? 'Sunday' : 'Monday'} nobody with a plan is red, whatever was written: "השבוע התחיל"`, lights.every((l) => l === 'week-start'), lights)
}
check('math: from Tuesday on the colours are shown', eq([2, 3, 4, 5, 6].map((w) => stat(w, flat(70), one(0)).light), ['red', 'red', 'red', 'red', 'red']) && stat(2, flat(7), one(3)).light === 'green')
check('math: without a plan the state is "עוד אין תוכנית" on every day of the week, never red, with no percent', [0, 1, 2, 3, 4, 5, 6].every((w) => { const s = stat(w, flat(70), one(0), false); const n = stat(w, null, one(0)); return s.light === 'no-plan' && s.percent === null && n.light === 'no-plan' && n.percent === null }))
for (const zero of [0, null, undefined, NaN, -3, Infinity]) {
  const s = stat(4, { meeting: 7, showing: zero, deal: zero, recruit: zero }, { meeting: 5, showing: 9, deal: 9, recruit: 9 })
  check(`math: a goal of ${String(zero)} is left out of the sum and never divided by`, s.counted === 1 && s.percent === 100 && s.rows.filter((r) => !r.counted).every((r) => r.percent === null && r.expected === null) && T.expectedSoFar(zero, 4) === null, s.percent)
}
const none = stat(4, { meeting: 0, showing: 0, deal: null, recruit: 0 }, { meeting: 3, showing: 3, deal: 3, recruit: 3 })
check('math: a plan whose weekly goals are all zero gives no percent and no colour, and nothing breaks', none.light === 'no-goals' && none.percent === null && none.counted === 0)
check('math: no sum ever comes out as NaN or Infinity', [0, 1, 2, 3, 4, 5, 6, 7, -1, NaN].every((w) => [flat(70), flat(0), flat(0.1), null, { meeting: NaN, showing: Infinity, deal: -1, recruit: 0.4 }].every((g) => [one(0), one(3), one(NaN), one(-5)].every((c) => { const s = stat(w, g, c); return (s.percent === null || (Number.isFinite(s.percent) && s.percent >= 0 && s.percent <= 100)) && s.rows.every((r) => r.percent === null || Number.isFinite(r.percent)) }))))
check('math: the summary counts the agents of each state', eq(T.summarize(['green', 'green', 'green', 'yellow', 'red']), { green: 3, yellow: 1, red: 1, 'no-plan': 0, 'week-start': 0, 'no-goals': 0 }))

// the example agents keep their colour on every day that shows colours
for (const [id, light] of [['demo-a1', 'green'], ['demo-a2', 'yellow'], ['demo-a3', 'red'], ['demo-a4', 'no-plan']]) {
  const lights = [2, 3, 4, 5, 6].map((w) => demoStatus(id, w).light)
  check(`math: the example agent ${id} is ${light} from Tuesday to Saturday`, lights.every((l) => l === light), lights)
}
check('math: the example records carry no note, are marked as demo, and fall on the days that passed', (() => { const days = ['2026-11-29', '2026-11-30', '2026-12-01']; const list = T.demoEntries('demo-a1', { meeting: 2, showing: 3, deal: 1, recruit: 0 }, days); return list.length === 6 && list.every((e) => e.note === '' && e.demo === true && days.includes(e.date) && e.agentId === 'demo-a1') && new Set(list.map((e) => e.id)).size === 6 })())

// the week and the year (src/zone/activity/activityMath.ts, the same week the agent's own card uses)
check('math: the week of Friday 1.1.2027 runs from Sunday 27.12.2026 to Saturday 2.1.2027', eq(M.weekRange('2027-01-01'), { from: '2026-12-27', to: '2027-01-02' }) && M.weekdayOf('2027-01-01') === 5)
check('math: Saturday night to Sunday is a new week: 5.12.2026 and 6.12.2026 are not in the same one', M.weekRange('2026-12-05').to === '2026-12-05' && M.weekRange('2026-12-06').from === '2026-12-06' && M.weekdayOf('2026-12-06') === 0)
check('math: records of last week and of next year\'s second week are not counted in the week of the turn of the year', eq(M.countIn([{ type: 'meeting', date: '2026-12-26', agentId: 'a' }, { type: 'meeting', date: '2026-12-27', agentId: 'a' }, { type: 'meeting', date: '2027-01-02', agentId: 'a' }, { type: 'meeting', date: '2027-01-03', agentId: 'a' }], M.weekRange('2026-12-31'), 'a').meeting, 2))

// the messages
check('math: a message is up to 150 characters: 150 is fine, 151 is not, an empty one is not', T.messageError('א'.repeat(150)) === null && /ארוכה מדי/.test(T.messageError('א'.repeat(151)) ?? '') && T.messageError('   ') === 'צריך לכתוב הודעה' && T.MESSAGE_MAX === 150)
for (const sample of ['052-1234567', '0521234567', '03 123 4567', '+972 52 123 4567', '(052) 123.45.67', 'שלום 05 2 1 2 3 4 5 6 7']) check(`math: a phone number is refused in a message: "${sample}"`, /טלפון/.test(T.messageError(`נדבר ${sample}`) ?? ''))
for (const sample of ['נשב ביום ראשון ב-10:00', 'יעד של 1,500,000 השנה', 'בתאריך 02.12.2026', '3 פגישות ו-12 הצגות']) check(`math: a time, a sum or a date is not taken for a phone: "${sample}"`, T.messageError(sample) === null)
check('math: the phone rule of a message is the same one as the rule of an activity note', ['052-1234567', '03 123 4567', '1,500,000', '02.12.2026', 'abc', '123456789', '12345678'].every((s) => T.hasPhone(s) === M.hasPhone(s)))
const box = [
  { id: 'a', toAgentId: 'b1', text: 'אחת', date: '2026-12-01', createdAt: 1, readAt: null, demo: true },
  { id: 'b', toAgentId: 'demo-a1', text: 'של סוכן אחר', date: '2026-12-02', createdAt: 2, readAt: null, demo: true },
  { id: 'c', toAgentId: 'b1', text: 'שתיים', date: '2026-12-03', createdAt: 3, readAt: null, demo: true },
  { id: 'd', toAgentId: 'b1', text: 'נקראה', date: '2026-12-03', createdAt: 4, readAt: 99, demo: true },
]
check('math: an agent is handed only the messages that were written to them, the newest first', eq(T.messagesTo(box, 'b1').map((m) => m.id), ['d', 'c', 'a']) && eq(T.messagesTo(box, 'demo-a1').map((m) => m.id), ['b']) && eq(T.messagesTo(box, 'demo-a2'), []))
check('math: the home shows only the ones that were not marked "קראתי"', eq(T.unreadFor(box, 'b1').map((m) => m.id), ['c', 'a']) && eq(T.unreadFor(box, 'demo-a1').map((m) => m.id), ['b']))
check('math: what is read from storage is cleaned: a phone, a message with no agent, a bad date and a double id are dropped', eq(T.normalizeMessages([...box, { ...box[0] }, { id: 'e', toAgentId: 'b1', text: '052-1234567', date: '2026-12-03' }, { id: 'f', toAgentId: '', text: 'x', date: '2026-12-03' }, { id: 'g', toAgentId: 'b1', text: 'x', date: 'yesterday' }, null, 7]).map((m) => m.id), ['a', 'b', 'c', 'd']) && eq(T.normalizeMessages('junk'), []))

// ==================================================================== the code
const read = (p) => readFileSync(p, 'utf8')
const schema = read('src/zone/data/schema.ts')
const store = read('src/zone/data/store.ts')
const team = read('src/zone/team/Team.tsx')
const math = read('src/zone/team/teamMath.ts')
check('code: the data has a version (4 since this prompt, raised by later ones), with a step that carries version 3 forward and touches only the team\'s slot', /export const SCHEMA_VERSION = \d+\b/.test(schema) && /\n  3: \(old\) => \{\n    const modules = \{ \.\.\.\(old\?\.modules \?\? \{\}\) \}\n    modules\.team = normalizeTeam\(modules\.team\)\n    return \{ \.\.\.old, modules \}/.test(schema))
check('code: the example plans in the schema are the ones this check measures against', ['600_000, 30_000, 4', '480_000, 24_000, 0', '900_000, 30_000, 2'].every((s) => schema.includes(s)))
check('code: the screens of the team keep nothing by themselves: only through the zone\'s store', !/localStorage|sessionStorage/.test(team) && !/localStorage|sessionStorage/.test(math) && /zoneActions\.sendTeamMessage/.test(team) && /zoneActions\.markMessageRead/.test(team) && /async sendTeamMessage/.test(store) && /async markMessageRead/.test(store))
check('code: the store refuses a bad message by itself (the second lock), and marks "קראתי" only for the agent the message is for', /if \(!input\.toAgentId \|\| messageError\(text\) !== null\) return null/.test(store) && /m\.id === id && m\.toAgentId === agentId && m\.readAt === null/.test(store))
check('code: a note says that the permissions of the demo are in the interface only, and that a real server must enforce them', /permissions are in the interface only/.test(store) && /A real server must enforce both on its own side/.test(store) && /real\s+\* server must enforce them on its own side|real server must enforce them on its own side/.test(team.replace(/\n \* /g, ' ')))
check('code: the team\'s screen never reads the note of a record', !/\.note\b/.test(team) && !/data-entry-note/.test(team))
check('code: the team\'s math imports nothing and runs as it is', !/^import /m.test(math))
check('code: nothing of a team calendar (it came in prompt 21, in its own files), quotas, content management or a monthly report is in the team screen', !/team-calendar|quotas|adQuota|report/.test(team))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await browser.close().catch(() => {})
process.exit(failed ? 1 : 0)
