/**
 * Prompt 88 (23.12.2026): a broker works in up to three cities. One rule, used by every door that keeps a broker's
 * cities: the request to join (/api/register), the early sign-up (/api/early-signup) and the profile
 * (PATCH /api/community/profile).
 *
 * The site holds the same rule in src/config/brokerCities.ts. The two files are kept the same by hand, and
 * scripts/prompt88-check.mjs checks that they answer the same on the same names. Nothing of the site is imported
 * here, so the Worker builds as before.
 */
export const MAX_BROKER_CITIES = 3
export const CITY_NAME_MAX = 40
export const TOO_MANY_CITIES = 'אפשר לבחור עד 3 ערים.'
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

/**
 * Reads the cities of a request. Gives back `{ cities }` (clean names, each city once, three at most) or
 * `{ error }` with the words to answer. Nothing is cut silently: a fourth city is refused.
 * An empty list comes back as it is: whether a city is required is each door's own rule.
 */
export function readBrokerCities(v) {
  if (!Array.isArray(v) || v.length > 60) return { error: BAD_CITIES }
  for (const c of v) {
    if (typeof c !== 'string' || !cleanCity(c)) return { error: BAD_CITIES }
    if (cleanCity(c).length > CITY_NAME_MAX) return { error: `שם של עיר הוא עד ${CITY_NAME_MAX} תווים.` }
  }
  const cities = uniqueCities(v)
  if (cities.length > MAX_BROKER_CITIES) return { error: TOO_MANY_CITIES }
  return { cities }
}
