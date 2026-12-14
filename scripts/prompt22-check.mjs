// Prompt 22 (Itzik 3.12.2026): the quota of ads in the agent zone, and the bell of the zone's header.
// On a computer and on a phone (390px), by day and by night:
// 1. "מודעות ונכסים" for the agent: given, used and left (the big number), "רישום שימוש במודעה" (יד 2 or מדלן as a
//    label, today by default, a short note that refuses a phone number), nothing written at 0, and the lines of the quota.
// 2. "מכסות" for a manager: a card for each agent, giving (a whole number above 0), writing a use, handing back
//    (never more than what is left), and the agent's lines with the note of a use.
// 3. "איך חישבנו" on both screens: left = given - used - handed back, with that agent's numbers.
// 4. the alerts: "נשארו מעט" when what is left goes down to 2 or under (once, until it rose above 2 again),
//    "המכסה נגמרה" at 0, and "נוספו מודעות" when a manager gives.
// 5. the bell, for the agent: a dot while something was not read, a tap on an alert of the quota opens "מודעות
//    ונכסים", and the message from a manager (prompt 20) still works with its card and "קראתי".
// 6. kept through src/zone/data/store.ts only, version 6, with a step from version 5 that keeps what was there.
// Usage: node scripts/prompt22-check.mjs [outDir]     (BASE_GREEN overrides the address)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
// the version of the zone's data is read from the code, so this check does not break when the version is raised
const SCHEMA_NOW = Number((await import('node:fs')).readFileSync(new URL('../src/zone/data/schema.ts', import.meta.url), 'utf8').match(/export const SCHEMA_VERSION = (\d+)/)[1])

const Q = await import('../src/zone/quota/quotaMath.ts')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-22'
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--hide-scrollbars'] })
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
const ME = 'b1'
const AGENTS = [
  { id: 'demo-a1', name: 'נועם שגיא', city: 'נתניה', role: 'agent', demo: true },
  { id: 'demo-a2', name: 'טל אברהמי', city: 'חיפה', role: 'agent', demo: true },
  { id: 'demo-a3', name: 'עדי מזרחי', city: 'ראשון לציון', role: 'agent', demo: true },
  { id: 'demo-a4', name: 'שחר לוין', city: 'באר שבע', role: 'agent', demo: true },
]
const PHONE = '052-1234567'
const pad = (n) => String(n).padStart(2, '0')
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const TODAY = keyOf(new Date())

// ============================================================ the sums, with no browser
{
  const T = '2026-12-03'
  let n = 0
  const stamp = () => ({ id: `t${(n += 1)}`, createdAt: n, demo: true })
  /** writes the lines one after the other; a line that is refused leaves the data as it was */
  const run = (data, lines) => {
    const got = []
    for (const l of lines) {
      const done = Q.applyMove(data, { agentId: 'a', date: T, by: 'manager', ...l }, T, stamp())
      got.push(done ? done.alerts.map((a) => a.kind) : null)
      if (done) data = done.data
    }
    return { data, got }
  }
  const use = { kind: 'use', site: 'yad2', by: 'agent' }
  const give = (amount) => ({ kind: 'grant', amount })
  const back = (amount) => ({ kind: 'return', amount })

  const a = run(Q.emptyQuota(), [give(10), use, use, use, back(2)])
  check('sum: left = given - used - handed back (10 - 3 - 2 = 5)', eq(Q.balanceOf(a.data.moves, 'a'), { granted: 10, used: 3, returned: 2, left: 5 }) && Q.balanceOf(a.data.moves, 'someone-else').left === 0, Q.balanceOf(a.data.moves, 'a'))

  const z = run(Q.emptyQuota(), [give(1), use, use])
  check('sum: a use at 0 is refused, and what is left never goes under 0', z.got[2] === null && Q.balanceOf(z.data.moves, 'a').left === 0 && z.data.moves.length === 2 && /המכסה נגמרה/.test(Q.moveError(z.data.moves, { agentId: 'a', date: T, ...use }, T)), z.got)
  const r = run(Q.emptyQuota(), [give(4), use, back(4), back(3), back(1)])
  check('sum: no more than what is left can be handed back (3 left: 4 refused, 3 taken, then nothing is left to hand back)', eq(r.got.map((g) => g !== null), [true, true, false, true, false]) && Q.balanceOf(r.data.moves, 'a').left === 0 && /עד 3 מודעות/.test(Q.moveError(run(Q.emptyQuota(), [give(4), use]).data.moves, { agentId: 'a', kind: 'return', amount: '4', date: T, by: 'manager' }, T)), r.got)
  check('sum: giving takes a whole number above 0 and nothing else', ['0', '-3', '2.5', 'abc', '', ' ', '1e3', '9999999'].every((v) => Q.moveError([], { agentId: 'a', kind: 'grant', amount: v, date: T, by: 'manager' }, T) !== null) && ['1', ' 12 ', '500', 7].every((v) => Q.moveError([], { agentId: 'a', kind: 'grant', amount: v, date: T, by: 'manager' }, T) === null) && Q.moveError([], { agentId: 'a', kind: 'grant', amount: '501', date: T, by: 'manager' }, T) !== null)
  check('sum: only a manager gives and takes back; a use needs "יד 2" or "מדלן" and a day that already came', Q.moveError([], { agentId: 'a', kind: 'grant', amount: 5, date: T, by: 'agent' }, T) !== null && Q.moveError(a.data.moves, { agentId: 'a', kind: 'return', amount: 1, date: T, by: 'agent' }, T) !== null && Q.moveError(a.data.moves, { agentId: 'a', kind: 'use', date: T, by: 'agent' }, T) !== null && Q.moveError(a.data.moves, { agentId: 'a', kind: 'use', site: 'facebook', date: T, by: 'agent' }, T) !== null && Q.moveError(a.data.moves, { agentId: 'a', date: '2026-12-04', ...use }, T) !== null && Q.moveError(a.data.moves, { agentId: 'a', date: '2026-02-30', ...use }, T) !== null && Q.moveError(a.data.moves, { agentId: 'a', date: T, ...use, site: 'madlan' }, T) === null)
  check('note: a phone number in the note of a use is refused, in every way it is written', [PHONE, '0521234567', '+972 52 123 4567', 'להתקשר 03.123.4567', '(052) 123-4567'].every((note) => /טלפון/.test(Q.moveError(a.data.moves, { agentId: 'a', date: T, ...use, note }, T) ?? '')) && Q.moveError(a.data.moves, { agentId: 'a', date: T, ...use, note: 'דירת 4 חדרים, קומה 3, 120 מ"ר' }, T) === null && Q.moveError(a.data.moves, { agentId: 'a', date: T, ...use, note: 'א'.repeat(81) }, T) !== null)

  check('alerts: the rule by itself: down to 2 or 1 from above 2 is "נשארו מעט", down to 0 is "המכסה נגמרה", and nothing twice', eq(Q.alertsFor(3, 2, 0), [{ kind: 'low', amount: 2 }]) && eq(Q.alertsFor(4, 1, 0), [{ kind: 'low', amount: 1 }]) && eq(Q.alertsFor(2, 1, 0), []) && eq(Q.alertsFor(1, 0, 0), [{ kind: 'out', amount: 0 }]) && eq(Q.alertsFor(3, 0, 0), [{ kind: 'out', amount: 0 }]) && eq(Q.alertsFor(5, 4, 0), []) && eq(Q.alertsFor(0, 2, 2), [{ kind: 'grant', amount: 2 }]) && eq(Q.alertsFor(2, 7, 5), [{ kind: 'grant', amount: 5 }]))
  const s = run(Q.emptyQuota(), [give(4), use, use, use, use, use, give(1), give(5), use, use, use, use, use])
  check('alerts: a whole story: 4 given, used down to 0, 6 more given, used down to 1', eq(s.got, [['grant'], [], ['low'], [], ['out'], null, ['grant'], ['grant'], [], [], [], ['low'], []]), s.got)
  check('alerts: after what is left rose above 2, the next time it goes down to 2 writes a new "נשארו מעט", and only one', s.data.alerts.filter((x) => x.kind === 'low').length === 2 && s.data.alerts.filter((x) => x.kind === 'out').length === 1 && s.data.alerts.filter((x) => x.kind === 'grant').length === 3 && new Set(s.data.alerts.map((x) => x.id)).size === s.data.alerts.length)
  check('alerts: the words are short, a number and nothing else', eq([{ kind: 'low', amount: 2 }, { kind: 'low', amount: 1 }, { kind: 'out', amount: 0 }, { kind: 'grant', amount: 5 }, { kind: 'grant', amount: 1 }].map(Q.alertText), ['נשארו 2 מודעות', 'נשארה מודעה אחת', 'המכסה נגמרה', 'נוספו 5 מודעות', 'נוספה מודעה אחת']))
  check('alerts: an alert belongs to one agent, the newest is first, and only that agent marks it as read', eq(Q.alertsOf(s.data.alerts, 'a').map((x) => x.kind), ['low', 'grant', 'grant', 'out', 'low', 'grant']) && Q.alertsOf(s.data.alerts, 'b').length === 0 && Q.markRead(s.data, s.data.alerts[0].id, 'b', 9) === s.data && Q.markRead(s.data, s.data.alerts[0].id, 'a', 9).alerts[0].readAt === 9)

  const seed = Q.seedQuota(ME, T)
  const lefts = [ME, ...AGENTS.map((x) => x.id)].map((id) => Q.balanceOf(seed.moves, id))
  check('demo: the example quotas show plenty (6, 5, 3), few (2) and none (0), every line marked as demo', eq(lefts.map((b) => [b.granted, b.used, b.returned, b.left]), [[10, 4, 0, 6], [8, 3, 0, 5], [6, 4, 0, 2], [5, 5, 0, 0], [6, 1, 2, 3]]) && seed.moves.every((m) => m.demo === true && m.date <= T && m.note === '') && seed.alerts.every((x) => x.demo === true), lefts)
  check('demo: the example alerts come from the same rule (the one with 2 left has "נשארו מעט", the one with 0 has "המכסה נגמרה")', eq(Q.alertsOf(seed.alerts, ME).map((x) => x.kind), ['grant']) && eq(Q.alertsOf(seed.alerts, 'demo-a2').map((x) => x.kind), ['low', 'grant']) && eq(Q.alertsOf(seed.alerts, 'demo-a3').map((x) => x.kind), ['out', 'low', 'grant']))

  const mv = (id, kind, extra = {}) => ({ id, agentId: 'a', kind, amount: 1, date: T, site: kind === 'use' ? 'yad2' : null, note: '', by: 'agent', demo: true, createdAt: Number(id.replace(/\D/g, '')), ...extra })
  const norm = Q.normalizeQuota({ moves: [mv('m1', 'grant', { amount: 2 }), mv('m2', 'use', { note: 'טלפון ' + PHONE }), mv('m3', 'use'), mv('m4', 'use'), mv('m5', 'return', { amount: 0 }), mv('m6', 'use', { site: 'other' }), mv('m1', 'grant', { amount: 9 }), { id: 'm8' }, null, mv('m9', 'nope')], alerts: [{ id: 'x1', agentId: 'a', kind: 'low', amount: 2, date: T, createdAt: 1, readAt: null }, { id: 'x2', agentId: 'a', kind: 'low', amount: 7, date: T }, { id: 'x3', kind: 'out' }] })
  check('kept data: a line that cannot be used is dropped, a line that would go under 0 is dropped, and a phone number that was kept in a note is wiped', eq(norm.moves.map((m) => [m.id, m.kind, m.amount, m.note]), [['m1', 'grant', 2, ''], ['m2', 'use', 1, ''], ['m3', 'use', 1, '']]) && eq(norm.alerts.map((x) => x.id), ['x1']) && Q.normalizeQuota('junk') === null && Q.normalizeQuota(undefined) === null && Q.normalizeQuota({ moves: 'x' }) === null, norm.moves)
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
      if (sel) await page.$eval(sel, (el) => el.scrollIntoView({ block: 'start', behavior: 'instant' })).catch(() => {})
      else await page.evaluate(() => window.scrollTo(0, 0))
      await wait(350)
      await page.screenshot({ path: `${out}/${d}-${mode}-${name}.png` })
    }
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const path = () => page.evaluate(() => (location.pathname + location.search).replace(/^.*\/green/, ''))
    const go = async (p) => {
      await page.goto(green + p, { waitUntil: 'networkidle0' })
      await wait(450)
    }
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('nadlanup-zone') ?? 'null'))
    const write = (env) => page.evaluate((e) => localStorage.setItem('nadlanup-zone', JSON.stringify(e)), env)
    const click = async (sel, ms = 420) => {
      await page.$eval(sel, (b) => b.click())
      await wait(ms)
    }
    const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
    const count = (sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel)
    const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null, sel)
    const quota = async () => (await stored())?.data?.modules?.adQuota ?? { moves: [], alerts: [] }
    const mine = async (id = ME) => {
      const q = await quota()
      return { moves: q.moves.filter((m) => m.agentId === id), alerts: q.alerts.filter((a) => a.agentId === id).sort((a, b) => b.createdAt - a.createdAt), left: Q.balanceOf(q.moves, id).left }
    }
    const sum = (root = '') => page.evaluate((r) => ((e) => (e ? { granted: +e.dataset.granted, used: +e.dataset.used, returned: +e.dataset.returned, left: +e.dataset.left, state: e.dataset.state, big: e.querySelector('.aq-left-num')?.textContent.trim(), pill: e.querySelector('.aq-pill')?.textContent.trim() } : null))(document.querySelector(`${r} [data-quota-sum]`.trim())), root)
    /** writes into a field of the form the way a person does: the value, and the events the page listens to */
    const fill = async (name, value) => {
      await page.$eval(
        `[data-quota="form"] [data-f="${name}"]`,
        (el, v) => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
          el.dispatchEvent(new Event('input', { bubbles: true }))
          el.dispatchEvent(new Event('change', { bubbles: true }))
        },
        value,
      )
      await wait(160)
    }
    const formOpen = () => has('[data-quota="form"]')
    const formError = () => text('[data-quota-error]')
    const save = () => click('[data-act="quota-save"]', 600)
    /** the agent writes one use, as a person does */
    const useOnce = async (site = 'yad2') => {
      await click('[data-quota-screen] [data-act="quota-use"]', 500)
      await click(`[data-site="${site}"]`, 160)
      await save()
    }
    const bell = () => page.evaluate(() => ((b) => ({ tag: b?.tagName, unread: Number(b?.dataset.unread ?? -1), dot: !!b?.querySelector('[data-bell-dot]'), label: b?.getAttribute('aria-label'), open: b?.getAttribute('aria-expanded'), w: b?.getBoundingClientRect().width, h: b?.getBoundingClientRect().height }))(document.querySelector('.zn-top [data-act="zone-alerts"]')))
    const panel = () =>
      page.evaluate(() => {
        const p = document.querySelector('[data-bell-panel]')
        if (!p) return null
        const r = p.getBoundingClientRect()
        return {
          inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0,
          items: [...p.querySelectorAll('[data-alert]')].map((b) => ({ kind: b.dataset.kind, read: b.dataset.read, title: b.querySelector('strong').textContent.trim(), text: b.querySelector('.zb-text')?.textContent.trim() ?? '', h: Math.round(b.getBoundingClientRect().height) })),
          later: p.querySelector('[data-bell-later]')?.textContent.trim(),
          all: p.textContent,
        }
      })
    const openBell = async () => {
      if ((await bell()).open !== 'true') await click('.zn-top [data-act="zone-alerts"]', 400)
    }

    // =============================================================== 1. the agent's screen, on the example data
    await go('/app/zone/listings')
    const s0 = await sum('[data-quota-screen]')
    check(`${t}: "מודעות ונכסים" is a screen, not a "בקרוב" page, and does not scroll sideways`, (await text('[data-quota-screen] h1')) === 'מודעות ונכסים' && !(await has('[data-soon]')) && (await sideways()) <= 0 && (await path()) === '/app/zone/listings')
    check(`${t}: the top shows given 10, used 4 and left 6, and what is left is the big number`, eq([s0?.granted, s0?.used, s0?.left, s0?.big, s0?.state, s0?.pill], [10, 4, 6, '6', 'ok', 'יש מודעות']) && (await page.$eval('[data-quota-screen] .aq-left-num', (e) => parseFloat(getComputedStyle(e).fontSize))) >= 60 && eq(await page.$$eval('[data-quota-screen] .aq-nums div', (l) => l.map((x) => x.textContent.replace(/\s+/g, ' ').trim())), ['הוקצו10', 'בשימוש4', 'נשארו6']), s0)
    const list0 = await page.$$eval('[data-quota-screen] [data-move]', (l) => l.map((m) => [m.dataset.kind, m.dataset.amount, m.dataset.date, m.querySelector('strong').textContent.trim(), m.querySelector('.aq-move-n').textContent.trim()]))
    check(`${t}: the lines are listed from the newest to the oldest, each with its day, its kind and how many`, list0.length === 5 && eq(list0.map((m) => m[0]), ['use', 'use', 'use', 'use', 'grant']) && eq(list0.map((m) => m[2]), [...list0.map((m) => m[2])].sort().reverse()) && eq(list0[4].slice(3), ['הקצאה', '+10']) && list0.slice(0, 4).every((m) => /^שימוש, (יד 2|מדלן)$/.test(m[3]) && m[4] === '-1') && (await page.$$eval('[data-quota-screen] [data-move] small', (l) => l.every((x) => /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(x.textContent.trim())))), list0)
    check(`${t}: no price, no payment to make and no "who pays" on the screen, and no link out to a listings site`, !/₪|ש"ח|שקל|מחיר:|לתשלום|מי משלם|חבילה/.test(await text('[data-quota-screen]')) && (await count('[data-quota-screen] a[href*="yad2"], [data-quota-screen] a[href*="madlan"]')) === 0)
    await shot('1-agent-ads')
    for (const [name, sel, need] of [
      ['the big number', '[data-quota-screen] .aq-left-num', 4.5],
      ['the state', '[data-quota-screen] .aq-pill', 4.5],
      ['a small number', '[data-quota-screen] .aq-nums dd', 4.5],
      ['a small title', '[data-quota-screen] .aq-nums dt', 4.5],
      ['a line of the list', '[data-quota-screen] .aq-move-main strong', 4.5],
      ['the day of a line', '[data-quota-screen] .aq-move-main small', 4.5],
      ['the words under the list', '[data-quota-screen] [data-quota-foot]', 4.5],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly (${need} to 1 at least)`, c !== null && c >= need, c)
    }

    // "איך חישבנו": the formula in words and this agent's numbers, left to right inside the Hebrew
    await click('[data-quota-screen] [data-act="quota-how"]')
    const how = await page.evaluate(() => ((h) => (h ? { agent: h.dataset.quotaHow, formula: h.querySelector('[data-how="formula"]').textContent.trim(), sum: h.querySelector('[data-how="numbers"] bdi:last-of-type').textContent.replace(/\s+/g, ' ').trim(), dir: [...h.querySelectorAll('bdi')].every((b) => b.dir === 'ltr' && getComputedStyle(b).direction === 'ltr'), rule: h.querySelector('[data-how="rule"]').textContent } : null))(document.querySelector('[data-quota-how]')))
    check(`${t}: "איך חישבנו" says the formula in words and shows the numbers: 10 - 4 - 0 = 6`, how?.agent === ME && /נשארו = מה שהוקצה, פחות מה שבשימוש, פחות מה שהוחזר/.test(how.formula) && how.sum === '10 - 4 - 0 = 6' && /2/.test(how.rule) && /0/.test(how.rule) && (await page.$eval('[data-quota-screen] [data-act="quota-how"]', (b) => b.getAttribute('aria-expanded') === 'true' && b.getBoundingClientRect().height >= 44)), how)
    check(`${t}: every number on the screen is written left to right, so the Hebrew around it does not turn it over`, how?.dir === true && (await page.$$eval('[data-quota-screen] .aq-move-n, [data-quota-screen] .aq-left-num, [data-quota-screen] .aq-nums dd bdi', (l) => l.length > 6 && l.every((b) => b.tagName === 'BDI' && b.dir === 'ltr'))))
    await click('[data-quota-screen] [data-act="quota-how"]')

    // =============================================================== 2. the managers' screen, on the example data
    await click('[data-role-switch] button[data-role="manager"]', 600)
    await go('/app/zone/quotas')
    const cards0 = await page.$$eval('[data-quota-agent]', (l) => l.map((c) => ({ id: c.dataset.quotaAgent, left: +c.dataset.left, state: c.dataset.state, name: c.querySelector('.aq-card-who strong').textContent.trim(), demo: !!c.querySelector('[data-demo-agent]'), nums: [...c.querySelectorAll('.aq-nums div')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()), use: c.querySelector('[data-act="quota-use"]').disabled, back: c.querySelector('[data-act="quota-return"]').disabled, give: c.querySelector('[data-act="quota-grant"]').disabled })))
    check(`${t}: "מכסות" is a screen, not a "בקרוב" page: a card for each agent with the name, given, used and left`, (await text('[data-quotas-screen] h1')) === 'מכסות' && !(await has('[data-soon]')) && (await sideways()) <= 0 && eq(cards0.map((c) => c.id), [ME, ...AGENTS.map((a) => a.id)]) && eq(cards0.slice(1).map((c) => c.name), AGENTS.map((a) => a.name)) && eq(cards0.map((c) => c.nums), [['הוקצו10', 'בשימוש4', 'נשארו6'], ['הוקצו8', 'בשימוש3', 'נשארו5'], ['הוקצו6', 'בשימוש4', 'נשארו2'], ['הוקצו5', 'בשימוש5', 'נשארו0'], ['הוקצו6', 'בשימוש1', 'הוחזרו2', 'נשארו3']]), cards0)
    check(`${t}: the example shows a plain quota, one with 2 or under and one at 0, and the example agents are marked as demo`, eq(cards0.map((c) => c.state), ['ok', 'ok', 'low', 'out', 'ok']) && cards0.every((c) => c.demo) && (await page.$eval('[data-quotas-sum]', (p) => p.dataset.low === '1' && p.dataset.out === '1')), cards0.map((c) => c.state))
    check(`${t}: at 0 a use and a return are switched off, and giving stays open`, cards0.every((c) => c.give === false && c.use === (c.left === 0) && c.back === (c.left === 0)) && (await has('[data-quota-agent="demo-a3"] [data-quota-out]')))
    check(`${t}: a manager has no list of alerts yet: the bell leads to the "בקרוב" page as before`, (await bell()).tag === 'A' && !(await has('[data-bell]')))
    await shot('2-manager-quotas')
    check(`${t}: every button of a card is big enough for a finger and inside the screen`, await page.$$eval('[data-quota-agent] button', (l) => l.length >= 25 && l.every((b) => ((r) => r.height >= 44 && r.left >= 0 && r.right <= innerWidth)(b.getBoundingClientRect()))))
    for (const [name, sel, need] of [
      ['a name', '[data-quota-agent] .aq-card-who strong', 4.5],
      ['the state "נשארו מעט"', '[data-quota-agent="demo-a2"] .aq-pill', 4.5],
      ['the state "המכסה נגמרה"', '[data-quota-agent="demo-a3"] .aq-pill', 4.5],
      ['the words at 0', '[data-quota-agent="demo-a3"] [data-quota-out]', 4.5],
      ['the mark of the demo', '[data-quota-agent] [data-demo-agent]', 4.5],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: manager, ${name} reads clearly (${need} to 1 at least)`, c !== null && c >= need, c)
    }
    await click('[data-role-switch] button[data-role="agent"]', 600)

    // =============================================================== 3. "רישום שימוש במודעה"
    await go('/app/zone/listings')
    const before = (await mine()).moves.length
    // from here on, while the use is written, the page has no reason to ask anything of anyone
    const asked = requests.length
    // a request that leaves the site (the letters' font files are the browser's own business, not the page's data)
    const away = (u) => /^(https?|wss?):/.test(u) && !u.startsWith('http://localhost:') && !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)
    await click('[data-quota-screen] [data-act="quota-use"]', 500)
    const form = await page.evaluate(() => ((f) => (f ? { kind: f.dataset.kind, sites: [...f.querySelectorAll('[data-site]')].map((b) => [b.textContent.trim(), b.getAttribute('aria-pressed'), Math.round(b.getBoundingClientRect().height) >= 44]), date: f.querySelector('[data-f="date"]').value, max: f.querySelector('[data-f="date"]').max, help: f.querySelector('[data-quota-help]').textContent.trim(), label: f.querySelector('[data-quota-label-help]').textContent.trim(), labels: [...f.querySelectorAll('label, legend')].map((l) => l.textContent.trim()), amount: !!f.querySelector('[data-f="amount"]') } : null))(document.querySelector('[data-quota="form"]')))
    check(`${t}: the form asks for "יד 2" or "מדלן" (nothing picked yet), the day (today) and a short note`, form?.kind === 'use' && eq(form.sites, [['יד 2', 'false', true], ['מדלן', 'false', true]]) && form.date === TODAY && form.max === TODAY && eq(form.labels, ['איפה המודעה?', 'תאריך', 'הערה קצרה (לא חובה)']) && form.amount === false, form)
    check(`${t}: the help says "בלי שמות ובלי טלפונים של לקוחות", and that the site is only a label`, form?.help === 'בלי שמות ובלי טלפונים של לקוחות' && /תווית/.test(form.label))
    await save()
    check(`${t}: with no site picked nothing is written, and the form says what is missing`, (await formOpen()) && /יד 2 או מדלן/.test((await formError()) ?? '') && (await mine()).moves.length === before, await formError())
    await click('[data-site="yad2"]', 160)
    for (const bad of [PHONE, 'להתקשר 0521234567']) {
      await fill('note', bad)
      const said = await formError()
      await save()
      check(`${t}: a note with a phone number ("${bad}") is refused at once, and nothing is written`, /טלפון/.test(said ?? '') && (await formOpen()) && (await mine()).moves.length === before && (await page.$eval('[data-f="note"]', (i) => i.getAttribute('aria-invalid') === 'true')), said)
    }
    await shot('4-use-form')
    await fill('note', 'דירת 4 חדרים, קומה 3')
    check(`${t}: a plain note with a few figures is fine`, (await formError()) === null)
    await save()
    const m1 = await mine()
    const new1 = m1.moves.at(-1)
    check(`${t}: the use is written: one ad, "יד 2", today, with the note, by the agent, marked as demo`, !(await formOpen()) && m1.moves.length === before + 1 && eq([new1.kind, new1.amount, new1.site, new1.date, new1.note, new1.by, new1.demo], ['use', 1, 'yad2', TODAY, 'דירת 4 חדרים, קומה 3', 'agent', true]) && (await stored()).version === SCHEMA_NOW, new1)
    const s1 = await sum('[data-quota-screen]')
    const top = await page.$eval('[data-quota-screen] [data-move]', (m) => [m.dataset.kind, m.dataset.date, m.querySelector('strong').textContent.trim(), m.querySelector('[data-move-note]')?.textContent.trim()])
    check(`${t}: the screen follows: used 5, left 5, the new line is first in the list, and a short line says it was written`, eq([s1.used, s1.left, s1.big], [5, 5, '5']) && eq(top, ['use', TODAY, 'שימוש, יד 2', 'דירת 4 חדרים, קומה 3']) && /נרשם שימוש במודעה\. נשארו 5 מודעות\./.test((await text('[data-quota-status]')) ?? ''), { s1, top })
    check(`${t}: writing the use sent nothing anywhere, and nothing ever went to a listings site`, !requests.slice(asked).some(away) && !requests.some((u) => /^(https?|wss?):\/\/[^/]*(yad2|madlan)/i.test(u)), [...requests.slice(asked).filter(away), ...requests.filter((u) => /^(https?|wss?):\/\/[^/]*(yad2|madlan)/i.test(u))].slice(0, 3))
    await go('/app/zone/listings')
    check(`${t}: after a refresh the use is still there: left 5, and the line with its note`, (await sum('[data-quota-screen]')).left === 5 && (await text('[data-quota-screen] [data-move] [data-move-note]')) === 'דירת 4 חדרים, קומה 3' && (await mine()).moves.length === before + 1)

    // =============================================================== 4. the alerts, by the rule of 2 and of 0
    const kinds = async (id = ME) => (await mine(id)).alerts.map((a) => a.kind)
    check(`${t}: with 5 left there is only the example alert of the grant, and the bell carries a dot for it`, eq(await kinds(), ['grant']) && eq(((b) => [b.tag, b.unread, b.dot])(await bell()), ['BUTTON', 1, true]) && /^התראות, אחת שלא נקראה$/.test((await bell()).label), await bell())
    await useOnce('madlan')
    await useOnce()
    check(`${t}: down to 4 and to 3: no new alert`, (await mine()).left === 3 && eq(await kinds(), ['grant']))
    await useOnce()
    const low1 = (await mine()).alerts[0]
    check(`${t}: down to 2: one alert "נשארו 2 מודעות", not read yet, and the state on the screen is "נשארו מעט מודעות"`, (await mine()).left === 2 && eq(await kinds(), ['low', 'grant']) && eq([low1.amount, low1.readAt, low1.date, Q.alertText(low1)], [2, null, TODAY, 'נשארו 2 מודעות']) && eq(((x) => [x.state, x.pill])(await sum('[data-quota-screen]')), ['low', 'נשארו מעט מודעות']) && (await bell()).unread === 2, await kinds())
    await useOnce('madlan')
    check(`${t}: down to 1: no second "נשארו מעט" (what is left did not rise above 2 in between)`, (await mine()).left === 1 && eq(await kinds(), ['low', 'grant']) && /נשארה מודעה אחת/.test((await text('[data-quota-status]')) ?? ''))
    await useOnce()
    check(`${t}: down to 0: one alert "המכסה נגמרה"`, (await mine()).left === 0 && eq(await kinds(), ['out', 'low', 'grant']) && (await bell()).unread === 3 && /לא נשארו מודעות/.test((await text('[data-quota-status]')) ?? ''), await kinds())

    // at 0 the button writes nothing, and says why in a few words
    const atZero = (await mine()).moves.length
    const zero = await page.evaluate(() => ((b, o) => ({ disabled: b.getAttribute('aria-disabled'), described: b.getAttribute('aria-describedby') === o?.id, out: o?.textContent.replace(/\s+/g, ' ').trim() }))(document.querySelector('[data-quota-screen] [data-act="quota-use"]'), document.querySelector('[data-quota-screen] [data-quota-out]')))
    await click('[data-quota-screen] [data-act="quota-use"]', 500)
    check(`${t}: at 0 the button writes nothing and opens no form`, !(await formOpen()) && (await mine()).moves.length === atZero && zero.disabled === 'true', zero)
    check(`${t}: at 0 a short line says that the quota ran out and that the office can be asked`, zero.described && /המכסה נגמרה/.test(zero.out ?? '') && /לפנות למשרד/.test(zero.out ?? '') && eq(((x) => [x.left, x.state, x.pill, x.big])(await sum('[data-quota-screen]')), [0, 'out', 'המכסה נגמרה', '0']), zero.out)
    for (const [name, sel] of [
      ['the words at 0', '[data-quota-screen] [data-quota-out]'],
      ['the state "המכסה נגמרה"', '[data-quota-screen] .aq-pill'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly (4.5 to 1 at least)`, c !== null && c >= 4.5, c)
    }
    await shot('5-agent-at-zero')

    // =============================================================== 5. the bell
    // a message from a manager (prompt 20), one for this agent and one for another agent
    const env5 = await stored()
    const msg = (id, toAgentId, textOf, createdAt) => ({ id, toAgentId, text: textOf, date: TODAY, createdAt, readAt: null, demo: true })
    env5.data.modules.team.messages = [msg('msg-mine', ME, 'כל הכבוד על השבוע, נדבר ביום ראשון', Date.now() + 5000), msg('msg-other', 'demo-a1', 'הודעה לסוכן אחר', Date.now() + 6000)]
    await write(env5)
    await go('/app/zone')
    check(`${t}: the message from a manager still shows as a card on the home, with "קראתי" (prompt 20)`, (await count('[data-office-notes] [data-note]')) === 1 && (await text('[data-note="msg-mine"] p')) === 'כל הכבוד על השבוע, נדבר ביום ראשון' && (await has('[data-note="msg-mine"] [data-act="note-read"]')))
    const b5 = await bell()
    check(`${t}: the bell is a button in the header (44px at least) with a dot while something was not read`, b5.tag === 'BUTTON' && b5.w >= 44 && b5.h >= 44 && b5.dot && b5.unread === 4 && b5.open === 'false' && /^התראות, 4 שלא נקראו$/.test(b5.label) && !(await has('[data-bell-panel]')), b5)
    await openBell()
    const p5 = await panel()
    check(`${t}: a tap opens the list inside the screen, the newest first: the message, "המכסה נגמרה", "נשארו 2 מודעות", "נוספו 10 מודעות"`, p5?.inside && eq(p5.items.map((i) => [i.kind, i.title, i.read]), [['message', 'הודעה מהמשרד', 'no'], ['out', 'המכסה נגמרה', 'no'], ['low', 'נשארו 2 מודעות', 'no'], ['grant', 'נוספו 10 מודעות', 'no']]) && p5.items[0].text === 'כל הכבוד על השבוע, נדבר ביום ראשון' && (await bell()).open === 'true', p5?.items)
    check(`${t}: only these four kinds, and a message to another agent is not in the list`, p5.items.every((i) => ['low', 'out', 'grant', 'message'].includes(i.kind)) && !/הודעה לסוכן אחר/.test(p5.all) && p5.items.length === 4)
    check(`${t}: the words of an alert of the quota are short: no name, no phone, no address, and not the note of the use`, p5.items.filter((i) => i.kind !== 'message').every((i) => i.text === '' && /^(המכסה נגמרה|נשאר(ו \d+ מודעות|ה מודעה אחת)|נוספ(ו \d+ מודעות|ה מודעה אחת))$/.test(i.title)) && !/דירת 4 חדרים|קומה 3/.test(p5.all))
    check(`${t}: a small line says "התראה בטלפון תגיע בהמשך", and every alert is big enough for a finger`, p5.later === 'התראה בטלפון תגיע בהמשך' && p5.items.every((i) => i.h >= 44))
    check(`${t}: the list does not make the page scroll sideways`, (await sideways()) <= 0)
    await shot('3-bell-open')
    for (const [name, sel, need] of [
      ['the title of an alert', '[data-bell-panel] .zb-main strong', 4.5],
      ['the day of an alert', '[data-bell-panel] .zb-main small', 4.5],
      ['the text of a message', '[data-bell-panel] .zb-text', 4.5],
      ['"התראה בטלפון תגיע בהמשך"', '[data-bell-panel] [data-bell-later]', 4.5],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly (${need} to 1 at least)`, c !== null && c >= need, c)
    }
    await page.keyboard.press('Escape')
    await wait(250)
    check(`${t}: Escape closes the list`, !(await has('[data-bell-panel]')) && (await bell()).open === 'false')
    await openBell()
    await page.mouse.click(dev.vp.width / 2, dev.vp.height - 200)
    await wait(300)
    check(`${t}: a tap outside the list closes it`, !(await has('[data-bell-panel]')))
    // a tap on an alert of the quota opens "מודעות ונכסים" and marks that alert alone
    await openBell()
    await click('[data-bell-panel] [data-alert][data-kind="low"]', 600)
    const afterLow = (await mine()).alerts
    check(`${t}: a tap on "נשארו 2 מודעות" opens "מודעות ונכסים"`, (await path()) === '/app/zone/listings' && (await has('[data-quota-screen]')) && !(await has('[data-bell-panel]')), await path())
    check(`${t}: that alert alone is marked as read, and the bell counts one less`, eq(afterLow.map((a) => [a.kind, a.readAt !== null]), [['out', false], ['low', true], ['grant', false]]) && (await bell()).unread === 3 && (await bell()).dot)
    // a tap on the message works as today: it leads to the home, where its card and "קראתי" are
    await openBell()
    await click('[data-bell-panel] [data-alert][data-kind="message"]', 600)
    const msgs = async () => (await stored()).data.modules.team.messages
    check(`${t}: a tap on the message leads to the home, to its card, and does not mark it by itself`, (await path()) === '/app/zone' && (await has('[data-note="msg-mine"]')) && (await msgs()).find((m) => m.id === 'msg-mine').readAt === null)
    await click('[data-note="msg-mine"] [data-act="note-read"]', 500)
    await openBell()
    const p6 = await panel()
    check(`${t}: "קראתי" works as before: the card leaves the home, the message is kept, and in the bell it is no longer new`, !(await has('[data-office-notes]')) && (await msgs()).length === 2 && typeof (await msgs()).find((m) => m.id === 'msg-mine').readAt === 'number' && (await msgs()).find((m) => m.id === 'msg-other').readAt === null && eq(p6.items.map((i) => [i.kind, i.read]), [['message', 'yes'], ['out', 'no'], ['low', 'yes'], ['grant', 'no']]) && (await bell()).unread === 2, p6?.items)
    await click('[data-bell-panel] [data-alert][data-kind="out"]', 600)
    await openBell()
    await click('[data-bell-panel] [data-alert][data-kind="grant"]', 600)
    check(`${t}: once everything was read the dot leaves the bell, and the alerts stay in the list`, eq(((b) => [b.unread, b.dot, b.label])(await bell()), [0, false, 'התראות']) && (await mine()).alerts.length === 3 && (await path()) === '/app/zone/listings')
    await go('/app/zone/listings')
    check(`${t}: after a refresh what was read stays read`, (await bell()).unread === 0 && (await mine()).alerts.every((a) => a.readAt !== null))

    // =============================================================== 6. the manager gives, writes a use and takes back
    await click('[data-role-switch] button[data-role="manager"]', 600)
    await go('/app/zone/quotas')
    const card = (id) => `[data-quota-agent="${id}"]`
    const A3 = 'demo-a3'
    await click(`${card(A3)} [data-act="quota-grant"]`, 500)
    const gform = await page.evaluate(() => ((f) => ({ kind: f?.dataset.kind, amount: !!f?.querySelector('[data-f="amount"]'), mode: f?.querySelector('[data-f="amount"]')?.inputMode, site: !!f?.querySelector('[data-site]'), title: document.querySelector('.modal h2, [role="dialog"] h2')?.textContent.trim() }))(document.querySelector('[data-quota="form"]')))
    check(`${t}: "הקצאה" asks for one thing: how many ads`, gform.kind === 'grant' && gform.amount && gform.mode === 'numeric' && !gform.site, gform)
    const a3before = (await mine(A3)).moves.length
    for (const bad of ['0', '-3', '2.5', 'abc']) {
      await fill('amount', bad)
      const said = await formError()
      await save()
      check(`${t}: giving "${bad}" is refused (a whole number above 0), and nothing is written`, /מספר שלם גדול מ-0/.test(said ?? '') && (await formOpen()) && (await mine(A3)).moves.length === a3before, said)
    }
    await fill('amount', '5')
    check(`${t}: "5" is fine`, (await formError()) === null)
    await save()
    const g3 = await mine(A3)
    check(`${t}: 5 ads are given to the agent at 0: the card shows given 10, left 5, and a use and a return open again`, !(await formOpen()) && g3.left === 5 && eq(((m) => [m.kind, m.amount, m.by, m.site, m.note])(g3.moves.at(-1)), ['grant', 5, 'manager', null, '']) && eq(((x) => [x.granted, x.left, x.state])(await sum(card(A3))), [10, 5, 'ok']) && (await page.$eval(`${card(A3)} [data-act="quota-use"]`, (b) => !b.disabled)) && !(await has(`${card(A3)} [data-quota-out]`)) && /נוספו 5 מודעות אצל עדי מזרחי/.test((await text('[data-quota-status]')) ?? ''), g3.moves.at(-1))
    check(`${t}: the agent who got them has an alert "נוספו 5 מודעות" waiting, and nobody else does`, eq(((a) => [a.kind, a.amount, a.readAt])(g3.alerts[0]), ['grant', 5, null]) && (await mine()).alerts.length === 3)
    // handing back: never more than what is left
    await click(`${card(A3)} [data-act="quota-return"]`, 500)
    check(`${t}: "החזרה" says how many can be handed back`, /אפשר להחזיר עד 5 מודעות/.test((await text('[data-quota="form"] [data-quota-help]')) ?? ''))
    await fill('amount', '6')
    const over = await formError()
    await save()
    check(`${t}: handing back 6 of 5 is refused, and nothing is written`, /אפשר להחזיר עד 5 מודעות/.test(over ?? '') && (await formOpen()) && (await mine(A3)).left === 5, over)
    await fill('amount', '2')
    await save()
    check(`${t}: handing back 2 leaves 3, and the card shows what was handed back`, (await mine(A3)).left === 3 && eq(((x) => [x.returned, x.left])(await sum(card(A3))), [2, 3]) && eq(((m) => [m.kind, m.amount, m.by])((await mine(A3)).moves.at(-1)), ['return', 2, 'manager']))
    // a use written by a manager, with a note, and the alert of 2
    await click(`${card(A3)} [data-act="quota-use"]`, 500)
    await click('[data-site="madlan"]', 160)
    await fill('note', 'טלפון ' + PHONE)
    const mPhone = await formError()
    await save()
    check(`${t}: a manager's note with a phone number is refused too`, /טלפון/.test(mPhone ?? '') && (await formOpen()) && (await mine(A3)).left === 3)
    await fill('note', 'פנטהאוז ברחוב שקט')
    await save()
    const u3 = await mine(A3)
    check(`${t}: a manager writes a use for the agent: 2 are left, and that agent gets "נשארו 2 מודעות" (a new one, after the quota rose above 2)`, u3.left === 2 && eq(((m) => [m.kind, m.site, m.by, m.note])(u3.moves.at(-1)), ['use', 'madlan', 'manager', 'פנטהאוז ברחוב שקט']) && eq(u3.alerts.map((a) => a.kind), ['low', 'grant', 'out', 'low', 'grant']) && eq(((x) => [x.left, x.state])(await sum(card(A3))), [2, 'low']), u3.alerts.map((a) => a.kind))
    // "איך חישבנו" and the lines, on the card
    await click(`${card(A3)} [data-act="quota-how"]`)
    check(`${t}: manager, "איך חישבנו" shows this agent's own numbers: 10 - 6 - 2 = 2`, (await page.$eval(`${card(A3)} [data-quota-how] [data-how="numbers"] bdi:last-of-type`, (b) => b.textContent.replace(/\s+/g, ' ').trim())) === '10 - 6 - 2 = 2' && (await page.$eval(`${card(A3)} [data-quota-how]`, (h) => h.dataset.quotaHow)) === A3 && (await count('[data-quota-how]')) === 1)
    await click(`${card(A3)} [data-act="quota-lines"]`)
    const lines3 = await page.$$eval(`${card(A3)} [data-quota-lines] [data-move]`, (l) => l.map((m) => [m.dataset.kind, m.querySelector('.aq-move-n').textContent.trim(), m.querySelector('[data-move-note]')?.textContent.trim() ?? '']))
    check(`${t}: the manager sees the agent's lines, the newest first, with the note of the use`, lines3.length === 9 && eq(lines3.slice(0, 3), [['use', '-1', 'פנטהאוז ברחוב שקט'], ['return', '-2', ''], ['grant', '+5', '']]) && (await page.$eval(`${card(A3)} [data-act="quota-lines"]`, (b) => /\(9\)/.test(b.textContent))), lines3.slice(0, 3))
    check(`${t}: the manager's screen has no way into the agent's CRM, and no price`, (await count('[data-quotas-screen] a')) === 0 && !/CRM|לקוחות שלי|₪|ש"ח|מחיר:/.test(await text('[data-quotas-screen]')))
    check(`${t}: with the form, the sum and the lines open, the screen does not scroll sideways`, (await sideways()) <= 0)
    await shot('6-manager-agent-open', card(A3))
    // the manager gives to the agent who is signed in: it reaches that agent's bell
    await click(`${card(ME)} [data-act="quota-grant"]`, 500)
    await fill('amount', '5')
    await save()
    await click('[data-role-switch] button[data-role="agent"]', 600)
    await go('/app/zone')
    const b7 = await bell()
    await openBell()
    const p7 = await panel()
    check(`${t}: back as the agent: the dot is on the bell again, and the first alert is "נוספו 5 מודעות"`, eq([b7.unread, b7.dot], [1, true]) && eq(((i) => [i.kind, i.title, i.read])(p7.items[0]), ['grant', 'נוספו 5 מודעות', 'no']) && p7.items.length === 5, p7?.items)
    await click('[data-bell-panel] [data-alert][data-kind="grant"][data-read="no"]', 600)
    check(`${t}: a tap on it opens "מודעות ונכסים", where 5 are left and the button writes again`, (await path()) === '/app/zone/listings' && (await sum('[data-quota-screen]')).left === 5 && (await page.$eval('[data-quota-screen] [data-act="quota-use"]', (b) => b.getAttribute('aria-disabled') === 'false')) && !(await has('[data-quota-screen] [data-quota-out]')) && (await bell()).unread === 0)
    await useOnce()
    await useOnce()
    await useOnce()
    check(`${t}: used down to 2 again: a new "נשארו 2 מודעות" (the second one, because the quota rose above 2 in between), and only one`, (await mine()).left === 2 && eq(await kinds(), ['low', 'grant', 'out', 'low', 'grant']) && (await bell()).unread === 1)

    // =============================================================== 7. what a browser already holds
    const oldPlan = { demo: true, step: 3, done: true, inputs: { annualIncome: 500000, avgCommission: 30000, meetingsPerDeal: 5, showingsPerMeeting: 4, recruitsPerYear: 4, workWeeks: 46 }, example: { meetingsPerDeal: true, showingsPerMeeting: false }, updatedAt: 5 }
    const oldEntries = [{ id: 'act-old-1', type: 'meeting', date: '2026-12-01', note: 'פגישה ראשונה', agentId: ME, demo: true, createdAt: 11 }]
    const oldMsgs = [{ id: 'msg-old-1', toAgentId: ME, text: 'הודעה ישנה מהמשרד', date: '2026-12-01', createdAt: 12, readAt: null, demo: true }]
    const oldMeetings = [{ id: 'mt-old-1', agentId: ME, type: 'client', date: '2026-12-10', start: '10:00', end: '11:00', place: 'כרמל', note: 'הערה', seriesId: null, byManager: false, loggedActivityId: null, demo: true, createdAt: 13 }]
    await write({ version: 5, demo: true, savedAt: 1, data: { role: 'agent', agents: AGENTS, modules: { plan: oldPlan, activity: { entries: oldEntries }, team: { plans: {}, messages: oldMsgs }, calendar: { meetings: oldMeetings }, dashboard: { kept: 7 } } } })
    await go('/app/zone/listings')
    check(`${t}: data of version 5 opens with no error, and the quota starts from the example (6 left)`, (await sum('[data-quota-screen]'))?.left === 6 && errors.length === 0, errors.slice(0, 2))
    await useOnce()
    const env = await stored()
    check(`${t}: it is carried to the version of today with the plan, the records, the messages and the meetings untouched, and whatever else was kept`, env?.version === SCHEMA_NOW && eq(env.data.modules.plan.inputs, oldPlan.inputs) && env.data.modules.plan.done === true && eq(env.data.modules.activity.entries, oldEntries) && eq(env.data.modules.team.messages, oldMsgs) && eq(env.data.modules.calendar.meetings, oldMeetings) && env.data.modules.dashboard?.kept === 7 && env.demo === true && Q.balanceOf(env.data.modules.adQuota.moves, ME).left === 5, env?.version)
    await go('/app/zone')
    await openBell()
    check(`${t}: the old message from the office is in the bell and on the home, as it was`, (await has('[data-note="msg-old-1"]')) && eq((await panel()).items.map((i) => i.kind).sort(), ['grant', 'message']))
    // a quota slot that is not a quota at all, and one with broken lines
    await write({ version: 6, demo: true, savedAt: 1, data: { role: 'agent', agents: AGENTS, modules: { adQuota: 'junk' } } })
    await go('/app/zone/listings')
    check(`${t}: a quota slot that cannot be read does not break the screen: the example is shown`, (await sum('[data-quota-screen]'))?.left === 6 && errors.length === 0)
    await write({ version: 6, demo: true, savedAt: 1, data: { role: 'agent', agents: AGENTS, modules: { adQuota: { moves: [{ id: 'g', agentId: ME, kind: 'grant', amount: 1, date: TODAY, by: 'manager', createdAt: 1 }, { id: 'u1', agentId: ME, kind: 'use', amount: 1, site: 'yad2', date: TODAY, note: PHONE, createdAt: 2 }, { id: 'u2', agentId: ME, kind: 'use', amount: 1, site: 'yad2', date: TODAY, createdAt: 3 }], alerts: [] } } } })
    await go('/app/zone/listings')
    check(`${t}: kept lines that would take the quota under 0 are not counted, and a kept phone number is not shown`, eq(((x) => [x.granted, x.used, x.left])(await sum('[data-quota-screen]')), [1, 1, 0]) && (await count('[data-quota-screen] [data-move]')) === 2 && !(await has('[data-quota-screen] [data-move-note]')) && !(await text('[data-quota-screen]')).includes(PHONE))

    check(`${t}: no service worker and no permission for notifications were asked for`, await page.evaluate(async () => (await navigator.serviceWorker?.getRegistrations?.())?.length === 0 && (typeof Notification === 'undefined' || Notification.permission === 'default')))
    check(`${t}: no errors in the page`, errors.length === 0, errors.slice(0, 3))
    await page.close()
  }
}

// ============================================================ the code itself
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const [math, screen, bellCode, css, store, schema, screens, shell] = ['src/zone/quota/quotaMath.ts', 'src/zone/quota/Quota.tsx', 'src/zone/quota/Bell.tsx', 'src/styles/zone-quota.css', 'src/zone/data/store.ts', 'src/zone/data/schema.ts', 'src/zone/ZoneScreens.tsx', 'src/zone/ZoneShell.tsx'].map(read)
check('code: the data has a version (6 since this prompt, raised by later ones), with a step that carries version 5 forward and touches only the quota\'s slot', /export const SCHEMA_VERSION = \d+\b/.test(schema) && /\n  5: \(old\) => \{\n    const modules = \{ \.\.\.\(old\?\.modules \?\? \{\}\) \}\n    modules\.adQuota = normalizeAdQuota\(modules\.adQuota\)\n    return \{ \.\.\.old, modules \}/.test(schema))
check('code: the quota and the alerts are kept through the zone\'s one data layer: no screen touches the storage by itself', [math, screen, bellCode].every((s) => !/localStorage|sessionStorage|indexedDB/.test(s)) && /zoneActions\.addQuotaMove/.test(screen) && /zoneActions\.markAlertRead/.test(bellCode) && /async addQuotaMove/.test(store) && /async markAlertRead/.test(store))
check('code: nothing is sent anywhere: no request, no address of a listings site, nothing published', [math, screen, bellCode].every((s) => !/fetch\(|XMLHttpRequest|sendBeacon|yad2\.co|madlan\.co|https?:\/\//.test(s)))
check('code: no push: no service worker, no keys, no permission for notifications', [math, screen, bellCode, store].every((s) => !/serviceWorker|PushManager|pushManager|VAPID|applicationServerKey|Notification\.|requestPermission/.test(s)))
check('code: nothing is taken from the CRM: the quota imports no client and no CRM file', [math, screen, bellCode].every((s) => !/from '[^']*(crm|client|lead)[^']*'/i.test(s)) && !/^import /m.test(math))
check('code: no prices and no packages in the quota', [math, screen, bellCode].every((s) => !/₪|[pP]rice|[pP]ayer|whoPays|[bB]undle/.test(s.replace(/\/\*[^]*?\*\//g, ''))))
check('code: the store says that the permissions are in the interface only and a real server must enforce them', /IMPORTANT, for the real server[^]*?really a manager[^]*?A real server must take the role from the signed-in\s+\*\s+account, enforce all of it on its own side/.test(store) && /IMPORTANT, for the real server/.test(screen))
check('code: the message from a manager is read from the team\'s slot, never copied into the alerts', /messagesTo\(team\.messages, CURRENT_BROKER_ID\)/.test(bellCode) && !/sendTeamMessage|markMessageRead/.test(bellCode) && !/message/.test(math.replace(/\/\*[^]*?\*\//g, '')))
check('code: both screens are wired, the agent has the bell and a manager keeps the old link', /screen\.id === 'listings'\) return <QuotaScreen \/>/.test(screens) && /screen\.id === 'quotas'\) return <QuotasScreen \/>/.test(screens) && /role === 'agent' \? \(\s*<ZoneBell \/>/.test(shell) && /to=\{`\$\{ZONE\}\/alerts`\}/.test(shell))
check('code: no content management, monthly report or listings sources were built here', [screen, bellCode, math].every((s) => !/LibraryBig|FileBarChart|sources/.test(s)))
check('code: no dashes in the words of the quota files', [screen, bellCode, math].every((s) => !/[–—]/.test(s)))
check('code: the motion is switched off for whoever asks for less of it', /prefers-reduced-motion: reduce/.test(css))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await browser.close().catch(() => {})
process.exit(failed ? 1 : 0)
