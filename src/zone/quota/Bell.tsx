import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Ban, Bell, CalendarClock, MessageSquareText, PackagePlus, TriangleAlert, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../../config'
import { useQuota, useSettings, useTeam, zoneActions } from '../data/store'
import { ZONE } from '../zoneNav'
import { DayLabel } from '../activity/Activity'
import { dayKey } from '../activity/activityMath'
import { messagesTo } from '../team/teamMath'
import { useReminders } from '../alerts/Alerts'
import { PUSH_LATER, alertText, alertsOf } from './quotaMath'
import type { AlertKind } from './quotaMath'
import '../../styles/zone-quota.css'

/**
 * The bell of the zone's header, for the agent (prompt 22, Itzik 3.12.2026): a short list of alerts inside the demo.
 * Four kinds and no more: few ads are left, the quota ran out, a manager gave ads, and a message from a manager
 * (the same message of prompt 20: it is read from the team's slot, never copied, and only "קראתי" on the home marks it).
 * A tap on an alert of the quota opens "מודעות ונכסים"; a tap on a message leads to the home, where its card is.
 *
 * Since prompt 45 the reminders of the calendar stand at the top of the list (the next meeting, and tomorrow's). They
 * are counted from the calendar every time: they have no "unread" mark, they do not light the dot, and a meeting
 * that passed is gone by itself. The whole list, by day, is the screen "התראות".
 *
 * This is not a push to a phone: no service worker, no keys, nothing leaves the browser.
 */

type Item = { id: string; kind: AlertKind | 'message'; title: string; text: string; date: string; createdAt: number; read: boolean }

const ICON: Record<Item['kind'], LucideIcon> = { low: TriangleAlert, out: Ban, grant: PackagePlus, message: MessageSquareText }
const SHOWN = 20

export function ZoneBell() {
  const id = useId()
  const quota = useQuota()
  const team = useTeam()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const today = dayKey()
  const reminders = useReminders()
  // prompt 47: a kind a manager turned off in "הגדרות" stays out of the bell (it is not written off, only not shown here)
  const show = useSettings().bell

  const items = useMemo<Item[]>(() => {
    const ads: Item[] = alertsOf(quota.alerts, CURRENT_BROKER_ID).map((a) => ({ id: a.id, kind: a.kind, title: alertText(a), text: '', date: a.date, createdAt: a.createdAt, read: a.readAt !== null }))
    const notes: Item[] = messagesTo(team.messages, CURRENT_BROKER_ID).map((m) => ({ id: m.id, kind: 'message', title: 'הודעה מהמשרד', text: m.text, date: m.date, createdAt: m.createdAt, read: m.readAt !== null }))
    return [...ads, ...notes].filter((i) => show[i.kind]).sort((a, b) => b.createdAt - a.createdAt).slice(0, SHOWN)
  }, [quota.alerts, team.messages, show])
  const unread = items.filter((i) => !i.read).length

  // the list closes when the screen changes, on Escape, and on a tap anywhere outside it
  useEffect(() => setOpen(false), [location.pathname])
  useEffect(() => {
    if (!open) return
    panel.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  const go = (item: Item) => {
    setOpen(false)
    if (item.kind === 'message') {
      // the message keeps working as it does: its card waits on the home, and "קראתי" there marks it
      navigate(ZONE)
      return
    }
    zoneActions.markAlertRead(item.id, CURRENT_BROKER_ID)
    navigate(`${ZONE}/listings`)
  }

  return (
    <div className="zb" ref={box} data-bell>
      <button type="button" className={`zn-ico zb-btn${open ? ' active' : ''}`} aria-label={unread > 0 ? `התראות, ${unread === 1 ? 'אחת שלא נקראה' : `${unread} שלא נקראו`}` : 'התראות'} aria-expanded={open} aria-controls={`${id}-panel`} data-act="zone-alerts" data-unread={unread} onClick={() => setOpen(!open)}>
        <Bell aria-hidden />
        {unread > 0 && <i className="zb-dot" aria-hidden data-bell-dot />}
      </button>
      {open && (
        <section className="zb-panel" id={`${id}-panel`} ref={panel} tabIndex={-1} role="dialog" aria-label="התראות" data-bell-panel>
          <header className="zb-head">
            <h2>התראות</h2>
            <Link to={`${ZONE}/alerts`} className="zb-all" data-act="bell-all">
              לכל ההתראות
            </Link>
            <button type="button" className="zb-x" aria-label="סגירת ההתראות" data-act="bell-close" onClick={() => setOpen(false)}>
              <X aria-hidden />
            </button>
          </header>
          {items.length === 0 && reminders.length === 0 ? (
            <p className="zb-empty" data-bell-empty>
              אין התראות כרגע.
            </p>
          ) : (
            <ul className="zb-list">
              {reminders.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className="zb-item"
                    data-remind={r.id}
                    data-kind="meeting"
                    data-read="yes"
                    onClick={() => {
                      setOpen(false)
                      navigate(`${ZONE}/calendar`)
                    }}
                  >
                    <span className="zb-ico" aria-hidden>
                      <CalendarClock />
                    </span>
                    <span className="zb-main">
                      <strong>{r.title}</strong>
                      <small>{r.where}</small>
                    </span>
                  </button>
                </li>
              ))}
              {items.map((item) => {
                const Icon = ICON[item.kind]
                return (
                  <li key={item.id}>
                    <button type="button" className="zb-item" data-alert={item.id} data-kind={item.kind} data-read={item.read ? 'yes' : 'no'} onClick={() => go(item)}>
                      <span className="zb-ico" aria-hidden>
                        <Icon />
                      </span>
                      <span className="zb-main">
                        <strong>{item.title}</strong>
                        {item.text && <span className="zb-text">{item.text}</span>}
                        <small>
                          <DayLabel day={item.date} today={today} />
                        </small>
                      </span>
                      {!item.read && (
                        <>
                          <i className="zb-new" aria-hidden />
                          <span className="zb-sr">לא נקראה</span>
                        </>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="zb-foot" data-bell-later>
            {PUSH_LATER}
          </p>
        </section>
      )}
    </div>
  )
}
