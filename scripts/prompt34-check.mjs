// Prompt 34 (Itzik 10.12.2026): two fields for every property of the CRM, its size in square metres (a home too, not a
// must) and "מכירה או השכרה" (two buttons), and both reach the community: the post, the property's page, the filter and
// the matches. A property from before the field keeps the temporary 60,000 rule, and what is saved in the browser stays.
// Display only: nothing is sent to a server, nothing sideways on a phone, no page errors.
// Usage: node scripts/prompt34-check.mjs [outDir]     (BASE_GREEN overrides the address)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { publishSaved, closeMatch } from './publish-saved.mjs'
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { pickHood } from './pick-hood.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-34'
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


const OLD = { kind: 'property', area: 'חולון', city: 'חולון', rooms: '3', status: 'new', client: 'בעל הנכס', note: '', updated: 'אתמול' }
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
  const type = async (sel, v) => {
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

  // ---------------------------------------------------------------- what was saved before the field existed
  await go('/app/crm?v=properties')
  const s0 = (await state()) ?? { crm: [], items: [], publishedIds: {} }
  await page.evaluateOnNewDocument(
    (k, s, old) => {
      if (sessionStorage.getItem('seeded')) return
      sessionStorage.setItem('seeded', '1')
      s.crm = [{ ...old, id: 'old-rent', title: 'ישן בשכירות', price: 5200 }, { ...old, id: 'old-sale', title: 'ישן במכירה', price: 2200000 }, ...(s.crm ?? [])]
      s.publishedIds = { ...(s.publishedIds ?? {}), 'old-rent': 'coop' }
      s.items = [
        { id: 'old-post', sourceId: 'old-rent', topicId: 'coop', authorId: 'b1', city: 'חולון', time: 'אתמול', title: 'ישן בשכירות', body: '', likes: 0, comments: [], property: { area: 'חולון', rooms: '3', price: 5200, kind: 'דירה', group: 'home' } },
        ...(s.items ?? []),
      ]
      localStorage.setItem(k, JSON.stringify(s))
    },
    STATE,
    s0,
    OLD,
  )
  await go('/app/crm?v=properties', 1400)
  const board = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.kan-card')].map((c) => [c.querySelector('h3').textContent, c.querySelector('.kan-price').innerText.replace(/\s+/g, ' ')])))
  check(`${t}: an old card with no mark keeps the 60,000 rule: 5,200 is a rent by the month, 2,200,000 a sale`, /5,200 ₪ לחודש/.test(board['ישן בשכירות'] ?? '') && /2,200,000 ₪/.test(board['ישן במכירה'] ?? '') && !/לחודש/.test(board['ישן במכירה'] ?? ''), board)
  const s1 = await state()
  const kept = s1.crm.filter((c) => c.id.startsWith('old-'))
  check(`${t}: what was saved in the browser stays, and the old cards are not rewritten`, kept.length === 2 && kept.every((c) => !c.deal) && s1.crm.length === (s0.crm?.length ?? 0) + 2, [kept, s1.crm.length, s0.crm?.length])
  // prompt 36: it goes up after "פרסום בקהילה" and the confirm (the window asks an old card for its fee first)
  await publishSaved(page, green, 'old-sale')
  await closeMatch(page)
  const pub = (await state()).items.find((i) => i.sourceId === 'old-sale')?.property
  check(`${t}: an old card that goes up now goes up with what the rule says`, pub?.deal === 'sale', pub)

  // ---------------------------------------------------------------- the form
  await tap('[data-act="new-card"]', 700)
  await page.waitForSelector('.ga [data-f="deal"]', { timeout: 12000 })
  const f0 = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.ga [data-f="deal"] button')]
    return { n: b.map((x) => x.textContent.trim()), on: b.filter((x) => x.getAttribute('aria-pressed') === 'true').length, h: Math.min(...b.map((x) => x.getBoundingClientRect().height)), tops: new Set(b.map((x) => Math.round(x.getBoundingClientRect().top))).size }
  })
  check(`${t}: two buttons side by side, "מכירה" and "השכרה", big enough for a thumb, none picked for the broker`, f0.n.join() === 'מכירה,השכרה' && f0.on === 0 && f0.h >= 44 && f0.tops === 1, f0)
  await tap('.ga [data-cat="home"]', 450)
  await tap('.ga .pf-kind[data-kind="דירה"]')
  const size = await page.evaluate(() => ({ rooms: !!document.querySelector('.ga [data-f="rooms"]'), label: document.querySelector('.ga [data-f="sqm"]')?.closest('.field').querySelector('.field-label').textContent.replace(/\s+/g, ' ').trim() }))
  check(`${t}: a home has its rooms and its size, and the size says "לא חובה"`, size.rooms && size.label?.includes('מ"ר') && size.label.includes('לא חובה'), size)
  await tap('.ga .ga-go', 700)
  const miss = await page.evaluate(() => {
    const e = document.querySelector('[data-err="deal"]')
    const r = e?.getBoundingClientRect()
    return { text: e?.textContent.trim(), seen: !!r && r.top > 0 && r.bottom < innerHeight }
  })
  check(`${t}: with nothing picked the card is not saved, and it is said at the buttons`, miss.text === 'בוחרים: מכירה או השכרה.' && miss.seen, miss)
  await tap('.ga [data-deal="rent"]')
  const lab = () => page.evaluate(() => ({ label: document.querySelector('label[for="pf-price"]').textContent.trim(), say: document.querySelector('[data-price-say]').textContent, lift: !!document.querySelector('[data-act="price-x1000"]'), err: !!document.querySelector('[data-err="deal"]') }))
  await pickHood(page)
  await type('.ga [data-f="sqm"]', '95')
  await type('.ga [data-f="price"]', '6500')
  let l = await lab()
  check(`${t}: a rent asks for "מחיר לחודש" and does not ask whether it is 6,500,000`, l.label === 'מחיר לחודש' && l.say.includes('לחודש') && !l.lift && !l.err, l)
  await tap('.ga [data-deal="sale"]')
  l = await lab()
  check(`${t}: a sale is back to "מחיר"`, l.label === 'מחיר' && !l.say.includes('לחודש') && l.lift, l)
  await tap('.ga [data-deal="rent"]')
  const c = await contrastOf(page, '.ga [data-deal="rent"]')
  const c2 = await contrastOf(page, '.ga [data-deal="sale"]')
  check(`${t}: the words on both buttons read clearly (4.5:1)`, c >= 4.5 && c2 >= 4.5, [c, c2])
  check(`${t}: the form does not go sideways`, (await sideways()) <= 0)
  await page.$eval('.ga [data-f="deal"]', (e) => e.scrollIntoView({ block: 'center' }))
  await page.screenshot({ path: `${out}/${t.replace(' ', '-')}-form.png` })
  // prompt 36: a rental's fee is a part of a month, and the property goes up after the press
  await tap('.ga [data-month="0.5"]')
  await tap('.ga .ga-go', 1200)
  await publishSaved(page, green)
  await closeMatch(page)
  const s2 = await state()
  const card = s2.crm[0]
  const post = s2.items.find((i) => i.sourceId === card.id)
  check(`${t}: the card is saved with the size and the rent`, card.deal === 'rent' && card.sqm === 95 && card.price === 6500 && card.rooms === '4', card)
  check(`${t}: and so is its post in the community, which looks for a renter`, post?.property.deal === 'rent' && post.property.sqm === 95 && post.property.rooms === '4' && post.body.includes('שוכר') && !post.body.includes('קונה'), post)

  // ---------------------------------------------------------------- the community
  await go(`/app/property/${post.id}`)
  const pp = await page.evaluate(() => document.querySelector('.pp')?.innerText ?? '')
  check(`${t}: the property's page: להשכרה, 6,500 by the month, 95 square metres`, pp.includes('להשכרה') && /6,500 ₪ לחודש/.test(pp) && pp.includes('95 מ"ר'), pp.slice(0, 400))
  await go('/app/property/old-post')
  const op = await page.evaluate(() => document.querySelector('.pp')?.innerText ?? '')
  check(`${t}: an old post with no mark is a rent there too, by the same rule`, op.includes('להשכרה') && /5,200 ₪ לחודש/.test(op), op.slice(0, 300))

  await go('/app/community?topic=coop', 1500)
  const feed = () =>
    page.evaluate((id) => {
      const a = document.querySelector(`[data-open-property="${id}"], a[href$="/app/property/${id}"]`)
      return a ? (a.closest('article') ?? a.parentElement).innerText.replace(/\s+/g, ' ') : null
    }, post.id)
  const inFeed = await feed()
  check(`${t}: the post in the feed: a "להשכרה" tag, "לחודש" beside the price, and the size beside the rooms`, !!inFeed && inFeed.includes('להשכרה') && /6,500 ₪ לחודש/.test(inFeed) && /95 מ"ר/.test(inFeed) && /4 חדרים/.test(inFeed), inFeed)
  check(`${t}: the feed does not go sideways`, (await sideways()) <= 0)
  if (!(await page.$('.flt-deal [data-deal="rent"]'))) await page.evaluate(() => document.querySelector('[data-act="filter"], .feed-filter-btn, [data-open-filter]')?.click())
  await tap('.flt-deal [data-deal="rent"]', 700)
  const asRent = await feed()
  await tap('.flt-deal [data-deal="sale"]', 700)
  const asSale = await feed()
  check(`${t}: the filter: it is under "השכרה" and not under "מכירה"`, !!asRent && asSale === null, { asRent, asSale })

  if (!once) {
    once = true
    const r = await page.evaluate(async (base) => {
      const { scoreOf } = await import(`${base}/src/community/match.ts`)
      const { dealOf } = await import(`${base}/src/config/deal.ts`)
      const { parseWhatsapp } = await import(`${base}/src/green/whatsapp.ts`)
      const p = (o) => ({ area: 'חולון', rooms: '3', kind: 'דירה', group: 'home', ...o })
      const s = (deal, budget) => ({ cities: ['חולון'], roomsMin: 3, roomsMax: 3, wants: [], budget, deal })
      const w = (m) => {
        const x = parseWhatsapp(m)
        return [x.deal, x.sqm, x.price].join()
      }
      return {
        renter: !!scoreOf('חולון', p({ price: 6500, deal: 'rent' }), s('rent', 6500)),
        buyer: scoreOf('חולון', p({ price: 6500, deal: 'rent' }), s('sale', 6500)),
        oldRenter: !!scoreOf('חולון', p({ price: 5200 }), s('rent', 5200)),
        marked: [dealOf({ price: 70000, deal: 'rent' }), dealOf({ price: 50000, deal: 'sale' }), dealOf({ price: 59999 }), dealOf({ price: 60000 }), dealOf({ price: 0 })].join(),
        wa: [
          w('להשכרה בחולון, 3 חדרים, 80 מ"ר, 6500 לחודש'),
          w('למכירה בחולון, 4 חדרים, גינה 40 מ"ר, 110 מ"ר, 2.2 מיליון'),
          w('דירת 3 חדרים בחולון, 5,800'),
          w('דירת 3 חדרים בחולון'),
        ],
      }
    }, green)
    check('matches: a rental meets a renter and never a buyer; an old rental meets a renter too', r.renter && r.buyer === null && r.oldRenter, r)
    check('the mark wins over the price (a rent of 70,000, a sale of 50,000); with no mark the line is 60,000', r.marked === 'rent,sale,rent,sale,sale', r.marked)
    check('a pasted WhatsApp message: sale or rent and the size are read, a garden is not the size, and what is not clear stays empty', r.wa.join(' | ') === 'rent,80,6500 | sale,110,2200000 | rent,,5800 | ,,', r.wa)
  }
  check(`${t}: nothing was sent to a server`, outside.length === 0, outside)
  check(`${t}: no page errors`, errors.length === 0, errors)
  await ctx.close()
}

// ---------------------------------------------------------------- the code
const BASE = '27a4d7a'
const run = (c) => execSync(c, { encoding: 'utf8' })
const all = run(`git diff --name-only ${BASE} db3ec62`).split('\n').concat(run(`git diff --name-only --diff-filter=A ${BASE} db3ec62`).split('\n')).filter(Boolean)
check('code: nothing in the server, D1, yad2.ts, the yad2-import check or the agent area is touched', !all.some((f) => /^server\/|yad2\.ts$|yad2-import-check|^src\/agent\/(?!AgentPage\.tsx$)/.test(f)) /* prompt 37 redesigned AgentPage.tsx */, all)
check('code: no file was deleted', run(`git diff --name-only --diff-filter=D ${BASE}`).trim() === '')
const added = run(`git diff -U0 ${BASE} -- src`).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
check('code: no dashes in what was added, and "סוכן" only in the office pages and the agent area: it is in the agent area, and not in the community, the CRM, the owner pages or the shared parts (the rule since prompt 45)', !added.some((l) => /[\u2013\u2014]/.test(l)) && execSync('git grep -l "סוכן" -- src/community src/crm src/owner src/green src/components src/layout src/templates src/data src/lib src/agent/AgentArea.tsx', { encoding: 'utf8' }).trim() === 'src/agent/AgentArea.tsx', added.filter((l) => /[\u2013\u2014]/.test(l)).slice(0, 3))
check('code: the 60,000 rule is written in one place', run('git grep -l --untracked -E "< ?60000([^0-9]|$)|RENT_UNDER = 60000" -- src').trim() === 'src/config/deal.ts')

await browser.close()
console.log(results.join('\n'))
const fails = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - fails} passed, ${fails} failed`)
console.log(fails ? `\n${fails} FAILED` : '\nALL CHECKS PASSED')
process.exit(fails ? 1 : 0)
