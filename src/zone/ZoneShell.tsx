import { useEffect } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, Bell, BriefcaseBusiness, FlaskConical } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../config'
import { OFFICE_PAGE } from '../config/community'
import { OFFICE_NAME } from '../config/office'
import { useMember } from '../config/member'
import { brokerById } from '../data/demo'
import { Avatar, EASE } from '../components/ui'
import BuiltBy from '../components/BuiltBy'
import { DayNightCompact } from '../components/DayNightSwitch'
import { useZoneIsDemo } from './data/store'
import type { Role } from './data/schema'
import { ROLE_LABEL, useRole } from './roles'
import { ZONE, ZONE_NAME, homeOf, navOf } from './zoneNav'
import { ZoneBell } from './quota/Bell'
import { TeamAlertsDot } from './alerts/Alerts'
import '../styles/zone.css'

/**
 * The frame of "אזור הסוכן" (prompt 17, Itzik 1.12.2026): the office's area for its agents, and the managers' view.
 * It opens from "המשרד שלי" and has a frame of its own: on a phone a bottom bar of five for the agent (בית, התוכנית
 * שלי, מודעות ונכסים, למידה, קהילה) with the alerts and the profile in the header; the manager gets a menu of
 * their own (צוות, יומן צוות, מכסות, ניהול תוכן, הגדרות). The screens themselves are built later, one module at a time.
 */

/** "צפייה כסוכן" / "צפייה כמנהל": small, clear, and marked as a demo. See roles.ts: this is interface only. */
export function RoleSwitch() {
  const { role, setRole } = useRole()
  const navigate = useNavigate()
  const pick = (next: Role) => {
    if (next === role) return
    setRole(next)
    navigate(homeOf(next))
  }
  return (
    <div className="zn-role" data-role-switch>
      <span className="zn-demo" data-demo-mark>
        <FlaskConical aria-hidden /> מצב דמו
      </span>
      <div className="zn-seg" role="group" aria-label="מצב דמו: החלפת תפקיד">
        {(['agent', 'manager'] as const).map((r) => (
          <button key={r} type="button" data-role={r} aria-pressed={role === r} onClick={() => pick(r)}>
            {ROLE_LABEL[r]}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function ZoneShell() {
  const { isOffice } = useMember()
  const { role } = useRole()
  const isDemo = useZoneIsDemo()
  const location = useLocation()
  const me = brokerById(CURRENT_BROKER_ID)
  const nav = navOf(role)

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [location.pathname])

  // the zone belongs to the office's agents: a community member gets the office's page instead
  if (!isOffice) return <Navigate to={OFFICE_PAGE} replace />

  return (
    <div className="zn" data-zone data-role={role}>
      <a className="skip-link" href="#zone-main">
        דילוג לתוכן
      </a>

      <aside className="zn-side">
        <Link to={OFFICE_PAGE} className="zn-back" data-act="zone-back">
          <ArrowRight aria-hidden /> המשרד שלי
        </Link>
        <div className="zn-brand">
          <i aria-hidden>
            <BriefcaseBusiness />
          </i>
          <span>
            <b>{ZONE_NAME}</b>
            <small>{OFFICE_NAME}</small>
          </span>
        </div>
        <nav className="zn-nav" aria-label={role === 'manager' ? 'תפריט מנהל' : 'תפריט סוכן'} data-nav="side">
          {nav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className="zn-link" data-out={item.out ? '' : undefined}>
              {({ isActive }) => (
                <>
                  {isActive && <motion.span layoutId="zn-active" className="zn-active" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
                  <item.icon aria-hidden />
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="zn-side-user">
          <Avatar src={me.avatar} name={me.name} size={40} ring />
          <div>
            <strong>{me.name}</strong>
            <span>{role === 'manager' ? 'ניהול המשרד' : 'סוכן במשרד'}</span>
          </div>
        </div>
        <BuiltBy place="side" />
      </aside>

      <div className="zn-body">
        <header className="zn-top">
          <div className="zn-top-row">
            <Link to={OFFICE_PAGE} className="zn-top-back" aria-label="חזרה למשרד שלי" data-act="zone-back">
              <ArrowRight aria-hidden />
            </Link>
            <Link to={homeOf(role)} className="zn-title">
              <b>{ZONE_NAME}</b>
              <small>{role === 'manager' ? 'מסך מנהל' : OFFICE_NAME}</small>
            </Link>
            <div className="zn-top-end">
              <DayNightCompact />
              {/* prompt 22: for the agent the bell opens the list of alerts. Prompt 45: a manager's bell leads to the screen of the alerts, with a dot while one is active */}
              {role === 'agent' ? (
                <ZoneBell />
              ) : (
                <NavLink to={`${ZONE}/alerts`} className="zn-ico zb zb-btn" aria-label="התראות" data-act="zone-alerts">
                  <Bell aria-hidden />
                  <TeamAlertsDot />
                </NavLink>
              )}
              <NavLink to={`${ZONE}/profile`} className="zn-me" aria-label="הפרופיל שלי" data-act="zone-profile">
                <Avatar src={me.avatar} name={me.name} size={38} />
              </NavLink>
            </div>
          </div>
          <RoleSwitch />
        </header>

        <main className="zn-main" id="zone-main" tabIndex={-1}>
          <motion.div key={location.pathname + role} className="zn-page" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, ease: EASE }}>
            <Outlet />
          </motion.div>
          {isDemo && (
            <p className="zn-foot" data-zone-foot>
              נתוני דמו: השמות והמספרים באזור הסוכן מומצאים, ונשמרים בדפדפן הזה בלבד
            </p>
          )}
          <BuiltBy place="zone" />
        </main>
      </div>

      <nav className="zn-bottom" aria-label={role === 'manager' ? 'תפריט מנהל' : 'תפריט סוכן'} data-nav="bottom">
        {nav.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className="zn-tab" data-out={item.out ? '' : undefined}>
            <item.icon aria-hidden />
            <span>{item.short}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
