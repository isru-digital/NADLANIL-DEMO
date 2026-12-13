// פרומפט 42 - בדיקת רישיון בהרשמה לקהילה: מצבים ברורים ובטוחים.
// הבדיקה לא נוגעת בשרת: התשובה של /api/license מוחלפת בדפדפן של הבדיקה (תשובה ידועה לכל מספר), כדי לראות כל
// מצב בדיוק כמו שהוא. שום בקשת הרשמה לא נשלחת, ושום דבר לא נשמר.
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב):
//  1. לפני מספר: שורת הסבר שקטה, מקלדת מספרים, ושדה הרישיון ראשון והשם אחריו.
//  2. בזמן בדיקה: שורה קטנה "בודקים מול רשם המתווכים" עם ספינר.
//  3. נמצא: כרטיס ירוק קטן עם "נמצא ברשם" והשם, השם ננעל, וקישור "זה לא השם שלי?" פותח שתי שורות הסבר
//     בלי לשלוח כלום לשרת.
//  4. לא נמצא, והמאגר לא עונה: הודעה חמה ולא אדומה, "אפשר להמשיך, והצוות יבדוק ידנית", וכפתור "בדיקה מחדש"
//     ששולח קריאה נוספת על אותו מספר.
//  5. שינוי המספר: בודקים שוב, והשם לא מתרוקן ולא מהבהב בדרך. מספר שלא נמצא מנקה את השם ופותח את השדה.
//  6. הדבקה של מספר עם רווחים ומקפים נכנסת כספרות בלבד.
//  7. ניגודיות 4.5 ומעלה ביום ובלילה, אין גלילה הצידה, והקוד: השרת ו-session.ts לא השתנו, מה שנשלח ל-/api/register
//     לא השתנה, והשינוי נשאר ב-SignUp.tsx וב-auth.css.
// שימוש: node scripts/prompt42-check.mjs [outDir]
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_visual/p42-check'
mkdirSync(out, { recursive: true })
const BASE = '115579f' // the commit of prompt 41
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ']' : ''}`
  results.push(line)
  console.log(line)
}

// ---------------------------------------------------------------- the code
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8' }).trim()
const next = git(`rev-list --reverse ${BASE}..HEAD`).split('\n').filter(Boolean)[0]
const changed = (next ? git(`diff --name-only ${BASE} ${next}`) : git(`diff --name-only ${BASE}`)).split('\n').filter(Boolean)
check('code: session.ts and the server folder are untouched', !changed.some((f) => f === 'src/auth/session.ts' || f.startsWith('server/')), changed)
check('code: in src only the sign-up form and its styles changed', changed.filter((f) => f.startsWith('src/')).every((f) => ['src/auth/SignUp.tsx', 'src/styles/auth.css'].includes(f)), changed)
check('code: yad2.ts and its check are untouched', !changed.some((f) => /yad2/.test(f)), changed)
const src = readFileSync('src/auth/SignUp.tsx', 'utf8')
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
check('code: the request to join still sends the same eight things, and no note', src.includes(`call<{ name: string }>('/api/register', { method: 'POST', body: { name, phone, email, license, work, office_name: officeName, cities, areas } })`))
check('code: the licence is still asked the same way', src.includes(`'/api/license', { method: 'POST', body: { license: digits } }`))
check('code: the order of the fields is as it was', src.includes(`const ORDER: Fields[] = ['license', 'name', 'phone', 'email', 'work', 'office_name', 'cities', 'areas']`))
check('code: no long dash in the wording', !/[\u2013\u2014]/.test(noComments(src)))
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
// colours as the browser really paints them
const paint = (page, sel, root) =>
  page.evaluate(
    (s, rootSel) => {
      const el = (rootSel ? document.querySelector(rootSel) : document).querySelector(s)
      if (!el) return null
      const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      const rgb = (v) => {
        c.clearRect(0, 0, 1, 1)
        c.fillStyle = '#000'
        c.fillStyle = v
        c.fillRect(0, 0, 1, 1)
        const d = c.getImageData(0, 0, 1, 1).data
        return [d[0], d[1], d[2], d[3] / 255]
      }
      const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]))
      const layers = []
      for (let n = el; n; n = n.parentElement) {
        const b = rgb(getComputedStyle(n).backgroundColor)
        if (b[3] > 0) layers.push(b)
        if (b[3] >= 0.99) break
      }
      let bg = [255, 255, 255]
      for (const l of layers.reverse()) bg = over(l, bg)
      const fg = over(rgb(getComputedStyle(el).color), bg)
      const lum = (p) => {
        const [r, g, b] = p.map((v) => {
          const x = v / 255
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const hue = (p) => {
        const [r, g, b] = p.map((v) => v / 255)
        const mx = Math.max(r, g, b)
        const mn = Math.min(r, g, b)
        const d = mx - mn
        if (d < 0.02) return { h: 0, s: 0 }
        const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
        return { h: Math.round(h * 60), s: Math.round((d / (1 - Math.abs(mx + mn - 1) || 1)) * 100) / 100 }
      }
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x)
      return { contrast: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100, fg: hue(fg), bg: hue(bg) }
    },
    sel,
    root ?? null,
  )
const red = (c) => c.s > 0.25 && (c.h < 20 || c.h > 340)

// ---------------------------------------------------------------- the screens
// what the registry "answers" here, by number
const KNOWN = { 3141592: 'דנה כרמי', 3141591: 'יואב לוי' }
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--hide-scrollbars'] })
const modes = [
  ['phone day', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, 'day'],
  ['phone night', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, 'night'],
  ['desktop', { width: 1280, height: 860 }, 'day'],
]
for (const [t, vp, mode] of modes) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewport(vp)
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  const asked = [] // every number the screen asked about
  const other = [] // anything else that was sent to the server
  const rule = { down: false, found5550000: false }
  await page.setRequestInterception(true)
  page.on('request', async (req) => {
    const u = req.url()
    if (!u.includes('/api/')) return req.continue()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: cors })
    if (!u.endsWith('/api/license')) {
      other.push(`${req.method()} ${u}`)
      return req.respond({ status: 404, headers: cors, contentType: 'application/json', body: '{}' })
    }
    const n = JSON.parse(req.postData() ?? '{}').license
    asked.push(n)
    await wait(450)
    const name = KNOWN[n] ?? (n === '5550000' && rule.found5550000 ? 'מיכל אברהמי' : null)
    const body = rule.down || n === '5559999' ? { status: 'unavailable' } : name ? { status: 'verified', name } : { status: 'not_found' }
    req.respond({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {})
  })
  await page.goto(green + '/about', { waitUntil: 'load' })
  await page.evaluate((m) => localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 })), mode)
  await page.goto(green + '/kehila/join', { waitUntil: 'load' })
  await page.waitForSelector('[data-f="license"]', { timeout: 15000 })
  const state = () => page.evaluate(() => document.querySelector('[data-lic-state]')?.dataset.licState ?? null)
  const until = (s, ms = 6000) => page.waitForSelector(`[data-lic-state="${s}"]`, { timeout: ms }).then(() => true, () => false)
  const setLicence = async (v) => {
    await page.click('[data-f="license"]', { clickCount: 3 })
    await page.keyboard.press('Backspace')
    if (v) await page.type('[data-f="license"]', v)
  }
  const shot = (n) => page.screenshot({ path: `${out}/${t.replace(' ', '-')}-${n}.png` })

  // 1. before a number
  const idle = await page.evaluate(() => {
    const i = document.querySelector('[data-f="license"]')
    return { order: [...document.querySelectorAll('.au-grid [data-f]')].map((e) => e.dataset.f).join(), mode: i.inputMode, pattern: i.pattern, state: document.querySelector('[data-lic-state]')?.dataset.licState, hint: document.querySelector('[data-license="hint"]')?.textContent ?? '' }
  })
  check(`${t}: the fields keep their order: licence, name, phone, e-mail`, idle.order === 'license,name,phone,email', idle.order)
  check(`${t}: the licence field opens the keyboard of digits`, idle.mode === 'numeric' && idle.pattern === '[0-9]*', idle)
  check(`${t}: before a number: a quiet line that says the name will fill in by itself`, idle.state === 'idle' && idle.hint.includes('רשם המתווכים'), idle)

  // 2. while checking
  await page.type('[data-f="license"]', '3141592')
  const busy = await page.evaluate(() => {
    const b = document.querySelector('[data-license="checking"]')
    return { state: document.querySelector('[data-lic-state]')?.dataset.licState, words: b?.textContent.trim() ?? '', spin: !!b?.querySelector('svg.au-lic-spin'), h: b?.getBoundingClientRect().height ?? 0, role: b?.getAttribute('role') }
  })
  check(`${t}: checking: a small line "בודקים מול רשם המתווכים" with a spinner, right away`, busy.state === 'checking' && busy.words === 'בודקים מול רשם המתווכים' && busy.spin && busy.h > 0 && busy.h <= 40 && busy.role === 'status', busy)
  const busyC = await paint(page, '[data-license="checking"]')
  check(`${t}: checking: the line is readable (4.5 and up)`, busyC && busyC.contrast >= 4.5, busyC)
  await shot('1-checking')

  // 3. found
  check(`${t}: found: the state turns to "verified"`, await until('verified'))
  const found = await page.evaluate(() => {
    const c = document.querySelector('[data-license="found"]')
    const n = document.querySelector('[data-f="name"]')
    const r = c?.getBoundingClientRect()
    return { words: c?.querySelector('b')?.textContent ?? '', name: c?.querySelector('[data-found-name]')?.textContent ?? '', h: r?.height ?? 0, w: r?.width ?? 0, field: n.value, ro: n.readOnly, src: document.querySelector('[data-license="verified"]')?.textContent ?? '', invalid: !!document.querySelector('[data-f="license"][aria-invalid="true"]') }
  })
  check(`${t}: found: a small card says "נמצא ברשם" and the name`, found.words === 'נמצא ברשם' && found.name === 'דנה כרמי' && found.h > 0 && found.h <= 90, found)
  check(`${t}: found: the name is filled in and locked, and its source is named under it`, found.field === 'דנה כרמי' && found.ro && found.src.includes('רשם המתווכים') && found.src.includes('data.gov.il'), found)
  const foundC = await paint(page, '[data-license="found"] [data-found-name]')
  const foundB = await paint(page, '[data-license="found"] b')
  check(`${t}: found: the card is green, and its words are readable (4.5 and up)`, foundC.contrast >= 4.5 && foundB.contrast >= 4.5 && foundC.bg.h >= 110 && foundC.bg.h <= 175, { foundC, foundB })
  await shot('2-found')

  // "זה לא השם שלי?"
  const before = { asked: asked.length, other: other.length }
  const ask = await page.evaluate(() => {
    const b = document.querySelector('[data-act="not-my-name"]')
    const r = b?.getBoundingClientRect()
    return { words: b?.textContent.trim() ?? '', h: r?.height ?? 0, open: b?.getAttribute('aria-expanded'), help: !!document.querySelector('[data-name-help]'), under: r && r.top >= document.querySelector('[data-f="name"]').getBoundingClientRect().bottom }
  })
  check(`${t}: under the locked name: a small link "זה לא השם שלי?", closed, big enough for a finger`, ask.words === 'זה לא השם שלי?' && ask.h >= 44 && ask.open === 'false' && !ask.help && ask.under, ask)
  await page.click('[data-act="not-my-name"]')
  await wait(150)
  const help = await page.evaluate(() => {
    const h = document.querySelector('[data-name-help]')
    return { lines: [...(h?.children ?? [])].map((e) => e.textContent.trim()), open: document.querySelector('[data-act="not-my-name"]')?.getAttribute('aria-expanded'), name: document.querySelector('[data-f="name"]').value, ro: document.querySelector('[data-f="name"]').readOnly }
  })
  check(`${t}: it opens two lines: the name comes from the registry, and one can go on and tell the staff`, help.lines.length === 2 && help.lines[0] === 'השם מגיע אוטומטית מרשם המתווכים, לפי מספר הרישיון.' && help.lines[1] === 'אפשר להמשיך בהרשמה, ולעדכן את הצוות אם האיות שונה.' && help.open === 'true', help)
  check(`${t}: opening it sends nothing to the server, and the name stays locked`, asked.length === before.asked && other.length === before.other && help.ro && help.name === 'דנה כרמי', { asked, other, help })
  const helpC = await paint(page, '[data-name-help] span')
  const askC = await paint(page, '[data-act="not-my-name"]')
  check(`${t}: the link and its two lines are readable (4.5 and up)`, helpC.contrast >= 4.5 && askC.contrast >= 4.5, { helpC, askC })
  await shot('3-not-my-name')

  // 5. the number changes: no flicker of the name
  await page.evaluate(() => {
    const n = document.querySelector('[data-f="name"]')
    window.__seen = []
    const tick = () => {
      window.__seen.push(`${n.value}|${n.readOnly}`)
      window.__raf = requestAnimationFrame(tick)
    }
    tick()
  })
  await page.focus('[data-f="license"]')
  await page.keyboard.press('End')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('1')
  check(`${t}: a changed number is checked again right away`, (await state()) === 'checking')
  await page.waitForFunction(() => document.querySelector('[data-found-name]')?.textContent === 'יואב לוי', { timeout: 6000 }).catch(() => null)
  const seen = await page.evaluate(() => {
    cancelAnimationFrame(window.__raf)
    return [...new Set(window.__seen)]
  })
  check(`${t}: on the way the name never empties and never unlocks: the old name, then the new one`, seen.length === 2 && seen[0] === 'דנה כרמי|true' && seen[1] === 'יואב לוי|true', seen)
  check(`${t}: the registry was asked once about each number`, asked.join() === '3141592,3141591', asked)

  // 4. not found
  await setLicence('5550000')
  check(`${t}: not found: the state turns to "not_found"`, await until('not_found'))
  const nf = await page.evaluate(() => {
    const c = document.querySelector('[data-license="manual"]')
    const b = c?.querySelector('[data-act="recheck"]')
    const n = document.querySelector('[data-f="name"]')
    return { text: c?.textContent ?? '', why: c?.dataset.why, btn: b?.textContent.trim() ?? '', btnH: b?.getBoundingClientRect().height ?? 0, name: n.value, ro: n.readOnly, invalid: !!document.querySelector('[data-f="license"][aria-invalid="true"]'), err: !!document.querySelector('#err-license'), link: !!document.querySelector('[data-act="not-my-name"]') }
  })
  check(`${t}: not found: "לא מצאנו" and "אפשר להמשיך, והצוות יבדוק ידנית", not an error of the field`, nf.why === 'not_found' && nf.text.includes('לא מצאנו את המספר ברשם המתווכים.') && nf.text.includes('אפשר להמשיך, והצוות יבדוק ידנית.') && !nf.invalid && !nf.err, nf)
  check(`${t}: not found: the name of the number before is gone, the field is open, and the link went with it`, nf.name === '' && !nf.ro && !nf.link, nf)
  check(`${t}: not found: a button "בדיקה מחדש", big enough for a finger`, nf.btn === 'בדיקה מחדש' && nf.btnH >= 44, nf)
  const nfC = await paint(page, '[data-license="manual"] .au-lic-words b')
  const nfS = await paint(page, '[data-license="manual"] .au-lic-words > span')
  const nfB = await paint(page, '[data-act="recheck"]')
  check(`${t}: not found: warm and not red, and every word is readable (4.5 and up)`, nfC.contrast >= 4.5 && nfS.contrast >= 4.5 && nfB.contrast >= 4.5 && !red(nfC.fg) && !red(nfC.bg) && !red(nfB.fg), { nfC, nfS, nfB })
  await shot('4-not-found')
  // pressing on the words is not a press on the field
  await page.evaluate(() => document.activeElement?.blur())
  await page.click('[data-license="manual"] .au-lic-words')
  check(`${t}: a press on the message does not jump into the field`, await page.evaluate(() => document.activeElement?.dataset?.f !== 'license'))

  // "בדיקה מחדש" sends another call
  const n1 = asked.filter((x) => x === '5550000').length
  rule.found5550000 = true
  await page.click('[data-act="recheck"]')
  await wait(120)
  check(`${t}: "בדיקה מחדש": the line of checking shows while it asks`, (await state()) === 'checking')
  check(`${t}: "בדיקה מחדש": the answer arrives, this time found`, await until('verified'))
  const n2 = asked.filter((x) => x === '5550000').length
  check(`${t}: "בדיקה מחדש" sent one more call about the same number`, n1 === 1 && n2 === 2, { n1, n2, asked })
  check(`${t}: after it the name of the registry is in and locked`, await page.evaluate(() => document.querySelector('[data-f="name"]').value === 'מיכל אברהמי' && document.querySelector('[data-f="name"]').readOnly))
  rule.found5550000 = false

  // the registry does not answer
  await setLicence('5559999')
  check(`${t}: no answer: the state turns to "unavailable"`, await until('unavailable'))
  const un = await page.evaluate(() => {
    const c = document.querySelector('[data-license="manual"]')
    return { text: c?.textContent ?? '', why: c?.dataset.why, btn: c?.querySelector('[data-act="recheck"]')?.textContent.trim() ?? '', invalid: !!document.querySelector('[data-f="license"][aria-invalid="true"]'), name: document.querySelector('[data-f="name"]').value, ro: document.querySelector('[data-f="name"]').readOnly }
  })
  check(`${t}: no answer: its own words, the same "אפשר להמשיך, והצוות יבדוק ידנית", and "בדיקה מחדש"`, un.why === 'unavailable' && un.text.includes('רשם המתווכים לא עונה כרגע.') && un.text.includes('אפשר להמשיך, והצוות יבדוק ידנית.') && un.btn === 'בדיקה מחדש' && !un.invalid && un.name === '' && !un.ro, un)
  const unC = await paint(page, '[data-license="manual"] .au-lic-words b')
  check(`${t}: no answer: warm and not red, readable (4.5 and up)`, unC.contrast >= 4.5 && !red(unC.fg) && !red(unC.bg), unC)
  await shot('5-unavailable')
  const u1 = asked.filter((x) => x === '5559999').length
  await page.click('[data-act="recheck"]')
  await wait(120)
  const mid = await state()
  await until('unavailable')
  const u2 = asked.filter((x) => x === '5559999').length
  check(`${t}: no answer: "בדיקה מחדש" sent one more call, and the message is back when it fails again`, u1 === 1 && u2 === 2 && mid === 'checking' && (await state()) === 'unavailable', { u1, u2, mid })
  await page.click('[data-act="recheck"]')
  await page.click('[data-act="recheck"]').catch(() => {})
  await until('unavailable')
  check(`${t}: two quick presses on "בדיקה מחדש" ask once`, asked.filter((x) => x === '5559999').length === 3, asked)

  // 6. a pasted number
  await setLicence('')
  check(`${t}: an emptied field goes back to the quiet line`, (await state()) === 'idle')
  const pasted = await page.evaluate(() => {
    const i = document.querySelector('[data-f="license"]')
    i.focus()
    const d = new DataTransfer()
    d.setData('text/plain', ' 31-415 92 ')
    const ev = new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })
    i.dispatchEvent(ev)
    return new Promise((r) => setTimeout(() => r({ value: i.value, stopped: ev.defaultPrevented }), 100))
  })
  check(`${t}: a pasted number with spaces and dashes goes in as digits only`, pasted.value === '3141592' && pasted.stopped, pasted)
  check(`${t}: and it is checked like a typed one`, (await until('verified')) && asked.at(-1) === '3141592', asked)

  check(`${t}: nothing slides sideways`, (await sideways(page)) <= 0)
  check(`${t}: nothing but the licence question went to the server`, other.length === 0, other)
  check(`${t}: no errors on the page`, errors.length === 0, errors)
  await ctx.close()
}
await browser.close()

const failed = results.filter((l) => l.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
