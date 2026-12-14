import { useId, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Calculator, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, HeartHandshake, Hourglass, Printer, Target, TrendingUp } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../../config'
import { useActivity, usePlan } from '../data/store'
import { ZONE } from '../zoneNav'
import { computePlan, formatNumber } from '../plan/planMath'
import { GOAL_OF, dayKey, monthOf } from '../activity/activityMath'
import { ActivityLogger, Num, TYPES } from '../activity/Activity'
import { GREEN_FROM, KINDS, START_DAYS, YELLOW_FROM, addMonths, canGoNext, countMonth, monthLabel, monthStatus, round1, shownMonth } from './reportMath'
import type { Light, MonthGoals, MonthStatus, StatusRow } from './reportMath'
import '../../styles/zone-report.css'

/**
 * "דוח חודשי" (prompt 24, Itzik 4.12.2026): what the agent wrote in a month, against the monthly goals of their own
 * plan. The tone is encouragement and help, not supervision: under 50% the words are "צריך חיזוק", never a blame.
 *
 * The screen reads, and keeps nothing: the plan and the records of "הפעילות שלי" come through the zone's one data
 * layer (zone/data/store.ts), and every number is worked out on the spot (report/reportMath.ts). It shows numbers
 * only: never a record's note, a client's name or phone, a sum of money, the income goal or the average commission.
 * Nothing is sent from here. Prompt 48: the report can be printed (or saved as a PDF) by the browser itself.
 *
 * It is the agent's own screen. A manager is not shown it (see ZoneScreens.tsx and zoneNav.ts).
 * IMPORTANT, for the real server: as everywhere in the zone, the permissions in this demo are in the interface only.
 * A real server must enforce them on its own side, and hand this report only to the agent it belongs to (roles.ts).
 */

const LIGHTS: Record<Light, { label: string; line: string; icon: LucideIcon }> = {
  green: { label: 'בקצב טוב', line: 'יפה מאוד. הקצב מול היעד טוב.', icon: CircleCheck },
  yellow: { label: 'בדרך, עוד קצת', line: 'בדרך הנכונה. עוד קצת, וזה שם.', icon: TrendingUp },
  red: { label: 'צריך חיזוק', line: 'כאן כדאי חיזוק. כל רישום קטן מקרב ליעד.', icon: HeartHandshake },
  'no-plan': { label: 'עוד אין תוכנית', line: 'עוד אין תוכנית, ולכן אין יעד חודשי למדוד מולו. בונים תוכנית בכמה דקות, והדוח מתמלא.', icon: Target },
  'month-start': { label: 'החודש התחיל', line: 'החודש רק התחיל, ועוד מוקדם למדוד. האחוז מופיע בלי צבע.', icon: Hourglass },
  'no-goals': { label: 'אין יעדים חודשיים', line: 'בתוכנית אין יעד חודשי למדוד מולו.', icon: Target },
}

const RING = 2 * Math.PI * 52

/** The month's percent as a ring. The grey states carry their sign instead of a number, or a number without a colour. */
function Ring({ status }: { status: MonthStatus }) {
  const def = LIGHTS[status.light]
  const p = status.percent
  return (
    <div className="rp-ring" data-light={status.light} data-report-ring={p ?? ''}>
      <svg viewBox="0 0 120 120" aria-hidden>
        <circle className="rp-ring-track" cx="60" cy="60" r="52" />
        {p !== null && <circle className="rp-ring-fill" cx="60" cy="60" r="52" strokeDasharray={RING} strokeDashoffset={RING * (1 - p / 100)} />}
      </svg>
      {p !== null ? (
        <p className="rp-ring-num" role="img" aria-label={`${p} אחוז מהצפוי`}>
          <Num>{p}%</Num>
        </p>
      ) : (
        <span className="rp-ring-ico" aria-hidden>
          <def.icon />
        </span>
      )}
    </div>
  )
}

/** One kind of activity in the month: how many were written, the monthly goal, and what was expected until today. */
function KindCard({ row, status }: { row: StatusRow; status: MonthStatus }) {
  const def = TYPES[row.kind]
  // a kind's own bar takes a colour only on a day that shows colours
  const light = row.percent === null ? 'none' : status.light === 'month-start' ? 'month-start' : row.percent >= GREEN_FROM ? 'green' : row.percent >= YELLOW_FROM ? 'yellow' : 'red'
  return (
    <li className="rp-kind" data-kind={row.kind} data-count={row.count} data-goal={row.goal ?? ''} data-expected={row.expected === null ? '' : round1(row.expected)} data-percent={row.percent ?? ''} data-kind-light={light}>
      <header className="rp-kind-head">
        <span className="rp-kind-ico" aria-hidden>
          <def.icon />
        </span>
        <h3>{def.many}</h3>
      </header>
      <p className="rp-kind-count">
        <Num className="rp-big">{row.count}</Num>
        <span>{row.count === 1 ? 'נרשם בחודש' : 'נרשמו בחודש'}</span>
      </p>
      {row.counted ? (
        <>
          <dl className="rp-kind-facts">
            <div>
              <dt>יעד חודשי</dt>
              <dd data-kind-goal>
                <Num>{formatNumber(row.goal)}</Num>
              </dd>
            </div>
            <div>
              <dt>{status.ended ? 'צפוי בחודש' : 'צפוי עד היום'}</dt>
              <dd data-kind-expected>
                <Num>{formatNumber(round1(row.expected as number))}</Num>
              </dd>
            </div>
          </dl>
          <div className="rp-kind-bar">
            <div className="rp-bar" role="progressbar" aria-label={`${def.many}: מה שנרשם מול הצפוי`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={row.percent as number} data-light={light}>
              <i style={{ transform: `scaleX(${(row.percent as number) / 100})` }} />
            </div>
            <Num className="rp-kind-pct">{row.percent}%</Num>
          </div>
        </>
      ) : (
        <p className="rp-kind-none" data-kind-nogoal>
          {status.light === 'no-plan' ? 'היעד יופיע אחרי בניית התוכנית' : 'אין יעד חודשי בתוכנית'}
        </p>
      )}
    </li>
  )
}

/** "איך חישבנו": the formula in words, and the numbers of the agent in the month that is shown, line by line. */
function HowPanel({ status, id, label }: { status: MonthStatus; id: string; label: string }) {
  const counted = status.rows.filter((r) => r.counted)
  return (
    <div className="rp-how" id={id} data-report-how>
      <p data-how="goal">
        היעד החודשי הוא היעד השנתי שבתוכנית, חלקי <Num>12</Num>. הוא נלקח מהתוכנית כמו שהוא.
      </p>
      {status.ended ? (
        <p className="rp-how-formula" data-how="formula-ended">
          {label} כבר הסתיים, ולכן הצפוי הוא היעד החודשי המלא.
        </p>
      ) : (
        <p className="rp-how-formula" data-how="formula">
          הצפוי עד היום = היעד החודשי, כפול מספר הימים שעברו בחודש (<Num>{status.days}</Num> מתוך <Num>{status.daysInMonth}</Num>, מה-<Num>1</Num> ועד היום), חלקי <Num>{status.daysInMonth}</Num>.
        </p>
      )}
      {status.light === 'no-plan' ? (
        <p data-how="no-plan">עוד אין תוכנית, ולכן אין מול מה לחשב. זה לא נספר ככתום.</p>
      ) : (
        <>
          <ul className="rp-how-rows">
            {status.rows.map((r) => (
              <li key={r.kind} data-how-row={r.kind} data-counted={r.counted ? 'yes' : 'no'}>
                <strong>{TYPES[r.kind].many}</strong>
                {r.counted ? (
                  <span>
                    יעד חודשי <Num>{formatNumber(r.goal)}</Num>, {status.ended ? 'צפוי בחודש' : 'צפוי עד היום'} <Num>{formatNumber(round1(r.expected as number))}</Num>, נרשמו <Num>{r.count}</Num>: <Num className="rp-how-pct">{r.percent}%</Num>
                  </span>
                ) : (
                  <span>
                    נרשמו <Num>{r.count}</Num>. אין יעד חודשי, ולכן לא נכנס לחישוב.
                  </span>
                )}
              </li>
            ))}
          </ul>
          {status.percent !== null && (
            <p className="rp-how-avg" data-how="average">
              הממוצע של <Num>{status.counted}</Num> {status.counted === 1 ? 'סוג' : 'סוגים'}:{' '}
              <Num>
                ({counted.map((r) => r.percent).join(' + ')}) / {status.counted} = {status.percent}%
              </Num>
            </p>
          )}
          <p className="rp-how-note">כל סוג נספר עד 100%, גם כשנרשם יותר מהצפוי.</p>
          {status.light === 'month-start' ? (
            <p className="rp-how-note" data-how="month-start">
              ב-<Num>1</Num> וב-<Num>{START_DAYS}</Num> לחודש החודש רק התחיל, ולכן עוד לא מוצג צבע.
            </p>
          ) : (
            <p className="rp-how-note" data-how="scale">
              ירוק מ-<Num>{GREEN_FROM}%</Num>, צהוב מ-<Num>{YELLOW_FROM}%</Num> עד <Num>{GREEN_FROM - 1}%</Num>, כתום מתחת ל-<Num>{YELLOW_FROM}%</Num>.
            </p>
          )}
        </>
      )}
      <p className="rp-how-note" data-how="plan-now">
        היעדים הם לפי התוכנית השמורה היום, גם כשמוצג חודש קודם. נספרים רק רישומים מ"הפעילות שלי".
      </p>
    </div>
  )
}

export default function ReportScreen() {
  const { entries } = useActivity()
  const plan = usePlan()
  const [params, setParams] = useSearchParams()
  const [how, setHow] = useState(false)
  const id = useId()

  // the month is read from the day key of today, by the clock of whoever is looking. Never from UTC
  const today = dayKey()
  const current = monthOf(today)
  const month = shownMonth(params.get('m'), current)
  const label = monthLabel(month)

  const goals = useMemo<MonthGoals | null>(() => {
    if (!plan.done) return null
    // the goal for a month is the one the plan already holds (a year / 12). It is not worked out again here
    const result = computePlan(plan.inputs)
    return { meeting: result[GOAL_OF.meeting].month, showing: result[GOAL_OF.showing].month, deal: result[GOAL_OF.deal].month, recruit: result[GOAL_OF.recruit].month }
  }, [plan])
  const status = useMemo(() => monthStatus({ planDone: plan.done, goals, counts: countMonth(entries, month, CURRENT_BROKER_ID, monthOf), month, today }), [plan.done, goals, entries, month, today])

  const go = (to: string) => setParams(to === current ? {} : { m: to }, { replace: true })
  const next = canGoNext(month, current)
  const def = LIGHTS[status.light]

  return (
    <div className="rp" data-report-screen data-month={month} data-light={status.light} data-percent={status.percent ?? ''} data-total={status.total}>
      <header className="rp-head">
        <h1>דוח חודשי</h1>
        <p>מה נרשם בחודש, מול היעד החודשי שבתוכנית.</p>
        {/* prompt 48: printing is the browser's own (it also saves a PDF). Nothing is sent, and no server is asked */}
        <button type="button" className="rp-print" data-act="print" onClick={() => window.print()}>
          <Printer aria-hidden /> הדפסה או שמירה כ-PDF
        </button>
      </header>

      <nav className="rp-month" aria-label="בחירת חודש">
        <button type="button" className="rp-step" data-act="month-prev" aria-label={`לחודש הקודם: ${monthLabel(addMonths(month, -1))}`} onClick={() => go(addMonths(month, -1))}>
          <ChevronRight aria-hidden />
        </button>
        <div className="rp-month-mid" aria-live="polite">
          <h2 data-month-label>{label}</h2>
          <p data-month-days>
            {status.ended ? (
              'החודש הסתיים'
            ) : (
              <>
                יום <Num>{status.days}</Num> מתוך <Num>{status.daysInMonth}</Num>
              </>
            )}
          </p>
        </div>
        <button type="button" className="rp-step" data-act="month-next" disabled={!next} aria-label={next ? `לחודש הבא: ${monthLabel(addMonths(month, 1))}` : 'החודש הבא עוד לא התחיל'} onClick={() => next && go(addMonths(month, 1))}>
          <ChevronLeft aria-hidden />
        </button>
      </nav>
      {month !== current && (
        <button type="button" className="rp-now" data-act="month-now" onClick={() => go(current)}>
          חזרה לחודש הנוכחי <ArrowLeft aria-hidden />
        </button>
      )}

      <section className="rp-sum" data-light={status.light} aria-label={`סיכום ${label}`}>
        <Ring status={status} />
        <div className="rp-sum-text">
          <em className="rp-pill" data-light={status.light} data-report-pill>
            <def.icon aria-hidden /> {def.label}
          </em>
          {status.percent !== null && (
            <p className="rp-sum-what">
              {status.ended ? 'מהיעד החודשי' : 'מהצפוי עד היום'}, בממוצע של <Num>{status.counted}</Num> {status.counted === 1 ? 'סוג' : 'סוגים'}
            </p>
          )}
          <p className="rp-sum-line" data-report-line>
            {def.line}
          </p>
          {status.light === 'no-plan' && (
            <Link to={`${ZONE}/plan`} className="btn btn-gold rp-plan" data-act="build-plan">
              לתוכנית שלי <ArrowLeft aria-hidden />
            </Link>
          )}
        </div>
      </section>

      <ul className="rp-kinds" aria-label="לפי סוג פעילות">
        {KINDS.map((k) => (
          <KindCard key={k} row={status.rows.find((r) => r.kind === k)!} status={status} />
        ))}
      </ul>

      <section className="rp-foot" data-report-foot={status.total === 0 ? 'empty' : 'some'}>
        <p>{status.total === 0 ? (status.ended ? 'בחודש הזה לא נרשמה פעילות.' : 'החודש עוד לא נרשמה פעילות, וזה בסדר גמור. אפשר להתחיל ברישום אחד קטן, בכל רגע.') : 'כל רישום ב"הפעילות שלי" נכנס לדוח מיד.'}</p>
        <ActivityLogger className="rp-log" />
      </section>

      <div className="rp-how-wrap">
        <button type="button" className="rp-how-btn" aria-expanded={how} aria-controls={`${id}-how`} data-act="how" onClick={() => setHow(!how)}>
          <Calculator aria-hidden /> איך חישבנו <ChevronDown aria-hidden className="rp-chev" />
        </button>
        {how && <HowPanel status={status} id={`${id}-how`} label={label} />}
      </div>
    </div>
  )
}
