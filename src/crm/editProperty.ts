import { brokerById } from '../data/demo'
import type { CommunityItem, CrmItem } from '../data/demo'
import { CURRENT_BROKER_ID } from '../config'
import { dealOf } from '../config/deal'
import { allExtras } from '../green/whatsapp'
import { cardToItem, emptyDraft, missOf } from '../green/PropertyFields'
import type { Draft, Miss } from '../green/PropertyFields'
import { postOf } from '../owner/OwnerPublish'
import { cardKind, categoryOf, commercialExtras } from './categories'

/**
 * Prompt 54 (16.12.2026): a property that is already in the CRM opens in the very form it was added with, filled, and
 * what was changed there goes back to the same card. Only what was really changed is written: a card that came from the
 * demo or from an ad keeps its floor, its own words and everything the form has no field for.
 */

/** the neighbourhood inside "פתח תקווה - כפר גנים" or "חולון, סוקולוב", for a card from before the field existed */
const hoodOf = (item: CrmItem) => {
  if (item.neighborhood) return item.neighborhood
  const rest = item.area.startsWith(item.city) ? item.area.slice(item.city.length) : item.area
  return rest.replace(/^\s*[-,·]?\s*/, '').trim()
}
const NO_NAME = 'בעל הנכס'

export function itemToDraft(item: CrmItem): Draft {
  const category = categoryOf(item)
  const known: string[] = category === 'business' ? commercialExtras : allExtras
  // the note starts with the extras when the card was saved by the form: the box shows what comes after them
  const words = (item.extras ?? []).join(', ')
  const notes = words && item.note.startsWith(words) ? item.note.slice(words.length).replace(/^\n/, '') : item.note
  return {
    ...emptyDraft,
    kind: 'property',
    city: item.city,
    hood: hoodOf(item),
    street: item.street ?? '',
    houseNo: item.houseNo ?? '',
    aptNo: item.aptNo ?? '',
    placeManual: item.placeManual ?? [],
    showHouseNo: !!item.showHouseNo,
    category,
    ptype: cardKind(item),
    deal: dealOf(item),
    rooms: item.rooms === '-' ? '' : item.rooms,
    sqm: item.sqm ? String(item.sqm) : '',
    price: item.price ? String(item.price) : '',
    coopPct: item.coopPct ?? null,
    parking: item.parking ?? null,
    renewal: !!item.renewal,
    condition: item.condition ?? '',
    extras: (item.extras ?? []).filter((x) => known.includes(x)),
    asStory: !!item.asStory,
    notes,
    desc: item.desc ?? '',
  }
}
export const photosOf = (item: CrmItem) => item.images ?? (item.image ? [item.image] : [])
/** the owner's name as the form shows it: empty when none was ever written */
export const ownerNameOf = (item: CrmItem) => (item.client === NO_NAME ? '' : item.client)
/** the title the form gives by itself; a card whose title is this one keeps following its details */
export const autoTitle = (card: Draft) => cardToItem(card, '', []).title

/** what stops the edit from being saved. What the card never had (an older card with no fee) does not stop it. */
export function editMiss(item: CrmItem, card: Draft, owner: string, photos: string[]): Miss | null {
  const now = missOf(card, owner, photos)
  if (!now) return null
  const before: Miss = missOf(itemToDraft(item), ownerNameOf(item), photosOf(item)) ?? {}
  const miss: Miss = { ...now }
  if (before.coop && card.coopPct === null) miss.coop = false
  if (before.hood && card.city === item.city) miss.hood = false
  // prompt 87: a street the card was already saved with stays, as long as its city, neighbourhood and street were not touched
  const was = itemToDraft(item)
  if (before.street && card.street === was.street && card.hood === was.hood && card.city === was.city) miss.street = false
  return Object.values(miss).some(Boolean) ? miss : null
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/** the fields of `next` that are not as they were in `was` */
function changes<T extends object>(was: T, next: T, skip: string[] = []): Partial<T> {
  const keys = [...new Set([...Object.keys(was), ...Object.keys(next)])] as (keyof T)[]
  return Object.fromEntries(keys.filter((k) => !skip.includes(k as string) && !same(was[k], next[k])).map((k) => [k, next[k]])) as Partial<T>
}

/** the card's changes, and only they, as the form gives them */
export function editPatch(item: CrmItem, card: Draft, owner: string, photos: string[], title: string): Partial<CrmItem> {
  const was = cardToItem(itemToDraft(item), ownerNameOf(item), photosOf(item))
  const next = cardToItem(card, owner, photos)
  const patch = changes(was, next, ['id', 'status', 'updated', 'title'])
  const words = title.trim() || next.title
  if (words !== item.title) patch.title = words
  return patch
}

/**
 * The post that came from this card says the same thing after an edit: what was changed on the card changes there too,
 * and nothing else. What the broker wrote or hid by hand when the post went up stays as it is. The owner's name and the
 * internal notes are not part of a post, so they can never arrive there from here.
 */
export function postFollows(item: CrmItem, patch: Partial<CrmItem>): (post: CommunityItem) => CommunityItem {
  const me = brokerById(CURRENT_BROKER_ID).id
  const was = postOf(item, me)
  const next = postOf({ ...item, ...patch }, me)
  // prompt 63: a new price on a property that is in the community is news: the card says "עודכן מחיר" and goes up
  const repriced = !!was.property && !!next.property && was.property.price !== next.property.price && next.property.price > 0
  const now = Date.now()
  return (post) => ({
    ...post,
    ...(repriced && post.property && post.property.price !== next.property!.price ? { priceUpdatedAt: now, bumpedAt: now } : {}),
    city: was.city === next.city ? post.city : next.city,
    title: post.title === was.title ? next.title : post.title,
    desc: was.desc === next.desc ? post.desc : next.desc,
    // a picture that was in this browser only never reached the post: the one that is on the server now does
    image: !post.hidePhotos && (post.image === was.image || (!post.image && was.image?.startsWith('data:'))) ? next.image : post.image,
    property: post.property && was.property && next.property ? { ...post.property, ...changes(was.property, next.property) } : post.property,
  })
}
