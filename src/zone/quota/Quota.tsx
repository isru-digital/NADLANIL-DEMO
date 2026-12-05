import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { Ban, Calculator, Check, ChevronDown, CircleCheck, Clock, FlaskConical, ListChecks, Megaphone, PackagePlus, TriangleAlert, Undo2, Unplug } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../../config'
import { brokerById } from '../../data/demo'
import { Avatar, Modal } from '../../components/ui'
import { useQuota, useZone, useZoneIsDemo, zoneActions } from '../data/store'
import { Num } from '../activity/Activity'
import { dayKey, formatDay } from '../activity/activityMath'
import { LOW_FROM, MOVE_LABEL, NOTE_HELP, NOTE_MAX, SITES, SITE_LABEL, STATE_LABEL, balanceOf, moveError, movesOf, noteError, stateOf } from './quotaMath'
import type { Balance, MoveKind, QuotaMove, QuotaState, Site } from './quotaMath'
import '../../styles/zone-quota.css'

/**
 * "מודעות ונכסים" for the agent and "מכסות" for a manager (prompt 22, Itzik 3.12.2026).
 *
 * The ads come from the office: no prices, no payment, no "who pays". "יד 2" and "מדלן" are a label on a record and
 * nothing more: nothing is published anywhere, nothing is read from those sites, and nothing comes from the CRM.
 * A manager is shown an agent's lines with the short note of a use (which is why a phone number is refused in it),
 * and never the agent's CRM.
 *
 * IMPORTANT, for the real server: as everywhere in the zone, the permissions here are in the interface only. A real
 * server must enforce them on its own side (who is a manager, whose quota an agent may write into, see roles.ts).
 */

const STATE_ICON: Record<QuotaState, LucideIcon> = { ok: CircleCheck, low: TriangleAlert, out: Ban }
const MOVE_ICON: Record<MoveKind, LucideIcon> = { grant: PackagePlus, use: Megaphone, return: Undo2 }

/** "6 מודעות", "מודעה אחת": a number of ads, in words a person says. */
export function Ads({ n }: { n: number }) {
  return n === 1 ? (
    <>מודעה אחת</>
  ) : (
    <>
      <Num>{n}</Num> מודעות
    </>
  )
}

function StatePill({ state }: { state: QuotaState }) {
  const Icon = STATE_ICON[state]
  return (
    <em className="aq-pill" data-state={state}>
      <Icon aria-hidden /> {STATE_LABEL[state]}
    </em>
  )
}

/** The three numbers of a quota. What is left is the big one. */
function Sum({ b, name, big = false }: { b: Balance; name: string; big?: boolean }) {
  const base = Math.max(0, b.granted - b.returned)
  const part = base > 0 ? Math.min(1, b.used / base) : 0
  const state = stateOf(b.left)
  return (
    <div className={`aq-sum${big ? ' is-big' : ''}`} data-quota-sum data-granted={b.granted} data-used={b.used} data-returned={b.returned} data-left={b.left} data-state={state}>
      <p className="aq-left">
        <Num className="aq-left-num">{b.left}</Num>
        <span>{b.left === 1 ? 'מודעה נשארה' : 'מודעות נשארו'}</span>
      </p>
      <StatePill state={state} />
      <div className="aq-bar" role="progressbar" aria-label={`${name}: מודעות בשימוש מתוך מה שהוקצה`} aria-valuemin={0} aria-valuemax={base} aria-valuenow={b.used} data-state={state}>
        <i style={{ transform: `scaleX(${part})` }} />
      </div>
      <dl className="aq-nums">
        <div data-num="granted">
          <dt>הוקצו</dt>
          <dd>
            <Num>{b.granted}</Num>
          </dd>
        </div>
        <div data-num="used">
          <dt>בשימוש</dt>
          <dd>
            <Num>{b.used}</Num>
          </dd>
        </div>
        {b.returned > 0 && (
          <div data-num="returned">
            <dt>הוחזרו</dt>
            <dd>
              <Num>{b.returned}</Num>
            </dd>
          </div>
        )}
        <div data-num="left">
          <dt>נשארו</dt>
          <dd>
            <Num>{b.left}</Num>
          </dd>
        </div>
      </dl>
    </div>
  )
}

/** "איך חישבנו": the formula in words, and the numbers of this agent. */
function How({ b, id, agentId }: { b: Balance; id: string; agentId: string }) {
  return (
    <div className="aq-how" id={id} data-quota-how={agentId}>
      <p data-how="formula">נשארו = מה שהוקצה, פחות מה שבשימוש, פחות מה שהוחזר למשרד.</p>
      <p className="aq-how-sum" data-how="numbers">
        הוקצו <Num>{b.granted}</Num>, בשימוש <Num>{b.used}</Num>, הוחזרו <Num>{b.returned}</Num>:{' '}
        <Num>
          {b.granted} - {b.used} - {b.returned} = {b.left}
        </Num>
      </p>
      <p className="aq-how-note" data-how="rule">
        כשנשארות <Num>{LOW_FROM}</Num> מודעות או פחות מגיעה התראה שנשארו מעט, וכשנשארות <Num>0</Num> מגיעה התראה שהמכסה נגמרה. היתרה אף פעם לא יורדת מתחת ל-<Num>0</Num>.
      </p>
    </div>
  )
}

function HowButton({ open, id, onToggle }: { open: boolean; id: string; onToggle: () => void }) {
  return (
    <button type="button" className="aq-how-btn" aria-expanded={open} aria-controls={id} data-act="quota-how" onClick={onToggle}>
      <Calculator aria-hidden /> איך חישבנו <ChevronDown aria-hidden className="aq-chev" />
    </button>
  )
}

/** The lines of one quota, the newest first: the day, the kind and how many. */
function Moves({ list }: { list: QuotaMove[] }) {
  if (list.length === 0)
    return (
      <p className="aq-quiet" data-moves-empty>
        עוד אין תנועות במכסה.
      </p>
    )
  return (
    <ul className="aq-moves" data-moves>
      {list.map((m) => {
        const Icon = MOVE_ICON[m.kind]
        return (
          <li key={m.id} className="aq-move" data-move={m.id} data-kind={m.kind} data-amount={m.amount} data-date={m.date}>
            <span className="aq-move-ico" aria-hidden>
              <Icon />
            </span>
            <div className="aq-move-main">
              <strong>
                {MOVE_LABEL[m.kind]}
                {m.site ? `, ${SITE_LABEL[m.site]}` : ''}
              </strong>
              <small>
                <Num>{formatDay(m.date)}</Num>
              </small>
              {m.note && (
                <p className="aq-move-note" data-move-note>
                  {m.note}
                </p>
              )}
            </div>
            <Num className="aq-move-n">
              {m.kind === 'grant' ? '+' : '-'}
              {m.amount}
            </Num>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * "חיבור ליד 2 ולמדלן" (prompt 25, Itzik 5.12.2026): one card that says plainly there is no connection yet, so that
 * nobody thinks a use written here publishes an ad or brings ads in. Words only: no link, no button to those sites,
 * no address of them, no import and no file. It reads nothing and saves nothing. The agent's screen only.
 */
function ConnectSoon() {
  const id = useId()
  return (
    <section className="aq-soon" aria-labelledby={`${id}-soon`} data-connect-soon>
      <span className="aq-soon-ico" aria-hidden>
        <Unplug />
      </span>
      <div className="aq-soon-main">
        <em className="aq-soon-pill" data-soon-pill>
          <Clock aria-hidden /> בקרוב
        </em>
        <h2 id={`${id}-soon`}>חיבור ליד 2 ולמדלן</h2>
        <p data-connect-line="none">עדיין אין חיבור. מכאן לא מפרסמים מודעה, לא נכנסים לאתרים האלה, ולא מושכים מהם מודעות, קישורים או תמונות.</p>
        <p data-connect-line="meanwhile">בינתיים ממשיכים לרשום כאן שימוש במודעה, למעקב בלבד.</p>
        <p className="aq-soon-note" data-connect-line="list">
          רשימת הנכסים שמפורסמים לא מוצגת כאן עדיין.
        </p>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ writing one line

const TITLES: Record<MoveKind, string> = { grant: 'הקצאת מודעות', use: 'רישום שימוש במודעה', return: 'החזרת מודעות' }

type WriterProps = { open: boolean; onClose: () => void; kind: MoveKind; by: 'agent' | 'manager'; agentId: string; agentName: string; onDone: (text: string) => void }

/**
 * The form of one line. A use: "יד 2" or "מדלן" (a label only), the day (today unless changed) and a short note that
 * refuses a phone number. A grant and a return: a whole number above 0, and a return never above what is left.
 */
function Writer({ open, onClose, kind, by, agentId, agentName, onDone }: WriterProps) {
  const id = useId()
  const { moves } = useQuota()
  const today = dayKey()
  const [site, setSite] = useState<Site | null>(null)
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [amount, setAmount] = useState('')
  const [tried, setTried] = useState(false)
  useEffect(() => {
    if (open) {
      setSite(null)
      setDate(dayKey())
      setNote('')
      setAmount('')
      setTried(false)
    }
  }, [open, kind, agentId])

  const { left } = balanceOf(moves, agentId)
  const input = { agentId, kind, amount, date, site, note, by }
  const error = open ? moveError(moves, input, today) : null
  const noteBad = kind === 'use' ? noteError(note) : null
  const amountBad = kind !== 'use' && amount.trim() !== '' ? error : null
  // a phone number or a number that cannot be is said at once; what is still missing only after a try to save
  const shown = error && (tried || noteBad || amountBad) ? error : null
  const mine = by === 'agent'

  const save = async () => {
    setTried(true)
    if (error) return
    const done = await zoneActions.addQuotaMove(input)
    if (!done) return
    const after = left + (kind === 'grant' ? done.move.amount : -done.move.amount)
    const n = done.move.amount
    const text =
      kind === 'use'
        ? `נרשם שימוש במודעה${mine ? '' : ` אצל ${agentName}`}. ${after === 0 ? 'לא נשארו מודעות' : after === 1 ? 'נשארה מודעה אחת' : `נשארו ${after} מודעות`}.`
        : kind === 'grant'
          ? `${n === 1 ? 'נוספה מודעה אחת' : `נוספו ${n} מודעות`} אצל ${agentName}.`
          : `${n === 1 ? 'הוחזרה מודעה אחת' : `הוחזרו ${n} מודעות`} מהמכסה של ${agentName}.`
    onClose()
    onDone(text)
  }

  const subtitle = kind === 'use' ? (mine ? 'רישום למעקב בלבד. שום דבר לא מתפרסם מכאן.' : `במכסה של ${agentName}. רישום למעקב בלבד, שום דבר לא מתפרסם מכאן.`) : kind === 'grant' ? `למכסה של ${agentName}. ההקצאה תופיע אצל הסוכן כהתראה.` : `מהמכסה של ${agentName}. מודעות שלא נוצלו חוזרות למשרד.`

  return (
    <Modal open={open} onClose={onClose} title={TITLES[kind]} subtitle={subtitle}>
      <div className="modal-body aq-form" data-quota="form" data-kind={kind}>
        {kind === 'use' ? (
          <>
            <fieldset className="aq-field">
              <legend>איפה המודעה?</legend>
              <div className="aq-sites" role="group" aria-label="איפה המודעה">
                {SITES.map((s) => (
                  <button key={s} type="button" className="aq-site" aria-pressed={site === s} data-site={s} onClick={() => setSite(s)}>
                    {SITE_LABEL[s]}
                  </button>
                ))}
              </div>
              <p className="aq-help" data-quota-label-help>
                זו תווית לרישום בלבד, בלי חיבור לאתר.
              </p>
            </fieldset>
            <div className="aq-field">
              <label htmlFor={`${id}-date`}>תאריך</label>
              <input id={`${id}-date`} type="date" dir="ltr" className="aq-input" max={today} value={date} data-f="date" onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="aq-field">
              <label htmlFor={`${id}-note`}>הערה קצרה (לא חובה)</label>
              <input id={`${id}-note`} type="text" className="aq-input" value={note} maxLength={NOTE_MAX + 20} autoComplete="off" enterKeyHint="done" data-f="note" aria-invalid={!!noteBad} aria-describedby={`${id}-note-help${shown ? ` ${id}-err` : ''}`} onChange={(e) => setNote(e.target.value)} />
              <p className="aq-help" id={`${id}-note-help`} data-quota-help>
                {NOTE_HELP}
              </p>
            </div>
          </>
        ) : (
          <div className="aq-field">
            <label htmlFor={`${id}-amount`}>כמה מודעות?</label>
            <input id={`${id}-amount`} type="text" inputMode="numeric" dir="ltr" className="aq-input aq-amount" value={amount} maxLength={6} autoComplete="off" enterKeyHint="done" data-f="amount" aria-invalid={!!amountBad} aria-describedby={`${id}-amount-help${shown ? ` ${id}-err` : ''}`} onChange={(e) => setAmount(e.target.value)} />
            <p className="aq-help" id={`${id}-amount-help`} data-quota-help>
              {kind === 'grant' ? (
                'מספר שלם גדול מ-0.'
              ) : (
                <>
                  מספר שלם גדול מ-0. אפשר להחזיר עד <Ads n={left} />, זה מה שנשאר.
                </>
              )}
            </p>
          </div>
        )}
        {shown && (
          <p className="aq-error" id={`${id}-err`} role="alert" data-quota-error>
            {shown}
          </p>
        )}
        <div className="aq-actions">
          <button type="button" className="btn btn-gold" data-act="quota-save" onClick={save}>
            <Check aria-hidden /> {kind === 'use' ? 'רישום' : kind === 'grant' ? 'הקצאה' : 'החזרה'}
          </button>
          <button type="button" className="btn btn-ghost" data-act="quota-cancel" onClick={onClose}>
            ביטול
          </button>
        </div>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ the agent's screen

export default function QuotaScreen() {
  const id = useId()
  const { moves } = useQuota()
  const me = brokerById(CURRENT_BROKER_ID)
  const b = useMemo(() => balanceOf(moves, me.id), [moves, me.id])
  const list = useMemo(() => movesOf(moves, me.id), [moves, me.id])
  const [how, setHow] = useState(false)
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [nudge, setNudge] = useState(0)
  const close = useCallback(() => setOpen(false), [])
  const out = b.left <= 0

  return (
    <div className="aq" data-quota-screen>
      <header className="aq-head">
        <h1>מודעות ונכסים</h1>
        <p>המודעות מגיעות מהמשרד. כאן רואים כמה הוקצו, כמה בשימוש וכמה נשארו.</p>
      </header>

      {status && (
        <p className="aq-status" role="status" data-quota-status>
          <Check aria-hidden /> {status}
        </p>
      )}

      <section className="aq-hero" aria-label="המכסה שלי">
        <Sum b={b} name="המכסה שלי" big />
        <HowButton open={how} id={`${id}-how`} onToggle={() => setHow(!how)} />
        {how && <How b={b} id={`${id}-how`} agentId={me.id} />}
        <button
          type="button"
          className="btn btn-gold aq-use"
          data-act="quota-use"
          aria-disabled={out}
          aria-describedby={out ? `${id}-out` : undefined}
          onClick={() => {
            setStatus(null)
            // at 0 nothing is written: the button only points at the short explanation under it
            if (out) setNudge((n) => n + 1)
            else setOpen(true)
          }}
        >
          <Megaphone aria-hidden /> רישום שימוש במודעה
        </button>
        {out && (
          <p key={nudge} className="aq-out" id={`${id}-out`} role="status" data-quota-out>
            <Ban aria-hidden /> המכסה נגמרה, ולכן אי אפשר לרשום שימוש. אפשר לפנות למשרד ולבקש מודעות נוספות.
          </p>
        )}
      </section>

      <ConnectSoon />

      <section className="aq-list" aria-labelledby={`${id}-moves`}>
        <h2 id={`${id}-moves`}>התנועות במכסה</h2>
        <Moves list={list} />
      </section>

      <p className="aq-foot" data-quota-foot>
        הרישום כאן הוא למעקב בלבד. שום דבר לא מתפרסם ביד 2 או במדלן מכאן, ואין תשלום על מודעה.
      </p>

      <Writer open={open} onClose={close} kind="use" by="agent" agentId={me.id} agentName={me.name} onDone={setStatus} />
    </div>
  )
}

// ------------------------------------------------------------------ the managers' screen

type Person = { id: string; name: string; city: string; avatar: string; demo: boolean }

/** Every agent of the office: the one who is signed in first, then the invented agents of the demo. */
function usePeople(): Person[] {
  const agents = useZone((d) => d.agents)
  const isDemo = useZoneIsDemo()
  return useMemo(() => {
    const me = brokerById(CURRENT_BROKER_ID)
    return [{ id: me.id, name: me.name, city: me.area, avatar: me.avatar, demo: isDemo }, ...agents.filter((a) => a.role === 'agent' && a.id !== me.id).map((a) => ({ id: a.id, name: a.name, city: a.city, avatar: '', demo: a.demo }))]
  }, [agents, isDemo])
}

function AgentQuota({ p, moves, onWrite }: { p: Person; moves: QuotaMove[]; onWrite: (p: Person, kind: MoveKind) => void }) {
  const id = useId()
  const b = balanceOf(moves, p.id)
  const list = movesOf(moves, p.id)
  const [how, setHow] = useState(false)
  const [lines, setLines] = useState(false)
  const out = b.left <= 0
  return (
    <li className="aq-card" data-quota-agent={p.id} data-left={b.left} data-state={stateOf(b.left)}>
      <header className="aq-card-head">
        <Avatar src={p.avatar} name={p.name} size={48} />
        <span className="aq-card-who">
          <strong>{p.name}</strong>
          <small>{p.city}</small>
        </span>
        {p.demo && (
          <em className="aq-demo" data-demo-agent>
            <FlaskConical aria-hidden /> דמו
          </em>
        )}
      </header>
      <Sum b={b} name={p.name} />
      <div className="aq-card-acts">
        <button type="button" className="btn btn-gold" data-act="quota-grant" onClick={() => onWrite(p, 'grant')}>
          <PackagePlus aria-hidden /> הקצאה
        </button>
        <button type="button" className="btn btn-ghost" data-act="quota-use" disabled={out} onClick={() => onWrite(p, 'use')}>
          <Megaphone aria-hidden /> רישום שימוש
        </button>
        <button type="button" className="btn btn-ghost" data-act="quota-return" disabled={out} onClick={() => onWrite(p, 'return')}>
          <Undo2 aria-hidden /> החזרה
        </button>
      </div>
      {out && (
        <p className="aq-card-out" data-quota-out>
          המכסה נגמרה. אפשר להקצות מודעות נוספות.
        </p>
      )}
      <div className="aq-card-more">
        <HowButton open={how} id={`${id}-how`} onToggle={() => setHow(!how)} />
        <button type="button" className="aq-how-btn" aria-expanded={lines} aria-controls={`${id}-lines`} data-act="quota-lines" onClick={() => setLines(!lines)}>
          <ListChecks aria-hidden /> התנועות <Num>({list.length})</Num> <ChevronDown aria-hidden className="aq-chev" />
        </button>
      </div>
      {how && <How b={b} id={`${id}-how`} agentId={p.id} />}
      {lines && (
        <div id={`${id}-lines`} className="aq-card-lines" data-quota-lines={p.id}>
          <Moves list={list} />
        </div>
      )}
    </li>
  )
}

export function QuotasScreen() {
  const people = usePeople()
  const { moves } = useQuota()
  const [writing, setWriting] = useState<{ p: Person; kind: MoveKind } | null>(null)
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const close = useCallback(() => setOpen(false), [])
  const states = people.map((p) => stateOf(balanceOf(moves, p.id).left))
  const low = states.filter((s) => s === 'low').length
  const out = states.filter((s) => s === 'out').length

  return (
    <div className="aq aq-team" data-quotas-screen>
      <header className="aq-head">
        <h1>מכסות</h1>
        <p>מכסת המודעות של כל סוכן: כמה הוקצו, כמה בשימוש וכמה נשארו. מכאן מקצים, רושמים שימוש ומחזירים מודעות שלא נוצלו.</p>
      </header>

      {status && (
        <p className="aq-status" role="status" data-quota-status>
          <Check aria-hidden /> {status}
        </p>
      )}

      <p className="aq-team-sum" data-quotas-sum data-low={low} data-out={out}>
        {low === 0 && out === 0 ? (
          'לכל הסוכנים יש מודעות.'
        ) : (
          <>
            אצל <Num>{low}</Num> נשארו מעט מודעות, ואצל <Num>{out}</Num> המכסה נגמרה.
          </>
        )}
      </p>

      <ul className="aq-cards">
        {people.map((p) => (
          <AgentQuota key={p.id} p={p} moves={moves} onWrite={(person, kind) => (setStatus(null), setWriting({ p: person, kind }), setOpen(true))} />
        ))}
      </ul>

      <p className="aq-foot" data-quota-foot>
        המודעות מגיעות מהמשרד, בלי מחירים ובלי תשלום. הרישום הוא למעקב בלבד, בלי חיבור ליד 2 או למדלן.
      </p>

      <Writer open={open} onClose={close} kind={writing?.kind ?? 'grant'} by="manager" agentId={writing?.p.id ?? ''} agentName={writing?.p.name ?? ''} onDone={setStatus} />
    </div>
  )
}
