import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ClipboardList, Lock, Plus } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../config'
import { CRM_OFFICE_TEASERS, OFFICE_ONLY, OFFICE_PAGE } from '../config/community'
import { useMember } from '../config/member'
import { Modal } from '../components/ui'
import { ActivitySheet, DayLabel, TYPES } from '../zone/activity/Activity'
import { dayKey, sortEntries } from '../zone/activity/activityMath'
import { useActivity } from '../zone/data/store'
import { ZONE } from '../zone/zoneNav'
import '../styles/crm-activity.css'

/**
 * Prompt 61 (17.12.2026): "רישום פעילות" inside the CRM.
 *
 * There is ONE store of records: the zone's (zone/data/store.ts, the key "nadlanup-zone"). The CRM opens the very
 * window of the zone (`ActivitySheet`), which writes through `zoneActions.addActivity`; the strip below reads the
 * same records with `useActivity`. So a record written here is in "הפעילות שלי" and in "דוח חודשי" at once, and a
 * record written in the zone is here at once. Nothing is copied and nothing is kept twice.
 *
 * The zone is the office's: a community member is sent to the office's page from it. So in the CRM a community
 * member sees the strip closed, with a lock and the way to the office's page, and the cards have no button.
 * A note never holds a client's name or phone (the window says so): from a client the note is the kind of client
 * and the city, from a property its title.
 */

export const REPORT = `${ZONE}/report`
const SHOWN = 3

/** The button: opens the window of the zone, with the note filled in when it was opened from a card. */
export function LogButton({ note = '', where, className = '' }: { note?: string; where: 'head' | 'property' | 'client'; className?: string }) {
  const { isOffice } = useMember()
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  if (!isOffice) return null
  return (
    <>
      <button type="button" className={`btn crm-log is-${where} ${className}`.trim()} onClick={() => setOpen(true)} data-act="crm-log" data-log-from={where}>
        <Plus aria-hidden />
        רישום פעילות
      </button>
      <ActivitySheet open={open} onClose={close} note={note.slice(0, 80)} quietToast />
    </>
  )
}

/** The CRM's strip: the button, the last records, and the way to the full report. Closed for a community member. */
export function RecentActivity() {
  const { isOffice } = useMember()
  const { entries } = useActivity()
  const [teaser, setTeaser] = useState(false)
  const today = dayKey()
  const last = useMemo(() => sortEntries(entries.filter((e) => e.agentId === CURRENT_BROKER_ID)).slice(0, SHOWN), [entries])

  if (!isOffice && !CRM_OFFICE_TEASERS) return null
  if (!isOffice)
    return (
      <section className="crm-act is-locked" data-crm-activity="locked" aria-label="רישום פעילות">
        <span className="crm-act-ico" aria-hidden>
          <Lock />
        </span>
        <div className="crm-act-lock-text">
          <strong>רישום פעילות ודוח חודשי</strong>
          <small>{OFFICE_ONLY}</small>
        </div>
        <button type="button" className="btn crm-log is-head is-locked" onClick={() => setTeaser(true)} data-act="crm-log-locked">
          <Lock aria-hidden />
          רישום פעילות
        </button>
        <Modal open={teaser} onClose={() => setTeaser(false)} title="רישום פעילות" subtitle={OFFICE_ONLY}>
          <div className="modal-body crm-teaser" data-crm-teaser>
            <p>במשרד רושמים כל פגישה, הצגת נכס, גיוס ועסקה שנסגרה בשתי נגיעות, ישר מה-CRM, ורואים את ההתקדמות בדוח חודשי מול היעדים.</p>
            <p className="crm-teaser-fee">0% עמלה למשרד, 100% עמלה למתווך.</p>
            <Link to={OFFICE_PAGE} className="btn btn-gold crm-teaser-go" data-act="to-office" onClick={() => setTeaser(false)}>
              לעמוד המשרד <ArrowLeft aria-hidden />
            </Link>
          </div>
        </Modal>
      </section>
    )

  return (
    <section className="crm-act" data-crm-activity="open" aria-labelledby="crm-act-title">
      <div className="crm-act-head">
        <span className="crm-act-ico" aria-hidden>
          <ClipboardList />
        </span>
        <h2 id="crm-act-title">הפעילות האחרונה</h2>
        <LogButton where="head" />
      </div>
      {last.length === 0 ? (
        <p className="crm-act-empty" data-crm-activity-empty>
          עוד לא נרשמה פעילות. נגיעה על "רישום פעילות", וזה נרשם להיום.
        </p>
      ) : (
        <ul className="crm-act-list">
          {last.map((e) => {
            const def = TYPES[e.type]
            return (
              <li key={e.id} className="crm-act-row" data-crm-entry={e.id} data-entry-type={e.type}>
                <span className="crm-act-row-ico" aria-hidden>
                  <def.icon />
                </span>
                <span className="crm-act-row-main">
                  <strong>{def.one}</strong>
                  {e.note && <small data-crm-entry-note>{e.note}</small>}
                </span>
                <span className="crm-act-day">
                  <DayLabel day={e.date} today={today} />
                </span>
              </li>
            )
          })}
        </ul>
      )}
      <Link to={REPORT} className="crm-act-all" data-act="to-report">
        לדוח הפעילות המלא <ArrowLeft aria-hidden />
      </Link>
    </section>
  )
}
