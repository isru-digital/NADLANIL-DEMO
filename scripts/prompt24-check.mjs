// Prompt 24 (Itzik 4.12.2026): the agent's screen "דוח חודשי" in the agent zone.
// On a computer and on a phone (390px), by day and by night:
// 1. the rules, with no browser: the records of a month by their day key (never UTC), the first and the last day of
//    a month, what was expected until today in the running month and in a month that ended, 100% at most for a kind,
//    a goal of 0 left out, the colours, the 1st and the 2nd grey "החודש התחיל", no plan grey and never red.
// 2. the clean demo: the home's tile is "פתוח" and opens the screen; Maya has no plan and no records, the screen is
//    grey "עוד אין תוכנית" with the way to "התוכנית שלי"; no month that did not begin can be reached.
// 3. with a plan and records that THIS CHECK writes (they are never part of the demo): the numbers of each kind, the
//    colours, "איך חישבנו", a month that ended, the start of a month, a goal of 0.
// 4. the screen keeps nothing: after a visit and a reload the zone's data is as it was. Version 7 stays.
// The clock of the page is set by the check where a day of the month matters; the clean demo runs on the real clock.
// Usage: node scripts/prompt24-check.mjs [outDir]     (BASE_GREEN overrides the address)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'

const R = await import('../src/zone/report/reportMath.ts')
const A = await import('../src/zone/activity/activityMath.ts')
const P = await import('../src/zone/plan/planMath.ts')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-24'
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: (await import('./chrome-path.mjs')).CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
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
const AGENTS = [
  { id: 'demo-a1', name: 'נועם שגיא', city: 'נתניה', role: 'agent', demo: true },
  { id: 'demo-a2', name: 'טל אברהמי', city: 'חיפה', role: 'agent', demo: true },
  { id: 'demo-a3', name: 'עדי מזרחי', city: 'ראשון לציון', role: 'agent', demo: true },
  { id: 'demo-a4', name: 'שחר לוין', city: 'באר שבע', role: 'agent', demo: true },
]
const KINDS = ['meeting', 'showing', 'deal', 'recruit']
const INPUTS = { annualIncome: 500000, avgCommission: 30000, meetingsPerDeal: 5, showingsPerMeeting: 4, recruitsPerYear: 4, workWeeks: 46 }
const planOf = (inputs = INPUTS) => ({ demo: true, step: 3, done: true, inputs, example: { meetingsPerDeal: true, showingsPerMeeting: false }, updatedAt: 5 })
/** the goals for a month, read from the plan's own sums (a year / 12) */
const goalsOf = (inputs = INPUTS) => ((r) => ({ meeting: r.meetings.month, showing: r.showings.month, deal: r.deals.month, recruit: r.recruits.month }))(P.computePlan(inputs))
const G = goalsOf()
const SECRET = 'הערה פרטית של הסוכן'
let seq = 0
const E = (type, date, agentId = ME, note = '') => ({ id: `chk-${seq++}`, type, date, note, agentId, demo: true, createdAt: seq })
const many = (type, n, date) => Array.from({ length: n }, () => E(type, date))
/** what this check expects, worked out here and not by the file that is checked */
const sums = (counts, goals, day, days, ended = false) => {
  const rows = KINDS.map((k) => {
    const g = goals[k]
    if (!(typeof g === 'number' && g > 0)) return { kind: k, percent: null }
    const expected = ended ? g : (g * day) / days
    return { kind: k, expected: Math.round(expected * 10) / 10, percent: Math.min(100, Math.round((counts[k] / expected) * 100)) }
  })
  const counted = rows.filter((r) => r.percent !== null)
  const percent = counted.length ? Math.round(counted.reduce((s, r) => s + r.percent, 0) / counted.length) : null
  return { rows, percent, light: percent === null ? null : percent >= 80 ? 'green' : percent >= 50 ? 'yellow' : 'red' }
}
const pad = (n) => String(n).padStart(2, '0')
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

// ============================================================ the rules, with no browser
{
  check('rules: the plan the check uses gives a monthly goal for each kind, the plan\'s own a year / 12', eq(G, { meeting: 7.1, showing: 28.3, deal: 1.4, recruit: 0.3 }), G)
  check('rules: a month has its own number of days, a leap February too, and what is not a month has none', eq(['2026-12', '2026-11', '2026-02', '2028-02', '2100-02', '2026-13', 'junk'].map(R.daysInMonth), [31, 30, 28, 29, 28, 0, 0]))
  check('rules: the month before and the month after cross a year', eq([R.addMonths('2026-12', 1), R.addMonths('2026-01', -1), R.addMonths('2026-12', -1), R.addMonths('2026-03', -14)], ['2027-01', '2025-12', '2026-11', '2025-01']))
  check('rules: a month is written by its name and its year', eq([R.monthLabel('2026-12'), R.monthLabel('2027-01'), R.monthLabel('nope')], ['דצמבר 2026', 'ינואר 2027', '']))
  check('rules: a month that did not begin is never shown: it becomes the running month, and so does what is not a month', eq([R.shownMonth('2027-01', '2026-12'), R.shownMonth('2099-05', '2026-12'), R.shownMonth('junk', '2026-12'), R.shownMonth(null, '2026-12'), R.shownMonth('2026-11', '2026-12'), R.shownMonth('2026-12', '2026-12')], ['2026-12', '2026-12', '2026-12', '2026-12', '2026-11', '2026-12']))
  check('rules: there is a next month only up to the running one', R.canGoNext('2026-11', '2026-12') && !R.canGoNext('2026-12', '2026-12') && !R.canGoNext('2027-01', '2026-12'))

  // half past midnight on the 1st of December in Israel is still the 30th of November in UTC
  const edge = new Date('2026-11-30T22:30:00Z')
  check('rules: the day key follows the local clock, not UTC: 00:30 on the 1st in Israel is the 1st, and its month is December', A.dayKey(edge) === '2026-12-01' && A.monthOf(A.dayKey(edge)) === '2026-12' && edge.toISOString().slice(0, 7) === '2026-11', A.dayKey(edge))
  const late = new Date('2026-12-31T21:59:00Z')
  check('rules: 23:59 on the 31st in Israel is still December', A.dayKey(late) === '2026-12-31' && A.monthOf(A.dayKey(late)) === '2026-12')

  const entries = [E('meeting', '2026-12-01'), E('meeting', '2026-12-31'), E('meeting', '2026-11-30'), E('meeting', '2027-01-01'), E('showing', '2026-12-15'), E('deal', '2026-12-15', 'demo-a1'), E('recruit', '2025-12-15')]
  check('rules: the records of a month are counted by their day key: the 1st and the 31st are in, the day before and the day after are out', eq(R.countMonth(entries, '2026-12', ME, A.monthOf), { meeting: 2, showing: 1, deal: 0, recruit: 0 }))
  check('rules: another agent\'s record, and the same month of another year, are not counted', eq(R.countMonth(entries, '2026-12', 'demo-a1', A.monthOf), { meeting: 0, showing: 0, deal: 1, recruit: 0 }) && eq(R.countMonth(entries, '2025-12', ME, A.monthOf), { meeting: 0, showing: 0, deal: 0, recruit: 1 }))
  check('rules: the month before and the month after hold their own records', R.countMonth(entries, '2026-11', ME, A.monthOf).meeting === 1 && R.countMonth(entries, '2027-01', ME, A.monthOf).meeting === 1)

  check('rules: expected until today in the running month = monthly goal x days passed (today included) / days in the month', eq([R.expectedSoFar(31, '2026-12', '2026-12-01'), R.expectedSoFar(31, '2026-12', '2026-12-04'), R.expectedSoFar(31, '2026-12', '2026-12-31'), R.expectedSoFar(15, '2026-11', '2026-11-10')], [1, 4, 31, 5]))
  check('rules: in a month that ended, the expected is the whole monthly goal', eq([R.expectedSoFar(7.1, '2026-11', '2026-12-01'), R.expectedSoFar(7.1, '2026-11', '2026-12-20'), R.expectedSoFar(7.1, '2025-12', '2026-12-20')], [7.1, 7.1, 7.1]))
  check('rules: a goal that is missing, 0 or not a number expects nothing, and so does a month that did not begin', eq([null, undefined, 0, -3, NaN, Infinity].map((g) => R.expectedSoFar(g, '2026-12', '2026-12-10')), [null, null, null, null, null, null]) && R.expectedSoFar(5, '2027-01', '2026-12-10') === null)

  const st = (counts, today = '2026-12-10', goals = { meeting: 31, showing: 31, deal: 31, recruit: 31 }, planDone = true, month = '2026-12') => R.monthStatus({ planDone, goals, counts: { meeting: 0, showing: 0, deal: 0, recruit: 0, ...counts }, month, today })
  check('rules: a kind is counted up to 100% and no more', st({ meeting: 500 }).rows[0].percent === 100 && st({ meeting: 10 }).rows[0].percent === 100 && st({ meeting: 5 }).rows[0].percent === 50)
  check('rules: the month\'s percent is the average of the kinds that have a goal', st({ meeting: 500, showing: 5 }).percent === 38 && st({ meeting: 10, showing: 10, deal: 10, recruit: 10 }).percent === 100)
  const z = st({ meeting: 10, showing: 5 }, '2026-12-10', { meeting: 31, showing: 31, deal: 0, recruit: null })
  check('rules: a goal of 0 and a missing goal are left out of the average, and have no bar', z.counted === 2 && z.percent === 75 && eq(z.rows.map((r) => r.percent), [100, 50, null, null]) && eq(z.rows.map((r) => r.counted), [true, true, false, false]))
  check('rules: a goal that is not a number is left out too, and nothing is ever divided by zero', ((s) => s.counted === 1 && s.percent === 100 && s.rows.every((r) => r.percent === null || Number.isFinite(r.percent)))(st({ meeting: 10 }, '2026-12-10', { meeting: 31, showing: NaN, deal: 'x', recruit: -2 })))
  const lightAt = (pct) => R.lightOf(pct)
  check('rules: green from 80, yellow from 50 to 79, red under 50', eq([100, 80, 79, 50, 49, 0].map(lightAt), ['green', 'green', 'yellow', 'yellow', 'red', 'red']))
  const allFour = (n) => ({ meeting: n, showing: n, deal: n, recruit: n })
  check('rules: the colour of a month follows its percent', eq([st(allFour(10)).light, st(allFour(8)).light, st(allFour(5)).light, st(allFour(4)).light, st({}).light], ['green', 'green', 'yellow', 'red', 'red']) && st(allFour(8)).percent === 80 && st(allFour(4)).percent === 40)
  check('rules: on the 1st and the 2nd of the running month it is grey "החודש התחיל", and the percent is still there', eq([st({}, '2026-12-01').light, st({}, '2026-12-02').light, st({}, '2026-12-03').light], ['month-start', 'month-start', 'red']) && st({}, '2026-12-01').percent === 0 && st({ meeting: 1 }, '2026-12-02').percent === 13)
  check('rules: a month that ended is never "החודש התחיל", even when today is the 1st', st({}, '2026-12-01', undefined, true, '2026-11').light === 'red' && st(allFour(31), '2026-12-02', undefined, true, '2026-11').light === 'green' && st({}, '2026-12-01', undefined, true, '2026-11').ended === true)
  check('rules: with no plan it is grey "עוד אין תוכנית" and never red, whatever was written', eq([st({}, '2026-12-10', null, false).light, st(allFour(0), '2026-12-10', { meeting: 31, showing: 31, deal: 31, recruit: 31 }, false).light, st(allFour(9), '2026-12-01', null, false).light, st({}, '2026-12-10', null, true).light], ['no-plan', 'no-plan', 'no-plan', 'no-plan']) && st({}, '2026-12-10', null, false).percent === null && st({ meeting: 3 }, '2026-12-10', null, false).rows[0].count === 3)
  check('rules: a plan with no monthly goal at all is grey too, never red', ((s) => s.light === 'no-goals' && s.percent === null)(st({}, '2026-12-10', { meeting: 0, showing: 0, deal: null, recruit: 0 })))
  check('rules: the days that passed: today included in the running month, every day in a month that ended', eq([R.daysPassed('2026-12', '2026-12-01'), R.daysPassed('2026-12', '2026-12-31'), R.daysPassed('2026-11', '2026-12-05'), R.daysPassed('2027-01', '2026-12-05')], [1, 31, 30, 0]))
  const real = sums({ meeting: 3, showing: 10, deal: 0, recruit: 0 }, G, 10, 31)
  const mine = R.monthStatus({ planDone: true, goals: G, counts: { meeting: 3, showing: 10, deal: 0, recruit: 0 }, month: '2026-12', today: '2026-12-10' })
  check('rules: the sums of the file match the sums this check works out by itself', mine.percent === real.percent && mine.light === real.light && eq(mine.rows.map((r) => r.percent), real.rows.map((r) => r.percent)), { mine: mine.percent, real })
}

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
  for (const mode of ['day', 'night']) {
    const t = `${d} ${mode}`
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
    await page.setViewport(dev.vp)
    await page.emulateTimezone('Asia/Jerusalem')
    // the clock of the page: the real one, unless the check wrote a moment into "p24-now"
    await page.evaluateOnNewDocument(() => {
      let fixed = null
      try {
        fixed = localStorage.getItem('p24-now')
      } catch {
        /* no storage on this page */
      }
      if (!fixed) return
      const Real = Date
      const at = Number(fixed)
      // the same Date, with "now" held at one moment. It hands back real Date objects, so everything else works as it does
      function Fixed(...a) {
        if (!new.target) return new Real(at).toString()
        return a.length ? new Real(...a) : new Real(at)
      }
      Fixed.prototype = Real.prototype
      Fixed.now = () => at
      Fixed.parse = Real.parse
      Fixed.UTC = Real.UTC
      window.Date = Fixed
    })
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
    /** a picture of the screen, with `sel` right under the zone's header when it is given */
    const shot = async (name, sel) => {
      await page.evaluate((s) => {
        const el = s && document.querySelector(s)
        const top = document.querySelector('.zn-top')?.getBoundingClientRect().height ?? 0
        window.scrollTo(0, el ? Math.max(0, el.getBoundingClientRect().top + scrollY - top - 14) : 0)
      }, sel ?? null)
      await wait(350)
      await page.screenshot({ path: `${out}/${d}-${mode}-${name}.png` })
    }
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const path = () => page.evaluate(() => (location.pathname + location.search).replace(/^.*\/green/, ''))
    const go = async (p) => {
      await page.goto(green + p, { waitUntil: 'networkidle0' })
      await wait(450)
    }
    const stored = () => page.evaluate(() => localStorage.getItem('nadlanup-zone'))
    const envOf = (modules, role = 'agent') => ({ version: 7, demo: true, savedAt: 1, data: { role, agents: AGENTS, modules } })
    const write = (env) => page.evaluate((e) => localStorage.setItem('nadlanup-zone', JSON.stringify(e)), env)
    const clean = () => page.evaluate(() => localStorage.removeItem('nadlanup-zone'))
    /** the moment the page believes it is: a local time in Israel ("2026-12-10T10:00:00+02:00"), or null for the real clock */
    const setNow = (iso) => page.evaluate((v) => (v === null ? localStorage.removeItem('p24-now') : localStorage.setItem('p24-now', String(v))), iso === null ? null : new Date(iso).getTime())
    const click = async (sel, ms = 420) => {
      await page.$eval(sel, (b) => b.click())
      await wait(ms)
    }
    const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
    const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null, sel)
    /** the whole report as the screen holds it */
    const report = () =>
      page.evaluate(() => {
        const r = document.querySelector('[data-report-screen]')
        if (!r) return null
        const tx = (el) => el?.textContent.replace(/\s+/g, ' ').trim() ?? null
        return {
          month: r.dataset.month,
          light: r.dataset.light,
          percent: r.dataset.percent,
          total: +r.dataset.total,
          label: tx(r.querySelector('[data-month-label]')),
          days: tx(r.querySelector('[data-month-days]')),
          pill: tx(r.querySelector('[data-report-pill]')),
          pillLight: r.querySelector('[data-report-pill]')?.dataset.light,
          ring: tx(r.querySelector('.rp-ring-num')),
          ringLight: r.querySelector('.rp-ring')?.dataset.light,
          line: tx(r.querySelector('[data-report-line]')),
          plan: tx(r.querySelector('[data-act="build-plan"]')),
          nextOff: r.querySelector('[data-act="month-next"]').disabled,
          foot: r.querySelector('[data-report-foot]')?.dataset.reportFoot,
          reds: r.querySelectorAll('[data-light="red"], [data-kind-light="red"]').length,
          all: tx(r),
          kinds: [...r.querySelectorAll('[data-kind]')].map((k) => ({
            kind: k.dataset.kind,
            name: tx(k.querySelector('h3')),
            count: k.dataset.count,
            big: tx(k.querySelector('.rp-big')),
            goal: k.dataset.goal,
            goalText: tx(k.querySelector('[data-kind-goal]')),
            expected: k.dataset.expected,
            expectedText: tx(k.querySelector('[data-kind-expected]')),
            expectedName: tx(k.querySelector('.rp-kind-facts div:last-child dt')),
            percent: k.dataset.percent,
            pctText: tx(k.querySelector('.rp-kind-pct')),
            light: k.dataset.kindLight,
            bar: !!k.querySelector('[role="progressbar"]'),
            none: tx(k.querySelector('[data-kind-nogoal]')),
          })),
        }
      })
    const pcts = (rep) => rep.kinds.map((k) => (k.percent === '' ? null : +k.percent))
    const counts = (rep) => rep.kinds.map((k) => +k.count)
    /** the button "רישום פעילות" that can be seen: in its place on a computer, floating on a phone */
    const logBtn = () => page.evaluate(() => [...document.querySelectorAll('[data-act="log-open"]')].filter((b) => getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().width > 0).map((b) => ({ where: b.dataset.logBtn, text: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height) })))

    // ============================================================ 1. the clean demo, on the real clock
    const now = new Date()
    const thisMonth = A.monthOf(keyOf(now))
    await go('/app/zone')
    const tile = await page.evaluate(() => ((a) => (a ? { chip: a.querySelector('.zn-chip')?.textContent.trim(), state: a.querySelector('.zn-chip')?.dataset.chip, title: a.querySelector('strong')?.textContent.trim(), line: a.querySelector('small')?.textContent.trim() } : null))(document.querySelector('[data-tile="report"]')))
    check(`${t}: the home still has the tile "דוח חודשי", and it is marked "פתוח"`, tile?.title === 'דוח חודשי' && tile.chip === 'פתוח' && tile.state === 'open' && tile.line.length > 8, tile)
    const before = await stored()
    await click('[data-tile="report"]', 700)
    check(`${t}: a tap on the tile opens the screen "דוח חודשי", not a "בקרוב" page`, (await path()) === '/app/zone/report' && (await text('[data-report-screen] h1')) === 'דוח חודשי' && !(await has('[data-soon]')))
    let rep = await report()
    check(`${t}: the head shows the name of the running month and its year`, rep.label === R.monthLabel(thisMonth) && rep.month === thisMonth && /^(ינואר|פברואר|מרץ|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר) \d{4}$/.test(rep.label), rep.label)
    check(`${t}: under the month, the day of the month out of its days`, rep.days === `יום ${now.getDate()} מתוך ${R.daysInMonth(thisMonth)}`, rep.days)
    check(`${t}: clean demo: Maya has no plan, so the screen is grey "עוד אין תוכנית"`, rep.light === 'no-plan' && rep.pill === 'עוד אין תוכנית' && rep.pillLight === 'no-plan' && rep.ringLight === 'no-plan' && rep.percent === '' && rep.ring === null, rep)
    check(`${t}: clean demo: nothing on the screen is red`, rep.reds === 0 && !/צריך חיזוק/.test(rep.all))
    check(`${t}: clean demo: the four kinds of prompt 19, by their names, in order`, eq(rep.kinds.map((k) => [k.kind, k.name]), [['meeting', 'פגישות'], ['showing', 'הצגות נכס'], ['deal', 'עסקאות שנסגרו'], ['recruit', 'גיוסים']]), rep.kinds.map((k) => k.name))
    check(`${t}: clean demo: no records were invented: every kind shows 0, with no goal and no bar`, eq(counts(rep), [0, 0, 0, 0]) && rep.total === 0 && rep.kinds.every((k) => k.big === '0' && k.goal === '' && !k.bar && k.none === 'היעד יופיע אחרי בניית התוכנית'), rep.kinds)
    check(`${t}: clean demo: a button leads to "התוכנית שלי"`, rep.plan === 'לתוכנית שלי' && (await page.$eval('[data-act="build-plan"]', (a) => a.getAttribute('href').endsWith('/app/zone/plan'))))
    check(`${t}: clean demo: the button "רישום פעילות" is there, as on the home`, ((b) => b.length === 1 && b[0].text === 'רישום פעילות' && b[0].where === (d === 'phone' ? 'fab' : 'inline') && b[0].h >= 44)(await logBtn()), await logBtn())
    check(`${t}: the screen does not scroll sideways`, (await sideways()) <= 0, await sideways())
    for (const [name, sel, need] of [
      ['the title', '.rp-head h1', 3],
      ['the line under the title', '.rp-head p', 4.5],
      ['the month', '[data-month-label]', 3],
      ['the day of the month', '[data-month-days]', 4.5],
      ['the state', '[data-report-pill]', 4.5],
      ['the line of the state', '[data-report-line]', 4.5],
      ['the name of a kind', '.rp-kind h3', 4.5],
      ['the big number', '.rp-big', 3],
      ['the words by the number', '.rp-kind-count span', 4.5],
      ['the line of a kind with no goal', '[data-kind-nogoal]', 4.5],
      ['the foot', '.rp-foot p', 4.5],
      ['"איך חישבנו"', '[data-act="how"]', 4.5],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly (${need} to 1 at least)`, c !== null && c >= need, c)
    }
    const targets = await page.evaluate(() => ['[data-act="month-prev"]', '[data-act="month-next"]', '[data-act="how"]', '[data-act="build-plan"]'].map((s) => ((b) => [Math.round(b.width), Math.round(b.height)])(document.querySelector(s).getBoundingClientRect())))
    check(`${t}: every button is 44px at least`, targets.every(([w, h]) => w >= 44 && h >= 44), targets)
    await shot('1-clean-demo')
    await shot('1b-clean-demo-kinds', '.rp-kinds')

    // a month that did not begin cannot be reached
    check(`${t}: on the running month, "לחודש הבא" is switched off`, rep.nextOff === true && (await page.$eval('[data-act="month-next"]', (b) => b.getAttribute('aria-label'))) === 'החודש הבא עוד לא התחיל')
    await click('[data-act="month-next"]')
    check(`${t}: a tap on it changes nothing`, (await report()).month === thisMonth && (await path()) === '/app/zone/report')
    await go('/app/zone/report?m=' + R.addMonths(thisMonth, 1))
    check(`${t}: the address of next month shows the running month`, (await report()).month === thisMonth && (await report()).label === R.monthLabel(thisMonth))
    await go('/app/zone/report?m=2099-01')
    check(`${t}: the address of a far month, and of something that is not a month, show the running month`, (await report()).month === thisMonth)
    await go('/app/zone/report?m=nonsense')
    check(`${t}: an address that is not a month shows the running month, with no error`, (await report()).month === thisMonth && errors.length === 0, errors.slice(0, 2))
    await click('[data-act="month-prev"]')
    rep = await report()
    const lastMonth = R.addMonths(thisMonth, -1)
    check(`${t}: "לחודש הקודם" shows the month before, by its name, and says that it ended`, rep.month === lastMonth && rep.label === R.monthLabel(lastMonth) && rep.days === 'החודש הסתיים' && rep.nextOff === false && (await path()) === '/app/zone/report?m=' + lastMonth, rep.label)
    check(`${t}: with no plan a month that ended is grey too, never red`, rep.light === 'no-plan' && rep.reds === 0)
    await click('[data-act="month-prev"]')
    check(`${t}: and the month before that`, (await report()).month === R.addMonths(thisMonth, -2))
    await click('[data-act="month-next"]')
    check(`${t}: "לחודש הבא" comes back one month`, (await report()).month === lastMonth)
    await click('[data-act="month-now"]')
    check(`${t}: "חזרה לחודש הנוכחי" comes back to the running month, and the button goes`, (await report()).month === thisMonth && !(await has('[data-act="month-now"]')) && (await path()) === '/app/zone/report')
    await click('[data-act="how"]')
    check(`${t}: clean demo: "איך חישבנו" opens, says the formula in words, and that no plan is not red`, (await page.$eval('[data-act="how"]', (b) => b.getAttribute('aria-expanded'))) === 'true' && /הצפוי עד היום = היעד החודשי, כפול מספר הימים שעברו בחודש/.test((await text('[data-report-how]')) ?? '') && (await text('[data-how="no-plan"]')) === 'עוד אין תוכנית, ולכן אין מול מה לחשב. זה לא נספר ככתום.')
    await page.reload({ waitUntil: 'networkidle0' })
    await wait(400)
    const after = await stored()
    const snap = after === null ? null : JSON.parse(after).data.modules
    check(`${t}: clean demo: after the visit and a reload the zone's data is exactly as it was`, after === before, { before: before?.length, after: after?.length })
    check(`${t}: clean demo: Maya still has no plan and no records`, snap === null || (!snap.plan?.done && (snap.activity?.entries ?? []).length === 0))
    check(`${t}: clean demo: no errors in the page`, errors.length === 0, errors.slice(0, 3))

    // ============================================================ 2. a plan and no records (the 10th of December 2026)
    // from here on the plan and the records are written by this check alone. They are not part of the demo.
    await setNow('2026-12-10T10:00:00+02:00')
    await write(envOf({ plan: planOf() }))
    const wrote2 = await stored()
    await go('/app/zone/report')
    rep = await report()
    let want = sums({ meeting: 0, showing: 0, deal: 0, recruit: 0 }, G, 10, 31)
    check(`${t}: with a plan and no records the screen is not empty: December 2026, day 10 of 31, zeros against the goals`, rep.label === 'דצמבר 2026' && rep.days === 'יום 10 מתוך 31' && eq(counts(rep), [0, 0, 0, 0]) && rep.kinds.every((k) => k.bar && k.big === '0'), rep)
    check(`${t}: each kind shows the monthly goal of the plan as the plan has it`, eq(rep.kinds.map((k) => [+k.goal, k.goalText]), [[7.1, '7.1'], [28.3, '28.3'], [1.4, '1.4'], [0.3, '0.3']]), rep.kinds.map((k) => k.goalText))
    check(`${t}: each kind shows what was expected until today: goal x 10 / 31`, eq(rep.kinds.map((k) => +k.expected), want.rows.map((r) => r.expected)) && eq(rep.kinds.map((k) => k.expectedText), want.rows.map((r) => String(r.expected))) && rep.kinds.every((k) => k.expectedName === 'צפוי עד היום'), rep.kinds.map((k) => k.expectedText))
    check(`${t}: nothing was written, so the month is under 50%: "צריך חיזוק", with no blame`, rep.light === 'red' && rep.pill === 'צריך חיזוק' && rep.percent === '0' && rep.ring === '0%' && !/אשמ|נכשל|כישלון|גרוע|חלש|לא עמד/.test(rep.all), rep.pill)
    check(`${t}: an empty month gets a warm line and the button "רישום פעילות"`, rep.foot === 'empty' && /וזה בסדר גמור/.test((await text('.rp-foot p')) ?? '') && (await logBtn()).length === 1)
    check(`${t}: the income goal and the average commission are not on the screen, and no sum of money`, !/500,?000|30,?000|₪|ש"ח|שקל|עמל|הכנס/.test(rep.all), rep.all.match(/500,?000|30,?000|₪|ש"ח|שקל|עמל|הכנס/)?.[0])
    for (const [name, sel, need] of [
      ['the percent in the ring', '.rp-ring-num', 3],
      ['"צריך חיזוק"', '[data-report-pill]', 4.5],
      ['a fact\'s name', '.rp-kind-facts dt', 4.5],
      ['a fact\'s number', '.rp-kind-facts dd', 4.5],
      ['a kind\'s percent', '.rp-kind-pct', 4.5],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly (${need} to 1 at least)`, c !== null && c >= need, c)
    }
    await shot('2-check-plan-no-records')
    // the screen read, and kept nothing
    await page.reload({ waitUntil: 'networkidle0' })
    await wait(400)
    check(`${t}: reading the report keeps nothing: after a reload the zone's data is exactly what was written`, (await stored()) === wrote2)
    // a record that is written from here enters the report at once
    await click('[data-act="log-open"]:not([style*="display: none"])' + (d === 'phone' ? '[data-log-btn="fab"]' : '[data-log-btn="inline"]'), 500)
    await click('[data-log-type="meeting"]', 700)
    rep = await report()
    check(`${t}: "רישום פעילות" from the report writes one meeting, and the report counts it at once`, eq(counts(rep), [1, 0, 0, 0]) && rep.foot === 'some' && JSON.parse(await stored()).data.modules.activity.entries.length === 1, counts(rep))

    // ============================================================ 3. records: green, yellow, red, and the days at the edge of the month
    const outside = [E('meeting', '2026-11-30'), E('meeting', '2027-01-01'), E('showing', '2025-12-10'), E('meeting', '2026-12-10', 'demo-a1'), E('deal', '2026-12-09', 'demo-a2')]
    const inMonth = (c) => [E('meeting', '2026-12-01', ME, SECRET), ...(c.meeting > 1 ? [E('meeting', '2026-12-31')] : []), ...many('meeting', Math.max(0, c.meeting - 2), '2026-12-08'), ...many('showing', c.showing, '2026-12-05'), ...many('deal', c.deal, '2026-12-09'), ...many('recruit', c.recruit, '2026-12-10')]
    for (const [name, c, light, pill] of [
      ['green', { meeting: 3, showing: 10, deal: 1, recruit: 1 }, 'green', 'בקצב טוב'],
      ['yellow', { meeting: 3, showing: 10, deal: 0, recruit: 0 }, 'yellow', 'בדרך, עוד קצת'],
      ['red', { meeting: 1, showing: 0, deal: 0, recruit: 0 }, 'red', 'צריך חיזוק'],
    ]) {
      await write(envOf({ plan: planOf(), activity: { entries: [...outside, ...inMonth(c)] } }))
      await go('/app/zone/report')
      rep = await report()
      want = sums(c, G, 10, 31)
      check(`${t}: ${name}: the records of December are counted by their day, the 1st and the 31st included; another month, another year and another agent are not`, eq(counts(rep), KINDS.map((k) => c[k])) && rep.total === KINDS.reduce((s, k) => s + c[k], 0), counts(rep))
      check(`${t}: ${name}: each kind's percent is what was written against the expected, 100 at most`, eq(pcts(rep), want.rows.map((r) => r.percent)) && pcts(rep).every((p) => p <= 100) && rep.kinds.every((k) => k.pctText === k.percent + '%'), pcts(rep))
      check(`${t}: ${name}: the month's percent is the average of the four, and the state is "${pill}"`, +rep.percent === want.percent && want.light === light && rep.light === light && rep.pill === pill && rep.pillLight === light && rep.ringLight === light && rep.ring === want.percent + '%', { got: rep.percent, want })
      check(`${t}: ${name}: a kind's bar has the colour of its own percent`, eq(rep.kinds.map((k) => k.light), want.rows.map((r) => (r.percent >= 80 ? 'green' : r.percent >= 50 ? 'yellow' : 'red'))), rep.kinds.map((k) => k.light))
      check(`${t}: ${name}: the note of a record is not on the screen`, !rep.all.includes(SECRET) && !/הערה/.test(rep.all))
      const c1 = await contrastOf(page, '[data-report-pill]')
      check(`${t}: ${name}: the state reads clearly (4.5 to 1 at least), and comes with words and a sign, not a colour alone`, c1 >= 4.5 && (await has('[data-report-pill] svg')), c1)
      if (name === 'green') {
        check(`${t}: green: 3 meetings against 2.3 expected are 100%, not more`, rep.kinds[0].percent === '100' && rep.kinds[0].expectedText === '2.3')
        await shot('3-check-green')
      }
      if (name === 'yellow') await shot('4-check-yellow')
      if (name === 'red') {
        await click('[data-act="how"]')
        const how = await page.evaluate(() => ({ formula: document.querySelector('[data-how="formula"]')?.textContent.replace(/\s+/g, ' ').trim(), goal: document.querySelector('[data-how="goal"]')?.textContent.replace(/\s+/g, ' ').trim(), rows: [...document.querySelectorAll('[data-how-row]')].map((l) => l.textContent.replace(/\s+/g, ' ').trim()), avg: document.querySelector('[data-how="average"]')?.textContent.replace(/\s+/g, ' ').trim(), scale: document.querySelector('[data-how="scale"]')?.textContent.replace(/\s+/g, ' ').trim() }))
        check(`${t}: "איך חישבנו" says the formula in words, with the days of this month`, how.formula === 'הצפוי עד היום = היעד החודשי, כפול מספר הימים שעברו בחודש (10 מתוך 31, מה-1 ועד היום), חלקי 31.' && /היעד השנתי שבתוכנית, חלקי 12/.test(how.goal), how.formula)
        check(`${t}: "איך חישבנו" shows the agent's own numbers for each kind`, eq(how.rows, ['פגישותיעד חודשי 7.1, צפוי עד היום 2.3, נרשמו 1: 44%', 'הצגות נכסיעד חודשי 28.3, צפוי עד היום 9.1, נרשמו 0: 0%', 'עסקאות שנסגרויעד חודשי 1.4, צפוי עד היום 0.5, נרשמו 0: 0%', 'גיוסיםיעד חודשי 0.3, צפוי עד היום 0.1, נרשמו 0: 0%']), how.rows)
        check(`${t}: "איך חישבנו" shows the average and the scale of the colours`, how.avg === 'הממוצע של 4 סוגים: (44 + 0 + 0 + 0) / 4 = 11%' && how.scale === 'ירוק מ-80%, צהוב מ-50% עד 79%, כתום מתחת ל-50%.', how)
        check(`${t}: the screen with "איך חישבנו" open does not scroll sideways`, (await sideways()) <= 0)
        await shot('5-check-red-how', '.rp-how-wrap')
      }
    }
    // numbers inside Hebrew
    const nums = await page.evaluate(() => [...document.querySelectorAll('[data-report-screen] bdi.ac-num')].map((b) => ({ dir: getComputedStyle(b).direction, text: b.textContent.trim() })))
    check(`${t}: every number on the screen is written left to right, so Hebrew never turns it over`, nums.length > 20 && nums.every((n) => n.dir === 'ltr' && /^[\d.,%()+/= ]+$/.test(n.text)), nums.filter((n) => n.dir !== 'ltr' || !/^[\d.,%()+/= ]+$/.test(n.text)).slice(0, 3))

    // a month that ended: November, seen from the 10th of December
    await write(envOf({ plan: planOf(), activity: { entries: [...outside, ...many('meeting', 5, '2026-11-01'), ...many('showing', 30, '2026-11-12'), E('deal', '2026-11-29')] } }))
    await go('/app/zone/report?m=2026-11')
    rep = await report()
    want = sums({ meeting: 6, showing: 30, deal: 1, recruit: 0 }, G, 30, 30, true)
    check(`${t}: November, which ended: the 1st and the 30th are counted, and the expected is the whole monthly goal`, rep.label === 'נובמבר 2026' && rep.days === 'החודש הסתיים' && eq(counts(rep), [6, 30, 1, 0]) && eq(rep.kinds.map((k) => k.expectedText), ['7.1', '28.3', '1.4', '0.3']) && rep.kinds.every((k) => k.expectedName === 'צפוי בחודש'), rep.kinds.map((k) => [k.count, k.expectedText]))
    check(`${t}: November: the percents and the colour follow the whole goal`, eq(pcts(rep), want.rows.map((r) => r.percent)) && +rep.percent === want.percent && rep.light === want.light, { got: pcts(rep), want })
    await click('[data-act="how"]')
    check(`${t}: November: "איך חישבנו" says that the month ended and the whole goal is expected`, (await text('[data-how="formula-ended"]')) === 'נובמבר 2026 כבר הסתיים, ולכן הצפוי הוא היעד החודשי המלא.' && !(await has('[data-how="formula"]')))
    await shot('7-check-month-ended')
    await click('[data-act="month-next"]')
    check(`${t}: from November "לחודש הבא" leads to December, and there it is switched off`, (await report()).month === '2026-12' && (await report()).nextOff === true && eq(counts(await report()), [0, 0, 0, 0]))

    // a goal of 0: no bar, and out of the average
    const zeroInputs = { ...INPUTS, recruitsPerYear: 0 }
    await write(envOf({ plan: planOf(zeroInputs), activity: { entries: [...many('meeting', 3, '2026-12-03'), ...many('showing', 10, '2026-12-03'), E('deal', '2026-12-03'), E('recruit', '2026-12-03')] } }))
    await go('/app/zone/report')
    rep = await report()
    check(`${t}: a monthly goal of 0 has no bar and is not counted: the average is of three kinds, and the record is still shown`, rep.kinds[3].bar === false && rep.kinds[3].percent === '' && rep.kinds[3].none === 'אין יעד חודשי בתוכנית' && rep.kinds[3].big === '1' && rep.percent === '100' && /בממוצע של 3 סוגים/.test(rep.all), rep.kinds[3])
    await click('[data-act="how"]')
    check(`${t}: "איך חישבנו" says that the kind with no goal is not in the sum`, /אין יעד חודשי, ולכן לא נכנס לחישוב/.test((await text('[data-how-row="recruit"]')) ?? '') && /הממוצע של 3 סוגים: \(100 \+ 100 \+ 100\) \/ 3 = 100%/.test((await text('[data-how="average"]')) ?? ''))

    // ============================================================ 4. the start of a month
    // 00:30 on the 1st of December in Israel. In UTC it is still the 30th of November.
    await setNow('2026-12-01T00:30:00+02:00')
    await write(envOf({ plan: planOf(), activity: { entries: [E('meeting', '2026-12-01'), E('meeting', '2026-11-30'), E('showing', '2026-11-30')] } }))
    await go('/app/zone/report')
    rep = await report()
    check(`${t}: half past midnight on the 1st, by the local clock and not by UTC: the month is December, day 1 of 31`, rep.month === '2026-12' && rep.label === 'דצמבר 2026' && rep.days === 'יום 1 מתוך 31', rep.label + ' ' + rep.days)
    check(`${t}: the record of the 1st is in December, the records of the 30th are not`, eq(counts(rep), [1, 0, 0, 0]), counts(rep))
    check(`${t}: on the 1st it is grey "החודש התחיל", nothing is red, and the percent is still shown`, rep.light === 'month-start' && rep.pill === 'החודש התחיל' && rep.ringLight === 'month-start' && rep.reds === 0 && rep.percent === '25' && rep.ring === '25%' && eq(rep.kinds.map((k) => k.light), ['month-start', 'month-start', 'month-start', 'month-start']) && eq(pcts(rep), [100, 0, 0, 0]), rep)
    const c2 = await contrastOf(page, '[data-report-pill]')
    check(`${t}: "החודש התחיל" reads clearly (4.5 to 1 at least)`, c2 >= 4.5, c2)
    await click('[data-act="how"]')
    check(`${t}: "איך חישבנו" explains why there is no colour yet`, (await text('[data-how="month-start"]')) === 'ב-1 וב-2 לחודש החודש רק התחיל, ולכן עוד לא מוצג צבע.' && !(await has('[data-how="scale"]')))
    await shot('6-check-month-start')
    await click('[data-act="month-prev"]')
    rep = await report()
    check(`${t}: from the 1st, last month is a month that ended: it takes its colour, and is not "החודש התחיל"`, rep.month === '2026-11' && rep.days === 'החודש הסתיים' && rep.light === 'red' && eq(counts(rep), [1, 1, 0, 0]), rep.light)
    await setNow('2026-12-02T23:50:00+02:00')
    await go('/app/zone/report')
    rep = await report()
    check(`${t}: on the 2nd it is still grey "החודש התחיל"`, rep.days === 'יום 2 מתוך 31' && rep.light === 'month-start' && rep.reds === 0 && rep.percent !== '')
    await setNow('2026-12-03T00:10:00+02:00')
    await go('/app/zone/report')
    rep = await report()
    check(`${t}: on the 3rd the colour is back`, rep.days === 'יום 3 מתוך 31' && rep.light !== 'month-start' && ['green', 'yellow', 'red'].includes(rep.light), rep.light)
    await setNow('2026-12-31T23:59:00+02:00')
    await go('/app/zone/report')
    rep = await report()
    check(`${t}: at 23:59 on the 31st it is still December, day 31 of 31, and the expected is the whole goal`, rep.month === '2026-12' && rep.days === 'יום 31 מתוך 31' && eq(rep.kinds.map((k) => k.expectedText), ['7.1', '28.3', '1.4', '0.3']), rep.days)
    // no plan on the 1st: "עוד אין תוכנית" comes first, and nothing is red
    await setNow('2026-12-01T09:00:00+02:00')
    await write(envOf({ activity: { entries: [E('meeting', '2026-12-01')] } }))
    await go('/app/zone/report')
    rep = await report()
    check(`${t}: with no plan and a record, the record is counted and the state stays grey "עוד אין תוכנית"`, rep.light === 'no-plan' && rep.reds === 0 && eq(counts(rep), [1, 0, 0, 0]) && rep.plan === 'לתוכנית שלי')

    // ============================================================ 5. what the screen keeps, and who sees it
    await setNow('2026-12-10T10:00:00+02:00')
    await write(envOf({ plan: planOf(), activity: { entries: [...outside, ...inMonth({ meeting: 3, showing: 10, deal: 0, recruit: 0 })] } }))
    const wrote5 = await stored()
    await go('/app/zone/report')
    await click('[data-act="month-prev"]')
    await click('[data-act="month-prev"]')
    await click('[data-act="month-now"]')
    await click('[data-act="how"]')
    await page.reload({ waitUntil: 'networkidle0' })
    await wait(400)
    check(`${t}: moving between months and opening "איך חישבנו" keep nothing: after a reload the zone's data is exactly as it was`, (await stored()) === wrote5 && JSON.parse(await stored()).version === 7)
    check(`${t}: the report after the reload is the same report`, ((r) => r.light === 'yellow' && eq(counts(r), [3, 10, 0, 0]))(await report()))
    // the manager has no side to this screen
    await write(envOf({ plan: planOf(), activity: { entries: inMonth({ meeting: 3, showing: 10, deal: 0, recruit: 0 }) } }, 'manager'))
    await go('/app/zone/report')
    check(`${t}: a manager is not shown the report: its address leads to the manager's own first screen`, (await path()) === '/app/zone/team' && !(await has('[data-report-screen]')))
    check(`${t}: the manager's menu has no "דוח חודשי"`, !(await page.evaluate(() => [...document.querySelectorAll('nav a')].some((a) => /דוח חודשי/.test(a.textContent)))))
    // the bell of prompt 22 as it was
    await setNow(null)
    await clean()
    await go('/app/zone')
    const bellBefore = await page.evaluate(() => ({ dot: !!document.querySelector('[data-act="zone-alerts"] [data-bell-dot], [data-bell-dot]'), html: document.querySelector('[data-zone-bell], [data-act="zone-alerts"]')?.outerHTML.length ?? 0 }))
    await go('/app/zone/report')
    await go('/app/zone')
    const bellAfter = await page.evaluate(() => ({ dot: !!document.querySelector('[data-act="zone-alerts"] [data-bell-dot], [data-bell-dot]'), html: document.querySelector('[data-zone-bell], [data-act="zone-alerts"]')?.outerHTML.length ?? 0 }))
    check(`${t}: a visit to the report adds nothing to the bell`, eq(bellBefore, bellAfter), { bellBefore, bellAfter })
    check(`${t}: back in the clean demo, the home is whole and nothing was kept by the report`, (await has('[data-zone-home]')) && (await has('[data-onboarding]')) && (await has('[data-tile="report"]')))
    check(`${t}: no errors in the page`, errors.length === 0, errors.slice(0, 3))
    await page.close()
  }
}

// ============================================================ the code
const read = (p) => readFileSync(p, 'utf8')
/** a file without its comments: what the code does, not what it says about itself */
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const screen = read('src/zone/report/Report.tsx')
const math = read('src/zone/report/reportMath.ts')
const css = read('src/styles/zone-report.css')
const schema = read('src/zone/data/schema.ts')
const store = read('src/zone/data/store.ts')
const nav = read('src/zone/zoneNav.ts')
const screens = read('src/zone/ZoneScreens.tsx')
check('code: the version of the data stays 7: the report keeps nothing new', /export const SCHEMA_VERSION = \d+\b/.test(schema))
check('code: the report reads through the zone\'s one data layer, and writes nothing by itself', /from '\.\.\/data\/store'/.test(screen) && /useActivity\(\)/.test(screen) && /usePlan\(\)/.test(screen) && !/zoneActions|localStorage|sessionStorage|setModule/.test(code(screen)) && !/localStorage|sessionStorage/.test(code(math)))
// the name 'report' is in the list of slots since prompt 17. Nothing fills that slot: the report is worked out, not kept
check('code: the store was not given anything for the report, and the slot that was named in prompt 17 is still empty', !/report/i.test(code(store)) && (code(schema).match(/report/gi) ?? []).length === 1 && /export const MODULE_IDS = \[[^\]]*'report'[^\]]*\] as const/.test(schema))
check('code: the note that the demo\'s permissions are in the interface only is still in the store, and the report says it too', (store.match(/the permissions are in the interface only/g) ?? []).length >= 4 && /permissions in this demo are in the interface only/.test(screen) && /real server must enforce/.test(screen))
check('code: the month comes from the day key that already exists (dayKey and monthOf), by the local clock', /import \{[^}]*\bdayKey\b[^}]*\bmonthOf\b[^}]*\} from '\.\.\/activity\/activityMath'/.test(screen) && /const today = dayKey\(\)/.test(screen) && /monthOf\(today\)/.test(screen) && /countMonth\(entries, month, CURRENT_BROKER_ID, monthOf\)/.test(screen))
check('code: nothing in the report reads a clock in UTC, and the rules read no clock at all', !/getUTC|toISOString|Date\.UTC/.test(code(screen)) && !/new Date|Date\.now|getUTC|toISOString/.test(code(math)))
check('code: the monthly goal is the one the plan holds (a year / 12), and is not worked out a second way', /computePlan\(plan\.inputs\)/.test(screen) && /\.month\b/.test(screen) && !/\/ ?12\b/.test(code(screen).replace(/<Num>12<\/Num>/g, '')) && !/\/ ?12\b/.test(code(math).replace(/y \* 12|n \/ 12|n % 12/g, '')))
check('code: the report does not use the example counts of the team screen, and invents no records', [screen, math].every((s) => !/demoCounts|demoEntries|DEMO_PACE|teamMath|useTeam/.test(code(s))))
check('code: no note, no client, no phone, no money, no income goal and no average commission in the screen', !/\.note\b|annualIncome|avgCommission|₪|phone|client|crm/i.test(code(screen)))
// פרומפט 48: בדוח יש עכשיו כפתור הדפסה אחד (window.print). רק הוא והכיתוב שלו מותרים, כל השאר נשאר אסור.
check('code: nothing is exported or sent: no file, no PDF, no mail, no WhatsApp, no print other than the one print button of prompt 48', [screen, math].every((s) => !/mailto:|wa\.me|whatsapp|\bpdf\b|download|window\.print|Blob\(|navigator\.share|clipboard/i.test(code(s).replace('window.print()', '').replace('הדפסה או שמירה כ-PDF', ''))))
check('code: the rules import nothing, so they run as they are', !/^import /m.test(math))
check('code: "דוח חודשי" is the agent\'s screen, built, and still a tile of the home', /id: 'report',\s*title: 'דוח חודשי',\s*icon: FileBarChart,\s*role: 'agent',[\s\S]{0,160}built: true/.test(nav) && /export const HOME_TILES = \['plan', 'activity', 'calendar', 'listings', 'learn', 'report', 'alerts'\]/.test(nav))
check('code: the "בקרוב" page itself is still there for the screens that are not built', /export function Soon\(/.test(screens) && /return <Soon screen=\{screen\} \/>/.test(screens) && /if \(screen\.id === 'report'\) return <ReportScreen \/>/.test(screens))
check('code: no manager\'s report and no alert of the report were built here; the settings screen (prompt 47) exists and opens for the manager only', /screen\.id === 'settings'\) return <SettingsScreen \/>/.test(screens) && /id: 'settings',[\s\S]{0,80}role: 'manager'/.test(nav) && /screen\.role && screen\.role !== role\)\) return <Navigate/.test(screens) && !/report/i.test(code(read('src/zone/quota/Bell.tsx'))) && !/report/i.test(code(read('src/zone/quota/quotaMath.ts'))) && !/report/i.test(code(read('src/zone/team/Team.tsx'))))
check('code: no dashes in the words of the report files', [screen, math, css].every((s) => !/[–—]/.test(s)))
check('code: the motion is switched off for whoever asks for less of it, and the night has its own colours', /prefers-reduced-motion: reduce/.test(css) && /html\[data-mode='night'\] \.rp \{/.test(css))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await browser.close().catch(() => {})
process.exit(failed ? 1 : 0)
