import { kindOf } from '../config/propertyTypes'
import { dealOf } from '../config/deal'
import { cityCode } from '../config/places'
import type { CrmItem, CrmStatus } from '../data/demo'
import type { Client, ClientType } from './clients'
import { cardOfRow, serverId } from './serverCrm'
import type { Body, Row } from './serverCrm'

/** Prompt 77: a card of the CRM as the server keeps it, and back. Nothing here sends anything. */
const s = (v: unknown) => (typeof v === 'string' ? v : '')
const n = (v: unknown) => (typeof v === 'number' ? v : 0)
const list = (v: unknown) => (Array.isArray(v) ? (v as string[]) : [])
const DAY = 86_400_000
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0)
export const daysAgo = (t: number) => Math.max(0, Math.round((midnight(Date.now()) - midnight(t)) / DAY))

// ---------------------------------------------------------------- a property
const NO_NAME = 'בעל הנכס'
/** the row carries addresses only (an uploaded photo has one, prompt 101). A photo of this browser alone stays here */
const isAddress = (p: string) => /^(https?:\/\/|\/)[^\s"'<>]+$/.test(p) && p.length <= 500
const photosOf = (it: CrmItem) => it.images ?? (it.image ? [it.image] : [])
const hoodOf = (it: CrmItem) => it.neighborhood || (it.area.startsWith(it.city) ? it.area.slice(it.city.length).replace(/^\s*[-,·]?\s*/, '').trim() : '')

export function propertyBody(it: CrmItem): Body {
  const rooms = Number(it.rooms)
  return {
    title: it.title,
    deal_type: dealOf(it),
    category: it.category ?? 'home',
    property_type: kindOf({ kind: it.ptype, oldCategory: it.category, title: it.title }).kind,
    city_id: cityCode(it.city),
    city_name: it.city || it.area.split(/[,-]/)[0].trim(),
    neighborhood_name: hoodOf(it),
    street_name: it.street ?? '',
    building_no: it.houseNo ?? '',
    apartment_no: it.aptNo ?? '',
    show_building_no: !!it.showHouseNo,
    floor: it.floor ?? '',
    rooms: rooms > 0 ? rooms : null,
    sqm: it.sqm || null,
    // prompt 111, round 2: a card with no price sends none. The server refuses a rent whose price was written as 0
    price: Math.round(it.price) || null,
    parking: it.parking ?? null,
    condition: it.condition ?? '',
    urban_renewal: !!it.renewal,
    features: it.extras ?? [],
    description: it.desc ?? '',
    photos: photosOf(it).filter(isAddress),
    status: it.status,
    coop_pct: it.coopPct ?? null,
    seller_client_id: serverId('client', it.ownerId) ?? '',
    seller_name: it.client === NO_NAME ? '' : it.client,
    seller_notes: it.note,
    // prompt 92: private, the broker's own CRM only
    total_floors: it.floors ?? null,
    seller_phone: it.sellerPhone ?? '',
    source_url: it.sourceUrl ?? '',
  }
}

/** prompt 108: is the property still for sale, as the server says it (never sent back: it has a request of its own) */
export function listingOfRow(r: Record<string, unknown>): Pick<CrmItem, 'listing' | 'staleRemoveAt' | 'autoRemovedAt'> {
  const listing = r.listing_status === 'frozen' || r.listing_status === 'sold' ? r.listing_status : undefined
  return {
    listing,
    staleRemoveAt: !listing && typeof r.stale_remove_at === 'number' ? r.stale_remove_at : undefined,
    autoRemovedAt: listing === 'frozen' && typeof r.auto_removed_at === 'number' ? r.auto_removed_at : undefined,
  }
}

export function propertyFrom(r: Row, id: string, was?: CrmItem): CrmItem {
  const city = s(r.city_name)
  const hood = s(r.neighborhood_name)
  const sent = list(r.photos)
  // the photos this browser holds stay on the card, as long as the server knows of no others
  const own = was ? photosOf(was) : []
  const images = JSON.stringify(own.filter(isAddress)) === JSON.stringify(sent) ? own : sent
  const days = daysAgo(r.updated_at)
  return {
    // what only this browser knows: the photos of this device, "גם כסטורי", a street added by hand
    ...(was ?? {}),
    id,
    kind: 'property',
    title: s(r.title),
    area: hood ? `${city} - ${hood}` : city,
    city,
    neighborhood: hood || undefined,
    street: s(r.street_name) || undefined,
    houseNo: s(r.building_no) || undefined,
    aptNo: s(r.apartment_no) || undefined,
    showHouseNo: !!r.show_building_no,
    floor: s(r.floor) || undefined,
    rooms: typeof r.rooms === 'number' ? String(r.rooms) : '-',
    sqm: n(r.sqm) || undefined,
    price: n(r.price),
    deal: r.deal_type === 'rent' ? 'rent' : 'sale',
    category: (s(r.category) || 'home') as CrmItem['category'],
    ptype: s(r.property_type) || undefined,
    parking: typeof r.parking === 'number' ? r.parking : undefined,
    condition: s(r.condition) || undefined,
    renewal: !!r.urban_renewal || undefined,
    extras: list(r.features).length ? list(r.features) : undefined,
    desc: s(r.description) || undefined,
    coopPct: typeof r.coop_pct === 'number' ? r.coop_pct : undefined,
    status: (s(r.status) || 'new') as CrmStatus,
    client: s(r.seller_name) || NO_NAME,
    note: s(r.seller_notes),
    floors: n(r.total_floors) || undefined,
    sellerPhone: s(r.seller_phone) || undefined,
    sourceUrl: s(r.source_url) || undefined,
    ownerId: s(r.seller_client_id) ? cardOfRow('client', s(r.seller_client_id)) : undefined,
    updated: days === 0 ? 'עודכן היום' : days === 1 ? 'עודכן אתמול' : `עודכן לפני ${days} ימים`,
    image: images[0],
    images: images.length ? images : undefined,
    ...listingOfRow(r),
  }
}

// ---------------------------------------------------------------- a client
const looks = (t: ClientType) => t === 'buyer' || t === 'renter'
const rents = (t: ClientType) => t === 'renter' || t === 'landlord'

export function clientBody(x: Client): Body {
  return {
    name: x.name,
    phone: x.phone,
    client_type: x.type,
    deal_type: rents(x.type) ? 'rent' : x.type === 'buyer' || x.type === 'seller' ? 'sale' : '',
    property_group: x.group ?? '',
    city_id: cityCode(x.cities[0] ?? ''),
    city_name: x.cities[0] ?? '',
    cities: x.cities,
    neighborhoods: x.neighborhoods ?? [],
    streets: x.streets ?? [],
    property_types: x.kinds ?? [],
    min_rooms: (x.roomsMin ?? x.rooms) || null,
    max_rooms: (x.roomsMax ?? x.rooms) || null,
    min_budget: x.budgetMin || null,
    max_budget: Math.round(x.sum) || null,
    must_have: x.must ?? [],
    urban_renewal: !!x.renewal,
    // a buyer's own words; for whoever has a property, the line that says which one
    looking_for: looks(x.type) ? (x.wants ?? '') : x.about,
    notes: x.note,
    status: x.stage,
    exclusive: x.exclusive,
  }
}

/** The line under a name, for a client who was written on another device: the server keeps the search, not the line. */
function aboutLine(r: Row, type: ClientType) {
  if (!looks(type)) return s(r.looking_for)
  const [lo, hi] = [n(r.min_rooms), n(r.max_rooms)]
  const rooms = hi ? (lo && lo !== hi ? `${lo} עד ${hi} חדרים` : `${hi} חדרים`) : 'נכס'
  const cities = list(r.cities)
  const sum = n(r.max_budget)
  return `${rooms}${cities.length ? ` ב${cities.slice(0, 2).join(' או ב')}` : ''}${sum ? `, עד ${sum.toLocaleString('he-IL')} ₪${type === 'renter' ? ' לחודש' : ''}` : ''}`
}

export function clientFrom(r: Row, id: string, was?: Client): Client {
  const type = (s(r.client_type) || 'buyer') as ClientType
  const [lo, hi] = [n(r.min_rooms), n(r.max_rooms)]
  return {
    // what only this browser knows: the rating, the follow-up date, the two marks of a visit
    rating: 3,
    followUpDays: null,
    backToOwner: false,
    tourSet: false,
    ...(was ?? {}),
    id,
    name: s(r.name),
    type,
    phone: s(r.phone),
    about: aboutLine(r, type),
    cities: list(r.cities),
    neighborhoods: list(r.neighborhoods),
    streets: list(r.streets),
    kinds: list(r.property_types),
    group: r.property_group === 'home' || r.property_group === 'business' ? r.property_group : undefined,
    rooms: Math.round((lo + hi) / 2) || hi || lo,
    roomsMin: looks(type) && lo ? lo : undefined,
    roomsMax: looks(type) && hi ? hi : undefined,
    budgetMin: n(r.min_budget) || undefined,
    sum: n(r.max_budget),
    must: list(r.must_have),
    renewal: !!r.urban_renewal || undefined,
    wants: looks(type) ? s(r.looking_for) : undefined,
    note: s(r.notes),
    stage: (s(r.status) || 'new') as CrmStatus,
    exclusive: !!r.exclusive,
    lastDays: daysAgo(r.updated_at),
    createdDays: daysAgo(r.created_at),
    touched: r.updated_at,
  }
}
