import type { CrmItem, PropertyInfo } from '../data/demo'
import { nameKey } from '../config/places'

/**
 * Where a property is, as each one may see it (Itzik 22.11.2026):
 *  - every broker in the community: the city, the neighbourhood and the STREET, always;
 *  - the building's number too, only when the broker who put the property in turned "להציג מספר בניין" on;
 *  - the flat's number and the full address: only that broker, on their own card and their own property page.
 * A notice on a phone's lock screen carries the city and the neighbourhood only (`lockScreenPlace`), since anyone
 * near the phone can read it. Names and phones of clients are not part of any of these.
 */

/** "הרצל" is said "רחוב הרצל"; "שדרות רוטשילד" and "סמטת הכרמים" already say what they are */
const NAMED = /^(רחוב|רח'|רח׳|שדרות|שד'|שד׳|שדרת|סמטת|סמטה|דרך|כיכר|ככר|מעלה|מעלות|נתיב|טיילת|מבוא|משעול|גשר|מעבר|שביל|כביש)\s/
export const streetName = (street: string) => (NAMED.test(street.trim()) ? street.trim() : `רחוב ${street.trim()}`)

/** the street as the community sees it: with the building's number only if the post carries it */
export const streetOf = (p: Pick<PropertyInfo, 'street' | 'houseNo'>) => (p.street ? `${streetName(p.street)}${p.houseNo ? ` ${p.houseNo}` : ''}` : '')

/** a part of an address with no comma or space hanging on its ends */
const part = (s: string | undefined) => (s ?? '').replace(/^[\s,]+|[\s,]+$/g, '')

/** the neighbourhood and the city inside a saved "area": "פתח תקווה - כפר גנים", "חולון, סוקולוב", "הרצליה פיתוח" */
function areaParts(area: string, known: string): { hood: string; city: string } {
  const a = part(area)
  if (!a || a === known) return { hood: '', city: known }
  const rest = known && a.startsWith(known) ? a.slice(known.length).match(/^(?:\s+-\s+|\s*,\s*)(.+)$/) : null
  if (rest) return { hood: rest[1], city: known }
  const [first, ...more] = a.split(/\s+-\s+|\s*,\s*/)
  return more.length ? { hood: more.join(', '), city: known || first } : { hood: a, city: known }
}

/**
 * Prompt 57 (16.12.2026): the one way an address is written, everywhere: the street, the neighbourhood, the city. A
 * part that is missing is skipped with its comma, and a city that the neighbourhood's own name already says ("הרצליה
 * פיתוח") is not said again. What follows " · " in an older area (a size) stays at the end.
 */
export function addressLine({ street, hood, area = '', city = '' }: { street?: string; hood?: string; area?: string; city?: string }) {
  const [place, ...tail] = area.split(' · ')
  const known = part(city)
  const at = part(hood) ? { hood: part(hood), city: known } : areaParts(place, known)
  const said = !!at.city && ` ${nameKey(at.hood)} `.includes(` ${nameKey(at.city)} `)
  return [[part(street), at.hood, said ? '' : at.city].filter(Boolean).join(', '), ...tail].filter(Boolean).join(' · ')
}

/**
 * What a card saved in the CRM gives to its post. A card saved before the new rule was promised that its street stays
 * with the broker, so it gives nothing (`showHouseNo` was not a choice then); a card saved since gives the street, and
 * the number when the broker chose to show it. The flat's number is never given.
 */
export const publicPlace = (item: Pick<CrmItem, 'street' | 'houseNo' | 'showHouseNo'>): Pick<PropertyInfo, 'street' | 'houseNo'> =>
  item.showHouseNo === undefined || !item.street?.trim() ? {} : { street: item.street.trim(), ...(item.showHouseNo && item.houseNo?.trim() ? { houseNo: item.houseNo.trim() } : {}) }

/** the full address, for the broker who put the property in and for nobody else */
export const fullAddress = (item: Pick<CrmItem, 'street' | 'houseNo' | 'aptNo' | 'neighborhood' | 'city'>) =>
  item.street?.trim() ? addressLine({ street: `${item.street.trim()}${item.houseNo ? ` ${item.houseNo}` : ''}${item.aptNo ? `, דירה ${item.aptNo}` : ''}`, hood: item.neighborhood, city: item.city }) : null

/** for a notice that shows on a locked phone: the city and the neighbourhood, never the street */
export const lockScreenPlace = (p: Pick<PropertyInfo, 'area'>) => p.area.split(' · ')[0].trim()
