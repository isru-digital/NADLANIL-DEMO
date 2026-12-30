// פרומפט 111: תקרת מחיר לשכירות חודשית, כדי לתפוס אפס מיותר. מגורים עד 100,000, מסחרי עד 500,000, במכירה אין תקרה.
// מה נבדק: (1) שתי התקרות זהות בשרת ובאתר. (2) השרת האמיתי, מעל מסד בזיכרון: נכס ב-CRM, עדכון מחיר, פוסט נכס
// והקפצה עם מחיר. (3) הממשק ב-390 וב-1440, ביום ובלילה: טופס הפרסום מהפיד, טופס הנכס ב-CRM (הוספה ועריכה),
// חלון "עדכון מחיר", ייבוא מיד 2 ומילוי מהודעת וואטסאפ. Bright Data לא נקרא באמת, ושום בקשה לא יוצאת לשרת החי.
// הרצה: node --no-warnings scripts/prompt111-check.mjs [תיקייה]   PART=server,390-day,390-night,1440-day,1440-night
import puppeteer from 'puppeteer-core'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')
const limits = await import('../server/src/priceLimits.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-111'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'server,390-day,390-night,1440-day,1440-night').split(',')
let browser
guard(() => browser)
const wait = (ms) => settle(() => browser, ms)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 900) + ']'}`)
}
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }
const HOME_TEXT = 'מחיר שכירות למגורים מוגבל ל-100,000 ש"ח לחודש. כדאי לבדוק שאין אפס מיותר.'
const BIZ_TEXT = 'מחיר שכירות למסחרי מוגבל ל-500,000 ש"ח לחודש. כדאי לבדוק שאין אפס מיותר.'
// סבב 2: מחיר שיובא (יד 2 או וואטסאפ) ונמצא מעל התקרה לא ממולא, וההודעה אומרת איזה סכום נמצא
const importText = (found) => `המחיר שיובא (${found} ש"ח) גבוה מהתקרה לשכירות, ולכן לא מולא. כתבו את המחיר לחודש.`
const NO_PRICE = 'בשכירות כותבים מחיר לחודש, גדול מ-0.'

// ---------------------------------------------------------------- Bright Data, answered here (no credit is spent)
const KEY = 'bd-check-KEY-111'
const RENT_OVER = 'https://www.yad2.co.il/realestate/item/p111rentTok'
const OVER_AD = {
  token: 'p111rentTok',
  subcategoryId: 2,
  price: '1,200,000',
  address: { city: { text: 'חיפה' }, neighborhood: { text: 'נווה שאנן' }, street: { text: 'הגליל' }, house: { floor: 2 } },
  additionalDetails: { property: { text: 'דירה' }, roomsCount: 3, squareMeterBuild: 75, buildingTopFloor: 4, parkingSpacesCount: 1 },
  inProperty: { includeElevator: true },
  metaData: { description: 'דירה להשכרה, כניסה מיידית.', images: [] },
  customer: { name: 'בעל הדירה', phone: '03-5551234' },
}
const pageOf = (ad) =>
  `<!doctype html><html lang="he"><head><title>x</title></head><body><div id="__next">page</div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: { pageProps: { dehydratedState: { queries: [{ queryKey: ['item', 'x'], state: { data: ad } }] } } },
    page: '/realestate/item/[token]',
  })}</script></body></html>`
const OVER_REC = { url: RENT_OVER, final_url: RENT_OVER, page_title: 'דירה להשכרה בחיפה | יד2', markdown: 'דירה להשכרה', page_html: pageOf(OVER_AD) }
const AD_TEXT = `דירה להשכרה בחיפה
3 חדרים
75 מ"ר
1,200,000 ש"ח לחודש`
const WA_TEXT = 'להשכרה דירת 3 חדרים בחיפה, 75 מ"ר, מעלית. מחיר: 650,000 ש"ח'
const realFetch = globalThis.fetch
const bd = { calls: 0, direct: 0 }
const print = console.log
console.log = (...a) => (String(a[0]).startsWith('yad2-fetch ') ? undefined : print(...a))
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url
  if (/yad2\.co\.il/i.test(new URL(url).host)) {
    bd.direct++
    throw new Error('the check never opens Yad2')
  }
  if (!url.startsWith('https://api.brightdata.com/')) return realFetch(input, init)
  bd.calls++
  return new Response(JSON.stringify([OVER_REC]), { status: 200, headers: { 'content-type': 'application/json' } })
}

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
    BRIGHTDATA_API_KEY: KEY,
    BRIGHTDATA_POLL_MS: '60',
    BRIGHTDATA_POLL_FOR_MS: '400',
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
  const s = { db, env, rows: (t) => db.prepare(`SELECT * FROM ${t}`).all() }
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
  s.props = () => db.prepare('SELECT * FROM properties ORDER BY created_at, rowid').all()
  s.posts = () => db.prepare('SELECT * FROM community_posts ORDER BY created_at, rowid').all()
  return s
}
const A = { id: '11a0000000000001', name: 'רון לוי', phone: '050-555-0142', email: 'ron111@example.com', license: '4455667' }
const propBody = (over = {}) => ({ title: 'דירת 3 חדרים בחיפה', deal_type: 'rent', category: 'home', property_type: 'דירה', city_name: 'חיפה', neighborhood_name: 'נווה שאנן', street_name: 'הגליל', rooms: 3, sqm: 75, price: 6500, floor: '2', total_floors: 4, features: ['מעלית'], description: 'דירה מוארת', ...over })
const postBody = (over = {}) => ({ topic: 'coop', title: 'דירה להשכרה בחיפה', body: 'נכס חדש אצלי.', city: 'חיפה', neighborhood: 'נווה שאנן', street: 'הגליל', price: 6500, rooms: 3, sqm: 75, property_type: 'דירה', commission_pct: 50, show_price: true, show_image: false, tags: ['~is=property', '~deal=rent'], ...over })
const signed = async () => {
  const s = makeServer()
  s.member(A)
  return { s, token: await s.signIn(A.email) }
}

// ================================================================ the two numbers, and the server alone
async function serverPart() {
  const site = readFileSync('src/config/priceLimits.ts', 'utf8')
  const server = readFileSync('server/src/priceLimits.js', 'utf8')
  const two = (text) => text.match(/RENT_MAX[^=]*=\s*\{\s*home:\s*([\d_]+),\s*business:\s*([\d_]+)\s*\}/)?.slice(1).map((n) => Number(n.replaceAll('_', '')))
  check('קבוע: שתי התקרות זהות בשרת ובאתר (100,000 למגורים, 500,000 למסחרי)', JSON.stringify(two(site)) === '[100000,500000]' && JSON.stringify(two(server)) === '[100000,500000]' && limits.RENT_MAX.home === 100000 && limits.RENT_MAX.business === 500000, [two(site), two(server)])
  const said = (text) => [...text.matchAll(/מחיר שכירות \$\{[^}]+\} מוגבל ל-\$\{[^`]+\} ש"ח לחודש\. כדאי לבדוק שאין אפס מיותר\./g)].length
  check('קבוע: נוסח ההודעה זהה בשרת ובאתר, ובשרת הוא יוצא בדיוק כמו שנדרש', said(site) === 1 && said(server) === 1 && limits.rentLimitText('home') === HOME_TEXT && limits.rentLimitText('business') === BIZ_TEXT, [limits.rentLimitText('home'), limits.rentLimitText('business')])
  const users = ['src/green/PriceCoop.tsx', 'src/green/PropertyFields.tsx', 'src/crm/Yad2Import.tsx', 'src/crm/PriceUpdate.tsx', 'src/community/EditMine.tsx', 'src/crm/yad2Pull.ts', 'src/green/GreenActions.tsx']
  check('קבוע: כל הטפסים קוראים את התקרה מ-src/config/priceLimits.ts, והשרת מ-server/src/priceLimits.js', users.every((f) => readFileSync(f, 'utf8').includes("config/priceLimits'")) && ['server/src/crm.js', 'server/src/community.js'].every((f) => readFileSync(f, 'utf8').includes("from './priceLimits.js'")))

  const { s, token } = await signed()
  const mk = (over) => s.call('/api/crm/properties', { method: 'POST', token, body: propBody(over) })
  const ok100 = await mk({ price: 100000 })
  const no100 = await mk({ price: 100001 })
  check('שרת, CRM: שכירות מגורים ב-100,000 נשמרת', ok100.status === 201 && ok100.data.property.price === 100000, [ok100.status, ok100.data])
  check('שרת, CRM: שכירות מגורים ב-100,001 נדחית ב-400 עם ההודעה בעברית', no100.status === 400 && no100.data.error === HOME_TEXT && no100.data.fields?.price === HOME_TEXT, [no100.status, no100.data])
  const ok500 = await mk({ category: 'business', property_type: 'משרד', price: 500000 })
  const no500 = await mk({ category: 'business', property_type: 'משרד', price: 500001 })
  const noOffice = await mk({ category: 'office', property_type: 'משרד', price: 500001 })
  check('שרת, CRM: שכירות מסחרית ב-500,000 נשמרת, וב-500,001 נדחית (גם בקטגוריה office)', ok500.status === 201 && no500.status === 400 && no500.data.error === BIZ_TEXT && noOffice.status === 400 && noOffice.data.error === BIZ_TEXT, [ok500.status, no500.status, no500.data, noOffice.status])
  const sale = await mk({ deal_type: 'sale', price: 5000000 })
  const saleFree = await mk({ deal_type: 'sale', price: 0 })
  check('שרת, CRM: מכירה ב-5,000,000 נשמרת, ומכירה בלי מחיר נשמרת כמו קודם', sale.status === 201 && sale.data.property.price === 5000000 && saleFree.status === 201, [sale.status, saleFree.status, saleFree.data])
  const zero = await mk({ price: 0 })
  const minus = await mk({ price: -5 })
  check('שרת, CRM: שכירות במחיר 0 שנכתב במפורש או במחיר שלילי נדחית ב-400 עם הודעה בעברית', zero.status === 400 && zero.data.fields?.price === NO_PRICE && zero.data.error === NO_PRICE && minus.status === 400 && /[א-ת]/.test(minus.data.error), [zero.status, zero.data, minus.status, minus.data])
  // סבב 2: כרטיס ב-CRM יכול להיות שכירות בלי מחיר, בדיוק כמו מכירה
  const none = await mk({ price: undefined })
  const nul = await mk({ price: null })
  check('שרת, CRM: נכס שכירות בלי מחיר (שדה ריק) נשמר, כמו במכירה', none.status === 201 && none.data.property.price === 0 && none.data.property.deal_type === 'rent' && nul.status === 201 && nul.data.property.price === 0, [none.status, none.data, nul.status])
  check('שרת, CRM: שום נכס שנדחה לא נכתב למסד', s.props().length === 6 && s.props().every((p) => p.deal_type === 'sale' || (p.price >= 0 && p.price <= (p.category === 'home' ? 100000 : 500000))), s.props().map((p) => [p.deal_type, p.category, p.price]))

  // the form's own save (PUT) and the harder one of a pasted ad (PATCH)
  const rentId = ok100.data.property.id
  const saleId = sale.data.property.id
  const put = (id, body, method = 'PUT') => s.call(`/api/crm/properties/${id}`, { method, token, body })
  const p1 = await put(rentId, { price: 100001 })
  const p2 = await put(rentId, { price: 0 })
  const p3 = await put(rentId, { price: 150000 }, 'PATCH')
  const p4 = await put(saleId, { deal_type: 'rent' })
  const p5 = await put(rentId, { category: 'business', price: 150000 })
  const p6 = await put(rentId, { category: 'home' })
  check('שרת, CRM: עדכון מחיר השכירות מעל התקרה או ל-0 נדחה (PUT ו-PATCH), והמחיר במסד לא זז', p1.status === 400 && p1.data.error === HOME_TEXT && p2.status === 400 && p3.status === 400 && p3.data.fields?.price === HOME_TEXT, [p1.status, p1.data, p2.status, p3.status, p3.data])
  check('שרת, CRM: מעבר ממכירה לשכירות עם מחיר של מכירה נדחה, מעבר למסחרי עם 150,000 עובר, וחזרה למגורים באותו מחיר נדחית', p4.status === 400 && p4.data.error === HOME_TEXT && p5.status === 200 && p5.data.property.price === 150000 && p6.status === 400 && p6.data.error === HOME_TEXT, [p4.status, p5.status, p6.status, p6.data])
  const n1p = await put(none.data.property.id, { price: null, description: 'עדיין בלי מחיר' })
  const n2p = await put(saleFree.data.property.id, { deal_type: 'rent' })
  const n3p = await put(none.data.property.id, { price: 0 })
  const n4p = await put(nul.data.property.id, { price: 7200 })
  check('שרת, CRM: עריכה של שכירות בלי מחיר נשמרת, מכירה בלי מחיר הופכת לשכירות בלי מחיר, 0 מפורש נדחה, ומחיר תקין נשמר', n1p.status === 200 && n1p.data.property.price === 0 && n2p.status === 200 && n3p.status === 400 && n3p.data.error === NO_PRICE && n4p.status === 200 && n4p.data.property.price === 7200, [n1p.status, n1p.data, n2p.status, n3p.status, n3p.data, n4p.status])
  // a property from before the ceiling: it is not changed, a save that does not touch its price passes, and a save that does must fix it
  s.db.prepare("UPDATE properties SET category = 'home', price = 250000 WHERE id = ?").run(rentId)
  const o1 = await put(rentId, { status: 'tour' })
  const o2 = await put(rentId, { description: 'תיאור חדש', price: 250000 })
  const o3 = await put(rentId, { price: 9500 })
  check('שרת, CRM: נכס ישן מעל התקרה: שינוי שלב עובר, שמירה שנושאת את המחיר הישן נדחית, ומחיר מתוקן נשמר', o1.status === 200 && o2.status === 400 && o2.data.error === HOME_TEXT && o3.status === 200 && o3.data.property.price === 9500, [o1.status, o2.status, o2.data, o3.status])

  // "עדכון מחיר"
  const price = (id, n) => s.call(`/api/crm/properties/${id}/price`, { method: 'POST', token, body: { price: n } })
  const r1 = await price(rentId, 100001)
  const r2 = await price(rentId, 100000)
  const r3 = await price(ok500.data.property.id, 500001)
  const r4 = await price(saleId, 5500000)
  check('שרת, עדכון מחיר: שכירות מגורים 100,001 נדחית ו-100,000 עוברת, מסחרי 500,001 נדחה, ומכירה ב-5,500,000 עוברת', r1.status === 400 && r1.data.code === 'rent_limit' && r1.data.error === HOME_TEXT && r2.status === 200 && r3.status === 400 && r3.data.error === BIZ_TEXT && r4.status === 200, [r1.status, r1.data, r2.status, r3.status, r3.data, r4.status])

  // a post of a property
  const post = (over) => s.call('/api/community/posts', { method: 'POST', token, body: postBody(over) })
  const a1 = await post({ price: 100000 })
  const a2 = await post({ price: 100001 })
  const b1 = await post({ price: 500000, tags: ['~is=property', '~deal=rent', '~group=business'], property_type: 'משרד' })
  const b2 = await post({ price: 500001, tags: ['~is=property', '~deal=rent', '~group=business'], property_type: 'משרד' })
  const c1 = await post({ price: 5000000, tags: ['~is=property'] })
  const z1 = await post({ price: 0 })
  const z2 = await post({ price: null })
  const sr = await post({ price: 900000, tags: ['~is=search', '~deal=rent'], topic: 'seeking' })
  check('שרת, פוסט נכס: שכירות מגורים 100,000 עוברת ו-100,001 נדחית ב-400 בעברית', a1.status === 201 && a2.status === 400 && a2.data.error === HOME_TEXT && a2.data.fields?.price === HOME_TEXT, [a1.status, a1.data, a2.status, a2.data])
  check('שרת, פוסט נכס: מסחרי 500,000 עובר ו-500,001 נדחה, ומכירה ב-5,000,000 עוברת', b1.status === 201 && b2.status === 400 && b2.data.error === BIZ_TEXT && c1.status === 201, [b1.status, b2.status, b2.data, c1.status, c1.data])
  const z3 = await post({ price: undefined })
  check('שרת, פוסט נכס: שכירות במחיר 0 או בלי מחיר נדחית (בפוסט המחיר חובה)', z1.status === 400 && z2.status === 400 && z3.status === 400 && z1.data.fields?.price === NO_PRICE && z2.data.error === NO_PRICE, [z1.status, z1.data, z2.status, z3.status])
  check('שרת: בקשת חיפוש של שוכר (לא נכס) לא נבדקת מול התקרה', sr.status === 201, [sr.status, sr.data])
  const postId = a1.data.post.id
  const e1 = await s.call(`/api/community/posts/${postId}`, { method: 'PATCH', token, body: { price: 100001 } })
  const e1b = e1.status === 404 || e1.status === 405 ? await s.call(`/api/community/posts/${postId}`, { method: 'PUT', token, body: { price: 100001 } }) : e1
  const bump = await s.call(`/api/community/posts/${postId}/bump`, { method: 'POST', token, body: { price: 100001 } })
  check('שרת, פוסט נכס: עריכה והקפצה עם מחיר מעל התקרה נדחות, והמחיר בפוסט לא זז', e1b.status === 400 && e1b.data.error === HOME_TEXT && bump.status === 400 && bump.data.code === 'rent_limit' && s.posts().find((p) => p.id === postId).price === 100000, [e1b.status, e1b.data, bump.status, bump.data])
  check('שרת: שום פוסט שנדחה לא נכתב למסד', s.posts().length === 4, s.posts().map((p) => [p.tags_json, p.price]))
}

// ================================================================ the screens
async function device(s, { token, vp, mode }) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  page.errors = []
  page.calls = []
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  page.on('dialog', (d) => {
    page.errors.push('dialog: ' + d.message())
    void d.dismiss()
  })
  await page.setRequestInterception(true)
  page.on('request', async (req) => {
    const url = new URL(req.url())
    if (/yad2\.co\.il/i.test(url.host)) return req.abort().catch(() => {})
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    const method = req.method()
    if (method !== 'OPTIONS') page.calls.push({ method, path: url.pathname, body: req.postData() ?? '' })
    const res = await s.fetch(new Request(req.url(), { method, headers: req.headers(), ...(req.postData() ? { body: req.postData() } : {}) }))
    const headers = {}
    res.headers.forEach((v, k) => (headers[k] = v))
    return req.respond({ status: res.status, headers, body: await res.text() }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: o.token, member: o.me, staff: null }))
    localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
  }, { mode, token, me: { ...A, work: 'solo', office_name: '', cities: ['חיפה'], areas: '', status: 'approved', license_status: '', registry_name: '' } })
  page.go = async (path, ms = 1500) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
    await wait(ms)
  }
  page.sideways = () =>
    page.evaluate(() => {
      const modal = document.querySelector('.modal')
      return Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, modal ? modal.scrollWidth - modal.clientWidth : 0)
    })
  page.tap = async (sel) => {
    await page.waitForSelector(sel, { visible: true, timeout: 10000 })
    await page.$eval(sel, (e) => e.click())
    await wait(250)
  }
  const write = (el, v, asPaste) => {
    if (asPaste) el.dispatchEvent(new Event('paste', { bubbles: true }))
    Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  page.type2 = async (sel, v) => {
    await page.waitForSelector(sel, { timeout: 10000 })
    await page.$eval(sel, write, v, false)
    await wait(200)
  }
  page.paste = (v) => page.$eval('[data-smart]', write, v, true)
  /** the price box of the shared form: what it holds, what it says, and whether the button that saves is off */
  page.box = (go) =>
    page.evaluate((goSel) => {
      const f = document.querySelector('.ga [data-f="price-field"]')
      const err = f?.querySelector('[data-err="rent-price"]')
      const b = [...document.querySelectorAll(goSel)].find((e) => e.getClientRects().length)
      const r = err?.getBoundingClientRect()
      const box = f?.getBoundingClientRect()
      return { hint: f?.querySelector('[data-f="price"]')?.placeholder ?? null, value: f?.querySelector('[data-f="price"]')?.value ?? null, note: err?.innerText.trim() ?? '', kind: f?.dataset.priceWrong ?? '', under: !!r && !!box && r.top > f.querySelector('[data-price-box]').getBoundingClientRect().bottom - 1, inside: !r || (r.left >= 0 && r.right <= window.innerWidth + 1), off: b ? b.disabled : null, label: f?.querySelector('label')?.innerText.trim() }
    }, go)
  page.show = async (sel, name) => {
    for (let i = 0; i < 2; i++) {
      await page.$eval(sel, (e) => e.scrollIntoView({ block: 'center' })).catch(() => {})
      await wait(300)
    }
    await page.screenshot({ path: `${out}/${name}.png` })
  }
  return page
}
const GO = '.ga .ga-go'
const openFeedForm = async (page) => {
  await page.go('/app/community', 2200)
  await page.evaluate(() => [...document.querySelectorAll('[data-act="banner-add"], [data-act="add-property"]')].find((e) => e.getClientRects().length)?.click())
  await page.waitForSelector('.ga[data-form="new-property"]', { visible: true, timeout: 10000 })
  await wait(500)
}
const until = async (fn, ms = 6000) => {
  const end = Date.now() + ms
  for (;;) {
    const v = await fn()
    if (v || Date.now() > end) return v
    await sleep(150)
  }
}

async function screens(tag, vp, mode) {
  const T = (name) => `${tag}: ${name}`
  const { s, token } = await signed()
  // two properties are already there: a plain rent, and one from before the ceiling (written straight into the database)
  const plain = (await s.call('/api/crm/properties', { method: 'POST', token, body: propBody({ title: 'דירת 3 חדרים בנווה שאנן' }) })).data.property
  const old = (await s.call('/api/crm/properties', { method: 'POST', token, body: propBody({ title: 'דירת 4 חדרים בכרמל', neighborhood_name: 'כרמל מערבי', street_name: 'הנשיא', rooms: 4, price: 25000 }) })).data.property
  s.db.prepare('UPDATE properties SET price = 250000 WHERE id = ?').run(old.id)
  // round 2: and a rent that has no price at all, which a card of the CRM may be
  const blank = (await s.call('/api/crm/properties', { method: 'POST', token, body: propBody({ title: 'דירת 2 חדרים ברמות רמז', neighborhood_name: 'רמות רמז', street_name: 'זלמן שניאור', rooms: 2, price: null }) })).data.property
  // and a sale with no price: its card says "לא נקבע מחיר" too
  await s.call('/api/crm/properties', { method: 'POST', token, body: propBody({ title: 'דירת 5 חדרים בדניה', deal_type: 'sale', neighborhood_name: 'דניה', street_name: 'ליבריה', rooms: 5, price: null }) })

  // ------------------------------------------------------------ the form that publishes from the feed
  const page = await device(s, { token, vp, mode })
  await openFeedForm(page)
  await page.tap('.ga [data-cat="home"]')
  await page.tap('.ga [data-deal="rent"]')
  const f00 = await page.box(GO)
  check(T('פיד: בשדה ריק הדוגמה כתובה "למשל 6,500" ולא כמספר לבד'), f00.value === '' && f00.hint === 'למשל 6,500', f00)
  await page.type2('.ga [data-f="price"]', '100000')
  const f0 = await page.box(GO)
  check(T('פיד: שכירות מגורים ב-100,000: אין הודעה והכפתור פעיל'), f0.value === '100,000' && !f0.note && f0.off === false && f0.label === 'מחיר לחודש', f0)
  await page.type2('.ga [data-f="price"]', '100001')
  const f1 = await page.box(GO)
  check(T('פיד: 100,001: ההודעה מתחת לשדה, מה שהוקלד נשאר, והכפתור מושבת'), f1.note === HOME_TEXT && f1.value === '100,001' && f1.under && f1.inside && f1.off === true && f1.kind === 'limit', f1)
  check(T('פיד: מצב התצוגה נכון ואין גלילה לצדדים'), (await page.evaluate(() => document.documentElement.dataset.mode)) === mode && (await page.sideways()) <= 0, await page.sideways())
  await page.show('.ga [data-f="price-field"]', `${tag}-1-feed-limit`)
  await page.tap('.ga [data-cat="business"]')
  const f2 = await page.box(GO)
  check(T('פיד: מעבר למסחרי: ההודעה נעלמת מיד (100,001 מתחת ל-500,000)'), !f2.note && f2.off === false && f2.value === '100,001', f2)
  await page.type2('.ga [data-f="price"]', '500001')
  const f3 = await page.box(GO)
  await page.type2('.ga [data-f="price"]', '500000')
  const f4 = await page.box(GO)
  check(T('פיד: מסחרי: 500,001 נדחה עם ההודעה של 500,000, ו-500,000 עובר'), f3.note === BIZ_TEXT && f3.off === true && !f4.note && f4.off === false, [f3, f4])
  await page.tap('.ga [data-cat="home"]')
  const f5 = await page.box(GO)
  check(T('פיד: חזרה למגורים עם 500,000: ההודעה של מגורים מופיעה מיד'), f5.note === HOME_TEXT && f5.off === true && f5.value === '500,000', f5)
  await page.tap('.ga [data-deal="sale"]')
  await page.type2('.ga [data-f="price"]', '5000000')
  const f6 = await page.box(GO)
  check(T('פיד: מכירה ב-5,000,000: אין הודעה והכפתור פעיל'), !f6.note && f6.off === false && f6.value === '5,000,000' && f6.label === 'מחיר', f6)
  await page.tap('.ga [data-deal="rent"]')
  const f7 = await page.box(GO)
  await page.tap('.ga [data-deal="sale"]')
  const f8 = await page.box(GO)
  check(T('פיד: החלפה בין מכירה לשכירות מעדכנת את ההודעה מיד, לשני הכיוונים'), f7.note === HOME_TEXT && f7.off === true && !f8.note && f8.off === false, [f7, f8])
  // a rent with no price at all: the button is on, and a press says what is missing
  await page.tap('.ga [data-deal="rent"]')
  await page.type2('.ga [data-f="price"]', '')
  const f9 = await page.box(GO)
  await page.tap(GO)
  await wait(500)
  const f10 = await page.box(GO)
  check(T('פיד: שכירות בלי מחיר: לחיצה על "שמירה ופרסום" לא שומרת ולא מפרסמת, ונכתב שצריך מחיר לחודש'), !f9.note && f9.off === false && f10.note === NO_PRICE && f10.kind === 'empty' && s.props().length === 4 && s.posts().length === 0, [f9, f10, s.props().length])

  // "ייבוא מיד 2" inside the form: the ad's rent is 1,200,000
  await page.tap('[data-act="from-yad2"]')
  await page.type2('[data-f="y2-link"]', RENT_OVER)
  await page.tap('[data-act="y2-go"]')
  await page.waitForSelector('[data-ad-done]', { visible: true, timeout: 9000 }).catch(() => {})
  await wait(900)
  const y = await page.box(GO)
  const filled = await page.evaluate(() => ({ deal: document.querySelector('.ga [data-deal][aria-pressed="true"]')?.dataset.deal, cat: document.querySelector('.ga [data-cat][aria-pressed="true"]')?.dataset.cat, text: document.querySelector('.ga')?.innerText ?? '', sqm: document.querySelector('.ga [data-f="sqm"]')?.value ?? null }))
  check(T('ייבוא מיד 2 (פיד): מחיר חריג לא ממולא: השדה ריק, ההודעה אומרת את הסכום שנמצא והכפתור מושבת'), y.value === '' && y.note === importText('1,200,000') && y.off === true && y.kind === 'import' && y.under && y.inside, y)
  check(T('ייבוא מיד 2 (פיד): בשדה שהתרוקן אין מספר לדוגמה, רק "מחיר לחודש"'), y.hint === 'מחיר לחודש' && !/\d/.test(y.hint), y.hint)
  check(T('ייבוא מיד 2 (פיד): שאר הפרטים מולאו כרגיל (שכירות, מגורים, חיפה, נווה שאנן)'), filled.deal === 'rent' && filled.cat === 'home' && filled.text.includes('חיפה') && filled.text.includes('נווה שאנן'), { ...filled, text: filled.text.slice(0, 300) })
  await page.show('.ga [data-f="price-field"]', `${tag}-3-import-empty`)
  await page.type2('.ga [data-f="price"]', '12000')
  const y2 = await page.box(GO)
  check(T('ייבוא מיד 2 (פיד): אחרי הקלדת מחיר תקין ההודעה נעלמת והכפתור חוזר'), !y2.note && y2.off === false && y2.value === '12,000' && y2.kind === '', y2)
  await page.show('.ga [data-f="price-field"]', `${tag}-4-import-fixed`)
  await page.type2('.ga [data-f="price"]', '')
  const y3 = await page.box(GO)
  check(T('ייבוא מיד 2 (פיד): אחרי מחיקת המחיר הודעת הייבוא לא חוזרת, והדוגמה היא "למשל 6,500"'), !y3.note && y3.hint === 'למשל 6,500', y3)
  check(T('פיד: אין שגיאות בדף'), page.errors.length === 0, page.errors)
  await page.browserContext().close()

  // "למלא מהודעת וואטסאפ": the message says 650,000 a month
  const wa = await device(s, { token, vp, mode })
  await openFeedForm(wa)
  await wa.tap('.ga .ga-from-wa:not([data-act])')
  await wa.type2('.ga [data-panel="whatsapp"] textarea', WA_TEXT)
  await wa.tap('.ga [data-panel="whatsapp"] .ga-paste-row .btn-gold')
  await wait(700)
  const w = await wa.box(GO)
  const wf = await wa.evaluate(() => ({ deal: document.querySelector('.ga [data-deal][aria-pressed="true"]')?.dataset.deal, text: document.querySelector('.ga')?.innerText ?? '' }))
  check(T('וואטסאפ: מחיר שכירות חריג לא ממולא: השדה ריק וההודעה מוצגת, ושאר הפרטים מולאו'), w.value === '' && w.note === importText('650,000') && w.hint === 'מחיר לחודש' && w.off === true && wf.deal === 'rent' && wf.text.includes('חיפה'), [w, wf.deal])
  check(T('וואטסאפ: אין שגיאות בדף'), wa.errors.length === 0, wa.errors)
  await wa.browserContext().close()

  // ------------------------------------------------------------ the CRM
  const crm = await device(s, { token, vp, mode })
  await crm.go('/app/crm?v=properties', 2200)
  await crm.tap('[data-act="new-card"]')
  await crm.waitForSelector('.ga[data-form="new-property"]', { visible: true, timeout: 10000 })
  await wait(400)
  await crm.tap('.ga [data-cat="home"]')
  await crm.tap('.ga [data-deal="rent"]')
  await crm.type2('.ga [data-f="price"]', '100001')
  const c1 = await crm.box(GO)
  check(T('CRM, נכס חדש: 100,001 בשכירות מגורים: ההודעה מתחת לשדה, הסכום נשאר והשמירה מושבתת'), c1.note === HOME_TEXT && c1.value === '100,001' && c1.under && c1.inside && c1.off === true, c1)
  check(T('CRM: אין גלילה לצדדים'), (await crm.sideways()) <= 0, await crm.sideways())
  await crm.show('.ga [data-f="price-field"]', `${tag}-2-crm-limit`)
  await crm.type2('.ga [data-f="price"]', '100000')
  const c2 = await crm.box(GO)
  await crm.tap('.ga [data-deal="sale"]')
  await crm.type2('.ga [data-f="price"]', '5000000')
  const c3 = await crm.box(GO)
  check(T('CRM, נכס חדש: 100,000 עובר, ומכירה ב-5,000,000 עוברת'), !c2.note && c2.off === false && !c3.note && c3.off === false, [c2, c3])
  await crm.tap('.modal-head .icon-btn')
  await wait(500)

  // the property from before the ceiling: it opens, and it is not saved until its price is fixed
  const SAVE = '.ga [data-act="save-edit"]'
  await crm.go('/app/crm?v=properties', 2200)
  const cardOf = (title) => crm.evaluate((t) => [...document.querySelectorAll('[data-card]')].find((c) => c.innerText.includes(t))?.dataset.card ?? '', title)
  const oldCard = await cardOf('כרמל')
  await crm.tap(`[data-card="${oldCard}"] [data-act="edit-property"]`)
  await crm.waitForSelector('.ga[data-form="edit-property"]', { visible: true, timeout: 10000 })
  await wait(600)
  const e1 = await crm.box(SAVE)
  check(T('CRM, עריכה: נכס קיים מעל התקרה נפתח עם המחיר שלו, ההודעה מוצגת והשמירה מושבתת'), !!oldCard && e1.value === '250,000' && e1.note === HOME_TEXT && e1.off === true, [oldCard, e1])
  await crm.type2('.ga [data-f="price"]', '9500')
  const e2 = await crm.box(SAVE)
  await crm.tap(SAVE)
  const fixed = await until(() => s.props().find((p) => p.id === old.id)?.price === 9500)
  check(T('CRM, עריכה: אחרי תיקון המחיר השמירה פעילה והנכס נשמר בשרת'), !e2.note && e2.off === false && !!fixed, [e2, s.props().find((p) => p.id === old.id)?.price])

  // round 2: a card of the CRM may be a rent with no price. Edit: the price is cleared and the card is saved
  await crm.go('/app/crm?v=properties', 2200)
  await crm.tap(`[data-card="${await cardOf('כרמל')}"] [data-act="edit-property"]`)
  await crm.waitForSelector('.ga[data-form="edit-property"]', { visible: true, timeout: 10000 })
  await wait(600)
  await crm.tap('.ga [data-act="price-clear"]')
  const n1 = await crm.box(SAVE)
  await crm.tap(SAVE)
  const cleared = await until(() => s.props().find((p) => p.id === old.id)?.price === 0)
  check(T('CRM, עריכה: שכירות עם שדה מחיר ריק: אין הודעה, השמירה פעילה והנכס נשמר בשרת בלי מחיר'), n1.value === '' && !n1.note && n1.off === false && !!cleared && s.props().find((p) => p.id === old.id)?.deal_type === 'rent', [n1, s.props().find((p) => p.id === old.id)?.price])


  // "עדכון מחיר"
  await crm.go('/app/crm?v=properties', 2200)
  const plainCard = await cardOf('נווה שאנן')
  await crm.tap(`[data-card="${plainCard}"] [data-act="update-price"]`)
  await crm.waitForSelector('[data-price-window]', { visible: true, timeout: 10000 })
  await wait(400)
  const win = () =>
    crm.evaluate(() => {
      const w = document.querySelector('[data-price-window]')
      return { value: w?.querySelector('[data-f="new-price"]')?.value, note: w?.querySelector('[data-err="rent-price"]')?.innerText.trim() ?? '', off: w?.querySelector('[data-act="save-price"]')?.disabled }
    })
  await crm.type2('[data-f="new-price"]', '100001')
  const u1 = await win()
  await crm.type2('[data-f="new-price"]', '100000')
  const u2 = await win()
  check(T('עדכון מחיר: 100,001 מציג את ההודעה ומשבית את הכפתור, ו-100,000 תקין'), u1.note === HOME_TEXT && u1.off === true && u1.value === '100,001' && !u2.note && u2.off === false, [u1, u2])
  await crm.tap('[data-act="save-price"]')
  const repriced = await until(() => s.props().find((p) => p.id === plain.id)?.price === 100000)
  check(T('עדכון מחיר: 100,000 נשמר בשרת'), !!repriced, s.props().find((p) => p.id === plain.id)?.price)

  // a new card: the ad fills it (its price is left out), the price is written and deleted, and the card is saved with none
  await crm.go('/app/crm?v=properties', 2200)
  const before = s.props().length
  await crm.tap('[data-act="new-card"]')
  await crm.waitForSelector('.ga[data-form="new-property"]', { visible: true, timeout: 10000 })
  await wait(400)
  await crm.tap('[data-act="from-yad2"]')
  await crm.type2('[data-f="y2-link"]', RENT_OVER)
  await crm.tap('[data-act="y2-go"]')
  await crm.waitForSelector('[data-ad-done]', { visible: true, timeout: 9000 }).catch(() => {})
  await wait(900)
  await crm.evaluate(() => document.querySelector('.ga [data-f="coop"] button')?.click())
  await wait(300)
  const n2 = await crm.box(GO)
  await crm.show('.ga [data-f="price-field"]', `${tag}-5-crm-rent-no-price`)
  await crm.tap(GO)
  const added = await until(() => s.props().length === before + 1 && s.props().at(-1))
  check(T('CRM, נכס חדש אחרי ייבוא חריג: הודעת הייבוא מוצגת, כפתור השמירה פתוח מיד, והנכס נשמר בשרת בלי מחיר ובלי פרסום לפיד'), n2.note === importText('1,200,000') && n2.hint === 'מחיר לחודש' && n2.off === false && n2.value === '' && !!added && added.deal_type === 'rent' && added.price === 0 && added.city_name === 'חיפה' && s.posts().length === 0, [n2, added && [added.deal_type, added.price, added.city_name], s.posts().length])
  check(T('CRM, נכס חדש: הבקשה לשרת לא נושאת מחיר 0 (ריק נשלח כריק)'), crm.calls.filter((c) => c.method === 'POST' && c.path === '/api/crm/properties').every((c) => JSON.parse(c.body).price === null), crm.calls.filter((c) => c.path === '/api/crm/properties').map((c) => c.body.slice(0, 200)))
  await wait(900)
  await crm.go('/app/crm?v=properties', 2200)
  const newCard = added ? await crm.evaluate((id) => [...document.querySelectorAll('[data-card]')].find((c) => c.dataset.card === id || c.dataset.row === id)?.dataset.card ?? '', added.id) : ''
  const shown = await crm.evaluate((c) => document.querySelector(`[data-card="${c}"] .kan-price`)?.innerText.replace(/\s+/g, ' ').trim() ?? '', await cardOf('רמות רמז'))
  check(T('CRM: כרטיס שכירות בלי מחיר כותב "לא נקבע מחיר" ולא "0 ₪ לחודש"'), shown.includes('לא נקבע מחיר') && !/\b0\s*₪/.test(shown), shown)
  const shownSale = await crm.evaluate((c) => document.querySelector(`[data-card="${c}"] .kan-price`)?.innerText.replace(/\s+/g, ' ').trim() ?? '', await cardOf('דניה'))
  check(T('CRM: כרטיס מכירה בלי מחיר כותב "לא נקבע מחיר" ולא "0 ₪"'), shownSale.includes('לא נקבע מחיר') && !/\b0\s*₪/.test(shownSale), shownSale)
  const zeros = await crm.evaluate(() => [...document.querySelectorAll('[data-card] .kan-price')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter((t) => /(^|\s)0\s*₪/.test(t)))
  check(T('CRM: אף כרטיס נכס לא מציג "0 ₪"'), zeros.length === 0, zeros)
  await crm.show('[data-card] .kan-price', `${tag}-6-crm-saved-no-price`)

  // the same card is not put up in the feed and not sent to a buyer until it has a price
  const blankCard = await cardOf('רמות רמז')
  const held = async (openSel, goSel) => {
    await crm.evaluate((c, o) => document.querySelector(`[data-card="${c}"] ${o}`)?.click(), blankCard, openSel)
    await crm.waitForSelector(goSel, { visible: true, timeout: 8000 }).catch(() => {})
    await wait(500)
    const r = await crm.evaluate((g) => {
      const b = document.querySelector(g)
      const e = b?.closest('.modal')?.querySelector('[data-err="rent-price"]')
      return { off: b ? b.disabled : null, note: e?.innerText.trim() ?? '', wide: Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, 0) }
    }, goSel)
    await crm.tap('.modal-head .icon-btn')
    await wait(400)
    return r
  }
  const h1 = await held('.kan-publish', '[data-act="publish-go"]')
  check(T('CRM, פרסום בקהילה: שכירות בלי מחיר לא מתפרסמת: ההודעה מוצגת והכפתור מושבת'), !!blankCard && h1.off === true && h1.note.startsWith(NO_PRICE) && h1.wide === 0 && s.posts().length === 0, [blankCard, h1])
  const h2 = await held('[data-act="send-to-buyer"]', '[data-act="open-whatsapp"]')
  check(T('CRM, שליחה לקונה: שכירות בלי מחיר לא נשלחת: ההודעה מוצגת והכפתורים מושבתים'), h2.off === true && h2.note.startsWith(NO_PRICE) && h2.wide === 0, h2)

  // "ייבוא מיד 2" of the CRM, from pasted words: 1,200,000 a month
  await crm.go('/app/crm?v=properties', 2200)
  await crm.tap('[data-act="yad2-import"]')
  await crm.waitForSelector('[data-yad2-import][data-step="paste"]', { visible: true, timeout: 10000 })
  await wait(450)
  await crm.paste(AD_TEXT)
  await crm.waitForSelector('[data-yad2-import] [data-form]', { timeout: 6000 }).catch(() => {})
  await wait(700)
  const imp = () =>
    crm.evaluate(() => {
      const w = document.querySelector('[data-yad2-import]')
      const v = (k) => w?.querySelector(`[data-form] [data-f="${k}"]`)?.value ?? null
      return { hint: w?.querySelector('[data-form] [data-f="price"]')?.placeholder ?? null, price: v('price'), city: v('city'), rooms: v('rooms'), sqm: v('sqm'), deal: w?.querySelector('[data-form] [data-deal][aria-pressed="true"]')?.dataset.deal, note: w?.querySelector('[data-err="rent-price"]')?.innerText.trim() ?? '', off: w?.querySelector('[data-act="save"]')?.disabled, head: w?.querySelector('[data-noprice]')?.innerText.trim() ?? '' }
    })
  const i1 = await imp()
  check(T('ייבוא מיד 2 (CRM): מחיר חריג לא ממולא: השדה ריק, ההודעה אומרת את הסכום שנמצא, והשמירה פתוחה מיד (ב-CRM מותר בלי מחיר)'), i1.price === '' && i1.note === importText('1,200,000') && i1.hint === 'מחיר לחודש' && i1.off === false, i1)
  await crm.type2('[data-yad2-import] [data-form] [data-f="price"]', '1200000')
  const i1b = await imp()
  check(T('ייבוא מיד 2 (CRM): מחיר מעל התקרה שהוקלד ביד עדיין חוסם את השמירה'), i1b.note === HOME_TEXT && i1b.off === true, i1b)
  await crm.type2('[data-yad2-import] [data-form] [data-f="price"]', '')
  check(T('ייבוא מיד 2 (CRM): שאר השדות מולאו כרגיל (שכירות, חיפה, 3 חדרים, 75 מ"ר)'), i1.deal === 'rent' && i1.city === 'חיפה' && Number(i1.rooms) === 3 && Number(i1.sqm) === 75, i1)
  check(T('ייבוא מיד 2 (CRM): אין גלילה לצדדים'), (await crm.sideways()) <= 0, await crm.sideways())
  await crm.show('[data-yad2-import] [data-field="price"]', `${tag}-3-import-empty-crm`)
  await crm.tap('[data-yad2-import] [data-form] [data-deal="sale"]')
  const i2 = await imp()
  await crm.tap('[data-yad2-import] [data-form] [data-deal="rent"]')
  await crm.type2('[data-yad2-import] [data-form] [data-f="price"]', '8000')
  const i3 = await imp()
  await crm.type2('[data-yad2-import] [data-form] [data-f="price"]', '')
  const i4 = await imp()
  check(T('ייבוא מיד 2 (CRM): במכירה ההודעה נעלמת, בשכירות עם מחיר תקין השמירה פעילה, וגם אחרי מחיקת המחיר (ב-CRM מותר בלי מחיר)'), !i2.note && i2.off === false && !i3.note && i3.off === false && !i4.note && i4.off === false && i4.price === '', [i2, i3, i4])
  check(T('CRM: אין שגיאות בדף'), crm.errors.length === 0, crm.errors)
  await crm.browserContext().close()
}

// ---------------------------------------------------------------- the run
const lap = async (name, fn) => {
  const t = Date.now()
  await fn().catch((e) => check(`the part "${name}" stopped`, false, String(e?.stack ?? e).slice(0, 700)))
  print(`--- ${name}: ${Math.round((Date.now() - t) / 1000)}s`)
}
if (want.includes('server')) await lap('server', serverPart)
const parts = { '390-day': [PHONE, 'day'], '390-night': [PHONE, 'night'], '1440-day': [DESK, 'day'], '1440-night': [DESK, 'night'] }
const todo = Object.keys(parts).filter((p) => want.includes(p))
if (todo.length) {
  browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
  const lanes = [todo.filter((_, i) => i % 2 === 0), todo.filter((_, i) => i % 2 === 1)]
  await Promise.all(lanes.map(async (lane) => { for (const name of lane) await lap(name, () => screens(name, ...parts[name])) }))
  await closeSafely(browser)
}
console.log = print
console.log(`\n${passed} passed, ${failed} failed`)
console.log(`Bright Data: ${bd.calls} mocked calls, 0 real ones. Yad2 opened: ${bd.direct}`)
process.exit(failed ? 1 : 0)
