import { ListingNotices, useListingNotices } from '../crm/Listing'
import { dealOf, searchDeal } from '../config/deal'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Bell,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Handshake,
  HelpCircle,
  Home,
  ImagePlus,
  LayoutGrid,
  Lock,
  MapPin,
  MessageCircle,
  MessagesSquare,
  Plus,
  Radar,
  Search,
  Share2,
  Sparkles,
  Trophy,
  UserRound,
  UserRoundPen,
  X,
  RotateCw,
} from 'lucide-react'
import { CURRENT_BROKER_ID, asset } from '../config'
import { topicById, topicHidden, topics } from '../config/topics'
import type { TopicId } from '../config/topics'
import { atOf, brokerById, brokers, cities, fitsSearch, formatPriceShort, inFeed, inStories, roomsLabel, sortFeed, propPriceShort } from '../data/demo'
import type { CommunityItem } from '../data/demo'
import { GROUPS, KINDS, kindFits, searchGroup } from '../config/propertyTypes'
import type { PropGroup } from '../config/propertyTypes'
import { hoodOf, propertyKind } from '../community/match'
import { MoneyInput } from '../components/MoneyInput'
import { RangeSlider } from '../components/RangeSlider'
import { RENT_LADDER, SALE_LADDER, hasCoop } from '../config/coop'
import { ShareBanner } from '../community/ShareBanner'
import { hasPlaces, loadPlaces, nameKey } from '../config/places'
import { assignedCities, cityLocked } from '../config/cityAccess'
import { MAX_BROKER_CITIES } from '../config/brokerCities'
import { CityCount, CityLimitNote, useCityNudge } from '../components/CityLimit'
import { CityLockNote } from '../components/CityLockNote'
import ProfileEdit from '../community/ProfileEdit'
import { CoverArt } from '../components/ProfileCover'
import { addressLine, streetOf } from '../community/place'
import { Toggle } from '../components/Toggle'
import { findCities } from '../config/cities'
import { BUSY_WORDS, SendError, keepPhoto, useDropPhotos } from '../green/photoUpload'
import '../styles/post-form.css'
import { useStore } from '../store'
import { onServer } from '../crm/serverCrm'
import { signedIn } from '../auth/session'
import { live, loadFeed, useLive } from '../community/live'
import { LiveExpired, LiveSkeleton, LiveTrouble } from '../community/LiveChat'
import '../styles/live.css'
import { actionSlots, communitySlots } from '../config/navExtras'
import FeedSearch from '../community/FeedSearch'
import { Avatar, EASE, Modal } from '../components/ui'
import CommunityCard from '../components/CommunityCard'
import { BuyerPicker, PropertyPicker, ReferralSheet } from '../community/PublishPickers'
import BrokerFinder from '../community/BrokerFinder'
import { VALUE_LINES } from '../community/FeedWelcome'
import type { Intent } from '../community/FeedWelcome'
import { anyMutual, isMutual, matchUi } from '../community/match'
import '../styles/match.css'
import '../styles/community.css'
import '../styles/feed.css'
import '../styles/property.css'
import '../styles/banners.css'

type View = TopicId | 'all'

/**
 * The filters of properties and of buyers: city, rooms, money and sale or rent. Empty means "all".
 * The money is a range since 22.11.2026 (Itzik: two boxes, the least and the most, written like the price of a
 * property, with quick ranges beside them). Both are plain numbers as text; "" is "no end on this side".
 */
type Filter = { city: string; rooms: string; priceMin: string; priceMax: string; deal: '' | 'sale' | 'rent'; renewal: boolean; kind: string; hood: string; fullCoop: boolean }
const NO_FILTER: Filter = { city: '', rooms: '', priceMin: '', priceMax: '', deal: '', renewal: false, kind: '', hood: '', fullCoop: false }
/** a neighbourhood in the filter: "city|key", the key being one way of writing its name (config/places.ts) */
const hoodValue = (city: string, hood: string) => `${city}|${nameKey(hood)}`
/** the kind of property in the filter: "home|דירה" is one kind, "home|" is the whole group */
const kindKey = (group: PropGroup, kind = '') => `${group}|${kind}`
const readKind = (key: string) => {
  const [group, kind] = key.split('|') as [PropGroup, string]
  return { group, kind }
}
/** the ladders of the slider above the two boxes: 0 to 100,000,000 ₪ for a price, 0 to 30,000 ₪ for a rent,
    with small steps where the prices are (config/coop.ts). An amount written by hand may be between two rungs. */
const ROOMS = ['2', '3', '4', '5']

/** does a property or a buyer's search pass the filter? */
function passes(it: CommunityItem, f: Filter) {
  if (it.property) {
    const p = it.property
    const rooms = parseFloat(p.rooms)
    if (f.city && it.city !== f.city) return false
    if (f.hood && hoodValue(it.city, hoodOf(p)) !== f.hood) return false
    if (f.kind) {
      const want = readKind(f.kind)
      const has = propertyKind(p, it.title)
      if (has.group !== want.group || (want.kind && has.kind !== want.kind)) return false
    }
    if (f.renewal && !p.renewal) return false
    // "שת"פ מלא": no fee between the brokers, each takes from its own client. It is the fee at 0% (config/coop.ts),
    // so a property published before the fee existed, which has no fee at all, is not one of them.
    if (f.fullCoop && !(hasCoop(p.coopPct) && p.coopPct === 0)) return false
    if (f.deal && dealOf(p) !== f.deal) return false
    if (f.rooms && (f.rooms === '5' ? rooms < 5 : Math.floor(rooms) !== Number(f.rooms))) return false
    // a price is a sale price unless "השכרה" is chosen, so a rent never passes a sale price
    if ((f.priceMin || f.priceMax) && dealOf(p) !== (f.deal || 'sale')) return false
    if (f.priceMin && p.price < Number(f.priceMin)) return false
    if (f.priceMax && p.price > Number(f.priceMax)) return false
    return true
  }
  if (it.search) {
    const s = it.search
    if (f.city && !s.cities.includes(f.city)) return false
    if (f.hood && !(s.neighborhoods ?? []).some((h) => s.cities.some((c) => hoodValue(c, h) === f.hood))) return false
    // a buyer who looks for this kind of property (a buyer who named no kind takes every kind of the group)
    if (f.kind) {
      const want = readKind(f.kind)
      if (searchGroup(s) !== want.group || (want.kind && !kindFits({ group: want.group, kind: want.kind }, s.kinds, want.group))) return false
    }
    if (f.deal && searchDeal(s) !== f.deal) return false
    if (f.rooms && (f.rooms === '5' ? s.roomsMax < 5 : Number(f.rooms) < s.roomsMin || Number(f.rooms) > s.roomsMax)) return false
    if ((f.priceMin || f.priceMax) && searchDeal(s) !== (f.deal || 'sale')) return false
    if (f.priceMin && s.budget < Number(f.priceMin)) return false
    if (f.priceMax && s.budget > Number(f.priceMax)) return false
    return true
  }
  return true
}

const demoPhotos = ['img/win-01.webp', 'img/prop-07.webp', 'img/prop-05.webp', 'img/prop-01.webp']

export default function Community() {
  const [params, setParams] = useSearchParams()
  const lv = useLive()
  const { items: everything, myCities: chosenCities, setMyCities, notices, markNoticesRead, clearFresh, addItem, toast, crm } = useStore()
  // the feed and every list made of it hold posts only: a story that was not also published as a post is not in them.
  // The order is newest first, always (22.11.2026): what was lifted by "הקפצה למעלה" counts as published then.
  const items = useMemo(() => sortFeed(everything.filter(inFeed)), [everything])
  const me = brokerById(CURRENT_BROKER_ID)
  // prompt 81: a broker sees the cities of their profile. What was chosen in the filter narrows them, and never opens
  // another city; with nothing chosen, all of them. Whoever has no city in a profile chooses freely, as before
  const assigned = assignedCities()
  const assignedKey = assigned.join('|')
  const myCities = useMemo(() => {
    if (!assigned.length) return chosenCities
    const some = chosenCities.filter((c) => assigned.includes(c))
    return some.length ? some : assigned
  }, [chosenCities, assignedKey]) // eslint-disable-line react-hooks/exhaustive-deps
  // the broker's own cities first (also one that is not in the platform's short list), then the others, locked
  const allCities = useMemo(() => [...new Set([...assigned, ...cities])], [assignedKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const narrowed = !assigned.length || myCities.length < assigned.length
  const everywhere = assigned.length ? 'כל הערים שלי' : 'כל הארץ'
  // the locked city that was tapped, said under the list
  const [lockedCity, setLockedCity] = useState('')
  const [editMe, setEditMe] = useState(false)
  const firstName = me.name.split(' ')[0]
  const raw = params.get('topic')
  const view: View = topics.some((t) => t.id === raw) ? (raw as TopicId) : 'all'
  const topic = view === 'all' ? null : topicById(view)
  const focusId = params.get('item')

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>(NO_FILTER)
  const filterable = view === 'coop' || view === 'seeking'
  // properties and buyers have their own filters: moving between them starts clean
  useEffect(() => setFilter(NO_FILTER), [view])
  const [citiesOpen, setCitiesOpen] = useState(false)
  // what was typed in the box of the cities picker, and the cities it leaves
  const [cityFind, setCityFind] = useState('')
  const [noticesOpen, setNoticesOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  // a stable closer: the window takes the focus again when its closer changes, and that shut the phone's keyboard after
  // every letter of a search (prompt 102)
  const closeSearch = useCallback(() => setSearchOpen(false), [])
  // the search and the bell are icons of the app's top bar now (community/TopActions.tsx): they come here with
  // ?open=search or ?open=notices, from this screen or from any other
  const ask = params.get('open')
  useEffect(() => {
    if (!ask) return
    if (ask === 'search') setSearchOpen(true)
    if (ask === 'notices') setNoticesOpen(true)
    const next = new URLSearchParams(params)
    next.delete('open')
    setParams(next, { replace: true })
  }, [ask]) // eslint-disable-line react-hooks/exhaustive-deps
  const [composer, setComposer] = useState<{ topicId: TopicId; photo?: boolean; story?: boolean } | null>(null)
  // the story that is open, by its id: which broker it belongs to is found from it
  const [story, setStory] = useState<string | null>(null)
  // prompt 108: the reminders about my own properties are read from their cards, and count with the rest
  const listingNotices = useListingNotices()
  const unread = notices.filter((n) => !n.read).length + listingNotices.unread

  // prompt 28 (Ofek): the feed opens on "הערים שלי". "עיר אחרת" looks at one other city for a while, in the address
  // (?city=), so the broker's own list is never touched and a fresh visit is back on it
  const rawCity = params.get('city')
  const otherCity = rawCity && allCities.includes(rawCity) && !cityLocked(rawCity) ? rawCity : null
  const [otherOpen, setOtherOpen] = useState(false)
  const [otherFind, setOtherFind] = useState('')
  const goCity = (c: string | null) => {
    const next = new URLSearchParams(params)
    next.delete('item')
    if (c) next.set('city', c)
    else next.delete('city')
    setParams(next, { replace: true })
  }
  // moving between the rooms keeps the city that is being looked at
  const setView = (v: View) => setParams(v === 'all' ? (otherCity ? { city: otherCity } : {}) : otherCity ? { topic: v, city: otherCity } : { topic: v }, { replace: true })
  const focus = (topicId: TopicId, itemId: string) => setParams({ topic: topicId, item: itemId }, { replace: true })

  const inOther = (it: CommunityItem, c: string) => it.city === c || !!it.search?.cities.includes(c) || it.referral?.toCity === c
  // prompt 81: a referral is seen, and taken, only by who works in the city it is for (and by who sent it)
  const canTake = (it: CommunityItem) => !it.referral || it.authorId === me.id || !cityLocked(it.referral.toCity)
  const inCities = (it: CommunityItem) => canTake(it) && (otherCity ? inOther(it, otherCity) : inMine(it))
  const inMine = (it: CommunityItem) =>
    myCities.length === 0 ||
    it.authorId === me.id ||
    myCities.includes(it.city) ||
    !!it.search?.cities.some((c) => myCities.includes(c)) ||
    (!!it.referral && myCities.includes(it.referral.toCity))

  const scoped = useMemo(() => items.filter(inCities), [items, myCities, otherCity]) // eslint-disable-line react-hooks/exhaustive-deps
  const q = query.trim()
  const hasWords = (it: CommunityItem) =>
    !q || [it.title ?? '', it.body, it.city, brokerById(it.authorId).name, it.property?.area ?? '', ...(it.search?.wants ?? [])].some((v) => v.includes(q))
  const visible = scoped.filter((it) => (view === 'all' || it.topicId === view) && (!filterable || passes(it, filter)) && hasWords(it))
  // the search screen looks in every room
  const found = scoped.filter(hasWords)

  // which posts fit something of mine
  const myProperties = items.filter((it) => it.authorId === me.id && it.property)
  const mySearches = items.filter((it) => it.authorId === me.id && it.search)
  const matchFor = (it: CommunityItem) => {
    if (it.authorId === me.id) return undefined
    if (it.search) {
      const p = myProperties.find((m) => fitsSearch(it.search!, { ...m.property!, city: m.city }))
      return p ? `הנכס שלך "${p.title}" מתאים לבקשה הזאת` : undefined
    }
    if (it.property) {
      const s = mySearches.find((m) => fitsSearch(m.search!, { ...it.property!, city: it.city }))
      return s ? `זה יכול להתאים לך: "${s.title}"` : undefined
    }
    return undefined
  }
  const matches = items.filter((it) => matchFor(it))
  // the row of stories: what was published as a story (and what was there before the two were told apart)
  // prompt 69: a broker is in the row once, whatever the number of stories, and they are watched one after the other
  const stories = useMemo(() => byBroker(everything.filter((it) => inCities(it) && inStories(it))), [everything, myCities, otherCity]) // eslint-disable-line react-hooks/exhaustive-deps

  // "new" highlight settles after a while
  useEffect(() => {
    if (!everything.some((c) => c.fresh)) return
    const t = window.setTimeout(clearFresh, 12000)
    return () => window.clearTimeout(t)
  }, [everything, clearFresh])

  // deep link from an alert: bring the post into view
  useEffect(() => {
    if (!focusId) return
    const t = window.setTimeout(() => {
      document.getElementById(`ci-${focusId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 450)
    return () => window.clearTimeout(t)
  }, [focusId, view])

  /**
   * The cities of the filter (Itzik 22.11.2026). Removing the last one used to leave nothing to press, and no city to
   * come back to: an empty list means the whole country, which is also where a broker starts, so the feed cannot tell
   * the two apart by itself. `emptied` remembers that the broker emptied the list here, and only then the gentle line
   * with "הוספת עיר" takes the row's place. Adding a city puts the row back.
   */
  const [emptied, setEmptied] = useState(false)
  // prompt 88: whoever has no city in a profile (the example user, a visitor) picks "הערים שלי" right here, three at
  // most. A broker with cities in the profile only narrows them here, and adds a city in "עריכת פרופיל"
  const [cityNudge, cityBlocked] = useCityNudge()
  const freePick = !assigned.length
  const cityFull = freePick && myCities.length >= MAX_BROKER_CITIES
  const toggleCity = (c: string) => {
    if (cityLocked(c)) return setLockedCity(c)
    if (cityFull && !myCities.includes(c)) return cityBlocked()
    setLockedCity('')
    const next = myCities.includes(c) ? myCities.filter((x) => x !== c) : [...myCities, c]
    setEmptied(next.length === 0 && !assigned.length)
    setMyCities(next)
  }
  const clearCities = () => {
    setEmptied(!assigned.length)
    setMyCities([])
  }
  // one letter or more narrows the list; a city already chosen stays in it, with its tick, so it can be removed there
  const cityHits = useMemo(() => {
    const typed = cityFind.trim()
    // typing looks in every city of Israel (26.11.2026), the platform's own cities first
    return typed ? [...new Set([...allCities.filter((c) => c.includes(typed)), ...findCities(typed, 12)])] : allCities
  }, [cityFind, allCities])
  // the box starts empty every time the picker opens
  useEffect(() => {
    if (!citiesOpen) setCityFind('')
  }, [citiesOpen])
  // and says nothing about a locked city until one is tapped
  useEffect(() => setLockedCity(''), [citiesOpen, otherOpen, searchOpen])
  const toProfile = () => {
    setCitiesOpen(false)
    setOtherOpen(false)
    setSearchOpen(false)
    setEditMe(true)
  }
  // sharing a property or a buyer: pick from the CRM, or add a new one (saved in the CRM and published)
  const [pick, setPick] = useState<'property' | 'buyer' | 'new-buyer' | 'referral' | null>(null)
  const [refCity, setRefCity] = useState('')
  // the choices of the share sheet at the top of the feed: each goes straight to the form that was already there
  const onIntent = (i: Intent) => {
    if (i === 'property') setPick('property')
    else if (i === 'buyer') setPick('buyer')
    else if (i === 'referral') {
      setRefCity('')
      setPick('referral')
    } else if (i === 'learn') openComposer('knowledge')
    else if (i === 'win') openComposer('wins')
    else openComposer('posts', i === 'photo')
  }
  // prompt 65: a new property added from the community page goes up to the community as soon as it is saved
  const newProperty = () => (actionSlots.newCard ? actionSlots.newCard({ publish: true }) : setPick('property'))
  const openComposer = (topicId?: TopicId, photo?: boolean, story?: boolean) =>
    setComposer({ topicId: topicId ?? (topic?.compose ? topic.id : 'posts'), photo, story })

  const publish = (topicId: TopicId, body: string, image: string | undefined, show: 'feed' | 'story' | 'both') => {
    addItem({
      id: `u${Date.now()}`,
      topicId,
      authorId: me.id,
      // the example user works in תל אביב. A real person's post carries their own first city, or none (19.11.2026)
      city: signedIn ? me.area : 'תל אביב',
      time: 'עכשיו',
      body,
      likes: 0,
      comments: [],
      image,
      fresh: true,
      show,
    })
    setComposer(null)
    // a story is seen in the row of stories, which is at the top of the whole feed
    setView(show === 'story' || view === 'all' ? 'all' : topicId)
    toast(show === 'story' ? 'הסטורי עלה. הוא מופיע בשורת הסטורי בלבד' : show === 'both' ? `פורסם בנושא "${topicById(topicId).name}", וגם כסטורי` : `פורסם בנושא "${topicById(topicId).name}"`)
    if (show !== 'feed') window.setTimeout(() => document.querySelector('.stories')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350)
  }

  const myStats = [
    { label: 'נכסים בקהילה', value: myProperties.length },
    { label: 'חיפושים שמורים', value: mySearches.length },
    { label: 'פוסטים', value: items.filter((it) => it.authorId === me.id && !it.property && !it.search && !it.referral).length },
  ]

  return (
    <div className={`fbx-page${communitySlots.Top ? ' is-light' : ''}`}>
      {/* -------------------------------------------------------- top bar */}
      {/* In the green version these three moved off the page (Itzik 19.11.2026): the search and the cities are the
          search screen, behind the search icon of the app's top bar, and the bell is an icon there too. */}
      {communitySlots.Top && <h1 className="sr-only">קהילה</h1>}
      {!communitySlots.Top && (
      <header className="fbx-top">
        <h1>קהילה</h1>
        <label className="fbx-search">
          <Search />
          <span className="sr-only">חיפוש בקהילה</span>
          <input type="search" placeholder="חיפוש: עיר, מתווך, נכס" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && (
            <button type="button" aria-label="ניקוי חיפוש" onClick={() => setQuery('')}>
              <X />
            </button>
          )}
        </label>
        <div className="page-head-actions fbx-top-actions">
          <button className="fbx-pill" onClick={() => setCitiesOpen(true)}>
            <MapPin />
            {otherCity ?? (myCities.length === 0 ? 'כל הערים' : myCities.length === 1 ? myCities[0] : `${myCities.length} ערים`)}
          </button>
          <button className="fbx-round bell" aria-label={`התראות, ${unread} חדשות`} onClick={() => setNoticesOpen(true)}>
            <Bell />
            <span className="sr-only">התראות</span>
            {unread > 0 && <b className="bell-count num">{unread}</b>}
          </button>
        </div>
      </header>
      )}

      <div className="fbx">
        {/* ---------------------------------------------- start column */}
        <aside className="fbx-start">
          <section className="fb me-card">
            {/* prompt 81: the broker's own background or logo, when there is one */}
            {me.cover ? (
              <CoverArt cover={me.cover} kind={me.coverKind} className="me-cover is-own" />
            ) : (
              <div className="me-cover">
                <img src={asset('img/skyline.webp')} alt="" />
              </div>
            )}
            <div className="me-body">
              <Avatar src={me.avatar} name={me.name} size={68} ring />
              <strong>{me.name}</strong>
              <span data-tagline>{[me.title, me.area].filter(Boolean).join(' · ')}</span>
              {signedIn && (
                <button type="button" className="me-edit" onClick={() => setEditMe(true)} data-act="me-edit">
                  <UserRoundPen aria-hidden /> עריכת אפיון ורקע
                </button>
              )}
              <ul>
                {myStats.map((s) => (
                  <li key={s.label}>
                    <b className="num">{s.value}</b>
                    {s.label}
                  </li>
                ))}
              </ul>
              <Link to="/b/demo" className="me-link">
                הדף העסקי שלי
                <ChevronLeft />
              </Link>
            </div>
          </section>

          <div className="fbx-label">נושאים</div>
          <nav className="comm-rail" aria-label="נושאי הקהילה">
            <RailButton active={view === 'all'} onClick={() => setView('all')} icon={<LayoutGrid />} label="כל הנושאים" count={scoped.length} />
            {topics.filter((t) => !topicHidden(t.id)).map((t) => (
              <RailButton
                key={t.id}
                active={view === t.id}
                onClick={() => setView(t.id)}
                icon={<t.icon />}
                label={t.name}
                tone={t.tone}
                count={scoped.filter((it) => it.topicId === t.id).length}
                fresh={scoped.some((it) => it.topicId === t.id && it.fresh)}
              />
            ))}
          </nav>
        </aside>

        {/* ------------------------------------------------------ feed */}
        <div className="comm-feed">
          {/* the green version's top of the feed: the share line and the rooms (Itzik 19.11.2026: light, the first
              post seen without scrolling) */}
          {communitySlots.Top && <communitySlots.Top items={scoped} view={view} onView={setView as (v: never) => void} onIntent={onIntent} cityChip={{ label: otherCity ?? 'הערים שלי', other: !!otherCity, onOpen: () => setOtherOpen(true) }} />}
          {/* the call to bring your own properties in (23.11.2026), closed for the day with its X */}
          <ShareBanner onAdd={newProperty} />
          {/* "מציאת מתווך בעיר אחרת": the referrals room opens with a search of brokers by city */}
          {topic?.id === 'referrals' && communitySlots.Top && (
            <BrokerFinder
              onOpenReferral={(c) => {
                setRefCity(c ?? '')
                setPick('referral')
              }}
            />
          )}
          {topic && !(topic.id === 'referrals' && communitySlots.Top) && (
            <section className={`fb topic-head tone-${topic.tone}`}>
              <span className="topic-head-icon">
                <topic.icon />
              </span>
              <div>
                <h2>{topic.name}</h2>
                <p>{topic.description}</p>
              </div>
              {topic.compose && topicHidden(topic.id) ? null : topic.compose ? (
                <button className="btn btn-gold btn-sm" onClick={() => openComposer(topic.id)}>
                  <Plus />
                  פוסט חדש
                </button>
              ) : topic.id === 'coop' ? (
                <div className="topic-acts">
                  <button className="btn btn-gold btn-sm" onClick={() => setPick('property')} data-act="pick-property">
                    <Home />
                    בחירה מהנכסים הקיימים שלי
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={newProperty} data-act="add-property">
                    <Plus />
                    נכס חדש
                  </button>
                </div>
              ) : topic.id === 'seeking' ? (
                <div className="topic-acts">
                  <button className="btn btn-gold btn-sm" onClick={() => setPick('buyer')} data-act="pick-buyer">
                    <UserRound />
                    {/* prompt 26 (Ofek): in place of "בחירת קונה מה-CRM" */}
                    בחירה מהקונים שלי
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setPick('new-buyer')} data-act="add-buyer">
                    <Plus />
                    קונה חדש
                  </button>
                </div>
              ) : (
                <Link to="/app/crm" className="btn btn-gold btn-sm">
                  <Share2 />
                  פרסום מה-CRM
                </Link>
              )}
            </section>
          )}

          {!topic && stories.length > 0 && (
            <div className="stories" aria-label="סטורי">
              <button className="story story-add" onClick={() => openComposer('posts', true, true)} data-act="new-story">
                <img src={asset(me.avatar)} alt="" />
                <span className="story-plus">
                  <Plus />
                </span>
                <strong>סטורי חדש</strong>
              </button>
              {stories.map((own) => {
                // the tile shows the newest picture, and opens on the oldest: the new one is the continuation
                const s = own[own.length - 1]
                const b = brokerById(s.authorId)
                return (
                  <button
                    key={s.authorId}
                    className="story"
                    onClick={() => setStory(own[0].id)}
                    aria-label={`סטורי מאת ${b.name}${own.length > 1 ? `, ${own.length} תמונות` : ''}`}
                    data-story={s.id}
                    data-story-by={s.authorId}
                  >
                    <img src={asset(s.image!)} alt="" loading="lazy" />
                    <span className="story-face">
                      <Avatar src={b.avatar} name={b.avatar ? '' : b.name} size={36} ring />
                    </span>
                    <strong>{b.name}</strong>
                  </button>
                )
              })}
            </div>
          )}

          {filterable && (
            <FilterBar
              kind={view === 'coop' ? 'properties' : 'buyers'}
              filter={filter}
              onChange={setFilter}
              count={visible.length}
              cities={[...new Set(items.filter((it) => it.topicId === view).flatMap((it) => (it.search ? it.search.cities : [it.city])))].sort((a, b) => a.localeCompare(b, 'he'))}
              hoods={(() => {
                // the names written on the posts, each only under its own city. A search of several cities does not say
                // which of them its neighbourhood is in, so it gives none (prompt 81: it used to give them to the first)
                const seen = new Map<string, { value: string; label: string; city: string }>()
                for (const it of items.filter((x) => x.topicId === view)) {
                  const pairs = it.property ? [[it.city, hoodOf(it.property)]] : it.search?.cities.length === 1 ? (it.search.neighborhoods ?? []).map((h) => [it.search!.cities[0], h]) : []
                  for (const [c, h] of pairs) if (h && c && !seen.has(hoodValue(c, h))) seen.set(hoodValue(c, h), { value: hoodValue(c, h), label: h, city: c })
                }
                return [...seen.values()]
              })()}
            />
          )}

          {/* no match of this broker's has happened yet, and nothing has to be done about it: they are told it will
              come to them (23.11.2026). It goes as soon as the first match is made. */}
          {view === 'coop' && !anyMutual() && (
            <section className="bnr bnr-calm" data-banner="calm">
              <span className="bnr-icon" aria-hidden>
                <Bell />
              </span>
              <p className="bnr-text">אל דאגה, ברגע שיהיה מאצ' יישלח לך עדכון</p>
            </section>
          )}

          {/* with the share line at the top (above), this older line would say the same thing twice */}
          {!communitySlots.Top && (!topic || topic.compose) && (
            <section className="fb composer-pill">
              <div className="composer-row">
                <Avatar src={me.avatar} name={me.name} size={42} />
                <button className="composer-fake" onClick={() => openComposer()}>
                  {topic?.id === 'knowledge' ? `יש שאלה, ${firstName}?` : topic?.id === 'wins' ? `סגרת עסקה, ${firstName}?` : `מה חדש אצלך, ${firstName}?`}
                </button>
              </div>
              <div className="composer-quick">
                <button onClick={() => openComposer('posts', true)}>
                  <ImagePlus style={{ color: '#74d3a8' }} />
                  תמונה
                </button>
                <button onClick={() => openComposer('knowledge')}>
                  <HelpCircle style={{ color: '#93b6f9' }} />
                  שאלה
                </button>
                {!topicHidden('wins') && (
                  <button onClick={() => openComposer('wins')}>
                    <Trophy style={{ color: '#e6cd92' }} />
                    עסקה שנסגרה
                  </button>
                )}
                <button onClick={() => setPick('property')} data-act="quick-property">
                  <Share2 style={{ color: '#c3b1f4' }} />
                  נכס לשיתוף
                </button>
              </div>
            </section>
          )}

          {/* prompt 28: which cities the feed shows, two choices side by side. The chosen one carries a tick, not only
              a colour. "הערים שלי" is also the way back from another city */}
          <div className="city-scope" role="group" aria-label="אילו ערים מוצגות בפיד" data-city-scope>
            <button type="button" className="cs-opt" aria-pressed={!otherCity} onClick={() => goCity(null)} data-act="my-cities">
              {otherCity ? <MapPin aria-hidden data-mark="off" /> : <Check aria-hidden data-mark="on" />}
              <span className="cs-words">
                <b>הערים שלי</b>
                <small>{otherCity ? 'חזרה לערים שלי' : myCities.length === 0 ? 'כל הארץ' : myCities.length <= 2 ? myCities.join(', ') : `${myCities.length} ערים`}</small>
              </span>
            </button>
            <button type="button" className="cs-opt" aria-pressed={!!otherCity} aria-haspopup="dialog" onClick={() => setOtherOpen(true)} data-act="other-city">
              {otherCity ? <Check aria-hidden data-mark="on" /> : <MapPin aria-hidden data-mark="off" />}
              <span className="cs-words">
                <b>{otherCity ?? 'עיר אחרת'}</b>
                <small>{otherCity ? 'עיר אחרת, להחלפה' : 'בחירת עיר'}</small>
              </span>
              <ChevronDown aria-hidden className="cs-more" />
            </button>
          </div>

          {!otherCity && (myCities.length > 0 || q) && (
            <div className="city-bar" data-city-bar>
              <span>מוצג לפי:</span>
              {q && (
                <button className="tag tag-blue city-chip" onClick={() => setQuery('')}>
                  "{q}"
                  <X />
                </button>
              )}
              {myCities.map((c) => (
                <button key={c} className="tag tag-gold city-chip" onClick={() => toggleCity(c)} aria-label={`הסרת ${c}`} data-city-chip={c}>
                  {c}
                  <X />
                </button>
              ))}
              {/* a city that was removed comes back from here (22.11.2026): the list of the platform's cities, with a
                  box to type in, the way the streets are picked */}
              <button className="city-add" onClick={() => setCitiesOpen(true)} data-act="add-city">
                <Plus />
                הוספת עיר
              </button>
              {myCities.length > 0 && narrowed && (
                <button className="city-clear" onClick={clearCities}>
                  הצגת {everywhere}
                </button>
              )}
            </div>
          )}
          {/* the broker removed the last city: one gentle line, and the way back */}
          {!otherCity && myCities.length === 0 && emptied && (
            <div className="city-none" role="status" data-city-none>
              <MapPin aria-hidden />
              <p>
                אין עיר בסינון, ומוצג כל הארץ. אפשר להוסיף עיר ולראות רק מה שרלוונטי אליה.
              </p>
              <button className="city-add" onClick={() => setCitiesOpen(true)} data-act="add-city-empty">
                <Plus />
                הוספת עיר
              </button>
            </div>
          )}

          {/* prompt 83, a real broker: the feed is the server's. On its way, failed, signed out, or still empty */}
          {live && lv.expired ? (
            <LiveExpired />
          ) : live && everything.length === 0 && lv.phase === 'failed' ? (
            <LiveTrouble text={lv.error} onRetry={() => void loadFeed()} />
          ) : live && everything.length === 0 && lv.phase !== 'ready' ? (
            <LiveSkeleton rows={3} />
          ) : live && everything.length === 0 ? (
            <div className="lv-empty fb" role="status" data-feed="empty">
              <i aria-hidden>
                <MessagesSquare />
              </i>
              <strong>הקהילה מתחילה כאן</strong>
              <p>עוד לא פורסם כלום בערים שלך. פוסט ראשון, נכס או קונה שמפרסמים עכשיו יופיעו כאן לכל המתווכים בעיר.</p>
              <div className="lv-empty-acts">
                <button type="button" className="btn btn-gold" onClick={() => openComposer('posts')} data-act="first-post">
                  <Plus aria-hidden /> פוסט ראשון
                </button>
              </div>
            </div>
          ) : null}
          <div className="ci-list" data-feed={live ? lv.phase : 'demo'}>
            <AnimatePresence initial={false}>
              {visible.flatMap((it, i) => [
                <motion.div
                  key={it.id}
                  className="ci-wrap"
                  initial={{ opacity: 0, y: 26, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.5, ease: EASE }}
                >
                  <CommunityCard item={it} match={matchFor(it)} />
                </motion.div>,
                // once, after the fourth post of "הכול": the office's quiet post (it left the top of the page)
                ...(communitySlots.Promo && view === 'all' && !q && i === 3 && visible.length > 4 ? [<communitySlots.Promo key="promo" />] : []),
                // now and then, between the posts, one short line on what sharing brings
                ...(communitySlots.Top && i % 5 === 2 && i < visible.length - 1
                  ? [
                      <p key={`v-${i}`} className="feed-value" data-value>
                        {VALUE_LINES[Math.floor(i / 5) % VALUE_LINES.length]}
                      </p>,
                    ]
                  : []),
              ])}
            </AnimatePresence>
            {visible.length === 0 && !(live && everything.length === 0) && (
              <div className="empty fb">
                <Search />
                {/* the full co-operation filter says what it is on its own: nothing was marked that way yet (23.11.2026) */}
                <strong>
                  {filter.fullCoop && filterable
                    ? 'עוד אין כאן נכסים שסומנו שת"פ מלא'
                    : q
                      ? 'לא נמצאו פוסטים שמתאימים לחיפוש'
                      : otherCity
                        ? `אין כרגע פוסטים בנושא הזה ב${otherCity}`
                        : 'אין כרגע פוסטים בנושא הזה בערים שבחרת'}
                </strong>
                <span>
                  {filter.fullCoop && filterable
                    ? 'מעלים נכס, ובשורת עמלת השת"פ לוחצים "שת"פ מלא". הנכס יופיע כאן מיד.'
                    : 'אפשר להרחיב את רשימת הערים או לעבור לנושא אחר.'}
                </span>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setMyCities([])
                    setQuery('')
                  }}
                >
                  הצגת הכול
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ------------------------------------------------ end column */}
        <aside className="fbx-end">
          <section className={`fb side-card${matches.length > 0 ? ' is-gold' : ''}`}>
            <div className="side-head">
              <h2>התאמות בשבילך</h2>
              <Sparkles />
            </div>
            {matches.length === 0 ? (
              <p className="side-empty">
                כשנכס שפרסמת מתאים לבקשה שמורה, או כשמתפרסם נכס שמתאים ללקוח שלך, ההתאמה תופיע כאן.
              </p>
            ) : (
              <ul className="match-list">
                {matches.slice(0, 3).map((m) => {
                  const b = brokerById(m.authorId)
                  return (
                    <li key={m.id}>
                      <button onClick={() => focus(m.topicId, m.id)}>
                        <Avatar src={b.avatar} name={b.name} size={38} />
                        <span>
                          <strong>{m.title}</strong>
                          <em>
                            {b.name} · {m.city}
                          </em>
                        </span>
                        <ChevronLeft />
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="fb side-card">
            <div className="side-head">
              <h2>הבקשות השמורות שלי</h2>
              <Radar className="side-radar" />
            </div>
            {/* prompt 27 (Ofek): one short line under the title, what this is and what is done with it */}
            <p className="side-say" data-side-say="searches">
              הקונים שפרסמת. הבקשה פעילה עד שנמצא נכס.
            </p>
            {mySearches.length === 0 ? (
              <p className="side-empty">מפרסמים לקוח מה-CRM בנושא "מחפש לקונה", והבקשה נשמרת עד שנמצא נכס.</p>
            ) : (
              <ul className="saved-list">
                {mySearches.map((s) => (
                  <li key={s.id}>
                    <strong>{s.title}</strong>
                    <span>
                      {s.search!.cities.join(', ')} · {roomsLabel(s.search!)} · עד {formatPriceShort(s.search!.budget)}
                    </span>
                    <em>
                      <i aria-hidden />
                      פעילה, מחפשת התאמות
                    </em>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="me-link" onClick={() => setPick('buyer')} data-act="side-buyer">
              פרסום קונה בקהילה
              <ChevronLeft />
            </button>
          </section>

          <section className="fb side-card">
            <div className="side-head">
              <h2>התראות</h2>
              {unread > 0 && <span className="tag tag-gold num">{unread} חדשות</span>}
            </div>
            {/* prompt 108: the reminders about my own properties come first, with their buttons */}
            <ListingNotices />
            <NoticeList notices={notices.slice(0, 3)} onPick={(n) => focus(n.topicId, n.itemId)} />
          </section>

          {/* who is "online" is not known for a real broker's community, so nothing is claimed */}
          {!live && (
          <section className="fb side-card">
            <div className="side-head">
              <h2>מחוברים עכשיו</h2>
              <span className="faint num">{brokers.length - 4}</span>
            </div>
            <ul className="contacts">
              {brokers
                .filter((b) => b.id !== me.id)
                .slice(0, 6)
                .map((b) => (
                  <li key={b.id}>
                    <button onClick={() => toast(`הצ'אט עם ${b.name} ייפתח בקרוב`)}>
                      <span className="online-face">
                        <Avatar src={b.avatar} name={b.name} size={34} />
                        <i aria-hidden />
                      </span>
                      <span>
                        <strong>{b.name}</strong>
                        <em>{b.area}</em>
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          </section>
          )}

        </aside>
      </div>

      {/* ----------------------------------------------------- composer */}
      <ComposerModal
        state={composer}
        onClose={() => setComposer(null)}
        onPublish={publish}
        hasCrmProperties={crm.some((c) => c.kind === 'property')}
        onPickProperty={() => setPick('property')}
      />
      <PropertyPicker open={pick === 'property'} onClose={() => setPick(null)} />
      <ReferralSheet open={pick === 'referral'} initialCity={refCity} onClose={() => setPick(null)} />
      <BuyerPicker open={pick === 'buyer' || pick === 'new-buyer'} startNew={pick === 'new-buyer'} onClose={() => setPick(null)} />

      {/* ------------------------------------------------- the search screen (the green version) */}
      {communitySlots.Top && (
        <FeedSearch
          open={searchOpen}
          onClose={closeSearch}
          query={query}
          onQuery={setQuery}
          cities={allCities}
          mine={narrowed ? myCities : []}
          everywhere={everywhere}
          lockedCity={lockedCity}
          limit={freePick ? { full: cityFull, nudge: cityNudge } : undefined}
          onProfile={signedIn ? toProfile : undefined}
          countIn={(c) => items.filter((it) => it.city === c).length}
          onCity={(c) => (assigned.length && !narrowed && !cityLocked(c) ? setMyCities([c]) : toggleCity(c))}
          onClearCities={() => setMyCities([])}
          found={found}
          onPick={(it) => {
            setSearchOpen(false)
            focus(it.topicId, it.id)
          }}
          onApply={() => {
            setSearchOpen(false)
            // what was found is from every room, so the feed shows every room
            if ((q || myCities.length > 0) && view !== 'all') setView('all')
          }}
        />
      )}

      {/* ------------------------------------------------- cities picker */}
      <Modal
        open={citiesOpen}
        onClose={() => setCitiesOpen(false)}
        title="הערים שלי"
        subtitle="בוחרים עיר אחת או כמה ערים, ורואים רק מה שרלוונטי אליהן."
      >
        <div className="modal-body">
          {/* typing narrows the list (22.11.2026), as in the picking of a street: the platform's cities are many, and
              on a phone a long list is a long scroll */}
          {freePick && (
            <p className="city-count" data-city-count-line>
              <CityCount n={myCities.length} />
            </p>
          )}
          <label className="city-find">
            <Search aria-hidden />
            <span className="sr-only">חיפוש עיר</span>
            <input
              type="search"
              className="input"
              placeholder="חיפוש עיר"
              value={cityFind}
              onChange={(e) => setCityFind(e.target.value)}
              autoComplete="off"
              data-f="city-find"
            />
            {cityFind && (
              <button type="button" aria-label="ניקוי החיפוש" onClick={() => setCityFind('')}>
                <X />
              </button>
            )}
          </label>
          <div className="city-grid" data-city-list>
            {cityHits.map((c) => {
              const on = myCities.includes(c)
              const locked = cityLocked(c)
              const shut = cityFull && !on
              return (
                <button key={c} className={`city-opt${on ? ' is-on' : ''}${locked ? ' is-locked' : ''}${shut ? ' is-full' : ''}`} role="checkbox" aria-checked={on} aria-disabled={locked || shut || undefined} aria-label={locked ? `${c}, נעולה` : undefined} onClick={() => toggleCity(c)} data-city-opt={c} data-locked={locked || undefined}>
                  <span className="pick-check">{locked ? <Lock aria-hidden /> : on && <Check />}</span>
                  {c}
                  <b className="num">{items.filter((it) => it.city === c).length}</b>
                </button>
              )
            })}
          </div>
          {freePick && <CityLimitNote n={myCities.length} nudge={cityNudge} />}
          {lockedCity && <CityLockNote city={lockedCity} onEdit={signedIn ? toProfile : undefined} />}
          {cityHits.length === 0 && <p className="city-empty">לא נמצאה עיר בשם הזה. אפשר לנקות את החיפוש ולבחור מהרשימה.</p>}
        </div>
        <div className="modal-foot">
          <button className="btn btn-gold" onClick={() => setCitiesOpen(false)}>
            {!narrowed || myCities.length === 0 ? `הצגת ${everywhere}` : myCities.length === 1 ? `הצגת ${myCities[0]}` : `הצגת ${myCities.length} ערים`}
          </button>
          {myCities.length > 0 && narrowed && (
            <button className="btn btn-quiet" onClick={clearCities}>
              ניקוי
            </button>
          )}
        </div>
      </Modal>

      {/* ---------------------------------------------- prompt 28: one other city, for a look */}
      <Modal
        open={otherOpen}
        onClose={() => setOtherOpen(false)}
        title="בחירת עיר"
        subtitle="הערים שלי, או עיר אחת אחרת להצצה. הרשימה שלך נשמרת כמו שהיא."
      >
        <div className="modal-body" data-other-city>
          {/* "הערים שלי" first, as one choice of the list: from the phone's chip this window is the whole choice */}
          <button
            type="button"
            className={`city-opt cs-mine${otherCity ? '' : ' is-on'}`}
            role="radio"
            aria-checked={!otherCity}
            onClick={() => {
              goCity(null)
              setOtherOpen(false)
            }}
            data-act="pick-mine"
          >
            <span className="pick-check">{!otherCity && <Check />}</span>
            הערים שלי
            <small>{myCities.length === 0 ? 'כל הארץ' : myCities.length <= 2 ? myCities.join(', ') : `${myCities.length} ערים`}</small>
          </button>
          <label className="city-find">
            <Search aria-hidden />
            <span className="sr-only">חיפוש עיר</span>
            <input type="search" className="input" placeholder="חיפוש עיר" value={otherFind} onChange={(e) => setOtherFind(e.target.value)} autoComplete="off" data-f="other-find" />
            {otherFind && (
              <button type="button" aria-label="ניקוי החיפוש" onClick={() => setOtherFind('')}>
                <X />
              </button>
            )}
          </label>
          <div className="city-grid" role="radiogroup" aria-label="עיר אחרת" data-other-list>
            {allCities
              .filter((c) => !otherFind.trim() || c.includes(otherFind.trim()))
              .map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`city-opt${otherCity === c ? ' is-on' : ''}${cityLocked(c) ? ' is-locked' : ''}`}
                  role="radio"
                  aria-checked={otherCity === c}
                  aria-disabled={cityLocked(c) || undefined}
                  aria-label={cityLocked(c) ? `${c}, נעולה` : undefined}
                  data-locked={cityLocked(c) || undefined}
                  onClick={() => {
                    if (cityLocked(c)) return setLockedCity(c)
                    goCity(c)
                    setOtherOpen(false)
                    setOtherFind('')
                  }}
                  data-other-opt={c}
                >
                  <span className="pick-check">{cityLocked(c) ? <Lock aria-hidden /> : otherCity === c && <Check />}</span>
                  {c}
                  <b className="num">{items.filter((it) => inOther(it, c)).length}</b>
                </button>
              ))}
          </div>
          {lockedCity && <CityLockNote city={lockedCity} onEdit={signedIn ? toProfile : undefined} />}
          {!allCities.some((c) => c.includes(otherFind.trim())) && <p className="city-empty">לא נמצאה עיר בשם הזה. אפשר לנקות את החיפוש ולבחור מהרשימה.</p>}
        </div>
        <div className="modal-foot">
          <button
            className="btn btn-quiet"
            onClick={() => {
              goCity(null)
              setOtherOpen(false)
            }}
            data-act="back-to-mine"
          >
            <MapPin aria-hidden />
            חזרה לערים שלי
          </button>
        </div>
      </Modal>

      {/* --------------------------------------------------- notifications */}
      <Modal
        open={noticesOpen}
        onClose={() => {
          setNoticesOpen(false)
          markNoticesRead()
          listingNotices.markSeen()
        }}
        title="התראות"
        subtitle="תגובות לפוסטים שלך והתאמות לבקשות ולנכסים שפרסמת."
      >
        <div className="modal-body">
          <ListingNotices />
          <NoticeList
            large
            notices={notices}
            onPick={(n) => {
              setNoticesOpen(false)
              markNoticesRead()
              focus(n.topicId, n.itemId)
            }}
          />
        </div>
      </Modal>

      {signedIn && <ProfileEdit open={editMe} onClose={() => setEditMe(false)} />}

      <StoryViewer
        stories={stories}
        id={story}
        onChange={setStory}
        onOpenPost={(s) => {
          setStory(null)
          focus(s.topicId, s.id)
        }}
      />
    </div>
  )
}

/* ============================================================ small parts */

function FilterBar({ kind, filter, onChange, count, cities, hoods }: { kind: 'properties' | 'buyers'; filter: Filter; onChange: (f: Filter) => void; count: number; cities: string[]; hoods: { value: string; label: string; city: string }[] }) {
  const set = (patch: Partial<Filter>) => onChange({ ...filter, ...patch })
  // prompt 81: the neighbourhoods of the city picked, all of those in its list, and with them a name that a post of
  // that same city carries and the list does not. The list of the city before is never shown under the new one
  const [list, setList] = useState<{ city: string; hoods: string[] }>({ city: '', hoods: [] })
  useEffect(() => {
    if (!filter.city) return
    let live = true
    void loadPlaces(filter.city).then((p) => live && setList({ city: filter.city, hoods: p?.hoods ?? [] }))
    return () => {
      live = false
    }
  }, [filter.city])
  const hoodList = useMemo(() => {
    if (!filter.city) return []
    const seen = new Map<string, string>()
    for (const h of list.city === filter.city ? list.hoods : []) seen.set(hoodValue(filter.city, h), h)
    for (const h of hoods) if (h.city === filter.city && !seen.has(h.value)) seen.set(h.value, h.label)
    return [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'he'))
  }, [filter.city, list, hoods])
  const hoodsWait = !!filter.city && hasPlaces(filter.city) && list.city !== filter.city
  const rentNow = filter.deal === 'rent'
  const money = rentNow ? 'שכירות לחודש' : kind === 'buyers' ? 'תקציב' : 'מחיר'
  // what the handles say, short, for a screen reader: "עד 4 מ' ₪", "מ-2 מ' ₪ ומעלה"
  const short = (s: string) => (rentNow ? `${Number(s).toLocaleString('he-IL')} ₪` : formatPriceShort(Number(s)))
  /* The range the broker sees, big and in full digits (Itzik 23.11.2026: "1,500,000 - 2,750,000 ₪"). The two
     amounts are read from the start of the line, so they sit in one bdi of their own; the ₪ is said once, at the end. */
  const digits = (s: string) => Number(s).toLocaleString('he-IL')
  const rangeBig =
    !filter.priceMin && !filter.priceMax
      ? `כל ה${money === 'מחיר' ? 'מחירים' : 'סכומים'}`
      : !filter.priceMin
        ? `עד ${digits(filter.priceMax)} ₪`
        : !filter.priceMax
          ? `מ-${digits(filter.priceMin)} ₪ ומעלה`
          : `${digits(filter.priceMin)} - ${digits(filter.priceMax)} ₪`
  const on = filter.city || filter.rooms || filter.priceMin || filter.priceMax || filter.deal || filter.renewal || filter.kind || filter.hood || filter.fullCoop
  // "שכונה" is locked until a city is picked (26.11.2026): a tap on it says so, for a few seconds
  const [lockSaid, setLockSaid] = useState(false)
  useEffect(() => {
    if (!lockSaid) return
    const t = window.setTimeout(() => setLockSaid(false), 3500)
    return () => window.clearTimeout(t)
  }, [lockSaid])
  useEffect(() => {
    if (filter.city) setLockSaid(false)
  }, [filter.city])
  return (
    <section className="flt" aria-label={kind === 'properties' ? 'סינון נכסים' : 'סינון קונים'} data-filters={kind}>
      <label>
        <span>עיר</span>
        <select value={filter.city} onChange={(e) => set({ city: e.target.value, hood: '' })} data-filter="city">
          <option value="">כל הערים</option>
          {cities.map((c) => (
            <option key={c} value={c} disabled={cityLocked(c)}>
              {cityLocked(c) ? `${c} (נעולה)` : c}
            </option>
          ))}
        </select>
      </label>
      {/* the neighbourhoods of the posts in this room, written one way (22.11.2026); of the city picked, when there is one */}
      {filter.city ? (
          <label>
            <span>שכונה</span>
            <select value={filter.hood} onChange={(e) => set({ hood: e.target.value })} data-filter="hood">
              <option value="">{hoodsWait ? 'טוענים שכונות' : 'כל השכונות'}</option>
              {hoodList.map((h) => (
                <option key={h.value} value={h.value}>
                  {h.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          // no city yet: the field is there, locked; a tap on it says what comes first
          <div className="flt-locked">
            <span id="flt-hood-name">שכונה</span>
            <button type="button" className="flt-lock" aria-disabled="true" aria-labelledby="flt-hood-name" aria-describedby={lockSaid ? 'flt-hood-msg' : undefined} onClick={() => setLockSaid(true)} data-filter="hood-locked">
              <Lock aria-hidden />
              כל השכונות
            </button>
            {lockSaid && (
              <em className="flt-lock-msg" id="flt-hood-msg" role="status" data-msg="city-first">
                קודם בוחרים עיר
              </em>
            )}
          </div>
        )}
      {/* the same two lists as in the property form: the whole group, or one kind of it */}
      <label>
        <span>סוג נכס</span>
        <select value={filter.kind} onChange={(e) => set({ kind: e.target.value })} data-filter="kind">
          <option value="">כל הסוגים</option>
          {GROUPS.map((g) => (
            <optgroup key={g.id} label={g.label}>
              <option value={kindKey(g.id)}>כל ה{g.label}</option>
              {KINDS[g.id].map((k) => (
                <option key={k} value={kindKey(g.id, k)}>
                  {k}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label>
        <span>חדרים</span>
        <select value={filter.rooms} onChange={(e) => set({ rooms: e.target.value })} data-filter="rooms">
          <option value="">הכול</option>
          {ROOMS.map((r) => (
            <option key={r} value={r}>
              {r === '5' ? '5 ומעלה' : r}
            </option>
          ))}
        </select>
      </label>
      {/* the money: two boxes written by hand, and the usual ranges in one tap (22.11.2026, in place of one list) */}
      <div className="flt-money" data-filter="price">
        <span className="flt-money-name" id="flt-money-name">
          {filter.deal === 'rent' ? 'שכירות לחודש' : kind === 'buyers' ? 'תקציב' : 'מחיר'}
        </span>
        {/* the same range, dragged: whichever is touched, the boxes and the handles say the same thing */}
        <RangeSlider
          id="price"
          stops={rentNow ? RENT_LADDER : SALE_LADDER}
          from={filter.priceMin ? Number(filter.priceMin) : null}
          to={filter.priceMax ? Number(filter.priceMax) : null}
          onChange={(a, b) => set({ priceMin: a ? String(a) : '', priceMax: b ? String(b) : '' })}
          text={rangeBig}
          fromLabel={`${money}, החל מ`}
          toLabel={`${money}, עד`}
          say={(n, top) => (top ? `${formatPriceShort(n)} ומעלה` : n === 0 ? 'בלי מינימום' : formatPriceShort(n))}
        />
        <div className="flt-money-pair" role="group" aria-labelledby="flt-money-name">
          <label className="flt-money-one">
            <span>החל מ</span>
            <MoneyInput value={Number(filter.priceMin) || 0} onValue={(n) => set({ priceMin: n ? String(n) : '' })} label={`${money}, החל מ`} placeholder="הכול" name="price-min" />
          </label>
          <label className="flt-money-one">
            <span>עד</span>
            <MoneyInput value={Number(filter.priceMax) || 0} onValue={(n) => set({ priceMax: n ? String(n) : '' })} label={`${money}, עד`} placeholder="הכול" name="price-max" />
          </label>
        </div>
        {/* prompt 65 (17.12.2026): the four quick ranges ("עד 2 מיליון"...) are gone; the slider and the two boxes
            do it all */}
      </div>
      <div className="flt-deal" role="group" aria-label="מכירה או השכרה">
        {(
          [
            ['', 'הכול'],
            ['sale', 'מכירה'],
            ['rent', 'השכרה'],
          ] as const
        ).map(([v, label]) => (
          <button key={v} type="button" aria-pressed={filter.deal === v} data-deal={v || 'all'} onClick={() => set({ deal: v, priceMin: '', priceMax: '' })}>
            {label}
          </button>
        ))}
      </div>
      {/* שת"פ מלא (23.11.2026): the fee at 0%, which is no fee at all between the two brokers. Its hairline
          breathes slowly so it is noticed, and stands still for a device that asked for less motion. */}
      {kind === 'properties' && (
        <div className="flt-full-wrap">
          {/* prompt 27 (Ofek): chosen carries a check mark and a thick border, not chosen the handshake */}
          <button type="button" className="flt-full" aria-pressed={filter.fullCoop} data-filter="full-coop" onClick={() => set({ fullCoop: !filter.fullCoop })}>
            {filter.fullCoop ? <Check aria-hidden data-mark="on" /> : <Handshake aria-hidden data-mark="off" />}
            שת"פ מלא
          </button>
          <small className="flt-full-say">בלי תשלום בין המתווכים: כל אחד מקבל את העמלה מהלקוח שלו</small>
        </div>
      )}
      {kind === 'properties' && (
        <button type="button" className="flt-renew" aria-pressed={filter.renewal} data-filter="renewal" onClick={() => set({ renewal: !filter.renewal })}>
          <span className="flt-box" aria-hidden>
            {filter.renewal && <Check />}
          </span>
          התחדשות עירונית בלבד
        </button>
      )}
      <div className="flt-foot" aria-live="polite">
        <span>
          <b className="num" data-count>
            {count}
          </b>{' '}
          {kind === 'properties' ? 'נכסים' : 'קונים מחפשים'}
        </span>
        {on && (
          <button type="button" onClick={() => onChange(NO_FILTER)}>
            ניקוי סינון
          </button>
        )}
      </div>
    </section>
  )
}

function RailButton({
  active,
  onClick,
  icon,
  label,
  count,
  fresh,
  tone,
}: {
  active: boolean
  onClick: () => void
  icon: ReactNode
  label: string
  count: number
  fresh?: boolean
  tone?: string
}) {
  return (
    <button
      className={`rail-btn${active ? ' is-active' : ''}${tone ? ` tone-${tone}` : ''}`}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
    >
      {active && (
        <motion.span layoutId="rail-active" className="rail-pill" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />
      )}
      <span className="rail-icon">{icon}</span>
      <span className="rail-label">{label}</span>
      <b className={`rail-count num${fresh ? ' is-fresh' : ''}`}>{count}</b>
    </button>
  )
}

type NoticeT = ReturnType<typeof useStore>['notices'][number]

function NoticeList({ notices, onPick, large }: { notices: NoticeT[]; onPick: (n: NoticeT) => void; large?: boolean }) {
  return (
    <ul className={`notice-list${large ? ' notice-list-lg' : ''}`}>
      {notices.map((n) => (
        <li key={n.id} className={`${n.read ? '' : 'is-unread'}${n.pair ? ' has-pair' : ''}`}>
          <button onClick={() => onPick(n)}>
            <span className={`notice-icon kind-${n.kind}`}>{n.kind === 'match' ? <Sparkles /> : n.kind === 'interest' ? <UserRound /> : <MessageCircle />}</span>
            <span className="notice-main">
              <strong>
                {n.title}
                {n.demo && <em className="notice-demo">דוגמה</em>}
              </strong>
              <span>{n.text}</span>
              <time>{n.time}</time>
            </span>
          </button>
          {n.pair && (
            <button type="button" className="notice-yes" onClick={() => matchUi.answer(n.pair!)} data-act="notice-have">
              {isMutual(n.pair.mine, n.pair.theirs) ? "לצ'אט" : 'יש לי'}
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

/* ================================================================ composer */

/**
 * A post, or a story (Itzik 22.11.2026). The two are separate: a post is in the feed, a story is a picture in the row
 * of stories. One small switch in each puts it in the other place too, and it is off unless the broker turns it on.
 */
function ComposerModal({
  state,
  onClose,
  onPublish,
  hasCrmProperties,
  onPickProperty,
}: {
  state: { topicId: TopicId; photo?: boolean; story?: boolean } | null
  onClose: () => void
  onPublish: (topicId: TopicId, body: string, image: string | undefined, show: 'feed' | 'story' | 'both') => void
  hasCrmProperties: boolean
  onPickProperty: () => void
}) {
  const me = brokerById(CURRENT_BROKER_ID)
  const composeTopics = topics.filter((t) => t.compose && !topicHidden(t.id))
  const [topicId, setTopicId] = useState<TopicId>('posts')
  const [body, setBody] = useState('')
  const [image, setImage] = useState<string | undefined>()
  const [photos, setPhotos] = useState(false)
  // a story or a post (kept here, so the window does not change its face while it closes)
  const [story, setStory] = useState(false)
  // the second place: a story that is a post too, a post that is a story too. Off unless it is turned on
  const [also, setAlso] = useState(false)
  const [miss, setMiss] = useState(false)
  const [busy, setBusy] = useState(false)
  const [photoErr, setPhotoErr] = useState('')
  // a picture that did not reach the server, for "לנסות שוב"
  const [again, setAgain] = useState<File | null>(null)
  const dropPhotos = useDropPhotos()
  const area = useRef<HTMLTextAreaElement>(null)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!state) return
    setTopicId(state.topicId)
    setBody('')
    // a picture that was uploaded for a post that was never published
    dropPhotos([image])
    setImage(undefined)
    setAgain(null)
    setPhotos(!!state.photo || !!state.story)
    setStory(!!state.story)
    setAlso(false)
    setMiss(false)
    setBusy(false)
    setPhotoErr('')
    // a story starts from its picture, a post from its words
    const t = window.setTimeout(() => !state.story && area.current?.focus(), 200)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  // the broker's own picture, made smaller in the browser before it is kept (like the photos of a property)
  const own = !!image && !demoPhotos.includes(image)
  const pickFile = async (f: File | undefined) => {
    if (!f) return
    if (!f.type.startsWith('image/')) return setPhotoErr('הקובץ הזה הוא לא תמונה. בוחרים תמונה מהגלריה או מצלמים.')
    setBusy(true)
    setPhotoErr('')
    setAgain(null)
    try {
      const kept = await keepPhoto(f)
      dropPhotos([image])
      setImage(kept)
      setMiss(false)
    } catch (e) {
      const sending = e instanceof SendError
      setAgain(sending ? f : null)
      setPhotoErr(sending ? e.message : 'לא הצלחנו לפתוח את התמונה הזאת. אפשר לנסות תמונה אחרת.')
    }
    setBusy(false)
  }

  const asStory = story || also
  const show: 'feed' | 'story' | 'both' = story ? (also ? 'both' : 'story') : also ? 'both' : 'feed'
  const inFeedToo = !story || also
  const send = () => {
    // a story is a picture: without one it is said at the picture, not sent
    if (asStory && !image) {
      setMiss(true)
      setPhotos(true)
      return
    }
    onPublish(topicId, body.trim(), image, show)
  }

  return (
    <Modal open={!!state} onClose={onClose} title={story ? 'סטורי חדש' : 'יצירת פוסט'}>
      <div className="modal-body composer-modal" data-composer={story ? 'story' : 'post'}>
        {story && (
          <p className="pf-story-head">
            <Camera /> סטורי הוא תמונה בשורת הסטורי, בראש הפיד. הוא לא מופיע בפיד עצמו.
          </p>
        )}
        <div className="composer-author">
          <Avatar src={me.avatar} name={me.name} size={44} />
          <div>
            <strong>{me.name}</strong>
            {/* a topic belongs to a post in the feed: a story that is a story only has none */}
            {inFeedToo && (
              <div className="composer-topics" role="radiogroup" aria-label="נושא הפוסט">
                {composeTopics.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={topicId === t.id}
                    className={`tag${topicId === t.id ? ' tag-gold' : ''}`}
                    onClick={() => setTopicId(t.id)}
                  >
                    <t.icon />
                    {t.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <label className="sr-only" htmlFor="composer-text">
          {story ? 'כמה מילים על התמונה' : 'תוכן הפוסט'}
        </label>
        <textarea
          id="composer-text"
          ref={area}
          className={`composer-area${body.length < 80 && !story ? ' is-big' : ''}`}
          placeholder={
            story
              ? 'כמה מילים על התמונה (לא חובה)'
              : topicId === 'knowledge'
                ? 'מה השאלה? משא ומתן, בלעדיות, פולואפ למוכרים...'
                : topicId === 'wins'
                  ? 'ספרו על העסקה שנסגרה'
                  : 'מה חדש אצלך בשטח?'
          }
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />

        <AnimatePresence initial={false}>
          {photos && (
            <motion.div
              className="composer-photos"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.26, ease: EASE }}
            >
              {/* the broker's own picture, from the gallery or the camera */}
              <div className="pf-own-photo">
                <input
                  ref={file}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    void pickFile(e.target.files?.[0])
                    e.target.value = ''
                  }}
                  data-f="post-photo"
                />
                {own && (
                  <span className="pf-shot" data-own-photo>
                    <img src={image} alt="התמונה שנבחרה" />
                    <button
                      type="button"
                      onClick={() => {
                        dropPhotos([image])
                        setImage(undefined)
                      }}
                      aria-label="הסרת התמונה" data-act="remove-photo">
                      <X />
                    </button>
                  </span>
                )}
                <button type="button" className="pf-upload" onClick={() => file.current?.click()} disabled={busy} data-act="upload-photo">
                  <ImagePlus /> {busy ? (onServer ? BUSY_WORDS : 'מכינים את התמונה') : own ? 'תמונה אחרת' : 'העלאת תמונה'}
                </button>
              </div>
              {photoErr && (
                <em className="pf-err" role="alert" data-err="photo">
                  {photoErr}
                </em>
              )}
              {again && !busy && (
                <button type="button" className="btn btn-ghost ga-photo-retry" onClick={() => void pickFile(again)} data-act="photo-retry">
                  <RotateCw aria-hidden /> לנסות שוב
                </button>
              )}
              {miss && asStory && !image && (
                <em className="pf-err" role="alert" data-err="story-photo">
                  סטורי הוא תמונה. מעלים תמונה, או בוחרים אחת מהדוגמאות.
                </em>
              )}
              <span>או תמונה לדוגמה</span>
              <div>
                {demoPhotos.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={image === p ? 'is-on' : ''}
                    aria-pressed={image === p}
                    aria-label="בחירת תמונה לדוגמה"
                    onClick={() => {
                      setImage(image === p ? undefined : p)
                      setMiss(false)
                    }}
                  >
                    <img src={asset(p)} alt="" />
                    {image === p && (
                      <i>
                        <Check />
                      </i>
                    )}
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {!story && (
          <div className="composer-add">
            <span>הוספה לפוסט</span>
            <button type="button" className={photos ? 'is-on' : ''} aria-pressed={photos} onClick={() => setPhotos((p) => !p)} aria-label="תמונה">
              <ImagePlus style={{ color: '#74d3a8' }} />
            </button>
            {hasCrmProperties && (
              <button
                type="button"
                aria-label="שיתוף נכס מהנכסים שלי"
                title="שיתוף נכס מהנכסים שלי"
                onClick={() => {
                  onClose()
                  onPickProperty()
                }}
              >
                <Share2 style={{ color: '#c3b1f4' }} />
              </button>
            )}
          </div>
        )}

        {/* the one small switch: off, a story is a story only and a post is a post only */}
        {story ? (
          <Toggle id="also-post" on={also} onChange={setAlso} label="לפרסם גם כפוסט בפיד" hint={also ? 'הסטורי יופיע גם כפוסט בפיד, בנושא שנבחר למעלה.' : 'כבוי: הסטורי מופיע בשורת הסטורי בלבד.'} />
        ) : (
          <Toggle
            id="also-story"
            on={also}
            onChange={(v) => {
              setAlso(v)
              // a story needs a picture: the pictures open when it is turned on
              if (v) setPhotos(true)
            }}
            label="להעלות גם כסטורי"
            hint={also ? 'הפוסט יופיע גם בשורת הסטורי, עם התמונה.' : 'כבוי: הפוסט מופיע בפיד בלבד.'}
          />
        )}

        <button className="btn btn-gold btn-block" disabled={story ? busy : !body.trim() || busy} onClick={send} data-act="publish">
          {story ? 'העלאת הסטורי' : 'פרסום'}
        </button>
      </div>
    </Modal>
  )
}

/* ============================================================ story viewer */

const STORY_MS = 5000

/** One broker, one story (prompt 69): the brokers stay in the order of the row, each with the stories from old to new. */
function byBroker(list: CommunityItem[]): CommunityItem[][] {
  const by = new Map<string, CommunityItem[]>()
  for (const it of list) by.set(it.authorId, [...(by.get(it.authorId) ?? []), it])
  // the list comes newest first: turned over, so two of the same moment keep their order too
  return [...by.values()].map((own) => own.reverse().sort((a, b) => atOf(a) - atOf(b)))
}

function StoryViewer({
  stories,
  id,
  onChange,
  onOpenPost,
}: {
  /** the brokers of the row, each with their own stories */
  stories: CommunityItem[][]
  id: string | null
  onChange: (id: string | null) => void
  onOpenPost: (s: CommunityItem) => void
}) {
  const who = id == null ? -1 : stories.findIndex((own) => own.some((x) => x.id === id))
  const own = stories[who] ?? []
  const index = own.findIndex((x) => x.id === id)
  const s = own[index] ?? null
  // the broker's next story, and only after the last one the next broker. Nobody left: null, and the window closes
  const nextId = own[index + 1]?.id ?? stories[who + 1]?.[0].id ?? null
  const prevId = own[index - 1]?.id ?? (who > 0 ? stories[who - 1][stories[who - 1].length - 1].id : null)
  const next = useCallback(() => onChange(nextId), [nextId, onChange])
  const prev = useCallback(() => prevId && onChange(prevId), [prevId, onChange])
  const open = !!s

  useEffect(() => {
    if (!open) return
    const t = window.setTimeout(next, STORY_MS)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onChange(null)
      if (e.key === 'ArrowLeft') next()
      if (e.key === 'ArrowRight') prev()
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.clearTimeout(t)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [open, id, next, prev, onChange])

  const author = s ? brokerById(s.authorId) : null

  return createPortal(
    <AnimatePresence>
      {s && author && (
        <motion.div
          className="story-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={`סטורי מאת ${author.name}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onMouseDown={(e) => e.target === e.currentTarget && onChange(null)}
        >
          <button className="story-nav story-prev" onClick={prev} aria-label="הסטורי הקודם" disabled={!prevId}>
            <ChevronRight />
          </button>
          {/* one window for a broker: only the picture and the words change between the stories */}
          <motion.div
            key={s.authorId}
            className="story-view"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.3, ease: EASE }}
          >
            <motion.img key={s.id} src={asset(s.image!)} alt="" initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} transition={{ duration: 0.2, ease: EASE }} />
            {own.length > 1 && (
              <p className="sr-only" aria-live="polite">
                סטורי {index + 1} מתוך {own.length}
              </p>
            )}
            <div className="story-bars" aria-hidden>
              {own.map((x, i) => (
                <i key={x.id} className={i < index ? 'is-done' : i === index ? 'is-now' : ''}>
                  <b style={i === index ? { animationDuration: `${STORY_MS}ms` } : undefined} />
                </i>
              ))}
            </div>
            <header>
              <Avatar src={author.avatar} name={author.name} size={40} ring />
              <div>
                <strong>{author.name}</strong>
                <span>
                  {s.time} · {s.city}
                </span>
              </div>
              <button className="icon-btn" onClick={() => onChange(null)} aria-label="סגירה">
                <X />
              </button>
            </header>
            <button className="story-tap story-tap-prev" onClick={prev} aria-label="הקודם" tabIndex={-1} />
            <button className="story-tap story-tap-next" onClick={next} aria-label="הבא" tabIndex={-1} />
            <footer>
              <span className="tag tag-gold">{inFeed(s) ? topicById(s.topicId).name : 'סטורי'}</span>
              {(s.title ?? s.body) && <h3>{s.title ?? s.body}</h3>}
              {s.property && (
                <p className="num">
                  {[addressLine({ street: streetOf(s.property), area: s.property.area, city: s.city }), s.property.rooms ? `${s.property.rooms} חדרים` : '', propPriceShort(s.property)].filter(Boolean).join(' · ')}
                </p>
              )}
              {/* a story that is a story only has no post to open */}
              {inFeed(s) && (
                <button className="btn btn-gold btn-sm" onClick={() => onOpenPost(s)}>
                  לפוסט המלא
                  <ChevronLeft />
                </button>
              )}
            </footer>
          </motion.div>
          <button className="story-nav story-next" onClick={next} aria-label="הסטורי הבא">
            <ChevronLeft />
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
