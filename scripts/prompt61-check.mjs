// פרומפט 61 - רישום פעילות גם ב-CRM, על אותו מאגר של אזור הסוכן ודוח הפעילות.
// מה נבדק כאן, בטלפון (390) ובמחשב (1440), ביום ובלילה:
//  1. ב-CRM יש כפתור "רישום פעילות" בראש העמוד, והוא פותח את אותו חלון של אזור הסוכן עם ארבעת הסוגים.
//  2. רישום של ארבעת הסוגים מה-CRM: מראש העמוד, מכרטיס נכס ומכרטיס לקוח. הרישום נשמר במאגר של אזור הסוכן
//     (nadlanup-zone) ולא במאגר אחר, בלי כפילויות, ומבנה הרשומה לא השתנה.
//  3. מכרטיס נכס ההערה מתמלאת בשם הנכס, ומכרטיס לקוח בסוג הלקוח והעיר, אף פעם לא בשם הלקוח.
//  4. הפעילויות מופיעות מיד בדוח החודשי וב"הפעילות שלי" באזור הסוכן, וגם אחרי רענון.
//  5. פעילות שנרשמה באזור הסוכן מופיעה מיד ב-CRM ב"הפעילות האחרונה", והקישור "לדוח הפעילות המלא" עובר לדוח.
//  6. מתווך קהילה: האזור נעול עם מנעול, חלון קצר מוביל לעמוד המשרד, ואין מסך שבור.
//  7. התצוגה נקייה: בלי גלילה הצידה, כפתורים בגודל נוח, ניגודיות טובה.
// הבדיקה רצה על המחשב בלבד, עם נתוני הדמו, ולא שולחת שום דבר לשרת.
// הרצה: node scripts/prompt61-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-61'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const wait = (ms) => settle(() => browser, ms)
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) + ']'}`
  results.push(line)
  if (!ok) console.error(line)
}
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'
const ZONE_KEY = 'nadlanup-zone'
const KINDS = ['meeting', 'showing', 'recruit', 'deal']
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const DESK = { width: 1440, height: 900 }

/** the contrast of an element's words against the ground under it (solid grounds) */
const contrast = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return 0
    const rgb = (c) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    let bg = [255, 255, 255]
    const chain = []
    for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor)
    for (const c of chain) {
      const v = rgb(c)
      if (v.length === 4 && v[3] === 0) continue
      const a = v[3] ?? 1
      bg = [0, 1, 2].map((i) => v[i] * a + bg[i] * (1 - a))
    }
    const fg = rgb(getComputedStyle(el).color)
    const [x, y] = [lum(fg), lum(bg)].sort((p, q) => q - p)
    return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100
  }, sel)

for (const [t, vp, mode] of [
  ['phone day', PHONE, 'day'],
  ['phone night', PHONE, 'night'],
  ['desktop day', DESK, 'day'],
  ['desktop night', DESK, 'night'],
]) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  const sent = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
  page.on('request', (r) => r.method() !== 'GET' && !/^(data|blob):/.test(r.url()) && sent.push(`${r.method()} ${r.url()}`))
  await page.setViewport(vp)
  await page.goto(green + '/', { waitUntil: 'load' })
  const setUp = (member) =>
    page.evaluate(
      (m, p, who) => {
        localStorage.clear()
        localStorage.setItem('nadlanup-demo-v1', '1')
        localStorage.setItem('nadlanup-preview-v1', p)
        localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 }))
        localStorage.setItem('nadlanup-member-v1', who)
        localStorage.setItem('nadlanup-map-flat', '1')
      },
      mode,
      PREVIEW,
      member,
    )
  await setUp('office')
  const go = async (p, ms = 900) => {
    await page.goto(green + p, { waitUntil: 'networkidle0' })
    await wait(ms)
  }
  const tap = async (sel, ms = 450) => {
    await page.waitForSelector(sel, { timeout: 12000 })
    await page.$eval(sel, (b) => b.click())
    await wait(ms)
  }
  const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
  const zone = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), ZONE_KEY)
  const entries = async () => (await zone())?.data?.modules?.activity?.entries ?? []
  const shot = (n) => page.screenshot({ path: `${out}/${t.replace(' ', '-')}-${n}.png` })
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  /** the open window: its four kinds and the note it shows */
  const sheet = () =>
    page.evaluate(() => {
      const s = document.querySelector('[data-log="sheet"]')
      return s && { kinds: [...s.querySelectorAll('[data-log-type]')].map((b) => b.dataset.logType), about: s.querySelector('[data-log-about] strong')?.innerText ?? '', title: s.closest('[role="dialog"]')?.querySelector('h2,h3')?.innerText.trim() }
    })
  const otherKeys = () => page.evaluate((k) => Object.keys(localStorage).filter((x) => x !== k && /activ|פעיל/i.test(x)), ZONE_KEY)

  // ================================================================= 1. the button at the top of the CRM
  await go('/app/crm?v=properties')
  const before = (await entries()).length
  const head = await page.evaluate(() => {
    const s = document.querySelector('[data-crm-activity="open"]')
    const b = s?.querySelector('[data-act="crm-log"][data-log-from="head"]')
    const r = b?.getBoundingClientRect()
    const list = document.querySelector('.kan-flat')?.getBoundingClientRect()
    return { strip: !!s, word: b?.innerText.trim(), h: r?.height, inSight: r && r.top >= 0 && r.bottom <= innerHeight * 2, above: list && s && s.getBoundingClientRect().bottom <= list.top, link: s?.querySelector('[data-act="to-report"]')?.innerText.trim(), hrefOk: /\/app\/zone\/report$/.test(s?.querySelector('[data-act="to-report"]')?.getAttribute('href') ?? '') }
  })
  check(`${t}: the CRM has "רישום פעילות" at the top, above the cards`, head.strip && head.word === 'רישום פעילות' && head.h >= 44 && head.above, head)
  check(`${t}: and a clear way "לדוח הפעילות המלא" to the report`, head.link === 'לדוח הפעילות המלא' && head.hrefOk, head)
  check(`${t}: the word "סוכן" is not in the CRM's strip`, !(await page.$eval('[data-crm-activity]', (s) => s.innerText)).includes('סוכן'))
  await tap('[data-act="crm-log"][data-log-from="head"]', 700)
  let s = await sheet()
  check(`${t}: it opens the zone's own window, with the four kinds`, s && s.title === 'רישום פעילות' && KINDS.every((k) => s.kinds.includes(k)) && s.kinds.length === 4, s)
  await shot('1-window')

  // ================================================================= 2. four kinds from the CRM: head, property, client
  // from the head: a meeting
  await tap('[data-log="sheet"] [data-log-type="meeting"]', 700)
  check(`${t}: a short "נרשם" with "ביטול" shows after a record`, await has('[data-toast="logged"] [data-act="log-undo"]'))
  // from a property's card: a showing, with the property's title as its note
  const propTitle = await page.$eval('[data-card="c1"] h3', (h) => h.innerText.trim())
  await page.$eval('[data-card="c1"] [data-act="crm-log"]', (b) => b.scrollIntoView({ block: 'center' }))
  await tap('[data-card="c1"] [data-act="crm-log"][data-log-from="property"]', 700)
  s = await sheet()
  check(`${t}: from a property's card the window opens with the property's title as the note`, s && s.about === propTitle.slice(0, 80) && s.kinds.length === 4, [s, propTitle])
  await tap('[data-log="sheet"] [data-log-type="showing"]', 700)
  // from the property's card again, with "הוספת פרטים": a recruit yesterday
  await tap('[data-card="c1"] [data-act="crm-log"]', 700)
  await tap('[data-act="log-details"]', 400)
  await tap('[data-log="sheet"] [data-log-type="recruit"]', 200)
  await tap('[data-log-day="yesterday"]', 200)
  const noteKept = await page.$eval('[data-log-note]', (i) => i.value)
  await tap('[data-act="log-save"]', 700)
  check(`${t}: "הוספת פרטים" keeps the note it was opened with`, noteKept === propTitle.slice(0, 80), noteKept)
  // from a client's card: a closed deal, with the kind of client and the city, never the name
  await go('/app/crm?v=clients')
  const row = await page.$('.ct-table tr[data-id]')
  const clientId = await row.evaluate((r) => r.dataset.id)
  await row.evaluate((r) => (r.scrollIntoView({ block: 'center' }), r.click()))
  await wait(900)
  const name = await page.evaluate(() => document.querySelector('[role="dialog"] h2,[role="dialog"] h3')?.innerText.trim())
  await tap('.ct-det [data-act="crm-log"][data-log-from="client"]', 700)
  s = await sheet()
  check(`${t}: from a client's card the window opens with the kind of client and the city, not the name`, s && s.about.length > 0 && !s.about.includes(name) && s.kinds.length === 4, [s, name, clientId])
  if (vp === PHONE && mode === 'day') await shot('2-client-window')
  await tap('[data-log="sheet"] [data-log-type="deal"]', 800)

  const now = await entries()
  const mine = now.slice(before)
  check(`${t}: the four kinds were written once each, in the zone's own store`, mine.length === 4 && KINDS.every((k) => mine.filter((e) => e.type === k).length === 1), mine.map((e) => e.type))
  check(`${t}: a record from the CRM has the zone's own shape, nothing added`, mine.every((e) => Object.keys(e).sort().join() === 'agentId,createdAt,date,demo,id,note,type'), mine[0])
  check(`${t}: no other store of records was made`, (await otherKeys()).length === 0, await otherKeys())
  check(`${t}: no client's name in any note`, mine.every((e) => !e.note.includes(name)), mine.map((e) => e.note))

  // ================================================================= 3. the CRM shows them at once
  await go('/app/crm?v=properties')
  const shown = await page.evaluate(() => [...document.querySelectorAll('[data-crm-entry]')].map((r) => r.dataset.entryType))
  check(`${t}: "הפעילות האחרונה" in the CRM shows the newest records at once`, shown.length >= 2 && shown[0] === 'deal', shown)
  if (vp === PHONE && mode === 'day') {
    await page.$eval('[data-crm-activity]', (x) => x.scrollIntoView({ block: 'start' }))
    await wait(300)
    await shot('3-crm-strip')
  }

  // ================================================================= 4. the report and "הפעילות שלי", also after a reload
  const count = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.rp-kind[data-kind]')].map((k) => [k.dataset.kind, Number(k.dataset.count)])))
  const ids = new Set(mine.map((e) => e.id))
  const thisMonth = (d) => d.slice(0, 7) === new Date().toISOString().slice(0, 7)
  await page.click('[data-act="to-report"]')
  await wait(1200)
  check(`${t}: "לדוח הפעילות המלא" goes straight to the report`, (await page.evaluate(() => location.pathname)).endsWith('/app/zone/report') && (await has('[data-report-screen]')))
  let c = await count()
  const minOk = (c) => KINDS.every((k) => c[k] >= mine.filter((e) => e.type === k && thisMonth(e.date)).length)
  check(`${t}: the report counts the records from the CRM at once`, minOk(c) && Number(await page.$eval('[data-report-screen]', (r) => r.dataset.total)) >= mine.filter((e) => thisMonth(e.date)).length, c)
  await page.reload({ waitUntil: 'networkidle0' })
  await wait(900)
  check(`${t}: and after a reload too`, minOk(await count()), await count())
  if (vp === PHONE && mode === 'day') await shot('4-report')
  await go('/app/zone/activity')
  const listed = await page.evaluate(() => [...document.querySelectorAll('[data-entry]')].map((e) => e.dataset.entry))
  check(`${t}: "הפעילות שלי" in the zone lists every record from the CRM`, [...ids].every((id) => listed.includes(id)), listed.length)

  // ================================================================= 5. from the zone to the CRM
  await go('/app/zone/report')
  // the zone's button (the floating one on a phone, the one in place on a computer)
  await page.evaluate(() => [...document.querySelectorAll('[data-act="log-open"]')].find((b) => getComputedStyle(b).display !== 'none' && b.getClientRects().length)?.click())
  await wait(600)
  await tap('[data-log="sheet"] [data-log-type="showing"]', 700)
  const zoneOne = (await entries()).at(-1)
  await go('/app/crm?v=properties')
  const top = await page.evaluate(() => document.querySelector('[data-crm-entry]')?.dataset.crmEntry)
  check(`${t}: a record written in the zone is in the CRM at once`, zoneOne && top === zoneOne.id, [top, zoneOne?.id])
  const all = await entries()
  check(`${t}: and no record is there twice`, new Set(all.map((e) => e.id)).size === all.length)

  // ================================================================= 6. a clean screen
  check(`${t}: the page does not scroll sideways`, (await sideways()) <= 0, await sideways())
  const cHead = await contrast(page, '[data-act="crm-log"][data-log-from="head"]')
  const cTitle = await contrast(page, '#crm-act-title')
  check(`${t}: the button and the strip's title are easy to read`, cHead >= 4.5 && cTitle >= 4.5, [cHead, cTitle])
  const cards = await page.evaluate(() => [...document.querySelectorAll('.kan-flat .kan-card')].map((c) => Math.round(c.getBoundingClientRect().height)))
  check(`${t}: the property cards are still one size, with the new button`, cards.length >= 8 && Math.max(...cards) - Math.min(...cards) <= 1, cards)
  const tools = await page.evaluate(() => {
    const t = document.querySelector('[data-card="c1"] .cr-tools')
    const [e, l, b] = ['[data-act="edit-property"]', '[data-act="crm-log"]', '[data-act="delete-property"]'].map((s) => t.querySelector(s).getBoundingClientRect())
    return { fits: [e, l, b].every((r) => r.top >= t.getBoundingClientRect().top - 1 && r.bottom <= t.getBoundingClientRect().bottom + 1), h: Math.min(e.height, l.height, b.height), apart: Math.abs(l.left - b.right) >= 8 || Math.abs(b.left - l.right) >= 8 }
  })
  check(`${t}: on a card "עריכה", "רישום פעילות" and the bin sit on one line, each easy to press`, tools.fits && tools.h >= 44 && tools.apart, tools)

  // ================================================================= 7. a community member: closed, with a lock
  await setUp('community')
  await go('/app/crm?v=properties')
  const lock = await page.evaluate(() => {
    const s = document.querySelector('[data-crm-activity]')
    return { state: s?.dataset.crmActivity, lockIcon: !!s?.querySelector('svg'), cardBtn: document.querySelectorAll('[data-act="crm-log"]').length, text: s?.innerText ?? '' }
  })
  check(`${t}: a community member sees the strip closed, with a lock, and no button on the cards`, lock.state === 'locked' && lock.lockIcon && lock.cardBtn === 0 && !lock.text.includes('סוכן'), lock)
  await tap('[data-act="crm-log-locked"]', 600)
  const teaser = await page.evaluate(() => ({ text: document.querySelector('[data-crm-teaser]')?.innerText ?? '', href: document.querySelector('[data-crm-teaser] [data-act="to-office"]')?.getAttribute('href') }))
  check(`${t}: the lock opens a short window to the office's page, "0% עמלה למשרד, 100% עמלה למתווך"`, teaser.text.includes('0% עמלה למשרד, 100% עמלה למתווך') && /\/app\/office$/.test(teaser.href ?? '') && !teaser.text.includes('סוכן'), teaser)
  if (vp === PHONE && mode === 'day') await shot('5-community-teaser')
  await page.keyboard.press('Escape')
  await wait(400)
  await go('/app/crm?v=clients')
  await page.$eval('.ct-table tr[data-id]', (r) => r.click())
  await wait(800)
  check(`${t}: a community member's client card has no button, and nothing is broken`, !(await has('.ct-det [data-act="crm-log"]')) && (await has('.ct-det')))
  check(`${t}: the community member's page does not scroll sideways`, (await sideways()) <= 0)

  check(`${t}: nothing was sent to the server, and no errors on the pages`, sent.length === 0 && errors.length === 0, [...sent, ...errors].slice(0, 3))
  await ctx.close()
}
await closeSafely(browser)

// ================================================================= the code
const read = (f) => readFileSync(f, 'utf8')
const BASE = '5f0e365'
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const own = git('log --diff-filter=A --format=%h -- scripts/prompt61-check.mjs').split('\n').filter(Boolean).pop() ?? ''
const changed = [...git(`diff --name-only ${BASE} ${own} --`).split('\n'), ...(own ? [] : git('ls-files --others --exclude-standard').split('\n'))].filter(Boolean)
check('code: the server, D1, yad2.ts, its check and the construction page were not touched', !changed.some((f) => /^server\/|yad2|construction/.test(f)), changed)
check('code: no file was deleted', git(`diff --name-only --diff-filter=D ${BASE} ${own} --`) === '')
const log = read('src/crm/ActivityLog.tsx')
check('code: the CRM writes through the zone\'s window and store, and keeps nothing of its own', /from '\.\.\/zone\/activity\/Activity'/.test(log) && /useActivity/.test(log) && !/localStorage/.test(log) && /zoneActions\.addActivity/.test(read('src/zone/activity/Activity.tsx')))
check('code: the zone\'s data shape was not changed', !git(`diff ${BASE} -- src/zone/data/schema.ts src/zone/data/store.ts src/zone/activity/activityMath.ts`))
const mine = ['src/crm/ActivityLog.tsx', 'src/styles/crm-activity.css', 'src/zone/activity/Activity.tsx', 'scripts/prompt61-check.mjs']
check('code: no long dashes in the changed files', !mine.some((f) => [8211, 8212].some((n) => read(f).includes(String.fromCharCode(n)))))

console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
