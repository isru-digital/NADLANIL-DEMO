// פרומפט 81: 15 הסעיפים של אריאל ואופק. חלון הפרסום בלי חיתוך, טופס הנכס, תגית ההקפצה וכרטיס הנכס, רחוב אחד ושכונה
// אוטומטית, סינון שכונות לפי העיר בלבד, צ'אטים בתפריט, היסטוריית פרסומים, אפיון ורקע בפרופיל, הפניות לפי עיר,
// נעילת ערים והיסטוריית הקפצות. טלפון 390 ומחשב 1440, יום ולילה, בלי גלילה הצידה. השרת כאן מדומה, לא השרת החי.
// הרצה: node scripts/prompt81-check.mjs [תיקיית צילומים]    PART=demo-phone,demo-desk,member-phone,member-desk מריץ חלק אחד
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-81'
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
const H = 3600e3
const places = (code) => JSON.parse(readFileSync(`public/geo/${code}.json`, 'utf8')).hoods
const [BS, RL] = [places(9000), places(8300)]
const streetsRL = JSON.parse(readFileSync('public/geo/streets/8300.json', 'utf8')).streets
const oneHood = Object.entries(streetsRL).filter(([s, h]) => h.length === 1 && s.length > 5)

const CARD = { id: 'p81', kind: 'property', title: 'דירת 4 חדרים בראשון לציון', area: 'ראשון לציון', rooms: '4', price: 3450000, deal: 'sale', category: 'home', ptype: 'דירה', sqm: 112, city: 'ראשון לציון', street: 'שדרות יעקב', houseNo: '17', aptNo: '9', neighborhood: 'קריית ראשון', extras: ['מעלית'], renewal: true, coopPct: 0.5, client: 'יוסי המוכר', note: 'הערה פנימית סודית', image: 'img/hero-flat.webp', status: 'new', updated: 'עכשיו', hold: true }
const FRESH = { ...CARD, id: 'p81n', title: 'דירת 3 חדרים בחולון', city: 'חולון', area: 'חולון', street: 'סוקולוב', neighborhood: 'קריית שרת', rooms: '3' }
const now = Date.now()
const post = (id, authorId, more = {}) => ({ id, topicId: 'coop', authorId, city: 'ראשון לציון', time: 'עכשיו', at: now - 2 * H, title: CARD.title, body: 'נכס חדש אצלי.', likes: 3, comments: [], image: 'img/hero-flat.webp', show: 'feed', property: { area: 'ראשון לציון - קריית ראשון', street: 'שדרות יעקב', rooms: '4', price: 3450000, deal: 'sale', kind: 'דירה', group: 'home', sqm: 112, coopPct: 0.5, renewal: true }, ...more })
const SECRET = /יוסי|סודית|דירה 9|יעקב 17/

async function device({ vp, mode = 'day', cities }) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  page.errors = []
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text()) && page.errors.push(m.text().slice(0, 250)))
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  await page.setRequestInterception(true)
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  const member = { id: 'm81', name: 'נועם לדוגמה', phone: '050-555-0181', email: 'noam@example.com', license: '1234567', work: 'independent', office_name: '', cities: cities ?? [], areas: '', status: 'approved', reason: '', is_test: true, created_at: 1, decided_at: 1, decided_by: 'בדיקה' }
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: CORS }).catch(() => {})
    // prompt 83: a signed-in broker's community comes from the server, so this device has a small one of its own: a
    // feed that answers by city like the real one, a profile that is kept, and no chats
    const srv = (page.srv ??= { profile: { id: member.id, display_name: member.name, tagline: '', cities: member.cities, name_locked: false, updated_at: 1 } })
    if (url.pathname === '/api/community/profile' && req.method() === 'PATCH') Object.assign(srv.profile, JSON.parse(req.postData() ?? '{}'), { updated_at: Date.now() })
    const asked = (url.searchParams.get('cities') ?? '').split(',').filter(Boolean)
    const feed = url.searchParams.has('mine') ? [] : ['תל אביב', 'באר שבע', 'חיפה'].filter((c) => !asked.length || asked.includes(c)).map((city, i) => ({ id: `a81000000000000${i}`, author: { id: 'b810000000000001', display_name: 'דנה לדוגמה', tagline: '', cities: [city] }, is_mine: false, property_id: null, topic: 'coop', title: `דירת 4 חדרים ב${city}`, body: 'נכס חדש אצלי.', city, neighborhood: '', street: '', price: 2500000, rooms: 4, sqm: 100, property_type: 'דירה', commission_pct: 0.5, full_coop: false, tags: ['~is=property'], show_price: true, show_image: true, image_url: '', bumped_at: null, created_at: now - H, updated_at: now - H, likes_count: 0, comments_count: 0, liked_by_me: false }))
    const community = { '/api/community/posts': { ok: true, posts: feed, next_cursor: null }, '/api/community/profile': { ok: true, profile: srv.profile }, '/api/community/chats': { ok: true, chats: [] }, '/api/community/members': { ok: true, members: [] } }[url.pathname]
    const body = community ?? (url.pathname === '/api/me' ? { member, staff: null } : url.pathname === '/api/crm/properties' ? { properties: [] } : url.pathname === '/api/crm/clients' ? { clients: [] } : { error: 'לא נמצא.' })
    return req.respond({ status: body.error ? 404 : 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {})
  })
  await page.evaluateOnNewDocument((o) => {
    if (o.member) localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: 't81', member: o.member, staff: null }))
    else localStorage.setItem('nadlanup-demo-v1', '1')
    localStorage.setItem('nadlanup-member-v1', 'community')
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
  }, { mode, member: cities ? member : null })
  page.go = async (path, ms = 700) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 40, { timeout: 40000 })
    await wait(ms)
  }
  page.tap = async (sel, ms = 400) => {
    await page.waitForSelector(sel, { timeout: 9000 })
    await page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center', behavior: 'instant' }); el.click() })
    await wait(ms)
  }
  page.fill = async (sel, v, ms = 300) => {
    await page.waitForSelector(sel, { timeout: 9000 })
    await page.$eval(sel, (el, v) => {
      const P = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement
      Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(el, v)
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
    }, v)
    await wait(ms)
  }
  page.has = (sel) => page.$(sel).then((x) => !!x)
  page.words = (sel) => page.$eval(sel, (e) => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => '')
  page.wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  page.close_ = async () => { await page.keyboard.press('Escape'); await wait(450) }
  page.seed = (fn, arg) => page.evaluate(fn, STATE, arg)
  page.shot = (name) => page.screenshot({ path: `${out}/${name}-${vp === PHONE ? '390' : '1440'}-${mode}.png` })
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
/** the countdown of a lift: every part of it inside the button, and the button inside its card */
const clock = (page, card) =>
  page.evaluate((c) => {
    const btn = document.querySelector(`${c} [data-act="bump"]`)
    const box = document.querySelector(c)?.getBoundingClientRect()
    if (!btn || !box) return null
    const b = btn.getBoundingClientRect()
    const inside = [...btn.querySelectorAll('.bump-clock, .bump-clock *')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= b.left - 0.5 && r.right <= b.right + 0.5 })
    return { text: btn.innerText.replace(/\s+/g, ' ').trim(), inside, cut: btn.scrollWidth - btn.clientWidth, inCard: b.left >= box.left && b.right <= box.right, oneLine: b.height < 60 }
  }, card)
const okClock = (c) => !!c && /^הקפצה הבאה בעוד \d\d:\d\d$/.test(c.text) && c.inside && c.cut <= 0 && c.inCard && c.oneLine

// ================================================================ the demo's broker: groups א and ב, chats, histories
async function demo(t, vp) {
  const phone = vp === PHONE
  const page = await device({ vp })
  await page.go('/app/community')
  await page.seed((k, o) => {
    const s = JSON.parse(localStorage.getItem(k))
    s.crm = [...o.cards, ...s.crm]
    s.items = [...o.posts, ...s.items]
    s.publishedIds = { ...s.publishedIds, p81: 'coop' }
    localStorage.setItem(k, JSON.stringify(s))
  }, { cards: [CARD, FRESH], posts: [post('mine81', 'b1', { sourceId: 'p81', at: now - 3 * 24 * H, bumpedAt: now - 2 * H, bumps: [{ at: now - 50 * H, why: 'hand' }, { at: now - 26 * H, why: 'price' }, { at: now - 2 * H, why: 'hand' }] }), post('old81', 'b1', { title: 'דירת גג להקפצה', at: now - 30 * H })] })

  // ---------------------------------------------------------- 6: the property's post
  await page.go('/app/community?topic=coop', 900)
  for (const mode of ['day', 'night']) {
    if (mode === 'night') await page.evaluate(() => { document.documentElement.dataset.mode = 'night' })
    await wait(600)
    // a post far below the screen is not painted yet, and has no words
    await page.$eval('#ci-mine81', (e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await wait(350)
    const c = await clock(page, '#ci-mine81')
    check(`${t} ${mode}: 6: "הקפצה הבאה בעוד" והשעון מוצגים בשלמותם בפוסט`, okClock(c), c)
    const g = await page.evaluate(() => {
      const q = (s) => document.querySelector(`#ci-mine81 ${s}`)?.getBoundingClientRect()
      const [body, addr, tags, cta] = ['.fb-embed-body', '.fb-embed-kicker', '[data-tags]', '.fb-embed-cta'].map(q)
      return body && addr && tags && cta ? { body: body.width, addr: addr.width, addrH: addr.height, tagsUnder: tags.top >= addr.bottom - 1, ctaUnder: cta.top >= tags.bottom, edge: (() => { const w = document.querySelector('.ci-wrap:has(#ci-mine81)').getBoundingClientRect(); const p = document.querySelector('#ci-mine81').getBoundingClientRect(); return p.left >= w.left - 0.5 && p.right <= w.right + 0.5 })(), words: document.querySelector('#ci-mine81 .fb-embed-kicker').innerText.replace(/\s+/g, ' ').trim() } : null
    })
    check(`${t} ${mode}: 6: הפוסט לא נחתך בצדדים, הכתובת לרוחב, והתגיות בשורות משלהן מתחתיה`, !!g && g.addr > g.body * 0.8 && g.addrH < 50 && g.tagsUnder && g.ctaUnder && g.edge && ['שדרות יעקב', 'ראשון לציון'].every((w) => g.words.includes(w)), g)
    const k = await contrast(page, '#ci-mine81 .bump-clock-words')
    check(`${t} ${mode}: 6: ניגודיות תגית ההקפצה 4.5 ומעלה`, k >= 4.5, k)
    await page.$eval('#ci-mine81', (e) => { e.scrollIntoView({ block: innerWidth < 600 ? 'end' : 'center', behavior: 'instant' }); if (innerWidth < 600) scrollBy(0, 100) })
    await wait(250)
    await page.screenshot({ path: `${out}/card-${phone ? 390 : 1440}-${mode}.png` })
  }
  await page.evaluate(() => { document.documentElement.dataset.mode = 'day' })
  check(`${t}: 6: בלי גלילה הצידה בפיד`, (await page.wide()) <= 0, await page.wide())

  // ---------------------------------------------------------- 8: the neighbourhoods of the filter
  const hoods = async (city) => {
    await page.fill('[data-filter="city"]', city, 200)
    await page.waitForFunction(() => document.querySelector('[data-filter="hood"] option')?.textContent === 'כל השכונות' && document.querySelectorAll('[data-filter="hood"] option').length > 1, { timeout: 8000 }).catch(() => {})
    return page.$$eval('[data-filter="hood"] option', (l) => l.slice(1).map((o) => ({ v: o.value, t: o.textContent.trim() })))
  }
  const bs = await hoods('באר שבע')
  const onlyRL = RL.filter((h) => !BS.includes(h))
  check(`${t}: 8: בבאר שבע כל השכונות שבמאגר שלה (${BS.length})`, BS.every((h) => bs.some((x) => x.t === h)), BS.filter((h) => !bs.some((x) => x.t === h)))
  check(`${t}: 8: בבאר שבע אין אף שכונה של ראשון לציון`, bs.length > 0 && bs.every((x) => x.v.startsWith('באר שבע|')) && !bs.some((x) => onlyRL.includes(x.t)), bs.filter((x) => onlyRL.includes(x.t)))
  await page.fill('[data-filter="hood"]', bs[3].v, 300)
  const picked = await page.$eval('[data-filter="hood"]', (e) => e.value)
  const rl = await hoods('ראשון לציון')
  check(`${t}: 8: החלפת עיר מאפסת את השכונה, והרשימה כולה של העיר החדשה`, picked === bs[3].v && (await page.$eval('[data-filter="hood"]', (e) => e.value)) === '' && RL.every((h) => rl.some((x) => x.t === h)) && rl.every((x) => x.v.startsWith('ראשון לציון|')), rl.length)
  const kr = rl.find((x) => x.t === 'קריית ראשון')
  await page.fill('[data-filter="hood"]', kr?.v ?? '', 500)
  check(`${t}: 8: בחירת שכונה משאירה את הנכס שבה`, await page.has('#ci-mine81'))

  // ---------------------------------------------------------- 1 and 5: the publish window
  await page.go('/app/crm?v=properties', 700)
  const cc = await clock(page, '[data-card="p81"]')
  check(`${t}: 6: תגית ההקפצה בשלמותה גם בכרטיס ב-CRM`, okClock(cc), cc)
  const heights = phone ? [844, 640] : [900, 700, 600]
  for (const height of heights) {
    await page.setViewport({ ...vp, height })
    await page.tap('[data-card="p81n"] .kan-publish', 700)
    const m = await page.evaluate(async () => {
      const modal = document.querySelector('.modal').getBoundingClientRect()
      const list = document.querySelector('.publish')
      const seen = (el) => { const r = el.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y); return r.top >= 0 && r.bottom <= innerHeight + 1 && !!hit && (el.contains(hit) || hit.contains(el)) }
      const go = document.querySelector('.publish-wrap .modal-foot .btn-gold')
      const before = seen(go)
      const fields = []
      for (const el of [...document.querySelectorAll('.publish-fields .input, .publish-fields textarea, .publish-fields .switch-row')]) { el.scrollIntoView({ block: 'nearest', behavior: 'instant' }); await new Promise((r) => setTimeout(r, 30)); const r = el.getBoundingClientRect(), b = list.getBoundingClientRect(); fields.push(r.top >= b.top - 1 && r.bottom <= b.bottom + 1) }
      const desc = document.querySelector('.publish-desc')
      return { inScreen: modal.top >= 0 && modal.bottom <= innerHeight + 1, before, after: seen(go), fields, desc: seen(desc), side: list.scrollWidth - list.clientWidth }
    })
    check(`${t} גובה ${height}: 1: כל השדות, "טקסט ההודעה" וכפתור הפרסום נגישים, בלי חיתוך`, m.inScreen && m.before && m.after && m.fields.length >= 3 && m.fields.every(Boolean) && m.desc && m.side <= 0, m)
    if (height === heights[0]) {
      const topics = await page.words('.topic-menu')
      check(`${t}: 5: אין "מתווך בעיר אחרת" בפרסום נכס`, topics.includes('שיתוף פעולה') && !topics.includes('בעיר אחרת'), topics)
      await page.shot('publish')
      await page.evaluate(() => { document.documentElement.dataset.mode = 'night' })
      await wait(600)
      await page.screenshot({ path: `${out}/publish-${phone ? 390 : 1440}-night.png` })
      await page.evaluate(() => { document.documentElement.dataset.mode = 'day' })
    } else if (!phone) await page.screenshot({ path: `${out}/publish-1440x${height}-day.png` })
    await page.close_()
  }
  await page.setViewport(vp)

  // ---------------------------------------------------------- 14: the history of the lifts
  await page.tap('[data-card="p81"] [data-act="bump-history"]', 500)
  const rows = await page.$$eval('[data-bump-history] tbody tr', (l) => l.map((r) => ({ k: r.dataset.lift, c: [...r.cells].map((x) => x.innerText.trim()) })))
  check(`${t}: 14: תאריך, שעה וסטטוס לכל הקפצה, הבאה והפרסום`, rows.map((r) => r.k).join() === 'next,hand,price,hand,publish' && rows.every((r) => /^\d\d\.\d\d\.\d{4}$/.test(r.c[0]) && /^\d\d:\d\d$/.test(r.c[1]) && r.c[2].length > 3), rows)
  check(`${t}: 14: שם הכפתור כמו שנכתב, ובלי גלילה הצידה`, (await page.words('[data-card="p81"] [data-act="bump-history"]')) === 'בדוק היסטוריית הקפצות' && (await page.wide()) <= 0)
  for (const mode of ['day', 'night']) {
    await page.evaluate((m) => { document.documentElement.dataset.mode = m }, mode)
    await wait(600)
    const k = Math.min(await contrast(page, '[data-lift="hand"] .hs-st'), await contrast(page, '[data-lift="next"] .hs-st'), await contrast(page, '.hs-table th'))
    check(`${t} ${mode}: 14: ניגודיות הטבלה 4.5 ומעלה`, k >= 4.5, k)
    await page.screenshot({ path: `${out}/bumps-${phone ? 390 : 1440}-${mode}.png` })
  }
  await page.evaluate(() => { document.documentElement.dataset.mode = 'day' })
  await page.close_()
  await page.tap('[data-card="p81n"] [data-act="bump-history"]', 450)
  check(`${t}: 14: נכס שלא פורסם אומר זאת`, (await page.words('[data-bump-history]')).includes('עדיין לא בקהילה'))
  await page.close_()

  // ---------------------------------------------------------- 10: what is in the community and what is not
  await page.tap('[data-act="publish-history"]', 500)
  const line = async (id) => page.$eval(`[data-publish-history] [data-row="${id}"]`, (e) => ({ s: e.dataset.state, t: e.innerText })).catch(() => null)
  const [a, b] = [await line('p81'), await line('p81n')]
  check(`${t}: 10: נכס באוויר עם תאריך, ונכס שלא פורסם מסומן`, a?.s === 'on' && /באוויר מ-\d\d\.\d\d\.\d{4}/.test(a.t) && b?.s === 'off' && b.t.includes('עוד לא פורסם'), { a, b })
  await page.shot('publish-history')
  await page.tap('[data-show="off"]', 250)
  check(`${t}: 10: "לא פורסמו" מציג רק את מה שלא פורסם`, !(await page.has('[data-publish-history] [data-state="on"]')) && (await page.has('[data-row="p81n"]')))
  await page.close_()
  check(`${t}: 10: בלי גלילה הצידה ב-CRM`, (await page.wide()) <= 0, await page.wide())

  // ---------------------------------------------------------- 2, 3, 4, 7: the property's form
  await page.tap('[data-act="new-card"]', 600)
  const from = await page.words('.ga-fill-from')
  check(`${t}: 2: אין אפשרות להעלות נכס מ-NadlanUP`, !from.includes('NadlanUP') && !(await page.has('[data-act="from-nadlanup"]')), from)
  check(`${t}: 3: הכיתוב "העתקת קישור מודעה מיד 2"`, (await page.words('[data-act="from-yad2"]')) === 'העתקת קישור מודעה מיד 2', from)
  await page.tap('.ga-fill-from button:nth-of-type(2)', 300)
  const back = await page.$eval('[data-act="wa-back"]', (e) => ({ t: e.innerText.trim(), h: e.getBoundingClientRect().height })).catch(() => null)
  await page.shot('whatsapp-back')
  await page.tap('[data-act="wa-back"]', 300)
  check(`${t}: 4: "אחורה" במלא מהודעת וואטסאפ חוזר לבחירה`, back?.t === 'אחורה' && back.h >= 44 && (await page.has('.ga-fill-from')), back)
  await page.evaluate(() => [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim() === 'ראשון לציון')?.click())
  await wait(300)
  if (!(await page.words('.modal [data-places="property"] .pl-cities')).includes('ראשון לציון')) {
    await page.fill('.modal [data-f$="city-find"], .modal [data-f="city"] input', 'ראשון לציון').catch(() => {})
    await page.evaluate(() => [...document.querySelectorAll('.modal button')].find((b) => b.textContent.trim().startsWith('ראשון לציון'))?.click())
  }
  await wait(700)
  const [s1, s2] = [oneHood[0], oneHood.find(([, h]) => h[0] !== oneHood[0][1][0])]
  const street = async (s) => {
    await page.tap('[data-places="property"] [data-kind="street"]', 200)
    await page.fill('[data-f="street-search"]', s)
    await page.evaluate((n) => document.querySelector(`[data-pick="${CSS.escape(n)}"]`)?.click(), s)
    await wait(300)
  }
  const at = () => page.$eval('[data-places="property"]', (e) => ({ s: e.dataset.streetValue, h: e.dataset.hoodValue }))
  await street(s1[0])
  const p1 = await at()
  check(`${t}: 7: בחירת רחוב ממלאת את השכונה לבד`, p1.s === s1[0] && p1.h === s1[1][0], { p1, s1 })
  await street(s2[0])
  const p2 = await at()
  check(`${t}: 7: רחוב נוסף מחליף ולא מתווסף, והשכונה איתו`, p2.s === s2[0] && p2.h === s2[1][0] && (await page.$$('[data-chip="street"]')).length === 1, { p2, s2 })
  await page.tap('[data-places="property"] [data-kind="hood"]', 200)
  await page.fill('[data-f="hood-search"]', 'כלניות')
  await page.tap('[data-pick="כלניות"]', 300)
  const p3 = await at()
  check(`${t}: 7: אפשר לתקן את השכונה ביד`, p3.h === 'כלניות' && p3.s === s2[0], p3)
  await page.close_()

  // ---------------------------------------------------------- 9: the chats
  await page.go('/app/community?topic=coop')
  const menu = await page.$$eval(phone ? '.bottom-nav > *' : '.side-nav a', (l) => l.map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim(), h: r.height, in: r.left >= 0 && r.right <= innerWidth + 0.5 } }))
  check(`${t}: 9: "צ'אטים" בתפריט הראשי, מיד אחרי הקהילה${phone ? ', ולא יותר מ-5 בסרגל' : ''}`, menu[1]?.t === "צ'אטים" && menu.every((m) => m.in && m.h >= 40) && (!phone || menu.length <= 5), menu)
  await page.tap(`${phone ? '.bottom-nav' : '.side-nav'} a[href$="/app/chats"]`, 700)
  check(`${t}: 9: בלי שיחות יש הסבר ודרך להמשיך`, await page.has('[data-chats="empty"] a'))
  const other = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).items.find((i) => i.property && i.authorId !== 'b1').id, STATE)
  await page.go(`/app/property/${other}`)
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /צ'אט|הודעה/.test(b.textContent))?.click())
  await wait(500)
  await page.tap('[data-quick]', 4300)
  await page.go('/app/chats')
  const row = await page.words(`[data-chat-row="${other}"]`)
  await page.shot('chats')
  await page.tap(`[data-chat-row="${other}"]`, 400)
  check(`${t}: 9: שיחה שנפתחה בנכס נמצאת בחדר, ונפתחת עם ההודעות`, row.length > 10 && (await page.$$('.cw [data-msg]')).length >= 2 && (await page.wide()) <= 0, row)
  check(`${t}: אין שגיאות במסך, ובלי פרטי בעל הנכס בפיד`, page.errors.length === 0, page.errors)
  await page.go('/app/community?topic=coop')
  check(`${t}: פרטיות: שם, הערה, בניין ודירה לא בפיד`, !SECRET.test(await page.words('.ci-list')))
  await page.browserContext().close()
}

// ================================================================ a signed-in broker with cities of their own
async function member(t, vp) {
  const phone = vp === PHONE
  const page = await device({ vp, cities: ['תל אביב', 'באר שבע'] })
  await page.go('/app/community?topic=referrals', 900)
  const refPost = (id, toCity, authorId = 'b22') => ({ id, topicId: 'referrals', authorId, city: toCity, time: 'עכשיו', at: now, title: `הפניה ל${toCity}`, body: 'מחפשים מתווך מקומי.', likes: 0, comments: [], show: 'feed', referral: { side: 'buyer', toCity, terms: 'דמי הפניה' } })
  await page.seed((k, o) => {
    const s = JSON.parse(localStorage.getItem(k))
    s.items = [...o, ...s.items]
    localStorage.setItem(k, JSON.stringify(s))
    const r = (id, city) => ({ id, dir: 'in', otherId: 'b12', side: 'buyer', city, hoods: [], roomsMin: 3, roomsMax: 4, budget: 3e6, pct: 25, status: 'pending', at: Date.now(), contact: { name: 'לקוח לדוגמה', phone: '052-555-0100' } })
    localStorage.setItem('nadlanup-referrals-v2', JSON.stringify([r('in-bs', 'באר שבע'), r('in-haifa', 'חיפה'), { ...r('out-haifa', 'חיפה'), dir: 'out', status: 'talking', contact: undefined, msgs: [{ id: 'm1', from: 'them', kind: 'text', text: 'אשמח לקבל את ההפניה', at: Date.now() }] }]))
  }, [refPost('r-bs', 'באר שבע'), refPost('r-haifa', 'חיפה'), refPost('r-mine', 'חיפה', 'b1')])

  // ---------------------------------------------------------- 12: referrals by area
  await page.go('/app/community?topic=referrals', 900)
  check(`${t}: 12: מתווך מחובר רואה רק פוסטים מהשרת, ופוסטי הפניה ששמורים בדפדפן לא מוצגים (פרומפט 83)`, !(await page.has('#ci-r-bs')) && !(await page.has('#ci-r-mine')) && !(await page.has('#ci-r-haifa')))
  await page.fill('[data-f="city-search"]', 'חיפה')
  await page.tap('[data-suggest="חיפה"]', 400)
  check(`${t}: 12: מתווכי ההדגמה לא מוצעים למתווך מחובר לשליחת הפניה (פרומפט 83)`, !(await page.has('[data-results="חיפה"] [data-act="refer-to"]')))
  await page.go('/app/crm', 700)
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('הפניות'))?.click())
  await wait(500)
  check(`${t}: 12: הצעות שנכנסו רק מהערים שלי`, (await page.has('[data-ref="in-bs"] [data-act="interested"]')) && !(await page.has('[data-ref="in-haifa"]')) && (await page.has('[data-ref="out-haifa"]')))

  // ---------------------------------------------------------- 9: a referral's talk is in the same room
  await page.go('/app/chats')
  check(`${t}: 9: שיחת הפניה ששמורה בדפדפן לא מוצגת בחדר הצ'אטים של מתווך מחובר (פרומפט 83)`, !(await page.has('[data-chat-row="out-haifa"]')))
  check(`${t}: 9: חדר הצ'אטים של מתווך מחובר ריק ונקי, בלי חלון של שיחת הפניה מקומית (פרומפט 83)`, !(await page.has('[data-chat-ref="out-haifa"]')) && (await page.has('[data-chats="empty"]')))
  await page.close_()

  // ---------------------------------------------------------- 13: the locked cities
  await page.go('/app/community?topic=coop', 900)
  const inFeed = await page.$$eval('.ci-list .fb-city', (l) => [...new Set(l.map((e) => e.textContent.trim()))])
  check(`${t}: 13: בפיד רק הערים שלי`, inFeed.length > 0 && inFeed.every((c) => ['תל אביב', 'באר שבע'].includes(c)), inFeed)
  const opts = await page.$$eval('[data-filter="city"] option', (l) => l.slice(1).map((o) => ({ v: o.value, off: o.disabled })))
  check(`${t}: 13: בסינון הנכסים מופיעות רק הערים של המתווך, ואף אחת מהן לא נעולה (פרומפט 83)`, opts.length > 0 && opts.every((o) => !o.off && ['תל אביב', 'באר שבע'].includes(o.v)), opts)
  const openCities = async () => {
    await page.evaluate(() => (document.querySelector('[data-act="other-city"]') ?? document.querySelector('[data-act="city-chip"]'))?.click())
    await page.waitForSelector('[data-other-list]', { timeout: 6000 })
    await wait(400)
  }
  await openCities()
  const lock = await page.$$eval('[data-other-opt]', (l) => l.map((e) => ({ c: e.dataset.otherOpt, lock: e.dataset.locked === 'true' && !!e.querySelector('svg.lucide-lock') && getComputedStyle(e.querySelector('svg.lucide-lock')).color === getComputedStyle(e).color && e.getAttribute('aria-disabled') === 'true' })))
  check(`${t}: 13: כל הערים ברשימה, ומנעול על כל מי שלא שלי`, lock.length > 5 && lock.every((x) => x.lock === !['תל אביב', 'באר שבע'].includes(x.c)), lock)
  await page.tap('[data-other-opt="חיפה"]', 300)
  const say = await page.words('[data-city-locked]')
  check(`${t}: 13: לחיצה על עיר נעולה לא פותחת, ואומרת מה לעשות`, say.startsWith('חיפה נעולה') && (await page.has('[data-other-list]')) && !page.url().includes('city='), say)
  await page.shot('locked')
  await page.go(`/app/community?topic=coop&city=${encodeURIComponent('חיפה')}`)
  check(`${t}: 13: גם כתובת ישירה לא פותחת עיר נעולה`, !(await page.$$eval('.ci-list .fb-city', (l) => l.some((e) => e.textContent.trim() === 'חיפה'))))
  await openCities()
  await page.tap('[data-other-opt="חיפה"]', 300)

  // ---------------------------------------------------------- 11 and 15: the line and the strip of the profile
  await page.tap('[data-act="unlock-in-profile"]', 600)
  check(`${t}: 11: בלי עריכה ברירת המחדל "מתווך עצמאי"`, (await page.$eval('[data-f="tagline"]', (e) => e.placeholder)) === 'מתווך עצמאי' && (await page.$eval('[data-profile-edit] .pcv', (e) => e.dataset.cover)) === 'green')
  await page.fill('[data-f="tagline"]', '050-1234567')
  await page.tap('[data-act="save-profile"]', 250)
  check(`${t}: 11: טלפון באפיון לא נשמר`, await page.has('[data-err="tagline"]'))
  await page.fill('[data-f="tagline"]', 'דירות יוקרה ופנטהאוזים')
  const file = await page.$('[data-f="cover-file"]')
  await file.uploadFile('public/img/skyline.webp')
  await page.waitForSelector('[data-act="cover-remove"]', { timeout: 8000 })
  await wait(300)
  const kinds = await page.$$('[data-cover-kind]')
  check(`${t}: 15: אחרי העלאה התמונה בפס, ואפשר לבחור רקע או לוגו`, (await page.$eval('[data-profile-edit] .pcv', (e) => e.dataset.cover)) === 'photo' && kinds.length === 2)
  await page.$eval('[data-profile-edit] .pcv', (e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
  for (const mode of ['day', 'night']) {
    await page.evaluate((m) => { document.documentElement.dataset.mode = m }, mode)
    await wait(600)
    await page.screenshot({ path: `${out}/profile-edit-${phone ? 390 : 1440}-${mode}.png` })
  }
  await page.evaluate(() => { document.documentElement.dataset.mode = 'day' })
  await page.tap('[data-city="חיפה"]', 200)
  await page.tap('[data-act="save-profile"]', 700)
  await openCities()
  const mineNow = await page.words('.modal')
  check(`${t}: 13: עיר שנוספה בפרופיל נפתחת מיד, ונכנסת לערים שלי`, !(await page.$eval('[data-other-opt="חיפה"]', (e) => e.dataset.locked)) && mineNow.includes('הערים שלי 3 ערים'), mineNow)
  await page.close_()
  await page.go('/app/brokers?profile=b1', 800)
  for (const mode of ['day', 'night']) {
    await page.evaluate((m) => { document.documentElement.dataset.mode = m }, mode)
    await wait(600)
    await page.screenshot({ path: `${out}/profile-${phone ? 390 : 1440}-${mode}.png` })
  }
  const card = await page.words('.modal')
  check(`${t}: 11 ו-15: בפרופיל אחרי רענון: האפיון במקום הכיתוב הקבוע, והרקע שלי`, card.includes('דירות יוקרה ופנטהאוזים') && !card.includes('מתווך עצמאי') && (await page.$eval('.modal .pcv', (e) => e.dataset.cover)) === 'photo' && (await page.wide()) <= 0, card)
  if (!phone) {
    await page.go('/app/community', 800)
    check(`${t}: 11 ו-15: גם בכרטיס שליד הפיד`, (await page.words('[data-tagline]')).startsWith('דירות יוקרה ופנטהאוזים') && (await page.has('.me-cover.has-own img')))
    await page.shot('me-card')
  }
  await page.go('/app/community', 500)
  await page.tap('[data-act="open-profile"]', 450)
  await page.tap('[data-act="edit-profile"]', 500)
  await page.tap('[data-act="cover-remove"]', 200)
  await page.fill('[data-f="tagline"]', '')
  await page.tap('[data-act="save-profile"]', 600)
  await page.go('/app/brokers?profile=b1', 700)
  check(`${t}: 11 ו-15: הסרה מחזירה את הרקע הירוק ואת "מתווך עצמאי"`, (await page.$eval('.modal .pcv', (e) => e.dataset.cover)) === 'green' && (await page.words('.modal')).includes('מתווך עצמאי'))
  check(`${t}: אין שגיאות במסך`, page.errors.length === 0, page.errors)
  await page.browserContext().close()
}

const parts = {
  'demo-phone': () => demo('טלפון', PHONE),
  'demo-desk': () => demo('מחשב', DESK),
  'member-phone': () => member('טלפון, מתווך מחובר', PHONE),
  'member-desk': () => member('מחשב, מתווך מחובר', DESK),
}
const run = (process.env.PART?.split(',') ?? Object.keys(parts)).map((k) => async () => {
  try {
    await parts[k]()
  } catch (e) {
    check(`החלק "${k}" רץ עד הסוף`, false, String(e.stack ?? e).slice(0, 700))
  }
})
// two parts at a time
await Promise.all([0, 1].map(async () => { while (run.length) await run.shift()() }))
// no long dash, and no "סוכן", in what this prompt added to the screens
const added = ['src/community/ChatsRoom.tsx', 'src/crm/BumpHistory.tsx', 'src/crm/PublishHistory.tsx', 'src/components/CityLockNote.tsx', 'src/components/ProfileCover.tsx', 'src/community/ProfileEdit.tsx'].map((f) => readFileSync(f, 'utf8')).join('\n')
check('ניסוח: בלי מקף ארוך ובלי "סוכן" במסכים החדשים', !/[–—]/.test(added) && !added.includes('סוכן'))
await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
