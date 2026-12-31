import { loadPlaces, samePlace } from './places'

/**
 * Prompt 88 (23.12.2026): a broker works in up to three cities. One rule for every screen where a broker picks the
 * cities of work: "עריכת פרופיל", the request to join, the early sign-up and "הערים שלי" of the feed.
 * Searching, properties, buyers and leads are not limited by it.
 *
 * The server holds the same rule in server/src/cities.js. The two files are kept the same by hand, and
 * scripts/prompt88-check.mjs checks that they answer the same on the same names.
 */
export const MAX_BROKER_CITIES = 3
export const CITY_NAME_MAX = 40
/** said under the field once three are picked */
export const CITIES_FULL = 'אפשר לבחור עד 3 יישובים. כדי להוסיף עיר אחרת, יש להסיר עיר שנבחרה.'
/** said to whoever already had more than three kept, before the rule */
export const citiesOver = (n: number) => `נבחרו ${n} מתוך 3 ערים - כדי לשמור שינוי בערים, יש להסיר ערים עד ל-3 לכל היותר.`
// prompt 118a: a place of a regional council is not a city, and the words say so
export const cityCount = (n: number) => `עד 3 יישובים (נבחרו ${n}/3)`

/** two ways of writing one city that the spelling rules alone do not bring together */
const ALIAS: Record<string, string> = { 'תל אביב יפו': 'תל אביב' }

/** a name as it is kept: its own letters, with no spaces around it and one space between words */
export const cleanCity = (s: string) => String(s).replace(/\s+/g, ' ').trim()

/** the key two spellings of one city share: "תל-אביב", "תל  אביב" and "תל אביב-יפו" are one, and so are "קרית" and "קריית" */
export const cityKey = (s: string) => {
  const k = cleanCity(s)
    .replace(/["'`׳״]/g, '')
    .replace(/[-–—־]/g, ' ')
    .replace(/יי/g, 'י')
    .replace(/וו/g, 'ו')
    .replace(/\s+/g, ' ')
    .trim()
  return ALIAS[k] ?? k
}
export const sameCity = (a: string, b: string) => cityKey(a) === cityKey(b)
export const hasCity = (list: string[], city: string) => list.some((c) => sameCity(c, city))

/** the names as they are kept: each city once (the first way it was written), clean */
export const uniqueCities = (list: string[]) => {
  const seen = new Set<string>()
  const out: string[] = []
  for (const c of list) {
    const name = cleanCity(c)
    const k = cityKey(name)
    if (!k || seen.has(k)) continue
    seen.add(k)
    out.push(name)
  }
  return out
}
/** the same cities, whatever the order and the spelling */
export const sameCities = (a: string[], b: string[]) => {
  const ka = uniqueCities(a).map(cityKey).sort()
  const kb = uniqueCities(b).map(cityKey).sort()
  return ka.length === kb.length && ka.every((k, i) => k === kb[i])
}

/** May this city be added now? A city that is already picked is never "added": it can always be taken off. */
export const canAddCity = (picked: string[], city: string) => hasCity(picked, city) || picked.length < MAX_BROKER_CITIES

/**
 * The neighbourhoods of work after a city was taken off: every neighbourhood that is the removed city's alone goes
 * with it. A name that is also a neighbourhood of a city that stays is kept (it is that city's now), and so is a name
 * written by hand while another city stays, since nobody can say whose it was. With no city left, nothing is kept.
 */
export async function hoodsWithoutCity(gone: string, left: string[], picked: { hoods: string[]; manual: string[] }): Promise<{ hoods: string[]; manual: string[] }> {
  if (!left.length) return { hoods: [], manual: [] }
  const [its, ...others] = await Promise.all([gone, ...left].map((c) => loadPlaces(c).catch(() => null)))
  if (!its) return picked
  const stays = others.flatMap((o) => o?.hoods ?? [])
  const hoods = picked.hoods.filter((h) => !its.hoods.some((x) => samePlace(x, h)) || stays.some((x) => samePlace(x, h)))
  return { hoods, manual: picked.manual.filter((m) => hoods.includes(m)) }
}
