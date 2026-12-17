import { ArrowRight, Check, Home, Inbox, MapPin } from 'lucide-react'
import { CURRENT_BROKER_ID, asset } from '../config'
import { dealOf } from '../config/deal'
import { hasRooms, kindOf } from '../config/propertyTypes'
import { propPriceShort } from '../data/demo'
import type { CommunityItem, CrmItem } from '../data/demo'
import { addressLine, streetOf } from '../community/place'
import { allExtras } from '../green/whatsapp'
import { CONDITIONS, emptyDraft } from '../green/PropertyFields'
import type { Draft } from '../green/PropertyFields'
import { commercialBody, commercialExtras } from './categories'
import '../styles/from-post.css'

/**
 * Prompt 64 (17.12.2026): "למלא ממודעה שפרסמתי ב-NadlanUP". A broker who already put a property up in the community
 * opens a full CRM card for it in one tap. Only the broker's own posts are offered, never another broker's, and only
 * those that have no card in the CRM yet. Nothing is sent anywhere: the post is read from this browser.
 */

/** my own properties in the community that are not in my CRM yet */
export const myPostsForCard = (items: CommunityItem[], crm: CrmItem[]) =>
  items.filter((it) => it.authorId === CURRENT_BROKER_ID && !!it.property && !it.property.sample && !(it.sourceId && crm.some((c) => c.id === it.sourceId)))

/** the fixed line a post gets when it has no words of its own: not a description */
const FIXED = /^נכס חדש אצלי\./

/** the neighbourhood inside a saved area: "רמת גן - ליד הבורסה", "חולון, סוקולוב" */
const hoodOf = (area: string, city: string) => {
  const place = area.split(' · ')[0].trim()
  if (!place || place === city) return ''
  const rest = city && place.startsWith(city) ? place.slice(city.length) : place
  return rest.replace(/^\s*[-,·]?\s*/, '').trim()
}

export type FromPost = { draft: Draft; photos: string[]; title: string; filled: string[] }

/** a post of mine, as the new property card: what the post does not say keeps the card's empty value */
export function postToDraft(item: CommunityItem): FromPost {
  const p = item.property!
  const { group, kind } = kindOf({ group: p.group, kind: p.kind, title: item.title })
  const known = group === 'business' ? commercialExtras : allExtras
  // "משופצת" is no longer an extra (prompt 60): it says the property's condition
  const said = p.extra ?? []
  const renovated = said.some((x) => /משופצ|משופץ/.test(x))
  let extras = said.filter((x) => known.includes(x) && !/משופצ|משופץ/.test(x))
  if (p.elevator && known.includes('מעלית') && !extras.includes('מעלית')) extras = [...extras, 'מעלית']
  let parking: number | null = p.parking == null ? null : Math.min(p.parking, 3)
  // a home's parking is a number on the card, not an extra
  if (group === 'home' && extras.includes('חניה')) {
    parking = parking ?? 1
    extras = extras.filter((x) => x !== 'חניה')
  }
  const hood = hoodOf(p.area, item.city)
  const words = item.desc?.trim() || (item.body && !FIXED.test(item.body) && item.body !== commercialBody ? item.body.trim() : '')
  const rooms = hasRooms(group, kind) && p.rooms && p.rooms !== '-' ? p.rooms : ''
  const draft: Draft = {
    ...emptyDraft,
    kind: 'property',
    category: group,
    ptype: kind,
    city: item.city,
    hood,
    street: p.street ?? '',
    houseNo: p.houseNo ?? '',
    // the building's number was shown in the community: it stays shown
    showHouseNo: !!p.houseNo,
    deal: dealOf(p),
    rooms,
    sqm: p.sqm ? String(p.sqm) : '',
    price: p.price > 0 ? String(p.price) : '',
    coopPct: p.coopPct ?? null,
    parking,
    renewal: !!p.renewal,
    condition: renovated && CONDITIONS.includes('משופץ') ? 'משופץ' : '',
    extras,
    // the floor has no field on the card: it is kept in the card's own note
    notes: p.floor ? `קומה ${p.floor}` : '',
    desc: words,
  }
  const photos = p.images?.length ? p.images : item.image ? [item.image] : []
  const filled = [
    'כותרת',
    'עיר',
    ...(hood ? ['שכונה'] : []),
    ...(p.street ? ['רחוב'] : []),
    'סוג עסקה',
    'סוג נכס',
    ...(draft.price ? ['מחיר'] : []),
    ...(rooms ? ['חדרים'] : []),
    ...(draft.sqm ? ['שטח'] : []),
    ...(p.floor ? ['קומה'] : []),
    ...(parking != null ? ['חניה'] : []),
    ...(draft.condition ? ['מצב הנכס'] : []),
    ...(extras.length ? ['תוספות'] : []),
    ...(words ? ['תיאור'] : []),
    ...(photos.length ? [photos.length === 1 ? 'תמונה' : `${photos.length} תמונות`] : []),
  ]
  return { draft, photos, title: item.title ?? '', filled }
}

/** the list of my posts to fill the card from, or a short word when there is none */
export function MyPostPicker({ posts, onPick, onBack }: { posts: CommunityItem[]; onPick: (post: CommunityItem) => void; onBack: () => void }) {
  return (
    <div className="ga-paste fmp" data-panel="nadlanup">
      <div className="fmp-head">
        <b>המודעות שפרסמת ב-NadlanUP</b>
        <span>בוחרים מודעה, והטופס מתמלא ממנה. רק מודעות שלך, שעוד אין להן כרטיס ב-CRM.</span>
      </div>
      {posts.length ? (
        <ul className="fmp-list" aria-label="המודעות שלי ב-NadlanUP">
          {posts.map((it) => {
            const p = it.property!
            const photo = p.images?.[0] ?? it.image
            const place = addressLine({ street: streetOf(p), area: p.area, city: it.city })
            return (
              <li key={it.id}>
                <button type="button" className="fmp-row" onClick={() => onPick(it)} data-from-post={it.id}>
                  <span className="fmp-thumb" aria-hidden>
                    {photo ? <img src={asset(photo)} alt="" loading="lazy" /> : <Home />}
                  </span>
                  <span className="fmp-text">
                    <b>{it.title}</b>
                    <small>
                      <MapPin aria-hidden /> <span data-place>{place}</span>
                    </small>
                    {p.price > 0 && (
                      <strong className="num" data-price>
                        {propPriceShort(p)}
                      </strong>
                    )}
                  </span>
                  <span className="fmp-go">
                    <Check aria-hidden /> למלא
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="fmp-empty" role="status" data-empty>
          <Inbox aria-hidden />
          <span>
            <b>אין כרגע מודעה שלך ב-NadlanUP שעוד אין לה כרטיס ב-CRM.</b>
            כל נכס שתפרסם בקהילה יופיע כאן. בינתיים אפשר למלא את הטופס בעצמך.
          </span>
        </p>
      )}
      <div className="ga-paste-row">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack} data-act="post-back">
          <ArrowRight aria-hidden /> חזרה לטופס
        </button>
      </div>
    </div>
  )
}
