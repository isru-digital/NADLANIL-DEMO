/**
 * Prompt 96: an address as the server should get it. A phone (iPhone's Safari, the browser inside WhatsApp) may paste or
 * autofill an address with marks nobody sees: direction marks, zero-width characters, a hard space. They made a good
 * address fail the check, so they are taken out before the check and before the address is sent.
 */
export const cleanEmail = (v: string) => v.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u00A0]/g, '').trim()
