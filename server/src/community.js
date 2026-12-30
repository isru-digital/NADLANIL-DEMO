/**
 * The community itself ("מתווכים לעסקאות", stage A, 22.12.2026): the posts of the feed, their comments and likes, the
 * chats between two brokers, a broker's own profile, and the list of the brokers.
 *
 * Who may come in: a signed-in, approved broker (the same session as /api/crm/). Staff who are not brokers may only
 * take a post or a comment down. `me` always comes from the session, never from the request.
 *
 * Privacy, the rules of this file:
 *  - what goes back about another broker is the closed list of `authorOf`: id, display_name, tagline, cities. Never
 *    an e-mail and never a phone.
 *  - a post is built from its own columns only (`postView`). One thing is read from the CRM into an answer: the
 *    addresses of the photos of the property the post is tied to (prompt 101), when its writer shows the picture. The
 *    owner's name, phone and notes, and the building's and the flat's number, have no way out of here.
 *  - a chat is read and written by its two brokers only; to anyone else it is closed (403).
 */
import { readBrokerCities } from './cities.js'
import { createShare } from './shares.js'
import { sendChatPush, sendCommentPush } from './push.js'
import { dropUnused } from './media.js'
import { REMOVE_AFTER, touchWrite } from './listing.js'
import { rentProblem } from './priceLimits.js'

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

const HOUR = 3600_000
const BUMP_GAP = 24 * HOUR // a post is lifted once in 24 hours, counted from its publication or its last lift
const MAX_BODY = 20_000
const PAGE = 30
const PAGE_MAX = 50
const HISTORY_MAX = 200
const TAGS_MAX = 20
const ID = /^[a-f0-9]{16}$/
const PROPERTY_ID = /^[a-z0-9]{8}$/
const BUMP_STATUS = ['בוצעה', 'בוצעה, עם עדכון מחיר']

// ---------------------------------------------------------------- reading a field of a request
// Stricter than the CRM's: a field of the wrong type, or longer than its limit, is refused and never cut quietly.
class Bad extends Error {}
const no = (text) => {
  throw new Bad(text)
}
const empty = (v) => v === undefined || v === null
/** one line of words */
const line = (max, min = 0) => (v) => {
  if (empty(v)) return min ? no('חסר') : ''
  if (typeof v !== 'string') no('צריך טקסט')
  const s = v.replace(/\s+/g, ' ').trim()
  if (s.length > max) no(`עד ${max} תווים`)
  return s.length < min ? no(min > 1 ? `לפחות ${min} תווים` : 'חסר') : s
}
/** a few lines of free words: the line breaks stay */
const words = (max, min = 0) => (v) => {
  if (empty(v)) return min ? no('חסר') : ''
  if (typeof v !== 'string') no('צריך טקסט')
  const s = v.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim()
  if (s.length > max) no(`עד ${max} תווים`)
  return s.length < min ? no('חסר') : s
}
const num = (min, max, whole = false) => (v) => {
  if (empty(v) || v === '') return null
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) no('מספר לא תקין')
  return whole ? Math.round(v) : v
}
const flag = (fallback) => (v) => {
  if (empty(v)) return fallback
  if (v === true || v === 1) return 1
  if (v === false || v === 0) return 0
  return no('כן או לא')
}
/** a short list of short words, each one once */
const list = (items, max, min = 0) => (v) => {
  if (empty(v)) return min ? no('חסר') : '[]'
  if (!Array.isArray(v) || v.length > items) no(`רשימה של עד ${items}`)
  const all = [...new Set(v.map(line(max)).filter(Boolean))]
  return all.length < min ? no('חסר') : JSON.stringify(all)
}
/** prompt 88: the cities a broker works in: at least one, three at most, each once. A fourth is refused, never cut */
const brokerCities = (v) => {
  if (empty(v)) no('חסר')
  const got = readBrokerCities(v)
  if (got.error) no(got.error)
  return got.cities.length ? JSON.stringify(got.cities) : no('חסר')
}
/** the address of a picture: https://... or a path of the site (/...). Never javascript:, data:, or another site by //. */
const imageUrl = (v) => {
  if (empty(v) || v === '') return ''
  if (typeof v !== 'string' || v.length > 500) no('כתובת של תמונה, עד 500 תווים')
  return /^(https:\/\/[^\s"'<>\\]+|\/(?![/\\])[^\s"'<>\\]*)$/.test(v) ? v : no('כתובת של תמונה בלבד: https או נתיב באתר')
}
const topic = (v) => (typeof v === 'string' && /^[a-z][a-z0-9_-]{0,39}$/.test(v) ? v : no('נושא לא מוכר'))
const propertyId = (v) => {
  if (empty(v) || v === '') return null
  return typeof v === 'string' && PROPERTY_ID.test(v) ? v : no('נכס לא מוכר')
}

/** what a request may carry -> [the column, how it is read]. Nothing outside this list reaches the database. */
const POST = {
  property_id: ['property_id', propertyId],
  topic: ['topic', topic],
  title: ['title', line(140)],
  body: ['body', words(4000)],
  city: ['city', line(60)],
  neighborhood: ['neighborhood', line(80)],
  street: ['street', line(80)],
  price: ['price', num(0, 2_000_000_000, true)],
  rooms: ['rooms', num(0, 50)],
  sqm: ['sqm', num(0, 1_000_000)],
  property_type: ['property_type', line(40)],
  commission_pct: ['commission_pct', num(0, 100)],
  full_coop: ['full_coop', flag(0)],
  tags: ['tags_json', list(TAGS_MAX, 40)],
  show_price: ['show_price', flag(1)],
  show_image: ['show_image', flag(1)],
  image_url: ['image_url', imageUrl],
}
const PROFILE = {
  display_name: ['display_name', line(40, 2)],
  tagline: ['tagline', line(40)],
  cities: ['cities_json', brokerCities],
}

/**
 * Prompt 111: the ceiling of a monthly rent, on a post of a property. A post has no column for the deal or the group:
 * they ride in its tags ("~deal=rent", "~group=business"), which is where the feed reads them from too.
 */
function rentOfPost(tags, price) {
  const list = Array.isArray(tags) ? tags : arr(tags)
  if (!list.includes('~is=property') || !list.includes('~deal=rent')) return null
  return rentProblem('rent', list.includes('~group=business') ? 'business' : 'home', price)
}

/** Reads a request by a list. `all`: a new row, every field; else only what came. A key that is not on the list is refused. */
function readFields(spec, body, all) {
  const row = {}
  const fields = {}
  for (const key of Object.keys(body)) if (!(key in spec)) fields[key] = 'שדה לא מוכר'
  for (const [key, [column, read]] of Object.entries(spec)) {
    if (!all && !(key in body)) continue
    try {
      row[column] = read(body[key])
    } catch (e) {
      if (!(e instanceof Bad)) throw e
      fields[key] = e.message
    }
  }
  return { row, fields }
}
const readOne = (read, v, key) => {
  try {
    return { value: read(v) }
  } catch (e) {
    if (!(e instanceof Bad)) throw e
    return { fields: { [key]: e.message } }
  }
}

async function bodyOf(request) {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return null
  const text = await request.text()
  if (text.length > MAX_BODY) return null
  try {
    const b = JSON.parse(text)
    return b && typeof b === 'object' && !Array.isArray(b) ? b : null
  } catch {
    return null
  }
}
/** a request that may come with no body at all (a lift with nothing to change) */
async function optionalBody(request) {
  const text = await request.text()
  if (!text.trim()) return {}
  if (text.length > MAX_BODY) return null
  try {
    const b = JSON.parse(text)
    return b && typeof b === 'object' && !Array.isArray(b) ? b : null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------- what goes back
const arr = (text) => {
  try {
    const v = JSON.parse(text ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')

/** the columns `authorOf` needs, of the broker `m` and their profile `pr` */
const AUTHOR = 'm.id AS a_id, m.name AS a_name, m.cities AS a_cities, m.license_status AS a_license, pr.display_name AS a_display, pr.tagline AS a_tagline, pr.cities_json AS a_profile_cities'
const JOIN_AUTHOR = (on) => `JOIN members m ON m.id = ${on} AND m.status = 'approved' LEFT JOIN member_profiles pr ON pr.member_id = m.id`

/**
 * THE closed list of what one broker sees about another. Adding a field here is a decision about privacy.
 * A name that was found in the brokers' registry is the registry's, whatever the profile says.
 */
function authorOf(row) {
  const own = arr(row.a_profile_cities)
  return {
    id: row.a_id,
    display_name: row.a_license === 'verified' ? row.a_name : row.a_display || row.a_name,
    tagline: row.a_tagline ?? '',
    cities: (own.length ? own : arr(row.a_cities)).filter((c) => typeof c === 'string'),
  }
}

/** A post as it goes out. What its writer chose not to show (the price, the picture) goes to the writer only. */
function postView(row, me) {
  const mine = row.member_id === me
  const out = {
    id: row.id,
    author: authorOf(row),
    is_mine: mine,
    property_id: row.property_id ?? null,
    topic: row.topic,
    title: row.title,
    body: row.body,
    city: row.city,
    neighborhood: row.neighborhood,
    street: row.street,
    price: mine || row.show_price ? row.price : null,
    rooms: row.rooms,
    sqm: row.sqm,
    property_type: row.property_type,
    commission_pct: row.commission_pct,
    full_coop: !!row.full_coop,
    tags: arr(row.tags_json).filter((t) => typeof t === 'string'),
    show_price: !!row.show_price,
    show_image: !!row.show_image,
    image_url: mine || row.show_image ? row.image_url : '',
    photos: row.show_image ? arr(row.property_photos).filter((p) => typeof p === 'string') : [],
    // prompt 107: the property behind the post was brought from an ad on Yad2. A yes or a no only: the link stays private
    imported: row.property_source === 'yad2',
    bumped_at: row.bumped_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    likes_count: row.likes_count ?? 0,
    comments_count: row.comments_count ?? 0,
    liked_by_me: !!row.liked_by_me,
  }
  if (mine) {
    // prompt 108: my own post of a property that is frozen or sold still comes to me (and to nobody else), marked
    out.listing_status = row.property_id ? (row.property_listing ?? 'active') : 'active'
    out.stale_remove_at = row.property_id && row.property_listing === 'active' && row.property_stale ? row.property_stale + REMOVE_AFTER : null
    out.bump_history = arr(row.bump_history_json)
    out.next_bump_at = (row.bumped_at ?? row.created_at) + BUMP_GAP
  }
  return out
}

const POST_SELECT = `SELECT p.*, ${AUTHOR},
  (SELECT COUNT(*) FROM community_likes l WHERE l.post_id = p.id) AS likes_count,
  (SELECT COUNT(*) FROM community_comments c JOIN members cm ON cm.id = c.member_id AND cm.status = 'approved' WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comments_count,
  EXISTS (SELECT 1 FROM community_likes l WHERE l.post_id = p.id AND l.member_id = ?) AS liked_by_me,
  (SELECT o.photos_json FROM properties o WHERE o.id = p.property_id AND o.member_id = p.member_id) AS property_photos,
  (SELECT o.external_source FROM properties o WHERE o.id = p.property_id AND o.member_id = p.member_id) AS property_source,
  (SELECT o.listing_status FROM properties o WHERE o.id = p.property_id AND o.member_id = p.member_id) AS property_listing,
  (SELECT o.stale_reminder_sent_at FROM properties o WHERE o.id = p.property_id AND o.member_id = p.member_id) AS property_stale
  FROM community_posts p ${JOIN_AUTHOR('p.member_id')}`
const onePost = (env, id, me) => env.DB.prepare(`${POST_SELECT} WHERE p.id = ? AND p.deleted_at IS NULL`).bind(me, id).first()
/** the bare row of a post that is still up, or null */
const livePost = (env, id) => (ID.test(id) ? env.DB.prepare('SELECT * FROM community_posts WHERE id = ? AND deleted_at IS NULL').bind(id).first() : null)

const GONE = 'הפוסט לא נמצא.'
const NOT_YOURS = 'אפשר לשנות רק פוסט שכתבת.'
const BAD = 'הבקשה לא תקינה.'
const BUSY = 'יותר מדי פעולות בזמן קצר. נסו שוב בעוד כמה דקות.'

/**
 * A post may carry a property of its writer's own CRM only. The property's row is read for this check alone; and if
 * the street that was sent ends with the building's number, the number is taken off: it never goes into a post.
 * @returns {Promise<Response | null>} the refusal, or null when all is well
 */
/**
 * Prompt 108, round 2: a post of a frozen or sold property is not there for another broker, on no route: not to read
 * its comments, not to like it and not to write under it. Its own writer still reaches it.
 */
async function seenPost(env, id, me) {
  const post = await livePost(env, id)
  if (!post || !post.property_id || post.member_id === me) return post
  const own = await env.DB.prepare('SELECT listing_status FROM properties WHERE id = ? AND member_id = ?').bind(post.property_id, post.member_id).first()
  return own && own.listing_status !== 'active' ? null : post
}

async function checkProperty(env, row, me) {
  if (!row.property_id) return null
  const p = await env.DB.prepare('SELECT member_id, building_no FROM properties WHERE id = ?').bind(row.property_id).first()
  if (!p) return json({ error: 'הנכס לא נמצא.' }, 404)
  if (p.member_id !== me) return json({ error: 'אפשר לקשר רק נכס מה-CRM שלך.' }, 403)
  if (p.building_no && typeof row.street === 'string' && row.street.endsWith(` ${p.building_no}`)) row.street = row.street.slice(0, -p.building_no.length).trim()
  return null
}

// ---------------------------------------------------------------- posts
async function listPosts(env, url, me) {
  const q = url.searchParams
  // prompt 108: a post of a property that is frozen or sold is not in the feed. It is not deleted: its writer still
  // gets it (marked), and back to 'active' it is here again with its comments
  const where = ['p.deleted_at IS NULL', "(p.property_id IS NULL OR p.member_id = ? OR NOT EXISTS (SELECT 1 FROM properties o WHERE o.id = p.property_id AND o.member_id = p.member_id AND o.listing_status <> 'active'))"]
  const binds = [me]
  if (q.get('topic')) {
    if (!/^[a-z][a-z0-9_-]{0,39}$/.test(q.get('topic'))) return json({ error: BAD, fields: { topic: 'נושא לא מוכר' } }, 400)
    where.push('p.topic = ?')
    binds.push(q.get('topic'))
  }
  const cities = [...new Set([q.get('city') ?? '', ...(q.get('cities') ?? '').split(',')].map((c) => c.replace(/\s+/g, ' ').trim()).filter(Boolean))]
  if (cities.length > 30 || cities.some((c) => c.length > 60)) return json({ error: BAD, fields: { cities: 'עד 30 ערים' } }, 400)
  if (cities.length) {
    where.push(`p.city IN (${cities.map(() => '?').join(', ')})`)
    binds.push(...cities)
  }
  if (q.get('mine') === '1') {
    where.push('p.member_id = ?')
    binds.push(me)
  }
  // the place in the feed of the last post of the page before: its time, and its id for two posts of one moment
  if (q.get('cursor')) {
    const c = q.get('cursor').match(/^(\d{1,16})-([a-f0-9]{16})$/)
    if (!c) return json({ error: BAD, fields: { cursor: 'לא מוכר' } }, 400)
    where.push('(COALESCE(p.bumped_at, p.created_at) < ? OR (COALESCE(p.bumped_at, p.created_at) = ? AND p.id < ?))')
    binds.push(Number(c[1]), Number(c[1]), c[2])
  }
  const asked = Number(q.get('limit') ?? PAGE)
  if (!Number.isInteger(asked) || asked < 1) return json({ error: BAD, fields: { limit: 'מספר לא תקין' } }, 400)
  const limit = Math.min(asked, PAGE_MAX)
  const rows = (await env.DB.prepare(`${POST_SELECT} WHERE ${where.join(' AND ')} ORDER BY COALESCE(p.bumped_at, p.created_at) DESC, p.id DESC LIMIT ?`).bind(me, ...binds, limit + 1).all()).results
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return json({ ok: true, posts: page.map((r) => postView(r, me)), next_cursor: rows.length > limit ? `${last.bumped_at ?? last.created_at}-${last.id}` : null })
}

async function createPost(env, request, me, tools) {
  const body = await bodyOf(request)
  if (!body) return json({ error: BAD }, 400)
  const { row, fields } = readFields(POST, body, true)
  // a picture with no words is a post too (a story)
  if (!fields.title && !fields.body && !fields.image_url && !row.title && !row.body && !row.image_url) fields.body = 'צריך כותרת או טקסט'
  if (!fields.price && !fields.tags) {
    const bad = rentOfPost(row.tags_json, row.price)
    if (bad) return json({ error: bad, fields: { price: bad } }, 400)
  }
  if (Object.keys(fields).length) return json({ error: 'חסרים פרטים או שיש פרט לא תקין.', fields }, 400)
  const refused = await checkProperty(env, row, me)
  if (refused) return refused
  if (!(await tools.allowed(env, `c-post:${me}`, 20, HOUR))) return json({ error: BUSY }, 429)
  const now = Date.now()
  const id = newId()
  const columns = ['id', 'member_id', ...Object.keys(row), 'created_at', 'updated_at']
  await env.DB.prepare(`INSERT INTO community_posts (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).bind(id, me, ...Object.values(row), now, now).run()
  // a property that was just published starts its 30 days now
  if (row.property_id) await touchWrite(env, row.property_id, me, now).run()
  return json({ ok: true, post: postView(await onePost(env, id, me), me) }, 201)
}

async function editPost(env, request, id, me, later) {
  const post = await livePost(env, id)
  if (!post) return json({ error: GONE }, 404)
  if (post.member_id !== me) return json({ error: NOT_YOURS }, 403)
  const body = await bodyOf(request)
  if (!body) return json({ error: BAD }, 400)
  const { row, fields } = readFields(POST, body, false)
  if (!Object.keys(fields).length && !(row.title ?? post.title) && !(row.body ?? post.body) && !(row.image_url ?? post.image_url)) fields.body = 'צריך כותרת או טקסט'
  // prompt 111: an edit that carries the price or the tags is checked on the post as it will be
  if (!Object.keys(fields).length && ('price' in row || 'tags_json' in row)) {
    const bad = rentOfPost('tags_json' in row ? row.tags_json : post.tags_json, 'price' in row ? row.price : post.price)
    if (bad) return json({ error: bad, fields: { price: bad } }, 400)
  }
  if (Object.keys(fields).length) return json({ error: 'יש פרט לא תקין.', fields }, 400)
  // the check runs on the property and the street as they will be after this change
  const next = { property_id: 'property_id' in row ? row.property_id : post.property_id, street: 'street' in row ? row.street : post.street }
  const refused = await checkProperty(env, next, me)
  if (refused) return refused
  if (next.street !== ('street' in row ? row.street : post.street)) row.street = next.street
  const sets = [...Object.keys(row), 'updated_at']
  const now = Date.now()
  await env.DB.prepare(`UPDATE community_posts SET ${sets.map((c) => `${c} = ?`).join(', ')} WHERE id = ? AND member_id = ? AND deleted_at IS NULL`).bind(...Object.values(row), now, id, me).run()
  // prompt 108: an edit that changed something is activity on the property behind the post
  if (next.property_id && Object.keys(row).some((c) => String(row[c] ?? '') !== String(post[c] ?? ''))) await touchWrite(env, next.property_id, me, now).run()
  if ('image_url' in row && row.image_url !== post.image_url) dropUnused(env, me, [post.image_url], later)
  return json({ ok: true, post: postView(await onePost(env, id, me), me) })
}

/** "הקפצה למעלה": once in 24 hours. With a new price it is written down as "בוצעה, עם עדכון מחיר". */
async function bumpPost(env, request, id, me) {
  const post = await livePost(env, id)
  if (!post) return json({ error: GONE }, 404)
  if (post.member_id !== me) return json({ error: NOT_YOURS }, 403)
  // prompt 108, round 2: a frozen or sold property is not in the feed, so nothing lifts it
  if (post.property_id) {
    const own = await env.DB.prepare('SELECT listing_status FROM properties WHERE id = ? AND member_id = ?').bind(post.property_id, me).first()
    if (own && own.listing_status !== 'active') return json({ error: 'הנכס לא מוצג בפיד. כדי להקפיץ אותו, יש להחזיר אותו לאקטואלי.', code: 'not_listed' }, 409)
  }
  const body = await optionalBody(request)
  if (!body) return json({ error: BAD }, 400)
  const fields = {}
  for (const key of Object.keys(body)) if (key !== 'price' && key !== 'status') fields[key] = 'שדה לא מוכר'
  const price = readOne(num(0, 2_000_000_000, true), body.price, 'price')
  Object.assign(fields, price.fields)
  if (!empty(body.status) && !BUMP_STATUS.includes(body.status)) fields.status = 'סטטוס לא מוכר'
  if (Object.keys(fields).length) return json({ error: 'יש פרט לא תקין.', fields }, 400)
  // prompt 111: a lift with a new price is held by the same ceiling
  if (price.value !== null) {
    const bad = rentOfPost(post.tags_json, price.value)
    if (bad) return json({ error: bad, code: 'rent_limit', fields: { price: bad } }, 400)
  }

  const now = Date.now()
  const ready = (post.bumped_at ?? post.created_at) + BUMP_GAP
  if (now < ready) return json({ error: 'אפשר להקפיץ פוסט פעם ב-24 שעות.', code: 'too_soon', next_bump_at: ready }, 429)
  const newPrice = price.value !== null && price.value !== post.price
  const status = newPrice ? BUMP_STATUS[1] : BUMP_STATUS[0]
  const history = [...arr(post.bump_history_json), { at: now, status }].slice(-HISTORY_MAX)
  // the lift passes only while the post is where this request found it: two taps at once lift it once
  const done = await env.DB.prepare('UPDATE community_posts SET bumped_at = ?, bump_history_json = ?, price = ?, updated_at = ? WHERE id = ? AND member_id = ? AND deleted_at IS NULL AND COALESCE(bumped_at, created_at) = ?')
    .bind(now, JSON.stringify(history), newPrice ? price.value : post.price, now, id, me, post.bumped_at ?? post.created_at)
    .run()
  if (done.meta.changes !== 1) return json({ error: 'אפשר להקפיץ פוסט פעם ב-24 שעות.', code: 'too_soon', next_bump_at: now + BUMP_GAP }, 429)
  // prompt 108: a lift is activity on the property behind the post
  if (post.property_id) await touchWrite(env, post.property_id, me, now).run()
  return json({ ok: true, post: postView(await onePost(env, id, me), me), next_bump_at: now + BUMP_GAP })
}

/**
 * Prompt 103: what a new price of a CRM property does to its posts that are up now (crm.js, reprice). Gives back one
 * write for each: the price, the lift to the top, the line in the history, and the mark the tag is drawn from. It is
 * not held by the 24 hours of a lift by hand, since there is news in it; a post that already says this price is left
 * alone. show_price is not touched: a hidden price stays hidden.
 */
export async function priceLifts(env, propertyId, me, price, now) {
  const posts = (await env.DB.prepare('SELECT * FROM community_posts WHERE property_id = ? AND member_id = ? AND deleted_at IS NULL').bind(propertyId, me).all()).results
  return posts
    .filter((p) => p.price !== price)
    .map((p) => {
      const history = [...arr(p.bump_history_json), { at: now, status: BUMP_STATUS[1] }].slice(-HISTORY_MAX)
      const tags = [`~priceat=${now}`, ...arr(p.tags_json).filter((t) => typeof t === 'string' && !t.startsWith('~priceat='))]
      // the marks (~) are what the card is read from: when the list is full, a plain word gives way and not one of them
      const kept = tags.length <= TAGS_MAX ? tags : [...tags.filter((t) => t.startsWith('~')), ...tags.filter((t) => !t.startsWith('~'))].slice(0, TAGS_MAX)
      return {
        id: p.id,
        // it passes only while the post does not say this price yet: two taps at once lift it once
        write: env.DB.prepare('UPDATE community_posts SET price = ?, bumped_at = ?, bump_history_json = ?, tags_json = ?, updated_at = ? WHERE id = ? AND member_id = ? AND deleted_at IS NULL AND price IS NOT ?')
          .bind(price, now, JSON.stringify(history), JSON.stringify(kept), now, p.id, me, price),
      }
    })
}
/**
 * Prompt 108: "הנכס עדיין אקטואלי", and a property that comes back to 'active'. Its posts that are up go to the top
 * of the feed. Like a new price, it is not held by the 24 hours of a lift by hand. One write for each post.
 */
export async function activeLifts(env, propertyId, me, now) {
  const posts = (await env.DB.prepare('SELECT id, bump_history_json FROM community_posts WHERE property_id = ? AND member_id = ? AND deleted_at IS NULL').bind(propertyId, me).all()).results
  return posts.map((p) => ({
    id: p.id,
    write: env.DB.prepare('UPDATE community_posts SET bumped_at = ?, bump_history_json = ?, updated_at = ? WHERE id = ? AND member_id = ? AND deleted_at IS NULL')
      .bind(now, JSON.stringify([...arr(p.bump_history_json), { at: now, status: BUMP_STATUS[0] }].slice(-HISTORY_MAX)), now, p.id, me),
  }))
}
/** the posts of a property of mine that are up, as they go back to me */
export async function postsOfProperty(env, propertyId, me) {
  const rows = (await env.DB.prepare(`${POST_SELECT} WHERE p.property_id = ? AND p.member_id = ? AND p.deleted_at IS NULL`).bind(me, propertyId, me).all()).results
  return rows.map((r) => postView(r, me))
}
/** a post of mine as it goes back to me, or null when it is no longer up */
export async function postAfter(env, id, me) {
  const row = await onePost(env, id, me)
  return row ? postView(row, me) : null
}

/** Taken down by its writer, or by staff. The row stays, with the time it was taken down. */
async function deletePost(env, id, s, later) {
  const post = await livePost(env, id)
  if (!post) return json({ error: GONE }, 404)
  if (post.member_id !== s.member?.id && !s.staff) return json({ error: 'אפשר למחוק רק פוסט שכתבת.' }, 403)
  const done = await env.DB.prepare('UPDATE community_posts SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').bind(Date.now(), id).run()
  // prompt 101: a picture that was uploaded for this post alone goes with it. One of a property in the CRM stays
  dropUnused(env, post.member_id, [post.image_url], later)
  return done.meta.changes === 1 ? json({ ok: true }) : json({ error: GONE }, 404)
}

// ---------------------------------------------------------------- likes and comments
async function toggleLike(env, id, me, tools) {
  if (!(await seenPost(env, id, me))) return json({ error: GONE }, 404)
  if (!(await tools.allowed(env, `c-like:${me}`, 300, HOUR))) return json({ error: BUSY }, 429)
  const put = await env.DB.prepare('INSERT OR IGNORE INTO community_likes (post_id, member_id, created_at) VALUES (?, ?, ?)').bind(id, me, Date.now()).run()
  const liked = put.meta.changes === 1
  if (!liked) await env.DB.prepare('DELETE FROM community_likes WHERE post_id = ? AND member_id = ?').bind(id, me).run()
  const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM community_likes WHERE post_id = ?').bind(id).first()).n
  return json({ ok: true, liked, likes_count: n })
}

const commentView = (row, me) => ({ id: row.id, post_id: row.post_id, author: authorOf(row), is_mine: row.member_id === me, body: row.body, created_at: row.created_at })
const COMMENT_SELECT = `SELECT c.*, ${AUTHOR} FROM community_comments c ${JOIN_AUTHOR('c.member_id')}`

async function listComments(env, id, me) {
  if (!(await seenPost(env, id, me))) return json({ error: GONE }, 404)
  const rows = (await env.DB.prepare(`${COMMENT_SELECT} WHERE c.post_id = ? AND c.deleted_at IS NULL ORDER BY c.created_at, c.rowid LIMIT 500`).bind(id).all()).results
  return json({ ok: true, comments: rows.map((r) => commentView(r, me)) })
}

async function addComment(env, request, id, me, tools) {
  const post = await seenPost(env, id, me)
  if (!post) return json({ error: GONE }, 404)
  const body = await bodyOf(request)
  if (!body) return json({ error: BAD }, 400)
  const text = readOne(words(1000, 1), body.body, 'body')
  if (text.fields) return json({ error: 'יש פרט לא תקין.', fields: text.fields }, 400)
  if (!(await tools.allowed(env, `c-comment:${me}`, 60, HOUR))) return json({ error: BUSY }, 429)
  const commentId = newId()
  await env.DB.prepare('INSERT INTO community_comments (id, post_id, member_id, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(commentId, id, me, text.value, Date.now()).run()
  const row = await env.DB.prepare(`${COMMENT_SELECT} WHERE c.id = ?`).bind(commentId).first()
  // prompt 89: a notice to the post's writer (never to whoever comments on a post of their own). It runs after the
  // answer went out, and whatever happens to it the comment is already written
  if (post.member_id !== me) tools.later?.(sendCommentPush(env, post.member_id, me, id))
  return json({ ok: true, comment: commentView(row, me) }, 201)
}

async function deleteComment(env, id, s) {
  const gone = json({ error: 'התגובה לא נמצאה.' }, 404)
  if (!ID.test(id)) return gone
  const c = await env.DB.prepare('SELECT member_id FROM community_comments WHERE id = ? AND deleted_at IS NULL').bind(id).first()
  if (!c) return gone
  if (c.member_id !== s.member?.id && !s.staff) return json({ error: 'אפשר למחוק רק תגובה שכתבת.' }, 403)
  const done = await env.DB.prepare('UPDATE community_comments SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').bind(Date.now(), id).run()
  return done.meta.changes === 1 ? json({ ok: true }) : gone
}

// ---------------------------------------------------------------- chats, one broker with one broker
const CHAT_GONE = 'השיחה לא נמצאה.'
const CHAT_CLOSED = 'השיחה הזו פתוחה רק לשני המתווכים שבה.'
const PEER_SELECT = `SELECT ${AUTHOR} FROM members m LEFT JOIN member_profiles pr ON pr.member_id = m.id WHERE m.id = ?`

/** The chat, for one of its two brokers only. @returns {Promise<{ chat?: object, refused?: Response }>} */
async function chatOf(env, id, me) {
  const chat = ID.test(id) ? await env.DB.prepare('SELECT * FROM community_chats WHERE id = ?').bind(id).first() : null
  if (!chat) return { refused: json({ error: CHAT_GONE }, 404) }
  if (chat.member_a_id !== me && chat.member_b_id !== me) return { refused: json({ error: CHAT_CLOSED }, 403) }
  return { chat }
}
const chatView = (chat, peer, extra = {}) => ({ id: chat.id, peer: authorOf(peer), property_id: chat.property_id ?? null, last_message_at: chat.last_message_at, created_at: chat.created_at, ...extra })
const preview = (text) => (text.length > 140 ? `${text.slice(0, 139)}…` : text)

async function listChats(env, me) {
  const rows = (
    await env.DB.prepare(
      `SELECT ch.*, ${AUTHOR},
        (SELECT COUNT(*) FROM community_messages x WHERE x.chat_id = ch.id AND x.sender_id != ? AND x.read_at IS NULL) AS unread,
        last.body AS last_body, last.sender_id AS last_sender, last.created_at AS last_at
       FROM community_chats ch
       JOIN members m ON m.id = CASE WHEN ch.member_a_id = ? THEN ch.member_b_id ELSE ch.member_a_id END
       LEFT JOIN member_profiles pr ON pr.member_id = m.id
       LEFT JOIN community_messages last ON last.rowid = (SELECT y.rowid FROM community_messages y WHERE y.chat_id = ch.id ORDER BY y.created_at DESC, y.rowid DESC LIMIT 1)
       WHERE ch.member_a_id = ? OR ch.member_b_id = ?
       ORDER BY COALESCE(ch.last_message_at, ch.created_at) DESC, ch.id DESC LIMIT 500`,
    )
      .bind(me, me, me, me)
      .all()
  ).results
  return json({
    ok: true,
    chats: rows.map((r) => chatView(r, r, { unread_count: r.unread, last_message: r.last_at ? { body: preview(r.last_body), is_mine: r.last_sender === me, created_at: r.last_at } : null })),
  })
}

/** Opens the chat with a broker, or gives back the one that is already open with them. */
async function openChat(env, request, me, tools) {
  const body = await bodyOf(request)
  if (!body) return json({ error: BAD }, 400)
  const peerId = body.peer_member_id
  const prop = readOne(propertyId, body.property_id, 'property_id')
  if (typeof peerId !== 'string' || !ID.test(peerId)) return json({ error: 'יש פרט לא תקין.', fields: { peer_member_id: 'מתווך לא מוכר' } }, 400)
  if (prop.fields) return json({ error: 'יש פרט לא תקין.', fields: prop.fields }, 400)
  if (peerId === me) return json({ error: 'אי אפשר לפתוח שיחה עם עצמך.' }, 400)
  const peer = await env.DB.prepare(`${PEER_SELECT} AND m.status = 'approved'`).bind(peerId).first()
  if (!peer) return json({ error: 'המתווך לא נמצא.' }, 404)
  const [a, b] = me < peerId ? [me, peerId] : [peerId, me]
  let chat = await env.DB.prepare('SELECT * FROM community_chats WHERE member_a_id = ? AND member_b_id = ?').bind(a, b).first()
  if (chat) return json({ ok: true, chat: chatView(chat, peer), created: false })
  // a property the chat is about belongs to one of the two
  if (prop.value) {
    const p = await env.DB.prepare('SELECT member_id FROM properties WHERE id = ?').bind(prop.value).first()
    if (!p || (p.member_id !== me && p.member_id !== peerId)) return json({ error: 'הנכס לא נמצא.' }, 404)
  }
  if (!(await tools.allowed(env, `c-chat:${me}`, 30, HOUR))) return json({ error: BUSY }, 429)
  // two openings at the same moment: the second meets the pair's unique rule, and gets the first one's chat
  await env.DB.prepare('INSERT OR IGNORE INTO community_chats (id, member_a_id, member_b_id, property_id, created_at) VALUES (?, ?, ?, ?, ?)').bind(newId(), a, b, prop.value, Date.now()).run()
  chat = await env.DB.prepare('SELECT * FROM community_chats WHERE member_a_id = ? AND member_b_id = ?').bind(a, b).first()
  return json({ ok: true, chat: chatView(chat, peer), created: true }, 201)
}

const messageView = (row, me) => ({ id: row.id, chat_id: row.chat_id, sender_id: row.sender_id, is_mine: row.sender_id === me, body: row.body, created_at: row.created_at, read_at: row.read_at })

/** The messages of a chat, oldest first. Opening it marks what the other side sent as read. */
async function listMessages(env, url, id, me) {
  const { chat, refused } = await chatOf(env, id, me)
  if (refused) return refused
  const before = url.searchParams.get('before')
  if (before !== null && !/^\d{1,16}$/.test(before)) return json({ error: BAD, fields: { before: 'לא מוכר' } }, 400)
  const now = Date.now()
  await env.DB.prepare('UPDATE community_messages SET read_at = ? WHERE chat_id = ? AND sender_id != ? AND read_at IS NULL').bind(now, chat.id, me).run()
  const rows = (await env.DB.prepare('SELECT * FROM community_messages WHERE chat_id = ? AND created_at < ? ORDER BY created_at DESC, rowid DESC LIMIT 200').bind(chat.id, before === null ? now + HOUR : Number(before)).all()).results
  return json({ ok: true, messages: rows.reverse().map((r) => messageView(r, me)) })
}

async function sendMessage(env, request, id, me, tools) {
  const { chat, refused } = await chatOf(env, id, me)
  if (refused) return refused
  const body = await bodyOf(request)
  if (!body) return json({ error: BAD }, 400)
  const text = readOne(words(2000, 1), body.body, 'body')
  if (text.fields) return json({ error: 'יש פרט לא תקין.', fields: text.fields }, 400)
  if (!(await tools.allowed(env, `c-msg:${me}`, 200, HOUR))) return json({ error: BUSY }, 429)
  const now = Date.now()
  const message = { id: newId(), chat_id: chat.id, sender_id: me, body: text.value, created_at: now, read_at: null }
  await env.DB.batch([
    env.DB.prepare('INSERT INTO community_messages (id, chat_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(message.id, chat.id, me, message.body, now),
    env.DB.prepare('UPDATE community_chats SET last_message_at = ? WHERE id = ?').bind(now, chat.id),
  ])
  // prompt 89: a notice to the other broker of the chat, never to the one who wrote. After the answer, and never in its way
  tools.later?.(sendChatPush(env, chat.member_a_id === me ? chat.member_b_id : chat.member_a_id, me))
  return json({ ok: true, message: messageView(message, me) }, 201)
}

// ---------------------------------------------------------------- the profile, and the list of the brokers
async function profileOf(env, me) {
  const row = await env.DB.prepare(`SELECT ${AUTHOR}, pr.updated_at AS a_updated FROM members m LEFT JOIN member_profiles pr ON pr.member_id = m.id WHERE m.id = ?`).bind(me).first()
  return { ...authorOf(row), name_locked: row.a_license === 'verified', updated_at: row.a_updated ?? null }
}

async function editProfile(env, request, member, tools) {
  const body = await bodyOf(request)
  if (!body) return json({ error: BAD }, 400)
  const { row, fields } = readFields(PROFILE, body, false)
  // a name that came from the brokers' registry is not changed here
  if ('display_name' in row && member.license_status === 'verified' && row.display_name !== member.name) fields.display_name = 'השם המלא מגיע מרשם המתווכים, ואי אפשר לשנות אותו כאן'
  if (Object.keys(fields).length) return json({ error: 'יש פרט לא תקין.', fields }, 400)
  if (!(await tools.allowed(env, `c-profile:${member.id}`, 30, HOUR))) return json({ error: BUSY }, 429)
  const old = (await env.DB.prepare('SELECT * FROM member_profiles WHERE member_id = ?').bind(member.id).first()) ?? { display_name: '', tagline: '', cities_json: '[]' }
  const next = { ...old, ...row }
  await env.DB.prepare('INSERT INTO member_profiles (member_id, display_name, tagline, cities_json, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(member_id) DO UPDATE SET display_name = excluded.display_name, tagline = excluded.tagline, cities_json = excluded.cities_json, updated_at = excluded.updated_at')
    .bind(member.id, next.display_name, next.tagline, next.cities_json, Date.now())
    .run()
  return json({ ok: true, profile: await profileOf(env, member.id) })
}

/** The approved brokers of the community (test registrants are left out), by name. The closed list of `authorOf` only. */
async function listMembers(env) {
  const rows = (await env.DB.prepare(`SELECT ${AUTHOR} FROM members m LEFT JOIN member_profiles pr ON pr.member_id = m.id WHERE m.status = 'approved' AND m.is_test = 0 LIMIT 2000`).all()).results
  const members = rows.map(authorOf).sort((x, y) => x.display_name.localeCompare(y.display_name, 'he'))
  return json({ ok: true, members })
}

// ---------------------------------------------------------------- the door of the community
/**
 * /api/community/...: `s` is the session (index.js has already refused a request with none).
 * @param {{ allowed: Function }} tools from index.js
 */
export async function community(env, request, path, s, tools) {
  const method = request.method
  const url = new URL(request.url)
  const post = path.match(/^\/api\/community\/posts\/([^/]+)(?:\/(bump|like|comments|buyer-share))?$/)
  const comment = path.match(/^\/api\/community\/comments\/([^/]+)$/)

  // taking a post or a comment down: its writer, or staff (also staff who are not brokers)
  if (post && !post[2] && method === 'DELETE') return deletePost(env, post[1], s, tools.later)
  if (comment && method === 'DELETE') return deleteComment(env, comment[1], s)

  // everything else is for an approved broker
  if (!s.member) return json({ error: 'האזור הזה פתוח למתווכים מחוברים בלבד.' }, 403)
  const me = s.member.id

  if (path === '/api/community/posts' && method === 'GET') return listPosts(env, url, me)
  if (path === '/api/community/posts' && method === 'POST') return createPost(env, request, me, tools)
  if (post && !post[2] && method === 'PATCH') return editPost(env, request, post[1], me, tools.later)
  if (post && post[2] === 'bump' && method === 'POST') return bumpPost(env, request, post[1], me)
  if (post && post[2] === 'like' && method === 'POST') return toggleLike(env, post[1], me, tools)
  // prompt 90: my own link to a property post, for a buyer of mine (shares.js)
  if (post && post[2] === 'buyer-share' && method === 'POST') return createShare(env, request, post[1], me, tools)
  if (post && post[2] === 'comments' && method === 'GET') return listComments(env, post[1], me)
  if (post && post[2] === 'comments' && method === 'POST') return addComment(env, request, post[1], me, tools)

  if (path === '/api/community/chats' && method === 'GET') return listChats(env, me)
  if (path === '/api/community/chats' && method === 'POST') return openChat(env, request, me, tools)
  const chat = path.match(/^\/api\/community\/chats\/([^/]+)\/messages$/)
  if (chat && method === 'GET') return listMessages(env, url, chat[1], me)
  if (chat && method === 'POST') return sendMessage(env, request, chat[1], me, tools)

  if (path === '/api/community/profile' && method === 'GET') return json({ ok: true, profile: await profileOf(env, me) })
  if (path === '/api/community/profile' && method === 'PATCH') return editProfile(env, request, s.member, tools)
  if (path === '/api/community/members' && method === 'GET') return listMembers(env)

  return json({ error: 'לא נמצא.' }, 404)
}
