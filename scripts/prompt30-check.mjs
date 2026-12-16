// Prompt 30 (Itzik 8.12.2026, three small fixes from Ofek). On a computer and on a phone (390px), by day and by night:
// 1. the price in the property form is the size of the other fields of the form (not a big heavy box); the number
//    still reads (16px or more, 4.5:1 or more), stays left to right with its "₪" at the start of the box (the right).
// 2. "הצעת נכס לקונה": a renter's request lists only my properties for rent, a buyer's only the ones for sale. With
//    no property that fits the deal, the empty state that was there stays. (A CRM card has no deal: a monthly sum,
//    under 60,000, is a rent, as everywhere else in the site.)
// 3. a tap on a broker's name in a post opens the profile window over the feed: the page stays the community, and
//    closing the window leaves the feed at the very same place.
// Display only: nothing is sent to a server, nothing sideways on a phone, no page errors.
// Usage: node scripts/prompt30-check.mjs [outDir]     (BASE_GREEN overrides the address)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-30'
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

for (const dev of [
  { name: 'desktop', vp: { width: 1440, height: 900 } },
  { name: 'phone', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
]) {
  const d = dev.name
  for (const mode of ['day', 'night']) {
    const t = `${d} ${mode}`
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
    await page.setViewport(dev.vp)
    await page.emulateTimezone('Asia/Jerusalem')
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
    const go = async (p, ms = 1100) => {
      await page.goto(green + p, { waitUntil: 'networkidle0' })
      await wait(ms)
    }
    const shot = (n) => page.screenshot({ path: `${out}/${d}-${mode}-${n}.png` })

    // ============================================================ 1. the price field
    await go('/app/crm?v=properties', 800)
    await page.$eval('[data-act="new-card"]', (b) => b.click())
    await page.waitForSelector('.pf-amount', { visible: true, timeout: 8000 })
    await wait(500)
    await page.$eval('[data-f="price"]', (el) => {
      el.scrollIntoView({ block: 'center' })
      el.focus()
    })
    await page.type('[data-f="price"]', '12650000')
    await page.$eval('[data-f="price"]', (el) => el.blur())
    await wait(400)
    const pf = await page.evaluate(() => {
      const box = document.querySelector('.pf-amount')
      const inp = box.querySelector('.pf-amount-in')
      const cur = box.querySelector('.pf-cur')
      const others = [...document.querySelectorAll('.ga .input')].filter((e) => e.offsetParent && !e.closest('.pf-amount')).map((e) => e.getBoundingClientRect().height)
      const b = box.getBoundingClientRect()
      const c = cur.getBoundingClientRect()
      const ics = getComputedStyle(inp)
      // where the digits end: the input's text measured with its own font
      const cv = document.createElement('canvas').getContext('2d')
      cv.font = `${ics.fontWeight} ${ics.fontSize} ${ics.fontFamily}`
      const ir = inp.getBoundingClientRect()
      return {
        h: Math.round(b.height),
        others: others.map(Math.round),
        fs: parseFloat(ics.fontSize),
        cur: cur.textContent.trim(),
        curFs: parseFloat(getComputedStyle(cur).fontSize),
        dir: ics.direction,
        value: inp.value,
        fits: inp.scrollWidth <= inp.clientWidth + 1,
        curRight: c.left >= ir.right - 2,
        textW: Math.round(cv.measureText(inp.value).width),
        inW: Math.round(ir.width),
        radius: getComputedStyle(box).borderRadius,
        otherRadius: getComputedStyle(document.querySelector('.ga .input')).borderRadius,
        rtl: getComputedStyle(box).direction,
      }
    })
    const field = pf.others.length ? Math.max(...pf.others) : 0
    check(`${t}: the price box is the size of the other fields (${pf.h}px, the others ${field}px)`, field > 0 && Math.abs(pf.h - field) <= 4 && pf.radius === pf.otherRadius, pf)
    check(`${t}: the number is not big and heavy any more, and still reads (16px to 18px)`, pf.fs >= 16 && pf.fs <= 18 && pf.curFs <= 18, pf)
    check(`${t}: the number keeps its direction (left to right, "12,650,000") inside a right to left form`, pf.dir === 'ltr' && pf.rtl === 'rtl' && pf.value === '12,650,000', pf)
    check(`${t}: the "₪" is at the start of the box (the right), and the whole number fits`, pf.cur === '₪' && pf.curRight && pf.fits && pf.textW < pf.inW, pf)
    const pc = await contrastOf(page, '.pf-amount-in')
    check(`${t}: the number reads (${pc})`, pc >= 4.5, pc)
    await shot('1-price')

    // ============================================================ 2. "הצעת נכס לקונה", rent or sale
    const openOffer = async (id) => {
      await page.waitForSelector(`#ci-${id} [data-act="offer-property"]`, { timeout: 8000 })
      await page.$eval(`#ci-${id} [data-act="offer-property"]`, (b) => {
        b.scrollIntoView({ block: 'center' })
        b.click()
      })
      await page.waitForSelector(`[data-offer-window="${id}"]`, { visible: true, timeout: 8000 })
      await wait(600)
      return page.evaluate((i) => {
        const w = document.querySelector(`[data-offer-window="${i}"]`)
        return { rows: [...w.querySelectorAll('[data-offer]')].map((b) => ({ id: b.dataset.offer, text: b.innerText.replace(/\s+/g, ' ') })), empty: !!w.querySelector('[data-empty]'), emptyText: w.querySelector('[data-empty] b')?.textContent ?? '', need: w.querySelector('[data-need]')?.innerText.replace(/\s+/g, ' ') ?? '' }
      }, id)
    }
    const closeOffer = async () => {
      await page.keyboard.press('Escape')
      await wait(700)
    }
    // the clean demo: I have only properties for sale. A renter's request (s6) shows the empty state, as it was
    await go('/app/community', 1000)
    const r0 = await openOffer('s6')
    check(`${t}: a renter's request, and I have nothing for rent: no property for sale is listed, the empty state stays`, r0.rows.length === 0 && r0.empty && r0.emptyText === 'עדיין אין נכסים להשכרה שמתאימים לבקשה' && /לחודש/.test(r0.need), r0)
    await shot('2-rent-empty')
    await closeOffer()
    // a buyer's request (s1): only properties for sale
    const s0 = await openOffer('s1')
    check(`${t}: a buyer's request lists my properties for sale (${s0.rows.length})`, s0.rows.length >= 6 && !s0.rows.some((r) => /לחודש/.test(r.text)), s0.rows.map((r) => r.id))
    await closeOffer()
    // one of my CRM cards for rent (6,500 a month in Tel Aviv), written into this browser only
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('brokers-demo-state-v5'))
      const base = s.crm.find((c) => c.kind === 'property' && c.city === 'תל אביב')
      s.crm.push({ ...base, id: 'r30', title: 'דירת 3 חדרים להשכרה', rooms: '3', price: 6500, neighborhood: undefined })
      localStorage.setItem('brokers-demo-state-v5', JSON.stringify(s))
    })
    await go('/app/community', 1000)
    const r1 = await openOffer('s6')
    // it is not a full fit for this renter (the city fits, the rest not all), so it sits under the empty state, as before
    check(`${t}: a renter's request lists only my property for rent, none for sale`, r1.rows.length === 1 && r1.rows[0].id === 'r30' && /לחודש/.test(r1.rows[0].text), r1.rows)
    await shot('2-rent')
    await closeOffer()
    const s1 = await openOffer('s1')
    check(`${t}: a buyer's request does not list the property for rent`, s1.rows.length >= 6 && !s1.rows.some((r) => r.id === 'r30' || /לחודש/.test(r.text)), s1.rows.map((r) => r.id))
    await shot('2-sale')
    await closeOffer()

    // ============================================================ 3. the broker's name opens the profile in place
    await go('/app/community', 1300)
    const before = await page.evaluate(() => {
      const names = [...document.querySelectorAll('article.ci [data-act="author-profile"]')]
      const a = names[Math.min(5, names.length - 1)]
      a.scrollIntoView({ block: 'center' })
      return { name: a.textContent.trim(), id: a.closest('article').id }
    })
    // the page glides to the post: wait until it has stopped
    await wait(1800)
    const y0 = await page.evaluate(() => Math.round(scrollY))
    const top0 = await page.evaluate((id) => Math.round(document.getElementById(id).getBoundingClientRect().top), before.id)
    const path0 = await page.evaluate(() => location.pathname + location.search)
    await page.evaluate((id) => document.querySelector(`#${id} [data-act="author-profile"]`).click(), before.id)
    await page.waitForSelector('[role="dialog"]', { visible: true, timeout: 8000 }).catch(() => {})
    await wait(900)
    const prof = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]')
      return { path: location.pathname + location.search, title: dlg?.querySelector('h2, h3')?.textContent.trim(), text: dlg?.innerText.replace(/\s+/g, ' ') ?? '', list: !!document.querySelector('.filters, .results-bar'), feed: !!document.querySelector('article.ci') }
    })
    check(`${t}: a tap on the name opens that broker's profile`, prof.title === before.name && /אזור פעילות/.test(prof.text), { before, prof: { ...prof, text: prof.text.slice(0, 120) } })
    check(`${t}: behind it the page stays the community, not "רשימת המתווכים"`, prof.path === path0 && /\/app\/community$/.test(prof.path) && !prof.list && prof.feed, { path0, prof: prof.path, list: prof.list })
    check(`${t}: the profile has no phone number`, !/0\d{1,2}-?\d{7}/.test(prof.text))
    await shot('3-profile')
    await page.keyboard.press('Escape')
    await wait(1000)
    const after = await page.evaluate((id) => ({ path: location.pathname + location.search, dialog: !!document.querySelector('[role="dialog"]'), y: Math.round(scrollY), top: Math.round(document.getElementById(id).getBoundingClientRect().top) }), before.id)
    check(`${t}: closed, it is back at the same place in the feed (${y0} -> ${after.y}), the post where it was`, !after.dialog && after.path === path0 && Math.abs(after.y - y0) <= 2 && Math.abs(after.top - top0) <= 2, { y0, top0, after })
    // closed with its own button, the same
    await page.evaluate((id) => document.querySelector(`#${id} [data-act="author-profile"]`).click(), before.id)
    await page.waitForSelector('[role="dialog"]', { visible: true, timeout: 8000 }).catch(() => {})
    await wait(800)
    await page.evaluate(() => document.querySelector('[role="dialog"] [aria-label="סגירה"], [role="dialog"] .modal-close')?.click())
    await wait(1000)
    const after2 = await page.evaluate(() => ({ path: location.pathname + location.search, dialog: !!document.querySelector('[role="dialog"]'), y: Math.round(scrollY) }))
    check(`${t}: closed with its button, the same place too`, !after2.dialog && after2.path === path0 && Math.abs(after2.y - y0) <= 2, { y0, after2 })
    // the brokers page still opens a profile from its address
    await go('/app/brokers?profile=b8', 900)
    const direct = await page.evaluate(() => document.querySelector('[role="dialog"] h2, [role="dialog"] h3')?.textContent.trim() ?? null)
    check(`${t}: "רשימת המתווכים" still opens a profile from "?profile="`, !!direct, direct)

    const side = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    check(`${t}: nothing sideways`, side <= 1, side)
    check(`${t}: no page errors`, errors.length === 0, errors)
    check(`${t}: nothing is sent to a server`, outside.length === 0, outside)
    await ctx.close()
  }
}

// ------------------------------------------------------------------ the code
const read = (p) => readFileSync(p, 'utf8')
const css = read('src/styles/post-form.css')
const offer = read('src/community/OfferProperty.tsx')
const card = read('src/components/CommunityCard.tsx')
const prof = read('src/components/BrokerProfile.tsx')
const brokersPage = read('src/pages/Brokers.tsx')
check('code: the price box is set to the size of the fields (50px, 16px corners, a 17px number)', /prompt 30[\s\S]*\.pf-amount \{\s*min-height: 50px;[\s\S]*border-radius: 16px;[\s\S]*\.pf-amount-in \{\s*min-height: 46px;\s*font-size: 17px;/.test(css))
check('code: the offer window keeps only the deal of the request (rent or sale)', /const want = searchDeal\(search\)/.test(offer) && /\.filter\(\(post\) => post\.property\.deal === want\)/.test(offer) && /deal: dealOf\(post\.property!\)/.test(offer) && /RENT_UNDER = 60000/.test(read('src/config/deal.ts')))
check('code: one profile window, used by "רשימת המתווכים" and by the name on a post', /<BrokerProfile profile=\{profile\}/.test(brokersPage) && /<BrokerProfile profile=\{profileOpen \? author : null\}/.test(card) && /<Modal open=\{!!profile\}/.test(prof))
check('code: the name stops the move to another page and opens the window, a new tab still gets the address', /e\.preventDefault\(\)\s*setProfileOpen\(true\)/.test(card) && /e\.ctrlKey \|\| e\.metaKey/.test(card) && /\/app\/brokers\?profile=\$\{author\.id\}/.test(card))
const BASE = '4d28c58'
const changed = execSync(`git diff --name-only ${BASE} b3f1424`, { encoding: 'utf8' }).split('\n').filter(Boolean)
const fresh = execSync(`git diff --name-only --diff-filter=A ${BASE} b3f1424`, { encoding: 'utf8' }).split('\n').filter(Boolean)
const all = [...changed, ...fresh]
check('code: nothing in the server, D1, yad2.ts, the yad2-import check or the agent area is touched', !all.some((f) => /^server\/|yad2\.ts$|yad2-import-check|^src\/agent\/(?!AgentPage\.tsx$)/.test(f)) /* prompt 37 redesigned AgentPage.tsx */, all)
const deleted = execSync(`git diff --name-only --diff-filter=D ${BASE}`, { encoding: 'utf8' }).trim()
check('code: no file was deleted', deleted === '', deleted)
const added = execSync(`git diff -U0 ${BASE} -- src`, { encoding: 'utf8' }).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
const addedNew = fresh.filter((f) => f.startsWith('src/')).flatMap((f) => read(f).split('\n'))
check('code: no dashes in what was added, and "סוכן" only in the office pages and the agent area: it is in the agent area, and not in the community, the CRM, the owner pages or the shared parts (the rule since prompt 45)', ![...added, ...addedNew].some((l) => /[–—]/.test(l)) && execSync('git grep -l "סוכן" -- src/community src/crm src/owner src/green src/components src/layout src/templates src/data src/lib src/agent/AgentArea.tsx', { encoding: 'utf8' }).trim() === 'src/agent/AgentArea.tsx')

await browser.close()
console.log(results.join('\n'))
const fails = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - fails} passed, ${fails} failed`)
console.log(fails ? `\n${fails} FAILED` : '\nALL CHECKS PASSED')
process.exit(fails ? 1 : 0)
