/**
 * Prompt 88 (23.12.2026): a broker works in up to three cities. One rule, used by every door that keeps a broker's
 * cities: the request to join (/api/register), the early sign-up (/api/early-signup) and the profile
 * (PATCH /api/community/profile).
 *
 * The site holds the same rule in src/config/brokerCities.ts. The two files are kept the same by hand, and
 * scripts/prompt88-check.mjs checks that they answer the same on the same names. Nothing of the site is imported
 * here, so the Worker builds as before.
 *
 * Prompt 118a (the early upload): the names of every place of Israel are in localities.js, built by
 * scripts/build-localities.mjs from the same data as the site's list. On the three sign-up forms (early sign-up,
 * joining, the VIP invitation) a place that is not on it may be written by hand: up to 40 letters, Hebrew or English,
 * no link, no phone number. No other form of the Worker reads its cities differently than before, and what is already
 * kept is never checked again.
 */
import { ALIASES, LOCALITIES } from './localities.js'
export const MAX_BROKER_CITIES = 3
export const CITY_NAME_MAX = 40
export const TOO_MANY_CITIES = 'אפשר לבחור עד 3 יישובים.'
export const BAD_CITIES = 'רשימת הערים לא תקינה.'

/** two ways of writing one city that the spelling rules alone do not bring together */
const ALIAS = { 'תל אביב יפו': 'תל אביב' }

/** a name as it is kept: its own letters, with no spaces around it and one space between words */
export const cleanCity = (s) => String(s).replace(/\s+/g, ' ').trim()

/** the key two spellings of one city share: "תל-אביב", "תל  אביב" and "תל אביב-יפו" are one, and so are "קרית" and "קריית" */
export const cityKey = (s) => {
  const k = cleanCity(s)
    .replace(/["'`׳״]/g, '')
    .replace(/[-–—־]/g, ' ')
    .replace(/יי/g, 'י')
    .replace(/וו/g, 'ו')
    .replace(/\s+/g, ' ')
    .trim()
  return ALIAS[k] ?? k
}

/** the names as they are kept: each city once (the first way it was written), clean */
export const uniqueCities = (list) => {
  const seen = new Set()
  const out = []
  for (const c of list) {
    const name = cleanCity(c)
    const k = cityKey(name)
    if (!k || seen.has(k)) continue
    seen.add(k)
    out.push(name)
  }
  return out
}

/** the key of a name on the list of places: the key of a city, with brackets dropped as well (as the site's search does) */
const placeKey = (s) => cityKey(String(s).replace(/[()]/g, ' '))
const PLACE_KEYS = new Set([...LOCALITIES, ...ALIASES].map(placeKey))
/** a city, a local council or a place of a regional council (or another name of one) */
export const isListed = (name) => typeof name === 'string' && PLACE_KEYS.has(placeKey(name))
/** the names of a kept list that are not on the list of places: what staff see marked "יישוב לא מהרשימה" */
export const unlistedOf = (cities) => (Array.isArray(cities) ? cities.filter((c) => typeof c === 'string' && c.trim() && !isListed(c)) : [])

/**
 * A place written by hand: up to 40 letters, Hebrew or English, no link and no phone number. Gives the words to
 * answer, or '' when the name is fine. The site says the same beside the field (src/config/localities.ts).
 */
export function freeCityError(s) {
  const name = cleanCity(s)
  if (name.length > CITY_NAME_MAX) return `שם של יישוב הוא עד ${CITY_NAME_MAX} תווים.`
  if (/https?:|www\.|\.(com|co|net|org|il)\b|[/\\@]/i.test(name)) return 'שם של יישוב הוא בלי קישורים.'
  if ((name.match(/\d/g) ?? []).length >= 7) return 'שם של יישוב הוא בלי מספרי טלפון.'
  if (!/^[\u0590-\u05FFa-zA-Z0-9 "'`׳״().,-]+$/.test(name) || !/[\u05D0-\u05EAa-zA-Z]/.test(name)) return 'שם של יישוב נכתב בעברית או באנגלית.'
  return ''
}

/**
 * Reads the cities of a request. Gives back `{ cities }` (clean names, each city once, three at most) or
 * `{ error }` with the words to answer. Nothing is cut silently: a fourth city is refused.
 * An empty list comes back as it is: whether a city is required is each door's own rule.
 * `free` (the three sign-up forms alone): a name that is not on the list of places is a place written by hand, and
 * is read by the rule of one.
 */
export function readBrokerCities(v, { free = false } = {}) {
  if (!Array.isArray(v) || v.length > 60) return { error: BAD_CITIES }
  for (const c of v) {
    if (typeof c !== 'string' || !cleanCity(c)) return { error: BAD_CITIES }
    if (cleanCity(c).length > CITY_NAME_MAX) return { error: `שם של עיר הוא עד ${CITY_NAME_MAX} תווים.` }
    if (free && !isListed(cleanCity(c)) && cleanCity(c).length >= 2 && freeCityError(c)) return { error: freeCityError(c) }
  }
  const cities = uniqueCities(v)
  if (cities.length > MAX_BROKER_CITIES) return { error: TOO_MANY_CITIES }
  return { cities }
}
