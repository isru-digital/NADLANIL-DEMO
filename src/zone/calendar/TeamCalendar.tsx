import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarPlus, Check, FlaskConical } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../../config'
import { brokerById } from '../../data/demo'
import { Avatar } from '../../components/ui'
import { useCalendar, useZone, useZoneIsDemo } from '../data/store'
import { Num } from '../activity/Activity'
import { addDays, dayName, demoMeetings, formatDay, isDayKey, nowOf, sortMeetings, weekDays, weekStart } from './calendarMath'
import type { Meeting } from './calendarMath'
import { MeetingEditor, MeetingItem, RemoveMeeting, WeekNav, useNow } from './Calendar'

/**
 * "יומן צוות" (prompt 21, Itzik 3.12.2026): the managers' screen. One week of the whole team, the meetings grouped
 * by agent. A manager is shown the kind of a meeting, its day, its hours and its place or neighbourhood, and never
 * the note the agent wrote: the list this screen works with does not hold the notes at all (see `forManager`).
 * A manager can set "פגישה עם המשרד" for an agent, and it shows in that agent's own calendar.
 *
 * Prompt 49: chips above the list show one agent or everybody, and inside an agent's card the meetings sit under the
 * day they are on. The days with no meeting are folded into one short line.
 *
 * IMPORTANT, for the real server: as everywhere in the zone, this is the interface only. A real server must hand a
 * manager the meetings WITHOUT the notes, and must check by itself who may write into whose calendar (see roles.ts).
 */

/** What a manager is handed of a meeting: everything but the agent's note. */
const forManager = (m: Meeting): Meeting => ({ ...m, note: '' })

type Person = { id: string; name: string; city: string; avatar: string; demo: boolean }
type Row = Person & { meetings: Meeting[] }

/** Every agent of the office with their meetings of one week. The invented agents get the example week of the demo. */
function useTeamWeek(day: string): Row[] {
  const agents = useZone((d) => d.agents)
  const { meetings } = useCalendar()
  const isDemo = useZoneIsDemo()
  return useMemo(() => {
    const from = weekStart(day)
    const to = addDays(from, 6)
    const me = brokerById(CURRENT_BROKER_ID)
    const people: Person[] = [{ id: me.id, name: me.name, city: me.area, avatar: me.avatar, demo: isDemo }, ...agents.filter((a) => a.role === 'agent' && a.id !== me.id).map((a) => ({ id: a.id, name: a.name, city: a.city, avatar: '', demo: a.demo }))]
    return people.map((p) => {
      const kept = meetings.filter((m) => m.agentId === p.id && m.date >= from && m.date <= to)
      const example = p.id === me.id ? [] : demoMeetings(p.id, from)
      return { ...p, meetings: sortMeetings([...example, ...kept]).map(forManager) }
    })
  }, [agents, meetings, isDemo, day])
}

export default function TeamCalendarScreen() {
  const now = useNow()
  const today = now.day
  const [params, setParams] = useSearchParams()
  const asked = params.get('day')
  const day = isDayKey(asked) ? asked : today
  const setDay = useCallback((d: string) => setParams(weekStart(d) === weekStart(nowOf().day) ? {} : { day: d }, { replace: true }), [setParams])
  const rows = useTeamWeek(day)
  const { meetings } = useCalendar()

  const [setting, setSetting] = useState<Person | null>(null)
  const [open, setOpen] = useState(false)
  const [removing, setRemoving] = useState<Meeting | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const close = useCallback(() => setOpen(false), [])
  const closeRemove = useCallback(() => setRemoving(null), [])
  // the chip that was picked: one agent, or everybody. An agent that is no longer in the team falls back to everybody
  const [who, setWho] = useState('all')
  const shown = who !== 'all' && rows.some((r) => r.id === who) ? rows.filter((r) => r.id === who) : rows
  const picked = shown.length === rows.length ? 'all' : who
  const week = weekDays(day)
  const total = shown.reduce((n, r) => n + r.meetings.length, 0)
  // a new meeting opens on today when this week is shown, and on that week's Sunday otherwise
  const startDay = weekStart(day) === weekStart(today) ? today : weekStart(day)
  const kept = useMemo(() => new Set(meetings.map((m) => m.id)), [meetings])
  const sizeOf = (m: Meeting | null) => (m?.seriesId ? meetings.filter((x) => x.seriesId === m.seriesId).length : 1)

  return (
    <div className="cl cl-team" data-team-calendar>
      <header className="cl-head">
        <div>
          <h1>יומן צוות</h1>
          <p>הפגישות של כל הצוות בשבוע אחד, לפי סוכן: סוג, יום, שעה ומקום. ההערות של הסוכנים לא מוצגות כאן.</p>
        </div>
      </header>

      {status && (
        <p className="cl-status" role="status" data-meet-status>
          <Check aria-hidden /> {status}
        </p>
      )}

      <section className="cl-week" aria-label="השבוע">
        <WeekNav day={day} today={today} onDay={setDay} />
        <p className="cl-team-sum" data-team-cal-sum data-n={total}>
          {total === 0 ? (
            'אין פגישות בשבוע הזה.'
          ) : total === 1 ? (
            'פגישה אחת בשבוע הזה.'
          ) : (
            <>
              <Num>{total}</Num> פגישות בשבוע הזה.
            </>
          )}
        </p>
      </section>

      <div className="cl-filter" role="group" aria-label="סינון לפי סוכן" data-cal-filter={picked}>
        <button type="button" className="cl-fchip" aria-pressed={picked === 'all'} data-filter="all" onClick={() => setWho('all')}>
          הכול
        </button>
        {rows.map((r) => (
          <button key={r.id} type="button" className="cl-fchip" aria-pressed={picked === r.id} data-filter={r.id} onClick={() => setWho(r.id)}>
            {r.name}
          </button>
        ))}
      </div>

      <ul className="cl-agents">
        {shown.map((r) => (
          <li key={r.id} className="cl-agent" data-cal-agent={r.id} data-count={r.meetings.length}>
            <header className="cl-agent-head">
              <Avatar src={r.avatar} name={r.name} size={48} />
              <span className="cl-agent-who">
                <strong>{r.name}</strong>
                <small>{r.city}</small>
              </span>
              {r.demo && (
                <em className="cl-tag is-demo" data-demo-agent>
                  <FlaskConical aria-hidden /> דמו
                </em>
              )}
            </header>
            {r.meetings.length === 0 ? (
              <p className="cl-quiet" data-agent-empty>
                אין פגישות ביומן בשבוע הזה.
              </p>
            ) : (
              <>
                {week
                  .filter((d) => r.meetings.some((m) => m.date === d))
                  .map((d) => (
                    <section key={d} className="cl-dayg" data-cal-day={d}>
                      <h3>
                        {dayName(d)} <Num>{formatDay(d, false)}</Num>
                      </h3>
                      <ul className="cl-items">
                        {r.meetings
                          .filter((m) => m.date === d)
                          .map((m) => (
                            // only a meeting the office itself set, and that is really kept, can be removed from here
                            <MeetingItem key={m.id} m={m} now={now} viewer="manager" withDay dayQuiet actions={m.byManager && kept.has(m.id) ? { onRemove: setRemoving } : {}} />
                          ))}
                      </ul>
                    </section>
                  ))}
                {week.some((d) => !r.meetings.some((m) => m.date === d)) && (
                  <p className="cl-dayg-none" data-empty-days={week.filter((d) => !r.meetings.some((m) => m.date === d)).length}>
                    בלי פגישות:{' '}
                    {week
                      .filter((d) => !r.meetings.some((m) => m.date === d))
                      .map((d) => dayName(d))
                      .join(', ')}
                  </p>
                )}
              </>
            )}
            <button type="button" className="btn btn-ghost cl-office" data-act="office-new" onClick={() => (setStatus(null), setSetting(r), setOpen(true))}>
              <CalendarPlus aria-hidden /> קביעת פגישה עם המשרד
            </button>
          </li>
        ))}
      </ul>

      <MeetingEditor open={open} onClose={close} editing={null} day={startDay} agentId={setting?.id ?? ''} manager={{ agentName: setting?.name ?? '' }} onSaved={(text) => setStatus(`${text}. אפשר לראות ביומן של ${setting?.name ?? ''}.`)} />
      <RemoveMeeting m={removing} seriesSize={sizeOf(removing)} onClose={closeRemove} onDone={setStatus} />
    </div>
  )
}
