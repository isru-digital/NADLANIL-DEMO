// פרומפט 48 - אזור הסוכן: "התוכנית שלי" ו"דוח חודשי" שנראים כמו מוצר פרימיום.
// הבדיקה פותחת את הדמו המקומי בלבד, ולא שולחת שום דבר לשרת. התוכנית והרישומים לדוגמה נכתבים רק
// לאחסון של הדפדפן שלה, והשעון של הדף נקבע ל-10.12.2026 כדי שהדוח יהיה אותו דוח בכל יום שמריצים.
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב):
//  1. מסך הפתיחה מופיע רק לסוכן שעוד אין לו תוכנית, ורק עד "מתחילים". הוא לא שומר כלום.
//     מי שכבר ענה על שאלה, מי שסיים תוכנית, ומנהל - לא רואים אותו.
//  2. יעדי ברירת המחדל של המנהל (פרומפט 47) מחכים מאחורי מסך הפתיחה כמו שהיו.
//  3. בראש תוכנית מוכנה יש כרטיס עם היעד השנתי והיעדים לשבוע, והמספרים הם של planMath.ts.
//  4. בדוח: כפתור "הדפסה או שמירה כ-PDF" קורא ל-window.print, ובהדפסה נשאר רק הדוח.
//  5. "מאחור" כבר לא אדום: השבב, הפס והטבעת בכתום רגוע. ירוק וצהוב לא השתנו, וגם הספים (80 ו-50).
//  6. המספרים של הדוח הם של reportMath.ts, כמו לפני השינוי.
//  7. אין גלילה הצידה ברוחב 390, ניגודיות טובה ביום ובלילה, ומגע של 44 פיקסלים לפחות.
//  8. הקוד: רק ארבעת הקבצים של הפרומפט שונו. planMath.ts, reportMath.ts, השרת ו-yad2 לא שונו.
// הרצה: node scripts/prompt48-check.mjs [outDir]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const BASE_COMMIT = '8511011'
const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_visual/p48-check'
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
const ME = 'b1'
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
const SCHEMA_NOW = Number(readFileSync('src/zone/data/schema.ts', 'utf8').match(/export const SCHEMA_VERSION = (\d+)/)[1])

const P = await import('../src/zone/plan/planMath.ts')
const R = await import('../src/zone/report/reportMath.ts')
const A = await import('../src/zone/activity/activityMath.ts')
const NOW = '2026-12-10T10:00:00+02:00'
const INPUTS = { annualIncome: 480000, avgCommission: 24000, meetingsPerDeal: 6, showingsPerMeeting: 3, recruitsPerYear: 3, workWeeks: 46 }
const PLAN = { demo: true, step: 3, done: true, inputs: INPUTS, example: { meetingsPerDeal: false, showingsPerMeeting: false }, updatedAt: 5 }
const AGENTS = [
  { id: 'demo-a1', name: 'נועם שגיא', city: 'נתניה', role: 'agent', demo: true },
  { id: 'demo-a2', name: 'טל אברהמי', city: 'חיפה', role: 'agent', demo: true },
]
const SETTINGS = { demo: true, planDefaults: { annualIncome: 360000, avgCommission: null, recruitsPerYear: null }, bell: { low: true, out: true, grant: true, message: true }, updatedAt: 1 }
let seq = 0
const E = (type, date) => ({ id: `t48-${seq++}`, type, date, note: '', agentId: ME, demo: true, createdAt: seq })
const many = (type, n, date) => Array.from({ length: n }, () => E(type, date))
const KINDS = ['meeting', 'showing', 'deal', 'recruit']
const GOAL = { meeting: 'meetings', showing: 'showings', deal: 'deals', recruit: 'recruits' }
const result = P.computePlan(INPUTS)
const goals = Object.fromEntries(KINDS.map((k) => [k, result[GOAL[k]].month]))
/** what the report must say, worked out by reportMath.ts itself (the file this prompt may not touch) */
const expect = (entries) => R.monthStatus({ planDone: true, goals, counts: R.countMonth(entries, '2026-12', ME, A.monthOf), month: '2026-12', today: '2026-12-10' })
const STATES = {
  red: [E('meeting', '2026-12-03')],
  yellow: [...many('meeting', 3, '2026-12-03'), ...many('showing', 6, '2026-12-04'), E('deal', '2026-12-05')],
  green: [...many('meeting', 4, '2026-12-03'), ...many('showing', 10, '2026-12-04'), E('deal', '2026-12-05'), E('recruit', '2026-12-06')],
}
for (const k of Object.keys(STATES)) check(`rules: the sample records of "${k}" give that colour by reportMath.ts`, expect(STATES[k]).light === k, expect(STATES[k]).percent)
check('rules: the limits did not move: green from 80, yellow from 50', R.GREEN_FROM === 80 && R.YELLOW_FROM === 50 && eq([80, 79, 50, 49].map(R.lightOf), ['green', 'yellow', 'yellow', 'red']))

/** the hue of a colour, 0 to 360, and how strong it is */
const hue = (css) => {
  const [r, g, b] = (css.match(/[\d.]+/g) ?? []).slice(0, 3).map((v) => Number(v) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  if (!d) return { h: 0, s: 0 }
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: Math.round(h * 60), s: Math.round((d / (max || 1)) * 100) / 100 }
}
const isRed = (css) => ((c) => c.s > 0.25 && (c.h < 15 || c.h > 340))(hue(css))
const isOrange = (css) => ((c) => c.s > 0.25 && c.h >= 15 && c.h <= 40)(hue(css))
check('rules: the check knows red from orange', isRed('rgb(217, 83, 79)') && !isOrange('rgb(217, 83, 79)') && isOrange('rgb(207, 106, 31)') && !isRed('rgb(207, 106, 31)') && !isOrange('rgb(201, 151, 0)'))
const UNCHANGED = { day: { green: 'rgb(31, 157, 85)', yellow: 'rgb(201, 151, 0)' }, night: { green: 'rgb(76, 195, 138)', yellow: 'rgb(230, 185, 60)' } }

for (const dev of [
  { name: 'phone', mode: 'day', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { name: 'phone', mode: 'night', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { name: 'desktop', mode: 'day', vp: { width: 1440, height: 900 } },
]) {
  const { mode } = dev
  const t = `${dev.name} ${mode}`
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
  await page.setViewport(dev.vp)
  // the page's clock is the 10th of December 2026, and window.print only counts: no dialog is opened by the check
  await page.evaluateOnNewDocument((at) => {
    const Real = Date
    class Fixed extends Real {
      constructor(...a) {
        if (a.length) super(...a)
        else super(at)
      }
      static now() {
        return at
      }
    }
    window.Date = Fixed
    window.__prints = 0
    window.print = () => {
      window.__prints += 1
    }
  }, new Date(NOW).getTime())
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
  const shot = async (name) => {
    await page.evaluate(() => window.scrollTo(0, 0))
    await wait(350)
    await page.screenshot({ path: `${out}/${dev.name}-${mode}-${name}.png`, fullPage: true })
  }
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  const go = async (p) => {
    await page.goto(green + p, { waitUntil: 'networkidle0' })
    await wait(450)
  }
  const click = async (sel, ms = 500) => {
    await page.$eval(sel, (b) => b.click())
    await wait(ms)
  }
  const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
  const stored = () => page.evaluate(() => localStorage.getItem('nadlanup-zone'))
  const write = (modules, role = 'agent') => page.evaluate((e) => localStorage.setItem('nadlanup-zone', JSON.stringify(e)), { version: SCHEMA_NOW, demo: true, savedAt: 1, data: { role, agents: AGENTS, modules } })
  const clean = () => page.evaluate(() => localStorage.removeItem('nadlanup-zone'))
  const fieldValue = (f) => page.$eval(`[data-plan="wizard"] [data-field="${f}"] input`, (e) => e.value).catch(() => null)
  const which = () => page.evaluate(() => ['intro', 'wizard', 'result', 'empty'].filter((k) => document.querySelector(`[data-plan="${k}"]`)))
  const css = (sel, prop) => page.evaluate((s, p) => ((el) => (el ? getComputedStyle(el)[p] : null))(document.querySelector(s)), sel, prop)

  // =============================================================== 1. the opening, only with no plan
  await clean()
  await go('/app/zone/plan')
  const intro = await page.evaluate(() => {
    const el = document.querySelector('[data-plan="intro"]')
    if (!el) return null
    const b = el.querySelector('[data-act="plan-start"]')
    return { h: el.querySelector('h1').textContent.replace(/\s+/g, ' ').trim(), gets: [...el.querySelectorAll('.pl-intro-gets li')].map((l) => l.textContent.trim()), getsTitle: el.querySelector('.pl-intro-gets h2').textContent.trim(), btn: b.textContent.trim(), btnH: Math.round(b.getBoundingClientRect().height), note: el.querySelector('[data-plan-note]').textContent.trim(), inputs: el.querySelectorAll('input').length, text: el.innerText }
  })
  check(`${t}: an agent with no plan gets the opening, before question 1`, eq(await which(), ['intro']) && intro?.inputs === 0, await which())
  check(`${t}: it says "בונים תוכנית לשנה, ב-4 צעדים", what comes out of it, and has one button "מתחילים"`, intro?.h === 'בונים תוכנית לשנה, ב-4 צעדים' && intro.getsTitle === 'מה מקבלים בסוף' && intro.gets.length === 3 && intro.btn === 'מתחילים' && intro.btnH >= 44, intro)
  check(`${t}: it keeps the line that the plan is not a promise, and has no long dash`, intro?.note === 'התוכנית היא כלי תכנון, לא הבטחה להכנסה.' && !/[–—]/.test(intro.text))
  check(`${t}: the opening does not scroll sideways`, (await sideways()) <= 0, await sideways())
  for (const [what, sel, min] of [
    ['the title', '.pl-intro-h', 4.5],
    ['the line under it', '.pl-intro-lead', 4.5],
    ['a line of what comes out', '.pl-intro-gets li span', 4.5],
  ]) {
    const c = await contrastOf(page, sel)
    check(`${t}: the opening reads well: ${what}`, c !== null && c >= min, c)
  }
  check(`${t}: the opening keeps nothing`, (await stored()) === null || JSON.parse(await stored()).data.modules.plan === undefined)
  await shot('1-intro')
  await click('[data-act="plan-start"]')
  check(`${t}: "מתחילים" opens question 1 of the wizard, empty`, eq(await which(), ['wizard']) && (await page.$eval('[data-plan="wizard"]', (w) => w.dataset.step)) === '1' && (await fieldValue('annualIncome')) === '')
  check(`${t}: the wizard does not scroll sideways`, (await sideways()) <= 0)
  await page.type('[data-plan="wizard"] [data-field="annualIncome"] input', '300000')
  await wait(300)
  await go('/app/zone/plan')
  check(`${t}: after a first answer the opening is not shown again: the wizard opens with the answer`, eq(await which(), ['wizard']) && (await fieldValue('annualIncome')) === '300,000', await which())

  // =============================================================== 2. the manager's defaults wait behind the opening
  await write({ settings: SETTINGS })
  await go('/app/zone/plan')
  check(`${t}: with a manager's default and no plan, the opening still comes first`, eq(await which(), ['intro']))
  await click('[data-act="plan-start"]')
  check(`${t}: and behind it the wizard starts from the manager's default (prompt 47)`, (await fieldValue('annualIncome')) === '360,000', await fieldValue('annualIncome'))
  check(`${t}: the default was not written as a plan by the opening`, JSON.parse(await stored()).data.modules.plan === undefined)

  // =============================================================== 3. a finished plan: the goals at the top
  await write({ plan: PLAN })
  await go('/app/zone/plan')
  const hero = await page.evaluate(() => {
    const h = document.querySelector('[data-plan-hero]')
    if (!h) return null
    const tx = (el) => el?.textContent.replace(/\s+/g, ' ').trim() ?? null
    return {
      first: document.querySelector('[data-plan="result"]').firstElementChild === h,
      title: tx(h.querySelector('h1')),
      year: tx(h.querySelector('[data-hero-year] .pl-num')),
      yearPx: parseFloat(getComputedStyle(h.querySelector('.pl-hero-big')).fontSize),
      week: Object.fromEntries([...h.querySelectorAll('[data-hero-week]')].map((l) => [l.dataset.heroWeek, tx(l.querySelector('.pl-num'))])),
      weekPx: parseFloat(getComputedStyle(h.querySelector('.pl-hero-num')).fontSize),
      cards: Object.fromEntries([...document.querySelectorAll('[data-goal]')].map((c) => [c.dataset.goal, [tx(c.querySelector('.pl-big')), tx(c.querySelector('[data-per="month"] dd')), tx(c.querySelector('[data-per="year"] dd'))]])),
    }
  })
  const f = P.formatNumber
  check(`${t}: a finished plan opens on the goals, with no opening`, eq(await which(), ['result']))
  check(`${t}: the card at the top shows the yearly goal in big figures`, hero?.first && hero.title === 'התוכנית שלי' && hero.year === `₪${f(INPUTS.annualIncome)}` && hero.yearPx >= 40, hero && [hero.year, hero.yearPx])
  check(`${t}: and the four goals of a week, the numbers of planMath.ts`, hero && eq(hero.week, { deals: f(result.deals.week), meetings: f(result.meetings.week), showings: f(result.showings.week), recruits: f(result.recruits.week) }) && hero.weekPx >= 24, hero?.week)
  check(`${t}: the cards under it still show the same sums: a week, a month and a year`, hero && ['deals', 'meetings', 'showings', 'recruits'].every((g) => eq(hero.cards[g], [f(result[g].week), f(result[g].month), f(result[g].year)])), hero?.cards)
  check(`${t}: the goals do not scroll sideways`, (await sideways()) <= 0, await sideways())
  for (const [what, sel, min] of [
    ['the title', '.pl-hero h1', 4.5],
    ['the yearly goal', '.pl-hero-big', 4.5],
    ['a goal of a week', '.pl-hero-num', 4.5],
    ['the word under it', '.pl-hero-week li span', 4.5],
  ]) {
    const c = await contrastOf(page, sel)
    check(`${t}: the card at the top reads well: ${what}`, c !== null && c >= min, c)
  }
  await shot('2-goals')
  await write({ plan: PLAN }, 'manager')
  await go('/app/zone/plan')
  check(`${t}: a manager reads the same card, and never gets the opening`, eq(await which(), ['result']) && (await has('[data-plan-hero]')))
  await write({}, 'manager')
  await go('/app/zone/plan')
  check(`${t}: a manager, when there is no plan, gets the empty screen and not the opening`, eq(await which(), ['empty']))

  // =============================================================== 4. the report: the numbers, and "behind" without red
  for (const state of ['green', 'yellow', 'red']) {
    const want = expect(STATES[state])
    await write({ plan: PLAN, activity: { entries: STATES[state] } })
    await go('/app/zone/report')
    const rep = await page.evaluate(() => {
      const r = document.querySelector('[data-report-screen]')
      if (!r) return null
      const st = (el, p) => (el ? getComputedStyle(el)[p] : null)
      return {
        light: r.dataset.light,
        percent: r.dataset.percent,
        pill: r.querySelector('[data-report-pill]').textContent.trim(),
        pillBg: st(r.querySelector('.rp-pill'), 'backgroundColor'),
        pillInk: st(r.querySelector('.rp-pill'), 'color'),
        ring: st(r.querySelector('.rp-ring-fill'), 'stroke'),
        kinds: [...r.querySelectorAll('.rp-kind')].map((k) => [k.dataset.kind, k.dataset.count, k.dataset.goal, k.dataset.expected, k.dataset.percent, k.dataset.kindLight, st(k.querySelector('.rp-bar i'), 'backgroundColor')]),
      }
    })
    check(`${t}: ${state}: the month's colour and percent are the ones of reportMath.ts`, rep?.light === want.light && rep.percent === String(want.percent), rep && [rep.light, rep.percent])
    check(`${t}: ${state}: every kind shows its count, goal, expected and percent as reportMath.ts gives them`, rep && want.rows.every((row) => ((k) => k && k[1] === String(row.count) && k[2] === String(row.goal ?? '') && k[3] === String(row.expected === null ? '' : R.round1(row.expected)) && k[4] === String(row.percent ?? ''))(rep.kinds.find((x) => x[0] === row.kind))), rep?.kinds)
    const bars = rep ? rep.kinds.filter((k) => k[5] === 'red').map((k) => k[6]) : []
    const lows = rep ? [...bars, ...(rep.light === 'red' ? [rep.pillBg, rep.pillInk, rep.ring] : [])] : []
    check(`${t}: ${state}: nothing that is "behind" is red: the chip, the bars and the ring`, rep && lows.every((c) => c && !isRed(c)), lows)
    if (state === 'red') {
      check(`${t}: "behind" keeps its words "צריך חיזוק", and is a calm orange now`, rep.pill === 'צריך חיזוק' && bars.length > 0 && bars.every(isOrange) && isOrange(rep.ring) && isOrange(rep.pillInk), [rep.pill, bars, rep.ring, rep.pillInk])
      const c = await contrastOf(page, '.rp-pill')
      check(`${t}: the orange chip reads well`, c !== null && c >= 4.5, c)
      await shot('3-report-behind')
      await click('[data-act="how"]')
      const how = await page.$eval('[data-report-how]', (h) => h.textContent.replace(/\s+/g, ' ').trim())
      check(`${t}: "איך חישבנו" names the colour as it is now, with the same limits`, /ירוק מ-80%, צהוב מ-50% עד 79%, כתום מתחת ל-50%\./.test(how) && !/אדום/.test(how), how.slice(-160))
    } else {
      const own = rep.kinds.filter((k) => k[5] === state).map((k) => k[6])
      check(`${t}: ${state} did not change its colour`, rep.ring === UNCHANGED[mode][state] && own.length > 0 && own.every((c) => c === UNCHANGED[mode][state]), [rep.ring, own])
    }
  }

  // =============================================================== 5. printing
  const before = await stored()
  const btn = await page.evaluate(() => ((b) => (b ? { text: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height), type: b.getAttribute('type') } : null))(document.querySelector('[data-act="print"]')))
  check(`${t}: the report has a button "הדפסה או שמירה כ-PDF", big enough for a finger`, btn?.text === 'הדפסה או שמירה כ-PDF' && btn.h >= 44 && btn.type === 'button', btn)
  const cb = await contrastOf(page, '[data-act="print"]')
  check(`${t}: the button reads well`, cb !== null && cb >= 4.5, cb)
  const prints0 = await page.evaluate(() => window.__prints)
  await click('[data-act="print"]', 300)
  check(`${t}: a tap on it calls window.print, once`, prints0 === 0 && (await page.evaluate(() => window.__prints)) === 1)
  check(`${t}: printing keeps nothing and sends nothing: the zone's data is as it was`, (await stored()) === before)
  check(`${t}: the report does not scroll sideways`, (await sideways()) <= 0, await sideways())
  await page.emulateMediaType('print')
  await wait(900)
  const paper = await page.evaluate(() => {
    const seen = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
    const q = (s) => document.querySelector(s)
    return {
      gone: ['.zn-top', '.zn-bottom', '.zn-side', '.zn-foot', '[data-act="print"]', '.rp-step', '[data-act="how"]', '.rp-foot'].filter((s) => seen(q(s))),
      kept: ['.rp-head h1', '[data-month-label]', '.rp-sum', '[data-report-pill]', '.rp-kind'].filter((s) => !seen(q(s))),
      kinds: [...document.querySelectorAll('.rp-kind')].filter(seen).length,
      strays: [...document.body.querySelectorAll('*')].filter((el) => seen(el) && !el.closest('.rp') && !el.querySelector('.rp')).length,
      bg: getComputedStyle(document.body).backgroundColor,
      ink: getComputedStyle(q('.rp-head h1')).color,
    }
  })
  check(`${t}: on paper the menus, the bars and the buttons are gone`, paper.gone.length === 0 && paper.strays === 0, paper)
  check(`${t}: on paper the report is whole: the title, the month, the summary and the four kinds`, paper.kept.length === 0 && paper.kinds === 4, paper)
  check(`${t}: on paper the page is white with dark words, also from night mode`, (paper.bg.match(/\d+/g) ?? []).slice(0, 3).every((v) => Number(v) >= 250) && paper.ink === 'rgb(16, 35, 27)', [paper.bg, paper.ink])
  await page.screenshot({ path: `${out}/${dev.name}-${mode}-4-print.png`, fullPage: true })
  await page.emulateMediaType('screen')
  check(`${t}: no errors on the page`, errors.length === 0, errors.slice(0, 2))
  await ctx.close()
}

// =============================================================== the code
const read = (f) => readFileSync(f, 'utf8')
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8' }).trim()
const plan = read('src/zone/plan/PlanScreen.tsx')
const report = read('src/zone/report/Report.tsx')
const reportCss = read('src/styles/zone-report.css')
const changed = git(`diff --name-only ${BASE_COMMIT} fe1577f -- src server`).split('\n').filter(Boolean)
const fresh = git('ls-files --others --exclude-standard -- src server').split('\n').filter(Boolean)
const ALLOWED = ['src/zone/plan/PlanScreen.tsx', 'src/zone/report/Report.tsx', 'src/styles/zone-plan.css', 'src/styles/zone-report.css']
check('code: only the four files of this prompt were changed; planMath.ts, reportMath.ts, the team, the server and yad2 were not touched', [...changed, ...fresh].every((x) => ALLOWED.includes(x)), [...changed, ...fresh])
check('code: the sums are not worked out again on the screens: they come from planMath.ts and reportMath.ts', /computePlan\(plan\.inputs\)/.test(plan) && /monthStatus\(/.test(report) && !/GREEN_FROM\s*=|YELLOW_FROM\s*=/.test(report))
check('code: the opening is shown only while no plan is kept, and writes nothing by itself', /d\.modules\.plan !== undefined/.test(plan) && /!kept && !begun \? \(\s*<Intro onStart=\{\(\) => setBegun\(true\)\} \/>/.test(plan) && !/function Intro[\s\S]{0,1400}zoneActions/.test(plan))
check('code: the button prints in the browser: window.print, with no sending and no server', /onClick=\{\(\) => window\.print\(\)\}/.test(report) && !/fetch\(|XMLHttpRequest|sendBeacon|localStorage/.test(report))
check('code: the styles have a rule for paper, and no red is left for "behind"', /@media print \{/.test(reportCss) && !/rp-red/.test(reportCss) && !/#d9534f|#f08a80/i.test(reportCss))
check('code: no long dashes in the two screens', !/[–—]/.test(plan) && !/[–—]/.test(report))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await browser.close().catch(() => {})
process.exit(failed ? 1 : 0)
