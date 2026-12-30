import { searchDeal } from '../config/deal'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, ClipboardPaste, Home, ImagePlus, Info, MessageSquareText, RotateCcw, Save, Search, Send, ShieldCheck, Sparkles, UserRound } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../config'
import { brokerById, formatPriceShort, propPriceShort } from '../data/demo'
import type { CommunityItem, CrmItem } from '../data/demo'
import { useStore } from '../store'
import { Modal } from '../components/ui'
import { greenUi } from './ui'
import type { GreenAsk } from './ui'
import { parseWhatsapp, placeFromText, sampleMessage, sampleRequest, titleOf } from './whatsapp'
import { clearMatch, loadPlaces, streetVerdict } from '../config/places'
import type { Parsed } from './whatsapp'
import Yad2Fill, { Yad2Open } from '../crm/Yad2Fill'
import { PARTS, has, numOf } from '../crm/yad2Pull'
import type { Brought, Form } from '../crm/yad2Pull'
import { DESC_MAX } from '../config/propDesc'
import { clientActions, clientById } from '../crm/clients'
import { Confirm } from '../crm/Confirm'
import { autoTitle, editMiss, editPatch, itemToDraft, ownerNameOf, photosOf, postFollows } from '../crm/editProperty'
import { clientKey } from '../community/PublishPickers'
import PhotoPicker from './PhotoPicker'
import { useDropPhotos } from './photoUpload'
import { commercialExtras } from '../crm/categories'
import { closestKind, oneKind } from '../config/propertyTypes'
import { Toggle } from '../components/Toggle'
import CommunityCard from '../components/CommunityCard'
import { topicById } from '../config/topics'
import { coopFits } from '../config/coop'
import { DescField, Fields, cardToItem, emptyDraft, missOf, num, rentBlocks, showMiss } from './PropertyFields'
import { RENT_MAX, rentProblem } from '../config/priceLimits'
import { MyPostPicker, myPostsForCard, postToDraft } from '../crm/fromMyPost'
import { postOf } from '../owner/OwnerPublish'
import type { FromPost } from '../crm/fromMyPost'
import type { Draft, Miss } from './PropertyFields'
import '../styles/green-actions.css'
import '../styles/post-form.css'
import '../styles/crm-15.css'
import '../styles/crm-edit.css'

/**
 * The pop-ups of the actions that work in the browser in the green version: a new CRM card, sharing a post with
 * the community, and "מוואטסאפ למערכת". Everything stays in this browser; nothing is sent anywhere.
 */
/** prompt 111: a monthly rent that was read from a message and is above the ceiling is not filled in; the box says why */
const rentOver = (p: Parsed) => p.kind === 'property' && p.deal === 'rent' && !!p.price && p.price > RENT_MAX.home
const toDraft = (p: Parsed): Draft => ({ ...emptyDraft, kind: p.kind, city: p.city || 'פתח תקווה', rooms: p.rooms ? String(p.rooms) : '', price: p.price && !rentOver(p) ? String(p.price) : '', priceDropped: rentOver(p) ? (p.price ?? 0) : 0, sqm: p.sqm ? String(p.sqm) : '', deal: p.deal, extras: p.extras })
/**
 * Prompt 107: what "ייבוא מיד 2" brought, onto the form. Only what the ad says is written; a field the ad says
 * nothing about keeps what the broker already filled. A new city takes the old neighbourhood and street away with
 * it, since they belonged to the other city. A building's number that came stuck to the street goes to its own
 * field, which the community never sees unless the broker turns it on.
 */
const fillFromBrought = (was: Draft, f: Form): Draft => {
  const business = f.category === 'business'
  const extras = business ? f.extras.filter((x) => commercialExtras.includes(x)) : f.extras
  const cut = f.street.trim().match(/^(.*\D)\s+(\d{1,4}[א-ת]?)$/)
  const street = (cut ? cut[1] : f.street).trim()
  const houseNo = f.houseNo.trim() || (cut ? cut[2] : '')
  const city = f.city.trim()
  const moved = !!city && city !== was.city
  const rooms = numOf(f.rooms)
  return {
    ...was,
    kind: 'property',
    category: f.category,
    ptype: f.ptype || was.ptype,
    deal: f.deal,
    ...(city ? { city } : {}),
    ...(moved ? { hood: '', street: '', houseNo: '', aptNo: '', placeManual: [] } : {}),
    ...(f.hood.trim() ? { hood: f.hood.trim() } : {}),
    ...(street ? { street, houseNo, aptNo: '' } : {}),
    ...(business ? { rooms: '' } : rooms ? { rooms: String(Math.min(rooms, 6)) } : {}),
    ...(numOf(f.sqm) ? { sqm: String(numOf(f.sqm)) } : {}),
    // prompt 111: a rent above the ceiling was already taken out of what was brought (yad2Pull.ts); the box is left empty and says why
    ...(f.priceDropped ? { price: '', priceDropped: f.priceDropped } : numOf(f.price) ? { price: String(numOf(f.price)), priceDropped: 0 } : {}),
    ...(f.parking !== null ? { parking: f.parking } : {}),
    ...(f.renewal ? { renewal: true } : {}),
    ...(extras.length ? { extras } : {}),
    ...(f.desc.trim() ? { desc: f.desc.trim().slice(0, DESC_MAX) } : {}),
    showHouseNo: false,
  }
}
/** what an imported ad says and the form has no field for: it rides with the draft, and is written on the card when it is saved */
type AdSource = { sourceUrl?: string; floor?: string; floors?: number }
type AdDone = { found: string[]; missing: string[]; rent: boolean; hadPhone: boolean; floor: string }
/** prompt 81: "למלא ממודעה שפרסמתי ב-NadlanUP" is off the form. true brings the line back; its screen is still here */
const FROM_MY_POST: boolean = false

/**
 * Prompt 32: the neighbourhood and the street of a pasted message, from the lists of the city the message itself
 * named (never the form's default city). They are filled only into fields that are still empty, and only while the
 * card is still on that city; a name that is not clear stays empty (see placeFromText).
 */
const fillPlace = (text: string, p: Parsed, apply: (fn: (d: Draft) => Draft) => void) => {
  if (!p.city) return
  void loadPlaces(p.city).then((lists) => {
    if (!lists) return
    const found = placeFromText(text, p.city, lists)
    if (!found.hood && !found.street) return
    apply((d) => (d.city !== p.city ? d : { ...d, hood: d.hood || found.hood, street: d.street || found.street }))
  })
}

/** a message pasted into the CRM card: "חניה" becomes one parking space, since the card asks for a number */
const toCard = (p: Parsed, text: string): Draft => {
  // a message from a WhatsApp group is about a home; its kind is read from its words, for the broker to check
  const d: Draft = { ...toDraft(p), ...(p.kind === 'property' ? { category: 'home' as const, ptype: closestKind('home', text) } : {}) }
  return d.extras.includes('חניה') ? { ...d, parking: 1, extras: d.extras.filter((x) => x !== 'חניה') } : d
}

/** The new card is kept as a draft in this browser while it is filled, so nothing is lost if the window closes. */
const DRAFT_KEY = 'nadlanup-crm-draft-v1'
type Saved = { card: Draft; client: string; photos: string[]; at: number; ad?: AdSource | null }
const readDraft = (): Saved | null => {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Saved | null
    // a property has one kind: a draft that somehow kept several continues with the first
    return d && d.card ? { ...d, client: d.client ?? '', card: { ...emptyDraft, ...d.card, ptype: oneKind(d.card.ptype) ?? '' }, photos: d.photos ?? [] } : null
  } catch {
    return null
  }
}
const writeDraft = (d: Saved) => {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
    return true
  } catch {
    // photos can be too big for the browser's storage: keep the words at least
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, photos: [] }))
      return true
    } catch {
      return false
    }
  }
}
export const clearCrmDraft = () => {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    /* nothing to clear */
  }
}
const isEmpty = (d: Draft, client: string, photos: string[]) => !client.trim() && !photos.length && JSON.stringify(d) === JSON.stringify(emptyDraft)

export default function GreenActions() {
  const { addCrm, addItem, updateCrm, toast, items, crm, linkPost } = useStore()
  const navigate = useNavigate()
  const me = brokerById(CURRENT_BROKER_ID)
  const [ask, setAsk] = useState<GreenAsk | null>(null)
  useEffect(() => greenUi.bind(setAsk), [])
  // one stable function: the pop-up puts the focus back on itself whenever this changes, which would pull the
  // cursor out of a text box on every keystroke
  const close = useCallback(() => setAsk(null), [])

  // ---- a property that is already in the CRM, opened in the same form (prompt 54)
  const editing = ask?.kind === 'edit' ? ask.item : null
  // prompt 65: the new card was opened from the community page
  const publishNow = ask?.kind === 'card' && !!ask.publish
  const [title, setTitle] = useState('')
  const [leaving, setLeaving] = useState(false)
  const dirty = useRef(false)
  const stay = useCallback(() => setLeaving(false), [])
  // every way out of the form (the X, Escape, outside, "ביטול") asks first when something was changed
  const leave = useCallback(() => (dirty.current ? setLeaving(true) : setAsk(null)), [])
  const drop = () => {
    setLeaving(false)
    setAsk(null)
    dropPhotos(photos)
  }

  // ---- a new CRM card
  const [card, setCard] = useState<Draft>(emptyDraft)
  const [client, setClient] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  // prompt 101: photos on their way to the server. The form is saved only once they are there
  const [uploading, setUploading] = useState(false)
  const dropPhotos = useDropPhotos()
  const [paste, setPaste] = useState('')
  const [pasting, setPasting] = useState(false)
  // what stops the card from being saved, shown at its field: no kind of property, or a story with no photo
  const [cardMiss, setCardMiss] = useState<Miss>({})
  // the WhatsApp confirmation of a property needs its "עמלת שת"פ" too
  const [waMiss, setWaMiss] = useState(false)
  // prompt 87: the message's street is not inside the neighbourhood picked
  const [waStreet, setWaStreet] = useState(false)
  // ---- an ad pasted from Yad2: the text, and what was filled from it
  const [adOpen, setAdOpen] = useState(false)
  const [adDone, setAdDone] = useState<AdDone | null>(null)
  // prompt 107: where the property was brought from (private), and the floor the form has no field for
  const [adSrc, setAdSrc] = useState<AdSource | null>(null)
  // ---- prompt 64: a property I already put up in the community, as the new card
  const [mineOpen, setMineOpen] = useState(false)
  const [fromPost, setFromPost] = useState<(FromPost & { id: string }) | null>(null)
  // ---- a message from WhatsApp
  const [wa, setWa] = useState('')
  const [waDraft, setWaDraft] = useState<Draft | null>(null)
  const [waPhone, setWaPhone] = useState(false)
  // ---- sharing a post

  // the draft of the new card: restored when the card opens, saved a moment after every change
  const [restored, setRestored] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  useEffect(() => {
    setLeaving(false)
    if (!ask) return
    const d = ask.kind === 'card' ? readDraft() : null
    // a draft kept from before the choice was taken out could say "request": a card is a property (23.11.2026)
    const old = ask.kind === 'edit' ? ask.item : null
    setCard(old ? itemToDraft(old) : d?.card ? { ...d.card, kind: 'property' } : emptyDraft)
    setClient(old ? ownerNameOf(old) : (d?.client ?? ''))
    setPhotos(old ? photosOf(old) : (d?.photos ?? []))
    setTitle(old?.title ?? '')
    setRestored(!!d)
    setSavedAt(d?.at ?? null)
    setCardMiss({})
    setPaste('')
    setPasting(false)
    setAdOpen(false)
    setAdDone(null)
    setAdSrc(old ? null : (d?.ad ?? null))
    setMineOpen(false)
    setFromPost(null)
    setWa('')
    setWaDraft(null)
    setWaPhone(false)
    setWaMiss(false)
  }, [ask])

  useEffect(() => {
    if (ask?.kind !== 'card') return
    const t = window.setTimeout(() => {
      if (isEmpty(card, client, photos)) return
      const at = Date.now()
      if (writeDraft({ card, client, photos, at, ad: adSrc })) setSavedAt(at)
    }, 450)
    return () => window.clearTimeout(t)
  }, [ask, card, client, photos, adSrc])
  // a title the form wrote by itself keeps following the details; one the broker wrote stays
  const follows = !!editing && title === editing.title && editing.title === autoTitle(itemToDraft(editing))
  const titleNow = follows ? autoTitle(card) : title
  const owned = editing ? clientById(editing.ownerId) : undefined
  dirty.current =
    !!editing && (title !== editing.title || client !== ownerNameOf(editing) || JSON.stringify(photos) !== JSON.stringify(photosOf(editing)) || JSON.stringify(card) !== JSON.stringify(itemToDraft(editing)))
  const saveEdit = () => {
    if (!editing) return
    const miss = editMiss(editing, card, owned?.name ?? client, photos)
    setCardMiss(miss ?? {})
    if (miss) return showMiss(miss)
    const patch = editPatch(editing, card, client, photos, titleNow)
    // prompt 63: a new price on a property that is in the community lifts it, and the broker is told so
    const repriced = patch.price !== undefined && items.some((p) => p.sourceId === editing.id && p.authorId === CURRENT_BROKER_ID && p.property)
    if (Object.keys(patch).length) {
      updateCrm(editing.id, { ...patch, updated: 'עודכן עכשיו' }, postFollows(editing, patch))
      // the line under the owner's name was written from the property's title: it follows it
      if (owned && patch.title && owned.about.startsWith(`${editing.title}, `)) clientActions.patch(owned.id, { about: owned.about.replace(editing.title, patch.title) })
    }
    close()
    toast(repriced ? 'נשמר. המחיר עודכן והנכס הוקפץ לראש הפיד' : 'נשמר')
  }
  const freshCard = () => {
    clearCrmDraft()
    dropPhotos(photos)
    setCard(emptyDraft)
    setClient('')
    setPhotos([])
    setRestored(false)
    setSavedAt(null)
    setAdDone(null)
    setAdSrc(null)
    setFromPost(null)
    setCardMiss({})
  }
  const fillFromPost = (post: CommunityItem) => {
    const got = postToDraft(post)
    setCard(got.draft)
    setPhotos(got.photos)
    setFromPost({ ...got, id: post.id })
    setAdDone(null)
    setAdSrc(null)
    setCardMiss({})
    setMineOpen(false)
  }
  /** prompt 107: "ייבוא מיד 2" brought an ad. The form is filled, the source is kept, and the broker is told what was found */
  const fillFromAd = (got: Brought, sourceUrl: string | undefined) => {
    const f = got.form
    const next = fillFromBrought(card, f)
    setCard(next)
    // the names of the neighbourhood and the street, the way the city's own lists write them
    const city = next.city
    void loadPlaces(city).then((lists) => {
      if (!lists) return
      setCard((d) => (d.city !== city ? d : { ...d, hood: clearMatch(lists.hoods, d.hood) ?? d.hood, street: clearMatch(lists.streets, d.street) ?? d.street }))
    })
    const floor = f.floor.trim()
    const floors = Number(f.floors) || undefined
    setAdSrc({ sourceUrl, floor: floor || undefined, floors })
    setAdDone({
      found: PARTS.filter(([k]) => has(f, k)).map(([, label]) => label),
      missing: PARTS.filter(([k]) => !has(f, k)).map(([, label]) => label),
      rent: f.deal === 'rent',
      hadPhone: got.phones.length > 0,
      floor: floor ? `קומה ${floor}${floors ? ` מתוך ${floors}` : ''}` : '',
    })
    setFromPost(null)
    setCardMiss({})
    setAdOpen(false)
    window.requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-ad-done]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }

  const saveCard = () => {
    const rooms = num(card.rooms)
    // prompt 111, round 2: a rent that goes up in the feed with this save needs its price; a card of the CRM alone does not
    const miss = missOf(card, client, photos, publishNow && !fromPost)
    if (miss) {
      setCardMiss(miss)
      showMiss(miss)
      return
    }
    const plain = cardToItem(card, client, photos)
    // prompt 107: a property that was brought from Yad2 keeps its source (private) and the floor of the ad, as the CRM's import does
    const made = adSrc && plain.kind === 'property' ? { ...plain, floor: adSrc.floor ?? plain.floor, floors: adSrc.floors ?? plain.floors, sourceUrl: adSrc.sourceUrl ?? plain.sourceUrl } : plain
    // prompt 64: a card filled from my post keeps the post's title, and the post is now the card's own
    const item = fromPost?.title && card.kind === 'property' ? { ...made, title: fromPost.title } : made
    addCrm(item)
    if (fromPost && item.kind === 'property') linkPost(fromPost.id, item.id)
    clearCrmDraft()
    // prompt 65: opened from the community page, the property goes up there at once, as a share from the CRM would
    // put it (the post never carries the owner's name, a phone or the private note). Already up (filled from my own
    // post), it is not put up a second time.
    if (publishNow && item.kind === 'property' && !fromPost) {
      const post = postOf(item, me.id)
      addItem(post, item.id)
      close()
      toast('הנכס נשמר ב-CRM ופורסם בקהילה')
      navigate(`/app/community?topic=coop&item=${post.id}`)
      return
    }
    // a client who is looking also joins the clients table (the board holds properties only)
    if (item.kind === 'client') clientActions.add({ name: item.client, type: searchDeal({ budget: item.price }) === 'rent' ? 'renter' : 'buyer', phone: '', about: item.title, cities: [item.city], rooms: Math.round(rooms) || 0, sum: item.price, crmId: item.id })
    close()
    toast(item.kind === 'client' ? 'הלקוח נוסף לטבלת הלקוחות' : 'הנכס נשמר ב-CRM. מפרסמים בקהילה בלחיצה על "פרסום בקהילה"')
  }

  const publishWa = () => {
    if (!waDraft) return
    const waPrice = waDraft.kind === 'property' && !!rentProblem(waDraft.deal, waDraft.category, num(waDraft.price))
    if (waDraft.kind === 'property' && (!waDraft.deal || waPrice || !coopFits(waDraft.coopPct, waDraft.deal))) {
      setWaMiss(true)
      const first = !waDraft.deal ? '.ga [data-f="deal"]' : waPrice ? '.ga [data-f="price-field"]' : '.ga [data-f="coop"]'
      window.setTimeout(() => document.querySelector(first)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60)
      return
    }
    // prompt 87: a property in a locked city does not go up with a street that is not inside its neighbourhood
    if (waDraft.kind === 'property' && ['bad', 'wait'].includes(streetVerdict(waDraft.city, [waDraft.hood.trim()], waDraft.street))) {
      setWaStreet(true)
      window.setTimeout(() => document.querySelector('.ga [data-f="address"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60)
      return
    }
    setWaStreet(false)
    const rooms = num(waDraft.rooms)
    const price = num(waDraft.price)
    const id = `w${Date.now()}`
    // a post in the feed, not a story (it has no picture)
    const base = { id, authorId: me.id, city: waDraft.city, time: 'עכשיו', likes: 0, comments: [], fresh: true, show: 'feed' as const }
    // the kind of home the message's own words name, or a flat
    const waKind = closestKind('home', wa)
    const hood = waDraft.hood.trim()
    const street = waDraft.street.trim()
    const sqm = num(waDraft.sqm) || undefined
    const deal = waDraft.deal || undefined
    // a request is a renter's or a buyer's: what the message said, or what its budget says (prompt 58)
    const wantDeal = searchDeal({ deal, budget: price })
    const item: CommunityItem =
      waDraft.kind === 'property'
        ? {
            ...base,
            topicId: 'coop',
            title: titleOf('property', rooms || null, waDraft.city),
            body: waDraft.extras.length ? `${waDraft.extras.join(', ')}.` : 'פרטים נוספים אצלי.',
            property: { area: hood ? `${waDraft.city} - ${hood}` : waDraft.city, ...(street ? { street } : {}), rooms: waDraft.rooms || '-', sqm, deal, price, coopPct: waDraft.coopPct ?? undefined, showPrice: price > 0, kind: waKind, group: 'home', extra: waDraft.extras.length ? waDraft.extras : undefined },
          }
        : {
            ...base,
            topicId: 'seeking',
            title: titleOf('request', rooms || null, waDraft.city),
            body: waDraft.extras.length ? `חשוב ל${wantDeal === 'rent' ? 'שוכר' : 'קונה'}: ${waDraft.extras.join(', ')}.` : 'פרטים נוספים אצלי.',
            search: { cities: [waDraft.city], ...(hood ? { neighborhoods: [hood] } : {}), ...(street ? { streets: [street] } : {}), roomsMin: Math.floor(rooms) || 1, roomsMax: Math.ceil(rooms) || 6, budget: price, wants: waDraft.extras, deal: wantDeal },
          }
    // what goes up to the community is kept in the broker's CRM too: a property on the board, a buyer in the table
    if (waDraft.kind === 'property') {
      const card: CrmItem = {
        id: `c-${id}`,
        kind: 'property',
        title: item.title ?? titleOf('property', rooms || null, waDraft.city),
        area: hood ? `${waDraft.city} - ${hood}` : waDraft.city,
        city: waDraft.city,
        ...(hood ? { neighborhood: hood } : {}),
        ...(street ? { street } : {}),
        rooms: waDraft.rooms || '-',
        sqm,
        deal,
        category: 'home',
        ptype: waKind,
        extras: waDraft.extras.length ? waDraft.extras : undefined,
        coopPct: waDraft.coopPct ?? undefined,
        price,
        status: 'new',
        client: 'בעל הנכס',
        note: waDraft.extras.join(', '),
        updated: 'נוסף עכשיו',
      }
      addCrm(card)
      addItem(item, card.id)
    } else {
      const kid = clientActions.add({ name: 'לקוח מוואטסאפ', type: wantDeal === 'rent' ? 'renter' : 'buyer', phone: '', about: item.title ?? '', cities: [waDraft.city], ...(hood ? { neighborhoods: [hood] } : {}), ...(street ? { streets: [street] } : {}), rooms: Math.round(rooms) || 0, sum: price, roomsMin: Math.floor(rooms) || 1, roomsMax: Math.ceil(rooms) || 6, must: waDraft.extras })
      addItem(item, clientKey(kid))
    }
    close()
    greenUi.published()
    toast(waDraft.kind === 'property' ? 'הנכס פורסם בקהילה ונשמר ב-CRM' : 'הבקשה פורסמה בקהילה ונשמרה ב-CRM')
    navigate(`/app/community?topic=${item.topicId}&item=${id}`)
  }

  return (
    <>
      {/* ------------------------------------------------------------ a new CRM card */}
      {/* it stands before the form, so that closing the two together gives the page its scrolling back */}
      <Confirm kind="leave" open={leaving} title="לצאת בלי לשמור?" text="השינויים בנכס לא יישמרו." safe="להמשיך לערוך" go="לצאת בלי לשמור" onSafe={stay} onGo={drop} />
      <Modal open={ask?.kind === 'card' || !!editing} onClose={editing ? leave : close} title={editing ? 'עריכת נכס' : 'כרטיס חדש ב-CRM'} subtitle={editing ? 'משנים מה שצריך ולוחצים שמירה.' : publishNow && !fromPost ? 'הכרטיס נשמר בלוח שלך ומתפרסם מיד בקהילה.' : 'הכרטיס נשמר בלוח שלך.'}>
        <div className="modal-body ga" data-form={editing ? 'edit-property' : 'new-property'}>
          {editing ? (
            <label className="field">
              <span className="field-label">כותרת</span>
              <input className="input" value={titleNow} onChange={(e) => setTitle(e.target.value)} maxLength={90} autoComplete="off" data-f="title" />
            </label>
          ) : (
          <>
          <div className="ga-draft" data-draft={savedAt ? 'saved' : 'idle'} aria-live="polite">
            <Save />
            <span>{restored ? 'המשכנו מהטיוטה ששמרתם' : savedAt ? 'הטיוטה נשמרה אוטומטית' : 'הטיוטה נשמרת אוטומטית בזמן שממלאים'}</span>
            {(restored || savedAt) && (
              <button type="button" onClick={freshCard} data-act="fresh-card">
                <RotateCcw /> להתחיל מחדש
              </button>
            )}
          </div>
          {adOpen ? (
            <Yad2Fill onFill={fillFromAd} onBack={() => setAdOpen(false)} />
          ) : mineOpen ? (
            <MyPostPicker posts={myPostsForCard(items, crm)} onPick={fillFromPost} onBack={() => setMineOpen(false)} />
          ) : pasting ? (
            <div className="ga-paste" data-panel="whatsapp">
              {/* prompt 81: the way back to the form's first choices; what was pasted is not lost */}
              <button type="button" className="ga-back" onClick={() => setPasting(false)} data-act="wa-back">
                <ArrowRight aria-hidden /> אחורה
              </button>
              <label className="field">
                <span className="field-label">הודעה שהועתקה מוואטסאפ</span>
                <textarea className="textarea" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="מדביקים כאן את ההודעה" />
              </label>
              <div className="ga-paste-row">
                <button type="button" className="tl-alt" onClick={() => setPaste(sampleMessage)}>
                  <Sparkles /> הודעה לדוגמה
                </button>
                <button
                  type="button"
                  className="btn btn-gold btn-sm"
                  disabled={!paste.trim()}
                  onClick={() => {
                    // a card in the CRM is a property, whatever the message turns out to be (23.11.2026)
                    const p = parseWhatsapp(paste)
                    setCard({ ...toCard(p, paste), kind: 'property' })
                    fillPlace(paste, p, setCard)
                    setPasting(false)
                    toast('הפרטים מולאו מההודעה. בדקו ושמרו')
                  }}
                >
                  למלא מההודעה
                </button>
              </div>
            </div>
          ) : (
            <div className="ga-fill-from">
              {/* prompt 107: the CRM's own "ייבוא מיד 2", in place of the old paste of an ad's words */}
              <Yad2Open onOpen={() => setAdOpen(true)} />
              <button type="button" className="ga-from-wa" onClick={() => setPasting(true)}>
                <ClipboardPaste /> למלא מהודעת וואטסאפ
              </button>
              {/* prompt 64: from a property I already put up in the community */}
              {FROM_MY_POST && (
                <button type="button" className="ga-from-wa ga-from-mine" onClick={() => setMineOpen(true)} data-act="from-nadlanup">
                  <Home /> למלא ממודעה שפרסמתי ב-NadlanUP
                </button>
              )}
            </div>
          )}
          {fromPost && (
            <div className="ga-ad-done" role="status" data-post-done>
              <b>
                <Check /> מילאנו מהמודעה "{fromPost.title}": {fromPost.filled.join(', ')}
              </b>
              <span>בודקים את הפרטים, מוסיפים את פרטי בעל הנכס והערה פנימית (נשארים אצלכם, לא מתפרסמים), ושומרים.</span>
            </div>
          )}
          {adDone && (
            <div className="ga-ad-done" role="status" data-ad-done data-filled={adDone.found.length}>
              {adSrc?.sourceUrl && (
                <span className="y2-badge" data-source-badge>
                  מיובא מיד 2
                </span>
              )}
              <b>
                <Check /> מולאו {adDone.found.length} מתוך {adDone.found.length + adDone.missing.length} פרטים מהמודעה
              </b>
              <ul className="y2f-chips" data-filled-list aria-label="מה מולא">
                {adDone.found.map((x) => (
                  <li key={x}>
                    <Check aria-hidden /> {x}
                  </li>
                ))}
              </ul>
              {adDone.missing.length > 0 ? <span data-missing-line>לא נמצאו במודעה: {adDone.missing.join(', ')}. אפשר לעבור על הטופס ולהשלים לפני הפרסום.</span> : <span>עוברים על הפרטים, מוסיפים תמונות ועמלת שת"פ, ומפרסמים.</span>}
              {adDone.floor && <span data-ad-floor>{adDone.floor}: נשמר בכרטיס הנכס.</span>}
              {adDone.rent && <span>זו מודעת השכרה: המחיר הוא לחודש.</span>}
              {adDone.hadPhone && <span>מספר הטלפון שבטקסט לא נשמר.</span>}
            </div>
          )}
          </>
          )}
          <Fields draft={card} set={(d) => setCard((c) => ({ ...c, ...d }))} categories full missing={!!cardMiss.kind} missingCoop={!!cardMiss.coop} missingHood={!!cardMiss.hood} missingDeal={!!cardMiss.deal} missingStreet={!!cardMiss.street} missingPrice={!!cardMiss.price} />
          {card.kind === 'property' && <DescField desc={card.desc} owner={owned?.name ?? client} onChange={(desc) => {
                setCard((c) => ({ ...c, desc }))
                // the message about the owner's name belongs to the try that was stopped: writing again starts clean
                if (cardMiss.desc) setCardMiss((m) => ({ ...m, desc: false }))
              }}
              showProblem={!!cardMiss.desc}
            />}
          {card.kind === 'property' && (fromPost || card.notes || editing) && (
            <label className="field">
              <span className="field-label">{editing ? 'הערות (נשארות אצלכם, לא מתפרסמות)' : fromPost ? 'הערה פנימית (נשארת אצלכם, לא מתפרסמת)' : 'עוד מהמודעה (נשאר אצלכם בכרטיס)'}</span>
              <textarea className="textarea" rows={4} value={card.notes} onChange={(e) => setCard((c) => ({ ...c, notes: e.target.value }))} placeholder={editing ? 'למשל: מפתח אצל השכנים' : 'קומה, גודל, כניסה ותיאור'} data-f="ad-notes" />
            </label>
          )}
          {card.kind === 'property' && adDone && (
            <p className="ga-ad-photos" data-note="own-photos">
              <ImagePlus /> מוסיפים כאן את התמונות שלכם. את התמונות מהמודעה ביד 2 אנחנו לא לוקחים.
            </p>
          )}
          {card.kind === 'property' && <PhotoPicker photos={photos} onChange={setPhotos} swap={!!editing} onBusy={setUploading} />}
          {/* a property goes up as a post in the feed; in the row of stories too only when the broker asks for it */}
          {card.kind === 'property' && (
            <Toggle
              id="as-story"
              on={card.asStory}
              onChange={(asStory) => setCard((c) => ({ ...c, asStory }))}
              label="להעלות גם כסטורי"
              hint={card.asStory ? 'הנכס יופיע בפיד, וגם בשורת הסטורי עם התמונה הראשונה.' : 'כבוי: הנכס מופיע בפיד בלבד.'}
              warn={cardMiss.story && card.asStory && photos.length === 0 ? 'סטורי הוא תמונה. מוסיפים תמונה אחת לפחות, או מכבים את המתג.' : undefined}
            />
          )}
          {owned ? (
            <p className="ga-owner-note" data-note="owner">
              <UserRound aria-hidden /> בעל הנכס: {owned.name}. את הפרטים שלו עורכים בכרטיס הלקוח.
            </p>
          ) : (
          <label className="field">
            <span className="field-label">{card.kind === 'property' ? 'שם בעל הנכס' : 'שם הלקוח'} (נשאר אצלכם, לא מתפרסם)</span>
            <input className="input" value={client} onChange={(e) => setClient(e.target.value)} placeholder="לדוגמה: משפחת כהן" />
          </label>
          )}
          {editing ? (
            <div className="ga-edit-foot">
              <button type="button" className="btn cf-safe" onClick={saveEdit} disabled={uploading || rentBlocks(card)} data-act="save-edit">
                <Check aria-hidden /> שמירה
              </button>
              <button type="button" className="btn btn-ghost" onClick={leave} data-act="cancel-edit">
                ביטול
              </button>
            </div>
          ) : (
          <button type="button" className="btn btn-gold btn-lg ga-go" onClick={saveCard} disabled={uploading || rentBlocks(card, publishNow && !fromPost)} data-publish={publishNow ? 'now' : undefined}>
            {publishNow && !fromPost ? 'שמירה ופרסום בקהילה' : 'הוספה ל-CRM'} <ArrowLeft />
          </button>
          )}
        </div>
      </Modal>

      {/* ------------------------------------------------------------ from WhatsApp to the system */}
      <Modal open={ask?.kind === 'whatsapp'} onClose={close} title="מוואטסאפ למערכת" subtitle={waDraft ? 'בודקים, מתקנים ומאשרים לפני הפרסום.' : 'מדביקים הודעה מקבוצה, ומקבלים נכס או בקשה מסודרים.'}>
        <div className="modal-body ga">
          {!waDraft ? (
            <>
              <label className="field">
                <span className="field-label">ההודעה</span>
                <textarea className="textarea" rows={5} value={wa} onChange={(e) => setWa(e.target.value)} placeholder="מעתיקים הודעה מקבוצת וואטסאפ ומדביקים כאן" autoFocus />
              </label>
              <div className="ga-samples">
                <span>אין הודעה בהישג יד?</span>
                <button type="button" className="tl-alt" onClick={() => setWa(sampleMessage)}>
                  <Home /> נכס לדוגמה
                </button>
                <button type="button" className="tl-alt" onClick={() => setWa(sampleRequest)}>
                  <Search /> בקשה לדוגמה
                </button>
              </div>
              <button
                type="button"
                className="btn btn-gold btn-lg ga-go"
                disabled={!wa.trim()}
                onClick={() => {
                  const p = parseWhatsapp(wa)
                  setWaPhone(p.hadPhone)
                  setWaDraft(toDraft(p))
                  fillPlace(wa, p, (fn) => setWaDraft((d) => (d ? fn(d) : d)))
                }}
              >
                <MessageSquareText /> לסדר את ההודעה
              </button>
              <p className="ga-note">
                <Info /> הדבקה ידנית בלבד. אין חיבור לוואטסאפ, ושום דבר לא נשלח.
              </p>
            </>
          ) : (
            <>
              <div className="ga-found">
                <Sparkles />
                <div>
                  <b>{waDraft.kind === 'property' ? 'זיהינו נכס' : 'זיהינו בקשת חיפוש'}</b>
                  <small>
                    {titleOf(waDraft.kind, num(waDraft.rooms) || null, waDraft.city)}
                    {num(waDraft.price) > 0 && `, ${waDraft.kind === 'property' ? propPriceShort({ price: num(waDraft.price), deal: waDraft.deal || undefined }) : `עד ${formatPriceShort(num(waDraft.price))}`}`}
                  </small>
                </div>
              </div>
              <Fields draft={waDraft} set={(d) => setWaDraft((c) => (c ? { ...c, ...d } : c))} kinds={['נכס לשיתוף פעולה', 'מחפש לקונה']} missingCoop={waMiss} missingDeal={waMiss} missingStreet={waStreet} missingPrice={waMiss} place />
              <p className="ga-privacy">
                <ShieldCheck /> {waPhone ? 'מצאנו מספר טלפון בהודעה, והוא לא יתפרסם. ' : ''}שמות ומספרי טלפון של לקוחות לא מתפרסמים בקהילה.
              </p>
              <div className="ga-actions">
                <button type="button" className="btn btn-ghost btn-lg" onClick={() => setWaDraft(null)}>
                  חזרה להודעה
                </button>
                <button type="button" className="btn btn-gold btn-lg" onClick={publishWa} disabled={rentBlocks(waDraft, true)} data-act="publish-wa">
                  <Send /> אישור ופרסום בקהילה
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>

    </>
  )
}

/** In the lab, the free WhatsApp tool has a real button: it opens the paste pop-up. */
export function LabAction({ id }: { id: string }) {
  if (id !== 'whatsapp') return null
  return (
    <button type="button" className="ga-lab" onClick={() => greenUi.open({ kind: 'whatsapp' })}>
      <ClipboardPaste /> לנסות עכשיו: להדביק הודעה
    </button>
  )
}
