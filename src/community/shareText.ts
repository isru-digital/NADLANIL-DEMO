import type { CommunityItem } from '../data/demo'
import { cleanStreet } from '../config/cleanAddress'
import { kindOf } from '../config/propertyTypes'
import { messageFor, waLink } from '../crm/sendProperty'
import type { SendProp } from '../crm/sendProperty'

/**
 * Prompt 90 (23.12.2026): "שיתוף לקונה". What a buyer may be told about a property of the community: the closed
 * list the server gives (server/src/shares.js). The message and the buyer's page are built from these fields alone.
 * The post's own words, the fee of the cooperation, the broker who published it, an owner and a building's or a
 * flat's number are never among them, so they cannot reach a buyer by mistake.
 */
export type SharedProperty = {
  deal: 'sale' | 'rent'
  group: 'home' | 'business'
  type: string
  city: string
  neighborhood: string
  /** the street's name alone */
  street: string
  rooms: number | null
  sqm: number | null
  floor: string
  parking: number
  elevator: boolean
  renewal: boolean
  extras: string[]
  /** null when its writer does not show the price */
  price: number | null
  photos: string[]
}
/** the broker who sends the link: the name as it shows in the community, and the phone as 9725XXXXXXXX (or none) */
export type Sharer = { name: string; phone: string }
export type ShareAnswer = { token: string; buyerUrl: string; ogUrl: string; property: SharedProperty; sharer: Sharer }

/** the same rule as the server's: a short word with nothing of a fee, a phone or a person in it */
const LEAK = /[%/@\\<>]|\d{5,}|עמל|שת"?פ|שיתוף|מוכר|בעלים|בעל ה|טלפון|נייד|מתווך|סוכן/
const word = (v: string | undefined, max: number) => {
  const s = (v ?? '').replace(/\s+/g, ' ').trim()
  return s && s.length <= max && !LEAK.test(s) ? s : ''
}
const plainWord = (v: string | undefined, max: number) => {
  const s = word(v, max)
  return /\d/.test(s) ? '' : s
}
const streetName = (v: string | undefined) => word(cleanStreet(v), 80)

/**
 * The same closed list out of a card of the feed, for the presentation of the demo only (nobody is signed in, and
 * no link is made). A real broker's list always comes from the server.
 */
export function fromItem(item: CommunityItem): SharedProperty | null {
  const p = item.property
  if (!p) return null
  const rooms = parseFloat(p.rooms)
  const hood = p.area.split(' - ')[1]?.split(' · ')[0].trim() ?? ''
  const photos = [...new Set([...(p.images ?? []), item.image ?? ''])].filter((x) => /^(https:\/\/|\/)/.test(x)).slice(0, 12)
  return {
    deal: p.deal === 'rent' ? 'rent' : 'sale',
    group: p.group === 'business' ? 'business' : 'home',
    type: plainWord(p.kind, 40),
    city: word(item.city, 40),
    neighborhood: word(hood, 80),
    // the street's name: the building's number of the card (houseNo) is never read here
    street: streetName(p.street),
    rooms: Number.isFinite(rooms) && rooms > 0 ? rooms : null,
    sqm: p.sqm && p.sqm > 0 ? p.sqm : null,
    floor: word(p.floor, 20),
    parking: p.parking && p.parking > 0 ? p.parking : 0,
    elevator: !!p.elevator,
    renewal: !!p.renewal,
    extras: [...new Set((p.extra ?? []).map((t) => plainWord(t, 30)).filter(Boolean))].slice(0, 10),
    price: p.showPrice !== false && p.price > 0 ? p.price : null,
    photos,
  }
}

const num = (n: number) => n.toLocaleString('he-IL')
export const priceLine = (p: Pick<SharedProperty, 'price' | 'deal'>) => (p.price ? `${num(p.price)} ₪${p.deal === 'rent' ? ' לחודש' : ''}` : '')
/** the property in one line: "דירה 4 חדרים בחיפה, נווה שאנן" */
export function headline(p: SharedProperty) {
  const what = [p.type || 'נכס', p.rooms ? `${p.rooms} חדרים` : ''].filter(Boolean).join(' ')
  const where = [p.city ? `ב${p.city}` : '', p.neighborhood].filter(Boolean).join(', ')
  return `${what}${where ? ' ' + where : ''}`
}
/** "4 חדרים | 98 מ"ר | קומה 3": only what there is */
export const sizeLine = (p: SharedProperty, by = ' | ') => [p.rooms ? `${p.rooms} חדרים` : '', p.sqm ? `${num(p.sqm)} מ"ר` : '', p.floor ? `קומה ${p.floor}` : ''].filter(Boolean).join(by)
/** the property of a post, as the one message to a buyer reads it (crm/sendProperty.ts) */
function asSent(p: SharedProperty): SendProp {
  const { group, kind } = kindOf({ group: p.group, kind: p.type, title: p.type })
  // a post keeps "משופצת" among its marks: in the message the condition has a line of its own
  const condition = p.extras.find((x) => /^משופ[צץ]/.test(x))
  const extras = p.extras.filter((x) => x !== condition)
  return {
    id: '',
    title: headline(p),
    city: p.city,
    hood: p.neighborhood,
    rooms: p.rooms ? String(p.rooms) : '',
    sqm: p.sqm ?? undefined,
    price: p.price ?? 0,
    rent: p.deal === 'rent',
    group,
    kind: p.type ? kind : undefined,
    street: p.street,
    floor: p.floor || undefined,
    parking: p.parking || undefined,
    condition,
    renewal: p.renewal,
    extras: p.elevator && !extras.includes('מעלית') ? ['מעלית', ...extras] : extras,
  }
}

/**
 * The message a broker sends to a buyer, ready to be changed before it goes. Prompt 102: the very same text the CRM
 * writes (`messageFor`), so a buyer reads one style wherever the broker pressed. A line with nothing to say is left
 * out; `link` is the broker's own link, and with none (the demo) its line is left out too.
 */
export const buyerMessage = (p: SharedProperty, o: { link?: string }) => messageFor(asSent(p), { mode: 'client', link: o.link })

/** WhatsApp with the message written and no number: the broker picks the buyer and presses send */
export const waShare = (text: string) => waLink('', text)
/** WhatsApp on the chat with the broker who sent the link */
export const waTo = (phone972: string, text: string) => `https://wa.me/${phone972}?text=${encodeURIComponent(text)}`
