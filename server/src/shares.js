/**
 * Prompt 90 (23.12.2026): "שיתוף לקונה". A broker of the community sends a property post to a buyer of his own, in
 * his own name. The link carries a random token and nothing else: who sends it and which post it is are kept here, in
 * the table community_property_shares, so nobody can make up a NadlanUP link with another name or phone in it.
 *
 * What a buyer may be given is a CLOSED list, built here from the post's own columns:
 *   the kind of property, the city, the neighbourhood, the street's NAME, rooms, square metres, the floor, parking,
 *   a lift, the short marks ("ממ"ד", "מרפסת"), the price when its writer shows it, and pictures.
 * Never: the post's free words (title, body), the fee of the cooperation, the broker who published the post, an
 * owner's name or phone, a note, a building's or a flat's number. Of the broker who SENDS it: the name as it shows
 * in the community and the phone, never the e-mail or the licence.
 * Adding a field to `propertyOf` or `sharerOf` is a decision about privacy.
 */
import { cleanStreet } from './cleanAddress.js'

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

const HOUR = 3600_000
export const SHARE_DAYS = 30
const POST_ID = /^[a-f0-9]{16}$/
export const TOKEN = /^[A-Za-z0-9_-]{22,64}$/
const GONE = 'הנכס הזה כבר לא זמין או שהקישור פג תוקף.'
const OFF_FEED = 'הנכס לא מוצג בפיד. כדי לשתף אותו, יש להחזיר אותו לאקטואלי.'
const BUSY = 'יותר מדי פעולות בזמן קצר. נסו שוב בעוד כמה דקות.'

const arr = (text) => {
  try {
    const v = JSON.parse(text ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
const site = (env) => String(env.SITE_URL).replace(/\/$/, '')

/** 18 random bytes as 24 signs of an address */
function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// ---------------------------------------------------------------- what may leave
/** A short word of a closed field. Anything that looks like a fee, a phone, an address of mail or a person is dropped whole. */
const LEAK = /[%/@\\<>]|\d{5,}|עמל|שת"?פ|שיתוף|מוכר|בעלים|בעל ה|טלפון|נייד|מתווך|סוכן/
const word = (v, max) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim()
  return s && s.length <= max && !LEAK.test(s) ? s : ''
}
/** the same, with no digit in it at all: a mark such as "ממ"ד", or the kind of the property */
const plainWord = (v, max) => {
  const s = word(v, max)
  return /\d/.test(s) ? '' : s
}
/** the street's name alone, by the one rule of cleanAddress.js: the same one the site itself follows (prompt 103) */
const streetName = (v) => word(cleanStreet(String(v ?? '')), 80)
const FLOOR = /^(קרקע|מרתף|גג|-?\d{1,3})( מתוך \d{1,3})?$/
const tagsOf = (row) => {
  const plain = []
  const one = {}
  for (const t of arr(row.tags_json)) {
    if (typeof t !== 'string') continue
    const m = t.startsWith('~') ? t.slice(1).match(/^([a-z]+)=(.*)$/) : null
    if (m) one[m[1]] = m[2]
    else if (!t.startsWith('~')) plain.push(t)
  }
  return { plain, one }
}
/** a post of a property: it says so itself, or (a post from before the mark) it stands in the properties' topic */
export function isPropertyPost(row) {
  const { one } = tagsOf(row)
  return one.is ? one.is === 'property' : row.topic === 'coop'
}
/** a picture's address as a buyer's phone can load it: https, or a path of the site itself. Never data:, blob: or a local machine. */
function photoUrl(env, v) {
  if (typeof v !== 'string' || v.length > 500 || /[\s"'<>\\]/.test(v)) return ''
  // a path of the site: it stands on the site's own address, whatever folder the site itself is served from
  if (/^\/(?![/\\])/.test(v)) return new URL(site(env)).origin + v
  if (!/^https:\/\//.test(v)) return ''
  try {
    const host = new URL(v).hostname
    return /^(localhost|127\.|10\.|192\.168\.|\[)/.test(host) || !host.includes('.') ? '' : v
  } catch {
    return ''
  }
}

/** THE closed list of a property as a buyer gets it. */
async function propertyOf(env, post) {
  const { plain, one } = tagsOf(post)
  const photos = []
  if (post.show_image) {
    const add = (v) => {
      const u = photoUrl(env, v)
      if (u && !photos.includes(u) && photos.length < 12) photos.push(u)
    }
    add(post.image_url)
    // the pictures of the property's own card, of the broker who published it, when the post is tied to one
    if (post.property_id) {
      const own = await env.DB.prepare('SELECT member_id, photos_json FROM properties WHERE id = ?').bind(post.property_id).first()
      if (own && own.member_id === post.member_id) arr(own.photos_json).forEach(add)
    }
  }
  const parking = Number(one.parking)
  return {
    deal: one.deal === 'rent' ? 'rent' : 'sale',
    group: one.group === 'business' ? 'business' : 'home',
    type: plainWord(post.property_type, 40),
    city: word(post.city, 40),
    neighborhood: word(post.neighborhood, 80),
    street: streetName(post.street),
    rooms: typeof post.rooms === 'number' && post.rooms > 0 && post.rooms <= 30 ? post.rooms : null,
    sqm: typeof post.sqm === 'number' && post.sqm > 0 && post.sqm < 100000 ? post.sqm : null,
    floor: FLOOR.test(one.floor ?? '') ? one.floor : '',
    parking: Number.isInteger(parking) && parking > 0 && parking <= 3 ? parking : 0,
    elevator: one.elev === '1',
    renewal: one.renewal === '1',
    extras: [...new Set(plain.map((t) => plainWord(t, 30)).filter(Boolean))].slice(0, 10),
    price: post.show_price && typeof post.price === 'number' && post.price > 0 ? post.price : null,
    photos,
  }
}

/** an Israeli phone as WhatsApp and a dialler take it: 9725XXXXXXXX. Anything else is no phone. */
export function phone972(v) {
  const d = String(v ?? '').replace(/\D/g, '')
  const n = d.startsWith('972') ? d : d.startsWith('0') ? '972' + d.slice(1) : ''
  return /^972\d{8,9}$/.test(n) ? n : ''
}
/** THE closed list of the broker who sends: the name as it shows in the community, and the phone. */
const sharerOf = (m) => ({ name: (m.license_status === 'verified' ? m.name : m.display_name || m.name) ?? '', phone: phone972(m.phone) })
const SHARER = "SELECT m.name, m.phone, m.license_status, pr.display_name FROM members m LEFT JOIN member_profiles pr ON pr.member_id = m.id WHERE m.id = ? AND m.status = 'approved'"
/** a post that is still up, of a broker who is still approved */
const livePost = (env, id) => env.DB.prepare("SELECT p.* FROM community_posts p JOIN members m ON m.id = p.member_id AND m.status = 'approved' WHERE p.id = ? AND p.deleted_at IS NULL").bind(id).first()

const linksOf = (env, origin, token) => ({
  buyerUrl: `${site(env)}/p/s/${token}`,
  // the address that goes into the message: a small page of this server, with the words a preview in WhatsApp reads
  ogUrl: `${env.TEST_MODE === '1' || !env.SHARE_URL ? origin : String(env.SHARE_URL).replace(/\/$/, '')}/s/${token}`,
})

// ---------------------------------------------------------------- POST /api/community/posts/:id/buyer-share
/** The broker's own link to this post. One link for a broker and a post while it is good: asking again gives the same one. */
export async function createShare(env, request, id, me, tools) {
  const post = POST_ID.test(id) ? await livePost(env, id) : null
  if (!post) return json({ error: 'הפוסט לא נמצא.' }, 404)
  if (!isPropertyPost(post)) return json({ error: 'אפשר לשתף לקונה רק פוסט של נכס.' }, 400)
  // prompt 108, round 2: a frozen or sold property gets no new link. Another broker does not even learn it is there.
  if (post.property_id) {
    const own = await env.DB.prepare('SELECT listing_status FROM properties WHERE id = ? AND member_id = ?').bind(post.property_id, post.member_id).first()
    if (own && own.listing_status !== 'active') return post.member_id === me ? json({ error: OFF_FEED, code: 'not_listed' }, 409) : json({ error: 'הפוסט לא נמצא.' }, 404)
  }
  const sharer = await env.DB.prepare(SHARER).bind(me).first()
  if (!sharer) return json({ error: 'האזור הזה פתוח למתווכים מחוברים בלבד.' }, 403)
  const now = Date.now()
  let row = await env.DB.prepare('SELECT token, expires_at FROM community_property_shares WHERE post_id = ? AND sharer_member_id = ? AND expires_at > ? ORDER BY created_at DESC LIMIT 1').bind(id, me, now).first()
  if (!row) {
    if (!(await tools.allowed(env, `c-share:${me}`, 40, HOUR))) return json({ error: BUSY }, 429)
    row = { token: newToken(), expires_at: now + SHARE_DAYS * 24 * HOUR }
    await env.DB.prepare('INSERT INTO community_property_shares (token, post_id, sharer_member_id, created_at, expires_at, views) VALUES (?, ?, ?, ?, ?, 0)').bind(row.token, id, me, now, row.expires_at).run()
  }
  return json({ ok: true, token: row.token, ...linksOf(env, new URL(request.url).origin, row.token), expires_at: row.expires_at, property: await propertyOf(env, post), sharer: sharerOf(sharer) })
}

// ---------------------------------------------------------------- reading a link
/** @returns {Promise<{ status: 404 | 410 } | { status: 200, property: object, sharer: object }>} */
async function readShare(env, token, count) {
  if (!TOKEN.test(token)) return { status: 404 }
  const share = await env.DB.prepare('SELECT * FROM community_property_shares WHERE token = ?').bind(token).first()
  if (!share) return { status: 404 }
  if (share.expires_at <= Date.now()) return { status: 410 }
  const post = await livePost(env, share.post_id)
  if (!post || !isPropertyPost(post)) return { status: 410 }
  // prompt 108: the property behind the post is frozen or sold: the link gives nothing of it
  if (post.property_id) {
    const own = await env.DB.prepare('SELECT listing_status FROM properties WHERE id = ? AND member_id = ?').bind(post.property_id, post.member_id).first()
    if (own && own.listing_status !== 'active') {
      // the buyer still learns who sent the link, to ask about other properties. Nothing of the property itself.
      const from = await env.DB.prepare(SHARER).bind(share.sharer_member_id).first()
      return { status: 410, unavailable: true, sharer: from ? sharerOf(from) : null }
    }
  }
  const sharer = await env.DB.prepare(SHARER).bind(share.sharer_member_id).first()
  if (!sharer) return { status: 410 }
  if (count) await env.DB.prepare('UPDATE community_property_shares SET views = views + 1 WHERE token = ?').bind(token).run()
  return { status: 200, property: await propertyOf(env, post), sharer: sharerOf(sharer) }
}

/** GET /api/public/buyer-share/:token: the page a buyer opens. No sign-in, reading only. */
export async function publicShare(env, token) {
  const r = await readShare(env, token, true)
  if (r.unavailable) return json({ error: 'הנכס כבר לא זמין.', code: 'unavailable', ...(r.sharer ? { broker: r.sharer } : {}) }, 410)
  if (r.status !== 200) return json({ error: GONE }, r.status)
  return json({ ok: true, property: r.property, sharer: r.sharer })
}

// ---------------------------------------------------------------- GET /s/:token
const esc = (s) => String(s).replace(/[&<>"'`]/g, (c) => `&#${c.charCodeAt(0)};`)
const BOT = /WhatsApp|facebookexternalhit|Facebot|Twitterbot|TelegramBot|Slackbot|LinkedInBot|Discordbot|SkypeUriPreview|Googlebot|bingbot|Applebot|bot\b|crawler|spider|preview/i

/** the property in one line, the way the message and the page say it */
export function headlineOf(p) {
  const what = [p.type || 'נכס', p.rooms ? `${p.rooms} חדרים` : ''].filter(Boolean).join(' ')
  const where = [p.city ? `ב${p.city}` : '', p.neighborhood].filter(Boolean).join(', ')
  return `${what}${where ? ' ' + where : ''}${p.deal === 'rent' ? ' להשכרה' : ''}`
}
function summaryOf(p, sharer) {
  const size = [p.rooms ? `${p.rooms} חדרים` : '', p.sqm ? `${p.sqm} מ"ר` : '', p.floor ? `קומה ${p.floor}` : ''].filter(Boolean).join(' | ')
  const price = p.price ? `מחיר: ${p.price.toLocaleString('en-US')} ₪${p.deal === 'rent' ? ' לחודש' : ''}` : ''
  return [size, price, sharer.name ? `נשלח על ידי ${sharer.name}` : ''].filter(Boolean).join(' · ')
}

/**
 * The small page behind the link of the message. WhatsApp does not run the site's code, so the words of the preview
 * are written here, by the server; a person who opens the link goes straight on to the buyer's page of the site.
 */
export async function sharePage(env, request, origin, token) {
  const to = `${site(env)}/p/s/${TOKEN.test(token) ? token : 'x'}`
  const bot = BOT.test(request.headers.get('user-agent') ?? '')
  // a person: straight to the page, which also says so when the link is no longer good
  if (!bot) return new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } })
  const r = await readShare(env, token, false)
  const ok = r.status === 200
  const title = ok ? headlineOf(r.property) : 'הנכס כבר לא זמין'
  const desc = ok ? summaryOf(r.property, r.sharer) : GONE
  const image = ok ? r.property.photos[0] : ''
  const html = `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="NadlanUP">
<meta property="og:locale" content="he_IL">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(`${origin}/s/${TOKEN.test(token) ? token : ''}`)}">
${image ? `<meta property="og:image" content="${esc(image)}">\n<meta name="twitter:card" content="summary_large_image">` : '<meta name="twitter:card" content="summary">'}
<meta http-equiv="refresh" content="0;url=${esc(to)}">
</head>
<body>
<p><a href="${esc(to)}">${esc(title)}</a></p>
</body>
</html>`
  return new Response(html, {
    status: ok ? 200 : r.status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'content-security-policy': "default-src 'none'; base-uri 'none'; form-action 'none'", 'x-content-type-options': 'nosniff' },
  })
}
