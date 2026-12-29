/**
 * Prompt 108: is a property of the community still for sale. Four columns of `properties` (migrations/0010):
 *   listing_status          'active' | 'frozen' | 'sold'. Anything but 'active' is not in the feed (community.js)
 *   last_active_at          the last lift, new price, edit or "הנכס עדיין אקטואלי"
 *   stale_reminder_sent_at  the reminder that went out after 30 quiet days. NULL: none is waiting
 *   auto_removed_at         when the daily run froze it, 14 days after a reminder nobody answered
 * The column `status` of the same table is the stage of the work in the CRM and has nothing to do with any of this.
 *
 * Nothing is ever deleted here. A post of a property that went down keeps its row, its comments and its likes
 * (`deleted_at` stays for a post its writer took down by hand); back to 'active', the same post is in the feed again.
 *
 * The daily run (`staleSweep`) is safe to run twice: every step is one UPDATE that passes only while the row is still
 * the way the run found it, and a notice goes out only for a row that this very UPDATE changed.
 *
 * What a notice says: the street's name and the city. Never a building's or a flat's number, never an owner.
 */
import { sendPush } from './push.js'
import { cleanStreet } from './cleanAddress.js'

export const DAY = 24 * 3600_000
export const STALE_AFTER = 30 * DAY // quiet days before the reminder
export const REMOVE_AFTER = 14 * DAY // more quiet days, after the reminder, before the property goes down
export const LISTING = ['active', 'frozen', 'sold']
const BATCH = 100
// the daily run does not start at the very same second each day: a reminder that went out a moment late on day 30 must
// not push the taking down from day 44 to day 45
const SLACK = 3600_000

/** activity on a property: its 30 days start again and a reminder that was waiting is no longer waiting */
export const touchWrite = (env, propertyId, memberId, now) =>
  env.DB.prepare('UPDATE properties SET last_active_at = ?, stale_reminder_sent_at = NULL WHERE id = ? AND member_id = ?').bind(now, propertyId, memberId)

/** the four columns as the broker's own CRM gets them, and the day the property goes down when a reminder is waiting */
export function listingView(row) {
  const waiting = row.listing_status === 'active' && row.stale_reminder_sent_at ? row.stale_reminder_sent_at : null
  return {
    listing_status: LISTING.includes(row.listing_status) ? row.listing_status : 'active',
    last_active_at: row.last_active_at ?? row.created_at ?? null,
    stale_reminder_sent_at: waiting,
    stale_remove_at: waiting ? waiting + REMOVE_AFTER : null,
    auto_removed_at: row.listing_status === 'frozen' ? (row.auto_removed_at ?? null) : null,
  }
}

// "הגליל" is said "רחוב הגליל"; "שדרות רוטשילד" and "דרך הים" already say what they are
const NAMED = /^(רחוב|רח'|רח׳|שדרות|שד'|שד׳|שדרת|סמטת|סמטה|דרך|כיכר|ככר|מעלה|מעלות|נתיב|טיילת|מבוא|משעול|גשר|מעבר|שביל|כביש)\s/
/**
 * Where a property is, as a notice says it: "ברחוב הגליל, חיפה", or "בחיפה" when the street is not known, or nothing.
 * The street's name alone, never a building's or a flat's number.
 */
export function whereOf(row) {
  const street = cleanStreet(row.street_name ?? '').replace(/\s+\d+[א-ת]?\s*$/, '').trim()
  const city = String(row.city_name ?? '').trim()
  const named = street ? (NAMED.test(`${street} `) ? street : `רחוב ${street}`) : ''
  const place = [named, city].filter(Boolean).join(', ')
  return place ? `ב${place}` : ''
}
/** is this property out of the feed: frozen or sold */
export const isOff = (status) => status === 'frozen' || status === 'sold'

// a property counts only while a post of it is up in the feed, of a broker who is still approved
const UP = `EXISTS (SELECT 1 FROM community_posts c WHERE c.property_id = p.id AND c.member_id = p.member_id AND c.deleted_at IS NULL)
  AND EXISTS (SELECT 1 FROM members m WHERE m.id = p.member_id AND m.status = 'approved')`
const PICK = 'SELECT p.id, p.member_id, p.street_name, p.city_name FROM properties p'

/**
 * Once a day (the Cron Trigger of wrangler.toml). `now` comes in so a check can move the clock.
 * @returns {Promise<{ reminded: number, removed: number }>}
 */
export async function staleSweep(env, now = Date.now()) {
  const out = { reminded: 0, removed: 0 }
  const pushes = []

  // 14 days after a reminder with nothing done: the property is frozen. Nothing of it is deleted.
  for (let round = 0; round < 50; round++) {
    const rows = (await env.DB.prepare(`${PICK} WHERE p.listing_status = 'active' AND p.stale_reminder_sent_at IS NOT NULL AND p.stale_reminder_sent_at <= ? AND ${UP} ORDER BY p.stale_reminder_sent_at LIMIT ?`).bind(now - REMOVE_AFTER + SLACK, BATCH).all()).results ?? []
    for (const row of rows) {
      const done = await env.DB.prepare("UPDATE properties SET listing_status = 'frozen', auto_removed_at = ? WHERE id = ? AND listing_status = 'active' AND stale_reminder_sent_at IS NOT NULL AND stale_reminder_sent_at <= ?").bind(now, row.id, now - REMOVE_AFTER + SLACK).run()
      if (done.meta.changes !== 1) continue
      out.removed++
      pushes.push(sendPush(env, row.member_id, 'listing', { title: 'נכס ירד מהפיד', body: `הנכס ${whereOf(row) ? `${whereOf(row)} ` : ''}ירד מהפיד כי לא הוקפץ. אפשר להחזיר אותו בלחיצה אחת.`, url: `app/crm?v=properties&listing=${row.id}`, tag: `listing-${row.id}` }))
    }
    if (rows.length < BATCH) break
  }

  // 30 quiet days and no reminder yet: one reminder
  for (let round = 0; round < 50; round++) {
    const rows = (await env.DB.prepare(`${PICK} WHERE p.listing_status = 'active' AND p.stale_reminder_sent_at IS NULL AND COALESCE(p.last_active_at, p.created_at) <= ? AND ${UP} ORDER BY COALESCE(p.last_active_at, p.created_at) LIMIT ?`).bind(now - STALE_AFTER, BATCH).all()).results ?? []
    for (const row of rows) {
      const done = await env.DB.prepare("UPDATE properties SET stale_reminder_sent_at = ? WHERE id = ? AND listing_status = 'active' AND stale_reminder_sent_at IS NULL AND COALESCE(last_active_at, created_at) <= ?").bind(now, row.id, now - STALE_AFTER).run()
      if (done.meta.changes !== 1) continue
      out.reminded++
      pushes.push(sendPush(env, row.member_id, 'listing', { title: 'הנכס עדיין רלוונטי?', body: `הנכס שלך ${whereOf(row) ? `${whereOf(row)} ` : ''}לא הוקפץ 30 יום. הוא עדיין רלוונטי?`, url: `app/crm?v=properties&listing=${row.id}`, tag: `listing-${row.id}` }))
    }
    if (rows.length < BATCH) break
  }

  await Promise.all(pushes)
  // numbers only: no name, no address and no id in the log
  console.log(`listing: daily run, reminders=${out.reminded} removed=${out.removed}`)
  return out
}
