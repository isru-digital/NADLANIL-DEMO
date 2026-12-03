import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Calculator, Check, ChevronDown, CircleCheck, FlaskConical, HeartHandshake, Hourglass, MessageSquareText, Send, Target, TrendingUp } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../../config'
import { brokerById } from '../../data/demo'
import { Avatar, Modal } from '../../components/ui'
import { useActivity, usePlan, useTeam, useZone, useZoneIsDemo, zoneActions } from '../data/store'
import { ZONE } from '../zoneNav'
import { computePlan, formatNumber } from '../plan/planMath'
import type { PlanData, PlanResult } from '../plan/planMath'
import { DayLabel, Num, TYPES, WeekRows } from '../activity/Activity'
import { ACTIVITY_TYPES, GOAL_OF, addDays, countIn, dayKey, formatDay, inRange, sortEntries, weekRange, weekdayOf } from '../activity/activityMath'
import type { ActivityType } from '../activity/activityMath'
import { DEMO_PACE, GREEN_FROM, MESSAGE_MAX, YELLOW_FROM, cleanMessage, demoCounts, demoEntries, messageError, messagesTo, summarize, unreadFor, weekStatus } from './teamMath'
import type { Light, TeamMessage, WeekGoals, WeekStatus } from './teamMath'
import '../../styles/zone-team.css'

/**
 * "צוות" (prompt 20, Itzik 3.12.2026): the managers' screen. Every agent of the office with the progress of their
 * week against their own plan, an agent's card, and a short message from a manager to an agent.
 * The tone is support: the screen says "צריך חיזוק", and offers a message, never a blame.
 *
 * What a manager is shown of an agent: the plan (for reading only), the week's sums, and the week's records by day
 * and kind. Never the note the agent wrote, never the agent's CRM, never a client's name or phone.
 *
 * IMPORTANT, for the real server: as everywhere in the zone, the permissions here are in the interface only. A real
 * server must enforce them on its own side (who is a manager, whose data a manager may read, see roles.ts).
 */

const LIGHTS: Record<Light, { label: string; word: string; icon: LucideIcon }> = {
  green: { label: 'בקצב טוב', word: 'ירוק', icon: CircleCheck },
  yellow: { label: 'בדרך, עוד קצת', word: 'צהוב', icon: TrendingUp },
  red: { label: 'צריך חיזוק', word: 'אדום', icon: HeartHandshake },
  'no-plan': { label: 'עוד אין תוכנית', word: 'עוד אין תוכנית', icon: Target },
  'week-start': { label: 'השבוע התחיל', word: 'השבוע התחיל', icon: Hourglass },
  'no-goals': { label: 'אין יעדים שבועיים', word: 'אין יעדים שבועיים', icon: Target },
}
const SUMMARY_ORDER: Light[] = ['green', 'yellow', 'red', 'week-start', 'no-plan', 'no-goals']

type Entry = { id: string; type: ActivityType; date: string; createdAt: number }
export type TeamRow = {
  id: string
  name: string
  city: string
  avatar: string
  demo: boolean
  plan: PlanData | null
  goals: PlanResult | null
  counts: Record<ActivityType, number>
  status: WeekStatus
  /** the records of this week, with no note in them */
  entries: Entry[]
}

/** One figure after the point at most: "1.6". */
const round1 = (n: number) => formatNumber(Math.round(n * 10) / 10) || '0'

/**
 * Every agent of the office with their week. The agent who is signed in (in the demo: the example broker) is read
 * from their own plan and their own records; the invented agents get the week of their example pace (teamMath.ts).
 */
export function useTeamRows(): { rows: TeamRow[]; today: string; range: { from: string; to: string } } {
  const agents = useZone((d) => d.agents)
  const team = useTeam()
  const myPlan = usePlan()
  const { entries } = useActivity()
  const isDemo = useZoneIsDemo()
  const today = dayKey()
  return useMemo(() => {
    const range = weekRange(today)
    const weekday = weekdayOf(today)
    const days = Array.from({ length: weekday + 1 }, (_, i) => addDays(range.from, i))
    const me = brokerById(CURRENT_BROKER_ID)
    const people = [{ id: me.id, name: me.name, city: me.area, avatar: me.avatar, demo: isDemo }, ...agents.filter((a) => a.role === 'agent' && a.id !== me.id).map((a) => ({ id: a.id, name: a.name, city: a.city, avatar: '', demo: a.demo }))]
    const rows = people.map((p): TeamRow => {
      const mine = p.id === me.id
      const plan = mine ? myPlan : (team.plans[p.id] ?? null)
      const goals = plan?.done ? computePlan(plan.inputs) : null
      const weekly: WeekGoals | null = goals ? { meeting: goals.meetings.week, showing: goals.showings.week, deal: goals.deals.week, recruit: goals.recruits.week } : null
      // the manager is handed the day and the kind of a record, and nothing else of it
      const week = mine ? entries.filter((e) => e.agentId === p.id && inRange(e.date, range)) : demoEntries(p.id, demoCounts(weekly, weekday, DEMO_PACE[p.id]), days)
      const list: Entry[] = sortEntries(week as any).map((e) => ({ id: e.id, type: e.type, date: e.date, createdAt: e.createdAt }))
      const counts = countIn(week as any, range)
      return { ...p, plan: plan?.done ? plan : null, goals, counts, status: weekStatus({ planDone: !!goals, weekday, goals: weekly, counts }), entries: list }
    })
    return { rows, today, range }
  }, [agents, team, myPlan, entries, isDemo, today])
}

function LightPill({ light }: { light: Light }) {
  const def = LIGHTS[light]
  return (
    <em className="tm-pill" data-light={light}>
      <def.icon aria-hidden /> {def.label}
    </em>
  )
}

function DemoMark() {
  return (
    <em className="tm-demo" data-demo-agent>
      <FlaskConical aria-hidden /> דמו
    </em>
  )
}

/** The percent of the week against what was expected until today, with its bar. Grey states carry words instead. */
function Percent({ status, name }: { status: WeekStatus; name: string }) {
  if (status.percent === null)
    return (
      <p className="tm-none" data-team-none>
        {status.light === 'no-plan' ? 'התוכנית תופיע אחרי מילוי האשף. זה בסדר, אפשר להציע עזרה.' : 'בתוכנית אין יעד שבועי למדוד מולו.'}
      </p>
    )
  return (
    <div className="tm-pct" data-team-pct={status.percent}>
      <p>
        <Num className="tm-pct-num">{status.percent}%</Num> <span>מהצפוי עד היום</span>
      </p>
      <div className="tm-bar" role="progressbar" aria-label={`${name}: התקדמות מול הצפוי עד היום`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={status.percent} data-light={status.light}>
        <i style={{ transform: `scaleX(${status.percent / 100})` }} />
      </div>
    </div>
  )
}

/** "איך חישבנו": the formula, and the numbers of this agent, line by line. */
function HowPanel({ row, id }: { row: TeamRow; id: string }) {
  const { status } = row
  const counted = status.rows.filter((r) => r.counted)
  return (
    <div className="tm-how" id={id} data-team-how={row.id}>
      <p className="tm-how-formula" data-how="formula">
        הצפוי עד היום = היעד השבועי, כפול מספר הימים שעברו השבוע (<Num>{status.days}</Num> מתוך <Num>7</Num>, מיום ראשון ועד היום), חלקי <Num>7</Num>.
      </p>
      {status.light === 'no-plan' ? (
        <p data-how="no-plan">עוד אין תוכנית, ולכן אין מול מה לחשב. זה לא נספר כאדום.</p>
      ) : (
        <>
          <ul className="tm-how-rows">
            {status.rows.map((r) => (
              <li key={r.kind} data-how-row={r.kind} data-counted={r.counted ? 'yes' : 'no'}>
                <strong>{TYPES[r.kind].many}</strong>
                {r.counted ? (
                  <span>
                    יעד שבועי <Num>{formatNumber(r.goal)}</Num>, צפוי עד היום <Num>{round1(r.expected as number)}</Num>, נרשמו <Num>{r.count}</Num>: <Num className="tm-how-pct">{r.percent}%</Num>
                  </span>
                ) : (
                  <span>יעד שבועי 0, לא נכנס לחישוב</span>
                )}
              </li>
            ))}
          </ul>
          {status.percent !== null && (
            <p className="tm-how-avg" data-how="average">
              הממוצע של <Num>{status.counted}</Num> {status.counted === 1 ? 'סוג' : 'סוגים'}:{' '}
              <Num>
                ({counted.map((r) => r.percent).join(' + ')}) / {status.counted} = {status.percent}%
              </Num>
            </p>
          )}
          <p className="tm-how-note">כל סוג נספר עד 100%, גם כשנרשם יותר מהצפוי.</p>
          {status.light === 'week-start' ? (
            <p className="tm-how-note" data-how="week-start">
              בימים ראשון ושני השבוע רק התחיל, ולכן עוד לא מוצג צבע.
            </p>
          ) : (
            <p className="tm-how-note" data-how="scale">
              ירוק מ-<Num>{GREEN_FROM}%</Num>, צהוב מ-<Num>{YELLOW_FROM}%</Num> עד <Num>{GREEN_FROM - 1}%</Num>, אדום מתחת ל-<Num>{YELLOW_FROM}%</Num>.
            </p>
          )}
        </>
      )}
    </div>
  )
}

function AgentCard({ row }: { row: TeamRow }) {
  const [how, setHow] = useState(false)
  const id = useId()
  return (
    <li className="tm-card" data-agent={row.id} data-light={row.status.light}>
      <button type="button" className="tm-how-btn" aria-expanded={how} aria-controls={`${id}-how`} data-act="how" onClick={() => setHow(!how)}>
        <Calculator aria-hidden /> איך חישבנו <ChevronDown aria-hidden className="tm-chev" />
      </button>
      <Link to={`${ZONE}/team?agent=${row.id}`} className="tm-card-main" data-act="open-agent" aria-label={`לכרטיס של ${row.name}`}>
        <Avatar src={row.avatar} name={row.name} size={52} />
        <span className="tm-card-who">
          <strong>{row.name}</strong>
          <small>{row.city}</small>
        </span>
        <ArrowLeft aria-hidden className="tm-card-go" />
      </Link>
      <div className="tm-card-state">
        <LightPill light={row.status.light} />
        {row.demo && <DemoMark />}
      </div>
      <Percent status={row.status} name={row.name} />
      {how && <HowPanel row={row} id={`${id}-how`} />}
    </li>
  )
}

function Summary({ rows }: { rows: TeamRow[] }) {
  const sum = summarize(rows.map((r) => r.status.light))
  const parts = SUMMARY_ORDER.filter((l) => sum[l] > 0)
  return (
    <p className="tm-sum" data-team-sum aria-label="סיכום הצוות השבוע">
      {parts.map((l, i) => (
        <span key={l} data-sum={l} data-n={sum[l]}>
          <i className="tm-dot" data-light={l} aria-hidden />
          <Num>{sum[l]}</Num> {LIGHTS[l].word}
          {i < parts.length - 1 ? ', ' : ''}
        </span>
      ))}
    </p>
  )
}

// ------------------------------------------------------------------ "הודעה לסוכן"

function MessageModal({ row, open, onClose, onSent }: { row: TeamRow; open: boolean; onClose: () => void; onSent: () => void }) {
  const id = useId()
  const [text, setText] = useState('')
  const [tried, setTried] = useState(false)
  const today = dayKey()
  useEffect(() => {
    if (open) {
      setText('')
      setTried(false)
    }
  }, [open])
  const error = messageError(text)
  // a phone number or a message that is too long is said at once; an empty message only after a try to send
  const shown = error && (tried || cleanMessage(text).length > 0) ? error : null
  const left = MESSAGE_MAX - cleanMessage(text).length
  const send = async () => {
    setTried(true)
    if (error) return
    const sent = await zoneActions.sendTeamMessage({ toAgentId: row.id, text })
    if (sent) {
      onClose()
      onSent()
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="הודעה לסוכן" subtitle={`אל ${row.name}. ההודעה תופיע במסך הבית, עד הסימון "קראתי".`}>
      <div className="modal-body tm-msg" data-team="message">
        <label htmlFor={`${id}-text`}>ההודעה</label>
        <textarea
          id={`${id}-text`}
          className="tm-msg-text"
          rows={4}
          value={text}
          maxLength={MESSAGE_MAX + 40}
          data-msg-text
          aria-invalid={!!shown}
          aria-describedby={`${id}-help${shown ? ` ${id}-err` : ''}`}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="tm-msg-meta">
          <p className="tm-msg-help" id={`${id}-help`} data-msg-help>
            הודעה קצרה, עד <Num>{MESSAGE_MAX}</Num> תווים. בלי טלפונים ובלי פרטי לקוחות.
          </p>
          <p className="tm-msg-count" data-msg-count data-over={left < 0 ? 'yes' : 'no'}>
            <Num>
              {cleanMessage(text).length} / {MESSAGE_MAX}
            </Num>
          </p>
        </div>
        {shown && (
          <p className="tm-error" id={`${id}-err`} role="alert" data-msg-error>
            {shown}
          </p>
        )}
        <p className="tm-msg-date" data-msg-date>
          תאריך ההודעה: <Num>{formatDay(today)}</Num>
        </p>
        <div className="tm-actions">
          <button type="button" className="btn btn-gold" data-act="msg-send" onClick={send}>
            <Send aria-hidden /> שליחה
          </button>
          <button type="button" className="btn btn-ghost" data-act="msg-cancel" onClick={onClose}>
            ביטול
          </button>
        </div>
      </div>
    </Modal>
  )
}

function History({ messages }: { messages: TeamMessage[] }) {
  return (
    <section className="tm-sec" aria-labelledby="tm-history-h" data-team="history">
      <h2 id="tm-history-h">הודעות קודמות</h2>
      {messages.length === 0 ? (
        <p className="tm-quiet" data-history-empty>
          עוד לא נשלחה הודעה. מילה טובה או הצעה לעזרה יכולות להתחיל כאן.
        </p>
      ) : (
        <ul className="tm-history">
          {messages.map((m) => (
            <li key={m.id} data-msg={m.id} data-read={m.readAt === null ? 'no' : 'yes'}>
              <p>{m.text}</p>
              <small>
                <Num>{formatDay(m.date)}</Num>
                <em>
                  {m.readAt === null ? (
                    'ממתינה לקריאה'
                  ) : (
                    <>
                      <Check aria-hidden /> נקראה
                    </>
                  )}
                </em>
              </small>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// ------------------------------------------------------------------ the card of one agent

function AgentPage({ row, today }: { row: TeamRow; today: string }) {
  const team = useTeam()
  const [writing, setWriting] = useState(false)
  const [sent, setSent] = useState(false)
  const [how, setHow] = useState(false)
  const id = useId()
  const close = useCallback(() => setWriting(false), [])
  const done = useCallback(() => setSent(true), [])
  const messages = useMemo(() => messagesTo(team.messages, row.id), [team.messages, row.id])
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [row.id])
  const days = useMemo(() => {
    const out: { day: string; items: Entry[] }[] = []
    for (const e of row.entries) {
      const last = out[out.length - 1]
      if (last && last.day === e.date) last.items.push(e)
      else out.push({ day: e.date, items: [e] })
    }
    return out
  }, [row.entries])

  return (
    <div className="tm tm-agent" data-team-agent={row.id} data-light={row.status.light}>
      <Link to={`${ZONE}/team`} className="tm-back" data-act="team-back">
        <ArrowRight aria-hidden /> חזרה לצוות
      </Link>

      <header className="tm-agent-head">
        <Avatar src={row.avatar} name={row.name} size={72} ring />
        <div className="tm-agent-who">
          <h1>{row.name}</h1>
          <p>{row.city}</p>
          <div className="tm-card-state">
            <LightPill light={row.status.light} />
            {row.demo && <DemoMark />}
          </div>
        </div>
        <button type="button" className="btn btn-gold tm-write" data-act="msg-open" onClick={() => (setSent(false), setWriting(true))}>
          <MessageSquareText aria-hidden /> הודעה לסוכן
        </button>
      </header>
      {sent && (
        <p className="tm-sent" role="status" data-msg-sent>
          <Check aria-hidden /> ההודעה נשלחה, ותופיע במסך הבית של {row.name}.
        </p>
      )}

      <section className="tm-sec" aria-labelledby="tm-week-h" data-team="week">
        <div className="tm-sec-head">
          <h2 id="tm-week-h">השבוע</h2>
          <button type="button" className="tm-how-btn" aria-expanded={how} aria-controls={`${id}-how`} data-act="how" onClick={() => setHow(!how)}>
            <Calculator aria-hidden /> איך חישבנו <ChevronDown aria-hidden className="tm-chev" />
          </button>
        </div>
        <Percent status={row.status} name={row.name} />
        {how && <HowPanel row={row} id={`${id}-how`} />}
        {row.goals && <WeekRows counts={row.counts} goals={row.goals} />}
      </section>

      <section className="tm-sec" aria-labelledby="tm-plan-h" data-team="plan">
        <h2 id="tm-plan-h">התוכנית</h2>
        {row.plan && row.goals ? (
          <>
            <p className="tm-plan-line">
              יעד שנתי של <Num>₪{formatNumber(row.plan.inputs.annualIncome)}</Num>. היעדים השבועיים:
            </p>
            <ul className="tm-goals">
              {ACTIVITY_TYPES.map((t) => (
                <li key={t} data-goal={t}>
                  <Num>{formatNumber(row.goals![GOAL_OF[t]].week) || '0'}</Num>
                  <span>{TYPES[t].many}</span>
                </li>
              ))}
            </ul>
            <Link to={`${ZONE}/plan?agent=${row.id}`} className="tm-link" data-act="agent-plan">
              לתוכנית המלאה, לקריאה בלבד <ArrowLeft aria-hidden />
            </Link>
          </>
        ) : (
          <p className="tm-quiet" data-plan-none>
            עוד אין תוכנית. היא תופיע כאן אחרי מילוי האשף. אפשר להציע לשבת על זה יחד.
          </p>
        )}
      </section>

      <section className="tm-sec" aria-labelledby="tm-acts-h" data-team="activity">
        <h2 id="tm-acts-h">הפעילות של השבוע</h2>
        <p className="tm-sec-lead">לפי תאריך וסוג. ההערות של הסוכן ופרטי הלקוחות לא מוצגים כאן.</p>
        {days.length === 0 ? (
          <p className="tm-quiet" data-acts-empty>
            השבוע עוד לא נרשמה פעילות.
          </p>
        ) : (
          <div className="tm-days">
            {days.map(({ day, items }) => (
              <div key={day} className="tm-day" data-day={day}>
                <h3>
                  <DayLabel day={day} today={today} />
                </h3>
                <ul>
                  {items.map((e) => {
                    const def = TYPES[e.type]
                    return (
                      <li key={e.id} data-team-entry={e.type}>
                        <span className="tm-ico" aria-hidden>
                          <def.icon />
                        </span>
                        {def.one}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <History messages={messages} />
      <MessageModal row={row} open={writing} onClose={close} onSent={done} />
    </div>
  )
}

// ------------------------------------------------------------------ the screen

export default function TeamScreen() {
  const { rows, today, range } = useTeamRows()
  const [params] = useSearchParams()
  const picked = rows.find((r) => r.id === params.get('agent'))
  if (picked) return <AgentPage key={picked.id} row={picked} today={today} />
  return (
    <div className="tm" data-team-screen>
      <header className="tm-head">
        <h1>צוות</h1>
        <p>
          ההתקדמות של השבוע מול התוכנית של כל סוכן, מיום ראשון <Num>{formatDay(range.from, false)}</Num> עד שבת <Num>{formatDay(range.to, false)}</Num>. המטרה: לראות למי כדאי להציע עזרה.
        </p>
        <Summary rows={rows} />
      </header>
      <ul className="tm-grid">
        {rows.map((r) => (
          <AgentCard key={r.id} row={r} />
        ))}
      </ul>
    </div>
  )
}

// ------------------------------------------------------------------ the agent's home: a message from the office

/**
 * The small card on the agent's home: the messages that were written to THIS agent and were not marked "קראתי".
 * A message to another agent never reaches here (teamMath.ts, unreadFor).
 */
export function OfficeNotes() {
  const team = useTeam()
  const waiting = useMemo(() => unreadFor(team.messages, CURRENT_BROKER_ID), [team.messages])
  if (waiting.length === 0) return null
  return (
    <section className="tm-notes" aria-label="הודעות מהמשרד" data-office-notes>
      {waiting.map((m) => (
        <article key={m.id} className="tm-note" data-note={m.id}>
          <span className="tm-ico" aria-hidden>
            <MessageSquareText />
          </span>
          <div className="tm-note-main">
            <h2>
              הודעה מהמשרד <Num>{formatDay(m.date)}</Num>
            </h2>
            <p>{m.text}</p>
          </div>
          <button type="button" className="btn btn-ghost tm-read" data-act="note-read" onClick={() => zoneActions.markMessageRead(m.id, CURRENT_BROKER_ID)}>
            <Check aria-hidden /> קראתי
          </button>
        </article>
      ))}
    </section>
  )
}
