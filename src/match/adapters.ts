/**
 * FROM WHAT IS SAVED TODAY TO WHAT THE ENGINE READS (prompt 113). Four sources, as they are kept now:
 *   a property of the CRM (CrmItem, kind 'property')      -> MatchProperty
 *   a property published in the community (CommunityItem)  -> MatchProperty
 *   a buyer or a renter of the CRM (Client, or CrmItem of kind 'client' with a search) -> MatchSearch
 *   a request in the community (CommunityItem with a search) -> MatchSearch
 *
 * Nothing saved is changed or rewritten: an older record is only READ in the closest way. What had to be guessed is
 * said in `flags` (DEAL_GUESSED, HOOD_CITY_UNKNOWN, STREET_CITY_UNKNOWN), and the engine carries the flags into its result.
 * Not wired to any screen yet (prompt 114).
 */
import { dealOf, searchDeal } from '../config/deal'
import { CFG } from '../config/match'
import { NEIGHBOR_HOODS } from '../config/neighborHoods'
import { kindOf, searchGroup, isKind } from '../config/propertyTypes'
import type { PropGroup } from '../config/propertyTypes'
import type { CommunityItem, CrmItem, SearchSpec } from '../data/demo'
import type { Client } from '../crm/clients'
import { placeKey, toExtras } from './engine'
import type { MatchProperty, MatchSearch } from './engine'

const DAY = 86_400_000

/* ---------------------------------------------------------------- small readers */

/**
 * The floor line of a card, as numbers. What is read:
 *   "קרקע", "קומת קרקע", "0"                    floor 0
 *   "3", "קומה 3", "3 מתוך 8", "3/8"            floor 3 (of 8 floors, when it is said)
 *   "-1", "-2", "מרתף", "קומת מרתף"             below the ground ("מרתף" is -1)
 * Anything else ("גבוהה", "שתי קומות ומרתף", "קומות 5 ו-6") and an empty line: null, the floor is not known. Nothing
 * is guessed out of a line that is not clear.
 */
export function floorParts(floor: string | number | undefined | null): { floor: number | null; total?: number } {
  if (typeof floor === 'number') return { floor: Number.isInteger(floor) ? floor : null }
  const f = (floor ?? '').replace(/\s+/g, ' ').trim()
  if (!f) return { floor: null }
  const of = '(?:\\s*(?:מתוך|\\/)\\s*(\\d+))?(?:\\s*קומות)?'
  const total = (n: string | undefined) => (n && Number(n) > 0 ? { total: Number(n) } : {})
  // "קומת קרקע, גינה 90 מ"ר": what comes after a comma is no part of the floor
  const head = f.split(',')[0].trim()
  let m = head.match(new RegExp(`^(?:קומת\\s+)?קרקע${of}$`))
  if (m) return { floor: 0, ...total(m[1]) }
  m = head.match(new RegExp(`^(?:קומת\\s+)?מרתף${of}$`))
  if (m) return { floor: -1, ...total(m[1]) }
  m = head.match(new RegExp(`^(?:קומה\\s*)?(-?\\d+)${of}$`))
  if (m) return { floor: Number(m[1]), ...total(m[2]) }
  return { floor: null }
}
export const floorOf = (floor: string | number | undefined | null): number | null => floorParts(floor).floor

/** "4", "3.5", "-" : the rooms as a number, or null */
const roomsOf = (rooms: string | number | undefined | null) => {
  const n = typeof rooms === 'number' ? rooms : parseFloat(rooms ?? '')
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * The neighbourhood out of the old `area` line, when there is no field of its own: "תל אביב - נווה צדק",
 * "תל אביב, נווה צדק" and "תל אביב - נווה צדק · ליד הים" all give "נווה צדק". The city's own name is taken off first,
 * so a city written with a dash ("תל אביב - יפו") is not read as a neighbourhood.
 */
export function hoodFromArea(area: string | undefined | null, city: string): string {
  const line = (area ?? '').split(' · ')[0].trim()
  if (!line) return ''
  const c = city.trim()
  let rest: string
  if (c && line.startsWith(c)) rest = line.slice(c.length)
  else {
    const cut = line.search(/\s-\s|,/)
    if (cut < 0) return ''
    rest = line.slice(cut)
  }
  // "- יפו - נווה צדק" after "תל אביב": the last part is the neighbourhood
  rest = rest.replace(/^(\s*[-,]\s*)+/, '').trim()
  if (c === 'תל אביב') rest = rest.replace(/^יפו(\s*[-,]\s*|$)/, '').trim()
  return placeKey(rest) === placeKey(c) ? '' : rest
}

/* ---------------------------------------------------------------- a property */

const isPost = (x: CrmItem | CommunityItem | Client): x is CommunityItem => 'topicId' in x
const isClient = (x: CrmItem | CommunityItem | Client): x is Client => 'type' in x && 'sum' in x

function propertyParts(x: {
  id: string
  deal?: 'sale' | 'rent'
  price: number
  group: PropGroup
  kind: string
  city: string
  hood: string
  street?: string
  rooms: string | number | undefined
  floor?: string
  floors?: number
  parking?: number
  elevator?: boolean
  extras?: string[]
  hidePrice?: boolean
  status: MatchProperty['status']
}): MatchProperty {
  // a post of the community has a yes/no field for the lift, and the field decides: a "no" is a no, also when the
  // word is among the extras. Where there is no such field (a card of the CRM), the word "מעלית" among the extras is
  // a yes, and without it there is no lift
  const elevator = typeof x.elevator === 'boolean' ? x.elevator : toExtras(x.extras).includes('מעלית')
  const extras = toExtras(x.extras).filter((e) => e !== 'מעלית' || elevator)
  const at = floorParts(x.floor)
  const flags: string[] = []
  // a record from before the field: the temporary rule of config/deal.ts, said out loud
  if (!x.deal) flags.push('DEAL_GUESSED')
  const noRooms = x.group === 'business' || x.kind === 'מגרש'
  return {
    id: x.id,
    deal: x.deal ?? dealOf({ price: x.price, kind: x.kind }),
    group: x.group,
    kind: x.kind,
    city: x.city,
    hood: x.hood,
    ...(x.street?.trim() ? { street: x.street.trim() } : {}),
    price: x.price,
    ...(x.hidePrice ? { hidePrice: true } : {}),
    rooms: noRooms ? null : roomsOf(x.rooms),
    floor: at.floor,
    ...(x.floors || at.total ? { totalFloors: x.floors || at.total } : {}),
    // the number of spaces when it was asked for; an older record says it as a word among the extras
    parking: x.parking ?? (extras.includes('חניה') ? 1 : 0),
    elevator,
    extras,
    status: x.status,
    ...(flags.length ? { flags } : {}),
  }
}

/** A property of the CRM, or a property published in the community, as the engine reads it. Null: it is not a property. */
export function toMatchProperty(src: CrmItem | CommunityItem): MatchProperty | null {
  if (isPost(src)) {
    const p = src.property
    if (!p) return null
    const { group, kind } = kindOf({ group: p.group, kind: p.kind, title: src.title, business: !p.rooms && p.area.includes('מ"ר') })
    return propertyParts({
      id: src.id,
      deal: p.deal,
      price: p.price,
      group,
      kind,
      city: src.city,
      hood: hoodFromArea(p.area, src.city),
      street: p.street,
      rooms: p.rooms,
      floor: p.floor,
      parking: p.parking,
      elevator: p.elevator,
      extras: p.extra,
      hidePrice: p.showPrice === false,
      status: src.listing === 'sold' ? 'sold' : src.listing === 'frozen' ? 'in_deal' : 'active',
    })
  }
  if (src.kind !== 'property') return null
  const { group, kind } = kindOf({ group: src.category ? (src.category === 'home' ? 'home' : 'business') : undefined, kind: src.ptype, oldCategory: src.category, title: src.title })
  return propertyParts({
    id: src.id,
    deal: src.deal,
    price: src.price,
    group,
    kind,
    city: src.city,
    // the field of its own first; only an older card is read from its area line
    hood: src.neighborhood?.trim() || hoodFromArea(src.area, src.city),
    street: src.street,
    rooms: src.rooms,
    floor: src.floor,
    floors: src.floors,
    parking: src.parking,
    extras: src.extras,
    // a stage of the CRM is not a status of the property: only a closed deal, a sold or a frozen listing take it out
    status: src.listing === 'sold' || src.status === 'closed' ? 'sold' : src.listing === 'frozen' ? 'in_deal' : 'active',
  })
}

/* ---------------------------------------------------------------- a search */

export type SearchOptions = {
  /**
   * The lists of neighbourhoods that exist, by city: what public/geo gives for a city (config/places.ts loads it when
   * the city is picked). The list of neighbours of config/neighborHoods.ts is always read as well.
   * A search of today keeps its neighbourhoods in one list for all its cities, so with several cities each
   * neighbourhood goes to the city whose list has it (to both, when two cities of the search have one of that name).
   * A neighbourhood that no list has is kept with no city and the search carries HOOD_CITY_UNKNOWN: it narrows no city.
   * With one city there is nothing to ask: every neighbourhood is of that city.
   */
  hoodLists?: Record<string, readonly string[]>
  /** someone who knows better (a screen that kept the city beside each name). For a street it is the only way: with
      several cities and no answer the street is kept with no city, is never counted, and STREET_CITY_UNKNOWN is set */
  cityOf?: (name: string, cities: string[], what: 'hood' | 'street') => string | undefined
  /** when the search was last confirmed, in milliseconds: it runs out CFG.searchTtlDays later. Unknown: it does not run out */
  confirmedAt?: number
}

/** is this neighbourhood on a list of this city: a list that was handed in, or the list of neighbours */
function listed(city: string, hood: string, lists: SearchOptions['hoodLists']): boolean {
  const key = placeKey(hood)
  const of = (map: Record<string, unknown> | undefined) => Object.keys(map ?? {}).filter((c) => placeKey(c) === placeKey(city))
  if (of(lists).some((c) => lists![c].some((h) => placeKey(h) === key))) return true
  return of(NEIGHBOR_HOODS).some((c) => Object.entries(NEIGHBOR_HOODS[c]).some(([h, near]) => placeKey(h) === key || near.some((n) => placeKey(n) === key)))
}

function searchParts(
  x: { id: string; deal?: 'sale' | 'rent'; guessDeal: () => 'sale' | 'rent'; group: PropGroup; cities: string[]; hoods?: string[]; streets?: string[]; kinds?: string[]; roomsMin: number; roomsMax: number; budget: number; budgetMin?: number; must?: string[] },
  o: SearchOptions,
): MatchSearch {
  const flags: string[] = []
  if (!x.deal) flags.push('DEAL_GUESSED')
  const cities = x.cities.filter(Boolean)
  const told = (name: string, what: 'hood' | 'street') => (cities.length === 1 ? cities[0] : (o.cityOf?.(name, cities, what) ?? ''))
  const hoods = (x.hoods ?? []).filter(Boolean).flatMap((hood) => {
    const city = told(hood, 'hood')
    if (city) return [{ city, hood }]
    const found = cities.filter((c) => listed(c, hood, o.hoodLists))
    return found.length ? found.map((c) => ({ city: c, hood })) : [{ city: '', hood }]
  })
  const streets = (x.streets ?? []).filter(Boolean).map((street) => ({ city: told(street, 'street'), street }))
  if (hoods.some((h) => !h.city)) flags.push('HOOD_CITY_UNKNOWN')
  if (streets.some((h) => !h.city)) flags.push('STREET_CITY_UNKNOWN')
  return {
    id: x.id,
    deal: x.deal ?? x.guessDeal(),
    group: x.group,
    cities,
    hoods,
    streets,
    // only kinds of the one list; an older, general word ("משרדי/עסקי") names no kind, so the whole group fits
    kinds: (x.kinds ?? []).filter((k) => isKind(x.group, k)),
    roomsMin: x.roomsMin,
    roomsMax: x.roomsMax,
    budget: x.budget,
    ...(x.budgetMin ? { budgetMin: x.budgetMin } : {}),
    must: toExtras(x.must),
    // "רצוי" has no field yet (the buyer's form of prompt 114)
    nice: [],
    expiresAt: o.confirmedAt ? new Date(o.confirmedAt + CFG.searchTtlDays * DAY) : null,
    ...(flags.length ? { flags } : {}),
  }
}

const fromSpec = (id: string, s: SearchSpec, o: SearchOptions) =>
  searchParts({ id, deal: s.deal, guessDeal: () => searchDeal(s), group: searchGroup(s), cities: s.cities, hoods: s.neighborhoods, streets: s.streets, kinds: s.kinds, roomsMin: s.roomsMin, roomsMax: s.roomsMax, budget: s.budget, budgetMin: s.budgetMin, must: s.wants }, o)

/**
 * A buyer or a renter of the CRM, or a request in the community, as the engine reads it. Null: it is not a search (a
 * seller, a landlord, a post with no request).
 */
export function toMatchSearch(src: Client | CrmItem | CommunityItem, o: SearchOptions = {}): MatchSearch | null {
  if (isPost(src)) return src.search ? fromSpec(src.id, src.search, { confirmedAt: src.at, ...o }) : null
  if (isClient(src)) {
    if (src.type !== 'buyer' && src.type !== 'renter') return null
    // the client's type says what they are for: nothing is read from the budget
    const deal = src.type === 'renter' ? 'rent' : 'sale'
    return searchParts(
      {
        id: src.id,
        deal,
        guessDeal: () => deal,
        group: searchGroup(src),
        cities: src.cities,
        hoods: src.neighborhoods,
        streets: src.streets,
        kinds: src.kinds,
        // a full search has rooms from and to; an older client has one number
        roomsMin: src.roomsMin ?? src.rooms,
        roomsMax: src.roomsMax ?? src.rooms,
        budget: src.sum,
        budgetMin: src.budgetMin,
        must: src.must,
      },
      o,
    )
  }
  return src.kind === 'client' && src.search ? fromSpec(src.id, src.search, o) : null
}
