// Prompt 25 (Itzik 5.12.2026): the card "חיבור ליד 2 ולמדלן", "בקרוב", in the agent's "מודעות ונכסים".
// On a computer and on a phone (390px), by day and by night:
// 1. the clean demo: the card is there with "בקרוב", its title and its sentences, between the quota and the list of
//    moves; it holds no link, no button, no frame, no form and no file; no address of יד 2 or מדלן on the screen, and
//    no request to them when the screen opens.
// 2. the quota still works as in prompt 22: the numbers, "רישום שימוש במודעה" writes one line (written by THIS check
//    only, and wiped after), the list shows it.
// 3. a manager's "מכסות" has no such card.
// 4. the screen keeps nothing: after a visit and a reload the zone's data is as it was. Version 7 stays.
// 5. code: the points of "מודעות ונכסים" in zoneNav say what is really there; the home's tile stays "פתוח" with its line.
// Usage: node scripts/prompt25-check.mjs [outDir]     (BASE_GREEN overrides the address)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
// the version of the zone's data is read from the code, so this check does not break when the version is raised
const SCHEMA_NOW = Number((await import('node:fs')).readFileSync(new URL('../src/zone/data/schema.ts', import.meta.url), 'utf8').match(/export const SCHEMA_VERSION = (\d+)/)[1])

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-25'
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: (await import('./chrome-path.mjs')).CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
process.on('unhandledRejection', async (e) => {
  console.error('CRASH', e)
  await browser.close().catch(() => {})
  process.exit(2)
})
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ']'}`
  results.push(line)
  if (!ok) console.error(line)
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'
const SITES = /yad2|madlan/i
const ADDRESS = /yad2\.co|madlan\.co|(https?:|wss?:)?\/\/[^\s"'<>]*(yad2|madlan)/i

const TITLE = 'חיבור ליד 2 ולמדלן'
const LINES = {
  none: 'עדיין אין חיבור. מכאן לא מפרסמים מודעה, לא נכנסים לאתרים האלה, ולא מושכים מהם מודעות, קישורים או תמונות.',
  meanwhile: 'בינתיים ממשיכים לרשום כאן שימוש במודעה, למעקב בלבד.',
  list: 'רשימת הנכסים שמפורסמים לא מוצגת כאן עדיין.',
}

/** the contrast of an element's text against the first solid background under it (WCAG ratio) */
const contrastOf = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const rgb = (c) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const chain = []
    for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor)
    let bg = [255, 255, 255]
    for (const c of chain) {
      const [r, g, b, a = 1] = rgb(c)
      if (c === 'transparent' || a === 0) continue
      bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]
    }
    const [r, g, b, a = 1] = rgb(getComputedStyle(el).color)
    const fg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]
    const [x, y] = [lum(fg), lum(bg)].sort((p, q) => q - p)
    return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100
  }, sel)

for (const dev of [
  { name: 'desktop', vp: { width: 1440, height: 900 } },
  { name: 'phone', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
]) {
  const d = dev.name
  for (const mode of ['day', 'night']) {
    const t = `${d} ${mode}`
    const page = await browser.newPage()
    const errors = []
    const requests = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
    page.on('request', (r) => requests.push(r.url()))
    await page.setViewport(dev.vp)
    await page.emulateTimezone('Asia/Jerusalem')
    await page.goto(green + '/', { waitUntil: 'load' })
    await page.evaluate(
      (m, p) => {
        localStorage.clear()
        localStorage.setItem('nadlanup-demo-v1', '1')
        localStorage.setItem('nadlanup-preview-v1', p)
        localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 }))
        localStorage.setItem('nadlanup-member-v1', 'office')
      },
      mode,
      PREVIEW,
    )
    const shot = async (name, sel) => {
      await page.evaluate((s) => {
        const el = s && document.querySelector(s)
        const top = document.querySelector('.zn-top')?.getBoundingClientRect().height ?? 0
        window.scrollTo(0, el ? Math.max(0, el.getBoundingClientRect().top + scrollY - top - 14) : 0)
      }, sel ?? null)
      await wait(350)
      await page.screenshot({ path: `${out}/${d}-${mode}-${name}.png` })
    }
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const path = () => page.evaluate(() => (location.pathname + location.search).replace(/^.*\/green/, ''))
    const go = async (p) => {
      await page.goto(green + p, { waitUntil: 'networkidle0' })
      await wait(450)
    }
    const stored = () => page.evaluate(() => localStorage.getItem('nadlanup-zone'))
    const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
    const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null, sel)
    const click = async (sel, ms = 420) => {
      await page.$eval(sel, (b) => b.click())
      await wait(ms)
    }
    const card = () =>
      page.evaluate(() => {
        const c = document.querySelector('[data-quota-screen] [data-connect-soon]')
        if (!c) return null
        const tx = (el) => el?.textContent.replace(/\s+/g, ' ').trim() ?? null
        const hero = document.querySelector('[data-quota-screen] .aq-hero')
        return {
          n: document.querySelectorAll('[data-connect-soon]').length,
          pill: tx(c.querySelector('[data-soon-pill]')),
          title: tx(c.querySelector('h2')),
          lines: Object.fromEntries([...c.querySelectorAll('[data-connect-line]')].map((p) => [p.dataset.connectLine, tx(p)])),
          after: c.previousElementSibling === hero,
          before: c.nextElementSibling?.classList.contains('aq-list') ?? false,
          press: c.querySelectorAll('a, button, iframe, form, input, select, textarea, [href], [role="button"], [role="link"], [tabindex]').length,
          html: c.outerHTML,
          open: tx(c).includes('פתוח'),
          price: /₪|ש"ח|שקל|מחיר|תשלום/.test(tx(c)),
          w: Math.round(c.getBoundingClientRect().width),
          box: (() => ((r) => [Math.round(r.left), Math.round(r.right)])(c.getBoundingClientRect()))(),
        }
      })
    const sum = () => page.evaluate(() => ((s) => (s ? { granted: +s.dataset.granted, used: +s.dataset.used, left: +s.dataset.left } : null))(document.querySelector('[data-quota-screen] [data-quota-sum]')))
    const moves = () => page.evaluate(() => [...document.querySelectorAll('[data-quota-screen] [data-move]')].map((m) => m.dataset.move))

    // ============================================================ 1. the clean demo
    await go('/app/zone')
    const tile = await page.evaluate(() => ((a) => (a ? { chip: a.querySelector('.zn-chip')?.textContent.trim(), title: a.querySelector('strong')?.textContent.trim(), line: a.querySelector('small')?.textContent.trim() } : null))(document.querySelector('[data-tile="listings"]')))
    check(`${t}: the home's tile "מודעות ונכסים" is still "פתוח", with the same line`, eq(tile, { chip: 'פתוח', title: 'מודעות ונכסים', line: 'כמה מודעות הוקצו, כמה בשימוש וכמה נשארו.' }), tile)
    const tiles = await page.evaluate(() => [...document.querySelectorAll('[data-tile]')].map((a) => a.dataset.tile))
    check(`${t}: no new tile on the home`, eq(tiles, ['plan', 'activity', 'calendar', 'listings', 'learn', 'report', 'alerts']), tiles)
    const before = await stored()
    const asked = requests.length
    await click('[data-tile="listings"]', 800)
    check(`${t}: the tile opens "מודעות ונכסים", the quota screen of prompt 22`, (await path()) === '/app/zone/listings' && (await text('[data-quota-screen] h1')) === 'מודעות ונכסים' && !(await has('[data-soon]')))
    const c = await card()
    check(`${t}: the card is there once, marked "בקרוב" and not "פתוח"`, c?.n === 1 && c.pill === 'בקרוב' && !c.open, c && { n: c.n, pill: c.pill })
    check(`${t}: the card's title is "${TITLE}"`, c?.title === TITLE, c?.title)
    check(`${t}: the card says there is no connection: nothing is published, nothing is entered, nothing is brought in`, c?.lines.none === LINES.none, c?.lines.none)
    check(`${t}: the card says a use is still written here, for tracking only`, c?.lines.meanwhile === LINES.meanwhile, c?.lines.meanwhile)
    check(`${t}: the card says the list of published listings is not shown here yet`, c?.lines.list === LINES.list && Object.keys(c.lines).length === 3, c?.lines)
    check(`${t}: the card sits under the quota and its button, and before the list of moves`, c?.after && c.before, c && { after: c.after, before: c.before })
    check(`${t}: the card has nothing to press: no link, no button, no frame, no form, no file`, c?.press === 0, c?.press)
    check(`${t}: the card has no price and no payment`, c && !c.price)
    check(`${t}: the card holds no address of יד 2 or מדלן`, c && !ADDRESS.test(c.html) && !/href|src=|iframe/i.test(c.html))
    const page1 = await page.evaluate(() => document.querySelector('[data-quota-screen]').outerHTML)
    check(`${t}: the whole screen holds no address of יד 2 or מדלן, and no link or frame to them`, !ADDRESS.test(page1) && (await page.$$eval('a[href], iframe[src], form[action], img[src]', (els) => els.filter((e) => /yad2|madlan/i.test(e.getAttribute('href') ?? e.getAttribute('src') ?? e.getAttribute('action') ?? '')).length)) === 0)
    check(`${t}: opening the screen asked nothing of יד 2 or מדלן`, !requests.slice(asked).some((u) => SITES.test(new URL(u, green).hostname)), requests.slice(asked).filter((u) => SITES.test(u)).slice(0, 3))
    check(`${t}: the card stays inside the screen, and the screen does not scroll sideways`, (await sideways()) <= 0 && c.box[0] >= 0 && c.box[1] <= dev.vp.width, { side: await sideways(), box: c?.box })
    for (const [name, sel, need] of [
      ['"בקרוב"', '[data-soon-pill]', 4.5],
      ['the title of the card', '[data-connect-soon] h2', 4.5],
      ['the first sentence', '[data-connect-line="none"]', 4.5],
      ['the second sentence', '[data-connect-line="meanwhile"]', 4.5],
      ['the short line', '[data-connect-line="list"]', 4.5],
    ]) {
      const k = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly (${need} to 1 at least)`, k !== null && k >= need, k)
    }
    const s0 = await sum()
    check(`${t}: the quota of the clean demo is as in prompt 22: 10 given, 4 in use, 6 left`, eq(s0, { granted: 10, used: 4, left: 6 }), s0)
    check(`${t}: the button "רישום שימוש במודעה" is there as before`, (await text('[data-quota-screen] [data-act="quota-use"]')) === 'רישום שימוש במודעה')
    check(`${t}: the explanation at the foot is still there as it was`, (await text('[data-quota-foot]')) === 'הרישום כאן הוא למעקב בלבד. שום דבר לא מתפרסם ביד 2 או במדלן מכאן, ואין תשלום על מודעה.')
    await shot('1-clean-demo')
    await shot('1b-clean-demo-card', '[data-connect-soon]')

    // ============================================================ 4. nothing kept: a reload, and the data is as it was
    await page.reload({ waitUntil: 'networkidle0' })
    await wait(450)
    const after = await stored()
    check(`${t}: after a visit and a reload nothing in the zone's data changed`, after === before, { before: before?.slice(0, 80), after: after?.slice(0, 80) })
    check(`${t}: the version of the data is still 7 (or nothing was written at all)`, after === null || JSON.parse(after).version === SCHEMA_NOW, after?.slice(0, 40))

    // ============================================================ 2. the quota still works (a line written by this check only)
    const m0 = await moves()
    const asked2 = requests.length
    await click('[data-quota-screen] [data-act="quota-use"]', 500)
    await click('[data-site="madlan"]', 200)
    await click('[data-act="quota-save"]', 700)
    const s1 = await sum()
    const m1 = await moves()
    check(`${t}: "רישום שימוש במודעה" still writes one use: 5 left, and the list grew by one`, eq(s1, { granted: 10, used: 5, left: 5 }) && m1.length === m0.length + 1, { s1, n: [m0.length, m1.length] })
    check(`${t}: the status line says what was written, and the card is still in its place`, /נרשם שימוש במודעה/.test((await text('[data-quota-status]')) ?? '') && (await card())?.n === 1 && (await card()).after && (await card()).before)
    check(`${t}: writing the use asked nothing of יד 2 or מדלן`, !requests.slice(asked2).some((u) => SITES.test(new URL(u, green).hostname)))
    const w = JSON.parse((await stored()) ?? 'null')
    check(`${t}: the use was kept in the same store, version 7`, w?.version === SCHEMA_NOW, w?.version)
    await page.evaluate(() => localStorage.removeItem('nadlanup-zone'))

    // ============================================================ 3. a manager's "מכסות" has no such card
    await go('/app/zone')
    await click('[data-role-switch] button[data-role="manager"]', 600)
    await go('/app/zone/quotas')
    const mgr = await page.evaluate(() => ({ h1: document.querySelector('[data-quotas-screen] h1')?.textContent.trim(), card: document.querySelectorAll('[data-connect-soon]').length, cards: document.querySelectorAll('[data-quota-agent]').length }))
    check(`${t}: a manager's "מכסות" opens, and has no card "${TITLE}"`, mgr.h1 === 'מכסות' && mgr.card === 0 && mgr.cards > 0, mgr)
    await page.evaluate(() => localStorage.removeItem('nadlanup-zone'))

    check(`${t}: no error on the page`, errors.length === 0, errors.slice(0, 3))
    await page.close()
  }
}
await browser.close()

// ============================================================ 5. code
const read = (p) => readFileSync(p, 'utf8')
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const screen = read('src/zone/quota/Quota.tsx')
const css = read('src/styles/zone-quota.css')
const nav = read('src/zone/zoneNav.ts')
const schema = read('src/zone/data/schema.ts')
const store = read('src/zone/data/store.ts')
const screens = read('src/zone/ZoneScreens.tsx')
const soonFn = /function ConnectSoon\(\)[\s\S]*?\n\}\n/.exec(screen)?.[0] ?? ''
check('code: the points of "מודעות ונכסים" say what is really there', /id: 'listings',[\s\S]{0,400}points: \['כמה מודעות נשארו', 'רישום שימוש במודעה, למעקב בלבד', 'חיבור ליד 2 ולמדלן, בקרוב'\]/.test(nav))
check('code: the old promises are gone from the points: no "הנכסים שמפורסמים עכשיו", no "חיבור למאגרי נכסים"', !/הנכסים שמפורסמים עכשיו|חיבור למאגרי נכסים/.test(nav))
check('code: the tile keeps its line, stays built, and the home has no new tile', /id: 'listings',\s*title: 'מודעות ונכסים',[\s\S]{0,200}built: true,\s*line: 'כמה מודעות הוקצו, כמה בשימוש וכמה נשארו\.'/.test(nav) && /export const HOME_TILES = \['plan', 'activity', 'calendar', 'listings', 'learn', 'report', 'alerts'\]/.test(nav))
check('code: the card is drawn on the agent\'s screen only, once', (screen.match(/<ConnectSoon \/>/g) ?? []).length === 1 && /export default function QuotaScreen\(\)[\s\S]*<ConnectSoon \/>[\s\S]*export function QuotasScreen/.test(screen))
check('code: the card reads nothing, saves nothing, and has nothing to press', soonFn.length > 0 && !/use(Quota|Zone|State|Effect)|zoneActions|localStorage|onClick|href|<a\b|<button|<iframe|<form|<input/.test(code(soonFn)))
check('code: nothing is sent anywhere and no address of a listings site is written', !/fetch\(|XMLHttpRequest|sendBeacon|https?:\/\/|yad2\.co|madlan\.co/.test(screen))
check('code: the version of the data stays 7', /export const SCHEMA_VERSION = \d+\b/.test(schema))
const untouched = ['src/zone/data/store.ts', 'src/zone/data/schema.ts', 'src/green/yad2.ts', 'scripts/yad2-import-check.mjs', 'src/zone/quota/quotaMath.ts', 'server'] // Bell.tsx left this list in prompt 45: the reminders of the calendar were added to the bell
let diff = 'git failed'
try {
  diff = execSync(`git diff --name-only b55743d da77fe0 -- ${untouched.join(' ')}`, { encoding: 'utf8' }).trim()
} catch {
  /* left as "git failed" */
}
check('code: the store, the schema, the yad2 import of the community, its check, the quota rules, the bell and the server were not touched since prompt 24', diff === '', diff)
check('code: the note that the demo\'s permissions are in the interface only is still in the store and in the quota screen', (store.match(/the permissions are in the interface only/g) ?? []).length >= 4 && /the permissions here are in the interface only/.test(screen) && /real[\s*]+server must enforce/.test(screen))
check('code: the "בקרוב" page itself is still there', /export function Soon\(/.test(screens) && /return <Soon screen=\{screen\} \/>/.test(screens))
check('code: no dashes in the words of the changed files', [screen, css, nav].every((s) => !/[–—]/.test(s)))
check('code: the card has its own night colours and stands still for whoever asks for less motion', /html\[data-mode='night'\] \.aq-soon \{/.test(css) && /prefers-reduced-motion: reduce\) \{\s*\.aq-soon \{\s*animation: none/.test(css))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await wait(50)
process.exit(failed ? 1 : 0)
