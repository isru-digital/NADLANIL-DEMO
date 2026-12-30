/**
 * Prompt 111: the ceiling of a monthly rent, so a zero too many is caught where it is typed. THE one place of the
 * site for these two numbers. The server holds the same two (server/src/priceLimits.js) and refuses by them, and
 * scripts/prompt111-check.mjs fails when the two files differ. A sale has no ceiling.
 */
import type { Deal } from './deal'
import type { PropGroup } from './propertyTypes'

export const RENT_MAX: Record<PropGroup, number> = { home: 100_000, business: 500_000 }

export const rentLimitText = (group: PropGroup) => `מחיר שכירות ${group === 'home' ? 'למגורים' : 'למסחרי'} מוגבל ל-${RENT_MAX[group].toLocaleString('en-US')} ש"ח לחודש. כדאי לבדוק שאין אפס מיותר.`
export const RENT_NO_PRICE = 'בשכירות כותבים מחיר לחודש, גדול מ-0.'
/** round 2: a rent that an import (Yad2, a WhatsApp message) found above the ceiling was not filled in; the box says what was found */
export const rentImportText = (found: number) => `המחיר שיובא (${found.toLocaleString('en-US')} ש"ח) גבוה מהתקרה לשכירות, ולכן לא מולא. כתבו את המחיר לחודש.`

/** above the ceiling of its group (only a rent has one) */
export const rentTooHigh = (deal: Deal | '' | undefined, group: PropGroup | '' | undefined, price: number) => deal === 'rent' && price > RENT_MAX[group === 'business' ? 'business' : 'home']

/**
 * What is wrong with this price, in Hebrew, or null. Only a rent is looked at; a group not picked yet counts as "מגורים".
 * Round 2: a card of the CRM may be saved with no price (`blankOk`), as a sale may; a post in the feed and a message
 * to a buyer may not.
 */
export function rentProblem(deal: Deal | '' | undefined, group: PropGroup | '' | undefined, price: number, blankOk = false): string | null {
  if (deal !== 'rent') return null
  if (!(price > 0)) return blankOk ? null : RENT_NO_PRICE
  return rentTooHigh(deal, group, price) ? rentLimitText(group === 'business' ? 'business' : 'home') : null
}
