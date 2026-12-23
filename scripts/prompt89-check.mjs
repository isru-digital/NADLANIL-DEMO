// פרומפט 89: התראות פוש (Web Push) למתווך מחובר, על הודעה חדשה בצ'אט, תגובה על פוסט שלי והתאמה חדשה.
// הבדיקה מכסה: ההצפנה (VAPID ES256 שנבדק מול המפתח הציבורי, ו-aes128gcm שמפוענח כאן עם מפתח זמני של "טלפון"),
// האבטחה מעל מסד זמני בזיכרון (401 בלי חיבור, סירוב לכתובת שאינה של שירות פוש מוכר, מפתחות לא תקינים, 3 ההעדפות,
// העברת בעלות, עד 10 מכשירים, ניתוק ביציאה, שרת בלי מפתח), את שלושת הטריגרים עם fetch מדומה, את public/sw.js,
// ואת המסך "התראות" בדפדפן (טלפון 390 יום ולילה, מחשב 1440). שום דבר כאן לא נוגע ב-D1 החי, בשרת החי או בשירות פוש אמיתי.
// הרצה: node --no-warnings scripts/prompt89-check.mjs [תיקיית צילומים]     PART=crypto,server,triggers,sw,ui,shots
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import vm from 'node:vm'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'
import { registerHooks } from 'node:module'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')
const push = await import('../server/src/push.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-89'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'crypto,server,triggers,sw,ui,shots').split(',')
let browser
guard(() => browser)
const wait = (ms) => (browser ? settle(() => browser, ms) : new Promise((r) => setTimeout(r, ms)))
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 900) + ']'}`)
}
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }
const enc = new TextEncoder()
const b64 = (bytes) => Buffer.from(bytes).toString('base64url')
const un64 = (text) => new Uint8Array(Buffer.from(text, 'base64url'))
const cat = (...p) => new Uint8Array(Buffer.concat(p.map((x) => Buffer.from(x))))
const hkdf = async (salt, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8))

// ---------------------------------------------------------------- keys made here, for this run only
/** the server's pair, the way the one real command makes it */
async function vapidPair() {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  return { publicKey: b64(await crypto.subtle.exportKey('raw', k.publicKey)), privateKey: (await crypto.subtle.exportKey('jwk', k.privateKey)).d, verifyKey: k.publicKey }
}
/** a "phone": its own pair and secret, and the opening of what the server sealed for it (RFC 8291, the receiving side) */
async function phone(host = 'web.push.apple.com') {
  const k = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))
  const auth = crypto.getRandomValues(new Uint8Array(16))
  const me = { endpoint: `https://${host}/${b64(crypto.getRandomValues(new Uint8Array(24)))}`, keys: { p256dh: b64(pub), auth: b64(auth) }, pub, auth }
  me.open = async (body) => {
    const salt = body.slice(0, 16)
    const idlen = body[20]
    const theirs = body.slice(21, 21 + idlen)
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, k.privateKey, 256))
    const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), pub, theirs), 32)
    const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
    const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), body.slice(21 + idlen)))
    const end = plain.lastIndexOf(2)
    return { text: new TextDecoder().decode(plain.slice(0, end)), rs: new DataView(body.buffer, body.byteOffset + 16, 4).getUint32(0), idlen, last: plain[end] }
  }
  return me
}

// ---------------------------------------------------------------- the server: its real code over a database in memory
const realFetch = globalThis.fetch
function makeServer(keys) {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('server/schema.sql', 'utf8'))
  const env = {
    TEST_MODE: '1',
    SITE_URL: 'http://localhost:5240/NADLANIL-DEMO/green',
    SHARE_URL: 'https://api.nadlanup.co.il',
    MAIL_FROM: 'test@test.local',
    MAIL_NAME: 'NadlanUP',
    VAPID_SUBJECT: 'mailto:check@example.com',
    ...(keys ? { VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey } : {}),
    DB: {
      prepare: (sql) => {
        const st = db.prepare(sql)
        let args = []
        const me = {
          bind: (...a) => ((args = a), me),
          all: async () => ({ results: st.all(...args) }),
          first: async () => st.get(...args) ?? null,
          run: async () => ({ meta: { changes: Number(st.run(...args).changes) } }),
        }
        return me
      },
      batch: async (list) => Promise.all(list.map((x) => x.run())),
    },
  }
  const s = { db, env, sent: [], later: [], answer: () => 201, rows: (t) => db.prepare(`SELECT * FROM ${t}`).all() }
  s.subs = (memberId) => db.prepare('SELECT * FROM push_subscriptions WHERE member_id = ? ORDER BY updated_at DESC').all(memberId)
  /** every call that leaves the Worker is caught here: nothing reaches a real push service */
  s.catchFetch = () => {
    globalThis.fetch = async (url, init = {}) => {
      const call = { url: String(url), method: init.method, headers: Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])), body: new Uint8Array(init.body ?? []) }
      s.sent.push(call)
      const status = s.answer(call)
      if (status === 'throw') throw new Error('network down')
      return new Response(null, { status })
    }
  }
  /** what was handed to ctx.waitUntil has to finish before the check looks at what was sent */
  s.settle = async () => {
    const all = s.later.splice(0)
    await Promise.all(all)
  }
  s.call = async (path, { method = 'GET', body, token, raw } = {}) => {
    const headers = { origin: 'http://localhost:5240', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined || raw ? { 'content-type': 'application/json' } : {}) }
    const res = await worker.fetch(new Request('http://localhost:8787' + path, { method, headers, redirect: 'manual', ...(raw ? { body: raw } : body !== undefined ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil: (p) => s.later.push(p) })
    const text = await res.text()
    let data = null
    try {
      data = JSON.parse(text)
    } catch {
      /* not JSON */
    }
    return { status: res.status, data, text }
  }
  s.signIn = async (email) => {
    await s.call('/api/test/rate', { method: 'DELETE' })
    await s.call('/api/login', { method: 'POST', body: { email } })
    const code = s.rows('outbox').filter((m) => m.to_email === email).at(-1)?.subject.match(/^(\d{6})/)?.[1]
    return (await s.call('/api/session', { method: 'POST', body: { email, code } })).data?.token
  }
  s.member = (m) => {
    db.prepare('INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(m.id, m.name, m.phone, m.email, m.license, 'solo', '', '["חיפה"]', '', 'approved', Date.now(), '')
    if (m.display) db.prepare('INSERT INTO member_profiles (member_id, display_name, tagline, cities_json, updated_at) VALUES (?,?,?,?,?)').run(m.id, m.display, '', '[]', Date.now())
  }
  return s
}
const A = { id: '89a0000000000001', name: 'רון לוי', phone: '050-555-0142', email: 'ron89@example.com', license: '4455667' }
const B = { id: '89a0000000000002', name: 'דנה כהן', phone: '052-777-0011', email: 'dana89@example.com', license: '9988776' }
const C = { id: '89a0000000000003', name: 'גיל שחר', phone: '054-111-2233', email: 'gil89@example.com', license: '1122334', display: 'גילי 054-9990000 שחר' }
// what must never reach a lock screen: the words of a message or a comment, a phone, an owner, a building or a flat
const SECRET_TEXT = 'בעל הנכס משה אברהם 052-8887766, רחוב הרצל 12 דירה 7, עמלה 2%'
const SECRETS = ['משה', 'אברהם', '8887766', 'הרצל', 'דירה', '12', 'עמלה', '0142', '0011', '2233', '9990000', 'לוי', 'כהן', 'שחר', '@', 'example.com', '4455667', '9988776']
const leaks = (text) => SECRETS.filter((x) => text.includes(x))

const parts = {}
// ================================================================ the sealing and the signature
parts.crypto = async () => {
  const keys = await vapidPair()
  const env = { VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, VAPID_SUBJECT: 'mailto:check@example.com' }
  const p = await phone()
  const header = await push.vapidHeader(env, p.endpoint)
  const m = header.match(/^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/)
  check('כותרת ההזדהות בצורה vapid t=<JWT>, k=<מפתח ציבורי>', !!m && m[4] === keys.publicKey, header.slice(0, 40))
  const head = JSON.parse(Buffer.from(m[1], 'base64url'))
  const claims = JSON.parse(Buffer.from(m[2], 'base64url'))
  check('ה-JWT מסוג ES256', head.alg === 'ES256' && head.typ === 'JWT', head)
  check('aud הוא שירות הפוש בלבד, sub הוא כתובת הקשר, exp עד 24 שעות', claims.aud === 'https://web.push.apple.com' && claims.sub === 'mailto:check@example.com' && claims.exp > Date.now() / 1000 && claims.exp <= Date.now() / 1000 + 24 * 3600, claims)
  const sig = un64(m[3])
  check('החתימה באורך 64 בתים ותקפה מול המפתח הציבורי', sig.length === 64 && (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, keys.verifyKey, sig, enc.encode(`${m[1]}.${m[2]}`))))
  const other = await vapidPair()
  check('אותה חתימה לא תקפה מול מפתח אחר', !(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, other.verifyKey, sig, enc.encode(`${m[1]}.${m[2]}`))))
  check('בלי מפתח פרטי אין כותרת (ואין חריגה)', (await push.vapidHeader({ VAPID_PUBLIC_KEY: keys.publicKey }, p.endpoint)) === null)
  check('המפתח הפרטי לא מופיע בכותרת', !header.includes(keys.privateKey))

  const text = JSON.stringify({ title: 'הודעה חדשה במתווכים לעסקאות', body: 'הודעה חדשה מרון', url: 'app/chats', tag: 'chat' })
  const sealed = await push.sealFor(p.pub, p.auth, text)
  const opened = await p.open(sealed)
  check('הצפנת aes128gcm נפתחת עם המפתח של הטלפון ומחזירה את אותו טקסט', opened.text === text, opened.text)
  check('מבנה הרשומה: מלח 16, גודל רשומה 4096, מפתח שרת 65 בתים, סימן רשומה אחרונה', opened.rs === 4096 && opened.idlen === 65 && opened.last === 2 && sealed[21] === 4, { rs: opened.rs, idlen: opened.idlen })
  const again = await push.sealFor(p.pub, p.auth, text)
  check('כל הצפנה עם מלח ומפתח חדשים (שתי הצפנות של אותו טקסט שונות)', b64(sealed) !== b64(again))
  check('הטקסט לא מופיע גלוי בתוכן המוצפן', !Buffer.from(sealed).toString('utf8').includes('מרון') && !Buffer.from(sealed).toString('latin1').includes('app/chats'))
  const stranger = await phone()
  check('טלפון אחר לא מצליח לפתוח', await stranger.open(sealed).then(() => false, () => true))
  const bent = sealed.slice()
  bent[bent.length - 3] ^= 1
  check('תוכן ששונה בדרך נדחה', await p.open(bent).then(() => false, () => true))
}

// ================================================================ the doors of /api/push
parts.server = async () => {
  const keys = await vapidPair()
  const s = makeServer(keys)
  s.catchFetch()
  for (const m of [A, B, C]) s.member(m)
  const tokA = await s.signIn(A.email)
  const tokB = await s.signIn(B.email)
  const p1 = await phone()
  const sub = (p) => ({ endpoint: p.endpoint, keys: p.keys })

  const pk = await s.call('/api/push/public-key')
  check('GET /api/push/public-key מחזיר את המפתח הציבורי בלבד', pk.status === 200 && pk.data.enabled === true && pk.data.publicKey === keys.publicKey && !pk.text.includes(keys.privateKey) && Object.keys(pk.data).sort().join() === 'enabled,ok,publicKey', pk.data)

  for (const [name, r] of [
    ['POST /api/push/subscribe', await s.call('/api/push/subscribe', { method: 'POST', body: sub(p1) })],
    ['PATCH /api/push/preferences', await s.call('/api/push/preferences', { method: 'PATCH', body: { notify_chat: false } })],
    ['DELETE /api/push/subscribe', await s.call('/api/push/subscribe', { method: 'DELETE', body: { endpoint: p1.endpoint } })],
    ['POST /api/push/subscribe עם טוקן מומצא', await s.call('/api/push/subscribe', { method: 'POST', body: sub(p1), token: 'not-a-real-token' })],
  ])
    check(`${name} בלי חיבור: 401`, r.status === 401, r.status)
  check('בלי חיבור לא נכתבה אף שורה', s.rows('push_subscriptions').length === 0)

  // SSRF: only the browsers' own push services, over https
  const bad = [
    'http://web.push.apple.com/abcdefghijklmnop',
    'https://localhost/abcdefghijklmnopqrst',
    'https://localhost:8787/abcdefghijklmnop',
    'https://127.0.0.1/abcdefghijklmnopqrst',
    'https://10.0.0.5/abcdefghijklmnopqrstu',
    'https://192.168.1.10/abcdefghijklmnopq',
    'https://169.254.169.254/latest/meta-data/',
    'https://[::1]/abcdefghijklmnopqrstuvw',
    'https://evil.example.com/abcdefghijklmnop',
    'https://web.push.apple.com.evil.example/abcdefgh',
    'https://evilpush.apple.com/abcdefghijklmnopq',
    'https://fcm.googleapis.com.evil.io/fcm/send/abc',
    'https://user:pass@fcm.googleapis.com/fcm/send/abcdef',
    'https://fcm.googleapis.com:8443/fcm/send/abcdefgh',
    'https://api.nadlanup.co.il/api/community/posts',
    'javascript:alert(1)//aaaaaaaaaaaaaaaaaaaa',
    'file:///etc/passwd/aaaaaaaaaaaaaaaaaaaaaa',
    '',
    12345,
  ]
  const refused = []
  for (const endpoint of bad) {
    const r = await s.call('/api/push/subscribe', { method: 'POST', token: tokA, body: { endpoint, keys: p1.keys } })
    if (r.status !== 400) refused.push([endpoint, r.status])
  }
  check(`כתובת שאינה של שירות פוש מוכר נדחית ב-400 (${bad.length} כתובות: http, localhost, IP פרטי, דומיין מתחזה, פורט, משתמש בכתובת)`, refused.length === 0, refused)
  check('אחרי כל הסירובים אין שורה ואין קריאה החוצה', s.rows('push_subscriptions').length === 0 && s.sent.length === 0)
  const good = ['https://web.push.apple.com/QAbcdefghijklmnop', 'https://api.push.apple.com/3/device/abcdefgh', 'https://fcm.googleapis.com/fcm/send/abcdefgh', 'https://updates.push.services.mozilla.com/wpush/v2/abcdefgh', 'https://db5p.notify.windows.com/w/?token=abcdefgh']
  check('חמשת שירותי הפוש המוכרים מתקבלים', good.every((u) => push.pushEndpoint(u) === u), good.filter((u) => push.pushEndpoint(u) !== u))

  const short = b64(p1.pub.slice(0, 64))
  const notPoint = b64(cat([5], p1.pub.slice(1)))
  for (const [name, keysBad] of [
    ['p256dh של 64 בתים', { p256dh: short, auth: p1.keys.auth }],
    ['p256dh שאינו נקודה לא דחוסה', { p256dh: notPoint, auth: p1.keys.auth }],
    ['p256dh שאינו base64url', { p256dh: 'לא מפתח!', auth: p1.keys.auth }],
    ['p256dh חסר', { auth: p1.keys.auth }],
    ['auth של 15 בתים', { p256dh: p1.keys.p256dh, auth: b64(p1.auth.slice(0, 15)) }],
    ['auth של 17 בתים', { p256dh: p1.keys.p256dh, auth: b64(cat(p1.auth, [1])) }],
    ['auth חסר', { p256dh: p1.keys.p256dh }],
  ]) {
    const r = await s.call('/api/push/subscribe', { method: 'POST', token: tokA, body: { endpoint: p1.endpoint, keys: keysBad } })
    check(`${name}: 400`, r.status === 400 && s.rows('push_subscriptions').length === 0, r.status)
  }
  const junk = await s.call('/api/push/subscribe', { method: 'POST', token: tokA, raw: '{not json' })
  check('גוף שאינו JSON: 400 ולא 500', junk.status === 400, junk.status)

  const made = await s.call('/api/push/subscribe', { method: 'POST', token: tokA, body: sub(p1) })
  const row = s.subs(A.id)[0]
  check('הרשמה תקינה נשמרת למתווך המחובר, עם שלושת המתגים דלוקים', made.status === 200 && made.data.preferences.notify_chat && made.data.preferences.notify_match && made.data.preferences.notify_comment && row?.endpoint === p1.endpoint && row.notify_chat === 1 && row.notify_match === 1 && row.notify_comment === 1, made.data)
  check('נשמר רק סוג המכשיר ולא שורת הדפדפן המלאה', row.user_agent_short === 'iPhone Safari', row.user_agent_short)
  check('התשובה לא מחזירה כתובת, מפתחות או מזהה מתווך', !made.text.includes(p1.endpoint) && !made.text.includes(p1.keys.auth) && !made.text.includes(A.id))
  await s.call('/api/push/subscribe', { method: 'POST', token: tokA, body: sub(p1) })
  check('אותה הרשמה פעם שנייה לא יוצרת שורה נוספת', s.rows('push_subscriptions').length === 1)

  const pref = await s.call('/api/push/preferences', { method: 'PATCH', token: tokA, body: { notify_chat: false, notify_match: false } })
  check('PATCH שומר את ההעדפות', pref.status === 200 && pref.data.preferences.notify_chat === false && pref.data.preferences.notify_match === false && pref.data.preferences.notify_comment === true && s.subs(A.id)[0].notify_chat === 0, pref.data)
  const pref2 = await s.call('/api/push/preferences', { method: 'PATCH', token: tokA, body: { notify_chat: true, notify_match: true, notify_comment: false } })
  check('שלושת המתגים נשמרים כל אחד בנפרד', pref2.data.preferences.notify_chat === true && pref2.data.preferences.notify_match === true && pref2.data.preferences.notify_comment === false)
  const prefBad = await s.call('/api/push/preferences', { method: 'PATCH', token: tokA, body: { notify_chat: 'yes' } })
  const prefNone = await s.call('/api/push/preferences', { method: 'PATCH', token: tokA, body: { member_id: B.id } })
  check('ערך שאינו כן/לא, או בקשה בלי מתג: 400', prefBad.status === 400 && prefNone.status === 400, [prefBad.status, prefNone.status])
  const p2 = await phone('fcm.googleapis.com')
  await s.call('/api/push/subscribe', { method: 'POST', token: tokB, body: sub(p2) })
  await s.call('/api/push/preferences', { method: 'PATCH', token: tokA, body: { notify_comment: true, notify_chat: false } })
  check('ההעדפות של מתווך אחד לא נוגעות בשל מתווך אחר', s.subs(B.id)[0].notify_chat === 1 && s.subs(A.id)[0].notify_chat === 0)
  const prefNoDevice = await s.call('/api/push/preferences', { method: 'PATCH', token: await s.signIn(C.email), body: { notify_chat: false } })
  check('העדפות למתווך בלי מכשיר רשום: 404 ולא שורה חדשה', prefNoDevice.status === 404 && s.subs(C.id).length === 0, prefNoDevice.status)

  // the same phone, another account
  const moved = await s.call('/api/push/subscribe', { method: 'POST', token: tokB, body: sub(p1) })
  const owner = s.rows('push_subscriptions').filter((r) => r.endpoint === p1.endpoint)
  check('אותו endpoint תחת משתמש אחר: הבעלות עוברת למחובר הנוכחי, בשורה אחת', moved.status === 200 && owner.length === 1 && owner[0].member_id === B.id && s.subs(A.id).length === 0, owner.map((r) => r.member_id))
  check('המכשיר שעבר מקבל את ההעדפות של הבעלים החדש ולא של הקודם', owner[0].notify_chat === 1 && owner[0].notify_comment === 1, owner[0])

  const delOther = await s.call('/api/push/subscribe', { method: 'DELETE', token: tokA, body: { endpoint: p1.endpoint } })
  check('DELETE לא מוחק מכשיר של מתווך אחר', delOther.status === 200 && delOther.data.removed === 0 && s.subs(B.id).length === 2)
  const del = await s.call('/api/push/subscribe', { method: 'DELETE', token: tokB, body: { endpoint: p1.endpoint } })
  check('DELETE מוחק את המכשיר הנוכחי של המחובר בלבד', del.data.removed === 1 && s.subs(B.id).length === 1 && s.subs(B.id)[0].endpoint === p2.endpoint)
  const delBad = await s.call('/api/push/subscribe', { method: 'DELETE', token: tokB, body: { endpoint: 'https://evil.example.com/x' } })
  check('DELETE עם כתובת לא מוכרת: 400', delBad.status === 400)

  // ten devices
  const many = []
  for (let i = 0; i < 12; i++) {
    const p = await phone()
    many.push(p)
    await s.call('/api/test/rate', { method: 'DELETE' })
    await s.call('/api/push/subscribe', { method: 'POST', token: tokA, body: sub(p) })
    s.db.prepare('UPDATE push_subscriptions SET updated_at = ? WHERE endpoint = ?').run(1_000_000 + i, p.endpoint)
  }
  const kept = s.subs(A.id).map((r) => r.endpoint)
  check('עד 10 מכשירים למתווך: אחרי 12 הרשמות נשארו 10', kept.length === 10, kept.length)
  check('נמחקו שני הישנים ביותר, והחדש ביותר נשאר', !kept.includes(many[0].endpoint) && !kept.includes(many[1].endpoint) && kept.includes(many[11].endpoint) && kept.includes(many[2].endpoint))
  check('המגבלה היא למתווך: המכשיר של המתווך האחר נשאר', s.subs(B.id).length === 1)

  // sign-out takes this device with it
  const out1 = await s.call('/api/logout', { method: 'POST', token: tokB, body: { push_endpoint: p2.endpoint } })
  check('יציאה מהחשבון מוחקת את ההרשמה של המכשיר הזה', out1.status === 200 && s.subs(B.id).length === 0)
  const after = await s.call('/api/push/preferences', { method: 'PATCH', token: tokB, body: { notify_chat: true } })
  check('אחרי היציאה הטוקן כבר לא פותח את נתיבי הפוש', after.status === 401, after.status)
  const tokA2 = await s.signIn(A.email)
  const out2 = await s.call('/api/logout', { method: 'POST', token: tokA2 })
  check('יציאה בלי כתובת מכשיר עובדת כמו קודם ולא מוחקת מכשירים אחרים', out2.status === 200 && s.subs(A.id).length === 10)
  const tokA3 = await s.signIn(A.email)
  const out3 = await s.call('/api/logout', { method: 'POST', token: tokA3, body: { push_endpoint: 'https://evil.example.com/x' } })
  check('יציאה עם כתובת לא מוכרת לא נכשלת', out3.status === 200)
  check('לאורך כל החלק הזה לא יצאה אף קריאה לשירות פוש', s.sent.length === 0, s.sent.length)

  // a server with no key at all
  const bare = makeServer(null)
  bare.catchFetch()
  for (const m of [A, B]) bare.member(m)
  const bA = await bare.signIn(A.email)
  const bB = await bare.signIn(B.email)
  const bpk = await bare.call('/api/push/public-key')
  check('שרת בלי מפתח: public-key מחזיר enabled: false ולא 500', bpk.status === 200 && bpk.data.enabled === false && !('publicKey' in bpk.data), bpk.data)
  const bsub = await bare.call('/api/push/subscribe', { method: 'POST', token: bB, body: sub(p1) })
  check('שרת בלי מפתח: הרשמה עדיין נשמרת בלי שגיאה', bsub.status === 200 && bsub.data.enabled === false)
  const lines = []
  const log = console.log
  console.log = (...a) => lines.push(a.join(' '))
  const chat = await bare.call('/api/community/chats', { method: 'POST', token: bA, body: { peer_member_id: B.id } })
  const msg = await bare.call(`/api/community/chats/${chat.data.chat.id}/messages`, { method: 'POST', token: bA, body: { body: 'שלום' } })
  await bare.settle()
  console.log = log
  check('שרת בלי VAPID_PRIVATE_KEY: הודעה נשלחת כרגיל (201), בלי קריאה החוצה', msg.status === 201 && bare.sent.length === 0 && bare.rows('community_messages').length === 1, msg.status)
  check('נרשמת שורת לוג קצרה אחת, בלי מפתח, טוקן או כתובת', lines.length === 1 && lines[0].length < 80 && !lines[0].includes(p1.endpoint) && !lines[0].includes('https://'), lines)
  // only half of the pair: still off
  const half = makeServer({ publicKey: keys.publicKey, privateKey: '' })
  check('מפתח ציבורי בלי פרטי: ההתראות כבויות', (await half.call('/api/push/public-key')).data.enabled === false)
}

// ================================================================ the three triggers
parts.triggers = async () => {
  const keys = await vapidPair()
  const s = makeServer(keys)
  s.catchFetch()
  for (const m of [A, B, C]) s.member(m)
  const tok = { A: await s.signIn(A.email), B: await s.signIn(B.email), C: await s.signIn(C.email) }
  const ph = { A: await phone(), B: await phone('fcm.googleapis.com'), B2: await phone('updates.push.services.mozilla.com'), C: await phone() }
  await s.call('/api/push/subscribe', { method: 'POST', token: tok.A, body: { endpoint: ph.A.endpoint, keys: ph.A.keys } })
  await s.call('/api/push/subscribe', { method: 'POST', token: tok.B, body: { endpoint: ph.B.endpoint, keys: ph.B.keys } })
  await s.call('/api/push/subscribe', { method: 'POST', token: tok.B, body: { endpoint: ph.B2.endpoint, keys: ph.B2.keys } })
  await s.call('/api/push/subscribe', { method: 'POST', token: tok.C, body: { endpoint: ph.C.endpoint, keys: ph.C.keys } })
  const byEndpoint = Object.fromEntries(Object.entries(ph).map(([k, p]) => [p.endpoint, [k, p]]))
  /** what left the server since the last look, opened with each phone's own key */
  const take = async () => {
    await s.settle()
    const list = []
    for (const c of s.sent.splice(0)) {
      const [who, p] = byEndpoint[c.url] ?? ['?', null]
      list.push({ who, call: c, notice: p ? JSON.parse((await p.open(c.body)).text) : null })
    }
    return list
  }

  // ---- 1. a message in a chat
  const chat = (await s.call('/api/community/chats', { method: 'POST', token: tok.A, body: { peer_member_id: B.id } })).data.chat
  const send = (t, body = SECRET_TEXT) => s.call(`/api/community/chats/${chat.id}/messages`, { method: 'POST', token: t, body: { body } })
  const m1 = await send(tok.A)
  const pending = s.later.length
  const got = await take()
  check('הודעה בצ\'אט נכתבת (201) והפוש נמסר ל-ctx.waitUntil ולא מעכב את התשובה', m1.status === 201 && pending === 1, { status: m1.status, pending })
  check('הודעה בצ\'אט נשלחת רק לצד השני, לכל המכשירים שלו, ולא לשולח', got.length === 2 && got.every((g) => g.who === 'B' || g.who === 'B2') && !got.some((g) => g.who === 'A'), got.map((g) => g.who))
  const n = got[0]?.notice
  check('כותרת "הודעה חדשה במתווכים לעסקאות", גוף "הודעה חדשה מ<שם פרטי>"', n?.title === 'הודעה חדשה במתווכים לעסקאות' && n?.body === 'הודעה חדשה מרון', n)
  check('הקישור הוא נתיב פנימי יחסי למסך השיחות', n?.url === 'app/chats', n?.url)
  check('בהתראה אין את טקסט ההודעה, טלפון, שם משפחה, בעל נכס, בניין או דירה', leaks(JSON.stringify(got.map((g) => g.notice))).length === 0, leaks(JSON.stringify(got.map((g) => g.notice))))
  check('רק ארבעת השדות המותרים בתוכן', got.every((g) => Object.keys(g.notice).sort().join() === 'body,tag,title,url'))
  const h = got[0]?.call.headers ?? {}
  check('הבקשה לשירות הפוש: POST, aes128gcm, TTL, והזדהות VAPID', got[0]?.call.method === 'POST' && h['content-encoding'] === 'aes128gcm' && h.ttl === '86400' && /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/.test(h.authorization ?? ''), h)
  const aud = JSON.parse(Buffer.from(h.authorization.split('t=')[1].split('.')[1], 'base64url')).aud
  check('ה-aud של ה-JWT הוא שירות הפוש של אותו מכשיר', aud === new URL(got[0].call.url).origin, aud)
  check('המפתח הפרטי, הטוקן והמייל לא יוצאים בבקשה', got.every((g) => !JSON.stringify(g.call.headers).includes(keys.privateKey) && !JSON.stringify(g.call.headers).includes(tok.A)))
  await send(tok.B, 'תשובה')
  const back = await take()
  check('בכיוון ההפוך: רק למשתתף השני (רון), עם השם הפרטי של דנה', back.length === 1 && back[0].who === 'A' && back[0].notice.body === 'הודעה חדשה מדנה', back.map((g) => [g.who, g.notice?.body]))

  // ---- the switches
  await s.call('/api/push/preferences', { method: 'PATCH', token: tok.B, body: { notify_chat: false } })
  await send(tok.A, 'עוד הודעה')
  check('מתג "הודעה חדשה בצ\'אט" כבוי: לא נשלח דבר, וההודעה עצמה נכתבת', (await take()).length === 0 && s.rows('community_messages').length === 3)
  await s.call('/api/push/preferences', { method: 'PATCH', token: tok.B, body: { notify_chat: true } })

  // ---- a push service that fails never touches the message
  s.answer = () => 'throw'
  const m4 = await send(tok.A, 'כשהרשת למטה')
  await take()
  check('שירות פוש שלא עונה: ההודעה נכתבת (201) והשורות נשארות', m4.status === 201 && s.subs(B.id).length === 2, m4.status)
  s.answer = () => 500
  const m5 = await send(tok.A, 'כשהשירות מחזיר 500')
  await take()
  check('שירות פוש שמחזיר 500: ההודעה נכתבת והשורות לא נמחקות', m5.status === 201 && s.subs(B.id).length === 2)

  // ---- a dead registration
  s.answer = (c) => (c.url === ph.B.endpoint ? 410 : 201)
  await send(tok.A, 'למכשיר מת')
  await take()
  check('תגובת 410 משירות הפוש: השורה של אותו מכשיר נמחקת, והמכשיר השני נשאר', s.subs(B.id).length === 1 && s.subs(B.id)[0].endpoint === ph.B2.endpoint, s.subs(B.id).map((r) => r.endpoint.slice(8, 30)))
  s.answer = (c) => (c.url === ph.B2.endpoint ? 404 : 201)
  await send(tok.A, 'ועוד אחד')
  await take()
  check('תגובת 404 משירות הפוש: גם השורה הזו נמחקת', s.subs(B.id).length === 0)
  s.answer = () => 201
  await send(tok.A, 'אין למי')
  check('למתווך בלי מכשירים לא יוצאת אף קריאה', (await take()).length === 0)
  await s.call('/api/push/subscribe', { method: 'POST', token: tok.B, body: { endpoint: ph.B.endpoint, keys: ph.B.keys } })

  // ---- 2. a comment on my post
  const postId = '89c0000000000001'
  s.db.prepare("INSERT INTO community_posts (id, member_id, topic, title, body, city, tags_json, show_price, show_image, created_at, updated_at, bumped_at) VALUES (?, ?, 'coop', ?, ?, 'חיפה', '[\"~is=property\"]', 1, 1, ?, ?, ?)").run(postId, B.id, 'דירה ברחוב הרצל 12 דירה 7', SECRET_TEXT, Date.now(), Date.now(), Date.now())
  const comment = (t, body = SECRET_TEXT) => s.call(`/api/community/posts/${postId}/comments`, { method: 'POST', token: t, body: { body } })
  const c1 = await comment(tok.A)
  const cg = await take()
  check('תגובה על פוסט נכתבת (201) ונשלחת רק לבעל הפוסט', c1.status === 201 && cg.length === 1 && cg[0].who === 'B', cg.map((g) => g.who))
  check('כותרת "תגובה חדשה על הפוסט שלך", גוף "<שם פרטי> הגיב/ה על הפוסט שלך"', cg[0]?.notice.title === 'תגובה חדשה על הפוסט שלך' && cg[0]?.notice.body === 'רון הגיב/ה על הפוסט שלך', cg[0]?.notice)
  check('הקישור הוא נתיב פנימי יחסי לפוסט', cg[0]?.notice.url === `app/community?item=${postId}`, cg[0]?.notice.url)
  check('בהתראה אין את טקסט התגובה או הפוסט, טלפון, בעל נכס, בניין או דירה', leaks(JSON.stringify(cg[0]?.notice)).length === 0, leaks(JSON.stringify(cg[0]?.notice)))
  const c2 = await comment(tok.B, 'תגובה שלי על הפוסט שלי')
  check('מי שמגיב על הפוסט של עצמו לא מקבל התראה (ואף אחד אחר לא)', c2.status === 201 && (await take()).length === 0)
  const c3 = await comment(tok.C, 'תגובה של גיל')
  const cg3 = await take()
  check('שם תצוגה עם מספר טלפון בתוכו: רק השם הפרטי באותיות מגיע להתראה', c3.status === 201 && cg3.length === 1 && cg3[0].who === 'B' && cg3[0].notice.body === 'גילי הגיב/ה על הפוסט שלך' && leaks(JSON.stringify(cg3[0].notice)).length === 0, cg3[0]?.notice)
  await s.call('/api/push/preferences', { method: 'PATCH', token: tok.B, body: { notify_comment: false } })
  await comment(tok.A, 'עוד תגובה')
  check('מתג "תגובה על פוסט שלי" כבוי: לא נשלח דבר, והתגובה נכתבת', (await take()).length === 0 && s.rows('community_comments').length === 4)
  await send(tok.A, 'והצ\'אט עדיין דולק')
  check('כיבוי מתג התגובות לא מכבה את התראות הצ\'אט', (await take()).length === 1)

  // ---- 3. a match: the helper is ready, nothing on the server calls it yet
  const m = await push.sendMatchPush(s.env, A.id, { side: 'property' })
  const mg = await take()
  check('sendMatchPush שולח למתווך שנקרא, עם כותרת וגוף קבועים וקישור פנימי', m.sent === 1 && mg.length === 1 && mg[0].who === 'A' && mg[0].notice.title === 'התאמה חדשה במתווכים לעסקאות' && mg[0].notice.body === 'נמצאה התאמה חדשה לנכס שלך' && mg[0].notice.url === 'app/community', mg[0]?.notice)
  const mb = await push.sendMatchPush(s.env, A.id, { side: 'buyer', url: 'https://evil.example.com/x', title: SECRET_TEXT, body: SECRET_TEXT, seller: 'משה אברהם', phone: '052-8887766' })
  const mbg = await take()
  check('sendMatchPush לא מעביר שום טקסט חופשי מ-meta, וקישור חיצוני הופך לפיד', mb.sent === 1 && mbg[0].notice.body === 'נמצאה התאמה חדשה לקונה שלך' && mbg[0].notice.url === 'app/community' && leaks(JSON.stringify(mbg[0].notice)).length === 0 && !JSON.stringify(mbg[0].notice).includes('evil'), mbg[0]?.notice)
  for (const [name, id, meta] of [['מזהה מתווך ריק', '', {}], ['מזהה שאינו מזהה', "x' OR 1=1 --", {}], ['meta שאינו אובייקט', A.id, null], ['מזהה מסוג מספר', 12345, {}]]) {
    const r = await push.sendMatchPush(s.env, id, meta)
    check(`sendMatchPush עם ${name}: לא שולח ולא זורק`, r.sent === 0 && r.skipped === 'bad-call' && (await take()).length === 0, r)
  }
  await s.call('/api/push/preferences', { method: 'PATCH', token: tok.A, body: { notify_match: false } })
  const off = await push.sendMatchPush(s.env, A.id, { side: 'property' })
  check('מתג "התאמה חדשה" כבוי: sendMatchPush לא שולח', off.sent === 0 && (await take()).length === 0, off)
  const none = await push.sendMatchPush(makeServer(null).env, A.id, {})
  check('sendMatchPush בשרת בלי מפתח: מדלג בשקט', none.sent === 0 && none.skipped === 'no-key', none)
  const src = ['index', 'community', 'crm', 'shares', 'waitlist'].map((f) => { try { return readFileSync(`server/src/${f}.js`, 'utf8') } catch { return '' } }).join('\n')
  check('היום אין בשרת אף נקודה שיוצרת התאמה: sendMatchPush מוכן ולא נקרא משום מקום', !src.includes('sendMatchPush'))
  check('שליחת הפוש בצ\'אט ובתגובות עוברת דרך tools.later (ctx.waitUntil) ולא ב-await', /tools\.later\?\.\(sendChatPush/.test(src) && /tools\.later\?\.\(sendCommentPush/.test(src) && !/await send(Chat|Comment)Push/.test(src))
  const mig = readFileSync('server/migrations/0007_push_notifications.sql', 'utf8')
  check('המיגרציה 0007 רק מוסיפה (אין DROP, DELETE או ALTER) ואין בה קשר לטבלת leads', !/\b(DROP|DELETE|ALTER|UPDATE)\b/.test(mig.replace(/--.*$/gm, '')) && /CREATE TABLE IF NOT EXISTS push_subscriptions/.test(mig) && /endpoint\s+TEXT NOT NULL UNIQUE/.test(mig))
  const toml = readFileSync('server/wrangler.toml', 'utf8')
  check('ב-wrangler.toml אין ערך של המפתח הפרטי (VAPID_PRIVATE_KEY)', !/^\s*VAPID_PRIVATE_KEY\s*=/m.test(toml))
}

// ================================================================ public/sw.js, run with a stand-in for the browser
parts.sw = async () => {
  const code = readFileSync('public/sw.js', 'utf8')
  const run = () => {
    const on = {}
    const shown = []
    const opened = []
    const wins = []
    const self = {
      location: new URL('https://nadlanup.co.il/sw.js'),
      addEventListener: (k, f) => (on[k] = f),
      skipWaiting: () => {},
      registration: { showNotification: async (title, o) => void shown.push({ title, ...o }) },
      clients: { claim: () => {}, matchAll: async () => wins, openWindow: async (u) => void opened.push(u) },
    }
    self.location.origin
    vm.runInNewContext(code, { self, URL, caches: { open: async () => ({}), keys: async () => [], match: async () => null }, fetch: () => Promise.reject(new Error('no network in a check')), Response, Promise })
    const fire = async (k, e) => {
      let w
      on[k]({ ...e, waitUntil: (p) => (w = p) })
      await w
    }
    return { on, shown, opened, wins, fire }
  }
  const sw = run()
  const data = (v) => ({ data: { json: () => v, text: () => JSON.stringify(v) } })
  await sw.fire('push', data({ title: 'תגובה חדשה על הפוסט שלך', body: 'רון הגיב/ה על הפוסט שלך', url: 'app/community?item=89c0000000000001', tag: 'post-1' }))
  const n = sw.shown[0]
  check('sw.js מציג התראה בעברית, מימין לשמאל, עם האייקון של האפליקציה', n?.title === 'תגובה חדשה על הפוסט שלך' && n.body === 'רון הגיב/ה על הפוסט שלך' && n.dir === 'rtl' && n.lang === 'he' && n.icon === '/icons/app-192.png', n)
  check('הנתיב נשמר בהתראה כנתיב פנימי', n?.data.url === 'app/community?item=89c0000000000001', n?.data)
  const click = async (url) => {
    const one = run()
    await one.fire('notificationclick', { notification: { close: () => {}, data: { url } } })
    return one.opened[0]
  }
  check('לחיצה על ההתראה פותחת את הנתיב באתר עצמו', (await click('app/community?item=89c0000000000001')) === 'https://nadlanup.co.il/app/community?item=89c0000000000001')
  const evil = ['https://evil.example.com/login', '//evil.example.com/x', 'javascript:alert(1)', 'app/../../evil', 'app/x?next=https://evil.example.com', '/\\evil.example.com', 'data:text/html,x', 'app//evil.example.com', '', null, 42, { href: 'https://evil.example.com' }]
  const went = []
  for (const u of evil) went.push(await click(u))
  check(`כתובת חיצונית או מוזרה בהתראה (${evil.length} צורות) פותחת רק את הפיד של האתר`, went.every((u) => u === 'https://nadlanup.co.il/app/community'), went.filter((u) => u !== 'https://nadlanup.co.il/app/community'))
  const bad = run()
  await bad.fire('push', data({ title: 'x'.repeat(500), body: 'y'.repeat(900), url: 'https://evil.example.com/', tag: 5 }))
  check('תוכן ארוך נחתך, וקישור חיצוני שמגיע בפוש לא נשמר', bad.shown[0].title.length === 80 && bad.shown[0].body.length === 140 && bad.shown[0].data.url === 'app/community', bad.shown[0]?.data)
  const empty = run()
  await empty.fire('push', { data: null })
  check('פוש ריק מציג התראה כללית ולא נופל', empty.shown[0]?.title === 'מתווכים לעסקאות' && empty.shown[0].data.url === 'app/community')
  const focus = run()
  const nav = []
  focus.wins.push({ url: 'https://nadlanup.co.il/app/crm', focus: async () => ({ navigate: async (u) => void nav.push(u) }) })
  await focus.fire('notificationclick', { notification: { close: () => {}, data: { url: 'app/chats' } } })
  check('כשהאפליקציה כבר פתוחה: ממקדים אותה ועוברים למסך, בלי חלון חדש', nav[0] === 'https://nadlanup.co.il/app/chats' && focus.opened.length === 0, nav)
  // under a folder (GitHub Pages)
  const gh = (() => {
    const opened = []
    const on = {}
    const self = { location: new URL('https://isru-digital.github.io/NADLANIL-DEMO/sw.js'), addEventListener: (k, f) => (on[k] = f), registration: {}, clients: { matchAll: async () => [], openWindow: async (u) => void opened.push(u) } }
    vm.runInNewContext(code, { self, URL, caches: {}, fetch: () => {}, Response, Promise })
    return { on, opened }
  })()
  let w
  gh.on.notificationclick({ notification: { close: () => {}, data: { url: 'app/chats' } }, waitUntil: (p) => (w = p) })
  await w
  check('תחת תיקייה (GitHub Pages) הנתיב נפתח בתוך התיקייה של האתר', gh.opened[0] === 'https://isru-digital.github.io/NADLANIL-DEMO/app/chats', gh.opened)
  // the fetch handler stays out of the API's way
  const answered = []
  const f = (url, o = {}) => sw.on.fetch({ request: { url, method: o.method ?? 'GET', mode: o.mode ?? 'cors' }, respondWith: () => answered.push(url) })
  f('https://api.nadlanup.co.il/api/push/subscribe', { method: 'POST' })
  f('https://api.nadlanup.co.il/api/community/feed')
  f('https://nadlanup.co.il/api/anything')
  f('https://nadlanup.co.il/app/community', { method: 'POST' })
  check('sw.js לא נוגע בבקשות /api, בשרת ה-API או בבקשות שאינן GET', answered.length === 0, answered)
  check('sw.js לא שומר מטמון של HTML: דף נטען תמיד מהרשת', /req\.mode === 'navigate'[\s\S]{0,120}fetch\(req\)\.catch\(offlinePage\)/.test(code) && !/c\.put\(req[\s\S]{0,40}navigate/.test(code))
  const man = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
  check('manifest: display standalone, שם בעברית, אייקונים 192 ו-512 וגם maskable', man.display === 'standalone' && man.name === 'מתווכים לעסקאות' && man.lang === 'he' && man.dir === 'rtl' && ['192x192', '512x512'].every((z) => man.icons.some((i) => i.sizes === z)) && man.icons.some((i) => i.purpose === 'maskable'), man.icons)
  check('הקבצים של האייקונים וה-apple-touch-icon קיימים', man.icons.every((i) => readFileSync(`public/${i.src}`).length > 500) && /rel="apple-touch-icon"/.test(readFileSync('index.html', 'utf8')) && /rel="manifest"/.test(readFileSync('index.html', 'utf8')))
  const front = ['src/pwa/push.ts', 'src/pwa/NoticeSettings.tsx', 'src/pwa/pwa.ts', 'src/main-green.tsx', 'src/community/TopActions.tsx'].map((p) => readFileSync(p, 'utf8'))
  check('Notification.requestPermission נקרא במקום אחד בלבד בקוד: בתוך turnOn', front.join('\n').split('requestPermission(').length - 1 === 1 && /export async function turnOn[\s\S]*?requestPermission\(/.test(front[0]) && !(front[1].match(/useEffect\(\(\) => \{[\s\S]*?\}, \[open\]\)/)?.[0] ?? 'turnOn(').includes('turnOn('))
}

// ================================================================ the browser
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' }
const asMember = (m) => ({ id: m.id, name: m.name, phone: m.phone, email: m.email, license: m.license, work: 'solo', office_name: '', cities: ['חיפה'], areas: '', status: 'approved', license_status: '', registry_name: '' })
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
/**
 * A browser of its own. `push` says what the device is:
 *   'ios-safari'  an iPhone in Safari, not on the home screen: no notices at all there
 *   'none'        a browser with no notices
 *   'default' | 'granted' | 'denied'   a browser with notices, and what the broker answered so far
 * The browser's own notices are stand-ins (a check cannot reach a real push service); what the site asks is counted.
 */
async function device(server, { who = null, vp = PHONE, mode = 'day', demo = false, push: kind = 'default', subscribed = false, answer = 'granted', sub = null } = {}) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  if (kind === 'ios-safari') await page.setUserAgent(IPHONE_UA)
  page.errors = []
  page.calls = []
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text()) && page.errors.push(m.text().slice(0, 250)))
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  await page.setRequestInterception(true)
  page.on('request', async (req) => {
    const url = new URL(req.url())
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    const method = req.method()
    if (method === 'OPTIONS') return req.respond({ status: 204, headers: CORS }).catch(() => {})
    const body = req.postData()
    const path = url.pathname
    const signed = !!who && req.headers().authorization === 'Bearer tok'
    page.calls.push({ method, path, body })
    let res
    if (path === '/api/me') res = signed ? Response.json({ member: asMember(who), staff: null }) : Response.json({ error: 'צריך להתחבר.' }, { status: 401 })
    else if (path.startsWith('/api/push/')) res = await push.pushApi(server.env, new Request('http://localhost:8787' + path, { method, headers: { 'user-agent': kind === 'ios-safari' ? IPHONE_UA : 'Mozilla/5.0 (Linux; Android 14) Chrome/126.0 Mobile Safari/537.36' }, ...(body ? { body } : {}) }), path, signed ? { member: server.db.prepare('SELECT * FROM members WHERE id = ?').get(who.id) } : null, { allowed: async () => true })
    else if (path === '/api/logout') res = Response.json({ ok: true })
    else if (signed && path.startsWith('/api/community/feed')) res = Response.json({ ok: true, posts: [], items: [] })
    else res = signed ? Response.json({ ok: true, posts: [], items: [], chats: [], members: [], unread: 0, profile: null }) : Response.json({ error: 'צריך להתחבר.' }, { status: 401 })
    page.calls.at(-1).status = res.status
    return req.respond({ status: res.status, headers: CORS, contentType: 'application/json', body: await res.text() }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.demo) localStorage.setItem('nadlanup-demo-v1', '1')
    else if (o.member) localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: 'tok', member: o.member, staff: null }))
    if (o.demo || o.member) localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
    window.__asked = 0
    window.__subscribed = 0
    if (o.kind === 'ios-safari' || o.kind === 'none') {
      delete window.PushManager
      delete window.Notification
      try { delete Navigator.prototype.serviceWorker } catch { /* stays */ }
      return
    }
    let permission = o.kind
    let current = o.subscribed ? o.sub : null
    const subOf = (s) => s && { endpoint: s.endpoint, options: {}, toJSON: () => ({ endpoint: s.endpoint, keys: s.keys }), unsubscribe: async () => ((current = null), true) }
    window.PushManager = function PushManager() {}
    window.Notification = { get permission() { return permission }, requestPermission: async () => { window.__asked++; permission = o.answer; return permission } }
    const reg = { active: {}, pushManager: { getSubscription: async () => subOf(current), subscribe: async () => { window.__subscribed++; current = o.sub; return subOf(current) } } }
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => reg, register: async () => reg, ready: Promise.resolve(reg), addEventListener() {} } })
  }, { demo, member: who ? asMember(who) : null, mode, kind, subscribed, answer, sub })
  page.go = async (path, ms = 1100) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
    await wait(ms)
  }
  page.tap = async (sel, ms = 400) => {
    await page.waitForSelector(sel, { timeout: 8000 })
    await page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
    await wait(ms)
  }
  page.state = () => page.$eval('[data-notice-settings]', (e) => e.dataset.state).catch(() => 'none')
  page.words = (sel = '[data-notice-settings]') => page.$eval(sel, (e) => e.innerText).catch(() => '')
  page.asked = () => page.evaluate(() => window.__asked)
  page.sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  /** the account window, then "התראות" */
  page.openNotices = async () => {
    await page.tap('[data-act="open-profile"]')
    await page.tap('[data-act="open-notice-settings"]', 700)
    await page.waitForFunction(() => document.querySelector('[data-notice-settings]')?.dataset.state !== 'loading', { timeout: 8000 })
    await wait(300)
  }
  return page
}
const FEED = '/app/community'
/** a server with one signed-in broker, and a phone's keys for the browser to hand over */
async function uiServer() {
  const s = makeServer(await vapidPair())
  s.catchFetch()
  s.member(A)
  const p = await phone()
  return { s, sub: { endpoint: p.endpoint, keys: p.keys } }
}
/** nothing covers the switches, they are big enough to press, and nothing runs sideways */
const layout = (page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-notice-settings]')
    const r = box.getBoundingClientRect()
    const list = [...box.querySelectorAll('[data-switch], [data-act]')].map((el) => {
      const b = el.getBoundingClientRect()
      const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
      const press = el.matches('[data-switch]') ? { w: b.width + 8, h: b.height + 14 } : { w: b.width, h: b.height }
      return { id: el.dataset.switch ?? el.dataset.act, free: !!top && (top === el || el.contains(top)), inside: b.left >= r.left - 1 && b.right <= r.right + 1 && b.left >= 0 && b.right <= innerWidth, w: Math.round(press.w), h: Math.round(press.h) }
    })
    const small = [...box.querySelectorAll('p, b, small, li, h3, button')].filter((e) => e.innerText.trim() && parseFloat(getComputedStyle(e).fontSize) < 13).length
    return { list, small, wide: box.scrollWidth - box.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth, invite: !!document.querySelector('.fab-invite, [data-invite-fab]') }
  })

parts.ui = async () => {
  // ---- the example user of a presentation, and a visitor: no notices at all
  {
    const { s } = await uiServer()
    const page = await device(s, { demo: true })
    await page.go(FEED)
    await page.tap('[data-act="open-profile"]')
    check('מצב הדגמה: בחלון החשבון אין שורת "התראות"', (await page.$('[data-profile-menu]')) !== null && (await page.$('[data-act="open-notice-settings"]')) === null)
    check('מצב הדגמה: לא נשאלה הרשאה ולא נקרא שום נתיב פוש', (await page.asked()) === 0 && !page.calls.some((c) => c.path.startsWith('/api/push/')), page.calls.filter((c) => c.path.startsWith('/api/push/')))
    await page.browserContext().close()
  }
  {
    const { s } = await uiServer()
    const page = await device(s, {})
    await page.go('/p/s/doesnotexistdoesnotexist0')
    await wait(800)
    const html = await page.content()
    check('עמוד הקונה /p/s/:token: אין הגדרות התראות, אין כפתור הפעלה, ולא נשאלה הרשאה', (await page.$('[data-notice-settings]')) === null && (await page.$('[data-act="open-notice-settings"]')) === null && !html.includes('הפעלת התראות') && (await page.asked()) === 0)
    check('עמוד הקונה לא קורא לאף נתיב פוש', !page.calls.some((c) => c.path.startsWith('/api/push/')), page.calls)
    await page.browserContext().close()
  }

  // ---- a signed-in broker, a browser that can, nothing turned on yet
  {
    const { s, sub } = await uiServer()
    const page = await device(s, { who: A, push: 'default', sub })
    await page.go(FEED, 1500)
    check('טעינת האתר למתווך מחובר: הרשאת התראות לא נשאלת מעצמה', (await page.asked()) === 0 && !page.calls.some((c) => c.path === '/api/push/subscribe'))
    await page.tap('[data-act="open-profile"]')
    const row = await page.$eval('[data-act="open-notice-settings"]', (e) => e.innerText).catch(() => '')
    check('בחלון "החשבון שלי" יש שורה "התראות" למתווך מחובר', row.includes('התראות'), row)
    await page.tap('[data-act="open-notice-settings"]', 900)
    check('דפדפן שתומך ועוד לא הופעל: כפתור "הפעלת התראות"', (await page.state()) === 'off' && (await page.$eval('[data-act="push-on"]', (e) => e.innerText.trim())) === 'הפעלת התראות', await page.state())
    check('פתיחת המסך עצמה לא שואלת הרשאה', (await page.asked()) === 0)
    const l0 = await layout(page)
    check('כפתור ההפעלה: 44 פיקסלים לפחות, לא מוסתר, בלי גלילה לצדדים', l0.list.every((x) => x.free && x.inside && x.h >= 44) && l0.page <= 0 && l0.wide <= 0, l0)
    await page.tap('[data-act="push-on"]', 900)
    check('לחיצה על "הפעלת התראות" שואלת הרשאה פעם אחת, נרשמת ועוברת ל"פעיל"', (await page.asked()) === 1 && (await page.state()) === 'on' && s.subs(A.id).length === 1 && s.subs(A.id)[0].endpoint === sub.endpoint, { asked: await page.asked(), state: await page.state(), rows: s.subs(A.id).length })
    const words = await page.words()
    check('מצב פעיל: "ההתראות פעילות במכשיר זה", שלושת המתגים וכפתור הכיבוי', words.includes('ההתראות פעילות במכשיר זה') && words.includes("הודעה חדשה בצ'אט") && words.includes('תגובה על פוסט שלי') && words.includes('התאמה חדשה') && words.includes('כיבוי התראות במכשיר זה'), words)
    const sw = await page.$$eval('[data-switch]', (els) => els.map((e) => ({ k: e.dataset.switch, role: e.getAttribute('role'), on: e.getAttribute('aria-checked'), name: document.getElementById(e.getAttribute('aria-labelledby'))?.innerText.split('\n')[0] })))
    check('שלושה מתגים עם role=switch, שם נגיש ומצב דלוק', sw.length === 3 && sw.every((x) => x.role === 'switch' && x.on === 'true' && x.name), sw)
    const l1 = await layout(page)
    check('המתגים: אזור לחיצה של 44 לפחות, אף אחד לא מוסתר (גם לא על ידי כפתור צף), הכל בתוך החלון', l1.list.length === 4 && l1.list.every((x) => x.free && x.inside && x.h >= 44 && x.w >= 44), l1.list)
    check('אין גלילה אופקית בטלפון 390, ואין טקסט קטן מ-13 פיקסלים', l1.page <= 0 && l1.wide <= 0 && l1.small === 0, l1)
    await page.tap('[data-switch="notify_chat"]', 700)
    check('כיבוי המתג "הודעה חדשה בצ\'אט" נשמר בשרת, והשניים האחרים נשארים', s.subs(A.id)[0].notify_chat === 0 && s.subs(A.id)[0].notify_comment === 1 && s.subs(A.id)[0].notify_match === 1 && (await page.$eval('[data-switch="notify_chat"]', (e) => e.getAttribute('aria-checked'))) === 'false')
    await page.tap('[data-switch="notify_match"]', 700)
    await page.tap('[data-switch="notify_chat"]', 700)
    check('כל מתג נשמר בנפרד', s.subs(A.id)[0].notify_chat === 1 && s.subs(A.id)[0].notify_match === 0 && s.subs(A.id)[0].notify_comment === 1, s.subs(A.id)[0])
    await page.focus('[data-switch="notify_comment"]')
    await page.keyboard.press('Space')
    await wait(700)
    check('המתג עובד גם מהמקלדת', s.subs(A.id)[0].notify_comment === 0)
    await page.tap('[data-act="push-off"]', 900)
    check('"כיבוי התראות במכשיר זה" מוחק את ההרשמה וחוזר לכפתור ההפעלה', s.subs(A.id).length === 0 && (await page.state()) === 'off' && (await page.words()).includes('ההתראות כובו במכשיר הזה'), await page.state())
    check('בלי שגיאות בקונסול', page.errors.length === 0, page.errors)
    await page.browserContext().close()
  }

  // ---- already on: the device is known, the choices come from the server
  {
    const { s, sub } = await uiServer()
    const page = await device(s, { who: A, push: 'granted', subscribed: true, sub })
    await page.go(FEED)
    await page.openNotices()
    check('מכשיר שכבר הופעל נפתח ישר במצב "פעיל", בלי שאלת הרשאה', (await page.state()) === 'on' && (await page.asked()) === 0 && s.subs(A.id).length === 1)
    // sign-out drops this device
    await page.keyboard.press('Escape')
    await wait(500)
    if (!(await page.$('[data-act="sign-out"]'))) await page.tap('[data-act="open-profile"]')
    const before = page.calls.length
    await page.$eval('[data-act="sign-out"]', (el) => el.click())
    for (const end = Date.now() + 6000; Date.now() < end && !page.calls.slice(before).some((c) => c.path === '/api/logout'); ) await new Promise((r) => setTimeout(r, 80))
    const out = page.calls.slice(before).find((c) => c.path === '/api/logout')
    check('יציאה מהחשבון: קריאת היציאה נושאת את כתובת המכשיר הזה, כדי שהשרת ימחק את ההרשמה', !!out && JSON.parse(out.body ?? '{}').push_endpoint === sub.endpoint, page.calls.slice(before).map((c) => [c.path, (c.body ?? '').slice(0, 60)]))
    await page.browserContext().close()
  }

  // ---- the broker said no
  {
    const { s, sub } = await uiServer()
    const page = await device(s, { who: A, push: 'denied', sub })
    await page.go(FEED)
    await page.openNotices()
    const words = await page.words()
    check('נחסם (denied): הסבר רגוע איך לפתוח בהגדרות המכשיר', (await page.state()) === 'denied' && words.includes('ההתראות חסומות במכשיר הזה') && words.includes('הגדרות'), words)
    check('נחסם: אין כפתור הפעלה, אין מילת שגיאה, ולא נשאלת הרשאה שוב', (await page.$('[data-act="push-on"]')) === null && !/שגיאה|נכשל|!/.test(words) && (await page.asked()) === 0 && (await page.$('[data-notice-settings] [role="alert"]')) === null)
    await page.browserContext().close()
  }
  {
    const { s, sub } = await uiServer()
    const page = await device(s, { who: A, push: 'default', answer: 'denied', sub })
    await page.go(FEED)
    await page.openNotices()
    await page.tap('[data-act="push-on"]', 800)
    check('מי שבוחר "לא לאפשר" בחלון של הדפדפן עובר למצב "נחסם", בלי שורה בשרת', (await page.state()) === 'denied' && s.subs(A.id).length === 0 && (await page.asked()) === 1)
    await page.browserContext().close()
  }

  // ---- an iPhone in Safari, not on the home screen
  {
    const { s } = await uiServer()
    const page = await device(s, { who: A, push: 'ios-safari' })
    await page.go(FEED)
    await page.openNotices()
    const words = await page.words()
    check('אייפון בספארי בלי הוספה למסך הבית: הדרכה בשלושה שלבים', (await page.state()) === 'ios-install' && words.includes('כדי לקבל התראות באייפון') && words.includes('כפתור השיתוף בספארי') && words.includes('הוספה למסך הבית') && words.includes('מפעילים כאן התראות'), words)
    const steps = await page.$$eval('.ntf-steps li', (els) => els.map((e) => ({ icon: !!e.querySelector('svg'), text: e.innerText.trim().length > 5 })))
    check('שלושה שלבים, לכל אחד אייקון', steps.length === 3 && steps.every((x) => x.icon && x.text), steps)
    check('במצב הזה אין כפתור הפעלה ואין קריאה לשרת הפוש', (await page.$('[data-act="push-on"]')) === null && !page.calls.some((c) => c.path.startsWith('/api/push/')))
    const l = await layout(page)
    check('ההדרכה בלי גלילה אופקית ב-390', l.page <= 0 && l.wide <= 0 && l.small === 0, l)
    await page.browserContext().close()
  }
  // ---- a browser with no notices
  {
    const { s } = await uiServer()
    const page = await device(s, { who: A, push: 'none', vp: DESK })
    await page.go(FEED)
    await page.openNotices()
    const words = await page.words()
    check('דפדפן שלא תומך: הערה שקטה וקצרה, בלי כפתור', (await page.state()) === 'unsupported' && words.includes('הדפדפן הזה לא תומך בהתראות') && words.length < 120 && (await page.$('[data-act="push-on"]')) === null, words)
    await page.browserContext().close()
  }
  // ---- a server with no key yet
  {
    const s = makeServer(null)
    s.member(A)
    const p = await phone()
    const page = await device(s, { who: A, push: 'default', sub: { endpoint: p.endpoint, keys: p.keys } })
    await page.go(FEED)
    await page.openNotices()
    await page.tap('[data-act="push-on"]', 800)
    const words = await page.words()
    check('שרת בלי מפתח: הודעה שקטה "בקרוב", בלי הרשמה ובלי שגיאה', (await page.state()) === 'soon' && words.includes('בקרוב') && s.subs(A.id).length === 0 && page.errors.length === 0, words)
    await page.browserContext().close()
  }
}

// ================================================================ the screenshots
parts.shots = async () => {
  const shot = async (name, opts, vp, mode) => {
    const { s, sub } = await uiServer()
    const page = await device(s, { who: A, vp, mode, sub, ...opts })
    await page.go(FEED, 1400)
    await page.openNotices()
    await wait(500)
    const l = await layout(page)
    const state = await page.state()
    const night = await page.evaluate(() => document.documentElement.dataset.mode)
    await page.screenshot({ path: `${out}/${name}.png` })
    await page.browserContext().close()
    return { l, state, night }
  }
  const on = { push: 'granted', subscribed: true }
  const a = await shot('1-active-390-day', on, PHONE, 'day')
  check('צילום: מסך פעיל בטלפון 390, יום', a.state === 'on' && a.night === 'day' && a.l.list.length === 4 && a.l.list.every((x) => x.free && x.inside) && a.l.page <= 0, a)
  const b = await shot('2-active-390-night', on, PHONE, 'night')
  check('צילום: מסך פעיל בטלפון 390, לילה', b.state === 'on' && b.night === 'night' && b.l.list.every((x) => x.free && x.inside) && b.l.page <= 0, b)
  const c = await shot('3-ios-install-390-day', { push: 'ios-safari' }, PHONE, 'day')
  check('צילום: הדרכת "הוספה למסך הבית" לאייפון, 390 יום', c.state === 'ios-install' && c.l.page <= 0, c)
  const d = await shot('4-active-1440', on, DESK, 'day')
  check('צילום: מסך ההתראות במחשב 1440', d.state === 'on' && d.l.list.every((x) => x.free && x.inside) && d.l.page <= 0, d)
  const e = await shot('5-denied-390-day', { push: 'denied' }, PHONE, 'day')
  check('צילום: מצב "נחסם", 390 יום', e.state === 'denied' && e.l.page <= 0, e)
}

// ================================================================ the run
const started = Date.now()
if (want.some((p) => ['ui', 'shots'].includes(p))) browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
for (const p of want) {
  if (!parts[p]) continue
  console.log(`\n--- ${p}`)
  try {
    await parts[p]()
  } catch (e) {
    check(`החלק "${p}" רץ עד הסוף`, false, String(e?.stack ?? e).slice(0, 700))
  }
}
globalThis.fetch = realFetch
if (browser) await closeSafely(browser)
console.log(`\n${failed === 0 ? `ALL CHECKS PASSED (${passed})` : `${failed} FAILED, ${passed} passed`}   ${Math.round((Date.now() - started) / 1000)}s`)
process.exit(failed ? 1 : 0)
