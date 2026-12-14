import { useId, useState } from 'react'
import { BellRing, Check, FlaskConical, Hourglass, Lock, Target, Users } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../../config'
import { brokerById } from '../../data/demo'
import { useSettings, useZone, zoneActions } from '../data/store'
import { BELL_KINDS, PLAN_DEFAULT_FIELDS } from '../data/schema'
import type { BellKind, PlanDefaultField, Role } from '../data/schema'
import { fieldError, formatNumber, parseWhole } from '../plan/planMath'

/**
 * "הגדרות" (prompt 47, Itzik 13.12.2026): the manager's settings of the zone, only what this browser can keep.
 *
 *   1. the numbers the wizard of "התוכנית שלי" starts with, for an agent who has no plan yet
 *   2. which kinds of alerts the bell shows
 *   3. the people of the team in the demo, for reading only
 *
 * What needs a real server is NOT built, and the last card says so plainly: who is a manager and who is an agent
 * (see roles.ts, which is not touched here), and alerts to the phone.
 */

const FIELD: Record<PlanDefaultField, { label: string; hint: string; money: boolean }> = {
  annualIncome: { label: 'יעד הכנסה שנתי מעמלות', hint: 'בשקלים, לשנה שלמה.', money: true },
  avgCommission: { label: 'עמלה ממוצעת לעסקה', hint: 'בשקלים.', money: true },
  recruitsPerYear: { label: 'יעד גיוסים שנתי', hint: 'כמה סוכנים חדשים בשנה. אפשר 0.', money: false },
}

const BELL: Record<BellKind, { label: string; hint: string }> = {
  low: { label: 'נשארו מעט מודעות', hint: 'כשנשארות 2 מודעות או פחות.' },
  out: { label: 'המכסה נגמרה', hint: 'כשלא נשארו מודעות.' },
  grant: { label: 'הוקצו מודעות', hint: 'כשהמשרד מוסיף מודעות למכסה.' },
  message: { label: 'הודעה מהמשרד', hint: 'הודעה קצרה שמנהל כתב לסוכן.' },
}

const ROLE_WORD: Record<Role, string> = { agent: 'סוכן', manager: 'מנהל' }

const DemoMark = ({ children }: { children: string }) => (
  <span className="zn-demo" data-demo-label>
    <FlaskConical aria-hidden /> {children}
  </span>
)

/** The first card: three numbers. An empty field means "no default": the wizard starts empty there. */
function Defaults() {
  const id = useId()
  const saved = useSettings().planDefaults
  const [text, setText] = useState<Record<PlanDefaultField, string>>(() => ({
    annualIncome: formatNumber(saved.annualIncome),
    avgCommission: formatNumber(saved.avgCommission),
    recruitsPerYear: formatNumber(saved.recruitsPerYear),
  }))
  const [errors, setErrors] = useState<Partial<Record<PlanDefaultField, string>>>({})
  const [done, setDone] = useState(false)

  const save = async () => {
    const next: Partial<Record<PlanDefaultField, number | null>> = {}
    const bad: Partial<Record<PlanDefaultField, string>> = {}
    for (const f of PLAN_DEFAULT_FIELDS) {
      const raw = text[f].trim()
      if (raw === '') {
        next[f] = null
        continue
      }
      const n = parseWhole(raw)
      const why = fieldError(f, n)
      if (why) bad[f] = why
      else next[f] = n
    }
    setErrors(bad)
    if (Object.keys(bad).length > 0) {
      setDone(false)
      return
    }
    await zoneActions.setSettings({ planDefaults: next })
    setText({ annualIncome: formatNumber(next.annualIncome ?? null), avgCommission: formatNumber(next.avgCommission ?? null), recruitsPerYear: formatNumber(next.recruitsPerYear ?? null) })
    setDone(true)
  }

  return (
    <section className="zs-card" data-settings-card="defaults" aria-labelledby={`${id}-t`}>
      <header className="zs-card-head">
        <span className="zs-ico" aria-hidden>
          <Target />
        </span>
        <div>
          <h2 id={`${id}-t`}>יעדי ברירת מחדל לסוכן חדש</h2>
          <p>המספרים האלה מופיעים מראש באשף "התוכנית שלי" של סוכן שעוד אין לו תוכנית. כל סוכן יכול לשנות אותם.</p>
        </div>
      </header>
      <DemoMark>דמו - נשמר בדפדפן הזה בלבד</DemoMark>
      <form
        className="zs-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {PLAN_DEFAULT_FIELDS.map((f) => {
          const def = FIELD[f]
          const err = errors[f]
          return (
            <div className="zs-field" key={f} data-field={f} data-invalid={err ? 'yes' : 'no'}>
              <label htmlFor={`${id}-${f}`}>{def.label}</label>
              <div className="zs-input">
                <input
                  id={`${id}-${f}`}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  dir="ltr"
                  placeholder="ריק - בלי ברירת מחדל"
                  value={text[f]}
                  aria-invalid={err ? true : undefined}
                  aria-describedby={`${id}-${f}-${err ? 'e' : 'h'}`}
                  onChange={(e) => {
                    setText((t) => ({ ...t, [f]: e.target.value }))
                    setDone(false)
                  }}
                />
                {def.money && <span aria-hidden>₪</span>}
              </div>
              {err ? (
                <small className="zs-error" id={`${id}-${f}-e`} role="alert" data-error={f}>
                  {err}
                </small>
              ) : (
                <small id={`${id}-${f}-h`}>{def.hint}</small>
              )}
            </div>
          )
        })}
        <div className="zs-save-row">
          <button type="submit" className="btn btn-gold zs-save" data-act="settings-save">
            שמירה
          </button>
          <span className="zs-saved" role="status" aria-live="polite" data-saved={done ? 'yes' : 'no'}>
            {done && (
              <>
                <Check aria-hidden /> נשמר
              </>
            )}
          </span>
        </div>
      </form>
    </section>
  )
}

/** The second card: four switches. Each one is a whole row, a full finger high, and writes "פועל" or "כבוי". */
function BellKinds() {
  const id = useId()
  const bell = useSettings().bell
  return (
    <section className="zs-card" data-settings-card="bell" aria-labelledby={`${id}-t`}>
      <header className="zs-card-head">
        <span className="zs-ico" aria-hidden>
          <BellRing />
        </span>
        <div>
          <h2 id={`${id}-t`}>התראות בפעמון</h2>
          <p>מה מופיע בפעמון של הסוכן. מה שכבוי לא נמחק, ונשאר במסך "התראות".</p>
        </div>
      </header>
      <DemoMark>דמו - נשמר בדפדפן הזה בלבד</DemoMark>
      <ul className="zs-switches">
        {BELL_KINDS.map((k) => (
          <li key={k}>
            <button type="button" role="switch" aria-checked={bell[k]} className="zs-switch" data-switch={k} data-on={bell[k] ? 'yes' : 'no'} onClick={() => zoneActions.setSettings({ bell: { [k]: !bell[k] } })}>
              <span className="zs-switch-text">
                <strong>{BELL[k].label}</strong>
                <small>{BELL[k].hint}</small>
              </span>
              <span className="zs-switch-state">{bell[k] ? 'פועל' : 'כבוי'}</span>
              <i aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <p className="zs-note">תזכורות לפגישות מהיומן מופיעות תמיד.</p>
    </section>
  )
}

/** The third card: who is in the team of the demo, and their role. For reading only: roles need a real server. */
function Team() {
  const id = useId()
  const agents = useZone((d) => d.agents)
  const me = brokerById(CURRENT_BROKER_ID)
  const people = [{ id: CURRENT_BROKER_ID, name: me.name, city: '', role: 'agent' as Role }, ...agents]
  return (
    <section className="zs-card" data-settings-card="team" aria-labelledby={`${id}-t`}>
      <header className="zs-card-head">
        <span className="zs-ico" aria-hidden>
          <Users />
        </span>
        <div>
          <h2 id={`${id}-t`}>הצוות</h2>
          <p>
            <Lock aria-hidden /> לקריאה בלבד. השמות בדמו מומצאים.
          </p>
        </div>
      </header>
      <ul className="zs-team" data-team-list>
        {people.map((p) => (
          <li key={p.id} data-person={p.id}>
            <span className="zs-team-who">
              <strong>{p.name}</strong>
              {p.city && <small>{p.city}</small>}
            </span>
            <em className="zn-chip is-sm" data-role={p.role}>
              {ROLE_WORD[p.role]}
            </em>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function SettingsScreen() {
  return (
    <div className="zs" data-settings-screen>
      <header className="zs-head">
        <h1>הגדרות</h1>
        <p>ההגדרות של אזור הסוכן, לניהול המשרד.</p>
      </header>
      <Defaults />
      <BellKinds />
      <Team />
      <section className="zs-later" data-settings-later aria-label="מה עוד יהיה כאן">
        <h2>
          <Hourglass aria-hidden /> מה עוד יהיה כאן
        </h2>
        <p>ניהול הרשאות (מי מנהל ומי סוכן) והתראות לטלפון יופעלו כשהמערכת תחובר לשרת.</p>
        <p>עד אז התפקיד בדמו נבחר במתג שלמעלה, וההתראות מופיעות בפעמון בלבד.</p>
      </section>
    </div>
  )
}
