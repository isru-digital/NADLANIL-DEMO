// פרומפט 97: "ייבוא מיד 2" עם שדה חכם אחד ומעבר אוטומטי לתצוגה המקדימה.
// מה נבדק כאן, בטלפון 390 ובמחשב 1440, ביום ובלילה:
//  open   מסך הפתיחה: "הדבק מהלוח" ושדה חכם אחד מעל הקפל, עזרה סגורה, בלי שדה קישור נפרד ובלי כפתור פענוח,
//         מונה תווים רק מעל 7,000.
//  flow   מתווך מחובר עם CRM ריק מול הקוד האמיתי של השרת (מסד נתונים בזיכרון): הדבקת מודעה עם קישור עוברת לבד
//         לתצוגה המקדימה, קישור בלבד (גם קצר, yad2.co.il/s/...) פותח כרטיס ביניים רגוע עם שתי פעולות,
//         "הדבקה מחדש", הקלדה, הדבקה בלי פרטים, ולוח חסום.
//  demo   מצב הדגמה: נשמר בדפדפן בלבד, וכפילות של קישור קצר מזוהה שם.
//  shots  צילומים.
// שום בקשה לא יוצאת ליד 2, לשרת החי או ל-D1. הרצה: node --no-warnings scripts/prompt97-check.mjs [תיקייה]   PART=open,flow,demo,shots
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-97'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'open,flow,demo,shots').split(',')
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

// ---------------------------------------------------------------- the ads of this check (every detail is made up)
const TOKEN = 'p97adTok3n'
const CLEAN = `https://www.yad2.co.il/realestate/item/${TOKEN}`
const DIRTY = `https://m.yad2.co.il/realestate/item/${TOKEN}/?utm_source=whatsapp&fbclid=AbC123#gallery`
const SHORT = 'https://www.yad2.co.il/s/Ab3xYz9'
const SELLER_PHONE = '052-8887766'
const AD = `דירה למכירה
הגליל 20, נווה שאנן, חיפה
\u200f₪\u00a01,690,000\u200e
\u202a4\u202c חדרים
קומה 3 מתוך 6
98\u00a0מ"ר
תיאור
דירה מוארת ושקטה עם נוף פתוח לים, משופצת מהיסוד וקרובה לטכניון ולמרכז המסחרי.
מה יש בנכס
מעלית
ממ"ד
חניה
לפרטים: ${SELLER_PHONE}`
const AD_PART = `דירה להשכרה בחיפה
3 חדרים
5,200 ש"ח לחודש`

// ---------------------------------------------------------------- the server: its real code over a database in memory
function makeServer() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('server/schema.sql', 'utf8'))
  const env = {
    TEST_MODE: '1',
    SITE_URL: 'http://localhost:5240/NADLANIL-DEMO/green',
    SHARE_URL: 'https://api.nadlanup.co.il',
    MAIL_FROM: 'test@test.local',
    MAIL_NAME: 'NadlanUP',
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
  const s = { db, env, down: false, seen: [], rows: (t) => db.prepare(`SELECT * FROM ${t}`).all() }
  s.fetch = (request) => worker.fetch(request, env, { waitUntil: () => {} })
  s.call = async (path, { method = 'GET', body, token, origin = 'http://localhost:5240' } = {}) => {
    const headers = { ...(origin ? { origin } : {}), 'user-agent': 'Mozilla/5.0 check', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }
    const res = await s.fetch(new Request('http://localhost:8787' + path, { method, headers, redirect: 'manual', ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }))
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
  s.member = (m) => db.prepare('INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(m.id, m.name, m.phone, m.email, m.license, 'solo', '', '["חיפה"]', '', 'approved', Date.now(), '')
  s.props = (memberId) => db.prepare('SELECT * FROM properties WHERE member_id = ? ORDER BY created_at, rowid').all(memberId)
  return s
}
const A = { id: '97a0000000000001', name: 'רון לוי', phone: '050-555-0142', email: 'ron97@example.com', license: '4455667' }

/** a browser of its own. `who`: 'member' (signed in as A, an empty CRM on the server above) or 'demo'. */
async function device(s, { who = 'member', token = '', vp = PHONE, mode = 'day' } = {}) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  page.errors = []
  page.calls = []
  page.outside = []
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  page.on('dialog', (d) => {
    page.errors.push('dialog: ' + d.message())
    void d.dismiss()
  })
  await page.setRequestInterception(true)
  page.on('request', async (req) => {
    const url = new URL(req.url())
    if (/yad2\.co\.il/i.test(url.host)) {
      page.outside.push(req.url())
      return req.abort().catch(() => {})
    }
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    const method = req.method()
    if (method !== 'OPTIONS') page.calls.push({ method, path: url.pathname, body: req.postData() ?? '' })
    const res = await s.fetch(new Request(req.url(), { method, headers: req.headers(), ...(req.postData() ? { body: req.postData() } : {}) }))
    const headers = {}
    res.headers.forEach((v, k) => (headers[k] = v))
    return req.respond({ status: res.status, headers, body: await res.text() }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.who === 'demo') localStorage.setItem('nadlanup-demo-v1', '1')
    if (o.who === 'member') localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: o.token, member: o.me, staff: null }))
    localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
    // the clipboard of this check: null = the browser refuses, a string = what is on it
    window.__clip = null
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: () => (window.__clip === null ? Promise.reject(new Error('blocked')) : Promise.resolve(window.__clip)), writeText: () => Promise.resolve() } })
  }, { who, mode, token, me: { ...A, work: 'solo', office_name: '', cities: ['חיפה'], areas: '', status: 'approved', license_status: '', registry_name: '' } })
  page.go = async (path, ms = 1500) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
    await wait(ms)
  }
  page.sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  page.tap = async (sel) => {
    await page.waitForSelector(sel, { visible: true, timeout: 10000 })
    await page.$eval(sel, (e) => e.click())
  }
  page.clip = (v) => page.evaluate((x) => void (window.__clip = x), v)
  const write = (el, v, asPaste) => {
    if (asPaste) el.dispatchEvent(new Event('paste', { bubbles: true }))
    Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  /** a paste by hand into the smart box (the paste event, then the new value) */
  page.paste = (v) => page.$eval('[data-smart]', write, v, true)
  /** typing: the value changes with no paste before it */
  page.type2 = (sel, v) => page.$eval(sel, write, v, false)
  page.txt = (sel) => page.$eval(sel, (e) => e.innerText.trim()).catch(() => '')
  page.step = () => page.$eval('[data-yad2-import]', (e) => e.dataset.step).catch(() => '')
  page.until = async (step, ms = 3000) => {
    await page.waitForSelector(`[data-yad2-import][data-step="${step}"]`, { timeout: ms }).catch(() => {})
    await wait(500)
    return (await page.step()) === step
  }
  page.openImport = async () => {
    await page.tap('[data-act="yad2-import"]')
    await page.waitForSelector('[data-yad2-import][data-step="paste"]', { visible: true, timeout: 10000 })
    await wait(450)
  }
  page.form = () => page.$$eval('[data-yad2-import] [data-form] [data-f]', (els) => Object.fromEntries(els.filter((e) => 'value' in e && e.tagName !== 'BUTTON').map((e) => [e.dataset.f, e.value])))
  page.red = () => page.$$eval('[data-yad2-import] [role="alert"], [data-yad2-import] .y2-err, [data-yad2-import] .y2-fail', (els) => els.map((e) => e.innerText))
  return page
}
const CRM = '/app/crm?v=properties'
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` })

const parts = {}
// ================================================================ the opening screen
parts.open = async () => {
  const s = makeServer()
  for (const [vpName, vp] of [['390', PHONE], ['1440', DESK]]) {
    for (const mode of ['day', 'night']) {
      const tag = `${vpName} ${mode === 'day' ? 'יום' : 'לילה'}`
      const page = await device(s, { who: 'demo', vp, mode })
      await page.go(CRM)
      await page.openImport()
      const at = await page.evaluate(() => {
        const box = document.querySelector('[data-yad2-import]')
        const r = (sel) => {
          const e = box.querySelector(sel)
          if (!e) return null
          const b = e.getBoundingClientRect()
          return { top: b.top, bottom: b.bottom, h: b.height, w: b.width }
        }
        const smart = box.querySelector('[data-smart]')
        return {
          vh: innerHeight,
          mode: document.documentElement.dataset.mode,
          paste: r('[data-act="paste"]'),
          smart: r('[data-smart]'),
          pasteText: box.querySelector('[data-act="paste"]')?.innerText.trim(),
          placeholder: smart?.placeholder,
          rows: smart?.rows,
          max: smart?.maxLength,
          font: smart ? parseFloat(getComputedStyle(smart).fontSize) : 0,
          areas: box.querySelectorAll('textarea').length,
          inputs: box.querySelectorAll('input').length,
          linkField: box.querySelector('[data-f="link"]') !== null,
          parseBtn: box.querySelector('[data-act="parse"]') !== null || [...box.querySelectorAll('button')].some((b) => /פענוח/.test(b.innerText)),
          help: box.querySelector('[data-help]')?.open,
          helpTitle: box.querySelector('[data-help] summary')?.innerText.trim(),
          exampleShown: box.querySelector('.y2-example')?.checkVisibility() === true,
          count: box.querySelector('[data-count]') !== null,
          dir: getComputedStyle(box).direction,
        }
      })
      check(`${tag}: מצב התצוגה נכון`, at.mode === mode, at.mode)
      check(`${tag}: כפתור "הדבק מהלוח" אחד, גבוה מספיק לאצבע`, at.pasteText === 'הדבק מהלוח' && at.paste?.h >= 48, at)
      check(`${tag}: שדה חכם אחד, 3 שורות, עד 10,000 תווים, אותיות של 16px לפחות`, at.areas === 1 && at.inputs === 0 && at.rows === 3 && at.max === 10000 && at.font >= 16 && at.placeholder === 'או הדביקו כאן טקסט או קישור של מודעה מיד 2', at)
      check(`${tag}: הכפתור והשדה החכם מעל הקפל`, !!at.paste && !!at.smart && at.paste.top >= 0 && at.paste.bottom <= at.vh && at.smart.bottom <= at.vh && at.smart.top >= at.paste.bottom, at)
      check(`${tag}: אין שדה קישור נפרד ואין כפתור פענוח`, at.linkField === false && at.parseBtn === false, at)
      check(`${tag}: העזרה "איך מעתיקים מיד 2?" סגורה כברירת מחדל, והדוגמה לא נראית`, at.help === false && at.helpTitle === 'איך מעתיקים מיד 2?' && at.exampleShown === false, at)
      check(`${tag}: אין מונה תווים במסך ריק, והכיוון מימין לשמאל`, at.count === false && at.dir === 'rtl', at)
      check(`${tag}: אין גלילה אופקית`, (await page.sideways()) <= 0, await page.sideways())
      if (want.includes('shots') && vpName === '390') await shot(page, `open-390-${mode}`)
      if (vpName === '390' && mode === 'day') {
        await page.tap('[data-help] summary')
        await wait(300)
        check('390: לחיצה על העזרה פותחת אותה, בלי גלילה אופקית', (await page.$eval('[data-help]', (e) => e.open)) === true && (await page.sideways()) <= 0)
        await page.tap('[data-help] summary')
        // 7,100 letters with no detail of a property in them
        await page.type2('[data-smart]', 'בלה '.repeat(1775))
        await wait(300)
        const c = await page.evaluate(() => {
          const e = document.querySelector('[data-count] bdi')
          const t = document.querySelector('[data-smart]').getBoundingClientRect()
          return { text: e?.innerText.trim(), dir: e?.getAttribute('dir'), h: t.height }
        })
        check('390: מעל 7,000 תווים מוצג מונה, משמאל לימין', c.text === '7,100 / 10,000' && c.dir === 'ltr', c)
        check('390: השדה גדל עם הטקסט, עד גובה של 280px', c.h > 110 && c.h <= 282, c)
        await wait(1500)
        check('390: טקסט בלי פרטי נכס: נשארים בשדה, עם הודעה עדינה ובלי שגיאה אדומה', (await page.step()) === 'paste' && /לא זיהינו כאן פרטי נכס/.test(await page.txt('[data-y2-note]')) && (await page.red()).length === 0, [await page.step(), await page.txt('[data-y2-note]'), await page.red()])
      }
      check(`${tag}: בלי שגיאות בדף ובלי בקשה ליד 2`, page.errors.length === 0 && page.outside.length === 0, [page.errors, page.outside])
      await page.browserContext().close()
    }
  }
}

// ================================================================ a signed-in broker, an empty CRM, the real server
parts.flow = async () => {
  const s = makeServer()
  s.member(A)
  const token = await s.signIn(A.email)
  const page = await device(s, { token })
  await page.go(CRM)
  check('CRM ריק: אין נכסים בשרת, והכפתור "ייבוא מיד 2" מוצג', s.props(A.id).length === 0 && (await page.$('[data-act="yad2-import"]')) !== null)
  await page.openImport()

  // --- 1. an ad with its link inside it, from the clipboard: one tap to the preview
  await page.clip(`${AD}\n${DIRTY}.`)
  await page.tap('[data-act="paste"]')
  check('הדבק מהלוח, מודעה עם קישור בתוכה: עוברים לבד לתצוגה המקדימה', await page.until('preview'), await page.step())
  let f = await page.form()
  check('התצוגה המקדימה: עיר, שכונה, רחוב, חדרים, קומה, מ"ר ומחיר נקראו', f.city === 'חיפה' && f.hood === 'נווה שאנן' && f.street === 'הגליל' && f.rooms === '4' && f.floor === '3' && f.sqm === '98' && f.price === '1,690,000', f)
  const card = await page.evaluate(() => ({
    title: document.querySelector('[data-title]')?.innerText,
    meter: document.querySelector('[data-meter]')?.innerText,
    found: [...document.querySelectorAll('[data-found] li')].map((e) => e.innerText.trim()),
    foundColor: getComputedStyle(document.querySelector('[data-found] li')).color,
    missing: [...document.querySelectorAll('[data-missing] [data-miss]')].map((e) => e.dataset.miss),
    note: document.querySelector('[data-private-note]')?.innerText,
    desc: document.querySelector('[data-f="desc"]')?.value,
    all: document.querySelector('[data-yad2-import]').innerText,
    repaste: document.querySelector('[data-act="repaste"]')?.innerText.trim(),
  }))
  check('התצוגה המקדימה: מד "זוהו 9 מתוך 9" וצ\'יפים ירוקים למה שזוהה', /זוהו\s*9\s*מתוך\s*9/.test(card.meter) && card.found.length === 9 && card.missing.length === 0, card)
  check('הקישור זוהה כמקור פרטי, ולא נשאר בתיאור', /נשמר כמקור פרטי/.test(card.note) && !/yad2/i.test(card.desc) && !card.desc.includes('8887766'), [card.note, card.desc])
  check('בראש התצוגה המקדימה יש כפתור "הדבקה מחדש"', card.repaste === 'הדבקה מחדש', card.repaste)
  check('השרת נשאל על כפילות עם הקישור הנקי, ולא נמצאה', page.calls.some((c) => c.path === '/api/crm/yad2/check' && JSON.parse(c.body).url === CLEAN) && (await page.$('[data-dup]')) === null, page.calls.filter((c) => c.path.includes('yad2')))
  check('390: התצוגה המקדימה בלי גלילה אופקית', (await page.sideways()) <= 0)
  await page.tap('[data-act="save"]')
  check('שמירה: כרטיס ההצלחה מוצג', await page.until('done', 8000), [await page.step(), await page.red()])
  let rows = s.props(A.id)
  const sent = JSON.parse(page.calls.find((c) => c.method === 'POST' && c.path === '/api/crm/properties')?.body ?? '{}')
  check('השרת קיבל את אותו מבנה כמו בפרומפט 92: קישור נקי כמקור, בלי טלפון של מוכר', rows.length === 1 && rows[0].source_url === CLEAN && rows[0].external_id === TOKEN && !rows[0].seller_phone && rows[0].price === 1690000 && rows[0].city_name === 'חיפה' && sent.source_url === CLEAN && 'seller_notes' in sent && 'features' in sent && !JSON.stringify(sent).includes('8887766'), [rows[0], Object.keys(sent)])

  // --- 2. a short link alone, pasted by hand
  await page.tap('[data-act="done-open"]'), await wait(700), await page.openImport()
  await page.until('paste')
  const callsBefore = page.calls.length
  await page.paste('yad2.co.il/s/Ab3xYz9.')
  check('קישור קצר בלבד (yad2.co.il/s/...): כרטיס ביניים, לא שגיאה', await page.until('link'), await page.step())
  const mid = await page.evaluate(() => ({
    head: document.querySelector('[data-link-card] h3')?.innerText.trim(),
    url: document.querySelector('[data-link-url]')?.innerText.trim(),
    acts: [...document.querySelectorAll('[data-link-card] .y2-link-acts button')].map((b) => [b.dataset.act, b.innerText.trim(), b.getBoundingClientRect().height]),
    dup: document.querySelector('[data-dup]') !== null,
    focus: document.activeElement?.hasAttribute('data-head'),
  }))
  check('כרטיס הביניים: "קלטנו את הקישור ושמרנו אותו כמקור פרטי", עם הקישור הנקי', mid.head === 'קלטנו את הקישור ושמרנו אותו כמקור פרטי' && mid.url === 'yad2.co.il/s/Ab3xYz9', mid)
  check('כרטיס הביניים: שתי פעולות, "הדבקת פרטי המודעה" ו"מילוי ידני מהיר", בגובה של 44px לפחות', mid.acts.length === 2 && mid.acts[0][0] === 'add-details' && mid.acts[0][1] === 'הדבקת פרטי המודעה' && mid.acts[1][0] === 'by-hand' && mid.acts[1][1] === 'מילוי ידני מהיר' && mid.acts.every((a) => a[2] >= 44), mid)
  check('כרטיס הביניים: בלי שגיאה אדומה, בלי אזהרת כפילות, והמקלדת על הכותרת', (await page.red()).length === 0 && mid.dup === false && mid.focus === true, [await page.red(), mid])
  check('קישור קצר: השרת נשאל על כפילות עם הקישור המנורמל, ולא נמצאה', page.calls.slice(callsBefore).some((c) => c.path === '/api/crm/yad2/check' && JSON.parse(c.body).url === SHORT), page.calls.slice(callsBefore))
  check('390: כרטיס הביניים בלי גלילה אופקית', (await page.sideways()) <= 0)
  if (want.includes('shots')) await shot(page, 'link-390-day')
  await page.tap('[data-link-card] [data-act="by-hand"]')
  check('"מילוי ידני מהיר": עוברים לעריכה', await page.until('preview'), await page.step())
  f = await page.form()
  check('מילוי ידני: הטופס ריק, והקישור הקצר מחובר כמקור פרטי', f.city === '' && f.price === '' && /נשמר כמקור פרטי/.test(await page.txt('[data-private-note]')), [f, await page.txt('[data-private-note]')])
  await page.tap('[data-act="save"]')
  await wait(400)
  check('מילוי ידני בלי עיר: נאמר ליד השדה, ולא נשמר', (await page.step()) === 'preview' && /חסרה עיר/.test(await page.txt('[data-err="city"]')) && s.props(A.id).length === 1)
  await page.type2('[data-f="city"]', 'חיפה')
  await page.type2('[data-f="price"]', '950000')
  await page.tap('[data-act="save"]')
  check('מילוי ידני עם קישור קצר: נשמר בשרת בלי שגיאה', await page.until('done', 8000), [await page.step(), await page.red()])
  rows = s.props(A.id)
  check('קישור קצר אצל מתווך מחובר: נשמר בשרת כמקור פרטי רגיל, לא בהערות', rows.length === 2 && rows[1].source_url === SHORT && rows[1].external_source === 'yad2' && rows[1].external_id === 's/Ab3xYz9' && !String(rows[1].seller_notes ?? '').includes('yad2') && rows[1].price === 950000, rows[1])
  await page.tap('[data-act="done-open"]')
  await page.waitForSelector('[data-act="yad2-ad"]', { timeout: 8000 }).catch(() => {})
  check('בכרטיס הפרטי של הנכס: כפתור "למודעה ביד 2" עם הקישור הקצר', (await page.$eval('[data-act="yad2-ad"]', (e) => [e.innerText.trim(), e.href, e.rel]).catch(() => null))?.join('|') === `למודעה ביד 2|${SHORT}|noopener noreferrer`, await page.$eval('[data-act="yad2-ad"]', (e) => [e.innerText, e.href]).catch(() => null))

  // the server itself: the same short link in other clothes is the same ad, and a broken one is refused
  for (const [name, url] of [
    ['עם www ו-?utm ו-#', 'https://www.yad2.co.il/s/Ab3xYz9?utm_source=whatsapp&fbclid=x#top'],
    ['http בלי www', 'http://yad2.co.il/s/Ab3xYz9'],
    ['m. עם לוכסן בסוף', 'https://m.yad2.co.il/s/Ab3xYz9/'],
    ['בלי https:// בהתחלה', 'yad2.co.il/s/Ab3xYz9'],
  ]) {
    const r = await s.call('/api/crm/yad2/check', { method: 'POST', token, body: { url } })
    check(`שרת, קישור קצר ${name}: מנורמל לאותו קישור, והכפילות מזוהה`, r.status === 200 && r.data.url === SHORT && r.data.external_id === 's/Ab3xYz9' && r.data.duplicate?.id === rows[1].id, [r.status, r.data?.url, r.data?.duplicate?.id])
  }
  const again = await s.call('/api/crm/properties', { method: 'POST', token, body: { ...sent, source_url: 'http://www.yad2.co.il/s/Ab3xYz9?utm_medium=share' } })
  check('שרת: שמירה נוספת של אותו קישור קצר (עם ?utm) נעצרת ב-409, ולא נוספה שורה', again.status === 409 && s.props(A.id).length === 2, [again.status, again.data])
  for (const [name, url] of [
    ['".." בנתיב', 'https://www.yad2.co.il/s/../item/abcd1234'],
    ['"//" בנתיב', 'https://www.yad2.co.il/s//Ab3xYz9'],
    ['תו מקודד', 'https://www.yad2.co.il/s/Ab3%2e%2e'],
    ['תו לא בטוח', 'https://www.yad2.co.il/s/Ab3<x>'],
    ['בלי מזהה', 'https://www.yad2.co.il/s/'],
    ['דומיין מתחזה', 'https://yad2.co.il.evil.com/s/Ab3xYz9'],
    ['דומיין אחר', 'https://www.example.com/s/Ab3xYz9'],
    ['משתמש בכתובת', 'https://user@www.yad2.co.il/s/Ab3xYz9'],
    ['פורט', 'https://www.yad2.co.il:8443/s/Ab3xYz9'],
    ['ארוך מדי', `https://www.yad2.co.il/s/${'a'.repeat(600)}`],
    ['מזהה ארוך מדי', `https://www.yad2.co.il/s/${'a'.repeat(90)}`],
  ]) {
    const c = await s.call('/api/crm/yad2/check', { method: 'POST', token, body: { url } })
    const w = await s.call(`/api/crm/properties/${rows[1].id}`, { method: 'PATCH', token, body: { source_url: url } })
    check(`שרת, קישור קצר פגום (${name}): נדחה ב-400, בבדיקה ובשמירה`, c.status === 400 && w.status === 400, [c.status, w.status])
  }
  check('שרת: אחרי כל הניסיונות הפגומים המקור של הנכס לא השתנה', s.props(A.id)[1].source_url === SHORT && s.props(A.id).length === 2, s.props(A.id)[1].source_url)

  // --- 3. the full link alone, of the ad that is already saved
  await page.go(CRM)
  await page.openImport()
  await page.paste(DIRTY)
  check('קישור מלא בלבד: כרטיס ביניים', await page.until('link'), await page.step())
  await wait(500)
  check('קישור שכבר קיים ב-CRM: אזהרת כפילות בכרטיס הביניים, עם "פתח את הנכס הקיים"', /כבר נמצא אצלך ב-CRM/.test(await page.txt('[data-link-card] [data-dup]')) && (await page.$('[data-link-card] [data-act="dup-open"]')) !== null && (await page.txt('[data-link-url]')) === `yad2.co.il/realestate/item/${TOKEN}`, await page.txt('[data-link-card]'))
  await page.clip(AD_PART)
  await page.tap('[data-act="add-details"]')
  check('"הדבקת פרטי המודעה" מהלוח: עוברים לתצוגה המקדימה', await page.until('preview'), await page.step())
  f = await page.form()
  check('הפרטים שהודבקו נקראו, והקישור שכבר נקלט נשמר איתם (כולל אזהרת הכפילות)', f.city === 'חיפה' && f.rooms === '3' && f.price === '5,200' && /נשמר כמקור פרטי/.test(await page.txt('[data-private-note]')) && (await page.$('[data-dup]')) !== null, [f, await page.txt('[data-private-note]')])
  const part = await page.evaluate(() => ({ found: document.querySelectorAll('[data-found] li').length, missing: [...document.querySelectorAll('[data-missing] [data-miss]')].map((e) => e.dataset.miss) }))
  check('מודעה חלקית: צ\'יפים ירוקים למה שזוהה וצ\'יפים של "חסר" לשאר', part.found >= 3 && part.missing.includes('sqm') && part.missing.includes('street'), part)

  // --- 4. "הדבקה מחדש"
  await page.tap('[data-act="repaste"]')
  check('"הדבקה מחדש": חוזרים לשדה החכם, החלונית נשארת פתוחה', await page.until('paste'), await page.step())
  const clean = await page.evaluate(() => ({ value: document.querySelector('[data-smart]')?.value, kept: document.querySelector('[data-link-kept]') !== null, note: document.querySelector('[data-y2-note]') !== null, focus: document.activeElement === document.querySelector('[data-smart]'), open: document.querySelector('[data-yad2-import]') !== null }))
  check('"הדבקה מחדש": השדה ריק, בלי קישור ישן ובלי הודעה, והמקלדת בתוכו', clean.value === '' && clean.kept === false && clean.note === false && clean.focus === true && clean.open === true, clean)

  // --- 5. a link, then the details by hand when the clipboard is refused
  await page.paste(`מצאתי מודעה ביד2 שיכולה לעניין אותך ${SHORT}`)
  check('משפט שיתוף עם קישור ובלי פרטי נכס: כרטיס ביניים', await page.until('link'), await page.step())
  await wait(400)
  check('קישור קצר שכבר נשמר: השרת מזהה את הכפילות, והיא מוצגת בכרטיס הביניים', /כבר נמצא אצלך ב-CRM/.test(await page.txt('[data-link-card] [data-dup]')), await page.txt('[data-link-card]'))
  await page.clip(null)
  await page.tap('[data-act="add-details"]')
  check('"הדבקת פרטי המודעה" כשהלוח חסום: חוזרים לשדה, בלי שגיאה', await page.until('paste') && (await page.red()).length === 0 && page.errors.length === 0, [await page.step(), page.errors])
  const kept = await page.evaluate(() => ({ kept: document.querySelector('[data-link-kept]')?.innerText, note: document.querySelector('[data-y2-note]')?.innerText, focus: document.activeElement === document.querySelector('[data-smart]') }))
  check('הקישור שנקלט נשאר מוצג מעל השדה, עם הודעה והמקלדת בשדה', /הקישור נקלט/.test(kept.kept) && /yad2\.co\.il\/s\/Ab3xYz9/.test(kept.kept) && /הקישור כבר נקלט/.test(kept.note) && kept.focus, kept)
  check('390: קישור שנקלט מעל השדה, בלי גלילה אופקית', (await page.sideways()) <= 0)
  await page.paste(AD_PART)
  check('הדבקת הפרטים בשדה: עוברים לתצוגה המקדימה עם הקישור שנקלט', await page.until('preview') && /נשמר כמקור פרטי/.test(await page.txt('[data-private-note]')), [await page.step(), await page.txt('[data-private-note]')])

  // --- 6. typing
  await page.tap('[data-act="repaste"]')
  await page.until('paste')
  await page.type2('[data-smart]', AD)
  await wait(150)
  const early = await page.step()
  check('הקלדה של מודעה שלמה: עוברים לבד אחרי הפסקה קצרה (לא באמצע ההקלדה)', early === 'paste' && (await page.until('preview', 1500)), [early, await page.step()])
  await page.tap('[data-act="repaste"]')
  await page.until('paste')
  await page.type2('[data-smart]', 'דירה בחיפה')
  await wait(700)
  const mid2 = await page.step()
  check('הקלדה של שורה אחת: מחכים קצת יותר, ואז עוברים', mid2 === 'paste' && (await page.until('preview', 2000)), [mid2, await page.step()])

  // --- 7. nothing to read, and a refused clipboard
  await page.tap('[data-act="repaste"]')
  await page.until('paste')
  await page.paste('שלום וברכה לכולם')
  await wait(500)
  check('הדבקה בלי פרטי נכס ובלי קישור: הודעה עדינה, השדה נשאר פתוח עם הטקסט', (await page.step()) === 'paste' && /לא זיהינו כאן פרטי נכס/.test(await page.txt('[data-y2-note]')) && (await page.$eval('[data-smart]', (e) => e.value)) === 'שלום וברכה לכולם' && (await page.red()).length === 0, [await page.step(), await page.txt('[data-y2-note]')])
  await page.paste('https://www.yad2.co.il/realestate/forsale')
  await wait(500)
  check('קישור לרשימת מודעות: הודעה עדינה, בלי שגיאה אדומה', (await page.step()) === 'paste' && /לא של מודעה אחת/.test(await page.txt('[data-y2-note]')) && (await page.red()).length === 0, await page.txt('[data-y2-note]'))
  await page.paste('https://yad2.co.il.evil.com/s/Ab3xYz9')
  await wait(500)
  check('דומיין מתחזה לא נקלט כקישור של יד 2', (await page.step()) === 'paste' && (await page.$('[data-link-kept]')) === null, await page.step())
  await page.type2('[data-smart]', '')
  await page.clip(null)
  await page.tap('[data-act="paste"]')
  await wait(400)
  const blocked = await page.evaluate(() => ({ note: document.querySelector('[data-y2-note]')?.innerText, focus: document.activeElement === document.querySelector('[data-smart]'), role: document.querySelector('[data-y2-note]')?.getAttribute('role') }))
  check('"הדבק מהלוח" כשהדפדפן חוסם: "הדביקו ישירות בתיבה למטה", המקלדת בתיבה, בלי שגיאה', /הדביקו ישירות בתיבה למטה/.test(blocked.note) && blocked.focus && blocked.role === 'status' && (await page.red()).length === 0 && page.errors.length === 0, [blocked, page.errors])
  await page.clip('   ')
  await page.tap('[data-act="paste"]')
  await wait(400)
  check('"הדבק מהלוח" כשהלוח ריק: הודעה עדינה', /הלוח ריק/.test(await page.txt('[data-y2-note]')) && (await page.step()) === 'paste')

  check('כל הזרימה: 0 בקשות ל-yad2.co.il, בלי שגיאות בדף ובלי חלון קופץ', page.outside.length === 0 && page.errors.length === 0, [page.outside, page.errors])
  check('בשרת נשארו בדיוק שני הנכסים שנשמרו', s.props(A.id).length === 2, s.props(A.id).length)

  // --- the preview on a computer
  const desk = await device(s, { token, vp: DESK })
  await desk.go(CRM)
  await desk.openImport()
  await desk.paste(`${AD_PART}\n${SHORT}`)
  check('1440: הדבקה בשדה מעבירה לתצוגה המקדימה, בלי גלילה אופקית', (await desk.until('preview')) && (await desk.sideways()) <= 0 && desk.outside.length === 0 && desk.errors.length === 0, [await desk.step(), desk.errors])
  await desk.browserContext().close()
  await page.browserContext().close()
}

// ================================================================ the presentation: this browser only
parts.demo = async () => {
  const s = makeServer()
  const page = await device(s, { who: 'demo' })
  await page.go(CRM)
  await page.openImport()
  await page.paste(`${AD}\n${SHORT}`)
  check('הדגמה: הדבקה מעבירה לתצוגה המקדימה, והקישור הקצר נשמר כמקור פרטי', (await page.until('preview')) && /נשמר כמקור פרטי/.test(await page.txt('[data-private-note]')), [await page.step(), await page.txt('[data-private-note]')])
  await page.tap('[data-act="save"]')
  check('הדגמה: נשמר בדפדפן בלבד, בלי אף קריאה ל-/api/crm', (await page.until('done')) && page.calls.every((c) => !c.path.startsWith('/api/crm')) && (await page.evaluate((u) => JSON.stringify(localStorage).includes(u) && !JSON.stringify(localStorage).includes('8887766'), SHORT)), page.calls)
  await page.tap('[data-act="done-open"]'), await wait(700), await page.openImport()
  await page.until('paste')
  await page.paste('https://m.yad2.co.il/s/Ab3xYz9?utm_source=share')
  check('הדגמה: אותו קישור קצר שוב: כרטיס ביניים עם אזהרת כפילות', (await page.until('link')) && /כבר נמצא אצלך ב-CRM/.test(await page.txt('[data-link-card] [data-dup]')), [await page.step(), await page.txt('[data-link-card]')])
  check('הדגמה: 0 בקשות ליד 2, בלי שגיאות בדף', page.outside.length === 0 && page.errors.length === 0, [page.outside, page.errors])
  await page.browserContext().close()
}

// ================================================================ the pictures
parts.shots = async () => {
  const s = makeServer()
  s.member(A)
  const token = await s.signIn(A.email)
  for (const [name, vp] of [['preview-390-day', PHONE], ['preview-1440-day', DESK]]) {
    const page = await device(s, { token, vp })
    await page.go(CRM)
    await page.openImport()
    await page.clip(`${AD}\n${DIRTY}`)
    await page.tap('[data-act="paste"]')
    await page.until('preview')
    await wait(600)
    await shot(page, name)
    await page.browserContext().close()
  }
  console.log(`      screenshots in ${out}`)
}

browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
try {
  for (const p of ['open', 'flow', 'demo', 'shots']) if (want.includes(p)) await parts[p]()
} catch (e) {
  failed++
  console.log('FAIL  the check itself stopped: ' + String(e?.stack ?? e).slice(0, 700))
}
await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
