import { CityFind } from '../components/CityFind'
import { cardOfRow } from '../crm/serverCrm'
import { asMember } from '../auth/session'
import { addressLine, fullAddress } from '../community/place'
import { dealOf } from '../config/deal'
import { rentProblem } from '../config/priceLimits'
import { CoopBadge } from '../components/CoopBadge'
import { CoopField } from '../green/PriceCoop'
import { coopFits } from '../config/coop'
import { useEffect, useState } from 'react'
import type { DragEvent, MouseEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion'
import {
  ArrowLeft,
  BedDouble,
  Check,
  ChevronLeft,
  Handshake,
  Home,
  Lock,
  MapPin,
  Plus,
  Ruler,
  Search,
  Share2,
  Sparkles,
  UserSearch,
  X,
  Zap,
} from 'lucide-react'
import { found, hasQuery } from '../crm/searchText'
import { CURRENT_BROKER_ID } from '../config'
import { ServerNote, useServerWait } from '../crm/ServerNote'
import { REFERRAL_DISCLAIMER, REFERRAL_TERMS, topicById, topics } from '../config/topics'
import type { TopicId } from '../config/topics'
import { brokerById, cities, crmStages, fitsSearch, formatPriceShort, roomsLabel, simulatedListings, propPriceShort } from '../data/demo'
import type { CommunityItem, CrmItem, CrmStatus } from '../data/demo'
import { useStore } from '../store'
import { hasName, hasPhone } from '../config/propDesc'
import { actionSlots, crmSlots } from '../config/navExtras'
import type { CardView } from '../config/navExtras'
import type { MatchAlert } from '../store'
import { EASE, Modal, PageHead, Photo } from '../components/ui'
import CommunityCard from '../components/CommunityCard'
import '../styles/crm.css'
import '../styles/crm-publish.css'
import '../styles/property.css'

type Kind = 'all' | 'property' | 'client'

/** The message a CRM item becomes in a given topic. Client name and phone are never part of it. */
const draftFor = (item: CrmItem, topicId: TopicId, authorId: string): CommunityItem => {
  const base = { id: `m-${item.id}`, topicId, authorId, time: 'עכשיו', likes: 0, comments: [], sourceId: item.id }
  // prompt 36: a property the broker put in the CRM goes up full (the street, the kind, the photos), like the post that
  // went up by itself before; the demo's own cards keep their short post
  const full = topicId === 'coop' && crmSlots.postOf?.(item, authorId)
  if (full) return { ...full, id: base.id }
  if (topicId === 'coop') {
    return {
      ...base,
      city: item.city,
      title: item.title,
      body: `נכס בבלעדיות אצלי. פתוח לשיתוף פעולה עם מתווך שיש לו ${dealOf(item) === 'rent' ? 'שוכר' : 'קונה'} מתאים.`,
      image: item.image,
      // city and neighbourhood only: the street and the house number stay in the CRM
      property: { area: item.area, rooms: item.rooms, sqm: item.sqm, deal: dealOf(item), price: item.price, coopPct: item.coopPct, showPrice: true, parking: item.parking, renewal: item.renewal || undefined },
    }
  }
  if (topicId === 'seeking' && item.search) {
    return {
      ...base,
      city: item.search.cities[0],
      title: `מחפש לקונה חם: ${roomsLabel(item.search)} ב${item.search.cities.join(' או ב')}`,
      body: 'קונה רציני ומוכן לעסקה. מי שיש לו נכס מתאים, גם שקט, דברו איתי.',
      search: item.search,
    }
  }
  const isClient = item.kind === 'client'
  return {
    ...base,
    topicId: 'referrals',
    city: 'תל אביב',
    title: isClient ? 'קונה שמחפש מחוץ לאזור שלי' : 'מוכר עם נכס נוסף בעיר אחרת',
    body: isClient
      ? 'לקוח שלי מחפש נכס בעיר שאני לא עובדת בה. מחפשת מתווך מקומי שילווה אותו עד הסגירה.'
      : 'בעל נכס שאני מלווה רוצה למכור נכס נוסף בעיר אחרת. מחפשת מתווך מקומי שייקח את זה.',
    referral: { side: isClient ? 'buyer' : 'seller', toCity: 'ירושלים', terms: REFERRAL_TERMS },
  }
}

/** Publishes to the community and reports whether the new message matches something. */
function usePublisher() {
  const { items, addItem, addNotice, showMatch } = useStore()
  const me = brokerById(CURRENT_BROKER_ID)

  return (source: CrmItem, draft: CommunityItem): MatchAlert | null => {
    const stamp = Date.now()
    addItem({ ...draft, id: `${draft.id}-${stamp}`, fresh: true }, source.id)

    if (draft.property) {
      const p = { city: draft.city, rooms: draft.property.rooms, price: draft.property.price, deal: draft.property.deal, kind: draft.property.kind }
      const hit = items.find((it) => it.search && it.authorId !== me.id && fitsSearch(it.search, p))
      if (hit) {
        const broker = brokerById(hit.authorId)
        const alert: MatchAlert = {
          id: `ma-${stamp}`,
          kind: 'found',
          title: 'נמצאה התאמה',
          text: `הנכס שלך מתאים לבקשה של ${broker.name}: "${hit.title}".`,
          topicId: 'seeking',
          itemId: hit.id,
          brokerId: broker.id,
        }
        addNotice({ id: alert.id, kind: 'match', title: alert.title, text: alert.text, time: 'עכשיו', read: false, topicId: 'seeking', itemId: hit.id })
        return alert
      }
    }

    if (draft.search) {
      // demo simulation: a few seconds later "another broker" lists a property that fits this saved search
      // prompt 83: a real broker's feed gets no invented property of "another broker"
      const sim = asMember ? undefined : simulatedListings[source.id]
      if (sim?.property && fitsSearch(draft.search, { ...sim.property, city: sim.city }) && !items.some((it) => it.id.startsWith(sim.id))) {
        window.setTimeout(() => {
          const id = `${sim.id}-${stamp}`
          const broker = brokerById(sim.authorId)
          addItem({ ...sim, id, fresh: true })
          const alert: MatchAlert = {
            id: `ma-${stamp}`,
            kind: 'incoming',
            title: 'זה יכול להתאים לך',
            text: `${broker.name} פרסם עכשיו "${sim.title}". זה מתאים לבקשה ששמרת.`,
            topicId: 'coop',
            itemId: id,
            brokerId: broker.id,
          }
          addNotice({ id: alert.id, kind: 'match', title: alert.title, text: alert.text, time: 'עכשיו', read: false, topicId: 'coop', itemId: id })
          showMatch(alert)
        }, 6500)
      }
    }
    return null
  }
}

export default function Crm() {
  const { crm, moveCrm, publishedIds, toast, autoPublish, setAutoPublish, showMatch } = useStore()
  const me = brokerById(CURRENT_BROKER_ID)
  const publishNow = usePublisher()
  // the green version has the clients in a table of their own: two tabs, clients first, and the board holds the properties
  const Clients = crmSlots.Clients
  // there the view lives in the address (?v=properties), so the side menu can open each one directly
  const [params, setParams] = useSearchParams()
  const [picked, setPicked] = useState<Kind>('all')
  const kind: Kind = Clients ? (params.get('v') === 'properties' ? 'property' : 'client') : picked
  const setKind = (k: Kind) => (Clients ? setParams(k === 'property' ? { v: 'properties' } : {}, { replace: true }) : setPicked(k))
  const table = !!Clients && kind === 'client'
  const head = crmSlots.heads && kind !== 'all' ? crmSlots.heads[kind] : undefined
  const [stage, setStage] = useState<CrmStatus>('new')
  const [dragId, setDragId] = useState<string | null>(null)
  const [overStage, setOverStage] = useState<CrmStatus | null>(null)
  const [publishing, setPublishing] = useState<{ item: CrmItem; topicId: TopicId } | null>(null)

  // prompt 103: the window of one property: its full details, or its new price. Never both
  const [view, setView] = useState<CardView | null>(null)

  // ?p= : the board opened from the owner's card, on the owner's property (prompt 35), or after an import from Yad2
  // (prompt 100). A search or a filter that is on would hide that property, so they are cleared.
  // prompt 108: ?listing= is the same, from a notice on the phone, by the property's id on the server
  const aimed = params.get('p') ?? (params.get('listing') ? cardOfRow('property', params.get('listing')!) : null)
  useEffect(() => {
    if (!aimed) return
    setCat('all')
    setRenewalOnly(false)
    setListing('all')
    setQ('')
    const t = window.setTimeout(() => [...document.querySelectorAll<HTMLElement>('[data-card]')].find((e) => e.dataset.card === aimed)?.scrollIntoView({ block: 'center' }), 250)
    return () => window.clearTimeout(t)
  }, [aimed])

  // the green version gives a property a category (private, office, business) and lets the board show one of them
  const cats = crmSlots.categories
  const catOf = crmSlots.categoryOf
  const kindOfCard = crmSlots.kindOf
  const [cat, setCat] = useState('all')
  // properties marked for urban renewal, on their own
  const [renewalOnly, setRenewalOnly] = useState(false)
  // prompt 108: the board by the status of the property: all of them, or one of the three
  const [listing, setListing] = useState<'all' | 'active' | 'frozen' | 'sold'>('all')
  // the board's search (26.11.2026): by title, city, neighbourhood and street, as the broker types, together with
  // the category and the urban renewal filter. A client's card on the old board is also found by the client's name.
  const [q, setQ] = useState('')
  const searching = hasQuery(q)
  const ofKindAll = kind === 'all' ? crm : crm.filter((c) => c.kind === kind)
  const ofKind = searching ? ofKindAll.filter((c) => found(q, [c.title, c.city, c.neighborhood, c.street, c.area, ...(c.placeManual ?? []), c.kind === 'client' ? c.client : undefined])) : ofKindAll
  const ofCat = cats && catOf && cat !== 'all' ? ofKind.filter((c) => c.kind !== 'property' || catOf(c) === cat) : ofKind
  const waiting = useServerWait(ofKindAll.length)
  const ofRenew = renewalOnly ? ofCat.filter((c) => c.kind === 'property' && c.renewal) : ofCat
  const items = listing === 'all' ? ofRenew : ofRenew.filter((c) => c.kind === 'property' && (c.listing ?? 'active') === listing)

  const onDrop = (status: CrmStatus) => (e: DragEvent) => {
    e.preventDefault()
    const id = e.dataTransfer.getData('text/plain') || dragId
    if (id) moveCrm(id, status)
    setDragId(null)
    setOverStage(null)
  }

  // the community's CRM keeps properties without stages (Itzik 17.11.2026: "לא משתמשים בהם"): one list of cards
  const flat = !!crmSlots.flatProperties && kind === 'property'
  const nextStage = (s: CrmStatus) => crmStages[crmStages.findIndex((x) => x.id === s) + 1]

  /** Marking a property as שת"פ: opens the preview, or publishes right away when auto-publish is on. */
  const markCoop = (item: CrmItem) => {
    // prompt 111: a rent with no price, or above its ceiling, never goes up by itself: the window says why
    if (!autoPublish || item.hold || rentProblem(dealOf(item), item.category && item.category !== 'home' ? 'business' : 'home', item.price)) return setPublishing({ item, topicId: 'coop' })
    const alert = publishNow(item, draftFor(item, 'coop', me.id))
    toast('פורסם אוטומטית בנושא "נכסים לשיתוף פעולה"')
    if (alert) window.setTimeout(() => showMatch(alert), 900)
  }

  /** one property or client card; on a board without stages (green) it has no arrow and does not drag */
  const cardOf = (it: CrmItem) => {
    const next = flat ? undefined : nextStage(it.status)
    const publishedTo = publishedIds[it.id]
    const isProperty = it.kind === 'property'
    // prompt 103: a tap anywhere on a property's card opens its details. A button, a link or a field inside it does only
    // its own work; so does whatever a card opens in a window of its own (React passes a click in it up to the card)
    const opens = flat && isProperty && !!crmSlots.Panels
    const show = () => setView({ id: it.id, show: 'details' })
    const onCard = (e: MouseEvent<HTMLElement>) => {
      const at = e.target as HTMLElement
      if (!e.currentTarget.contains(at) || at.closest('button, a, input, label, select, textarea, [role="button"]')) return
      // words of the card that were just marked to be copied are not a tap
      if (window.getSelection()?.toString()) return
      show()
    }
    return (
      <motion.div
        key={it.id}
        layoutId={`crm-${it.id}`}
        transition={{ type: 'spring', stiffness: 380, damping: 34 }}
      >
        <article
          className={`kan-card${dragId === it.id ? ' is-dragging' : ''}${aimed === it.id ? ' is-aimed' : ''}${opens ? ' is-open-able' : ''}`}
          data-card={it.id}
          data-listing={isProperty ? (it.listing ?? 'active') : undefined}
          onClick={opens ? onCard : undefined}
          draggable={!flat}
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', it.id)
            e.dataTransfer.effectAllowed = 'move'
            setDragId(it.id)
          }}
          onDragEnd={() => {
            setDragId(null)
            setOverStage(null)
          }}
        >
          {flat && crmSlots.Frame ? <crmSlots.Frame item={it} /> : it.image && <Photo src={it.image} alt={it.title} ratio="16 / 8" className="kan-photo" />}
          <div className="kan-body">
            <div className="kan-top">
              {/* a property's tag is its kind (דירה, פנטהאוז, משרד...), under its group: מגורים or מסחרי */}
              <span className={`tag ${isProperty ? 'tag-gold' : 'tag-blue'}`} data-cat={isProperty && catOf ? catOf(it) : undefined} data-kind={isProperty && kindOfCard ? kindOfCard(it) : undefined}>
                {isProperty ? <Home /> : <UserSearch />}
                {isProperty ? (kindOfCard ? kindOfCard(it) : cats && catOf ? (cats.find((c) => c.id === catOf(it))?.label ?? 'נכס') : 'נכס') : 'לקוח'}
              </span>
              {isProperty && crmSlots.Mark && <crmSlots.Mark item={it} />}
              {isProperty ? (
                <button
                  className={`coop-pill${publishedTo === 'coop' ? ' is-on' : ''}`}
                  aria-pressed={publishedTo === 'coop'}
                  disabled={!!publishedTo}
                  onClick={() => markCoop(it)}
                  title='סימון שת"פ הופך את הנכס להודעה בנושא "נכסים לשיתוף פעולה"'
                >
                  <Handshake />
                  שת"פ
                </button>
              ) : (
                <span className="kan-updated">{it.updated}</span>
              )}
            </div>
            <h3>
              {opens ? (
                <button
                  type="button"
                  className="kan-open"
                  aria-haspopup="dialog"
                  title="לכל פרטי הנכס"
                  data-act="open-details"
                  onClick={(e) => {
                    e.stopPropagation()
                    show()
                  }}
                >
                  {it.title}
                </button>
              ) : (
                it.title
              )}
            </h3>
            {it.street && (
              <p className="kan-address" data-exact title="רק אתם רואים את הכתובת המלאה">
                <Lock />
                <span>
                  {fullAddress(it)}
                </span>
              </p>
            )}
            <div className="kan-meta">
              {/* the street's line above already says the neighbourhood and the city */}
              {!it.street && (
                <span>
                  <MapPin />
                  {addressLine({ area: it.area, hood: isProperty ? it.neighborhood : undefined, city: it.city })}
                </span>
              )}
              {(crmSlots.noRooms ? crmSlots.noRooms(it) : it.category && it.category !== 'home') ? (
                <span>
                  <Ruler />
                  <span className="num">{it.sqm ?? '-'}</span> מ"ר
                </span>
              ) : (
                <>
                  <span>
                    <BedDouble />
                    <span className="num">{it.rooms}</span> חד'
                  </span>
                  {isProperty && !!it.sqm && (
                    <span data-sqm={it.sqm}>
                      <Ruler />
                      <span className="num">{it.sqm}</span> מ"ר
                    </span>
                  )}
                </>
              )}
            </div>
            {(it.renewal || it.condition) && (
              <div className="kan-tags">
                {it.condition && (
                  <span className="kan-cond" data-condition={it.condition}>
                    {it.condition}
                  </span>
                )}
                {it.renewal && (
                  <span className="kan-renew" data-renewal>
                    התחדשות עירונית
                  </span>
                )}
              </div>
            )}
            <div className="kan-price">
              <span>{isProperty ? (dealOf(it) === 'rent' ? 'השכרה' : 'מחיר') : 'תקציב עד'}</span>
              {/* prompt 111: a property that was saved with no price says so, never "0 ₪" */}
              <strong className="num">{isProperty ? (it.price > 0 ? propPriceShort(it) : 'לא נקבע מחיר') : formatPriceShort(it.price)}</strong>
              {opens && !it.listing && crmSlots.PriceButton && <crmSlots.PriceButton item={it} onOpen={() => setView({ id: it.id, show: 'price' })} />}
            </div>
            {/* "עמלת שת"פ" as the broker chose it; a card from before has none */}
            {isProperty && <CoopBadge pct={it.coopPct} at="line" deal={dealOf(it)} />}
            {it.ownerId && crmSlots.Owner ? (
              <crmSlots.Owner item={it} />
            ) : (
              <div className="kan-client">
                <Lock />
                <span>{it.client}</span>
              </div>
            )}
            <p className="kan-note">{it.note}</p>
            <div className="kan-actions" onClick={(e) => e.stopPropagation()}>
              {publishedTo && it.listing ? (
                // prompt 108: the post is kept, and is not shown while the property is frozen or sold
                <span className="kan-off" data-off-feed>
                  לא מוצג בפיד
                </span>
              ) : publishedTo ? (
                <>
                  <Link to={`/app/community?topic=${publishedTo}`} className="tag tag-green kan-published">
                    <Check />
                    פורסם בקהילה
                  </Link>
                  {isProperty && crmSlots.Bump && <crmSlots.Bump item={it} />}
                </>
              ) : (
                <button
                  className="btn btn-sm kan-publish"
                  onClick={() => setPublishing({ item: it, topicId: isProperty ? 'coop' : 'seeking' })}
                >
                  <Share2 />
                  פרסום בקהילה
                </button>
              )}
              {next && (
                <button
                  className="icon-btn kan-next"
                  onClick={() => moveCrm(it.id, next.id)}
                  aria-label={`העברה לשלב ${next.label}`}
                  title={`העברה לשלב ${next.label}`}
                >
                  <ChevronLeft />
                </button>
              )}
            </div>
            {crmSlots.CardExtra && <crmSlots.CardExtra item={it} publishedTo={publishedTo} />}
            {flat && crmSlots.Tools && <crmSlots.Tools item={it} />}
          </div>
        </article>
      </motion.div>
    )
  }

  return (
    <>
      <PageHead
        eyebrow="CRM"
        title={head?.title ?? 'לקוחות ונכסים'}
        subtitle={head?.subtitle ?? crmSlots.subtitle ?? 'כל העבודה שלך על לוח אחד. מסמנים שת"פ או לוחצים "פרסום בקהילה", והפריט הופך להודעה בנושא המתאים.'}
      >
        <div className={`seg${Clients ? ' crm-kinds' : ''}`} role="group" aria-label="סוג כרטיס">
          {(
            (Clients
              ? [
                  ['client', 'לקוחות'],
                  ['property', 'נכסים'],
                ]
              : [
                  ['all', 'הכול'],
                  ['property', 'נכסים'],
                  ['client', 'לקוחות'],
                ]) as [Kind, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              className={`seg-btn${kind === id ? ' is-active' : ''}`}
              aria-pressed={kind === id}
              onClick={() => setKind(id)}
            >
              {kind === id && (
                <motion.span
                  layoutId="crm-seg"
                  className="seg-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                />
              )}
              <span className="seg-label">{label}</span>
            </button>
          ))}
        </div>
        {!table && kind === 'property' && crmSlots.Import && <crmSlots.Import />}
        {!table && (
          <button className="btn btn-ghost" data-act="new-card" onClick={() => (actionSlots.newCard ? actionSlots.newCard() : toast('בדמו לא ניתן להוסיף כרטיסים חדשים'))}>
            <Plus />
            כרטיס חדש
          </button>
        )}
      </PageHead>

      <ServerNote rows={table ? null : ofKindAll.length} />
      {crmSlots.Top && <crmSlots.Top />}
      {table && Clients && <Clients onPublish={(item) => setPublishing({ item, topicId: item.kind === 'property' ? 'coop' : 'seeking' })} />}
      {!table && (
        <>

      {crmSlots.AutoBar ? <crmSlots.AutoBar /> : (
      <button
        className={`auto-bar${autoPublish ? ' is-on' : ''}`}
        role="switch"
        aria-checked={autoPublish}
        onClick={() => setAutoPublish(!autoPublish)}
      >
        <span className="auto-icon">
          <Zap />
        </span>
        <span className="auto-text">
          <strong>פרסם אוטומטית נכסים שסומנו שת"פ</strong>
          <span>
            {autoPublish
              ? 'פועל: סימון שת"פ מפרסם את הנכס מיד, בלי שלב אישור. נתוני לקוח לעולם לא מתפרסמים אוטומטית.'
              : 'כבוי: לפני כל פרסום מוצגת תצוגה מקדימה לאישור.'}
          </span>
        </span>
        <span className="switch" aria-hidden>
          <i />
        </span>
      </button>
      )}

      <label className="crm-search" data-search="board">
        <Search aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="חיפוש: כותרת, עיר, שכונה או רחוב"
          aria-label="חיפוש נכסים לפי כותרת, עיר, שכונה או רחוב"
          enterKeyHint="search"
          autoComplete="off"
          data-f="board-search"
        />
      </label>

      {cats && catOf && (
        <div className="ct-types crm-cats" role="group" aria-label="סינון לפי קטגוריה">
          <span className="ct-types-label">קטגוריה</span>
          {[{ id: 'all', label: 'הכול' }, ...cats].map((c) => (
            <button key={c.id} className={`ct-chip${cat === c.id ? ' is-on' : ''}`} aria-pressed={cat === c.id} data-cat={c.id} onClick={() => setCat(c.id)}>
              {c.label}
              <b className="num">{c.id === 'all' ? ofKind.length : ofKind.filter((x) => catOf(x) === c.id).length}</b>
            </button>
          ))}
          <button className={`ct-chip crm-renew${renewalOnly ? ' is-on' : ''}`} aria-pressed={renewalOnly} data-filter="renewal" onClick={() => setRenewalOnly(!renewalOnly)}>
            התחדשות עירונית
            <b className="num">{ofCat.filter((x) => x.kind === 'property' && x.renewal).length}</b>
          </button>
        </div>
      )}

      {kind === 'property' && !!crmSlots.flatProperties && (
        <div className="ct-types crm-listing" role="group" aria-label="סינון לפי סטטוס הנכס" data-listing-filter>
          <span className="ct-types-label">סטטוס</span>
          {(
            [
              ['all', 'הכול'],
              ['active', 'אקטואלי'],
              ['frozen', 'מוקפא'],
              ['sold', 'נמכר / הושכר'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} className={`ct-chip${listing === id ? ' is-on' : ''}`} aria-pressed={listing === id} data-listing-pick={id} onClick={() => setListing(id)}>
              {label}
              <b className="num">{id === 'all' ? ofRenew.length : ofRenew.filter((x) => x.kind === 'property' && (x.listing ?? 'active') === id).length}</b>
            </button>
          ))}
        </div>
      )}

      {searching && items.length === 0 && (
        <div className="crm-none" role="status" data-empty="board">
          <span className="crm-none-ico" aria-hidden>
            <Search />
          </span>
          <b>לא נמצאו נכסים</b>
          <p>{`אין נכס שמתאים ל"${q.trim()}". אפשר לנסות כותרת, עיר, שכונה או רחוב.`}</p>
          <button type="button" className="btn btn-ghost" onClick={() => setQ('')} data-act="clear-search">
            <X />
            ניקוי חיפוש
          </button>
        </div>
      )}

      {flat ? (
        <LayoutGroup>
          <div className="kan-flat" data-flat>
            {items.map((it) => cardOf(it))}
            {items.length === 0 && !searching && !waiting && <div className="kan-empty">{listing === 'all' ? 'אין נכסים להצגה.' : 'אין נכסים בסטטוס הזה.'}</div>}
          </div>
        </LayoutGroup>
      ) : (
      <>
      {/* phone: one stage at a time */}
      <div className="stage-tabs chip-row" role="tablist" aria-label="שלב">
        {crmStages.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={stage === s.id}
            className={`chip${stage === s.id ? ' is-active' : ''}`}
            onClick={() => setStage(s.id)}
          >
            {s.label}
            <b className="num chip-count">{items.filter((i) => i.status === s.id).length}</b>
          </button>
        ))}
      </div>

      <LayoutGroup>
        <div className="kanban" data-stage={stage}>
          {crmStages.map((s) => {
            const col = items.filter((i) => i.status === s.id)
            return (
              <section
                key={s.id}
                className={`kan-col${overStage === s.id ? ' is-over' : ''}${stage === s.id ? ' is-current' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  if (overStage !== s.id) setOverStage(s.id)
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverStage(null)
                }}
                onDrop={onDrop(s.id)}
                aria-label={s.label}
              >
                <header className="kan-head">
                  <i className={`kan-dot dot-${s.id}`} aria-hidden />
                  <h2>{s.label}</h2>
                  <span className="num">{col.length}</span>
                </header>
                <div className="kan-list">
                  {col.map((it) => cardOf(it))}
                  {col.length === 0 && <div className="kan-empty">אין כרטיסים בשלב הזה. אפשר לגרור לכאן.</div>}
                </div>
              </section>
            )
          })}
        </div>
      </LayoutGroup>
      <p className="kan-hint">טיפ: אפשר לגרור כרטיס בין השלבים, או ללחוץ על החץ כדי לקדם אותו.</p>
      </>
      )}
        </>
      )}

      {/* before the publish window: when the details give way to it, the page's scrolling is handed over in this order */}
      {crmSlots.Panels && <crmSlots.Panels view={view} setView={setView} onPublish={(item) => setPublishing({ item, topicId: 'coop' })} />}
      <PublishModal request={publishing} onClose={() => setPublishing(null)} publishNow={publishNow} />
    </>
  )
}

/* ============================================================ publish flow */

type Step = 'form' | 'sending' | 'done'

function PublishModal({
  request,
  onClose,
  publishNow,
}: {
  request: { item: CrmItem; topicId: TopicId } | null
  onClose: () => void
  publishNow: (source: CrmItem, draft: CommunityItem) => MatchAlert | null
}) {
  const navigate = useNavigate()
  const me = brokerById(CURRENT_BROKER_ID)
  // keep the last request mounted while the modal animates out
  const [shown, setShown] = useState(request)
  const [step, setStep] = useState<Step>('form')
  const [draft, setDraft] = useState<CommunityItem | null>(null)
  const [alert, setAlert] = useState<MatchAlert | null>(null)
  // a property goes up with its "עמלת שת"פ": without one it is said at the field, not published
  const [coopMissing, setCoopMissing] = useState(false)
  // what was written here by hand carries a phone number or the client's name: said, and not published (prompt 35)
  const [leak, setLeak] = useState(false)

  useEffect(() => {
    if (!request) return
    setShown(request)
    setStep('form')
    setAlert(null)
    setCoopMissing(false)
    setLeak(false)
    setDraft(draftFor(request.item, request.topicId, me.id))
  }, [request, me.id])

  const current = request ?? shown
  if (!current || !draft) return null
  const { item } = current
  const topic = topicById(draft.topicId)
  // prompt 81: a property is not offered "מתווך בעיר אחרת" here; a client still is
  const options = topics.filter((t) => t.fromCrm.includes(item.kind) && !(item.kind === 'property' && t.id === 'referrals'))
  const patch = (p: Partial<CommunityItem>) => setDraft((d) => (d ? { ...d, ...p } : d))

  const owner = crmSlots.ownerName?.(item) ?? item.client
  // prompt 111, round 2: the card may be a rent with no price, a post in the feed may not (and never above the ceiling)
  const rentNote = item.kind === 'property' ? rentProblem(dealOf(item), item.category && item.category !== 'home' ? 'business' : 'home', item.price) : null
  const publish = () => {
    if (rentNote) return
    const start = draftFor(item, draft.topicId, me.id)
    const written = [draft.title !== start.title && draft.title, draft.body !== start.body && draft.body].filter(Boolean).join('\n')
    if (hasPhone(written) || (owner !== 'בעל הנכס' && hasName(written, owner))) {
      setLeak(true)
      return
    }
    setLeak(false)
    if (draft.property && !coopFits(draft.property.coopPct, dealOf(draft.property))) {
      setCoopMissing(true)
      return
    }
    setStep('sending')
    window.setTimeout(() => {
      setAlert(publishNow(item, draft))
      setStep('done')
    }, 1100)
  }

  const go = (topicId: TopicId, itemId?: string) =>
    navigate(`/app/community?topic=${topicId}${itemId ? `&item=${itemId}` : ''}`)

  return (
    <Modal
      open={!!request}
      wide={step === 'form'}
      onClose={step === 'sending' ? () => {} : onClose}
      title={step === 'form' ? 'פרסום בקהילה' : undefined}
      subtitle={step === 'form' ? 'בוחרים נושא, רואים בדיוק מה ייחשף, עורכים ומאשרים.' : undefined}
    >
      <AnimatePresence mode="wait" initial={false}>
        {step === 'form' && (
          <motion.div key="form" className="publish-wrap" exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <div className="modal-body publish">
              <div className="publish-fields">
                <div className="field">
                  <span className="field-label">לאיזה נושא?</span>
                  <div className="topic-menu" role="radiogroup" aria-label="נושא בקהילה">
                    {options.map((t) => (
                      <button
                        key={t.id}
                        role="radio"
                        aria-checked={draft.topicId === t.id}
                        className={`topic-opt tone-${t.tone}${draft.topicId === t.id ? ' is-on' : ''}`}
                        onClick={() => setDraft(draftFor(item, t.id, me.id))}
                      >
                        <span className="topic-opt-icon">
                          <t.icon />
                        </span>
                        <span>
                          <strong>{t.name}</strong>
                          <em>{t.description}</em>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {draft.property && (
                  <>
                    <fieldset>
                      <legend>מה מוצג לקהילה</legend>
                      <Switch
                        label="מחיר מבוקש"
                        value={item.price > 0 ? propPriceShort(item) : 'לא נקבע מחיר'}
                        on={draft.property.showPrice !== false}
                        onToggle={() =>
                          patch({ property: { ...draft.property!, showPrice: draft.property!.showPrice === false } })
                        }
                      />
                      {item.image && (
                        <Switch
                          label="תמונת הנכס"
                          value="תמונה ראשית"
                          on={!!draft.image}
                          onToggle={() => patch(draft.image ? { image: undefined, hidePhotos: true } : { image: item.image, hidePhotos: undefined })}
                        />
                      )}
                    </fieldset>
                    {/* "עמלת שת"פ" in place of the old "חלוקת עמלה" (22.11.2026); a must, like in the property form */}
                    <CoopField rent={dealOf(item) === 'rent'} pct={coopFits(draft.property.coopPct, dealOf(item)) ? draft.property.coopPct : null} price={item.price} onPct={(coopPct) => patch({ property: { ...draft.property!, coopPct } })} missing={coopMissing} />
                  </>
                )}

                {draft.search && item.search && (
                  <div className="field">
                    <span className="field-label">הפרמטרים שיוצגו (לחיצה מסירה או מחזירה)</span>
                    <div className="chip-row">
                      {item.search.wants.map((w) => {
                        const on = draft.search!.wants.includes(w)
                        return (
                          <button
                            key={w}
                            type="button"
                            className="chip"
                            aria-pressed={on}
                            onClick={() =>
                              patch({
                                search: {
                                  ...draft.search!,
                                  wants: on ? draft.search!.wants.filter((x) => x !== w) : [...draft.search!.wants, w],
                                },
                              })
                            }
                          >
                            {on && <Check />}
                            {w}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {draft.referral && (
                  <>
                    <div className="field">
                      <span className="field-label">באיזו עיר דרוש מתווך?</span>
                      <div className="chip-row">
                        {cities
                          .filter((c) => c !== draft.city)
                          .map((c) => (
                            <button
                              key={c}
                              type="button"
                              className="chip"
                              aria-pressed={draft.referral!.toCity === c}
                              onClick={() => patch({ referral: { ...draft.referral!, toCity: c } })}
                            >
                              {c}
                            </button>
                          ))}
                        {/* prompt 118a: a place the search found, or one written by hand, shows as a picked chip too */}
                        {draft.referral.toCity && !cities.includes(draft.referral.toCity) && (
                          <button type="button" className="chip" aria-pressed data-ref-city={draft.referral.toCity}>
                            {draft.referral.toCity}
                          </button>
                        )}
                      </div>
                      <CityFind id="crm-referral" free picked={draft.referral.toCity ? [draft.referral.toCity] : []} onPick={(c) => patch({ referral: { ...draft.referral!, toCity: c } })} />
                    </div>
                    <div className="ci-terms">
                      <strong>{REFERRAL_TERMS}</strong>
                      <span>{REFERRAL_DISCLAIMER}</span>
                    </div>
                  </>
                )}

                <label className="field">
                  <span>כותרת</span>
                  <input className="input" value={draft.title ?? ''} onChange={(e) => patch({ title: e.target.value })} />
                </label>
                <label className="field">
                  <span>טקסט ההודעה</span>
                  <textarea className="textarea publish-desc" value={draft.body} onChange={(e) => patch({ body: e.target.value })} />
                </label>

                {leak && (
                  <em className="pf-err" role="alert" data-err="leak">
                    יש בטקסט שם או טלפון של הלקוח. מוחקים אותם, ואז מפרסמים.
                  </em>
                )}
                <div className="privacy-lock">
                  <Lock />
                  <div>
                    <strong>שם וטלפון הלקוח לא מתפרסמים לעולם</strong>
                    <span>"{owner}" וההערות הפנימיות נשארים רק ב-CRM שלך.</span>
                  </div>
                </div>
              </div>

              <div className="publish-preview">
                <span className="field-label">תצוגה מקדימה: בדיוק כך זה ייראה בקהילה</span>
                <CommunityCard item={draft} preview />
              </div>
            </div>
            {rentNote && (
              <em className="pf-err publish-rent" role="alert" data-err="rent-price">
                {rentNote} מעדכנים את המחיר בכרטיס הנכס, ואז מפרסמים.
              </em>
            )}
            <div className="modal-foot">
              <button className="btn btn-gold" onClick={publish} disabled={!!rentNote} data-act="publish-go">
                <Share2 />
                אישור ופרסום
              </button>
              <button className="btn btn-quiet" onClick={onClose}>
                ביטול
              </button>
            </div>
          </motion.div>
        )}

        {step === 'sending' && (
          <motion.div
            key="sending"
            className="publish-state"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            role="status"
          >
            <span className="spinner" />
            <strong>מפרסם בנושא "{topic.name}"...</strong>
          </motion.div>
        )}

        {step === 'done' && (
          <motion.div
            key="done"
            className="publish-state"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, ease: EASE }}
            role="status"
          >
            <div className="success">
              {[...Array(10)].map((_, i) => (
                <motion.i
                  key={i}
                  style={{ rotate: `${i * 36}deg` }}
                  initial={{ opacity: 0, scaleY: 0.2, y: -34 }}
                  animate={{ opacity: [0, 1, 0], scaleY: [0.2, 1, 0.6], y: [-34, -62, -74] }}
                  transition={{ duration: 0.9, delay: 0.25 + (i % 3) * 0.04, ease: EASE }}
                />
              ))}
              <motion.span
                className="success-ring"
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 260, damping: 16 }}
              >
                <svg viewBox="0 0 52 52" aria-hidden>
                  <motion.path
                    d="M14 27l8 8 16-17"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.5, delay: 0.25, ease: EASE }}
                  />
                </svg>
              </motion.span>
            </div>
            <h2>פורסם בנושא "{topic.name}"</h2>
            <p>
              {draft.search
                ? 'הבקשה נשמרה ולא תיבלע. כשמתווך אחר יפרסם נכס מתאים, תקפוץ לך התראה.'
                : 'מתווכים מהאזור יכולים לפנות אליך כבר עכשיו. פרטי הלקוח נשארו רק אצלך.'}
            </p>

            {alert && (
              <motion.div
                className="match-inline"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.7, ease: EASE }}
              >
                <span className="match-spark">
                  <Sparkles />
                </span>
                <div>
                  <strong>{alert.title}</strong>
                  <span>{alert.text}</span>
                </div>
                <button className="btn btn-gold btn-sm" onClick={() => go(alert.topicId, alert.itemId)}>
                  לצפייה
                </button>
              </motion.div>
            )}

            <div className="publish-done-actions">
              <button className={`btn ${alert ? 'btn-ghost' : 'btn-gold'}`} onClick={() => go(draft.topicId)}>
                מעבר לנושא בקהילה
                <ArrowLeft />
              </button>
              <button className="btn btn-ghost" onClick={onClose}>
                חזרה ל-CRM
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Modal>
  )
}

function Switch({ label, value, on, onToggle }: { label: string; value: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`switch-row${on ? ' is-on' : ''}`} role="switch" aria-checked={on} onClick={onToggle}>
      <div>
        <strong>{label}</strong>
        <span>{value}</span>
      </div>
      <span className="switch" aria-hidden>
        <i />
      </span>
    </button>
  )
}
