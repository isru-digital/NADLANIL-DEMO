/**
 * Prompt 98: the details of one ad on Yad2, brought through Bright Data for a signed-in broker who pasted its link.
 *
 * What leaves this file is facts of the property only: the kind of deal, the place, the price, the size, the floor,
 * what the property has, and its description with every phone number taken out. Never the advertiser (`customer`),
 * never a picture of the ad (`metaData.images`, `coverImage`), never the page itself (`page_html`), and never the
 * key. The address that is asked for is always one that server/src/yad2link.js already read and rebuilt, so nothing
 * but https://www.yad2.co.il/... can be asked for.
 */
import { cleanUnseen, readYad2Link } from './yad2link.js'

const SCRAPE = 'https://api.brightdata.com/datasets/v3/scrape?dataset_id=gd_m6gjtfmeh43we6cqc&notify=false&include_errors=true'
const SNAPSHOT = 'https://api.brightdata.com/datasets/v3/snapshot/'
/** Bright Data holds the first request up to 60 seconds before it answers 202, so it is given 65; then a look every 5 seconds, for 35 more */
export const WAITS = { ask: 65_000, every: 5_000, poll: 35_000 }
export const FETCHES_AN_HOUR = 20

const PHONE = /(?:\+?972[-\s.]?|0)(?:[2-9]|5\d|7\d)[-\s.]?\d{3}[-\s.]?\d{4}/g
const MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
const LINK = /\b(?:https?:\/\/|www\.)\S+/gi

/** at most 20 askings an hour for one broker (the same table the other brakes of the server use) */
export async function mayFetch(env, memberId) {
  const key = `yad2-fetch:${memberId}`
  const now = Date.now()
  const row = await env.DB.prepare('SELECT n, reset_at FROM rate WHERE key = ?').bind(key).first()
  if (!row || row.reset_at < now) {
    await env.DB.prepare('INSERT INTO rate (key, n, reset_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET n = 1, reset_at = excluded.reset_at').bind(key, now + 3_600_000).run()
    return true
  }
  if (row.n >= FETCHES_AN_HOUR) return false
  await env.DB.prepare('UPDATE rate SET n = n + 1 WHERE key = ?').bind(key).run()
  return true
}

/** free words that may be shown: no phone, no e-mail, no link, no unseen marks */
export function safeWords(v, max) {
  return cleanUnseen(typeof v === 'string' ? v : '')
    .replace(/\r\n?/g, '\n')
    .replace(LINK, ' ')
    .replace(MAIL, ' ')
    .replace(PHONE, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)
}

const textOf = (v) => (typeof v === 'string' ? v : v && typeof v === 'object' && typeof v.text === 'string' ? v.text : '').replace(/\s+/g, ' ').trim().slice(0, 80)
const numOf = (v, min, max) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(/[^\d.-]/g, '')) : NaN
  return Number.isFinite(n) && n >= min && n <= max ? n : null
}
const isAd = (d) => !!d && typeof d === 'object' && !Array.isArray(d) && !!d.address && typeof d.address === 'object' && ('price' in d || 'additionalDetails' in d || 'metaData' in d)

/** the object of the ad inside __NEXT_DATA__: props.pageProps.dehydratedState.queries[].state.data */
export function adObject(html) {
  const m = typeof html === 'string' ? html.match(/<script[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i) : null
  if (!m) return null
  let data
  try {
    data = JSON.parse(m[1])
  } catch {
    return null
  }
  const queries = data?.props?.pageProps?.dehydratedState?.queries
  if (!Array.isArray(queries)) return null
  for (const q of queries) {
    const d = q?.state?.data
    if (isAd(d)) return d
    // some pages keep the ad one step inside (data.data / data.item)
    for (const k of ['data', 'item', 'ad']) if (isAd(d?.[k])) return d[k]
  }
  return null
}

// what the property has: the words of the ad's own list, each read from the name of its key or from its text
const HAS = [
  [/air.?condition|tadiran|מיזוג|מזגן/i, 'מזגן'],
  [/security.?room|safe.?room|mamad|ממ["״']?ד/i, 'ממ"ד'],
  [/elevator|מעלית/i, 'מעלית'],
  [/balcon|מרפסת/i, 'מרפסת'],
  [/renovat|משופצ/i, 'משופצת'],
  [/bars|סורגים/i, 'סורגים'],
  [/furnitur|ריהוט|מרוהט/i, 'ריהוט'],
  [/boiler|solar|דוד שמש/i, 'דוד שמש'],
  [/shelter|מקלט/i, 'מקלט'],
  [/parking|חני[הי]/i, 'חניה'],
]
function featuresOf(inProperty, parking) {
  const names = []
  if (Array.isArray(inProperty)) for (const x of inProperty) names.push(typeof x === 'string' ? x : `${x?.key ?? ''} ${x?.text ?? ''}`)
  else if (inProperty && typeof inProperty === 'object')
    for (const [k, v] of Object.entries(inProperty)) if (v === true || v === 1 || (v && typeof v === 'object' && v.text)) names.push(`${k} ${typeof v === 'object' ? (v.text ?? '') : ''}`)
  const out = HAS.filter(([re]) => names.some((n) => re.test(n))).map(([, word]) => word)
  if (parking > 0 && !out.includes('חניה')) out.push('חניה')
  return out
}

/** sale or rent, from three signs together: the address the page ended on, its words, and the ad's own number */
function dealOf(rec, d) {
  let rent = 0
  let sale = 0
  const url = String(rec.final_url ?? rec.url ?? '')
  if (/\/rent(?:[/?#]|$)/i.test(url)) rent += 2
  if (/\/forsale(?:[/?#]|$)/i.test(url)) sale += 2
  const words = `${rec.page_title ?? ''}\n${String(rec.markdown ?? rec.html2text ?? '').slice(0, 800)}`
  if (/להשכרה|השכרה/.test(words)) rent += 1
  if (/למכירה|מכירה/.test(words)) sale += 1
  const sub = Number(d.subcategoryId ?? d.subCategoryId ?? d.adType)
  if (sub === 2) rent += 1
  if (sub === 1) sale += 1
  return rent > sale ? 'rent' : 'sale'
}

/**
 * One record of Bright Data -> { ok: true, link, ad } | { ok: true, link, text } | { ok: false, reason, diag }.
 * `link` is the full link of the ad when a short one was sent on to it; null when the page gave none.
 */
export function readRecord(rec) {
  if (!rec || typeof rec !== 'object') return { ok: false, reason: 'not_found', diag: 'BD-NO-DATA' }
  const end = typeof rec.final_url === 'string' && rec.final_url ? readYad2Link(rec.final_url) : null
  // the page ended somewhere that is not one ad of Yad2 (a list, the home page, another site): the ad is gone
  if (end && !end.ok) return { ok: false, reason: 'not_found', diag: 'BD-REDIRECT' }
  const link = end && !end.short ? end : null
  const d = adObject(rec.page_html)
  if (d) {
    const a = d.address ?? {}
    const more = d.additionalDetails ?? {}
    const house = a.house && typeof a.house === 'object' ? a.house : {}
    const floor = numOf(house.floor, -2, 100)
    const parking = numOf(more.parkingSpacesCount, 0, 50)
    const ad = {
      deal_type: dealOf(rec, d),
      category: /\/commercial(?:[/?#]|$)/i.test(String(rec.final_url ?? rec.url ?? '')) ? 'business' : 'home',
      property_type: textOf(more.property),
      city_name: textOf(a.city),
      neighborhood_name: textOf(a.neighborhood),
      street_name: textOf(a.street),
      rooms: numOf(more.roomsCount, 0.5, 20),
      sqm: numOf(more.squareMeter, 1, 100_000) ?? numOf(more.squareMeterBuild, 1, 100_000),
      price: numOf(d.price, 1, 2_000_000_000),
      floor: floor === null ? '' : floor === 0 ? 'קרקע' : String(Math.round(floor)),
      total_floors: numOf(more.buildingTopFloor, 1, 100),
      parking: parking === null ? null : Math.round(parking),
      features: featuresOf(d.inProperty, parking ?? 0),
      description: safeWords(d.metaData?.description, 2000),
    }
    if (ad.city_name || ad.price || ad.rooms || ad.sqm) return { ok: true, link, ad }
  }
  // no ad inside the page: the page's own words, for the reader of pasted ads on the site
  const text = safeWords(rec.markdown ?? rec.html2text, 10_000)
  return text.length >= 40 ? { ok: true, link, text } : { ok: false, reason: 'not_found', diag: 'BD-NO-DATA' }
}

const firstRecord = (body) => {
  let data
  try {
    data = JSON.parse(body)
  } catch {
    try {
      data = JSON.parse(body.split('\n').find((l) => l.trim()) ?? '')
    } catch {
      return null
    }
  }
  return Array.isArray(data) ? (data[0] ?? null) : data
}
const within = async (ms, run) => {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  try {
    return await run(ctl.signal)
  } finally {
    clearTimeout(t)
  }
}

const NOT_YET = /^(?:starting|running|building|pending|collecting|digesting)$/i
/** a short word of Bright Data about what went wrong, fit for a log: no key, no link, no phone, no mail, no page */
const shortNote = (env, raw) => {
  const text = String(raw ?? '')
  if (!text.trim()) return ''
  if (/<[a-z!/]/i.test(text)) return 'html answer'
  const key = env.BRIGHTDATA_API_KEY
  const clean = (key ? text.split(key).join('***') : text).replace(/bearer\s+\S+/gi, '***')
  return safeWords(clean, 400).replace(/\s+/g, ' ').slice(0, 120)
}
const noteOf = (env, rec, body, status) => {
  if (rec && typeof rec === 'object') return shortNote(env, [rec.error_code ?? rec.code, rec.error ?? rec.message].filter((x) => typeof x === 'string' || typeof x === 'number').join(' '))
  return status === 200 ? 'not json' : shortNote(env, body)
}

/**
 * Asks Bright Data for the page of one ad. `url` is always the clean link the shared routine built.
 * -> { rec, status } or { failed: 'not_found' | 'failed', diag, status, note }.
 */
async function askBrightData(env, url) {
  const headers = { authorization: `Bearer ${env.BRIGHTDATA_API_KEY}`, 'content-type': 'application/json' }
  let status = 0
  // the body is read inside the same time limit: an answer that starts and never ends is a timeout too
  const get = (ms, where, init) =>
    within(ms, async (signal) => {
      const res = await fetch(where, { ...init, headers, signal })
      status = res.status
      return { status: res.status, body: await res.text() }
    })
  const bad = (failed, diag, note = '') => ({ failed, diag, status, note })
  try {
    const first = await get(Number(env.BRIGHTDATA_ASK_MS) || WAITS.ask, SCRAPE, { method: 'POST', body: JSON.stringify({ input: [{ url, country: 'IL' }] }) })
    let rec = firstRecord(first.body)
    if (first.status !== 200 && first.status !== 202) return bad('failed', `BD-${first.status}`, noteOf(env, rec, first.body, first.status))
    if (rec && typeof rec.snapshot_id === 'string' && !rec.page_html) {
      const id = rec.snapshot_id
      if (!/^[A-Za-z0-9_-]{4,80}$/.test(id)) return bad('failed', 'BD-NO-DATA', 'bad snapshot id')
      const every = Number(env.BRIGHTDATA_POLL_MS) || WAITS.every
      const until = Date.now() + (Number(env.BRIGHTDATA_POLL_FOR_MS) || WAITS.poll)
      rec = null
      while (Date.now() + every <= until) {
        await new Promise((r) => setTimeout(r, every))
        const snap = await get(Math.max(1000, until - Date.now()), `${SNAPSHOT}${id}?format=json`, {})
        // 202 and 409 are both "not ready yet"
        if (snap.status === 202 || snap.status === 409) continue
        const got = firstRecord(snap.body)
        if (snap.status !== 200) return bad('failed', `BD-${snap.status}`, noteOf(env, got, snap.body, snap.status))
        if (got && !got.page_html && typeof got.status === 'string' && NOT_YET.test(got.status)) continue
        if (!got) return bad('failed', 'BD-NO-DATA', noteOf(env, got, snap.body, snap.status))
        rec = got
        break
      }
      if (!rec) return bad('failed', 'BD-TIMEOUT', 'snapshot not ready in time')
    }
    if (!rec || typeof rec !== 'object') return bad('failed', 'BD-NO-DATA', noteOf(env, null, first.body, first.status))
    // include_errors=true: a page that could not be brought comes back as a record with an error on it
    if (!rec.page_html && !rec.markdown && !rec.html2text) return { ...bad('not_found', 'BD-NO-HTML', noteOf(env, rec, '', status)), rec }
    return { rec, status }
  } catch (e) {
    return e?.name === 'AbortError' ? bad('failed', 'BD-TIMEOUT', 'no answer in time') : bad('failed', 'BD-NET', 'network error')
  }
}

/**
 * Prompt 99: one bringing of one ad, from the asking to the details, with one safe line in the log of the Worker:
 * the status of Bright Data, how long it took, the names of the fields that came (never what is in them) and, when
 * it failed, a short code. The same code goes back as `diag`, so a failure can be told apart without the log.
 */
export async function bringAd(env, url) {
  const from = Date.now()
  const asked = await askBrightData(env, url)
  const got = asked.failed ? { ok: false, reason: asked.failed, diag: asked.diag } : readRecord(asked.rec)
  const rec = asked.rec
  const line = { status: asked.status, ms: Date.now() - from, diag: got.ok ? 'OK' : got.diag }
  if (rec) line.fields = Object.keys(rec).filter((k) => /^[\w.-]{1,40}$/.test(k)).slice(0, 40).join(',')
  if (rec?.page_html) line.next_data = String(rec.page_html).includes('__NEXT_DATA__')
  if (asked.note) line.note = asked.note
  console.log(`yad2-fetch ${JSON.stringify(line)}`)
  return got
}
