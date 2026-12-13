// פרומפט 41 - לידים: כרטיס ליד נוח לטיפול, חיפוש, וטופס "מעוניינים לקבל מידע?" מלוטש.
// הבדיקה רצה מול השרת המקומי בלבד (server/, TEST_MODE=1). היא שומרת כמה לידים לדוגמה עם שם ייחודי לריצה,
// ובסוף מסמנת אותם "נסגר" (אין בשרת מחיקה של ליד, ולא מוסיפים כזאת).
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב):
//  1. כרטיס ליד: שם גדול, מתחתיו העיר ו"לפני X" בשורה אחת (לא שלוש שורות צרות ליד כפתור הטלפון), התאריך המלא
//     נפתח בנגיעה, כפתור "התקשרות" ברור עם המספר, וכפתור קטן "העתקת טלפון" שבאמת מעתיק.
//  2. הסטטוסים חדש, בטיפול, נסגר נשארים, לכל אחד צבע עדין, ואף אחד מהם לא אדום. הטקסט שלהם קריא ביום ובלילה.
//  3. חיפוש לפי שם, לפי עיר ולפי טלפון מסנן נכון, הרשימה מסודרת מהחדש לישן וכתוב "החדשים קודם", המסנן של
//     הסטטוסים עובד יחד עם החיפוש, וחיפוש שלא מצא כותב משפט עם כפתור "ניקוי חיפוש" שמחזיר את הרשימה.
//  4. הטופס: מקלדת מתאימה לכל שדה, Enter עובר לשדה הבא, שגיאה צמודה לשדה, הכפתור נעול בזמן שליחה, ושתי
//     לחיצות באותו רגע שולחות בקשה אחת ויוצרות ליד אחד.
//  5. מסך "קיבלנו, תודה" מסביר מה קורה עכשיו, בלי להבטיח זמן, וטופס שנפתח שוב מתחיל נקי.
//  6. אין גלילה הצידה, והקוד: השרת, session.ts ו-yad2 לא השתנו, והשינוי נשאר בשלושת הקבצים שהותרו.
// שימוש: node scripts/prompt41-check.mjs [outDir]
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const API = process.env.API ?? 'http://localhost:8787'
const ORIGIN = 'http://localhost:5240'
const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(API)) throw new Error('local test server only')
const out = process.argv[2] ?? '_visual/p41-check'
mkdirSync(out, { recursive: true })
const BASE = '3213534' // the commit of prompt 40
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ']' : ''}`
  results.push(line)
  console.log(line)
}
const api = async (path, { method = 'GET', body, token } = {}) => {
  const headers = { origin: ORIGIN, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }
  const res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text()
  try {
    return { status: res.status, data: JSON.parse(text) }
  } catch {
    return { status: res.status, data: null }
  }
}
const outbox = async () => (await api('/api/test/outbox')).data.outbox
const lastTo = async (email) => (await outbox()).filter((m) => m.to_email === email).at(-1)
const links = (html) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'))
const tokenOf = (html) => new URL(links(html).find((l) => l.includes('/kehila/enter'))).searchParams.get('t')

// ---------------------------------------------------------------- the code
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8' }).trim()
const next = git(`rev-list --reverse ${BASE}..HEAD`).split('\n').filter(Boolean)[0]
const changed = (next ? git(`diff --name-only ${BASE} ${next}`) : git(`diff --name-only ${BASE}`)).split('\n').filter(Boolean)
const ALLOWED = ['src/auth/LeadsPanel.tsx', 'src/join/LeadSheet.tsx', 'src/styles/leads.css']
check('code: session.ts and the server folder are untouched', !changed.some((f) => f === 'src/auth/session.ts' || f.startsWith('server/')), changed)
check('code: in src only the leads panel, the lead sheet and their styles changed', changed.filter((f) => f.startsWith('src/')).every((f) => ALLOWED.includes(f)), changed)
check('code: yad2.ts and its check are untouched', !changed.some((f) => /yad2/.test(f)), changed)
const sheetSrc = readFileSync('src/join/LeadSheet.tsx', 'utf8')
const panelSrc = readFileSync('src/auth/LeadsPanel.tsx', 'utf8')
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
check('code: the sheet still sends the same five things to /api/leads', sheetSrc.includes(`call('/api/leads', { method: 'POST', body: { name, phone, city, note, website: trap } })`))
check('code: no long dash in the wording', !/[\u2013\u2014]/.test(noComments(sheetSrc) + noComments(panelSrc)))

// ---------------------------------------------------------------- the known leads
await api('/api/test/rate', { method: 'DELETE' })
await api('/api/login', { method: 'POST', body: { email: 'itzik@test.local' } })
const staffToken = (await api('/api/session', { method: 'POST', body: { token: tokenOf((await lastTo('itzik@test.local')).html) } })).data.token
const stamp = Date.now().toString(36).slice(-5)
const tail = String(Date.now()).slice(-4)
const MINE = [
  { name: `דנה כרמי ${stamp}`, phone: `054-555-${tail}`, city: 'כרמיאל', note: 'מעדיפה שיחה אחרי ארבע אחר הצהריים, ורוצה לשמוע על ההצטרפות למשרד ועל ליווי בעסקאות הראשונות.' },
  { name: `יואב לוי ${stamp}`, phone: `052-777-${tail}`, city: 'טבריה', note: '' },
  { name: `מיכל אברהמי ${stamp}`, phone: `050-333-${tail}`, city: 'כרמיאל', note: 'אפשר להתקשר בכל שעה.' },
]
for (const l of MINE) {
  await api('/api/test/rate', { method: 'DELETE' })
  const r = await api('/api/leads', { method: 'POST', body: { ...l, website: '' } })
  if (r.status !== 200) throw new Error('could not keep the lead ' + l.name)
  await wait(1100) // a second apart, so "the newest first" has an order to show
}
const leadsNow = async () => (await api('/api/admin/leads', { token: staffToken })).data.leads
const mineNow = async () => (await leadsNow()).filter((l) => l.name.endsWith(stamp))
check('data: three leads of this run are on the server, all new', (await mineNow()).length === 3 && (await mineNow()).every((l) => l.status === 'new'))

// ---------------------------------------------------------------- the screen
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--hide-scrollbars'] })
const newPage = async (vp, mode) => {
  const ctx = await browser.createBrowserContext()
  await ctx.overridePermissions(ORIGIN, ['clipboard-read', 'clipboard-write'])
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewport(vp)
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await page.goto(green + '/', { waitUntil: 'load' })
  await page.evaluate((m) => localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 })), mode)
  return { ctx, page, errors }
}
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

const RUNS = [
  ['phone day', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'day'],
  ['phone night', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'night'],
  ['desktop', { width: 1440, height: 900 }, 'day'],
]
for (const [t, vp, mode] of RUNS) {
  const phone = vp.width < 700
  const file = t.replace(' ', '-')
  const { ctx, page, errors } = await newPage(vp, mode)

  // ================================================================ the form on the office page
  const posts = []
  await page.setRequestInterception(true)
  page.on('request', (q) => {
    if (q.url().endsWith('/api/leads') && q.method() === 'POST') {
      posts.push(q.postData())
      // held for a moment, so the locked button can be seen while it is on its way
      setTimeout(() => q.continue().catch(() => {}), 900)
    } else q.continue().catch(() => {})
  })
  await api('/api/test/rate', { method: 'DELETE' })
  await page.goto(green + '/join/office', { waitUntil: 'load' })
  await page.waitForSelector('[data-section="ask"] [data-act="ask-info"]', { timeout: 15000 })
  await wait(700)
  const openSheet = async () => {
    await page.evaluate(() => document.querySelector('[data-section="ask"] [data-act="ask-info"]').click())
    await page.waitForSelector('[data-sheet="lead"]', { visible: true, timeout: 5000 })
    await wait(500)
  }
  await openSheet()
  const fields = await page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('[data-sheet="lead"] [data-lead]')].map((e) => [
        e.dataset.lead,
        { type: e.getAttribute('type'), mode: e.getAttribute('inputmode'), hint: e.getAttribute('enterkeyhint'), fill: e.getAttribute('autocomplete'), caps: e.getAttribute('autocapitalize'), size: parseFloat(getComputedStyle(e).fontSize), dir: getComputedStyle(e).direction, h: Math.round(e.getBoundingClientRect().height) },
      ]),
    ),
  )
  check(`${t}: form: the name opens a text keyboard that starts words with a capital, and offers the saved name`, fields.name.mode === 'text' && fields.name.caps === 'words' && fields.name.fill === 'name', fields.name)
  check(`${t}: form: the phone opens the dial pad, reads left to right, and offers the saved phone`, fields.phone.type === 'tel' && fields.phone.mode === 'tel' && fields.phone.fill === 'tel' && fields.phone.dir === 'ltr', fields.phone)
  check(`${t}: form: the city opens a text keyboard and offers the saved city`, fields.city.mode === 'text' && fields.city.fill === 'address-level2', fields.city)
  check(`${t}: form: the keyboard's key says "next" on name, phone and city`, ['name', 'phone', 'city'].every((f) => fields[f].hint === 'next'), fields)
  check(`${t}: form: every field is 16px and up (no zoom on a phone) and easy to touch`, Object.values(fields).every((f) => f.size >= 16 && f.h >= 44), fields)
  // Enter moves on, and sends nothing
  await page.focus('[data-lead="name"]')
  await page.keyboard.type('רות')
  await page.keyboard.press('Enter')
  await wait(200)
  let st = await page.evaluate(() => ({ on: document.activeElement?.dataset.lead, errs: document.querySelectorAll('.ld-err').length, state: document.querySelector('[data-sheet="lead"]').dataset.state }))
  check(`${t}: form: Enter in the name moves to the phone, and sends nothing`, st.on === 'phone' && st.errs === 0 && st.state === 'form' && posts.length === 0, st)
  // a wrong phone says so under itself as soon as it is left
  await page.keyboard.type('05')
  await page.focus('[data-lead="city"]')
  await wait(250)
  st = await page.evaluate(() => {
    const errs = [...document.querySelectorAll('.ld-err')]
    const input = document.querySelector('[data-lead="phone"]')
    const e = errs[0]
    const ir = input.getBoundingClientRect()
    const er = e?.getBoundingClientRect()
    return { n: errs.length, text: e?.textContent, inLabel: e?.closest('label') === input.closest('label'), under: er ? Math.round(er.top - ir.bottom) : null, invalid: input.getAttribute('aria-invalid'), described: input.getAttribute('aria-describedby') === e?.id, role: e?.getAttribute('role') }
  })
  check(`${t}: form: a phone left too short says so at once, right under the phone field and only there`, st.n === 1 && st.inLabel && st.under >= 0 && st.under <= 12 && st.text.includes('קצר מדי'), st)
  check(`${t}: form: the field is marked wrong and tied to its words, for a screen reader`, st.invalid === 'true' && st.described && st.role === 'alert', st)
  const errC = await paint(page, '.ld-err')
  check(`${t}: form: the words of the error are readable (4.5 and up)`, errC.contrast >= 4.5, errC)
  await page.screenshot({ path: `${out}/${file}-1-form-error.png` })
  // fill it right
  const LEAD = { name: `רות בדיקה ${t === 'desktop' ? 'מחשב' : mode === 'night' ? 'לילה' : 'יום'} ${stamp}`, phone: `053-444-${tail}`, city: 'עפולה' }
  await page.evaluate(() => {
    for (const f of ['name', 'phone']) {
      const el = document.querySelector(`[data-lead="${f}"]`)
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '')
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
  })
  await page.type('[data-lead="name"]', LEAD.name)
  await page.type('[data-lead="phone"]', LEAD.phone)
  await page.type('[data-lead="city"]', LEAD.city)
  await wait(150)
  check(`${t}: form: the error leaves once the phone is right`, (await page.$$('.ld-err')).length === 0)
  // two taps in the same instant, then more while it is on its way
  await page.evaluate(() => {
    const b = document.querySelector('[data-act="send-lead"]')
    b.click()
    b.click()
    b.closest('form').requestSubmit()
  })
  await wait(300)
  st = await page.evaluate(() => {
    const b = document.querySelector('[data-act="send-lead"]')
    return { disabled: b.disabled, busy: b.getAttribute('aria-busy'), text: b.textContent.trim(), state: document.querySelector('[data-sheet="lead"]').dataset.state }
  })
  check(`${t}: form: while it is on its way the button is locked and says "שולחים"`, st.disabled && st.busy === 'true' && st.text === 'שולחים' && st.state === 'busy', st)
  await page.screenshot({ path: `${out}/${file}-2-form-sending.png` })
  await page.evaluate(() => {
    document.querySelector('[data-act="send-lead"]').click()
    document.querySelector('[data-act="send-lead"]').closest('form').requestSubmit()
  })
  await page.focus('[data-lead="city"]').catch(() => {})
  const done = await page.waitForSelector('[data-sheet="lead"][data-state="done"]', { timeout: 10000 }).catch(() => null)
  await wait(500)
  check(`${t}: form: five tries to send went out as one request`, posts.length === 1, posts.length)
  const kept = (await leadsNow()).filter((l) => l.name === LEAD.name)
  check(`${t}: form: the server has one lead from it, not two, with what was typed`, kept.length === 1 && kept[0].phone === LEAD.phone && kept[0].city === LEAD.city && kept[0].status === 'new', kept)
  const thanks = await page.evaluate(() => {
    const box = document.querySelector('[data-sheet="lead"]')
    const dlg = box.closest('[role="dialog"]') ?? document
    return { title: dlg.querySelector('h2')?.textContent.trim(), h3: box.querySelector('h3')?.textContent, steps: [...box.querySelectorAll('[data-next] li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()), label: box.querySelector('[data-next]')?.getAttribute('aria-label'), phone: box.querySelector('[data-next-phone]')?.textContent.trim(), text: box.innerText.replace(/\s+/g, ' '), close: box.querySelector('[data-act="lead-done"]')?.textContent.trim(), form: !!box.querySelector('form'), status: box.querySelector('.ld-done')?.getAttribute('role') }
  })
  check(`${t}: thanks: the screen "קיבלנו, תודה" took the place of the form`, !!done && thanks.title === 'קיבלנו, תודה' && thanks.h3 === 'הפרטים אצלנו' && !thanks.form && thanks.status === 'status', thanks)
  check(`${t}: thanks: it says what happens now, in three short steps, with the phone that was left`, thanks.label === 'מה קורה עכשיו' && thanks.steps.length === 3 && thanks.phone === LEAD.phone && thanks.steps[1].includes('יתקשר') && thanks.steps[2].includes('אין צורך לשלוח'), thanks.steps)
  const fit = await page.evaluate(() => {
    const list = document.querySelector('[data-next]').getBoundingClientRect()
    const ph = document.querySelector('[data-next-phone]').getBoundingClientRect()
    const rows = [...document.querySelectorAll('[data-next] li')].map((li) => Math.round(li.getBoundingClientRect().height))
    return { inside: ph.left >= list.left && ph.right <= list.right, rows, vw: innerWidth, right: Math.round(ph.right) }
  })
  check(`${t}: thanks: the phone sits inside its step, nothing is cut, and no step is taller than two lines`, fit.inside && fit.right <= fit.vw && fit.rows.every((h) => h <= 54), fit)
  check(`${t}: thanks: it promises no time`, !/בהקדם|מיד|תוך|דקות|שעות|שעה|היום|מחר|ימים|24|48/.test(thanks.text), thanks.text)
  const stepC = await paint(page, '[data-next] li')
  check(`${t}: thanks: the steps are readable (4.5 and up), and nothing slides sideways`, stepC.contrast >= 4.5 && (await sideways(page)) <= 0, stepC)
  await page.screenshot({ path: `${out}/${file}-3-thanks.png` })
  await page.evaluate(() => document.querySelector('[data-act="lead-done"]').click())
  await wait(600)
  await openSheet()
  st = await page.evaluate(() => ({ state: document.querySelector('[data-sheet="lead"]').dataset.state, values: [...document.querySelectorAll('[data-sheet="lead"] [data-lead]')].map((e) => e.value).join('') }))
  check(`${t}: form: opened again, it starts clean`, st.state === 'form' && st.values === '', st)
  await page.keyboard.press('Escape')
  await page.setRequestInterception(false)

  // ================================================================ the leads in the admin
  await api('/api/test/rate', { method: 'DELETE' })
  await api('/api/login', { method: 'POST', body: { email: 'itzik@test.local' } })
  await page.goto(links((await lastTo('itzik@test.local')).html).find((l) => l.includes('/kehila/enter')), { waitUntil: 'load' })
  await page.waitForFunction(() => location.pathname.endsWith('/kehila/admin'), { timeout: 20000 })
  await page.waitForSelector('[data-view="leads"]', { timeout: 15000 })
  await wait(700)
  await page.evaluate(() => document.querySelector('[data-view="leads"]').click())
  await page.waitForSelector('[data-panel="leads"] [data-lead]', { timeout: 8000 })
  await wait(500)
  const type = async (text) => {
    await page.evaluate(() => {
      const el = document.querySelector('[data-f="lead-search"]')
      el.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '')
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    if (text) await page.type('[data-f="lead-search"]', text)
    await wait(250)
  }
  const cards = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[data-panel="leads"] [data-lead]')].map((c) => ({ id: c.dataset.lead, name: c.querySelector('[data-lead-name]').textContent, city: c.querySelector('[data-lead-city]').textContent, status: c.dataset.status, tel: c.querySelector('[data-lead-phone]').getAttribute('href') })),
    )

  // ---- 3. the order and the search
  const all = await cards()
  const server = (await leadsNow()).sort((a, b) => b.created_at - a.created_at)
  check(`${t}: list: every lead of the server is shown, the newest first`, all.length === server.length && all.map((c) => c.id).join() === server.map((l) => l.id).join(), { screen: all.length, server: server.length })
  const sortLine = await page.evaluate(() => ({ text: document.querySelector('[data-sort="newest"]')?.textContent.replace(/\s+/g, ' ').trim(), n: Number(document.querySelector('[data-shown]')?.dataset.shown) }))
  check(`${t}: list: a line above it counts the leads and says "החדשים קודם"`, sortLine.text?.includes('החדשים קודם') && sortLine.n === all.length, sortLine)
  const box = await page.evaluate(() => {
    const el = document.querySelector('[data-f="lead-search"]')
    const r = el.getBoundingClientRect()
    const list = document.querySelector('.lds-list').getBoundingClientRect()
    const chips = document.querySelector('.lds-filter').getBoundingClientRect()
    return { ph: el.placeholder, label: el.getAttribute('aria-label'), h: Math.round(r.height), size: parseFloat(getComputedStyle(el).fontSize), aboveList: r.bottom <= list.top, filterStays: document.querySelectorAll('.lds-filter [data-filter]').length === 4 && chips.bottom <= list.top, mode: el.getAttribute('inputmode') }
  })
  check(`${t}: search: a box above the list, "חיפוש לפי שם, טלפון או עיר", easy to touch and 16px and up`, box.ph === 'חיפוש לפי שם, טלפון או עיר' && box.aboveList && box.h >= 44 && box.size >= 16 && !!box.label, box)
  check(`${t}: search: the filter of the statuses stays, with its four buttons`, box.filterStays, box)
  await type(stamp)
  let got = await cards()
  check(`${t}: search: the mark of this run finds its leads, and only them`, got.length >= 3 && got.every((c) => c.name.includes(stamp)) && MINE.every((m) => got.some((c) => c.name === m.name)), got.map((c) => c.name))
  await type('כרמיאל')
  got = await cards()
  check(`${t}: search by city: "כרמיאל" shows only leads of כרמיאל, both of this run, and not the one of טבריה`, got.length >= 2 && got.every((c) => c.city.includes('כרמיאל') || c.name.includes('כרמיאל')) && got.some((c) => c.name === MINE[0].name) && got.some((c) => c.name === MINE[2].name) && !got.some((c) => c.name === MINE[1].name), got.map((c) => [c.name, c.city]))
  const cityLine = await page.evaluate(() => document.querySelector('[data-sort="newest"]')?.textContent.replace(/\s+/g, ' ').trim())
  check(`${t}: search by city: the line counts what is shown, "מתוך" all of them`, cityLine.startsWith(String(got.length)) && cityLine.includes(`מתוך ${all.length}`), cityLine)
  await type(MINE[1].name)
  got = await cards()
  check(`${t}: search by name: the full name shows that one lead`, got.length === 1 && got[0].name === MINE[1].name && got[0].city === 'טבריה', got)
  await type(`  יואב   לוי ${stamp} `)
  got = await cards()
  check(`${t}: search by name: extra spaces do not hide it`, got.length === 1 && got[0].name === MINE[1].name, got)
  await type(MINE[0].phone)
  got = await cards()
  check(`${t}: search by phone: the number as written shows that one lead`, got.length === 1 && got[0].name === MINE[0].name, got)
  await type(MINE[0].phone.replace(/\D/g, ''))
  got = await cards()
  check(`${t}: search by phone: the digits alone show it too`, got.length === 1 && got[0].name === MINE[0].name, got)
  // with the filter of the statuses
  await type(stamp)
  await page.evaluate(() => document.querySelector('[data-filter="closed"]').click())
  await wait(250)
  let empty = await page.evaluate(() => ({ kind: document.querySelector('[data-empty]')?.dataset.empty, text: document.querySelector('[data-empty]')?.innerText.replace(/\s+/g, ' ').trim() ?? '', cards: document.querySelectorAll('[data-panel="leads"] [data-lead]').length }))
  check(`${t}: search with the filter "נסגר": none of this run is closed, and it says so`, empty.cards === 0 && empty.kind === 'search' && empty.text.includes('בסטטוס הזה'), empty)
  await page.evaluate(() => document.querySelector('[data-filter="new"]').click())
  await wait(250)
  got = await cards()
  check(`${t}: search with the filter "חדש": only new leads of this run`, got.length >= 3 && got.every((c) => c.status === 'new' && c.name.includes(stamp)), got.map((c) => [c.name, c.status]))
  await page.evaluate(() => document.querySelector('[data-filter="all"]').click())
  // nothing found
  await type('זזזקקק 919191')
  empty = await page.evaluate(() => {
    const e = document.querySelector('[data-empty="search"]')
    const b = e?.querySelector('[data-act="clear-search"]')
    return { text: e?.querySelector('p')?.textContent.replace(/\s+/g, ' ').trim() ?? '', button: b?.textContent.trim(), h: Math.round(b?.getBoundingClientRect().height ?? 0), cards: document.querySelectorAll('[data-panel="leads"] [data-lead]').length, role: e?.getAttribute('role') }
  })
  check(`${t}: a search that found nothing: a short sentence with what was searched, and a button "ניקוי חיפוש"`, empty.cards === 0 && empty.text.includes('לא נמצא ליד') && empty.text.includes('זזזקקק 919191') && empty.text.length < 110 && empty.button === 'ניקוי חיפוש' && empty.h >= 44, empty)
  const emptyC = await paint(page, '[data-empty="search"] p')
  check(`${t}: ... readable (4.5 and up), and it does not slide sideways`, emptyC.contrast >= 4.5 && (await sideways(page)) <= 0, emptyC)
  await page.evaluate(() => scrollTo(0, 0))
  await wait(200)
  await page.screenshot({ path: `${out}/${file}-4-search-empty.png` })
  await page.evaluate(() => document.querySelector('[data-act="clear-search"]').click())
  await wait(300)
  st = await page.evaluate(() => ({ q: document.querySelector('[data-f="lead-search"]').value, cards: document.querySelectorAll('[data-panel="leads"] [data-lead]').length, focus: document.activeElement?.dataset.f }))
  check(`${t}: "ניקוי חיפוש" empties the box, brings the whole list back and leaves the cursor in the box`, st.q === '' && st.cards === all.length && st.focus === 'lead-search', st)

  // ---- 1. the card
  await type(stamp)
  const mine = MINE[0]
  const cardOf = (name) =>
    page.evaluate((n) => {
      const c = [...document.querySelectorAll('[data-panel="leads"] [data-lead]')].find((x) => x.querySelector('[data-lead-name]').textContent === n)
      if (!c) return null
      const box = (e) => {
        const r = e.getBoundingClientRect()
        return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }
      }
      const name = c.querySelector('[data-lead-name]')
      const meta = c.querySelector('.lds-meta')
      const ago = c.querySelector('[data-lead-ago]')
      const date = c.querySelector('[data-lead-date]')
      const call = c.querySelector('[data-lead-phone]')
      const copy = c.querySelector('[data-act="copy-phone"]')
      const lineH = parseFloat(getComputedStyle(meta).lineHeight) || parseFloat(getComputedStyle(meta).fontSize) * 1.5
      return {
        card: box(c),
        who: box(c.querySelector('.lds-who')),
        name: { ...box(name), size: parseFloat(getComputedStyle(name).fontSize), weight: Number(getComputedStyle(name).fontWeight) },
        meta: { ...box(meta), size: parseFloat(getComputedStyle(meta).fontSize), lines: Math.round(box(meta).h / lineH), text: meta.textContent.replace(/\s+/g, ' ').trim() },
        city: box(c.querySelector('[data-lead-city]')),
        ago: { ...box(ago), text: ago.textContent.trim(), expanded: ago.getAttribute('aria-expanded'), title: ago.title },
        date: { shown: !date.hidden && box(date).h > 0, text: date.textContent.trim() },
        call: { ...box(call), href: call.getAttribute('href'), text: call.textContent.replace(/\s+/g, ' ').trim(), label: call.getAttribute('aria-label') },
        copy: { ...box(copy), text: copy.textContent.trim() },
        note: c.querySelector('.lds-note')?.textContent ?? '',
        status: { buttons: [...c.querySelectorAll('.lds-status button')].map((b) => b.textContent.trim()), pressed: c.querySelector('.lds-status [aria-pressed="true"]')?.dataset.v, h: Math.min(...[...c.querySelectorAll('.lds-status button')].map((b) => b.getBoundingClientRect().height)), top: box(c.querySelector('.lds-status')).t },
        data: c.dataset.status,
      }
    }, name)
  let c = await cardOf(mine.name)
  check(`${t}: card: the name is large (18px and up, bold) and sits first`, c && c.name.size >= 18 && c.name.weight >= 700 && c.name.t <= c.meta.t, c?.name)
  check(`${t}: card: the city and "לפני X" share ONE line under the name, not three narrow ones`, c.meta.lines === 1 && Math.abs(c.city.t - c.ago.t) <= 8 && c.meta.t >= c.name.b - 2 && c.meta.size >= 14, c.meta)
  check(`${t}: card: the name and that line get the width of the card, with no button squeezing them`, c.who.w >= c.card.w * 0.6 && c.call.t >= c.meta.b, { who: c.who.w, card: c.card.w })
  check(`${t}: card: the time is relative ("${c.ago.text}"), and the full date waits closed`, /^(עכשיו|לפני (דקה|\d+ דקות))$/.test(c.ago.text) && c.ago.expanded === 'false' && !c.date.shown && /\d{2}\.\d{2}\.\d{4}/.test(c.ago.title), c.ago)
  check(`${t}: card: a clear button to call, with the word and the number, that dials it`, c.call.href === `tel:${mine.phone.replace(/\D/g, '')}` && c.call.text.replace(/\s+/g, '') === `התקשרות${mine.phone}` && c.call.h >= 44 && c.call.label.includes(mine.name), c.call)
  check(`${t}: card: a smaller button "העתקת טלפון" ${phone ? 'right under it' : 'beside it'}`, c.copy.text === 'העתקת טלפון' && c.copy.h >= 44 && c.copy.w < c.call.w && (phone ? c.copy.t >= c.call.b && c.copy.t - c.call.b <= 10 : Math.abs(c.copy.t - c.call.t) <= 2), c.copy)
  check(`${t}: card: the note is whole, and the three statuses are under it with "חדש" on`, c.note === mine.note && c.status.buttons.join() === 'חדש,בטיפול,נסגר' && c.status.pressed === 'new' && c.status.h >= 44 && c.data === 'new', c.status)
  check(`${t}: card: nothing runs out of it`, [c.who, c.call, c.copy, c.meta, c.name].every((b) => b.l >= c.card.l && b.r <= c.card.r), c)
  // every card on the screen keeps the one line, whatever its city
  await type('')
  const every = await page.evaluate(() =>
    [...document.querySelectorAll('[data-panel="leads"] [data-lead]')].map((card) => {
      const meta = card.querySelector('.lds-meta')
      const lineH = parseFloat(getComputedStyle(meta).fontSize) * 1.5
      return { name: card.querySelector('[data-lead-name]').textContent, lines: Math.round(meta.getBoundingClientRect().height / lineH), ago: card.querySelector('[data-lead-ago]').textContent.trim() }
    }),
  )
  const broken = every.filter((e) => e.lines > 2)
  check(`${t}: card: of all ${every.length} leads on the screen none breaks its city and time into three lines`, broken.length === 0, broken.slice(0, 5))
  const odd = every.filter((e) => !/^(עכשיו|אתמול|לפני (דקה|שעה|שעתיים|יומיים|\d+ (דקות|שעות|ימים))|\d{2}\.\d{2}\.\d{4})$/.test(e.ago))
  check(`${t}: card: every lead tells its time in words ("לפני 3 שעות", "אתמול", "לפני 5 ימים")`, odd.length === 0, odd.slice(0, 5))
  await type(stamp)
  // the full date, on a tap
  const tapOn = async (name, sel) => {
    const r = await page.evaluate(
      (n, s) => {
        const card = [...document.querySelectorAll('[data-panel="leads"] [data-lead]')].find((x) => x.querySelector('[data-lead-name]').textContent === n)
        const el = card.querySelector(s)
        el.scrollIntoView({ block: 'center' })
        const b = el.getBoundingClientRect()
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
      },
      name,
      sel,
    )
    await wait(150)
    if (phone) await page.touchscreen.tap(r.x, r.y)
    else await page.mouse.click(r.x, r.y)
    await wait(300)
  }
  await tapOn(mine.name, '[data-lead-ago]')
  c = await cardOf(mine.name)
  check(`${t}: card: a tap on the time opens the full date and hour`, c.ago.expanded === 'true' && c.date.shown && /^התקבל ב-\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}$/.test(c.date.text), c.date)
  const dateC = await paint(page, '[data-lead-date]:not([hidden])')
  const metaC = await paint(page, '.lds-meta')
  const copyC = await paint(page, '[data-act="copy-phone"]')
  const callC = await paint(page, '[data-lead-phone]')
  check(`${t}: card: the line, the date and both buttons are readable (4.5 and up)`, dateC.contrast >= 4.5 && metaC.contrast >= 4.5 && copyC.contrast >= 4.5 && callC.contrast >= 4.5, { date: dateC.contrast, meta: metaC.contrast, copy: copyC.contrast, call: callC.contrast })
  await page.evaluate(() => scrollTo(0, 0))
  await wait(200)
  await page.screenshot({ path: `${out}/${file}-5-cards.png` })
  await tapOn(mine.name, '[data-lead-ago]')
  c = await cardOf(mine.name)
  check(`${t}: card: a second tap closes it`, c.ago.expanded === 'false' && !c.date.shown, c.date)
  // copying
  await tapOn(mine.name, '[data-act="copy-phone"]')
  c = await cardOf(mine.name)
  const clip = await page.evaluate(() => navigator.clipboard.readText().catch((e) => 'ERR ' + e))
  check(`${t}: card: "העתקת טלפון" puts the phone on the clipboard and says "הועתק"`, clip === mine.phone && c.copy.text === 'הועתק', { clip, text: c.copy.text })
  await wait(2600)
  c = await cardOf(mine.name)
  check(`${t}: card: a moment later the button reads "העתקת טלפון" again`, c.copy.text === 'העתקת טלפון', c.copy.text)

  // ---- 2. the statuses: a soft colour each, none of them red
  const tones = {}
  const rootOf = async (name) => {
    await page.evaluate((n) => {
      document.querySelectorAll('[data-p41]').forEach((x) => x.removeAttribute('data-p41'))
      ;[...document.querySelectorAll('[data-panel="leads"] [data-lead]')].find((x) => x.querySelector('[data-lead-name]').textContent === n).setAttribute('data-p41', '1')
    }, name)
    return '[data-p41]'
  }
  for (const v of ['new', 'working', 'closed']) {
    if (v !== 'new') {
      await tapOn(mine.name, `.lds-status [data-v="${v}"]`)
      await wait(700)
    }
    const root = await rootOf(mine.name)
    const p = await paint(page, `.lds-status [data-v="${v}"]`, root)
    const edge = await page.evaluate((r) => getComputedStyle(document.querySelector(r)).borderInlineStartColor, root)
    const onServer = (await mineNow()).find((l) => l.name === mine.name)?.status
    tones[v] = { ...p, edge, onServer, data: (await cardOf(mine.name)).data }
    if (v === 'working') {
      await page.evaluate(() => scrollTo(0, 0))
      await wait(150)
      await page.screenshot({ path: `${out}/${file}-6-status.png` })
    }
  }
  check(`${t}: status: "בטיפול" and "נסגר" on the card reach the server`, tones.working.onServer === 'working' && tones.closed.onServer === 'closed' && tones.working.data === 'working' && tones.closed.data === 'closed', { working: tones.working.onServer, closed: tones.closed.onServer })
  check(`${t}: status: each one has its own soft colour (green, amber, slate)`, tones.new.bg.s > 0.1 && tones.working.bg.s > 0.1 && new Set([tones.new.edge, tones.working.edge, tones.closed.edge]).size === 3 && Math.abs(tones.new.bg.h - tones.working.bg.h) > 40, { new: tones.new.bg, working: tones.working.bg, closed: tones.closed.bg })
  check(`${t}: status: none of the three is red, on the button or on the card's edge`, ['new', 'working', 'closed'].every((v) => !red(tones[v].bg) && !red(tones[v].fg)) && !/rgb\((2[0-9]{2}), ([0-9]{1,2}), ([0-9]{1,2})\)/.test(tones.new.edge + tones.working.edge + tones.closed.edge), tones)
  check(`${t}: status: the chosen one is readable in all three (4.5 and up)`, ['new', 'working', 'closed'].every((v) => tones[v].contrast >= 4.5), { new: tones.new.contrast, working: tones.working.contrast, closed: tones.closed.contrast })
  const offC = await paint(page, '.lds-status [aria-pressed="false"]', await rootOf(mine.name))
  check(`${t}: status: the two that are not chosen are readable too (4.5 and up)`, offC.contrast >= 4.5, offC)
  // back to new, so the next run starts the same
  await tapOn(mine.name, '.lds-status [data-v="new"]')
  await wait(700)
  check(`${t}: status: back to "חדש"`, (await mineNow()).find((l) => l.name === mine.name)?.status === 'new')

  check(`${t}: the leads tab does not slide sideways`, (await sideways(page)) <= 0)
  check(`${t}: no errors on the page`, errors.length === 0, errors)
  await ctx.close()
}
await browser.close()

// nothing of this run stays "new" on the local server
for (const l of await mineNow()) await api(`/api/admin/leads/${l.id}/status`, { method: 'POST', token: staffToken, body: { status: 'closed' } })
check('after: the leads of this run are marked "נסגר"', (await mineNow()).every((l) => l.status === 'closed'))

const failed = results.filter((l) => l.startsWith('FAIL'))
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`)
process.exit(failed.length ? 1 : 0)
