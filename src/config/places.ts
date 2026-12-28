import { asset } from '../config'
import INDEX from './geo-index.json'
import STREET_INDEX from './street-hoods-index.json'
import { cleanStreet } from './cleanAddress'

/**
 * Streets and neighbourhoods from a list, not typed freely (Itzik 22.11.2026), so every broker writes a place the
 * same way and the match compares like with like. The lists and the neighbourhood maps are built by
 * scripts/build-geo.mjs from two open sources (data.gov.il: "רשימת רחובות ישראל"; OpenStreetMap, ODbL) into
 * public/geo/<code>.json, one small file per city, fetched when the city is picked.
 */
export type CityPlaces = {
  city: string
  code: number
  streets: string[]
  hoods: string[]
  map?: CityMap
}
/** a city's map: an SVG drawing for the flat map, and the same shapes in longitude and latitude for the 3D map */
export type CityMap = {
  w: number
  h: number
  outline: string
  hoods: { n: string; d: string; c: [number, number] }[]
  credit: string
  /** where the shapes come from: OpenStreetMap (the default), or a city's own official layer */
  source?: 'osm' | 'official'
  /**
   * Prompt 86: neighbourhoods the open data has a point for but no boundary. Each is a tag on the map, at its own
   * point (c: in the flat drawing, p: longitude and latitude), and is picked by a tap like a drawn one.
   */
  pts?: { n: string; c: [number, number]; p: [number, number] }[]
  geo?: {
    bounds: [number, number, number, number]
    outline: [number, number][]
    /** r: the ring, l: where its name sits best */
    hoods: { n: string; r: [number, number][]; l: [number, number] }[]
  }
}
type IndexRow = { code: number; streets: number; hoods: number; map: boolean; mapped: number; tags?: number; official?: boolean }
const index = INDEX as unknown as Record<string, IndexRow>

/** every neighbourhood that can be picked on a city's map: the drawn ones, then the tags */
export const mapNames = (map: CityMap): string[] => [...map.hoods.map((h) => h.n), ...(map.pts ?? []).map((p) => p.n)]

export const hasPlaces = (city: string) => !!index[city]
/** the city's official code, for the server (prompt 77); '' for a city that is not on the list */
export const cityCode = (city: string) => (index[city] ? String(index[city].code) : '')
/** a map with at least one neighbourhood on it. An outline alone (בת ים) is not a map to pick from (prompt 102) */
export const hasMap = (city: string) => !!index[city]?.map && index[city].mapped + (index[city].tags ?? 0) > 0
/** the cities that have a map, and those whose neighbourhoods are picked from the list only */
export const mapCities = () => Object.keys(index).filter(hasMap)
export const listOnlyCities = () => Object.keys(index).filter((c) => !hasMap(c))

const cache = new Map<string, Promise<CityPlaces | null>>()
const placesNow = new Map<string, CityPlaces>()
export function loadPlaces(city: string): Promise<CityPlaces | null> {
  const row = index[city]
  if (!row) return Promise.resolve(null)
  if (!cache.has(city))
    cache.set(
      city,
      fetch(asset(`geo/${row.code}.json`))
        .then((r) => (r.ok ? (r.json() as Promise<CityPlaces>) : null))
        .then((p) => (p && row.official ? withOfficial(p, row.code) : p))
        .then((p) => {
          if (p) placesNow.set(city, p)
          return p
        })
        .catch(() => {
          cache.delete(city)
          return null
        }),
    )
  return cache.get(city)!
}

/**
 * A city's own official neighbourhood layer, when one was added (see scripts/build-geo.mjs): a file of its own,
 * public/geo/official/<code>.json, never mixed into the OpenStreetMap file. Its map is shown instead of the
 * OpenStreetMap one, and its names join the list. If the file cannot be read, the OpenStreetMap map stays.
 */
function withOfficial(p: CityPlaces, code: number): Promise<CityPlaces> {
  return fetch(asset(`geo/official/${code}.json`))
    .then((r) => (r.ok ? (r.json() as Promise<{ map: CityMap }>) : null))
    .then((o) => {
      if (!o?.map) return p
      const names = o.map.hoods.map((h) => h.n).filter((n) => !p.hoods.some((x) => nameKey(x) === nameKey(n)))
      return { ...p, hoods: [...p.hoods, ...names].sort((a, b) => a.localeCompare(b, 'he')), map: { ...o.map, source: 'official' as const } }
    })
    .catch(() => p)
}

const streetIndex = STREET_INDEX as Record<string, number>

/**
 * Prompt 87: in the ten cities of the beta a property's street is locked to its neighbourhood: only the streets
 * that really run inside the neighbourhood picked are offered, and no other street can be typed in. Every other
 * city works as it did.
 */
export const LOCKED_CITIES = ['תל אביב', 'ירושלים', 'נתניה', 'ראשון לציון', 'חיפה', 'פתח תקווה', 'רמת גן', 'חולון', 'הרצליה', 'אשדוד']
export const streetsLocked = (city: string) => LOCKED_CITIES.includes(city)

/** a city's streets by neighbourhood, both ways (scripts/build-street-hoods.mjs) */
export type HoodStreets = {
  /** the drawn neighbourhoods each street runs through (prompt 71) */
  of: Record<string, string[]>
  /** the streets inside each neighbourhood, by the neighbourhood's key (nameKey), so "נווה שאנן" and "נוה שאנן" are one */
  byHood: Map<string, string[]>
  /** the keys of the street names of each neighbourhood, to check one fast */
  keys: Map<string, Set<string>>
  /** the key of every street the file ties to a neighbourhood, whichever one (prompt 87b) */
  mapped: Set<string>
}
const hoodCache = new Map<string, Promise<HoodStreets>>()
const hoodNow = new Map<string, HoodStreets>()
const EMPTY: HoodStreets = { of: {}, byHood: new Map(), keys: new Map(), mapped: new Set() }

/**
 * The file is fetched when the city is picked, and kept in memory. A fetch that failed is not kept, and the promise
 * rejects: the caller says so and offers to try again, it never falls back to all the city's streets.
 */
export function loadHoodStreets(city: string): Promise<HoodStreets> {
  const code = streetIndex[city]
  if (!code) return Promise.resolve(EMPTY)
  if (!hoodCache.has(city))
    hoodCache.set(
      city,
      fetch(asset(`geo/streets/${code}.json`))
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status))
          return r.json() as Promise<{ streets: Record<string, string[]>; alias?: Record<string, string | string[]> }>
        })
        .then((j) => {
          const byHood = new Map<string, string[]>()
          for (const [street, hoods] of Object.entries(j.streets ?? {})) for (const h of hoods) byHood.set(nameKey(h), [...(byHood.get(nameKey(h)) ?? []), street])
          // a list name with no shape of its own that is clearly one drawn neighbourhood has that one's streets
          // (prompt 87b: or, when the city drew it in parts, the streets of all its parts)
          for (const [name, drawn] of Object.entries(j.alias ?? {})) {
            const its = [...new Set([drawn].flat().flatMap((d) => byHood.get(nameKey(d)) ?? []))]
            if (!byHood.has(nameKey(name)) && its.length) byHood.set(nameKey(name), its)
          }
          const keys = new Map<string, Set<string>>()
          for (const [k, list] of byHood) keys.set(k, new Set(list.flatMap((x) => [nameKey(x), streetKey(x)])))
          const out = { of: j.streets ?? {}, byHood, keys, mapped: new Set(Object.keys(j.streets ?? {}).map(nameKey)) }
          hoodNow.set(city, out)
          return out
        })
        .catch((e) => {
          hoodCache.delete(city)
          throw e
        }),
    )
  return hoodCache.get(city)!
}
/** the city's file if it has already come, without waiting (the form's save checks the street with it) */
export const hoodStreetsNow = (city: string) => hoodNow.get(city) ?? null

/** the streets inside the neighbourhoods picked: every street that is in one of them at least, in the order of the alphabet */
export function streetsIn(h: HoodStreets, hoods: string[]): string[] {
  const out = new Set<string>()
  for (const hood of hoods) for (const s of h.byHood.get(nameKey(hood)) ?? []) out.add(s)
  return [...out].sort((a, b) => a.localeCompare(b, 'he'))
}
/** is this street inside one of these neighbourhoods? However it was written ("רחוב הרצל", "שד' רוטשילד") */
export function streetInHoods(h: HoodStreets, hoods: string[], street: string): boolean {
  const k = nameKey(street)
  const b = streetKey(street)
  return hoods.some((hood) => {
    const set = h.keys.get(nameKey(hood))
    return !!set && (set.has(k) || set.has(b))
  })
}
/**
 * Prompt 87b, the smart lock: the streets of the city's official list (data.gov.il) that the file ties to no
 * neighbourhood at all. They are offered under the neighbourhood's own streets, as a second group, so a neighbourhood
 * with no mapped streets is not a dead end. Compared by the street's key (spaces, dashes and quote marks apart), so a
 * street that is tied to a neighbourhood never shows up here as well.
 */
const looseCache = new WeakMap<HoodStreets, Map<string[], string[]>>()
export function looseStreets(h: HoodStreets, cityStreets: string[]): string[] {
  const of = looseCache.get(h) ?? new Map<string[], string[]>()
  looseCache.set(h, of)
  if (!of.has(cityStreets)) of.set(cityStreets, cityStreets.filter((s) => !h.mapped.has(nameKey(s))))
  return of.get(cityStreets)!
}
const officialCache = new WeakMap<string[], Set<string>>()
const officialKeys = (cityStreets: string[]) => {
  if (!officialCache.has(cityStreets)) officialCache.set(cityStreets, new Set(cityStreets.map(nameKey)))
  return officialCache.get(cityStreets)!
}
/**
 * Where a street stands against the neighbourhoods picked: 'ok' (inside one of them), 'loose' (in the official list,
 * tied to no neighbourhood: allowed, and marked), or 'bad' (tied to another neighbourhood only, or not a street of
 * the official list at all).
 */
export function streetState(h: HoodStreets, cityStreets: string[], hoods: string[], street: string): 'ok' | 'loose' | 'bad' {
  const hs = hoods.filter(Boolean)
  if (!hs.length) return 'bad'
  // prompt 103: however it was written, it is looked at as the street of the official list that it is
  const name = officialStreet(cityStreets, street) ?? street
  if (streetInHoods(h, hs, name)) return 'ok'
  const k = nameKey(name)
  return !h.mapped.has(k) && officialKeys(cityStreets).has(k) ? 'loose' : 'bad'
}
/**
 * What the form's save asks about a property's street: 'free' (nothing to check: no street, or a city that is not
 * locked), 'ok', 'loose' (an official street tied to no neighbourhood: saved), 'bad' (the street is tied to another
 * neighbourhood, or is not in the official list), or 'wait' (the city's files have not come).
 */
export function streetVerdict(city: string, hoods: string[], street: string): 'free' | 'ok' | 'loose' | 'bad' | 'wait' {
  if (!street.trim() || !streetsLocked(city)) return 'free'
  const h = hoodStreetsNow(city)
  const p = placesNow.get(city)
  if (!h || !p) {
    if (!p) void loadPlaces(city)
    return 'wait'
  }
  return streetState(h, p.streets, hoods, street)
}

/**
 * Prompt 71: which drawn neighbourhood (or neighbourhoods) a street runs in, for the cities that have such a file
 * (scripts/build-street-hoods.mjs, from OpenStreetMap). One name: the street is in that neighbourhood. Several: it
 * runs through them. A street that is not there, and every other city: nothing is known, and nothing is guessed.
 */
export function loadStreetHoods(city: string): Promise<Record<string, string[]>> {
  return loadHoodStreets(city).then(
    (h) => h.of,
    () => ({}),
  )
}

/* ---------------------------------------------------------------- one way of writing a name */

/** the key two spellings of one place share: "שכונת נווה צדק", "ש נוה צדק" and "נווה-צדק" are one. The same rule as
    scripts/build-geo.mjs */
export const nameKey = (s: string) =>
  s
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

/** a street's key with no "שדרות" or "סמטת" before it: "שדרות רוטשילד", "שד' רוטשילד" and "רוטשילד" are one street */
export const streetKey = (s: string) => nameKey(s).replace(/^(שד|סמ) /, '')

/**
 * Prompt 103: the key of a street's name in another order or spelling: "קורצ'ק יאנוש", "יאנוש קורצ'אק" and "ינוש
 * קורצ׳אק" are one. The words in any order, with no quote marks, and without א, ו and י inside a word. A name of one
 * word, or a short one, has none (''): too many streets would share it. The same rule as scripts/build-street-hoods.mjs
 */
const bone = (w: string) => w[0] + w.slice(1).replace(/[אוי]/g, '')
const bonesOf = (s: string) =>
  s
    .replace(/["'`״׳]/g, '')
    .replace(/[-–־,.()]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w && !/^(רחוב|רח)$/.test(w))
    .map(bone)
export const variantKey = (s: string) => {
  const b = bonesOf(s)
  return b.length >= 2 && b.join('').length >= 5 ? b.sort().join(' ') : ''
}
type Listed = { key: Map<string, string>; variant: Map<string, string | null> }
const listedCache = new WeakMap<string[], Listed>()
/**
 * The street of the city's official list that these words are, or null: the same name, then the same name with a
 * building's number left at its end ("קורצ'ק יאנוש 8", "הדקל 14א"), then the same words in another order or spelling,
 * only when exactly one street of the list fits.
 */
export function officialStreet(cityStreets: string[], street: string): string | null {
  if (!listedCache.has(cityStreets)) {
    const key = new Map<string, string>()
    const variant = new Map<string, string | null>()
    for (const s of cityStreets) {
      if (!key.has(nameKey(s))) key.set(nameKey(s), s)
      const v = variantKey(s)
      if (v) variant.set(v, variant.has(v) ? null : s)
    }
    listedCache.set(cityStreets, { key, variant })
  }
  const { key, variant } = listedCache.get(cityStreets)!
  const bare = cleanStreet(street)
  return key.get(nameKey(street)) ?? (bare ? (key.get(nameKey(bare)) ?? variant.get(variantKey(bare)) ?? null) : null)
}

/** are these the same place, however each was written? */
export const samePlace = (a: string, b: string) => !!a && !!b && nameKey(a) === nameKey(b)

/** the names of a list that fit what was typed: the ones that start with it first */
export function findNames(list: string[], typed: string, max = 60): string[] {
  const k = nameKey(typed)
  if (!k) return []
  // the name starts with it, then one of its words does, then it is somewhere inside
  const tiers: string[][] = [[], [], []]
  for (const n of list) {
    const nk = nameKey(n)
    if (nk.startsWith(k)) tiers[0].push(n)
    else if (nk.split(' ').some((w) => w.startsWith(k))) tiers[1].push(n)
    else if (nk.includes(k)) tiers[2].push(n)
    if (tiers[0].length >= max) break
  }
  return tiers.flat().slice(0, max)
}

/** streets that fit what was typed, with or without "רחוב", "רח'", "שדרות" or "שד'" before the name */
export function findStreets(list: string[], typed: string, max = 60): string[] {
  const found = findNames(list, typed, max)
  const bare = streetKey(typed)
  const all = !bare || bare === nameKey(typed) ? found : [...new Set([...found, ...findNames(list, bare, max)])].slice(0, max)
  if (all.length) return all
  // prompt 103: nothing is written that way. The same words in another order or spelling, or with a number at the end:
  // "יאנוש קורצ'אק" and "קורצאק" both find "קורצ'ק יאנוש"
  const name = cleanStreet(typed)
  const words = bonesOf(name)
  if (words.join('').length < 3) return []
  return list
    .filter((n) => {
      const its = bonesOf(n)
      return words.every((w) => w.length > 1 && its.some((x) => x.startsWith(w)))
    })
    .slice(0, max)
}

/**
 * A name that was typed freely before the lists existed: the name of the list it clearly is, or null. "Clearly" is
 * the same key, or one name inside the other when the shorter has at least 4 letters ("רמת אביב" in "רמת אביב ג").
 */
export function clearMatch(list: string[], free: string): string | null {
  const k = nameKey(free)
  if (!k) return null
  const exact = list.find((n) => nameKey(n) === k)
  if (exact) return exact
  if (k.length < 4) return null
  const near = list.filter((n) => {
    const nk = nameKey(n)
    return nk.startsWith(k + ' ') || k.startsWith(nk + ' ')
  })
  return near.length === 1 ? near[0] : null
}
