import { useEffect, useState, useSyncExternalStore } from 'react'
import { BadgeCheck, CircleCheck, Clock, RotateCcw, Snowflake } from 'lucide-react'
import type { CrmItem } from '../data/demo'
import { useStore } from '../store'
import { listCard } from '../community/live'
import { cleanStreet } from '../config/cleanAddress'
import { dealOf } from '../config/deal'
import { streetName } from '../community/place'
import { Confirm } from './Confirm'
import { onServer } from './serverCrm'
import '../styles/listing.css'

/**
 * Prompt 108: is a property still for sale. Three states, the broker's own to change:
 *   "אקטואלי"  in the feed as usual
 *   "מוקפא"    out of the feed and of the community's search, kept in the CRM. One press brings it back
 *   "נמכר"     out of the feed, kept in the CRM. Bringing it back asks first
 * After 30 quiet days the server sends a reminder, and 14 days later takes the property down by itself (it becomes
 * "מוקפא"; nothing of it is deleted). Everything here reads the property's own card, so the same words show on the
 * card, in its window, on my post in the feed and under the bell.
 */
export type Listing = 'active' | 'frozen' | 'sold'
export const LISTING_WORDS: Record<Listing, string> = { active: 'אקטואלי', frozen: 'מוקפא', sold: 'נמכר' }
/** a rented flat is "הושכר", a sold one "נמכר". The value kept is 'sold' for both: only the word changes */
export const soldWord = (item?: Pick<CrmItem, 'deal' | 'price' | 'kind'>) => (item && dealOf(item) === 'rent' ? 'הושכר' : 'נמכר')
export const listingWord = (status: Listing, item?: Pick<CrmItem, 'deal' | 'price' | 'kind'>) => (status === 'sold' ? soldWord(item) : LISTING_WORDS[status])
export const OFF_FEED_NOTE = 'הנכס לא מוצג בפיד. כדי לשתף אותו, יש להחזיר אותו לאקטואלי.'
export const listingOf = (item: Pick<CrmItem, 'listing'>): Listing => item.listing ?? 'active'
const DAY = 86_400_000
/** whole days until the property goes down: never less than 0 */
export const daysLeft = (until: number, now = Date.now()) => Math.max(0, Math.ceil((until - now) / DAY))
export const staleWords = (until: number) => {
  const n = daysLeft(until)
  return n === 0 ? 'יירד מהפיד היום' : n === 1 ? 'יירד מהפיד בעוד יום אחד' : `יירד מהפיד בעוד ${n} ימים`
}
/**
 * Where a property is, as a notice says it: "ברחוב הגליל, חיפה", or "בחיפה" when the street is not known, or nothing.
 * The street's name alone, never a building's or a flat's number.
 */
export const whereWords = (item: Pick<CrmItem, 'street' | 'city' | 'area'>) => {
  const street = cleanStreet(item.street ?? '')
    .replace(/\s+\d+[א-ת]?\s*$/, '')
    .trim()
  const place = [street ? streetName(street) : '', item.city || item.area].filter(Boolean).join(', ')
  return place ? `ב${place}` : ''
}

const done = (status: Listing, item?: CrmItem) =>
  status === 'active' ? 'הנכס אקטואלי, והוא שוב בפיד' : status === 'frozen' ? 'הנכס הוקפא וירד מהפיד. הוא נשאר אצלך ב-CRM' : `הנכס סומן כ${soldWord(item)} וירד מהפיד. הוא נשאר אצלך ב-CRM`

/** changing the status of one property. `busy`: the state that is on its way, so its button can say so */
export function useListing(item: CrmItem | undefined) {
  const { updateCrm, toast } = useStore()
  const [busy, setBusy] = useState<Listing | null>(null)
  const set = async (status: Listing, said?: string) => {
    if (!item || busy) return false
    setBusy(status)
    let bad = ''
    if (onServer) bad = await listCard(item.id, status)
    else updateCrm(item.id, { listing: status === 'active' ? undefined : status, staleRemoveAt: undefined, autoRemovedAt: undefined })
    setBusy(null)
    toast(bad || said || done(status, item))
    return !bad
  }
  return { busy, set, still: () => set('active', 'הנכס הוקפץ לראש הפיד, והספירה התחילה מחדש') }
}

/** "מוקפא" in grey, "נמכר" (or "הושכר") in orange-gold. A property that is on offer carries no tag */
export function ListingTag({ item }: { item: Pick<CrmItem, 'listing' | 'deal' | 'price' | 'kind'> }) {
  if (!item.listing) return null
  const Icon = item.listing === 'sold' ? BadgeCheck : Snowflake
  return (
    <span className={`ls-tag is-${item.listing}`} data-listing-tag={item.listing}>
      <Icon aria-hidden />
      {listingWord(item.listing, item)}
    </span>
  )
}

/** "יירד מהפיד בעוד X ימים", in a soft yellow */
export function StaleLine({ until }: { until: number }) {
  return (
    <p className="ls-warn" data-stale-days={daysLeft(until)}>
      <Clock aria-hidden />
      <span>{staleWords(until)}</span>
    </p>
  )
}

/** the three answers to the reminder: "הנכס עדיין אקטואלי" lifts the post and starts the 30 days again */
export function StaleActions({ item, onDone }: { item: CrmItem; onDone?: () => void }) {
  const { busy, set, still } = useListing(item)
  const run = (go: () => Promise<boolean>) => () => void go().then((ok) => ok && onDone?.())
  return (
    <div className="ls-acts" role="group" aria-label="מה לעשות עם הנכס" data-stale-acts={item.id}>
      <button type="button" className="btn btn-gold ls-still" disabled={!!busy} onClick={run(still)} data-act="ls-still">
        <CircleCheck aria-hidden />
        {busy === 'active' ? 'מקפיץ...' : 'הנכס עדיין אקטואלי'}
      </button>
      <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={run(() => set('frozen'))} data-act="ls-freeze">
        <Snowflake aria-hidden />
        להקפיא
      </button>
      <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={run(() => set('sold'))} data-act="ls-sold">
        <BadgeCheck aria-hidden />
        {soldWord(item)}
      </button>
    </div>
  )
}

/**
 * The status of a property, to read and to change: three buttons, one of them on. From "נמכר" back to "אקטואלי" it
 * asks first; from "מוקפא" it is one press.
 */
export function ListingPicker({ item, label = 'סטטוס הנכס' }: { item: CrmItem; label?: string }) {
  const { busy, set } = useListing(item)
  const [asking, setAsking] = useState(false)
  const now = listingOf(item)
  const pick = (status: Listing) => {
    if (status === now) return
    if (status === 'active' && now === 'sold') return setAsking(true)
    void set(status)
  }
  return (
    <div className="ls-pick" data-listing={now} data-listing-of={item.id}>
      <span className="ls-pick-label" id={`ls-${item.id}`}>
        {label}
      </span>
      <div className="ls-seg" role="group" aria-labelledby={`ls-${item.id}`} aria-busy={!!busy}>
        {(['active', 'frozen', 'sold'] as Listing[]).map((status) => (
          <button key={status} type="button" className={`ls-opt is-${status}${now === status ? ' is-on' : ''}`} aria-pressed={now === status} disabled={!!busy} onClick={() => pick(status)} data-act={`ls-set-${status}`}>
            {busy === status ? '...' : listingWord(status, item)}
          </button>
        ))}
      </div>
      <Confirm
        kind="listing-back"
        open={asking}
        title="להחזיר את הנכס לאקטואלי?"
        text={`הנכס סומן כ${soldWord(item)}. אם הוא שוב מוצע, הוא יחזור לפיד של הקהילה ויוקפץ לראש.`}
        safe={`להשאיר כ${soldWord(item)}`}
        go="להחזיר לאקטואלי"
        onSafe={() => setAsking(false)}
        onGo={() => {
          setAsking(false)
          void set('active')
        }}
      />
    </div>
  )
}

/** in place of the sharing buttons of a frozen or sold property: why they are not here, and what brings them back */
export function OffFeedNote() {
  return (
    <p className="ls-off-note" data-off-note>
      {OFF_FEED_NOTE}
    </p>
  )
}

/** on the property's card in the CRM, and in its window: what is waiting, and the status itself */
export function ListingBlock({ item, inFeed }: { item: CrmItem; inFeed: boolean }) {
  const { busy, set } = useListing(item)
  if (item.kind !== 'property') return null
  return (
    <div className="ls" data-listing-block={item.id}>
      {inFeed && !item.listing && item.staleRemoveAt && (
        <div className="ls-stale" data-stale={item.id}>
          <StaleLine until={item.staleRemoveAt} />
          <p className="ls-why">הנכס לא הוקפץ 30 יום. הוא עדיין רלוונטי?</p>
          <StaleActions item={item} />
        </div>
      )}
      {item.listing === 'frozen' && item.autoRemovedAt && (
        <div className="ls-down" data-removed={item.id}>
          <p>הנכס ירד מהפיד כי לא הוקפץ. אפשר להחזיר אותו בלחיצה אחת.</p>
          <button type="button" className="btn btn-gold" disabled={!!busy} onClick={() => void set('active')} data-act="ls-return">
            <RotateCcw aria-hidden />
            {busy ? 'מחזיר...' : 'להחזיר לפיד'}
          </button>
        </div>
      )}
      <ListingPicker item={item} />
    </div>
  )
}

// ---------------------------------------------------------------- under the bell
const SEEN = 'nadlanup-listing-seen-v1'
const readSeen = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}
let seenNow = readSeen()
const waiting = new Set<() => void>()
const subscribe = (f: () => void) => {
  waiting.add(f)
  return () => void waiting.delete(f)
}
export type ListingNotice = { key: string; kind: 'stale' | 'removed'; item: CrmItem; text: string; at: number }
/** the notices the cards themselves carry: the reminder that is waiting, and a property the daily run took down */
export function noticesOf(crm: CrmItem[], inFeed: (id: string) => boolean): ListingNotice[] {
  const out: ListingNotice[] = []
  for (const item of crm) {
    if (item.kind !== 'property') continue
    const where = whereWords(item) ? `${whereWords(item)} ` : ''
    if (!item.listing && item.staleRemoveAt && inFeed(item.id)) out.push({ key: `stale:${item.id}:${item.staleRemoveAt}`, kind: 'stale', item, text: `הנכס שלך ${where}לא הוקפץ 30 יום. הוא עדיין רלוונטי?`, at: item.staleRemoveAt })
    if (item.listing === 'frozen' && item.autoRemovedAt) out.push({ key: `removed:${item.id}:${item.autoRemovedAt}`, kind: 'removed', item, text: `הנכס ${where}ירד מהפיד כי לא הוקפץ. אפשר להחזיר אותו בלחיצה אחת.`, at: item.autoRemovedAt })
  }
  return out.sort((a, b) => b.at - a.at)
}
export function useListingNotices() {
  const { crm, publishedIds } = useStore()
  const seen = useSyncExternalStore(subscribe, () => seenNow)
  const list = noticesOf(crm, (id) => !!publishedIds[id])
  const unread = list.filter((n) => !seen.includes(n.key)).length
  const markSeen = () => {
    const keys = list.map((n) => n.key)
    if (keys.every((k) => seenNow.includes(k))) return
    seenNow = [...new Set([...seenNow, ...keys])].slice(-200)
    try {
      localStorage.setItem(SEEN, JSON.stringify(seenNow))
    } catch {
      /* the browser has no room: the notices stay new */
    }
    waiting.forEach((f) => f())
  }
  return { list, unread, seen, markSeen }
}

/** the reminders at the top of the bell's window, each with its buttons */
export function ListingNotices() {
  const { list, seen } = useListingNotices()
  if (!list.length) return null
  return (
    <ul className="ls-notices" data-listing-notices>
      {list.map((n) => (
        <li key={n.key} className={seen.includes(n.key) ? '' : 'is-unread'} data-notice={n.kind} data-notice-of={n.item.id}>
          <span className={`ls-n-ico is-${n.kind}`} aria-hidden>
            {n.kind === 'stale' ? <Clock /> : <Snowflake />}
          </span>
          <div className="ls-n-main">
            <strong>{n.kind === 'stale' ? 'הנכס עדיין רלוונטי?' : 'נכס ירד מהפיד'}</strong>
            <p>{n.text}</p>
            {n.kind === 'stale' && n.item.staleRemoveAt && <StaleLine until={n.item.staleRemoveAt} />}
            {n.kind === 'stale' ? <StaleActions item={n.item} /> : <ReturnButton item={n.item} />}
          </div>
        </li>
      ))}
    </ul>
  )
}
function ReturnButton({ item }: { item: CrmItem }) {
  const { busy, set } = useListing(item)
  return (
    <div className="ls-acts">
      <button type="button" className="btn btn-gold" disabled={!!busy} onClick={() => void set('active')} data-act="ls-return">
        <RotateCcw aria-hidden />
        {busy ? 'מחזיר...' : 'להחזיר לפיד'}
      </button>
    </div>
  )
}

/** on my own post in the feed: the warning, and the one press that answers it */
export function PostStale({ sourceId, until }: { sourceId?: string; until?: number }) {
  const { crm } = useStore()
  const card = sourceId ? crm.find((c) => c.id === sourceId && c.kind === 'property') : undefined
  const at = card?.staleRemoveAt ?? until
  const { busy, still } = useListing(card)
  // the day turns over while the feed is open
  const [, tick] = useState(0)
  useEffect(() => {
    if (!at) return
    const t = window.setInterval(() => tick((n) => n + 1), 3600_000)
    return () => window.clearInterval(t)
  }, [at])
  if (!at || card?.listing) return null
  return (
    <div className="ls-post" data-post-stale>
      <StaleLine until={at} />
      {card && (
        <button type="button" className="ls-post-still" disabled={!!busy} onClick={() => void still()} data-act="ls-still">
          {busy ? 'מקפיץ...' : 'הנכס עדיין אקטואלי'}
        </button>
      )}
    </div>
  )
}
