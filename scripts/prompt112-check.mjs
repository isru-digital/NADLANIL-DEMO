// פרומפט 112: תיקוני נוסח בתקנון (/terms) לפי בדיקה משפטית, והעלאת הגרסה ל-2.
// מה נבדק: (1) בקוד: שלושת הנוסחים החדשים (5.3, 13.4, 19.1) כתובים מילה במילה, הישנים לא, הגרסה זהה בשרת ובאתר,
// וקובץ הארכיון של גרסה 1 קיים. (2) בדף עצמו, ב-390 וב-1440, ביום ובלילה: אותם נוסחים כפי שהם מצוירים, "גרסה 2",
// שורת "עודכן לאחרונה", בלי מקפים ארוכים ובלי גלילה לצדדים. שום בקשה לא יוצאת לשרת החי.
// סבב 2: כל נתיב, כתובת אתר ומייל מצוירים בשורה אחת עם האות הראשונה משמאל (גם במסך צר של 320 ו-344), ואין בדף שום כפתור צף.
// הרצה: node --no-warnings scripts/prompt112-check.mjs [תיקייה]   PART=code,390-day,390-night,1440-day,1440-night
import puppeteer from 'puppeteer-core'
import { registerHooks } from 'node:module'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { TERMS_VERSION } = await import('../server/src/vip.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-112'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'code,390-day,390-night,1440-day,1440-night').split(',')
let browser
guard(() => browser)
const wait = (ms) => settle(() => browser, ms)
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 900) + ']'}`)
}

const VERSION = 'v2-2026-12-30'
const ARCHIVE = 'docs/terms-archive/v1-2026-12-29.md'
const NEW = {
  '5.3': '5.3. בהרשמה, המשתמש מצהיר שהוא עומד בתנאי סעיף זה ומוסר את מספר רישיון התיווך שלו. המפעיל רשאי לבצע בדיקה טכנית של מספר הרישיון מול מקורות זמינים, לרבות פנקס המתווכים. בדיקה כזו נעשית לנוחות הקהילה בלבד, כאמור בסעיף 4.4, אינה מהווה אימות של זהות המשתמש או של תוקף הרישיון במועד כלשהו, ואינה יוצרת מצג, התחייבות או ערבות. האחריות לתוקף הרישיון ולעמידה בדין חלה על המשתמש בלבד.',
  '13.4': '13.4. בכפוף לאמור בסעיף 13.5, ובשים לב לכך שהקהילה ניתנת ללא תשלום, אחריותו המצטברת של המפעיל כלפי משתמש, ככל שתיקבע, לא תעלה על הגבוה מבין 500 ש"ח לבין הסכום ששילם המשתמש למפעיל, אם שילם, ב-12 החודשים שקדמו לאירוע.',
  '19.1': '19.1. המפעיל רשאי לשמור תיעוד של הסכמת המשתמש לתקנון, של הצהרות שאישר בעת העלאת תוכן, של הסכמות לקבלת דיוור ושל פעולות מהותיות בפלטפורמה, לצורך הוכחת הסכמה, טיפול בפניות והגנה על זכויות. התיעוד יישמר כל עוד החשבון פעיל ולמשך 7 שנים לאחר סגירתו או לאחר הפעולה המתועדת, לפי המאוחר, או לתקופה ארוכה יותר אם נדרש לפי דין או בשל הליך תלוי ועומד, ולאחר מכן יימחק. התיעוד ישמש למטרות אלה בלבד, בהתאם למדיניות הפרטיות.',
}
// משפטים שהיו רק בנוסחים הישנים של שלושת הסעיפים
const OLD = ['וימסור את מספר רישיון התיווך שלו', 'בהרשמה נאסף מספר רישיון התיווך, והוא נבדק מול פנקס המתווכים', 'תקופת השמירה: 30 ימי עסקים', 'ושל פעולות בפלטפורמה, לצורך הוכחת הסכמה', 'ככל שתיקבע, לא תעלה על 100 ש"ח']
const SECTION_4_4 = '4.4. המפעיל אינו מאמת את תוכן המודעות, את זהות המשתמשים, את קיומו או תוקפו של רישיון התיווך שלהם, את זכויות הבעלות בנכסים, את קיומה של בלעדיות, את המחירים או את תיאורי הנכסים. ככל שהמפעיל יבצע בדיקה טכנית, מדגמית או חלקית, בדיקה כזו נעשית לנוחות הקהילה בלבד, אינה מהווה אימות מלא ואינה יוצרת התחייבות, מצג או ערבות כלשהם.'
const flat = (t) => t.replace(/\s+/g, ' ').trim()

// ================================================================ the files
function codePart() {
  const text = readFileSync('src/pages/termsText.ts', 'utf8')
  const blocks = text
    .split('export const TERMS_BLOCKS')[1]
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('["'))
    .map((l) => JSON.parse(l.replace(/,$/, '')))
  const of = (n) => blocks.filter((b) => b[1].startsWith(n + '. '))
  for (const n of Object.keys(NEW)) check(`קוד: סעיף ${n} כתוב בנוסח החדש, מילה במילה, ופעם אחת בלבד`, of(n).length === 1 && of(n)[0][1] === NEW[n], of(n))
  const all = blocks.map((b) => b[1]).join('\n')
  check('קוד: הנוסחים הישנים של 5.3, 19.1 ו-13.4 לא מופיעים', OLD.every((o) => !all.includes(o)), OLD.filter((o) => all.includes(o)))
  check('קוד: "100 ש"ח" לא מופיע ב-13.4 (ולא בשום מקום בתקנון)', !of('13.4')[0][1].includes('100 ש"ח') && !all.includes('100 ש"ח'))
  check('קוד: סעיף 4.4 נשאר כמו שהיה', of('4.4').length === 1 && of('4.4')[0][1] === SECTION_4_4, of('4.4'))
  check('קוד: כתוב "גרסה 2" ולא "גרסה 1"', blocks.some((b) => b[1] === '**גרסה 2**') && !all.includes('גרסה 1'))
  const site = readFileSync('src/config/terms.ts', 'utf8')
  const siteVersion = site.match(/TERMS_VERSION = '([^']+)'/)?.[1]
  const updated = site.match(/TERMS_UPDATED_AT = '([^']+)'/)?.[1]
  check(`קוד: TERMS_VERSION זהה בשרת ובאתר, והוא ${VERSION}`, TERMS_VERSION === VERSION && siteVersion === VERSION, [TERMS_VERSION, siteVersion])
  check('קוד: TERMS_UPDATED_AT הוא קבוע אחד ב-src/config/terms.ts, בצורה DD.MM.YYYY, והדף קורא אותו משם', /^\d{2}\.\d{2}\.\d{4}$/.test(updated ?? '') && readFileSync('src/pages/Terms.tsx', 'utf8').includes('TERMS_UPDATED_AT') && !/\d{2}\.\d{2}\.\d{4}/.test(readFileSync('src/pages/Terms.tsx', 'utf8')), updated)
  check('קוד: אין מקפים ארוכים בנוסח התקנון', !/[\u2013\u2014]/.test(all))
  check('קוד: הגרסה הישנה v1-2026-12-29 לא נשארה בקוד השרת ובקוד האתר', ['server/src/vip.js', 'src/config/terms.ts', 'src/pages/Terms.tsx', 'src/community/VipInvite.tsx'].every((f) => !readFileSync(f, 'utf8').replace(/docs\/terms-archive\/v1-2026-12-29\.md/g, '').includes('v1-2026-12-29')))
  // the archive of version 1: the whole old wording, and not a page of the site
  const has = existsSync(ARCHIVE)
  const arch = has ? readFileSync(ARCHIVE, 'utf8') : ''
  check('ארכיון: הקובץ docs/terms-archive/v1-2026-12-29.md קיים', has)
  check('ארכיון: יש בו הנוסח המלא של גרסה 1, עם הסעיפים הישנים', arch.includes('**גרסה 1**') && OLD.every((o) => arch.includes(o)) && arch.includes(SECTION_4_4) && (arch.match(/^## /gm) ?? []).length === blocks.filter((b) => b[0] === 'h2').length, [(arch.match(/^## /gm) ?? []).length, blocks.filter((b) => b[0] === 'h2').length])
  check('ארכיון: הוא לא דף ציבורי (לא בתיקיית public ולא מיובא לקוד האתר)', !existsSync('public/terms-archive') && !existsSync('public/docs') && !/terms-archive/.test(readFileSync('src/pages/Terms.tsx', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')))
  check('שרת: שום רשומה קיימת לא נוגעים בה: אין מיגרציה חדשה ואין UPDATE של terms_version מחוץ לאישור ההזמנה', !existsSync('server/migrations/0012_terms_v2.sql') && (readFileSync('server/src/vip.js', 'utf8').match(/terms_version/g) ?? []).length === 3, (readFileSync('server/src/vip.js', 'utf8').match(/terms_version/g) ?? []).length)
}

// ================================================================ the page
async function screens(tag, vp, mode) {
  const T = (name) => `${tag}: ${name}`
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(vp)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 250)))
  await page.setRequestInterception(true)
  page.on('request', (req) => (new URL(req.url()).host.startsWith('localhost') ? req.continue() : req.abort()).catch(() => {}))
  await page.evaluateOnNewDocument((m) => localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 })), mode)
  await page.goto(green + '/terms', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForFunction(() => (document.querySelector('.pv')?.innerText.length ?? 0) > 2000, { timeout: 40000 })
  await wait(900)
  const d = await page.evaluate(() => {
    const pv = document.querySelector('.pv')
    const ps = [...pv.querySelectorAll('p, li, h1, h2, h3')].map((e) => e.innerText.replace(/\s+/g, ' ').trim())
    const ver = pv.querySelector('[data-terms-version]')
    const upd = pv.querySelector('[data-terms-updated]')
    return {
      ps,
      all: pv.innerText,
      version: pv.dataset.terms,
      verText: ver?.innerText.trim() ?? '',
      updText: upd?.innerText.replace(/\s+/g, ' ').trim() ?? '',
      updAfter: !!ver && ver.nextElementSibling === upd,
      updBdi: upd?.querySelector('bdi')?.textContent ?? '',
      updDir: upd?.querySelector('bdi')?.dir ?? '',
      dir: pv.dir,
      mode: document.documentElement.dataset.mode,
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      // every number of the three clauses sits in a bdi of its own
      loose: [...pv.querySelectorAll('p')]
        .filter((p) => /^(5\.3|13\.4|19\.1)\./.test(p.innerText.trim()))
        .map((p) => [...p.childNodes].filter((n) => n.nodeType === 3 && /\d/.test(n.textContent)).length),
    }
  })
  const one = (n) => d.ps.filter((p) => p.startsWith(n + '. '))
  for (const n of Object.keys(NEW)) check(T(`סעיף ${n} מופיע בדף בנוסח החדש, בדיוק`), one(n).length === 1 && one(n)[0] === flat(NEW[n]), one(n))
  check(T('הנוסחים הישנים של 5.3, 19.1 ו-13.4 לא מופיעים בדף'), OLD.every((o) => !flat(d.all).includes(o)), OLD.filter((o) => flat(d.all).includes(o)))
  check(T('"100 ש"ח" לא מופיע ב-13.4'), !one('13.4')[0]?.includes('100 ש"ח') && one('13.4')[0]?.includes('500 ש"ח'), one('13.4'))
  check(T('סעיף 4.4 נשאר כמו שהיה'), one('4.4')[0] === flat(SECTION_4_4), one('4.4'))
  check(T('בראש הדף כתוב "גרסה 2", והדף נושא את אותה גרסה של השרת'), d.verText === 'גרסה 2' && !d.all.includes('גרסה 1') && d.version === TERMS_VERSION && d.version === VERSION, [d.verText, d.version])
  check(T('מתחת לגרסה יש שורת "עודכן לאחרונה: DD.MM.YYYY", והתאריך בתוך bdi'), d.updAfter && /^עודכן לאחרונה: \d{2}\.\d{2}\.\d{4}$/.test(d.updText) && /^\d{2}\.\d{2}\.\d{4}$/.test(d.updBdi) && d.updDir === 'ltr', [d.updAfter, d.updText, d.updBdi])
  check(T('המספרים בשלושת הסעיפים בתוך bdi'), d.loose.length === 3 && d.loose.every((n) => n === 0), d.loose)
  check(T('אין מקפים ארוכים בדף'), !/[\u2013\u2014]/.test(d.all))
  check(T('עברית מימין לשמאל, מצב התצוגה נכון, ואין גלילה לצדדים'), d.dir === 'rtl' && d.mode === mode && d.wide <= 0, [d.dir, d.mode, d.wide])
  check(T('אין שגיאות בדף'), errors.length === 0, errors)
  // the pictures: the top of the page, and each of the three clauses
  // round 2: as it is drawn. Each path, address and mail stands on one line, its first letter on the left, never split
  const drawn = () =>
    page.evaluate(() => ({
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      fixed: [...document.querySelectorAll('body *')].filter((x) => ['fixed', 'sticky'].includes(getComputedStyle(x).position) && x.getBoundingClientRect().height > 0).map((x) => x.tagName + '.' + x.className),
      ltr: [...document.querySelectorAll('.pv bdi[data-ltr]')].map((b) => {
        const t = b.firstChild
        const text = b.textContent
        const at = (i) => { const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 1); return r.getBoundingClientRect() }
        const first = at(0), last = at(text.length - 1)
        return { text, dir: getComputedStyle(b).direction, nowrap: getComputedStyle(b).whiteSpace === 'nowrap', oneLine: Math.abs(first.top - last.top) < 4, leftToRight: first.left < last.left }
      }),
    }))
  const LTR_ALL = ['/kehila/early', '/kehila', '/app', 'https://nadlanup.co.il', 'https://nadlanup.co.il/privacy', 'nadlanup.office@gmail.com']
  const goodLtr = (g) => g.ltr.length >= LTR_ALL.length && LTR_ALL.every((v) => g.ltr.some((b) => b.text === v)) && g.ltr.every((b) => b.dir === 'ltr' && b.nowrap && b.oneLine && b.leftToRight)
  const g0 = await drawn()
  check(T('כל נתיב, כתובת אתר ומייל: בשורה אחת, האות הראשונה (הלוכסן) משמאל, ולא נשבר בין שורות'), goodLtr(g0), g0.ltr.filter((b) => !(b.oneLine && b.leftToRight && b.nowrap)))
  check(T('אין בדף שום כפתור צף או דבוק שמכסה טקסט'), g0.fixed.length === 0, g0.fixed)
  if (vp.width < 600) {
    for (const w of [320, 344]) {
      await page.setViewport({ ...vp, width: w })
      await wait(400)
      const g = await drawn()
      check(T(`במסך צר של ${w}: הנתיבים עדיין בשורה אחת עם הלוכסן משמאל, ובלי גלילה לצדדים`), goodLtr(g) && g.wide <= 0, [g.wide, g.ltr.filter((b) => !(b.oneLine && b.leftToRight))])
    }
    await page.setViewport(vp)
    await wait(400)
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  await wait(300)
  await page.screenshot({ path: `${out}/${tag}-1-top.png` })
  for (const [n, name] of [['5.3', '2-clause-5-3'], ['13.4', '3-clause-13-4'], ['19.1', '4-clause-19-1']]) {
    await page.evaluate((k) => [...document.querySelectorAll('.pv p')].find((p) => p.innerText.trim().startsWith(k + '. '))?.scrollIntoView({ block: 'center', behavior: 'instant' }), n)
    await wait(350)
    await page.screenshot({ path: `${out}/${tag}-${name}.png` })
  }
  // round 2: clause 1.1 with its three paths, and the bottom of the page
  await page.evaluate(() => [...document.querySelectorAll('.pv p')].find((p) => p.innerText.trim().startsWith('1.1. '))?.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await wait(350)
  await page.screenshot({ path: `${out}/${tag}-5-clause-1-1.png` })
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
  await wait(350)
  await page.screenshot({ path: `${out}/${tag}-6-bottom.png` })
  await ctx.close()
}

// ---------------------------------------------------------------- the run
const lap = async (name, fn) => {
  const t = Date.now()
  try {
    await fn()
  } catch (e) {
    check(`the part "${name}" stopped`, false, String(e?.stack ?? e).slice(0, 700))
  }
  console.log(`--- ${name}: ${Math.round((Date.now() - t) / 1000)}s`)
}
if (want.includes('code')) await lap('code', codePart)
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }
const parts = { '390-day': [PHONE, 'day'], '390-night': [PHONE, 'night'], '1440-day': [DESK, 'day'], '1440-night': [DESK, 'night'] }
const todo = Object.keys(parts).filter((p) => want.includes(p))
if (todo.length) {
  browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
  for (const name of todo) await lap(name, () => screens(name, ...parts[name]))
  await closeSafely(browser)
}
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
