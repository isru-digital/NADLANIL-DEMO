import { addressLine } from './place'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUp, BedDouble, Check, ChevronLeft, Globe2, Home, MapPin, MessageCircle, Plus, Search, UserRound, UserRoundSearch } from 'lucide-react'
import { PlacePicker } from '../components/PlacePicker'
import { CURRENT_BROKER_ID, asset } from '../config'
import { REFERRAL_TERMS } from '../config/topics'
import { knownCities } from '../green/whatsapp'
import { CityFind } from '../components/CityFind'
import { actionSlots } from '../config/navExtras'
import { brokerById, bumpReadyAt, canBump, formatPriceShort, roomsLabel, waitWords, propPriceShort } from '../data/demo'
import type { CommunityItem, CrmItem, SearchSpec } from '../data/demo'
import { useStore } from '../store'
import { Avatar, Modal } from '../components/ui'
import { signedIn } from '../auth/session'
import { brokersIn } from './BrokerFinder'
import ChatWindow from './ChatWindow'
import { postOf } from '../owner/OwnerPublish'
import { clientActions, useClients } from '../crm/clients'
import { searchGroup } from '../config/propertyTypes'
import type { Client } from '../crm/clients'
import NewClient from '../crm/NewClient'
import type { NewClientInput } from '../crm/NewClient'
import '../styles/publish-pickers.css'
import '../styles/offer.css'

/**
 * Sharing with the community in as few taps as possible (Itzik 17.11.2026):
 *  - "נכסים לשיתוף פעולה": pick one of my CRM properties (a small photo each), or add a new one. A new property goes
 *    into the CRM first and up to the community by itself (AutoPublish), so it is in both places.
 *  - "מחפש לקונה": pick a buyer or a renter from my CRM, or a new one. A new buyer is saved in the CRM and published.
 * The community sees the city, the neighbourhood and the street (since 22.11.2026; the building's number only when
 * the broker chose to show it): never the flat's number, a name or a phone.
 */

/** The key a published client is kept under, so the list can say "already in the community". */
export const clientKey = (id: string) => `client:${id}`

/** What the community sees of a buyer's search: rooms, places, budget and must-haves. No name, no phone. */
export function buyerPost(cl: Client, authorId: string): CommunityItem {
  const rent = cl.type === 'renter'
  const roomsMin = cl.roomsMin ?? Math.max(1, cl.rooms || 3)
  const roomsMax = cl.roomsMax ?? Math.max(roomsMin, cl.rooms || 4)
  const group = searchGroup({ group: cl.group, kinds: cl.kinds })
  const search: SearchSpec = { cities: cl.cities, roomsMin, roomsMax, budget: cl.sum, wants: cl.must ?? [], deal: rent ? 'rent' : 'sale', neighborhoods: cl.neighborhoods, streets: cl.streets?.length ? cl.streets : undefined, kinds: cl.kinds, group, budgetMin: cl.budgetMin }
  const where = cl.cities.length ? ` ב${cl.cities.join(' או ב')}` : ''
  // a commercial search has no rooms: its title says which kinds
  const what = group === 'business' ? (cl.kinds?.length ? cl.kinds.join(', ') : 'נכס מסחרי') : roomsLabel(search)
  const hoods = cl.neighborhoods?.length ? `שכונות: ${cl.neighborhoods.join(', ')}. ` : ''
  const streets = cl.streets?.length ? `רחובות: ${cl.streets.join(', ')}. ` : ''
  return {
    id: `b-${cl.id}-${Date.now()}`,
    topicId: 'seeking',
    authorId,
    city: cl.cities[0] ?? '',
    time: 'עכשיו',
    likes: 0,
    comments: [],
    fresh: true,
    title: `${rent ? 'מחפש לשוכר' : 'מחפש לקונה'}: ${what}${where}`,
    show: 'feed',
    body: `${hoods}${streets}${cl.wants ? `${cl.wants}. ` : ''}${rent ? 'שוכר רציני' : 'קונה רציני'}. מי שיש לו נכס מתאים, גם שקט, דברו איתי.`,
    search,
  }
}

/**
 * Does the broker work in this city (27.11.2026)? A signed-in broker's own list of cities; the demo's example broker
 * works where her card says ("תל אביב ורמת גן").
 */
export const worksIn = (city: string) => (signedIn ? signedIn.cities.includes(city) : brokerById(CURRENT_BROKER_ID).area.includes(city))
/** a buyer whose every city is outside the broker's own: the post is a referral from another city */
export const outsideMyCities = (cities: string[]) => (signedIn && !signedIn.cities.length ? false : cities.length > 0 && cities.every((c) => !worksIn(c)))

/**
 * "הקפצה" in place of the "כבר בקהילה" mark (27.11.2026): what is already published is lifted to the top of the feed
 * from the list itself, once in 24 hours. Pressed before that, it says when it will be possible again.
 */
function BumpHere({ post }: { post: CommunityItem }) {
  const { bumpItem, toast } = useStore()
  const ready = canBump(post)
  return (
    <button
      type="button"
      className={`pk-bump${ready ? '' : ' is-waiting'}`}
      aria-disabled={!ready}
      data-act="bump"
      data-ready={ready ? '1' : '0'}
      onClick={() => {
        if (!ready) return toast(`אפשר להקפיץ שוב ${waitWords(bumpReadyAt(post) - Date.now())}`)
        bumpItem(post.id)
        // prompt 29: short and plain, by what was lifted
        toast(post.property ? 'הנכס הוקפץ לראש הפיד' : 'הפוסט עלה לראש הפיד')
      }}
    >
      <ArrowUp aria-hidden /> הקפצה
    </button>
  )
}

/* ============================================================ my properties */

export function PropertyPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { crm, items, publishedIds, addItem, toast } = useStore()
  const navigate = useNavigate()
  const mine = crm.filter((c) => c.kind === 'property')
  const share = (item: CrmItem) => {
    const post = postOf(item, CURRENT_BROKER_ID)
    addItem(post, item.id)
    onClose()
    toast('הנכס פורסם בנכסים לשיתוף פעולה')
    navigate(`/app/community?topic=coop&item=${post.id}`)
  }
  const fresh = () => {
    onClose()
    if (actionSlots.newCard) actionSlots.newCard()
    else navigate('/app/crm?v=properties')
  }
  return (
    <Modal open={open} onClose={onClose} title="שיתוף נכס בקהילה" subtitle="בוחרים נכס מה-CRM שלכם, או מוסיפים נכס חדש. בקהילה רואים עיר, שכונה ורחוב.">
      <div className="modal-body pk" data-picker="property">
        <button type="button" className="pk-new" onClick={fresh} data-act="new-property">
          <span className="pk-new-ico">
            <Plus />
          </span>
          <span>
            <b>נכס חדש</b>
            <small>נשמר ב-CRM שלכם ומתפרסם בקהילה</small>
          </span>
          <ChevronLeft className="pk-go" />
        </button>
        <h3 className="pk-title">
          הנכסים הקיימים שלי <b className="num">{mine.length}</b>
        </h3>
        {mine.length === 0 ? (
          <p className="pk-empty">עדיין אין נכסים ב-CRM. מוסיפים נכס חדש, והוא נשמר בשני המקומות.</p>
        ) : (
          <ul className="pk-list">
            {mine.map((it) => {
              const done = publishedIds[it.id] === 'coop'
              // the post it became: with it the row carries "הקפצה" in place of the "כבר בקהילה" mark
              const post = done ? items.find((x) => x.sourceId === it.id && x.authorId === CURRENT_BROKER_ID && x.property) : undefined
              const inner = (
                <>
                  <span className="pk-thumb">{it.image ? <img src={asset(it.image)} alt="" loading="lazy" /> : <Home />}</span>
                  <span className="pk-text">
                    <b>{it.title}</b>
                    <small>
                      <MapPin /> {addressLine({ area: it.area, hood: it.neighborhood, city: it.city })}
                      {it.rooms && it.rooms !== '-' && (
                        <>
                          {' · '}
                          <BedDouble /> <span className="num">{it.rooms}</span>
                        </>
                      )}
                    </small>
                    <strong className="num">{propPriceShort(it)}</strong>
                  </span>
                </>
              )
              return (
                <li key={it.id}>
                  {post ? (
                    <div className="pk-row has-bump" data-pick={it.id} data-done>
                      {inner}
                      <BumpHere post={post} />
                    </div>
                  ) : (
                    <button type="button" className={`pk-row${done ? ' is-done' : ''}`} onClick={() => !done && share(it)} disabled={done} data-pick={it.id}>
                      {inner}
                      <span className="pk-state">{done ? <><Check /> כבר בקהילה</> : 'שיתוף'}</span>
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Modal>
  )
}

/* ============================================================ my buyers */

export function BuyerPicker({ open, onClose, startNew = false }: { open: boolean; onClose: () => void; startNew?: boolean }) {
  const { items, publishedIds, addItem, toast } = useStore()
  const navigate = useNavigate()
  const clients = useClients().filter((c) => c.type === 'buyer' || c.type === 'renter')
  const [adding, setAdding] = useState(false)
  // "קונה חדש" straight from the feed opens the form at once
  useEffect(() => {
    if (open) setAdding(startNew)
  }, [open, startNew])
  // a buyer who looks in a city I do not work in (27.11.2026): straight to a broker of that city, or to everybody
  const [ask, setAsk] = useState<{ cl: Client; isNew: boolean } | null>(null)
  const [direct, setDirect] = useState(false)
  const [chat, setChat] = useState<{ item: CommunityItem; opener: string } | null>(null)
  const start = (cl: Client, isNew: boolean) => {
    if (!outsideMyCities(cl.cities)) return publish(cl, isNew)
    setDirect(false)
    setAsk({ cl, isNew })
  }
  const askCities = ask?.cl.cities ?? []
  const locals = [...new Map(askCities.flatMap((c) => brokersIn(c)).map((b) => [b.id, b])).values()]
  const referTo = (brokerId: string) => {
    if (!ask) return
    const b = brokerById(brokerId)
    // what the other broker sees of the buyer: the search only. No name, no phone.
    const item: CommunityItem = { ...buyerPost(ask.cl, b.id), id: `ref-${ask.cl.id}-${b.id}`, otherCity: true, fresh: false }
    setChat({ item, opener: `היי ${b.name.split(' ')[0]}, יש לי ${ask.cl.type === 'renter' ? 'שוכר' : 'קונה'} שמחפש ב${askCities.join(' או ב')}. זה מחוץ לאזור שלי. מתאים לך לקבל אותו בהפניה?` })
    setAsk(null)
  }
  const publish = (cl: Client, isNew: boolean, otherCity = false) => {
    const post: CommunityItem = { ...buyerPost(cl, CURRENT_BROKER_ID), ...(otherCity ? { otherCity: true } : {}) }
    addItem(post, clientKey(cl.id))
    toast(isNew ? `${cl.type === 'renter' ? 'השוכר' : 'הקונה'} נשמר ב-CRM ופורסם במחפש לקונה` : 'הבקשה פורסמה במחפש לקונה')
    navigate(`/app/community?topic=seeking&item=${post.id}`)
  }
  const addNew = (p: NewClientInput) => {
    const id = clientActions.add(p)
    setAdding(false)
    onClose()
    start({ ...(p as Client), id, stage: 'new', lastDays: 0, backToOwner: false, tourSet: false, exclusive: false, note: '', rating: 3, followUpDays: null, createdDays: 0, about: p.about ?? '', cities: p.cities ?? [], rooms: p.rooms ?? 0, sum: p.sum ?? 0 }, true)
  }
  return (
    <>
      <Modal open={open && !adding} onClose={onClose} title="פרסום קונה בקהילה" subtitle="בוחרים קונה מה-CRM שלכם, או קונה חדש. שם וטלפון לא מתפרסמים.">
        <div className="modal-body pk" data-picker="buyer">
          <button type="button" className="pk-new" onClick={() => setAdding(true)} data-act="new-buyer">
            <span className="pk-new-ico">
              <Plus />
            </span>
            <span>
              <b>קונה חדש</b>
              <small>נשמר ב-CRM שלכם ומתפרסם בקהילה</small>
            </span>
            <ChevronLeft className="pk-go" />
          </button>
          <h3 className="pk-title">
            הקונים והשוכרים שלי <b className="num">{clients.length}</b>
          </h3>
          {clients.length === 0 ? (
            <p className="pk-empty">עדיין אין קונים ב-CRM. מוסיפים קונה חדש, והוא נשמר בשני המקומות.</p>
          ) : (
            <ul className="pk-list">
              {clients.map((cl) => {
                const done = !!publishedIds[clientKey(cl.id)]
                // the post it became: with it the row carries "הקפצה" in place of the "כבר בקהילה" mark
                const post = done ? items.find((x) => x.sourceId === clientKey(cl.id) && x.authorId === CURRENT_BROKER_ID) : undefined
                const inner = (
                  <>
                    <span className="pk-thumb is-person">{cl.type === 'renter' ? <Search /> : <UserRound />}</span>
                    <span className="pk-text">
                      <b>
                        {cl.name} <em>{cl.type === 'renter' ? 'שוכר' : 'קונה'}</em>
                      </b>
                      <small>{cl.about || (cl.cities.length ? cl.cities.join(', ') : 'בלי אזור')}</small>
                      <strong className="num">
                        עד {cl.type === 'renter' ? `${cl.sum.toLocaleString('he-IL')} ₪ לחודש` : formatPriceShort(cl.sum)}
                      </strong>
                    </span>
                  </>
                )
                return (
                  <li key={cl.id}>
                    {post ? (
                      <div className="pk-row has-bump" data-pick={cl.id} data-done>
                        {inner}
                        <BumpHere post={post} />
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={`pk-row${done ? ' is-done' : ''}`}
                        onClick={() => {
                          if (done) return
                          onClose()
                          start(cl, false)
                        }}
                        disabled={done}
                        data-pick={cl.id}
                      >
                        {inner}
                        <span className="pk-state">{done ? <><Check /> כבר בקהילה</> : 'פרסום'}</span>
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          <p className="pk-note">השם והטלפון של הלקוח נשארים אצלכם. בקהילה מופיעים רק מה הוא מחפש ואיפה.</p>
        </div>
      </Modal>
      <NewClient
        open={open && adding}
        onClose={() => {
          setAdding(false)
          if (startNew) onClose()
        }}
        isOffice={false}
        onAdd={addNew}
        searchOnly
      />
      <Modal open={!!ask} onClose={() => setAsk(null)} title="הלקוח מחפש בעיר אחרת" subtitle="שם וטלפון של הלקוח נשארים אצלכם, בשתי האפשרויות.">
        <div className="modal-body oc" data-other-city-ask>
          <p className="oc-why">
            <b>{askCities.join(', ')}</b> לא ברשימת אזורי הפעילות שלך. איך להמשיך?
          </p>
          <button type="button" className="oc-opt" aria-expanded={direct} onClick={() => setDirect((d) => !d)} data-act="refer-direct">
            <span className="oc-ico">
              <UserRoundSearch aria-hidden />
            </span>
            <span>
              <b>הפניה ישירה למתווך מהעיר</b>
              <small>בוחרים מתווך שעובד ב{askCities.join(' או ב')}, ונפתח איתו צ'אט</small>
            </span>
            <ChevronLeft className="oc-go" aria-hidden />
          </button>
          {direct &&
            (locals.length ? (
              <ul className="oc-brokers" data-brokers>
                {locals.map((b) => (
                  <li key={b.id}>
                    <button type="button" className="oc-broker" onClick={() => referTo(b.id)} data-broker={b.id}>
                      <Avatar src={b.avatar} name={b.name} size={44} />
                      <span>
                        <b>{b.name}</b>
                        <small>
                          {b.area} · {b.title}
                        </small>
                      </span>
                      <MessageCircle className="oc-go" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="oc-none" role="status" data-no-brokers>
                עדיין אין בקהילה מתווך שעובד ב{askCities.join(' או ב')}. אפשר לפרסם לכל הקהילה.
              </p>
            ))}
          <button
            type="button"
            className="oc-opt"
            onClick={() => {
              const a = ask
              setAsk(null)
              if (a) publish(a.cl, a.isNew, true)
            }}
            data-act="publish-all"
          >
            <span className="oc-ico is-all">
              <Globe2 aria-hidden />
            </span>
            <span>
              <b>פרסום לכל הקהילה</b>
              <small>הפוסט עולה לפיד עם התג "הפניה מעיר אחרת"</small>
            </span>
            <ChevronLeft className="oc-go" aria-hidden />
          </button>
        </div>
      </Modal>
      {chat && <ChatWindow key={chat.item.id} item={chat.item} open refer opener={chat.opener} onClose={() => setChat(null)} />}
    </>
  )
}

/* ============================================================ a referral to a broker in another city */

const REF_CITIES = ['ירושלים', 'חיפה', 'באר שבע', 'אשדוד', 'נתניה', 'פתח תקווה', 'ראשון לציון', 'תל אביב', 'רמת גן']

/**
 * "יש לי מוכר בעיר אחרת": where the property (or the search) is, a line about it, and the client's name and phone
 * for the broker's own CRM. The community gets the city and the line only; the name and the phone stay in the CRM.
 */
export function ReferralSheet({ open, onClose, initialCity = '' }: { open: boolean; onClose: () => void; initialCity?: string }) {
  const { addItem, toast } = useStore()
  const navigate = useNavigate()
  // prompt 32: who the client is, the neighbourhood and the budget: what the post shows
  const [side, setSide] = useState<'seller' | 'buyer' | 'renter'>('seller')
  const [city, setCity] = useState('')
  const [hood, setHood] = useState('')
  const [budget, setBudget] = useState('')
  const [all, setAll] = useState(false)
  const [what, setWhat] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => {
    if (!open) return
    setSide('seller')
    setCity(initialCity)
    setHood('')
    setBudget('')
    setAll(false)
    setWhat('')
    setName('')
    setPhone('')
    setErr('')
  }, [open, initialCity])
  const list = all ? [...knownCities].sort((a, b) => a.localeCompare(b, 'he')) : [...new Set([...(city ? [city] : []), ...REF_CITIES])]
  const send = () => {
    if (!city) return setErr('בוחרים את העיר שבה צריך מתווך.')
    const seller = side === 'seller'
    const rent = side === 'renter'
    const who = seller ? 'מוכר' : rent ? 'שוכר' : 'קונה'
    const title = seller ? `מוכר עם נכס ב${city}: מחפש מתווך מקומי` : `${who} שמחפש ב${city}: מחפש מתווך מקומי`
    const id = `r-${Date.now()}`
    const sum = seller ? 0 : Number(budget) || 0
    const kid = clientActions.add({ name: name.trim() || `${who} ב${city}`, type: side, phone: phone.trim(), about: `${title}${what.trim() ? `. ${what.trim()}` : ''}`, cities: [city], ...(hood ? { neighborhoods: [hood] } : {}), ...(sum ? { sum } : {}) })
    addItem(
      {
        id,
        topicId: 'referrals',
        authorId: CURRENT_BROKER_ID,
        city,
        time: 'עכשיו',
        likes: 0,
        comments: [],
        fresh: true,
        title,
        body: what.trim() || (seller ? 'לקוח שלי רוצה למכור נכס בעיר שאני לא עובד בה. מחפש מתווך מקומי שייקח את זה.' : 'לקוח שלי מחפש נכס בעיר שאני לא עובד בה. מחפש מתווך מקומי שילווה אותו.'),
        referral: { side: seller ? 'seller' : 'buyer', toCity: city, terms: REFERRAL_TERMS, ...(rent ? { deal: 'rent' as const } : {}), ...(hood ? { hood } : {}), ...(sum ? { budget: sum } : {}) },
      },
      clientKey(kid),
    )
    onClose()
    toast('ההפניה פורסמה במתווך בעיר אחרת ונשמרה ב-CRM')
    navigate(`/app/community?topic=referrals&item=${id}`)
  }
  return (
    <Modal open={open} onClose={onClose} title="מתווך בעיר אחרת" subtitle="מפרסמים הפניה, ומתווך מקומי לוקח את הלקוח. שם וטלפון לא מתפרסמים.">
      <div className="modal-body pk rf" data-picker="referral">
        <div className="rf-seg" role="radiogroup" aria-label="מי הלקוח">
          <button type="button" role="radio" aria-checked={side === 'seller'} onClick={() => setSide('seller')} data-side="seller">
            מוכר
          </button>
          <button type="button" role="radio" aria-checked={side === 'buyer'} onClick={() => setSide('buyer')} data-side="buyer">
            קונה
          </button>
          <button type="button" role="radio" aria-checked={side === 'renter'} onClick={() => setSide('renter')} data-side="renter">
            שוכר
          </button>
        </div>
        <div className="rf-field">
          <span className="rf-label">באיזו עיר צריך מתווך?</span>
          <div className="rf-picks">
            {list.map((c) => (
              <button key={c} type="button" className="rf-pick" aria-pressed={city === c} onClick={() => (c !== city ? (setCity(c), setHood('')) : undefined)} data-city={c}>
                {c}
              </button>
            ))}
            <button type="button" className="rf-pick is-more" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? 'פחות ערים' : 'עוד ערים'}
            </button>
          </div>
          <CityFind id="referral" picked={city ? [city] : []} onPick={(c) => (c !== city ? (setCity(c), setHood('')) : undefined)} />
        </div>
        {city && (
          <div className="rf-field" data-f="hood">
            <span className="rf-label">שכונה (לא חובה)</span>
            <PlacePicker id="referral" cities={[city]} streets={false} what={side === 'seller' ? 'property' : 'client'} value={{ streets: [], hoods: hood ? [hood] : [], manual: [] }} onChange={(p) => setHood(p.hoods[0] ?? '')} />
          </div>
        )}
        {side !== 'seller' && (
          <label className="rf-field">
            <span className="rf-label">{side === 'renter' ? 'תקציב לחודש (לא חובה)' : 'תקציב (לא חובה)'}</span>
            <input className="input ltr num" inputMode="numeric" value={budget ? Number(budget).toLocaleString('en-US') : ''} onChange={(e) => setBudget(e.target.value.replace(/\D/g, '').slice(0, 9))} placeholder={side === 'renter' ? '6,000' : '2,500,000'} autoComplete="off" data-f="budget" />
          </label>
        )}
        <label className="rf-field">
          <span className="rf-label">במשפט אחד (לא חובה)</span>
          <textarea className="textarea" rows={2} value={what} onChange={(e) => setWhat(e.target.value)} placeholder={side === 'seller' ? 'לדוגמה: 3 חדרים, יורשים שרוצים למכור מהר' : 'לדוגמה: זוג מחפש 4 חדרים, תקציב מסודר'} data-f="what" />
        </label>
        <div className="rf-row">
          <label className="rf-field">
            <span className="rf-label">שם הלקוח (נשאר אצלכם)</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" data-f="name" />
          </label>
          <label className="rf-field">
            <span className="rf-label">טלפון (נשאר אצלכם)</span>
            <input className="input ltr num" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" data-f="phone" />
          </label>
        </div>
        {err && (
          <em className="ct-err" role="alert">
            {err}
          </em>
        )}
        <p className="pk-note">{REFERRAL_TERMS}. הלקוח נשמר גם ב-CRM שלכם.</p>
        <button type="button" className="btn btn-gold btn-lg rf-go" onClick={send} data-act="send-referral">
          פרסום ההפניה
        </button>
      </div>
    </Modal>
  )
}
