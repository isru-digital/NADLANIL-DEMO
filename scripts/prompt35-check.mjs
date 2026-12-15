// Prompt 35 (Itzik 10.12.2026): a new seller or landlord with their property, on one screen. After the name, the phone and
// the kind come the fields of the property form; a seller is a sale and a landlord a rent by themselves. Saved together,
// the client's card shows the property and the property's card shows its owner. The property goes up to the community only
// after "פרסום בקהילה", and the client's name and phone are in no post. Since prompt 36 a property of the regular form waits too.
// Usage: node scripts/prompt35-check.mjs [outDir]     (BASE_GREEN overrides the address)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { pickHood } from './pick-hood.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-35'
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
const CLIENTS = 'nadlanup-clients-v1'
const NAME = 'נועם בדיקה'
const PHONE = '050-555-0177'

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

  const clients = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), CLIENTS)
  const text = (sel) => page.evaluate((s) => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() ?? null, sel)
  const shot = (n) => page.screenshot({ path: `${out}/${t.replace(' ', '-')}-${n}.png` })
  const closeMatch = async () => {
    await page.waitForSelector('[data-act="close-match"]', { timeout: 3000 }).catch(() => {})
    await page.$eval('[data-act="close-match"]', (b) => b.click()).catch(() => {})
    await wait(500)
  }
  const openForm = async (type) => {
    await go('/app/crm')
    await tap('[data-act="new-client"]', 700)
    await tap(`.nc [data-type="${type}"]`, 400)
  }

  for (const [type, deal, price, label] of [
    ['seller', 'sale', '2650000', 'a seller'],
    ['landlord', 'rent', '6500', 'a landlord'],
  ]) {
    const w = `${t}, ${label}`
    await openForm(type)
    const f = await page.evaluate(() => {
      const s = document.querySelector('[data-client-property]')
      const has = (q) => !!s?.querySelector(q)
      const typeRow = document.querySelector('.nc [data-type="seller"]')
      return {
        all: ['[data-f="category"]', '[data-f="deal"]', '[data-f="city"]', '[data-f="address"]', '[data-f="rooms"]', '[data-f="sqm"]', '[data-f="price"]', '[data-f="coop"]', '[data-f="parking"]', '[data-f="condition"]', '[data-f="renewal"]', '[data-f="desc"]'].filter((q) => !has(q)),
        after: !!s && !!(typeRow.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING),
        deal: s?.querySelector('[data-deal][aria-pressed="true"]')?.dataset.deal,
        button: document.querySelector('[data-act="add-client"]').textContent.trim(),
        price: s?.querySelector('label[for="pf-price"]')?.textContent.trim(),
      }
    })
    check(`${w}: after the name, the phone and the kind come all the fields of a property`, f.all.length === 0 && f.after, f)
    check(`${w}: the deal is picked by itself (${deal})`, f.deal === deal && f.price === (deal === 'rent' ? 'מחיר לחודש' : 'מחיר'), f)
    check(`${w}: the form does not go sideways`, (await sideways()) <= 0 && (await page.$eval('.ct-new', (e) => e.scrollWidth - e.clientWidth)) <= 1)
    if (type === 'seller') {
      await tap('[data-client-property] [data-deal="rent"]')
      const other = await page.evaluate(() => document.querySelector('.nc [data-type="landlord"]').getAttribute('aria-checked'))
      await tap('.nc [data-type="seller"]')
      const back = await page.evaluate(() => document.querySelector('[data-client-property] [data-deal][aria-pressed="true"]').dataset.deal)
      check(`${w}: the kind of client and the deal always go together`, other === 'true' && back === 'sale', { other, back })
    }
    await type_('[data-f="name"]', NAME)
    await type_('[data-f="phone"]', PHONE)
    // something filled, and the musts not: said at the field, nothing saved
    await tap('.ga [data-cat="home"]', 450)
    const n0 = [(await state())?.crm.length ?? 0, (await clients()).length]
    await tap('[data-act="add-client"]', 900)
    const err = await text('[data-err="kind"]')
    const n1 = [(await state())?.crm.length ?? 0, (await clients()).length]
    check(`${w}: a property that is half filled is not saved, and the missing field says so`, !!err && n0.join() === n1.join() && f.button === 'הוספת הלקוח' && (await text('[data-act="add-client"]')) === 'שמירת הלקוח והנכס', { err, n0, n1 })
    await tap('.ga .pf-kind[data-kind="דירה"]')
    await pickHood(page)
    await type_('.ga [data-f="house"]', '12')
    await type_('.ga [data-f="apt"]', '7')
    await type_('.ga [data-f="sqm"]', '95')
    await type_('.ga [data-f="price"]', price)
    // prompt 36: a rental's fee is a part of a month (half a month here), a sale's a percent
    await tap(type === 'landlord' ? '.ga [data-month="0.5"]' : '.ga [data-slider="coop"] [data-step="more"]')
    await type_('.ga [data-f="desc-text"]', `דירה של ${NAME}`)
    await tap('[data-act="add-client"]', 900)
    check(`${w}: the client's name in the description stops it`, !!(await text('[data-err="desc"]')))
    await type_('.ga [data-f="desc-text"]', 'דירה מוארת')
    await shot(`${type}-form`)
    await tap('[data-act="add-client"]', 1300)

    // ------------------------------------------------------------ saved together, linked, not published
    let s = await state()
    const card = s.crm[0]
    const cl = (await clients())[0]
    check(`${w}: the client and the property are saved together and point at each other`, cl.name === NAME && cl.phone === PHONE && cl.type === type && cl.crmId === card.id && card.ownerId === cl.id && card.deal === deal && card.sqm === 95 && card.price === Number(price), { cl, card })
    check(`${w}: the client's card opens with the property on it, not published yet`, /דירת 4 חדרים/.test((await text('.ct-det [data-property-of]')) ?? '') && !!(await page.$('.ct-det [data-published="no"]')), await text('.ct-det'))
    await shot(`${type}-client`)
    await tap('.ct-det [data-tab="search"]')
    check(`${w}: and in "על הנכס" too`, !!(await page.$('[data-panel="search"] [data-property-of]')))
    await tap('.ct-det [data-act="edit-client"]', 600)
    check(`${w}: editing the client does not keep the property's details a second time`, !!(await page.$('[data-form="edit-client"]')) && !(await page.$('[data-edit-more]')) && !(await page.$('[data-client-property]')))
    const mine = async () => (await state()).items.filter((i) => i.sourceId === card.id)
    await go('/app/community', 1200)
    await go('/app/crm?v=properties', 1500)
    check(`${w}: it does not go up by itself, also after the community, the board and a reload`, (await mine()).length === 0 && !(await state()).publishedIds[card.id])

    // ------------------------------------------------------------ from one card to the other
    const own = await text(`[data-card="${card.id}"] [data-owner]`)
    check(`${w}: the property's card shows its owner, with the phone`, !!own && own.includes(NAME) && own.includes(PHONE) && own.includes('בעל הנכס'), own)
    const rowH = await page.$eval(`[data-card="${card.id}"] [data-owner]`, (e) => e.getBoundingClientRect().height)
    const con = [await contrastOf(page, `[data-card="${card.id}"] [data-owner] small`), await contrastOf(page, `[data-card="${card.id}"] [data-owner] b`)]
    check(`${w}: the owner's row is big enough for a thumb and reads clearly`, rowH >= 44 && con.every((x) => x >= 4.5), { rowH, con })
    await tap(`[data-card="${card.id}"] [data-owner]`, 1000)
    check(`${w}: a press on the owner opens the client`, (await page.$eval('.ct-det', (e) => e.dataset.id).catch(() => null)) === cl.id)
    const em = await contrastOf(page, '.ct-det [data-published]')
    check(`${w}: the words on the property's row read clearly`, em >= 4.5, em)
    await tap('.ct-det [data-property-of]', 1200)
    const aim = await page.evaluate((id) => {
      const r = document.querySelector(`[data-card="${id}"]`)?.getBoundingClientRect()
      return { seen: !!r && r.top < innerHeight && r.bottom > 0, modal: !!document.querySelector('.ct-det'), over: document.documentElement.scrollWidth - innerWidth }
    }, card.id)
    check(`${w}: and a press on the property opens the board on it`, aim.seen && !aim.modal && aim.over <= 0, aim)
    await shot(`${type}-property`)

    // ------------------------------------------------------------ "פרסום בקהילה"
    if (type === 'seller') {
      await tap(`[data-card="${card.id}"] [data-owner]`, 1000)
      check(`${w}: the client's card has "פרסום בקהילה"`, (await text('.ct-det-foot [data-act="publish"]')) === 'פרסום בקהילה')
      await tap('.ct-det-foot [data-act="publish"]', 900)
    } else {
      check(`${w}: the property's card has "פרסום בקהילה"`, (await text(`[data-card="${card.id}"] .kan-publish`)) === 'פרסום בקהילה')
      await tap(`[data-card="${card.id}"] .kan-publish`, 900)
    }
    check(`${w}: opening the window publishes nothing yet`, (await mine()).length === 0)
    const prev = await text('.publish-preview')
    check(`${w}: what will be seen has no name and no phone`, !!prev && !prev.includes(NAME) && !prev.includes('0177'), prev)
    const body = await page.$eval('.publish-desc', (e) => e.value)
    for (const bad of [`נכס של ${NAME}`, `לפרטים ${PHONE}`]) {
      await type_('.publish-desc', bad)
      await page.evaluate(() => [...document.querySelectorAll('.modal-foot .btn-gold')].find((b) => b.textContent.includes('אישור ופרסום')).click())
      await wait(1500)
      check(`${w}: a name or a phone typed into the post stops it (${bad.slice(0, 6)})`, !!(await page.$('[data-err="leak"]')) && (await mine()).length === 0)
    }
    await type_('.publish-desc', body)
    await page.evaluate(() => [...document.querySelectorAll('.modal-foot .btn-gold')].find((b) => b.textContent.includes('אישור ופרסום')).click())
    await wait(2200)
    const posts = await mine()
    const p = posts[0]
    check(`${w}: after the press it is in the community, once, with all its details`, posts.length === 1 && p.topicId === 'coop' && p.property.deal === deal && p.property.sqm === 95 && p.property.kind === 'דירה' && p.property.price === Number(price) && p.desc === 'דירה מוארת', posts)
    const raw = JSON.stringify(p)
    check(`${w}: the post carries no name, no phone, no flat number and nothing that leads to the client`, !raw.includes(NAME) && !raw.includes('נועם') && !raw.replace(/\D/g, ' ').includes('0177') && !raw.includes(cl.id) && !/ownerId|aptNo|houseNo/.test(raw), p)
    await closeMatch()
    await go(`/app/property/${p.id}`)
    const page1 = await page.evaluate(() => document.querySelector('.pp')?.innerText ?? '')
    check(`${w}: nor does the property's page`, page1.includes('95 מ"ר') && !page1.includes(NAME) && !page1.includes('0177'), page1.slice(0, 200))
    await go(`/app/crm?client=${cl.id}`, 1200)
    check(`${w}: the client's card now says it was published, with no second button`, !!(await page.$('.ct-det [data-published="yes"]')) && !(await page.$('.ct-det-foot [data-act="publish"]')))
    check(`${w}: still one post`, (await mine()).length === 1)
  }

  // ---------------------------------------------------------------- what stays as it was
  const before = (await state()).crm.length
  await openForm('seller')
  await type_('[data-f="name"]', 'גל בלי נכס')
  await tap('[data-act="add-client"]', 900)
  const solo = (await clients())[0]
  check(`${t}: a seller with no property yet is saved alone, by the name only`, solo.name === 'גל בלי נכס' && !solo.crmId && (await state()).crm.length === before, solo)
  await openForm('buyer')
  check(`${t}: a buyer has the search and no property fields`, !!(await page.$('[data-search]')) && !(await page.$('[data-client-property]')))
  await go('/app/crm?v=properties')
  await tap('[data-act="new-card"]', 700)
  await tap('.ga [data-cat="home"]', 450)
  await tap('.ga .pf-kind[data-kind="דירה"]')
  await pickHood(page)
  await tap('.ga [data-slider="coop"] [data-step="more"]')
  await tap('.ga .ga-go', 1300)
  const s9 = await state()
  // prompt 36: the regular form does not publish by itself any more either
  check(`${t}: a property of the regular form waits for "פרסום בקהילה" too (prompt 36)`, s9.crm[0].kind === 'property' && !s9.items.some((i) => i.sourceId === s9.crm[0].id))
  if (!once) {
    once = true
    const r = await page.evaluate(async (base) => {
      const { hasName } = await import(`${base}/src/config/propDesc.ts`)
      return [hasName('דירה בהוד השרון', 'רון'), hasName('הדירה של רון.', 'רון'), hasName('לרון יש דירה', 'רון'), hasName('נכס חדש', '')].join()
    }, green)
    check('a name is found as a word of its own: "רון" is not in "השרון"', r === 'false,true,true,false', r)
  }
  check(`${t}: nothing was sent to a server`, outside.length === 0, outside)
  check(`${t}: no page errors`, errors.length === 0, errors)
  await ctx.close()
}

// ---------------------------------------------------------------- the code
const BASE = 'db3ec62'
const run = (c) => execSync(c, { encoding: 'utf8' })
const all = run(`git diff --name-only ${BASE} 1eab64b`).split('\n').concat(run(`git diff --name-only --diff-filter=A ${BASE} 1eab64b`).split('\n')).filter(Boolean)
check('code: nothing in the server, D1, yad2.ts, the yad2-import check or the agent area is touched', !all.some((f) => /^server\/|yad2\.ts$|yad2-import-check|^src\/agent\/(?!AgentPage\.tsx$)/.test(f)) /* prompt 37 redesigned AgentPage.tsx */, all)
check('code: no file was deleted', run(`git diff --name-only --diff-filter=D ${BASE}`).trim() === '')
const added = run(`git diff -U0 ${BASE} -- src`).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
check('code: no dashes in what was added, and "סוכן" only in the office pages and the agent area: it is in the agent area, and not in the community, the CRM, the owner pages or the shared parts (the rule since prompt 45)', !added.some((l) => /[\u2013\u2014]/.test(l)) && execSync('git grep -l "סוכן" -- src/community src/crm src/owner src/green src/components src/layout src/templates src/data src/lib src/agent/AgentArea.tsx', { encoding: 'utf8' }).trim() === 'src/agent/AgentArea.tsx', added.filter((l) => /[\u2013\u2014]/.test(l)).slice(0, 3))

await browser.close().catch(() => {}) // Windows may still hold a file of the temporary profile: that is not a check
console.log(results.join('\n'))
const fails = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - fails} passed, ${fails} failed`)
console.log(fails ? `\n${fails} FAILED` : '\nALL CHECKS PASSED')
process.exit(fails ? 1 : 0)
