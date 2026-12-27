/**
 * Prompt 101: the photos of brokers' properties, kept in Cloudflare R2 (the bucket "nadlanup-media", binding
 * MEDIA_BUCKET). The bucket itself is closed to the public: a photo goes in and comes out through this Worker only.
 *
 *   POST   /api/media/upload   a signed-in broker; multipart/form-data, one field "file" -> { ok, key, url }
 *   GET    /api/media/<key>    anybody: the photo is on the community's posts and on the pages a buyer opens
 *   DELETE /api/media/<key>    the broker who uploaded it, and nobody else
 *
 * A key is u/<memberId>/<time>-<random>.<ext>: nothing of the file's own name, of the property or of a seller is in it.
 */
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

const PATH = '/api/media/'
const KEY = /^u\/[a-zA-Z0-9_-]+\/[0-9]+-[a-f0-9]+\.(jpg|png|webp)$/
const MAX = 3 * 1024 * 1024
// what a multipart body adds around the file itself
const WRAP = 16 * 1024
const PER_HOUR = 60
const HOUR = 3600_000
const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
const EXT = Object.fromEntries(Object.entries(TYPES).map(([ext, type]) => [type, ext]))
/** How long a photo that was taken off a property waits before it is deleted: "ביטול" on the screen is there for 7 seconds. */
const GRACE = 15_000

const UNAVAILABLE = 'שמירת התמונות לא זמינה כרגע. נסו שוב בעוד כמה דקות.'
const TOO_BIG = 'התמונה גדולה מדי. אפשר עד 3 מגה לתמונה.'
const NOT_PHOTO = 'אפשר להעלות רק תמונות מסוג JPG, PNG או WebP.'

/** What the file really is, by its first bytes. Its name and what it says about itself are not trusted. */
function kindOf(b) {
  const at = (from, ...bytes) => bytes.every((x, i) => b[from + i] === x)
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp'
  return ''
}

/** The body, up to `max` bytes; null when there is more. The size a request declares is not taken on trust. */
async function readUpTo(request, max) {
  if (Number(request.headers.get('content-length') ?? 0) > max) return null
  if (!request.body) return new Uint8Array(0)
  const parts = []
  let size = 0
  const reader = request.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel().catch(() => null)
      return null
    }
    parts.push(value)
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const p of parts) {
    all.set(p, at)
    at += p.byteLength
  }
  return all
}

async function upload(env, request, origin, me, tools) {
  if (!env.MEDIA_BUCKET) return json({ error: UNAVAILABLE }, 503)
  const type = request.headers.get('content-type') ?? ''
  if (!/^multipart\/form-data\s*;/i.test(type)) return json({ error: 'הבקשה לא תקינה.' }, 400)
  const raw = await readUpTo(request, MAX + WRAP)
  if (!raw) return json({ error: TOO_BIG }, 413)
  const form = await new Response(raw, { headers: { 'content-type': type } }).formData().catch(() => null)
  const file = form?.get('file')
  if (!file || typeof file === 'string') return json({ error: 'לא נבחרה תמונה.' }, 400)
  if (file.size > MAX) return json({ error: TOO_BIG }, 413)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const kind = kindOf(bytes)
  if (!kind || kind !== file.type.split(';')[0].trim().toLowerCase()) return json({ error: NOT_PHOTO }, 400)
  if (!(await tools.allowed(env, `media:${me}`, PER_HOUR, HOUR))) return json({ error: `אפשר להעלות עד ${PER_HOUR} תמונות בשעה. נסו שוב מאוחר יותר.` }, 429)

  const random = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const key = `u/${me}/${Date.now()}-${random}.${EXT[kind]}`
  await env.MEDIA_BUCKET.put(key, bytes, { httpMetadata: { contentType: kind }, customMetadata: { ownerId: String(me) } })
  return json({ ok: true, key, url: `${origin}${PATH}${key}` }, 201)
}

/** Public and never changing (a new photo has a new key). Open to a page of any site, as an <img> is anyway. */
async function show(env, request, key) {
  const none = () => json({ error: 'התמונה לא נמצאה.' }, 404)
  if (!KEY.test(key)) return none()
  if (!env.MEDIA_BUCKET) return json({ error: UNAVAILABLE }, 503)
  const head = request.method === 'HEAD'
  const got = head ? await env.MEDIA_BUCKET.head(key) : await env.MEDIA_BUCKET.get(key)
  if (!got) return none()
  return new Response(head ? null : got.body, {
    headers: {
      'content-type': TYPES[key.slice(key.lastIndexOf('.') + 1)],
      'content-length': String(got.size),
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
      'cross-origin-resource-policy': 'cross-origin',
      'access-control-allow-origin': '*',
    },
  })
}

async function remove(env, key, me) {
  if (!KEY.test(key)) return json({ error: 'התמונה לא נמצאה.' }, 404)
  if (!env.MEDIA_BUCKET) return json({ error: UNAVAILABLE }, 503)
  if (!key.startsWith(`u/${me}/`)) {
    const got = await env.MEDIA_BUCKET.head(key)
    if (got?.customMetadata?.ownerId !== String(me)) return json({ error: 'אפשר למחוק רק תמונה שהעלית.' }, 403)
  }
  await env.MEDIA_BUCKET.delete(key)
  return json({ ok: true })
}

/** The photo as anybody sees it: answered before the session and the site's address are looked at. Null: not such a request. */
export function mediaPhoto(env, request, path) {
  if (!path.startsWith(PATH) || !['GET', 'HEAD'].includes(request.method)) return null
  return show(env, request, path.slice(PATH.length))
}

/** /api/media/...: adding and deleting. `s` is the session, or null. */
export async function media(env, request, path, origin, s, tools) {
  if (!s?.member) return json({ error: 'האזור הזה פתוח למתווכים מחוברים בלבד.' }, s ? 403 : 401)
  if (path === `${PATH}upload` && request.method === 'POST') return upload(env, request, origin, s.member.id, tools)
  if (request.method === 'DELETE') return remove(env, path.slice(PATH.length), s.member.id)
  return json({ error: 'לא נמצא.' }, 404)
}

/** The key inside a photo's address, only when it is a photo of this very broker. */
function ownKey(address, memberId) {
  if (typeof address !== 'string') return null
  const at = address.indexOf(PATH)
  const key = at < 0 ? '' : address.slice(at + PATH.length)
  return KEY.test(key) && key.startsWith(`u/${memberId}/`) ? key : null
}

/**
 * Photos that came off a property or a post are deleted from the bucket too, as best we can. It waits a little and only
 * then looks whether anything of the broker still uses the photo: a delete that was undone, another property, or a post
 * that is up in the community all keep it. A failure here only leaves a file behind.
 */
export function dropUnused(env, memberId, addresses, later) {
  const keys = [...new Set(addresses.map((a) => ownKey(a, memberId)).filter(Boolean))]
  if (!keys.length || !env.MEDIA_BUCKET || !later) return
  later(
    (async () => {
      await new Promise((r) => setTimeout(r, Number(env.MEDIA_GRACE_MS ?? GRACE)))
      for (const key of keys) {
        const used = await env.DB.prepare('SELECT 1 AS yes FROM properties WHERE member_id = ? AND instr(photos_json, ?) > 0 UNION ALL SELECT 1 FROM community_posts WHERE member_id = ? AND deleted_at IS NULL AND instr(image_url, ?) > 0 LIMIT 1')
          .bind(memberId, key, memberId, key)
          .first()
        if (!used) await env.MEDIA_BUCKET.delete(key)
      }
    })(),
  )
}
