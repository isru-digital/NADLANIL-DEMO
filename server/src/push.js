/**
 * Prompt 89 (23.12.2026): notices on the phone's own screen (Web Push), for a broker who turned them on in
 * "החשבון שלי". Three kinds: a new message in a chat, a new comment on my post, a new match.
 *
 * Everything here is the Workers' own Web Crypto: no package of Node.
 *   - the server says who it is with a VAPID token (RFC 8292): a JWT signed with ES256
 *   - the words of the notice are sealed for the one phone they go to (RFC 8291, "aes128gcm")
 * The keys: VAPID_PUBLIC_KEY (wrangler.toml), VAPID_SUBJECT (wrangler.toml) and VAPID_PRIVATE_KEY, which is a secret
 * of the Worker ONLY (wrangler secret put VAPID_PRIVATE_KEY): it is never in the code and never in git.
 * With no private key nothing is sent and nothing fails: a message or a comment is written exactly as before.
 *
 * What a notice may say is short and fixed: who it is from by the FIRST name alone, never the words of the message
 * or of the comment, never a phone, an owner, a building's or a flat's number. The lock screen is a public place.
 */
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
const enc = new TextEncoder()
const HOUR = 3600_000
export const MAX_DEVICES = 10
export const KINDS = ['chat', 'match', 'comment']
// prompt 108: a notice about a property of mine that went quiet has no switch of its own: it goes to every device
// the broker turned notices on in
const ALWAYS = ['listing']
const MEMBER_ID = /^[a-f0-9]{16}$/

// ---------------------------------------------------------------- bytes
export const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export function fromB64url(text) {
  if (typeof text !== 'string' || text.length > 400 || !/^[A-Za-z0-9_-]+={0,2}$/.test(text)) return null
  try {
    const bin = atob(text.replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/'))
    return Uint8Array.from(bin, (c) => c.charCodeAt(0))
  } catch {
    return null
  }
}
const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}
const hkdf = async (salt, ikm, info, length) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), length * 8))

// ---------------------------------------------------------------- VAPID (RFC 8292)
/**
 * A key as it was typed into the settings: spaces, line ends and one pair of quotes around it are dropped. Only the
 * edges are touched, never what is between them.
 */
export function cleanKey(v) {
  const raw = String(v ?? '')
  let text = raw.trim()
  const q = text[0]
  if (text.length >= 2 && (q === '"' || q === "'") && text.at(-1) === q) text = text.slice(1, -1).trim()
  return { text, cleaned: text !== raw }
}
/** the name of what went wrong, and nothing else of it: never the words of an error, which may quote what it was given */
const errName = (e) => (typeof e?.name === 'string' && /^[A-Za-z]{1,40}$/.test(e.name) ? e.name : 'Error')
class KeyTrouble extends Error {
  constructor(name) {
    super(name)
    this.name = name
  }
}

let checked = null
/**
 * The server's pair, loaded once for each running copy of the Worker and tried on the spot: the private number has
 * to sign something that the public point accepts, and a notice has to seal. So a pair that does not belong
 * together, or a key that was saved with a stray character, shows as "off" and as one line in the log, instead of
 * as notices that silently never arrive.
 * The private number (32 bytes) is loaded as a JWK next to the public point's x and y: the one form of a bare
 * number that Web Crypto takes, in Workers and everywhere else (PKCS8 would need a wrapper built by hand).
 * @returns {Promise<{ configured: boolean, ok: boolean, stage: string, err: string, publicBytes: number, privateBytes: number, cleaned: boolean, pair: boolean, key: CryptoKey | null, publicText: string }>}
 */
export async function pushState(env) {
  const pubRaw = String(env.VAPID_PUBLIC_KEY ?? '')
  const privRaw = String(env.VAPID_PRIVATE_KEY ?? '')
  if (checked && checked.pubRaw === pubRaw && checked.privRaw === privRaw) return checked.state
  const pubText = cleanKey(pubRaw)
  const privText = cleanKey(privRaw)
  const state = { configured: !!pubText.text && !!privText.text, ok: false, stage: '', err: '', publicBytes: 0, privateBytes: 0, cleaned: pubText.cleaned || privText.cleaned, pair: false, key: null, publicText: pubText.text.replace(/=+$/, '') }
  if (state.configured) {
    let stage = 'key'
    try {
      const pub = fromB64url(pubText.text)
      const d = fromB64url(privText.text)
      state.publicBytes = pub?.length ?? 0
      state.privateBytes = d?.length ?? 0
      if (!pub || !d) throw new KeyTrouble('BadEncoding')
      if (pub.length !== 65 || pub[0] !== 4 || d.length !== 32) throw new KeyTrouble('BadLength')
      const alg = { name: 'ECDSA', namedCurve: 'P-256' }
      const verifyKey = await crypto.subtle.importKey('raw', pub, alg, false, ['verify'])
      let key
      try {
        key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33)), d: b64url(d) }, alg, false, ['sign'])
      } catch (e) {
        // a number that does not belong to this point is refused here by some engines, and only at the signature by others
        throw new KeyTrouble(errName(e) === 'Error' ? 'KeyRefused' : errName(e))
      }
      stage = 'sign'
      const probe = enc.encode('nadlanup push self-check')
      const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, probe)
      state.pair = new Uint8Array(sig).length === 64 && (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verifyKey, sig, probe))
      if (!state.pair) throw new KeyTrouble('PairMismatch')
      stage = 'seal'
      // a notice sealed for a made-up device, so that every step of the sealing has run once in this engine
      const device = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
      const sealed = await sealFor(new Uint8Array(await crypto.subtle.exportKey('raw', device.publicKey)), crypto.getRandomValues(new Uint8Array(16)), '{"title":"self-check"}')
      if (sealed.length < 86 + 17) throw new KeyTrouble('BadSeal')
      state.key = key
      state.ok = true
    } catch (e) {
      state.stage = stage
      state.err = errName(e)
    }
    if (!state.ok) console.log(stateLine(state))
  }
  checked = { pubRaw, privRaw, state }
  return state
}
/** what the log may say about the keys: the step, the error's name, two lengths and two yes/no. Never a character of a key */
const stateLine = (st) => `push: keys not usable stage=${st.stage} err=${st.err} publicBytes=${st.publicBytes} privateBytes=${st.privateBytes} cleaned=${st.cleaned} pair=${st.pair}`

/** "vapid t=..., k=...": who sends, signed for the one push service the notice goes to, good for 12 hours */
export async function vapidHeader(env, endpoint, now = Date.now()) {
  const st = await pushState(env)
  if (!st.ok) return null
  const head = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64url(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: String(env.VAPID_SUBJECT || 'mailto:nadlanup.office@gmail.com').trim() })))
  // Web Crypto gives the signature as r and s, 32 bytes each, which is the form a JWT asks for (not DER)
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, st.key, enc.encode(`${head}.${claims}`))
  return `vapid t=${head}.${claims}.${b64url(sig)}, k=${st.publicText}`
}

// ---------------------------------------------------------------- the sealed words (RFC 8291, aes128gcm)
/**
 * @param {Uint8Array} p256dh the phone's public key (65 bytes)
 * @param {Uint8Array} auth the phone's secret (16 bytes)
 * @param {string} text what the phone's Service Worker gets
 * @returns {Promise<Uint8Array>} one record: salt (16) | record size (4) | key length (1) | the server's key (65) | the sealed words
 */
export async function sealFor(p256dh, auth, text) {
  const mine = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const myPublic = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey))
  const theirs = await crypto.subtle.importKey('raw', p256dh, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, mine.privateKey, 256))
  const ikm = await hkdf(auth, shared, join(enc.encode('WebPush: info\0'), p256dh, myPublic), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)
  // 0x02 after the words: this is the last (and only) record
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), join(enc.encode(text), new Uint8Array([2]))))
  return join(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([myPublic.length]), myPublic, sealed)
}

// ---------------------------------------------------------------- what a browser may register
/**
 * The address a notice is sent to comes from the browser, so it is checked as a stranger's: https only, and only
 * the push services of the browsers themselves. Anything else (another site, a bare number, this machine, an inner
 * network) is refused, so the Worker can never be made to call an address of somebody's choice.
 */
export function pushEndpoint(v) {
  if (typeof v !== 'string' || v.length < 20 || v.length > 1000) return null
  let url
  try {
    url = new URL(v)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return null
  const host = url.hostname.toLowerCase()
  const ok = host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com' || host === 'web.push.apple.com' || host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com')
  return ok ? url.href : null
}
const deviceWords = (ua) => {
  const s = String(ua ?? '')
  const device = /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows' : /Macintosh|Mac OS/.test(s) ? 'Mac' : /Linux/.test(s) ? 'Linux' : 'אחר'
  const browser = /Edg\//.test(s) ? 'Edge' : /Firefox\//.test(s) ? 'Firefox' : /Chrome\/|CriOS\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : ''
  return `${device}${browser ? ' ' + browser : ''}`
}
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')
const prefsOf = (row) => ({ notify_chat: !!row.notify_chat, notify_match: !!row.notify_match, notify_comment: !!row.notify_comment })
/** both keys are set (whether they also work is pushState's to say) */
export const pushReady = (env) => !!cleanKey(env.VAPID_PRIVATE_KEY).text && fromB64url(cleanKey(env.VAPID_PUBLIC_KEY).text)?.length === 65
async function bodyOf(request) {
  try {
    const text = await request.text()
    if (text.length > 4000) return null
    const v = JSON.parse(text || '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

/** sign-out on this device: the phone's registration goes with the session, so the next one to sign in gets nothing of it */
export async function dropDevice(env, memberId, endpoint) {
  const clean = pushEndpoint(endpoint)
  if (!clean || !memberId) return 0
  return (await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND member_id = ?').bind(clean, memberId).run()).meta?.changes ?? 0
}

// ---------------------------------------------------------------- /api/push/*
/** @param s the session, or null. @param tools { allowed } */
export async function pushApi(env, request, path, s, tools) {
  const method = request.method
  // the server's public key: what a browser needs in order to register. Nothing else is public here
  // "off" says nothing of why (that is one line in the log), and is never kept by a browser or a proxy (no-store, in json)
  if (path === '/api/push/public-key' && method === 'GET') {
    const st = await pushState(env)
    return json(st.ok ? { ok: true, enabled: true, publicKey: st.publicText } : { ok: true, enabled: false })
  }

  if (!s) return json({ error: 'האזור הזה פתוח למתווכים מחוברים בלבד.' }, 401)
  if (!s.member) return json({ error: 'האזור הזה פתוח למתווכים מחוברים בלבד.' }, 403)
  const me = s.member.id

  if (path === '/api/push/subscribe' && method === 'POST') {
    const b = await bodyOf(request)
    if (!b) return json({ error: 'הבקשה לא תקינה.' }, 400)
    const endpoint = pushEndpoint(b.endpoint)
    if (!endpoint) return json({ error: 'כתובת ההתראות של הדפדפן לא מוכרת.', fields: { endpoint: 'לא תקין' } }, 400)
    const p256dh = fromB64url(b.keys?.p256dh)
    const auth = fromB64url(b.keys?.auth)
    if (!p256dh || p256dh.length !== 65 || p256dh[0] !== 4) return json({ error: 'מפתח ההתראות של הדפדפן לא תקין.', fields: { p256dh: 'לא תקין' } }, 400)
    if (!auth || auth.length !== 16) return json({ error: 'מפתח ההתראות של הדפדפן לא תקין.', fields: { auth: 'לא תקין' } }, 400)
    if (!(await tools.allowed(env, `push-sub:${me}`, 40, HOUR))) return json({ error: 'יותר מדי פעולות בזמן קצר. נסו שוב בעוד כמה דקות.' }, 429)
    const now = Date.now()
    const keys = [b64url(p256dh), b64url(auth)]
    const ua = deviceWords(request.headers.get('user-agent'))
    const was = await env.DB.prepare('SELECT * FROM push_subscriptions WHERE endpoint = ?').bind(endpoint).first()
    if (was && was.member_id === me) {
      await env.DB.prepare('UPDATE push_subscriptions SET p256dh = ?, auth = ?, user_agent_short = ?, updated_at = ? WHERE id = ?').bind(...keys, ua, now, was.id).run()
    } else if (was) {
      // the same phone, another account: the registration moves to whoever is signed in now, with that account's own choices
      const mine = await env.DB.prepare('SELECT * FROM push_subscriptions WHERE member_id = ? ORDER BY updated_at DESC LIMIT 1').bind(me).first()
      const p = mine ?? { notify_chat: 1, notify_match: 1, notify_comment: 1 }
      await env.DB.prepare('UPDATE push_subscriptions SET member_id = ?, p256dh = ?, auth = ?, notify_chat = ?, notify_match = ?, notify_comment = ?, user_agent_short = ?, updated_at = ? WHERE id = ?').bind(me, ...keys, p.notify_chat, p.notify_match, p.notify_comment, ua, now, was.id).run()
    } else {
      // a new device follows the choices this broker already made on another one
      const mine = await env.DB.prepare('SELECT * FROM push_subscriptions WHERE member_id = ? ORDER BY updated_at DESC LIMIT 1').bind(me).first()
      const p = mine ?? { notify_chat: 1, notify_match: 1, notify_comment: 1 }
      await env.DB.prepare('INSERT INTO push_subscriptions (id, member_id, endpoint, p256dh, auth, notify_chat, notify_match, notify_comment, user_agent_short, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(newId(), me, endpoint, ...keys, p.notify_chat, p.notify_match, p.notify_comment, ua, now, now).run()
    }
    // up to ten devices for a broker: the ones that were used longest ago go
    await env.DB.prepare('DELETE FROM push_subscriptions WHERE member_id = ? AND id NOT IN (SELECT id FROM push_subscriptions WHERE member_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?)').bind(me, me, MAX_DEVICES).run()
    const row = await env.DB.prepare('SELECT * FROM push_subscriptions WHERE endpoint = ? AND member_id = ?').bind(endpoint, me).first()
    return json({ ok: true, enabled: (await pushState(env)).ok, preferences: prefsOf(row ?? { notify_chat: 1, notify_match: 1, notify_comment: 1 }) })
  }

  if (path === '/api/push/preferences' && method === 'PATCH') {
    const b = await bodyOf(request)
    if (!b) return json({ error: 'הבקשה לא תקינה.' }, 400)
    const set = []
    const args = []
    for (const k of KINDS) {
      const v = b[`notify_${k}`]
      if (v === undefined) continue
      if (typeof v !== 'boolean') return json({ error: 'יש פרט לא תקין.', fields: { [`notify_${k}`]: 'לא תקין' } }, 400)
      set.push(`notify_${k} = ?`)
      args.push(v ? 1 : 0)
    }
    if (!set.length) return json({ error: 'אין מה לעדכן.' }, 400)
    if (!(await tools.allowed(env, `push-pref:${me}`, 120, HOUR))) return json({ error: 'יותר מדי פעולות בזמן קצר. נסו שוב בעוד כמה דקות.' }, 429)
    // the choice is the broker's: it holds on every device of this broker, and on nobody else's
    await env.DB.prepare(`UPDATE push_subscriptions SET ${set.join(', ')} WHERE member_id = ?`).bind(...args, me).run()
    const row = await env.DB.prepare('SELECT * FROM push_subscriptions WHERE member_id = ? ORDER BY updated_at DESC LIMIT 1').bind(me).first()
    if (!row) return json({ error: 'ההתראות לא פעילות במכשיר הזה.' }, 404)
    return json({ ok: true, preferences: prefsOf(row) })
  }

  if (path === '/api/push/subscribe' && method === 'DELETE') {
    const b = await bodyOf(request)
    const endpoint = pushEndpoint(b?.endpoint)
    if (!endpoint) return json({ error: 'כתובת ההתראות של הדפדפן לא מוכרת.' }, 400)
    return json({ ok: true, removed: await dropDevice(env, me, endpoint) })
  }
  return json({ error: 'לא נמצא.' }, 404)
}

// ---------------------------------------------------------------- sending
/** an inner path of the site, with no address of another site in it. Anything else is the feed */
export const innerPath = (v) => (typeof v === 'string' && v.length <= 200 && /^app\/[A-Za-z0-9/_-]*(\?[A-Za-z0-9=&_%-]*)?$/.test(v) && !v.includes('//') ? v : 'app/community')
/** the first name alone, as it shows in the community: letters only, so nothing else can ride on it to a lock screen */
export function firstName(row) {
  const name = String((row?.license_status === 'verified' ? row?.name : row?.display_name || row?.name) ?? '')
  const first = (name.trim().split(/\s+/)[0] ?? '').replace(/[^\p{L}'־-]/gu, '').slice(0, 20)
  return first.length >= 2 ? first : ''
}

/**
 * One notice to every device of one broker that asked for this kind. Never throws: a notice that fails is a line in
 * the log (the kind and the answer's number only, never a key, a token or an address) and nothing else.
 * @param {'chat' | 'match' | 'comment' | 'listing'} kind
 * @param {{ title: string, body: string, url?: string, tag?: string }} notice
 * @returns {Promise<{ sent: number, gone: number, failed: number, skipped?: string }>}
 */
export async function sendPush(env, memberId, kind, notice) {
  const out = { sent: 0, gone: 0, failed: 0 }
  try {
    if ((!KINDS.includes(kind) && !ALWAYS.includes(kind)) || !MEMBER_ID.test(String(memberId))) return { ...out, skipped: 'bad-call' }
    const st = await pushState(env)
    if (!st.configured) {
      console.log('push: no VAPID key on this server, nothing was sent')
      return { ...out, skipped: 'no-key' }
    }
    // keys that are set but do not work: nothing is sent and no row is touched (the line about them is already in the log)
    if (!st.ok) return { ...out, skipped: 'bad-key' }
    const { results } = await env.DB.prepare(`SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE member_id = ?${ALWAYS.includes(kind) ? '' : ` AND notify_${kind} = 1`} ORDER BY updated_at DESC LIMIT ?`).bind(memberId, MAX_DEVICES).all()
    if (!results?.length) return out
    const text = JSON.stringify({ title: String(notice.title).slice(0, 80), body: String(notice.body).slice(0, 140), url: innerPath(notice.url), tag: String(notice.tag ?? kind).slice(0, 60) })
    for (const row of results) {
      // the step a notice is at, so that a failure says where it happened and nothing else
      let stage = 'row'
      try {
        // the address is checked again on the way out, whatever is kept in the table
        const endpoint = pushEndpoint(row.endpoint)
        const p256dh = fromB64url(row.p256dh)
        const auth = fromB64url(row.auth)
        if (!endpoint || p256dh?.length !== 65 || auth?.length !== 16) throw new KeyTrouble('BadRow')
        stage = 'sign'
        const authorization = await vapidHeader(env, endpoint)
        if (!authorization) throw new KeyTrouble('NoHeader')
        stage = 'seal'
        const body = await sealFor(p256dh, auth, text)
        stage = 'network'
        const res = await fetch(endpoint, { method: 'POST', redirect: 'manual', headers: { authorization, ttl: '86400', urgency: 'normal', 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream' }, body })
        if (res.status === 404 || res.status === 410) {
          // the phone is no longer registered there: the row is dead
          await env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(row.id).run()
          out.gone++
        } else if (res.status >= 200 && res.status < 300) out.sent++
        else {
          out.failed++
          console.log(`push: ${kind} was refused with ${res.status}`)
        }
      } catch (e) {
        out.failed++
        console.log(`push: ${kind} could not be sent stage=${stage} err=${errName(e)}`)
      }
    }
  } catch (e) {
    console.log(`push: sending failed err=${errName(e)}`)
  }
  return out
}

const SENDER = 'SELECT m.name, m.license_status, pr.display_name FROM members m LEFT JOIN member_profiles pr ON pr.member_id = m.id WHERE m.id = ?'
/** a new message in a chat: to the other broker of the chat, never to the one who wrote it */
export async function sendChatPush(env, toId, fromId) {
  if (!toId || toId === fromId) return { sent: 0, gone: 0, failed: 0, skipped: 'self' }
  const first = pushReady(env) ? firstName(await env.DB.prepare(SENDER).bind(fromId).first()) : ''
  return sendPush(env, toId, 'chat', { title: 'הודעה חדשה במתווכים לעסקאות', body: first ? `הודעה חדשה מ${first}` : 'קיבלת הודעה חדשה', url: 'app/chats', tag: `chat-${fromId}` })
}
/** a new comment on a post: to the post's writer, never to somebody who comments on a post of their own */
export async function sendCommentPush(env, ownerId, fromId, postId) {
  if (!ownerId || ownerId === fromId) return { sent: 0, gone: 0, failed: 0, skipped: 'self' }
  const first = pushReady(env) ? firstName(await env.DB.prepare(SENDER).bind(fromId).first()) : ''
  return sendPush(env, ownerId, 'comment', { title: 'תגובה חדשה על הפוסט שלך', body: first ? `${first} הגיב/ה על הפוסט שלך` : 'יש תגובה חדשה על הפוסט שלך', url: `app/community?item=${/^[a-f0-9]{16}$/.test(String(postId)) ? postId : ''}`, tag: `post-${postId}` })
}
/**
 * A new match: ready for the day the server finds matches. Today NOTHING on the server makes a match (the matching
 * of a property and a buyer runs in each broker's own browser), so nothing calls this yet. When Ofek's match() comes
 * to the server, the place that writes a match calls:
 *     tools.later(sendMatchPush(env, memberId, { side: 'property' | 'buyer' }))
 * and the switch "התאמה חדשה" of that broker is honoured from that moment (notify_match).
 * `meta` carries no words of its own to the notice: nothing of a property, of a buyer or of an owner reaches a lock screen.
 * @param {{ side?: 'property' | 'buyer', url?: string }} [meta]
 */
export async function sendMatchPush(env, memberId, meta = {}) {
  if (!MEMBER_ID.test(String(memberId)) || !meta || typeof meta !== 'object') return { sent: 0, gone: 0, failed: 0, skipped: 'bad-call' }
  const body = meta.side === 'buyer' ? 'נמצאה התאמה חדשה לקונה שלך' : meta.side === 'property' ? 'נמצאה התאמה חדשה לנכס שלך' : 'נמצאה התאמה חדשה בשבילך'
  return sendPush(env, memberId, 'match', { title: 'התאמה חדשה במתווכים לעסקאות', body, url: innerPath(meta.url), tag: 'match' })
}
