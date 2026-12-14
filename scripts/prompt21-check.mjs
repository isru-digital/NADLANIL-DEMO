// Prompt 21 (Itzik 3.12.2026): "יומן ופגישות" for the agent and "יומן צוות" for a manager, in the agent zone.
// On a computer and on a phone (390px), by day and by night:
// 1. "הפגישה הבאה" at the top, with what is left until it ("מחר ב-10:00"), and a warm empty state with "קביעת פגישה".
// 2. the week from Sunday to Saturday with today marked, across the turn of a month and of a year; a tap on a day
//    shows its meetings. On a phone the days are a strip that scrolls by itself, on a computer the whole week is open.
// 3. "קביעת פגישה": kind, day, from an hour to an hour, a place or a neighbourhood and a short note; a phone number
//    in the place or in the note is refused; nothing comes from the CRM.
// 4. a weekly series, until a day or for a number of times; a change to one time against the whole series; removing
//    only after a "yes".
// 5. "רישום כפעילות" for a meeting that passed, by its kind, and never twice.
// 6. "הוספה ליומן שלי": a correct .ics file of one meeting or of the series. No connection to Google.
// 7. the line "הפגישה הבאה" on the agent's home.
// 8. "יומן צוות": the week of the whole team by agent, without the agents' notes; a manager sets "פגישה עם המשרד".
// 9. kept through src/zone/data/store.ts only, version 5, with a step from version 4 that keeps what was there.
// The clock of the page is set by the check.
// Usage: node scripts/prompt21-check.mjs [outDir]     (BASE_GREEN overrides the address)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
// the version of the zone's data is read from the code, so this check does not break when the version is raised
const SCHEMA_NOW = Number((await import('node:fs')).readFileSync(new URL('../src/zone/data/schema.ts', import.meta.url), 'utf8').match(/export const SCHEMA_VERSION = (\d+)/)[1])

const C = await import('../src/zone/calendar/calendarMath.ts')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-21'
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
const AGENTS = [
  { id: 'demo-a1', name: 'נועם שגיא', city: 'נתניה', role: 'agent', demo: true },
  { id: 'demo-a2', name: 'טל אברהמי', city: 'חיפה', role: 'agent', demo: true },
  { id: 'demo-a3', name: 'עדי מזרחי', city: 'ראשון לציון', role: 'agent', demo: true },
  { id: 'demo-a4', name: 'שחר לוין', city: 'באר שבע', role: 'agent', demo: true },
]
const LABELS = { client: 'פגישה עם לקוח', showing: 'הצגת נכס', office: 'פגישה עם המשרד', other: 'אחר' }
const SECRET = 'הערה פרטית של הסוכן'
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min, 0).getTime()
const THURSDAY = at(2026, 12, 3)
const mt = (id, type, date, start, end, place = '', note = '', extra = {}) => ({ id, agentId: ME, type, date, start, end, place, note, seriesId: null, byManager: false, loggedActivityId: null, demo: true, createdAt: Number(id.replace(/\D/g, '')) || 1, ...extra })
const bytes = (s) => Buffer.byteLength(s, 'utf8')

/** what is wrong with a calendar file, as a list of words; an empty list means every calendar will read it */
function icsProblems(text, events) {
  const bad = []
  if (!text.endsWith('\r\n')) bad.push('does not end with CRLF')
  if (/[^\r]\n/.test(text) || /\r(?!\n)/.test(text)) bad.push('a line that does not end with CRLF')
  const raw = text.split('\r\n').slice(0, -1)
  if (raw.some((l) => bytes(l) > 75)) bad.push('a line longer than 75 bytes')
  // a line that opens with a space goes on from the line before it
  const lines = []
  for (const l of raw) l.startsWith(' ') ? (lines[lines.length - 1] += l.slice(1)) : lines.push(l)
  if (lines[0] !== 'BEGIN:VCALENDAR' || lines[lines.length - 1] !== 'END:VCALENDAR') bad.push('not wrapped in VCALENDAR')
  if (!lines.includes('VERSION:2.0') || !lines.some((l) => l.startsWith('PRODID:'))) bad.push('no VERSION or PRODID')
  const begins = lines.filter((l) => l === 'BEGIN:VEVENT').length
  if (begins !== events || lines.filter((l) => l === 'END:VEVENT').length !== events) bad.push(`${begins} events, not ${events}`)
  const uids = lines.filter((l) => l.startsWith('UID:'))
  if (uids.length !== events || new Set(uids).size !== events) bad.push('UIDs missing or repeated')
  if (lines.filter((l) => /^DTSTAMP:\d{8}T\d{6}Z$/.test(l)).length !== events) bad.push('DTSTAMP')
  if (lines.filter((l) => /^DTSTART:\d{8}T\d{6}$/.test(l)).length !== events || lines.filter((l) => /^DTEND:\d{8}T\d{6}$/.test(l)).length !== events) bad.push('DTSTART or DTEND')
  if (lines.filter((l) => l.startsWith('SUMMARY:') && l.length > 8).length !== events) bad.push('SUMMARY')
  if (lines.some((l) => !/^[A-Z-]+[:;]/.test(l))) bad.push('a line with no name')
  return { bad, lines }
}

// ============================================================ the sums, run as they are (no browser)
{
  const now = { day: '2026-12-03', minutes: 12 * 60 }
  check('math: the week opens on Sunday: Thursday 3.12.2026 belongs to 29.11 until 5.12 (the turn of a month)', C.weekStart('2026-12-03') === '2026-11-29' && eq(C.weekDays('2026-12-03'), ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']) && C.weekdayOf('2026-11-29') === 0 && C.weekdayOf('2026-12-05') === 6)
  check('math: the week of the turn of a year: 27.12.2026 until 2.1.2027', eq(C.weekDays('2027-01-01'), ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']) && C.weekStart('2027-01-03') === '2027-01-03')
  check('math: a Sunday is the first day of its own week, a Saturday the last', C.weekStart('2026-12-06') === '2026-12-06' && C.weekStart('2026-12-12') === '2026-12-06')
  check('math: a leap day and a day that does not exist', C.isDayKey('2028-02-29') && !C.isDayKey('2027-02-29') && !C.isDayKey('2026-13-01') && C.addDays('2028-02-28', 1) === '2028-02-29' && C.diffDays('2026-12-31', '2027-01-01') === 1)

  const list = [mt('m1', 'client', '2026-12-02', '10:00', '11:00'), mt('m2', 'showing', '2026-12-03', '09:00', '09:30'), mt('m3', 'client', '2026-12-03', '11:30', '12:30'), mt('m4', 'showing', '2026-12-04', '10:00', '10:45'), mt('m5', 'client', '2026-12-03', '15:00', '16:00', '', '', { agentId: 'demo-a1' })]
  check('math: "הפגישה הבאה" is the first one that did not end yet: one that is going on now counts, one that ended does not', C.nextMeeting(list, ME, now)?.id === 'm3' && C.whenOf(list[2], now).kind === 'now' && C.whenOf(list[2], now).time === '12:30')
  check('math: a meeting of another agent is never "the next one" of this agent', C.nextMeeting(list, ME, { day: '2026-12-03', minutes: 13 * 60 })?.id === 'm4' && C.nextMeeting(list, 'demo-a1', now)?.id === 'm5')
  check('math: with no meeting ahead there is no next meeting', C.nextMeeting(list, ME, { day: '2026-12-04', minutes: 11 * 60 }) === null && C.nextMeeting([], ME, now) === null)
  check('math: a meeting ends at its last minute: at 10:45 it is over, at 10:44 it is still the next', C.nextMeeting(list, ME, { day: '2026-12-04', minutes: 10 * 60 + 44 })?.id === 'm4' && C.isPast(list[3], { day: '2026-12-04', minutes: 10 * 60 + 45 }))
  const w = (date, start = '10:00') => C.whenOf(mt('w', 'client', date, start, '23:00'), now)
  check('math: what is left: "היום", "מחר", the day\'s name inside a week, and the date from a week on', eq([w('2026-12-03', '14:00').word, w('2026-12-04').word, w('2026-12-08').word, w('2026-12-08').date], ['היום', 'מחר', 'יום שלישי', null]) && w('2026-12-10').kind === 'later' && w('2026-12-10').date === '10.12' && w('2027-01-05').date === '5.1.2027')

  const rep = (over) => ({ on: true, ends: 'count', until: '', count: 4, ...over })
  check('math: a series of a number of times: the same weekday, week after week', eq(C.occurrenceDays('2026-12-06', rep({})), ['2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27']))
  check('math: a series until a day holds that day too, and crosses the turn of the year', eq(C.occurrenceDays('2026-12-20', rep({ ends: 'date', until: '2027-01-03' })), ['2026-12-20', '2026-12-27', '2027-01-03']) && eq(C.occurrenceDays('2026-12-20', rep({ ends: 'date', until: '2027-01-02' })), ['2026-12-20', '2026-12-27']))
  check('math: a series never runs past 52 times', C.occurrenceDays('2026-12-06', rep({ count: 400 })).length === 52 && C.occurrenceDays('2026-12-06', rep({ ends: 'date', until: '2030-01-01' })).length === 52)
  check('math: a meeting that does not come back is one day', eq(C.occurrenceDays('2026-12-06', { ...rep({}), on: false }), ['2026-12-06']))
  check('math: a series that cannot be made is refused in plain words: one time, too many, an end before a week passed', [rep({ count: 1 }), rep({ count: 53 }), rep({ count: 2.5 }), rep({ ends: 'date', until: '2026-12-10' }), rep({ ends: 'date', until: '' }), rep({ ends: 'date', until: '2028-06-01' })].every((r) => typeof C.repeatError('2026-12-06', r) === 'string') && C.repeatError('2026-12-06', rep({ count: 2 })) === null && C.repeatError('2026-12-06', rep({ ends: 'date', until: '2026-12-13' })) === null && C.repeatError('2026-12-06', { ...rep({ count: 1 }), on: false }) === null)

  const series = ['2026-12-06', '2026-12-13', '2026-12-20'].map((d, i) => mt('s' + (i + 1), 'client', d, '09:00', '10:00', 'כרמל', 'הערה', { seriesId: 'S' }))
  const all = [...series, mt('x9', 'showing', '2026-12-13', '15:00', '16:00')]
  const one = C.applyEdit(all, 's2', { start: '11:00', end: '12:00', date: '2026-12-14' }, 'one')
  check('math: a change to one time leaves the rest of the series, and every other meeting, as they were', eq(one.map((m) => [m.id, m.date, m.start]), [['s1', '2026-12-06', '09:00'], ['s2', '2026-12-14', '11:00'], ['s3', '2026-12-20', '09:00'], ['x9', '2026-12-13', '15:00']]) && one[1].seriesId === 'S')
  const whole = C.applyEdit(all, 's2', { start: '08:00', end: '08:30', place: 'נווה שאנן', date: '2026-12-15' }, 'series')
  check('math: a change to the whole series reaches every time of it: hours and place are copied, and the day moves by the same step', eq(whole.map((m) => [m.id, m.date, m.start, m.place]), [['s1', '2026-12-08', '08:00', 'נווה שאנן'], ['s2', '2026-12-15', '08:00', 'נווה שאנן'], ['s3', '2026-12-22', '08:00', 'נווה שאנן'], ['x9', '2026-12-13', '15:00', '']]))
  check('math: removing one time, against removing the whole series', eq(C.removeFrom(all, 's2', 'one').map((m) => m.id), ['s1', 's3', 'x9']) && eq(C.removeFrom(all, 's2', 'series').map((m) => m.id), ['x9']) && eq(C.removeFrom(all, 'x9', 'series').map((m) => m.id), ['s1', 's2', 's3']) && C.removeFrom(all, 'nope', 'series') === all)

  const draft = (over) => ({ type: 'client', date: '2026-12-04', start: '10:00', end: '11:00', place: '', note: '', ...over })
  check('math: a good meeting has nothing wrong with it', eq(C.draftErrors(draft({})), {}) && C.draftOk(draft({ place: 'תל אביב, הצפון הישן', note: 'קומה 3, דירה 12' })))
  check('math: a phone number in the place or in the note is refused, however it is written', ['052-1234567', '03 123 4567', '+972 52 123 4567', '0521234567'].every((p) => C.draftErrors(draft({ place: 'ליד ' + p })).place && C.draftErrors(draft({ note: 'להתקשר ' + p })).note))
  check('math: a price, a date and an hour are not read as a phone number', ['מחיר 1,500,000', 'עד 02.12.2026', 'בשעה 10:30, קומה 4'].every((n) => !C.draftErrors(draft({ note: n })).note))
  check('math: no kind, no day, an end before the start, or a text that is too long: each is said', C.draftErrors(draft({ type: null })).type && C.draftErrors(draft({ date: '2026-02-30' })).date && C.draftErrors(draft({ end: '10:00' })).time && C.draftErrors(draft({ end: '09:00' })).time && C.draftErrors(draft({ start: '25:00' })).time && C.draftErrors(draft({ place: 'א'.repeat(61) })).place && C.draftErrors(draft({ note: 'א'.repeat(81) })).note)

  check('math: a meeting with a client is written as a meeting, a showing as a showing; an office meeting and "אחר" are not activity', eq(C.ACTIVITY_OF, { client: 'meeting', showing: 'showing', office: null, other: null }))

  const file = C.buildIcs([mt('i1', 'showing', '2026-12-04', '10:00', '10:45', 'רמת גן, מרום נווה; ליד הפארק', 'קומה 3')], LABELS, new Date(Date.UTC(2026, 11, 3, 10, 0, 0)))
  const p1 = icsProblems(file, 1)
  check('ics: the file of one meeting is a correct calendar file (RFC 5545): CRLF lines, VCALENDAR, one VEVENT', p1.bad.length === 0, p1.bad)
  check('ics: the day and the hours are written as the calendar reads them, the stamp in UTC', p1.lines.includes('DTSTART:20261204T100000') && p1.lines.includes('DTEND:20261204T104500') && p1.lines.includes('DTSTAMP:20261203T100000Z') && p1.lines.includes('UID:i1@nadlanup'), p1.lines)
  check('ics: the title is the kind, the place and the note are there, and a comma or a semicolon is written with a backslash', p1.lines.includes('SUMMARY:הצגת נכס') && p1.lines.includes('LOCATION:רמת גן\\, מרום נווה\\; ליד הפארק') && p1.lines.includes('DESCRIPTION:קומה 3'), p1.lines)
  const long = C.buildIcs([mt('i2', 'client', '2026-12-04', '10:00', '11:00', 'שכונה '.repeat(9).trim(), 'הערה ארוכה מאוד '.repeat(4).trim())], LABELS)
  check('ics: a long Hebrew line is folded by bytes (75 at most), and reads whole when unfolded', icsProblems(long, 1).bad.length === 0 && long.includes('\r\n ') && icsProblems(long, 1).lines.includes('LOCATION:' + 'שכונה '.repeat(9).trim()), icsProblems(long, 1).bad)
  const many = C.buildIcs(series, LABELS)
  check('ics: the file of a series holds one VEVENT for each time, each with its own UID and day', icsProblems(many, 3).bad.length === 0 && ['20261206', '20261213', '20261220'].every((d) => many.includes(`DTSTART:${d}T090000`)), icsProblems(many, 3).bad)
  check('ics: a meeting with no place and no note has no empty lines for them', !/LOCATION|DESCRIPTION/.test(C.buildIcs([mt('i3', 'other', '2026-12-04', '10:00', '11:00')], LABELS)))
  check('ics: the file\'s name is plain Latin letters', C.icsFileName(series[0], false) === 'meeting-2026-12-06.ics' && C.icsFileName(series[0], true) === 'meetings-weekly-2026-12-06.ics')

  const norm = C.normalizeCalendar({ meetings: [mt('n1', 'client', '2026-12-04', '10:00', '11:00', 'כרמל', 'טלפון 052-1234567'), mt('n2', 'client', '2026-12-04', '11:00', '10:00'), mt('n3', 'nope', '2026-12-04', '10:00', '11:00'), mt('n1', 'client', '2026-12-05', '10:00', '11:00'), { id: 'n5' }, null, mt('n6', 'office', '2026-12-04', '10:00', '11:00', '03-1234567', '', { byManager: true, seriesId: 'S' })] })
  check('kept data: a meeting that cannot be used is dropped, and a phone number that was kept in a note or a place is wiped', eq(norm.meetings.map((m) => [m.id, m.place, m.note, m.byManager, m.seriesId]), [['n1', 'כרמל', '', false, null], ['n6', '', '', true, 'S']]) && eq(C.normalizeCalendar('junk'), { meetings: [] }) && eq(C.normalizeCalendar(undefined), { meetings: [] }))

  const demo = AGENTS.flatMap((a) => C.demoMeetings(a.id, '2026-12-03'))
  check('demo: every example agent has meetings in the week, all marked as demo, all inside that week, none with a note', AGENTS.every((a) => C.demoMeetings(a.id, '2026-12-03').length >= 1) && demo.every((m) => m.demo === true && m.note === '' && m.date >= '2026-11-29' && m.date <= '2026-12-05' && C.weekdayOf(m.date) < 5) && new Set(demo.map((m) => m.id)).size === demo.length, demo.length)
  check('demo: the example is the same on any week it is opened, the turn of the year included', eq(C.demoMeetings('demo-a1', '2027-01-01').map((m) => m.date), ['2026-12-27', '2026-12-29', '2026-12-31']) && C.demoMeetings(ME, '2026-12-03').length === 0)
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
      // the page's clock: the check writes the moment under "p21-now", and time goes on from there
      const Real = Date
      const set = () => {
        try {
          return Number(localStorage.getItem('p21-now') || 0)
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
      // a file the page hands the browser is caught here: its text and its name, and nothing is really downloaded
      window.__ics = []
      window.__names = []
      const make = URL.createObjectURL.bind(URL)
      URL.createObjectURL = (b) => {
        try {
          b.text().then((text) => window.__ics.push({ text, type: b.type }))
        } catch {}
        return make(b)
      }
      const realClick = HTMLAnchorElement.prototype.click
      HTMLAnchorElement.prototype.click = function () {
        if (this.hasAttribute('download')) return void window.__names.push(this.getAttribute('download'))
        return realClick.call(this)
      }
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
    const count = (sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel)
    const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null, sel)
    const setNow = (ms) => page.evaluate((v) => localStorage.setItem('p21-now', String(v)), ms)
    const seedZone = (modules, role = 'agent', version = 5) =>
      page.evaluate((env) => localStorage.setItem('nadlanup-zone', JSON.stringify(env)), { version, demo: true, savedAt: 1, data: { role, agents: AGENTS, modules } })
    const meetings = async () => (await stored())?.data?.modules?.calendar?.meetings ?? []
    const entries = async () => (await stored())?.data?.modules?.activity?.entries ?? []
    /** writes into a field of the form the way a person does: the value, and the events the page listens to */
    const fill = async (name, value) => {
      await page.$eval(
        `[data-meet="form"] [data-f="${name}"]`,
        (el, v) => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
          el.dispatchEvent(new Event('input', { bubbles: true }))
          el.dispatchEvent(new Event('change', { bubbles: true }))
        },
        value,
      )
      await wait(160)
    }
    const err = (name) => text(`[data-meet="form"] [data-f-error="${name}"]`)
    const strip = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-week-strip] [data-day]')].map((b) => ({ day: b.dataset.day, today: b.dataset.today, n: Number(b.dataset.count), on: b.getAttribute('aria-pressed'), num: b.querySelector('.cl-daybtn-num')?.textContent.trim(), w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height), top: Math.round(b.getBoundingClientRect().top) })),
      )
    const items = (root = '[data-day-list]') =>
      page.evaluate(
        (r) =>
          [...document.querySelectorAll(`${r} [data-meeting]`)].map((li) => ({
            id: li.dataset.meeting,
            type: li.dataset.type,
            past: li.dataset.past,
            series: li.dataset.series,
            office: li.dataset.byManager,
            label: li.querySelector('[data-meet-type]')?.textContent.trim(),
            time: li.querySelector('[data-meet-time]')?.textContent.replace(/\s+/g, ' ').trim(),
            place: li.querySelector('[data-meet-place]')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
            note: li.querySelector('[data-meet-note]')?.textContent.trim() ?? null,
            tags: [...li.querySelectorAll('[data-tag]')].map((x) => x.dataset.tag),
            acts: [...li.querySelectorAll('[data-act]')].map((x) => x.dataset.act),
            logged: !!li.querySelector('[data-meet-logged]'),
          })),
        root,
      )
    const numsLtr = (root) => page.evaluate((r) => [...document.querySelectorAll(`${r} .ac-num`)].every((n) => getComputedStyle(n).direction === 'ltr' && getComputedStyle(n).unicodeBidi === 'isolate' && n.getAttribute('dir') === 'ltr') && document.querySelectorAll(`${r} .ac-num`).length, root)

    // ============================================================ 1. an empty calendar, on a Thursday
    await setNow(THURSDAY)
    await seedZone({})
    await go('/app/zone')
    check(`${t}: the home has the line "הפגישה הבאה", and with nothing set it says so`, (await page.evaluate(() => document.querySelector('[data-next-row]')?.dataset.nextRow)) === 'none' && /^אין פגישה קרובה/.test((await text('[data-next-row-text]')) ?? ''), await text('[data-next-row]'))
    const tile = await page.evaluate(() => ({ chip: document.querySelector('[data-tile="calendar"] .zn-chip')?.textContent.trim(), h: Math.round(document.querySelector('[data-next-row]')?.getBoundingClientRect().height ?? 0) }))
    check(`${t}: the tile "יומן ופגישות" is open, and the line is big enough for a finger`, tile.chip === 'פתוח' && tile.h >= 44, tile)
    await click('[data-next-row]', 600)
    check(`${t}: the line leads to the calendar: "יומן ופגישות", a screen and not a "בקרוב" page`, (await path()) === '/app/zone/calendar' && (await text('[data-calendar-screen] h1')) === 'יומן ופגישות' && !(await has('[data-soon]')), await path())
    const empty = await page.evaluate(() => ({ state: document.querySelector('[data-next]')?.dataset.next, h2: document.querySelector('[data-next] h2')?.textContent.trim(), words: document.querySelector('[data-next-empty]')?.textContent.trim(), btn: document.querySelector('[data-next] [data-act="meet-new-empty"]')?.textContent.trim(), h: Math.round(document.querySelector('[data-next] [data-act="meet-new-empty"]')?.getBoundingClientRect().height ?? 0) }))
    check(`${t}: with no meeting ahead, "הפגישה הבאה" is a warm empty state with the button "קביעת פגישה"`, empty.state === 'none' && empty.h2 === 'הפגישה הבאה' && /אין פגישה קרובה/.test(empty.words ?? '') && empty.btn === 'קביעת פגישה' && empty.h >= 44, empty)
    let days = await strip()
    check(`${t}: the week runs from Sunday 29.11 to Saturday 5.12 (the turn of a month)`, eq(days.map((x) => x.day), C.weekDays('2026-12-03')) && eq(days.map((x) => x.num), ['29', '30', '1', '2', '3', '4', '5']), days.map((x) => x.day))
    check(`${t}: today is marked, in words too, and it is the day that is open`, eq(days.filter((x) => x.today === 'yes').map((x) => x.day), ['2026-12-03']) && eq(days.filter((x) => x.on === 'true').map((x) => x.day), ['2026-12-03']) && (await text('[data-day="2026-12-03"] .cl-daybtn-today')) === 'היום' && (await text('[data-day-list] h2')) === 'היום, יום חמישי 3.12.2026', await text('[data-day-list] h2'))
    check(`${t}: the week is named in words, with its dates left to right`, (await text('[data-week-label]')) === 'מיום ראשון 29.11 עד שבת 5.12.2026' && !!(await numsLtr('[data-week-nav]')), await text('[data-week-label]'))
    check(`${t}: Sunday is the first day in the reading order (on the right)`, await page.evaluate(() => { const b = [...document.querySelectorAll('[data-week-strip] [data-day]')]; const s = document.querySelector('[data-week-strip]'); s.scrollLeft = 0; return b[0].getBoundingClientRect().left > b[1].getBoundingClientRect().left }))
    if (phone) {
      const st = await page.evaluate(() => { const s = document.querySelector('[data-week-strip]'); const r = s.getBoundingClientRect(); const b = document.querySelector('[data-day][data-today="yes"]').getBoundingClientRect(); return { scrolls: s.scrollWidth > s.clientWidth + 4, x: getComputedStyle(s).overflowX, seen: b.left >= r.left - 1 && b.right <= r.right + 1 } })
      await page.evaluate(() => { const s = document.querySelector('[data-week-strip]'); const b = s.querySelector('[data-day][data-today="yes"]').getBoundingClientRect(); const r = s.getBoundingClientRect(); return [b.left, r.left] })
      await wait(200)
      check(`${t}: on a phone the days are a strip that scrolls by itself, and the page never moves sideways`, st.scrolls && st.x === 'auto' && (await sideways()) <= 0, st)
      check(`${t}: on a phone every day of the strip is a target for a finger`, days.every((x) => x.w >= 44 && x.h >= 44), days.map((x) => [x.w, x.h]))
    } else {
      check(`${t}: on a computer the whole week stands open, seven days in one row`, new Set(days.map((x) => x.top)).size === 1 && days.every((x) => x.w >= 100), days.map((x) => [x.w, x.top]))
    }
    check(`${t}: a day with no meetings says so`, (await text('[data-day-empty]')) === 'אין פגישות ביום הזה.')
    check(`${t}: "חיבור ליומן גוגל יגיע בהמשך" is said in small words, and nothing of Google is on the page`, /חיבור ליומן גוגל יגיע בהמשך/.test((await text('[data-google-later]')) ?? '') && !(await has('[data-calendar-screen] a[href*="google"]')))
    check(`${t}: the screen does not scroll sideways`, (await sideways()) <= 0, await sideways())
    for (const [name, sel, need] of [
      ['the title', '[data-calendar-screen] h1', 4.5],
      ['the line under it', '.cl-head p', 4.5],
      ['"הפגישה הבאה"', '.cl-next h2', 4.5],
      ['the empty state', '[data-next-empty]', 4.5],
      ['the name of the week', '[data-week-label]', 4.5],
      ['a day\'s name', '.cl-daybtn-name', 4.5],
      ['a day\'s number', '.cl-daybtn-num', 4.5],
      ['the mark "היום"', '.cl-daybtn-today', 4.5],
      ['the title of the day', '[data-day-list] h2', 4.5],
      ['"אין פגישות ביום הזה"', '[data-day-empty]', 4.5],
      ['the line about Google', '[data-google-later]', 4.5],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly (${c})`, c !== null && c >= need, c)
    }

    // ============================================================ 2. "קביעת פגישה"
    await click('[data-act="meet-new-empty"]', 600)
    const form = await page.evaluate(() => {
      const f = document.querySelector('[data-meet="form"]')
      if (!f) return null
      return {
        kinds: [...f.querySelectorAll('[data-meet-pick]')].map((b) => b.textContent.trim()),
        date: f.querySelector('[data-f="date"]').value,
        types: ['date', 'start', 'end'].map((n) => f.querySelector(`[data-f="${n}"]`).type),
        ltr: ['date', 'start', 'end'].every((n) => f.querySelector(`[data-f="${n}"]`).getAttribute('dir') === 'ltr'),
        labels: [...f.querySelectorAll('label, legend')].map((l) => l.textContent.replace(/\s+/g, ' ').trim()),
        place: f.querySelector('[data-f-help="place"]')?.textContent.trim(),
        note: f.querySelector('[data-f-help="note"]')?.textContent.trim(),
        small: [...f.querySelectorAll('button, input')].filter((b) => b.getBoundingClientRect().height < 44 && b.type !== 'checkbox').length,
        crm: /CRM|לקוח מה/.test(f.textContent.replace('פגישה עם לקוח', '')),
      }
    })
    check(`${t}: "קביעת פגישה" opens the form: the four kinds, the day, from an hour to an hour, a place and a note`, eq(form?.kinds, ['פגישה עם לקוח', 'הצגת נכס', 'פגישה עם המשרד', 'אחר']) && form.date === '2026-12-03' && eq(form.types, ['date', 'time', 'time']) && ['תאריך', 'שעת התחלה', 'שעת סיום', 'מקום או שכונה (לא חובה)', 'הערה קצרה (לא חובה)'].every((l) => form.labels.includes(l)), form)
    check(`${t}: the help says "בלי שמות ובלי טלפונים של לקוחות" under the place and under the note`, /מקום או שכונה בלבד\. בלי שמות ובלי טלפונים של לקוחות/.test(form?.place ?? '') && form?.note === 'בלי שמות ובלי טלפונים של לקוחות', [form?.place, form?.note])
    check(`${t}: the day and the hours are the browser's own date and time fields (their figures keep their order), every field is a target for a finger, and nothing is taken from the CRM`, form?.ltr && form.small === 0 && !form.crm, form)
    await click('[data-act="meet-save"]')
    check(`${t}: saving with no kind is refused in words, and nothing is kept`, (await err('type')) === 'צריך לבחור סוג פגישה' && (await meetings()).length === 0, await err('type'))
    await click('[data-meet-pick="showing"]', 200)
    await fill('date', '2026-12-04')
    await fill('start', '10:00')
    await fill('end', '09:00')
    await click('[data-act="meet-save"]')
    check(`${t}: an end before the start is refused in words`, (await err('time')) === 'שעת הסיום צריכה להיות אחרי שעת ההתחלה' && (await meetings()).length === 0, await err('time'))
    await fill('end', '10:45')
    await fill('place', 'רמת גן 052-1234567')
    check(`${t}: a phone number in the place is said at once`, /מספר טלפון/.test((await err('place')) ?? ''), await err('place'))
    await click('[data-act="meet-save"]')
    check(`${t}: and the meeting is not kept with it`, (await meetings()).length === 0 && (await has('[data-meet="form"]')))
    await fill('place', 'רמת גן, מרום נווה')
    await fill('note', 'להתקשר 03 123 4567')
    check(`${t}: a phone number in the note is said at once`, /מספר טלפון/.test((await err('note')) ?? ''), await err('note'))
    await click('[data-act="meet-save"]')
    check(`${t}: and the meeting is not kept with it either`, (await meetings()).length === 0)
    for (const [name, sel] of [
      ['a label of the form', '[data-meet="form"] label'],
      ['the help under a field', '[data-meet="form"] [data-f-help="place"]'],
      ['the words of a refusal', '[data-meet="form"] [data-f-error="note"]'],
      ['a kind of meeting', '[data-meet="form"] [data-meet-pick="client"] strong'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly (${c})`, c !== null && c >= 4.5, c)
    }
    await fill('note', 'קומה 3, להביא מפתחות')
    await page.$eval('.modal', (m) => (m.scrollTop = 0)).catch(() => {})
    await wait(200)
    await page.screenshot({ path: `${out}/${d}-${mode}-2-set-meeting.png` })
    await click('[data-act="meet-save"]', 650)
    let kept = await meetings()
    check(`${t}: a good meeting is kept: the kind, the day, the hours, the place and the note, marked as demo, in the version of today`, kept.length === 1 && eq([kept[0].agentId, kept[0].type, kept[0].date, kept[0].start, kept[0].end, kept[0].place, kept[0].note, kept[0].seriesId, kept[0].byManager, kept[0].demo], [ME, 'showing', '2026-12-04', '10:00', '10:45', 'רמת גן, מרום נווה', 'קומה 3, להביא מפתחות', null, false, true]) && (await stored()).version === SCHEMA_NOW, kept[0])
    check(`${t}: the screen says "הפגישה נקבעה"`, /הפגישה נקבעה/.test((await text('[data-meet-status]')) ?? '') && !(await has('[data-meet="form"]')), await text('[data-meet-status]'))
    check(`${t}: "הפגישה הבאה" now says what is left: "מחר ב-10:00", with the kind, the day, the hours and the place`, (await text('[data-next-when]')) === 'מחר ב-10:00' && /^הצגת נכס ?יום שישי 4\.12\.2026, 10:00 - 10:45 ?רמת גן, מרום נווה$/.test((await text('[data-next-what]')) ?? ''), [await text('[data-next-when]'), await text('[data-next-what]')])
    check(`${t}: the day and the hour of "הפגישה הבאה" stay left to right inside the Hebrew`, !!(await numsLtr('[data-next]')))
    days = await strip()
    check(`${t}: the week shows a meeting on Friday, and none on the other days`, eq(days.map((x) => x.n), [0, 0, 0, 0, 0, 1, 0]), days.map((x) => x.n))
    await click('[data-act="next-go"]')
    let list = await items()
    check(`${t}: a tap on the day shows its meetings: the kind, 10:00 - 10:45, the place and the agent's own note`, (await path()) === '/app/zone/calendar?day=2026-12-04' && list.length === 1 && eq([list[0].label, list[0].time, list[0].place, list[0].note], ['הצגת נכס', '10:00 - 10:45', 'רמת גן, מרום נווה', 'קומה 3, להביא מפתחות']) && (await text('[data-day-list] h2')) === 'מחר, יום שישי 4.12.2026', list[0])
    check(`${t}: a meeting that did not happen yet has no "רישום כפעילות"`, list[0].past === 'no' && !list[0].acts.includes('meet-log') && eq(list[0].acts, ['meet-ics', 'meet-edit', 'meet-delete']), list[0].acts)
    check(`${t}: the hours stay left to right: 10:00 before 10:45`, !!(await numsLtr('[data-day-list]')) && (await page.evaluate(() => { const n = document.querySelector('[data-meet-time] .ac-num'); const r = document.createRange(); r.selectNodeContents(n.firstChild); const a = r.getBoundingClientRect(); r.selectNodeContents(n.lastChild); return n.firstChild.textContent === '10:00' && n.lastChild.textContent === '10:45' && a.left < r.getBoundingClientRect().left })))
    const btns = await page.evaluate(() => [...document.querySelectorAll('[data-calendar-screen] button')].map((b) => Math.round(Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height))))
    check(`${t}: every button of the screen is at least 44px for a finger`, btns.length >= 13 && btns.every((s) => s >= 44), btns)
    for (const [name, sel] of [
      ['what is left until the meeting', '[data-next-when]'],
      ['the kind of the next meeting', '[data-next-what] strong'],
      ['its day and hours', '[data-next-what] span'],
      ['the kind on the list', '[data-meet-type]'],
      ['the hours on the list', '[data-meet-time]'],
      ['the place', '[data-meet-place]'],
      ['the note', '[data-meet-note]'],
      ['the words "הפגישה נקבעה"', '[data-meet-status]'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly (${c})`, c !== null && c >= 4.5, c)
    }
    check(`${t}: no sideways scroll with a meeting on the screen`, (await sideways()) <= 0)

    await go('/app/zone')
    check(`${t}: the home's line now says "מחר ב-10:00, הצגת נכס"`, (await text('[data-next-row-text]')) === 'מחר ב-10:00, הצגת נכס' && (await page.evaluate(() => document.querySelector('[data-next-row]').dataset.nextRow)) === 'some' && !!(await numsLtr('[data-next-row]')), await text('[data-next-row-text]'))
    const rc = await contrastOf(page, '[data-next-row-text]')
    check(`${t}: the home's line reads clearly (${rc}), and the home does not scroll sideways`, rc >= 4.5 && (await sideways()) <= 0, rc)
    await shot('5-home-next-meeting')
    await go('/app/zone/calendar')
    check(`${t}: after a refresh the meeting is still there`, (await meetings()).length === 1 && (await text('[data-next-when]')) === 'מחר ב-10:00' && eq((await strip()).map((x) => x.n), [0, 0, 0, 0, 0, 1, 0]))

    // ============================================================ 3. a weekly series
    await click('[data-act="meet-new"]', 600)
    await click('[data-meet-pick="client"]', 200)
    await fill('date', '2026-12-06')
    await fill('start', '09:00')
    await fill('end', '10:00')
    await fill('place', 'חיפה, כרמל')
    check(`${t}: the form has "חוזרת כל שבוע", off until it is asked for`, (await text('.cl-check')) === 'חוזרת כל שבוע' && (await page.evaluate(() => document.querySelector('[data-act="repeat-toggle"]').checked)) === false && !(await has('[data-repeat-ends]')))
    await click('[data-act="repeat-toggle"]')
    check(`${t}: it opens the two ways to end: a number of times, or a day`, eq(await page.evaluate(() => [...document.querySelectorAll('[data-repeat-ends]')].map((b) => b.textContent.trim())), ['מספר פעמים', 'עד תאריך']) && (await page.evaluate(() => document.querySelector('[data-repeat-sum]')?.dataset.n)) === '4', await text('[data-repeat-sum]'))
    check(`${t}: and says what will be set: 4 meetings, every Sunday, the last on 27.12.2026`, (await text('[data-repeat-sum]')) === 'ייקבעו 4 פגישות, כל יום ראשון. האחרונה בתאריך 27.12.2026.', await text('[data-repeat-sum]'))
    await fill('count', '1')
    check(`${t}: a series of one time is refused in words`, /לפחות 2 פגישות/.test((await err('repeat')) ?? ''), await err('repeat'))
    await click('[data-act="meet-save"]')
    check(`${t}: and nothing is kept`, (await meetings()).length === 1)
    await fill('count', '5')
    check(`${t}: 5 times: the last one is after the turn of the year, on 3.1.2027`, (await text('[data-repeat-sum]')) === 'ייקבעו 5 פגישות, כל יום ראשון. האחרונה בתאריך 3.1.2027.', await text('[data-repeat-sum]'))
    await page.$eval('[data-meet="form"] .cl-repeat', (el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await wait(300)
    await page.screenshot({ path: `${out}/${d}-${mode}-3-weekly-series.png` })
    await click('[data-repeat-ends="date"]')
    await fill('until', '2026-12-09')
    check(`${t}: an end less than a week away is refused in words`, /שבוע לפחות/.test((await err('repeat')) ?? ''), await err('repeat'))
    await fill('until', '2027-01-03')
    check(`${t}: "עד תאריך" 3.1.2027 gives the same 5 meetings, that day included`, (await page.evaluate(() => document.querySelector('[data-repeat-sum]')?.dataset.n)) === '5', await text('[data-repeat-sum]'))
    const rsum = await contrastOf(page, '[data-repeat-sum]')
    check(`${t}: the summary of the series reads clearly (${rsum})`, rsum >= 4.5, rsum)
    await click('[data-act="meet-save"]', 650)
    kept = await meetings()
    const ser = kept.filter((m) => m.seriesId)
    const SERIES_DAYS = ['2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27', '2027-01-03']
    check(`${t}: the series is kept as 5 meetings that share one series, on the same weekday week after week`, kept.length === 6 && ser.length === 5 && new Set(ser.map((m) => m.seriesId)).size === 1 && eq(ser.map((m) => m.date), SERIES_DAYS) && ser.every((m) => m.type === 'client' && m.start === '09:00' && m.end === '10:00' && m.place === 'חיפה, כרמל' && C.weekdayOf(m.date) === 0) && new Set(kept.map((m) => m.id)).size === 6, ser.map((m) => m.date))
    check(`${t}: the screen says "נקבעו 5 פגישות, אחת בכל שבוע"`, (await text('[data-meet-status]')) === 'נקבעו 5 פגישות, אחת בכל שבוע', await text('[data-meet-status]'))
    await click('[data-act="week-next"]')
    days = await strip()
    check(`${t}: "השבוע הבא" opens 6.12 until 12.12, with the first meeting of the series on Sunday, and a way back to today`, eq(days.map((x) => x.day), C.weekDays('2026-12-06')) && eq(days.map((x) => x.n), [1, 0, 0, 0, 0, 0, 0]) && (await text('[data-week-label]')) === 'מיום ראשון 6.12 עד שבת 12.12.2026' && days.every((x) => x.today === 'no') && (await text('[data-act="week-today"]')) === 'חזרה להיום', [days.map((x) => x.n), await text('[data-week-label]')])
    await click('[data-act="week-next"]')
    await click('[data-act="week-next"]')
    await click('[data-act="week-next"]')
    days = await strip()
    check(`${t}: the week of the turn of the year: 27.12.2026 until 2.1.2027, named with both years, the dates in order`, eq(days.map((x) => x.day), ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']) && eq(days.map((x) => x.num), ['27', '28', '29', '30', '31', '1', '2']) && (await text('[data-week-label]')) === 'מיום ראשון 27.12.2026 עד שבת 2.1.2027' && days[0].n === 1, await text('[data-week-label]'))
    await click('[data-day="2027-01-01"]')
    check(`${t}: a tap on 1.1.2027 opens that day, with its name and its full date`, (await text('[data-day-list] h2')) === 'יום שישי 1.1.2027' && (await path()) === '/app/zone/calendar?day=2027-01-01' && (await strip()).find((x) => x.day === '2027-01-01').on === 'true', await text('[data-day-list] h2'))
    await click('[data-act="week-next"]')
    days = await strip()
    check(`${t}: and the week after it opens on Sunday 3.1.2027, with the last meeting of the series`, days[0].day === '2027-01-03' && days[0].n === 1 && days[6].day === '2027-01-09', days.map((x) => x.day))
    await click('[data-act="week-today"]')
    check(`${t}: "חזרה להיום" returns to this week and to today`, (await path()) === '/app/zone/calendar' && (await strip()).find((x) => x.on === 'true')?.day === '2026-12-03' && !(await has('[data-act="week-today"]')))
    await go('/app/zone/calendar?day=2026-12-13')
    list = await items()
    check(`${t}: a meeting of a series is marked "חוזרת כל שבוע"`, list.length === 1 && list[0].series === 'yes' && eq(list[0].tags, ['series']) && (await text('[data-tag="series"]')) === 'חוזרת כל שבוע', list[0])
    await shot('1-agent-calendar')

    // ============================================================ 4. one time against the whole series
    await click('[data-day-list] [data-act="meet-edit"]', 600)
    const scope = await page.evaluate(() => ({ btns: [...document.querySelectorAll('[data-scope]')].map((b) => [b.textContent.trim(), b.getAttribute('aria-pressed')]), help: document.querySelector('[data-scope-help]')?.textContent.trim(), repeat: !!document.querySelector('[data-act="repeat-toggle"]'), start: document.querySelector('[data-f="start"]').value }))
    check(`${t}: changing a meeting of a series asks first: "רק הפעם הזו" or "כל הסדרה", and "רק הפעם הזו" is the one picked`, eq(scope.btns, [['רק הפעם הזו', 'true'], ['כל הסדרה', 'false']]) && /הפגישה הזו בלבד/.test(scope.help ?? '') && scope.start === '09:00', scope)
    await fill('start', '11:00')
    await fill('end', '12:00')
    await click('[data-act="meet-save"]', 650)
    kept = await meetings()
    check(`${t}: "רק הפעם הזו": only that time moved to 11:00, the other four stay at 09:00, and it is still part of the series`, eq(kept.filter((m) => m.seriesId).map((m) => [m.date, m.start, m.end]), SERIES_DAYS.map((x) => (x === '2026-12-13' ? [x, '11:00', '12:00'] : [x, '09:00', '10:00']))) && new Set(kept.filter((m) => m.seriesId).map((m) => m.seriesId)).size === 1 && (await text('[data-meet-status]')) === 'הפגישה עודכנה', kept.map((m) => [m.date, m.start]))
    check(`${t}: and the meeting that is not of the series was not touched`, eq(kept.filter((m) => !m.seriesId).map((m) => [m.date, m.start, m.place, m.note]), [['2026-12-04', '10:00', 'רמת גן, מרום נווה', 'קומה 3, להביא מפתחות']]))
    await go('/app/zone/calendar?day=2026-12-20')
    await click('[data-day-list] [data-act="meet-edit"]', 600)
    await click('[data-scope="series"]')
    check(`${t}: "כל הסדרה" says how many meetings the change reaches`, (await text('[data-scope-help]')) === 'השינוי יחול על כל 5 הפגישות של הסדרה.', await text('[data-scope-help]'))
    await fill('date', '2026-12-21')
    await fill('place', 'חיפה, נווה שאנן')
    await click('[data-act="meet-save"]', 650)
    kept = await meetings()
    const MOVED = ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04']
    check(`${t}: "כל הסדרה": every time got the new place and the same hours, and each moved one day, so it stays weekly (now on Mondays)`, eq(kept.filter((m) => m.seriesId).map((m) => [m.date, m.start, m.place]), MOVED.map((x) => [x, '09:00', 'חיפה, נווה שאנן'])) && kept.filter((m) => m.seriesId).every((m) => C.weekdayOf(m.date) === 1) && (await text('[data-meet-status]')) === 'כל הסדרה עודכנה', kept.map((m) => [m.date, m.start, m.place]))
    check(`${t}: and again the meeting outside the series stays as it was, six meetings in all`, kept.length === 6 && eq(kept.filter((m) => !m.seriesId).map((m) => [m.date, m.place]), [['2026-12-04', 'רמת גן, מרום נווה']]))

    // ============================================================ 5. "הוספה ליומן שלי"
    await go('/app/zone/calendar?day=2026-12-04')
    await click('[data-day-list] [data-act="meet-ics"]', 500)
    let files = await page.evaluate(() => ({ ics: window.__ics, names: window.__names }))
    const f1 = icsProblems(files.ics[0]?.text ?? '', 1)
    check(`${t}: "הוספה ליומן שלי" on a single meeting hands over a file at once: meeting-2026-12-04.ics, a calendar file`, files.ics.length === 1 && eq(files.names, ['meeting-2026-12-04.ics']) && /^text\/calendar/.test(files.ics[0].type), files.names)
    check(`${t}: the file is a correct .ics: one VEVENT with the right day, hours, title and place`, f1.bad.length === 0 && ['DTSTART:20261204T100000', 'DTEND:20261204T104500', 'SUMMARY:הצגת נכס', 'LOCATION:רמת גן\\, מרום נווה', 'DESCRIPTION:קומה 3\\, להביא מפתחות'].every((l) => f1.lines.includes(l)), f1.bad.length ? f1.bad : f1.lines)
    await go('/app/zone/calendar?day=2026-12-21')
    await click('[data-day-list] [data-act="meet-ics"]', 500)
    const ask = await page.evaluate(() => ({ btns: [...document.querySelectorAll('[data-meet="export"] [data-act]')].map((b) => b.textContent.trim()), google: document.querySelector('[data-google-later-modal]')?.textContent.trim(), files: window.__ics.length }))
    check(`${t}: on a meeting of a series it asks first: "רק הפגישה הזו" or "כל הסדרה", with the small line about Google`, eq(ask.btns, ['רק הפגישה הזו', 'כל הסדרה']) && ask.google === 'חיבור ליומן גוגל יגיע בהמשך.' && ask.files === 0, ask)
    await click('[data-act="ics-series"]', 500)
    files = await page.evaluate(() => ({ ics: window.__ics, names: window.__names }))
    const f5 = icsProblems(files.ics[0]?.text ?? '', 5)
    check(`${t}: "כל הסדרה" hands over one correct .ics with five VEVENTs, one for each time`, f5.bad.length === 0 && eq(files.names, ['meetings-weekly-2026-12-07.ics']) && MOVED.every((x) => f5.lines.includes(`DTSTART:${x.replace(/-/g, '')}T090000`)) && f5.lines.filter((l) => l === 'SUMMARY:פגישה עם לקוח').length === 5, f5.bad.length ? f5.bad : files.names)
    await click('[data-day-list] [data-act="meet-ics"]', 500)
    await click('[data-act="ics-one"]', 500)
    files = await page.evaluate(() => ({ ics: window.__ics, names: window.__names }))
    check(`${t}: "רק הפגישה הזו" hands over a file with that one time alone`, icsProblems(files.ics[1]?.text ?? '', 1).bad.length === 0 && files.names[1] === 'meeting-2026-12-21.ics' && files.ics[1].text.includes('DTSTART:20261221T090000'), files.names)
    const net = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /google|gstatic/.test(n) && !/fonts\./.test(n)))
    check(`${t}: nothing was sent to Google: the file is made in the browser`, net.length === 0, net)

    // ============================================================ 6. removing, only after a "yes"
    await click('[data-day-list] [data-act="meet-delete"]', 600)
    const conf = await page.evaluate(() => ({ title: document.querySelector('.modal h2, .modal h3, .modal [class*="title"]')?.textContent.trim(), words: document.querySelector('[data-confirm-text]')?.textContent.replace(/\s+/g, ' ').trim(), btns: [...document.querySelectorAll('[data-meet="confirm"] [data-act]')].map((b) => b.textContent.trim()) }))
    check(`${t}: removing a meeting asks first, names it, and for a series offers "רק הפעם הזו", "כל הסדרה" and "ביטול"`, /פגישה עם לקוח, יום שני 21\.12\.2026, 09:00 - 10:00\. הפגישה היא חלק מסדרה של 5 פגישות/.test(conf.words ?? '') && eq(conf.btns, ['רק הפעם הזו', 'כל הסדרה', 'ביטול']) && (await meetings()).length === 6, conf)
    await click('[data-act="delete-no"]', 500)
    check(`${t}: "ביטול" removes nothing`, (await meetings()).length === 6 && !(await has('[data-meet="confirm"]')) && (await items()).length === 1)
    await click('[data-day-list] [data-act="meet-delete"]', 600)
    await click('[data-act="delete-one"]', 600)
    kept = await meetings()
    check(`${t}: "רק הפעם הזו" removes that time alone: four of the series stay, and the other meeting`, kept.length === 5 && eq(kept.filter((m) => m.seriesId).map((m) => m.date), MOVED.filter((x) => x !== '2026-12-21')) && (await text('[data-meet-status]')) === 'הפגישה נמחקה' && (await items()).length === 0, kept.map((m) => m.date))
    await go('/app/zone/calendar?day=2026-12-28')
    await click('[data-day-list] [data-act="meet-delete"]', 600)
    check(`${t}: the question now counts four meetings in the series`, /סדרה של 4 פגישות/.test((await text('[data-confirm-text]')) ?? ''), await text('[data-confirm-text]'))
    await click('[data-act="delete-series"]', 600)
    kept = await meetings()
    check(`${t}: "כל הסדרה" removes every time of it, and nothing else`, kept.length === 1 && kept[0].date === '2026-12-04' && kept[0].type === 'showing' && (await text('[data-meet-status]')) === 'כל הסדרה נמחקה', kept.map((m) => m.date))
    await go('/app/zone/calendar?day=2026-12-04')
    await click('[data-day-list] [data-act="meet-delete"]', 600)
    check(`${t}: a meeting that happens once is asked about with "כן, למחוק" and "ביטול" only`, eq(await page.evaluate(() => [...document.querySelectorAll('[data-meet="confirm"] [data-act]')].map((b) => b.textContent.trim())), ['כן, למחוק', 'ביטול']))
    await click('[data-act="delete-no"]', 500)

    // ============================================================ 7. "רישום כפעילות", after the meeting passed
    await setNow(at(2026, 12, 4, 12))
    await go('/app/zone/calendar')
    list = await items()
    check(`${t}: on Friday at noon the showing of 10:00 has passed, and it gets the small button "רישום כפעילות"`, list.length === 1 && list[0].past === 'yes' && list[0].acts.includes('meet-log') && (await text('[data-act="meet-log"]')) === 'רישום כפעילות' && (await page.evaluate(() => document.querySelector('[data-act="meet-log"]').getBoundingClientRect().height)) >= 44, list[0])
    check(`${t}: and with no meeting ahead, "הפגישה הבאה" is the empty state again`, (await page.evaluate(() => document.querySelector('[data-next]').dataset.next)) === 'none')
    const lc = await contrastOf(page, '[data-act="meet-log"]')
    check(`${t}: "רישום כפעילות" reads clearly (${lc})`, lc >= 4.5, lc)
    await click('[data-act="meet-log"]', 500)
    let acts = await entries()
    kept = await meetings()
    check(`${t}: it is written into "הפעילות שלי" by its kind: one showing, on the day of the meeting, with no note copied`, acts.length === 1 && eq([acts[0].type, acts[0].date, acts[0].note, acts[0].agentId, acts[0].demo], ['showing', '2026-12-04', '', ME, true]) && kept[0].loggedActivityId === acts[0].id, acts)
    list = await items()
    check(`${t}: the button gives way to "נרשמה כפעילות": it cannot be written twice`, list[0].logged && !list[0].acts.includes('meet-log') && (await text('[data-meet-logged]')) === 'נרשמה כפעילות' && (await text('[data-meet-status]')) === 'נרשם ב"הפעילות שלי"', list[0])
    const dc = await contrastOf(page, '[data-meet-logged]')
    check(`${t}: "נרשמה כפעילות" reads clearly (${dc})`, dc >= 4.5, dc)
    await go('/app/zone/calendar')
    list = await items()
    check(`${t}: after a refresh it is still marked, there is still no button, and there is still one record`, list[0].logged && !list[0].acts.includes('meet-log') && (await entries()).length === 1)
    await go('/app/zone/activity')
    check(`${t}: "הפעילות שלי" shows it: one showing`, (await count('[data-entry]')) === 1 && (await page.evaluate(() => document.querySelector('[data-entry]')?.dataset.entryType)) === 'showing')
    await click('[data-act="entry-delete"]', 500)
    await click('[data-act="delete-yes"]', 500)
    await go('/app/zone/calendar')
    list = await items()
    check(`${t}: when that record is removed from "הפעילות שלי", the meeting can be written again, and once only`, (await entries()).length === 0 && list[0].acts.includes('meet-log') && !list[0].logged)
    await click('[data-act="meet-log"]', 500)
    check(`${t}: written again: one record, not two`, (await entries()).length === 1 && (await items())[0].logged)

    // ============================================================ 8. "יומן צוות", the manager
    await setNow(THURSDAY)
    await seedZone({ calendar: { meetings: [mt('k1', 'client', '2026-12-02', '10:00', '11:00', 'תל אביב, הצפון הישן', SECRET), mt('k2', 'showing', '2026-12-04', '10:00', '10:45', 'רמת גן, מרום נווה', SECRET + ' 2'), mt('k3', 'client', '2026-12-10', '10:00', '11:00', 'גבעתיים', SECRET)] } }, 'manager')
    await go('/app/zone/team-calendar')
    check(`${t}: "צפייה כמנהל" has the screen "יומן צוות", a screen and not a "בקרוב" page`, (await text('[data-team-calendar] h1')) === 'יומן צוות' && !(await has('[data-soon]')) && (await path()) === '/app/zone/team-calendar')
    const team = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-cal-agent]')].map((c) => ({
          id: c.dataset.calAgent,
          n: Number(c.dataset.count),
          name: c.querySelector('.cl-agent-who strong')?.textContent.trim(),
          demo: !!c.querySelector('[data-demo-agent]'),
          rows: [...c.querySelectorAll('[data-meeting]')].map((li) => [li.querySelector('[data-meet-type]')?.textContent.trim(), li.querySelector('[data-meet-time]')?.textContent.replace(/\s+/g, ' ').trim(), li.querySelector('[data-meet-place]')?.textContent.replace(/\s+/g, ' ').trim() ?? null]),
          tags: [...c.querySelectorAll('[data-meeting]')].map((li) => [...li.querySelectorAll('[data-tag]')].map((x) => x.dataset.tag)),
          del: c.querySelectorAll('[data-act="meet-delete"]').length,
          office: c.querySelector('[data-act="office-new"]')?.textContent.trim(),
        })),
      )
    let tm = await team()
    check(`${t}: the week of the whole team, grouped by agent: the one who is signed in and the four example agents`, eq(tm.map((a) => a.id), [ME, ...AGENTS.map((a) => a.id)]) && eq(tm.map((a) => a.n), [2, 3, 2, 1, 1]) && tm[0].name === 'מאיה לנדאו', tm.map((a) => [a.id, a.n]))
    check(`${t}: for each meeting the manager sees the kind, the day, the hours and the place`, eq(tm[0].rows, [['פגישה עם לקוח', 'יום רביעי 2.12, 10:00 - 11:00', 'תל אביב, הצפון הישן'], ['הצגת נכס', 'יום שישי 4.12, 10:00 - 10:45', 'רמת גן, מרום נווה']]) && eq(tm[1].rows[0], ['פגישה עם לקוח', 'יום ראשון 29.11, 10:00 - 11:00', 'נתניה, עיר ימים']), tm[0].rows)
    const page8 = await page.evaluate(() => ({ text: document.querySelector('[data-zone]').innerText, html: document.querySelector('[data-team-calendar]').innerHTML, notes: document.querySelectorAll('[data-meet-note]').length }))
    check(`${t}: the manager is never shown the agent's note: not on the screen, and not anywhere in the page behind it`, !page8.text.includes(SECRET) && !page8.html.includes(SECRET) && page8.notes === 0 && /ההערות של הסוכנים לא מוצגות כאן/.test(page8.text))
    check(`${t}: the example agents and their example meetings are marked as demo`, tm.every((a) => a.demo) && tm.slice(1).every((a) => a.tags.every((x) => x.includes('demo'))), tm.map((a) => a.tags))
    check(`${t}: the week is counted at the top: "9 פגישות בשבוע הזה."`, (await text('[data-team-cal-sum]')) === '9 פגישות בשבוע הזה.' && (await text('[data-week-label]')) === 'מיום ראשון 29.11 עד שבת 5.12.2026', await text('[data-team-cal-sum]'))
    check(`${t}: a manager cannot change or remove an agent's own meeting from here, and every agent has "קביעת פגישה עם המשרד"`, tm.every((a) => a.del === 0 && a.office === 'קביעת פגישה עם המשרד') && (await count('[data-team-calendar] [data-act="meet-edit"]')) === 0 && (await count('[data-team-calendar] [data-act="meet-ics"]')) === 0)
    check(`${t}: the days and the hours stay left to right, and the screen does not scroll sideways`, !!(await numsLtr('[data-team-calendar]')) && (await sideways()) <= 0)
    if (!phone) {
      const cols = await page.evaluate(() => new Set([...document.querySelectorAll('[data-cal-agent]')].map((c) => Math.round(c.getBoundingClientRect().left))).size)
      check(`${t}: on a computer the agents stand side by side`, cols >= 2, cols)
    } else {
      const widths = await page.evaluate(() => [...document.querySelectorAll('[data-cal-agent]')].map((c) => Math.round(c.getBoundingClientRect().width)))
      check(`${t}: on a phone each agent takes the width of the screen, one under the other`, widths.every((w) => w >= 340 && w <= 390), widths)
    }
    const tb = await page.evaluate(() => [...document.querySelectorAll('[data-team-calendar] button')].map((b) => Math.round(Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height))))
    check(`${t}: every button of "יומן צוות" is at least 44px for a finger`, tb.length >= 7 && tb.every((s) => s >= 44), tb)
    for (const [name, sel] of [
      ['the title', '[data-team-calendar] h1'],
      ['the line under it', '[data-team-calendar] .cl-head p'],
      ['the count of the week', '[data-team-cal-sum]'],
      ['an agent\'s name', '.cl-agent-who strong'],
      ['an agent\'s city', '.cl-agent-who small'],
      ['the demo mark', '[data-demo-agent]'],
      ['a kind of meeting', '[data-team-calendar] [data-meet-type]'],
      ['its day and hours', '[data-team-calendar] [data-meet-time]'],
      ['its place', '[data-team-calendar] [data-meet-place]'],
      ['"חוזרת כל שבוע"', '[data-team-calendar] [data-tag="series"]'],
      ['"קביעת פגישה עם המשרד"', '[data-act="office-new"]'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly (${c})`, c !== null && c >= 4.5, c)
    }
    await shot('4-team-calendar')

    await click(`[data-cal-agent="${ME}"] [data-act="office-new"]`, 600)
    const mf = await page.evaluate(() => ({ fixed: document.querySelector('[data-meet-fixed]')?.textContent.trim(), picks: document.querySelectorAll('[data-meet-pick]').length, note: !!document.querySelector('[data-f="note"]'), date: document.querySelector('[data-f="date"]').value, title: document.querySelector('.modal')?.textContent.includes('עם מאיה לנדאו') }))
    check(`${t}: a manager sets "פגישה עם המשרד" for an agent: the kind is fixed, the agent is named, and there is no note to write`, mf.fixed === 'פגישה עם המשרד' && mf.picks === 0 && !mf.note && mf.date === '2026-12-03' && mf.title, mf)
    await fill('start', '09:00')
    await fill('end', '09:30')
    await fill('place', 'המשרד 03-1234567')
    await click('[data-act="meet-save"]')
    check(`${t}: a phone number is refused for a manager too`, /מספר טלפון/.test((await err('place')) ?? '') && (await meetings()).length === 3)
    await fill('place', 'המשרד')
    await click('[data-act="meet-save"]', 650)
    kept = await meetings()
    const off = kept.find((m) => m.byManager)
    check(`${t}: it is kept in that agent's calendar as a meeting the office set, with no note`, kept.length === 4 && off && eq([off.agentId, off.type, off.date, off.start, off.end, off.place, off.note, off.demo], [ME, 'office', '2026-12-03', '09:00', '09:30', 'המשרד', '', true]) && /הפגישה נקבעה\. אפשר לראות ביומן של מאיה לנדאו\./.test((await text('[data-meet-status]')) ?? ''), off)
    await click('[data-cal-agent="demo-a2"] [data-act="office-new"]', 600)
    await fill('start', '14:00')
    await fill('end', '14:30')
    await click('[data-act="meet-save"]', 650)
    tm = await team()
    check(`${t}: and one set for an example agent shows under that agent, and under no other`, eq(tm.map((a) => a.n), [3, 3, 3, 1, 1]) && tm[2].rows.some((r) => r[0] === 'פגישה עם המשרד' && r[1] === 'יום חמישי 3.12, 14:00 - 14:30') && (await meetings()).filter((m) => m.agentId === 'demo-a2').length === 1, tm.map((a) => a.n))
    check(`${t}: the office can remove only what the office itself set`, eq(tm.map((a) => a.del), [1, 0, 1, 0, 0]), tm.map((a) => a.del))
    await click('[data-cal-agent="demo-a2"] [data-act="meet-delete"]', 600)
    check(`${t}: and that too asks first`, /פגישה עם המשרד, יום חמישי 3\.12\.2026, 14:00 - 14:30/.test((await text('[data-confirm-text]')) ?? '') && (await meetings()).length === 5)
    await click('[data-act="delete-one"]', 600)
    check(`${t}: after "כן, למחוק" it is gone, and the rest stays`, (await meetings()).length === 4 && eq((await team()).map((a) => a.n), [3, 3, 2, 1, 1]))
    await click('[data-act="week-next"]')
    tm = await team()
    check(`${t}: "השבוע הבא" of the team: the agent's own meeting of 10.12, and the example week of the example agents`, eq(tm.map((a) => a.n), [1, 3, 2, 1, 1]) && eq(tm[0].rows, [['פגישה עם לקוח', 'יום חמישי 10.12, 10:00 - 11:00', 'גבעתיים']]) && tm[1].rows[0][1] === 'יום ראשון 6.12, 10:00 - 11:00' && (await path()) === '/app/zone/team-calendar?day=2026-12-10', tm.map((a) => a.n))
    check(`${t}: still no note of the agent anywhere`, !(await page.evaluate((s) => document.body.innerHTML.includes(s), SECRET)))

    // the same data, as the agent sees it
    await go('/app/zone')
    await click('[data-role="agent"]', 700)
    await go('/app/zone/calendar')
    list = await items()
    check(`${t}: the meeting the office set shows in the agent's own calendar, marked "נקבעה על ידי המשרד"`, list.length === 1 && list[0].type === 'office' && list[0].office === 'yes' && list[0].time === '09:00 - 09:30' && list[0].tags.includes('office') && (await text('[data-tag="office"]')) === 'נקבעה על ידי המשרד', list[0])
    check(`${t}: the agent can take it to their own calendar, but it is the office's to change; and an office meeting that passed is not "activity"`, eq(list[0].acts, ['meet-ics']) && list[0].past === 'yes')
    check(`${t}: the agent sees their own notes, and never a meeting of another agent`, (await meetings()).every((m) => m.agentId === ME) && eq((await strip()).map((x) => x.n), [0, 0, 0, 1, 1, 1, 0]))
    await go('/app/zone/calendar?day=2026-12-02')
    check(`${t}: (the note is there for the agent: it was only hidden from the manager)`, (await items())[0]?.note === SECRET)
    await go('/app/zone/team-calendar')
    check(`${t}: an agent who types the address of "יומן צוות" is sent home: it is the managers' screen`, (await path()) === '/app/zone' && !(await has('[data-team-calendar]')), await path())

    // ============================================================ 9. what a browser already holds, from version 4
    const oldPlan = { demo: true, step: 3, done: true, inputs: { annualIncome: 600000, avgCommission: 30000, meetingsPerDeal: 5, showingsPerMeeting: 3, recruitsPerYear: 0, workWeeks: 46 }, example: { meetingsPerDeal: false, showingsPerMeeting: false }, updatedAt: 1 }
    const oldEntries = [{ id: 'e1', type: 'meeting', date: '2026-12-01', note: 'הערה ישנה', agentId: ME, demo: true, createdAt: 1 }, { id: 'e2', type: 'deal', date: '2026-12-02', note: '', agentId: ME, demo: true, createdAt: 2 }]
    const oldMsgs = [{ id: 'g1', toAgentId: ME, text: 'כל הכבוד על השבוע', date: '2026-12-02', createdAt: 5, readAt: null, demo: true }]
    await seedZone({ plan: oldPlan, activity: { entries: oldEntries }, team: { plans: {}, messages: oldMsgs }, dashboard: { kept: 7 } }, 'agent', 4)
    await go('/app/zone/calendar')
    check(`${t}: data of version 4 opens the calendar, empty and ready`, (await text('[data-calendar-screen] h1')) === 'יומן ופגישות' && (await page.evaluate(() => document.querySelector('[data-next]').dataset.next)) === 'none')
    await click('[data-act="meet-new"]', 600)
    await click('[data-meet-pick="other"]', 200)
    await click('[data-act="meet-save"]', 650)
    let env = await stored()
    check(`${t}: it is carried to the version of today with the plan, the records, the team's messages and whatever else was kept, untouched`, env?.version === SCHEMA_NOW && eq(env.data.modules.plan.inputs, oldPlan.inputs) && env.data.modules.plan.done === true && eq(env.data.modules.activity.entries, oldEntries) && eq(env.data.modules.team.messages, oldMsgs) && env.data.modules.dashboard?.kept === 7 && env.demo === true && env.data.modules.calendar.meetings.length === 1, env?.version)
    await go('/app/zone')
    check(`${t}: and the home still shows the message of the office and the week, as before`, (await has('[data-office-notes]')) && (await has('.ac-week')) && (await page.evaluate(() => document.querySelector('[data-next-row]').dataset.nextRow)) === 'none')
    await seedZone({ plan: oldPlan, calendar: 'not a calendar' }, 'agent', 4)
    await go('/app/zone/calendar')
    check(`${t}: a calendar slot that is not a calendar does not break the screen`, (await text('[data-calendar-screen] h1')) === 'יומן ופגישות' && (await count('[data-week-strip] [data-day]')) === 7)
    await seedZone({ calendar: { meetings: [mt('q1', 'client', '2026-12-03', '15:00', '16:00', 'כרמל', 'טלפון 052-1234567'), mt('q2', 'client', '2026-12-03', '18:00', '17:00'), mt('q3', 'client', '2026-12-03', '17:00', '18:00', '', '', { agentId: 'demo-a1' })] } }, 'agent', 4)
    await go('/app/zone/calendar')
    list = await items()
    check(`${t}: a phone number that was somehow kept in a note is never shown, a broken meeting is dropped, another agent's is not mine`, list.length === 1 && list[0].id === 'q1' && list[0].note === null && list[0].place === 'כרמל' && !(await page.evaluate(() => document.body.innerText.includes('052'))), list)

    check(`${t}: no dashes in the words of the calendar`, !/[–—]/.test(await page.evaluate(() => document.querySelector('[data-zone]').innerText)))
    check(`${t}: no errors in the page`, errors.length === 0, errors.slice(0, 3))
    await page.close()
  }
}

// ============================================================ the code itself
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const [math, screen, teamCal, css, store, schema, screens] = ['src/zone/calendar/calendarMath.ts', 'src/zone/calendar/Calendar.tsx', 'src/zone/calendar/TeamCalendar.tsx', 'src/styles/zone-calendar.css', 'src/zone/data/store.ts', 'src/zone/data/schema.ts', 'src/zone/ZoneScreens.tsx'].map(read)
check('code: the data has a version (5 since this prompt, raised by later ones), with a step that carries version 4 forward and touches only the calendar\'s slot', /export const SCHEMA_VERSION = \d+\b/.test(schema) && /\n  4: \(old\) => \{\n    const modules = \{ \.\.\.\(old\?\.modules \?\? \{\}\) \}\n    modules\.calendar = normalizeCalendar\(modules\.calendar\)\n    return \{ \.\.\.old, modules \}/.test(schema))
check('code: the calendar is kept through the zone\'s one data layer: no screen touches the storage by itself', [math, screen, teamCal].every((s) => !/localStorage|sessionStorage|indexedDB/.test(s)) && /zoneActions\.addMeetings/.test(screen) && /zoneActions\.updateMeeting/.test(screen) && /zoneActions\.removeMeeting/.test(screen) && /zoneActions\.logMeetingAsActivity/.test(screen))
check('code: nothing is sent anywhere and nothing talks to Google: no request, no address of Google', [math, screen, teamCal].every((s) => !/fetch\(|XMLHttpRequest|sendBeacon|googleapis|google\.com|gapi/.test(s)))
check('code: nothing is taken from the CRM: the calendar imports no client and no CRM file', [math, screen, teamCal].every((s) => !/from '[^']*(crm|client|lead)[^']*'/i.test(s)) && !/^import /m.test(math))
check('code: the store says that the permissions are in the interface only and a real server must enforce them', /addMeetings[\s\S]{0,200}/.test(store) && /IMPORTANT, for the real server[^]*?byManager[^]*?A real\s+\*?\s*server must enforce/.test(store) && /IMPORTANT, for the real server/.test(teamCal))
check('code: the manager\'s list is made without the notes', /const forManager = \(m: Meeting\): Meeting => \(\{ \.\.\.m, note: '' \}\)/.test(teamCal) && /\.map\(forManager\)/.test(teamCal))
check('code: both screens are wired, and the home has the line', /screen\.id === 'calendar'\) return <CalendarScreen \/>/.test(screens) && /screen\.id === 'team-calendar'\) return <TeamCalendarScreen \/>/.test(screens) && /<NextRow \/>/.test(screens))
check('code: no dashes in the words of the calendar files', [screen, teamCal, math].every((s) => !/[–—]/.test(s)))
check('code: the motion is switched off for whoever asks for less of it', /prefers-reduced-motion: reduce/.test(css))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await browser.close().catch(() => {})
process.exit(failed ? 1 : 0)
