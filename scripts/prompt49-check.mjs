// פרומפט 49 - אזור הסוכן: "יומן ופגישות" ו"יומן צוות", ניווט ומיון.
// הבדיקה פותחת את הדמו המקומי בלבד, ולא שולחת שום דבר לשרת. הפגישות לדוגמה נכתבות רק לאחסון של
// הדפדפן שלה, והשעון של הדף נקבע ל-10.12.2026 בשעה 10:00 (יום חמישי) כדי שהתוצאה תהיה זהה בכל ריצה.
// הבדיקה לא לוחצת על קישור הניווט, כדי לא לפתוח אתר חיצוני. היא קוראת את הכתובת שלו.
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב):
//  1. בפגישה שיש בה מקום יש קישור "ניווט" שמכיל את שם המקום. בפגישה בלי מקום אין קישור.
//     שום דבר לא נפתח לבד: אין חלון חדש, אין window.open ואין בקשת מיקום.
//  2. בכרטיס "הפגישה הבאה": שורת "בעוד X" שמתעדכנת עם השעון, קישור ניווט וכפתור "הוספה ליומן שלי".
//     כשאין פגישה: המשפט והכפתור "קביעת פגישה" כמו שהיו.
//  3. יומן צוות: שבבי סינון ("הכול" ושם כל סוכן) מסננים נכון, הפגישות מסודרות לפי יום,
//     ימים בלי פגישות מקופלים לשורה אחת, וההערות של הסוכנים לא מוצגות.
//  4. תאריכים ושעות נשארים משמאל לימין בתוך העברית.
//  5. אין גלילה הצידה ברוחב 390 בשני היומנים, ניגודיות טובה ביום ובלילה, ומגע של 44 פיקסלים לפחות.
//  6. הקוד: רק שלושת הקבצים של הפרומפט שונו. calendarMath.ts, הסכמה, השרת ו-yad2 לא שונו.
// הרצה: node scripts/prompt49-check.mjs [outDir]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const BASE_COMMIT = 'fe1577f'
const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_visual/p49-check'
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
const C = await import('../src/zone/calendar/calendarMath.ts')

const NOW = new Date('2026-12-10T10:00:00+02:00').getTime()
const PLACE = 'רמת גן, מרום נווה'
const NOTE = 'להביא מפתחות'
const mapsOf = (place) => `https://waze.com/ul?q=${encodeURIComponent(place)}`
const M = (id, date, start, end, place, more = {}) => ({ id, agentId: ME, type: 'showing', date, start, end, place, note: '', seriesId: null, byManager: false, loggedActivityId: null, demo: true, createdAt: 1, ...more })
// today at 12:30 with a place and a note, and today at 15:00 with no place
const MINE = [M('t49-a', '2026-12-10', '12:30', '13:15', PLACE, { note: NOTE }), M('t49-b', '2026-12-10', '15:00', '15:30', '', { type: 'other', createdAt: 2 })]
const SOON = [M('t49-c', '2026-12-10', '10:45', '11:15', PLACE)]
const AGENTS = [
  { id: 'demo-a1', name: 'נועם שגיא', city: 'נתניה', role: 'agent', demo: true },
  { id: 'demo-a2', name: 'טל אברהמי', city: 'חיפה', role: 'agent', demo: true },
  { id: 'demo-x9', name: 'שחר לביא', city: 'חדרה', role: 'agent', demo: true },
]
const WEEK = C.weekDays('2026-12-10')
const A1 = C.demoMeetings('demo-a1', '2026-12-10')
check('rules: the example week of the first invented agent has three meetings on three days', A1.length === 3 && new Set(A1.map((m) => m.date)).size === 3 && C.demoMeetings('demo-x9', '2026-12-10').length === 0, A1.map((m) => m.date))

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
  // the page's clock can be moved by the check (window.__at), and whatever could open by itself only counts
  await page.evaluateOnNewDocument((at) => {
    const Real = Date
    window.__at = Number(sessionStorage.getItem('t49-at') ?? at)
    class Fixed extends Real {
      constructor(...a) {
        if (a.length) super(...a)
        else super(window.__at)
      }
      static now() {
        return window.__at
      }
    }
    window.Date = Fixed
    window.__opens = 0
    window.open = () => {
      window.__opens += 1
      return null
    }
    window.__geo = 0
    try {
      const count = () => {
        window.__geo += 1
      }
      Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: count, watchPosition: count, clearWatch() {} }, configurable: true })
    } catch {
      /* a browser that does not let the check stand in for the location simply has nothing to count */
    }
  }, NOW)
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
  const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null, sel)
  const write = (meetings, role = 'agent') => page.evaluate((e) => localStorage.setItem('nadlanup-zone', JSON.stringify(e)), { version: SCHEMA_NOW, demo: true, savedAt: 1, data: { role, agents: AGENTS, modules: { calendar: { meetings } } } })
  const quiet = async () => ({ tabs: (await ctx.pages()).length, ...(await page.evaluate(() => ({ opens: window.__opens, geo: window.__geo }))) })
  const heightOf = (sel) => page.evaluate((s) => Math.round(document.querySelector(s)?.getBoundingClientRect().height ?? 0), sel)
  /** every number of the given part sits inside a left to right island */
  const numsLtr = (sel) =>
    page.evaluate((s) => {
      const root = document.querySelector(s)
      if (!root) return false
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/\d/.test(n.textContent) && !n.parentElement.closest('.ac-num, [dir="ltr"]')) return false
      return true
    }, sel)

  // =============================================================== the agent's calendar
  await write(MINE)
  await go('/app/zone/calendar')
  check(`${t}: the calendar opens with the two meetings of today`, (await page.$$eval('[data-day-list] [data-meeting]', (l) => l.map((x) => x.dataset.meeting))).join() === 't49-a,t49-b')
  const nav = await page.evaluate(() => [...document.querySelectorAll('[data-day-list] [data-meeting]')].map((li) => ((a) => (a ? { tag: a.tagName, href: a.getAttribute('href'), target: a.target, rel: a.rel, text: a.textContent.trim(), label: a.getAttribute('aria-label'), onclick: a.onclick === null } : null))(li.querySelector('[data-nav]'))))
  check(`${t}: a meeting with a place has a "ניווט" link that holds the name of the place`, nav[0]?.tag === 'A' && nav[0].href === mapsOf(PLACE) && decodeURIComponent(nav[0].href).endsWith(PLACE) && nav[0].text === 'ניווט' && nav[0].label === `ניווט אל ${PLACE}, נפתח ב-Waze`, nav[0])
  check(`${t}: the link opens in a new tab only when it is tapped, and hands the other site nothing`, nav[0]?.target === '_blank' && /noopener/.test(nav[0].rel) && /noreferrer/.test(nav[0].rel))
  check(`${t}: a meeting with no place has no "ניווט" link`, nav[1] === null)
  check(`${t}: the place itself is still written as it was`, (await text('[data-meeting="t49-a"] [data-meet-place]')) === PLACE)
  check(`${t}: the link holds only the place: not the note, not a name, not a phone`, !decodeURIComponent(nav[0]?.href ?? '').includes(NOTE) && !/\d{7,}/.test(decodeURIComponent(nav[0]?.href ?? '')))
  check(`${t}: nothing opened by itself: no new tab, no window.open, no request for a location`, eq(await quiet(), { tabs: 1, opens: 0, geo: 0 }), await quiet())

  // ----------------------------------------------------------------- "הפגישה הבאה"
  check(`${t}: "הפגישה הבאה" says how long is left: "בעוד שעתיים ו-30 דקות"`, (await text('[data-next-in]')) === 'בעוד שעתיים ו-30 דקות' && (await page.evaluate(() => document.querySelector('[data-next]')?.dataset.nextId)) === 't49-a', await text('[data-next-in]'))
  check(`${t}: the line that was there stays: "היום ב-12:30"`, (await text('[data-next-when]')) === 'היום ב-12:30', await text('[data-next-when]'))
  check(`${t}: the card has the way to the place and "הוספה ליומן שלי"`, (await page.evaluate(() => document.querySelector('[data-next] [data-nav]')?.getAttribute('href'))) === mapsOf(PLACE) && (await text('[data-next] [data-act="next-ics"]')) === 'הוספה ליומן שלי')
  check(`${t}: the numbers of "הפגישה הבאה" stay left to right inside the Hebrew`, await numsLtr('[data-next]'))
  for (const [what, sel] of [
    ['"בעוד X"', '[data-next-in]'],
    ['the "ניווט" link', '[data-next] [data-nav]'],
    ['"הוספה ליומן שלי"', '[data-act="next-ics"]'],
    ['the "ניווט" link of a meeting', '[data-meeting="t49-a"] [data-nav]'],
  ]) {
    const c = await contrastOf(page, sel)
    check(`${t}: ${what} reads well (4.5 at least)`, c !== null && c >= 4.5, c)
  }
  check(`${t}: the links are big enough for a finger (44 at least)`, (await heightOf('[data-next] [data-nav]')) >= 44 && (await heightOf('[data-act="next-ics"]')) >= 44 && (await heightOf('[data-meeting="t49-a"] [data-nav]')) >= 44)
  check(`${t}: the calendar does not scroll sideways`, (await sideways()) <= 0, await sideways())
  await shot('1-calendar')
  await click('[data-act="next-ics"]', 600)
  check(`${t}: "הוספה ליומן שלי" of the card hands the file, as the button of a meeting does`, /^הקובץ ירד/.test((await text('[data-meet-status]')) ?? ''), await text('[data-meet-status]'))

  // minutes, and the clock moving on
  await write(SOON)
  await go('/app/zone/calendar')
  check(`${t}: less than an hour is said in minutes: "בעוד 45 דקות"`, (await text('[data-next-in]')) === 'בעוד 45 דקות', await text('[data-next-in]'))
  if (dev.name === 'phone' && mode === 'day') {
    await page.evaluate(() => (window.__at += 15 * 60_000))
    await wait(31_500)
    check(`${t}: the line follows the clock by itself: a quarter of an hour later it says "בעוד 30 דקות"`, (await text('[data-next-in]')) === 'בעוד 30 דקות', await text('[data-next-in]'))
    await page.evaluate((at) => (window.__at = at), NOW)
  }

  // nothing set
  await write([])
  await go('/app/zone/calendar')
  check(`${t}: with no meeting the card says so warmly and offers "קביעת פגישה", as before`, (await text('[data-next-empty]')) === 'אין פגישה קרובה ביומן. רגע טוב לקבוע את הבאה.' && (await text('[data-next] [data-act="meet-new-empty"]')) === 'קביעת פגישה' && !(await has('[data-next-in]')) && !(await has('[data-next] [data-nav]')) && !(await has('[data-act="next-ics"]')))
  check(`${t}: the empty calendar does not scroll sideways`, (await sideways()) <= 0)

  // =============================================================== the team's calendar
  await write(MINE, 'manager')
  await go('/app/zone/team-calendar')
  const state = () =>
    page.evaluate(() => ({
      picked: document.querySelector('[data-cal-filter]')?.dataset.calFilter,
      pressed: [...document.querySelectorAll('[data-filter][aria-pressed="true"]')].map((b) => b.dataset.filter),
      cards: [...document.querySelectorAll('[data-cal-agent]')].map((c) => c.dataset.calAgent),
      sum: Number(document.querySelector('[data-team-cal-sum]')?.dataset.n),
      shown: document.querySelectorAll('[data-team-calendar] [data-meeting]').length,
    }))
  const chips = await page.$$eval('[data-cal-filter] [data-filter]', (l) => l.map((b) => [b.dataset.filter, b.textContent.trim()]))
  check(`${t}: the chips are "הכול" and the name of every agent`, chips.length === 5 && eq(chips[0], ['all', 'הכול']) && chips[1][0] === ME && eq(chips.slice(2), AGENTS.map((a) => [a.id, a.name])), chips)
  check(`${t}: it opens on "הכול": every agent, and all the meetings of the week`, eq(await state(), { picked: 'all', pressed: ['all'], cards: [ME, ...AGENTS.map((a) => a.id)], sum: 7, shown: 7 }), await state())
  check(`${t}: the note about the agents' notes stays`, /ההערות של הסוכנים לא מוצגות כאן\./.test((await text('[data-team-calendar] .cl-head')) ?? ''))
  check(`${t}: the note an agent wrote is nowhere on the manager's screen`, !((await text('[data-team-calendar]')) ?? '').includes(NOTE) && !(await has('[data-team-calendar] [data-meet-note]')))
  check(`${t}: the team's calendar does not scroll sideways on "הכול"`, (await sideways()) <= 0, await sideways())
  for (const [what, sel] of [
    ['the chip that is picked', '[data-filter][aria-pressed="true"]'],
    ['a chip that is not picked', '[data-filter][aria-pressed="false"]'],
    ['the heading of a day', '[data-cal-day] h3'],
    ['the line of the days with no meeting', '[data-empty-days]'],
  ]) {
    const c = await contrastOf(page, sel)
    check(`${t}: ${what} reads well (4.5 at least)`, c !== null && c >= 4.5, c)
  }
  check(`${t}: the chips are big enough for a finger (44 at least)`, (await page.$$eval('[data-filter]', (l) => Math.min(...l.map((b) => Math.round(b.getBoundingClientRect().height))))) >= 44)
  await shot('2-team-all')

  await click('[data-filter="demo-a1"]')
  check(`${t}: the chip of one agent shows only that agent and only their meetings`, eq(await state(), { picked: 'demo-a1', pressed: ['demo-a1'], cards: ['demo-a1'], sum: 3, shown: 3 }), await state())
  const days = await page.evaluate(() => [...document.querySelectorAll('[data-cal-agent="demo-a1"] [data-cal-day]')].map((s) => ({ day: s.dataset.calDay, head: s.querySelector('h3').textContent.replace(/\s+/g, ' ').trim(), dates: [...s.querySelectorAll('[data-meeting]')].map((li) => li.dataset.date) })))
  check(`${t}: the meetings sit under the day they are on, in the order of the week`, eq(days.map((d) => d.day), A1.map((m) => m.date)) && days.every((d) => d.dates.length === 1 && d.dates[0] === d.day) && eq(days.map((d) => d.head), A1.map((m) => `${C.dayName(m.date)} ${C.formatDay(m.date, false)}`)), days)
  const none = WEEK.filter((d) => !A1.some((m) => m.date === d))
  check(`${t}: the days with no meeting are folded into one line`, (await text('[data-cal-agent="demo-a1"] [data-empty-days]')) === `בלי פגישות: ${none.map(C.dayName).join(', ')}` && (await page.$$eval('[data-cal-agent="demo-a1"] [data-empty-days]', (l) => l.map((p) => p.dataset.emptyDays).join())) === String(none.length) && !(await has('[data-cal-agent="demo-a1"] [data-cal-day]:not(:has([data-meeting]))')))
  const dup = await page.evaluate(() => ((el) => ({ time: el.closest('[data-meet-time]').textContent.replace(/\s+/g, ' ').trim(), w: Math.round(el.parentElement.getBoundingClientRect().width) }))(document.querySelector('[data-cal-agent="demo-a1"] [data-meet-day]')))
  check(`${t}: under the heading of a day the day is not written a second time for the eye, and stays for a screen reader`, dup.w <= 1 && dup.time === `${C.dayName(A1[0].date)} ${C.formatDay(A1[0].date, false)}, ${A1[0].start} - ${A1[0].end}`, dup)
  check(`${t}: dates and hours stay left to right inside the Hebrew`, (await numsLtr('[data-cal-agent="demo-a1"]')) && (await page.evaluate(() => [...document.querySelectorAll('[data-cal-agent="demo-a1"] .ac-num')].every((n) => getComputedStyle(n).direction === 'ltr'))))
  check(`${t}: a manager also gets the way to the place of a meeting`, (await page.evaluate(() => document.querySelector('[data-cal-agent="demo-a1"] [data-nav]')?.getAttribute('href'))) === mapsOf(A1[0].place))
  check(`${t}: the team's calendar does not scroll sideways with one agent`, (await sideways()) <= 0, await sideways())
  await shot('3-team-one')

  await click('[data-filter="demo-x9"]')
  check(`${t}: an agent with no meeting shows the quiet line, and no days`, eq(await state(), { picked: 'demo-x9', pressed: ['demo-x9'], cards: ['demo-x9'], sum: 0, shown: 0 }) && (await text('[data-agent-empty]')) === 'אין פגישות ביומן בשבוע הזה.' && !(await has('[data-cal-day]')) && !(await has('[data-empty-days]')))
  await click(`[data-filter="${ME}"]`)
  check(`${t}: the chip of the manager's own name shows their two meetings under one day`, eq(await state(), { picked: ME, pressed: [ME], cards: [ME], sum: 2, shown: 2 }) && (await page.$$eval('[data-cal-day]', (l) => l.map((s) => s.dataset.calDay).join())) === '2026-12-10', await state())
  await click('[data-act="week-next"]')
  check(`${t}: the chip stays when the week moves`, (await state()).picked === ME && eq((await state()).cards, [ME]))
  await click('[data-filter="all"]')
  check(`${t}: "הכול" brings everybody back`, eq((await state()).cards, [ME, ...AGENTS.map((a) => a.id)]) && eq((await state()).pressed, ['all']))
  check(`${t}: "קביעת פגישה עם המשרד" is still on every card`, (await page.$$eval('[data-cal-agent] [data-act="office-new"]', (l) => l.length)) === 4)
  check(`${t}: nothing opened by itself in the team's calendar either`, eq(await quiet(), { tabs: 1, opens: 0, geo: 0 }), await quiet())
  check(`${t}: no error in the console`, errors.length === 0, errors.slice(0, 3))
  await ctx.close()
}

// =============================================================== the code
const read = (f) => readFileSync(f, 'utf8')
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8' }).trim()
const cal = read('src/zone/calendar/Calendar.tsx')
const team = read('src/zone/calendar/TeamCalendar.tsx')
const calCss = read('src/styles/zone-calendar.css')
const changed = git(`diff --name-only ${BASE_COMMIT} 29d6a05 -- src server`).split('\n').filter(Boolean)
const fresh = git('ls-files --others --exclude-standard -- src server').split('\n').filter(Boolean)
const ALLOWED = ['src/zone/calendar/Calendar.tsx', 'src/zone/calendar/TeamCalendar.tsx', 'src/styles/zone-calendar.css']
check('code: only the three files of this prompt were changed; calendarMath.ts, the data, the server and yad2 were not touched', [...changed, ...fresh].every((x) => ALLOWED.includes(x)), [...changed, ...fresh])
check('code: the version of the data did not move', SCHEMA_NOW === 8)
check('code: the way to a place is a plain link: nothing is opened by code, sent, or kept, and no location is asked for', [cal, team].every((s) => !/window\.open|location\.href\s*=|location\.assign|geolocation|fetch\(|XMLHttpRequest|sendBeacon|google\.com|googleapis/.test(s)) && /href=\{mapsUrl\(place\)\} target="_blank" rel="noopener noreferrer"/.test(cal))
check('code: the link is made of the place alone', /export const mapsUrl = \(place: string\) => `https:\/\/waze\.com\/ul\?q=\$\{encodeURIComponent\(place\)\}`/.test(cal))
check('code: what is left follows the clock of the screen (useNow), with no timer of its own', /function InText\(\{ m, now \}/.test(cal) && !/function InText[\s\S]{0,1600}setInterval/.test(cal))
check('code: the manager is still handed the meetings without the notes', /const forManager = \(m: Meeting\): Meeting => \(\{ \.\.\.m, note: '' \}\)/.test(team) && /\.map\(forManager\)/.test(team))
check('code: no long dashes in the two screens', !/[–—]/.test(cal) && !/[–—]/.test(team))
check('code: the new motion is switched off for whoever asks for less of it', /prefers-reduced-motion: reduce[\s\S]*\.cl-go,\s*\.cl-fchip/.test(calCss))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await browser.close().catch(() => {})
process.exit(failed ? 1 : 0)
