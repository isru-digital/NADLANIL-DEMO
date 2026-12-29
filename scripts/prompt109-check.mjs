// פרומפט 109: מייל הוולקאם של ההרשמה המוקדמת בסדר חדש, ודף הצפייה /kehila/welcome.
// מה נבדק:
//  1. במייל הוולקאם: בלוק ההזמנה (ההטבה, מד ההתקדמות, הכפתור "הזמנת חבר בוואטסאפ" והקישור האישי) מופיע לפני כרטיס
//     הסרטון. כרטיס הסרטון מקשר ל-https://nadlanup.co.il/kehila/welcome?ref=<הקוד>, לעולם לא ל-localhost, והתמונה שלו
//     היא GIF בכתובת HTTPS מלאה עם הטקסט החלופי "צפייה בסרטון הקהילה". הכפתור והקישור האישי כמו בפרומפט 106.
//  2. קובץ ה-GIF: קיים, עד 480px רוחב, עד 1.5MB, 3-4 שניות.
//  3. השרת: GET /api/early-signup/progress/:code מחזיר רק את המד ואת הקישור, בלי שם, מייל או טלפון.
//  4. דף הצפייה עם ref תקין: הסרטון (לא חתוך), כפתור הוואטסאפ עם הקישור האישי, מד ההתקדמות וכפתור ההעתקה.
//     בלי ref, עם קוד שלא קיים או עם קוד שבור: הסרטון וכפתור "להרשמה מוקדמת", בלי שגיאה.
//     הדף לא חושף שם, מייל או טלפון. טלפון 390 ומחשב 1440, יום ולילה, בלי גלילה הצידה.
// השרת הוא הקוד האמיתי מעל מסד בזיכרון. שום מייל לא נשלח החוצה ושום בקשה לא יוצאת לשרת החי או ל-D1.
// הרצה: node --no-warnings scripts/prompt109-check.mjs [תיקיית צילומים]   (צריך את שרת הפיתוח על 5240)
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

// no door out of this check: a mail that tries to leave meets a closed one
registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')
const { earlyWelcomeMail, referralProgressMail, whatsappShare, welcomeVideoUrl, WELCOME_VIDEO_URL, WELCOME_VIDEO_GIF } = await import('../server/src/referralMail.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-109'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
const wait = (ms) => settle(() => browser, ms)
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 900) + ']'}`)
}
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }
const LIVE = 'https://api.nadlanup.co.il'
const GIF_FILE = 'public/mail/kehila-welcome.gif'
const OFF_SITE = /localhost|127\.0\.0\.1|NADLANIL-DEMO|\/green\//
const un = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")

// ---------------------------------------------------------------- the server, over a database in memory
function makeServer() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('server/schema.sql', 'utf8'))
  const env = {
    TEST_MODE: '1',
    SITE_URL: 'http://localhost:5240/NADLANIL-DEMO/green',
    SHARE_URL: LIVE,
    MAIL_FROM: 'test@test.local',
    MAIL_NAME: 'NadlanUP',
    DB: {
      prepare: (sql) => {
        const st = db.prepare(sql)
        let args = []
        const me = { bind: (...a) => ((args = a), me), all: async () => ({ results: st.all(...args) }), first: async () => st.get(...args) ?? null, run: async () => ({ meta: { changes: Number(st.run(...args).changes) } }) }
        return me
      },
      batch: async (list) => Promise.all(list.map((x) => x.run())),
    },
  }
  const works = []
  const s = { db, env, log: [], rows: (t) => db.prepare(`SELECT * FROM ${t}`).all() }
  s.fetch = async (request) => {
    s.log.push(new URL(request.url).pathname)
    return worker.fetch(request, env, { waitUntil: (p) => works.push(p) })
  }
  s.call = async (path, { method = 'GET', body } = {}) => {
    const res = await s.fetch(new Request(LIVE + path, { method, headers: { origin: 'http://localhost:5240', 'user-agent': 'Mozilla/5.0 check', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }))
    const text = await res.text()
    while (works.length) await works.shift()
    let data = null
    try {
      data = JSON.parse(text)
    } catch {
      /* not JSON */
    }
    return { status: res.status, data, text }
  }
  return s
}
const A = { full_name: 'אורית שמש', license_no: '2718281', phone: '052-555-0199', email: 'orit109@test.local' }
const FRIEND = { full_name: 'יואב כהן', license_no: '31000', phone: '054-700-0010', email: 'friend109@test.local' }
/** nothing of the broker may be read on the page, or in what the page asks the server */
const PRIVATE = /אורית|שמש|orit109|test\.local|052-?555-?0199|0525550199|972525550199|2718281/
async function join(s, person, more = {}) {
  await s.call('/api/test/rate', { method: 'DELETE' })
  return s.call('/api/early-signup', { method: 'POST', body: { ...person, cities: ['חיפה'], consent_privacy: true, ...more } })
}

const s = makeServer()
await join(s, A)
let a = s.rows('community_waitlist').find((r) => r.email === A.email)
const CODE = a.referral_code
const LINK = `https://nadlanup.co.il/kehila/early?ref=${CODE}`
const WATCH = `https://nadlanup.co.il/kehila/welcome?ref=${CODE}`

// ================================================================ 1. the welcome e-mail
const sent = s.rows('outbox').find((m) => m.to_email === A.email)
const html = sent?.html ?? ''
const at = (x) => html.indexOf(x)
const hrefs = [...html.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => un(m[1]))
const card = html.slice(at('data-video-card'))
const cardLinks = [...card.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => un(m[1])).filter((h) => h.includes('/kehila/welcome'))
check('המייל שנשלח אחרי ההרשמה הוא מייל הוולקאם, והוא נוצר', !!sent && /נרשמת לקהילת/.test(sent.subject), sent?.subject)
check('מייל וולקאם: הסדר החדש: הפתיחה, ההטבה, מד ההתקדמות, הכפתור, הקישור האישי, ורק אז כרטיס הסרטון', at('ההרשמה המוקדמת נקלטה') > 0 && at('ההרשמה המוקדמת נקלטה') < at('מזמינים 3 חברים, ונכנסים עם יתרון') && at('מזמינים 3 חברים, ונכנסים עם יתרון') < at('data-steps="0"') && at('data-steps="0"') < at('data-cta="whatsapp"') && at('data-cta="whatsapp"') < at('הקישור האישי שלך:') && at('הקישור האישי שלך:') < at('data-video-card'), ['ההרשמה המוקדמת נקלטה', 'מזמינים 3 חברים, ונכנסים עם יתרון', 'data-steps="0"', 'data-cta="whatsapp"', 'הקישור האישי שלך:', 'data-video-card'].map(at))
check('מייל וולקאם: כפתור "הזמנת חבר בוואטסאפ" מופיע לפני כרטיס הסרטון, ויש כפתור אחד וכרטיס אחד', at('הזמנת חבר בוואטסאפ</a>') > 0 && at('הזמנת חבר בוואטסאפ</a>') < at('data-video-card') && html.split('data-cta="whatsapp"').length === 2 && html.split('data-video-card').length === 2)
check('מייל וולקאם: כרטיס הסרטון מקשר ל-https://nadlanup.co.il/kehila/welcome?ref=<הקוד של המתווך>', cardLinks.length === 2 && cardLinks.every((h) => h === WATCH) && welcomeVideoUrl(CODE) === WATCH && WELCOME_VIDEO_URL === 'https://nadlanup.co.il/kehila/welcome', cardLinks)
check('מייל וולקאם: אף קישור לא מוביל ל-localhost, לכתובת בדיקה או ישירות לקובץ הסרטון', hrefs.length > 4 && hrefs.every((h) => /^https:\/\/(nadlanup\.co\.il|api\.nadlanup\.co\.il|api\.whatsapp\.com)\//.test(h)) && !OFF_SITE.test(html) && !/\.mp4/.test(html), hrefs.filter((h) => !/^https:\/\/(nadlanup\.co\.il|api\.nadlanup\.co\.il|api\.whatsapp\.com)\//.test(h)))
const img = card.match(/<img\b[^>]*>/)?.[0] ?? ''
check('מייל וולקאם: התמונה בכרטיס היא GIF בכתובת HTTPS מלאה, בתוך קישור לדף הצפייה, עם alt "צפייה בסרטון הקהילה"', /^https:\/\/[^/]+\/.+\.gif$/.test(WELCOME_VIDEO_GIF) && img.includes(`src="${WELCOME_VIDEO_GIF}"`) && img.includes('alt="צפייה בסרטון הקהילה"') && new RegExp(`<a\\b[^>]*href="${WATCH.replace(/[?.]/g, '\\$&')}"[^>]*><img\\b`).test(card) && /width="224"/.test(img), img)
check('מייל וולקאם: הכפתור והקישור האישי בדיוק כמו בפרומפט 106 (api.whatsapp.com/send?text=..., והקישור האישי בתיבה)', hrefs.includes(whatsappShare(LINK)) && whatsappShare(LINK).startsWith('https://api.whatsapp.com/send?text=') && decodeURIComponent(whatsappShare(LINK)).endsWith(LINK) && hrefs.filter((h) => h === LINK).length === 1 && />הזמנת חבר בוואטסאפ<\/a>/.test(html))
check('מייל וולקאם: RTL, בלי svg, עם קישור הסרה, בלי מקף ארוך, ומתחת ל-102KB (ג\'ימייל לא חותך אותו)', /dir="rtl"/.test(html) && !/<svg/i.test(html) && html.includes('להסרה מעדכונים') && !/[\u2013\u2014]/.test(html) && Buffer.byteLength(html) < 102 * 1024, Buffer.byteLength(html))
const text = earlyWelcomeMail({ row: a }).text
check('מייל וולקאם, גרסת הטקסט: ההזמנה והקישור האישי לפני הסרטון, והסרטון מוביל לדף הצפייה', text.indexOf('הזמנת חבר בוואטסאפ:') > 0 && text.indexOf('הזמנת חבר בוואטסאפ:') < text.indexOf('הקישור האישי שלך:') && text.indexOf('הקישור האישי שלך:') < text.indexOf('סרטון הקהילה:') && text.includes(`סרטון הקהילה: ${WATCH}`) && !OFF_SITE.test(text), text)
check('קוד שבור או חסר לא נכנס לקישור הסרטון: נשאר דף הצפייה בלי ref', welcomeVideoUrl('') === WELCOME_VIDEO_URL && welcomeVideoUrl('"><script>') === WELCOME_VIDEO_URL && welcomeVideoUrl(undefined) === WELCOME_VIDEO_URL)
check('מיילי ההתקדמות (1/3, 2/3, 3/3) לא השתנו: בלי כרטיס סרטון', [1, 2, 3].every((n) => !referralProgressMail({ row: a, count: n }).html.includes('data-video-card')))

// ================================================================ 2. the moving picture
{
  const there = existsSync(GIF_FILE)
  const bytes = there ? readFileSync(GIF_FILE) : Buffer.alloc(0)
  const width = there ? bytes.readUInt16LE(6) : 0
  const height = there ? bytes.readUInt16LE(8) : 0
  check('ה-GIF: הקובץ קיים, הוא GIF, ברוחב עד 480px ובמשקל עד 1.5MB', there && bytes.subarray(0, 6).toString('latin1') === 'GIF89a' && width > 0 && width <= 480 && bytes.length <= 1.5 * 1024 * 1024, [width, height, bytes.length])
  {
    const jpg = readFileSync('public/video/nadlanup-invite-poster.jpg')
    check('תמונת הפתיחה: JPEG קל (עד 64KB), באותו מקום ובאותו שם', jpg[0] === 0xff && jpg[1] === 0xd8 && jpg.length > 20e3 && jpg.length < 64e3, jpg.length)
  }
  check('ה-GIF: בצורת הסרטון (9:16), כמו המסגרת שלו במייל (224 על 398)', Math.abs(width / height - 224 / 398) < 0.01 && WELCOME_VIDEO_GIF.endsWith('/mail/kehila-welcome.gif'), [width, height])
  let seconds = null
  try {
    seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', GIF_FILE], { encoding: 'utf8' }).trim())
  } catch {
    console.log('NOTE  ffprobe is not on this computer: the length of the GIF is not measured here')
  }
  if (seconds !== null) check('ה-GIF: באורך 3 עד 4 שניות', seconds >= 3 && seconds <= 4, seconds)
  if (existsSync('dist/index.html')) check('בבנייה: dist/mail/kehila-welcome.gif ו-dist/kehila/welcome/index.html קיימים', existsSync('dist/mail/kehila-welcome.gif') && statSync('dist/mail/kehila-welcome.gif').size === bytes.length && existsSync('dist/kehila/welcome/index.html') && readFileSync('dist/kehila/welcome/index.html', 'utf8').includes('<title>ברוכים הבאים | מתווכים לעסקאות</title>'))
}

// ================================================================ 3. the server
{
  const r = await s.call(`/api/early-signup/progress/${CODE}`)
  check('שרת: /api/early-signup/progress/:code מחזיר את המד (0 מתוך 3) ואת הקישור האישי', r.status === 200 && r.data.referral_count === 0 && r.data.goal === 3 && r.data.link === LINK, r.data)
  check('שרת: התשובה היא שלושה שדות בלבד, בלי שם, מייל, טלפון או מספר רישיון', JSON.stringify(Object.keys(r.data).sort()) === JSON.stringify(['goal', 'link', 'referral_count']) && !PRIVATE.test(r.text), r.text)
  const none = await s.call('/api/early-signup/progress/aaaaaaaaaa')
  const broken = await s.call('/api/early-signup/progress/' + encodeURIComponent("x' OR 1=1"))
  check('שרת: קוד שלא קיים או שבור מקבל 404, בלי פרטים', none.status === 404 && broken.status === 404 && !PRIVATE.test(none.text + broken.text), [none.status, broken.status])
  await join(s, FRIEND, { ref: CODE })
  const one = await s.call(`/api/early-signup/progress/${CODE}`)
  check('שרת: אחרי שחבר נרשם דרך הקישור המד עולה ל-1 מתוך 3', one.status === 200 && one.data.referral_count === 1 && !/יואב|כהן|friend109/.test(one.text), one.data)
  a = s.rows('community_waitlist').find((x) => x.email === A.email)
}

// ================================================================ 4. the browser: the e-mail and the page
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars', '--autoplay-policy=no-user-gesture-required'] })
const gif = readFileSync(GIF_FILE)

async function mailShot(tag, vp, dark) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }])
  const asked = []
  await page.setRequestInterception(true)
  page.on('request', (req) => {
    // the picture is not on the live site until the release: its own file answers, as the site will
    if (req.url() === WELCOME_VIDEO_GIF) {
      asked.push(req.url())
      return req.respond({ status: 200, contentType: 'image/gif', body: gif }).catch(() => {})
    }
    return req.continue().catch(() => {})
  })
  await page.setContent(html, { waitUntil: 'load', timeout: 30000 }).catch(() => {})
  await wait(900)
  const d = await page.evaluate(() => {
    const top = (sel) => document.querySelector(sel)?.getBoundingClientRect().top ?? -1
    const im = document.querySelector('[data-video-card] img')
    const r = im?.getBoundingClientRect()
    return { wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, dir: document.documentElement.dir, cta: top('[data-cta="whatsapp"]'), steps: top('[data-steps]'), card: top('[data-video-card]'), shown: !!im && im.complete && im.naturalWidth > 0, w: Math.round(r?.width ?? 0), h: Math.round(r?.height ?? 0), inside: !!r && r.left >= 0 && r.right <= innerWidth, alt: im?.alt, link: im?.closest('a')?.href, ctaH: Math.round(document.querySelector('[data-cta="whatsapp"]')?.getBoundingClientRect().height ?? 0) }
  })
  check(`מייל, ${tag}: RTL, בלי גלילה הצידה, וכלום לא נחתך`, d.dir === 'rtl' && d.wide <= 0 && d.inside, d)
  check(`מייל, ${tag}: על המסך הכפתור "הזמנת חבר בוואטסאפ" מעל כרטיס הסרטון, והמד מעל הכפתור`, d.steps > 0 && d.steps < d.cta && d.cta < d.card && d.ctaH >= 44, d)
  check(`מייל, ${tag}: ה-GIF נטען ומוצג בצורתו (224 על 398 בערך), עם הטקסט החלופי, בתוך קישור לדף הצפייה`, asked.length === 1 && d.shown && d.w >= 200 && d.w <= 240 && Math.abs(d.w / d.h - 256 / 456) < 0.03 && d.alt === 'צפייה בסרטון הקהילה' && d.link === WATCH, d)
  await page.screenshot({ path: `${out}/${tag}-1-mail.png`, fullPage: true })
  await ctx.close()
}

async function device(vp, mode) {
  const ctx = await browser.createBrowserContext()
  await ctx.overridePermissions(new URL(green).origin, ['clipboard-read', 'clipboard-write']).catch(() => {})
  const page = await ctx.newPage()
  await page.setViewport(vp)
  page.errors = []
  page.asked = []
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  await page.setRequestInterception(true)
  page.on('request', async (req) => {
    const to = req.url().startsWith(LIVE) ? req.url() : req.url().startsWith('http://localhost:8787') ? LIVE + req.url().slice('http://localhost:8787'.length) : ''
    if (!to) return req.continue().catch(() => {})
    page.asked.push(new URL(to).pathname)
    const body = req.postData()
    const r = await s.fetch(new Request(to, { method: req.method(), headers: req.headers(), ...(body ? { body } : {}) }))
    page.answers = (page.answers ?? '') + (await r.clone().text())
    return req.respond({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) }).catch(() => {})
  })
  await page.evaluateOnNewDocument((m) => localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 })), mode)
  page.go = async (path) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForSelector('[data-page="welcome"]', { timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('[data-page="welcome"]')?.dataset.state !== 'wait', { timeout: 20000 }).catch(() => {})
    await page.waitForFunction(() => { const v = document.querySelector('.wlc-film video'); return !v || v.readyState >= 1 }, { timeout: 20000 }).catch(() => {})
    await wait(700)
  }
  page.look = () =>
    page.evaluate(() => {
      const q = (x) => document.querySelector(x)
      const film = q('.wlc-film')?.getBoundingClientRect()
      const v = q('.wlc-film video')
      const top = q('[data-buyer-top]')
      const logo = top?.querySelector('img')
      const wa = q('[data-act="invite-whatsapp"]')
      const below = (el) => !!el && !!film && el.getBoundingClientRect().top >= film.bottom - 1
      const dots = [...document.querySelectorAll('.wlc-dots span')]
      return {
        state: q('[data-page="welcome"]')?.dataset.state,
        mode: document.documentElement.dataset.mode,
        dir: document.documentElement.dir,
        lang: document.documentElement.lang,
        side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        h1: q('h1')?.innerText.trim(),
        logo: (logo?.getAttribute('src') ?? '').replace(/^.*\//, ''),
        logoShown: !!logo && logo.naturalWidth > 0,
        logoLinks: top?.querySelectorAll('a').length ?? -1,
        modeBtn: !!top?.querySelector('button[data-act="mode"]'),
        float: document.querySelectorAll('.dn').length,
        video: v ? { controls: v.controls, inline: v.playsInline, preload: v.getAttribute('preload'), poster: v.getAttribute('poster') ?? '', vw: v.videoWidth, vh: v.videoHeight, fit: getComputedStyle(v).objectFit, src: v.querySelector('source')?.getAttribute('src') ?? '', autoplay: v.autoplay } : null,
        poster: (() => { const b = q('.wlc-film [data-poster]'); const i = b?.querySelector('img'); const r = b?.getBoundingClientRect(); return b ? { src: (i?.getAttribute('src') ?? '').replace(/^.*\//, ''), w: i?.naturalWidth ?? 0, h: i?.naturalHeight ?? 0, done: !!i?.complete, covers: !!r && !!film && Math.abs(r.width - film.width) < 3 && Math.abs(r.height - film.height) < 3, fit: i ? getComputedStyle(i).objectFit : '', label: b.getAttribute('aria-label'), mark: Math.round(b.querySelector('span')?.getBoundingClientRect().width ?? 0) } : null })(),
        film: film ? { w: Math.round(film.width), h: Math.round(film.height), left: Math.round(film.left), right: Math.round(film.right), top: Math.round(film.top) } : null,
        vpW: innerWidth,
        wa: wa ? { href: wa.href, text: wa.innerText.trim(), h: Math.round(wa.getBoundingClientRect().height), target: wa.target, rel: wa.rel, below: below(wa) || wa.getBoundingClientRect().left >= (film?.right ?? 0) - 1 || wa.getBoundingClientRect().right <= (film?.left ?? 0) + 1 } : null,
        copy: q('[data-act="copy-link"]') ? { text: q('[data-act="copy-link"]').innerText.trim(), h: Math.round(q('[data-act="copy-link"]').getBoundingClientRect().height) } : null,
        meter: q('[data-meter]') ? { n: q('[data-meter]').dataset.meter, label: q('[data-meter]').getAttribute('aria-label'), words: q('[data-meter] p')?.innerText.trim(), on: dots.filter((d) => d.classList.contains('is-on')).length, all: dots.length } : null,
        link: q('[data-link]')?.innerText.trim() ?? '',
        signup: q('[data-act="early-signup"]') ? { text: q('[data-act="early-signup"]').innerText.trim(), href: q('[data-act="early-signup"]').getAttribute('href'), h: Math.round(q('[data-act="early-signup"]').getBoundingClientRect().height) } : null,
        credit: !!q('[data-credit="page"]') && q('[data-credit="page"]').getBoundingClientRect().height > 0 && /ISRU-E/.test(q('[data-credit="page"]').innerText),
        alerts: document.querySelectorAll('[role="alert"]').length,
        body: document.body.innerText,
      }
    })
  page.contrast = (sel) =>
    page.evaluate((x) => {
      const el = document.querySelector(x)
      if (!el) return 0
      const rgb = (c) => (c.match(/[\d.]+/g) ?? []).map(Number)
      const lum = ([r, g, b]) => [r, g, b].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0)
      let bg = null
      for (let n = el; n && !bg; n = n.parentElement) {
        const c = rgb(getComputedStyle(n).backgroundColor)
        if (c.length >= 3 && (c[3] ?? 1) > 0.9) bg = c
      }
      const a = lum(rgb(getComputedStyle(el).color))
      const b = lum(bg ?? [255, 255, 255])
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    }, sel)
  return page
}

const common = (t, d, mode) => {
  check(`${t}: עברית, RTL, מצב ${mode === 'night' ? 'לילה' : 'יום'}, בלי גלילה הצידה`, d.dir === 'rtl' && d.lang === 'he' && d.mode === mode && d.side <= 1, [d.dir, d.lang, d.mode, d.side])
  check(`${t}: למעלה הלוגו של "מתווכים לעסקאות" כתמונה בלי קישור, כפתור "בהיר / כהה" בראש הדף, ובלי מתג צף`, new RegExp(`^mitavchim-${mode}-header\\.png$`).test(d.logo) && d.logoShown && d.logoLinks === 0 && d.modeBtn && d.float === 0, [d.logo, d.logoLinks, d.modeBtn, d.float])
  check(`${t}: הכותרת "ברוכים הבאים לקהילת מתווכים לעסקאות"`, d.h1 === 'ברוכים הבאים לקהילת מתווכים לעסקאות', d.h1)
  check(`${t}: הסרטון מתנגן בתוך הדף: <video controls playsInline preload="metadata"> עם פוסטר, ובלי ניגון אוטומטי`, !!d.video && d.video.controls && d.video.inline && d.video.preload === 'metadata' && /nadlanup-invite-poster\.jpg$/.test(d.video.poster) && /nadlanup-invite\.mp4$/.test(d.video.src) && !d.video.autoplay && d.video.vw === 720 && d.video.vh === 1280, d.video)
  check(`${t}: הסרטון לא נחתך: המסגרת בצורת הסרטון עצמו (9:16), הוא מוכל בה, וכולה בתוך המסך`, !!d.film && d.video?.fit === 'contain' && Math.abs(d.film.w / d.film.h - 720 / 1280) < 0.02 && d.film.left >= 0 && d.film.right <= d.vpW && d.film.h >= 300, d.film)
  check(`${t}: לפני ההפעלה תמונת הפתיחה החדשה מכסה את הנגן (נטענה, 720 על 1280, לא חתוכה), עם סמל ניגון`, d.poster?.src === 'nadlanup-invite-poster.jpg' && d.poster.done && d.poster.w === 720 && d.poster.h === 1280 && d.poster.covers && d.poster.fit === 'contain' && d.poster.label === 'הפעלת סרטון הקהילה' && d.poster.mark >= 60, d.poster)
  check(`${t}: קרדיט ISRU-E בתחתית הדף, בלי מקף ארוך, בלי "סוכן" ובלי "קולגה"`, d.credit && !/[\u2013\u2014]|סוכן|קולג/.test(d.body), d.body.slice(-200))
}

for (const [vp, vpName] of [[PHONE, '390'], [DESK, '1440']]) {
  for (const mode of ['day', 'night']) {
    const tag = `${vpName}-${mode}`
    await mailShot(tag, vp, mode === 'night')
    // ---- with the broker's own code
    const page = await device(vp, mode)
    await page.go(`/kehila/welcome?ref=${CODE}`)
    const d = await page.look()
    const t = `דף הצפייה עם ref, ${tag}`
    common(t, d, mode)
    check(`${t}: מתחת לסרטון כפתור גדול "הזמנת חבר בוואטסאפ", עם אותה הודעה כמו במייל והקישור האישי בסופה, בלשונית חדשה`, d.state === 'mine' && d.wa?.text === 'הזמנת חבר בוואטסאפ' && d.wa.href === whatsappShare(LINK) && decodeURIComponent(d.wa.href).endsWith(LINK) && d.wa.h >= 52 && d.wa.target === '_blank' && /noopener/.test(d.wa.rel) && d.wa.below, d.wa)
    check(`${t}: מד ההתקדמות של המתווך: 1 מתוך 3, במילים ולא רק בצבע`, d.meter?.n === '1' && d.meter.words === '1 מתוך 3 חברים' && d.meter.label === '1 מתוך 3 חברים' && d.meter.on === 1 && d.meter.all === 3, d.meter)
    check(`${t}: כפתור משני "העתקת הקישור האישי", והקישור האישי מוצג`, d.copy?.text === 'העתקת הקישור האישי' && d.copy.h >= 44 && d.link === LINK && !d.signup, [d.copy, d.link])
    check(`${t}: הדף לא חושף שם, מייל או טלפון, לא על המסך ולא בתשובת השרת`, !PRIVATE.test(d.body) && !PRIVATE.test(page.answers ?? '') && page.asked.length >= 1 && page.asked.every((x) => x === `/api/early-signup/progress/${CODE}`), [page.asked, (page.answers ?? '').slice(0, 200)])
    check(`${t}: הטקסטים קריאים (ניגודיות 4.5 לפחות) ואין שגיאות בדף`, (await page.contrast('.wlc-main h1')) >= 4.5 && (await page.contrast('.wlc-card h2')) >= 4.5 && (await page.contrast('[data-act="invite-whatsapp"]')) >= 4.5 && (await page.contrast('[data-act="copy-link"]')) >= 4.5 && (await page.contrast('.wlc-note')) >= 4.5 && (await page.contrast('[data-link]')) >= 4.5 && page.errors.length === 0, page.errors)
    await page.screenshot({ path: `${out}/${tag}-2-welcome-ref.png`, fullPage: true })
    await page.$eval('[data-act="copy-link"]', (e) => e.click())
    await wait(350)
    const copied = await page.evaluate(async () => ({ text: document.querySelector('[data-act="copy-link"]').innerText.trim(), clip: await navigator.clipboard.readText().catch(() => null) }))
    check(`${t}: לחיצה על "העתקת הקישור האישי" מעתיקה את הקישור ואומרת "הקישור הועתק"`, copied.text === 'הקישור הועתק' && (copied.clip === null || copied.clip === LINK), copied)
    // the film itself plays here, in the page
    const played = await page.evaluate(async () => {
      const v = document.querySelector('.wlc-film video')
      v.muted = true
      document.querySelector('.wlc-film [data-poster]').click()
      await new Promise((r) => setTimeout(r, 1100))
      const at = v.currentTime
      v.pause()
      return { at, path: location.pathname, poster: !!document.querySelector('.wlc-film [data-poster]'), controls: v.controls }
    })
    check(`${t}: לחיצה על תמונת הפתיחה מפעילה את הסרטון בדף עצמו (הזמן מתקדם), התמונה יורדת והפקדים נשארים`, played.at > 0.2 && played.path.endsWith('/kehila/welcome') && !played.poster && played.controls, played)
    await page.browserContext().close()

    // ---- with no code, with a code nobody has, and with a broken one
    for (const [name, path, shot] of [['בלי ref', '/kehila/welcome', true], ['עם קוד שלא קיים', '/kehila/welcome?ref=aaaaaaaaaa', false], ['עם קוד שבור', '/kehila/welcome?ref=%3Cscript%3E', false]]) {
      const p = await device(vp, mode)
      await p.go(path)
      const e = await p.look()
      const tt = `דף הצפייה ${name}, ${tag}`
      if (shot) common(tt, e, mode)
      check(`${tt}: הסרטון וכפתור "להרשמה מוקדמת" שמוביל ל-/kehila/early, בלי כפתור וואטסאפ, בלי מד ובלי שגיאה`, e.state === 'plain' && !!e.video && e.signup?.text === 'להרשמה מוקדמת' && e.signup.href.endsWith('/kehila/early') && e.signup.h >= 52 && !e.wa && !e.meter && !e.copy && !e.link && e.alerts === 0 && !/שגיאה|לא נמצא|נכשל/.test(e.body) && p.errors.length === 0 && e.side <= 1, [e.state, e.signup, p.errors])
      check(`${tt}: הדף לא חושף שום פרט, ושואל את השרת רק כשיש קוד בצורה תקינה`, !PRIVATE.test(e.body) && !PRIVATE.test(p.answers ?? '') && (name === 'עם קוד שלא קיים' ? p.asked.length >= 1 && p.asked.every((x) => x === '/api/early-signup/progress/aaaaaaaaaa') : p.asked.length === 0), p.asked)
      if (shot) {
        await p.screenshot({ path: `${out}/${tag}-3-welcome-plain.png`, fullPage: true })
        await p.$eval('[data-act="early-signup"]', (el) => el.click())
        await wait(900)
        check(`${tt}: לחיצה על "להרשמה מוקדמת" פותחת את דף ההרשמה המוקדמת`, (await p.evaluate(() => location.pathname)).endsWith('/kehila/early') && !!(await p.$('[data-form="early"]')))
      }
      await p.browserContext().close()
    }
  }
}

// ---- a film that lies wide (16:9) is not cut either: the same page, with the shape changed in the page's own styles
{
  const page = await device(DESK, 'day')
  await page.go('/kehila/welcome')
  const wide = await page.evaluate(async () => {
    const main = document.querySelector('.wlc-main')
    const film = document.querySelector('.wlc-film')
    main.dataset.shape = 'wide'
    film.style.aspectRatio = '16 / 9'
    await new Promise((r) => setTimeout(r, 300))
    const r = film.getBoundingClientRect()
    return { w: r.width, h: r.height, fit: getComputedStyle(film.querySelector('video')).objectFit, side: document.documentElement.scrollWidth - document.documentElement.clientWidth, right: r.right, vp: innerWidth }
  })
  check('סרטון לרוחב (16:9): המסגרת מקבלת את הצורה שלו, הסרטון מוכל בה, ואין גלילה הצידה', Math.abs(wide.w / wide.h - 16 / 9) < 0.02 && wide.fit === 'contain' && wide.side <= 1 && wide.right <= wide.vp, wide)
  await page.browserContext().close()
}
{
  const cfg = readFileSync('src/config/welcomeVideo.ts', 'utf8')
  const pageSrc = readFileSync('src/community/Welcome.tsx', 'utf8')
  check('מקור הסרטון מוגדר במקום אחד (src/config/welcomeVideo.ts), והדף לא מכיל כתובת של סרטון משלו', /export const WELCOME_VIDEO: WelcomeVideo = /.test(cfg) && !/youtube|vimeo/i.test(cfg) && !/\.mp4|youtube|vimeo/i.test(pageSrc) && /WELCOME_VIDEO/.test(pageSrc))
}

if (browser) await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
