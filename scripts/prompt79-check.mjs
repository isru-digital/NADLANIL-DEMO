// פרומפט 79: תפריט בלי ארבעת הפריטים (המסכים עצמם נשארים), כותרות בפונט של שאר הטקסט, "שת"פ מלא" בזהב בסרגל העמלות,
// "וואטסאפ" ו"אהבתי" בקיצון שמאל בפוסט של נכס (וואטסאפ רק בנכס שלי), תיאור הנכס בהודעה, תגיות השיתוף,
// "הזמנת קולגה לקהילה", ובלוק ההצטרפות ב-/p/:id וב-/n/p. טלפון 390 ומחשב 1440, יום ולילה, בלי גלילה הצידה.
// הרצה: node scripts/prompt79-check.mjs [תיקיית צילומים]    PART=app-phone,app-desk,pages,dist מריץ חלק אחד
import puppeteer from 'puppeteer-core'
import { execFileSync, execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-79'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const wait = (ms) => settle(() => browser, ms)
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 900) + ']'}`)
}
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }
const STATE = 'brokers-demo-state-v5'
const OFF = ['המשרד שלי', 'בונה דף נחיתה', 'פולדר דיגיטלי', 'הסוכן שלנו']
const EARLY = 'https://nadlanup.co.il/kehila/early'
const JOIN = 'הצטרף לקהילת המתווכים הצומחת בישראל ותתחיל להתאים נכסים לקונים כדי לייצר יותר עסקאות בצורה חכמה יותר. הפלטפורמה חינמית למתווכים.'

// the broker's own card with a description, its post, a post of mine with no card, and another broker's post
const DESC = 'דירה מוארת עם נוף פתוח.\nברחוב הרצל 17, בניין 17 דירה 9. קרובה לים.'
const CARD = { id: 'p79', kind: 'property', title: 'דירת 4 חדרים בתל אביב', area: 'תל אביב', rooms: '4', price: 3450000, deal: 'sale', category: 'home', ptype: 'דירה', sqm: 112, floor: '3', city: 'תל אביב', street: 'הרצל', houseNo: '17', aptNo: '9', neighborhood: 'נוה צדק', extras: ['מעלית'], parking: 2, condition: 'משופצת', client: 'יוסי המוכר', note: 'הערה פנימית סודית', desc: DESC, image: 'img/hero-flat.webp', status: 'new', updated: 'עכשיו', hold: true }
const NODESC = { ...CARD, id: 'p79n', title: 'דירת 3 חדרים בחולון', city: 'חולון', area: 'חולון', rooms: '3', desc: undefined, image: undefined }
const NAMED = { ...NODESC, id: 'p79o', title: 'דירת 2 חדרים בחולון', rooms: '2', desc: 'הדירה של יוסי המוכר, חבל לפספס.' }
const post = (id, authorId, more) => ({ id, topicId: 'coop', authorId, city: 'תל אביב', time: 'עכשיו', at: Date.now(), title: 'דירת 4 חדרים בתל אביב', body: 'נכס חדש אצלי.', likes: 3, comments: [], image: 'img/hero-flat.webp', show: 'feed', property: { area: 'תל אביב - נוה צדק', rooms: '4', price: 3450000, deal: 'sale', kind: 'דירה', group: 'home', sqm: 112, coopPct: 0, street: 'הרצל' }, ...more })
const POSTS = [
  post('mine79', 'b1', { sourceId: 'p79', desc: DESC }),
  post('free79', 'b1', { title: 'דירת גג בחולון', city: 'חולון', desc: 'גג גדול ושקט.', property: { area: 'חולון', rooms: '3', price: 2900000, showPrice: false, deal: 'sale', kind: 'דירה', group: 'home', coopPct: 0.5 } }),
  post('other79', 'b3', {}),
]

async function device({ vp, mode = 'day', member = 'community' }) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  page.errors = []
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text()) && page.errors.push(m.text().slice(0, 250)))
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  await page.setRequestInterception(true)
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: CORS }).catch(() => {})
    const property = { id: 'abcd2345', title: CARD.title, deal_type: 'sale', category: 'home', property_type: 'דירה', city_name: 'תל אביב', neighborhood_name: 'נוה צדק', street_name: 'הרצל', floor: '3', total_floors: 6, rooms: 4, sqm: 112, price: 3450000, parking: 2, condition: 'משופצת', description: 'דירה מוארת עם נוף פתוח.', urban_renewal: false, features: ['מעלית'], photos: [] }
    const yes = url.pathname === '/api/public/property/abcd2345'
    return req.respond({ status: yes ? 200 : 404, headers: CORS, contentType: 'application/json', body: JSON.stringify(yes ? { property, broker: { name: 'נועם לדוגמה', phone: '050-555-0177', office_name: '' } } : { error: 'לא נמצא.' }) }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    localStorage.setItem('nadlanup-demo-v1', '1')
    localStorage.setItem('nadlanup-member-v1', o.member)
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
    window.__opened = []
    window.open = (u) => (window.__opened.push(String(u)), null)
  }, { mode, member })
  page.go = async (path, ms = 900) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 40, { timeout: 40000 })
    await wait(ms)
  }
  page.tap = async (sel, ms = 400) => {
    await page.waitForSelector(sel, { timeout: 9000 })
    await page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center', behavior: 'instant' }); el.click() })
    await wait(ms)
  }
  page.has = (sel) => page.$(sel).then((x) => !!x)
  page.wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  page.close_ = async () => { await page.keyboard.press('Escape'); await wait(450) }
  return page
}
/** the least contrast of an element's words over what is painted under it; a gradient counts as its worst stop */
const contrast = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return 0
    const rgb = (c) => (c.match(/color\(srgb ([^)]+)\)/) ? c.match(/[\d.]+/g).map((v, i) => (i < 3 ? v * 255 : +v)) : (c.match(/[\d.]+/g) ?? []).map(Number))
    const lum = (c) => c.slice(0, 3).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0)
    const chain = []
    for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n))
    let bgs = [[255, 255, 255]]
    const over = (c, b) => { const a = c[3] ?? 1; return [0, 1, 2].map((i) => c[i] * a + b[i] * (1 - a)) }
    for (const st of chain) {
      const c = rgb(st.backgroundColor)
      if (c.length && (c[3] ?? 1) > 0) bgs = bgs.map((b) => over(c, b))
      const stops = (st.backgroundImage.match(/rgba?\([^)]+\)/g) ?? []).map(rgb)
      if (stops.length) bgs = stops.flatMap((x) => bgs.map((b) => over(x, b)))
    }
    const fg = lum(rgb(getComputedStyle(el).color))
    return Math.min(...bgs.map((b) => { const [x, y] = [fg, lum(b)].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2) }))
  }, sel)
const isGold = (c) => { const [r, g, b] = (c.match(/[\d.]+/g) ?? []).map(Number); return r > 180 && g > 130 && b < 150 && r > g && g > b + 40 }

async function app(t, vp, mode) {
  const phone = vp === PHONE
  const page = await device({ vp, mode })
  await page.go('/app/community')
  await page.evaluate((k, cards, posts) => {
    const s = JSON.parse(localStorage.getItem(k))
    s.crm = [...cards, ...s.crm]
    s.items = [...posts, ...s.items]
    localStorage.setItem(k, JSON.stringify(s))
  }, STATE, [CARD, NODESC, NAMED], POSTS)
  await page.go('/app/community', 1200)

  // ------------------------------------------------------------ the menu
  const menu = await page.evaluate(() => [...document.querySelectorAll('.side-nav a, .bottom-nav a')].map((a) => a.textContent.trim()))
  check(`${t}: בתפריט אין אף אחד מארבעת הפריטים, והשאר במקומם`, !menu.some((x) => [...OFF, 'המשרד', 'הסוכן', 'פולדר', 'דף נחיתה'].includes(x)) && ['קהילה', 'CRM'].every((x) => menu.includes(x)), menu)
  let place = 'side'
  if (phone) {
    const bar = await page.$$eval('.bottom-nav > *', (l) => l.map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: r.height, in: r.left >= 0 && r.right <= innerWidth } }))
    check(`${t}: הסרגל התחתון מלא, בלי חור במקום הפריט שיצא`, bar.length === 5 && bar.every((b) => b.in && b.h >= 44 && Math.abs(b.w - bar[0].w) <= 1) && bar[0].w * 5 > 360, bar)
    await page.tap('.bottom-nav button', 500)
    const more = await page.$eval('.more-sheet', (e) => e.innerText)
    check(`${t}: גם ב"עוד" אין את ארבעת הפריטים`, !OFF.some((x) => more.includes(x)), more)
    place = 'more'
    const app = await page.evaluate(() => { const r = document.querySelector('.ga-row.is-more'); const m = (e) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2 }; return r ? [...r.children].map(m) : [] })
    check(`${t}: "הורדת האפליקציה" ב"עוד" בשורה אחת`, app.length === 0 || Math.max(...app) - Math.min(...app) < 4, app)
  }
  const inv = await page.$eval(`.inv.is-${place}`, (a) => ({ text: a.innerText.replace(/\s+/g, ' ').trim(), href: a.href, blank: a.target, h: a.getBoundingClientRect().height })).catch(() => null)
  const msg = decodeURIComponent(inv?.href.split('text=')[1] ?? '')
  check(`${t}: "הזמנת קולגה לקהילה" בתפריט, פותח api.whatsapp.com/send עם הקישור להרשמה המוקדמת`, !!inv && inv.text.startsWith('הזמנת קולגה לקהילה') && inv.href.startsWith('https://api.whatsapp.com/send?text=') && msg.endsWith(EARLY) && inv.blank === '_blank' && inv.h >= 44 && !/[–—]/.test(msg), inv)
  await page.screenshot({ path: `${out}/menu-${phone ? 'phone' : 'desk'}-${mode}.png` })
  if (phone) await page.close_()

  // ------------------------------------------------------------ the headings' font
  const fonts = async (where) => {
    const f = await page.evaluate(() => {
      const first = (e) => getComputedStyle(e).fontFamily.split(',')[0].replace(/["']/g, '').trim()
      return { body: first(document.body), heads: [...new Set([...document.querySelectorAll('h1, h2, h3, h4, strong')].map(first))] }
    })
    check(`${t}: ${where}: הכותרות בפונט של שאר הטקסט`, f.body === 'Assistant' && f.heads.length > 0 && f.heads.every((x) => x === f.body), f)
  }
  await fonts('הפיד')

  // ------------------------------------------------------------ the row under a post
  const row = (id) =>
    page.evaluate((id) => {
      const r = document.querySelector(`#ci-${id} .fb-actions`)
      if (!r) return null
      const R = r.getBoundingClientRect()
      const list = [...r.children].map((e) => ({ t: e.innerText.trim(), l: e.getBoundingClientRect().left, r: e.getBoundingClientRect().right, h: (e.matches('button') ? e : e.querySelector('button.like')).getBoundingClientRect().height })).sort((a, b) => b.r - a.r)
      return { names: list.map((x) => x.t), left: Math.abs(list.at(-1).l - R.left) < 2, h: Math.min(...list.map((x) => x.h)), in: R.left >= 0 && R.right <= innerWidth }
    }, id)
  const mine = await row('mine79')
  const other = await row('other79')
  check(`${t}: בנכס שלי: וואטסאפ, תגובה, ו"אהבתי" בקיצון שמאל, בגובה 44 לפחות`, mine?.names.join('|') === 'וואטסאפ|תגובה|אהבתי' && mine.left && mine.h >= 44 && mine.in, mine)
  check(`${t}: בנכס של מתווך אחר אין וואטסאפ, ו"אהבתי" בקיצון שמאל`, other?.names.join('|') === 'תגובה|אהבתי' && other.left, other)
  const foreign = await page.evaluate(() => [...document.querySelectorAll('.ci')].filter((c) => c.querySelector('[data-act="share-whatsapp"]')).map((c) => ({ id: c.id, mine: !!c.querySelector('.ci-mine'), prop: !!c.querySelector('.fb-prop') })))
  check(`${t}: בכל הפיד הכפתור מופיע רק בנכסים שלי`, foreign.length >= 2 && foreign.every((x) => x.mine && x.prop), foreign)
  check(`${t}: "וואטסאפ" קריא (4.5 ומעלה)`, (await contrast(page, '#ci-mine79 .is-wa')) >= 4.5, await contrast(page, '#ci-mine79 .is-wa'))
  await page.$eval('#ci-mine79 .fb-actions', (e) => e.scrollIntoView({ block: 'end', behavior: 'instant' }))
  await page.evaluate(() => scrollBy(0, 90))
  await wait(400)
  await page.screenshot({ path: `${out}/post-${phone ? 'phone' : 'desk'}-${mode}.png` })
  await page.$eval('#ci-mine79 .fb-like-wrap', (e) => e.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })))
  await wait(900)
  const pick = await page.evaluate(() => { const r = document.querySelector('.fb-picker')?.getBoundingClientRect(); return r && { l: r.left, r: r.right, w: innerWidth } })
  check(`${t}: בחירת הרגש של "אהבתי" נפתחת בתוך המסך`, !!pick && pick.l >= 0 && pick.r <= pick.w, pick)
  await page.$eval('#ci-mine79 .fb-like-wrap', (e) => e.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })))
  await wait(400)

  // ------------------------------------------------------------ the window and the message
  const text = () => page.$eval('[data-sheet="send-buyer"] .sh-text', (e) => e.dataset.waText)
  await page.tap('#ci-mine79 [data-act="share-whatsapp"]', 800)
  const m1 = await text()
  const title = await page.$eval('.modal:has([data-sheet="send-buyer"])', (e) => e.innerText.split('\n')[0])
  check(`${t}: החלון נקרא "שיתוף בוואטסאפ", וההודעה עם תיאור הנכס אחרי הפרטים`, title === 'שיתוף בוואטסאפ' && /3,450,000 ₪\*\n\nדירה מוארת עם נוף פתוח\.\nברחוב הרצל/.test(m1) && m1.includes('קרובה לים.'), [title, m1])
  check(`${t}: פרטיות: בלי מוכר, הערות, מספר בניין או דירה, גם כשנכתבו בתיאור`, !/יוסי|סודית|17|דירה 9|undefined|null|,\./.test(m1), m1)
  await page.$eval('[data-sheet="send-buyer"] [data-bubble]', (e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await wait(300)
  await page.screenshot({ path: `${out}/share-${phone ? 'phone' : 'desk'}-${mode}.png` })
  check(`${t}: בחלון אין גלילה הצידה`, (await page.wide()) <= 0)
  await page.tap('[data-send-mode="group"]')
  const m2 = await text()
  await page.tap('[data-act="open-whatsapp"]', 700)
  const opened = await page.evaluate(() => window.__opened)
  check(`${t}: גם לקבוצה יש תיאור, ווואטסאפ נפתח עם אותה הודעה`, m2.includes('דירה מוארת עם נוף פתוח.') && opened.length === 1 && opened[0].startsWith('https://api.whatsapp.com/send?text=') && decodeURIComponent(opened[0].split('text=')[1]) === m2, opened)
  await page.tap('#ci-free79 [data-act="share-whatsapp"]', 800)
  const m3 = await text()
  check(`${t}: פוסט שלי בלי כרטיס ב-CRM: ההודעה מהפוסט, עם התיאור, ובלי מחיר שהוסתר`, m3.includes('גג גדול ושקט.') && m3.includes('חולון') && !m3.includes('₪') && !m3.includes('2,900,000'), m3)
  await page.close_()

  // ------------------------------------------------------------ the CRM
  await page.go('/app/crm?v=properties')
  const btns = await page.$$eval('[data-act="send-to-buyer"]', (l) => [...new Set(l.map((b) => b.innerText.trim()))])
  check(`${t}: בכרטיסי הנכסים ב-CRM כתוב "שיתוף בוואטסאפ"`, btns.join('|') === 'שיתוף בוואטסאפ', btns)
  await page.tap('[data-card="p79n"] [data-act="send-to-buyer"]', 800)
  const m4 = await text()
  check(`${t}: נכס בלי תיאור: ההודעה נגמרת במחיר, בלי שורה ריקה`, m4.endsWith('₪*') && !m4.includes('\n\n\n'), m4)
  await page.close_()
  await page.tap('[data-card="p79o"] [data-act="send-to-buyer"]', 800)
  const m5 = await text()
  check(`${t}: תיאור שיש בו את שם בעל הנכס לא נשלח`, !m5.includes('יוסי') && m5.endsWith('₪*'), m5)
  await page.close_()
  check(`${t}: ב-CRM אין גלילה הצידה`, (await page.wide()) <= 0)

  // ------------------------------------------------------------ the fee: full co-operation in gold
  await page.tap('[data-act="new-card"]', 700)
  await page.tap('.ga [data-cat="home"]', 450)
  await page.tap('.ga .pf-kind[data-kind="דירה"]')
  const look = () => page.$eval('.ga [data-act="coop-full"]', (b) => { const s = getComputedStyle(b); return { on: b.getAttribute('aria-pressed'), bg: s.backgroundImage, border: s.borderTopColor, h: b.getBoundingClientRect().height } })
  const before = { ...(await look()), c: await contrast(page, '.ga [data-act="coop-full"]') }
  await page.tap('.ga [data-act="coop-full"]')
  const after = { ...(await look()), c: await contrast(page, '.ga [data-act="coop-full"]'), big: await contrast(page, '.ga [data-coop-show]'), thumb: await page.$eval('.ga [data-slider="coop"] .ss-thumb', (e) => getComputedStyle(e).borderTopColor) }
  check(`${t}: סרגל העמלות: "שת"פ מלא" בזהב עוד לפני הבחירה, וקריא`, before.on === 'false' && isGold(before.border) && before.c >= 4.5, before)
  check(`${t}: סרגל העמלות: אחרי הבחירה רקע זהב מלא, סימון וי, והסרגל בזהב`, after.on === 'true' && (after.bg.match(/rgb\([^)]+\)/g) ?? []).every(isGold) && after.bg.includes('gradient') && isGold(after.thumb) && after.c >= 4.5 && after.big >= 4.5 && (await page.has('.ga [data-act="coop-full"] [data-mark="on"]')), after)
  await page.$eval('.ga [data-f="coop"]', (e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await wait(300)
  await page.screenshot({ path: `${out}/fee-${phone ? 'phone' : 'desk'}-${mode}.png` })
  await page.close_()

  // ------------------------------------------------------------ matches of other brokers; the screens are still there
  await page.go('/app/crm')
  if (await page.has('.ct-match')) {
    await page.evaluate(() => [...document.querySelectorAll('.ct-match')].find((b) => /קונ|שוכר|נכס|התאמ/.test(b.closest('tr, li, article')?.innerText ?? ''))?.click())
    await wait(700)
    const mt = await page.evaluate(() => ({ list: document.querySelectorAll('.ct-matches .ct-m').length, wa: document.querySelectorAll('.ct-matches [data-act="send-to-buyer"]').length }))
    check(`${t}: בהתאמות (נכסים של מתווכים אחרים) אין שיתוף בוואטסאפ`, mt.list > 0 && mt.wa === 0, mt)
    await page.close_()
  } else check(`${t}: נמצא כפתור התאמות`, false)
  for (const p of ['/app/office', '/app/builder', '/app/folder', '/app/agent']) {
    await page.go(p, 400)
    check(`${t}: ${p} עדיין נפתח בכתובת שלו`, (await page.evaluate(() => location.pathname)).endsWith(p) && (await page.has('main h1')))
  }
  check(`${t}: אין שגיאות בדף`, page.errors.length === 0, page.errors)
}

const parts = {
  'app-phone': () => app('טלפון 390, יום', PHONE, 'day'),
  'app-desk': () => app('מחשב 1440, לילה', DESK, 'night'),
  async pages() {
    for (const [t, vp, mode] of [['טלפון 390, יום', PHONE, 'day'], ['מחשב 1440, יום', DESK, 'day'], ['טלפון 390, לילה', PHONE, 'night']]) {
      const page = await device({ vp, mode })
      for (const [name, path] of [['/p/:id', '/p/abcd2345'], ['/n/p', '/n/p?t=' + encodeURIComponent('דירת 4 חדרים') + '&c=' + encodeURIComponent('תל אביב') + '&p=3450000&r=4&n=' + encodeURIComponent('נועם לדוגמה')]]) {
        await page.go(path)
        await page.waitForSelector('[data-join-block]', { timeout: 9000 })
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
        await wait(400)
        const b = await page.evaluate(() => {
          const box = document.querySelector('[data-join-block]')
          const go = box.querySelector('a').getBoundingClientRect()
          const bar = document.querySelector('.pubp-act')
          const fixed = bar && getComputedStyle(bar).position === 'fixed' ? bar.getBoundingClientRect().top : innerHeight
          const above = [...document.querySelectorAll('.pubp-facts, .pubp-broker, .buy-card, .own-broker')].every((e) => e.getBoundingClientRect().bottom <= box.getBoundingClientRect().top)
          return { text: box.querySelector('p').innerText, href: box.querySelector('a').getAttribute('href'), h: go.height, free: go.bottom <= fixed && box.getBoundingClientRect().bottom <= fixed, above, font: getComputedStyle(document.querySelector('h1')).fontFamily.split(',')[0] }
        })
        check(`${t}: ${name}: בלוק ההצטרפות בתחתית, בטקסט המדויק, ומוביל ל-/kehila/early`, b.text === JOIN && b.href.endsWith('/kehila/early') && b.h >= 44 && b.above, b)
        check(`${t}: ${name}: הכפתור לא מוסתר, קריא, ואין גלילה הצידה`, b.free && (await contrast(page, '.jnb-go')) >= 4.5 && (await contrast(page, '.jnb p')) >= 4.5 && (await page.wide()) <= 0 && /Assistant/.test(b.font), b)
        await page.screenshot({ path: `${out}/${name === '/n/p' ? 'np' : 'p'}-${vp === PHONE ? 'phone' : 'desk'}-${mode}.png`, fullPage: vp === DESK })
      }
      if (vp === DESK) {
        await page.go('/p/abcd2345')
        await page.tap('[data-act="join-early"]', 900)
        check(`${t}: לחיצה פותחת את דף ההרשמה המוקדמת`, (await page.evaluate(() => location.pathname)).endsWith('/kehila/early') && (await page.has('[data-form="early"]')))
      }
      check(`${t}: דפי הנכס: אין שגיאות`, page.errors.length === 0, page.errors)
    }
    // an office member's menu is without them too
    const office = await device({ vp: DESK, member: 'office' })
    await office.go('/app/community')
    const side = await office.$eval('.side-nav', (e) => e.innerText)
    check('חבר משרד: גם בתפריט שלו אין את ארבעת הפריטים', !OFF.some((x) => side.includes(x)) && side.includes('CRM'), side)
  },
  async dist() {
    if (process.env.SKIP_BUILD !== '1') execSync('npm run build:site', { stdio: 'ignore', env: { ...process.env, VITE_BASE: '/' } })
    for (const [f, title] of [['dist/index.html', 'קהילת מתווכים לעסקאות'], ['dist/kehila/index.html', 'מתווכים לעסקאות - הקהילה החינמית למתווכים בישראל'], ['dist/kehila/early/index.html', 'הקהילה נפתחת בקרוב - הרשמה מוקדמת למתווכים']]) {
      const html = existsSync(f) ? readFileSync(f, 'utf8') : ''
      const tags = html.match(/<meta (?:property="og:|name="twitter:)[^>]+>/g) ?? []
      const get = (k) => tags.find((x) => x.includes(`"${k}"`))?.match(/content="([^"]*)"/)?.[1]
      check(`בנייה: ${f}: og:title נכון, ובשום תגית שיתוף אין "הדבר הבא בעולם המתווכים"`, get('og:title') === title && !tags.join().includes('הדבר הבא'), tags)
      check(`בנייה: ${f}: תמונת השיתוף היא של הקהילה (בתמונה הישנה מצויר הנוסח הישן)`, get('og:image') === 'https://nadlanup.co.il/og-kehila.jpg' && get('twitter:image') === get('og:image') && existsSync('dist/og-kehila.jpg'), tags)
    }
    let old = ''
    try {
      old = execFileSync('git', ['grep', '-n', 'שלח ללקוח בוואטסאפ', '--', 'src'], { encoding: 'utf8' }).trim()
    } catch {
      /* git grep finds nothing: that is what is wanted */
    }
    check('הקוד: "שלח ללקוח בוואטסאפ" לא נשאר באף מסך', old === '', old)
  },
}
const run = (process.env.PART?.split(',') ?? Object.keys(parts)).map((k) => async () => {
  try {
    await parts[k]()
  } catch (e) {
    check(`החלק "${k}" רץ עד הסוף`, false, String(e).slice(0, 400))
  }
})
// two parts at a time
await Promise.all([0, 1].map(async () => { while (run.length) await run.shift()() }))
await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
