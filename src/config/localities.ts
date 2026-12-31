import LIST from './cities-il.json'

/**
 * EVERY PLACE OF ISRAEL (prompt 118a, the early upload of prompt 118): the cities and local councils the site always
 * had, and every place of a regional council (קיסריה, עתלית, צור יצחק), so that no broker is stuck on a sign-up
 * because the place is missing. The regional councils themselves are NOT offered here: the name of a council is only
 * the small line under a place of it.
 *
 * The data is public/geo/localities.json, built by scripts/build-localities.mjs. It is NOT imported: it is fetched
 * the first time a search of a place is opened, so the first load of the site does not grow. Until it arrives (and
 * if it never does) the search answers from the 202 names the site carries anyway.
 * The Worker holds the same names in server/src/localities.js, built by the same script.
 */
export type Place = { name: string; code: number; people: number; region: string }
export type Localities = { places: Place[]; alias: Record<string, string[]>; full: boolean }
/** one row of a search. `value` is what is kept: the place's name. `under` is its regional council, when it has one */
export type PlaceHit = { kind: 'place'; value: string; label: string; under: string }

export const NOT_FOUND = 'לא מצאנו את היישוב. אפשר לכתוב אותו כאן'
export const OFF_LIST = 'יישוב לא מהרשימה'
export const PLACE_MAX = 40

/**
 * One way of writing a name, for the search: dashes, spaces, quotes and brackets do not count, "קרית" is "קריית",
 * "נוה" is "נווה". The same letters as cityKey of config/brokerCities.ts, with brackets dropped as well.
 */
export const searchKey = (s: string) =>
  String(s)
    .replace(/["'`׳״]/g, '')
    .replace(/[-–—־()]/g, ' ')
    .replace(/יי/g, 'י')
    .replace(/וו/g, 'ו')
    .replace(/\s+/g, ' ')
    .trim()

/** what the site carries with no fetch: the 202 cities and councils, with no size */
const SHORT: Localities = { places: (LIST as string[]).map((name) => ({ name, code: 0, people: 0, region: '' })), alias: { 'תל אביב': ['תל אביב - יפו', 'תל אביב יפו'] }, full: false }

type Raw = { regions: string[]; alias: Record<string, string[]>; places: [string, number, number, number][] }
export function readLocalities(raw: Raw): Localities {
  const places = raw.places.map(([name, code, people, at]): Place => ({ name, code, people, region: at >= 0 ? raw.regions[at] : '' }))
  return { places, alias: raw.alias, full: true }
}

let loading: Promise<Localities> | null = null
let loaded: Localities | null = null
/** the whole list, fetched once. A failed fetch gives the short list and is tried again the next time */
export function loadLocalities(): Promise<Localities> {
  loading ??= fetch(`${import.meta.env.BASE_URL}geo/localities.json`)
    .then((r) => (r.ok ? (r.json() as Promise<Raw>) : Promise.reject(new Error(String(r.status)))))
    .then((raw) => (loaded = readLocalities(raw)))
    .catch(() => ((loading = null), SHORT))
  return loading
}
/** what is at hand right now, with no waiting */
export const localitiesNow = (): Localities => loaded ?? SHORT

type Row = { hit: PlaceHit; keys: string[]; people: number }
const rowsCache = new WeakMap<Localities, { places: Row[] }>()
function rowsOf(d: Localities) {
  let rows = rowsCache.get(d)
  if (!rows) {
    rows = {
      places: d.places.map((p) => ({ hit: { kind: 'place' as const, value: p.name, label: p.name, under: p.region }, keys: [p.name, ...(d.alias[p.name] ?? [])].map(searchKey), people: p.people })),
    }
    rowsCache.set(d, rows)
  }
  return rows
}

/**
 * What a typed word finds. The order: a name that is exactly what was typed, then a name that starts with it, then a
 * name that holds it; inside each group the bigger place comes first. Two places of one name are two rows, each with
 * its regional council under it.
 */
export function findPlaces(d: Localities, typed: string, o: { limit?: number } = {}): PlaceHit[] {
  const q = searchKey(typed)
  if (!q) return []
  const rows = rowsOf(d)
  const groups: Row[][] = [[], [], []]
  for (const row of rows.places) {
    let best = 3
    for (const k of row.keys) {
      const rank = k === q ? 0 : k.startsWith(q) ? 1 : k.includes(q) ? 2 : 3
      if (rank < best) best = rank
    }
    if (best < 3) groups[best].push(row)
  }
  const bySize = (a: Row, b: Row) => b.people - a.people || a.hit.label.localeCompare(b.hit.label, 'he')
  return groups.flatMap((g) => g.sort(bySize)).slice(0, o.limit ?? 60).map((r) => r.hit)
}

/** is this name on the list: a place, or another name of one */
export function onList(d: Localities, name: string): boolean {
  const k = searchKey(name)
  return rowsOf(d).places.some((r) => r.keys.includes(k))
}
/** the name as the list writes it, for a name typed or brought from elsewhere ("תל אביב יפו" is "תל אביב"). null: not on it */
export function listedName(d: Localities, name: string): string | null {
  const k = searchKey(name)
  return rowsOf(d).places.find((r) => r.keys.includes(k))?.hit.value ?? null
}
/**
 * A place written by hand, where the list had none: up to 40 letters, Hebrew or English, no link and no phone
 * number. Gives the words to show, or '' when the name is fine. The Worker holds the same rule (server/src/cities.js).
 */
export function freePlaceError(s: string): string {
  const name = String(s).replace(/\s+/g, ' ').trim()
  if (name.length < 2) return 'צריך לכתוב את שם היישוב.'
  if (name.length > PLACE_MAX) return `שם של יישוב הוא עד ${PLACE_MAX} תווים.`
  if (/https?:|www\.|\.(com|co|net|org|il)\b|[/\\@]/i.test(name)) return 'שם של יישוב הוא בלי קישורים.'
  if ((name.match(/\d/g) ?? []).length >= 7) return 'שם של יישוב הוא בלי מספרי טלפון.'
  if (!/^[\u0590-\u05FFa-zA-Z0-9 "'`׳״().,-]+$/.test(name) || !/[\u05D0-\u05EAa-zA-Z]/.test(name)) return 'שם של יישוב נכתב בעברית או באנגלית.'
  return ''
}
