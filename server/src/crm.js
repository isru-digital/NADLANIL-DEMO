/**
 * The brokers' own CRM (MVP, stage A, 21.12.2026): the properties and the clients of each broker of the community.
 *
 * The one rule of this file: every row belongs to a broker, and every query carries `member_id = ?` with the id of
 * the broker of the session. There is no query here that reads, changes or deletes a row by its id alone, so one
 * broker can never reach a row of another: to them it simply does not exist (404).
 *
 * The public page of a property (GET /api/public/property/:id) is built from a closed list of fields. The owner's
 * name, phone and notes, the building's number and the flat's number are not on that list and never leave here.
 *
 * Prompt 92: a property can carry the link of the ad on Yad2 it was pasted from (source_url, external_source,
 * external_id). They are private like the owner's details: read only here, by member_id, and the public page asks
 * the database for its own columns by name, so a private column cannot leave by mistake. Yad2 itself is never
 * fetched from here: the link is only checked and kept.
 */
import { readYad2Link } from './yad2link.js'
import { bringAd, mayFetch } from './yad2fetch.js'
import { dropUnused } from './media.js'
import { cleanStreet, hideNumbers } from './cleanAddress.js'
import { activeLifts, postAfter, postsOfProperty, priceLifts } from './community.js'
import { LISTING, listingView } from './listing.js'
import { rentProblem } from './priceLimits.js'

/** prompt 111: 'home' is מגורים; an office or a business is מסחרי */
const groupOf = (category) => (category === 'home' ? 'home' : 'business')

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

const DEALS = ['sale', 'rent']
const STAGES = ['new', 'active', 'tour', 'negotiation', 'closed']
const CATEGORIES = ['home', 'office', 'business']
const CLIENT_TYPES = ['buyer', 'seller', 'renter', 'landlord', 'manage', 'commercial', 'land', 'pro']
const MAX_PROPERTIES = 2000
const MAX_CLIENTS = 5000
const MAX_BODY = 200_000

// ---------------------------------------------------------------- reading a field of a request
class Bad extends Error {}
const no = (text) => {
  throw new Bad(text)
}
const line = (max) => (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
/** a few lines of free words: the line breaks stay */
const words = (max) => (v) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim().slice(0, max)
const oneOf = (list, fallback) => (v) => {
  if (v === undefined || v === null || v === '') return fallback === undefined ? no('חסר') : fallback
  return list.includes(v) ? v : no('ערך לא מוכר')
}
const num = (min, max, whole = false) => (v) => {
  if (v === undefined || v === null || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n) || n < min || n > max) no('מספר לא תקין')
  return whole ? Math.round(n) : n
}
const flag = (v) => (v === true || v === 1 || v === '1' ? 1 : 0)
const list = (items, max) => (v) => JSON.stringify([...new Set((Array.isArray(v) ? v : []).map(line(max)).filter(Boolean))].slice(0, items))
/** addresses of pictures only: a picture itself (data:...) is far too big for a row, and is refused */
const photos = (v) => {
  const all = Array.isArray(v) ? v : []
  if (all.some((x) => typeof x !== 'string' || x.length > 500 || !/^(https?:\/\/|\/)[^\s"'<>]+$/.test(x))) no('כתובת של תמונה בלבד')
  return JSON.stringify(all.slice(0, 30))
}
const required = (read) => (v) => read(v) || no('חסר')
/** the link of the ad on Yad2: empty (none), or a link the shared routine accepts, kept in its clean form */
const sourceUrl = (v) => {
  if (v === undefined || v === null || v === '') return null
  if (typeof v !== 'string') no('קישור לא תקין')
  const link = readYad2Link(v)
  return link.ok ? link.url : no(link.error)
}

/** what a request may carry -> [the column, how it is read]. Nothing outside these lists reaches the database. */
const PROPERTY = {
  title: ['title', line(140)],
  deal_type: ['deal_type', oneOf(DEALS)],
  category: ['category', oneOf(CATEGORIES, 'home')],
  property_type: ['property_type', line(40)],
  city_id: ['city_id', line(20)],
  city_name: ['city_name', required(line(60))],
  neighborhood_id: ['neighborhood_id', line(40)],
  neighborhood_name: ['neighborhood_name', line(80)],
  street_id: ['street_id', line(40)],
  street_name: ['street_name', line(80)],
  building_no: ['building_no', line(12)],
  apartment_no: ['apartment_no', line(12)],
  show_building_no: ['show_building_no', flag],
  floor: ['floor', line(12)],
  total_floors: ['total_floors', num(0, 200, true)],
  rooms: ['rooms', num(0, 50)],
  sqm: ['sqm', num(0, 1_000_000)],
  price: ['price', (v) => num(0, 2_000_000_000, true)(v) ?? 0],
  parking: ['parking', num(0, 3, true)],
  condition: ['condition', line(40)],
  urban_renewal: ['urban_renewal', flag],
  features: ['features_json', list(40, 40)],
  description: ['description', words(2000)],
  photos: ['photos_json', photos],
  status: ['status', oneOf(STAGES, 'new')],
  exclusive: ['exclusive', flag],
  shared_in_community: ['shared_in_community', flag],
  coop_pct: ['coop_pct', num(0, 100)],
  seller_client_id: ['seller_client_id', line(32)],
  seller_name: ['seller_name', line(80)],
  seller_phone: ['seller_phone', line(30)],
  seller_notes: ['seller_notes', words(2000)],
  source_url: ['source_url', sourceUrl],
}

/**
 * Prompt 92: a property that comes in from a pasted ad (a new one with a link, and every PATCH) is checked harder
 * than the form's own save, because its numbers were read from free text. A field that is not there is fine; one
 * that is there has to make sense. The browser checks the same, and is not trusted.
 */
const FLOOR_WORDS = ['קרקע', 'מרתף']
function strictFields(body) {
  const fields = {}
  const given = (k) => body[k] !== undefined && body[k] !== null && body[k] !== ''
  const n = (k) => Number(body[k])
  if (given('price') && n('price') !== 0 && !(n('price') > 0 && n('price') <= 2_000_000_000)) fields.price = 'המחיר צריך להיות גדול מ-0.'
  if (given('rooms') && !(n('rooms') >= 0.5 && n('rooms') <= 20)) fields.rooms = 'מספר החדרים צריך להיות בין 0.5 ל-20.'
  if (given('sqm') && !(n('sqm') > 0 && n('sqm') <= 100_000)) fields.sqm = 'הגודל במ"ר צריך להיות גדול מ-0.'
  if (given('floor') && !FLOOR_WORDS.includes(String(body.floor).trim()) && !(/^-?\d{1,3}$/.test(String(body.floor).trim()) && n('floor') >= -2 && n('floor') <= 100)) fields.floor = 'הקומה צריכה להיות בין -2 ל-100.'
  if (given('total_floors') && !(Number.isInteger(n('total_floors')) && n('total_floors') >= 1 && n('total_floors') <= 100)) fields.total_floors = 'מספר הקומות בבניין צריך להיות בין 1 ל-100.'
  if (typeof body.description === 'string' && body.description.length > 2000) fields.description = 'התיאור ארוך מדי (עד 2,000 תווים).'
  if (typeof body.source_url === 'string' && body.source_url.length > 500) fields.source_url = 'הקישור ארוך מדי.'
  return fields
}
/** the two columns that are read from the link, never from the request */
function withSource(row) {
  if (!('source_url' in row)) return row
  const link = row.source_url ? readYad2Link(row.source_url) : null
  return { ...row, external_source: link?.ok ? link.source : null, external_id: link?.ok ? link.externalId : null }
}
const DUPLICATE = 'הנכס הזה כבר נמצא אצלך ב-CRM.'
/** the oldest property of this broker, and of this broker only, that came from the same ad */
const sameAd = (env, memberId, source, externalId) =>
  env.DB.prepare('SELECT * FROM properties WHERE member_id = ? AND external_source = ? AND external_id = ? ORDER BY created_at LIMIT 1').bind(memberId, source, externalId).first()
const CLIENT = {
  name: ['name', required(line(80))],
  phone: ['phone', line(30)],
  client_type: ['client_type', oneOf(CLIENT_TYPES, 'buyer')],
  deal_type: ['deal_type', oneOf(DEALS, '')],
  property_group: ['property_group', oneOf(['home', 'business'], '')],
  city_id: ['city_id', line(20)],
  city_name: ['city_name', line(60)],
  cities: ['cities_json', list(30, 60)],
  neighborhoods: ['neighborhoods_json', list(60, 80)],
  streets: ['streets_json', list(60, 80)],
  property_types: ['property_types_json', list(20, 40)],
  min_rooms: ['min_rooms', num(0, 50)],
  max_rooms: ['max_rooms', num(0, 50)],
  min_budget: ['min_budget', num(0, 2_000_000_000, true)],
  max_budget: ['max_budget', num(0, 2_000_000_000, true)],
  must_have: ['must_have_json', list(20, 40)],
  urban_renewal: ['urban_renewal', flag],
  looking_for: ['looking_for', words(1000)],
  notes: ['notes', words(2000)],
  status: ['status', oneOf(STAGES, 'new')],
  exclusive: ['exclusive', flag],
}

/** Reads a request by a list. `all`: a new row, every field (a missing one gets its empty value); else only what came. */
function readFields(spec, body, all) {
  const row = {}
  const fields = {}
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

// ---------------------------------------------------------------- what goes back
const arr = (text) => {
  try {
    const v = JSON.parse(text ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
/** a row as the request wrote it: `features_json` goes back as `features`, a 0/1 as false/true */
function view(spec, row) {
  const out = { id: row.id }
  for (const [key, [column, read]] of Object.entries(spec)) out[key] = column.endsWith('_json') ? arr(row[column]) : read === flag ? !!row[column] : row[column]
  if (spec === PROPERTY) {
    out.external_source = row.external_source ?? null
    out.external_id = row.external_id ?? null
    // prompt 108: is it still for sale (not the stage of the CRM, which is `status`)
    Object.assign(out, listingView(row))
  }
  out.created_at = row.created_at
  out.updated_at = row.updated_at
  return out
}

/** The closed list of the public page. Adding a field here is a decision about privacy: never one of the private ones. */
const PUBLIC_FIELDS = ['id', 'title', 'deal_type', 'category', 'property_type', 'city_name', 'neighborhood_name', 'street_name', 'floor', 'total_floors', 'rooms', 'sqm', 'price', 'parking', 'condition', 'description']
/** what the public page asks the database for, by name (prompt 92): a private column is never even read for it */
// prompt 107: "מיובא מיד 2" on the public page too. Only the yes or no is asked for: the link itself is never read here
const PUBLIC_COLUMNS = [...PUBLIC_FIELDS, 'urban_renewal', 'features_json', 'photos_json', 'member_id', 'listing_status', "(external_source = 'yad2') AS imported"].join(', ')
function publicView(row) {
  const out = {}
  for (const f of PUBLIC_FIELDS) out[f] = row[f]
  // prompt 103: a number that was typed into the street, the title or the words goes out here, before the JSON leaves
  out.street_name = cleanStreet(row.street_name)
  out.title = hideNumbers(row.title, row.street_name)
  out.description = hideNumbers(row.description, row.street_name)
  out.urban_renewal = !!row.urban_renewal
  out.imported = !!row.imported
  out.features = arr(row.features_json)
  out.photos = arr(row.photos_json)
  return out
}

// ---------------------------------------------------------------- ids
// a short, clean id for an address: 8 of 31 signs, with no 0/o, 1/l/i to mix up when it is read aloud
const SIGNS = '23456789abcdefghjkmnpqrstuvwxyz'
function shortId() {
  let id = ''
  while (id.length < 8) {
    const b = crypto.getRandomValues(new Uint8Array(1))[0]
    if (b < 248) id += SIGNS[b % 31]
  }
  return id
}
const longId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')

// ---------------------------------------------------------------- one table of a broker
const TABLES = {
  properties: { spec: PROPERTY, max: MAX_PROPERTIES, newId: shortId, id: /^[a-z0-9]{8}$/, one: 'property', many: 'properties', gone: 'הנכס לא נמצא.', full: 'הגעתם למספר הנכסים המרבי.' },
  clients: { spec: CLIENT, max: MAX_CLIENTS, newId: longId, id: /^[a-f0-9]{16}$/, one: 'client', many: 'clients', gone: 'הלקוח לא נמצא.', full: 'הגעתם למספר הלקוחות המרבי.' },
}

/** prompt 101: the photos a property has before it changes, to clean up the ones that come off it */
const photosBefore = async (env, id, memberId) => arr((await env.DB.prepare('SELECT photos_json FROM properties WHERE id = ? AND member_id = ?').bind(id, memberId).first())?.photos_json)

async function table(env, request, name, id, memberId, later) {
  const t = TABLES[name]
  const method = request.method
  if (id !== null && !t.id.test(id)) return json({ error: t.gone }, 404)

  if (id === null && method === 'GET') {
    const rows = (await env.DB.prepare(`SELECT * FROM ${name} WHERE member_id = ? ORDER BY updated_at DESC`).bind(memberId).all()).results
    return json({ ok: true, [t.many]: rows.map((r) => view(t.spec, r)) })
  }
  if (id === null && method === 'POST') {
    const body = await bodyOf(request)
    if (!body) return json({ error: 'הבקשה לא תקינה.' }, 400)
    const read = readFields(t.spec, body, true)
    const fields = { ...(name === 'properties' && body.source_url ? strictFields(body) : {}), ...read.fields }
    // prompt 111: a monthly rent above its ceiling is not saved. Round 2: with no price at all it is, as a sale is;
    // a price that was written as 0 or below is not
    if (name === 'properties' && !fields.price && !fields.deal_type && !fields.category) {
      const bad = rentProblem(read.row.deal_type, groupOf(read.row.category), body.price, true)
      if (bad) fields.price = bad
    }
    if (Object.keys(fields).length) return json({ error: fields.price && Object.keys(fields).length === 1 ? fields.price : 'חסרים פרטים או שיש פרט לא תקין.', fields }, 400)
    const row = name === 'properties' ? withSource(read.row) : read.row
    const n = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${name} WHERE member_id = ?`).bind(memberId).first()).n
    if (n >= t.max) return json({ error: t.full }, 400)
    const now = Date.now()
    // prompt 108: a new property starts its 30 days now
    if (name === 'properties') row.last_active_at = now
    const columns = ['id', 'member_id', ...Object.keys(row), 'created_at', 'updated_at']
    // the same ad twice (a double press, two tabs): the row goes in only when this broker has no row of that ad, in
    // one statement, so two requests that arrive together cannot both pass. `allowDuplicate` is the broker's own yes.
    const guard = name === 'properties' && row.external_id && body.allowDuplicate !== true
    // an id that is already taken is drawn again (the table's primary key refuses it)
    for (let i = 0; ; i++) {
      const newId = t.newId()
      try {
        const values = [newId, memberId, ...Object.values(row), now, now]
        if (guard) {
          const done = await env.DB.prepare(`INSERT INTO ${name} (${columns.join(', ')}) SELECT ${columns.map(() => '?').join(', ')} WHERE NOT EXISTS (SELECT 1 FROM properties WHERE member_id = ? AND external_source = ? AND external_id = ?)`)
            .bind(...values, memberId, row.external_source, row.external_id)
            .run()
          if (done.meta.changes !== 1) {
            const old = await sameAd(env, memberId, row.external_source, row.external_id)
            return json({ error: DUPLICATE, duplicate: old ? view(t.spec, old) : null }, 409)
          }
        } else await env.DB.prepare(`INSERT INTO ${name} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).bind(...values).run()
        return json({ ok: true, [t.one]: view(t.spec, { id: newId, ...row, created_at: now, updated_at: now }) }, 201)
      } catch (e) {
        if (i >= 4 || !/UNIQUE|PRIMARY/i.test(String(e?.message))) throw e
      }
    }
  }
  if (id !== null && method === 'GET') {
    const row = await env.DB.prepare(`SELECT * FROM ${name} WHERE id = ? AND member_id = ?`).bind(id, memberId).first()
    return row ? json({ ok: true, [t.one]: view(t.spec, row) }) : json({ error: t.gone }, 404)
  }
  // PUT is the form's own save. PATCH (prompt 92) changes the same way, for a property only, with the harder checks
  // of a pasted ad: a new price and details from the ad, or the ad's link on a property that was already there.
  if (id !== null && (method === 'PUT' || (method === 'PATCH' && name === 'properties'))) {
    const body = await bodyOf(request)
    if (!body) return json({ error: 'הבקשה לא תקינה.' }, 400)
    const read = readFields(t.spec, body, false)
    const fields = { ...(method === 'PATCH' ? strictFields(body) : {}), ...read.fields }
    // prompt 111: a save that carries the price, the deal or the category is checked on the property as it will be.
    // One that carries none of them (a stage, a note) passes, so an old property above the ceiling is not locked.
    if (name === 'properties' && !Object.keys(fields).length && ['price', 'deal_type', 'category'].some((c) => c in read.row)) {
      const old = await env.DB.prepare('SELECT price, deal_type, category FROM properties WHERE id = ? AND member_id = ?').bind(id, memberId).first()
      if (!old) return json({ error: t.gone }, 404)
      const next = { ...old, ...read.row }
      // round 2: no price is fine (the 0 that is stored means "none"); a 0 that this request itself wrote is not
      const bad = rentProblem(next.deal_type, groupOf(next.category), body.price !== undefined ? body.price : old.price || null, true)
      if (bad) return json({ error: bad, fields: { price: bad } }, 400)
    }
    if (Object.keys(fields).length) return json({ error: 'יש פרט לא תקין.', fields }, 400)
    const row = name === 'properties' ? withSource(read.row) : read.row
    if (method === 'PATCH' && !Object.keys(row).length) return json({ error: 'אין מה לעדכן.' }, 400)
    const before = 'photos_json' in row ? await photosBefore(env, id, memberId) : []
    const at = Date.now()
    // prompt 108: an edit that changed something is activity: the 30 days start again and a waiting reminder is
    // dropped. A save that changed nothing (the browser sending the same card again) is not activity.
    if (name === 'properties') {
      const was = await env.DB.prepare('SELECT * FROM properties WHERE id = ? AND member_id = ?').bind(id, memberId).first()
      if (was && Object.keys(row).some((c) => String(row[c] ?? '') !== String(was[c] ?? ''))) Object.assign(row, { last_active_at: at, stale_reminder_sent_at: null })
    }
    const sets = [...Object.keys(row), 'updated_at']
    const done = await env.DB.prepare(`UPDATE ${name} SET ${sets.map((c) => `${c} = ?`).join(', ')} WHERE id = ? AND member_id = ?`).bind(...Object.values(row), at, id, memberId).run()
    if (done.meta.changes !== 1) return json({ error: t.gone }, 404)
    const saved = await env.DB.prepare(`SELECT * FROM ${name} WHERE id = ? AND member_id = ?`).bind(id, memberId).first()
    const now = arr(row.photos_json)
    dropUnused(env, memberId, before.filter((p) => !now.includes(p)), later)
    return json({ ok: true, [t.one]: view(t.spec, saved) })
  }
  if (id !== null && method === 'DELETE') {
    const before = name === 'properties' ? await photosBefore(env, id, memberId) : []
    const done = await env.DB.prepare(`DELETE FROM ${name} WHERE id = ? AND member_id = ?`).bind(id, memberId).run()
    if (done.meta.changes !== 1) return json({ error: t.gone }, 404)
    dropUnused(env, memberId, before, later)
    return json({ ok: true })
  }
  return json({ error: 'לא נמצא.' }, 404)
}

/**
 * POST /api/crm/yad2/check { url }: is the link a good link of one ad, and does this broker already hold that ad.
 * The search is by the session's member_id alone: whether another broker saved the same ad is never looked at.
 */
async function checkAd(env, request, memberId) {
  const body = await bodyOf(request)
  if (!body) return json({ error: 'הבקשה לא תקינה.' }, 400)
  const link = readYad2Link(typeof body.url === 'string' ? body.url : '')
  if (!link.ok) return json({ error: link.error, code: link.code }, 400)
  const old = await sameAd(env, memberId, link.source, link.externalId)
  return json({ ok: true, url: link.url, external_id: link.externalId, duplicate: old ? view(PROPERTY, old) : null })
}

/**
 * Prompt 98. POST /api/crm/properties/yad2-fetch { url, force? }: the details of the ad behind a link of Yad2.
 * In this order, so nothing is asked for outside before it must be:
 *   1. the link is read by the shared routine (anything that is not one ad of Yad2 -> 400)
 *   2. the broker already holds this ad, and did not say `force` -> the existing property, and nothing is asked
 *   3. no key on this server -> 503 { reason: 'unavailable' }
 *   4. more than 20 askings this hour -> 429
 * Only facts of the property come back (see yad2fetch.js): never the page, the advertiser, a picture or the key.
 */
async function fetchAd(env, request, memberId) {
  const body = await bodyOf(request)
  if (!body) return json({ ok: false, error: 'הבקשה לא תקינה.' }, 400)
  const link = readYad2Link(typeof body.url === 'string' ? body.url : '')
  if (!link.ok) return json({ ok: false, error: link.error, code: link.code }, 400)
  if (body.force !== true) {
    const old = await sameAd(env, memberId, link.source, link.externalId)
    if (old) return json({ ok: false, reason: 'duplicate', source_url: link.url, duplicate: view(PROPERTY, old) })
  }
  if (!env.BRIGHTDATA_API_KEY) return json({ ok: false, reason: 'unavailable', diag: 'BD-NO-KEY' }, 503)
  if (!(await mayFetch(env, memberId))) return json({ ok: false, reason: 'rate', error: 'הגעת ל-20 שליפות בשעה. אפשר להדביק את פרטי המודעה או למלא ידנית, ולנסות שוב בעוד שעה.' }, 429)
  const got = await bringAd(env, link.url)
  if (!got.ok) return json({ ok: false, reason: got.reason, diag: got.diag }, got.reason === 'not_found' ? 404 : 502)
  // a short link that was sent on to the full ad: the full link is the source, and the one a duplicate is known by
  const end = got.link ?? link
  const old = await sameAd(env, memberId, end.source, end.externalId)
  return json({ ok: true, source_url: end.url, ...(got.ad ? { ad: got.ad } : { text: got.text }), duplicate: old ? view(PROPERTY, old) : null })
}

/**
 * Prompt 103. POST /api/crm/properties/:id/price { price }: "עדכון מחיר". The property is looked for by its id AND the
 * session's broker, so another broker's property does not exist here (404).
 * A property that is up in the community takes its post with it: the new price, the top of the feed, and the mark
 * "~priceat" the tag "עדכון מחיר" is drawn from. One that is not up changes in the CRM alone, and is never published
 * from here. The same price again is refused, so it can never be a free lift. A price the broker hid stays hidden.
 * Everything is written in one batch: the CRM and the feed cannot part ways. No new column is needed for any of it.
 */
async function reprice(env, request, id, memberId) {
  const gone = () => json({ error: TABLES.properties.gone }, 404)
  if (!TABLES.properties.id.test(id)) return gone()
  const row = await env.DB.prepare('SELECT price, listing_status, deal_type, category FROM properties WHERE id = ? AND member_id = ?').bind(id, memberId).first()
  if (!row) return gone()
  // prompt 108, round 2: a frozen or sold property keeps its new price, and nothing of it is lifted or counted again
  const off = row.listing_status === 'frozen' || row.listing_status === 'sold'
  const body = await bodyOf(request)
  if (!body) return json({ error: 'הבקשה לא תקינה.' }, 400)
  const price = body.price
  if (typeof price !== 'number' || !Number.isInteger(price) || price <= 0 || price > 2_000_000_000) return json({ error: 'המחיר צריך להיות מספר שלם וגדול מ-0.', code: 'bad_price' }, 400)
  // prompt 111: the ceiling of a monthly rent
  const over = rentProblem(row.deal_type, groupOf(row.category), price)
  if (over) return json({ error: over, code: 'rent_limit', fields: { price: over } }, 400)
  const same = () => json({ error: 'זה כבר המחיר של הנכס.', code: 'same_price' }, 409)
  if (row.price === price) return same()
  const now = Date.now()
  const lifts = off ? [] : await priceLifts(env, id, memberId, price, now)
  const [done] = await env.DB.batch([
    // two taps at once: only the first one finds a price that is not the new one
    off
      ? env.DB.prepare('UPDATE properties SET price = ?, updated_at = ? WHERE id = ? AND member_id = ? AND price <> ?').bind(price, now, id, memberId, price)
      : env.DB.prepare('UPDATE properties SET price = ?, updated_at = ?, last_active_at = ?, stale_reminder_sent_at = NULL WHERE id = ? AND member_id = ? AND price <> ?').bind(price, now, now, id, memberId, price),
    ...lifts.map((l) => l.write),
  ])
  if (done.meta.changes !== 1) return same()
  const saved = await env.DB.prepare('SELECT * FROM properties WHERE id = ? AND member_id = ?').bind(id, memberId).first()
  if (!saved) return gone()
  const posts = (await Promise.all(lifts.map((l) => postAfter(env, l.id, memberId)))).filter(Boolean)
  return json({ ok: true, property: view(PROPERTY, saved), posts })
}

/**
 * Prompt 108. POST /api/crm/properties/:id/listing { status: 'active' | 'frozen' | 'sold' }.
 * Only the property's own broker: another broker's property is refused out loud (403), and one that is not there is 404.
 *   'active'  the property is (back) in the feed, its 30 days start again, a waiting reminder is dropped, and its
 *             posts that are up go to the top. This is also "הנכס עדיין אקטואלי", so it is not held by the 24 hours.
 *   'frozen', 'sold'  the property leaves the feed. Its posts, comments, photos and details all stay as they are.
 */
async function setListing(env, request, id, memberId) {
  const gone = () => json({ error: TABLES.properties.gone }, 404)
  if (!TABLES.properties.id.test(id)) return gone()
  const row = await env.DB.prepare('SELECT member_id FROM properties WHERE id = ?').bind(id).first()
  if (!row) return gone()
  if (row.member_id !== memberId) return json({ error: 'רק מי שהנכס שלו יכול לשנות את הסטטוס.' }, 403)
  const body = await bodyOf(request)
  if (!body || !LISTING.includes(body.status)) return json({ error: 'סטטוס לא מוכר.', fields: { status: 'ערך לא מוכר' } }, 400)
  const now = Date.now()
  if (body.status === 'active') {
    const lifts = await activeLifts(env, id, memberId, now)
    await env.DB.batch([
      env.DB.prepare("UPDATE properties SET listing_status = 'active', last_active_at = ?, stale_reminder_sent_at = NULL, auto_removed_at = NULL, updated_at = ? WHERE id = ? AND member_id = ?").bind(now, now, id, memberId),
      ...lifts.map((l) => l.write),
    ])
  } else {
    // a property the broker froze or sold by hand is not one the daily run took down
    await env.DB.prepare('UPDATE properties SET listing_status = ?, stale_reminder_sent_at = NULL, auto_removed_at = NULL, updated_at = ? WHERE id = ? AND member_id = ?').bind(body.status, now, id, memberId).run()
  }
  const saved = await env.DB.prepare('SELECT * FROM properties WHERE id = ? AND member_id = ?').bind(id, memberId).first()
  if (!saved) return gone()
  return json({ ok: true, property: view(PROPERTY, saved), posts: await postsOfProperty(env, id, memberId) })
}

/** /api/crm/...: for a signed-in, approved broker only. `member` comes from the session, never from the request. */
export async function crm(env, request, path, member, tools = {}) {
  if (path === '/api/crm/properties/yad2-fetch') return request.method === 'POST' ? fetchAd(env, request, member.id) : json({ error: 'לא נמצא.' }, 404)
  if (path === '/api/crm/yad2/check') return request.method === 'POST' ? checkAd(env, request, member.id) : json({ error: 'לא נמצא.' }, 404)
  const priced = path.match(/^\/api\/crm\/properties\/([^/]+)\/price$/)
  if (priced) return request.method === 'POST' ? reprice(env, request, priced[1], member.id) : json({ error: 'לא נמצא.' }, 404)
  const listed = path.match(/^\/api\/crm\/properties\/([^/]+)\/listing$/)
  if (listed) return request.method === 'POST' ? setListing(env, request, listed[1], member.id) : json({ error: 'לא נמצא.' }, 404)
  const m = path.match(/^\/api\/crm\/(properties|clients)(?:\/([^/]+))?$/)
  if (!m) return json({ error: 'לא נמצא.' }, 404)
  return table(env, request, m[1], m[2] ?? null, member.id, tools.later)
}

/** GET /api/public/property/:id: the page a client opens. The public fields, and who the broker is. */
export async function publicProperty(env, id) {
  if (!/^[a-z0-9]{8}$/.test(id)) return json({ error: 'הנכס לא נמצא.' }, 404)
  const row = await env.DB.prepare(`SELECT ${PUBLIC_COLUMNS} FROM properties WHERE id = ?`).bind(id).first()
  if (!row) return json({ error: 'הנכס לא נמצא.' }, 404)
  // a broker who is no longer approved has no public pages
  const broker = await env.DB.prepare("SELECT name, phone, work, office_name FROM members WHERE id = ? AND status = 'approved'").bind(row.member_id).first()
  if (!broker) return json({ error: 'הנכס לא נמצא.' }, 404)
  // prompt 108: frozen or sold: the page says so and gives nothing of the property, not a price and not a photo
  // round 2: the buyer still sees whose property it was, to ask about others. The phone as the open page gives it.
  if (row.listing_status !== 'active') return json({ error: 'הנכס כבר לא זמין.', code: 'unavailable', broker: { name: broker.name, phone: broker.phone } }, 410)
  return json({ ok: true, property: publicView(row), broker: { name: broker.name, phone: broker.phone, office_name: broker.work === 'office' ? broker.office_name : '' } })
}
