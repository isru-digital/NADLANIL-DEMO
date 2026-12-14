import { BellRing, CalendarDays, ClipboardList, FileBarChart, Gauge, GraduationCap, Home, LibraryBig, Megaphone, MessagesSquare, Settings, Target, UserPlus, UserRound, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Role } from './data/schema'
import { COMMUNITY_FEED } from '../config/community'

/** The address of "אזור הסוכן". It opens from "המשרד שלי". */
export const ZONE = '/app/zone'
export const ZONE_NAME = 'אזור הסוכן'

/**
 * Every screen of the zone, built or not. A screen that is not built yet shows a "בקרוב" page made from these words.
 * `role` is who the screen belongs to; a screen with no role is open to both.
 */
export type ZoneScreenDef = {
  id: string
  title: string
  short?: string
  icon: LucideIcon
  role?: Role
  /** true once the screen is built: it no longer shows a "בקרוב" page */
  built?: boolean
  line: string
  points: string[]
}

export const SCREENS: ZoneScreenDef[] = [
  // ---- the agent's screens
  {
    id: 'plan',
    title: 'התוכנית שלי',
    icon: Target,
    // open to both roles: a manager sees the agent's plan (prompt 18), the data stays the agent's
    built: true,
    line: 'התוכנית העסקית והיעדים, במקום אחד.',
    points: ['יעד שנתי שמתפרק לחודשים ולשבועות', 'מה צריך לקרות השבוע כדי לעמוד ביעד', 'התקדמות מול היעד, במבט אחד'],
  },
  {
    id: 'listings',
    title: 'מודעות ונכסים',
    icon: Megaphone,
    role: 'agent',
    // built in prompt 22: how many ads were given, used and left, and writing a use
    built: true,
    line: 'כמה מודעות הוקצו, כמה בשימוש וכמה נשארו.',
    // prompt 25: the points say what is really there. The connection to יד 2 and מדלן is not built yet
    points: ['כמה מודעות נשארו', 'רישום שימוש במודעה, למעקב בלבד', 'חיבור ליד 2 ולמדלן, בקרוב'],
  },
  {
    id: 'learn',
    title: 'למידה',
    icon: GraduationCap,
    role: 'agent',
    // built in prompt 23: the courses, their lessons in order, and marking a lesson as finished
    built: true,
    line: 'ספריית הידע והקורסים של המשרד.',
    points: ['קורסים קצרים לפי נושא', 'מסמכים ותבניות של המשרד', 'מה כבר נלמד ומה הבא בתור'],
  },
  {
    id: 'activity',
    title: 'הפעילות שלי',
    icon: ClipboardList,
    role: 'agent',
    // built in prompt 19: the list of what was written, by day
    built: true,
    line: 'מה שנרשם: פגישות, הצגות נכס, עסקאות וגיוסים.',
    points: ['רישום מהיר, בשתי נגיעות', 'ההתקדמות של השבוע מול היעדים', 'מתחבר ליעדים שבתוכנית'],
  },
  {
    id: 'calendar',
    title: 'יומן ופגישות',
    icon: CalendarDays,
    role: 'agent',
    // built in prompt 21: the next meeting, the week, and setting a meeting
    built: true,
    line: 'הפגישה הבאה והשבוע, לפי יום.',
    points: ['הפגישות של היום ושל השבוע', 'פגישה שחוזרת כל שבוע', 'פגישות ליווי עם המשרד'],
  },
  {
    id: 'onboarding',
    title: 'קליטה למשרד',
    icon: UserPlus,
    role: 'agent',
    // built in prompt 23: the three steps of a new agent. On the home it is a card, not a tile
    built: true,
    line: 'הצעדים הראשונים במשרד, לפי הסדר.',
    points: ['רשימת צעדים ברורה', 'מה כבר הושלם ומה נשאר', 'למי פונים בכל שלב'],
  },
  {
    id: 'report',
    title: 'דוח חודשי',
    icon: FileBarChart,
    role: 'agent',
    // built in prompt 24: what was written in a month against the monthly goals of the plan
    built: true,
    line: 'מה נרשם בחודש, מול היעד החודשי שבתוכנית.',
    points: ['החודש מול היעד', 'מעבר לחודשים קודמים', 'הסבר פתוח לחישוב'],
  },
  // ---- the manager's screens
  {
    id: 'team',
    title: 'צוות',
    icon: Users,
    role: 'manager',
    // built in prompt 20: every agent with their week against their own plan
    built: true,
    line: 'כל הסוכנים של המשרד, במסך אחד.',
    points: ['מי בקצב טוב ולמי כדאי להציע עזרה', 'הפעילות של כל סוכן', 'כניסה לתוכנית של כל סוכן'],
  },
  {
    id: 'team-calendar',
    title: 'יומן צוות',
    icon: CalendarDays,
    role: 'manager',
    // built in prompt 21: the week of the whole team, by agent
    built: true,
    line: 'הפגישות של הצוות, לפי סוכן.',
    points: ['פגישות הליווי של השבוע', 'קביעת פגישה עם סוכן', 'מבט על כל הצוות'],
  },
  {
    id: 'quotas',
    title: 'מכסות',
    icon: Gauge,
    role: 'manager',
    // built in prompt 22: every agent's quota, with giving, using and handing back
    built: true,
    line: 'מכסת המודעות של כל סוכן.',
    points: ['כמה נוצל וכמה נשאר', 'שינוי מכסה לסוכן', 'התראה כשמכסה עומדת להיגמר'],
  },
  {
    id: 'content',
    title: 'ניהול תוכן',
    icon: LibraryBig,
    role: 'manager',
    // built in prompt 23: courses, chapters and lessons, "חובה לקליטה", hiding, and every agent's three steps
    built: true,
    line: 'הקורסים והמסמכים שהסוכנים רואים.',
    points: ['העלאת קורס או מסמך', 'סדר התכנים בספרייה', 'מי צפה במה'],
  },
  {
    id: 'settings',
    title: 'הגדרות',
    icon: Settings,
    role: 'manager',
    // built in prompt 47: the plan's starting numbers, the kinds of the bell, and the team for reading
    built: true,
    line: 'ההגדרות של אזור הסוכן.',
    points: ['יעדי ברירת מחדל למשרד', 'מי מנהל ומי סוכן', 'אילו התראות נשלחות'],
  },
  // ---- in the header, for both roles
  {
    id: 'alerts',
    title: 'התראות',
    icon: BellRing,
    // built in prompt 45: the agent's alerts by day with the reminders of the calendar, and the team's alerts for a manager
    built: true,
    line: 'מה שדורש תשומת לב, במקום אחד.',
    points: ['תזכורת לפגישה ולמשימה', 'עדכון על יעד ועל מכסה', 'הודעות מהמשרד'],
  },
  {
    id: 'profile',
    title: 'הפרופיל שלי',
    icon: UserRound,
    // built in prompt 46: the picture, the name, the areas and the specialties, from the profile of the personal page
    built: true,
    line: 'הפרטים שלכם באזור הסוכן.',
    points: ['שם, תמונה ואזורי פעילות', 'העדפות להתראות', 'מה המשרד רואה עליכם'],
  },
]

export const screenById = (id?: string) => SCREENS.find((s) => s.id === id)

/** One line of the zone's menu. `out` is a line that leaves the zone to a screen that already exists. */
export type ZoneLink = { to: string; label: string; short: string; icon: LucideIcon; end?: boolean; out?: boolean }

const link = (id: string): ZoneLink => {
  const s = screenById(id)!
  return { to: `${ZONE}/${s.id}`, label: s.title, short: s.short ?? s.title, icon: s.icon }
}

/** The agent's five: on a phone they are the bottom bar. "קהילה" leads to the existing community, it is not copied. */
export const AGENT_NAV: ZoneLink[] = [
  { to: ZONE, label: 'בית', short: 'בית', icon: Home, end: true },
  link('plan'),
  link('listings'),
  link('learn'),
  { to: COMMUNITY_FEED, label: 'קהילה', short: 'קהילה', icon: MessagesSquare, out: true },
]

/** The manager's menu. */
export const MANAGER_NAV: ZoneLink[] = [link('team'), link('team-calendar'), link('quotas'), link('content'), link('settings')]

export const navOf = (role: Role) => (role === 'manager' ? MANAGER_NAV : AGENT_NAV)
/** The first screen of each role. */
export const homeOf = (role: Role) => (role === 'manager' ? `${ZONE}/team` : ZONE)

/**
 * What the agent's home leads to besides the bottom bar: the modules that have no place in it.
 * "קליטה למשרד" is not a tile since prompt 23: the card of the three steps on the home took its place.
 */
export const HOME_TILES = ['plan', 'activity', 'calendar', 'listings', 'learn', 'report', 'alerts']
