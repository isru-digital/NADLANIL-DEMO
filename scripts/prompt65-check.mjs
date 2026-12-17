// פרומפט 65 - ארבעה תיקונים ממוקדים מפידבק שותפים.
// מה נבדק כאן, בטלפון (390) ובמחשב (1440), ביום ובלילה:
//  1. בטופס לקוח אפשר ללחוץ על סכום התקציב "מ-" ו"עד" ולהקליד אותו. הסכום נשמר כמו שהוקלד, הסליידר זז לנקודה הקרובה,
//     "מ-" גדול מ"עד" מטופל בלי שגיאה, וגם בהשכרה. אחרי שמירה ופתיחה לעריכה הסכומים נשארים.
//  2. "העבר למתווך בקהילה" לא מופיע בכרטיס של לקוח בעיר שהמתווך עובד בה, ומופיע ללקוח בעיר אחרת.
//  3. בסינון הנכסים בקהילה אין את ארבעת כפתורי "עד 2 מיליון" עד "7 מיליון ומעלה", והסינון עובד.
//  4. נכס חדש מעמוד הקהילה (כפתור ישיר וחלון השיתוף) נשמר ב-CRM ומתפרסם מיד, גם אחרי רענון, בלי שם בעל הנכס
//     והערה פנימית, עם טיימר ההקפצה. נכס חדש מה-CRM נשאר ב-CRM בלבד.
//  5. תצוגה נקייה: בלי גלילה הצידה, ניגודיות טובה, בלי שגיאות בדף.
// הבדיקה רצה על המחשב בלבד, עם נתוני הדמו, ולא שולחת שום דבר לשרת.
// הרצה: node scripts/prompt65-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-65'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const wait = (ms) => settle(() => browser, ms)
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) + ']'}`
  results.push(line)
  if (!ok) console.error(line)
}
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'
const STATE = 'brokers-demo-state-v5'
const CLIENTS = 'nadlanup-clients-v1'
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const DESK = { width: 1440, height: 900 }
const digits = (s) => (s ?? '').replace(/\D/g, '')
const BANDS = ['עד 2 מיליון', '2 עד 4 מיליון', '4 עד 7 מיליון', '7 מיליון ומעלה']
const SALE = [500000, 750000, 1000000, 1250000, 1500000, 1750000, 2000000, 2250000, 2500000, 2750000, 3000000, 3500000, 4000000, 4500000, 5000000, 6000000, 7000000, 8000000, 10000000, 12000000, 15000000]
const nearIdx = (n) => SALE.reduce((b, s, i) => (Math.abs(s - n) < Math.abs(SALE[b] - n) ? i : b), 0)

/** the contrast of an element's words against the ground under it (solid grounds) */
const contrast = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return 0
    const rgb = (c) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    let bg = [255, 255, 255]
    const chain = []
    for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor)
    for (const c of chain) {
      const v = rgb(c)
      if (v.length === 4 && v[3] === 0) continue
      const a = v[3] ?? 1
      bg = [0, 1, 2].map((i) => v[i] * a + bg[i] * (1 - a))
    }
    const fg = rgb(getComputedStyle(el).color)
    const [x, y] = [lum(fg), lum(bg)].sort((p, q) => q - p)
    return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100
  }, sel)

for (const [t, vp, mode] of [
  ['phone day', PHONE, 'day'],
  ['phone night', PHONE, 'night'],
  ['desktop day', DESK, 'day'],
  ['desktop night', DESK, 'night'],
]) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  const sent = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
  page.on('request', (r) => r.method() !== 'GET' && !/^(data|blob):/.test(r.url()) && sent.push(`${r.method()} ${r.url()}`))
  await page.setViewport(vp)
  await page.goto(green + '/', { waitUntil: 'load' })
  await page.evaluate(
    (m, p) => {
      localStorage.clear()
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-preview-v1', p)
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 }))
      localStorage.setItem('nadlanup-member-v1', 'office')
      localStorage.setItem('nadlanup-map-flat', '1')
    },
    mode,
    PREVIEW,
  )
  const go = async (p, ms = 900) => {
    await page.goto(green + p, { waitUntil: 'networkidle0' })
    await wait(ms)
  }
  const shot = (n) => page.screenshot({ path: `${out}/${t.replace(' ', '-')}-${n}.png` })
  const has = (s) => page.$(s).then(Boolean)
  const text = (s) => page.evaluate((x) => document.querySelector(x)?.textContent.trim() ?? null, s)
  const click = async (s, ms = 600) => {
    await page.waitForSelector(s, { visible: true, timeout: 10000 })
    await page.$eval(s, (b) => {
      b.scrollIntoView({ block: 'center' })
      b.click()
    })
    await wait(ms)
  }
  const typeInto = async (s, words) => {
    await page.waitForSelector(s, { visible: true, timeout: 8000 })
    await page.$eval(s, (el) => {
      el.scrollIntoView({ block: 'center' })
      el.focus()
      el.select?.()
    })
    await page.keyboard.press('Backspace')
    await page.keyboard.type(words)
    await wait(200)
  }
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  const state = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), STATE)
  const clients = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), CLIENTS)
  const toast = () => text('.toast')
  /** the budget as the form shows it: the two sums and where the handles stand */
  const budget = () =>
    page.evaluate(() => ({
      min: document.querySelector('.nc [data-budget="min"]')?.textContent.trim() ?? null,
      max: document.querySelector('.nc [data-budget="max"]')?.textContent.trim() ?? null,
      lo: Number(document.querySelector('.nc [data-range="min"]')?.value),
      hi: Number(document.querySelector('.nc [data-range="max"]')?.value),
      note: document.querySelector('.nc [data-sum-note]')?.textContent.trim() ?? null,
    }))
  /** taps a sum, types it and presses Enter */
  const typeSum = async (which, n) => {
    await click(`.nc [data-act="type-${which}"]`, 300)
    await typeInto(`.nc [data-f="budget-${which}"]`, String(n))
    await page.keyboard.press('Enter')
    await wait(350)
  }
  const newClient = async (name, city) => {
    await click('[data-act="new-client"]', 700)
    await page.waitForSelector('.nc', { visible: true })
    await typeInto('.nc [data-f="name"]', name)
    if (city) await click(`.nc [data-city="${city}"]`, 250)
  }

  // ================================================================ 1. the budget, typed by hand
  await go('/app/crm?v=clients')
  await newClient('לקוח תקציב', 'תל אביב')
  const b0 = await budget()
  check(`${t}: the sums are shown in full, with commas and ₪`, /^[\d,]+ ₪$/.test(b0.min ?? '') && /^[\d,]+ ₪$/.test(b0.max ?? ''), b0)
  const tapSize = await page.$eval('.nc [data-act="type-min"]', (b) => Math.round(b.closest('.nc-sum').getBoundingClientRect().height))
  check(`${t}: a sum's box is big enough to tap (44px)`, tapSize >= 44, tapSize)
  await click('.nc [data-act="type-min"]', 300)
  const box = await page.evaluate(() => {
    const i = document.querySelector('.nc [data-f="budget-min"]')
    return i && { focused: document.activeElement === i, mode: i.inputMode, value: i.value, label: i.getAttribute('aria-label') }
  })
  check(`${t}: a tap on "מ-" opens a box to type in, with the number keyboard`, !!box && box.focused && box.mode === 'numeric' && !!box.label, box)
  await typeInto('.nc [data-f="budget-min"]', '1830000')
  const grouped = await page.$eval('.nc [data-f="budget-min"]', (i) => i.value)
  check(`${t}: the digits are grouped while typed`, grouped === '1,830,000', grouped)
  if (t === 'phone day') {
    await page.$eval('.nc [data-f="budget"]', (f) => f.scrollIntoView({ block: 'center' }))
    await wait(250)
    await shot('1-budget-typing')
  }
  await page.keyboard.press('Enter')
  await wait(350)
  await typeSum('max', 3270000)
  const b1 = await budget()
  check(`${t}: the typed sums stay as typed: 1,830,000 ₪ to 3,270,000 ₪`, b1.min === '1,830,000 ₪' && b1.max === '3,270,000 ₪', b1)
  check(`${t}: the slider moves to the closest steps of the typed sums`, b1.lo === nearIdx(1830000) && b1.hi === nearIdx(3270000), b1)
  check(`${t}: the form is still open (Enter does not send it)`, await has('.nc'))
  // "מ-" above "עד": both go to the same sum, said in a short word, the slider whole
  await typeSum('min', 5200000)
  const b2 = await budget()
  check(`${t}: "מ-" typed above "עד" moves "עד" too, and says so`, b2.min === '5,200,000 ₪' && b2.max === '5,200,000 ₪' && b2.lo < b2.hi && !!b2.note, b2)
  // out of the scale: above its top
  await typeSum('max', 25000000)
  const b3 = await budget()
  check(`${t}: a sum above the scale is kept, and the handle stands at the end`, b3.max === '25,000,000 ₪' && b3.hi === SALE.length - 1 && b3.min === '5,200,000 ₪', b3)
  // the slider still works, and a moved handle goes back to the scale
  await page.$eval('.nc [data-range="min"]', (el) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '6')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await wait(250)
  const b4 = await budget()
  check(`${t}: moving the handle still works and shows the step's sum`, b4.min === '2,000,000 ₪' && b4.max === '25,000,000 ₪' && !b4.note, b4)
  await typeSum('min', 2150000)
  await click('[data-act="add-client"]', 900)
  let cl = (await clients()).find((c) => c.name === 'לקוח תקציב')
  check(`${t}: saved with the typed sums`, cl?.budgetMin === 2150000 && cl?.sum === 25000000, cl && { min: cl.budgetMin, max: cl.sum })
  await go('/app/crm?v=clients')
  cl = (await clients()).find((c) => c.name === 'לקוח תקציב')
  await click(`.ct-table tr[data-id="${cl.id}"] .ct-name button`, 700)
  await click('.ct-det [data-act="edit-client"]', 800)
  const b5 = await budget()
  check(`${t}: after a reload, editing the client shows the typed sums`, b5.min === '2,150,000 ₪' && b5.max === '25,000,000 ₪', b5)
  await typeSum('max', 4100000)
  await click('[data-act="save-client"]', 900)
  cl = (await clients()).find((c) => c.name === 'לקוח תקציב')
  check(`${t}: a sum typed while editing is saved too`, cl?.sum === 4100000 && cl?.budgetMin === 2150000, cl && { min: cl.budgetMin, max: cl.sum })
  await page.keyboard.press('Escape')
  await wait(400)
  // a renter: the month's rent, typed
  await go('/app/crm?v=clients')
  await newClient('שוכר תקציב', 'תל אביב')
  await click('.nc [data-type="renter"]', 400)
  await typeSum('min', 5300)
  await typeSum('max', 7800)
  const r1 = await budget()
  check(`${t}: a renter's sums are typed the same way`, r1.min === '5,300 ₪' && r1.max === '7,800 ₪', r1)
  await click('[data-act="add-client"]', 900)
  cl = (await clients()).find((c) => c.name === 'שוכר תקציב')
  check(`${t}: the renter is saved with the typed rent`, cl?.budgetMin === 5300 && cl?.sum === 7800, cl && { min: cl.budgetMin, max: cl.sum })
  check(`${t}: the client form has no sideways scroll`, (await sideways()) <= 0, await sideways())

  // ================================================================ 2. "העבר למתווך בקהילה" only for another city
  await go('/app/crm?v=clients')
  await newClient('קונה בעיר שלי', 'תל אביב')
  await click('[data-act="add-client"]', 900)
  await newClient('קונה בחיפה', 'חיפה')
  await click('[data-act="add-client"]', 900)
  await newClient('קונה בלי עיר', null)
  await click('[data-act="add-client"]', 900)
  const list = await clients()
  const referOf = async (name) => {
    const c = list.find((x) => x.name === name)
    await go('/app/crm?v=clients', 700)
    await click(`.ct-table tr[data-id="${c.id}"] .ct-name button`, 800)
    return page.evaluate(() => !!document.querySelector('.ct-det [data-act="refer-client"]'))
  }
  const mineCity = await referOf('קונה בעיר שלי')
  check(`${t}: a buyer in my own city (תל אביב) has no "העבר למתווך בקהילה"`, mineCity === false)
  if (t === 'phone day') await shot('3-client-my-city')
  check(`${t}: a buyer in another city (חיפה) has it`, (await referOf('קונה בחיפה')) === true)
  check(`${t}: a buyer with no city has none`, (await referOf('קונה בלי עיר')) === false)

  // ================================================================ 3. the properties' filter
  await go('/app/community?topic=coop', 1400)
  const flt = await page.evaluate((B) => {
    const f = document.querySelector('[data-filter="price"]')
    const words = f?.textContent ?? ''
    const pair = f?.querySelector('.flt-money-pair')?.getBoundingClientRect()
    const box = f?.getBoundingClientRect()
    return {
      bands: document.querySelectorAll('.flt-bands, [data-band]').length,
      words: B.filter((b) => document.body.textContent.includes(b)),
      slider: !!f?.querySelector('[role="slider"], input[type="range"]'),
      min: !!document.querySelector('[data-f="price-min"]'),
      max: !!document.querySelector('[data-f="price-max"]'),
      gap: pair && box ? Math.round(box.bottom - pair.bottom) : null,
    }
  }, BANDS)
  check(`${t}: the four quick price buttons are gone`, flt.bands === 0 && flt.words.length === 0, flt)
  check(`${t}: the slider and the boxes "החל מ" and "עד" are there`, flt.slider && flt.min && flt.max, flt)
  check(`${t}: no empty space where the buttons were`, flt.gap !== null && flt.gap <= 2, flt.gap)
  await typeInto('[data-f="price-min"]', '3000000')
  await wait(700)
  const prices = await page.evaluate(() => [...document.querySelectorAll('.ci-list article .fb-facts strong')].map((s) => Number(s.textContent.replace(/\D/g, ''))))
  check(`${t}: typing "החל מ" 3,000,000 filters the properties`, prices.length > 0 && prices.every((p) => p >= 3000000), prices.slice(0, 8))
  check(`${t}: the community has no sideways scroll`, (await sideways()) <= 0, await sideways())
  await page.$eval('[data-filter="price"]', (f) => f.scrollIntoView({ block: 'center' }))
  await wait(300)
  if (t === 'phone day') await shot('2-filter')

  // ================================================================ 4. a new property from the community goes up at once
  const draft = (city, hood, street, price) =>
    page.evaluate(
      (c, h, s, p) => {
        localStorage.setItem(
          'nadlanup-crm-draft-v1',
          JSON.stringify({
            card: { kind: 'property', city: c, rooms: '4', price: String(p), extras: ['מעלית'], category: 'home', ptype: 'דירה', deal: 'sale', sqm: '98', hood: h, street: s, houseNo: '8', aptNo: '5', placeManual: [h, s], showHouseNo: false, asStory: false, coopPct: 0.5, parking: 1, renewal: false, condition: '', notes: 'מפתח אצל השכנה', desc: 'דירה מוארת עם מרפסת.' },
            client: 'משפחת בדיקה',
            photos: [],
            at: Date.now(),
          }),
        )
      },
      city,
      hood,
      street,
      price,
    )
  const shared = async (open, price, street) => {
    await draft('חולון', 'קריית שרת', street, price)
    await go('/app/community?topic=coop', 1200)
    await open()
    await page.waitForSelector('.ga[data-form="new-property"]', { visible: true, timeout: 8000 })
    const go1 = await page.$eval('.ga-go', (b) => ({ text: b.textContent.trim(), publish: b.dataset.publish ?? null }))
    await click('.ga-go', 1400)
    const s = await state()
    const card = s.crm.find((c) => c.price === price)
    const post = s.items.find((i) => i.sourceId === card?.id)
    return { go1, card, post, toast: await toast(), url: page.url() }
  }
  // the direct button "נכס חדש" on the community page
  const d1 = await shared(() => click('[data-act="add-property"]', 900), 2440000, 'סוקולוב')
  check(`${t}: from the community, the form says it saves and publishes`, d1.go1.text === 'שמירה ופרסום בקהילה' && d1.go1.publish === 'now', d1.go1)
  check(`${t}: "נכס חדש" on the community page: saved in the CRM and published at once`, !!d1.card && !!d1.post && d1.post.topicId === 'coop' && d1.toast === 'הנכס נשמר ב-CRM ופורסם בקהילה', { card: !!d1.card, post: d1.post?.id, toast: d1.toast })
  check(`${t}: the post does not carry the owner's name, the private note or the flat's number`, !!d1.post && !JSON.stringify(d1.post).includes('משפחת בדיקה') && !JSON.stringify(d1.post).includes('מפתח אצל השכנה') && !JSON.stringify(d1.post).includes('aptNo'), d1.post)
  const feedNow = await page.evaluate((id) => {
    const a = document.querySelector(`#ci-${id}`)
    return a && { time: a.querySelector('.bump-clock-time')?.textContent.trim() ?? null, ready: a.querySelector('[data-act="bump"]')?.dataset.ready }
  }, d1.post?.id)
  check(`${t}: it is in the feed, with the countdown of prompt 62 (23:5x)`, !!feedNow && feedNow.ready === '0' && /^23:5\d$/.test(feedNow.time ?? ''), feedNow)
  // the window "שיתוף נכס בקהילה"
  const d2 = await shared(async () => {
    await click('[data-act="pick-property"]', 900)
    await click('[data-picker="property"] [data-act="new-property"]', 900)
  }, 2380000, 'הרצל')
  check(`${t}: "נכס חדש" in "שיתוף נכס בקהילה": saved in the CRM and published at once`, !!d2.card && !!d2.post && d2.toast === 'הנכס נשמר ב-CRM ופורסם בקהילה', { card: !!d2.card, post: d2.post?.id, toast: d2.toast })
  await go('/app/community?topic=coop', 1200)
  const kept = await state()
  check(`${t}: after a reload both are in the CRM and in the feed`, [d1, d2].every((d) => kept.crm.some((c) => c.id === d.card?.id) && kept.items.some((i) => i.id === d.post?.id)) && (await has(`#ci-${d1.post?.id}`)) && (await has(`#ci-${d2.post?.id}`)))
  // from the CRM: the old rule, the CRM only
  await draft('חולון', 'קריית שרת', 'סוקולוב', 2333000)
  await go('/app/crm?v=properties')
  await click('[data-act="new-card"]', 900)
  const go3 = await page.$eval('.ga-go', (b) => ({ text: b.textContent.trim(), publish: b.dataset.publish ?? null }))
  await click('.ga-go', 1200)
  const s3 = await state()
  const c3 = s3.crm.find((c) => c.price === 2333000)
  check(`${t}: from the CRM the button still says "הוספה ל-CRM"`, go3.text === 'הוספה ל-CRM' && go3.publish === null, go3)
  check(`${t}: a new property from the CRM stays in the CRM only, until "פרסום בקהילה"`, !!c3 && !s3.items.some((i) => i.sourceId === c3.id) && !s3.publishedIds?.[c3.id], c3?.id)
  await go('/app/crm?v=properties')
  check(`${t}: and after a reload too`, !(await state()).items.some((i) => i.sourceId === c3?.id) && (await has(`[data-card="${c3?.id}"]`)))

  check(`${t}: nothing was sent to a server`, sent.length === 0, sent)
  check(`${t}: no errors on the page`, errors.length === 0, errors)
  await ctx.close()
}

// ================================================================ 5. the code
const css = readFileSync('src/styles/budget-sum.css', 'utf8')
const tsx = readFileSync('src/crm/BudgetSum.tsx', 'utf8')
check('code: no new colours in the new style (only the page\'s tokens)', !/#[0-9a-f]{3,8}\b/i.test(css) && !/rgba?\(\s*\d/.test(css))
check('code: no long dashes, and "מתווך", never "סוכן"', !/[–—]/.test(css + tsx) && !/סוכן/.test(tsx))
const touched = execSync('git status --porcelain', { encoding: 'utf8' })
check('code: nothing in server/, yad2.ts or its check was changed', !/server\/|yad2\.ts|yad2-import/.test(touched), touched)

console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
await closeSafely(browser)
process.exit(failed ? 1 : 0)
