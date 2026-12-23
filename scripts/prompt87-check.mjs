// פרומפט 87: שדה הרחוב נעול לשכונה ב-10 ערי הבטא.
// בודק: (1) בראשון לציון, בטלפון ובמחשב, ביום ובלילה: בלי שכונה הרחוב חסום עם "בחרו שכונה קודם"; אחרי שכונה
//     מוצגים רק הרחובות שלה, אין "להוסיף ידנית", ורחוב משכונה אחרת לא נכנס בשום דרך.
// (2) החלפת שכונה מנקה רחוב שלא שייך אליה, עם מספר הבניין והדירה, ואומרת את זה.
// (3) חיפוש עם "רחוב" ועם גרשיים, וכתיב מוכר כמו "נווה שאנן". (4) רחוב ארוך (דיזנגוף, אבן גבירול) בכל השכונות שלו.
// (5) שכונה בלי רשימה מאומתת (הרצליה). (6) עיר שלא ברשימה עובדת כמו קודם. (7) עריכה וטיוטה לא מוחקות רחוב שמור.
// (8) טעינה ושגיאת רשת. (9) בלי גלילה אופקית, והקובץ נטען רק כשבוחרים עיר.
// פרומפט 87ב, נעילה חכמה: (10) מתחת לרחובות השכונה יש קבוצה שנייה, אחרי קו מפריד: רחובות מהרשימה הרשמית שלא שויכו
//     לשום שכונה. רחוב ששויך לשכונה אחרת נשאר חסום (רשימה, הדבקה, Enter, שמירה), ואין רחוב בשתי הקבוצות.
// (11) שכונה בלי רחובות משלה (הרצליה) נפתחת על הקבוצה השנייה עם הודעה רגועה. (12) ירושלים: רחוב לא משויך נבחר ונשמר.
// (13) לקוח קונה עם עיר נעולה ועיר חופשית: "להוסיף ידנית" רק לעיר החופשית.
// הרצה: node scripts/prompt87-check.mjs   (PART=data|rishon|more|smart|net בוחר חלק; הצילומים ב-_shots/prompt-87)
import puppeteer from 'puppeteer-core'
import { CHROME_PATH, guard, settle } from './chrome-path.mjs'
import fs from 'node:fs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = '_shots/prompt-87'
fs.mkdirSync(out, { recursive: true })
const PART = process.env.PART ?? ''
const want = (p) => !PART || PART.split(',').includes(p)
let pass = 0
let fail = 0
const check = (name, ok, detail = '') => {
  ok ? pass++ : fail++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) + ']'}`)
}
// nothing hangs: the whole check ends inside four minutes, whatever happens
const dog = setTimeout(() => {
  console.log(`\nCRASH the check did not end in 4 minutes (${pass} passed, ${fail} failed so far)`)
  process.exit(2)
}, 232000)

const BETA = ['תל אביב', 'ירושלים', 'נתניה', 'ראשון לציון', 'חיפה', 'פתח תקווה', 'רמת גן', 'חולון', 'הרצליה', 'אשדוד']
const index = JSON.parse(fs.readFileSync('src/config/geo-index.json', 'utf8'))
const streetIndex = JSON.parse(fs.readFileSync('src/config/street-hoods-index.json', 'utf8'))
const cityFile = (city) => JSON.parse(fs.readFileSync(`public/geo/${index[city].code}.json`, 'utf8'))
const streetFile = (city) => JSON.parse(fs.readFileSync(`public/geo/streets/${index[city].code}.json`, 'utf8'))
/** the same key as src/config/places.ts */
const nameKey = (s) =>
  s
    .replace(/\s+/g, ' ')
    .replace(/״/g, '"')
    .replace(/׳/g, "'")
    .trim()
    .replace(/^(שכונת|שכונה|שכ'|שכ|ש'|ש|רחוב|רח'|רח)\s+/, '')
    .replace(/^(שדרות|שדרת|שד')\s*/, 'שד ')
    .replace(/^(סמטת|סמטה|סמ')\s*/, 'סמ ')
    .replace(/^כיכר\s+/, 'ככר ')
    .replace(/["'`\-–־,.()]/g, ' ')
    .replace(/וו/g, 'ו')
    .replace(/יי/g, 'י')
    .replace(/\s+/g, ' ')
    .trim()
/** the streets inside a neighbourhood, as the app reads the file: by the neighbourhood's key, and through `alias` */
const streetsOf = (city, hood) => {
  const f = streetFile(city)
  // a name the city drew in parts ("הצפון הישן") has a list of drawn names
  const drawn = [Object.entries(f.alias ?? {}).find(([n]) => nameKey(n) === nameKey(hood))?.[1] ?? hood].flat().map(nameKey)
  return Object.entries(f.streets).filter(([, hs]) => hs.some((h) => nameKey(h) === nameKey(hood) || drawn.includes(nameKey(h)))).map(([s]) => s).sort((a, b) => a.localeCompare(b, 'he'))
}
/** prompt 87b: the official streets of the city that the file ties to no neighbourhood */
const looseOf = (city) => {
  const mapped = new Set(Object.keys(streetFile(city).streets).map(nameKey))
  return cityFile(city).streets.filter((s) => !mapped.has(nameKey(s)))
}
/** a street whose name finds nothing in the second group: typing it shows that street alone, or nothing */
const alone = (city, s) => /^[א-ת ]{5,}$/.test(s) && !looseOf(city).some((x) => nameKey(x).includes(nameKey(s)))

/* ------------------------------------------------------------------ 1. the data */
// two neighbourhoods of ראשון לציון for the screens below, and a street of each that is not in the other
const RISHON = 'ראשון לציון'
const A = 'נחלת יהודה'
const B = 'רמת אליהו'
const inA = streetsOf(RISHON, A)
const inB = streetsOf(RISHON, B)
const streetA = inA.find((s) => !inB.includes(s) && alone(RISHON, s))
const streetB = inB.find((s) => !inA.includes(s) && alone(RISHON, s))
// prompt 87b, תל אביב: the old north as the city's list writes it, a street tied to פלורנטין only, and an official street tied to none
const NORTH = 'הצפון הישן'
const taFile = streetFile('תל אביב').streets
const FLOR = Object.keys(taFile).find((x) => taFile[x].join() === 'פלורנטין' && alone('תל אביב', x) && !streetsOf('תל אביב', NORTH).some((y) => nameKey(y).includes(nameKey(x))))
const TA_LOOSE = looseOf('תל אביב').find((x) => /^[א-ת ]{6,}$/.test(x) && !streetsOf('תל אביב', NORTH).some((y) => nameKey(y).includes(nameKey(x))))
if (want('data')) {
  const rows = []
  for (const city of BETA) {
    const has = !!streetIndex[city] && fs.existsSync(`public/geo/streets/${index[city]?.code}.json`)
    check(`${city}: יש קובץ רחובות לפי שכונה`, has)
    if (!has) continue
    const f = streetFile(city)
    const list = cityFile(city)
    const mapped = Object.keys(f.streets)
    const hoodsWith = list.hoods.filter((h) => streetsOf(city, h).length > 0)
    rows.push({ city, streets: list.streets.length, mapped: mapped.length, hoods: list.hoods.length, withStreets: hoodsWith.length, noStreets: list.hoods.length - hoodsWith.length })
    check(`${city}: כל רחוב ממופה הוא רחוב מהרשימה הרשמית, וכל שכונה שלו היא שכונה מהרשימה`, mapped.every((s) => list.streets.includes(s)) && Object.values(f.streets).flat().every((h) => list.hoods.includes(h)), mapped.filter((s) => !list.streets.includes(s)).slice(0, 3))
    check(`${city}: כל שם חלופי מוביל לשכונה מצוירת שיש לה רחובות`, Object.entries(f.alias ?? {}).every(([n, d]) => list.hoods.includes(n) && [d].flat().every((x) => Object.values(f.streets).some((hs) => hs.includes(x)))))
    // prompt 87b: the two groups never share a street, however it is written
    const mk = new Set(mapped.map(nameKey))
    const loose = looseOf(city)
    check(`${city}: אין רחוב שנמצא גם בקבוצת השכונה וגם בקבוצת "לא שויכו" (${mapped.length} משויכים, ${loose.length} לא משויכים)`, loose.every((x) => !mk.has(nameKey(x))) && mapped.length + loose.length >= list.streets.length - 5 && loose.length > 0, [mapped.length, loose.length, list.streets.length])
    check(`${city}: יש שכונות עם רחובות ממופים (${hoodsWith.length} מתוך ${list.hoods.length})`, hoodsWith.length >= 2, hoodsWith.length)
  }
  console.table(rows)
  // a long street is in every neighbourhood it really runs through
  const ta = streetFile('תל אביב').streets
  check(`תל אביב: דיזנגוף ממופה לכמה שכונות (${(ta['דיזנגוף'] ?? []).join(', ')})`, (ta['דיזנגוף'] ?? []).length >= 2 && ta['דיזנגוף'].some((h) => h.startsWith('הצפון הישן')), ta['דיזנגוף'])
  const ig = ta['אבן גבירול'] ?? []
  check(`תל אביב: אבן גבירול ממופה גם למרכז העיר ולצפון הישן, לא רק לצפון (${ig.length} שכונות: ${ig.join(', ')})`, ig.length >= 5 && ig.some((h) => h.startsWith('הצפון הישן')) && ig.some((h) => h.startsWith('הצפון החדש')), ig)
  check(`תל אביב: "הצפון הישן" (בלי גבול משלה) מקבלת את הרחובות של שני החלקים שלה, ובהם "אבן גבירול" ו"דיזנגוף" (${streetsOf('תל אביב', NORTH).length})`, streetsOf('תל אביב', NORTH).includes('אבן גבירול') && streetsOf('תל אביב', NORTH).includes('דיזנגוף') && Array.isArray(streetFile('תל אביב').alias?.[NORTH]))
  check(`תל אביב: יש רחוב ששויך רק לפלורנטין ("${FLOR}") ורחוב רשמי בלי שיוך ("${TA_LOOSE}") לבדיקות`, !!FLOR && !!TA_LOOSE)
  check('חיפה: "נווה שאנן" בכתיב המוכר מקבלת רחובות מאומתים', streetsOf('חיפה', 'נווה שאנן').length > 5 && streetsOf('חיפה', 'נוה שאנן').length === streetsOf('חיפה', 'נווה שאנן').length, streetsOf('חיפה', 'נווה שאנן').length)
  check('תל אביב: "נווה אביבים" מחוברת ל"נוה אביבים וסביבתה" ומקבלת את הרחובות שלה', streetsOf('תל אביב', 'נווה אביבים').length > 3 && streetFile('תל אביב').alias?.['נווה אביבים'] === 'נוה אביבים וסביבתה', streetFile('תל אביב').alias?.['נווה אביבים'])
  check(`ראשון לציון: לשתי השכונות של הבדיקה יש רחובות משלהן (${A}: ${inA.length}, ${B}: ${inB.length})`, inA.length > 5 && inB.length > 5 && !!streetA && !!streetB)
  // lazy: the page's own code knows only the small index; the city's file is fetched, kept in memory, and a failure is not kept
  const places = fs.readFileSync('src/config/places.ts', 'utf8')
  check('טעינה עצלנית: קובץ הרחובות נמשך ב-fetch כשבוחרים עיר, נשמר בזיכרון, ולא מיובא לקוד העמוד', /fetch\(asset\(`geo\/streets\/\$\{code\}\.json`\)\)/.test(places) && /const hoodCache = new Map/.test(places) && !/import .*geo\/streets/.test(places))
  check('טעינה עצלנית: האינדקס שנכנס לקוד קטן מ-6KB', fs.statSync('src/config/geo-index.json').size + fs.statSync('src/config/street-hoods-index.json').size < 6 * 1024)
  check('הנעילה חלה רק על 10 ערי הבטא', BETA.every((c) => places.includes(`'${c}'`)) && /export const LOCKED_CITIES = \[[^\]]+\]/.test(places) && places.match(/export const LOCKED_CITIES = \[([^\]]+)\]/)[1].split(',').length === 10)
}

/* ------------------------------------------------------------------ the browser */
const browser = PART === 'data' ? null : await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', protocolTimeout: 120000, args: ['--hide-scrollbars'] })
guard(() => browser)
const wait = (ms) => settle(() => browser, ms)
const DEV = { phone: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, desk: { width: 1440, height: 900 } }
const P = '[data-places="property"]'

async function open(dev, mode, store = {}) {
  // a browser of its own for every screen: no draft or saved card of one check reaches the next
  const ctx = await (browser.createBrowserContext?.() ?? browser.createIncognitoBrowserContext())
  const page = await ctx.newPage()
  const errors = []
  const reqs = []
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)))
  page.on('request', (r) => reqs.push(r.url()))
  await page.setViewport(DEV[dev])
  await page.evaluateOnNewDocument(
    (m, s) => {
      try {
        localStorage.setItem('nadlanup-demo-v1', '1')
        localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 }))
        for (const [k, v] of Object.entries(s)) if (!sessionStorage.getItem('p87-' + k)) (localStorage.setItem(k, v), sessionStorage.setItem('p87-' + k, '1'))
      } catch {}
    },
    mode,
    store,
  )
  const click = async (sel) => {
    await page.waitForSelector(sel, { visible: true, timeout: 10000 })
    await page.$eval(sel, (el) => (el.scrollIntoView({ block: 'center' }), el.click()))
    await wait(160)
  }
  const wide = () => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth)
  const shot = async (name) => {
    await page.evaluate((sel) => {
      const el = document.querySelector(sel)
      const box = el && ([...document.querySelectorAll('*')].find((n) => n.contains(el) && n.scrollHeight > n.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(n).overflowY)) ?? document.scrollingElement)
      if (box) box.scrollTop += el.getBoundingClientRect().top - 150
    }, P)
    await wait(250)
    await page.screenshot({ path: `${out}/${name}.png` })
  }
  /** what the address box shows now */
  const state = () =>
    page.evaluate((sel) => {
      const p = document.querySelector(sel)
      if (!p) return null
      const txt = (q) => p.querySelector(q)?.innerText.replace(/\s+/g, ' ').trim() ?? null
      return {
        kind: p.querySelector('.pl-kinds [aria-checked="true"]')?.dataset.kind ?? null,
        gate: p.querySelector('[data-gate]')?.dataset.gate ?? null,
        gateText: txt('[data-gate]'),
        box: !!p.querySelector('[data-f="street-search"]'),
        rows: [...p.querySelectorAll('[data-list="street"] [data-pick]:not([data-g="loose"])')].map((b) => b.dataset.pick),
        loose: [...p.querySelectorAll('[data-list="street"] [data-pick][data-g="loose"]')].map((b) => b.dataset.pick),
        looseHead: txt('[data-group="loose-streets"]'),
        calm: txt('[data-msg="hood-no-mapping"]'),
        looseNote: txt('[data-msg="street-loose"]'),
        more: txt('[data-msg="loose-more"]'),
        manualText: txt('[data-act="manual"]'),
        manual: !!p.querySelector('[data-act="manual"]'),
        none: txt('[data-msg="no-street-in-hood"]'),
        cleared: txt('[data-msg="street-cleared"]'),
        unverified: txt('[data-msg="street-unverified"]'),
        street: p.dataset.streetValue,
        hood: p.dataset.hoodValue,
        chips: [...p.querySelectorAll('[data-chip]')].map((c) => `${c.dataset.chip}:${c.dataset.name}`),
        house: document.querySelector('.ga [data-f="house"]')?.value ?? null,
        apt: document.querySelector('.ga [data-f="apt"]')?.value ?? null,
        err: document.querySelector('.ga [data-err="street"]')?.innerText.trim() ?? null,
      }
    }, P)
  const type = async (kind, text) => {
    const sel = `${P} [data-f="${kind}-search"]`
    await page.waitForSelector(sel, { visible: true, timeout: 10000 })
    await page.$eval(sel, (el) => (el.scrollIntoView({ block: 'center' }), el.focus(), el.select()))
    await page.keyboard.press('Backspace')
    if (text) await page.type(sel, text)
    await wait(220)
  }
  const pickHood = async (name) => {
    await click(`${P} [data-kind="hood"]`)
    await type('hood', name)
    await page.evaluate((sel, n) => [...document.querySelectorAll(`${sel} [data-list="hood"] [data-pick]`)].find((b) => b.dataset.pick === n)?.click(), P, name)
    await wait(300)
  }
  const pickStreet = async (name) => {
    await page.evaluate((sel, n) => [...document.querySelectorAll(`${sel} [data-list="street"] [data-pick]`)].find((b) => b.dataset.pick === n)?.click(), P, name)
    await wait(350)
  }
  /** the form of a new property, with the city picked */
  const newCard = async (city) => {
    await page.goto(green + '/app/crm?v=properties', { waitUntil: 'load', timeout: 60000 })
    await wait(650)
    await click('[data-act="new-card"]')
    await page.waitForSelector('.ga-fields', { visible: true, timeout: 12000 })
    await wait(250)
    if (!(await page.$(`.ga [data-city="${city}"]`))) await click('.ga [data-act="more-cities"]')
    await click(`.ga [data-city="${city}"]`)
    await page.waitForSelector(P, { timeout: 10000 })
    await wait(350)
  }
  /** the fields a property is not saved without, other than its address */
  const musts = async () => {
    await click('.ga [data-cat="home"]')
    await wait(350)
    await click('.ga .pf-kind[data-kind="דירה"]')
    await click('.ga [data-deal="sale"]')
    await click('.ga [data-act="coop-full"]')
  }
  return { page, errors, reqs, click, wide, shot, state, type, pickHood, pickStreet, newCard, musts }
}

/* ------------------------------------------------------------------ 2. ראשון לציון: the lock, on a phone and a desktop, by day and by night */
if (want('rishon')) {
  for (const [dev, mode] of [['phone', 'night'], ['phone', 'day'], ['desk', 'day'], ['desk', 'night']]) {
    const tag = `ראשון לציון ${dev === 'phone' ? '390' : '1440'} ${mode === 'day' ? 'יום' : 'לילה'}`
    const t = await open(dev, mode)
    try {
      await t.newCard(RISHON)
      const early = t.reqs.filter((u) => /geo\/streets\//.test(u))
      check(`${tag}: קובץ הרחובות של העיר נמשך רק אחרי שבוחרים אותה, והוא היחיד`, early.length >= 1 && early.every((u) => u.includes(`/${index[RISHON].code}.json`) || u.includes(`/${index['פתח תקווה'].code}.json`)), early)
      // before a neighbourhood: the street is closed, also after a tap on "רחוב"
      await t.click(`${P} [data-kind="street"]`)
      let s = await t.state()
      check(`${tag}: בלי שכונה הרחוב חסום, עם "בחרו שכונה קודם", גם בלחיצה על "רחוב"`, s.kind === 'street' && s.gate === 'need-hood' && s.gateText?.includes('בחרו שכונה קודם') && !s.box && s.rows.length === 0 && !s.manual, s)
      if (dev === 'phone' && mode === 'night') await t.shot('rishon-locked-before-hood-night-390')
      check(`${tag}: בלי גלילה אופקית במצב הנעול`, (await t.wide()) <= 0)
      await t.click(`${P} [data-act="to-hood"]`)
      s = await t.state()
      check(`${tag}: "לבחירת שכונה" מחזיר ללשונית השכונה`, s.kind === 'hood')

      // a neighbourhood: only its own streets, all of them, and no way to add one by hand
      await t.pickHood(A)
      await t.page.waitForSelector(`${P} [data-list="street"] [data-pick]`, { timeout: 10000 }).catch(() => {})
      s = await t.state()
      check(`${tag}: אחרי בחירת "${A}" מוצגים בדיוק הרחובות שלה (${inA.length}), ולא אף רחוב אחר`, s.kind === 'street' && s.gate === null && s.rows.length === inA.length && s.rows.every((r) => inA.includes(r)) && s.loose.every((r) => !inA.includes(r) && !inB.includes(r)), { shown: s.rows.length, want: inA.length, other: s.rows.filter((r) => !inA.includes(r)).slice(0, 3) })
      check(`${tag}: אין כפתור "להוסיף ידנית"`, !s.manual)
      // a street of another neighbourhood: not found, not added by Enter, not added by a paste
      await t.type('street', streetB)
      await t.page.keyboard.press('Enter')
      s = await t.state()
      check(`${tag}: רחוב משכונה אחרת ("${streetB}") מחזיר "אין רחוב תואם בשכונה שנבחרה", בלי "להוסיף ידנית"`, s.none?.includes('אין רחוב תואם בשכונה שנבחרה') && s.rows.length === 0 && s.loose.length === 0 && !s.manual, s)
      check(`${tag}: Enter לא מכניס אותו`, s.street === '' && !s.chips.some((c) => c.startsWith('street:')), s.chips)
      if (dev === 'phone' && mode === 'night') await t.shot('rishon-street-of-other-hood-night-390')
      await t.page.$eval(`${P} [data-f="street-search"]`, (el, v) => {
        el.focus()
        el.select()
        const d = new DataTransfer()
        d.setData('text/plain', v)
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }))
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }, `רחוב ${streetB} 12`)
      await wait(300)
      await t.page.keyboard.press('Enter')
      s = await t.state()
      check(`${tag}: גם הדבקה ו-Enter לא מכניסים אותו`, s.street === '' && !s.manual && !s.chips.some((c) => c.startsWith('street:')), s)
      check(`${tag}: בלי גלילה אופקית`, (await t.wide()) <= 0)
      await t.click(`${P} [data-act="clear-search"]`)
      s = await t.state()
      check(`${tag}: "ניקוי חיפוש" מחזיר את כל רחובות השכונה`, s.rows.length === inA.length)
      await t.type('street', streetB)
      await t.click(`${P} [data-act="change-hood"]`)
      s = await t.state()
      check(`${tag}: "שינוי שכונה" מעביר ללשונית השכונה`, s.kind === 'hood')

      // a street of the neighbourhood, found with "רחוב" before its name, and picked
      await t.click(`${P} [data-kind="street"]`)
      await t.type('street', `רחוב ${streetA}`)
      s = await t.state()
      check(`${tag}: "רחוב ${streetA}" מוצא את "${streetA}", ורק רחובות של השכונה`, s.rows[0] === streetA && s.rows.every((r) => inA.includes(r)), s.rows)
      if (dev === 'phone' && mode === 'day') await t.shot('rishon-street-inside-hood-day-390')
      await t.pickStreet(streetA)
      await t.page.type('.ga [data-f="house"]', '12')
      await t.page.type('.ga [data-f="apt"]', '7')
      s = await t.state()
      check(`${tag}: הרחוב נבחר, והשכונה נשארה כמו שהיא`, s.street === streetA && s.hood === A && s.house === '12' && s.apt === '7' && !s.unverified, s)
      if (dev === 'desk' && mode === 'day') await t.shot('rishon-verified-hood-and-street-1440')

      // another neighbourhood: the street is not inside it, so it goes, with the building and the flat, and the box says so
      await t.pickHood(B)
      s = await t.state()
      check(`${tag}: החלפה ל"${B}" מנקה את הרחוב, את מספר הבניין ואת הדירה`, s.hood === B && s.street === '' && s.house === '' && s.apt === '', s)
      check(`${tag}: ומציגה את ההודעה הקצרה`, s.cleared === 'הרחוב הקודם ומספרי הבניין/דירה הוסרו כי הרחוב אינו נמצא בשכונה שנבחרה', s.cleared)
      check(`${tag}: עכשיו מוצגים הרחובות של "${B}" בלבד (${inB.length})`, s.rows.length === inB.length && s.rows.every((r) => inB.includes(r)), s.rows.length)
      check(`${tag}: בלי גלילה אופקית אחרי ההחלפה`, (await t.wide()) <= 0)
      // the neighbourhood taken off: the street goes with it
      await t.pickStreet(streetB)
      await t.page.evaluate((sel) => document.querySelector(`${sel} [data-chip="hood"] [data-act="remove-chip"]`)?.click(), P)
      await wait(350)
      s = await t.state()
      check(`${tag}: הסרת השכונה מנקה גם את הרחוב שנבחר בה`, s.hood === '' && s.street === '', s.chips)
      check(`${tag}: אין שגיאות במסך`, t.errors.length === 0, t.errors.slice(0, 2))
    } catch (e) {
      check(`${tag}: הבדיקה רצה עד הסוף`, false, String(e.message).slice(0, 300))
    }
    await t.page.close()
  }
}

/* ------------------------------------------------------------------ 3. the other cases, once, on a phone */
if (want('more')) {
  const t = await open('phone', 'day')
  try {
    // quotes of either kind, and the spelling people know
    const quoted = inA.concat(streetsOf(RISHON, 'נווה חוף')).find((s) => s.includes('"'))
    const itsHood = streetsOf(RISHON, A).includes(quoted) ? A : 'נווה חוף'
    await t.newCard(RISHON)
    await t.pickHood(itsHood)
    await t.type('street', quoted.replace(/"/g, '״'))
    let s = await t.state()
    check(`חיפוש עם גרשיים: "${quoted.replace(/"/g, '״')}" מוצא את "${quoted}"`, s.rows.includes(quoted), s.rows)
    await t.newCard('חיפה')
    await t.pickHood('נווה שאנן')
    await t.page.waitForSelector(`${P} [data-list="street"] [data-pick]`, { timeout: 10000 }).catch(() => {})
    s = await t.state()
    check(`חיפה: "נווה שאנן" בכתיב המוכר מציגה רחובות מאומתים (${s.rows.length}), לא רשימה ריקה`, s.hood === 'נווה שאנן' && s.rows.length > 5 && s.gate === null, s)

    // a long street is in every neighbourhood it runs through
    const ta = streetFile('תל אביב').streets
    await t.newCard('תל אביב')
    for (const [street, hoods] of [['דיזנגוף', ta['דיזנגוף'] ?? []], ['אבן גבירול', (ta['אבן גבירול'] ?? []).filter((h) => h.startsWith('הצפון')).slice(0, 2)]]) {
      const got = []
      for (const h of hoods) {
        // the same form: the neighbourhood is replaced, and no street is picked on the way
        await t.pickHood(h)
        await t.type('street', street)
        if ((await t.state()).rows.includes(street)) got.push(h)
      }
      check(`תל אביב: "${street}" מופיע בכל שכונה שנבדקה (${hoods.join(', ')})`, hoods.length >= 2 && got.length === hoods.length, { hoods, got })
    }
    await t.pickHood('נווה אביבים')
    await t.page.waitForSelector(`${P} [data-list="street"] [data-pick]`, { timeout: 10000 }).catch(() => {})
    s = await t.state()
    check(`תל אביב: "נווה אביבים" מקבלת את הרחובות של "נוה אביבים וסביבתה" (${s.rows.length})`, s.rows.length > 3 && s.gate === null, s)

    // prompt 87b: a neighbourhood with no streets of its own opens on the official streets that are tied to none, with a
    // calm line; one of them is picked, marked, and saved. Nothing by hand. The property is also saved with no street
    const hz = cityFile('הרצליה').hoods.find((h) => streetsOf('הרצליה', h).length === 0 && /^[א-ת ]{4,}$/.test(h))
    const hzLoose = looseOf('הרצליה')
    const hzStreet = hzLoose.find((x) => /^[א-ת ]{5,}$/.test(x))
    await t.newCard('הרצליה')
    await t.musts()
    await t.pickHood(hz)
    await t.page.waitForSelector(`${P} [data-list="street"] [data-pick]`, { timeout: 10000 }).catch(() => {})
    s = await t.state()
    check(`הרצליה: בשכונה בלי מיפוי ("${hz}") מוצגת ההודעה הרגועה על הרשימה הרשמית`, s.gate === null && s.calm === 'לשכונה זו עדיין אין שיוך רחובות מלא - מוצגים רחובות מהרשימה הרשמית של העיר (כדאי לוודא התאמה). אפשר גם להמשיך בלי רחוב.', s)
    check(`הרצליה: מוצגים רחובות רשמיים של העיר מהקבוצה המשנית בלבד (${s.loose.length} ראשונים מתוך ${hzLoose.length}), תחת הכותרת שלה`, s.rows.length === 0 && s.loose.length === 30 && s.loose.every((x) => hzLoose.includes(x)) && s.looseHead === 'רחובות מהרשימה הרשמית שעדיין לא שויכו לשכונה' && s.more?.includes(String(hzLoose.length)), s)
    check('הרצליה: יש שדה חיפוש ואין "להוסיף ידנית"', s.box && !s.manual)
    check('הרצליה: בלי גלילה אופקית', (await t.wide()) <= 0)
    await t.shot('1-herzliya-official-streets-day-390')
    await t.type('street', 'רחוב שלא קיים בכלל')
    await t.page.keyboard.press('Enter')
    s = await t.state()
    check('הרצליה: שם שאינו ברשימה הרשמית לא נכנס, גם לא ב-Enter, ואין "להוסיף ידנית"', s.street === '' && !s.manual && s.rows.length + s.loose.length === 0 && !!s.none, s)
    await t.type('street', hzStreet)
    await t.pickStreet(hzStreet)
    s = await t.state()
    check(`הרצליה: רחוב מהרשימה הרשמית ("${hzStreet}") נבחר, עם ההערה "לא שויך לשכונה - כדאי לוודא התאמה"`, s.street === hzStreet && s.hood === hz && s.looseNote === 'לא שויך לשכונה - כדאי לוודא התאמה' && !s.unverified, s)
    // another neighbourhood: the street goes, with the building, so it is looked at again
    await t.page.type('.ga [data-f="house"]', '4')
    const hz2 = cityFile('הרצליה').hoods.find((h) => h !== hz && streetsOf('הרצליה', h).length === 0 && /^[א-ת ]{4,}$/.test(h))
    await t.pickHood(hz2)
    s = await t.state()
    check('הרצליה: החלפת שכונה מנקה גם רחוב מהקבוצה המשנית ואת מספר הבניין, ואומרת את זה', s.hood === hz2 && s.street === '' && s.house === '' && s.cleared?.startsWith('הרחוב הקודם ומספרי הבניין/דירה הוסרו'), s)
    await t.type('street', hzStreet)
    await t.pickStreet(hzStreet)
    await t.click('.ga .ga-go')
    await wait(900)
    check('הרצליה: הנכס נשמר עם רחוב מהרשימה הרשמית', !(await t.page.$('.ga[data-form="new-property"]')), await t.page.evaluate(() => document.querySelector('.ga .pf-err')?.innerText ?? ''))
    await t.newCard('הרצליה')
    await t.musts()
    await t.pickHood(hz)
    await t.click('.ga .ga-go')
    await wait(900)
    check('הרצליה: הנכס נשמר גם בלי רחוב', !(await t.page.$('.ga[data-form="new-property"]')), await t.page.evaluate(() => document.querySelector('.ga .pf-err')?.innerText ?? ''))

    // a city that is not one of the ten works as it did: any street, before a neighbourhood, and by hand
    await t.newCard('ראש העין')
    await t.click(`${P} [data-kind="street"]`)
    await t.type('street', 'רחוב שלא קיים')
    s = await t.state()
    check('ראש העין (לא ברשימת 10 הערים): שדה הרחוב פתוח בלי שכונה, ויש "להוסיף ידנית"', s.gate === null && s.box && s.manual, s)
    await t.type('street', 'ה')
    s = await t.state()
    check('ראש העין: החיפוש מציג רחובות מכל העיר', s.rows.length >= 10, s.rows.length)

    // a new property saved with a verified street, then opened to edit: the street is there, nothing is taken off
    await t.newCard(RISHON)
    await t.musts()
    await t.pickHood(A)
    await t.type('street', streetA)
    await t.pickStreet(streetA)
    await t.page.type('.ga [data-f="house"]', '12')
    await t.click('.ga .ga-go')
    await wait(900)
    check('ראשון לציון: נכס חדש עם שכונה ורחוב מאומתים נשמר', !(await t.page.$('.ga[data-form="new-property"]')), await t.page.evaluate(() => document.querySelector('.ga .pf-err')?.innerText ?? ''))
    await wait(1500)
    await t.page.evaluate((st) => {
      const c = [...document.querySelectorAll('.kan-card, [data-card]')].find((x) => x.innerText.includes(st))
      ;(c?.querySelector('[data-act="edit-property"]') ?? document.querySelector('[data-act="edit-property"]'))?.click()
    }, streetA)
    await t.page.waitForSelector('.ga[data-form="edit-property"]', { timeout: 8000 }).catch(() => {})
    await wait(900)
    s = await t.state()
    check('עריכת נכס קיים: הרחוב השמור, השכונה ומספר הבניין נשארים בפתיחת הטופס', s?.street === streetA && s.hood === A && s.house === '12' && !s.cleared && !s.unverified, s)
  } catch (e) {
    check('המקרים הנוספים רצו עד הסוף', false, String(e.message).slice(0, 300))
  }
  await t.page.close()

  // a draft kept in the browser with a street that is not inside its neighbourhood: kept and marked, never taken off
  // by opening the form, and not saved as it is
  const card = { kind: 'property', city: 'תל אביב', hood: NORTH, street: FLOR, houseNo: '9', aptNo: '3', category: 'home', ptype: 'דירה', deal: 'sale', coopPct: 0, rooms: '4', price: '2000000' }
  const d = await open('phone', 'day', { 'nadlanup-crm-draft-v1': JSON.stringify({ card, client: '', photos: [], at: Date.now() }) })
  try {
    await d.page.goto(green + '/app/crm?v=properties', { waitUntil: 'load', timeout: 60000 })
    await wait(1200)
    await d.click('[data-act="new-card"]')
    await d.page.waitForSelector(P, { timeout: 12000 })
    await d.page.waitForSelector(`${P} [data-msg="street-unverified"]`, { timeout: 10000 }).catch(() => {})
    let s = await d.state()
    check('טיוטה שמורה בתל אביב עם רחוב של פלורנטין בלבד תחת הצפון הישן: הרחוב ומספרי הבניין והדירה נשארים בפתיחה, עם הערה עדינה לידו', s.street === FLOR && s.hood === NORTH && s.house === '9' && s.apt === '3' && !!s.unverified && !s.cleared, s)
    await d.click('.ga .ga-go')
    await wait(700)
    s = await d.state()
    check('שמירה: טיוטה כזו לא נשמרת כנכס חדש: השמירה נעצרת עם הסבר ליד הכתובת', !!(await d.page.$('.ga[data-form="new-property"]')) && !!s.err && s.err.includes('הרחוב לא נמצא בשכונה שנבחרה'), s.err)
    check('טיוטה: בלי גלילה אופקית', (await d.wide()) <= 0)
  } catch (e) {
    check('בדיקת הטיוטה רצה עד הסוף', false, String(e.message).slice(0, 300))
  }
  await d.page.close()
}

/* ------------------------------------------------------------------ 3b. prompt 87b: the smart lock */
if (want('smart')) {
  const taLoose = looseOf('תל אביב')
  for (const [dev, mode] of [['phone', 'night'], ['desk', 'day']]) {
    const tag = `תל אביב ${dev === 'phone' ? '390 לילה' : '1440 יום'}`
    const t = await open(dev, mode)
    try {
      await t.newCard('תל אביב')
      await t.pickHood(NORTH)
      await t.page.waitForSelector(`${P} [data-list="street"] [data-pick]`, { timeout: 10000 }).catch(() => {})
      let s = await t.state()
      const north = streetsOf('תל אביב', NORTH)
      check(`${tag}: ב"${NORTH}" הקבוצה הראשית היא רחובות השכונה (${north.length}), ובה "אבן גבירול" ו"דיזנגוף"`, s.rows.length === north.length && s.rows.includes('אבן גבירול') && s.rows.includes('דיזנגוף') && !s.calm, { rows: s.rows.length, want: north.length })
      check(`${tag}: מתחתיה, אחרי כותרת משלה, הקבוצה המשנית: רחובות רשמיים שלא שויכו (${s.loose.length} ראשונים מתוך ${taLoose.length})`, s.looseHead === 'רחובות מהרשימה הרשמית שעדיין לא שויכו לשכונה' && s.loose.length === 30 && s.loose.every((x) => taLoose.includes(x)), s.loose.slice(0, 3))
      const line = await t.page.$eval(`${P} [data-group="loose-streets"]`, (el) => ({ top: parseFloat(getComputedStyle(el).borderTopWidth), after: !!el.previousElementSibling?.matches('[data-pick]'), before: !!el.nextElementSibling?.matches('[data-g="loose"]') }))
      check(`${tag}: קו מפריד ברור בין שתי הקבוצות`, line.top >= 2 && line.after && line.before, line)
      check(`${tag}: אין רחוב שמופיע בשתי הקבוצות`, s.loose.every((x) => !s.rows.some((r) => nameKey(r) === nameKey(x))))
      await t.type('street', 'אבן')
      s = await t.state()
      check(`${tag}: חיפוש "אבן": "אבן גבירול" בקבוצה הראשית בלבד, ורחובות לא משויכים בקבוצה המשנית בלבד`, s.rows.includes('אבן גבירול') && !s.loose.includes('אבן גבירול') && s.loose.length > 0 && s.loose.every((x) => taLoose.includes(x)) && s.rows.every((x) => north.includes(x)), s)
      check(`${tag}: בלי גלילה אופקית, ואין "להוסיף ידנית"`, (await t.wide()) <= 0 && !s.manual, await t.wide())
      await t.shot(dev === 'phone' ? '2-tel-aviv-two-groups-night-390' : '3-tel-aviv-two-groups-1440')
      // a street that is tied to another neighbourhood only: out of both groups, by any way in
      await t.type('street', FLOR)
      await t.page.keyboard.press('Enter')
      s = await t.state()
      check(`${tag}: רחוב ששויך רק לפלורנטין ("${FLOR}") לא מופיע באף קבוצה, ו-Enter לא מכניס אותו`, s.rows.length === 0 && s.loose.length === 0 && s.street === '' && !s.manual && s.none?.includes('אין רחוב תואם בשכונה שנבחרה'), s)
      await t.page.$eval(`${P} [data-f="street-search"]`, (el, v) => {
        el.focus()
        el.select()
        const d = new DataTransfer()
        d.setData('text/plain', v)
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }))
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }, `רחוב ${FLOR} 7`)
      await wait(300)
      await t.page.keyboard.press('Enter')
      s = await t.state()
      check(`${tag}: גם הדבקה ו-Enter לא מכניסים אותו`, s.street === '' && !s.manual && !s.chips.some((c) => c.startsWith('street:')), s)
      // an official street that is tied to no neighbourhood: in the second group only, picked and marked
      await t.type('street', TA_LOOSE)
      s = await t.state()
      check(`${tag}: רחוב רשמי בלי שיוך ("${TA_LOOSE}") מופיע בקבוצה המשנית בלבד`, s.loose.includes(TA_LOOSE) && !s.rows.includes(TA_LOOSE), s)
      await t.pickStreet(TA_LOOSE)
      s = await t.state()
      check(`${tag}: הוא נבחר, ומסומן "לא שויך לשכונה - כדאי לוודא התאמה"`, s.street === TA_LOOSE && s.hood === NORTH && s.looseNote === 'לא שויך לשכונה - כדאי לוודא התאמה', s)
      check(`${tag}: אין שגיאות במסך`, t.errors.length === 0, t.errors.slice(0, 2))
    } catch (e) {
      check(`${tag}: הבדיקה רצה עד הסוף`, false, String(e.message).slice(0, 300))
    }
    await t.page.close()
  }

  // ירושלים: a street that is tied to no neighbourhood is picked from the second group, and the property is saved
  const j = await open('phone', 'day')
  try {
    const jl = looseOf('ירושלים')
    const jHood = cityFile('ירושלים').hoods.find((h) => streetsOf('ירושלים', h).length > 20 && /^[א-ת ]{4,}$/.test(h))
    const jStreet = jl.find((x) => /^[א-ת ]{6,}$/.test(x) && !streetsOf('ירושלים', jHood).some((y) => nameKey(y).includes(nameKey(x))))
    await j.newCard('ירושלים')
    await j.musts()
    await j.pickHood(jHood)
    await j.type('street', jStreet)
    let s = await j.state()
    check(`ירושלים: ב"${jHood}" רחוב לא משויך ("${jStreet}") מופיע בקבוצה המשנית`, s.loose.includes(jStreet) && !s.rows.includes(jStreet) && !s.manual, s)
    await j.pickStreet(jStreet)
    s = await j.state()
    check('ירושלים: הוא נבחר מהקבוצה המשנית, עם ההערה', s.street === jStreet && s.hood === jHood && !!s.looseNote, s)
    await j.click('.ga .ga-go')
    await wait(900)
    check('ירושלים: והנכס נשמר איתו', !(await j.page.$('.ga[data-form="new-property"]')), await j.page.evaluate(() => document.querySelector('.ga .pf-err')?.innerText ?? ''))
  } catch (e) {
    check('ירושלים: הבדיקה רצה עד הסוף', false, String(e.message).slice(0, 300))
  }
  await j.page.close()

  // a buyer's search over a locked city and a free one: by hand for the free city only
  const b = await open('phone', 'day')
  try {
    const B = '[data-places="buyer"]'
    const FREE = 'ראש העין'
    await b.page.goto(green + '/app/crm?v=clients', { waitUntil: 'load', timeout: 60000 })
    await wait(1200)
    await b.page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'לקוח חדש')?.click())
    await b.page.waitForSelector('.nc', { visible: true, timeout: 12000 })
    await wait(500)
    for (const c of ['תל אביב', FREE]) {
      if (!(await b.page.$(`.nc .nc-pick[data-city="${c}"]`))) await b.page.evaluate(() => document.querySelector('.nc .nc-pick.is-more')?.click())
      await wait(250)
      await b.click(`.nc .nc-pick[data-city="${c}"]`)
    }
    await b.page.waitForSelector(`${B} [data-kind="street"]`, { timeout: 10000 })
    await wait(700)
    const look = () =>
      b.page.evaluate((sel) => {
        const p = document.querySelector(sel)
        return { manual: p.querySelector('[data-act="manual"]')?.innerText.replace(/\s+/g, ' ').trim() ?? null, for: p.querySelector('[data-act="manual"]')?.dataset.manualFor ?? null, rows: [...p.querySelectorAll('[data-list="street"] [data-pick]')].map((x) => `${x.dataset.of}:${x.dataset.pick}`), chips: [...p.querySelectorAll('[data-chip]')].map((c) => `${c.dataset.chip}:${c.dataset.name}`), cities: [...p.querySelectorAll('.pl-city')].map((c) => c.innerText.trim()) }
      }, B)
    const typeB = async (text) => {
      await b.click(`${B} [data-kind="street"]`)
      await b.page.$eval(`${B} [data-f="street-search"]`, (el) => (el.scrollIntoView({ block: 'center' }), el.focus(), el.select()))
      await b.page.keyboard.press('Backspace')
      await b.page.type(`${B} [data-f="street-search"]`, text)
      await wait(350)
    }
    let s = await look()
    check('לקוח קונה: נבחרו עיר נעולה (תל אביב) ועיר חופשית (ראש העין)', s.cities.join() === `תל אביב,${FREE}`, s.cities)
    await typeB('סמטת הבדיקה')
    s = await look()
    check(`לקוח קונה: שם שלא ברשימות: "להוסיף ידנית" מוצע, ורק ל${FREE}`, !!s.manual && s.for === FREE && s.manual.includes(`ב${FREE}`) && !s.manual.includes('תל אביב'), s)
    await typeB('דיזנגוף')
    s = await look()
    check('לקוח קונה: שם של רחוב מתל אביב ("דיזנגוף"): אין "להוסיף ידנית", והוא לא מוצע בלי שכונה שלו', s.manual === null && !s.rows.some((r) => r.startsWith('תל אביב:')), s)
    await b.page.keyboard.press('Enter')
    s = await look()
    check('לקוח קונה: וגם Enter לא מכניס אותו', !s.chips.some((c) => c.startsWith('street:')), s.chips)
    await typeB('סמטת הבדיקה')
    await b.click(`${B} [data-act="manual"]`)
    s = await look()
    check(`לקוח קונה: הרחוב הידני של ${FREE} נוסף`, s.chips.includes('street:סמטת הבדיקה'), s.chips)
    check('לקוח קונה: בלי גלילה אופקית', (await b.wide()) <= 0)
  } catch (e) {
    check('לקוח קונה: הבדיקה רצה עד הסוף', false, String(e.message).slice(0, 300))
  }
  await b.page.close()
}

/* ------------------------------------------------------------------ 4. the list is on its way, and the list did not come */
if (want('net')) {
  const t = await open('phone', 'day')
  try {
    let mode = 'slow'
    await t.page.setRequestInterception(true)
    t.page.on('request', (r) => {
      if (!/geo\/streets\//.test(r.url())) return r.continue().catch(() => {})
      if (mode === 'fail') return r.abort().catch(() => {})
      if (mode === 'slow') return setTimeout(() => r.continue().catch(() => {}), 6000)
      r.continue().catch(() => {})
    })
    await t.newCard(RISHON)
    await t.pickHood(A)
    let s = await t.state()
    check('בזמן שקובץ העיר נטען מוצג "טוען רחובות לשכונה...", בלי רשימה ובלי שדה', s.gate === 'loading' && s.gateText?.includes('טוען רחובות לשכונה...') && !s.box && s.rows.length === 0, s)
    await t.page.waitForSelector(`${P} [data-list="street"] [data-pick]`, { timeout: 10000 }).catch(() => {})
    s = await t.state()
    check('כשהקובץ מגיע מוצגים רחובות השכונה', s.gate === null && s.rows.length === inA.length, s.rows.length)
    await t.page.close()

    const f = await open('phone', 'night')
    mode = 'fail'
    await f.page.setRequestInterception(true)
    f.page.on('request', (r) => {
      if (/geo\/streets\//.test(r.url()) && mode === 'fail') return r.abort().catch(() => {})
      r.continue().catch(() => {})
    })
    await f.newCard(RISHON)
    await f.musts()
    await f.pickHood(A)
    await f.page.waitForSelector(`${P} [data-gate="error"]`, { timeout: 10000 }).catch(() => {})
    s = await f.state()
    check('שגיאת רשת: מוצגת שגיאה עם "לנסות שוב", ולא נפתחים כל רחובות העיר', s.gate === 'error' && !!(await f.page.$(`${P} [data-act="retry-streets"]`)) && (await f.page.$eval(`${P} [data-act="retry-streets"]`, (b) => b.innerText.trim())) === 'לנסות שוב' && !s.box && s.rows.length === 0 && !s.manual, s)
    check('שגיאת רשת: בלי גלילה אופקית', (await f.wide()) <= 0)
    mode = 'ok'
    await f.click(`${P} [data-act="retry-streets"]`)
    await f.page.waitForSelector(`${P} [data-list="street"] [data-pick]`, { timeout: 10000 }).catch(() => {})
    s = await f.state()
    check('"לנסות שוב" טוען את רחובות השכונה', s.gate === null && s.rows.length === inA.length, s)
    await f.page.close()
  } catch (e) {
    check('בדיקת הרשת רצה עד הסוף', false, String(e.message).slice(0, 300))
  }
}

clearTimeout(dog)
console.log(`\n${pass} passed, ${fail} failed`)
await browser?.close().catch(() => {})
process.exit(fail ? 1 : 0)
