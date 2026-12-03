/**
 * "יומן ופגישות" (prompt 21, Itzik 3.12.2026): the agent's own calendar, and the managers' "יומן צוות".
 *
 * One record = one meeting on one day, from an hour to an hour. A meeting that comes back every week is kept as a
 * row for each time it happens, and the rows share a `seriesId`: that is what lets one time be changed alone, or
 * the whole series together.
 * A meeting never holds a client's name or phone: the place is a place or a neighbourhood only, the note is short,
 * a phone number in either is refused, and nothing is copied from the CRM.
 * This is the demo's own calendar. Nothing here talks to Google: that waits for the server.
 *
 * Dates are a day key, "2026-12-03", and hours are "09:30", both in the clock of whoever is looking. The week
 * starts on Sunday. This file imports nothing, so the checks run it as it is.
 */

export const MEETING_TYPES = ['client', 'showing', 'office', 'other'] as const
export type MeetingType = (typeof MEETING_TYPES)[number]

/** Which record of "הפעילות שלי" a meeting that passed can be written as. An office meeting and "אחר" are not activity. */
export const ACTIVITY_OF: Record<MeetingType, 'meeting' | 'showing' | null> = { client: 'meeting', showing: 'showing', office: null, other: null }

export type Meeting = {
  id: string
  /** whose calendar it is in */
  agentId: string
  type: MeetingType
  /** "YYYY-MM-DD" */
  date: string
  /** "HH:MM" */
  start: string
  end: string
  /** a place or a neighbourhood. Never an address with a client's name, never a phone. */
  place: string
  /** the agent's own short note. A manager is never shown it. */
  note: string
  /** the same for every time of one weekly series, or null for a meeting that happens once */
  seriesId: string | null
  /** true when a manager set it for the agent ("פגישה עם המשרד") */
  byManager: boolean
  /** the record of "הפעילות שלי" this meeting was written as, or null. This is what stops a second record. */
  loggedActivityId: string | null
  /** true for a meeting of the demo */
  demo: boolean
  createdAt: number
}

export type CalendarData = { meetings: Meeting[] }
export const emptyCalendar = (): CalendarData => ({ meetings: [] })

export const PLACE_MAX = 60
export const NOTE_MAX = 80
/** a weekly series has at least two times, and at most a year of them */
export const REPEAT_MIN = 2
export const REPEAT_MAX = 52

// ------------------------------------------------------------------ days and weeks

const pad = (n: number) => String(n).padStart(2, '0')

/** A day key as a moment at noon UTC, so adding days never trips on a clock change. Null when it is not a real day. */
function toUtc(key: unknown): Date | null {
  if (typeof key !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d, 12))
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date : null
}
const fromUtc = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`

export const isDayKey = (key: unknown): key is string => toUtc(key) !== null

export function addDays(key: string, days: number): string {
  const d = toUtc(key)
  if (!d) return key
  d.setUTCDate(d.getUTCDate() + days)
  return fromUtc(d)
}
/** How many days from `a` to `b` (negative when `b` is before `a`). */
export function diffDays(a: string, b: string): number {
  const [x, y] = [toUtc(a), toUtc(b)]
  return x && y ? Math.round((y.getTime() - x.getTime()) / 86_400_000) : 0
}
/** 0 for Sunday ... 6 for Saturday. */
export const weekdayOf = (key: string) => toUtc(key)?.getUTCDay() ?? 0
/** The Sunday that opens the week of the given day. */
export const weekStart = (key: string) => addDays(key, -weekdayOf(key))
/** The seven days of the week of the given day, Sunday first. */
export const weekDays = (key: string) => {
  const from = weekStart(key)
  return Array.from({ length: 7 }, (_, i) => addDays(from, i))
}

const DAY_NAMES = ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'שבת']
const DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳']
export const dayName = (key: string) => DAY_NAMES[weekdayOf(key)]
export const dayLetter = (key: string) => DAY_LETTERS[weekdayOf(key)]

/** A day as it is written on the screen: 3.12.2026 */
export function formatDay(key: string, withYear = true): string {
  const d = toUtc(key)
  if (!d) return ''
  return `${d.getUTCDate()}.${d.getUTCMonth() + 1}${withYear ? '.' + d.getUTCFullYear() : ''}`
}
export const dayOfMonth = (key: string) => toUtc(key)?.getUTCDate() ?? 0

// ------------------------------------------------------------------ hours

export const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
export const minutesOf = (t: string) => (isTime(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : 0)

export type Now = { day: string; minutes: number }
/** The day and the minute of a moment, by the clock of whoever is looking. */
export const nowOf = (d: Date = new Date()): Now => ({ day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, minutes: d.getHours() * 60 + d.getMinutes() })

/** A meeting that already ended. */
export const isPast = (m: Meeting, now: Now) => m.date < now.day || (m.date === now.day && minutesOf(m.end) <= now.minutes)
/** A meeting that is going on at this moment. */
export const isNow = (m: Meeting, now: Now) => m.date === now.day && minutesOf(m.start) <= now.minutes && minutesOf(m.end) > now.minutes

/** By day, then by hour, then the one that was written first. */
export const compareMeetings = (a: Meeting, b: Meeting) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.start !== b.start ? (a.start < b.start ? -1 : 1) : a.createdAt - b.createdAt)
export const sortMeetings = (list: Meeting[]) => [...list].sort(compareMeetings)

export const meetingsOf = (meetings: Meeting[], agentId: string) => meetings.filter((m) => m.agentId === agentId)
export const meetingsOn = (meetings: Meeting[], agentId: string, day: string) => sortMeetings(meetings.filter((m) => m.agentId === agentId && m.date === day))

/** "הפגישה הבאה": the first meeting of the agent that did not end yet, or null when there is none. */
export function nextMeeting(meetings: Meeting[], agentId: string, now: Now): Meeting | null {
  return sortMeetings(meetingsOf(meetings, agentId)).find((m) => !isPast(m, now)) ?? null
}

export type When = {
  /** 'now' while it is going on, else how far the day is */
  kind: 'now' | 'today' | 'tomorrow' | 'week' | 'later'
  /** "עכשיו", "היום", "מחר", or the day's name */
  word: string
  /** the date, written only when the day is a week away or more: "15.12" */
  date: string | null
  /** the hour to show: the start, or the end while it is going on */
  time: string
  days: number
}
/** What is left until a meeting, in the words of the screen: "מחר ב-10:00". */
export function whenOf(m: Meeting, now: Now): When {
  const days = diffDays(now.day, m.date)
  if (isNow(m, now)) return { kind: 'now', word: 'עכשיו', date: null, time: m.end, days: 0 }
  if (days === 0) return { kind: 'today', word: 'היום', date: null, time: m.start, days }
  if (days === 1) return { kind: 'tomorrow', word: 'מחר', date: null, time: m.start, days }
  if (days > 1 && days < 7) return { kind: 'week', word: dayName(m.date), date: null, time: m.start, days }
  return { kind: 'later', word: dayName(m.date), date: formatDay(m.date, m.date.slice(0, 4) !== now.day.slice(0, 4)), time: m.start, days }
}

// ------------------------------------------------------------------ the form

/** The same rule as the activity note: nine figures or more in a row read as a phone number. */
export const hasPhone = (text: string) => /(?:\d[\s\-.()+/]*){9,}/.test(text)
export const cleanText = (text: unknown, max: number) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, max) : '')

export type MeetingDraft = { type: MeetingType | null; date: string; start: string; end: string; place: string; note: string }
export type DraftErrors = Partial<Record<'type' | 'date' | 'time' | 'place' | 'note', string>>

/** Why a meeting cannot be kept, field by field, in plain words. An empty object means it can. */
export function draftErrors(d: MeetingDraft): DraftErrors {
  const out: DraftErrors = {}
  if (!(MEETING_TYPES as readonly string[]).includes(d.type as string)) out.type = 'צריך לבחור סוג פגישה'
  if (!isDayKey(d.date)) out.date = 'צריך לבחור תאריך'
  if (!isTime(d.start) || !isTime(d.end)) out.time = 'צריך לבחור שעת התחלה ושעת סיום'
  else if (minutesOf(d.end) <= minutesOf(d.start)) out.time = 'שעת הסיום צריכה להיות אחרי שעת ההתחלה'
  if (hasPhone(d.place)) out.place = 'נראה שיש כאן מספר טלפון. כותבים מקום או שכונה בלבד.'
  else if (d.place.trim().length > PLACE_MAX) out.place = `המקום ארוך מדי. עד ${PLACE_MAX} תווים.`
  if (hasPhone(d.note)) out.note = 'נראה שיש כאן מספר טלפון. ההערה נשמרת בלי טלפונים של לקוחות.'
  else if (d.note.trim().length > NOTE_MAX) out.note = `ההערה ארוכה מדי. עד ${NOTE_MAX} תווים.`
  return out
}
export const draftOk = (d: MeetingDraft): d is MeetingDraft & { type: MeetingType } => Object.keys(draftErrors(d)).length === 0

// ------------------------------------------------------------------ a weekly series

export type Repeat = { on: boolean; ends: 'date' | 'count'; until: string; count: number }
export const noRepeat = (date: string): Repeat => ({ on: false, ends: 'count', until: addDays(date, 21), count: 4 })

/** Why a series cannot be made, in plain words, or null when it can (or when the meeting happens once). */
export function repeatError(date: string, r: Repeat): string | null {
  if (!r.on) return null
  if (r.ends === 'count') {
    if (!Number.isInteger(r.count) || r.count < REPEAT_MIN) return `סדרה היא לפחות ${REPEAT_MIN} פגישות`
    if (r.count > REPEAT_MAX) return `אפשר לקבוע עד ${REPEAT_MAX} פגישות בסדרה`
    return null
  }
  if (!isDayKey(r.until)) return 'צריך לבחור תאריך סיום'
  if (!isDayKey(date)) return null
  if (diffDays(date, r.until) < 7) return 'תאריך הסיום צריך להיות שבוע לפחות אחרי הפגישה הראשונה'
  if (diffDays(date, r.until) > (REPEAT_MAX - 1) * 7 + 6) return `אפשר לקבוע עד ${REPEAT_MAX} פגישות בסדרה, כלומר עד שנה קדימה`
  return null
}

/**
 * The days of a meeting: one day when it happens once, or the same weekday week after week. A series that ends on
 * a date holds every week up to that day (that day included); it never runs past REPEAT_MAX times.
 */
export function occurrenceDays(date: string, r: Repeat): string[] {
  if (!isDayKey(date)) return []
  if (!r.on) return [date]
  const out: string[] = []
  if (r.ends === 'count') {
    const n = Math.min(REPEAT_MAX, Math.max(1, Math.trunc(Number(r.count) || 1)))
    for (let i = 0; i < n; i += 1) out.push(addDays(date, i * 7))
    return out
  }
  if (!isDayKey(r.until)) return [date]
  for (let i = 0; i < REPEAT_MAX; i += 1) {
    const day = addDays(date, i * 7)
    if (day > r.until) break
    out.push(day)
  }
  return out.length ? out : [date]
}

/** Every time of the series a meeting belongs to, in order. A meeting that happens once is its own list. */
export const seriesOf = (meetings: Meeting[], m: Meeting) => (m.seriesId ? sortMeetings(meetings.filter((x) => x.seriesId === m.seriesId)) : [m])

export type MeetingPatch = Partial<Pick<Meeting, 'type' | 'date' | 'start' | 'end' | 'place' | 'note'>>
export type Scope = 'one' | 'series'

/**
 * A change to a meeting. 'one' changes that time alone and leaves the rest of its series as it was. 'series'
 * changes every time of the series: the kind, the hours, the place and the note are copied to all of them, and a
 * move of the day moves each time by the same number of days, so the series stays weekly.
 */
export function applyEdit(meetings: Meeting[], id: string, patch: MeetingPatch, scope: Scope): Meeting[] {
  const target = meetings.find((m) => m.id === id)
  if (!target) return meetings
  const { date, ...rest } = patch
  if (scope === 'one' || !target.seriesId) return meetings.map((m) => (m.id === id ? { ...m, ...rest, ...(date ? { date } : {}) } : m))
  const shift = date ? diffDays(target.date, date) : 0
  return meetings.map((m) => (m.seriesId === target.seriesId ? { ...m, ...rest, date: addDays(m.date, shift) } : m))
}

/** A meeting is removed: that time alone, or every time of its series. Nothing else is touched. */
export function removeFrom(meetings: Meeting[], id: string, scope: Scope): Meeting[] {
  const target = meetings.find((m) => m.id === id)
  if (!target) return meetings
  if (scope === 'one' || !target.seriesId) return meetings.filter((m) => m.id !== id)
  return meetings.filter((m) => m.seriesId !== target.seriesId)
}

// ------------------------------------------------------------------ what is kept

const isType = (v: unknown): v is MeetingType => (MEETING_TYPES as readonly string[]).includes(v as string)

/** Whatever was read from storage, as meetings the screens can trust. A meeting that cannot be used is dropped. */
export function normalizeCalendar(raw: unknown): CalendarData {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as any).meetings) ? ((raw as any).meetings as unknown[]) : []
  const seen = new Set<string>()
  const meetings: Meeting[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const r = item as Record<string, any>
    if (typeof r.id !== 'string' || !r.id || seen.has(r.id) || typeof r.agentId !== 'string' || !r.agentId) continue
    if (!isType(r.type) || !isDayKey(r.date) || !isTime(r.start) || !isTime(r.end) || minutesOf(r.end) <= minutesOf(r.start)) continue
    seen.add(r.id)
    const place = cleanText(r.place, PLACE_MAX)
    const note = cleanText(r.note, NOTE_MAX)
    meetings.push({
      id: r.id,
      agentId: r.agentId,
      type: r.type,
      date: r.date,
      start: r.start,
      end: r.end,
      place: hasPhone(place) ? '' : place,
      note: hasPhone(note) ? '' : note,
      seriesId: typeof r.seriesId === 'string' && r.seriesId ? r.seriesId : null,
      byManager: r.byManager === true,
      loggedActivityId: typeof r.loggedActivityId === 'string' && r.loggedActivityId ? r.loggedActivityId : null,
      demo: r.demo !== false,
      createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : 0,
    })
  }
  return { meetings }
}

let counter = 0
export const newMeetingId = (prefix = 'mt') => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`

// ------------------------------------------------------------------ the example agents of the demo

type DemoSlot = { weekday: number; start: string; end: string; type: MeetingType; place: string }
/**
 * The invented agents of the demo have no calendar of their own. Their week is made on the spot from a fixed
 * pattern, so "יומן צוות" shows the same example on whatever week it is opened. All of it is `demo: true`.
 */
export const DEMO_WEEK: Record<string, DemoSlot[]> = {
  'demo-a1': [
    { weekday: 0, start: '10:00', end: '11:00', type: 'client', place: 'נתניה, עיר ימים' },
    { weekday: 2, start: '16:00', end: '16:45', type: 'showing', place: 'נתניה, רמת פולג' },
    { weekday: 4, start: '09:00', end: '09:30', type: 'office', place: 'המשרד' },
  ],
  'demo-a2': [
    { weekday: 1, start: '11:00', end: '12:00', type: 'client', place: 'חיפה, כרמל' },
    { weekday: 3, start: '17:30', end: '18:15', type: 'showing', place: 'חיפה, נווה שאנן' },
  ],
  'demo-a3': [{ weekday: 2, start: '12:00', end: '13:00', type: 'client', place: 'ראשון לציון, נחלת יהודה' }],
  'demo-a4': [{ weekday: 0, start: '09:00', end: '09:45', type: 'office', place: 'המשרד' }],
}

/** The example meetings of one invented agent in the week of the given day. They carry no note at all. */
export function demoMeetings(agentId: string, day: string): Meeting[] {
  const from = weekStart(day)
  return (DEMO_WEEK[agentId] ?? []).map((s, i) => ({
    id: `demo-mt-${agentId}-${from}-${i}`,
    agentId,
    type: s.type,
    date: addDays(from, s.weekday),
    start: s.start,
    end: s.end,
    place: s.place,
    note: '',
    seriesId: `demo-series-${agentId}-${i}`,
    byManager: s.type === 'office',
    loggedActivityId: null,
    demo: true,
    createdAt: i,
  }))
}

// ------------------------------------------------------------------ "הוספה ליומן שלי": an .ics file

/** How many bytes a character takes in UTF-8. Hebrew takes two, so a line is counted in bytes, not in letters. */
const bytesOf = (ch: string) => {
  const c = ch.codePointAt(0) ?? 0
  return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4
}
/** A line of the file may hold 75 bytes; a longer one goes on in the next line, which opens with one space (RFC 5545). */
export function foldLine(line: string): string {
  const out: string[] = []
  let current = ''
  let size = 0
  for (const ch of line) {
    const b = bytesOf(ch)
    if (size + b > 75) {
      out.push(current)
      current = ' '
      size = 1
    }
    current += ch
    size += b
  }
  out.push(current)
  return out.join('\r\n')
}
/** A text value of the file: a backslash, a comma, a semicolon and a new line are written with a backslash. */
export const icsText = (text: string) => text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const icsDay = (key: string) => key.replace(/-/g, '')
const icsTime = (t: string) => t.replace(':', '') + '00'

/**
 * The meetings as one calendar file, as every calendar reads it (RFC 5545): one VEVENT for a meeting, and one for
 * each time of a series. The hours are written with no time zone ("floating"), so the calendar that opens the file
 * reads them in its own clock, the same clock they were typed in. `labels` is the title of each kind; `stamp` is the
 * moment the file was made.
 */
export function buildIcs(meetings: Meeting[], labels: Record<MeetingType, string>, stamp: Date = new Date()): string {
  const z = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NadlanUP//Agent Zone//HE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']
  for (const m of sortMeetings(meetings)) {
    lines.push('BEGIN:VEVENT', `UID:${m.id}@nadlanup`, `DTSTAMP:${z}`, `DTSTART:${icsDay(m.date)}T${icsTime(m.start)}`, `DTEND:${icsDay(m.date)}T${icsTime(m.end)}`, `SUMMARY:${icsText(labels[m.type])}`)
    if (m.place) lines.push(`LOCATION:${icsText(m.place)}`)
    if (m.note) lines.push(`DESCRIPTION:${icsText(m.note)}`)
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}
/** The file's name: plain Latin letters, so every phone and computer keeps it as it is. */
export const icsFileName = (m: Meeting, series: boolean) => `${series ? 'meetings-weekly' : 'meeting'}-${m.date}.ics`
