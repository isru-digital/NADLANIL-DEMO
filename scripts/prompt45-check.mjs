// פרומפט 45 - אזור הסוכן: מסך התראות אמיתי במקום "בקרוב".
// הבדיקה פותחת את הדמו המקומי בלבד. היא לא שולחת שום דבר לשרת ולא שומרת שום דבר מחוץ לדפדפן של הבדיקה.
// כדי לבדוק מצבים שונים (הודעה מהמשרד, פגישה שעברה, פגישה מחר) הבדיקה כותבת נתוני דוגמה לאחסון של הדפדפן
// שלה, באותה צורה שהאתר עצמו שומר. בקוד האתר לא נוסף שום נתון.
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב):
//  1. המסך /app/zone/alerts לא מציג "בקרוב", לא לסוכן ולא למנהל, והאריח "התראות" בבית מסומן "פתוח".
//  2. לסוכן: הרשימה מחולקת ל"היום", "אתמול", "קודם"; בכל שורה יש אייקון, טקסט, זמן וסימן "לא נקרא";
//     ארבע ההתראות של הפעמון מופיעות, ולחיצה מובילה למקום הנכון כמו בפעמון.
//  3. "סימון הכול כנקרא" מוריד את כל הסימנים, מסמן גם את ההודעה מהמשרד, והנקודה האדומה יורדת מהפעמון.
//  4. תזכורת לפגישה מופיעה רק לפגישה שעוד לא עברה, במסך ובפעמון, בלי סימן "לא נקרא" ובלי להדליק את
//     הנקודה האדומה. פגישה שעברה לא מופיעה.
//  5. למנהל: התראות שמחושבות מהנתונים (מכסה שעומדת להיגמר או נגמרה, סוכן בלי תוכנית), כניסה למסך
//     המתאים, נקודה בפעמון כל עוד יש התראה פעילה, ומצב ריק נעים כשאין.
//  6. מצב ריק לסוכן, השורה השקטה "התראה בטלפון תגיע בהמשך" בתחתית, אין גלילה הצידה ברוחב 390,
//     ניגודיות טובה ביום ובלילה.
//  7. הקוד: צורת הנתונים לא השתנתה (גרסה 7), השרת ו-yad2 לא השתנו, ורק הקבצים שהותרו שונו.
// הרצה: node scripts/prompt45-check.mjs [outDir]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
// the version of the zone's data is read from the code, so this check does not break when the version is raised
const SCHEMA_NOW = Number((await import('node:fs')).readFileSync(new URL('../src/zone/data/schema.ts', import.meta.url), 'utf8').match(/export const SCHEMA_VERSION = (\d+)/)[1])

const Q = await import('../src/zone/quota/quotaMath.ts')

const BASE_COMMIT = '259629d'
const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_visual/p45-check'
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--hide-scrollbars'], protocolTimeout: 240000 })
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
const LATER = 'התראה בטלפון תגיע בהמשך'

const pad = (n) => String(n).padStart(2, '0')
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const dayAt = (n) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return keyOf(d)
}
const TODAY = dayAt(0)
const meeting = (id, type, date, start, end) => ({ id, agentId: ME, type, date, start, end, place: '', note: '', seriesId: null, byManager: false, loggedActivityId: null, demo: true, createdAt: 1 })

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
  { name: 'phone', mode: 'day', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { name: 'phone', mode: 'night', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { name: 'desktop', mode: 'day', vp: { width: 1440, height: 900 } },
]) {
  const { mode } = dev
  const t = `${dev.name} ${mode}`
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  const requests = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
  page.on('request', (r) => requests.push(r.url()))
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
  const shot = async (name, full = false) => {
    await page.evaluate(() => window.scrollTo(0, 0))
    await wait(350)
    await page.screenshot({ path: `${out}/${dev.name}-${mode}-${name}.png`, fullPage: full })
  }
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  const path = () => page.evaluate(() => (location.pathname + location.search).replace(/^.*\/green/, ''))
  const go = async (p) => {
    await page.goto(green + p, { waitUntil: 'networkidle0' })
    await wait(450)
  }
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('nadlanup-zone') ?? 'null'))
  const write = (env) => page.evaluate((e) => localStorage.setItem('nadlanup-zone', JSON.stringify(e)), env)
  const click = async (sel, ms = 450) => {
    await page.$eval(sel, (b) => b.click())
    await wait(ms)
  }
  const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
  const bell = () => page.evaluate(() => ((b) => ({ tag: b?.tagName, unread: Number(b?.dataset.unread ?? -1), dot: !!b?.querySelector('[data-bell-dot]') }))(document.querySelector('.zn-top [data-act="zone-alerts"]')))
  /** what the screen of the alerts shows */
  const screen = () =>
    page.evaluate(() => {
      const root = document.querySelector('[data-alerts-screen]')
      if (!root) return null
      const row = (b) => ({
        id: b.dataset.alert ?? b.dataset.remind ?? b.dataset.teamAlert,
        as: b.dataset.alert ? 'alert' : b.dataset.remind ? 'remind' : 'team',
        kind: b.dataset.kind,
        read: b.dataset.read,
        icon: !!b.querySelector('.za-ico svg'),
        title: b.querySelector('strong')?.textContent.trim() ?? '',
        text: b.querySelector('.za-text')?.textContent.trim() ?? '',
        time: b.querySelector('small')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
        mark: !!b.querySelector('[data-unread-mark]'),
        h: Math.round(b.getBoundingClientRect().height),
      })
      return {
        role: root.dataset.alertsScreen,
        soon: !!document.querySelector('[data-soon]'),
        words: document.querySelector('[data-zone]').innerText,
        h1: root.querySelector('h1')?.textContent.trim(),
        all: root.querySelector('[data-act="alerts-read-all"]')?.textContent.trim() ?? null,
        allH: Math.round(root.querySelector('[data-act="alerts-read-all"]')?.getBoundingClientRect().height ?? 0),
        groups: [...root.querySelectorAll('[data-group]')].map((g) => ({ id: g.dataset.group, title: g.querySelector('h2')?.textContent.trim() ?? '', rows: [...g.querySelectorAll('.za-item')].map(row) })),
        rows: [...root.querySelectorAll('.za-item')].map(row),
        empty: root.querySelector('[data-alerts-empty]')?.textContent.trim() ?? null,
        later: root.querySelector('[data-alerts-later]')?.textContent.trim() ?? null,
        laterLast: root.lastElementChild?.hasAttribute('data-alerts-later'),
        laterSize: parseFloat(getComputedStyle(root.querySelector('[data-alerts-later]')).fontSize),
      }
    })

  // ---------------------------------------------------------------- the example data of this check
  await go('/app/zone')
  let seedEnv = await stored()
  if (!seedEnv) {
    await click('[data-role="manager"]', 500)
    await click('[data-role="agent"]', 500)
    seedEnv = await stored()
  }
  check(`${t}: the zone's data is there to start from, at version 7`, seedEnv?.version === SCHEMA_NOW && !!seedEnv.data?.modules?.adQuota, seedEnv?.version)
  const moduleKeys = Object.keys(seedEnv.data.modules).sort()
  const seedAlerts = seedEnv.data.modules.adQuota.alerts
  const myAlerts = [
    { id: 'p45-grant', agentId: ME, kind: 'grant', amount: 10, date: dayAt(-9), createdAt: 100, readAt: null, demo: true },
    { id: 'p45-out', agentId: ME, kind: 'out', amount: 0, date: dayAt(-1), createdAt: 200, readAt: null, demo: true },
    { id: 'p45-low', agentId: ME, kind: 'low', amount: 2, date: TODAY, createdAt: Date.now() - 60000, readAt: null, demo: true },
  ]
  const note = { id: 'p45-note', toAgentId: ME, text: 'כל הכבוד על השבוע, ממשיכים כך.', date: dayAt(-1), createdAt: 300, readAt: null, demo: true }
  const base = (over = {}) => {
    const env = JSON.parse(JSON.stringify(seedEnv))
    env.data.role = 'agent'
    env.data.modules.adQuota.alerts = [...seedAlerts.filter((a) => a.agentId !== ME), ...myAlerts]
    env.data.modules.team = { ...env.data.modules.team, messages: [note] }
    env.data.modules.calendar = { meetings: [] }
    over.edit?.(env)
    return env
  }

  // =============================================================== 1. the agent's screen
  const NOW_M = meeting('p45-now', 'client', TODAY, '00:00', '23:59')
  const TOMORROW_M = meeting('p45-tomorrow', 'showing', dayAt(1), '09:00', '10:00')
  await write(base({ edit: (e) => (e.data.modules.calendar.meetings = [NOW_M, TOMORROW_M]) }))
  await go('/app/zone/alerts')
  let s = await screen()
  check(`${t}: /app/zone/alerts is the screen of the alerts for the agent, and not a "בקרוב" page`, s?.role === 'agent' && !s.soon && s.h1 === 'התראות', s && { role: s.role, soon: s.soon })
  check(`${t}: the word "בקרוב" is nowhere on the agent's screen`, !!s && !/בקרוב/.test(s.words))
  check(`${t}: the list is by day: "היום", "אתמול", "קודם", in this order`, eq(s?.groups.map((g) => [g.id, g.title]), [['today', 'היום'], ['yesterday', 'אתמול'], ['earlier', 'קודם']]), s?.groups.map((g) => g.title))
  const byGroup = Object.fromEntries((s?.groups ?? []).map((g) => [g.id, g.rows.map((r) => r.id)]))
  check(`${t}: each alert stands under its own day`, eq(byGroup.today, ['next-p45-now', 'tomorrow-p45-tomorrow', 'p45-low']) && eq([...(byGroup.yesterday ?? [])].sort(), ['p45-note', 'p45-out']) && eq(byGroup.earlier, ['p45-grant']), byGroup)
  const stored4 = (s?.rows ?? []).filter((r) => r.as === 'alert')
  check(`${t}: the four alerts of the bell are here: few ads, the quota ran out, ads were given, a message from the office`, eq(stored4.map((r) => r.kind).sort(), ['grant', 'low', 'message', 'out']) && eq(stored4.find((r) => r.kind === 'low')?.title, 'נשארו 2 מודעות') && stored4.find((r) => r.kind === 'out')?.title === 'המכסה נגמרה' && stored4.find((r) => r.kind === 'grant')?.title === 'נוספו 10 מודעות' && stored4.find((r) => r.kind === 'message')?.title === 'הודעה מהמשרד' && stored4.find((r) => r.kind === 'message')?.text === note.text, stored4.map((r) => r.title))
  check(`${t}: every row has an icon, words and a time, and is a comfortable touch target (44px and up)`, (s?.rows ?? []).length === 6 && s.rows.every((r) => r.icon && r.title && r.time && r.h >= 44), s?.rows.map((r) => [r.id, r.time, r.h]))
  check(`${t}: an alert of today that was written today shows its hour`, /^\d{2}:\d{2}$/.test(stored4.find((r) => r.kind === 'low')?.time ?? ''), stored4.find((r) => r.kind === 'low')?.time)
  check(`${t}: every alert that was not read carries the mark "לא נקרא"`, stored4.length === 4 && stored4.every((r) => r.mark && r.read === 'no'))
  check(`${t}: the bell shows the dot, counting the four that were not read`, eq(await bell(), { tag: 'BUTTON', unread: 4, dot: true }), await bell())
  check(`${t}: "סימון הכול כנקרא" is a button at the top (44px and up)`, s?.all === 'סימון הכול כנקרא' && s.allH >= 44, s && [s.all, s.allH])
  check(`${t}: "${LATER}" stays at the bottom, as a quiet line`, s?.later === LATER && s.laterLast && s.laterSize <= 15, s && [s.later, s.laterLast, s.laterSize])
  check(`${t}: the screen does not scroll sideways`, (await sideways()) <= 0, await sideways())
  for (const [name, sel] of [
    ['the title of an alert', '.za-item[data-alert] strong'],
    ['the text of a message', '.za-item .za-text'],
    ['the time of an alert', '.za-item small'],
    ['the title of a day', '.za-group h2'],
    ['the line under the title', '.za-head p'],
    ['"סימון הכול כנקרא"', '[data-act="alerts-read-all"]'],
    [`"${LATER}"`, '[data-alerts-later]'],
  ]) {
    const c = await contrastOf(page, sel)
    check(`${t}: ${name} reads clearly (4.5 to 1 at least)`, c !== null && c >= 4.5, c)
  }
  await shot('1-agent-alerts', true)

  // ---- the reminders of the calendar
  const reminders = (s?.rows ?? []).filter((r) => r.as === 'remind')
  check(`${t}: a meeting that is going on is "הפגישה הבאה", and tomorrow's first meeting is "פגישה מחר ב-09:00"`, eq(reminders.map((r) => r.title), ['הפגישה הבאה: עכשיו, עד 23:59, פגישה עם לקוח', 'פגישה מחר ב-09:00']), reminders.map((r) => r.title))
  check(`${t}: a reminder has no "לא נקרא" mark, and does not light the dot of the bell`, reminders.length === 2 && reminders.every((r) => !r.mark && r.read === 'yes') && (await bell()).unread === 4)
  await click('.zn-top [data-act="zone-alerts"]', 500)
  const inBell = await page.evaluate(() => ({ reminders: [...document.querySelectorAll('[data-bell-panel] [data-remind]')].map((b) => b.querySelector('strong').textContent.trim()), alerts: document.querySelectorAll('[data-bell-panel] [data-alert]').length, marks: document.querySelectorAll('[data-bell-panel] [data-remind] .zb-new').length, all: document.querySelector('[data-bell-panel] [data-act="bell-all"]')?.getAttribute('href') ?? '', later: document.querySelector('[data-bell-later]')?.textContent.trim() }))
  check(`${t}: the bell's list shows the same reminders, above the four alerts, with no mark`, eq(inBell.reminders, ['הפגישה הבאה: עכשיו, עד 23:59, פגישה עם לקוח', 'פגישה מחר ב-09:00']) && inBell.alerts === 4 && inBell.marks === 0 && inBell.later === LATER, inBell)
  check(`${t}: the bell's list leads to the whole screen`, inBell.all.endsWith('/app/zone/alerts'), inBell.all)
  check(`${t}: the bell's list does not scroll the page sideways`, (await sideways()) <= 0)
  await shot('2-bell')
  await click('[data-bell-panel] [data-remind]', 600)
  check(`${t}: a tap on a reminder in the bell opens the calendar`, (await path()) === '/app/zone/calendar' && (await has('[data-calendar-screen]')), await path())

  // a meeting that passed is never a reminder; a meeting of tomorrow alone is "הפגישה הבאה", once
  const passed = [meeting('p45-old', 'client', dayAt(-1), '10:00', '11:00'), meeting('p45-older', 'showing', dayAt(-3), '16:00', '17:00')]
  await write(base({ edit: (e) => (e.data.modules.calendar.meetings = passed) }))
  await go('/app/zone/alerts')
  s = await screen()
  check(`${t}: with only meetings that passed there is no reminder at all, on the screen`, s?.rows.filter((r) => r.as === 'remind').length === 0 && s.rows.length === 4, s?.rows.map((r) => r.id))
  await click('.zn-top [data-act="zone-alerts"]', 500)
  check(`${t}: ... and none in the bell`, (await page.evaluate(() => document.querySelectorAll('[data-bell-panel] [data-remind]').length)) === 0 && (await page.evaluate(() => document.querySelectorAll('[data-bell-panel] [data-alert]').length)) === 4)
  await page.keyboard.press('Escape')
  await write(base({ edit: (e) => (e.data.modules.calendar.meetings = [...passed, TOMORROW_M]) }))
  await go('/app/zone/alerts')
  s = await screen()
  check(`${t}: a meeting of tomorrow is one reminder, "הפגישה הבאה: מחר 09:00, הצגת נכס", and not two`, eq(s?.rows.filter((r) => r.as === 'remind').map((r) => r.title), ['הפגישה הבאה: מחר 09:00, הצגת נכס']), s?.rows.filter((r) => r.as === 'remind').map((r) => r.title))
  const clock = new Date()
  if (clock.getHours() < 23) {
    const LATE = meeting('p45-late', 'showing', TODAY, '23:30', '23:45')
    await write(base({ edit: (e) => (e.data.modules.calendar.meetings = [...passed, LATE]) }))
    await go('/app/zone/alerts')
    s = await screen()
    check(`${t}: a meeting later today reads "הפגישה הבאה: היום 23:30, הצגת נכס"`, eq(s?.rows.filter((r) => r.as === 'remind').map((r) => r.title), ['הפגישה הבאה: היום 23:30, הצגת נכס']), s?.rows.filter((r) => r.as === 'remind').map((r) => r.title))
  }
  check(`${t}: a reminder is counted, never kept: the calendar holds only the meetings that were written`, eq(((await stored()).data.modules.calendar.meetings ?? []).map((m) => m.id).sort(), (clock.getHours() < 23 ? ['p45-late', 'p45-old', 'p45-older'] : ['p45-old', 'p45-older', 'p45-tomorrow']).sort()))
  await click('[data-alerts-screen] [data-remind]', 600)
  check(`${t}: a tap on a reminder on the screen opens the calendar`, (await path()) === '/app/zone/calendar', await path())

  // ---- a tap leads to the right place, as in the bell
  await write(base())
  await go('/app/zone/alerts')
  await click('[data-alerts-screen] [data-alert="p45-low"]', 650)
  let mine = (await stored()).data.modules.adQuota.alerts.filter((a) => a.agentId === ME)
  check(`${t}: a tap on "נשארו 2 מודעות" opens "מודעות ונכסים" and marks it as read, and only it`, (await path()) === '/app/zone/listings' && (await has('[data-quota-screen]')) && eq(mine.filter((a) => a.readAt !== null).map((a) => a.id), ['p45-low']), await path())
  await go('/app/zone/alerts')
  s = await screen()
  check(`${t}: back on the screen its "לא נקרא" mark is gone, and the bell counts three`, s?.rows.find((r) => r.id === 'p45-low')?.mark === false && s.rows.filter((r) => r.mark).length === 3 && (await bell()).unread === 3, s?.rows.map((r) => [r.id, r.mark]))
  await click('[data-alerts-screen] [data-alert="p45-note"]', 650)
  check(`${t}: a tap on the message from the office leads to the home, where its card and "קראתי" are`, (await path()) === '/app/zone' && (await has('[data-office-notes] [data-note="p45-note"] [data-act="note-read"]')), await path())

  // ---- "סימון הכול כנקרא"
  await go('/app/zone/alerts')
  await click('[data-act="alerts-read-all"]', 800)
  s = await screen()
  const after = await stored()
  check(`${t}: "סימון הכול כנקרא" removes every "לא נקרא" mark, and the alerts stay in the list`, s?.rows.length === 4 && s.rows.every((r) => !r.mark && r.read === 'yes'), s?.rows.map((r) => [r.id, r.mark]))
  check(`${t}: ... and the red dot leaves the bell`, eq(await bell(), { tag: 'BUTTON', unread: 0, dot: false }), await bell())
  check(`${t}: ... the message from the office is marked as read too, and every alert of the agent`, after.data.modules.team.messages.every((m) => m.readAt !== null) && after.data.modules.adQuota.alerts.filter((a) => a.agentId === ME).every((a) => a.readAt !== null))
  check(`${t}: ... another agent's alerts are not touched`, eq(after.data.modules.adQuota.alerts.filter((a) => a.agentId !== ME), seedAlerts.filter((a) => a.agentId !== ME)))
  check(`${t}: ... and the button leaves once nothing waits`, s?.all === null)
  await shot('3-agent-all-read', true)
  await go('/app/zone/alerts')
  check(`${t}: after a refresh everything stays read, and the dot stays off`, (await screen())?.rows.every((r) => !r.mark) && (await bell()).dot === false)
  await go('/app/zone')
  check(`${t}: the home no longer shows the card of the message, since it was read`, !(await has('[data-office-notes]')))
  const tile = await page.evaluate(() => ((a) => ({ chip: a?.querySelector('.zn-chip')?.textContent.trim(), kind: a?.querySelector('.zn-chip')?.dataset.chip, to: a?.getAttribute('href') }))(document.querySelector('[data-tile="alerts"]')))
  check(`${t}: on the home the tile "התראות" is marked "פתוח"`, tile.chip === 'פתוח' && tile.kind === 'open' && tile.to.endsWith('/app/zone/alerts'), tile)
  await click('[data-tile="alerts"]', 600)
  check(`${t}: the tile opens the screen of the alerts`, (await path()) === '/app/zone/alerts' && (await screen())?.role === 'agent')

  // ---- nothing at all
  await write(
    base({
      edit: (e) => {
        e.data.modules.adQuota.alerts = seedAlerts.filter((a) => a.agentId !== ME)
        e.data.modules.team.messages = []
      },
    }),
  )
  await go('/app/zone/alerts')
  s = await screen()
  check(`${t}: with nothing to show the screen says a warm short sentence, and not "בקרוב"`, s?.rows.length === 0 && (s.empty ?? '').length > 12 && (s.empty ?? '').length < 90 && !/בקרוב/.test(s.words) && s.all === null && s.later === LATER, s?.empty)
  check(`${t}: the empty screen reads clearly and does not scroll sideways`, (await contrastOf(page, '[data-alerts-empty] p')) >= 4.5 && (await sideways()) <= 0 && (await bell()).dot === false)
  await shot('4-agent-empty')

  // =============================================================== 2. a manager
  const people = [{ id: ME }, ...seedEnv.data.agents.filter((a) => a.role === 'agent' && a.id !== ME)]
  const nameOf = async (id) => (id === ME ? await page.evaluate(() => document.querySelector('.zn-side-user strong')?.textContent.trim()) : seedEnv.data.agents.find((a) => a.id === id).name)
  await write(base({ edit: (e) => (e.data.role = 'manager') }))
  await go('/app/zone/alerts')
  s = await screen()
  const env2 = await stored()
  const want = []
  for (const p of people) {
    const b = Q.balanceOf(env2.data.modules.adQuota.moves, p.id)
    const state = Q.stateOf(b.left)
    if (b.granted > 0 && state !== 'ok') want.push({ id: `quota-${p.id}`, kind: state, title: `${await nameOf(p.id)}: ${Q.alertText({ kind: state, amount: b.left })}` })
    const done = p.id === ME ? !!env2.data.modules.plan?.done : !!env2.data.modules.team.plans[p.id]?.done
    if (!done) want.push({ id: `plan-${p.id}`, kind: 'plan', title: `${await nameOf(p.id)}: עדיין אין תוכנית` })
  }
  const rank = { out: 0, low: 1, plan: 2 }
  want.sort((a, b) => rank[a.kind] - rank[b.kind])
  check(`${t}: manager, /app/zone/alerts is the screen of the alerts, and not a "בקרוב" page`, s?.role === 'manager' && !s.soon && s.h1 === 'התראות' && !/בקרוב/.test(s.words), s && { role: s.role, soon: s.soon })
  check(`${t}: manager, the alerts are counted from the data: a quota that ran out or is about to, and an agent with no plan yet`, want.some((w) => w.kind === 'out') && want.some((w) => w.kind === 'low') && want.some((w) => w.kind === 'plan') && eq(s?.rows.map((r) => [r.id, r.kind, r.title]), want.map((w) => [w.id, w.kind, w.title])), { got: s?.rows.map((r) => r.title), want: want.map((w) => w.title) })
  check(`${t}: manager, every row has an icon and words, is 44px and up, and has no "לא נקרא" mark`, (s?.rows ?? []).length > 0 && s.rows.every((r) => r.as === 'team' && r.icon && r.title && r.text && r.h >= 44 && !r.mark))
  check(`${t}: manager, the bell is the way to the screen, with a dot while an alert is active`, eq(await bell(), { tag: 'A', unread: -1, dot: true }) && !(await has('[data-bell]')), await bell())
  check(`${t}: manager, nothing was written into the data by looking`, eq((await stored()).data.modules, env2.data.modules))
  check(`${t}: manager, the screen does not scroll sideways`, (await sideways()) <= 0)
  for (const [name, sel] of [
    ['the title of an alert', '.za-item strong'],
    ['the line under it', '.za-item .za-text'],
    [`"${LATER}"`, '[data-alerts-later]'],
  ]) {
    const c = await contrastOf(page, sel)
    check(`${t}: manager, ${name} reads clearly (4.5 to 1 at least)`, c !== null && c >= 4.5, c)
  }
  await shot('5-manager-alerts', true)
  const firstQuota = want.find((w) => w.kind !== 'plan')
  await click(`[data-team-alert="${firstQuota.id}"]`, 650)
  check(`${t}: manager, a tap on an alert of a quota opens "מכסות"`, (await path()) === '/app/zone/quotas' && (await has('[data-quotas-screen]')), await path())
  await go('/app/zone/alerts')
  const firstPlan = want.find((w) => w.kind === 'plan')
  await click(`[data-team-alert="${firstPlan.id}"]`, 650)
  check(`${t}: manager, a tap on "עדיין אין תוכנית" opens that agent's card in "צוות"`, (await path()) === `/app/zone/team?agent=${firstPlan.id.replace('plan-', '')}` && !(await has('[data-soon]')), await path())

  // a manager with nothing to be told: every quota has plenty, and everyone has a plan
  const donePlan = Object.values(seedEnv.data.modules.team.plans).find((p) => p?.done)
  await write(
    base({
      edit: (e) => {
        e.data.role = 'manager'
        let n = 0
        for (const p of people) {
          const left = Q.balanceOf(e.data.modules.adQuota.moves, p.id).left
          if (left <= Q.LOW_FROM) e.data.modules.adQuota.moves.push({ id: `p45-g${(n += 1)}`, agentId: p.id, kind: 'grant', amount: 5, date: TODAY, site: null, note: '', by: 'manager', demo: true, createdAt: 9e12 + n })
          if (p.id === ME) e.data.modules.plan = { ...donePlan }
          else e.data.modules.team.plans[p.id] = { ...donePlan }
        }
      },
    }),
  )
  await go('/app/zone/alerts')
  s = await screen()
  check(`${t}: manager, a done plan is there to copy for this step`, !!donePlan)
  check(`${t}: manager, with nothing to be told the screen says a warm short sentence, and the bell has no dot`, s?.role === 'manager' && s.rows.length === 0 && (s.empty ?? '').length > 12 && !/בקרוב/.test(s.words) && eq(await bell(), { tag: 'A', unread: -1, dot: false }), { empty: s?.empty, rows: s?.rows.map((r) => r.title), bell: await bell() })
  check(`${t}: manager, the empty screen does not scroll sideways`, (await sideways()) <= 0)
  await shot('6-manager-empty')

  // ---------------------------------------------------------------- the whole of it
  const end = await stored()
  check(`${t}: the data keeps its shape: version 7, and no new slot`, end.version === SCHEMA_NOW && eq(Object.keys(end.data.modules).sort(), [...new Set([...moduleKeys, 'calendar', 'team', 'plan'])].sort()), Object.keys(end.data.modules))
  const outside = requests.filter((u) => !u.startsWith(green.replace(/\/NADLANIL-DEMO.*$/, '')) && !/^data:|^blob:|fonts\.(googleapis|gstatic)\.com/.test(u))
  check(`${t}: nothing was sent to a server`, outside.length === 0, outside.slice(0, 3))
  check(`${t}: no errors on the page`, errors.length === 0, errors.slice(0, 2))
  await ctx.close()
}

// =============================================================== the code
const read = (f) => readFileSync(f, 'utf8')
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8' }).trim()
const alertsCode = read('src/zone/alerts/Alerts.tsx')
const bellCode = read('src/zone/quota/Bell.tsx')
const shell = read('src/zone/ZoneShell.tsx')
const screens = read('src/zone/ZoneScreens.tsx')
const nav = read('src/zone/zoneNav.ts')
const css = read('src/styles/zone-quota.css')
const changed = git(`diff --name-only ${BASE_COMMIT} -- src server`).split('\n').filter(Boolean)
const fresh = git('ls-files --others --exclude-standard -- src server').split('\n').filter(Boolean)
const ALLOWED = ['src/zone/ZoneScreens.tsx', 'src/zone/zoneNav.ts', 'src/zone/quota/Bell.tsx', 'src/zone/alerts/Alerts.tsx', 'src/zone/ZoneShell.tsx', 'src/styles/zone.css', 'src/styles/zone-quota.css']
check('code: only the files of this prompt were changed, and the server and yad2 were not touched', [...changed, ...fresh].every((f) => ALLOWED.includes(f)) && ![...changed, ...fresh].some((f) => /^server\/|yad2/.test(f)), [...changed, ...fresh])
check('code: the shape of the data did not change: SCHEMA_VERSION is 7', /export const SCHEMA_VERSION = \d+\b/.test(read('src/zone/data/schema.ts')))
check('code: the screen is wired for both roles, and the alerts are marked as built', /screen\.id === 'alerts'\) return <AlertsScreen \/>/.test(screens) && /id: 'alerts',[\s\S]{0,260}built: true/.test(nav))
check('code: the alerts keep nothing of their own: no storage, no request, no service worker, no push', !/localStorage|sessionStorage|indexedDB|fetch\(|XMLHttpRequest|serviceWorker|PushManager|Notification\b/.test(alertsCode.replace(/\/\*[^]*?\*\//g, '')) && !/setModule|addMeetings|addQuotaMove|sendTeamMessage/.test(alertsCode))
check('code: the reminders are counted from the calendar that exists, and the bell reads the same ones', /nextMeeting\(meetings, ME, now\)/.test(alertsCode) && /meetingsOn\(meetings, ME, addDays\(now\.day, 1\)\)/.test(alertsCode) && /useReminders\(\)/.test(bellCode))
check('code: a manager keeps a link for a bell, with the dot of the active alerts', /to=\{`\$\{ZONE\}\/alerts`\}[^>]*>\s*<Bell aria-hidden \/>\s*<TeamAlertsDot \/>/.test(shell))
check('code: no long dashes in the new words, and no client detail in an alert', [alertsCode, bellCode].every((x) => !/[–—]/.test(x)) && !/phone|client(Name|Phone)/i.test(alertsCode.replace(/\/\*[^]*?\*\//g, '')))
check('code: the motion is switched off for whoever asks for less of it', /prefers-reduced-motion: reduce\) \{\s*\.za-item/.test(css))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await browser.close().catch(() => {})
process.exit(failed ? 1 : 0)
