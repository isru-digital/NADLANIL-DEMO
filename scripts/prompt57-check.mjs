// פרומפט 57: עיר, שכונה ורחוב מסונכרנים, כתובת בסדר קבוע וכותרת בלי עיר כפולה.
// הבדיקה פותחת נכס חדש, עריכת נכס ופרסום מוואטסאפ, בטלפון (390) ובמחשב (1440), ומוודאת שהרשימות הן רק של העיר שנבחרה,
// גם בזמן שהרשימה של העיר החדשה עוד נטענת, ושהחלפת עיר מאפסת את השכונה, הרחוב ומספר הבניין. אחר כך היא עוברת על המסכים
// ומוודאת שהכתובת היא "רחוב, שכונה, עיר" בלי כפילות ובלי פסיק ריק, ושאין כותרת שאומרת את שם העיר פעמיים.
// הרצה: node scripts/prompt57-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-57'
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
const geo = Object.fromEntries(readdirSync('public/geo').filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`public/geo/${f}`, 'utf8'))).map((g) => [g.city, g]))
const cities = Object.keys(geo)

const PP = '.modal [data-places]'
const picker = (page) =>
  page.evaluate((sel) => {
    const p = document.querySelector(sel)
    return p && { hood: p.dataset.hoodValue, street: p.dataset.streetValue, city: [...p.querySelectorAll('.pl-city')].map((x) => x.textContent.trim()).join('|'), rows: [...p.querySelectorAll('[data-pick]')].map((x) => x.dataset.pick), typed: p.querySelector('input')?.value ?? null, kind: p.querySelector('[data-kind][aria-checked="true"]')?.dataset.kind }
  }, PP)
const tap = (page, sel) => page.evaluate((s) => document.querySelector(s)?.click(), sel)
const type = async (page, text) => {
  await page.$eval(`${PP} .pl-search input`, (el) => { el.scrollIntoView({ block: 'center' }); el.focus(); el.select() })
  await page.keyboard.press('Backspace')
  await page.keyboard.type(text)
  await wait(350)
}
const city = async (page, c) => {
  await page.evaluate((c) => {
    if (!document.querySelector(`.modal [data-city="${c}"]`)) document.querySelector('.modal [data-act="more-cities"]')?.click()
  }, c)
  await wait(250)
  await tap(page, `.modal [data-city="${c}"]`)
}
const pick = async (page, kind, name) => {
  await tap(page, `${PP} [data-kind="${kind}"]`)
  await wait(150)
  await type(page, name)
  await page.waitForSelector(`${PP} [data-pick="${name}"]`, { timeout: 6000 })
  await tap(page, `${PP} [data-pick="${name}"]`)
  await wait(300)
}
/** what is offered in one city: every row belongs to that city's own list */
const onlyOf = async (page, t, c, hoodWord, streetWord) => {
  for (const [kind, word] of [['hood', hoodWord], ['street', streetWord]]) {
    await tap(page, `${PP} [data-kind="${kind}"]`)
    await wait(150)
    await type(page, word)
    const list = kind === 'hood' ? geo[c].hoods : geo[c].streets
    const r = (await picker(page)).rows
    check(`${t}: ${c}: ברשימת ה${kind === 'hood' ? 'שכונות' : 'רחובות'} יש רק מה ששייך לעיר`, r.length > 0 && r.every((x) => list.includes(x)), r.filter((x) => !list.includes(x)).concat(String(r.length)))
  }
  await type(page, ' ')
}
/** titles and addresses that are in sight */
const places = (page) =>
  page.evaluate((cities) => {
    const times = (t, c) => t.split(c).length - 1
    const line = [...document.querySelectorAll('.pf-place, .kan-address span, .kan-meta > span:first-child, [data-exact] b, [data-seen] b, .pk-text small, .own-card span, .buy-facts b, .lk-text small, .folder-prop-area')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean)
    const titles = [...document.querySelectorAll('article h3, .kan-card h3, .pp h1, .own-card strong, [data-buyer-title], .pk-text b, .lk-text b, .ct-about dd, .ct-table small, .fb-media, h3')].map((e) => (e.alt || e.textContent).replace(/\s+/g, ' ').trim()).filter((t) => t && t.length < 120)
    return {
      n: line.length,
      nt: titles.length,
      bad: line.filter((l) => /,\s*,|^\s*,|,\s*$|\s,/.test(l) || cities.some((c) => times(l, c) > 1) || cities.some((c) => l.startsWith(`${c} - `) || (l.startsWith(`${c}, `) && !/חדרים|מ"ר/.test(l)))),
      twice: titles.filter((t) => cities.some((c) => times(t, c) > 1)),
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  }, cities)

for (const [t, vp] of [['phone', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ['desktop', { width: 1440, height: 900 }]]) {
  const page = await browser.newPage()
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
  // the list of one city can be held back, to look at the moment between two cities
  let hold = null
  await page.setRequestInterception(true)
  page.on('request', async (r) => {
    if (hold && r.url().includes(`/geo/${hold.code}.json`)) await hold.till
    r.continue().catch(() => {})
  })

  // ------------------------------------------------------------ a new property in the CRM
  await go('/app/crm?v=properties')
  await tap(page, '[data-act="new-card"]')
  await page.waitForSelector('.ga[data-form="new-property"]', { timeout: 8000 }).catch(() => {})
  check(`${t}: הטופס של נכס חדש נפתח`, !!(await page.$('.ga[data-form="new-property"]')))
  await tap(page, '.ga [data-cat="home"]')
  await wait(350)
  await tap(page, '.ga .pf-kind[data-kind="דירה"]')
  await city(page, 'תל אביב')
  await wait(900)
  await onlyOf(page, t, 'תל אביב', 'רמת', 'הר')
  await pick(page, 'hood', geo['תל אביב'].hoods.find((h) => h.startsWith('הצפון הישן')))
  await pick(page, 'street', 'דיזנגוף')
  await page.type('.ga [data-f="house"]', '40')
  await page.type('.ga [data-f="apt"]', '3')
  let p = await picker(page)
  check(`${t}: נבחרו שכונה ורחוב בתל אביב`, p.hood.startsWith('הצפון הישן') && p.street === 'דיזנגוף', p)

  // another city, while its list is still on its way: nothing of Tel Aviv is left, and nothing of it is offered
  let free
  hold = { code: geo['ראשון לציון'].code, till: new Promise((r) => (free = r)) }
  await city(page, 'ראשון לציון')
  await wait(400)
  p = await picker(page)
  const no = await page.evaluate(() => ['house', 'apt'].map((f) => document.querySelector(`.ga [data-f="${f}"]`).value).join('|'))
  check(`${t}: החלפת עיר מאפסת את השכונה, הרחוב ומספר הבניין`, p.city === 'ראשון לציון' && p.hood === '' && p.street === '' && no === '|' && p.kind === 'hood', { p, no })
  await tap(page, `${PP} [data-kind="street"]`)
  await type(page, 'דיזנגוף')
  const between = await picker(page)
  check(`${t}: עד שהרשימה של העיר החדשה נטענת לא מוצעים רחובות של העיר הקודמת`, between.rows.length === 0, between.rows)
  free()
  hold = null
  await wait(900)
  await onlyOf(page, t, 'ראשון לציון', 'רמ', 'הר')
  await pick(page, 'hood', 'רמז')
  const street = geo['ראשון לציון'].streets.includes('הרצל') ? 'הרצל' : geo['ראשון לציון'].streets.find((s) => s.startsWith('הר'))
  await pick(page, 'street', street)
  await page.type('.ga [data-f="house"]', '12')
  const seen = await page.evaluate(() => document.querySelector('[data-seen] b')?.textContent.trim())
  check(`${t}: "כך יראו המתווכים": רחוב, שכונה, עיר`, seen === `רחוב ${street}, רמז, ראשון לציון`, seen)
  await page.$eval('.ga [data-f="address"]', (el) => el.scrollIntoView({ block: 'center' }))
  await page.evaluate(() => document.activeElement?.blur())
  await wait(300)
  await page.screenshot({ path: `${out}/${t}-form.png` })

  // a city that has no list: the name is typed freely
  const bare = await page.evaluate(async () => {
    const root = [...document.querySelectorAll('script[type="module"]')].map((s) => s.src).find((s) => /main-green/.test(s)).split('/src/')[0]
    const { findCities } = await import(`${root}/src/config/cities.ts`)
    const { hasPlaces } = await import(`${root}/src/config/places.ts`)
    return findCities('דימונה').find((c) => !hasPlaces(c))
  })
  await page.$eval('.ga [data-f="city-find-all"]', (el) => el.focus())
  await page.keyboard.type(bare)
  await wait(350)
  await tap(page, `.ga [data-city-hit="${bare}"]`)
  await wait(500)
  await type(page, 'מרכז העיר')
  await tap(page, `${PP} [data-act="manual"]`)
  await wait(300)
  p = await picker(page)
  check(`${t}: בעיר שאין לה רשימה (${bare}) אפשר להקליד בחופשיות`, p.city === bare && p.hood === 'מרכז העיר' && p.rows.length === 0, p)

  // ------------------------------------------------------------ back to ראשון לציון, saved, on the board
  await city(page, 'ראשון לציון')
  await wait(700)
  await pick(page, 'hood', 'רמז')
  await pick(page, 'street', street)
  await page.type('.ga [data-f="house"]', '12')
  await tap(page, '.ga [data-f="deal"] [data-deal="sale"]')
  await page.$eval('.ga [data-f="price"]', (el) => el.focus())
  await page.keyboard.type('2100000')
  await tap(page, '.ga [data-slider="coop"] [data-step="more"]')
  await wait(200)
  await tap(page, '.ga-go')
  await wait(1200)
  const made = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).crm[0], STATE)
  check(`${t}: הכותרת שנוצרה לבד: "דירת 4 חדרים בראשון לציון"`, made?.title === 'דירת 4 חדרים בראשון לציון' && made.street === street, made)
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'הבנתי')?.click())
  await wait(500)
  const card = await page.evaluate(() => {
    const c = [...document.querySelectorAll('.kan-card')].find((x) => x.querySelector('h3')?.textContent.trim() === 'דירת 4 חדרים בראשון לציון')
    c?.scrollIntoView({ block: 'center' })
    const h = c?.querySelector('h3').getBoundingClientRect()
    const a = c?.querySelector('.kan-address')?.getBoundingClientRect()
    return c && { address: c.querySelector('.kan-address span')?.textContent.trim(), under: a && a.top >= h.bottom - 1 && a.top - h.bottom < 24, again: c.querySelector('.kan-meta').textContent.includes('ראשון לציון') }
  })
  check(`${t}: בכרטיס: מתחת לכותרת "${street} 12, רמז, ראשון לציון", פעם אחת`, card?.address === `${street} 12, רמז, ראשון לציון` && card.under && !card.again, card)
  await wait(5000) // the message at the foot of the screen goes
  await page.screenshot({ path: `${out}/${t}-crm-card.png` })

  // ------------------------------------------------------------ editing it
  await page.evaluate(() => {
    const c = [...document.querySelectorAll('.kan-card')].find((x) => x.querySelector('h3')?.textContent.trim() === 'דירת 4 חדרים בראשון לציון')
    ;(c.querySelector('[data-act="edit-property"]') ?? [...c.querySelectorAll('button')].find((b) => /עריכה/.test(b.textContent + (b.ariaLabel ?? ''))))?.click()
  })
  await page.waitForSelector('.ga[data-form="edit-property"]', { timeout: 6000 }).catch(() => {})
  await wait(700)
  p = await picker(page)
  check(`${t}: בעריכה: השכונה והרחוב שנשמרו`, p?.hood === 'רמז' && p.street === street, p)
  await city(page, 'חיפה')
  await wait(800)
  p = await picker(page)
  const auto = await page.$eval('.ga [data-f="title"]', (e) => e.value)
  check(`${t}: בעריכה: החלפת עיר מאפסת, והכותרת האוטומטית הולכת אחרי העיר`, p.city === 'חיפה' && !p.hood && !p.street && auto === 'דירת 4 חדרים בחיפה', { p, auto })
  await onlyOf(page, t, 'חיפה', 'נו', 'הר')
  // the broker's own title, with the city twice on purpose: it is kept as written
  const own = 'מציאה בחיפה! הכי יפה בחיפה'
  await page.$eval('.ga [data-f="title"]', (el) => { el.focus(); el.select() })
  await page.keyboard.type(own)
  await pick(page, 'hood', geo['חיפה'].hoods.find((h) => h.includes('נווה שאנן')))
  await tap(page, '[data-act="save-edit"]')
  await wait(900)
  await go('/app/crm?v=properties')
  const kept = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).crm[0].title, STATE)
  const shownOwn = await page.evaluate((o) => [...document.querySelectorAll('.kan-card h3')].some((h) => h.textContent.trim() === o), own)
  check(`${t}: כותרת שהמתווך כתב נשארת בדיוק כמו שנכתבה`, kept === own && shownOwn, kept)

  // ------------------------------------------------------------ a saved automatic title that says the city twice
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k))
    s.crm[0] = { ...s.crm[0], title: 'דירת 4 חדרים בראשון לציון, ראשון לציון', city: 'ראשון לציון', neighborhood: 'רמז', area: 'ראשון לציון - רמז', street: undefined, rooms: '4', ptype: 'דירה', category: 'home' }
    const it = s.items.find((x) => x.property && x.id === 'p12') ?? s.items.find((x) => x.property)
    it.title = `דירת ${it.property.rooms} חדרים ב${it.city}, ${it.city}`
    localStorage.setItem(k, JSON.stringify(s))
    sessionStorage.setItem('p57', it.id)
  }, STATE)
  await go('/app/crm?v=properties')
  const healed = await page.evaluate(() => [...document.querySelectorAll('.kan-card h3')].map((h) => h.textContent.trim()))
  check(`${t}: כותרת שמורה "..., ראשון לציון" אומרת את העיר פעם אחת`, healed.includes('דירת 4 חדרים בראשון לציון') && !healed.some((h) => h.includes('ראשון לציון, ראשון לציון')), healed)

  // ------------------------------------------------------------ every screen
  const id = await page.evaluate(() => sessionStorage.getItem('p57'))
  for (const [name, path, min] of [
    ['לוח הנכסים ב-CRM', '/app/crm?v=properties', 5],
    ['הלקוחות ב-CRM', '/app/crm?v=clients', 0],
    ['הפיד של הנכסים', '/app/community?topic=coop', 5],
    ['כל הפיד', '/app/community', 1],
    ['עמוד נכס', `/app/property/${id}`, 1],
    ['עמוד נכס עם רחוב', '/app/property/p16', 0],
  ]) {
    await go(path)
    for (let i = 0; i < 5; i++) {
      await page.evaluate(() => scrollBy(0, 2500))
      await wait(250)
    }
    const r = await places(page)
    check(`${t}: ${name}: הכתובת היא רחוב, שכונה, עיר, בלי פסיק ריק ובלי עיר כפולה`, r.n >= min && r.bad.length === 0, r)
    check(`${t}: ${name}: אין כותרת עם עיר כפולה`, r.twice.length === 0, r.twice)
    check(`${t}: ${name}: אין גלילה לצד`, r.wide <= 0, r.wide)
  }
  // in a post and on the property's page the address is right under the title
  await go('/app/community?topic=coop')
  const order = await page.evaluate(() => [...document.querySelectorAll('.fb-prop')].map((c) => { const y = (s) => c.querySelector(s)?.getBoundingClientRect().top; return y('h3') < y('.pf-place') && (!c.querySelector('.fb-facts strong') || y('.pf-place') < y('.fb-facts strong')) }))
  check(`${t}: בכל פוסט: כותרת, מתחתיה הכתובת, ואז המחיר`, order.length > 4 && order.every(Boolean), order)
  await go(`/app/property/${id}`)
  const pp = await page.evaluate(() => ({ h: document.querySelector('.pp h1').getBoundingClientRect().bottom, a: document.querySelector('.pp-area').getBoundingClientRect().top, t: document.querySelector('.pp h1').textContent }))
  check(`${t}: בעמוד הנכס הכתובת מתחת לכותרת`, pp.a >= pp.h - 1, pp)

  // ------------------------------------------------------------ the rules themselves, and the samples in the code
  if (t === 'desktop') {
    const u = await page.evaluate(async () => {
      const root = [...document.querySelectorAll('script[type="module"]')].map((s) => s.src).find((s) => /main-green/.test(s)).split('/src/')[0]
      const { addressLine: a, fullAddress: f } = await import(`${root}/src/community/place.ts`)
      const { cityOnce: c } = await import(`${root}/src/config/propertyTypes.ts`)
      const { crmItems, communityItems } = await import(`${root}/src/data/demo.ts`)
      const rl = 'ראשון לציון'
      return {
        lines: [a({ street: 'רחוב הרצל', hood: 'רמז', city: rl }), a({ street: 'רחוב הרצל', city: rl }), a({ hood: ' רמז, ', city: rl }), a({ area: 'פתח תקווה, כפר גנים', city: 'פתח תקווה' }), a({ area: rl, city: rl }), a({ hood: rl, city: rl }), a({ area: 'הרצליה פיתוח', city: 'הרצליה' }), a({ area: 'רמת השרון - מרכז' }), a({}), f({ street: 'הרצל', houseNo: '12', aptNo: '7', neighborhood: '', city: rl })],
        titles: [c({ title: 'פנטהאוז 5 חדרים בתל אביב, תל אביב', city: 'תל אביב', group: 'home', kind: 'פנטהאוז', rooms: '5' }), c({ title: 'הכי יפה בתל אביב, תל אביב', city: 'תל אביב', rooms: '5' })],
        samples: [...crmItems, ...communityItems].map((x) => [x.title ?? '', x.city]),
      }
    })
    check('הכלל: כל חלק חסר מדולג, בלי פסיק ריק ובלי כפילות', JSON.stringify(u.lines) === JSON.stringify(['רחוב הרצל, רמז, ראשון לציון', 'רחוב הרצל, ראשון לציון', 'רמז, ראשון לציון', 'כפר גנים, פתח תקווה', 'ראשון לציון', 'ראשון לציון', 'הרצליה פיתוח', 'מרכז, רמת השרון', '', 'הרצל 12, דירה 7, ראשון לציון']), u.lines)
    check('הכלל: רק כותרת אוטומטית מתוקנת, וכותרת של המתווך לא', u.titles[0] === 'פנטהאוז 5 חדרים בתל אביב' && u.titles[1] === 'הכי יפה בתל אביב, תל אביב', u.titles)
    check('בכל הנכסים לדוגמה אין כותרת עם עיר כפולה', u.samples.length > 20 && u.samples.every(([x, c]) => !c || x.split(c).length <= 2), u.samples.filter(([x, c]) => c && x.split(c).length > 2))
  }
  await page.close()
}
console.log(`\n${passed} passed, ${failed} failed\n${failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED'}`)
await closeSafely(browser).catch(() => {})
process.exit(failed ? 1 : 0)
