// Prompt 28 (Itzik 7.12.2026, the third round of Ofek's notes): three small things in the community.
// On a computer and on a phone (390px), by day and by night, in the clean demo, as a broker who works in
// תל אביב and רמת גן (the cities a broker gives at sign-up are their "הערים שלי"):
// 1. the feed opens on "הערים שלי". Beside it "עיר אחרת" looks at one other city, and "הערים שלי" comes back. The
//    broker's own list is never changed by it, and a fresh visit is on "הערים שלי" again.
// 2. the property form does not save a property with no neighbourhood: a short line says so at the address. The street
//    stays a choice.
// 3. the client's "שליחה ללקוח" is now "שליחה בוואטסאפ", with WhatsApp's icon. It opens the broker's own WhatsApp on a
//    wa.me link with a message ready, and nothing is sent by itself. The message has no client's name or phone.
// Display and behaviour only: nothing is sent to a server, nothing sideways on a phone, no page errors.
// Usage: node scripts/prompt28-check.mjs [outDir]     (BASE_GREEN overrides the address)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-28'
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
const PHONE = /0\d{1,2}[- ]?\d{3}[- ]?\d{4}|05\d{8}|972\d{8,9}/
const MINE = ['תל אביב', 'רמת גן']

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
      if ((r.method() !== 'GET' && !/^(data|blob):/.test(u.protocol)) || /wa\.me|whatsapp/.test(u.host)) outside.push(`${r.method()} ${u.host}${u.pathname}`)
    })
    // window.open is kept, not followed: the test sees the address WhatsApp would open on, and nothing leaves the page
    await page.evaluateOnNewDocument(() => {
      window.__opened = []
      window.open = (u) => {
        window.__opened.push(String(u))
        return null
      }
    })
    await page.setViewport(dev.vp)
    await page.emulateTimezone('Asia/Jerusalem')
    await page.goto(green + '/', { waitUntil: 'load' })
    await page.evaluate(
      (m, p, mine) => {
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
    const click = async (sel, ms = 300) => {
      await page.waitForSelector(sel, { visible: true, timeout: 8000 })
      await page.$eval(sel, (el) => el.scrollIntoView({ block: 'center' }))
      await wait(120)
      await page.$eval(sel, (el) => el.click())
      await wait(ms)
    }
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const scope = () =>
      page.evaluate(() => {
        const one = (act) => {
          const b = document.querySelector(`[data-act="${act}"]`)
          if (!b) return null
          const r = b.getBoundingClientRect()
          return { pressed: b.getAttribute('aria-pressed'), mark: b.querySelector('[data-mark]')?.dataset.mark ?? null, b: b.querySelector('b')?.textContent.trim(), small: b.querySelector('small')?.textContent.trim(), h: Math.round(r.height), border: parseFloat(getComputedStyle(b).borderTopWidth) }
        }
        return { mine: one('my-cities'), other: one('other-city'), url: location.search, bar: !!document.querySelector('[data-city-bar]') }
      })
    /** the posts on the screen, each with the cities it is about (from the store), and whether it is the broker's own */
    const posts = () =>
      page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('brokers-demo-state-v5') ?? '{}')
        const byId = new Map((s.items ?? []).map((it) => [`ci-${it.id}`, it]))
        return [...document.querySelectorAll('.ci-list article.ci')].map((a) => {
          const it = byId.get(a.id)
          return it ? { id: it.id, own: it.authorId === 'b1', cities: [it.city, ...(it.search?.cities ?? []), ...(it.referral ? [it.referral.toCity] : [])] } : { id: a.id, cities: [] }
        })
      })
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('brokers-demo-state-v5') ?? '{}').myCities ?? null)

    // ============================================================ 1. "הערים שלי" and "עיר אחרת"
    // a broker who works in these two cities, as sign-up keeps them: written once the demo's area is set up
    await go('/app/community', 800)
    await page.evaluate((mine) => {
      const s = JSON.parse(localStorage.getItem('brokers-demo-state-v5') ?? '{}')
      s.myCities = mine
      localStorage.setItem('brokers-demo-state-v5', JSON.stringify(s))
    }, MINE)
    await go('/app/community')
    const phone = d === 'phone'
    // on a computer: two buttons above the feed. On a phone: the first chip of the topics row, and no row of its own
    const state = () =>
      page.evaluate(() => {
        const one = (act) => {
          const b = document.querySelector(`[data-act="${act}"]`)
          if (!b || !b.offsetHeight) return null
          const r = b.getBoundingClientRect()
          return { pressed: b.getAttribute('aria-pressed'), mark: b.querySelector('[data-mark]')?.dataset.mark ?? null, b: b.querySelector('b')?.textContent.trim(), small: b.querySelector('small')?.textContent.trim(), h: Math.round(r.height), border: parseFloat(getComputedStyle(b).borderTopWidth) }
        }
        const chip = document.querySelector('[data-act="city-chip"]')
        const row = chip?.parentElement
        return {
          mine: one('my-cities'),
          other: one('other-city'),
          scopeShown: (document.querySelector('[data-city-scope]')?.offsetHeight ?? 0) > 0,
          chip: chip && chip.offsetWidth ? { text: chip.textContent.trim(), other: chip.classList.contains('is-other'), first: row.querySelector('.wl-room') === chip, arrow: !!chip.querySelector('.wl-city-more'), pin: !!chip.querySelector('svg'), h: Math.round(chip.getBoundingClientRect().height), popup: chip.getAttribute('aria-haspopup') } : null,
          url: location.search,
          bar: !!document.querySelector('[data-city-bar]'),
        }
      })
    const openChoice = async () => (phone ? click('[data-act="city-chip"]', 600) : click('[data-act="other-city"]', 600))
    let sc = await state()
    if (phone) {
      check(`${t}: on a phone the cities are the first chip of the topics row: "הערים שלי", a pin and a small arrow`, !!sc.chip && sc.chip.first && sc.chip.text === 'הערים שלי' && sc.chip.arrow && sc.chip.pin && !sc.chip.other && sc.chip.popup === 'dialog' && sc.url === '', sc.chip)
      check(`${t}: ... and the feed has no row of its own for them (the two buttons are not shown)`, !sc.scopeShown && !sc.mine && !sc.other, sc)
      const cChip = await contrastOf(page, '[data-act="city-chip"]')
      check(`${t}: the chip reads clearly (${cChip})`, cChip >= 4.5, cChip)
    } else {
      check(`${t}: the feed opens on "הערים שלי", chosen with a tick, and the two cities are written under it`, sc.mine?.pressed === 'true' && sc.mine.mark === 'on' && sc.mine.b === 'הערים שלי' && sc.mine.small === 'תל אביב, רמת גן' && sc.url === '', sc)
      check(`${t}: "עיר אחרת" is beside it, not chosen, with its pin`, sc.other?.pressed === 'false' && sc.other.mark === 'off' && sc.other.b === 'עיר אחרת', sc.other)
      check(`${t}: both are easy to press (44px high at least), and the chosen one has a thicker border, not only a colour`, sc.mine.h >= 44 && sc.other.h >= 44 && sc.mine.border > sc.other.border, { mine: sc.mine, other: sc.other })
      check(`${t}: on a computer there is no city chip in the topics row`, !sc.chip, sc.chip)
      for (const [name, sel] of [
        ['"הערים שלי"', '[data-act="my-cities"] b'],
        ['the cities under it', '[data-act="my-cities"] small'],
        ['"עיר אחרת"', '[data-act="other-city"] b'],
        ['"בחירת עיר"', '[data-act="other-city"] small'],
      ]) {
        const c = await contrastOf(page, sel)
        check(`${t}: ${name} reads clearly (${c})`, c >= 4.5, c)
      }
    }
    let p = await posts()
    check(`${t}: every post in the feed is of my cities (or my own)`, p.length > 0 && p.every((x) => x.own || x.cities.some((c) => MINE.includes(c))), p.filter((x) => !(x.own || x.cities.some((c) => MINE.includes(c)))).slice(0, 3))
    const minePosts = p.length
    // the choice
    await openChoice()
    const dlg = await page.evaluate(() => {
      const m = document.querySelector('[data-other-city]')?.closest('[role="dialog"]')
      const mine = m?.querySelector('[data-act="pick-mine"]')
      return m ? { title: m.querySelector('h2, h3')?.textContent.trim(), radios: m.querySelectorAll('[role="radio"]').length, mine: mine && { on: mine.getAttribute('aria-checked'), text: mine.textContent.replace(/\s+/g, ' ').trim() }, back: m.querySelector('[data-act="back-to-mine"]')?.textContent.trim() } : null
    })
    check(`${t}: the choice opens: "הערים שלי" first (chosen, with its cities), then one other city to pick`, dlg?.title === 'בחירת עיר' && dlg.radios > 5 && dlg.mine?.on === 'true' && dlg.mine.text === 'הערים שליתל אביב, רמת גן' && dlg.back === 'חזרה לערים שלי', dlg)
    await page.type('[data-f="other-find"]', 'חיפ')
    await wait(300)
    const hits = await page.$$eval('[data-other-opt]', (b) => b.map((x) => x.dataset.otherOpt))
    check(`${t}: typing "חיפ" narrows the list to חיפה`, hits.length >= 1 && hits.every((c) => c.includes('חיפ')) && hits.includes('חיפה'), hits)
    await click('[data-other-opt="חיפה"]', 900)
    sc = await state()
    if (phone) check(`${t}: חיפה is shown: the chip says חיפה, marked as another city`, decodeURIComponent(sc.url).includes('city=חיפה') && sc.chip?.text === 'חיפה' && sc.chip.other && sc.chip.first, sc)
    else check(`${t}: חיפה is shown: "עיר אחרת" is chosen with a tick and says חיפה, "הערים שלי" offers the way back`, decodeURIComponent(sc.url).includes('city=חיפה') && sc.other.pressed === 'true' && sc.other.mark === 'on' && sc.other.b === 'חיפה' && sc.mine.pressed === 'false' && sc.mine.small === 'חזרה לערים שלי', sc)
    p = await posts()
    check(`${t}: the feed holds only posts of חיפה`, p.length > 0 && p.every((x) => x.cities.includes('חיפה')), p.filter((x) => !x.cities.includes('חיפה')).slice(0, 3))
    check(`${t}: the chips of my cities step aside while another city is shown`, !sc.bar, sc)
    check(`${t}: my own list of cities was not touched`, JSON.stringify(await stored()) === JSON.stringify(MINE), await stored())
    check(`${t}: the screen does not scroll sideways with another city`, (await sideways()) <= 0)
    // and back: by "הערים שלי" in the choice (both), and by its button (a computer)
    await openChoice()
    const mineOn = await page.$eval('[data-act="pick-mine"]', (b) => b.getAttribute('aria-checked'))
    await click('[data-act="pick-mine"]', 900)
    sc = await state()
    p = await posts()
    check(`${t}: "הערים שלי" in the choice brings the feed back to my cities`, mineOn === 'false' && sc.url === '' && p.length === minePosts && (phone ? sc.chip?.text === 'הערים שלי' && !sc.chip.other : sc.mine.pressed === 'true'), { mineOn, sc, n: p.length, minePosts })
    await openChoice()
    await click('[data-other-opt="ירושלים"]', 800)
    if (!phone) {
      await click('[data-act="my-cities"]', 900)
      sc = await state()
      check(`${t}: the "הערים שלי" button does the same`, sc.url === '' && sc.mine.pressed === 'true' && sc.other.pressed === 'false', sc)
      await click('[data-act="other-city"]', 600)
      await click('[data-other-opt="ירושלים"]', 800)
    }
    await openChoice()
    await click('[data-act="back-to-mine"]', 800)
    sc = await state()
    check(`${t}: "חזרה לערים שלי" at the foot of the choice does the same`, sc.url === '' && (phone ? sc.chip?.text === 'הערים שלי' : sc.mine.pressed === 'true'), sc)
    // a city with nothing in it says so in its own words
    await go(`/app/community?city=${encodeURIComponent('רמת השרון')}`)
    const empty = await page.evaluate(() => document.querySelector('.empty.fb strong')?.textContent.trim() ?? null)
    check(`${t}: a city with no posts says so plainly`, empty === 'אין כרגע פוסטים בנושא הזה ברמת השרון', empty)
    // a fresh visit is on my cities again
    await go('/app/community')
    sc = await state()
    check(`${t}: coming back to the community, the feed is on "הערים שלי" again`, sc.url === '' && (phone ? sc.chip?.text === 'הערים שלי' : sc.mine.pressed === 'true'), sc)

    // ============================================================ 2. a property is not saved without a neighbourhood
    const crmCount = () => page.evaluate(() => (JSON.parse(localStorage.getItem('brokers-demo-state-v5') ?? '{}').crm ?? []).length)
    await go('/app/crm?v=properties', 700)
    const before = await crmCount()
    await click('[data-act="new-card"]')
    await page.waitForSelector('.ga-fields', { visible: true })
    await wait(400)
    if (!(await page.$('.ga [data-city="תל אביב"]'))) await click('.ga [data-act="more-cities"]')
    await click('.ga [data-city="תל אביב"]')
    await click('.ga [data-cat="home"]')
    await click('.ga .pf-kind[data-kind="דירה"]')
    // prompt 34: a property says sale or rent
    await page.evaluate(() => document.querySelector('.ga [data-f="deal"] [data-deal="sale"]')?.click())
    await page.evaluate(() => document.querySelector('[data-slider="coop"] [data-step="more"]')?.click())
    await wait(250)
    const legend = await page.evaluate(() => document.querySelector('.ga-address legend')?.textContent.replace(/\s+/g, ' ').trim())
    check(`${t}: the address says before anything is pressed: the neighbourhood is a must, the street is not`, legend === 'הכתובת שכונה חובה, רחוב לא חובה', legend)
    await page.evaluate(() => [...document.querySelectorAll('.ga-go')].find((b) => b.offsetParent)?.click())
    await wait(900)
    const err = await page.evaluate(() => {
      const e = document.querySelector('[data-err="hood"]')
      return e ? { text: e.textContent.trim(), role: e.getAttribute('role'), inAddress: !!e.closest('[data-f="address"]'), afterPicker: !!e.previousElementSibling?.matches('[data-places="property"]'), open: !!document.querySelector('.ga-fields') } : null
    })
    check(`${t}: with no neighbourhood the card is not saved, and a short line says so under the picker`, err?.text === 'חסרה שכונה. בוחרים שכונה מהרשימה או מהמפה, ואז שומרים.' && err.role === 'alert' && err.inAddress && err.afterPicker && err.open, err)
    check(`${t}: nothing was added to the CRM`, (await crmCount()) === before)
    const cErr = await contrastOf(page, '[data-err="hood"]')
    check(`${t}: the line reads clearly (${cErr})`, cErr >= 4.5, cErr)
    // the neighbourhood, and no street: the card is saved
    await page.$eval('[data-places="property"] [data-f="hood-search"]', (el) => {
      el.scrollIntoView({ block: 'center' })
      el.focus()
    })
    await page.keyboard.type('צפון')
    await page.waitForFunction(() => !!document.querySelector('[data-places="property"] [data-pick]'), { timeout: 8000 }).catch(() => {})
    await wait(250)
    await page.evaluate(() => [...document.querySelectorAll('[data-places="property"] [data-pick]')].find((b) => b.dataset.pick.startsWith('הצפון הישן'))?.click())
    await wait(400)
    check(`${t}: once a neighbourhood is picked the line is gone`, !(await page.$('[data-err="hood"]')))
    await page.evaluate(() => [...document.querySelectorAll('.ga-go')].find((b) => b.offsetParent)?.click())
    await wait(1100)
    const saved = await page.evaluate(() => {
      const crm = JSON.parse(localStorage.getItem('brokers-demo-state-v5') ?? '{}').crm ?? []
      const c = crm.find((x) => x.neighborhood?.startsWith('הצפון הישן'))
      return c ? { hood: c.neighborhood, street: c.street ?? null, area: c.area, showHouseNo: c.showHouseNo } : null
    })
    check(`${t}: with the neighbourhood and no street the card is saved (the street stays a choice)`, !!saved && saved.street === null && saved.area.startsWith('תל אביב - הצפון הישן') && saved.showHouseNo === false, saved)
    check(`${t}: one card was added`, (await crmCount()) === before + 1, { before, after: await crmCount() })
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'הבנתי')?.click())
    await wait(400)

    // ============================================================ 3. "שליחה בוואטסאפ"
    await go('/app/crm?v=clients', 800)
    await page.evaluate(() => document.querySelector('tr[data-id="k1"] .ct-name button')?.click())
    await page.waitForSelector('[data-act="send-client"]', { visible: true, timeout: 8000 })
    await wait(500)
    const names = await page.$$eval('tr[data-id] .ct-name button', (b) => b.map((x) => x.getAttribute('aria-label').replace('פרטי הלקוח ', '').trim()))
    const wa = await page.evaluate(() => {
      const b = document.querySelector('[data-act="send-client"]')
      const r = b.getBoundingClientRect()
      const dlg = b.closest('[role="dialog"]')
      return { tag: b.tagName, text: [...b.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(''), icon: !!b.querySelector('svg path[d^="M17.472"]'), h: Math.round(r.height), old: /שליחה ללקוח(?! בוואטסאפ)/.test(dlg?.innerText ?? '') }
    })
    check(`${t}: the button is called "שליחה בוואטסאפ" and carries WhatsApp's icon`, wa.tag === 'BUTTON' && wa.text === 'שליחה בוואטסאפ' && wa.icon, wa)
    check(`${t}: "שליחה ללקוח" is not on the client's card any more`, !wa.old, wa)
    check(`${t}: it is easy to press (44px high at least)`, wa.h >= 44, wa.h)
    const cWa = await contrastOf(page, '[data-act="send-client"]')
    check(`${t}: its words read clearly (${cWa})`, cWa >= 4.5, cWa)
    await page.$eval('[data-act="send-client"]', (el) => el.click())
    await wait(400)
    const opened = await page.evaluate(() => window.__opened.slice())
    const u = opened[0] ? new URL(opened[0]) : null
    const text = u?.searchParams.get('text') ?? ''
    check(`${t}: a press opens WhatsApp on a wa.me link to this client, once`, opened.length === 1 && u.host === 'wa.me' && u.pathname === '/972505550101', opened)
    check(`${t}: the message is ready in it, from the broker by name, for the broker to send`, text === 'שלום, כאן מאיה לנדאו. רציתי לעדכן אותך במה שחדש אצלי, מתי נוח לך לדבר?', text)
    check(`${t}: the message carries no client's name and no phone`, !PHONE.test(text) && !names.some((n) => n && text.includes(n.split(' ')[0])), { text, names })
    // (a client with no phone: there is none in the clean demo, so that line is read from the code, below)
    check(`${t}: nothing else opened WhatsApp`, (await page.evaluate(() => window.__opened.length)) === 1)

    check(`${t}: the screens do not scroll sideways`, (await sideways()) <= 0)
    check(`${t}: no page errors`, errors.length === 0, errors.slice(0, 3))
    check(`${t}: nothing was sent to a server or to WhatsApp (no POST, PUT or DELETE, no wa.me request)`, outside.length === 0, outside.slice(0, 5))
    await ctx.close()
  }
}
await browser.close().catch(() => {})

// ================================================================ the code
const src = (f) => readFileSync(f, 'utf8')
const feed = src('src/pages/Community.tsx')
check('code: "עיר אחרת" lives in the address (?city=), and the broker\'s own list is not set by it', /params\.get\('city'\)/.test(feed) && /const goCity = /.test(feed) && !/goCity[^\n]*setMyCities/.test(feed))
// prompt 35: the fields and the save of a property moved to a file of their own, shared with the new client form
const form = src('src/green/GreenActions.tsx') + src('src/green/PropertyFields.tsx')
check('code: a property with no neighbourhood is not saved, and the street is not asked for', /hood: property && !card\.hood\.trim\(\)/.test(form) && !/street: property && !card\.street/.test(form))
check('code: the address rule is as it was (the house number only with its toggle, the flat number only on the card)', /houseNo: draft\.showHouseNo \? draft\.houseNo\.trim\(\) : ''/.test(form) && /aptNo: card\.aptNo\.trim\(\) \|\| undefined/.test(form))
const clients = src('src/crm/ClientsTable.tsx')
check('code: WhatsApp opens on a wa.me link from the page only, with no WhatsApp API and no fetch', /https:\/\/wa\.me\/\$\{digits\(phone\)\}\?text=\$\{encodeURIComponent\(readyText\(\)\)\}/.test(clients) && !/graph\.facebook|api\.whatsapp|fetch\(/.test(clients))
check('code: a client with no phone shows the same words, "שליחה בוואטסאפ", grey, with "חסר טלפון", and "שליחה ללקוח" is gone from the card', /<span className="ct-send-word">שליחה בוואטסאפ<\/span>/.test(clients) && /data-tag="no-phone"/.test(clients) && !/>\s*שליחה ללקוח\s*</.test(clients) && !/ct-send-word">שליחה ללקוח/.test(clients))
const diff = (paths) => execSync(`git diff ad9b5ce e9dfce5 --name-only -- ${paths}`, { encoding: 'utf8' }).trim()
check('code: nothing changed in the server, D1, yad2.ts, the yad2-import check, the agent area or the store', diff('server src/green/yad2.ts scripts/yad2-import-check.mjs src/agent/AgentArea.tsx src/agent/AgentTeaser.tsx src/agent/AgentWizard.tsx src/agent/AreasMap.tsx src/agent/ProfilePreview.tsx src/agent/agentData.ts src/agent/useAgent.ts src/store.tsx') === '', diff('server src/green/yad2.ts scripts/yad2-import-check.mjs src/agent/AgentArea.tsx src/agent/AgentTeaser.tsx src/agent/AgentWizard.tsx src/agent/AreasMap.tsx src/agent/ProfilePreview.tsx src/agent/agentData.ts src/agent/useAgent.ts src/store.tsx'))
check('code: no file was deleted', execSync('git diff ad9b5ce --diff-filter=D --name-only', { encoding: 'utf8' }).trim() === '')
const added = execSync('git diff ad9b5ce -U0 -- src', { encoding: 'utf8' })
  .split('\n')
  .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
check('code: no long dashes in the lines this prompt added', !added.some((l) => /[–—]/.test(l)), added.filter((l) => /[–—]/.test(l)).slice(0, 3))
check('code: "סוכן" only in the office pages and the agent area: it is in the agent area, and not in the community, the CRM, the owner pages or the shared parts (the rule since prompt 45)', execSync('git grep -l "סוכן" -- src/community src/crm src/owner src/green src/components src/layout src/templates src/data src/lib src/agent/AgentArea.tsx', { encoding: 'utf8' }).trim() === 'src/agent/AgentArea.tsx')

console.log(results.join('\n'))
const failed = results.filter((l) => l.startsWith('FAIL')).length
console.log(`\n${results.length - failed}/${results.length} passed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
