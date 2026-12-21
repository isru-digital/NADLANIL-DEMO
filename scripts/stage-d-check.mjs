// Stage D of the three-layer upgrade (green version): what now works in the browser. A new CRM card (also filled from
// a WhatsApp message), sharing a post with the community, "מוואטסאפ למערכת" (paste, take apart, confirm, publish,
// with no phone number published), the folder's copy-link toast, and no sideways overflow on a phone.
// Usage: node scripts/stage-d-check.mjs [outDir]     (BASE_GREEN overrides the address)
import puppeteer from 'puppeteer-core'
import { pickHood } from './pick-hood.mjs'
import { mkdirSync } from 'node:fs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots'
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: (await import('./chrome-path.mjs')).CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  [' + detail + ']' : ''}`)
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const clickText = (page, sel, text) => page.evaluate((s, t) => [...document.querySelectorAll(s)].find((e) => e.textContent.includes(t) && e.getBoundingClientRect().width > 0)?.click(), sel, text)
const toast = (page) => page.evaluate(() => document.querySelector('.toast')?.textContent ?? '')
const modal = (page) => page.evaluate(() => document.querySelector('.modal')?.textContent.replace(/\s+/g, ' ') ?? '')
const fields = (page) =>
  page.evaluate(() => {
    const m = document.querySelector('.modal')
    if (!m) return null
    // the form is big buttons now: the city and the rooms are the pressed buttons, the price is the one box
    const pressed = (sel) => m.querySelector(`${sel}[aria-pressed="true"]`)
    return {
      // the WhatsApp tool's form picks between big buttons; the CRM property form picks the kind of property
      // (since 22.11.2026: a group such as מגורים, then a kind such as דירה)
      kind: m.querySelector('.ga-fields .ga-pick.is-big:not([data-deal])[aria-pressed="true"]')?.textContent.trim() ?? m.querySelector('.pf-kind[aria-pressed="true"]')?.dataset.kind,
      city: pressed('[data-city]')?.dataset.city,
      rooms: pressed('[data-rooms]')?.dataset.rooms,
      price: (m.querySelector('[data-price-value]')?.dataset.priceValue ?? m.querySelector('[data-f="price"]')?.value),
      extras: [...m.querySelectorAll('.ga-fields .field:last-child .ga-pick[aria-pressed="true"]')].map((c) => c.textContent.trim()),
      // the CRM card asks for parking as a number; "חניה" in a message is one space there
      parking: m.querySelector('[data-parking][aria-checked="true"]')?.dataset.parking,
    }
  })
const modalFits = (page) =>
  page.evaluate(() => {
    const r = document.querySelector('.modal')?.getBoundingClientRect()
    return !!r && r.left >= -1 && r.right <= innerWidth + 1
  })

for (const [label, vp, phone] of [
  ['desktop', { width: 1440, height: 900 }, false],
  ['phone', { width: 390, height: 844, isMobile: true, hasTouch: true }, true],
]) {
  const tag = `green ${label}`
  const page = await browser.newPage()
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('nadlanup-demo-v1', '1') } catch {} }) // the community is closed to visitors: these checks walk the open demo
  const errors = []
  page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewport(vp)
  const go = async (path, ms = 1500) => {
    await page.goto(green + path, { waitUntil: 'load' })
    await wait(ms)
  }
  const shot = (n) => page.screenshot({ path: `${out}/d-${label}-${n}.png` })
  await go('/', 300)
  await page.evaluate(() => localStorage.clear())

  // ---- 1. a new CRM card
  await go('/app/crm')
  // the clients are a table of their own now: new cards and the board live in the properties tab
  await page.evaluate(() => [...document.querySelectorAll('.seg .seg-btn')].find((b) => b.textContent.trim() === 'נכסים')?.click())
  await wait(700)
  const before = await page.evaluate(() => document.querySelectorAll('.kan-card').length)
  await page.evaluate(() => document.querySelector('[data-act="new-card"]')?.click())
  await wait(800)
  check(`${tag}: "כרטיס חדש" opens a form (not a note that the demo cannot)`, (await modal(page)).includes('כרטיס חדש ב-CRM') && !(await toast(page)).includes('לא ניתן') && (await modalFits(page)))
  await clickText(page, '.ga-from-wa', 'למלא מהודעת וואטסאפ')
  await wait(400)
  await clickText(page, '.ga-paste .tl-alt', 'הודעה לדוגמה')
  await wait(300)
  await clickText(page, '.ga-paste .btn', 'למלא מההודעה')
  await wait(500)
  let f = await fields(page)
  check(`${tag}: the card can be filled from a WhatsApp message (kind, city, rooms, price, extras)`, f?.kind === 'דירה' && f.city === 'פתח תקווה' && f.rooms === '4' && f.price === '2650000' && ['מרפסת שמש', 'מעלית'].every((x) => f.extras.includes(x)) && !f.extras.includes('משופצת') && f.parking === '1', JSON.stringify(f))
  await shot('1-new-card')
  // "עמלת שת"פ" is a must since 22.11.2026: its "+" picks 0.5% (post-form-check walks the slider itself)
  await page.evaluate(() => document.querySelector('[data-slider="coop"] [data-step="more"]')?.click())
  await wait(200)
  await pickHood(page) // prompt 28: a property is saved with its neighbourhood
  await clickText(page, '.ga-go', 'הוספה ל-CRM')
  await wait(1200)
  let st = await page.evaluate(() => ({ n: document.querySelectorAll('.kan-card').length, first: document.querySelector('.kan-card h3')?.textContent, text: document.querySelector('.kan-flat, .kanban')?.textContent ?? '', modal: !!document.querySelector('.modal') }))
  check(`${tag}: the new card enters the board`, st.n === before + 1 && st.text.includes('דירת 4 חדרים בפתח תקווה') && !st.modal && (await toast(page)).includes('הנכס נשמר ב-CRM') /* prompt 36: saved, not published */, JSON.stringify({ n: st.n, before, first: st.first }))
  await shot('2-card-added')
  await page.reload({ waitUntil: 'load' })
  await wait(1400)
  await page.evaluate(() => [...document.querySelectorAll('.seg .seg-btn')].find((b) => b.textContent.trim() === 'נכסים')?.click())
  await wait(700)
  check(`${tag}: and it is still there after a reload`, await page.evaluate(() => document.querySelector('.kan-flat, .kanban')?.textContent.includes('דירת 4 חדרים בפתח תקווה')))
  check(`${tag}: no sideways overflow in the CRM`, (await overflow(page)) <= 1)

  // ---- 2. sharing a post
  await go('/app/community', 1900)
  check(`${tag}: no sideways overflow in the feed`, (await overflow(page)) <= 1, `${await overflow(page)}px`)
  const posts = await page.evaluate(() => document.querySelectorAll('.fb.ci').length)
  // a post's own "שיתוף" (since 19.11.2026 the top of the feed has a share field of its own, with the same mark)
  // prompt 73: a post no longer has a "שיתוף" of its own. Its row of actions is "אהבתי" and "תגובה", and no share box opens
  const acts = await page.evaluate(() => ({ share: document.querySelectorAll('.fb.ci .fb-actions [data-act="share"]').length, rows: [...document.querySelectorAll('.fb.ci .fb-actions')].map((r) => [...r.querySelectorAll('button.fb-action')].map((b) => b.textContent.trim()).join('|')) }))
  check(`${tag}: a post has no "שיתוף" of its own: its actions are "אהבתי" and "תגובה"`, acts.share === 0 && acts.rows.length > 0 && acts.rows.every((r) => r === 'אהבתי|תגובה'), acts.rows.find((r) => r !== 'אהבתי|תגובה'))
  await shot('3-share')
  st = await page.evaluate(() => ({ n: document.querySelectorAll('.fb.ci').length, first: document.querySelector('.fb.ci')?.textContent.replace(/\s+/g, ' ') ?? '' }))
  check(`${tag}: nothing was shared: the feed holds the same posts, and no share box is open`, st.n === posts && !(await modal(page)).includes('שיתוף עם הקהילה') && !st.first.includes('שיתוף של פוסט מאת'), st.first.slice(0, 120))
  await shot('4-shared')

  // ---- 3. from WhatsApp to the system: the tool lives in the beta lab, which the office view has (a community
  // member's screens have no lab since 16.11.2026), so this part walks the office view
  await page.evaluate(() => localStorage.setItem('nadlanup-member-v1', 'office'))
  await go('/app/community')
  check(`${tag}: the office view has the beta lab`, await page.evaluate((p) => (p ? !!document.querySelector('.bottom-link') : !!document.querySelector('.side-lab-link.is-all')), phone))
  if (phone) {
    await clickText(page, '.bottom-link', 'עוד')
    await wait(600)
    await clickText(page, '.more-link', 'מעבדת בטא')
  } else {
    await page.evaluate(() => document.querySelector('.side-lab-link.is-all')?.click())
  }
  await wait(1100)
  await page.evaluate(() => document.querySelector('.bl-tile[data-id="whatsapp"]')?.click())
  await wait(1000)
  check(`${tag}: the free WhatsApp tool has a working button`, await page.evaluate(() => document.querySelector('.ga-lab')?.textContent.includes('להדביק הודעה')))
  await page.evaluate(() => document.querySelector('.ga-lab')?.click())
  await wait(800)
  check(`${tag}: it opens a place to paste a message, and says nothing is connected to WhatsApp`, (await modal(page)).includes('מוואטסאפ למערכת') && (await modal(page)).includes('הדבקה ידנית בלבד. אין חיבור לוואטסאפ') && (await modalFits(page)))
  await clickText(page, '.ga-samples .tl-alt', 'בקשה לדוגמה')
  await wait(300)
  await shot('5-whatsapp-paste')
  await clickText(page, '.ga-go', 'לסדר את ההודעה')
  await wait(600)
  f = await fields(page)
  const m = await modal(page)
  check(`${tag}: the message is taken apart into a request: city, rooms, budget, extras`, f?.kind === 'מחפש לקונה' && f.city === 'רמת גן' && f.rooms === '3' && f.price === '2300000' && f.extras.includes('מעלית') && f.extras.includes('ממ"ד') && m.includes('זיהינו בקשת חיפוש'), JSON.stringify(f))
  check(`${tag}: there is a confirmation step, and it says the phone number will not be published`, m.includes('מצאנו מספר טלפון בהודעה, והוא לא יתפרסם') && m.includes('אישור ופרסום בקהילה'))
  await shot('6-whatsapp-confirm')
  await clickText(page, '.ga-actions .btn', 'אישור ופרסום בקהילה')
  await wait(2200)
  st = await page.evaluate(() => ({ path: location.pathname + location.search, text: document.querySelector('.comm-feed')?.textContent.replace(/\s+/g, ' ') ?? '', all: document.body.textContent }))
  check(`${tag}: after confirming it is published in "מחפש לקונה" and shown`, st.path.includes('topic=seeking') && st.text.includes('מחפשים 3 חדרים ברמת גן') && (await toast(page)).includes('הבקשה פורסמה'), st.path)
  check(`${tag}: the phone number from the message is nowhere on the page`, !st.all.includes('7654321'))
  await shot('7-whatsapp-published')

  check(`${tag}: the lab steps aside after publishing, and the page scrolls again`, await page.evaluate(() => !document.querySelector('.bl') && !document.querySelector('.modal') && document.body.style.overflow !== 'hidden'))

  // ---- 4. the folder's link (the folder belongs to the office)
  await page.evaluate(() => localStorage.setItem('nadlanup-member-v1', 'office'))
  await go('/app/folder')
  await clickText(page, '.folder-toolbar .btn', 'העתקת קישור')
  await wait(600)
  check(`${tag}: "העתקת קישור" in the folder confirms with a toast`, (await toast(page)) === 'הקישור הועתק', await toast(page))
  check(`${tag}: no sideways overflow in the folder`, (await overflow(page)) <= 1)

  check(`${tag}: no console errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
  await page.close()
}

// a narrow phone: the feed and the app's main screens do not scroll sideways
{
  const page = await browser.newPage()
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('nadlanup-demo-v1', '1') } catch {} }) // the community is closed to visitors: these checks walk the open demo
  await page.setViewport({ width: 360, height: 780, isMobile: true, hasTouch: true })
  for (const path of ['/app', '/app/community', '/app/brokers', '/app/crm', '/app/office', '/app/office/leads', '/app/office/deal', '/upgrade', '/join/office', '/about']) {
    await page.goto(green + path, { waitUntil: 'load' })
    await wait(1500)
    await page.evaluate(() => window.scrollTo(0, 1800))
    await wait(500)
    const ov = await overflow(page)
    check(`green 360px: no sideways overflow on ${path}`, ov <= 1, `${ov}px`)
  }
  await page.close()
}

await browser.close().catch(() => {})
console.log(results.join('\n'))
console.log(results.some((r) => r.startsWith('FAIL')) ? '\nSOME CHECKS FAILED' : '\nALL CHECKS PASSED')
