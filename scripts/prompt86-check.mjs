// פרומפט 86: מפת השכונות ומאגר הרחובות של 10 ערי הבטא.
// בודק: (1) לכל עיר יש מאגר רחובות רשמי מלא ורשימת שכונות לבחירה, ומפה שכל שכונה בה נבחרת בלחיצה.
// (2) בראשון לציון, בטלפון ובמחשב: שכונות מלאות במפה, חיפוש שכונה, בחירה ואישור שמעדכנים את הטופס, וחיפוש רחוב.
// (3) אין גלילה אופקית ביום ובלילה, והנתונים נטענים רק כשצריך אותם (לא עם העמוד).
// הרצה: node scripts/prompt86-check.mjs     (PART=data|rishon|cities|street בוחר חלק; הצילומים ב-_shots/prompt-86)
import puppeteer from 'puppeteer-core'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'
import fs from 'node:fs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = '_shots/prompt-86'
fs.mkdirSync(out, { recursive: true })
const PART = process.env.PART ?? ''
const want = (p) => !PART || PART.split(',').includes(p)
let pass = 0
let fail = 0
const check = (name, ok, detail = '') => {
  ok ? pass++ : fail++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ']'}`)
}

/** the ten cities of the beta: the name in the app, the name in the state's list */
const BETA = [
  ['תל אביב', 'תל אביב - יפו'],
  ['ירושלים', 'ירושלים'],
  ['נתניה', 'נתניה'],
  ['ראשון לציון', 'ראשון לציון'],
  ['חיפה', 'חיפה'],
  ['פתח תקווה', 'פתח תקווה'],
  ['רמת גן', 'רמת גן'],
  ['חולון', 'חולון'],
  ['הרצליה', 'הרצליה'],
  ['אשדוד', 'אשדוד'],
]
const index = JSON.parse(fs.readFileSync('src/config/geo-index.json', 'utf8'))
const streetIndex = JSON.parse(fs.readFileSync('src/config/street-hoods-index.json', 'utf8'))
const cityFile = (city) => JSON.parse(fs.readFileSync(`public/geo/${index[city].code}.json`, 'utf8'))
/** the map the app shows: the city's own official layer when there is one */
const shownMap = (city) => {
  const f = `public/geo/official/${index[city].code}.json`
  return index[city].official && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).map : cityFile(city).map
}
const namesOf = (map) => [...(map?.hoods ?? []).map((h) => h.n), ...(map?.pts ?? []).map((p) => p.n)]

/* ------------------------------------------------------------------ 1. the data of the ten cities */
if (want('data')) {
  for (const [city] of BETA) {
    const row = index[city]
    check(`${city}: נמצאת ברשימת הערים`, !!row)
    if (!row) continue
    const f = cityFile(city)
    const map = shownMap(city)
    const names = namesOf(map)
    check(`${city}: מאגר רחובות רשמי של מאות רחובות (${f.streets.length})`, f.streets.length >= 300, f.streets.length)
    check(`${city}: אין רחוב כפול ואין רווחים מיותרים`, new Set(f.streets).size === f.streets.length && f.streets.every((s) => s === s.trim() && !/\s{2,}/.test(s)))
    check(`${city}: רשימת שכונות מלאה לבחירה (${f.hoods.length})`, f.hoods.length >= 20, f.hoods.length)
    check(`${city}: יש מפה, ובה ${names.length} שכונות שנבחרות בלחיצה (${map?.hoods.length ?? 0} מצוירות, ${map?.pts?.length ?? 0} תגיות)`, !!map && names.length >= 15, names.length)
    check(`${city}: כל שכונה במפה נמצאת גם ברשימת החיפוש`, names.every((n) => f.hoods.includes(n)), names.filter((n) => !f.hoods.includes(n)).slice(0, 5))
    check(`${city}: כל גבול וכל תגית בתוך תחום העיר`, !!map && [...map.geo.hoods.map((h) => h.l), ...(map.pts ?? []).map((p) => p.p)].every((p) => p[0] >= map.geo.bounds[0] - 0.02 && p[0] <= map.geo.bounds[2] + 0.02 && p[1] >= map.geo.bounds[1] - 0.02 && p[1] <= map.geo.bounds[3] + 0.02))
    check(`${city}: קואורדינטות ב-5 ספרות אחרי הנקודה לכל היותר`, !!map && map.geo.hoods.every((h) => h.r.every((p) => p.every((v) => Math.abs(v * 1e5 - Math.round(v * 1e5)) < 1e-6))))
    const size = fs.statSync(`public/geo/${row.code}.json`).size + (row.official ? fs.statSync(`public/geo/official/${row.code}.json`).size : 0)
    check(`${city}: קובצי העיר קלים (${Math.round(size / 1024)}KB לפני דחיסה)`, size < 420 * 1024, size)
  }
  check('ראשון לציון: במפה הרבה יותר מ-3 שכונות', namesOf(shownMap('ראשון לציון')).length > 10, namesOf(shownMap('ראשון לציון')).length)
  // nothing of the lists rides in the page's own code: the page knows only the small index
  const places = fs.readFileSync('src/config/places.ts', 'utf8')
  check('טעינה עצלנית: קוד העמוד מייבא רק את האינדקס הקטן, וקובץ העיר נמשך ב-fetch עם מטמון בזיכרון', /import INDEX from '\.\/geo-index\.json'/.test(places) && /fetch\(asset\(`geo\/\$\{row\.code\}\.json`\)\)/.test(places) && /const cache = new Map/.test(places) && !/import .*geo\/\d+\.json/.test(places))
  check('טעינה עצלנית: האינדקס שנכנס לקוד קטן מ-6KB', fs.statSync('src/config/geo-index.json').size + fs.statSync('src/config/street-hoods-index.json').size < 6 * 1024)
  check('טעינה עצלנית: המפה התלת-ממדית נטענת רק כשפותחים מפה (lazy)', /const HoodMap3D = lazy\(\(\) => import\('\.\/HoodMap3D'\)\)/.test(fs.readFileSync('src/components/HoodMap.tsx', 'utf8')))
}

/* ------------------------------------------------------------------ the browser */
const browser = !PART || PART !== 'data' ? await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', protocolTimeout: 300000, args: ['--hide-scrollbars', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }) : null
guard(() => browser)
const wait = (ms) => settle(() => browser, ms)
const DEV = { phone: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, desk: { width: 1440, height: 900 } }

async function open(dev, mode) {
  const page = await browser.newPage()
  const errors = []
  const reqs = []
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)))
  page.on('request', (r) => reqs.push(r.url()))
  await page.setViewport(DEV[dev])
  await page.evaluateOnNewDocument((m) => {
    try {
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 }))
    } catch {}
  }, mode)
  const click = async (sel) => {
    await page.waitForSelector(sel, { visible: true, timeout: 12000 })
    await page.$eval(sel, (el) => (el.scrollIntoView({ block: 'center' }), el.click()))
    await wait(300)
  }
  const wide = () => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth)
  const shot = (name) => page.screenshot({ path: `${out}/${name}.png` })
  return { page, errors, reqs, click, wide, shot }
}
/** the property form (or a client's) with the city picked and the neighbourhood field open */
async function toField(t, city, form = 'property') {
  if (form === 'property') {
    await t.page.goto(green + '/app/crm?v=properties', { waitUntil: 'load', timeout: 90000 })
    await wait(1300)
    await t.click('[data-act="new-card"]')
    await t.page.waitForSelector('.ga-fields', { visible: true, timeout: 15000 })
    await wait(500)
    if (!(await t.page.$(`.ga [data-city="${city}"]`))) await t.click('.ga [data-act="more-cities"]')
    await t.click(`.ga [data-city="${city}"]`)
  } else {
    await t.page.goto(green + '/app/crm?v=clients', { waitUntil: 'load', timeout: 90000 })
    await wait(1300)
    await t.page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'לקוח חדש')?.click())
    await t.page.waitForSelector('.nc', { visible: true, timeout: 12000 })
    await wait(600)
    // a city that is not among the first ones is behind "עוד ערים"
    if (!(await t.page.$(`.nc .nc-pick[data-city="${city}"]`))) await t.page.evaluate(() => document.querySelector('.nc .nc-pick.is-more')?.click())
    await wait(300)
    await t.click(`.nc .nc-pick[data-city="${city}"]`)
    await wait(500)
  }
  const sel = form === 'property' ? '[data-places="property"]' : '.nc [data-places]'
  await t.page.waitForSelector(sel, { timeout: 12000 })
  // a field of neighbourhoods alone has no "שכונה / רחוב" tabs
  if (await t.page.$(`${sel} [data-kind="hood"]`)) await t.click(`${sel} [data-kind="hood"]`)
  return sel
}
async function openMap(t, sel) {
  // the button wakes up once the city's own file has come
  await t.page.waitForSelector(`${sel} [data-act="open-map"]:not([disabled])`, { visible: true, timeout: 20000 })
  await t.click(`${sel} [data-act="open-map"]`)
  await t.page.waitForSelector('[data-hood-map]', { visible: true, timeout: 15000 })
  const ok = await t.page.waitForSelector('[data-map-stage][data-intro="done"], [data-hood-map][data-map-mode="flat"] svg', { timeout: 30000 }).then(() => true, () => false)
  await wait(900)
  return ok
}
const mapState = (page) =>
  page.evaluate(() => {
    const m = document.querySelector('[data-hood-map]')
    if (!m) return null
    return {
      mode: m.dataset.mapMode,
      source: m.dataset.mapSource,
      count: Number(m.dataset.mapCount),
      drawn: Number(m.dataset.mapDrawn),
      tags: Number(m.dataset.mapTags),
      pickable: new Set([...m.querySelectorAll('[data-hood]')].map((b) => b.dataset.hood)).size,
      pins: m.querySelectorAll('[data-pin]').length,
      chips: [...m.querySelectorAll('[data-map-chip]')].map((c) => c.dataset.mapChip),
      chipX: m.querySelectorAll('[data-map-chip] [data-act="map-chip-off"]').length,
      ok: m.querySelector('[data-act="map-done"]')?.textContent.trim(),
      okOff: m.querySelector('[data-act="map-done"]')?.disabled,
      hatch: /אין גבול שכונה במפה הפתוחה/.test(m.querySelector('[data-map-legend]')?.innerText ?? ''),
      search: !!m.querySelector('[data-f="map-search"]'),
      placeholder: m.querySelector('[data-f="map-search"]')?.placeholder,
      rtl: getComputedStyle(m).direction,
      zoom: Number(m.querySelector('[data-map-stage]')?.dataset.zoom ?? 0),
    }
  })
/** types in the map's search and gives back the names it offers */
async function mapSearch(t, text) {
  await t.page.$eval('[data-f="map-search"]', (el) => el.focus())
  await t.page.evaluate(() => {
    const el = document.querySelector('[data-f="map-search"]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await t.page.type('[data-f="map-search"]', text)
  await wait(350)
  return t.page.evaluate(() => [...document.querySelectorAll('[data-map-find]')].map((b) => b.dataset.mapFind))
}
/** green over white or white over green: the contrast of a picked chip */
const contrastOfChip = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-map-chip]')
    if (!el) return 0
    const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number)
    const lum = (c) => {
      const [r, g, b] = rgb(c).map((v) => {
        const x = v / 255
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const cs = getComputedStyle(el)
    const [a, b] = [lum(cs.color), lum(cs.backgroundColor)].sort((x, y) => y - x)
    return Math.round(((a + 0.05) / (b + 0.05)) * 10) / 10
  })

/* ------------------------------------------------------------------ 2. ראשון לציון, on a phone and on a computer */
if (want('rishon')) {
  const CITY = 'ראשון לציון'
  const map = shownMap(CITY)
  const all = namesOf(map)
  const streets = cityFile(CITY).streets
  for (const [dev, mode] of [['phone', 'night'], ['desk', 'day'], ['phone', 'day'], ['desk', 'night']]) {
    const tag = `${CITY} ${dev === 'phone' ? '390' : '1440'} ${mode === 'night' ? 'לילה' : 'יום'}`
    const t = await open(dev, mode)
    await t.page.goto(green + '/app/crm?v=properties', { waitUntil: 'load', timeout: 90000 })
    await wait(1200)
    check(`${tag}: לפני שנבחרה עיר לא נמשך שום קובץ רחובות או מפה`, !t.reqs.some((u) => /\/geo\/\d+\.json|\/geo\/official\/|\/geo\/streets\/|maplibre|openfreemap/.test(u)), t.reqs.filter((u) => /\/geo\//.test(u)))
    const sel = await toField(t, CITY)
    await wait(700)
    // (the form may open on another city first: that one's file is fetched too, never the whole country's)
    const cityFiles = [...new Set(t.reqs.filter((u) => /\/geo\/\d+\.json/.test(u)).map((u) => u.match(/\/geo\/(\d+)\.json/)[1]))]
    check(`${tag}: אחרי בחירת העיר נמשך הקובץ שלה, ולא של כל הערים (${cityFiles.length} מתוך ${Object.keys(index).length})`, cityFiles.includes(String(index[CITY].code)) && cityFiles.length <= 2 && !t.reqs.some((u) => /maplibre|openfreemap/.test(u)), cityFiles)
    check(`${tag}: הטופס בלי גלילה אופקית`, (await t.wide()) <= 0, await t.wide())

    // a street: "רחוב הרצל" and "הרצל" find the same real streets
    // prompt 87: in the ten cities of the beta the street waits for its neighbourhood: "הרצל" runs in נחלת יהודה
    // (the form may open with the neighbourhood the round before left in the draft: it is put back at the end)
    const hadHood = await t.page.$eval(sel, (el) => el.dataset.hoodValue)
    const setHood = async (name) => {
      if ((await t.page.$eval(sel, (el) => el.dataset.hoodValue)) === name) return
      await t.click(`${sel} [data-kind="hood"]`)
      await t.page.type(`${sel} [data-f="hood-search"]`, name)
      await t.page.waitForSelector(`${sel} [data-list="hood"] [data-pick]`, { timeout: 15000 })
      await wait(300)
      await t.page.evaluate((s, n) => [...document.querySelectorAll(`${s} [data-list="hood"] [data-pick]`)].find((b) => b.dataset.pick === n)?.click(), sel, name)
      await wait(500)
    }
    await setHood('נחלת יהודה')
    await t.click(`${sel} [data-kind="street"]`)
    await t.page.waitForSelector(`${sel} [data-f="street-search"]`, { visible: true, timeout: 15000 })
    const typeStreet = async (text) => {
      await t.page.evaluate((s) => {
        const el = document.querySelector(`${s} [data-f="street-search"]`)
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '')
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }, sel)
      await t.page.type(`${sel} [data-f="street-search"]`, text)
      await wait(220)
      return t.page.evaluate((s) => [...document.querySelectorAll(`${s} [data-list="street"] [data-pick]`)].map((b) => b.dataset.pick), sel)
    }
    const plain = await typeStreet('הרצל')
    const withWord = await typeStreet('רחוב הרצל')
    check(`${tag}: חיפוש "הרצל" מחזיר רחובות אמיתיים מהמאגר הרשמי (${plain.length})`, plain.length >= 1 && plain.every((s) => streets.includes(s)) && plain.some((s) => s.includes('הרצל')), plain)
    check(`${tag}: "רחוב הרצל" ו"הרצל" מחזירים אותן תוצאות`, withWord.length >= 1 && JSON.stringify(withWord) === JSON.stringify(plain), [withWord.slice(0, 4), plain.slice(0, 4)])
    if (dev === 'phone' && mode === 'day') {
      // the picture: a street list of ראשון לציון, inside the neighbourhood picked
      await typeStreet('הר')
      await t.page.evaluate((x) => {
        const el = document.querySelector(x)
        const box = [...document.querySelectorAll('*')].find((n) => n.contains(el) && n.scrollHeight > n.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(n).overflowY)) ?? document.scrollingElement
        box.scrollTop += el.getBoundingClientRect().top - 110
      }, sel)
      await wait(400)
      await t.shot('3-rishon-street-search-390')
    }
    await typeStreet('')
    // the neighbourhood goes back to what it was, so the map below starts as it always did
    if (hadHood) await setHood(hadHood)
    else await t.page.evaluate((s) => document.querySelector(`${s} [data-chip="hood"] [data-act="remove-chip"]`)?.click(), sel)
    await wait(300)
    await t.click(`${sel} [data-kind="hood"]`)

    // the map: full of neighbourhoods, a search, a pick, a confirm
    const ok = await openMap(t, sel)
    const s = await mapState(t.page)
    check(`${tag}: המפה נפתחה (${s?.mode})`, ok && !!s, s)
    if (!s) {
      await t.page.close()
      continue
    }
    check(`${tag}: במפה ${s.count} שכונות לבחירה, לא 3 (${s.drawn} מצוירות, ${s.tags} תגיות)`, s.count === all.length && s.count > 10 && s.pickable === all.length, s)
    check(`${tag}: אין אזור מקווקו של "אין גבול שכונה"`, !s.hatch)
    check(`${tag}: שדה "חיפוש שכונה..." בראש החלון, מימין לשמאל`, s.search && s.placeholder === 'חיפוש שכונה...' && s.rtl === 'rtl', s)
    check(`${tag}: המפה הפתוחה בלי גלילה אופקית`, (await t.wide()) <= 0, await t.wide())
    if (s.tags > 0 && s.mode === '3d') check(`${tag}: התגיות מצוירות על המפה במקומן (${s.pins})`, s.pins >= Math.min(8, s.tags), s.pins)
    if (dev === 'phone' && mode === 'night') await t.shot('1-rishon-map-night-390')
    if (dev === 'desk' && mode === 'day') await t.shot('4-rishon-map-day-1440')

    // the search: a real neighbourhood of the map, found by its first letters, picked, and the map comes to it
    const target = all.find((n) => n.length >= 5 && all.filter((x) => x.startsWith(n.slice(0, 4))).length <= 3) ?? all[0]
    const found = await mapSearch(t, target.slice(0, 4))
    check(`${tag}: חיפוש "${target.slice(0, 4)}" מוצא את ${target}`, found.includes(target) && found.every((n) => all.includes(n)), found)
    const none = await mapSearch(t, 'קקקקק')
    check(`${tag}: חיפוש של שם שלא קיים לא ממציא שכונה`, none.length === 0 && !!(await t.page.$('[data-map-found-none]')))
    await mapSearch(t, target.slice(0, 4))
    const z0 = s.zoom
    await t.page.evaluate((n) => document.querySelector(`[data-map-find="${CSS.escape(n)}"]`)?.click(), target)
    await wait(1700)
    const s2 = await mapState(t.page)
    check(`${tag}: הבחירה מהחיפוש מסמנת את השכונה כתגית עם X`, s2.chips.length === 1 && s2.chips[0] === target && s2.chipX === 1, s2.chips)
    if (s.mode === '3d') check(`${tag}: המפה מתמקדת בשכונה שנבחרה (זום ${z0} -> ${s2.zoom})`, s2.zoom > z0 + 0.3, [z0, s2.zoom])
    check(`${tag}: כפתור האישור ברור: "${s2.ok}"`, s2.ok === 'אישור שכונה אחת' && !s2.okOff, s2.ok)
    const ratio = await contrastOfChip(t.page)
    check(`${tag}: צבע הבחירה ירוק אמרלד חד (ניגודיות ${ratio})`, ratio >= 4.5, ratio)
    // the X lets it go, and another one is picked on the map itself
    await t.page.evaluate(() => document.querySelector('[data-map-chip] [data-act="map-chip-off"]').click())
    await wait(400)
    const s3 = await mapState(t.page)
    check(`${tag}: ה-X מסיר את השכונה, והכפתור כבוי כשאין בחירה`, s3.chips.length === 0 && s3.okOff === true, s3)
    const other = all.find((n) => n !== target)
    await t.page.evaluate((n) => document.querySelector(`[data-hood-map] [data-hood="${CSS.escape(n)}"]`)?.dispatchEvent(new MouseEvent('click', { bubbles: true })), other)
    await wait(600)
    const s4 = await mapState(t.page)
    check(`${tag}: לחיצה על שכונה במפה בוחרת אותה`, s4.chips.length === 1 && s4.chips[0] === other, s4.chips)
    check(`${tag}: גם אחרי בחירה אין גלילה אופקית`, (await t.wide()) <= 0, await t.wide())
    await t.click('[data-act="map-done"]')
    await wait(500)
    const form = await t.page.evaluate((x) => ({ hood: document.querySelector(x)?.dataset.hoodValue, map: !!document.querySelector('[data-hood-map]'), chip: document.querySelector(`${x} [data-chip="hood"]`)?.dataset.name }), sel)
    check(`${tag}: האישור סוגר את המפה ומעדכן את השכונה בטופס`, form.hood === other && form.chip === other && !form.map, form)
    check(`${tag}: אין שגיאות במסך`, t.errors.length === 0, t.errors.slice(0, 3))
    await t.page.close()
  }
}

/* ------------------------------------------------------------------ 3. every city of the beta opens a full map */
if (want('cities')) {
  for (const [i, [city]] of BETA.entries()) {
    if (process.env.CITY && process.env.CITY !== city) continue
    const dev = i % 2 ? 'desk' : 'phone'
    const mode = city === 'ירושלים' || city === 'חיפה' ? 'day' : i % 3 ? 'night' : 'day'
    const pick = city === 'ירושלים' ? 'phone' : dev
    const t = await open(pick, mode)
    const tag = `${city} ${pick === 'phone' ? '390' : '1440'} ${mode === 'night' ? 'לילה' : 'יום'}`
    const all = namesOf(shownMap(city))
    // a client's search: several neighbourhoods
    const sel = await toField(t, city, 'client')
    const ok = await openMap(t, sel).catch((e) => (console.log('  open-map:', String(e.message).slice(0, 160), '| button:', JSON.stringify(t.reqs.filter((u) => /geo\//.test(u)).slice(-4))), false))
    const s = await mapState(t.page)
    check(`${tag}: המפה נפתחה ובה ${s?.count} שכונות לבחירה`, ok && !!s && s.count === all.length && s.pickable === all.length && s.count >= 15, s)
    if (s) {
      check(`${tag}: אין אזור מקווקו וריק`, !s.hatch)
      check(`${tag}: בלי גלילה אופקית`, (await t.wide()) <= 0, await t.wide())
      const two = [all[Math.floor(all.length / 3)], all[Math.floor((all.length * 2) / 3)]]
      for (const n of two) {
        await t.page.evaluate((x) => document.querySelector(`[data-hood-map] [data-hood="${CSS.escape(x)}"]`)?.dispatchEvent(new MouseEvent('click', { bubbles: true })), n)
        await wait(450)
      }
      const s2 = await mapState(t.page)
      check(`${tag}: שתי שכונות נבחרות, שתי תגיות עם X, והכפתור אומר "אישור 2 שכונות"`, s2.chips.length === 2 && s2.chipX === 2 && s2.ok === 'אישור 2 שכונות', s2)
      if (city === 'ירושלים') await t.shot('2-jerusalem-map-day-390')
      if (city === 'נתניה') await t.shot('5-netanya-map-1440')
      await t.click('[data-act="map-done"]')
      await wait(500)
      const got = await t.page.evaluate((x) => (document.querySelector(x)?.dataset.hoodValue ?? '').split('|').filter(Boolean), sel)
      check(`${tag}: האישור מעדכן את שתי השכונות בטופס`, two.every((n) => got.includes(n)) && got.length === 2, got)
    }
    check(`${tag}: אין שגיאות במסך`, t.errors.length === 0, t.errors.slice(0, 3))
    await t.page.close()
  }
}

/* ------------------------------------------------------------------ 4. a street fills its neighbourhood, or offers a few */
if (want('street')) {
  // prompt 87: in the ten cities of the beta the neighbourhood is picked first, and the street inside it. A street of
  // one neighbourhood is found there; a street of several is found in each of them, and stays when one gives way to another
  for (const city of ['ראשון לציון', 'חיפה']) {
    if (!streetIndex[city]) {
      check(`${city}: יש מיפוי רחוב לשכונה`, false, 'no file')
      continue
    }
    const of = JSON.parse(fs.readFileSync(`public/geo/streets/${streetIndex[city]}.json`, 'utf8')).streets
    const names = namesOf(shownMap(city))
    check(`${city}: מיפוי רחוב לשכונה מאומת מהמפה (${Object.keys(of).length} רחובות), וכל שכונה בו היא שכונה מצוירת`, Object.keys(of).length >= 50 && Object.values(of).every((h) => h.every((n) => names.includes(n))), Object.keys(of).length)
    const one = Object.keys(of).find((s) => of[s].length === 1)
    const many = Object.keys(of).find((s) => of[s].length >= 2)
    const t = await open('phone', 'day')
    const sel = await toField(t, city)
    const now = () => t.page.evaluate((x) => ({ hood: document.querySelector(x).dataset.hoodValue, street: document.querySelector(x).dataset.streetValue, manual: !!document.querySelector(`${x} [data-act="manual"]`) }), sel)
    const pickHood = async (hood) => {
      await t.click(`${sel} [data-kind="hood"]`)
      await t.page.type(`${sel} [data-f="hood-search"]`, hood)
      await wait(250)
      await t.page.evaluate((x, n) => [...document.querySelectorAll(`${x} [data-list="hood"] [data-pick]`)].find((b) => b.dataset.pick === n)?.click(), sel, hood)
      await wait(350)
    }
    const pickStreet = async (street) => {
      await t.click(`${sel} [data-kind="street"]`)
      await t.page.type(`${sel} [data-f="street-search"]`, street)
      await wait(250)
      const manual = (await now()).manual
      await t.page.evaluate((x, n) => [...document.querySelectorAll(`${x} [data-list="street"] [data-pick]`)].find((b) => b.dataset.pick === n)?.click(), sel, street)
      await wait(350)
      return { ...(await now()), manual }
    }
    if (one) {
      await pickHood(of[one][0])
      const r = await pickStreet(one)
      check(`${city}: הרחוב "${one}" נבחר בתוך השכונה שלו "${of[one][0]}", בלי "להוסיף ידנית"`, r.street === one && r.hood === of[one][0] && !r.manual, r)
      await t.page.evaluate((x) => document.querySelector(`${x} [data-chip="hood"] [data-act="remove-chip"]`)?.click(), sel)
      await wait(300)
    }
    if (many) {
      await pickHood(of[many][1])
      const r = await pickStreet(many)
      check(`${city}: הרחוב "${many}" עובר בכמה שכונות, ונבחר גם בתוך "${of[many][1]}"`, r.street === many && r.hood === of[many][1], r)
      // the other neighbourhood of the same street: the street stays
      await pickHood(of[many][0])
      const kept = await now()
      check(`${city}: מעבר לשכונה אחרת של אותו רחוב ("${of[many][0]}") משאיר את הרחוב`, kept.street === many, kept)
      const hood = await t.page.evaluate((x) => document.querySelector(x).dataset.hoodValue, sel)
      check(`${city}: לחיצה אחת על צ'יפ בוחרת את השכונה`, hood === of[many][0], hood)
      check(`${city}: בלי גלילה אופקית`, (await t.wide()) <= 0)
    }
    check(`${city}: אין שגיאות במסך`, t.errors.length === 0, t.errors.slice(0, 3))
    await t.page.close()
  }
}

await closeSafely(browser)
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
