import { noFitText } from '../config/deal'
import { addressLine } from '../community/place'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, BedDouble, Building2, CalendarClock, Check, Download, Forward, Handshake, Lock, MapPin, Pencil, Phone, Plus, Search, Send, Share2, Sparkles, Star, StickyNote, Trash2, UserRound, Wallet, X } from 'lucide-react'
import { brokerById, formatPriceShort } from '../data/demo'
import type { CrmItem } from '../data/demo'
import { CURRENT_BROKER_ID, asset } from '../config'
import { CRM_OFFICE_TEASERS, FIT_LABEL, OFFICE_ONLY, OFFICE_PAGE } from '../config/community'
import { useMember } from '../config/member'
import { nameSlots } from '../config/navExtras'
import { useStore } from '../store'
import { session } from '../auth/session'
import { Avatar, Modal } from '../components/ui'
import { NoteField } from './NoteField'
import { TYPES, clientActions, dateText, dateValue, daysFrom, lastText, matchLabel, matchesFor, sideOf, typeOf, useClients, yad2Demo } from './clients'
import type { Client, ClientType, Match } from './clients'
import ReferralInbox from './ReferralInbox'
import { useReferrals } from './referral'
import ReferClient from './ReferClient'
import SendToBuyer from './SendToBuyer'
import { fromMatch } from './sendProperty'
import type { SendProp } from './sendProperty'
import { WhatsAppIcon } from '../templates/LandingTemplate'
import NewClient from './NewClient'
import { useServerWait } from './ServerNote'
import { ConfirmDelete } from './Confirm'
import { LogButton } from './ActivityLog'
import { AskPhone } from './AskPhone'
import { PropertyOfClient } from './Linked'
import { found, hasQuery } from './searchText'
import { knownCities } from '../green/whatsapp'
import { groupLabel } from '../config/propertyTypes'
import '../styles/green-actions.css'
import '../styles/clients.css'
import '../styles/crm-15.css'

/**
 * The clients of the CRM as one simple table (green version): search, filter by type, sort, a match button that
 * changes with the type, a details window for quick marks, and a simulated pull from Yad2. An office member also has
 * a rating, a follow-up date, the date the client was created and four more types; a community member sees those locked.
 */
type Sort = 'recent' | 'name' | 'follow' | 'rating'
const money = (cl: { sum: number; type?: ClientType }, rent?: boolean) => (rent ? `${cl.sum.toLocaleString('he-IL')} ₪ לחודש` : formatPriceShort(cl.sum))

export default function ClientsTable({ onPublish }: { onPublish: (item: CrmItem) => void }) {
  const { isOffice } = useMember()
  const { crm, toast, addCrm, removeCrm, restoreCrm, publishedIds } = useStore()
  const all = useClients()
  // nothing to show yet because the server has not answered (prompt 77): the note above says so, not "לא נמצאו"
  const waiting = useServerWait(all.length)
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<ClientType[]>([])
  const [sort, setSort] = useState<Sort>('recent')
  const [openId, setOpenId] = useState<string | null>(null)
  const [matchId, setMatchId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [pulling, setPulling] = useState(false)
  // "העבר למתווך בקהילה" and "שיתוף בוואטסאפ" (24.11.2026)
  const [referId, setReferId] = useState<string | null>(null)
  const [sending, setSending] = useState<{ prop: SendProp; clientId: string } | null>(null)
  // prompt 31: "הפניות" is a tab of its own beside the types. The clients' screen opens on the clients, and the
  // referrals between brokers show only to whoever presses it, with a small count when there are any
  const [refsOn, setRefsOn] = useState(false)
  const refs = useReferrals()
  const refsWaiting = refs.filter((r) => r.dir === 'in' && r.status === 'pending').length

  // a community member has only the four basic types; the office's types are shown locked
  const mine = useMemo(() => all.filter((x) => isOffice || !typeOf(x.type).office), [all, isOffice])
  const counts = useMemo(() => Object.fromEntries(TYPES.map((t) => [t.id, mine.filter((x) => x.type === t.id).length])) as Record<ClientType, number>, [mine])
  const shown = useMemo(() => {
    // by name, phone, city and neighbourhood, as the broker types, together with the types picked (26.11.2026)
    const rows = mine.filter((x) => (picked.length === 0 || picked.includes(x.type)) && found(q, [x.name, ...x.cities, ...(x.neighborhoods ?? [])], x.phone))
    const by: Record<Sort, (a: Client, b: Client) => number> = {
      recent: (a, b) => a.lastDays - b.lastDays || (b.touched ?? 0) - (a.touched ?? 0),
      name: (a, b) => a.name.localeCompare(b.name, 'he'),
      follow: (a, b) => (a.followUpDays ?? 9999) - (b.followUpDays ?? 9999),
      rating: (a, b) => b.rating - a.rating,
    }
    return [...rows].sort(by[isOffice ? sort : sort === 'name' ? 'name' : 'recent'])
  }, [mine, picked, q, sort, isOffice])

  const toggle = (id: ClientType) => {
    // a type pressed while "הפניות" is open goes back to the clients, with that type on
    if (refsOn) {
      setRefsOn(false)
      setPicked([id])
      return
    }
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  }
  // ?client= : the owner's row on a property's card opens the owner here (prompt 35)
  const [params, setParams] = useSearchParams()
  const asked = params.get('client')
  useEffect(() => {
    if (!asked) return
    setOpenId(asked)
    setParams({}, { replace: true })
  }, [asked, setParams])
  const open = all.find((x) => x.id === openId) ?? null
  // the property the client came with. On another device only the property itself says whose it is (prompt 77)
  const openHome = open ? (open.crmId ?? crm.find((x) => x.kind === 'property' && x.ownerId === open.id)?.id) : undefined
  const matching = all.find((x) => x.id === matchId) ?? null
  // stable closers: the shared Modal refocuses when its onClose changes, and these windows have text fields
  const closeOpen = useCallback(() => setOpenId(null), [])
  const closeMatch = useCallback(() => setMatchId(null), [])
  const closeAdd = useCallback(() => setAdding(false), [])
  const closePull = useCallback(() => setPulling(false), [])
  const closeRefer = useCallback(() => setReferId(null), [])
  const closeSend = useCallback(() => setSending(null), [])
  // prompt 54: deleting a client, after a yes; "ביטול" in the message puts them back in their place. A search of the
  // same client on the shared board (the demo's buyers) goes and comes back together with them
  const [deleting, setDeleting] = useState<Client | null>(null)
  const [askDelete, setAskDelete] = useState(false)
  const keepClient = useCallback(() => setAskDelete(false), [])
  const removeClient = () => {
    if (!deleting) return
    const at = crm.findIndex((x) => x.id === deleting.crmId && x.kind === 'client')
    const twin = crm[at]
    setAskDelete(false)
    setOpenId(null)
    const back = clientActions.remove(deleting.id)
    if (twin) removeCrm(twin.id)
    toast('נמחק', {
      label: 'ביטול',
      run: () => {
        back()
        if (twin) restoreCrm(twin, at)
      },
    })
  }
  const referring = all.find((x) => x.id === referId) ?? null

  const basic = TYPES.filter((t) => !t.office)
  const office = TYPES.filter((t) => t.office)

  return (
    <section className="ct" aria-label="לקוחות">
      <div className="ct-bar">
        <button className="btn btn-gold" data-act="new-client" onClick={() => setAdding(true)}>
          <Plus />
          לקוח חדש
        </button>
        <label className="ct-search">
          <Search aria-hidden />
          <input type="search" value={q} onChange={(e) => {
              setQ(e.target.value)
              setRefsOn(false)
            }} placeholder="חיפוש: שם, טלפון, עיר או שכונה" aria-label="חיפוש לפי שם, טלפון, עיר או שכונה" enterKeyHint="search" autoComplete="off" data-f="client-search" />
        </label>
        <label className="ct-sort">
          <span>מיון</span>
          <select value={isOffice ? sort : sort === 'name' ? 'name' : 'recent'} onChange={(e) => setSort(e.target.value as Sort)} aria-label="מיון">
            <option value="recent">פעילים לאחרונה</option>
            <option value="name">לפי שם</option>
            {isOffice && <option value="follow">פולואפ קרוב</option>}
            {isOffice && <option value="rating">דירוג גבוה</option>}
          </select>
        </label>
        {YAD2_DEMO && (
          <button className="btn btn-ghost ct-pull" data-act="yad2" onClick={() => setPulling(true)}>
            <Download />
            משוך נכסים מיד 2
          </button>
        )}
      </div>

      <div className="ct-types" role="group" aria-label="סינון לפי סוג, אפשר לבחור כמה">
        <span className="ct-types-label">סוג</span>
        {basic.map((t) => (
          <button key={t.id} className={`ct-chip${!refsOn && picked.includes(t.id) ? ' is-on' : ''}`} aria-pressed={!refsOn && picked.includes(t.id)} data-type={t.id} onClick={() => toggle(t.id)}>
            {!refsOn && picked.includes(t.id) && <Check />}
            {t.many}
            <b className="num">{counts[t.id]}</b>
          </button>
        ))}
        <button type="button" className={`ct-chip ct-refs${refsOn ? ' is-on' : ''}`} aria-pressed={refsOn} onClick={() => setRefsOn(!refsOn)} data-act="refs-tab" data-refs={refs.length}>
          <Handshake aria-hidden />
          הפניות
          {refs.length > 0 && (
            <b className={`num${refsWaiting > 0 ? ' is-new' : ''}`} aria-label={refsWaiting > 0 ? `${refs.length} הפניות, ${refsWaiting} חדשות` : `${refs.length} הפניות`} data-refs-n>
              {refs.length}
            </b>
          )}
        </button>
        {isOffice ? (
          office.map((t) => (
            <button key={t.id} className={`ct-chip${!refsOn && picked.includes(t.id) ? ' is-on' : ''}`} aria-pressed={!refsOn && picked.includes(t.id)} data-type={t.id} onClick={() => toggle(t.id)}>
              {!refsOn && picked.includes(t.id) && <Check />}
              {t.many}
              <b className="num">{counts[t.id]}</b>
            </button>
          ))
        ) : CRM_OFFICE_TEASERS ? (
          <span className="ct-locked-types">
            {office.map((t) => (
              <span key={t.id} className="ct-chip is-locked" data-type={t.id} aria-disabled="true">
                <Lock />
                {t.many}
              </span>
            ))}
          </span>
        ) : null}
        {!refsOn && picked.length > 0 && (
          <button className="ct-clear" onClick={() => setPicked([])}>
            ניקוי הסינון
          </button>
        )}
      </div>

      {CRM_OFFICE_TEASERS && !isOffice && !refsOn && (
        <Link to={OFFICE_PAGE} className="ct-office" data-act="office-only">
          <Lock />
          <span>
            <b>{OFFICE_ONLY}:</b> דירוג, פולואפ עם תאריך, תאריך יצירה, והסוגים ניהול נכסים, מסחרי, מגרש ואנשי מקצוע.
          </span>
          <em>
            {FIT_LABEL} <ArrowLeft />
          </em>
        </Link>
      )}

      <ReferralInbox open={refsOn} />

      {!refsOn && (
      <>
      <div className="ct-wrap">
        <table className={`ct-table${isOffice ? ' is-office' : ''}`}>
          <thead>
            <tr>
              <th>שם הלקוח</th>
              <th>סוג</th>
              <th>טלפון</th>
              <th className="ct-hide-phone">עדכון אחרון</th>
              {isOffice && <th className="ct-hide-phone">דירוג</th>}
              {isOffice && <th className="ct-hide-phone">פולואפ</th>}
              {isOffice && <th className="ct-hide-phone">נוצר</th>}
              <th>
                <span className="sr-only">התאמות</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((cl) => {
              const label = matchLabel(cl.type)
              return (
                <tr key={cl.id} data-id={cl.id} data-type={cl.type} onClick={() => setOpenId(cl.id)}>
                  <td className="ct-name">
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        setOpenId(cl.id)
                      }}
                      aria-label={`פרטי הלקוח ${cl.name}`}
                    >
                      <i aria-hidden>
                        <UserRound />
                      </i>
                      <span>
                        <b>{cl.name}</b>
                        {cl.about && <small>{cl.about}</small>}
                      </span>
                    </button>
                  </td>
                  {/* on a phone only: what a buyer or a renter looks for, in short lines (25.11.2026) */}
                  {sideOf(cl.type) === 'wants' && (
                    <td className="ct-facts-cell">
                      <Facts cl={cl} />
                    </td>
                  )}
                  <td className="ct-type-cell">
                    <span className={`ct-type is-${cl.type}`}>{typeOf(cl.type).one}</span>
                  </td>
                  <td className="ct-phone">
                    {cl.phone ? (
                      <a href={`tel:${cl.phone.replace(/-/g, '')}`} onClick={(e) => e.stopPropagation()}>
                        <Phone aria-hidden />
                        <bdi dir="ltr" className="num">
                          {cl.phone}
                        </bdi>
                      </a>
                    ) : (
                      <span className="ct-none">לא הוזן טלפון</span>
                    )}
                  </td>
                  <td className="ct-hide-phone ct-last">{lastText(cl.lastDays)}</td>
                  {isOffice && (
                    <td className="ct-hide-phone">
                      <Stars value={cl.rating} />
                    </td>
                  )}
                  {isOffice && <td className="ct-hide-phone num ct-date">{cl.followUpDays === null ? <span className="ct-none">אין</span> : dateText(cl.followUpDays)}</td>}
                  {isOffice && <td className="ct-hide-phone num ct-date">{dateText(-cl.createdDays)}</td>}
                  <td className="ct-act">
                    {label ? (
                      <button
                        className="btn btn-sm ct-match"
                        data-act="match"
                        onClick={(e) => {
                          e.stopPropagation()
                          setMatchId(cl.id)
                        }}
                      >
                        <Sparkles />
                        {label}
                      </button>
                    ) : (
                      <button
                        className="btn btn-sm btn-ghost"
                        onClick={(e) => {
                          e.stopPropagation()
                          setOpenId(cl.id)
                        }}
                      >
                        פרטים
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {shown.length === 0 && !waiting && (
          <div className="ct-empty" role="status" data-empty="clients">
            <span className="ct-empty-ico" aria-hidden>
              <Search />
            </span>
            <b>לא נמצאו לקוחות</b>
            <p>{hasQuery(q) ? `אין לקוח שמתאים ל"${q.trim()}"${picked.length ? ' בסוגים שנבחרו' : ''}. אפשר לנסות שם, טלפון, עיר או שכונה.` : 'אין לקוחות בסוגים שנבחרו.'}</p>
            <span className="ct-empty-acts">
              {hasQuery(q) && (
                <button type="button" className="btn btn-ghost" onClick={() => setQ('')} data-act="clear-search">
                  <X />
                  ניקוי חיפוש
                </button>
              )}
              {picked.length > 0 && (
                <button type="button" className="btn btn-ghost" onClick={() => setPicked([])} data-act="clear-types">
                  ניקוי הסינון
                </button>
              )}
            </span>
          </div>
        )}
      </div>
      <p className="ct-demo">
        <b className="num">{shown.length}</b> לקוחות מוצגים.
      </p>
      </>
      )}

      {/* it stands before the card, so that closing the two together gives the page its scrolling back */}
      <ConfirmDelete name={deleting?.name ?? ''} open={askDelete} onNo={keepClient} onYes={removeClient} />
      <Details
        client={open}
        onDelete={(cl) => {
          setDeleting(cl)
          setAskDelete(true)
        }}
        onClose={closeOpen}
        isOffice={isOffice}
        onMatch={(id) => {
          setOpenId(null)
          setMatchId(id)
        }}
        onRefer={(id) => {
          setOpenId(null)
          setReferId(id)
        }}
        property={openHome ? crm.find((x) => x.id === openHome && x.kind === 'property') : undefined}
        published={openHome ? publishedIds[openHome] : undefined}
        onPublish={
          openHome && crm.some((x) => x.id === openHome)
            ? () => {
                const item = crm.find((x) => x.id === openHome)!
                setOpenId(null)
                onPublish(item)
              }
            : undefined
        }
      />
      <Matches
        client={matching}
        onClose={closeMatch}
        onAsk={() => toast('הפנייה נשלחה למתווך')}
        onSend={(m, clientId) => {
          setMatchId(null)
          setSending({ prop: fromMatch(m), clientId })
        }}
      />
      <ReferClient client={referring} onClose={closeRefer} />
      <SendToBuyer prop={sending?.prop ?? null} preset={sending?.clientId} onClose={closeSend} />
      <NewClient
        open={adding}
        onClose={closeAdd}
        isOffice={isOffice}
        onAdd={(p, home) => {
          // prompt 35: a seller or a landlord with their property: saved together, each knows the other, and the
          // property waits for "פרסום בקהילה". The client's card opens, with the property on it
          const id = clientActions.add(home ? { ...p, crmId: home.id } : p)
          if (home) addCrm({ ...home, ownerId: id, hold: true })
          setAdding(false)
          if (home) setOpenId(id)
          toast(home ? 'הלקוח והנכס נשמרו' : `${p.name} נוסף לרשימת הלקוחות`)
        }}
      />
      <Yad2
        open={pulling && YAD2_DEMO}
        onClose={closePull}
        onTake={(ids) => {
          // never for a signed-in account: its properties are real, kept on the server and given a public page
          if (!YAD2_DEMO) return setPulling(false)
          yad2Demo
            .filter((y) => ids.includes(y.id))
            .forEach((y, i) =>
              addCrm({
                id: `c-${y.id}-${Date.now()}-${i}`,
                kind: 'property',
                title: y.title,
                area: y.area,
                city: y.city,
                rooms: y.rooms,
                sqm: y.sqm,
                price: y.price,
                status: 'new',
                client: 'בעל הנכס',
                note: 'נמשך מיד 2 בסימולציה של הדמו.',
                updated: 'נוסף עכשיו',
                image: y.image,
              }),
            )
          setPulling(false)
          toast(ids.length === 1 ? 'נכס אחד נכנס ל-CRM ופורסם בקהילה, באזור שלו' : `${ids.length} נכסים נכנסו ל-CRM ופורסמו בקהילה, כל אחד באזור שלו`)
        }}
      />
    </section>
  )
}

function Stars({ value, onPick }: { value: number; onPick?: (n: number) => void }) {
  return (
    <span className={`ct-stars${onPick ? ' is-edit' : ''}`} role={onPick ? 'group' : 'img'} aria-label={`דירוג ${value} מתוך 5`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onPick ? (
          <button key={n} type="button" className={n <= value ? 'is-on' : ''} onClick={() => onPick(n)} aria-label={`דירוג ${n}`} aria-pressed={n === value}>
            <Star />
          </button>
        ) : (
          <Star key={n} className={n <= value ? 'is-on' : ''} aria-hidden />
        ),
      )}
    </span>
  )
}

/**
 * prompt 31: "העבר למתווך בקהילה" is for a client who looks in a city that is not one of "הערים שלי" (the cities the
 * broker gave at sign-up). One such city among several is enough. A broker with no cities saved works nowhere in
 * particular, so any city counts as another one; a client with no city at all has nothing to refer by.
 */
export const outsideMine = (cities: string[], mine: string[]) => cities.some((c) => !mine.includes(c))

/**
 * Prompt 65 (17.12.2026): the cities the broker works in. "הערים שלי" when they were saved; otherwise the cities named
 * in the broker's own profile ("תל אביב ורמת גן"), so a client in my own city is never offered for a referral. Only
 * when neither says anything is every city another one.
 */
export const workCities = (saved: string[]) => {
  if (saved.length) return saved
  const area = brokerById(CURRENT_BROKER_ID).area ?? ''
  return knownCities.filter((c) => area.includes(c))
}

/** the tabs of the client's card (27.11.2026) */
type DetTab = 'details' | 'search' | 'fits' | 'notes'

/** The details window: what the client looks for, the note and, for a buyer or a renter, urban renewal. Every change is saved at once. */
function Details({
  client,
  onClose,
  onDelete,
  isOffice,
  onMatch,
  onRefer,
  onPublish,
  published,
  property,
}: {
  client: Client | null
  onClose: () => void
  onDelete: (cl: Client) => void
  isOffice: boolean
  onMatch: (id: string) => void
  onRefer: (id: string) => void
  onPublish?: () => void
  published?: string
  /** the property this seller or landlord was opened with */
  property?: CrmItem
}) {
  const { toast, myCities: saved } = useStore()
  const myCities = workCities(saved)
  // keep the last client mounted while the window animates out
  const [last, setLast] = useState<Client | null>(client)
  // an action that needs a phone, waiting for one to be written (23.11.2026: the phone is not a must any more)
  const [ask, setAsk] = useState<null | 'send' | 'call' | 'add'>(null)
  // the card in tabs (27.11.2026): it opens on "פרטים" every time, for every client
  const [tab, setTab] = useState<DetTab>('details')
  const [seen, setSeen] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  if (client && client !== last) setLast(client)
  const openId = client?.id ?? null
  if (openId !== seen) {
    setSeen(openId)
    if (openId) setTab('details')
  }
  const cl = client ?? last
  if (!cl) return null
  const set = (p: Partial<Client>) => clientActions.patch(cl.id, p)
  const side = sideOf(cl.type)
  const fits = side ? matchesFor(cl) : []
  const tabs: { id: DetTab; label: string; icon: typeof Phone; n?: number }[] = [
    { id: 'details', label: 'פרטים', icon: UserRound },
    { id: 'search', label: side === 'wants' ? 'מה מחפש' : side === 'has' ? 'על הנכס' : 'תיאור', icon: side === 'wants' ? Search : Building2 },
    ...(side ? [{ id: 'fits' as const, label: matchLabel(cl.type) ?? 'התאמות', icon: Sparkles, n: fits.length }] : []),
    { id: 'notes', label: 'הערות', icon: StickyNote },
  ]
  /** the arrows move between the tabs, as in any row of tabs (right is the next one's opposite in Hebrew) */
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : e.key === 'Home' ? -99 : e.key === 'End' ? 99 : 0
    if (!step) return
    e.preventDefault()
    const at = tabs.findIndex((t) => t.id === tab)
    const next = tabs[Math.abs(step) === 99 ? (step < 0 ? 0 : tabs.length - 1) : (at + step + tabs.length) % tabs.length]
    setTab(next.id)
    window.requestAnimationFrame(() => document.getElementById(`ct-tab-${next.id}`)?.focus())
  }
  const rent = cl.type === 'renter' || cl.type === 'landlord'
  const sumWord = side === 'wants' ? (rent ? 'שכירות לחודש, עד' : 'תקציב, עד') : rent ? 'שכירות לחודש' : 'מחיר'
  const digits = (p: string) => p.replace(/\D/g, '').replace(/^0/, '972')
  const readyText = () => `שלום, כאן ${brokerById(CURRENT_BROKER_ID).name}. רציתי לעדכן אותך במה שחדש אצלי, מתי נוח לך לדבר?`
  const run = (which: 'send' | 'call' | 'add', phone: string) => {
    // "הוסף טלפון" only keeps the number on the card
    if (which === 'add') return
    // prompt 28: the broker's own WhatsApp opens on this client's number with a message ready, and the broker presses
    // send there. Nothing is sent from here and no server is involved. The message carries the broker's name only:
    // no other client's name or phone
    if (which === 'send') window.open(`https://wa.me/${digits(phone)}?text=${encodeURIComponent(readyText())}`, '_blank', 'noopener')
    else window.location.href = `tel:${phone.replace(/-/g, '')}`
  }
  /** with a phone it happens at once; without one, the window asks for it and then it happens */
  const need = (which: 'send' | 'call') => (cl.phone ? run(which, cl.phone) : setAsk(which))
  return (
    <Modal open={!!client} onClose={onClose} title={cl.name} subtitle={cl.about || typeOf(cl.type).one}>
      <div className="modal-body ct-det has-tabs" data-id={cl.id} data-tab-on={tab}>
        {/* the head stays put above the tabs: who it is, when it was last touched, and "עריכה" for everything */}
        <div className="ct-head">
          <span className={`ct-type is-${cl.type}`}>{typeOf(cl.type).one}</span>
          <span className="ct-det-last">עדכון אחרון: {lastText(cl.lastDays)}</span>
          <button type="button" className="ct-edit" onClick={() => setEditing(true)} data-act="edit-client">
            <Pencil aria-hidden /> עריכה
          </button>
          <button type="button" className="cr-bin" onClick={() => onDelete(cl)} aria-label={`מחיקת ${cl.name}`} title="מחיקה" data-act="delete-client">
            <Trash2 aria-hidden />
          </button>
        </div>
        <div className="ct-tabs" role="tablist" aria-label="כרטיס הלקוח" data-tabs>
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" id={`ct-tab-${t.id}`} aria-selected={tab === t.id} aria-controls="ct-panel" tabIndex={tab === t.id ? 0 : -1} className="ct-tab" onClick={() => setTab(t.id)} onKeyDown={onTabKey} data-tab={t.id}>
              <t.icon aria-hidden />
              {t.label}
              {t.n != null && t.n > 0 && <b className="ct-tab-n num">{t.n}</b>}
            </button>
          ))}
        </div>
        <div className="ct-panel" role="tabpanel" id="ct-panel" aria-labelledby={`ct-tab-${tab}`} key={tab} data-panel={tab}>
        {tab === 'details' && (
        <>
        <div className="ct-det-top">
          {cl.phone ? (
            <a href={`tel:${cl.phone.replace(/-/g, '')}`} className="ct-det-phone">
              <Phone aria-hidden />
              <bdi dir="ltr" className="num">
                {cl.phone}
              </bdi>
            </a>
          ) : (
            <button type="button" className="ct-det-add" onClick={() => need('call')} data-act="add-phone">
              <Phone aria-hidden />
              הוספת טלפון
            </button>
          )}
        </div>
        {/* a client with no phone (26.11.2026): the line is grey and cannot be pressed, it says "חסר טלפון", and a small
            "הוסף טלפון" beside it asks for the number and keeps it on this card */}
        {cl.phone ? (
          <button type="button" className="ct-send is-wa" onClick={() => need('send')} data-act="send-client">
            <WhatsAppIcon />
            שליחה בוואטסאפ
            <small>נפתח הוואטסאפ שלך עם הודעה מוכנה, ואת השליחה לוחצים שם</small>
          </button>
        ) : (
          <div className="ct-send is-off" aria-disabled="true" data-act="send-client" data-no-phone>
            <WhatsAppIcon />
            <span className="ct-send-word">שליחה בוואטסאפ</span>
            <em className="cp-tag" data-tag="no-phone">
              חסר טלפון
            </em>
            <button type="button" className="cp-add-phone" onClick={() => setAsk('add')} data-act="send-add-phone">
              הוסף טלפון
            </button>
          </div>
        )}
        {/* prompt 61: the zone's window, with the kind of client and the city as its note (never the name) */}
        <LogButton where="client" note={[typeOf(cl.type).one, cl.cities[0]].filter(Boolean).join(', ')} />
        {property && <PropertyOfClient item={property} published={!!published} onOpen={onClose} />}
        {sideOf(cl.type) === 'wants' && outsideMine(cl.cities, myCities) && (
          <button type="button" className="ct-send ct-refer" onClick={() => onRefer(cl.id)} data-act="refer-client">
            <Forward aria-hidden />
            העבר למתווך בקהילה
            <small>יש לך לקוח בעיר שאתם לא עובדים בה? על עמלת הפניה של 25% או 50%</small>
          </button>
        )}
        </>
        )}

        {tab === 'search' && (
        <>
        {property && side === 'has' ? (
          <PropertyOfClient item={property} published={!!published} onOpen={onClose} />
        ) : cl.roomsMin != null ? (
          <SearchSummary cl={cl} />
        ) : (
          // a client with no full search (a seller, a landlord, an older buyer): the short lines of the card
          <dl className="ct-about" data-about>
            <div>
              <dt>{side === 'wants' ? 'מה מחפש' : 'תיאור'}</dt>
              <dd>{cl.about || 'לא צוין'}</dd>
            </div>
            <div>
              <dt>ערים</dt>
              <dd>{cl.cities.length ? cl.cities.join(', ') : 'לא צוין'}</dd>
            </div>
            {cl.rooms > 0 && (
              <div>
                <dt>חדרים</dt>
                <dd className="num">{cl.rooms}</dd>
              </div>
            )}
            {cl.sum > 0 && (
              <div>
                <dt>{sumWord}</dt>
                <dd className="num">{rent ? `${cl.sum.toLocaleString('he-IL')} ₪` : formatPriceShort(cl.sum)}</dd>
              </div>
            )}
          </dl>
        )}

        {/* "התחדשות עירונית" for a buyer or a renter (25.11.2026): the same mark as on the property form. The stage and
            the quick marks left this window the same day; what was saved in them stays in the client's data. */}
        {sideOf(cl.type) === 'wants' && (
          <button type="button" role="switch" aria-checked={!!cl.renewal} className="ga-renew" onClick={() => set({ renewal: !cl.renewal })} data-f="client-renewal">
            <span className="ga-renew-box" aria-hidden>
              {cl.renewal && <Check />}
            </span>
            <span className="ga-renew-text">
              <b>מחפש נכס בהתחדשות עירונית</b>
              <small>תמ"א 38 או פינוי בינוי. יופיע כתגית בכרטיס הלקוח.</small>
            </span>
          </button>
        )}
        </>
        )}

        {tab === 'fits' && (
        <>
        {fits.length === 0 ? (
          <p className="ct-fit-empty" data-fit-empty>
            {side === 'wants' ? noFitText(rent ? 'rent' : 'sale') : 'אין כרגע התאמות בקהילה ללקוח הזה.'}
          </p>
        ) : (
          <ul className="ct-fit" data-fit-list>
            {fits.map((m) => (
              <li key={m.id} data-fit-row={m.id}>
                <strong>{m.title}</strong>
                <span>
                  {m.city} · <span className="num">{m.rooms}</span> חדרים · {side === 'wants' ? '' : 'עד '}
                  <b className="num">{money({ sum: m.sum }, m.rent)}</b>
                </span>
                <small>
                  {m.line} · {brokerById(m.brokerId).name}
                </small>
              </li>
            ))}
          </ul>
        )}
        {fits.length > 0 && (
          <button type="button" className="btn btn-gold ct-all" onClick={() => onMatch(cl.id)} data-act="match-all">
            <Sparkles aria-hidden />
            פתיחת ההתאמות
          </button>
        )}
        </>
        )}

        {tab === 'notes' && (
        <>
        <NoteField key={cl.id} cl={cl} />
        <p className="ct-note-hint">
          <Lock aria-hidden /> ההערה נשמרת רק אצלך, ונשמרת בזמן הכתיבה.
        </p>
        </>
        )}

        {tab === 'details' &&
          (isOffice ? (
          <div className="ct-office-fields">
            <div className="ct-field">
              <span className="ct-label">דירוג</span>
              <Stars value={cl.rating} onPick={(n) => set({ rating: n })} />
            </div>
            <label className="ct-field">
              <span className="ct-label">
                <CalendarClock /> פולואפ
              </span>
              <input
                className="input num"
                type="date"
                value={cl.followUpDays === null ? '' : dateValue(cl.followUpDays)}
                onChange={(e) => set({ followUpDays: e.target.value ? daysFrom(e.target.value) : null })}
              />
            </label>
            <div className="ct-field">
              <span className="ct-label">תאריך יצירה</span>
              <span className="ct-created num">{dateText(-cl.createdDays)}</span>
            </div>
          </div>
        ) : (
          <Link to={OFFICE_PAGE} className="ct-office is-inline" data-act="office-only">
            <Lock />
            <span>
              <b>{OFFICE_ONLY}:</b> דירוג, פולואפ עם תאריך ותאריך יצירה.
            </span>
            <em>
              {FIT_LABEL} <ArrowLeft />
            </em>
          </Link>
          ))}
        </div>
      </div>
      <div className="modal-foot ct-det-foot">
        {/* the matches open from their tab since 27.11.2026: no second button here */}
        {onPublish &&
          (published ? (
            <span className="tag tag-green">
              <Check /> {property ? 'הנכס פורסם בקהילה' : 'הבקשה פורסמה בקהילה'}
            </span>
          ) : (
            <button className="btn btn-ghost" data-act="publish" onClick={onPublish}>
              <Share2 />
              {property ? 'פרסום בקהילה' : 'פרסום הבקשה בקהילה'}
            </button>
          ))}
        <button className="btn btn-quiet" onClick={onClose}>
          סגירה
        </button>
      </div>
      <AskPhone open={!!ask} client={cl} what={ask === 'call' ? 'להתקשר ללקוח' : 'לשלוח ללקוח'} onClose={() => setAsk(null)} onReady={(p) => run(ask ?? 'send', p)} />
      {/* "עריכה": the new client form, filled with this client; saving changes the card under it */}
      <NewClient
        open={editing}
        edit={cl}
        linked={!!property}
        isOffice={isOffice}
        onClose={() => setEditing(false)}
        onAdd={(p) => {
          set(p)
          setEditing(false)
          toast('הפרטים נשמרו')
        }}
      />
    </Modal>
  )
}

/** A buyer's or a renter's search in short lines with small icons, for the card on a phone. Two neighbourhoods at most,
 * then "+N עוד": the whole list is in the details window. Nothing here is cut: every line wraps. */
function Facts({ cl }: { cl: Client }) {
  const rent = cl.type === 'renter'
  const sum = (n: number) => (rent ? `${n.toLocaleString('he-IL')} ₪` : formatPriceShort(n))
  const hoods = cl.neighborhoods ?? []
  const lo = cl.roomsMin ?? null
  const hi = cl.roomsMax ?? null
  const rooms = lo != null && hi != null ? (lo === hi ? `${lo} חדרים` : `${lo} עד ${hi} חדרים`) : cl.rooms > 0 ? `${cl.rooms} חדרים` : ''
  const kind = cl.kinds?.length ? cl.kinds.join(', ') : cl.group ? `כל סוגי ה${groupLabel(cl.group)}` : ''
  const budget = cl.sum > 0 ? `${cl.budgetMin ? `${sum(cl.budgetMin)} עד ` : 'עד '}${sum(cl.sum)}${rent ? ' לחודש' : ''}` : ''
  return (
    <ul className="ct-facts" data-facts>
      {cl.cities.length > 0 && (
        <li data-fact="where">
          <MapPin aria-hidden />
          <span>
            <b>{cl.cities.join(', ')}</b>
            {hoods.length > 0 && <> · {hoods.slice(0, 2).join(', ')}</>}
            {hoods.length > 2 && (
              <em className="ct-facts-more" data-more={hoods.length - 2}>
                +<span className="num">{hoods.length - 2}</span> עוד
              </em>
            )}
          </span>
        </li>
      )}
      {(rooms || kind) && (
        <li data-fact="what">
          {rooms ? <BedDouble aria-hidden /> : <Building2 aria-hidden />}
          <span>
            {rooms && <span className="num">{rooms}</span>}
            {rooms && kind && ' · '}
            {kind}
          </span>
        </li>
      )}
      {budget && (
        <li data-fact="budget">
          <Wallet aria-hidden />
          <span className="num">{budget}</span>
        </li>
      )}
      {cl.renewal && (
        <li data-fact="renewal">
          <span className="kan-renew">התחדשות עירונית</span>
        </li>
      )}
    </ul>
  )
}

/** Matches from the community for one client. Demo data. */
function Matches({ client, onClose, onAsk, onSend }: { client: Client | null; onClose: () => void; onAsk: () => void; onSend: (m: Match, clientId: string) => void }) {
  const [last, setLast] = useState<Client | null>(client)
  if (client && client !== last) setLast(client)
  const cl = client ?? last
  if (!cl) return null
  const list = matchesFor(cl)
  const Badge = nameSlots.Badge
  const wants = sideOf(cl.type) === 'wants'
  return (
    <Modal open={!!client} onClose={onClose} title={`${matchLabel(cl.type) ?? 'התאמות'} ל${cl.name}`} subtitle={wants ? 'נכסים שמתווכים פרסמו בקהילה, לפי עיר, חדרים ותקציב.' : 'בקשות שמתווכים פרסמו בקהילה, לפי עיר, חדרים ותקציב.'}>
      <div className="modal-body ct-matches" data-id={cl.id}>
        {list.length === 0 && <p className="ct-empty">{wants ? noFitText(cl.type === 'renter' ? 'rent' : 'sale') : 'אין כרגע התאמות בקהילה ללקוח הזה.'}</p>}
        {list.map((m) => {
          const b = brokerById(m.brokerId)
          return (
            <article key={m.id} className="ct-m">
              <div className="ct-m-main">
                <strong>{m.title}</strong>
                <span>
                  {m.city} · <span className="num">{m.rooms}</span> חדרים · {wants ? '' : 'עד '}
                  <b className="num">{money({ sum: m.sum }, m.rent)}</b>
                </span>
                <small>{m.line}</small>
              </div>
              <div className="ct-m-by">
                <Avatar src={b.avatar} name={b.name} size={34} />
                <span>
                  <b>
                    {b.name} {Badge && <Badge brokerId={b.id} />}
                  </b>
                  <small>{b.area}</small>
                </span>
                <button className="btn btn-sm btn-ghost" onClick={onAsk}>
                  פנייה למתווך
                </button>
              </div>
              {/* prompt 79: only the broker's own property is shared in WhatsApp, never another broker's */}
              {wants && m.brokerId === CURRENT_BROKER_ID && (
                <button type="button" className="sh-card-btn ct-m-send" onClick={() => onSend(m, cl.id)} data-act="send-to-buyer">
                  <WhatsAppIcon />
                  שיתוף בוואטסאפ
                </button>
              )}
            </article>
          )
        })}
        <p className="ct-demo">התאמות מהקהילה. פרטי הלקוח שלך לא נחשפים למתווך השני.</p>
      </div>
    </Modal>
  )
}

/** What a buyer or a renter is looking for, as it was entered in the new client form. */
function SearchSummary({ cl }: { cl: Client }) {
  const rent = cl.type === 'renter'
  const money = (n: number) => (rent ? `${n.toLocaleString('he-IL')} ₪` : formatPriceShort(n))
  const where = [...cl.cities, ...(cl.neighborhoods ?? [])]
  const rows: [string, string][] = [
    ['עסקה', rent ? 'השכרה' : 'קנייה'],
    [rent ? 'שכירות לחודש' : 'תקציב', `${money(cl.budgetMin ?? 0)} עד ${money(cl.sum)}`],
    ['איפה', where.length ? where.join(', ') : 'לא צוין'],
    ['סוג נכס', cl.kinds?.length ? cl.kinds.join(', ') : cl.group ? `כל סוגי ה${groupLabel(cl.group)}` : 'לא צוין'],
    ['חדרים', cl.roomsMin === cl.roomsMax ? `${cl.roomsMin}` : `${cl.roomsMin} עד ${cl.roomsMax}`],
    ['חייב שיהיה', cl.must?.length ? cl.must.join(', ') : 'לא צוין'],
  ]
  return (
    <div className="ct-search" data-summary>
      <span className="ct-label">
        <Search /> מה הוא מחפש
      </span>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {cl.wants && <p className="ct-search-words">{cl.wants}</p>}
    </div>
  )
}

/**
 * Prompt 91: "משוך נכסים מיד 2" is a simulation that makes invented properties. A signed-in account keeps its CRM on
 * the server, where every property gets a public page (/p/:id), so the simulation is only for a visitor and for a
 * presentation on a device where nobody is signed in. The session is read from the device before the first screen
 * is drawn (not after a call to the server), so the button never shows for a moment and then goes.
 */
const YAD2_DEMO = !session

/** The pull from Yad2 is a simulation: a few demo properties appear, and the broker marks which ones to take in. */
function Yad2({ open, onClose, onTake }: { open: boolean; onClose: () => void; onTake: (ids: string[]) => void }) {
  const [ids, setIds] = useState<string[]>([])
  const flip = (id: string) => setIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  return (
    <Modal open={open} onClose={onClose} title="משיכת נכסים מיד 2" subtitle="מסמנים אילו נכסים להכניס ל-CRM.">
      <div className="modal-body ct-y2">
        <p className="ct-y2-note" data-note="yad2">
          דמו - החיבור האמיתי ייבדק בהמשך
        </p>
        <ul>
          {yad2Demo.map((y) => {
            const on = ids.includes(y.id)
            return (
              <li key={y.id}>
                <button type="button" role="checkbox" aria-checked={on} className={`ct-y2-item${on ? ' is-on' : ''}`} data-id={y.id} onClick={() => flip(y.id)}>
                  <i className="ct-y2-check" aria-hidden>
                    {on && <Check />}
                  </i>
                  <img src={asset(y.image)} alt="" loading="lazy" />
                  <span>
                    <strong>{y.title}</strong>
                    <small>
                      {addressLine({ area: y.area, city: y.city })} · <span className="num">{y.rooms}</span> חדרים · <span className="num">{y.sqm}</span> מ"ר
                    </small>
                    <b className="num">{formatPriceShort(y.price)}</b>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
      <div className="modal-foot">
        <button
          className="btn btn-gold"
          disabled={ids.length === 0}
          data-act="take"
          onClick={() => {
            onTake(ids)
            setIds([])
          }}
        >
          <Download />
          {ids.length === 0 ? 'סמנו נכסים להכנסה' : ids.length === 1 ? 'הכנסת נכס אחד ל-CRM' : `הכנסת ${ids.length} נכסים ל-CRM`}
        </button>
        <button className="btn btn-quiet" onClick={onClose}>
          ביטול
        </button>
      </div>
    </Modal>
  )
}
