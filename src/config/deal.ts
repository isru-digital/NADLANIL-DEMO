/**
 * Prompt 34 (10.12.2026): sale or rent, in one place. A property says it itself (`deal`). One from before the field has
 * none, and keeps the temporary rule: a monthly sum (under 60,000) or a kind that says "להשכרה" is a rent.
 */
export type Deal = 'sale' | 'rent'
export const RENT_UNDER = 60000
export const DEALS: [Deal, string][] = [
  ['sale', 'מכירה'],
  ['rent', 'השכרה'],
]

export const dealOf = (p: { deal?: Deal; price: number; kind?: string }): Deal =>
  p.deal ?? ((p.price > 0 && p.price < RENT_UNDER) || /להשכרה/.test(p.kind ?? '') ? 'rent' : 'sale')

/**
 * Prompt 58: what a search is for, in one place. A search says it itself; one that came in without it (a WhatsApp
 * message, an older request) is read from its budget: a monthly sum is a renter's, anything else is a buyer's.
 */
export const searchDeal = (s?: { deal?: Deal; budget: number }): Deal => s?.deal ?? (s && s.budget > 0 && s.budget < RENT_UNDER ? 'rent' : 'sale')

/** the first rule of every match: a renter is offered rentals only, and a buyer properties for sale only */
export const sameDeal = (p: { deal?: Deal; price: number; kind?: string }, s: { deal?: Deal; budget: number }) => dealOf(p) === searchDeal(s)

/** said when nothing fits, and nothing of the other kind is offered in its place */
export const noFitText = (deal: Deal) => `עדיין אין נכסים ${deal === 'rent' ? 'להשכרה' : 'למכירה'} שמתאימים לבקשה`
