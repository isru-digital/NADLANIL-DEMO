import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Calculator, CalendarCheck, Check, ChevronDown, Eye, Handshake, Info, KeyRound, ListChecks, Minus, Pencil, Plus, RotateCcw, Sparkles, UserPlus } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../../config'
import { brokerById } from '../../data/demo'
import { Modal } from '../../components/ui'
import { usePlan, useTeam, useZone, zoneActions } from '../data/store'
import { useRole } from '../roles'
import { ZONE, homeOf } from '../zoneNav'
import { LIMITS, STEP_FIELDS, allValid, computePlan, emptyPlan, fieldError, formatNumber, parseWhole, stepErrors } from './planMath'
import type { GoalId, PlanData, PlanField, PlanInputs, PlanResult } from './planMath'
import '../../styles/zone-plan.css'

/**
 * "התוכנית שלי" (prompt 18, Itzik 2.12.2026): a wizard of four steps, and the goals that come out of it.
 * The agent types a yearly income goal and gets weekly goals: meetings, showings, deals and recruits. The sums are
 * in planMath.ts and every card shows its formula in words. No AI, no invented numbers.
 * Everything is kept through the zone's one data layer (zone/data/store.ts), after every change.
 */

/** A number on the screen: always left to right, so a figure with a comma or a point never breaks inside Hebrew. */
function Num({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={`pl-num ${className}`.trim()}>
      {children}
    </bdi>
  )
}
const shekel = (n: number | null) => (n === null ? '' : `₪${formatNumber(n)}`)

const EXAMPLE_NOTE = 'ערך לדוגמה - כדאי לעדכן לפי הנתונים שלך'
const NOT_A_PROMISE = 'התוכנית היא כלי תכנון, לא הבטחה להכנסה.'

type FieldDef = { label: string; short: string; hint?: string; money?: boolean; stepper?: boolean; unit?: string }
const FIELDS: Record<PlanField, FieldDef> = {
  annualIncome: { label: 'מה יעד ההכנסה השנתי שלך מעמלות?', short: 'יעד הכנסה שנתי מעמלות', hint: 'בשקלים, לשנה שלמה.', money: true },
  avgCommission: { label: 'מה העמלה הממוצעת שלך לעסקה?', short: 'עמלה ממוצעת לעסקה', hint: 'בשקלים. אפשר להעריך לפי העסקאות האחרונות.', money: true },
  meetingsPerDeal: { label: 'מתוך כמה פגישות נסגרת עסקה אחת?', short: 'פגישות לעסקה אחת', stepper: true, unit: 'פגישות' },
  showingsPerMeeting: { label: 'מתוך כמה הצגות נכס נקבעת פגישה אחת?', short: 'הצגות נכס לפגישה אחת', stepper: true, unit: 'הצגות' },
  recruitsPerYear: { label: 'כמה סוכנים חדשים לגייס השנה?', short: 'יעד גיוסים שנתי', hint: 'אם אין יעד גיוס, אפשר להזין 0.', stepper: true, unit: 'סוכנים' },
  workWeeks: { label: 'כמה שבועות עבודה יש בשנה?', short: 'שבועות עבודה בשנה', hint: 'ברירת המחדל היא 46. אפשר לשנות.', stepper: true, unit: 'שבועות' },
}

const STEPS: { title: string; lead?: string }[] = [
  { title: FIELDS.annualIncome.label, lead: FIELDS.annualIncome.hint },
  { title: FIELDS.avgCommission.label, lead: FIELDS.avgCommission.hint },
  { title: 'כמה פעילות מובילה לעסקה?', lead: 'שתי שאלות קצרות על הדרך מהצגת נכס ועד עסקה.' },
  { title: 'גיוסים ושבועות עבודה', lead: 'שני מספרים אחרונים, והתוכנית מוכנה.' },
]

/**
 * One number field. What is typed is kept as text while the field is in use, and handed up as a whole number (or
 * null when it is empty or not a number). The keyboard on a phone is the numbers one.
 */
function NumberField({
  field,
  value,
  onChange,
  error,
  big = false,
  showLabel = true,
  example = false,
  autoFocus = false,
}: {
  field: PlanField
  value: number | null
  onChange: (v: number | null) => void
  error?: string | null
  big?: boolean
  showLabel?: boolean
  example?: boolean
  autoFocus?: boolean
}) {
  const def = FIELDS[field]
  const id = useId()
  const ref = useRef<HTMLInputElement>(null)
  const [text, setText] = useState(value === null ? '' : formatNumber(value))
  const [focused, setFocused] = useState(false)
  // a change from outside (a stepper, a reset) is shown at once; while typing, the person's own text stays
  useEffect(() => {
    if (!focused) setText(value === null ? '' : formatNumber(value))
  }, [value, focused])
  useEffect(() => {
    if (autoFocus) ref.current?.focus({ preventScroll: true })
  }, [autoFocus])

  const type = (raw: string) => {
    const digits = raw.replace(/[^\d]/g, '').slice(0, 9)
    setText(digits === '' ? '' : formatNumber(Number(digits)))
    onChange(parseWhole(digits))
  }
  const { min, max } = LIMITS[field]
  const step = (by: number) => {
    const to = Math.min(max, Math.max(min, (value ?? min - by) + by))
    // shown at once, also while the cursor is still in the field
    setText(formatNumber(to))
    onChange(to)
  }
  const describe = [error ? `${id}-e` : '', def.hint && showLabel ? `${id}-h` : '', example ? `${id}-x` : ''].filter(Boolean).join(' ') || undefined

  return (
    <div className={`pl-field${big ? ' is-big' : ''}${error ? ' has-error' : ''}`} data-field={field}>
      {showLabel && (
        <label htmlFor={id} className="pl-label">
          {def.label}
        </label>
      )}
      <div className="pl-input-row">
        {def.stepper && (
          <button type="button" className="pl-step" onClick={() => step(-1)} disabled={value !== null && value <= min} aria-label={`פחות: ${def.short}`} data-step="minus">
            <Minus aria-hidden />
          </button>
        )}
        <div className="pl-input-wrap">
          {def.money && (
            <span className="pl-sign" aria-hidden>
              ₪
            </span>
          )}
          <input
            ref={ref}
            id={id}
            className="pl-input"
            dir="ltr"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="next"
            placeholder="0"
            value={text}
            aria-label={showLabel ? undefined : def.short}
            aria-invalid={error ? true : undefined}
            aria-describedby={describe}
            onChange={(e) => type(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
          />
        </div>
        {def.stepper && (
          <button type="button" className="pl-step" onClick={() => step(1)} disabled={value !== null && value >= max} aria-label={`יותר: ${def.short}`} data-step="plus">
            <Plus aria-hidden />
          </button>
        )}
      </div>
      {example && (
        <small className="pl-example" id={`${id}-x`} data-example={field}>
          <Info aria-hidden /> {EXAMPLE_NOTE}
        </small>
      )}
      {showLabel && def.hint && !error && (
        <small className="pl-hint" id={`${id}-h`}>
          {def.hint}
        </small>
      )}
      <small className="pl-error" id={`${id}-e`} role="alert" data-error={error ? field : undefined}>
        {error ?? ''}
      </small>
    </div>
  )
}

/** What changes when a field is typed into: the number, and a conversion rate stops being "an example". */
function withField(plan: PlanData, field: PlanField, value: number | null): PlanData {
  const example = field === 'meetingsPerDeal' || field === 'showingsPerMeeting' ? { ...plan.example, [field]: false } : plan.example
  return { ...plan, inputs: { ...plan.inputs, [field]: value }, example }
}

// ------------------------------------------------------------------------------------------------ the opening
/**
 * Prompt 48: a short opening before question 1, for an agent who has no plan yet. It says what is about to happen
 * and what comes out of it. It keeps nothing: the plan is written only when the agent answers.
 */
const INTRO_GETS = ['יעד לכל שבוע: פגישות, הצגות נכס, עסקאות וגיוסים', 'אותם יעדים גם לחודש ולשנה, עם הסבר איך חישבנו', 'כל מספר אפשר לשנות אחר כך, בכל רגע']

function Intro({ onStart }: { onStart: () => void }) {
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    head.current?.focus({ preventScroll: true })
  }, [])
  return (
    <section className="pl-intro" data-plan="intro">
      <span className="pl-intro-ico" aria-hidden>
        <Sparkles />
      </span>
      <h1 ref={head} tabIndex={-1} className="pl-intro-h">
        בונים תוכנית לשנה, ב-<Num>4</Num> צעדים
      </h1>
      <p className="pl-intro-lead">ארבע שאלות קצרות על היעד ועל הקצב שלך, והתוכנית מוכנה.</p>
      <div className="pl-intro-gets">
        <h2>
          <ListChecks aria-hidden /> מה מקבלים בסוף
        </h2>
        <ul>
          {INTRO_GETS.map((g) => (
            <li key={g}>
              <Check aria-hidden />
              <span>{g}</span>
            </li>
          ))}
        </ul>
      </div>
      <button type="button" className="btn btn-gold btn-lg pl-intro-go" onClick={onStart} data-act="plan-start">
        מתחילים <ArrowLeft aria-hidden />
      </button>
      <p className="pl-note" data-plan-note>
        {NOT_A_PROMISE}
      </p>
    </section>
  )
}

// ------------------------------------------------------------------------------------------------ the wizard
function Wizard({ plan }: { plan: PlanData }) {
  const step = plan.step
  const [tried, setTried] = useState(false)
  const head = useRef<HTMLHeadingElement>(null)
  const errors = tried ? stepErrors(step, plan.inputs) : {}
  const fields = STEP_FIELDS[step]
  const single = fields.length === 1

  const set = (field: PlanField, value: number | null) => zoneActions.setPlan(withField(plan, field, value))
  const go = (to: number) => {
    setTried(false)
    zoneActions.setPlan({ ...plan, step: to })
    window.scrollTo({ top: 0 })
  }
  const next = () => {
    const bad = Object.keys(stepErrors(step, plan.inputs)) as PlanField[]
    if (bad.length) {
      setTried(true)
      // the first field that cannot be used gets the focus, so the person sees where to fix
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-field="${bad[0]}"] input`)?.focus())
      return
    }
    if (step < 3) return go(step + 1)
    if (allValid(plan.inputs)) zoneActions.setPlan({ ...plan, done: true })
  }
  // a step of one question puts the cursor in its field; a step of two is announced by its title
  useEffect(() => {
    if (!single) head.current?.focus({ preventScroll: true })
  }, [step, single])

  return (
    <form
      className="pl-wizard"
      data-plan="wizard"
      data-step={step + 1}
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        next()
      }}
    >
      <div className="pl-progress" role="progressbar" aria-label="התקדמות באשף" aria-valuemin={1} aria-valuemax={4} aria-valuenow={step + 1} aria-valuetext={`שלב ${step + 1} מתוך 4`}>
        <div className="pl-progress-bar" aria-hidden>
          {STEPS.map((_, i) => (
            <i key={i} className={i < step ? 'is-done' : i === step ? 'is-now' : ''} />
          ))}
        </div>
        <span data-progress-text>
          שלב <Num>{step + 1}</Num> מתוך <Num>4</Num>
        </span>
      </div>

      <div className="pl-step-body" key={step}>
        <h1 ref={head} tabIndex={-1} className="pl-q">
          {STEPS[step].title}
        </h1>
        {STEPS[step].lead && <p className="pl-lead">{STEPS[step].lead}</p>}
        <div className="pl-fields">
          {fields.map((f, i) => (
            <NumberField
              key={f}
              field={f}
              value={plan.inputs[f]}
              onChange={(v) => set(f, v)}
              error={errors[f]}
              big={single}
              showLabel={!single}
              example={(f === 'meetingsPerDeal' || f === 'showingsPerMeeting') && plan.example[f]}
              autoFocus={single && i === 0}
            />
          ))}
        </div>
      </div>

      <div className="pl-actions">
        {step > 0 ? (
          <button type="button" className="btn btn-ghost btn-lg" onClick={() => go(step - 1)} data-act="plan-back">
            <ArrowRight aria-hidden /> חזרה
          </button>
        ) : (
          <span />
        )}
        <button type="submit" className="btn btn-gold btn-lg" data-act="plan-next">
          {step < 3 ? 'הבא' : 'לתוכנית שלי'} <ArrowLeft aria-hidden />
        </button>
      </div>
      <p className="pl-note" data-plan-note>
        {NOT_A_PROMISE}
      </p>
    </form>
  )
}

// ------------------------------------------------------------------------------------------------ the goals
/** An equation, written left to right as sums are. */
const Eq = ({ children }: { children: ReactNode }) => (
  <bdi dir="ltr" className="pl-eq">
    {children}
  </bdi>
)

type Card = { id: GoalId; title: string; icon: LucideIcon; unit: string; how: (i: PlanInputs, r: PlanResult) => { words: string; sum?: ReactNode }[] }

/** "a year / 12" and "a year / work weeks": the same two lines under every card. */
const spread = (year: number | null, i: PlanInputs, r: PlanResult[GoalId]) => [
  { words: 'בחודש: היעד השנתי חלקי 12 חודשים', sum: year === null ? undefined : `${formatNumber(year)} ÷ 12 = ${formatNumber(r.month)}` },
  { words: 'בשבוע: היעד השנתי חלקי שבועות העבודה בשנה', sum: year === null || r.week === null ? undefined : `${formatNumber(year)} ÷ ${formatNumber(i.workWeeks)} = ${formatNumber(r.week)}` },
]
/** "a x b = c", and a word when the result was rounded up to a whole one. */
const product = (a: number | null, sign: string, b: number | null, exact: number | null, shown: number | null) => {
  if (a === null || b === null || exact === null || shown === null) return undefined
  const plain = Math.round(exact * 10) / 10
  return plain === shown ? `${formatNumber(a)} ${sign} ${formatNumber(b)} = ${formatNumber(shown)}` : `${formatNumber(a)} ${sign} ${formatNumber(b)} = ${formatNumber(plain)} → ${formatNumber(shown)}`
}

const CARDS: Card[] = [
  {
    id: 'deals',
    title: 'עסקאות',
    icon: Handshake,
    unit: 'עסקאות',
    how: (i, r) => [
      {
        words: 'יעד הכנסה שנתי חלקי עמלה ממוצעת לעסקה = מספר העסקאות בשנה (מעגלים למעלה, כי עסקה היא שלמה)',
        sum: product(i.annualIncome, '÷', i.avgCommission, i.annualIncome !== null && i.avgCommission ? i.annualIncome / i.avgCommission : null, r.deals.year),
      },
      ...spread(r.deals.year, i, r.deals),
    ],
  },
  {
    id: 'meetings',
    title: 'פגישות',
    icon: CalendarCheck,
    unit: 'פגישות',
    how: (i, r) => [
      { words: 'מספר העסקאות בשנה כפול מספר הפגישות לעסקה אחת = פגישות בשנה', sum: product(r.deals.year, '×', i.meetingsPerDeal, r.deals.year !== null && i.meetingsPerDeal !== null ? r.deals.year * i.meetingsPerDeal : null, r.meetings.year) },
      ...spread(r.meetings.year, i, r.meetings),
    ],
  },
  {
    id: 'showings',
    title: 'הצגות נכס',
    icon: KeyRound,
    unit: 'הצגות',
    how: (i, r) => [
      { words: 'מספר הפגישות בשנה כפול מספר ההצגות לפגישה אחת = הצגות נכס בשנה', sum: product(r.meetings.year, '×', i.showingsPerMeeting, r.meetings.year !== null && i.showingsPerMeeting !== null ? r.meetings.year * i.showingsPerMeeting : null, r.showings.year) },
      ...spread(r.showings.year, i, r.showings),
    ],
  },
  {
    id: 'recruits',
    title: 'גיוסים',
    icon: UserPlus,
    unit: 'גיוסים',
    how: (i, r) => [{ words: 'יעד הגיוסים השנתי הוא המספר שהוזן באשף, בלי חישוב', sum: r.recruits.year === null ? undefined : formatNumber(r.recruits.year) }, ...spread(r.recruits.year, i, r.recruits)],
  },
]

const MISSING = 'חסר נתון'
const show = (n: number | null) => (n === null ? MISSING : formatNumber(n))

function GoalCard({ card, inputs, result }: { card: Card; inputs: PlanInputs; result: PlanResult }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const g = result[card.id]
  return (
    <li className="pl-card" data-goal={card.id}>
      <div className="pl-card-head">
        <span className="pl-card-ico" aria-hidden>
          <card.icon />
        </span>
        <h2>{card.title}</h2>
        <button type="button" className="pl-how-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} data-act="how">
          <Calculator aria-hidden /> איך חישבנו <ChevronDown aria-hidden className="pl-chev" />
        </button>
      </div>
      <p className="pl-week">
        <Num className="pl-big">{show(g.week)}</Num>
        <span>{card.unit} בשבוע</span>
      </p>
      <dl className="pl-spread">
        <div data-per="month">
          <dt>בחודש</dt>
          <dd>
            <Num>{show(g.month)}</Num>
          </dd>
        </div>
        <div data-per="year">
          <dt>בשנה</dt>
          <dd>
            <Num>{show(g.year)}</Num>
          </dd>
        </div>
      </dl>
      <div className="pl-how" id={id} hidden={!open} data-how={card.id}>
        <ol>
          {card.how(inputs, result).map((line) => (
            <li key={line.words}>
              <span>{line.words}</span>
              {line.sum && <Eq>{line.sum}</Eq>}
            </li>
          ))}
        </ol>
      </div>
    </li>
  )
}

const ORDER: PlanField[] = ['annualIncome', 'avgCommission', 'meetingsPerDeal', 'showingsPerMeeting', 'recruitsPerYear', 'workWeeks']

/** One of the agent's own numbers on the goals screen: a tap opens it for a change, and the goals follow at once. */
function EditRow({ plan, field }: { plan: PlanData; field: PlanField }) {
  const def = FIELDS[field]
  const saved = plan.inputs[field]
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<number | null>(saved)
  const error = editing ? fieldError(field, draft) : null
  const isExample = (field === 'meetingsPerDeal' || field === 'showingsPerMeeting') && plan.example[field]

  const change = (v: number | null) => {
    setDraft(v)
    // only a number that can be used is kept; the goals are never computed from an impossible one
    if (fieldError(field, v) === null) zoneActions.setPlan(withField(plan, field, v))
  }
  const close = () => {
    setEditing(false)
    setDraft(plan.inputs[field])
  }

  return (
    <li className={`pl-row${editing ? ' is-editing' : ''}`} data-input={field}>
      {editing ? (
        <div
          className="pl-row-edit"
          onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && close()}
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && close()}
        >
          <span className="pl-row-label">{def.short}</span>
          <NumberField field={field} value={draft} onChange={change} error={error} showLabel={false} autoFocus />
          <button type="button" className="btn btn-ghost btn-sm" onClick={close} data-act="edit-done">
            <Check aria-hidden /> סיום
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="pl-row-btn"
          onClick={() => {
            setDraft(saved)
            setEditing(true)
          }}
          aria-label={`עריכה: ${def.short}`}
          data-act="edit"
        >
          <span className="pl-row-label">
            {def.short}
            {isExample && (
              <small className="pl-example" data-example={field}>
                <Info aria-hidden /> {EXAMPLE_NOTE}
              </small>
            )}
          </span>
          <Num className="pl-row-val">{def.money ? shekel(saved) : formatNumber(saved)}</Num>
          <Pencil aria-hidden className="pl-row-pen" />
        </button>
      )}
    </li>
  )
}

function Goals({ plan, readOnly, onReset }: { plan: PlanData; readOnly: boolean; onReset: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const result = computePlan(plan.inputs)
  return (
    <div className="pl-goals" data-plan="result">
      {/* prompt 48: the yearly goal and the goals of a week, big, at the top. The numbers are the ones already computed */}
      <header className="pl-head pl-hero" data-plan-hero>
        <h1>התוכנית שלי</h1>
        <p>
          יעד שנתי של <Num>{shekel(plan.inputs.annualIncome)}</Num>, מפורק ליעדים של שבוע, חודש ושנה.
        </p>
        <div className="pl-hero-year" data-hero-year>
          <span>היעד לשנה</span>
          <Num className="pl-hero-big">{shekel(plan.inputs.annualIncome)}</Num>
        </div>
        <div className="pl-hero-week">
          <h2>היעד לשבוע</h2>
          <ul>
            {CARDS.map((c) => (
              <li key={c.id} data-hero-week={c.id}>
                <Num className="pl-hero-num">{show(result[c.id].week)}</Num>
                <span>{c.unit}</span>
              </li>
            ))}
          </ul>
        </div>
      </header>

      <ul className="pl-cards">
        {CARDS.map((c) => (
          <GoalCard key={c.id} card={c} inputs={plan.inputs} result={result} />
        ))}
      </ul>

      <section className="pl-inputs" aria-labelledby="pl-inputs-h">
        <h2 id="pl-inputs-h">הנתונים שהזנתי</h2>
        {!readOnly && <p className="pl-inputs-lead">לחיצה על שורה פותחת אותה לעריכה, והיעדים מתעדכנים מיד.</p>}
        <ul className="pl-rows">
          {ORDER.map((f) =>
            readOnly ? (
              <li key={f} className="pl-row is-read" data-input={f}>
                <span className="pl-row-label">{FIELDS[f].short}</span>
                <Num className="pl-row-val">{FIELDS[f].money ? shekel(plan.inputs[f]) : formatNumber(plan.inputs[f])}</Num>
              </li>
            ) : (
              <EditRow key={f} plan={plan} field={f} />
            ),
          )}
        </ul>
      </section>

      <p className="pl-note" data-plan-note>
        {NOT_A_PROMISE}
      </p>

      {!readOnly && (
        <button type="button" className="btn btn-quiet pl-reset" onClick={() => setConfirm(true)} data-act="plan-reset">
          <RotateCcw aria-hidden /> התחלה מחדש
        </button>
      )}

      <Modal open={confirm} onClose={() => setConfirm(false)} title="להתחיל את התוכנית מחדש?">
        <div className="modal-body pl-confirm" data-plan="confirm">
          <p>כל המספרים שהוזנו בתוכנית יימחקו, והאשף ייפתח מההתחלה. אי אפשר לבטל את הפעולה.</p>
          <div className="pl-confirm-actions">
            <button
              type="button"
              className="btn pl-danger"
              data-act="reset-yes"
              onClick={() => {
                setConfirm(false)
                zoneActions.resetPlan()
                // whoever starts over knows the wizard: it opens at question 1, without the opening
                onReset()
                window.scrollTo({ top: 0 })
              }}
            >
              כן, להתחיל מחדש
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirm(false)} data-act="reset-no">
              ביטול
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

/**
 * The screen. An agent gets the wizard, and after it the goals. In "צפייה כמנהל" the same plan is shown as it is,
 * for reading only: the data stays the agent's. (The managers' own screen is a later module. And as everywhere in the
 * zone, this is interface only: a real server must decide by itself whose plan a manager may read, see roles.ts.)
 */
const NO_PLAN = emptyPlan()

export default function PlanScreen() {
  const own = usePlan()
  const { role, isManager } = useRole()
  // prompt 20: from the team's screen a manager opens the plan of one agent, by "?agent=". An agent always gets
  // their own plan, whatever the address says. (Interface only: a real server must refuse it by itself.)
  const [params] = useSearchParams()
  const team = useTeam()
  const agents = useZone((d) => d.agents)
  const other = isManager ? agents.find((a) => a.id === params.get('agent') && a.id !== CURRENT_BROKER_ID) : undefined
  const plan = other ? (team.plans[other.id] ?? NO_PLAN) : own
  const me = other ?? brokerById(CURRENT_BROKER_ID)
  // prompt 48: the opening is shown only while nothing of a plan is kept (not even a first answer), and only until
  // "מתחילים". The starting numbers a manager set (prompt 47) wait behind it, as they were
  const kept = useZone((d) => d.modules.plan !== undefined)
  const [begun, setBegun] = useState(false)

  return (
    <div className="pl" data-plan-screen data-view={isManager ? 'manager' : 'agent'}>
      {isManager && (
        <p className="pl-viewer" data-plan="viewer">
          <Eye aria-hidden />
          <span>
            צפייה כמנהל: זו התוכנית של {me.name}. הנתונים נשארים של הסוכן, ואי אפשר לשנות אותם מכאן.
          </span>
        </p>
      )}
      {isManager && !plan.done ? (
        <section className="pl-empty" data-plan="empty">
          <h1>עוד אין תוכנית</h1>
          <p>התוכנית תופיע כאן אחרי שהסוכן ימלא את האשף.</p>
          <Link to={other ? `${ZONE}/team?agent=${other.id}` : homeOf(role)} className="btn btn-ghost">
            חזרה לצוות <ArrowLeft aria-hidden />
          </Link>
        </section>
      ) : plan.done ? (
        <Goals plan={plan} readOnly={isManager} onReset={() => setBegun(true)} />
      ) : !kept && !begun ? (
        <Intro onStart={() => setBegun(true)} />
      ) : (
        <Wizard plan={plan} />
      )}
    </div>
  )
}
