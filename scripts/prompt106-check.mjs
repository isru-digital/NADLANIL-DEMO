// פרומפט 106: כפתור "הזמנת חבר בוואטסאפ" במיילים של רשימת ההמתנה, ואמינות שליחת המייל.
// מה נבדק:
//  1. במייל הוולקאם ובמיילי ההתקדמות (1/3 ו-2/3) הכפתור פותח https://api.whatsapp.com/send?text=... בלשונית חדשה,
//     ולא מקשר ל-/kehila/early. בטקסט ההודעה הקישור האישי המלא בשורה אחרונה נקייה, בלי localhost ובלי "קולגה".
//     התיבה "הקישור האישי שלך" נשארת עם הקישור הישיר. במייל 3/3 אין כפתור כזה.
//  2. שליחה: המייל יוצא בתוך waitUntil, כתובת עם סימנים בלתי נראים מנוקה, כותרת ארוכה בעברית מקודדת לפי התקן,
//     כשל נרשם ללוג בלי כתובת ובלי סיסמה, ומה קורה בהרשמה כפולה.
// השרת הוא הקוד האמיתי מעל מסד בזיכרון. שום מייל לא נשלח החוצה ושום בקשה לא יוצאת לשרת החי או ל-D1.
// הרצה: node --no-warnings scripts/prompt106-check.mjs
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'

// no door out of this check: a mail that tries to leave meets a closed one
registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { earlySignup } = await import('../server/src/waitlist.js')
const { sendMail, message, word } = await import('../server/src/mail.js')
const { earlyWelcomeMail, referralProgressMail, shareText, whatsappShare } = await import('../server/src/referralMail.js')

let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + JSON.stringify(detail).slice(0, 900)}`)
}
function makeEnv(more = {}) {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('server/schema.sql', 'utf8'))
  const DB = {
    prepare: (sql) => {
      const st = db.prepare(sql)
      let args = []
      const me = { bind: (...a) => ((args = a), me), all: async () => ({ results: st.all(...args) }), first: async () => st.get(...args) ?? null, run: async () => ({ meta: { changes: Number(st.run(...args).changes) } }) }
      return me
    },
    batch: async (list) => Promise.all(list.map((x) => x.run())),
  }
  return { db, env: { TEST_MODE: '1', MAIL_FROM: 'test@test.local', MAIL_NAME: 'NadlanUP', DB, ...more }, rows: (t) => db.prepare(`SELECT * FROM ${t}`).all() }
}
let n = 0
const tools = (more = {}) => ({ allowed: async () => true, lookupLicense: async () => ({ status: 'verified' }), newId: () => (0x1060000000000000n + BigInt(n++)).toString(16), sendMail, ...more })
const person = (i, more = {}) => ({ full_name: ['אורית שמש', 'יואב כהן', 'מיכל לוי', 'עדי פרץ', 'נועם דיין'][i], license_no: String(41000 + i), phone: `054-600-00${10 + i}`, email: `p${i}@test.local`, cities: ['חיפה'], consent_privacy: true, ...more })
const join = async (w, body, t = tools()) => {
  const res = await earlySignup(w.env, new Request('http://x/api/early-signup', { method: 'POST', body: JSON.stringify(body) }), t)
  return { status: res.status, data: await res.json() }
}
const un = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
/** the button of an e-mail, as a mail program reads it */
const cta = (html) => {
  const tags = [...html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].filter((m) => m[1].replace(/<[^>]+>/g, '').trim() === 'הזמנת חבר בוואטסאפ')
  const tag = tags[0]?.[0].match(/<a\b[^>]*>/)[0] ?? ''
  const raw = tag.match(/href="([^"]*)"/)?.[1] ?? ''
  return { count: tags.length, tag, raw, href: un(raw) }
}
const box = (html) => un(html.match(/הקישור האישי שלך:<\/div>\s*<div[^>]*><a href="([^"]*)"[^>]*>([^<]*)<\/a>/)?.slice(1).join(' | ') ?? '')

// ================================================================ 1. the button
const w = makeEnv()
await join(w, person(0))
const a = w.rows('community_waitlist')[0]
const LINK = `https://nadlanup.co.il/kehila/early?ref=${a.referral_code}`
await join(w, { ...person(1), ref: a.referral_code })
await join(w, { ...person(2), ref: a.referral_code })
await join(w, { ...person(3), ref: a.referral_code })
const mine = w.rows('outbox').filter((m) => m.to_email === 'p0@test.local')
check('נוצרו 4 מיילים למזמינה: וולקאם, 1/3, 2/3 ו-3/3', mine.length === 4 && w.rows('mail_log').filter((m) => m.to_email === 'p0@test.local').map((m) => m.kind).join() === 'early_welcome,early_referral,early_referral,early_referral_goal', w.rows('mail_log').map((m) => m.kind))
for (const [name, m] of [['וולקאם (0/3)', mine[0]], ['התקדמות 1/3', mine[1]], ['התקדמות 2/3', mine[2]]]) {
  const c = cta(m.html)
  check(`${name}: כפתור "הזמנת חבר בוואטסאפ" אחד, שמקשר ל-https://api.whatsapp.com/send?text=...`, c.count === 1 && c.href.startsWith('https://api.whatsapp.com/send?text=') && !/wa\.me/.test(c.href) && !c.href.includes('phone='), c.href)
  check(`${name}: הכפתור נפתח בלשונית חדשה (target="_blank" rel="noopener noreferrer")`, / target="_blank"/.test(c.tag) && / rel="noopener noreferrer"/.test(c.tag), c.tag)
  check(`${name}: הכפתור לא מקשר ישירות ל-/kehila/early, ואין במייל קישור ל-?invite=`, !/^https:\/\/nadlanup\.co\.il/.test(c.href) && !c.href.startsWith('/') && !m.html.includes('early?invite='), c.href.slice(0, 60))
  check(`${name}: ה-href מקודד תקין: בלי רווח, מירכאות, < > או תו עברי גולמי, ובלי & לא מקודד`, /^[A-Za-z0-9:\/?=%.\-_~!*'()]+$/.test(c.href) && !/["<>\s]/.test(c.raw) && !/&(?!amp;|#39;)/.test(c.raw) && (m.html.match(/<a\b/g) ?? []).length === (m.html.match(/<\/a>/g) ?? []).length, c.raw.slice(0, 120))
  const text = decodeURIComponent(c.href.slice('https://api.whatsapp.com/send?text='.length))
  const lines = text.split('\n')
  check(`${name}: בהודעה הקישור האישי המלא לבדו בשורה האחרונה, בלי נקודה או תו שנדבק אליו`, lines.at(-1) === LINK && text.endsWith(LINK) && text.split(LINK).length === 2 && lines.length >= 3, lines.at(-1))
  check(`${name}: ההודעה בעברית, עם "מתווכים לעסקאות", בלי "קולגה", בלי מקף ארוך, בלי "סוכן" ובלי localhost`, /[א-ת]/.test(text) && text.includes('מתווכים לעסקאות') && !/קולג|סוכן|[\u2013\u2014]|localhost|127\.0\.0\.1|NADLANIL|\/green\//.test(text) && !/\ufffd/.test(text) && text === shareText(LINK), text)
  check(`${name}: התיבה "הקישור האישי שלך" מציגה את הקישור האישי הישיר, כמו קודם`, box(m.html) === `${LINK} | ${LINK}`, box(m.html))
  check(`${name}: המייל עדיין RTL, בלי svg, עם קישור הסרה, ובלי localhost`, /dir="rtl"/.test(m.html) && !/<svg/i.test(m.html) && m.html.includes('להסרה מעדכונים') && !/localhost|NADLANIL-DEMO/.test(m.html))
}
const win = mine[3]
check('מייל 3/3: אין בו כפתור "הזמנת חבר בוואטסאפ" (לא היה ולא נוסף), והתיבה עם הקישור האישי נשארה', cta(win.html).count === 0 && !win.html.includes('api.whatsapp.com') && box(win.html) === `${LINK} | ${LINK}` && win.html.includes('הגעת ל-3 חברים!'))
// the words that go with the HTML, for a mail program that shows only text
const plain = [earlyWelcomeMail({ row: a }).text, referralProgressMail({ row: a, count: 1 }).text, referralProgressMail({ row: a, count: 2 }).text]
check('גרסת הטקסט של 3 המיילים: "הזמנת חבר בוואטסאפ" מוביל לוואטסאפ, והקישור האישי בשורה משלו', plain.every((t) => t.includes(`הזמנת חבר בוואטסאפ: ${whatsappShare(LINK)}`) && t.split('\n').includes(`הקישור האישי שלך: ${LINK}`) && !t.includes('early?invite=') && !/קולג/.test(t)), plain[0])
check('הקישור האישי בהודעה תמיד על https://nadlanup.co.il, לא לפי כתובת השרת', decodeURIComponent(cta(earlyWelcomeMail({ row: { full_name: 'דנה', referral_code: 'abcdef0123', unsubscribe_token: 'f'.repeat(32) } }).html).href).endsWith('\nhttps://nadlanup.co.il/kehila/early?ref=abcdef0123'))

// ================================================================ 2. the sending
// --- (a) on the live server the e-mail goes out inside waitUntil, after the answer
{
  const x = makeEnv({ TEST_MODE: undefined, GMAIL_APP_PASSWORD: 'not-a-real-password-106' })
  const said = []
  const warn = console.warn
  console.warn = (...t) => said.push(t.join(' '))
  const kept = []
  const r = await join(x, person(0), tools({ later: (work) => kept.push(work) }))
  const early = x.rows('mail_log').length
  await Promise.all(kept)
  console.warn = warn
  const log = x.rows('mail_log')
  check('(א) בשרת החי: ההרשמה עונה מיד, והמייל נמסר ל-waitUntil (לא רץ ברקע בלי השגחה)', r.status === 200 && kept.length === 1 && typeof kept[0]?.then === 'function', [r.status, kept.length])
  check('(א) העבודה ש-waitUntil מחזיק היא שליחת מייל הוולקאם עצמה, עד סופה', log.length === 1 && log[0].kind === 'early_welcome' && log[0].to_email === 'p0@test.local' && early <= 1, log)
  const idx = readFileSync('server/src/index.js', 'utf8')
  check('(א) קוד: `later` של השרת הוא ctx.waitUntil, והוא מה שמועבר להרשמה המוקדמת', /const later = \(work\) => \{[\s\S]{0,200}ctx\.waitUntil\(quiet\)/.test(idx) && /earlySignup\(env, request, \{ allowed, lookupLicense, newId, sendMail, later \}\)/.test(idx))
  // --- (d) a mail that could not leave
  check('(ד) מייל שלא יצא: ההרשמה נשמרה, והכשל נרשם ב-mail_log עם הסיבה', x.rows('community_waitlist').length === 1 && log[0].status === 'failed' && /no sockets in a check/.test(log[0].error), log[0])
  check('(ד) הכשל נכתב גם ללוג של ה-Worker: סוג המייל והסיבה, בלי כתובת המייל ובלי הסיסמה', said.length === 1 && /mail not sent: kind=early_welcome status=failed reason=/.test(said[0]) && !/p0@test\.local|@test\.local|not-a-real-password/.test(said.join(' ')) && !/not-a-real-password/.test(JSON.stringify(log)), said)
  const y = makeEnv({ TEST_MODE: undefined })
  const said2 = []
  console.warn = (...t) => said2.push(t.join(' '))
  await sendMail(y.env, { to: 'someone@test.local', subject: 'x', html: '<p>x</p>', text: 'x', kind: 'early_welcome' })
  console.warn = warn
  check('(ד) בלי סיסמת מייל בסביבה: נרשם no_password, בלי כתובת בלוג', y.rows('mail_log')[0].status === 'no_password' && said2.length === 1 && /status=no_password/.test(said2[0]) && !/someone@/.test(said2[0]), said2)
  const z = makeEnv()
  const errs = []
  const error = console.error
  console.error = (...t) => errs.push(t.join(' '))
  const boom = await join(z, person(0), tools({ sendMail: async () => Promise.reject(new Error('template broke for p0@test.local')) }))
  console.error = error
  check('(ד) תקלה אחרת בדרך למייל: ההרשמה מצליחה, והתקלה נכתבת ללוג בלי כתובת', boom.status === 200 && z.rows('community_waitlist').length === 1 && errs.length === 1 && /early sign-up mail failed: template broke for <address>/.test(errs[0]) && !/p0@test/.test(errs[0]), errs)
}
// --- (b) the address
{
  const x = makeEnv()
  const dirty = '\u200f  Dana.Cohen@Example.CO.il\u200e \u200b'
  const r = await join(x, person(0, { email: dirty }))
  const row = x.rows('community_waitlist')[0]
  check('(ב) כתובת עם רווחים, אותיות גדולות וסימנים בלתי נראים (כמו בהדבקה מוואטסאפ) נשמרת נקייה', r.status === 200 && row.email === 'dana.cohen@example.co.il' && /^[\x21-\x7e]+$/.test(row.email), [...row.email].map((c) => c.charCodeAt(0).toString(16)).join(' '))
  check('(ב) המייל נשלח לכתובת הנקייה, אותה כתובת שנשמרה', x.rows('outbox').length === 1 && x.rows('outbox')[0].to_email === 'dana.cohen@example.co.il' && x.rows('mail_log')[0].to_email === 'dana.cohen@example.co.il')
  const inside = await join(x, person(1, { email: 'yo\u200fav@test.local' }))
  check('(ב) סימן בלתי נראה באמצע הכתובת מוסר גם הוא', inside.status === 200 && x.rows('community_waitlist')[1].email === 'yoav@test.local')
  const bad = await join(x, person(2, { email: 'not an address' }))
  check('(ב) כתובת לא תקינה עדיין נדחית עם הסבר ליד השדה', bad.status === 400 && !!bad.data.fields.email && x.rows('community_waitlist').length === 2)
  // --- what happens on a second sign-up (reported, not changed)
  const before = x.rows('outbox').length
  const same = await join(x, person(0, { email: dirty }))
  const byPhone = await join(x, person(0, { email: 'another@test.local' }))
  const byMail = await join(x, person(3, { email: 'DANA.cohen@example.co.il' }))
  check('הרשמה כפולה (לא שונה): מייל או טלפון קיים מחזירים 409, לא נשמרת שורה, ולא נשלח שום מייל', [same, byPhone, byMail].every((q) => q.status === 409 && q.data.code === 'already') && x.rows('community_waitlist').length === 2 && x.rows('outbox').length === before && x.rows('mail_log').length === before, [same.status, byPhone.status, byMail.status])
  check('הרשמה כפולה (לא שונה): רק מי שהקליד גם את המייל וגם את הטלפון של אותה הרשמה מקבל חזרה את הקישור האישי', !!same.data.referral?.link && byPhone.data.referral === undefined && byMail.data.referral === undefined)
}
// --- (c) the head of the e-mail
{
  const dec = (h) => [...h.matchAll(/=\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=/g)].map((m) => Buffer.from(m[1], 'base64').toString('utf8')).join('')
  const subjects = [earlyWelcomeMail({ row: a }).subject, referralProgressMail({ row: a, count: 1 }).subject, referralProgressMail({ row: a, count: 2 }).subject, referralProgressMail({ row: a, count: 3 }).subject, 'אלכסנדרה-מרגריטה 👋 '.repeat(8).trim()]
  for (const [i, subject] of subjects.entries()) {
    const mime = message({ from: 'office@example.com', fromName: 'מתווכים לעסקאות', to: 'x@y.co', subject, html: '<p dir="rtl">שלום</p>', text: 'שלום' })
    const head = mime.slice(0, mime.indexOf('\r\n\r\n'))
    const lines = head.split('\r\n')
    const at = lines.findIndex((l) => l.startsWith('Subject: '))
    const mineLines = [lines[at], ...lines.slice(at + 1).filter((l, k) => lines.slice(at + 1, at + 1 + k + 1).every((q) => q.startsWith(' ')))]
    const words = mineLines.join('').match(/=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=/g) ?? []
    check(`(ג) כותרת Subject ${i + 1}: כל מילה מקודדת עד 75 תווים, כל שורה עד 78, והפענוח מחזיר בדיוק את הנושא`, words.length >= 1 && words.every((x) => x.length <= 75) && mineLines.every((l) => l.length <= 78) && dec(mineLines.join('')) === subject && !dec(mineLines.join('')).includes('\ufffd'), [words.map((x) => x.length), mineLines.map((l) => l.length)])
    if (i === 0) {
      check('(ג) From: השם בעברית מקודד (=?UTF-8?B?...?=) והכתובת גלויה; Reply-To ו-To הם כתובות ASCII בלבד', /^From: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <office@example\.com>$/.test(lines.find((l) => l.startsWith('From: '))) && dec(lines.find((l) => l.startsWith('From: '))) === 'מתווכים לעסקאות' && lines.includes('Reply-To: <office@example.com>') && lines.includes('To: <x@y.co>'), lines.slice(0, 4))
      check('(ג) בראש המייל אין אף תו שאינו ASCII, והגוף מוצהר UTF-8 ב-base64', /^[\x09\x0a\x0d\x20-\x7e]*$/.test(head) && (mime.match(/Content-Type: text\/(plain|html); charset=UTF-8\r\nContent-Transfer-Encoding: base64/g) ?? []).length === 2 && /MIME-Version: 1\.0/.test(head))
    }
  }
  check('(ג) כותרת באנגלית בלבד נשארת כמו שהיא, ושורה חדשה בנושא לא פותחת כותרת נוספת', word('NadlanUP') === 'NadlanUP' && !/\r\nBcc:/i.test(message({ from: 'a@b.co', fromName: 'N', to: 'x@y.co', subject: 'hi\r\nBcc: evil@x.co', html: 'x', text: 'x' }).split('\r\n\r\n')[0]))
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
