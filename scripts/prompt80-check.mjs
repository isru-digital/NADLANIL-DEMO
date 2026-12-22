// פרומפט 80: הקרדיט של ISRU-E כשורה שקטה בזרימת העמוד, לא צף: בתחתית כל עמוד ציבורי, ובאפליקציה בתחתית תפריט הצד
// (מחשב) ובתחתית "עוד" (טלפון). בודק שהלוגו נטען, ששום סרגל לא מכסה את השורה, שלחיצה פותחת כרטיס עם וואטסאפ, טלפון
// ומייל, שהכרטיס כהה כשהעמוד כהה, שהסגירה עובדת (X, Esc, לחיצה בחוץ), ושאין גלילה אופקית. טלפון 390 ומחשב 1440,
// יום ולילה. השרת כאן מדומה, לא השרת החי.
// הרצה: node scripts/prompt80-check.mjs [תיקיית צילומים]    PART=phone,desk מריץ חלק אחד
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-80'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 900) + ']'}`)
}
const WA = 'https://api.whatsapp.com/send?phone=972527444984&text=%D7%94%D7%99%D7%99%20%D7%90%D7%99%D7%A6%D7%99%D7%A7%2C%20%D7%94%D7%92%D7%A2%D7%AA%D7%99%20%D7%93%D7%A8%D7%9A%20%D7%94%D7%A7%D7%A8%D7%93%D7%99%D7%98%20%D7%A9%D7%9C%20ISRU-E%20%D7%95%D7%A8%D7%A6%D7%99%D7%AA%D7%99%20%D7%9C%D7%93%D7%91%D7%A8%20%D7%90%D7%99%D7%AA%D7%9A'
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }
const property = { id: 'abcd2345', title: 'דירת 4 חדרים', deal_type: 'sale', category: 'home', property_type: 'דירה', city_name: 'תל אביב', neighborhood_name: 'נוה צדק', street_name: 'הרצל', floor: '3', total_floors: 6, rooms: 4, sqm: 112, price: 3450000, parking: 2, condition: 'משופצת', description: 'דירה מוארת.', urban_renewal: false, features: ['מעלית'], photos: [] }
const STAFF = { name: 'בודק לדוגמה', email: 'staff@example.com' }

async function device(vp, mode, staff = false) {
  const page = await (await browser.createBrowserContext()).newPage()
  await page.setViewport(vp)
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  await page.setRequestInterception(true)
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: CORS }).catch(() => {})
    if (staff) {
      const body = { member: null, staff: STAFF, members: [], mail: [], mailReady: true, leads: [], signups: [], total: 0 }
      const known = /^\/api\/(me|admin\/(members|leads|early-signups))$/.test(url.pathname) || url.pathname === '/api/admin/staff'
      return req.respond({ status: known ? 200 : 404, headers: CORS, contentType: 'application/json', body: JSON.stringify(url.pathname === '/api/admin/staff' ? { staff: [] } : known ? body : { error: 'לא נמצא.' }) }).catch(() => {})
    }
    const yes = url.pathname.startsWith('/api/public/property/')
    return req.respond({ status: yes ? 200 : 404, headers: CORS, contentType: 'application/json', body: JSON.stringify(yes ? { property, broker: { name: 'נועם לדוגמה', phone: '050-555-0177', office_name: '' } } : { error: 'לא נמצא.' }) }).catch(() => {})
  })
  await page.evaluateOnNewDocument((mode, staff) => {
    if (staff) localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: 't80', member: null, staff }))
    else localStorage.setItem('nadlanup-demo-v1', '1')
    localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode, until: 4e12 }))
  }, mode, staff ? STAFF : null)
  page.go = async (path) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 40 && document.querySelector('[data-credit]'), { timeout: 20000 })
    await wait(1100)
  }
  // the credit that can be seen now: where it is, what it says, and whether anything covers it
  page.mark = (scope = '') => page.evaluate((scope) => {
    const all = [...document.querySelectorAll('[data-credit]')].filter((e) => e.getClientRects().length && (!scope || e.dataset.credit === scope))
    const line = all[0]?.querySelector('.bb-line')
    if (!line) return { n: 0 }
    const img = line.querySelector('img')
    const r = line.getBoundingClientRect()
    let covered = 0
    for (let x = r.left + 8; x < r.right - 4; x += 12) for (const y of [r.top + 8, r.top + r.height / 2, r.bottom - 8]) if (!line.contains(document.elementFromPoint(x, y))) covered++
    const floats = []
    for (let e = line; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') floats.push(String(e.className))
    return {
      n: all.length, where: all[0].dataset.credit, text: line.innerText.replace(/\s+/g, ' ').trim(), logo: img.complete && img.naturalWidth > 0, src: new URL(img.src).pathname, size: img.getBoundingClientRect().width,
      h: r.height, top: Math.round(r.top), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, covered, floats,
      center: Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 3, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  }, scope)
  page.end = async () => {
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' }))
      await wait(200)
    }
  }
  page.shot = (name) => page.screenshot({ path: `${out}/${name}-${vp.width}-${mode}.png` })
  page.hasCard = () => page.$('.bb-card').then((x) => !!x)
  // the card: its words, its three links, its place and its colours
  page.card = (scope) => page.evaluate((scope) => {
    const card = document.querySelector('.bb-card')
    if (!card) return null
    const r = card.getBoundingClientRect()
    const a = document.querySelector(`[data-credit="${scope}"] .bb-line`).getBoundingClientRect()
    const lum = (c) => { const [x, y, z] = c.match(/[\d.]+/g).map(Number); return 0.2126 * x + 0.7152 * y + 0.0722 * z }
    const st = getComputedStyle(card)
    return {
      text: card.innerText.replace(/\s+/g, ' ').trim(), links: [...card.querySelectorAll('a')].map((x) => [x.getAttribute('href'), x.target, x.innerText.trim(), Math.round(x.getBoundingClientRect().height)]),
      logo: card.querySelector('img').naturalWidth > 0, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, above: r.bottom <= a.top,
      top: card.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 30)), rtl: st.direction === 'rtl', dark: lum(st.backgroundColor) < 60 && lum(st.color) > 180, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  }, scope)
  return page
}

const good = (m, where) => m.n === 1 && m.where === where && m.logo && m.src.endsWith('/isru-e-logo.png') && m.size === 22 && m.text === 'המערכת פותחה ע"י ISRU-E' && m.h >= 44 && m.inside && m.covered === 0 && m.wide <= 0
const inFlow = (m) => m.floats.length === 0

async function run(t, vp) {
  const phone = vp === PHONE
  await Promise.all([main(t, vp, 'day', phone), main(t, vp, 'night', phone)])
  await Promise.all([others(t, vp), feed(t, vp, phone)])
}

// the three main pages, by day and by night: the line, the card, and every way to close it
async function main(t, vp, mode, phone) {
  const page = await device(vp, mode)
  const m = `${t}, ${mode === 'day' ? 'יום' : 'לילה'}`
  for (const [name, path] of [['home', '/'], ['early', '/kehila/early'], ['community', '/app/community']]) {
    await page.go(path)
    const app = path.startsWith('/app')
    const scope = !app ? 'page' : phone ? 'more' : 'side'
    if (!app) await page.end()
    if (app && phone) {
      await page.shot(`${name}-feed`)
      check(`${m}, ${path}: אין קרדיט על הפיד עצמו`, (await page.mark()).n === 0)
      await page.evaluate(() => [...document.querySelectorAll('.bottom-nav button')].at(-1).click())
      await wait(600)
      await page.evaluate(() => document.querySelector('[data-credit="more"]').scrollIntoView({ block: 'end' }))
      await wait(100)
    }
    const a = await page.mark(scope)
    check(`${m}, ${path}: שורת הקרדיט ${{ page: 'בתחתית העמוד', side: 'בתחתית תפריט הצד', more: 'בתחתית "עוד"' }[scope]}, הלוגו נטען, שום דבר לא מכסה אותה, ואין גלילה אופקית`, good(a, scope) && (scope === 'more' || inFlow(a)) && (scope !== 'page' || a.center), a)
    await page.shot(`${name}-closed`)
    const line = `[data-credit="${scope}"] .bb-line`
    await page.click(line)
    await wait(350)
    const c = await page.card(scope)
    check(`${m}, ${path}: הכרטיס נפתח מעל השורה, בתוך המסך, עם הלוגו והטקסטים`, !!c && c.logo && c.inside && c.above && c.top && c.rtl && c.wide <= 0 && c.text.startsWith('פותח ע"י ISRU-E רוצים אתר, מערכת או אוטומציה לעסק?'), c)
    const dark = mode === 'night' || name === 'early'
    check(`${m}, ${path}: הכרטיס ${dark ? 'כהה, כמו העמוד' : 'בהיר, כמו העמוד'}`, c?.dark === dark, c)
    const L = c?.links ?? []
    check(`${m}, ${path}: 3 הקישורים תקינים: וואטסאפ בלשונית חדשה, tel, mailto`, L.length === 3 && L[0][0] === WA && L[0][1] === '_blank' && L[0][2] === 'וואטסאפ' && L[1][0] === 'tel:0527444984' && L[1][2] === '052-744-4984' && L[2][0] === 'mailto:info@isru.co.il' && L[2][2] === 'info@isru.co.il' && L.every((x) => x[3] >= 44), L)
    await page.shot(`${name}-open`)
    await page.click('.bb-x')
    await wait(120)
    const byX = !(await page.hasCard())
    await page.click(line)
    await wait(250)
    const again = await page.hasCard()
    await page.keyboard.press('Escape')
    await wait(120)
    const byEsc = !(await page.hasCard()) && !!(await page.$(line))
    await page.click(line)
    await wait(250)
    const third = await page.hasCard()
    await page.mouse.click(vp.width - 3, 200)
    await wait(120)
    check(`${m}, ${path}: נסגר ב-X, ב-Esc ובלחיצה בחוץ`, byX && again && byEsc && third && !(await page.hasCard()), { byX, again, byEsc, third })
  }
  check(`${m}: אין שגיאות במסך`, page.errors.length === 0, page.errors)
  await page.browserContext().close()
}

// the rest of the public pages: the line is the end of the page, above any bar that stays at the bottom
async function others(t, vp) {
  const page = await device(vp, 'day')
  for (const path of ['/kehila', '/privacy', '/kehila/login', '/kehila/join', '/join', '/join/office', '/office', '/about', '/install', '/b/demo', '/f/demo', '/agent/demo', '/p/abcd2345']) {
    await page.go(path)
    await page.end()
    if (path.startsWith('/p/')) check(`${t}, ${path}: דף הנכס נטען עם סרגל הפנייה`, !!(await page.$('.pubp-act')))
    const a = await page.mark()
    check(`${t}, ${path}: שורת הקרדיט בתחתית העמוד, לא צפה ולא מכוסה, ואין גלילה אופקית`, good(a, 'page') && inFlow(a) && a.center, a)
  }
  await page.shot('property-closed')
  check(`${t}: אין שגיאות בשאר העמודים`, page.errors.length === 0, page.errors)
  await page.browserContext().close()
  // the approvers' screen itself, with its bar at the bottom on a phone
  const admin = await device(vp, 'day', true)
  await admin.go('/kehila/admin')
  await admin.end()
  const a = await admin.mark()
  check(`${t}, /kehila/admin אחרי כניסה: השורה מעל סרגל הניהול`, !!(await admin.$('.an-tabs')) && good(a, 'page') && inFlow(a), a)
  await admin.shot('admin-closed')
  await admin.browserContext().close()
}

// inside the app nothing of the credit is over the content, on any screen
async function feed(t, vp, phone) {
  const page = await device(vp, 'day')
  for (const path of ['/app/community', '/app/chats', '/app/crm', '/app/brokers']) {
    await page.go(path)
    await page.evaluate(() => scrollTo({ top: 900, behavior: 'instant' }))
    await wait(250)
    const a = await page.mark()
    check(`${t}, ${path}: ${phone ? 'אין קרדיט על התוכן' : 'הקרדיט רק בתפריט הצד'}, ואין גלילה אופקית`, (phone ? a.n === 0 : good(a, 'side') && inFlow(a)) && (await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, a)
  }
  check(`${t}: אין שגיאות באפליקציה`, page.errors.length === 0, page.errors)
  await page.browserContext().close()
}

const parts = { phone: () => run('טלפון', PHONE), desk: () => run('מחשב', DESK) }
await Promise.all((process.env.PART?.split(',') ?? Object.keys(parts)).map(async (k) => {
  try {
    await parts[k]()
  } catch (e) {
    check(`החלק "${k}" רץ עד הסוף`, false, String(e.stack ?? e).slice(0, 700))
  }
}))
const added = readFileSync('src/components/BuiltBy.tsx', 'utf8') + readFileSync('src/styles/built-by.css', 'utf8')
check('ניסוח: בלי מקף ארוך', !/[–—]/.test(added))
check('הלוגו קל: פחות מ-60KB', statSync('public/isru-e-logo.png').size < 60000)
await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
