// must stay first: it removes what an earlier session left in the browser before any store reads it
import { ListingBlock, ListingTag, OffFeedNote } from './crm/Listing'
import './config/cleanStart'
// must come before every store: it decides whose area this browser shows (a signed-in broker's own, or the demo's)
import './auth/profile'
// must come before the screens: it gives a shared lab tool its name in this look
import { ROOM_NAME } from './config/labNames'
import './styles/global.css'
import { Route } from 'react-router-dom'
import { BadgeCheck, Building2, MessageCircle } from 'lucide-react'
import { start } from './bootstrap'
import { dayNight } from './config/dayNight'
import DayNightSwitch, { DayNightCompact } from './components/DayNightSwitch'
import { PLATFORM_NAME } from './config'
import { COMMUNITY_HOME, COMMUNITY_JOIN } from './config/community'
import CommunityHome from './community/CommunityHome'
import GuestJoin from './community/GuestJoin'
import { AppIndex, CHATS_PATH, DemoFoot, OfficeOnly, ShellBrand, UpgradePost, useCommunityNav, useQuietShell } from './community/CommunityShell'
import type { ReactElement } from 'react'
import HomeGreen from './pages/HomeGreen'
import Teaser, { ToTeaser } from './pages/Teaser'
import { NADLANUP_TEASER_MODE } from './config/launchMode'
import AgentArea from './agent/AgentArea'
import AgentPage from './agent/AgentPage'
import JoinChoice from './join/JoinChoice'
import JoinOffice from './join/JoinOffice'
import OfficeStory from './office/OfficeStory'
import DemoReset from './components/DemoReset'
import { MemberBadge } from './components/MemberSwitch'
import MemberBar from './components/MemberBar'
import TieredLab, { LabBadge, LabChip } from './components/TieredLab'
import Upgrade from './pages/Upgrade'
import { OfficeHub, OfficeScreen } from './office/OfficeArea'
import NameBadge, { MatchFirst } from './office/NameBadge'
import GreenActions, { LabAction } from './green/GreenActions'
import { greenUi } from './green/ui'
import type { CommunityItem } from './data/demo'
import { FREE_IDS, PAID_IDS, walletActions } from './config/tiers'
import About from './pages/About'
import InstallGuide from './pwa/InstallGuide'
import { SignInCard } from './auth/SignInPrompt'
import GetApp from './pwa/GetApp'
import { startApp } from './pwa/pwa'
import { memberActions, useMember } from './config/member'
import { agentActions } from './agent/useAgent'
import { registerActions, registerCommunity, registerCrm, registerLab, registerNames, registerNav, registerReset, registerShell } from './config/navExtras'
import ClientsTable from './crm/ClientsTable'
import PropertyPage from './community/PropertyPage'
import ChatsRoom from './community/ChatsRoom'
import { PublishHistory } from './crm/PublishHistory'
import SignUp from './auth/SignUp'
import EarlySignup, { EARLY_PATH } from './community/EarlySignup'
import Welcome from './community/Welcome'
import { WELCOME_PATH } from './config/welcomeVideo'
import Privacy from './pages/Privacy'
import Terms from './pages/Terms'
import VipInvite from './community/VipInvite'
import { VIP_PATH } from './config/vip'
import { TERMS_PATH } from './config/terms'
import Admin from './auth/Admin'
import { AppGuard, DemoStart, Enter, Login } from './auth/Access'
import { demo } from './auth/session'
import { pickActions } from './config/pricing'
import FeedWelcome from './community/FeedWelcome'
import { CATEGORIES, CommercialSeed, cardKind, categoryOf } from './crm/categories'
import { hasRooms } from './config/propertyTypes'
import OwnerPage from './owner/OwnerPage'
import { AutoPublish, AutoPublishNote, OwnerLinkButton, fullPostOf } from './owner/OwnerPublish'
import MatchMoment from './community/MatchMoment'
import { OWNER_PATH, ownerActions } from './owner/ownerLink'
import { clientActions, clientById } from './crm/clients'
import { referralActions } from './crm/referral'
import { SendCardButton } from './crm/SendToBuyer'
import { OwnerOfProperty } from './crm/Linked'
import { CardBump, CardFrame, CardTools } from './crm/PropertyCard'
import { PriceButton } from './crm/PriceUpdate'
import PropertyPanels from './crm/PropertyPanels'
import Yad2Import, { SourceMark } from './crm/Yad2Import'
import { RecentActivity } from './crm/ActivityLog'
import BuyerPage from './crm/BuyerPage'
import { BUYER_PATH } from './crm/sendProperty'
import InviteColleague from './community/InviteColleague'
import InviteFab from './community/InviteFab'
import PublicProperty from './crm/PublicProperty'
import BuyerSharePage from './community/BuyerSharePage'
import ZoneShell from './zone/ZoneShell'
import { ZoneIndex, ZoneScreen } from './zone/ZoneScreens'
import { ZONE } from './zone/zoneNav'
import { zoneActions } from './zone/data/store'
import './styles/lite.css'
import './styles/theme-green.css'

document.documentElement.dataset.theme = 'green'
// light by day, dark in the evening: set before the first paint, so the page never flashes the other mood
dayNight.apply()
// the site as an app on the home screen: the Service Worker, and the browser's own offer to install
startApp()

// "הסוכן שלנו" and joining the office exist only in the green look
// what only the office gives: its own area, and "הסוכן שלנו" (part of the office)
registerNav({ to: CHATS_PATH, label: "צ'אטים", icon: MessageCircle })
registerNav({ to: '/app/office', label: 'המשרד שלי', short: 'המשרד', icon: Building2 })
registerNav({ to: '/app/agent', label: 'הסוכן שלנו', short: 'הסוכן', icon: BadgeCheck })
// the office member's verified mark next to names, and first place in a match
registerNames({ Badge: NameBadge, MatchNote: MatchFirst })
registerReset(() => agentActions.reset())
registerReset(() => memberActions.reset())
registerReset(() => walletActions.reset())
registerReset(() => clientActions.reset())
registerReset(() => ownerActions.reset())
registerReset(() => referralActions.reset())
registerReset(() => pickActions.reset())
registerReset(() => void zoneActions.reset())
// the CRM's clients are one simple table (search, types, matches, quick marks); the board keeps the properties
registerCrm({
  Clients: ClientsTable,
  Import: Yad2Import,
  subtitle: 'הלקוחות בטבלה אחת, והנכסים על הלוח. התאמות מהקהילה בלחיצה אחת.',
  // each view is a screen of its own, opened from the lines under "CRM" in the side menu
  heads: {
    client: { title: 'לקוחות', subtitle: 'כל הלקוחות בטבלה אחת. התאמות מהקהילה בלחיצה אחת.' },
    property: { title: 'נכסים', subtitle: 'כל הנכסים שלך במקום אחד.' },
  },
})
// the feed opens with a personal hello, four cards for what a broker came to do, and the four rooms (17.11.2026)
registerCommunity({ Top: FeedWelcome as never })
// every property put in the CRM goes up to the community by itself; a published card carries the link for its owner
// and "שיתוף בוואטסאפ" on every property card (24.11.2026)
registerCrm({
  AutoBar: AutoPublishNote,
  CardExtra: (p) => (
    <>
      {/* round 2: a frozen or sold property is not shared: one line says why, in place of the buttons */}
      {p.item.listing ? (
        <OffFeedNote />
      ) : (
        <>
          <OwnerLinkButton {...p} />
          <SendCardButton item={p.item} />
        </>
      )}
      {/* prompt 108: the reminder that is waiting, and the status of the property */}
      <ListingBlock item={p.item} inFeed={!!p.publishedTo} />
    </>
  ),
})
// a property opened together with its owner: not published by itself, and each card opens the other (prompt 35)
registerCrm({ Owner: OwnerOfProperty, ownerName: (item) => clientById(item.ownerId)?.name, postOf: fullPostOf })
// a property is a private home, an office or a business property: picked when it is opened, shown and filtered on the board
registerCrm({ categories: CATEGORIES.map(({ id, label }) => ({ id, label })), categoryOf, kindOf: cardKind, noRooms: (item) => !hasRooms(categoryOf(item), cardKind(item)) })
// the community's properties have no stages: one list of cards (Itzik 17.11.2026)
registerCrm({ flatProperties: true })
// prompt 54: every card one size, with its picture or the logo, and "עריכה" and delete at its foot
registerCrm({ Frame: CardFrame, Tools: CardTools, Bump: CardBump })
// prompt 103: a tap on a card opens the property's full details, and "עדכון מחיר" stands beside its price
registerCrm({ Panels: PropertyPanels, PriceButton })
// prompt 99: "מיובא מיד 2" at the top of a property's card
registerCrm({ Mark: SourceMark })
// prompt 108: "מוקפא" or "נמכר" at the top of a property's card
registerCrm({ Mark: (p) => (
  <>
    <SourceMark {...p} />
    <ListingTag item={p.item} />
  </>
) })
// prompt 61: "רישום פעילות" in the CRM, on the zone's one store of records, and the last records with the way to the report
// prompt 81: with "היסטוריית פרסומים" above it: what is in the community, since when, and what is not
registerCrm({
  Top: () => (
    <>
      <PublishHistory />
      <RecentActivity />
    </>
  ),
})
// the top bar (the view switch with the wallet or the quota), the office member's mark, and the lab in three layers
registerShell({ bar: MemberBar, badge: MemberBadge, lab: TieredLab })
// the community under its own name: its name at the top for a community member, no dashboard and two locked lines
// in the menu, and a strip that leads to the office's page
registerShell({ useNav: useCommunityNav, brand: ShellBrand })
// a community member sees a live community: no beta lab, demo tags or reset inside; one small demo line at the foot
registerShell({ useQuiet: useQuietShell, foot: DemoFoot })
// on a phone inside the app, the day / night switch is a small button in the top bar, not a float over the content
// day / night is in the menu that the broker's picture opens (19.11.2026); the office member's view of the demo has
// no such menu, so there the small button stays
registerShell({ topEnd: () => (useMember().isOffice ? <DayNightCompact /> : null) })
registerCommunity({ Promo: UpgradePost })
// in the menu: the way in for whoever is not signed in (the app on a phone has no address bar to type it), and the
// way to the install guide for whoever is not in the installed app
registerShell({
  account: ({ place }) => (
    <>
      <SignInCard place={place} />
      <InviteColleague place={place} />
      <GetApp place={place} />
    </>
  ),
})
registerLab({
  Chip: LabChip,
  Badge: LabBadge,
  Action: LabAction,
  groups: [
    { title: 'חינם בקהילה', sub: 'פתוח לכל חבר, תמיד', ids: FREE_IDS },
    { title: 'כלים מתקדמים', sub: 'לחבר קהילה בקרדיטים, לחבר משרד כלול במכסה החודשית', ids: PAID_IDS },
  ],
  roomName: ROOM_NAME,
  hubSub: 'כלים בגרסת בטא. חלק חינם בקהילה, והמתקדמים נפתחים בקרדיטים או כלולים במשרד.',
  hubNote: 'גרסת בטא עם נתוני דמו. אין חיוב אמיתי.',
  peekNote: 'גרסת בטא: הדגמה עם נתוני דמו בלבד.',
})

// what works in the browser in this version: a new CRM card, sharing a post, a folder link that always confirms
registerActions({
  newCard: (opts) => greenUi.open({ kind: 'card', publish: !!opts?.publish }),
  copied: 'הקישור הועתק',
})

// prompt 85: while NADLANUP_TEASER_MODE is on (config/launchMode.ts) the home page is the teaser and every address of
// the office leads to it. The office's pages are all here, untouched: with the switch off they are back as they were.
const office = (page: ReactElement) => (NADLANUP_TEASER_MODE ? <ToTeaser /> : page)

start(NADLANUP_TEASER_MODE ? <Teaser /> : <HomeGreen />, {
  // joining is a choice: the free community (the existing onboarding) or the office
  join: office(<JoinChoice />),
  appRoutes: (
    <>
      <Route path="agent" element={office(<AgentArea />)} />
      <Route path="office" element={office(<OfficeHub />)} />
      <Route path="office/:id" element={office(<OfficeScreen />)} />
      <Route path="property/:id" element={<PropertyPage />} />
      <Route path="chats" element={<ChatsRoom />} />
    </>
  ),
  routes: (
    <>
      <Route path={COMMUNITY_HOME} element={<CommunityHome />} />
      {/* "אזור הסוכן" (prompt 17): the office's area for its agents, with a frame of its own; it opens from "המשרד שלי" */}
      <Route
        path={ZONE}
        element={
          <AppGuard>
            <ZoneShell />
          </AppGuard>
        }
      >
        <Route index element={<ZoneIndex />} />
        <Route path=":screen" element={<ZoneScreen />} />
      </Route>
      {/* joining the community is real now: a form, an approver's yes, and a sign-in link by e-mail */}
      <Route path={COMMUNITY_JOIN} element={<SignUp />} />
      <Route path="/join/community" element={<SignUp />} />
      {/* the early sign-up of the community, the landing page of the Facebook campaign (prompt 78) */}
      <Route path={EARLY_PATH} element={<EarlySignup />} />
      <Route path={WELCOME_PATH} element={<Welcome />} />
      <Route path="/privacy" element={<Privacy />} />
      {/* prompt 110: the terms, and the page a VIP invitation opens. Both stay open while the teaser is up */}
      <Route path={TERMS_PATH} element={<Terms />} />
      <Route path={VIP_PATH} element={<VipInvite />} />
      <Route path="/kehila/login" element={<Login />} />
      <Route path="/kehila/enter" element={<Enter />} />
      <Route path="/kehila/admin" element={<Admin />} />
      {/* the link for presentations: the open demo, with the example user */}
      <Route path="/demo" element={<DemoStart />} />
      <Route path="/join/office" element={office(<JoinOffice />)} />
      {/* the office's page on its own, for the community's public page (inside the app it is "המשרד") */}
      <Route path="/office" element={office(<OfficeStory standalone />)} />
      <Route path="/agent/:slug" element={office(<AgentPage />)} />
      <Route path="/about" element={office(<About />)} />
      <Route path="/install" element={<InstallGuide />} />
      <Route path="/upgrade" element={office(<Upgrade />)} />
      <Route path={OWNER_PATH} element={<OwnerPage />} />
      {/* the property as the buyer sees it, from the broker's WhatsApp message */}
      <Route path={BUYER_PATH} element={<BuyerPage />} />
      {/* and the short one, of a property that is kept on the server: nadlanup.co.il/p/:id (prompt 77) */}
      <Route path="/p/:id" element={<PublicProperty />} />
      {/* prompt 90: a property post that a broker of the community sent to a buyer: nadlanup.co.il/p/s/:token.
          Open while the teaser is up too: a buyer never lands on the "coming soon" page */}
      <Route path="/p/s/:token" element={<BuyerSharePage />} />
    </>
  ),
  // the "start again" tab is for the demo only: a real launch builds with VITE_DEMO_RESET=false
  // the corner switch: light (day) or dark (night), instead of the old navy / green comparison
  switcher: <DayNightSwitch />,
  // a community member has no dashboard: the first screen inside is the feed
  appIndex: <AppIndex />,
  // the community's screens are for approved brokers (and staff, and a presentation of the demo)
  appGuard: (app) => <AppGuard>{app}</AppGuard>,
  // the landing page builder and the digital folder belong to the office
  gate: (id, screen) => <OfficeOnly id={id}>{screen}</OfficeOnly>,
  overlay: (
    <>
      <GreenActions />
      <AutoPublish />
      {/* the match moment: what fits a property or a buyer I share; in the demo the other broker's side is played */}
      <MatchMoment sim={demo} />
      {/* prompt 67: the invitation to join, for a visitor who walked into the feed and is not signed in */}
      <GuestJoin />
      {/* prompt 84: "הזמנת קולגה" as a floating button, on a phone only */}
      <InviteFab />
      {/* the demo's own example data and its start-again tab are not for a real broker's area */}
      {demo && <CommercialSeed />}
      {demo && import.meta.env.VITE_DEMO_RESET !== 'false' ? <DemoReset /> : null}
    </>
  ),
})

// the tab carries the office's name; the community's own page sets its own while it is open
document.title = `${PLATFORM_NAME} | משרד תיווך ארצי`
