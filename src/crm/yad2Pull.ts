import { rentTooHigh } from '../config/priceLimits'
import { call } from '../auth/session'
import { parseYad2 } from '../green/yad2'
import { extraWords, knownCities } from '../green/whatsapp'
import { closestKind } from '../config/propertyTypes'
import { clearMatch } from '../config/places'
import type { Row } from './serverCrm'

/**
 * Prompt 107: how the details of an ad on Yad2 are brought, in one place. "ייבוא מיד 2" of the CRM (Yad2Import) and
 * the same block in the form that publishes a property from the community's feed (Yad2Fill) both read through here,
 * so the two always bring the same details from the same ad.
 *
 * Two sources give the same `Brought`: the text a broker pasted (read in this browser, nothing is asked of anyone),
 * and the ad behind a link (read by the server, POST /api/crm/properties/yad2-fetch). Never a picture, never the
 * advertiser: a phone number in pasted text is kept apart, and reaches nothing by itself.
 */
export type Form = {
  deal: 'sale' | 'rent'
  category: 'home' | 'business'
  ptype: string
  city: string
  hood: string
  street: string
  houseNo: string
  rooms: string
  floor: string
  floors: string
  sqm: string
  price: string
  /** prompt 111: the ad's monthly rent was above the ceiling of its group, so it was not filled in */
  priceDropped?: number
  parking: number | null
  renewal: boolean
  extras: string[]
  desc: string
}
/** what a source of details gives: the form, and the phone numbers that were kept out of it */
export type Brought = { form: Form; phones: string[] }
export type Key = 'city' | 'hood' | 'street' | 'rooms' | 'floor' | 'sqm' | 'price' | 'extras' | 'desc'

export const EMPTY: Form = { deal: 'sale', category: 'home', ptype: 'דירה', city: '', hood: '', street: '', houseNo: '', rooms: '', floor: '', floors: '', sqm: '', price: '', parking: null, renewal: false, extras: [], desc: '' }
export const PARTS: [Key, string][] = [
  ['city', 'עיר'],
  ['hood', 'שכונה'],
  ['street', 'רחוב'],
  ['rooms', 'חדרים'],
  ['floor', 'קומה'],
  ['sqm', 'מ"ר'],
  ['price', 'מחיר'],
  ['extras', 'תוספות'],
  ['desc', 'תיאור'],
]

export const digits = (s: string) => s.replace(/[^\d.]/g, '')
export const numOf = (s: string) => Number(digits(s)) || 0

/**
 * Prompt 111: a monthly rent above the ceiling of its group is most likely a zero too many. It is not filled in: the
 * price is left empty and marked, and every other detail stays as it was read. Both sources pass through here.
 */
const capRent = (b: Brought): Brought => (rentTooHigh(b.form.deal, b.form.category, numOf(b.form.price)) ? { ...b, form: { ...b.form, price: '', priceDropped: numOf(b.form.price) } } : b)

/** the first source: the text the broker pasted */
export function bring(text: string): Brought {
  const ad = parseYad2(text)
  const group = ad.business ? 'business' : 'home'
  return capRent({
    form: {
      deal: ad.deal,
      category: group,
      ptype: closestKind(group, text),
      city: ad.city,
      hood: ad.hood,
      street: ad.street,
      houseNo: ad.houseNo,
      rooms: ad.rooms ? String(ad.rooms) : '',
      floor: ad.floor,
      floors: ad.floors ? String(ad.floors) : '',
      sqm: ad.sqm ? String(ad.sqm) : '',
      price: ad.price ? String(ad.price) : '',
      parking: ad.parking === null ? null : Math.min(ad.parking, 3),
      renewal: ad.renewal,
      extras: ad.extras,
      desc: ad.about,
    },
    phones: ad.phones,
  })
}

export const has = (f: Form, k: Key) => (k === 'extras' ? f.extras.length > 0 : k === 'rooms' || k === 'sqm' || k === 'price' ? numOf(f[k]) > 0 : !!f[k].trim())
/** how many details of a property were read, the description aside: free words alone are not an ad */
export const details = (b: Brought) => PARTS.filter(([k]) => k !== 'desc' && has(b.form, k)).length

/** Prompt 98: what the server brings from the ad behind a link: facts of the property only (never the advertiser, never a picture) */
export type FetchedAd = { deal_type: 'sale' | 'rent'; category: 'home' | 'business'; property_type: string; city_name: string; neighborhood_name: string; street_name: string; rooms: number | null; sqm: number | null; price: number | null; floor: string; total_floors: number | null; parking: number | null; features: string[]; description: string }
export type FetchReply = { ok?: boolean; reason?: string; error?: string; diag?: string; source_url?: string; ad?: FetchedAd; text?: string; duplicate?: Row | null }
/** the second source of details: the ad the server read. What the CRM has no switch for is kept as a line of the description. */
export function fromAd(a: FetchedAd): Brought {
  const group = a.category === 'business' ? 'business' : 'home'
  const features = Array.isArray(a.features) ? a.features.filter((f) => typeof f === 'string') : []
  const other = features.filter((f) => !extraWords.some(([re]) => re.test(f)))
  return capRent({
    form: {
      deal: a.deal_type === 'rent' ? 'rent' : 'sale',
      category: group,
      ptype: closestKind(group, a.property_type),
      city: clearMatch(knownCities, a.city_name ?? '') ?? (a.city_name ?? ''),
      hood: a.neighborhood_name ?? '',
      street: a.street_name ?? '',
      houseNo: '',
      rooms: a.rooms ? String(a.rooms) : '',
      floor: a.floor ?? '',
      floors: a.total_floors ? String(a.total_floors) : '',
      sqm: a.sqm ? String(a.sqm) : '',
      price: a.price ? String(a.price) : '',
      parking: a.parking === null || a.parking === undefined ? null : Math.min(a.parking, 3),
      renewal: false,
      extras: extraWords.filter(([re, label]) => label !== 'חניה' && features.some((f) => re.test(f))).map(([, label]) => label),
      desc: [a.description ?? '', other.length ? `עוד בנכס: ${other.join(', ')}` : ''].filter(Boolean).join('\n').slice(0, 2000),
    },
    phones: [],
  })
}

/** One asking of the server for the ad behind a link. Each one costs money: whoever calls sees to it that a link is asked for once. */
export const askAd = (url: string, force: boolean, signal: AbortSignal) => call<FetchReply>('/api/crm/properties/yad2-fetch', { method: 'POST', body: { url, ...(force ? { force: true } : {}) }, signal })

/** What a good answer of the server brought, or null when there is no property in it. */
export function broughtOf(d: FetchReply): Brought | null {
  const got = d.ad ? fromAd(d.ad) : typeof d.text === 'string' ? bring(d.text) : null
  // the words of a whole page are not a description: only its details are taken
  if (got && !d.ad) got.form.desc = ''
  return got && details(got) > 0 ? got : null
}

/** the short code of the server for a bringing that failed (BD-402, BD-TIMEOUT...), or '' */
export const diagOf = (d: FetchReply) => (typeof d.diag === 'string' && /^BD-[A-Z0-9-]{1,20}$/.test(d.diag) ? d.diag : '')
