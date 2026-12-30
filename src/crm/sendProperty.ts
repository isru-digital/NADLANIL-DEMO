import { hasRooms, kindOf, kindTitle } from '../config/propertyTypes'
import type { PropGroup } from '../config/propertyTypes'
import { dealOf } from '../config/deal'
import { formatPriceShort } from '../data/demo'
import type { CrmItem } from '../data/demo'
import { cleanDesc, descProblem } from '../config/propDesc'
import { cleanStreet, hideNumbers } from '../config/cleanAddress'
import type { Client, Match } from './clients'
import { serverId } from './serverCrm'

/**
 * "שיתוף בוואטסאפ" (24.11.2026): the broker picks a buyer of the CRM, and their own WhatsApp opens on a wa.me link
 * with a ready message: the city, the neighbourhood, the rooms, the price and a link to the property. The broker reads
 * it and sends it. Nothing is sent by the site and nothing connects to WhatsApp.
 *
 * Prompt 75: the message is a full, tidy one (every detail the card really has, and no empty line), and it goes to a
 * client or to a WhatsApp group.
 *
 * The privacy rule: the message and the link never carry the owner's name or phone, the building's number, the flat's
 * number or the card's own notes. Of the address: the street's name, the neighbourhood and the city.
 */
export type SendProp = {
  id: string
  title: string
  city: string
  hood: string
  /** '' for a property measured in square metres */
  rooms: string
  sqm?: number
  price: number
  rent: boolean
  /** prompt 111, round 2: a rent whose card has no price at all. It is not sent to a buyer until it has one */
  noPrice?: boolean
  image?: string
  /** what the card holds beyond that (prompt 75). A match of another broker has none of these */
  group?: PropGroup
  kind?: string
  /** the street's NAME only: never the building's number */
  street?: string
  floor?: string
  /** how many parking spaces (3 = three or more) */
  parking?: number
  condition?: string
  renewal?: boolean
  extras?: string[]
  /** "תיאור הנכס", as it was written on the property's form (prompt 79) */
  desc?: string
}

/** The neighbourhood of a CRM card: its own field, or what follows the city in "פתח תקווה, כפר גנים". */
const hoodOfCard = (it: CrmItem) => it.neighborhood?.trim() || (it.area.includes(',') ? it.area.split(',').slice(1).join(',').trim() : '')

/**
 * The description of the property, for the message: the broker's own words, with the privacy rule kept. No phone, and
 * no building's or flat's number of this card; words that hold the owner's name do not go at all.
 */
export function descOf(it: Pick<CrmItem, 'desc' | 'client' | 'street' | 'houseNo' | 'aptNo'>) {
  if (descProblem(it.desc ?? '', it.client) === 'name') return undefined
  const safe = (x: string) => x.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  let text = cleanDesc(it.desc)
  const street = cleanStreet(it.street)
  if (street && it.houseNo?.trim()) text = text.replace(new RegExp(`(${safe(street)})\\s+${safe(it.houseNo)}(?!\\.?\\d)`, 'g'), '$1')
  if (it.houseNo?.trim()) text = text.replace(new RegExp(`\\s*(בניין|בית)\\s+(מספר|מס'|מס׳)?\\s*${safe(it.houseNo)}(?!\\.?\\d)`, 'g'), '')
  if (it.aptNo?.trim()) text = text.replace(new RegExp(`\\s*דירה\\s+(מספר|מס'|מס׳)?\\s*${safe(it.aptNo)}(?!\\.?\\d)(?!\\s*חדר)`, 'g'), '')
  // a mark that was left hanging where a number was taken out: "הרצל,. קרובה" reads "הרצל. קרובה"
  if (text !== cleanDesc(it.desc)) text = text.replace(/[ \t]*,(?=[ \t]*[.,\n]|[ \t]*$)/g, '').replace(/[ \t]{2,}/g, ' ')
  // prompt 102: and a number that was typed with the street itself, or that the card has no field for
  return hideNumbers(text, it.street).trim() || undefined
}

export const fromCard = (it: CrmItem): SendProp => {
  const commercial = !!it.category && it.category !== 'home'
  const { group, kind } = kindOf({ kind: it.ptype, oldCategory: it.category, title: it.title })
  return {
    id: it.id,
    title: it.title,
    city: it.city,
    hood: hoodOfCard(it),
    rooms: commercial ? '' : it.rooms,
    sqm: it.sqm,
    price: it.price,
    rent: dealOf(it) === 'rent',
    noPrice: dealOf(it) === 'rent' && !(it.price > 0),
    image: it.image,
    group,
    kind,
    // the name of the street alone: a number written into it stays on the broker's own card
    street: cleanStreet(it.street) || undefined,
    floor: it.floor?.trim() || undefined,
    parking: it.parking || undefined,
    condition: it.condition?.trim() || undefined,
    renewal: !!it.renewal,
    extras: (it.extras ?? []).map((x) => x.trim()).filter(Boolean),
    desc: descOf(it),
  }
}

export const fromMatch = (m: Match): SendProp => ({ id: m.id, title: m.title, city: m.city, hood: '', rooms: String(m.rooms), price: m.sum, rent: !!m.rent })

export const priceWords = (p: Pick<SendProp, 'price' | 'rent'>) => (p.rent ? `${p.price.toLocaleString('he-IL')} ₪ לחודש` : formatPriceShort(p.price))

export const BUYER_PATH = '/n/p'

/** The page the buyer opens: the property, and the name of the broker who sent it. Nothing of the owner. */
export function buyerLink(p: SendProp, by?: { name: string }) {
  const q = new URLSearchParams({ t: p.title, c: p.city, p: String(p.price) })
  if (p.hood) q.set('h', p.hood)
  if (p.rooms) q.set('r', p.rooms)
  else if (p.sqm) q.set('s', String(p.sqm))
  if (p.rent) q.set('m', '1')
  // only a picture of the demo's own folder: an uploaded photo is too big for a link
  if (p.image && /^img\/[\w.-]+$/.test(p.image)) q.set('i', p.image)
  if (by?.name) q.set('n', by.name.slice(0, 60))
  return `${location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}${BUYER_PATH}?${q.toString()}`
}

/**
 * The short address of a property, for the picture card WhatsApp draws from a link: https://nadlanup.co.il/p/:id.
 * Only a property that is kept on the server has one (prompt 77). A property of the demo, one that is still only in
 * this browser, and another broker's match have none, and their message carries no link at all: the long address of
 * the buyer's page (`buyerLink`, with the details inside it) is ugly in a chat, so it stays out.
 */
export const SHORT_LINK_BASE = 'https://nadlanup.co.il/p/'
export function shortLink(p: SendProp): string | null {
  const id = serverId('property', p.id)
  return id ? SHORT_LINK_BASE + id : null
}
/** the link a message ends with: only the short one, or none */
export const linkFor = (p: SendProp) => shortLink(p) ?? ''

/** "רון" of "רון ומיכל ק.", and nothing for "משפחת אבירם" (the greeting then has no name). */
export const firstName = (name: string) => {
  const w = name.trim().split(/\s+/)[0] ?? ''
  return w === 'משפחת' || w.length < 2 ? '' : w
}

const NAMED_STREET = /^(רחוב|רח'|רח׳|שדרות|שד'|שד׳|שדרת|סמטת|סמטה|דרך|כיכר|ככר|מעלה|מעלות|נתיב|טיילת|מבוא|משעול|גשר|מעבר|שביל)\s/
const price = (n: number) => n.toLocaleString('en-US')

/** "דירת 4 חדרים למכירה", "משרד 120 מ"ר להשכרה". A match of another broker has its own title */
export function headline(p: SendProp) {
  const deal = p.rent ? 'להשכרה' : 'למכירה'
  if (!p.group || !p.kind) return `${hideNumbers(p.title, p.street) || 'נכס'} ${deal}`
  return `${kindTitle(p.group, p.kind, { rooms: Number(p.rooms) || null, sqm: p.sqm ?? null })} ${deal}`
}
/** "רח' הרצל, שכונת נווה עוז, פתח תקווה": only what the card has */
export function placeLine(p: SendProp) {
  // the last gate before a buyer (prompt 102): whatever was handed in, no building's or flat's number passes here
  const name = cleanStreet(p.street)
  const street = name ? (NAMED_STREET.test(name + ' ') ? name : `רח' ${name}`) : ''
  const hood = p.hood ? (/^(שכונת|שכונה)\s/.test(p.hood) ? p.hood : `שכונת ${p.hood}`) : ''
  return [street, hood, p.city].filter(Boolean).join(', ')
}
const floorWords = (f: string) => (/קומה|קרקע|מרתף|גג/.test(f) ? f : `קומה ${f}`)
const parkingWords = (n: number) => (n === 1 ? 'חניה אחת' : n === 2 ? '2 חניות' : '3 חניות או יותר')

/** The details of the property, a line for each thing the card has. Never an empty line, never "לא צוין" */
export function detailLines(p: SendProp) {
  const rooms = p.rooms && (!p.group || !p.kind || hasRooms(p.group, p.kind)) ? `${p.rooms} חדרים` : ''
  const size = [rooms, p.sqm ? `${p.sqm} מ"ר` : '', p.floor ? floorWords(p.floor) : ''].filter(Boolean).join(' · ')
  // parking has a line of its own, so it is not said again among the rest
  const extras = (p.extras ?? []).filter((x) => !(p.parking && /^חני(ה|ות)$/.test(x)))
  return [
    `🏠 *${headline(p)}*`,
    `📍 ${placeLine(p)}`,
    ...(size ? [`📐 ${size}`] : []),
    ...(p.parking ? [`🚗 ${parkingWords(p.parking)}`] : []),
    ...(p.condition ? [`✨ ${p.condition}`] : []),
    ...(p.renewal ? ['🏗️ התחדשות עירונית (תמ"א 38 / פינוי בינוי)'] : []),
    ...(extras.length ? [`✅ ${extras.join(' · ')}`] : []),
    // a post can keep its price to itself: then no line, never "0 ₪"
    ...(p.price > 0 ? [`💰 *${price(p.price)} ₪${p.rent ? ' לחודש' : ''}*`] : []),
  ]
}

export type SendMode = 'client' | 'group'

/**
 * The message as it is read in WhatsApp (*...* is bold there).
 *  - to a client: a greeting by the first name, or with no name when none was picked. Prompt 102: this is the ONE text
 *    a buyer gets, from the CRM, from "וואטסאפ" on a post and from "שיתוף לקונה" in the feed (community/shareText.ts).
 *    The description is not a part of it: it waits on the page the link opens;
 *  - to a group: no name, and the broker's own name at the end, for whoever wants details.
 */
export function messageFor(p: SendProp, o: { mode: SendMode; name?: string; me?: string; link?: string }) {
  const first = o.name ? firstName(o.name) : ''
  const head = o.mode === 'group' ? [`נכס חדש ${p.rent ? 'להשכרה' : 'למכירה'}:`] : [first ? `היי ${first} 👋` : 'היי 👋', 'מצאתי נכס שנראה לי מתאים בדיוק למה שחיפשת:']
  return [
    ...head,
    '',
    ...detailLines(p),
    ...(o.mode === 'group' && p.desc ? ['', p.desc] : []),
    ...(o.link ? ['', `לפרטים ותמונות: ${o.link}`] : []),
    ...(o.mode === 'group' && o.me ? ['', `לפרטים ותיאום: ${o.me}`] : []),
  ].join('\n')
}

/**
 * The broker's own WhatsApp, on the buyer's chat with the message written. With no phone (a group, or a name that
 * was only typed) the link has no number, and WhatsApp asks the broker to pick any chat or group.
 * api.whatsapp.com/send and not wa.me: on an iPhone the redirect of wa.me breaks the emojis of the message.
 */
export function waLink(phone: string, text: string) {
  const digits = phone.replace(/\D/g, '').replace(/^0/, '972')
  return `https://api.whatsapp.com/send?${digits.length >= 11 ? `phone=${digits}&` : ''}text=${encodeURIComponent(text)}`
}
