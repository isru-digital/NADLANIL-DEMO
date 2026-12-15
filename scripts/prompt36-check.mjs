// Prompt 36 (Itzik 11.12.2026): publishing only after a press, and the fee of a rental.
// 1. A property of the regular form is kept in the CRM and goes up only after "פרסום בקהילה" and the confirm.
// 2. In a rental the fee is a part of one month (half a month at most), said "שת"פ: חצי חודש"; a sale keeps its percent.
// 3. The fee's tag is one gold tag everywhere (feed, CRM card, property's page): no red and no orange, readable day and night.
// Usage: node scripts/prompt36-check.mjs [outDir]     (BASE_GREEN overrides the address)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { pickHood } from './pick-hood.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-36'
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
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) + ']'}`
  results.push(line)
  if (!ok) console.error(line)
}
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'
const STATE = 'brokers-demo-state-v5'

/** the contrast of an element's text against the backgrounds under it (WCAG ratio); a gradient counts as its worst stop */
const contrastOf = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const rgb = (c) => {
      const m = c.match(/color\(srgb ([^)]+)\)/)
      if (m) {
        const p = m[1].split(/[ /]+/).filter(Boolean).map(Number)
        return [p[0] * 255, p[1] * 255, p[2] * 255, p[3] ?? 1]
      }
      return (c.match(/[\d.]+/g) ?? []).map(Number)
    }
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const chain = []
    for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n))
    let bgs = [[255, 255, 255]]
    for (const st of chain) {
      const stops = (st.backgroundImage.match(/rgba?\([^)]+\)/g) ?? []).map(rgb)
      if (stops.length) {
        bgs = stops.map(([r, g, b, a = 1]) => [r * a + bgs[0][0] * (1 - a), g * a + bgs[0][1] * (1 - a), b * a + bgs[0][2] * (1 - a)])
        continue
      }
      const [r, g, b, a = 1] = rgb(st.backgroundColor)
      if (st.backgroundColor === 'transparent' || a === 0) continue
      bgs = bgs.map((bg) => [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)])
    }
    const [r, g, b, a = 1] = rgb(getComputedStyle(el).color)
    return Math.min(
      ...bgs.map((bg) => {
        const fg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]
        const [x, y] = [lum(fg), lum(bg)].sort((p, q) => q - p)
        return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100
      }),
    )
  }, sel)


let once = false
for (const [t, vp, mode] of [
  ['phone day', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, 'day'],
  ['phone night', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, 'night'],
  ['desktop day', { width: 1440, height: 900 }, 'day'],
]) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  const outside = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (r.method() !== 'GET' && !/^(data|blob):/.test(u.protocol)) outside.push(`${r.method()} ${u.host}${u.pathname}`)
  })
  await page.setViewport(vp)
  await page.goto(green + '/', { waitUntil: 'load' })
  await page.evaluate(
    (m, p) => {
      localStorage.clear()
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-preview-v1', p)
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 }))
      localStorage.setItem('nadlanup-member-v1', 'community')
      localStorage.setItem('nadlanup-map-flat', '1')
    },
    mode,
    PREVIEW,
  )
  const go = async (p, ms = 1000) => {
    await page.goto(green + p, { waitUntil: 'networkidle0' })
    await wait(ms)
  }
  const tap = async (sel, ms = 250) => {
    await page.waitForSelector(sel, { timeout: 12000 })
    await page.$eval(sel, (b) => b.click())
    await wait(ms)
  }
  const type_ = async (sel, v) => {
    await page.$eval(sel, (el) => {
      el.scrollIntoView({ block: 'center' })
      el.focus()
      el.select()
    })
    await page.keyboard.press('Backspace')
    await page.keyboard.type(v)
    await wait(150)
  }
  const state = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), STATE)
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)

  const text = (sel) => page.evaluate((s) => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() ?? null, sel)
  const shot = (n) => page.screenshot({ path: `${out}/${t.replace(' ', '-')}-${n}.png` })
  const closeMatch = async () => {
    await page.waitForSelector('[data-act="close-match"]', { timeout: 3000 }).catch(() => {})
    await page.$eval('[data-act="close-match"]', (b) => b.click()).catch(() => {})
    await wait(500)
  }
  const mine = async (id) => (await state()).items.filter((i) => i.sourceId === id)
  /** a tag's colours: its ground, its words, its border, and how far each is from red or orange */
  const tagLook = (sel) =>
    page.evaluate((s) => {
      const el = document.querySelector(s)
      if (!el) return null
      const st = getComputedStyle(el)
      const rgb = (c) => (c.match(/[\d.]+/g) ?? []).map(Number)
      // red or orange: much more red than green and blue, and saturated (cream and gold are red > green > blue, close together)
      const hot = ([r, g, b]) => r > 140 && r - g > 70 && r - b > 70
      const looks = [st.backgroundColor, st.color, st.borderTopColor].map(rgb)
      return { bg: st.backgroundColor, color: st.color, border: st.borderTopColor, width: st.borderTopWidth, hot: looks.some(hot), ico: !!el.querySelector('svg.coop-ico'), text: el.innerText.replace(/\s+/g, ' ').trim() }
    }, sel)
  const newCard = async () => {
    await go('/app/crm?v=properties')
    await tap('[data-act="new-card"]', 700)
    await tap('.ga [data-cat="home"]', 450)
    await tap('.ga .pf-kind[data-kind="דירה"]')
  }
  const looks = []

  // ---------------------------------------------------------------- 1. the regular form does not publish by itself
  await newCard()
  await pickHood(page)
  await type_('.ga [data-f="sqm"]', '95')
  await type_('.ga [data-f="price"]', '2650000')
  await tap('.ga [data-slider="coop"] [data-step="more"]')
  await tap('.ga .ga-go', 1500)
  let s = await state()
  const sale = s.crm[0]
  check(`${t}: a property of the regular form is saved in the CRM, with its fee`, sale.kind === 'property' && sale.coopPct === 0.5 && sale.deal === 'sale', sale)
  await go('/app/community', 1500)
  await go('/app/crm?v=properties', 1500)
  check(`${t}: it does not go up by itself, also after the community, the board and a reload`, (await mine(sale.id)).length === 0 && !(await state()).publishedIds[sale.id])
  const note = await text('[data-note="auto-publish"]')
  check(`${t}: the line above the board says a property goes up only after "פרסום בקהילה"`, !!note && note.includes('רק אחרי לחיצה על "פרסום בקהילה"') && !note.includes('אוטומטית'), note)
  const crmSale = tagLook(`[data-card="${sale.id}"] .coop-badge`)
  const cs = await crmSale
  check(`${t}: a sale's fee on the CRM card is still a percent`, cs?.text === 'עמלת שת"פ 0.5%', cs)
  looks.push(['CRM card, sale', cs, await contrastOf(page, `[data-card="${sale.id}"] .coop-badge`)])
  await tap(`[data-card="${sale.id}"] .kan-publish`, 900)
  check(`${t}: "פרסום בקהילה" opens the window and publishes nothing yet`, !!(await page.$('.publish-preview')) && (await mine(sale.id)).length === 0)
  await page.evaluate(() => [...document.querySelectorAll('.modal-foot .btn-gold')].find((b) => b.textContent.includes('אישור ופרסום')).click())
  await wait(2200)
  const sp = await mine(sale.id)
  check(`${t}: after the confirm it is in the community, once, full`, sp.length === 1 && sp[0].topicId === 'coop' && sp[0].property.kind === 'דירה' && sp[0].property.sqm === 95 && sp[0].property.coopPct === 0.5, sp)
  check(`${t}: the post has no name of a client and no phone`, !JSON.stringify(sp[0]).includes('בעל הנכס') && !/0\d{1,2}-?\d{3}-?\d{4}/.test([sp[0].title, sp[0].body, sp[0].desc].join(' ')), sp[0])
  await closeMatch()

  // ---------------------------------------------------------------- 2. a rental's fee is a part of one month
  await newCard()
  await tap('.ga [data-deal="sale"]')
  for (let i = 0; i < 6; i++) await tap('.ga [data-slider="coop"] [data-step="more"]', 80)
  const pct = await text('.ga [data-coop-show]')
  await tap('.ga [data-deal="rent"]', 400)
  const f = await page.evaluate(() => {
    const c = document.querySelector('.ga [data-f="coop"]')
    return {
      unit: c?.dataset.coopUnit,
      slider: !!c?.querySelector('[data-slider]'),
      months: [...(c?.querySelectorAll('[data-month]') ?? [])].map((b) => Number(b.dataset.month)),
      words: [...(c?.querySelectorAll('[data-month]') ?? [])].map((b) => b.textContent.trim()),
      show: c?.querySelector('[data-coop-show]')?.textContent.trim(),
      line: c?.querySelector('[data-coop-line]')?.textContent.trim(),
      pressed: c?.querySelectorAll('[aria-pressed="true"]').length,
      tall: Math.min(...[...(c?.querySelectorAll('[data-month]') ?? [])].map((b) => b.getBoundingClientRect().height)),
    }
  })
  check(`${t}: in a rental the fee is picked in parts of a month, no percent slider`, f.unit === 'month' && !f.slider && f.words.join('|') === 'שת"פ מלא|רבע חודש|חצי חודש', f)
  check(`${t}: and never more than half a month`, f.months.length === 3 && Math.max(...f.months) === 0.5, f.months)
  check(`${t}: a percent chosen for a sale is not taken as a part of a month`, pct === '0.75%' && f.show === 'בוחרים חלק מחודש' && f.pressed === 0, { pct, f })
  check(`${t}: the fee's line in a rental speaks of a renter, not "קונה"`, !!f.line && f.line.includes('שוכר') && !f.line.includes('קונה'), f.line)
  check(`${t}: the month buttons are big enough for a thumb`, f.tall >= 44, f.tall)
  await pickHood(page)
  await type_('.ga [data-f="price"]', '6500')
  await tap('.ga .ga-go', 900)
  check(`${t}: with no part of a month chosen, the rental is not saved and the field says so`, !!(await text('[data-err="coop"]')) && (await state()).crm[0].id === sale.id)
  await tap('.ga [data-month="0.5"]', 300)
  const chosen = { show: await text('.ga [data-coop-show]'), line: await text('.ga [data-coop-line]') }
  check(`${t}: half a month is said in words, and in shekels of one month`, chosen.show === 'חצי חודש' && chosen.line === 'בשכירות של 6,500 ₪ לחודש זה בערך 3,250 ₪', chosen)
  await page.$eval('.ga [data-f="coop"]', (e) => e.scrollIntoView({ block: 'center' }))
  await shot('rent-fee')
  await tap('.ga .ga-go', 1500)
  s = await state()
  const rent = s.crm[0]
  check(`${t}: the rental is saved with half a month`, rent.deal === 'rent' && rent.coopPct === 0.5 && rent.price === 6500 && (await mine(rent.id)).length === 0, rent)
  const cr = await tagLook(`[data-card="${rent.id}"] .coop-badge`)
  check(`${t}: the CRM card says "שת"פ: חצי חודש", not a percent`, cr?.text === 'שת"פ: חצי חודש', cr)
  looks.push(['CRM card, rent', cr, await contrastOf(page, `[data-card="${rent.id}"] .coop-badge`)])
  await page.$eval(`[data-card="${rent.id}"]`, (e) => e.scrollIntoView({ block: 'center' }))
  await shot('crm-card')
  await tap(`[data-card="${rent.id}"] .kan-publish`, 900)
  const win = await page.evaluate(() => {
    const c = document.querySelector('.modal [data-f="coop"]')
    return { unit: c?.dataset.coopUnit, on: c?.querySelector('[aria-pressed="true"]')?.dataset.month, body: document.querySelector('.publish-desc')?.value ?? '' }
  })
  check(`${t}: the publish window keeps half a month, and its text speaks of a renter`, win.unit === 'month' && win.on === '0.5' && win.body.includes('שוכר') && !win.body.includes('קונה'), win)
  await page.evaluate(() => [...document.querySelectorAll('.modal-foot .btn-gold')].find((b) => b.textContent.includes('אישור ופרסום')).click())
  await wait(2200)
  const rp = (await mine(rent.id))[0]
  check(`${t}: the rental goes up with half a month`, rp?.property.deal === 'rent' && rp?.property.coopPct === 0.5, rp)
  await closeMatch()

  // ---------------------------------------------------------------- 3. the tag: the same gold everywhere
  await go(`/app/community?topic=coop&item=${rp.id}`, 1800)
  await page.$eval(`#ci-${rp.id}`, (e) => e.scrollIntoView({ block: 'center' })).catch(() => {})
  await wait(400)
  const feed = await tagLook(`#ci-${rp.id} .coop-badge`)
  check(`${t}: the feed says "שת"פ: חצי חודש"`, feed?.text === 'שת"פ: חצי חודש', feed)
  looks.push(['feed, rent', feed, await contrastOf(page, `#ci-${rp.id} .coop-badge`)])
  await shot('feed')
  const sf = await tagLook(`#ci-${sp[0].id} .coop-badge`)
  check(`${t}: and a sale's post still a percent`, sf?.text === 'עמלת שת"פ 0.5%', sf)
  await go(`/app/property/${rp.id}`, 1500)
  const pp = await tagLook('.coop-badge')
  const line = await text('[data-coop-line]')
  check(`${t}: the property's page says it too, with one month's shekels`, pp?.text === 'שת"פ: חצי חודש' && line === 'שת"פ: חצי חודש, בערך 3,250 ₪', { pp, line })
  looks.push(["property's page", pp, await contrastOf(page, '.coop-badge')])
  const ppIco = await page.$eval('[data-coop-line] svg', (e) => getComputedStyle(e).color)
  await shot('property-page')
  const sample = await go('/app/community?topic=coop', 1500).then(() => tagLook('.coop-badge.is-full'))
  if (sample) looks.push(['"שת"פ מלא"', sample, await contrastOf(page, '.coop-badge.is-full')])
  const bgs = new Set(looks.map(([, l]) => l?.bg))
  check(`${t}: no red and no orange in any fee tag (CRM, feed, property's page, "שת"פ מלא")`, looks.every(([, l]) => l && !l.hot) && !/rgb\((1[5-9]\d|2\d\d), ?(\d{1,2}), ?(\d{1,2})\)/.test(ppIco), looks.map(([w, l]) => [w, l?.bg, l?.color, l?.border]))
  check(`${t}: every fee tag is one look: cream ground, a thin gold border, a handshake`, bgs.size === 1 && looks.every(([, l]) => l.width === '1px' && l.ico && l.border !== l.bg), looks.map(([w, l]) => [w, l?.bg, l?.border, l?.width, l?.ico]))
  check(`${t}: the words of every fee tag read clearly (4.5 to 1 at least)`, looks.every(([, , c]) => c >= 4.5), looks.map(([w, , c]) => [w, c]))
  check(`${t}: nothing goes sideways`, (await sideways()) <= 0)

  if (!once) {
    once = true
    const r = await page.evaluate(async (base) => {
      const c = await import(`${base}/src/config/coop.ts`)
      return [c.coopFits(0.5, 'rent'), c.coopFits(0.75, 'rent'), c.coopFits(1, 'rent'), c.coopFits(0.75, 'sale'), c.coopShort(0.25, 'rent'), c.coopShekels(7000, 0.5, 'rent'), c.coopShekels(2650000, 0.5, 'sale')].join()
    }, green)
    check('the rules: half a month at most in a rental, a percent up to 1 in a sale, shekels of one month', r === 'true,false,false,true,רבע חודש,3500,13300', r)
  }
  check(`${t}: nothing was sent to a server`, outside.length === 0, outside)
  check(`${t}: no page errors`, errors.length === 0, errors)
  await ctx.close()
}

// ---------------------------------------------------------------- the code
const BASE = '1eab64b'
const run = (c) => execSync(c, { encoding: 'utf8' })
const src_ = (f) => readFileSync(f, 'utf8')
check('code: no red left in the fee tag', !/c62828|#d32f2f|orange/i.test(src_('src/styles/post-form.css').split('.coop-badge {')[1].split('/* Chrome')[0]))
const all = run(`git diff --name-only ${BASE} 7cf9347`).split('\n').concat(run(`git diff --name-only --diff-filter=A ${BASE} 7cf9347`).split('\n')).filter(Boolean)
check('code: nothing in the server, D1, yad2.ts, the yad2-import check or the agent area is touched', !all.some((f) => /^server\/|yad2\.ts$|yad2-import-check|^src\/agent\/(?!AgentPage\.tsx$)/.test(f)) /* prompt 37 redesigned AgentPage.tsx */, all)
check('code: no file was deleted', run(`git diff --name-only --diff-filter=D ${BASE}`).trim() === '')
const added = run(`git diff -U0 ${BASE} -- src`).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
check('code: no dashes in what was added, and "סוכן" only in the office pages and the agent area: it is in the agent area, and not in the community, the CRM, the owner pages or the shared parts (the rule since prompt 45)', !added.some((l) => /[\u2013\u2014]/.test(l)) && execSync('git grep -l "סוכן" -- src/community src/crm src/owner src/green src/components src/layout src/templates src/data src/lib src/agent/AgentArea.tsx', { encoding: 'utf8' }).trim() === 'src/agent/AgentArea.tsx', added.filter((l) => /[\u2013\u2014]/.test(l)).slice(0, 3))

await browser.close()
console.log(results.join('\n'))
const fails = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - fails} passed, ${fails} failed`)
console.log(fails ? `\n${fails} FAILED` : '\nALL CHECKS PASSED')
process.exit(fails ? 1 : 0)
