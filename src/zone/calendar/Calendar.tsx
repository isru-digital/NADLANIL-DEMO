import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Building2, CalendarCheck, CalendarClock, CalendarDays, CalendarPlus, Check, ChevronLeft, ChevronRight, ClipboardCheck, Download, FlaskConical, KeyRound, MapPin, Navigation, Pencil, Repeat as RepeatIcon, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../../config'
import { Modal } from '../../components/ui'
import { useActivity, useCalendar, zoneActions } from '../data/store'
import { ZONE } from '../zoneNav'
import { Num } from '../activity/Activity'
import {
  ACTIVITY_OF,
  MEETING_TYPES,
  NOTE_MAX,
  PLACE_MAX,
  REPEAT_MAX,
  REPEAT_MIN,
  addDays,
  buildIcs,
  dayLetter,
  dayName,
  dayOfMonth,
  diffDays,
  draftErrors,
  formatDay,
  icsFileName,
  isDayKey,
  isNow,
  isPast,
  meetingsOn,
  minutesOf,
  nextMeeting,
  noRepeat,
  nowOf,
  occurrenceDays,
  repeatError,
  seriesOf,
  weekDays,
  weekStart,
  whenOf,
} from './calendarMath'
import type { Meeting, MeetingDraft, MeetingType, Now, Repeat, Scope } from './calendarMath'
import '../../styles/zone-calendar.css'

/**
 * "יומן ופגישות" (prompt 21, Itzik 3.12.2026): the agent's own calendar. The next meeting at the top, the week from
 * Sunday to Saturday, the meetings of the day that was picked, and "קביעת פגישה" for one meeting or a weekly series.
 * It is the demo's own calendar: nothing is sent to Google, and a meeting never holds a client's name or phone.
 * Everything is kept through the zone's one data layer (zone/data/store.ts).
 */

export const MT: Record<MeetingType, { label: string; icon: LucideIcon }> = {
  client: { label: 'פגישה עם לקוח', icon: CalendarCheck },
  showing: { label: 'הצגת נכס', icon: KeyRound },
  office: { label: 'פגישה עם המשרד', icon: Building2 },
  other: { label: 'אחר', icon: CalendarClock },
}
const LABELS = Object.fromEntries(MEETING_TYPES.map((t) => [t, MT[t].label])) as Record<MeetingType, string>
export const NO_DETAILS_HELP = 'בלי שמות ובלי טלפונים של לקוחות'
export const GOOGLE_LATER = 'חיבור ליומן גוגל יגיע בהמשך'

/** The moment of whoever is looking. It is read again every half minute, so "עכשיו" and "מחר" never go stale. */
export function useNow(): Now {
  const [, tick] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30_000)
    return () => window.clearInterval(t)
  }, [])
  const n = nowOf()
  return useMemo(() => n, [n.day, n.minutes]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** "היום", "מחר", "אתמול", or the day's name with its date. */
export function CalDay({ day, today }: { day: string; today: string }) {
  const word = day === today ? 'היום' : day === addDays(today, 1) ? 'מחר' : day === addDays(today, -1) ? 'אתמול' : null
  return (
    <>
      {word ? `${word}, ` : ''}
      {dayName(day)} <Num>{formatDay(day)}</Num>
    </>
  )
}

/** From an hour to an hour. Always left to right, so 09:00 - 10:00 never flips inside Hebrew. */
export function Hours({ m }: { m: Pick<Meeting, 'start' | 'end'> }) {
  return (
    <Num className="cl-hours">
      {m.start} - {m.end}
    </Num>
  )
}

/** What is left until a meeting: "מחר ב-10:00", "יום שלישי ב-16:00", "עכשיו, עד 11:00". */
export function WhenText({ m, now }: { m: Meeting; now: Now }) {
  const w = whenOf(m, now)
  if (w.kind === 'now')
    return (
      <>
        עכשיו, עד <Num>{w.time}</Num>
      </>
    )
  return (
    <>
      {w.word}
      {w.date && (
        <>
          , <Num>{w.date}</Num>
        </>
      )}{' '}
      ב-<Num>{w.time}</Num>
    </>
  )
}

/**
 * Prompt 49: the way to a meeting's place. A plain link to a search of the place in Waze (on a phone it opens the
 * app when it is installed, and the site otherwise). It opens only when it is tapped, in a new tab. Nothing is sent from here and no
 * location is asked for or kept: the link holds the words of the place and nothing else.
 */
export const mapsUrl = (place: string) => `https://waze.com/ul?q=${encodeURIComponent(place)}`

export function NavLink({ place }: { place: string }) {
  return (
    <a className="cl-go" href={mapsUrl(place)} target="_blank" rel="noopener noreferrer" data-nav aria-label={`ניווט אל ${place}, נפתח ב-Waze`}>
      <Navigation aria-hidden /> ניווט
    </a>
  )
}

/** Prompt 49: how long is left until a meeting, in minutes, in hours or in days. It follows the clock of `useNow`. */
export function InText({ m, now }: { m: Meeting; now: Now }) {
  const left = diffDays(now.day, m.date) * 1440 + minutesOf(m.start) - now.minutes
  if (left <= 0) return <>מתקיימת עכשיו</>
  if (left < 60)
    return left === 1 ? (
      <>בעוד דקה</>
    ) : (
      <>
        בעוד <Num>{left}</Num> דקות
      </>
    )
  const hours = Math.floor(left / 60)
  const rest = left % 60
  if (hours < 48)
    return (
      <>
        {hours === 1 ? (
          'בעוד שעה'
        ) : hours === 2 ? (
          'בעוד שעתיים'
        ) : (
          <>
            בעוד <Num>{hours}</Num> שעות
          </>
        )}
        {hours < 24 &&
          rest > 0 &&
          (rest === 1 ? (
            ' ודקה'
          ) : (
            <>
              {' ו-'}
              <Num>{rest}</Num> דקות
            </>
          ))}
      </>
    )
  const days = Math.floor(left / 1440)
  return days === 2 ? (
    <>בעוד יומיים</>
  ) : (
    <>
      בעוד <Num>{days}</Num> ימים
    </>
  )
}

/** Hands the browser a calendar file to keep. Nothing is sent anywhere. */
function downloadIcs(list: Meeting[], name: string) {
  const blob = new Blob([buildIcs(list, LABELS)], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

// ------------------------------------------------------------------ the week

/** The week that is shown: one day back and forth by seven, and the way home to today. */
export function WeekNav({ day, today, onDay }: { day: string; today: string; onDay: (day: string) => void }) {
  const from = weekStart(day)
  const to = addDays(from, 6)
  const thisWeek = weekStart(today) === from
  return (
    <div className="cl-nav" data-week-nav data-week-from={from}>
      <button type="button" className="cl-nav-btn" aria-label="השבוע הקודם" data-act="week-prev" onClick={() => onDay(addDays(day, -7))}>
        <ChevronRight aria-hidden />
      </button>
      <p className="cl-nav-label" data-week-label aria-live="polite">
        מיום ראשון <Num>{formatDay(from, from.slice(0, 4) !== to.slice(0, 4))}</Num> עד שבת <Num>{formatDay(to)}</Num>
      </p>
      <button type="button" className="cl-nav-btn" aria-label="השבוע הבא" data-act="week-next" onClick={() => onDay(addDays(day, 7))}>
        <ChevronLeft aria-hidden />
      </button>
      {!thisWeek && (
        <button type="button" className="cl-nav-today" data-act="week-today" onClick={() => onDay(today)}>
          חזרה להיום
        </button>
      )}
    </div>
  )
}

/**
 * Sunday to Saturday. On a phone it is a strip that scrolls under the finger; on a computer the whole week stands
 * open, with the meetings of every day inside it. A tap on a day shows its meetings below.
 */
function WeekStrip({ day, today, mine, onDay }: { day: string; today: string; mine: Meeting[]; onDay: (day: string) => void }) {
  const days = weekDays(day)
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // the picked day is brought into the strip's own view; the page itself is not moved
    const el = strip.current
    const btn = el?.querySelector<HTMLElement>(`[data-day="${day}"]`)
    if (!el || !btn || el.scrollWidth <= el.clientWidth) return
    const [b, s] = [btn.getBoundingClientRect(), el.getBoundingClientRect()]
    el.scrollLeft += b.left + b.width / 2 - (s.left + s.width / 2)
  }, [day])
  return (
    <div className="cl-strip" role="group" aria-label="ימי השבוע, מראשון עד שבת" data-week-strip ref={strip}>
      {days.map((d) => {
        const list = meetingsOn(mine, CURRENT_BROKER_ID, d)
        const isToday = d === today
        return (
          <button
            key={d}
            type="button"
            className="cl-daybtn"
            data-day={d}
            data-today={isToday ? 'yes' : 'no'}
            data-count={list.length}
            aria-pressed={d === day}
            aria-label={`${dayName(d)} ${formatDay(d)}${isToday ? ', היום' : ''}, ${list.length === 0 ? 'אין פגישות' : list.length === 1 ? 'פגישה אחת' : `${list.length} פגישות`}`}
            onClick={() => onDay(d)}
          >
            <span className="cl-daybtn-name" aria-hidden>
              <span className="cl-short">{dayLetter(d)}</span>
              <span className="cl-long">{dayName(d)}</span>
            </span>
            <Num className="cl-daybtn-num">{dayOfMonth(d)}</Num>
            {isToday && <em className="cl-daybtn-today">היום</em>}
            <span className="cl-dots" aria-hidden>
              {list.slice(0, 3).map((m) => (
                <i key={m.id} />
              ))}
            </span>
            <span className="cl-chips" aria-hidden>
              {list.map((m) => (
                <span key={m.id} className="cl-chip" data-chip-type={m.type}>
                  <Num>{m.start}</Num> {MT[m.type].label}
                </span>
              ))}
            </span>
          </button>
        )
      })}
    </div>
  )
}

// ------------------------------------------------------------------ one meeting on the list

export type ItemActions = { onEdit?: (m: Meeting) => void; onRemove?: (m: Meeting) => void; onIcs?: (m: Meeting) => void; onLog?: (m: Meeting) => void }

/**
 * One meeting. `viewer` decides what is shown: the agent sees their own note; a manager is shown the kind, the day,
 * the hours and the place, and never the note (the manager's list does not even hold it, see TeamCalendar.tsx).
 */
export function MeetingItem({ m, now, viewer, logged = false, withDay = false, dayQuiet = false, actions = {} }: { m: Meeting; now: Now; viewer: 'agent' | 'manager'; logged?: boolean; withDay?: boolean; dayQuiet?: boolean; actions?: ItemActions }) {
  const def = MT[m.type]
  const past = isPast(m, now)
  const canLog = viewer === 'agent' && past && ACTIVITY_OF[m.type] !== null
  return (
    <li className="cl-item" data-meeting={m.id} data-type={m.type} data-date={m.date} data-past={past ? 'yes' : 'no'} data-series={m.seriesId ? 'yes' : 'no'} data-by-manager={m.byManager ? 'yes' : 'no'} data-live={isNow(m, now) ? 'yes' : 'no'}>
      <span className="cl-ico" aria-hidden>
        <def.icon />
      </span>
      <div className="cl-item-main">
        <strong data-meet-type>{def.label}</strong>
        <p className="cl-item-when" data-meet-time>
          {withDay && (
            // under a heading of the day ("יומן צוות", prompt 49) the day is kept for a screen reader only
            <span className={dayQuiet ? 'cl-sr' : undefined}>
              <span data-meet-day>
                {dayName(m.date)} <Num>{formatDay(m.date, false)}</Num>
              </span>
              {', '}
            </span>
          )}
          <Hours m={m} />
        </p>
        {m.place && (
          <div className="cl-place-row">
            <p className="cl-item-place" data-meet-place>
              <MapPin aria-hidden /> {m.place}
            </p>
            <NavLink place={m.place} />
          </div>
        )}
        {viewer === 'agent' && m.note && (
          <p className="cl-item-note" data-meet-note>
            {m.note}
          </p>
        )}
        <div className="cl-tags">
          {m.seriesId && (
            <em className="cl-tag" data-tag="series">
              <RepeatIcon aria-hidden /> חוזרת כל שבוע
            </em>
          )}
          {m.byManager && (
            <em className="cl-tag" data-tag="office">
              <Building2 aria-hidden /> נקבעה על ידי המשרד
            </em>
          )}
          {m.demo && viewer === 'manager' && m.id.startsWith('demo-mt-') && (
            <em className="cl-tag is-demo" data-tag="demo">
              <FlaskConical aria-hidden /> דמו
            </em>
          )}
          {canLog && logged && (
            <em className="cl-tag is-done" data-meet-logged>
              <Check aria-hidden /> נרשמה כפעילות
            </em>
          )}
        </div>
        {canLog && !logged && actions.onLog && (
          <button type="button" className="cl-log" data-act="meet-log" onClick={() => actions.onLog!(m)}>
            <ClipboardCheck aria-hidden /> רישום כפעילות
          </button>
        )}
      </div>
      <div className="cl-item-acts">
        {actions.onIcs && (
          <button type="button" className="cl-ico-btn" aria-label={`הוספה ליומן שלי: ${def.label}`} title="הוספה ליומן שלי" data-act="meet-ics" onClick={() => actions.onIcs!(m)}>
            <Download aria-hidden />
          </button>
        )}
        {actions.onEdit && (
          <button type="button" className="cl-ico-btn" aria-label={`עריכת הפגישה: ${def.label}`} data-act="meet-edit" onClick={() => actions.onEdit!(m)}>
            <Pencil aria-hidden />
          </button>
        )}
        {actions.onRemove && (
          <button type="button" className="cl-ico-btn is-danger" aria-label={`מחיקת הפגישה: ${def.label}`} data-act="meet-delete" onClick={() => actions.onRemove!(m)}>
            <Trash2 aria-hidden />
          </button>
        )}
      </div>
    </li>
  )
}

// ------------------------------------------------------------------ "קביעת פגישה"

type EditorProps = {
  open: boolean
  onClose: () => void
  /** the meeting that is changed, or null for a new one */
  editing: Meeting | null
  /** the day a new meeting opens on */
  day: string
  agentId: string
  /** a manager sets "פגישה עם המשרד" for an agent: the kind is fixed and there is no note */
  manager?: { agentName: string }
  /** how many times the series of the meeting that is changed has */
  seriesSize?: number
  onSaved: (text: string) => void
}

const draftOf = (m: Meeting | null, day: string, fixed: MeetingType | null): MeetingDraft => (m ? { type: m.type, date: m.date, start: m.start, end: m.end, place: m.place, note: m.note } : { type: fixed, date: day, start: '10:00', end: '11:00', place: '', note: '' })

/**
 * The form of a meeting: its kind, its day, from an hour to an hour, a place or a neighbourhood, and a short note.
 * A new meeting can come back every week, until a day or for a number of times. A meeting of a series is changed
 * alone ("רק הפעם הזו") or with all of its series ("כל הסדרה").
 */
export function MeetingEditor({ open, onClose, editing, day, agentId, manager, seriesSize = 1, onSaved }: EditorProps) {
  const id = useId()
  const fixed: MeetingType | null = manager ? 'office' : null
  const [draft, setDraft] = useState<MeetingDraft>(() => draftOf(editing, day, fixed))
  const [repeat, setRepeat] = useState<Repeat>(() => noRepeat(day))
  const [scope, setScope] = useState<Scope>('one')
  const [tried, setTried] = useState(false)
  useEffect(() => {
    if (!open) return
    const d = draftOf(editing, day, fixed)
    setDraft(d)
    setRepeat(noRepeat(d.date))
    setScope('one')
    setTried(false)
  }, [open, editing, day, fixed])

  const errors = draftErrors(draft)
  const repeatBad = editing ? null : repeatError(draft.date, repeat)
  // a phone number is said at once; whatever is merely missing is said after a try to save
  const show = (key: keyof typeof errors) => (errors[key] && (tried || ((key === 'place' || key === 'note') && errors[key])) ? errors[key] : null)
  const days = editing ? [] : occurrenceDays(draft.date, repeat)
  const inSeries = !!editing?.seriesId && seriesSize > 1
  const set = (patch: Partial<MeetingDraft>) => setDraft((d) => ({ ...d, ...patch }))

  const save = async () => {
    setTried(true)
    if (Object.keys(errors).length > 0 || repeatBad) return
    if (editing) {
      const ok = await zoneActions.updateMeeting(editing.id, draft, inSeries ? scope : 'one')
      if (!ok) return
      onClose()
      onSaved(inSeries && scope === 'series' ? 'כל הסדרה עודכנה' : 'הפגישה עודכנה')
      return
    }
    const rows = await zoneActions.addMeetings({ draft, repeat, agentId, byManager: !!manager })
    if (!rows) return
    onClose()
    onSaved(rows.length > 1 ? `נקבעו ${rows.length} פגישות, אחת בכל שבוע` : 'הפגישה נקבעה')
  }

  const title = manager ? 'פגישה עם המשרד' : editing ? 'עריכת פגישה' : 'קביעת פגישה'
  const subtitle = manager ? `עם ${manager.agentName}. הפגישה תופיע ביומן.` : editing ? undefined : 'סוג, מתי ואיפה. זה הכול.'
  return (
    <Modal open={open} onClose={onClose} title={title} subtitle={subtitle}>
      <div className="modal-body cl-form" data-meet="form" data-mode={editing ? 'edit' : 'new'}>
        {inSeries && (
          <fieldset className="cl-field">
            <legend>מה לעדכן?</legend>
            <div className="cl-seg" role="group" aria-label="מה לעדכן">
              <button type="button" aria-pressed={scope === 'one'} data-scope="one" onClick={() => setScope('one')}>
                רק הפעם הזו
              </button>
              <button type="button" aria-pressed={scope === 'series'} data-scope="series" onClick={() => setScope('series')}>
                כל הסדרה
              </button>
            </div>
            <p className="cl-help" data-scope-help>
              {scope === 'one' ? (
                'השינוי יחול על הפגישה הזו בלבד. שאר הסדרה נשארת כמו שהיא.'
              ) : (
                <>
                  השינוי יחול על כל <Num>{seriesSize}</Num> הפגישות של הסדרה.
                </>
              )}
            </p>
          </fieldset>
        )}

        {manager ? (
          <p className="cl-fixed" data-meet-fixed>
            <Building2 aria-hidden /> {MT.office.label}
          </p>
        ) : (
          <fieldset className="cl-field">
            <legend>סוג הפגישה</legend>
            <div className="cl-types" role="group" aria-label="סוג הפגישה">
              {MEETING_TYPES.map((t) => {
                const def = MT[t]
                return (
                  <button key={t} type="button" className="cl-type" data-meet-pick={t} aria-pressed={draft.type === t} onClick={() => set({ type: t })}>
                    <span className="cl-ico" aria-hidden>
                      <def.icon />
                    </span>
                    <strong>{def.label}</strong>
                  </button>
                )
              })}
            </div>
            {show('type') && (
              <p className="cl-error" role="alert" data-f-error="type">
                {show('type')}
              </p>
            )}
          </fieldset>
        )}

        <div className="cl-field">
          <label htmlFor={`${id}-date`}>תאריך</label>
          <input id={`${id}-date`} className="cl-input cl-ltr" type="date" dir="ltr" value={draft.date} data-f="date" aria-invalid={!!show('date')} aria-describedby={show('date') ? `${id}-date-err` : undefined} onChange={(e) => set({ date: e.target.value })} />
          {isDayKey(draft.date) && (
            <p className="cl-help" data-f-day>
              {dayName(draft.date)}
            </p>
          )}
          {show('date') && (
            <p className="cl-error" id={`${id}-date-err`} role="alert" data-f-error="date">
              {show('date')}
            </p>
          )}
        </div>

        <div className="cl-hours-row">
          <div className="cl-field">
            <label htmlFor={`${id}-start`}>שעת התחלה</label>
            <input id={`${id}-start`} className="cl-input cl-ltr" type="time" dir="ltr" value={draft.start} data-f="start" aria-invalid={!!show('time')} aria-describedby={show('time') ? `${id}-time-err` : undefined} onChange={(e) => set({ start: e.target.value })} />
          </div>
          <div className="cl-field">
            <label htmlFor={`${id}-end`}>שעת סיום</label>
            <input id={`${id}-end`} className="cl-input cl-ltr" type="time" dir="ltr" value={draft.end} data-f="end" aria-invalid={!!show('time')} aria-describedby={show('time') ? `${id}-time-err` : undefined} onChange={(e) => set({ end: e.target.value })} />
          </div>
        </div>
        {show('time') && (
          <p className="cl-error" id={`${id}-time-err`} role="alert" data-f-error="time">
            {show('time')}
          </p>
        )}

        <div className="cl-field">
          <label htmlFor={`${id}-place`}>מקום או שכונה (לא חובה)</label>
          <input id={`${id}-place`} className="cl-input" type="text" value={draft.place} maxLength={PLACE_MAX + 20} autoComplete="off" data-f="place" aria-invalid={!!show('place')} aria-describedby={`${id}-place-help${show('place') ? ` ${id}-place-err` : ''}`} onChange={(e) => set({ place: e.target.value })} />
          <p className="cl-help" id={`${id}-place-help`} data-f-help="place">
            מקום או שכונה בלבד. {NO_DETAILS_HELP}.
          </p>
          {show('place') && (
            <p className="cl-error" id={`${id}-place-err`} role="alert" data-f-error="place">
              {show('place')}
            </p>
          )}
        </div>

        {!manager && !editing?.byManager && (
          <div className="cl-field">
            <label htmlFor={`${id}-note`}>הערה קצרה (לא חובה)</label>
            <input id={`${id}-note`} className="cl-input" type="text" value={draft.note} maxLength={NOTE_MAX + 20} autoComplete="off" enterKeyHint="done" data-f="note" aria-invalid={!!show('note')} aria-describedby={`${id}-note-help${show('note') ? ` ${id}-note-err` : ''}`} onChange={(e) => set({ note: e.target.value })} />
            <p className="cl-help" id={`${id}-note-help`} data-f-help="note">
              {NO_DETAILS_HELP}
            </p>
            {show('note') && (
              <p className="cl-error" id={`${id}-note-err`} role="alert" data-f-error="note">
                {show('note')}
              </p>
            )}
          </div>
        )}

        {!editing && (
          <fieldset className="cl-field cl-repeat" data-repeat={repeat.on ? 'on' : 'off'}>
            <legend className="cl-sr">חזרה</legend>
            <label className="cl-check">
              <input type="checkbox" checked={repeat.on} data-act="repeat-toggle" onChange={(e) => setRepeat((r) => ({ ...noRepeat(isDayKey(draft.date) ? draft.date : day), ...r, on: e.target.checked }))} />
              <span>
                <RepeatIcon aria-hidden /> חוזרת כל שבוע
              </span>
            </label>
            {repeat.on && (
              <div className="cl-repeat-body">
                <div className="cl-seg" role="group" aria-label="עד מתי הפגישה חוזרת">
                  <button type="button" aria-pressed={repeat.ends === 'count'} data-repeat-ends="count" onClick={() => setRepeat((r) => ({ ...r, ends: 'count' }))}>
                    מספר פעמים
                  </button>
                  <button type="button" aria-pressed={repeat.ends === 'date'} data-repeat-ends="date" onClick={() => setRepeat((r) => ({ ...r, ends: 'date' }))}>
                    עד תאריך
                  </button>
                </div>
                {repeat.ends === 'count' ? (
                  <div className="cl-field">
                    <label htmlFor={`${id}-count`}>כמה פגישות בסדרה</label>
                    <input id={`${id}-count`} className="cl-input cl-ltr" type="number" dir="ltr" inputMode="numeric" min={REPEAT_MIN} max={REPEAT_MAX} value={Number.isFinite(repeat.count) ? repeat.count : ''} data-f="count" aria-invalid={!!repeatBad} onChange={(e) => setRepeat((r) => ({ ...r, count: e.target.value === '' ? NaN : Number(e.target.value) }))} />
                  </div>
                ) : (
                  <div className="cl-field">
                    <label htmlFor={`${id}-until`}>תאריך סיום</label>
                    <input id={`${id}-until`} className="cl-input cl-ltr" type="date" dir="ltr" value={repeat.until} data-f="until" aria-invalid={!!repeatBad} onChange={(e) => setRepeat((r) => ({ ...r, until: e.target.value }))} />
                  </div>
                )}
                {repeatBad ? (
                  <p className="cl-error" role="alert" data-f-error="repeat">
                    {repeatBad}
                  </p>
                ) : (
                  days.length > 1 && (
                    <p className="cl-help cl-repeat-sum" data-repeat-sum data-n={days.length}>
                      ייקבעו <Num>{days.length}</Num> פגישות, כל {dayName(days[0])}. האחרונה בתאריך <Num>{formatDay(days[days.length - 1])}</Num>.
                    </p>
                  )
                )}
              </div>
            )}
          </fieldset>
        )}

        <div className="cl-actions">
          <button type="button" className="btn btn-gold" data-act="meet-save" onClick={save}>
            <Check aria-hidden /> {editing ? 'שמירה' : 'קביעת הפגישה'}
          </button>
          <button type="button" className="btn btn-ghost" data-act="meet-cancel" onClick={onClose}>
            ביטול
          </button>
        </div>
      </div>
    </Modal>
  )
}

/** "למחוק את הפגישה?": always asked first. A meeting of a series is removed alone, or with all of its series. */
export function RemoveMeeting({ m, seriesSize, onClose, onDone }: { m: Meeting | null; seriesSize: number; onClose: () => void; onDone: (text: string) => void }) {
  const remove = async (scope: Scope) => {
    if (!m) return
    await zoneActions.removeMeeting(m.id, scope)
    onClose()
    onDone(scope === 'series' ? 'כל הסדרה נמחקה' : 'הפגישה נמחקה')
  }
  const inSeries = !!m?.seriesId && seriesSize > 1
  return (
    <Modal open={!!m} onClose={onClose} title="למחוק את הפגישה?">
      <div className="modal-body cl-form" data-meet="confirm" data-series={inSeries ? 'yes' : 'no'}>
        {m && (
          <p className="cl-confirm" data-confirm-text>
            {MT[m.type].label}, {dayName(m.date)} <Num>{formatDay(m.date)}</Num>, <Hours m={m} />.{' '}
            {inSeries ? (
              <>
                הפגישה היא חלק מסדרה של <Num>{seriesSize}</Num> פגישות. מה למחוק?
              </>
            ) : (
              'שאר הפגישות נשארות כמו שהן.'
            )}
          </p>
        )}
        <div className="cl-actions">
          <button type="button" className="btn cl-danger" data-act="delete-one" onClick={() => remove('one')}>
            {inSeries ? 'רק הפעם הזו' : 'כן, למחוק'}
          </button>
          {inSeries && (
            <button type="button" className="btn cl-danger" data-act="delete-series" onClick={() => remove('series')}>
              כל הסדרה
            </button>
          )}
          <button type="button" className="btn btn-ghost" data-act="delete-no" onClick={onClose}>
            ביטול
          </button>
        </div>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ the screen

export default function CalendarScreen() {
  const { meetings } = useCalendar()
  const { entries } = useActivity()
  const now = useNow()
  const today = now.day
  const [params, setParams] = useSearchParams()
  const asked = params.get('day')
  const day = isDayKey(asked) ? asked : today
  const setDay = useCallback((d: string) => setParams(d === nowOf().day ? {} : { day: d }, { replace: true }), [setParams])

  const [editor, setEditor] = useState<{ open: boolean; editing: Meeting | null }>({ open: false, editing: null })
  const [removing, setRemoving] = useState<Meeting | null>(null)
  const [exporting, setExporting] = useState<Meeting | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const closeEditor = useCallback(() => setEditor((e) => ({ ...e, open: false })), [])
  const closeRemove = useCallback(() => setRemoving(null), [])
  const closeExport = useCallback(() => setExporting(null), [])

  const mine = useMemo(() => meetings.filter((m) => m.agentId === CURRENT_BROKER_ID), [meetings])
  const next = useMemo(() => nextMeeting(mine, CURRENT_BROKER_ID, now), [mine, now])
  const list = useMemo(() => meetingsOn(mine, CURRENT_BROKER_ID, day), [mine, day])
  const loggedIds = useMemo(() => new Set(entries.map((e) => e.id)), [entries])
  const sizeOf = (m: Meeting | null) => (m ? seriesOf(mine, m).length : 1)

  const open = (editing: Meeting | null) => (setStatus(null), setEditor({ open: true, editing }))
  const ics = (m: Meeting) => {
    if (m.seriesId && sizeOf(m) > 1) return setExporting(m)
    downloadIcs([m], icsFileName(m, false))
    setStatus('הקובץ ירד. פותחים אותו, והפגישה נכנסת ליומן שבמכשיר.')
  }
  const exportAs = (m: Meeting, series: boolean) => {
    downloadIcs(series ? seriesOf(mine, m) : [m], icsFileName(series ? seriesOf(mine, m)[0] : m, series))
    setExporting(null)
    setStatus(series ? 'הקובץ של כל הסדרה ירד. פותחים אותו, והפגישות נכנסות ליומן שבמכשיר.' : 'הקובץ ירד. פותחים אותו, והפגישה נכנסת ליומן שבמכשיר.')
  }
  const log = async (m: Meeting) => {
    const entry = await zoneActions.logMeetingAsActivity(m.id)
    setStatus(entry ? 'נרשם ב"הפעילות שלי"' : null)
  }

  return (
    <div className="cl" data-calendar-screen data-day-now={day}>
      <header className="cl-head">
        <div>
          <h1>יומן ופגישות</h1>
          <p>הפגישה הבאה, השבוע, וקביעת פגישה בכמה נגיעות.</p>
        </div>
        <button type="button" className="btn btn-gold cl-new" data-act="meet-new" onClick={() => open(null)}>
          <CalendarPlus aria-hidden /> קביעת פגישה
        </button>
      </header>

      {status && (
        <p className="cl-status" role="status" data-meet-status>
          <Check aria-hidden /> {status}
        </p>
      )}

      <section className="cl-next" aria-labelledby="cl-next-h" data-next={next ? 'some' : 'none'} data-next-id={next?.id ?? ''}>
        <span className="cl-next-ico" aria-hidden>
          {next ? <CalendarCheck /> : <CalendarDays />}
        </span>
        <div className="cl-next-main">
          <h2 id="cl-next-h">הפגישה הבאה</h2>
          {next ? (
            <>
              <p className="cl-next-when" data-next-when>
                <WhenText m={next} now={now} />
              </p>
              <p className="cl-next-in" data-next-in aria-live="off">
                <InText m={next} now={now} />
              </p>
              <p className="cl-next-what" data-next-what>
                <strong>{MT[next.type].label}</strong>
                <span>
                  {dayName(next.date)} <Num>{formatDay(next.date)}</Num>, <Hours m={next} />
                </span>
                {next.place && (
                  <span data-next-place>
                    <MapPin aria-hidden /> {next.place}
                  </span>
                )}
              </p>
              <div className="cl-next-acts">
                {next.place && <NavLink place={next.place} />}
                <button type="button" className="cl-go" data-act="next-ics" onClick={() => ics(next)}>
                  <Download aria-hidden /> הוספה ליומן שלי
                </button>
              </div>
              {next.date !== day && (
                <button type="button" className="cl-link" data-act="next-go" onClick={() => setDay(next.date)}>
                  ליום של הפגישה <ArrowLeft aria-hidden />
                </button>
              )}
            </>
          ) : (
            <>
              <p className="cl-next-empty" data-next-empty>
                אין פגישה קרובה ביומן. רגע טוב לקבוע את הבאה.
              </p>
              <button type="button" className="btn btn-ghost cl-next-btn" data-act="meet-new-empty" onClick={() => open(null)}>
                <CalendarPlus aria-hidden /> קביעת פגישה
              </button>
            </>
          )}
        </div>
      </section>

      <section className="cl-week" aria-label="השבוע">
        <WeekNav day={day} today={today} onDay={setDay} />
        <WeekStrip day={day} today={today} mine={mine} onDay={setDay} />
      </section>

      <section className="cl-daylist" aria-labelledby="cl-day-h" data-day-list={day}>
        <h2 id="cl-day-h">
          <CalDay day={day} today={today} />
        </h2>
        {list.length === 0 ? (
          <p className="cl-quiet" data-day-empty>
            אין פגישות ביום הזה.
          </p>
        ) : (
          <ul className="cl-items">
            {list.map((m) => (
              <MeetingItem
                key={m.id}
                m={m}
                now={now}
                viewer="agent"
                logged={!!m.loggedActivityId && loggedIds.has(m.loggedActivityId)}
                // a meeting the office set is the office's to change; the agent keeps it, and can take it to their own calendar
                actions={{ onIcs: ics, onLog: log, ...(m.byManager ? {} : { onEdit: open, onRemove: setRemoving }) }}
              />
            ))}
          </ul>
        )}
      </section>

      <p className="cl-google" data-google-later>
        <Download aria-hidden /> "הוספה ליומן שלי" מורידה קובץ שנפתח בכל יומן. {GOOGLE_LATER}.
      </p>

      <MeetingEditor open={editor.open} onClose={closeEditor} editing={editor.editing} day={day} agentId={CURRENT_BROKER_ID} seriesSize={sizeOf(editor.editing)} onSaved={setStatus} />
      <RemoveMeeting m={removing} seriesSize={sizeOf(removing)} onClose={closeRemove} onDone={setStatus} />

      <Modal open={!!exporting} onClose={closeExport} title="הוספה ליומן שלי" subtitle="הפגישה היא חלק מסדרה שבועית. מה להוריד?">
        <div className="modal-body cl-form" data-meet="export">
          <div className="cl-actions">
            <button type="button" className="btn btn-gold" data-act="ics-one" onClick={() => exporting && exportAs(exporting, false)}>
              <Download aria-hidden /> רק הפגישה הזו
            </button>
            <button type="button" className="btn btn-ghost" data-act="ics-series" onClick={() => exporting && exportAs(exporting, true)}>
              <RepeatIcon aria-hidden /> כל הסדרה
            </button>
          </div>
          <p className="cl-help" data-google-later-modal>
            {GOOGLE_LATER}.
          </p>
        </div>
      </Modal>
    </div>
  )
}

// ------------------------------------------------------------------ the agent's home: one small line

/** The line on the agent's home: the next meeting, and the way to the calendar. */
export function NextRow() {
  const { meetings } = useCalendar()
  const now = useNow()
  const next = useMemo(() => nextMeeting(meetings, CURRENT_BROKER_ID, now), [meetings, now])
  return (
    <Link to={`${ZONE}/calendar`} className="cl-row" data-next-row={next ? 'some' : 'none'}>
      <span className="cl-ico" aria-hidden>
        <CalendarDays />
      </span>
      <span className="cl-row-main">
        <strong>הפגישה הבאה</strong>
        {next ? (
          <span data-next-row-text>
            <WhenText m={next} now={now} />, {MT[next.type].label}
          </span>
        ) : (
          <span data-next-row-text>אין פגישה קרובה. אפשר לקבוע אחת ביומן.</span>
        )}
      </span>
      <ArrowLeft aria-hidden className="cl-row-go" />
    </Link>
  )
}
