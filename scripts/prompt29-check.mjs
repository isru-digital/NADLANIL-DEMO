// Prompt 29 (Itzik 8.12.2026, from Ofek's screenshot): the message after "הקפצה" in "הנכסים הקיימים שלי" could not be
// read (dark words on a dark pill) and it lay over the last row of the list (the last property's price).
// On a computer and on a phone (390px), by day and by night, in the clean demo:
// 1. the message reads: its words against its own pill are 4.5:1 or more. It is the one shared message of the site
//    (the Toaster), fixed in one place, so every screen that shows a message gets it.
// 2. it covers nothing: with the list scrolled to its end, the last row and its price stay clear above the message.
// 3. its words are short and right ("הנכס הוקפץ לראש הפיד"), with a check mark, and it goes by itself after a few seconds.
// Display only: nothing is sent to a server, nothing sideways on a phone, no page errors.
// Usage: node scripts/prompt29-check.mjs [outDir]     (BASE_GREEN overrides the address)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-29'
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
const HOUR = 3600e3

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
    const openPicker = async () => {
      await page.waitForSelector('[data-act="pick-property"]', { visible: true, timeout: 8000 })
      await page.$eval('[data-act="pick-property"]', (b) => b.click())
      await page.waitForSelector('[data-picker="property"] .pk-list', { visible: true, timeout: 8000 })
      await wait(600)
    }

    // one of my properties is in the community, published more than a day ago, so "הקפצה" is ready on its row
    await go('/app/community?topic=coop')
    await openPicker()
    const lastId = await page.$eval('[data-picker="property"] .pk-list > li:last-child [data-pick]', (b) => b.dataset.pick)
    await page.$eval('[data-picker="property"] .pk-list > li:last-child [data-pick]', (b) => b.click())
    await wait(1200)
    await page.evaluate((h) => {
      const s = JSON.parse(localStorage.getItem('brokers-demo-state-v5'))
      s.items = s.items.map((it) => (it.authorId === 'b1' && it.sourceId ? { ...it, at: Date.now() - h, fresh: false } : it))
      localStorage.setItem('brokers-demo-state-v5', JSON.stringify(s))
    }, 26 * HOUR)
    await go('/app/community?topic=coop', 900)
    await openPicker()
    const BUMP = `[data-picker="property"] [data-pick="${lastId}"] [data-act="bump"]`
    const ready = await page.$eval(BUMP, (b) => b.dataset.ready).catch(() => null)
    check(`${t}: the last row of "הנכסים הקיימים שלי" is published and its "הקפצה" is ready`, ready === '1', { lastId, ready })

    // the list scrolled to its very end, as in Ofek's screenshot
    await page.evaluate(() => {
      const m = document.querySelector('.modal')
      m.scrollTop = m.scrollHeight
    })
    await wait(300)
    await page.$eval(BUMP, (b) => b.click())
    await wait(650)
    const g = await page.evaluate((id) => {
      const box = (el) => {
        const r = el.getBoundingClientRect()
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }
      }
      const toast = document.querySelector('.toast')
      const row = document.querySelector(`[data-picker="property"] [data-pick="${id}"]`)
      const price = row?.querySelector('.pk-text strong')
      const modal = document.querySelector('.modal')
      const tb = toast && box(toast)
      const hit = (el) => {
        const r = el.getBoundingClientRect()
        const x = r.left + r.width / 2
        const y = r.top + r.height / 2
        const at = document.elementFromPoint(x, y)
        return !!at && (el === at || el.contains(at))
      }
      return {
        text: toast?.textContent.trim() ?? null,
        icon: !!toast?.querySelector('svg'),
        live: toast?.closest('[aria-live]')?.getAttribute('aria-live') ?? null,
        toast: tb,
        row: row && box(row),
        price: price && { ...box(price), text: price.textContent.trim() },
        priceSeen: price ? hit(price) : false,
        // the message lets taps through (pointer-events: none), so for this one look it is made hittable for a moment
        toastOnTop: toast
          ? (() => {
              const w = toast.closest('.toast-wrap')
              w.style.pointerEvents = toast.style.pointerEvents = 'auto'
              const on = hit(toast)
              w.style.pointerEvents = toast.style.pointerEvents = ''
              return on
            })()
          : false,
        modal: box(modal),
        atEnd: Math.abs(modal.scrollHeight - modal.clientHeight - modal.scrollTop) <= 2,
        vw: innerWidth,
        vh: innerHeight,
      }
    }, lastId)
    check(`${t}: after "הקפצה" a message rises: "הנכס הוקפץ לראש הפיד", with a check mark, said politely to a screen reader`, g.text === 'הנכס הוקפץ לראש הפיד' && g.icon && g.live === 'polite', g)
    check(`${t}: the message is short (four words) and whole on the screen`, !!g.toast && g.text.split(/\s+/).length <= 4 && g.toast.top >= 0 && g.toast.bottom <= g.vh && g.toast.left >= 0 && g.toast.right <= g.vw, g)
    check(`${t}: the message is in front, nothing lies over it`, g.toastOnTop, g)
    const tc = await contrastOf(page, '.toast')
    check(`${t}: the message reads, its words against its own pill are 4.5:1 or more`, tc >= 4.5, tc)
    check(`${t}: the list is scrolled to its end`, g.atEnd, g)
    check(`${t}: the last row stays clear above the message, nothing of it under the message`, !!g.row && !!g.toast && g.row.bottom <= g.toast.top - 4, { row: g.row, toast: g.toast })
    check(`${t}: the last property's price is seen, not covered`, !!g.price && g.priceSeen && g.price.bottom <= g.toast.top && /\d/.test(g.price.text), g.price)
    await page.screenshot({ path: `${out}/${d}-${mode}-1-message.png` })
    const lifted = await page.evaluate(() => JSON.parse(localStorage.getItem('brokers-demo-state-v5')).items.filter((it) => it.authorId === 'b1' && it.sourceId && it.bumpedAt).length)
    check(`${t}: the property was lifted`, lifted === 1, lifted)

    // it goes by itself after a few seconds
    await wait(4300)
    const gone = await page.evaluate(() => !document.querySelector('.toast'))
    check(`${t}: the message goes by itself after a few seconds`, gone)

    // pressed again within the day: a message says when, and it reads too
    await page.$eval(BUMP, (b) => b.click())
    await wait(650)
    const again = await page.evaluate(() => document.querySelector('.toast')?.textContent.trim() ?? null)
    const ac = await contrastOf(page, '.toast')
    check(`${t}: pressed again, the message says when it will be possible, and reads (4.5:1 or more)`, again === 'אפשר להקפיץ שוב בעוד 24 שעות' && ac >= 4.5, { again, ac })

    // the same shared message on a page with no window open (the feed), reads too
    await page.keyboard.press('Escape')
    await wait(4200)
    await go('/app/community?topic=coop', 900)
    const mine = await page.$('.ci-list article [data-act="bump"]')
    if (mine) {
      await page.$eval('.ci-list article [data-act="bump"]', (b) => {
        b.scrollIntoView({ block: 'center' })
        b.click()
      })
      await wait(650)
      const f = await page.evaluate(() => document.querySelector('.toast')?.textContent.trim() ?? null)
      const fc = await contrastOf(page, '.toast')
      check(`${t}: on the feed the same message reads too (4.5:1 or more)`, !!f && fc >= 4.5, { f, fc })
    } else check(`${t}: on the feed my post has its "הקפצה"`, false)

    const side = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    check(`${t}: nothing sideways`, side <= 1, side)
    check(`${t}: no page errors`, errors.length === 0, errors)
    check(`${t}: nothing is sent to a server`, outside.length === 0, outside)
    await ctx.close()
  }
}

// ------------------------------------------------------------------ the code
const read = (p) => readFileSync(p, 'utf8')
const glob = read('src/styles/global.css')
const tg = read('src/styles/theme-green.css')
const pk = read('src/styles/publish-pickers.css')
const pp = read('src/community/PublishPickers.tsx')
const ui = read('src/components/ui.tsx')
check('code: one shared message for the site (the Toaster in ui.tsx), with its own text colour', /className="toast-wrap" aria-live="polite"/.test(ui) && /\.toast \{[^}]*color: #f2f4fa;/.test(glob))
check('code: the green theme sets the message by day and by night, in one place', /html\[data-theme='green'\] \.toast \{[^}]*color: #fff;/.test(tg) && /html\[data-theme='green'\]\[data-mode='night'\] \.toast \{[^}]*color: #0b2a1f;/.test(tg))
check('code: the list of my properties keeps room under its last row', /\.modal-body\.pk \{\s*padding-bottom: calc\(96px/.test(pk))
check('code: the words for a property, and the old words for anything else', /post\.property \? 'הנכס הוקפץ לראש הפיד' : 'הפוסט עלה לראש הפיד'/.test(pp))
const stamp = /toastTimer\.current = window\.setTimeout\(\(\) => setToastMessage\(null\), action \? (\d+) : (\d+)\)/.exec(read('src/store.tsx'))
check('code: the message goes by itself after 3 to 5 seconds, and one with a "ביטול" button stays 7', !!stamp && +stamp[2] >= 3000 && +stamp[2] <= 5000 && +stamp[1] === 7000, stamp?.slice(1))
const BASE = 'e9dfce5'
const changed = execSync(`git diff --name-only ${BASE} 4d28c58`, { encoding: 'utf8' }).split('\n').filter(Boolean)
const fresh = execSync(`git diff --name-only --diff-filter=A ${BASE} 4d28c58`, { encoding: 'utf8' }).split('\n').filter(Boolean)
const all = [...changed, ...fresh]
check('code: nothing in the server, D1, yad2.ts, the yad2-import check or the agent area is touched', !all.some((f) => /^server\/|yad2\.ts$|yad2-import-check|^src\/agent\/(?!AgentPage\.tsx$)/.test(f)) /* prompt 37 redesigned AgentPage.tsx */, all)
const deleted = execSync(`git diff --name-only --diff-filter=D ${BASE}`, { encoding: 'utf8' }).trim()
check('code: no file was deleted', deleted === '', deleted)
const added = execSync(`git diff -U0 ${BASE} -- src`, { encoding: 'utf8' }).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
check('code: no dashes in what was added, and "סוכן" only in the office pages and the agent area: it is in the agent area, and not in the community, the CRM, the owner pages or the shared parts (the rule since prompt 45)', !added.some((l) => /[\u2013\u2014]/.test(l)) && execSync('git grep -l "סוכן" -- src/community src/crm src/owner src/green src/components src/layout src/templates src/data src/lib src/agent/AgentArea.tsx', { encoding: 'utf8' }).trim() === 'src/agent/AgentArea.tsx', added.filter((l) => /[\u2013\u2014]/.test(l)))

await browser.close()
console.log(results.join('\n'))
const fails = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - fails} passed, ${fails} failed`)
console.log(fails ? `\n${fails} FAILED` : '\nALL CHECKS PASSED')
process.exit(fails ? 1 : 0)
