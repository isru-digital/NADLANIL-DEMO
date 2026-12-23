import type { CommunityItem } from '../data/demo'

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
const streetName = (v: string | undefined) =>
  word(
    (v ?? '')
      .replace(/\d+\s*[א-ת]?(?=[\s,]|$)/g, ' ')
      .replace(/\d+/g, ' ')
      .replace(/[,;]+/g, ' ')
      .replace(/(^|\s)(דירה|דירת|בניין|בנין|כניסה|קומה|מספר|מס'?)(?=\s|$)/g, ' '),
    80,
  )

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
/** the four marks a buyer asks about first, and only those the property has */
export function mainExtras(p: SharedProperty) {
  const has = (re: RegExp) => p.extras.some((x) => re.test(x))
  return [p.elevator || has(/מעלית/) ? 'מעלית' : '', p.parking > 0 || has(/חני/) ? 'חניה' : '', has(/מרפסת/) ? 'מרפסת' : '', has(/ממ"?ד/) ? 'ממ"ד' : ''].filter(Boolean)
}

/**
 * The message a broker sends to a buyer, ready to be changed before it goes. A line with nothing to say is left out.
 * `link` is the broker's own link; with none (the demo) the line of the link is left out too.
 */
export function buyerMessage(p: SharedProperty, o: { link?: string; name?: string }) {
  const place = `${p.type || 'נכס'}${p.city ? ` ב${p.city}` : ''}${p.neighborhood ? `, ${p.neighborhood}` : ''}${p.street ? ` (${p.street})` : ''}`
  const price = priceLine(p)
  const top = ['היי, יכול להיות שמצאתי לך נכס שיתאים לך:', place, sizeLine(p), mainExtras(p).join(', '), price ? `מחיר: ${price}` : ''].filter(Boolean)
  const link = o.link ? [`${p.photos.length ? 'לצפייה בפרטים ובתמונות' : 'לצפייה בפרטים'}: ${o.link}`] : []
  const end = ['אם זה יכול לעניין אותך, אשמח לשמוע ממך.', (o.name ?? '').trim()].filter(Boolean)
  return [top.join('\n'), ...link, end.join('\n')].join('\n\n')
}

/** WhatsApp with the message written and no number: the broker picks the buyer and presses send */
export const waShare = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`
/** WhatsApp on the chat with the broker who sent the link */
export const waTo = (phone972: string, text: string) => `https://wa.me/${phone972}?text=${encodeURIComponent(text)}`
