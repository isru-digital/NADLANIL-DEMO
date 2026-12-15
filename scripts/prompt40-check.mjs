// פרומפט 40 - מסך הניהול, סקירה וסטטיסטיקות. הבדיקה רצה מול השרת המקומי בלבד (server/, TEST_MODE=1),
// על הנתונים ש-admin-dash-check מכינה, ולכן מריצים אותה אחריה. היא לא כותבת שום דבר לשרת, רק קוראת ומסתכלת.
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב):
//  1. אין גלילה הצידה באף אחת מחמש לשוניות הניהול.
//  2. שלושת המספרים החשובים (ממתינים לאישור, מאושרים, פעילים השבוע) ראשונים וגדולים, והם המספרים של השרת.
//     "נדחו" הוא שורה דקה מתחתיהם.
//  3. גרף ההרשמות: היום, 7 ימים ו-30 ימים בשורה אחת מעל הגרף, תוויות בציר כל 7 ימים שלא עולות זו על זו,
//     ונגיעה בעמודה מציגה מעליה את המספר שלה בגדול.
//  4. זמני החלטה, מי החליט ופילוח ערים הם קיפולים סגורים שנפתחים בנגיעה ונסגרים בנגיעה שנייה.
//  5. "מעורבות בקהילה" הוא כרטיס אחד עם שורת הסבר, בלי חמישה אריחים ריקים ובלי מספרים.
//  6. מצב ריק של כרטיס כותב משפט, לא רק "אין נתונים עדיין".
//  7. הקוד: session.ts ותיקיית server לא השתנו, והשינוי נשאר בקבצים שהותרו.
// שימוש: node scripts/admin-dash-check.mjs  ואז  node scripts/prompt40-check.mjs [outDir]
import puppeteer from 'puppeteer-core'
import { closeSafely, guard, settle } from './chrome-path.mjs'
import { mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const API = process.env.API ?? 'http://localhost:8787'
const ORIGIN = 'http://localhost:5240'
const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(API)) throw new Error('local test server only')
const out = process.argv[2] ?? '_visual/p40-check'
mkdirSync(out, { recursive: true })
const BASE = '61738b2' // the commit of prompt 39
const wait = (ms) => settle(() => browser, ms) // prompt 53: the short wait, and then until the page has settled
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
const ALLOWED = ['src/auth/AdminDash.tsx', 'src/auth/Admin.tsx', 'src/styles/admin-dash.css', 'src/styles/admin.css']
check('code: session.ts and the server folder are untouched', !changed.some((f) => f === 'src/auth/session.ts' || f.startsWith('server/')), changed)
check('code: in src only the overview of the approvers\' screen and its styles changed', changed.filter((f) => f.startsWith('src/')).every((f) => ALLOWED.includes(f)), changed)
check('code: yad2.ts and its check are untouched', !changed.some((f) => /yad2/.test(f)), changed)
const dash = readFileSync('src/auth/AdminDash.tsx', 'utf8')
check('code: no card is left with only "אין נתונים עדיין" as its empty state', !/dk-none">\{NONE\}/.test(dash) && !/empty=\{NONE\}/.test(dash))
const empties = [...dash.matchAll(/אין נתונים עדיין\.[^<"']*/g)].map((m) => m[0])
check('code: the empty states are short sentences that say when the numbers will come', empties.length >= 6 && empties.every((e) => e.length > 30 && e.length < 90), empties)
check('code: no long dash in the new wording', !/[\u2013\u2014]/.test(dash.replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')))

// ---------------------------------------------------------------- the server's numbers
await api('/api/test/rate', { method: 'DELETE' })
await api('/api/login', { method: 'POST', body: { email: 'itzik@test.local' } })
const staffToken = (await api('/api/session', { method: 'POST', body: { token: tokenOf((await lastTo('itzik@test.local')).html) } })).data.token
const S = (await api('/api/admin/stats', { token: staffToken })).data
check('data: the local server has the known requests of admin-dash-check (run it first)', S?.totals?.approved >= 5 && S.signups.month >= 8 && S.approvers.length >= 2 && S.breakdown.cities.length >= 3, S?.totals)

// ---------------------------------------------------------------- the screen
const browser = await puppeteer.launch({ executablePath: (await import('./chrome-path.mjs')).CHROME_PATH, headless: 'new', protocolTimeout: 300000, args: ['--hide-scrollbars'] })
guard(() => browser) // prompt 53: a crash in the middle closes the browser and leaves with code 2
const VIEWS = ['overview', 'requests', 'people', 'breakdown', 'tools']
const signIn = async (vp, mode) => {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  const writes = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('request', (q) => q.method() !== 'GET' && q.method() !== 'OPTIONS' && q.url().includes('/api/admin/') && writes.push(`${q.method()} ${new URL(q.url()).pathname}`))
  await page.setViewport(vp)
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await page.goto(green + '/', { waitUntil: 'load' })
  await page.evaluate((m) => localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 })), mode)
  await api('/api/test/rate', { method: 'DELETE' })
  await api('/api/login', { method: 'POST', body: { email: 'itzik@test.local' } })
  await page.goto(links((await lastTo('itzik@test.local')).html).find((l) => l.includes('/kehila/enter')), { waitUntil: 'load' })
  await page.waitForFunction(() => location.pathname.endsWith('/kehila/admin'), { timeout: 20000 })
  await page.waitForSelector('.dk-kpi[data-kpi]', { timeout: 15000 })
  await wait(700)
  return { ctx, page, errors, writes }
}
const view = async (page, v) => {
  await page.evaluate((x) => document.querySelector(`[data-view="${x}"]`).click(), v)
  await page.waitForFunction((x) => document.querySelector('[data-view-shown]')?.dataset.viewShown === x, { timeout: 5000 }, v)
  await wait(500)
}
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
// the contrast of a text against the first solid background behind it (WCAG)
const contrast = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return 0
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
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x)
    return Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100
  }, sel)

const RUNS = [
  ['phone day', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'day'],
  ['phone night', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'night'],
  ['desktop', { width: 1440, height: 900 }, 'day'],
]
for (const [t, vp, mode] of RUNS) {
  const phone = vp.width < 700
  const file = t.replace(' ', '-')
  const { ctx, page, errors, writes } = await signIn(vp, mode)

  // 1. no sideways scroll in any tab
  for (const v of VIEWS) {
    await view(page, v)
    const sw = await sideways(page)
    check(`${t}: the tab "${v}" does not scroll sideways`, sw <= 0, sw)
  }
  await view(page, 'overview')

  // 2. the three numbers first and large
  const k = await page.evaluate(() =>
    [...document.querySelectorAll('.dk-kpis > .dk-kpi[data-kpi]')].map((a) => {
      const n = a.querySelector('.dk-kpi-num')
      const r = a.getBoundingClientRect()
      return { id: a.dataset.kpi, n: Number(n.textContent), size: parseFloat(getComputedStyle(n).fontSize), top: Math.round(r.top + scrollY), h: Math.round(r.height), slim: a.classList.contains('is-slim'), sub: a.querySelector('small')?.textContent.trim() ?? '' }
    }),
  )
  check(`${t}: the summary opens with waiting, approved and active this week, then the rejected`, k.map((x) => x.id).join() === 'pending,approved,active,rejected', k.map((x) => x.id).join())
  check(`${t}: they are the server's numbers`, k[0].n === S.totals.pending && k[1].n === S.totals.approved && k[2].n === S.activity.week && k[3].n === S.totals.rejected, k.map((x) => x.n))
  check(`${t}: the three numbers are large (40px and up), the rejected is a slim line under them`, k.slice(0, 3).every((x) => x.size >= 40 && !x.slim) && k[3].slim && k[3].size <= 22 && k[3].h <= 64 && k[3].top > Math.max(...k.slice(0, 3).map((x) => x.top)), k)
  check(`${t}: each of the four says something under its number`, k.every((x) => x.sub.length > 5), k.map((x) => x.sub))
  const firstCard = await page.evaluate(() => document.querySelector('#dk-overview > *')?.className ?? '')
  check(`${t}: the numbers are the first thing on the overview`, firstCard.includes('dk-kpis'), firstCard)
  await page.evaluate(() => scrollTo(0, 0))
  await wait(200)
  await page.screenshot({ path: `${out}/${file}-1-top.png` })

  // 3. the chart of sign-ups
  await page.evaluate(() => document.querySelector('[data-card="signups"]').scrollIntoView({ block: 'start' }))
  await page.evaluate(() => scrollBy(0, -90))
  await wait(300)
  const ch = await page.evaluate(() => {
    const card = document.querySelector('[data-card="signups"]')
    const box = (e) => {
      const r = e.getBoundingClientRect()
      return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width }
    }
    const trio = [...card.querySelectorAll('.dk-trio > div')].map((d) => ({ ...box(d), n: d.querySelector('b').textContent, label: d.querySelector('span').textContent }))
    const ticks = [...card.querySelectorAll('.dk-ticks span')].map((s) => ({ ...box(s), text: s.textContent.trim(), size: parseFloat(getComputedStyle(s).fontSize) }))
    return { card: box(card), svg: box(card.querySelector('.dk-chart svg')), trio, ticks, bars: card.querySelectorAll('g[data-day]').length, vals: card.querySelectorAll('svg text').length, hint: card.querySelector('.dk-pick-hint')?.textContent.trim() ?? '' }
  })
  check(`${t}: today, 7 days and 30 days sit in one row above the chart, with the server's numbers`, ch.trio.length === 3 && Math.max(...ch.trio.map((x) => x.t)) - Math.min(...ch.trio.map((x) => x.t)) < 2 && ch.trio.every((x) => x.b <= ch.svg.t) && ch.trio.map((x) => x.n).join() === [S.signups.today, S.signups.week, S.signups.month].join(), ch.trio)
  check(`${t}: the three are labelled "היום", "7 ימים", "30 ימים"`, ch.trio.map((x) => x.label).join() === 'היום,7 ימים,30 ימים', ch.trio.map((x) => x.label))
  const sorted = [...ch.ticks].sort((a, b) => a.l - b.l)
  const gaps = sorted.slice(1).map((x, i) => Math.round(x.l - sorted[i].r))
  check(`${t}: the axis has a label every 7 days (5 of 30), ending with "היום"`, ch.bars === 30 && ch.ticks.length === 5 && sorted.at(-1).text === 'היום' && sorted.slice(0, 4).every((x) => /^\d{1,2}\.\d{1,2}$/.test(x.text)), sorted.map((x) => x.text))
  check(`${t}: the labels are 12px or more, do not touch each other and stay inside the card`, ch.ticks.every((x) => x.size >= 12) && gaps.every((g) => g >= 8) && sorted[0].l >= ch.card.l && sorted.at(-1).r <= ch.card.r + 0.5, { gaps, sizes: ch.ticks.map((x) => x.size) })
  check(`${t}: no small numbers are squeezed inside the chart any more, and a line says what a touch does`, ch.vals === 0 && ch.hint.includes('נגיעה בעמודה'), ch.hint)
  // touch two bars: one with sign-ups, and today
  const days = await page.evaluate(() =>
    [...document.querySelectorAll('[data-card="signups"] g[data-day]')].map((g) => {
      const r = g.querySelector('.dk-hit').getBoundingClientRect()
      return { day: g.dataset.day, n: Number(g.dataset.n), x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }),
  )
  const touch = async (d) => {
    if (phone) await page.touchscreen.tap(d.x, d.y)
    else await page.mouse.move(d.x, d.y)
    await wait(250)
    return page.evaluate(() => {
      const b = document.querySelector('.dk-pick-b')
      if (!b) return null
      const r = b.getBoundingClientRect()
      const c = document.querySelector('[data-card="signups"]').getBoundingClientRect()
      const on = document.querySelector('[data-card="signups"] g.is-on')
      return { n: b.querySelector('b').textContent, size: parseFloat(getComputedStyle(b.querySelector('b')).fontSize), text: b.textContent.replace(/\s+/g, ' ').trim(), inside: r.left >= c.left && r.right <= c.right, on: on?.dataset.day, above: r.bottom <= document.querySelector('[data-card="signups"] .dk-chart svg').getBoundingClientRect().top + 1, pick: document.querySelector('.dk-pick').dataset.pick }
    })
  }
  const busy = days.filter((d) => d.n > 0 && d !== days.at(-1)).at(0)
  let p = await touch(busy)
  check(`${t}: touching a bar shows its number large above it`, p && Number(p.n) === busy.n && p.size >= 22 && p.above && p.inside && p.on === busy.day && p.pick === busy.day, p)
  await page.screenshot({ path: `${out}/${file}-2-chart.png` })
  p = await touch(days.at(-1))
  check(`${t}: touching the last bar shows today's number, and the bubble stays inside the card`, p && Number(p.n) === S.signups.today && p.text.includes('היום') && p.inside && p.on === days.at(-1).day, p)
  p = await touch(days[0])
  check(`${t}: touching the first bar keeps the bubble inside the card too`, p && Number(p.n) === days[0].n && p.inside, p)
  const cb = await contrast(page, '.dk-pick-b')
  const ct = await contrast(page, '.dk-signups .dk-ticks span')
  check(`${t}: the bubble and the axis labels are readable (4.5 and up)`, cb >= 4.5 && ct >= 4.5, { bubble: cb, ticks: ct })

  // 4. the folded groups
  const folds = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.dk-folds [data-fold]')].map((f) => {
        const btn = f.querySelector('[data-fold-btn]')
        const body = f.querySelector('[data-fold-body]')
        return { id: f.dataset.fold, title: f.querySelector('.dk-fold-text b').textContent, peek: f.querySelector('[data-fold-peek]').textContent, expanded: btn.getAttribute('aria-expanded'), controls: btn.getAttribute('aria-controls') === body.id, bodyH: Math.round(body.getBoundingClientRect().height), btnH: Math.round(btn.getBoundingClientRect().height), folded: f.dataset.folded }
      }),
    )
  let f = await folds()
  check(`${t}: three folded groups: "זמני החלטה", "מי החליט", "פילוח ערים"`, f.map((x) => x.title).join() === 'זמני החלטה,מי החליט,פילוח ערים', f.map((x) => x.title))
  check(`${t}: they start closed, each with a line that says what is inside`, f.every((x) => x.expanded === 'false' && x.bodyH === 0 && x.folded === 'yes' && x.peek.length > 5 && x.controls), f)
  check(`${t}: the closed lines carry real data: the average, the approvers' names, the leading city`, f[0].peek.includes('בממוצע') && S.approvers.every((a) => f[1].peek.includes(a.name)) && f[2].peek.includes(S.breakdown.cities[0].name), f.map((x) => x.peek))
  check(`${t}: each line is a comfortable touch target (44px and up)`, f.every((x) => x.btnH >= 44), f.map((x) => x.btnH))
  const cp = await contrast(page, '[data-fold-peek]')
  check(`${t}: the closed line is readable (4.5 and up)`, cp >= 4.5, cp)
  const tap = async (id) => {
    await page.evaluate((x) => document.querySelector(`[data-fold-btn="${x}"]`).scrollIntoView({ block: 'center' }), id)
    await wait(150)
    const r = await page.evaluate((x) => {
      const b = document.querySelector(`[data-fold-btn="${x}"]`).getBoundingClientRect()
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
    }, id)
    if (phone) await page.touchscreen.tap(r.x, r.y)
    else await page.mouse.click(r.x, r.y)
    await wait(300)
  }
  for (const id of ['timing', 'approvers', 'cities']) {
    await tap(id)
    f = await folds()
    const me = f.find((x) => x.id === id)
    check(`${t}: a tap opens "${me.title}"`, me.expanded === 'true' && me.bodyH > 40 && me.folded === 'no', me)
  }
  const inside = await page.evaluate(() => ({
    avg: document.querySelector('[data-fold="timing"] [data-avg="all"]')?.textContent,
    pairs: [...document.querySelectorAll('[data-fold="timing"] .dk-pairs dd')].map((d) => d.textContent),
    approvers: [...document.querySelectorAll('[data-fold="approvers"] .dk-approvers li b')].map((b) => b.textContent),
    cities: [...document.querySelectorAll('[data-fold="cities"] .dk-bars li')].map((li) => [li.querySelector('.dk-bars-name').textContent, Number(li.querySelector('b').textContent)]),
  }))
  check(`${t}: open, they show the average time, who decided and the cities of the approved brokers`, !!inside.avg && f[0].peek.startsWith(inside.avg) && inside.pairs.length === 2 && inside.approvers.join() === S.approvers.map((a) => a.name).join() && JSON.stringify(inside.cities) === JSON.stringify(S.breakdown.cities.slice(0, 10).map((c) => [c.name, c.n])), inside)
  check(`${t}: with all three open the overview still does not scroll sideways`, (await sideways(page)) <= 0)
  await page.evaluate(() => document.querySelector('.dk-folds').scrollIntoView({ block: 'start' }))
  await page.evaluate(() => scrollBy(0, -90))
  await wait(250)
  await page.screenshot({ path: `${out}/${file}-3-folds-open.png` })
  for (const id of ['timing', 'approvers', 'cities']) await tap(id)
  f = await folds()
  check(`${t}: a second tap closes each of them`, f.every((x) => x.expanded === 'false' && x.bodyH === 0 && x.folded === 'yes'), f)
  await page.evaluate(() => document.querySelector('.dk-folds').scrollIntoView({ block: 'start' }))
  await page.evaluate(() => scrollBy(0, -90))
  await wait(250)
  await page.screenshot({ path: `${out}/${file}-4-folds-closed.png` })
  // the keyboard opens a fold too
  await page.focus('[data-fold-btn="timing"]')
  await page.keyboard.press('Enter')
  await wait(200)
  check(`${t}: Enter on the line opens it as well`, (await folds())[0].expanded === 'true')
  await page.keyboard.press('Enter')

  // 5. engagement: one quiet card
  await view(page, 'breakdown')
  await page.evaluate(() => document.querySelector('[data-card="engagement"]').scrollIntoView({ block: 'center' }))
  await wait(300)
  const en = await page.evaluate(() => {
    const cards = document.querySelectorAll('[data-card="engagement"]')
    const c = cards[0]
    return { cards: cards.length, tiles: document.querySelectorAll('[data-soon]').length, items: c.querySelectorAll('li').length, title: c.querySelector('h2').textContent.trim(), badge: c.querySelector('.dk-badge')?.textContent, lead: c.querySelector('.dk-soon-lead')?.textContent ?? '', paragraphs: c.querySelectorAll('p').length, text: c.innerText.replace(/\s+/g, ' ').trim(), h: Math.round(c.getBoundingClientRect().height) }
  })
  check(`${t}: "מעורבות בקהילה" is one card, with no tiles inside it`, en.cards === 1 && en.tiles === 0 && en.items === 0 && en.title === 'מעורבות בקהילה', en)
  check(`${t}: it has the title, the mark "יופעל אחרי הפיד המשותף" and one line of explanation`, en.badge === 'יופעל אחרי הפיד המשותף' && en.paragraphs === 1 && en.lead.includes('כשהפיד יהיה משותף, המספרים יופיעו כאן'), en)
  check(`${t}: it shows no numbers at all, and is a short card (${en.h}px)`, !/\d/.test(en.text) && en.h < (phone ? 260 : 180), en.text)
  const cl = await contrast(page, '.dk-soon-lead')
  const cg = await contrast(page, '.dk-badge')
  check(`${t}: its line and its mark are readable (4.5 and up)`, cl >= 4.5 && cg >= 4.5, { lead: cl, badge: cg })
  await page.screenshot({ path: `${out}/${file}-5-engagement.png` })

  check(`${t}: nothing was sent to the server by looking around`, writes.length === 0, writes)
  check(`${t}: no errors on the page`, errors.length === 0, errors)
  await ctx.close()
}
await closeSafely(browser)

const failed = results.filter((l) => l.startsWith('FAIL'))
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`)
process.exit(failed.length ? 1 : 0)
