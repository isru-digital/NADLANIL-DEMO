import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { ArrowLeft, CalendarCheck, Check, ChevronDown, Handshake, KeyRound, Pencil, Plus, Target, Trash2, Undo2, UserPlus } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../../config'
import { Modal } from '../../components/ui'
import { useActivity, usePlan, zoneActions } from '../data/store'
import { ZONE } from '../zoneNav'
import { computePlan, formatNumber } from '../plan/planMath'
import type { PlanResult } from '../plan/planMath'
import { ACTIVITY_TYPES, GOAL_OF, NOTE_MAX, addDays, countIn, dayKey, dayName, formatDay, isDayKey, monthOf, noteError, progressOf, sortEntries, weekRange } from './activityMath'
import type { ActivityEntry, ActivityType } from './activityMath'
import '../../styles/zone-activity.css'

/**
 * "הפעילות שלי" (prompt 19, Itzik 2.12.2026): writing down what was done today in two taps, the week's progress
 * against the goals of "התוכנית שלי", and the list of everything that was written.
 * The tone is encouragement: the words are "התקדמות" and "הפעילות שלי", and an empty week gets a warm line.
 * A record never holds a client's name or phone, and nothing is copied from the CRM.
 * Everything is kept through the zone's one data layer (zone/data/store.ts).
 */

type TypeDef = { one: string; many: string; icon: LucideIcon }
export const TYPES: Record<ActivityType, TypeDef> = {
  meeting: { one: 'פגישה', many: 'פגישות', icon: CalendarCheck },
  showing: { one: 'הצגת נכס', many: 'הצגות נכס', icon: KeyRound },
  deal: { one: 'עסקה שנסגרה', many: 'עסקאות שנסגרו', icon: Handshake },
  recruit: { one: 'גיוס', many: 'גיוסים', icon: UserPlus },
}

const NOTE_HELP = 'בלי שמות ובלי טלפונים של לקוחות'
const UNDO_MS = 5000

/** A number on the screen: always left to right, so a date or a figure with a point never breaks inside Hebrew. */
export function Num({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={`ac-num ${className}`.trim()}>
      {children}
    </bdi>
  )
}

/** "היום", "אתמול", or the day's name with its date. */
export function DayLabel({ day, today }: { day: string; today: string }) {
  if (day === today) return <>היום</>
  if (day === addDays(today, -1)) return <>אתמול</>
  return (
    <>
      {dayName(day)}, <Num>{formatDay(day)}</Num>
    </>
  )
}

// ------------------------------------------------------------------ the form of one record

type Draft = { type: ActivityType | null; date: string; note: string }

/**
 * The fields of one record: its kind, its day and a short note. Used for "הוספת פרטים" and for editing a record.
 * The day is today, yesterday or another day that already was; the note refuses a phone number.
 */
function EntryFields({ draft, onChange, today, showErrors }: { draft: Draft; onChange: (next: Draft) => void; today: string; showErrors: boolean }) {
  const id = useId()
  const yesterday = addDays(today, -1)
  const [other, setOther] = useState(draft.date !== today && draft.date !== yesterday)
  const dateBad = !isDayKey(draft.date) ? 'צריך לבחור תאריך' : draft.date > today ? 'אפשר לרשום רק פעילות שכבר הייתה' : null
  const noteBad = noteError(draft.note)
  return (
    <div className="ac-fields" data-log="fields">
      <fieldset className="ac-field">
        <legend>מתי?</legend>
        <div className="ac-days" role="group" aria-label="תאריך הפעילות">
          {[
            { key: 'today', label: 'היום', on: !other && draft.date === today, pick: () => (setOther(false), onChange({ ...draft, date: today })) },
            { key: 'yesterday', label: 'אתמול', on: !other && draft.date === yesterday, pick: () => (setOther(false), onChange({ ...draft, date: yesterday })) },
            { key: 'other', label: 'תאריך אחר', on: other, pick: () => setOther(true) },
          ].map((d) => (
            <button key={d.key} type="button" className="ac-day" aria-pressed={d.on} data-log-day={d.key} onClick={d.pick}>
              {d.label}
            </button>
          ))}
        </div>
        {other && (
          <label className="ac-date">
            <span>התאריך</span>
            <input type="date" dir="ltr" max={today} value={draft.date} data-log-date aria-invalid={!!dateBad} aria-describedby={dateBad ? `${id}-date-err` : undefined} onChange={(e) => onChange({ ...draft, date: e.target.value })} />
          </label>
        )}
        {other && dateBad && (
          <p className="ac-error" id={`${id}-date-err`} role="alert" data-log-error="date">
            {dateBad}
          </p>
        )}
      </fieldset>

      <div className="ac-field">
        <label htmlFor={`${id}-note`}>הערה קצרה (לא חובה)</label>
        <input
          id={`${id}-note`}
          type="text"
          className="ac-note"
          value={draft.note}
          maxLength={NOTE_MAX + 20}
          autoComplete="off"
          enterKeyHint="done"
          data-log-note
          aria-invalid={!!noteBad}
          aria-describedby={`${id}-note-help${noteBad ? ` ${id}-note-err` : ''}`}
          onChange={(e) => onChange({ ...draft, note: e.target.value })}
        />
        <p className="ac-help" id={`${id}-note-help`} data-log-help>
          {NOTE_HELP}
        </p>
        {noteBad && (
          <p className="ac-error" id={`${id}-note-err`} role="alert" data-log-error="note">
            {noteBad}
          </p>
        )}
      </div>
      {showErrors && draft.type === null && (
        <p className="ac-error" role="alert" data-log-error="type">
          צריך לבחור סוג פעילות
        </p>
      )}
    </div>
  )
}

const draftOk = (d: Draft, today: string): d is Draft & { type: ActivityType } => d.type !== null && isDayKey(d.date) && d.date <= today && noteError(d.note) === null

/** The four kinds, as big buttons. A tap either writes the record at once (quick) or chooses the kind (with details). */
function TypeGrid({ picked, onPick }: { picked: ActivityType | null | undefined; onPick: (t: ActivityType) => void }) {
  return (
    <div className="ac-types" role="group" aria-label="סוג הפעילות">
      {ACTIVITY_TYPES.map((t) => {
        const def = TYPES[t]
        return (
          <button key={t} type="button" className="ac-type" data-log-type={t} aria-pressed={picked === undefined ? undefined : picked === t} onClick={() => onPick(t)}>
            <span className="ac-type-ico" aria-hidden>
              <def.icon />
            </span>
            <strong>{def.one}</strong>
          </button>
        )
      })}
    </div>
  )
}

// ------------------------------------------------------------------ "רישום פעילות"

type Toast = { text: string; undoId?: string; key: number }

/**
 * The button "רישום פעילות" and what it opens. On a phone the button floats above the bottom bar; on a computer it
 * sits where it is placed. A tap on a kind writes one record for today: two taps in all. "הוספת פרטים" opens the day
 * and the note. After a record is written a short "נרשם" shows for a few seconds, with "ביטול".
 */
export function ActivityLogger({ className = '' }: { className?: string }) {
  const [open, setOpen] = useState(false)
  // one function for the whole life of the button: the window keeps its place while a note is typed
  const close = useCallback(() => setOpen(false), [])
  const start = () => setOpen(true)

  const label = (
    <>
      <Plus aria-hidden /> רישום פעילות
    </>
  )
  return (
    <>
      <button type="button" className={`btn btn-gold ac-log ${className}`.trim()} data-act="log-open" data-log-btn="inline" onClick={start}>
        {label}
      </button>
      {createPortal(
        <button type="button" className="btn btn-gold ac-fab" data-act="log-open" data-log-btn="fab" onClick={start}>
          {label}
        </button>,
        document.body,
      )}
      <ActivitySheet open={open} onClose={close} />
    </>
  )
}

/**
 * The window of "רישום פעילות" and its short "נרשם" with "ביטול". Prompt 61 (17.12.2026): the same window opens from
 * the CRM too, and writes through the same `zoneActions.addActivity`, so a record written there is the same record
 * the zone and its report read. `note` fills the note in advance (the property or the kind of client it was opened
 * from); a quick tap on a kind keeps it. `quietToast`: the toast's area is put on the page only while it shows.
 */
export function ActivitySheet({ open, onClose, note = '', quietToast = false }: { open: boolean; onClose: () => void; note?: string; quietToast?: boolean }) {
  const [details, setDetails] = useState(false)
  const [tried, setTried] = useState(false)
  const today = dayKey()
  const [draft, setDraft] = useState<Draft>({ type: null, date: today, note })
  const [toast, setToast] = useState<Toast | null>(null)
  const timer = useRef<number | undefined>(undefined)

  // every opening starts clean: quick mode, today, and the note it was opened with
  useLayoutEffect(() => {
    if (!open) return
    setDetails(false)
    setTried(false)
    setDraft({ type: null, date: dayKey(), note })
  }, [open, note])

  const show = (t: Omit<Toast, 'key'>, ms: number) => {
    window.clearTimeout(timer.current)
    setToast({ ...t, key: Date.now() })
    timer.current = window.setTimeout(() => setToast(null), ms)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const write = async (type: ActivityType, date: string, text: string) => {
    const entry = await zoneActions.addActivity({ type, date, note: text, agentId: CURRENT_BROKER_ID })
    onClose()
    if (entry) show({ text: `נרשם: ${TYPES[type].one}`, undoId: entry.id }, UNDO_MS)
  }
  const undo = async () => {
    if (!toast?.undoId) return
    await zoneActions.removeActivity(toast.undoId)
    show({ text: 'הרישום בוטל' }, 2500)
  }
  const pick = (t: ActivityType) => (details ? setDraft({ ...draft, type: t }) : write(t, dayKey(), draft.note))
  const save = () => {
    setTried(true)
    if (draftOk(draft, today)) write(draft.type, draft.date, draft.note)
  }

  return (
    <>
      <Modal open={open} onClose={onClose} title="רישום פעילות" subtitle={details ? 'בוחרים סוג, מעדכנים פרטים ושומרים.' : 'נגיעה על סוג, וזה נרשם להיום.'}>
        <div className="modal-body ac-sheet" data-log="sheet" data-details={details ? 'on' : 'off'}>
          {!details && draft.note && (
            <p className="ac-about" data-log-about>
              יירשם עם ההערה: <strong>{draft.note}</strong>
            </p>
          )}
          <TypeGrid picked={details ? draft.type : undefined} onPick={pick} />
          {!details ? (
            <button type="button" className="ac-more" data-act="log-details" aria-expanded={false} onClick={() => setDetails(true)}>
              הוספת פרטים <ChevronDown aria-hidden />
            </button>
          ) : (
            <>
              <EntryFields draft={draft} onChange={setDraft} today={today} showErrors={tried} />
              <button type="button" className="btn btn-gold ac-save" data-act="log-save" onClick={save}>
                <Check aria-hidden /> רישום הפעילות
              </button>
            </>
          )}
        </div>
      </Modal>

      {(!quietToast || toast) && createPortal(
        <div className="ac-toast-wrap" aria-live="polite" data-log="toast-area">
          {toast && (
            <div className="ac-toast" key={toast.key} data-toast={toast.undoId ? 'logged' : 'undone'}>
              <span className="ac-toast-ico" aria-hidden>
                {toast.undoId ? <Check /> : <Undo2 />}
              </span>
              <strong>{toast.text}</strong>
              {toast.undoId && (
                <button type="button" className="ac-undo" data-act="log-undo" onClick={undo}>
                  ביטול
                </button>
              )}
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  )
}

// ------------------------------------------------------------------ "השבוע שלי"

const myEntries = (entries: ActivityEntry[]) => entries.filter((e) => e.agentId === CURRENT_BROKER_ID)

/** How many records, in words: "פעילות אחת" or "4 פעילויות". */
function HowMany({ n }: { n: number }) {
  return n === 1 ? (
    <>פעילות אחת</>
  ) : (
    <>
      <Num>{n}</Num> פעילויות
    </>
  )
}

/**
 * The four bars of a week: for each kind, what was written against the weekly goal. Used by the agent's own card
 * "השבוע שלי", and by the managers' card of an agent (prompt 20), which hands in that agent's sums.
 */
export function WeekRows({ counts, goals }: { counts: Record<ActivityType, number>; goals: PlanResult }) {
  return (
    <ul className="ac-rows">
      {ACTIVITY_TYPES.map((t) => {
        const def = TYPES[t]
        const p = progressOf(counts[t], goals[GOAL_OF[t]].week)
        return (
          <li key={t} className={`ac-row${p.reached ? ' is-reached' : ''}`} data-week-row={t} data-count={p.count} data-goal={p.goal ?? ''} data-reached={p.reached ? 'yes' : 'no'}>
            <span className="ac-row-ico" aria-hidden>
              <def.icon />
            </span>
            <div className="ac-row-main">
              <div className="ac-row-top">
                <strong>{def.many}</strong>
                {p.goal !== null ? (
                  <span className="ac-row-val" data-week-val>
                    <Num>{p.count}</Num> מתוך <Num>{formatNumber(p.goal)}</Num>
                  </span>
                ) : (
                  <span className="ac-row-val" data-week-val>
                    <Num>{p.count}</Num> נרשמו
                  </span>
                )}
              </div>
              {p.percent !== null ? (
                <div className="ac-bar" role="progressbar" aria-label={`${def.many}: התקדמות השבוע`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.percent} data-week-bar>
                  <i style={{ transform: `scaleX(${p.percent / 100})` }} />
                </div>
              ) : (
                <small className="ac-row-none" data-week-nogoal>
                  אין יעד שבועי בתוכנית
                </small>
              )}
              {p.reached && (
                <em className="ac-reached" data-week-reached>
                  <Check aria-hidden /> היעד השבועי הושג
                </em>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * The home's card: for each of the four kinds, what was written this week against the weekly goal of the plan.
 * The week starts on Sunday. Without a plan the card leads to the wizard, and writing records works all the same.
 */
export function WeekCard() {
  const { entries } = useActivity()
  const plan = usePlan()
  const today = dayKey()
  const range = weekRange(today)
  const counts = useMemo(() => countIn(entries, range, CURRENT_BROKER_ID), [entries, range.from, range.to]) // eslint-disable-line react-hooks/exhaustive-deps
  const goals = useMemo(() => (plan.done ? computePlan(plan.inputs) : null), [plan])
  const total = ACTIVITY_TYPES.reduce((sum, t) => sum + counts[t], 0)

  return (
    <section className="ac-week" data-week={goals ? 'plan' : 'no-plan'} aria-labelledby="ac-week-title">
      <header className="ac-week-head">
        <h2 id="ac-week-title">השבוע שלי</h2>
        <p data-week-range>
          מיום ראשון <Num>{formatDay(range.from, false)}</Num> עד שבת <Num>{formatDay(range.to, false)}</Num>
        </p>
      </header>

      {goals ? (
        <WeekRows counts={counts} goals={goals} />
      ) : (
        <div className="ac-noplan" data-week-noplan>
          <span className="ac-noplan-ico" aria-hidden>
            <Target />
          </span>
          <p>עוד אין יעדים שבועיים. בונים תוכנית בכמה דקות, וההתקדמות של השבוע תופיע כאן.</p>
          <Link to={`${ZONE}/plan`} className="btn btn-gold" data-act="build-plan">
            בניית התוכנית שלי <ArrowLeft aria-hidden />
          </Link>
        </div>
      )}

      <p className="ac-week-foot" data-week-foot={total === 0 ? 'empty' : 'some'}>
        {total === 0 ? (
          'השבוע עוד לא נרשמה פעילות, וזה בסדר גמור. אפשר להתחיל ברישום אחד קטן, בכל רגע.'
        ) : (
          <>
            יפה, השבוע כבר {total === 1 ? 'נרשמה' : 'נרשמו'} <HowMany n={total} />.
          </>
        )}
      </p>
      <Link to={`${ZONE}/activity`} className="ac-all" data-act="all-activity">
        לכל הפעילות שלי <ArrowLeft aria-hidden />
      </Link>
    </section>
  )
}

// ------------------------------------------------------------------ the screen "הפעילות שלי"

type Filter = 'week' | 'month' | 'all'
const FILTERS: { id: Filter; label: string; empty: string }[] = [
  { id: 'week', label: 'השבוע', empty: 'השבוע עוד לא נרשמה פעילות, וזה בסדר גמור. כל רישום קטן מקרב ליעד.' },
  { id: 'month', label: 'החודש', empty: 'החודש עוד לא נרשמה פעילות. אפשר להתחיל ברישום אחד, בכל רגע.' },
  { id: 'all', label: 'הכול', empty: 'כאן יופיע כל מה שיירשם. הרישום הראשון לוקח שתי נגיעות.' },
]

export default function ActivityScreen() {
  const { entries } = useActivity()
  const today = dayKey()
  const [filter, setFilter] = useState<Filter>('week')
  const [editing, setEditing] = useState<ActivityEntry | null>(null)
  const [draft, setDraft] = useState<Draft>({ type: null, date: today, note: '' })
  const [removing, setRemoving] = useState<ActivityEntry | null>(null)
  const closeEdit = useCallback(() => setEditing(null), [])
  const closeRemove = useCallback(() => setRemoving(null), [])

  const mine = useMemo(() => sortEntries(myEntries(entries)), [entries])
  const shown = useMemo(() => {
    if (filter === 'all') return mine
    if (filter === 'month') return mine.filter((e) => monthOf(e.date) === monthOf(today))
    const range = weekRange(today)
    return mine.filter((e) => e.date >= range.from && e.date <= range.to)
  }, [mine, filter, today])
  const days = useMemo(() => {
    const out: { day: string; items: ActivityEntry[] }[] = []
    for (const e of shown) {
      const last = out[out.length - 1]
      if (last && last.day === e.date) last.items.push(e)
      else out.push({ day: e.date, items: [e] })
    }
    return out
  }, [shown])

  const edit = (e: ActivityEntry) => {
    setDraft({ type: e.type, date: e.date, note: e.note })
    setEditing(e)
  }
  const saveEdit = async () => {
    if (!editing || !draftOk(draft, today)) return
    await zoneActions.updateActivity(editing.id, { type: draft.type, date: draft.date, note: draft.note })
    setEditing(null)
  }
  const current = FILTERS.find((f) => f.id === filter)!

  return (
    <div className="ac" data-activity-screen data-filter-now={filter}>
      <header className="ac-head">
        <div>
          <h1>הפעילות שלי</h1>
          <p>כל מה שנרשם, לפי תאריך. אפשר לעדכן או להסיר רשומה בכל זמן.</p>
        </div>
        <ActivityLogger />
      </header>

      <div className="ac-filter" role="group" aria-label="איזו תקופה להציג">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" data-filter={f.id} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>

      {shown.length > 0 && (
        <p className="ac-sum" data-activity-sum>
          <HowMany n={shown.length} /> {filter === 'week' ? 'השבוע' : filter === 'month' ? 'החודש' : 'בסך הכול'}
        </p>
      )}

      {days.length === 0 ? (
        <div className="ac-empty" data-activity-empty>
          <span aria-hidden>
            <CalendarCheck />
          </span>
          <p>{current.empty}</p>
        </div>
      ) : (
        <div className="ac-list">
          {days.map(({ day, items }) => (
            <section key={day} className="ac-day-group" data-day={day}>
              <h2>
                <DayLabel day={day} today={today} />
              </h2>
              <ul>
                {items.map((e) => {
                  const def = TYPES[e.type]
                  return (
                    <li key={e.id} className="ac-entry" data-entry={e.id} data-entry-type={e.type}>
                      <span className="ac-row-ico" aria-hidden>
                        <def.icon />
                      </span>
                      <div className="ac-entry-main">
                        <strong>{def.one}</strong>
                        {e.note && <span data-entry-note>{e.note}</span>}
                      </div>
                      <button type="button" className="ac-ico-btn" aria-label={`עריכת הרשומה: ${def.one}`} data-act="entry-edit" onClick={() => edit(e)}>
                        <Pencil aria-hidden />
                      </button>
                      <button type="button" className="ac-ico-btn is-danger" aria-label={`מחיקת הרשומה: ${def.one}`} data-act="entry-delete" onClick={() => setRemoving(e)}>
                        <Trash2 aria-hidden />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <Modal open={!!editing} onClose={closeEdit} title="עריכת רשומה">
        <div className="modal-body ac-sheet" data-activity="edit">
          <TypeGrid picked={draft.type} onPick={(t) => setDraft({ ...draft, type: t })} />
          {editing && <EntryFields key={editing.id} draft={draft} onChange={setDraft} today={today} showErrors />}
          <div className="ac-actions">
            <button type="button" className="btn btn-gold" data-act="edit-save" onClick={saveEdit}>
              <Check aria-hidden /> שמירה
            </button>
            <button type="button" className="btn btn-ghost" data-act="edit-cancel" onClick={() => setEditing(null)}>
              ביטול
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={!!removing} onClose={closeRemove} title="למחוק את הרשומה?">
        <div className="modal-body ac-sheet" data-activity="confirm">
          {removing && (
            <p className="ac-confirm-text">
              הרשומה "{TYPES[removing.type].one}" מתאריך <Num>{formatDay(removing.date)}</Num> תימחק. שאר הרשומות נשארות כמו שהן.
            </p>
          )}
          <div className="ac-actions">
            <button
              type="button"
              className="btn ac-danger"
              data-act="delete-yes"
              onClick={async () => {
                if (removing) await zoneActions.removeActivity(removing.id)
                setRemoving(null)
              }}
            >
              כן, למחוק
            </button>
            <button type="button" className="btn btn-ghost" data-act="delete-no" onClick={() => setRemoving(null)}>
              ביטול
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
