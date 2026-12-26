/**
 * Prompt 92: the one routine that reads a link to an ad on Yad2. The Worker and the site both use this very file
 * (src/green/yad2.ts imports it), so the two can never disagree about what a good link is.
 *
 * Nothing here opens the link: Yad2 is never fetched, not from the Worker and not from the browser. The link is only
 * checked, cleaned and kept as the private source of a property in the broker's own CRM.
 */
export const YAD2_HOSTS = ['yad2.co.il', 'www.yad2.co.il', 'm.yad2.co.il']
export const YAD2_MAX_URL = 500
/** marks of direction and hard spaces that Yad2 and WhatsApp put around numbers and names */
const UNSEEN = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g

/** the text without the unseen marks; a hard space becomes a plain one */
export const cleanUnseen = (s) => String(s ?? '').replace(UNSEEN, '').replace(/\u00a0/g, ' ')

const WHY = {
  empty: 'לא הודבק קישור.',
  long: 'הקישור ארוך מדי.',
  shape: 'זה לא קישור תקין. מדביקים את הקישור של המודעה כמו שהוא, למשל https://www.yad2.co.il/realestate/item/...',
  https: 'הקישור צריך להתחיל ב-https://',
  host: 'זה לא קישור של יד 2. מדביקים קישור שמתחיל ב-https://www.yad2.co.il',
  list: 'זה קישור לרשימת מודעות, לא למודעה ספציפית',
  short: 'הקישור הקצר של יד 2 לא תקין. מעתיקים אותו שוב מהמודעה, כמו שהוא.',
}
const bad = (code) => ({ ok: false, code, error: WHY[code] })

/**
 * { ok: true, url, source: 'yad2', externalId } or { ok: false, code, error }.
 * Only https, only the three exact hosts, no user or password, no port. m. and the bare name become www., the
 * query (every tracking tail: utm_*, fbclid, gclid...) and the #hash are dropped, and so is a closing slash.
 *
 * A short link of Yad2 ("yad2.co.il/s/...", the way a share gives it) is a good link too, with `short: true`. It is
 * read from the text as it was written, before anything resolves it: only the three hosts, only letters, digits,
 * "_", "-" and single "/" in the path (so no "..", no "//", no "%"), no user, no port. http and https, with or
 * without www, with or without a query, all become the one https://www.yad2.co.il/s/... , so the same ad is known
 * again. Its externalId is "s/<path>", which no id of a full link can be.
 */
export function readYad2Link(raw) {
  let text = cleanUnseen(raw).trim()
  if (!text) return bad('empty')
  if (text.length > YAD2_MAX_URL) return bad('long')
  if (/\s/.test(text)) return bad('shape')
  // the address with no "https://" in front of it, the way a phone's share sheet sometimes gives it
  if (/^(?:www\.|m\.)?yad2\.co\.il(?:\/|$)/i.test(text)) text = `https://${text}`
  const short = text.match(/^https?:\/\/(?:www\.|m\.)?yad2\.co\.il\/s(\/[^?#]*)?(?:[?#].*)?$/i)
  if (short) {
    const m = (short[1] ?? '').match(/^\/([A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*)\/?$/)
    if (!m || m[1].length < 3 || m[1].length > 80) return bad('short')
    return { ok: true, url: `https://www.yad2.co.il/s/${m[1]}`, source: 'yad2', externalId: `s/${m[1]}`, short: true }
  }
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) return bad('shape')
  if (!/^https:\/\//i.test(text)) return bad('https')
  let u
  try {
    u = new URL(text)
  } catch {
    return bad('shape')
  }
  if (u.protocol !== 'https:') return bad('https')
  if (u.username || u.password || u.port || !YAD2_HOSTS.includes(u.hostname.toLowerCase())) return bad('host')
  const path = u.pathname.replace(/\/+$/, '')
  // /realestate/item/<token>, /realestate/item/<region>/<token>, /item/<token>
  const m = path.match(/^\/(?:realestate\/)?item\/(?:[A-Za-z0-9_-]{1,64}\/)?([A-Za-z0-9_-]{4,64})$/)
  if (!m) return bad('list')
  return { ok: true, url: `https://www.yad2.co.il${path}`, source: 'yad2', externalId: m[1], short: false }
}
