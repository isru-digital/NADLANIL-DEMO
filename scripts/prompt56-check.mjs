// פרומפט 56: מחיר מלא בכל מקום, ומחיר שרואים כבר בפיד.
// הבדיקה עוברת על מסכי האתר בטלפון (390) ובמחשב (1440) ומוודאת שאין מחיר מקוצר ("2.1 מ' ₪", "850 א' ₪", "2.1 מיליון"),
// שכל מחיר יושב בשורה אחת, ששכירות נאמרת "לחודש", ושבכל פוסט של נכס בפיד המחיר המלא בולט בין הכותרת לפרטים.
// פוסט בלי מחיר לא מציג מחיר וגם לא 0. לא נבדקים, כי הם לא מחיר של נכס: תוויות הטווחים במסנן ("2 עד 4 מיליון") ושורת העזר בזמן הקלדה.
// הרצה: node scripts/prompt56-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-56'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const wait = (ms) => settle(() => browser, ms)
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail).slice(0, 700) + ']'}`)
}
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'
const STATE = 'brokers-demo-state-v5'

const open = async (vp, mode, member) => {
  const page = await browser.newPage()
  await page.setViewport(vp)
  await page.evaluateOnNewDocument(
    (m, p, who) => {
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-preview-v1', p)
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 }))
      localStorage.setItem('nadlanup-member-v1', who)
    },
    mode,
    PREVIEW,
    member,
  )
  return page
}
const go = async (page, path) => {
  await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 40, { timeout: 30000 })
  await wait(1500)
}

/** every price in sight: the short ones, and the full ones that broke into two lines */
const scan = (page) =>
  page.evaluate(() => {
    const SHORT = /₪?\s?\d+(?:[.,]\d+)?\s?(?:מ['׳]|א['׳])(?=\s*(?:₪|$|[,.)]))|\d+(?:[.,]\d+)?\s?(?:מיליון|מליון|אלף)/g
    const FULL = /\d{1,3}(?:,\d{3})+\s₪(?:\sלחודש)?/g
    const short = []
    const broken = []
    let full = 0
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement
      // the labels of the filter's ranges, and the words that help while a price is typed: not a price of a property
      if (!el || el.closest('script, style, .flt-bands, [data-price-say]')) continue
      if (!el.checkVisibility()) continue
      for (const m of n.data.matchAll(SHORT)) short.push(n.data.trim().slice(0, 80))
      for (const m of n.data.matchAll(FULL)) {
        full++
        const r = document.createRange()
        r.setStart(n, m.index)
        r.setEnd(n, m.index + m[0].length)
        const tops = [...r.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round(x.top))
        if (tops.length && Math.max(...tops) - Math.min(...tops) > 6) broken.push(`${m[0]} in <${el.tagName} ${el.className}>`)
      }
    }
    return { short: [...new Set(short)], broken: [...new Set(broken)], full, wide: document.documentElement.scrollWidth - innerWidth }
  })

const SCREENS = { phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, desktop: { width: 1440, height: 900 } }
const BUYER = '/n/p?' + new URLSearchParams({ t: 'פנטהאוז', c: 'תל אביב', p: '9450000', r: '5' })
// [a name, the address, must it show a full price]
const PAGES = [
  ['home', '/', true],
  ['the community page', '/kehila', false],
  ['the feed', '/app/community', true],
  ['properties in the feed', '/app/community?topic=coop', true],
  ['buyers in the feed', '/app/community?topic=seeking', true],
  ['the properties of the CRM', '/app/crm?v=properties', true],
  ['the clients of the CRM', '/app/crm', true],
  ['the page a client gets', BUYER, true],
  ['the landing page', '/b/demo', true],
  ['the digital folder', '/f/demo', true],
  ["an agent's page", '/agent/maya-landau', false],
]
const OFFICE = ['/app', '/app/office', ...['leads', 'report', 'pitch', 'growth', 'deal', 'assistant', 'benefits', 'badge', 'agent'].map((x) => `/app/office/${x}`)]

for (const [d, vp] of Object.entries(SCREENS)) {
  const page = await open(vp, 'day', 'community')
  for (const [name, path, must] of PAGES) {
    await go(page, path)
    const g = await scan(page)
    check(`${d}, ${name}: no price is shortened`, g.short.length === 0, g.short)
    if (must) check(`${d}, ${name}: the prices are there, in full`, g.full > 0, g)
    check(`${d}, ${name}: every price sits in one line, and nothing scrolls sideways`, g.broken.length === 0 && g.wide <= 0, [g.broken, g.wide])
  }

  // ---- a property's own page, a rent, and a client's card
  await go(page, '/app/community?topic=coop')
  const some = await page.evaluate((k) => {
    const list = JSON.parse(localStorage.getItem(k)).items.filter((i) => i.property)
    return { sale: list.find((i) => i.property.deal !== 'rent')?.id, rent: list.find((i) => i.property.deal === 'rent')?.id }
  }, STATE)
  for (const [kind, id] of Object.entries(some)) {
    await go(page, `/app/property/${id}`)
    const price = await page.evaluate(() => document.querySelector('.pp-price strong')?.textContent)
    const g = await scan(page)
    check(`${d}, the page of a ${kind}: the price is in full${kind === 'rent' ? ' and "לחודש"' : ''}`, (kind === 'rent' ? /^\d{1,3}(,\d{3})+ ₪ לחודש$/ : /^\d{1,3}(,\d{3})+ ₪$/).test(price ?? ''), price)
    check(`${d}, the page of a ${kind}: nothing shortened, nothing broken`, !g.short.length && !g.broken.length && g.wide <= 0, g)
  }

  // ---- the windows: a client's card, a new client, a property sent to a client, and my properties to publish
  const WINDOWS = [
    ["a client's card", '/app/crm', '.ct-table tr[data-id="k1"]', true],
    ['a new client', '/app/crm', '[data-act="new-client"]', true],
    ['a property sent to a client', '/app/crm?v=properties', '[data-card="c1"] [data-act="send-to-buyer"]', true],
    ['a property edited', '/app/crm?v=properties', '[data-card="c1"] [data-act="edit-property"]', false],
  ]
  for (const [name, path, sel, must] of WINDOWS) {
    await go(page, path)
    const before = await page.evaluate(() => document.querySelectorAll('[role="dialog"]').length)
    await page.evaluate((x) => document.querySelector(x)?.click(), sel)
    await wait(1200)
    const opened = await page.evaluate(() => document.querySelectorAll('[role="dialog"]').length)
    const g = await scan(page)
    check(`${d}, the window of ${name}: it is open`, opened > before, [before, opened])
    check(`${d}, the window of ${name}: no shortened price and none broken`, !g.short.length && !g.broken.length && (!must || g.full > 0), g)
    await page.screenshot({ path: `${out}/${d}-window-${WINDOWS.findIndex((x) => x[0] === name) + 1}.png` })
  }
  await page.close().catch(() => {})

  // ---- the office member's screens
  const office = await open(vp, 'day', 'office')
  for (const path of OFFICE) {
    await go(office, path)
    const g = await scan(office)
    check(`${d}, office ${path}: no shortened price and none broken`, !g.short.length && !g.broken.length, g)
  }
  await office.close().catch(() => {})
}

// ================================================================= the price in the feed
for (const [d, vp] of Object.entries(SCREENS))
  for (const mode of ['day', 'night']) {
    const t = `${d}, ${mode}`
    const page = await open(vp, mode, 'community')
    await go(page, '/app/community?topic=coop')
    // one post with no price at all, put first; and a long price, the widest there is
    const ids = await page.evaluate((k) => {
      const s = JSON.parse(localStorage.getItem(k))
      const list = s.items.filter((i) => i.property && i.property.deal !== 'rent')
      list[0].property.price = 0
      list[1].property.price = 125500000
      localStorage.setItem(k, JSON.stringify(s))
      return [list[0].id, list[1].id]
    }, STATE)
    await go(page, '/app/community?topic=coop')
    // the list grows while it is scrolled
    for (let i = 0; i < 8; i++) {
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
      await wait(350)
    }
    const posts = await page.evaluate(() => {
      const lum = (c) => {
        const [r, g, b] = c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const nums = (c) => (c.match(/[\d.]+/g) ?? []).map(Number)
      const ground = (el) => {
        const over = []
        for (let x = el; x; x = x.parentElement) {
          const c = nums(getComputedStyle(x).backgroundColor)
          if (c.length < 3) continue
          over.push([...c.slice(0, 3), c[3] ?? 1])
          if ((c[3] ?? 1) === 1) break
        }
        return over.reverse().reduce((under, [r, g, b, a]) => [r, g, b].map((v, i) => v * a + under[i] * (1 - a)), [255, 255, 255])
      }
      return [...document.querySelectorAll('.fb-prop')].map((p) => {
        const s = p.querySelector('.fb-facts > strong')
        const kind = p.querySelector('.fb-facts > .fb-kind').getBoundingClientRect()
        const h = p.querySelector('h3').getBoundingClientRect()
        const base = { id: p.closest('[id^="ci-"]')?.id.slice(3), text: s?.textContent ?? null, zero: /(^|\s)0 ₪/.test(p.innerText), rent: !!p.querySelector('.fb-deal') }
        if (!s) return base
        const r = s.getBoundingClientRect()
        const c = getComputedStyle(s)
        const fg = lum(nums(c.color).slice(0, 3))
        const bg = lum(ground(s))
        const range = document.createRange()
        range.selectNodeContents(s)
        const w = range.getBoundingClientRect()
        return { ...base, between: r.top >= h.bottom - 1 && r.bottom <= kind.top + 1, one: w.height < parseFloat(c.fontSize) * 1.7, inside: w.left >= 0 && w.right <= innerWidth, size: parseFloat(c.fontSize), weight: +c.fontWeight, title: parseFloat(getComputedStyle(p.querySelector('h3')).fontSize), color: c.color, contrast: +((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)).toFixed(2) }
      })
    })
    const priced = posts.filter((p) => p.id !== ids[0])
    const empty = posts.find((p) => p.id === ids[0])
    check(`${t}: the feed shows properties, and every one of them has its price`, priced.length >= 8 && priced.every((p) => p.text), priced.filter((p) => !p.text))
    check(`${t}: the price is in full, and a rent says "לחודש"`, priced.every((p) => (p.rent ? /^\d{1,3}(,\d{3})+ ₪ לחודש$/ : /^\d{1,3}(,\d{3})+ ₪$/).test(p.text)) && priced.some((p) => p.rent), priced.map((p) => p.text))
    check(`${t}: it stands between the title and the facts, in one line, even 125,500,000 ₪`, priced.every((p) => p.between && p.one && p.inside) && priced.some((p) => p.text === '125,500,000 ₪'), priced.filter((p) => !(p.between && p.one && p.inside)))
    check(`${t}: it stands out: 22 or more, bold`, priced.every((p) => p.size >= 22 && p.weight >= 700), priced[0])
    check(`${t}: the same style in every post`, new Set(priced.map((p) => [p.size, p.weight, p.color].join())).size === 1, [...new Set(priced.map((p) => [p.size, p.weight, p.color].join()))])
    check(`${t}: it reads well on its ground (4.5:1 or more)`, priced.every((p) => p.contrast >= 4.5), Math.min(...priced.map((p) => p.contrast)))
    check(`${t}: a post with no price shows none, and no 0 either`, !!empty && empty.text === null && !empty.zero, empty)
    await page.evaluate((id) => document.getElementById(`ci-${id}`)?.scrollIntoView({ block: 'center' }), priced[1].id)
    await wait(900)
    await page.screenshot({ path: `${out}/${d}-${mode}-feed.png` })
    if (d === 'phone') {
      await go(page, '/app/crm?v=properties')
      const card = await page.evaluate(() => {
        const c = document.querySelector('[data-card="c1"]')
        c.scrollIntoView({ block: 'center' })
        return c.querySelector('.kan-price strong').textContent
      })
      check(`${t}: the CRM's card says 9,450,000 ₪`, card === '9,450,000 ₪', card)
      await wait(700)
      await page.screenshot({ path: `${out}/${d}-${mode}-crm.png` })
    }
    await page.close().catch(() => {})
  }

// ================================================================= the code
const demo = readFileSync('src/data/demo.ts', 'utf8')
check('code: one function writes every price, and the short name is the same function', /export const formatPriceShort = formatPrice\b/.test(demo) && !/toFixed\(2\)\.replace\(\/0\$\//.test(demo))

console.log(`\n${passed} passed, ${failed} failed\n${failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED'}`)
await closeSafely(browser).catch(() => {})
process.exit(failed ? 1 : 0)
