// פרומפט 58: לשוכר מוצעים רק נכסים להשכרה, ולקונה רק נכסים למכירה.
// הבדיקה עוברת על כלל ההתאמה עצמו ועל כל מקום שמציע נכסים: כרטיס לקוח ב-CRM, "הצעת נכס" על בקשה בקהילה, התראות על התאמה,
// שליחת נכס ללקוח ובקשה שהודבקה מוואטסאפ. היא מוודאת גם שתקציב של שוכר נמדד מול השכירות לחודש ושל קונה מול המחיר המלא,
// ושכשאין התאמות מופיעה הודעה קצרה ולא מוצע שום נכס מהסוג השני.
// הרצה: node scripts/prompt58-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-58'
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
const NO_RENT = 'עדיין אין נכסים להשכרה שמתאימים לבקשה'
const NO_SALE = 'עדיין אין נכסים למכירה שמתאימים לבקשה'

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
  await go('/app/crm?v=clients')

  // ------------------------------------------------------------ the rule itself
  const u = await mod(['community/match.ts', 'data/demo.ts', 'crm/clients.ts', 'config/deal.ts'], ([match, demo, cl, deal]) => {
    const p = (o) => ({ area: 'תל אביב', rooms: '3', split: '', kind: 'דירה', group: 'home', ...o })
    const s = (o) => ({ cities: ['תל אביב'], roomsMin: 3, roomsMax: 3, wants: [], ...o })
    const rent = p({ price: 7000, deal: 'rent' }), sale = p({ price: 3000000, deal: 'sale' })
    const both = (x, y) => [!!match.scoreOf('תל אביב', x, y), demo.fitsSearch(y, { ...x, city: 'תל אביב' })]
    const props = demo.communityItems.filter((i) => i.property)
    const wants = demo.communityItems.filter((i) => i.search)
    const crossed = []
    for (const w of wants) for (const x of props) {
      const r = match.scoreOf(x.city, x.property, w.search), f = demo.fitsSearch(w.search, { ...x.property, city: x.city })
      if ((r || f) && deal.dealOf(x.property) !== deal.searchDeal(w.search)) crossed.push(`${w.id}/${x.id}`)
    }
    const base = { cities: ['תל אביב', 'רמת גן', 'חולון'], rooms: 3, roomsMin: 1, roomsMax: 8 }
    return {
      renter: both(rent, s({ budget: 7000, deal: 'rent' })), renterSale: both(sale, s({ budget: 7000, deal: 'rent' })), renterBare: both(sale, s({ budget: 7000 })), renterBareOk: both(rent, s({ budget: 7000 })),
      buyer: both(sale, s({ budget: 3000000, deal: 'sale' })), buyerRent: both(rent, s({ budget: 3000000, deal: 'sale' })), buyerBare: both(rent, s({ budget: 3000000 })),
      // the same number on both sides and still two kinds of deal
      sameSum: both(p({ price: 100000, deal: 'rent' }), s({ budget: 100000, deal: 'sale' })),
      rentHigh: both(p({ price: 9000, deal: 'rent' }), s({ budget: 7000, deal: 'rent' })), saleHigh: both(p({ price: 3900000, deal: 'sale' }), s({ budget: 3000000, deal: 'sale' })),
      crossed, n: [props.length, wants.length],
      crm: ['renter', 'buyer'].map((type) => cl.matchesFor({ ...base, type, sum: type === 'renter' ? 9000 : 9000000 }).map((m) => !!m.rent)),
    }
  })
  const yes = (x) => x.every(Boolean), no = (x) => x.every((v) => !v)
  check(`${t}: הכלל: שוכר מקבל השכרה ולא מכירה, גם כשסוג העסקה לא נשמר בבקשה`, yes(u.renter) && yes(u.renterBareOk) && no(u.renterSale) && no(u.renterBare), u)
  check(`${t}: הכלל: קונה מקבל מכירה ולא השכרה, גם כשהסכום זהה`, yes(u.buyer) && no(u.buyerRent) && no(u.buyerBare) && no(u.sameSum), u)
  check(`${t}: התקציב של שוכר מול השכירות לחודש, ושל קונה מול המחיר המלא`, no(u.rentHigh) && no(u.saleHigh), u)
  check(`${t}: בכל הבקשות והנכסים של הקהילה אין אף התאמה בין שכירות למכירה`, u.crossed.length === 0 && u.n[0] > 10 && u.n[1] > 8, [u.crossed, u.n])
  check(`${t}: בהתאמות של ה-CRM: לשוכר רק השכרה, לקונה רק מכירה`, u.crm[0].length > 0 && u.crm[0].every(Boolean) && u.crm[1].length > 0 && !u.crm[1].some(Boolean), u.crm)

  // ------------------------------------------------------------ the client's card
  const fits = async (id) => {
    await go('/app/crm?v=clients')
    await tap(`.ct-table tr[data-id="${id}"]`, 900)
    await tap('.ct-det [data-tab="fits"]', 500)
    return page.evaluate(() => ({ rows: [...document.querySelectorAll('[data-fit-row]')].map((r) => r.innerText.replace(/\s+/g, ' ')), empty: document.querySelector('[data-fit-empty]')?.textContent.trim() ?? null, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth }))
  }
  const renter = await fits('k3')
  check(`${t}: כרטיס שוכר: כל הנכסים המוצעים לחודש`, renter.rows.length > 0 && renter.rows.every((r) => /₪ לחודש/.test(r)) && renter.wide <= 0, renter)
  await page.screenshot({ path: `${out}/${t}-renter.png` })
  await tap('[data-act="match-all"]', 900)
  const all = await page.evaluate(() => [...document.querySelectorAll('.ct-matches .ct-m-main')].map((r) => r.innerText.replace(/\s+/g, ' ')))
  check(`${t}: "פתיחת ההתאמות" של שוכר: רק לחודש`, all.length > 0 && all.every((r) => /₪ לחודש/.test(r)), all)
  const buyer = await fits('k1')
  check(`${t}: כרטיס קונה: אף נכס לא לחודש`, buyer.rows.length > 0 && !buyer.rows.some((r) => /לחודש/.test(r)), buyer)
  await page.screenshot({ path: `${out}/${t}-buyer.png` })
  // nothing fits: the same two clients, with a sum nothing answers
  await mod(['crm/clients.ts'], ([c]) => { c.clientActions.patch('k3', { sum: 900 }); c.clientActions.patch('k1', { sum: 100000 }) })
  const r0 = await fits('k3')
  check(`${t}: שוכר בלי התאמות: "${NO_RENT}", ושום נכס למכירה`, r0.empty === NO_RENT && r0.rows.length === 0, r0)
  await page.screenshot({ path: `${out}/${t}-renter-empty.png` })
  const b0 = await fits('k1')
  check(`${t}: קונה בלי התאמות: "${NO_SALE}", ושום נכס להשכרה`, b0.empty === NO_SALE && b0.rows.length === 0, b0)

  // ------------------------------------------------------------ a request in the community
  const offer = async (id) => {
    await go('/app/community')
    await tap(`#ci-${id} [data-act="offer-property"]`, 900)
    return page.evaluate(() => ({ rows: [...document.querySelectorAll('[data-offer]')].map((b) => ({ id: b.dataset.offer, text: b.innerText.replace(/\s+/g, ' ') })), empty: document.querySelector('[data-offer-window] [data-empty] b')?.textContent ?? null }))
  }
  const o0 = await offer('s6')
  check(`${t}: בקשה של שוכר ואין לי נכס להשכרה: ההודעה, ואף נכס למכירה`, o0.empty === NO_RENT && o0.rows.length === 0, o0)
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k))
    const base = s.crm.find((c) => c.kind === 'property' && c.city === 'תל אביב')
    s.crm.push({ ...base, id: 'r58', title: 'דירת 3 חדרים להשכרה', rooms: '3', price: 9000, deal: 'rent', ptype: 'דירה', neighborhood: undefined })
    // a renter's request from before: its deal was never kept, only the monthly budget
    s.items.find((x) => x.id === 's6').search.deal = undefined
    localStorage.setItem(k, JSON.stringify(s))
  }, STATE)
  const o1 = await offer('s6')
  check(`${t}: בקשה ישנה של שוכר, בלי סוג עסקה: מוצע רק הנכס להשכרה`, o1.rows.length === 1 && o1.rows[0].id === 'r58' && /לחודש/.test(o1.rows[0].text), o1)
  const o2 = await offer('s1')
  check(`${t}: בקשה של קונה: אף נכס להשכרה`, o2.rows.length > 3 && !o2.rows.some((r) => r.id === 'r58' || /לחודש/.test(r.text)), o2)

  // ------------------------------------------------------------ a property sent to a client
  const send = async (id) => {
    await go('/app/crm?v=properties')
    await tap(`[data-card="${id}"] [data-act="send-to-buyer"]`, 900)
    return page.evaluate((k) => {
      const list = JSON.parse(localStorage.getItem(k))
      return [...document.querySelectorAll('[data-sheet="send-buyer"] .cp-row[data-id]')].map((r) => list.find((c) => c.id === r.dataset.id)?.type)
    }, CLIENTS)
  }
  const sr = await send('r58')
  check(`${t}: נכס להשכרה נשלח רק לשוכרים`, sr.length > 0 && sr.every((x) => x === 'renter'), sr)
  await tap('[data-act="picker-new-client"]', 800)
  check(`${t}: "לקוח חדש" מתוך נכס להשכרה נפתח על שוכר`, await page.evaluate(() => !!document.querySelector('.modal [data-type="renter"][aria-checked="true"], .modal [data-deal="rent"][aria-checked="true"]')))
  const ss = await send('c1')
  check(`${t}: נכס למכירה נשלח רק לקונים`, ss.length > 0 && ss.every((x) => x === 'buyer'), ss)

  // ------------------------------------------------------------ a renter's message from WhatsApp
  for (const [word, msg, type] of [['שוכר', 'מחפש לשוכר רציני דירת 3 חדרים להשכרה ברמת גן עד 5500 שח לחודש, חייב מעלית', 'renter'], ['קונה', 'מחפש לקונה דירת 3 חדרים בתל אביב עד 3,200,000 שח', 'buyer']]) {
    await go('/app/community')
    await mod(['green/ui.ts'], ([g]) => { g.greenUi.open({ kind: 'whatsapp' }) })
    await wait(700)
    await page.$eval('.modal textarea', (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, msg)
    await wait(300)
    const pressText = (sel, x) => page.evaluate((q, w) => [...document.querySelectorAll(q)].find((e) => e.textContent.includes(w))?.click(), sel, x)
    await pressText('.ga-go', 'לסדר את ההודעה')
    await wait(2200)
    await pressText('.ga-actions .btn', 'אישור ופרסום בקהילה')
    await wait(2000)
    const saved = await page.evaluate((s, c) => ({ post: JSON.parse(localStorage.getItem(s)).items.find((i) => /^w\d/.test(i.id)) ?? {}, cl: JSON.parse(localStorage.getItem(c))[0] }), STATE, CLIENTS)
    check(`${t}: הודעת וואטסאפ של ${word}: נשמרת כ${word}, בפוסט וב-CRM`, saved.post.search?.deal === (type === 'renter' ? 'rent' : 'sale') && saved.cl.type === type && saved.cl.name === 'לקוח מוואטסאפ', saved)
  }
  // "מחפש" in all its forms is a renter's request, also with the word "להשכרה"; an ad for a rent stays a property
  const kinds = await mod(['green/whatsapp.ts'], ([w]) =>
    ['מחפש דירת 3 חדרים להשכרה בחולון עד 6000 שח', 'מחפשת 2 חדרים להשכרה ברמת גן עד 5,500 ש"ח לחודש', 'זוג, מחפשים דירה להשכרה בתל אביב', 'מחפש לשוכר 3 חדרים בתל אביב', 'להשכרה בתל אביב דירת 3 חדרים, 7,000 ש"ח לחודש', 'לקוח שלי מחפש 3 חדרים ברמת גן עד 2.3 מיליון', 'למכירה בחיפה 4 חדרים, 1.9 מיליון']
      .map((m) => { const r = w.parseWhatsapp(m); return `${r.kind}/${r.deal}` }))
  check(`${t}: "מחפש", "מחפשת", "מחפשים" ו"מחפש לשוכר" הם בקשה של שוכר גם עם "להשכרה", ומודעת השכרה נשארת נכס`, kinds.join(' ') === 'request/rent request/rent request/rent request/rent property/rent request/sale property/sale', kinds)
  // what another broker's post says it fits: never across the two kinds
  await go('/app/community')
  const mine = await mod(['data/demo.ts', 'config/deal.ts'], ([d, deal], [k]) => {
    const items = JSON.parse(localStorage.getItem(k)).items
    const bad = [], me = items.filter((i) => i.authorId === 'b1')
    for (const a of me) for (const b of items) {
      const [w, p] = a.search ? [a, b] : [b, a]
      if (w.search && p.property && d.fitsSearch(w.search, { ...p.property, city: p.city }) && deal.dealOf(p.property) !== deal.searchDeal(w.search)) bad.push([w.id, p.id])
    }
    return { bad, me: me.length }
  }, STATE)
  check(`${t}: ההתראות בפיד על התאמה לבקשות ולנכסים שלי: אף אחת לא חוצה בין שכירות למכירה`, mine.bad.length === 0 && mine.me > 2, mine)
  await ctx.close()
}
console.log(`\n${passed} passed, ${failed} failed\n${failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED'}`)
await closeSafely(browser).catch(() => {})
process.exit(failed ? 1 : 0)
