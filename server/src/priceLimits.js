/**
 * Prompt 111: the ceiling of a monthly rent, so a zero too many is caught. The same two numbers are in the site
 * (src/config/priceLimits.ts), and scripts/prompt111-check.mjs fails when the two files differ.
 * A sale has no ceiling. `group` is 'home' (מגורים); anything else is commercial (מסחרי).
 */
export const RENT_MAX = { home: 100_000, business: 500_000 }

export const rentLimitText = (group) =>
  `מחיר שכירות ${group === 'home' ? 'למגורים' : 'למסחרי'} מוגבל ל-${RENT_MAX[group === 'home' ? 'home' : 'business'].toLocaleString('en-US')} ש"ח לחודש. כדאי לבדוק שאין אפס מיותר.`
export const RENT_NO_PRICE = 'בשכירות כותבים מחיר לחודש, גדול מ-0.'

/**
 * What is wrong with this price, in Hebrew, or null. Only a rent is looked at.
 * Round 2: a property of the CRM may have no price at all (`blankOk`: null, undefined or ''), as a sale may. A price
 * that was written as 0 or below is refused there too. A post of a property always needs its price.
 */
export function rentProblem(deal, group, price, blankOk = false) {
  if (deal !== 'rent') return null
  if (price === null || price === undefined || price === '') return blankOk ? null : RENT_NO_PRICE
  const n = Number(price)
  if (!Number.isFinite(n) || n <= 0) return RENT_NO_PRICE
  return n > RENT_MAX[group === 'home' ? 'home' : 'business'] ? rentLimitText(group) : null
}
