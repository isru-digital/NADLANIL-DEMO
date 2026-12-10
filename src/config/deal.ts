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
