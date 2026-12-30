/**
 * THE MATCH ENGINE (prompt 113, stage 1a, by Ofek's spec of 17.12.2026): one function, `match(p, s)`, for a property
 * and a buyer's (or a renter's) search. Three steps: gates that refuse, a weighted score that ranks, and a label.
 *
 * It is a pure function: no network, no localStorage, no DOM, no clock of its own beyond `new Date()` when no time is
 * given. Everything it needs comes in as arguments, so the same code can later run on the server (stage 2).
 *
 * NOT WIRED YET: no screen calls this file in prompt 113. The three older mechanisms (scoreOf, fitsSearch,
 * matchesFor(Client)) stay as they are until prompt 114.
 *
 * Stage 1 has no map and no codes of places, so a place is its NAME (city, neighbourhood, street), compared exactly
 * after one way of writing it (`placeKey`). The spec's cityCode, hoodId, streetCode and lat/lng come with stage 2.
 */
import { CFG, LIMITS, NEAR_HOOD_METERS } from '../config/match'
import type { MatchConfig } from '../config/match'
import { priceTolerance } from '../config/matchPrice'
import { NEIGHBOR_HOODS } from '../config/neighborHoods'
import type { NeighborMap } from '../config/neighborHoods'

/** the one vocabulary of what a property has and what a buyer asks for */
export const EXTRAS = ['חניה', 'מעלית', 'ממ"ד', 'ממ"ק', 'מרפסת', 'מחסן', 'גינה', 'מיזוג', 'נגישות'] as const
export type Extra = (typeof EXTRAS)[number]

export type Deal = 'sale' | 'rent'
export type Group = 'home' | 'business'

/** a property: what the match reads */
export type MatchProperty = {
  id: string
  deal: Deal
  group: Group
  /** one of KINDS of config/propertyTypes.ts */
  kind: string
  city: string
  /** '' when the property has none */
  hood: string
  street?: string
  /** shekels, or shekels a month for a rent. Always the REAL price, also when it is hidden from the community */
  price: number
  /** the price is hidden from the community: the match is still made on it, but a reason never says a percent or a sum */
  hidePrice?: boolean
  /** null for a commercial property and for a plot of land */
  rooms: number | null
  /** 0 is the ground floor; null when it is not known */
  floor: number | null
  totalFloors?: number
  /** 0 is none */
  parking: number
  /** not marked counts as none */
  elevator: boolean
  extras: Extra[]
  status: 'active' | 'in_deal' | 'sold'
  /** what the adapter had to guess (DEAL_GUESSED...): carried into the result */
  flags?: string[]
}

/** a buyer's or a renter's search */
export type MatchSearch = {
  id: string
  deal: Deal
  group: Group
  cities: string[]
  /** each neighbourhood with its city. A city with no neighbourhood here counts whole. city '' : the neighbourhood was
      found on no list of any city (HOOD_CITY_UNKNOWN). It narrows no city, and a property whose own neighbourhood has
      the same name, in any city of the search, is inside it */
  hoods: { city: string; hood: string }[]
  /** a street counts only together with its city */
  streets: { city: string; street: string }[]
  /** empty: every kind of the group */
  kinds: string[]
  roomsMin: number
  roomsMax: number
  /** the most they pay */
  budget: number
  /** kept, and never part of the match */
  budgetMin?: number
  must: Extra[]
  nice: Extra[]
  /** null: no end is known yet (stage 1 has no field for it) */
  expiresAt: Date | null
  flags?: string[]
}

export type Label = 'strong' | 'maybe' | 'none'
export type Result = { label: Label; score: number; gate?: string; flags: string[]; parts: Record<string, number> }

/** a pair one of the brokers said "לא מעניין" on: [property id, search id] */
export type Pair = readonly [propertyId: string, searchId: string]

export type MatchOptions = {
  /** the moment the match is made at (a search may have run out). Default: now */
  now?: Date
  /** "לא מעניין": in stage 1 it is still kept in the browser, so it comes in as a list */
  notInterested?: readonly Pair[]
  /** a measured distance in metres, in place of the stage 1 rule (the tests of the spec fix it this way) */
  distance?: number | ((p: MatchProperty, s: MatchSearch) => number | undefined)
  /** the list of neighbouring neighbourhoods. Default: config/neighborHoods.ts */
  neighbors?: NeighborMap
  /** the numbers. Default: CFG of config/match.ts */
  cfg?: MatchConfig
}

/* ---------------------------------------------------------------- one way of writing a name */

/**
 * The key two spellings of one place share: "נוה צדק" and "נווה-צדק", "שד' רוטשילד" and "שדרות רוטשילד". The same
 * rule as `nameKey` of config/places.ts, copied here so the engine carries nothing of the browser with it
 * (scripts/prompt113-check.mjs fails when the two differ). Two names are the same place only when their keys are
 * EQUAL: never "one inside the other", so "צהלה" and "גני צהלה" are two neighbourhoods.
 */
export const placeKey = (s: string) =>
  (s ?? '')
    .replace(/\s+/g, ' ')
    .replace(/״/g, '"')
    .replace(/׳/g, "'")
    .trim()
    .replace(/^(שכונת|שכונה|שכ'|שכ|ש'|ש|רחוב|רח'|רח)\s+/, '')
    .replace(/^(שדרות|שדרת|שד')\s*/, 'שד ')
    .replace(/^(סמטת|סמטה|סמ')\s*/, 'סמ ')
    .replace(/^כיכר\s+/, 'ככר ')
    .replace(/["'`\-–־,.()]/g, ' ')
    .replace(/וו/g, 'ו')
    .replace(/יי/g, 'י')
    .replace(/\s+/g, ' ')
    .trim()
/** a street's key with no "שדרות" or "סמטת" before it */
const streetKey = (s: string) => placeKey(s).replace(/^(שד|סמ) /, '')
export const samePlace = (a: string, b: string) => !!a && !!b && placeKey(a) === placeKey(b)

/* ---------------------------------------------------------------- extras */

const EXTRA_WORDS: [RegExp, Extra][] = [
  [/מרפסת/, 'מרפסת'],
  [/חני[הי]/, 'חניה'],
  [/מעלית/, 'מעלית'],
  [/ממ["״']?ד/, 'ממ"ד'],
  [/ממ["״']?ק/, 'ממ"ק'],
  [/מחסן/, 'מחסן'],
  [/גינה/, 'גינה'],
  [/מיזוג|מזגן|מזגנ/, 'מיזוג'],
  [/נגיש/, 'נגישות'],
]
/** One word of a form or of an older record, as a word of the vocabulary: "מרפסת שמש" is "מרפסת". Anything else (a
    renovation, a view) is no extra and gives null; so do words that say the thing is missing ("בלי מעלית"). */
export function toExtra(word: string): Extra | null {
  const w = (word ?? '').trim()
  if (!w || /^(בלי|ללא|אין)\s/.test(w)) return null
  return EXTRA_WORDS.find(([re]) => re.test(w))?.[1] ?? null
}
export const toExtras = (words: readonly string[] | undefined | null): Extra[] => [...new Set((words ?? []).map(toExtra).filter((x): x is Extra => x !== null))]

const has = (p: MatchProperty, x: Extra) => (x === 'חניה' ? p.parking > 0 : x === 'מעלית' ? p.elevator : false) || p.extras.includes(x)

/* ---------------------------------------------------------------- place and distance */

const sameCity = (a: string, b: string) => placeKey(a) === placeKey(b)
/** the neighbourhoods the buyer asked for in this city (keys). None: the city counts whole. A neighbourhood whose
    city is not known is not here: it never stops a city from counting whole */
const hoodsIn = (s: MatchSearch, city: string) => s.hoods.filter((h) => h.hood && !!h.city && sameCity(h.city, city)).map((h) => placeKey(h.hood))
/** the property's own neighbourhood has the name of one the buyer wrote, that no list of any city knows */
const inLooseHood = (p: MatchProperty, s: MatchSearch) => !!placeKey(p.hood) && s.hoods.some((h) => !h.city && placeKey(h.hood) === placeKey(p.hood))
/** a street counts only together with its city: the same name in another city is another street */
const onStreet = (p: MatchProperty, s: MatchSearch) => !!p.street && s.streets.some((x) => !!x.city && sameCity(x.city, p.city) && streetKey(x.street) === streetKey(p.street!))

const nearCache = new WeakMap<object, Map<string, Map<string, Set<string>>>>()
function nearOf(map: NeighborMap, city: string): Map<string, Set<string>> {
  let cities = nearCache.get(map)
  if (!cities) {
    cities = new Map()
    for (const [c, hoods] of Object.entries(map)) {
      const of = new Map<string, Set<string>>()
      const link = (a: string, b: string) => {
        if (!a || !b || a === b) return
        if (!of.has(a)) of.set(a, new Set())
        of.get(a)!.add(b)
      }
      // a neighbour is a neighbour both ways, however the list was written
      for (const [h, list] of Object.entries(hoods)) for (const n of list) (link(placeKey(h), placeKey(n)), link(placeKey(n), placeKey(h)))
      cities.set(placeKey(c), of)
    }
    nearCache.set(map, cities)
  }
  return cities.get(placeKey(city)) ?? new Map()
}

/**
 * STAGE 1, with no map: how far the property is from what the buyer asked for, in metres.
 *   0         the city counts whole (no neighbourhood asked for in it), the same neighbourhood, or a street asked for
 *   400       a neighbourhood of the hand-made list of neighbours
 *   Infinity  anything else: another city, another neighbourhood, or a property with no neighbourhood
 * Each city of the search is looked at on its own: "גבעתיים + נוה צדק" is all of גבעתיים, and only נוה צדק of תל אביב.
 * A street counts only in its own city (onStreet), and so does everything else here: a city the buyer did not ask
 * for is always Infinity.
 */
export function distanceTo(p: MatchProperty, s: MatchSearch, neighbors: NeighborMap = NEIGHBOR_HOODS): number {
  if (!s.cities.some((c) => sameCity(c, p.city))) return Infinity
  if (onStreet(p, s) || inLooseHood(p, s)) return 0
  const asked = hoodsIn(s, p.city)
  if (!asked.length) return 0
  const mine = placeKey(p.hood)
  if (!mine) return Infinity
  if (asked.includes(mine)) return 0
  const near = nearOf(neighbors, p.city).get(mine)
  return near && asked.some((h) => near.has(h)) ? NEAR_HOOD_METERS : Infinity
}

function locationScore(p: MatchProperty, s: MatchSearch, d: number, cfg: MatchConfig): number {
  if (onStreet(p, s)) return 1.0
  // inside what was asked for: a neighbourhood they named, or a city they named with no neighbourhood in it
  if (d === 0) return hoodsIn(s, p.city).length || inLooseHood(p, s) ? 0.9 : 0.85
  return cfg.location.tiers.find((t) => d <= t.upTo)?.score ?? 0
}

/* ---------------------------------------------------------------- gate G0: the data itself */

const sumOk = (deal: Deal, group: Group, n: number) => Number.isFinite(n) && (deal === 'rent' ? n >= LIMITS.rent.min && n <= LIMITS.rent.max[group] : n >= LIMITS.sale.min && n <= LIMITS.sale.max)
/** a plot of land has no rooms, also when it is filed under "מגורים" */
const needsRooms = (p: MatchProperty) => p.group === 'home' && p.kind !== 'מגרש'
const roomsOk = (r: number | null) => r !== null && Number.isFinite(r) && r >= LIMITS.rooms.min && r <= LIMITS.rooms.max && Number.isInteger(r / LIMITS.rooms.step)

/* ---------------------------------------------------------------- the match */

export function match(p: MatchProperty, s: MatchSearch, o: MatchOptions = {}): Result {
  const cfg: MatchConfig = o.cfg ?? CFG
  const carried = [...(p.flags ?? []), ...(s.flags ?? [])]
  const none = (gate: string): Result => ({ label: 'none', score: 0, gate, flags: carried, parts: {} })
  const flags = [...carried]

  // step 1: the gates. The first one that fails is kept by its name
  if (!sumOk(p.deal, p.group, p.price)) return none('G0 data:price')
  if (!sumOk(s.deal, s.group, s.budget)) return none('G0 data:budget')
  if (needsRooms(p) && !roomsOk(p.rooms)) return none('G0 data:rooms')

  if (p.deal !== s.deal) return none('G1 deal')
  if (p.group !== s.group) return none('G2 group')

  const now = o.now ?? new Date()
  if (p.status !== 'active') return none('G3 status')
  if (s.expiresAt && s.expiresAt.getTime() < now.getTime()) return none('G3 expired')
  if (o.notInterested?.some(([pid, sid]) => pid === p.id && sid === s.id)) return none('G3 not-interested')

  const fixed = typeof o.distance === 'function' ? o.distance(p, s) : o.distance
  const dist = fixed ?? distanceTo(p, s, o.neighbors)
  if (!(dist <= cfg.location.maxMeters)) return none('G4 location')
  // stage 1: the distance is a stand-in from the list of neighbours, not a measured one
  if (fixed === undefined && dist > 0) flags.push('NEAR_HOOD')

  const tol = priceTolerance(s.budget, s.deal) // config/matchPrice.ts, unchanged; upwards only
  const over = p.price - s.budget
  if (over > tol) return none('G5 price')

  const hasRooms = needsRooms(p) && p.rooms !== null && s.group === 'home'
  if (hasRooms && p.rooms! < s.roomsMin) return none('G6 rooms')

  const kindOk = !s.kinds.length || s.kinds.some((k) => k === p.kind || cfg.upgrades[k]?.includes(p.kind))
  if (!kindOk) return none('G7 kind')

  const under = Math.max(0, -over) / s.budget // how much cheaper, as a part of the budget
  for (const m of s.must) {
    if (has(p, m)) continue
    if (m === 'מעלית' && p.floor === 0) continue
    // floors 1 and 2 only (never a basement), and only at an excellent price
    if (m === 'מעלית' && p.floor !== null && p.floor >= 1 && p.floor <= cfg.elevator.maxFloor && under >= cfg.excellentPrice) {
      if (!flags.includes('NO_ELEVATOR')) flags.push('NO_ELEVATOR') // shown, and "יכול להתאים" at most
      continue
    }
    return none(`G8 must:${m}`)
  }

  // step 2: the parts of the score
  const L = locationScore(p, s, dist, cfg)
  const P = over <= 0 ? 1 + Math.min(cfg.price.bonusCap, under) : Math.max(cfg.price.floor, 1 - (0.6 * over) / tol)
  const R = !hasRooms ? 1 : p.rooms! > s.roomsMax ? 1 + cfg.rooms.bonus : 1
  const K = 1
  const N = s.nice.length ? s.nice.filter((x) => has(p, x)).length / s.nice.length : 1
  const F = 1
  const w = cfg.weights
  const total = w.L + w.P + w.R + w.K + w.N + w.F
  const score = Math.round((100 * (w.L * L + w.P * P + w.R * R + w.K * K + w.N * N + w.F * F)) / total)

  // step 3: the label
  const inArea = L >= cfg.strong.minLocation
  const nearAndCheap = L >= cfg.strong.minLocationWithPrice && P >= 1 + cfg.excellentPrice
  const capped = flags.includes('NO_ELEVATOR')
  let label: Label = 'none'
  if (!capped && ((score >= cfg.strong.score && inArea) || (score >= cfg.maybe.score && nearAndCheap))) label = 'strong'
  else if (score >= cfg.maybe.score) label = 'maybe'

  // D is the distance in metres, kept beside the six parts so a card can say "350 מ'"
  return { label, score, ...(label === 'none' ? { gate: 'score' } : {}), flags, parts: { L, P, R, K, N, F, D: dist } }
}

/* ---------------------------------------------------------------- lists, both ways */

const byScore = (a: { result: Result; id: string }, b: { result: Result; id: string }) =>
  b.result.score - a.result.score || (a.result.label === b.result.label ? 0 : a.result.label === 'strong' ? -1 : 1) || a.id.localeCompare(b.id)

/** the searches that fit this property: only what is shown (never "none"), the best first */
export function matchesForProperty(property: MatchProperty, searches: readonly MatchSearch[], o: MatchOptions = {}): { search: MatchSearch; result: Result }[] {
  return searches
    .map((search) => ({ search, result: match(property, search, o), id: search.id }))
    .filter((x) => x.result.label !== 'none')
    .sort(byScore)
    .map(({ search, result }) => ({ search, result }))
}

/** the properties that fit this search: only what is shown, the best first. The same pair gets the same result as above */
export function matchesForSearch(search: MatchSearch, properties: readonly MatchProperty[], o: MatchOptions = {}): { property: MatchProperty; result: Result }[] {
  return properties
    .map((property) => ({ property, result: match(property, search, o), id: property.id }))
    .filter((x) => x.result.label !== 'none')
    .sort(byScore)
    .map(({ property, result }) => ({ property, result }))
}

/* ---------------------------------------------------------------- why, in a few words */

export type Reason = { tone: 'good' | 'compromise' | 'alert'; text: string }

const trim1 = (n: number) => String(Math.round(n * 10) / 10)
/** "150 אלף", "1.2 מיליון", "400 ש"ח" */
const sumWords = (n: number) => (n >= 1_000_000 ? `${trim1(n / 1_000_000)} מיליון` : n >= 10_000 ? `${Math.round(n / 1000)} אלף` : `${Math.round(n).toLocaleString('en-US')} ש"ח`)

/**
 * Up to three short reasons for a card, built from the result: what must be known first (red: no lift), then what is
 * given up (orange), then what is better than asked for (green). When the property's price is hidden from the
 * community, a reason never carries a percent or a sum: the buyer's broker knows the budget and could work the price
 * out of it. Words only; nothing here is shown yet.
 */
export function reasonsOf(r: Result, p: MatchProperty, s: MatchSearch, cfg: MatchConfig = CFG): Reason[] {
  if (r.label === 'none') return []
  const out: Reason[] = []
  const { L = 0, D = 0 } = r.parts
  const over = p.price - s.budget

  if (r.flags.includes('NO_ELEVATOR')) out.push({ tone: 'alert', text: `אין מעלית, קומה ${p.floor}` })

  if (L < cfg.strong.minLocation) {
    const what = s.cities.some((c) => sameCity(c, p.city)) ? 'שכונה צמודה' : 'עיר צמודה'
    // a stand-in distance of stage 1 is not a real one, and is never written as metres
    out.push({ tone: 'compromise', text: r.flags.includes('NEAR_HOOD') || !Number.isFinite(D) || D <= 0 ? what : `${what}, ${Math.round(D)} מ'` })
  }
  if (over > 0) out.push({ tone: 'compromise', text: p.hidePrice ? 'מעל התקציב' : `${sumWords(over)} מעל התקציב` })

  if (L >= 1) out.push({ tone: 'good', text: 'ברחוב שבבקשה' })
  if (over < 0) {
    const pct = Math.round((-over / s.budget) * 100)
    if (pct >= 1) out.push({ tone: 'good', text: p.hidePrice ? 'זול מהתקציב' : `זול ב-${pct}% מהתקציב` })
  }
  if (p.rooms !== null && (r.parts.R ?? 1) > 1) {
    const more = p.rooms - s.roomsMax
    out.push({ tone: 'good', text: `${p.rooms} חדרים, ${more === 1 ? 'חדר' : more === 0.5 ? 'חצי חדר' : `${more} חדרים`} יותר מהבקשה` })
  }
  if (s.kinds.length && !s.kinds.includes(p.kind)) out.push({ tone: 'good', text: p.kind })

  return out.slice(0, 3)
}
