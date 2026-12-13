import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Ban, BellRing, CalendarClock, CheckCheck, ChevronLeft, MessageSquareText, PackagePlus, Target, TriangleAlert } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../../config'
import { brokerById } from '../../data/demo'
import { useCalendar, usePlan, useQuota, useTeam, useZone, zoneActions } from '../data/store'
import { useRole } from '../roles'
import { ZONE } from '../zoneNav'
import { DayLabel, Num } from '../activity/Activity'
import { dayKey } from '../activity/activityMath'
import { MT, useNow } from '../calendar/Calendar'
import { addDays, meetingsOn, nextMeeting, whenOf } from '../calendar/calendarMath'
import type { Meeting, Now } from '../calendar/calendarMath'
import { messagesTo } from '../team/teamMath'
import { PUSH_LATER, alertText, alertsOf, balanceOf, stateOf } from '../quota/quotaMath'
import type { AlertKind } from '../quota/quotaMath'
import '../../styles/zone-quota.css'

/**
 * "התראות" (prompt 45, Itzik 13.12.2026): the whole screen of the alerts, in place of the "בקרוב" page.
 *
 * Nothing new is kept and nothing leaves the browser. Everything here is read from what the zone already has:
 *   the agent    the four alerts of the bell (few ads, the quota ran out, ads were given, a message from the office),
 *                and the reminders of the calendar: the next meeting, and the first meeting of tomorrow.
 *   a manager    what can be counted from the data: an agent whose quota is about to run out (or ran out), and an
 *                agent with no plan yet.
 *
 * What was decided with Itzik:
 *   1. "סימון הכול כנקרא" marks the message from the office as read too, so the red dot leaves the bell.
 *   2. A reminder of a meeting has no "unread" mark and does not light the dot. It is counted again every time, so
 *      once the meeting passed it is gone by itself.
 *   3. A manager's alert has no "unread" mark either: the dot of the manager's bell is on while one is active.
 * The data keeps its shape (no new field, the version stays as it is).
 */

const ME = CURRENT_BROKER_ID

// ------------------------------------------------------------------ the reminders of the calendar

/** `where` is the small line under the words: the screen the reminder comes from and leads to. */
export type Reminder = { id: string; title: string; where: string }
const FROM_CALENDAR = 'יומן ופגישות'

/** The words of "הפגישה הבאה": "היום 21:30, הצגת נכס". */
function nextWords(m: Meeting, now: Now): string {
  const w = whenOf(m, now)
  const when = w.kind === 'now' ? `עכשיו, עד ${w.time}` : `${w.word}${w.date ? `, ${w.date}` : ''} ${w.time}`
  return `הפגישה הבאה: ${when}, ${MT[m.type].label}`
}

/**
 * The reminders of the agent who is signed in, from the calendar as it is at this moment: the next meeting that did
 * not end yet, and the first meeting of tomorrow when it is another one. A meeting that passed is never here.
 */
export function useReminders(): Reminder[] {
  const { meetings } = useCalendar()
  const now = useNow()
  return useMemo(() => {
    const out: Reminder[] = []
    const next = nextMeeting(meetings, ME, now)
    if (next) out.push({ id: `next-${next.id}`, title: nextWords(next, now), where: FROM_CALENDAR })
    const tomorrow = meetingsOn(meetings, ME, addDays(now.day, 1))[0]
    if (tomorrow && tomorrow.id !== next?.id) out.push({ id: `tomorrow-${tomorrow.id}`, title: `פגישה מחר ב-${tomorrow.start}`, where: FROM_CALENDAR })
    return out
  }, [meetings, now])
}

// ------------------------------------------------------------------ what a manager is told

export type TeamAlert = { id: string; kind: 'low' | 'out' | 'plan'; title: string; text: string; to: string }

const ORDER: Record<TeamAlert['kind'], number> = { out: 0, low: 1, plan: 2 }

/** Counted from the quotas and the plans as they are now: nothing is kept, so an alert leaves once its reason does. */
export function useTeamAlerts(): TeamAlert[] {
  const agents = useZone((d) => d.agents)
  const quota = useQuota()
  const team = useTeam()
  const myPlan = usePlan()
  return useMemo(() => {
    const me = brokerById(ME)
    const people = [{ id: me.id, name: me.name }, ...agents.filter((a) => a.role === 'agent' && a.id !== me.id).map((a) => ({ id: a.id, name: a.name }))]
    const out: TeamAlert[] = []
    for (const p of people) {
      const b = balanceOf(quota.moves, p.id)
      const state = stateOf(b.left)
      // an agent who was never given ads has no quota to run out
      if (b.granted > 0 && state !== 'ok') out.push({ id: `quota-${p.id}`, kind: state, title: `${p.name}: ${alertText({ kind: state, amount: b.left })}`, text: 'מכסת מודעות', to: `${ZONE}/quotas` })
      const done = p.id === me.id ? myPlan.done : !!team.plans[p.id]?.done
      if (!done) out.push({ id: `plan-${p.id}`, kind: 'plan', title: `${p.name}: עדיין אין תוכנית`, text: 'התוכנית של הסוכן', to: `${ZONE}/team?agent=${p.id}` })
    }
    return out.sort((a, b) => ORDER[a.kind] - ORDER[b.kind])
  }, [agents, quota.moves, team.plans, myPlan.done])
}

/** The dot of the manager's bell: on while an alert is active. */
export function TeamAlertsDot() {
  const n = useTeamAlerts().length
  if (n === 0) return null
  return (
    <>
      <i className="zb-dot" aria-hidden data-bell-dot />
      <span className="zb-sr">יש התראות</span>
    </>
  )
}

// ------------------------------------------------------------------ the screen

type Item = { id: string; kind: AlertKind | 'message'; title: string; text: string; date: string; createdAt: number; read: boolean }

const ICON: Record<Item['kind'] | 'meeting' | 'plan', LucideIcon> = { low: TriangleAlert, out: Ban, grant: PackagePlus, message: MessageSquareText, meeting: CalendarClock, plan: Target }

/** The hour an alert was written, when it was written on the day it is for. An example of the demo has no hour. */
function clockOf(createdAt: number, date: string): string | null {
  if (createdAt < 1e11) return null
  const d = new Date(createdAt)
  if (dayKey(d) !== date) return null
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function Row({ kind, title, text, time, unread, attrs, onClick }: { kind: keyof typeof ICON; title: string; text?: string; time?: ReactNode; unread?: boolean; attrs: Record<string, string>; onClick: () => void }) {
  const Icon = ICON[kind]
  return (
    <li>
      <button type="button" className="za-item" data-kind={kind} data-read={unread ? 'no' : 'yes'} {...attrs} onClick={onClick}>
        <span className="za-ico" aria-hidden>
          <Icon />
        </span>
        <span className="za-main">
          <strong>{title}</strong>
          {text && <span className="za-text">{text}</span>}
          {time && <small>{time}</small>}
        </span>
        {unread ? (
          <>
            <i className="za-new" aria-hidden data-unread-mark />
            <span className="zb-sr">לא נקראה</span>
          </>
        ) : (
          <ChevronLeft className="za-go" aria-hidden />
        )}
      </button>
    </li>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <div className="za-empty" data-alerts-empty>
      <span aria-hidden>
        <BellRing />
      </span>
      <p>{text}</p>
    </div>
  )
}

function AgentAlerts() {
  const quota = useQuota()
  const team = useTeam()
  const reminders = useReminders()
  const navigate = useNavigate()
  const today = dayKey()

  const items = useMemo<Item[]>(() => {
    const ads: Item[] = alertsOf(quota.alerts, ME).map((a) => ({ id: a.id, kind: a.kind, title: alertText(a), text: '', date: a.date, createdAt: a.createdAt, read: a.readAt !== null }))
    const notes: Item[] = messagesTo(team.messages, ME).map((m) => ({ id: m.id, kind: 'message', title: 'הודעה מהמשרד', text: m.text, date: m.date, createdAt: m.createdAt, read: m.readAt !== null }))
    return [...ads, ...notes].sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.createdAt - a.createdAt))
  }, [quota.alerts, team.messages])
  const unread = items.filter((i) => !i.read)

  const yesterday = addDays(today, -1)
  const groups = [
    { id: 'today', title: 'היום', rows: items.filter((i) => i.date >= today) },
    { id: 'yesterday', title: 'אתמול', rows: items.filter((i) => i.date === yesterday) },
    { id: 'earlier', title: 'קודם', rows: items.filter((i) => i.date < yesterday) },
  ]

  const open = (item: Item) => {
    if (item.kind === 'message') {
      // as in the bell: the message's card waits on the home, and "קראתי" there marks it
      navigate(ZONE)
      return
    }
    zoneActions.markAlertRead(item.id, ME)
    navigate(`${ZONE}/listings`)
  }
  const readAll = async () => {
    for (const i of unread) {
      if (i.kind === 'message') await zoneActions.markMessageRead(i.id, ME)
      else await zoneActions.markAlertRead(i.id, ME)
    }
  }

  const nothing = items.length === 0 && reminders.length === 0
  return (
    <section className="za" data-alerts-screen="agent" data-unread={unread.length}>
      <header className="za-head">
        <div>
          <h1>התראות</h1>
          <p>מה שדורש תשומת לב, במקום אחד.</p>
        </div>
        {unread.length > 0 && (
          <button type="button" className="btn btn-ghost za-all" data-act="alerts-read-all" onClick={readAll}>
            <CheckCheck aria-hidden /> סימון הכול כנקרא
          </button>
        )}
      </header>
      {nothing ? (
        <Empty text="שקט כאן כרגע. כשיהיה משהו שכדאי לדעת, הוא יחכה לך כאן." />
      ) : (
        groups.map((g) => {
          const withReminders = g.id === 'today' ? reminders : []
          if (g.rows.length === 0 && withReminders.length === 0) return null
          return (
            <section key={g.id} className="za-group" data-group={g.id} aria-label={g.title}>
              <h2>{g.title}</h2>
              <ul className="za-list">
                {withReminders.map((r) => (
                  <Row key={r.id} kind="meeting" title={r.title} time={r.where} attrs={{ 'data-remind': r.id }} onClick={() => navigate(`${ZONE}/calendar`)} />
                ))}
                {g.rows.map((item) => {
                  const clock = clockOf(item.createdAt, item.date)
                  return <Row key={item.id} kind={item.kind} title={item.title} text={item.text} time={g.id !== 'earlier' && clock ? <Num>{clock}</Num> : <DayLabel day={item.date} today={today} />} unread={!item.read} attrs={{ 'data-alert': item.id }} onClick={() => open(item)} />
                })}
              </ul>
            </section>
          )
        })
      )}
      <p className="za-later" data-alerts-later>
        {PUSH_LATER}
      </p>
    </section>
  )
}

function ManagerAlerts() {
  const alerts = useTeamAlerts()
  const navigate = useNavigate()
  return (
    <section className="za" data-alerts-screen="manager" data-active={alerts.length}>
      <header className="za-head">
        <div>
          <h1>התראות</h1>
          <p>מה שדורש תשומת לב, במקום אחד.</p>
        </div>
      </header>
      {alerts.length === 0 ? (
        <Empty text="הכול מסודר בצוות. כשמשהו ידרוש תשומת לב, הוא יופיע כאן." />
      ) : (
        <section className="za-group" data-group="now" aria-label="התראות הצוות">
          <ul className="za-list">
            {alerts.map((a) => (
              <Row key={a.id} kind={a.kind} title={a.title} text={a.text} attrs={{ 'data-team-alert': a.id }} onClick={() => navigate(a.to)} />
            ))}
          </ul>
        </section>
      )}
      <p className="za-later" data-alerts-later>
        {PUSH_LATER}
      </p>
    </section>
  )
}

export default function AlertsScreen() {
  const { role } = useRole()
  return role === 'manager' ? <ManagerAlerts /> : <AgentAlerts />
}
