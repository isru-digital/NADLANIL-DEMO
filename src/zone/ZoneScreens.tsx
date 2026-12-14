import type { ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, Hourglass, Sparkles } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../config'
import { brokerById } from '../data/demo'
import { useRole } from './roles'
import { HOME_TILES, ZONE, homeOf, screenById } from './zoneNav'
import type { ZoneScreenDef } from './zoneNav'
import PlanScreen from './plan/PlanScreen'
import ActivityScreen, { ActivityLogger, WeekCard } from './activity/Activity'
import TeamScreen, { OfficeNotes } from './team/Team'
import CalendarScreen, { NextRow } from './calendar/Calendar'
import TeamCalendarScreen from './calendar/TeamCalendar'
import QuotaScreen, { QuotasScreen } from './quota/Quota'
import LearnScreen, { OnboardingCard, OnboardingScreen } from './learn/Learn'
import ContentScreen from './learn/Content'
import ReportScreen from './report/Report'
import AlertsScreen from './alerts/Alerts'
import ZoneProfileScreen from './profile/ZoneProfile'
import SettingsScreen from './settings/Settings'

/** A screen that is not built yet: never an empty page. What will be here, and a clear "בקרוב". */
export function Soon({ screen, children }: { screen: ZoneScreenDef; children?: ReactNode }) {
  const { role } = useRole()
  return (
    <section className="zn-soon" data-soon={screen.id}>
      <div className="zn-soon-art" aria-hidden>
        <i />
        <i />
        <span>
          <screen.icon />
        </span>
      </div>
      <em className="zn-chip" data-chip="soon">
        <Hourglass aria-hidden /> בקרוב
      </em>
      <h1>{screen.title}</h1>
      <p className="zn-soon-line">{screen.line}</p>
      <ul className="zn-soon-list" aria-label="מה יהיה כאן">
        {screen.points.map((p) => (
          <li key={p}>
            <Check aria-hidden /> {p}
          </li>
        ))}
      </ul>
      {children}
      <Link to={homeOf(role)} className="btn btn-ghost zn-soon-back" data-act="soon-home">
        {role === 'manager' ? 'חזרה לצוות' : 'חזרה לבית'} <ArrowLeft aria-hidden />
      </Link>
    </section>
  )
}

/**
 * The agent's home (prompt 19): a hello with the button "רישום פעילות", the card "השבוע שלי" with the week's progress
 * against the goals of the plan, and the way to everything else.
 */
function AgentHome() {
  const me = brokerById(CURRENT_BROKER_ID)
  const first = me.name.trim().split(/\s+/)[0]
  return (
    <div className="zn-home" data-zone-home>
      <section className="zn-hero">
        <h1>שלום, {first}</h1>
        <p>מה נעשה היום? רישום קצר, וההתקדמות של השבוע מתעדכנת.</p>
        <ActivityLogger className="zn-hero-log" />
        <Sparkles className="zn-hero-spark" aria-hidden />
      </section>
      <OfficeNotes />
      <NextRow />
      {/* prompt 23: the three steps of a new agent. Once all are finished it is one quiet line */}
      <OnboardingCard compact />
      <WeekCard />
      <h2 className="zn-h2">הכול במקום אחד</h2>
      <ul className="zn-tiles">
        {HOME_TILES.map((id) => {
          const s = screenById(id)!
          return (
            <li key={id}>
              <Link to={`${ZONE}/${id}`} className="zn-tile" data-tile={id}>
                <span className="zn-tile-ico" aria-hidden>
                  <s.icon />
                </span>
                <strong>{s.title}</strong>
                <small>{s.line}</small>
                <em className={`zn-chip is-sm${s.built ? ' is-open' : ''}`} data-chip={s.built ? 'open' : 'soon'}>
                  {s.built ? 'פתוח' : 'בקרוב'}
                </em>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** The first screen of the zone: the agent's home, or the manager's team. */
export function ZoneIndex() {
  const { role } = useRole()
  return role === 'manager' ? <Navigate to={homeOf('manager')} replace /> : <AgentHome />
}

/**
 * One screen of the zone. A screen of the other role is not shown: the visitor is sent to their own first screen.
 * (Interface only. A real server must refuse the other role's data by itself, see roles.ts.)
 */
export function ZoneScreen() {
  const { screen: id } = useParams()
  const { role } = useRole()
  const screen = screenById(id)
  if (!screen || (screen.role && screen.role !== role)) return <Navigate to={homeOf(role)} replace />
  if (screen.id === 'plan') return <PlanScreen />
  if (screen.id === 'activity') return <ActivityScreen />
  // the managers' own screen (prompt 20): every agent with their week, and from there to each agent's card and plan
  if (screen.id === 'team') return <TeamScreen />
  // prompt 21: the agent's own calendar, and the week of the whole team for a manager
  if (screen.id === 'calendar') return <CalendarScreen />
  if (screen.id === 'team-calendar') return <TeamCalendarScreen />
  // prompt 22: the agent's own quota of ads, and every agent's quota for a manager
  if (screen.id === 'listings') return <QuotaScreen />
  if (screen.id === 'quotas') return <QuotasScreen />
  // prompt 23: the courses of the office for the agent, the three steps of a new agent, and the content for a manager
  if (screen.id === 'learn') return <LearnScreen />
  if (screen.id === 'onboarding') return <OnboardingScreen />
  if (screen.id === 'content') return <ContentScreen />
  // prompt 24: the agent's own month against the monthly goals of the plan. There is no manager's side to it
  if (screen.id === 'report') return <ReportScreen />
  // prompt 45: the alerts, for both roles: the agent's own list by day, and what a manager can be told from the data
  if (screen.id === 'alerts') return <AlertsScreen />
  // prompt 46: the agent's own details, read from the profile of the personal page
  if (screen.id === 'profile') return <ZoneProfileScreen />
  // prompt 47: the manager's settings, only what this browser can keep
  if (screen.id === 'settings') return <SettingsScreen />
  return <Soon screen={screen} />
}
