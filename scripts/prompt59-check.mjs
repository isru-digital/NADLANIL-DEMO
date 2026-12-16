// פרומפט 59: הערות שנשמרות מיד, וסוג לקוח "משכיר".
// הבדיקה כותבת הערה בכרטיס לקוח ולא לוחצת על שום כפתור שמירה: היא נשמרת כשנייה אחרי ההקלדה, ביציאה מהשדה, בסגירת הכרטיס
// מיד אחרי ההקלדה, וברענון הדף, ונשארת אחרי פתיחה מחדש. "נשמר" מופיע רק כשהדפדפן באמת שמר.
// היא גם בוחרת ומסננת "משכיר" בכל מקום שיש בו סוג לקוח: לקוח חדש, עריכה, המסננים, התגית וההפניות.
// הרצה: node scripts/prompt59-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-59'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const wait = (ms) => settle(() => browser, ms)
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail).slice(0, 700) + ']'}`)
}
const STATE = 'brokers-demo-state-v5'
const CLIENTS = 'nadlanup-clients-v1'
for (const [t, vp] of [['phone', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ['desktop', { width: 1440, height: 900 }]]) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('nadlanup-demo-v1', '1')
    localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: 'day', until: 4e12 }))
  })
  const go = async (path) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 40, { timeout: 30000 })
    await wait(1300)
  }
  const tap = async (sel, ms = 600) => {
    await page.waitForSelector(sel, { timeout: 8000 })
    await page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
    await wait(ms)
  }
  const mod = (path, fn, ...args) =>
    page.evaluate(
      async (p, f, a) => {
        const root = [...document.querySelectorAll('script[type="module"]')].map((s) => s.src).find((s) => /main-green/.test(s)).split('/src/')[0]
        const m = await Promise.all(p.map((x) => import(`${root}/src/${x}`)))
        return new Function('m', 'a', `return (${f})(m, a)`)(m, a)
      },
      path,
      fn.toString(),
      args,
    )
  const NOTE = '.ct-det .ct-note-area'
  const state = () => page.evaluate(() => document.querySelector('[data-note-state]')?.textContent.trim() ?? null)
  const stored = (id) => page.evaluate((k, i) => JSON.parse(localStorage.getItem(k) ?? '[]').find((c) => c.id === i)?.note ?? null, CLIENTS, id)
  const openNotes = async (id) => {
    await tap(`.ct-table tr[data-id="${id}"]`, 800)
    await tap('.ct-det [data-tab="notes"]', 300)
    return page.$eval(NOTE, (e) => e.value)
  }
  const write = async (text) => {
    await page.$eval(NOTE, (e) => { e.focus(); e.select() })
    await page.keyboard.type(text)
  }
  const closed = () => page.waitForFunction(() => !document.querySelector('.ct-det'), { timeout: 8000 })

  // ------------------------------------------------------------ 1. the note
  await go('/app/crm?v=clients')
  await openNotes('k1')
  await write('לחזור ביום ראשון')
  check(`${t}: בזמן הכתיבה כתוב "שומר..."`, (await state()) === 'שומר...', await state())
  await wait(1500)
  check(`${t}: כשנייה אחרי ההקלדה, בלי כפתור: ההערה נשמרה וכתוב "נשמר" עם וי`, (await stored('k1')) === 'לחזור ביום ראשון' && (await state()) === 'נשמר' && (await page.$('[data-note-state="saved"] svg')) !== null, [await stored('k1'), await state()])
  const look = await page.evaluate(() => {
    const s = document.querySelector('[data-note-state]'), i = document.querySelector('.ct-note-area'), r = s.getBoundingClientRect(), f = i.getBoundingClientRect()
    return { near: f.top - r.bottom, inside: r.left >= f.left - 1 && r.right <= f.right + 1, live: s.getAttribute('role'), wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, label: !!i.labels?.length }
  })
  check(`${t}: החיווי ליד השדה, בלי גלילה לצד`, look.near >= 0 && look.near < 20 && look.inside && look.live === 'status' && look.wide <= 0 && look.label, look)
  await page.screenshot({ path: `${out}/${t}-note-saved.png` })
  // closed at once, with the X
  await write('נסגר עם האיקס מיד')
  await page.click('.modal [aria-label="סגירה"]')
  await closed()
  check(`${t}: סגירה עם X מיד אחרי ההקלדה: ההערה נשמרה ונמצאת בפתיחה מחדש`, (await stored('k1')) === 'נסגר עם האיקס מיד' && (await openNotes('k1')) === 'נסגר עם האיקס מיד', await stored('k1'))
  // closed at once, with Escape
  await write('נסגר עם המקלדת מיד')
  await page.keyboard.press('Escape')
  await closed()
  check(`${t}: סגירה מהמקלדת מיד אחרי ההקלדה: ההערה נשמרה`, (await openNotes('k1')) === 'נסגר עם המקלדת מיד', await stored('k1'))
  // the field is left
  await write('יצאנו מהשדה')
  await page.$eval(NOTE, (e) => e.blur())
  check(`${t}: יציאה מהשדה שומרת מיד`, (await stored('k1')) === 'יצאנו מהשדה', await stored('k1'))
  // another tab of the card
  await write('עברנו לשונית')
  await page.evaluate(() => document.querySelector('.ct-det [data-tab="details"]').click())
  await wait(200)
  await tap('.ct-det [data-tab="notes"]', 200)
  check(`${t}: מעבר ללשונית אחרת בכרטיס וחזרה: ההערה שם`, (await page.$eval(NOTE, (e) => e.value)) === 'עברנו לשונית', await stored('k1'))
  // the page is refreshed at once
  await write('רענון מיד אחרי ההקלדה')
  await go('/app/crm?v=clients')
  check(`${t}: רענון הדף מיד אחרי ההקלדה: ההערה לא הלכה לאיבוד`, (await openNotes('k1')) === 'רענון מיד אחרי ההקלדה', await stored('k1'))
  check(`${t}: לקוח אחר לא קיבל את ההערה`, (await stored('k3')) !== (await stored('k1')))
  // the CRM open in a second tab: what it saves does not wipe the note
  const two = await ctx.newPage()
  await two.goto(green + '/app/crm?v=clients', { waitUntil: 'domcontentloaded' })
  await two.waitForSelector('.ct-table tr[data-id="k1"]', { timeout: 30000 })
  await page.bringToFront()
  await write('נכתב בלשונית הראשונה')
  await wait(1400)
  await two.evaluate(async () => {
    const root = [...document.querySelectorAll('script[type="module"]')].map((s) => s.src).find((s) => /main-green/.test(s)).split('/src/')[0]
    const m = await import(`${root}/src/crm/clients.ts`)
    m.clientActions.patch('k3', { rating: 4 })
  })
  await wait(300)
  check(`${t}: האתר פתוח בשתי לשוניות של הדפדפן: השנייה לא מוחקת את ההערה`, (await stored('k1')) === 'נכתב בלשונית הראשונה', await stored('k1'))
  await two.close()
  // the browser has no room: it does not say "נשמר"
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full') } })
  await write('אין מקום')
  await wait(1400)
  check(`${t}: כשהדפדפן לא הצליח לשמור לא כתוב "נשמר"`, (await state()) === 'לא נשמר, אין מקום בדפדפן', await state())

  // ------------------------------------------------------------ 2. "משכיר"
  const FOUR = 'buyer,landlord,renter,seller'
  const four = (sel, attr) => page.evaluate((s, a) => [...document.querySelectorAll(s)].map((b) => b.getAttribute(a)).sort().join(), sel, attr)
  await go('/app/crm?v=clients')
  check(`${t}: המסננים: ארבעה סוגים, ו"משכירים" ביניהם`, (await four('button.ct-chip[data-type]', 'data-type')) === FOUR, await four('button.ct-chip[data-type]', 'data-type'))
  await tap('button.ct-chip[data-type="landlord"]')
  const rows = await page.evaluate(() => [...document.querySelectorAll('.ct-table tbody tr[data-id]')].map((r) => `${r.dataset.type}:${r.querySelector('.ct-type').textContent.trim()}`))
  check(`${t}: סינון "משכירים" מציג רק משכירים, עם התגית "משכיר"`, rows.length > 0 && rows.every((r) => r === 'landlord:משכיר'), rows)
  const color = await page.$eval('.ct-type.is-landlord', (e) => getComputedStyle(e).color.match(/[\d.]+/g).map(Number))
  check(`${t}: התגית של משכיר לא אדומה`, !(color[0] > 150 && color[1] < 90 && color[2] < 90), color)
  // a new client
  await go('/app/crm?v=clients')
  await tap('[data-act="new-client"]', 900)
  check(`${t}: לקוח חדש: ארבעה סוגים לבחירה`, (await four('.nc [data-type]', 'data-type')) === FOUR, await four('.nc [data-type]', 'data-type'))
  await tap('.nc [data-type="landlord"]', 600)
  const picked = await page.$eval('.nc [data-type="landlord"]', (b) => ({ on: b.getAttribute('aria-checked'), w: b.textContent.trim(), h: b.getBoundingClientRect().height }))
  check(`${t}: "משכיר" נבחר בלקוח חדש`, picked.on === 'true' && picked.w === 'משכיר' && picked.h >= 44, picked)
  await page.$eval('.nc .ct-stage', (e) => e.scrollIntoView({ block: 'center' }))
  await wait(300)
  await page.screenshot({ path: `${out}/${t}-type-landlord.png` })
  await page.type('.nc [data-f="name"]', 'בדיקה משכיר')
  await page.evaluate(() => document.querySelector('.nc').closest('form').requestSubmit())
  await wait(900)
  const made = await page.evaluate((k) => JSON.parse(localStorage.getItem(k))[0], CLIENTS)
  check(`${t}: הלקוח החדש נשמר כמשכיר`, made.type === 'landlord' && made.name === 'בדיקה משכיר', made)
  // a client is edited into a landlord
  await go('/app/crm?v=clients')
  await tap('.ct-table tr[data-id="k2"]', 800)
  await page.evaluate(() => [...document.querySelectorAll('.ct-det button')].find((b) => b.textContent.trim() === 'עריכה').click())
  await page.waitForSelector('[data-form="edit-client"]', { timeout: 8000 })
  await wait(500)
  check(`${t}: עריכת לקוח: ארבעה סוגים לבחירה`, (await four('[data-form="edit-client"] [data-type]', 'data-type')) === FOUR)
  await tap('[data-form="edit-client"] [data-type="landlord"]', 400)
  await page.evaluate(() => document.querySelector('[data-form="edit-client"]').closest('form').requestSubmit())
  await wait(900)
  check(`${t}: לקוח שנערך הפך למשכיר, והתגית בכרטיס התחלפה`, (await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).find((c) => c.id === 'k2').type, CLIENTS)) === 'landlord' && (await page.evaluate(() => document.querySelector('.ct-head .ct-type')?.textContent.trim())) === 'משכיר')
  // the button of a landlord: renters; of a seller: buyers, as it was
  await go('/app/crm?v=clients')
  const words = await page.evaluate(() => Object.fromEntries(['landlord', 'seller', 'renter', 'buyer'].map((x) => [x, [...new Set([...document.querySelectorAll(`.ct-table tr[data-type="${x}"] [data-act="match"]`)].map((b) => b.textContent.trim()))].join()])))
  check(`${t}: הכפתור של משכיר "שוכרים מתאימים", ושל האחרים כמו שהיה`, words.landlord === 'שוכרים מתאימים' && words.seller === 'קונים מתאימים' && words.renter === 'נכסים מתאימים' && words.buyer === 'נכסים מתאימים', words)
  await tap('.ct-table tr[data-id="k5"]', 800)
  await tap('.ct-det [data-tab="fits"]', 400)
  check(`${t}: כך גם בלשונית שבכרטיס של משכיר`, (await page.$eval('.ct-det [data-tab="fits"]', (b) => b.textContent)).includes('שוכרים מתאימים'))
  await page.screenshot({ path: `${out}/${t}-landlord-fits.png` })
  // WhatsApp: an owner who looks for a tenant has a property for rent; "מחפש לשוכר" is still a request
  const said = await page.evaluate(async () => {
    const root = [...document.querySelectorAll('script[type="module"]')].map((s) => s.src).find((s) => /main-green/.test(s)).split('/src/')[0]
    const w = await import(`${root}/src/green/whatsapp.ts`)
    return ['דירת 3 חדרים להשכרה בחולון, מחפש שוכר אמין, 5,200 ש"ח', 'מחפשת שוכר לדירת 2 חדרים ברמת גן, 5500 שח', 'מחפשים שוכרים לדירה בתל אביב', 'מחפש לשוכר 3 חדרים להשכרה בתל אביב עד 7,000 ש"ח', 'מחפש לשוכר 3 חדרים בתל אביב', 'מחפשת דירה להשכרה בחיפה']
      .map((m) => { const r = w.parseWhatsapp(m); return `${r.kind}/${r.deal}` })
  })
  check(`${t}: וואטסאפ: "מחפש שוכר", "מחפשת שוכר" ו"מחפשים שוכרים" הם נכס להשכרה, ו"מחפש לשוכר" נשאר בקשה`, said.join(' ') === 'property/rent property/rent property/rent request/rent request/rent request/rent', said)
  // a landlord's matches are renters, by the month
  await go('/app/crm?v=clients')
  const m = await page.evaluate(async () => {
    const root = [...document.querySelectorAll('script[type="module"]')].map((s) => s.src).find((s) => /main-green/.test(s)).split('/src/')[0]
    const c = await import(`${root}/src/crm/clients.ts`)
    return c.matchesFor({ type: 'landlord', cities: ['חולון', 'נתניה', 'תל אביב', 'רמת גן'], rooms: 3, roomsMin: 1, roomsMax: 8, sum: 5000 }).map((x) => !!x.rent)
  })
  check(`${t}: למשכיר מותאמים רק שוכרים, לחודש`, m.length > 0 && m.every(Boolean), m)

  // the referral to the whole community, and the one to a broker
  await go('/app/community?topic=referrals')
  await tap('[data-act="share"]', 600)
  await tap('[data-intent="referral"]', 900)
  const has = !!(await page.$('[data-picker="referral"]'))
  check(`${t}: הפניה לקהילה: החלון נפתח עם ארבעה סוגים`, has && (await four('[data-picker="referral"] [data-side]', 'data-side')) === FOUR, has)
  if (has) {
    await tap('[data-picker="referral"] [data-side="landlord"]', 300)
    const seg = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-picker="referral"] [data-side]')].map((x) => x.getBoundingClientRect()); return { row: new Set(b.map((x) => Math.round(x.top))).size, h: Math.min(...b.map((x) => x.height)), budget: !!document.querySelector('[data-picker="referral"] [data-f="budget"]') } })
    check(`${t}: ארבעת הסוגים בשורה אחת, ולמשכיר אין שדה תקציב`, seg.row === 1 && seg.h >= 44 && !seg.budget, seg)
    await tap('[data-picker="referral"] [data-city="חיפה"]', 600)
    await page.screenshot({ path: `${out}/${t}-referral.png` })
    await tap('[data-act="send-referral"]', 1800)
    const ref = await page.evaluate((s, c) => ({ post: JSON.parse(localStorage.getItem(s)).items.find((i) => /^r-\d/.test(i.id)), cl: JSON.parse(localStorage.getItem(c))[0], who: document.querySelector('[data-ref-post] [data-ref="who"]')?.textContent.trim() }), STATE, CLIENTS)
    check(`${t}: הפניה של משכיר: כך בפוסט וכך ב-CRM`, /^משכיר עם נכס בחיפה/.test(ref.post?.title ?? '') && /להשכיר/.test(ref.post.body) && ref.post.referral.side === 'seller' && ref.post.referral.deal === 'rent' && ref.cl.type === 'landlord' && ref.who === 'משכיר', ref)
  }
  // the same four in the short form to one broker
  const finder = readFileSync(new URL('../src/community/BrokerFinder.tsx', import.meta.url), 'utf8')
  check(`${t}: ההפניה למתווך אחד: אותם ארבעה סוגים`, ['seller', 'buyer', 'renter', 'landlord'].every((x) => finder.includes(`data-side="${x}"`)) && /type: side,/.test(finder))
  // day and night: "שומר...", "נשמר" and the tag read clearly
  for (const mode of ['day', 'night']) {
    await page.evaluateOnNewDocument((m) => localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 })), mode)
    await go('/app/crm?v=clients')
    await openNotes('k5')
    const ratio = (sel) => page.$eval(sel, (el) => {
      const n = (c) => { const v = c.match(/[\d.]+/g).map(Number); return [...v.slice(0, 3).map((x) => (/^color\(/.test(c) ? x * 255 : x)), v[3] ?? 1] }
      const stack = []
      for (let e = el; e; e = e.parentElement) stack.push(n(getComputedStyle(e).backgroundColor))
      const over = (top, under) => top.slice(0, 3).map((x, i) => x * top[3] + under[i] * (1 - top[3]))
      const bg = stack.reverse().reduce((u, c) => over(c, u), [255, 255, 255])
      const lum = (c) => { const [r, g, b] = c.map((x) => { const y = x / 255; return y <= 0.03928 ? y / 12.92 : ((y + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
      const [x, y] = [lum(over(n(getComputedStyle(el).color), bg)), lum(bg)].sort((p, q) => q - p)
      return Math.round(((x + 0.05) / (y + 0.05)) * 10) / 10
    })
    const tag = await ratio('.ct-head .ct-type')
    await write('בדיקת ניגודיות')
    const saving = await ratio('[data-note-state]')
    await wait(1400)
    const done = await ratio('[data-note-state]')
    check(`${t} ${mode}: "שומר...", "נשמר" והתגית "משכיר" קריאים (${saving}, ${done}, ${tag})`, saving >= 4.5 && done >= 4.5 && tag >= 4, [saving, done, tag])
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  await ctx.close()
}
console.log(`\n${passed} passed, ${failed} failed\n${failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED'}`)
await closeSafely(browser).catch(() => {})
process.exit(failed ? 1 : 0)
