// Prompt 32 (Itzik 9.12.2026, two more small fixes from Ofek). On a computer and on a phone (390px), by day and night:
// 1. A pasted WhatsApp message fills the neighbourhood and the street too, not only the city. They are found only in
//    the city's own lists, and when it is not clear (two neighbourhoods, a name that starts several, "ליד ...", no
//    city in the message) the field stays empty. Twelve different messages are read with the real lists, then the
//    CRM card's paste and the "מוואטסאפ למערכת" window are walked in the browser.
// 2. A referral post in the community reads like the other posts: no route and no arrows, only the city and the
//    neighbourhood, who the client is (קונה / שוכר / מוכר), the budget and one button. No phone in it.
// Display only: nothing is sent to a server, nothing sideways on a phone, no page errors.
// Usage: node scripts/prompt32-check.mjs [outDir]     (BASE_GREEN overrides the address)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-32'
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
const PHONE = /0\d{1,2}[-\s]?\d{3}[-\s]?\d{4}|\+972/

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

// the messages, and what must be read from each ('' = must stay empty, because it is not clear)
const MESSAGES = [
  { m: 'למכירה ברמת גן, בשכונת מרום נווה, רחוב ביאליק 12. 4 חדרים, 3.1 מיליון', city: 'רמת גן', hood: 'מרום נווה', street: 'ביאליק' },
  { m: 'בלעדי! דירת 3 חדרים בתל אביב בפלורנטין, קומה 2 בלי מעלית. 2.9 מיליון', city: 'תל אביב', hood: 'פלורנטין', street: '' },
  { m: 'להשכרה בחיפה, הדר הכרמל, בשדרות מוריה 40. 3 חדרים', city: 'חיפה', hood: 'הדר הכרמל', street: 'שד מוריה' },
  { m: 'למכירה בבאר שבע, ברמות. 5 חדרים עם גינה, 1.9 מיליון', city: 'באר שבע', hood: 'רמות', street: '' },
  { m: 'למכירה בפתח תקווה בז׳בוטינסקי 40, 3 חדרים, 2.1 מיליון', city: 'פתח תקווה', hood: '', street: "ז'בוטינסקי" },
  { m: 'למכירה בתל אביב, יהודה הלוי 40, 3 חדרים', city: 'תל אביב', hood: '', street: 'יהודה הלוי' },
  { m: 'לקוח שלי מחפש 3 חדרים בחיפה, בכרמליה. עד 1.8 מיליון. מישהו?', city: 'חיפה', hood: 'כרמליה', street: '' },
  // not clear: two neighbourhoods; a name that starts three of the list; "ליד"; a word that is not a place
  { m: 'לקוח שלי מחפש 4 חדרים בירושלים, ברחביה או בבקעה, עד 4 מיליון', city: 'ירושלים', hood: '', street: '' },
  { m: 'למכירה בפתח תקווה, כפר גנים: דירת 4 חדרים, קומה 3 עם מעלית. 2.65 מיליון. לפרטים דני 052-1234567', city: 'פתח תקווה', hood: '', street: '' },
  { m: 'דירה ליד הבורסה ברמת גן, 3 חדרים, 2.4 מיליון', city: 'רמת גן', hood: '', street: '' },
  { m: 'למכירה בחולון, דירת 4 חדרים בקומה 2, 2.2 מיליון, מרכז העיר', city: 'חולון', hood: '', street: '' },
  { m: 'דירת 3 חדרים ברחוב הרצל 5, קומה 1. 1.9 מיליון', city: '', hood: '', street: '' },
]

let readOnce = false
for (const dev of [
  { name: 'desktop', vp: { width: 1440, height: 900 } },
  { name: 'phone', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
]) {
  const d = dev.name
  const phone = d === 'phone'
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
    await page.evaluateOnNewDocument(() => {
      window.open = () => null
    })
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
    const press = async (sel, ms = 600) => {
      await page.waitForSelector(sel, { visible: true, timeout: 8000 })
      await page.$eval(sel, (el) => {
        el.scrollIntoView({ block: 'center' })
        el.click()
      })
      await wait(ms)
    }
    const pressText = async (sel, text, ms = 600) => {
      const ok = await page.evaluate((s, x) => {
        const b = [...document.querySelectorAll(s)].find((e) => e.textContent.includes(x) && e.getBoundingClientRect().width > 0)
        b?.scrollIntoView({ block: 'center' })
        b?.click()
        return !!b
      }, sel, text)
      await wait(ms)
      return ok
    }
    /** writes into a text box the way a paste does (React hears it) */
    const paste = (sel, text) =>
      page.$eval(
        sel,
        (el, v) => {
          const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
          set.call(el, v)
          el.dispatchEvent(new Event('input', { bubbles: true }))
        },
        text,
      )
    /** what a place picker holds: the neighbourhood and the street, and the line the community will see */
    const placeOf = (id) =>
      page.evaluate((i) => {
        const p = document.querySelector(`[data-places="${i}"]`)
        return p ? { hood: p.dataset.hoodValue ?? '', street: p.dataset.streetValue ?? '', seen: document.querySelector('.modal [data-seen] b')?.textContent.trim() ?? null } : null
      }, id)
    const waitPlace = (id, ms = 6000) => page.waitForFunction((i) => !!document.querySelector(`[data-places="${i}"]`)?.dataset.hoodValue || !!document.querySelector(`[data-places="${i}"]`)?.dataset.streetValue, { timeout: ms }, id).catch(() => {})
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

    // ------------------------------------------------------------ 1a. the reading itself, with the real lists
    await go('/app/community', 900)
    if (!readOnce) {
      readOnce = true
      const got = await page.evaluate(async (msgs) => {
        const src = [...document.querySelectorAll('script[type="module"]')].map((s) => s.src).find((s) => /main-green/.test(s))
        const root = src.slice(0, src.indexOf('/src/'))
        const { parseWhatsapp, placeFromText } = await import(`${root}/src/green/whatsapp.ts`)
        const { loadPlaces } = await import(`${root}/src/config/places.ts`)
        const outRows = []
        for (const x of msgs) {
          const p = parseWhatsapp(x.m)
          const lists = p.city ? await loadPlaces(p.city) : null
          outRows.push({ city: p.city, ...(lists ? placeFromText(x.m, p.city, lists) : { hood: '', street: '' }), hadPhone: p.hadPhone })
        }
        return outRows
      }, MESSAGES)
      MESSAGES.forEach((x, i) => {
        const g = got[i]
        const what = x.hood || x.street ? `reads ${[x.hood && `"${x.hood}"`, x.street && `"${x.street}"`].filter(Boolean).join(' and ')}` : 'leaves both empty'
        check(`message ${i + 1} (${x.city || 'no city'}): ${what}`, g.city === x.city && g.hood === x.hood && g.street === x.street, { want: x, got: g })
      })
      check('at least 5 different messages fill a neighbourhood or a street, and at least 4 unclear ones fill nothing', MESSAGES.filter((x) => x.hood || x.street).length >= 5 && MESSAGES.filter((x) => !x.hood && !x.street).length >= 4)
    }

    // ------------------------------------------------------------ 1b. the CRM card, filled from a message
    await go('/app/crm?v=properties', 1000)
    await press('[data-act="new-card"]', 800)
    await pressText('.ga-from-wa', 'למלא מהודעת וואטסאפ', 400)
    await paste('.ga-paste textarea', MESSAGES[0].m)
    await pressText('.ga-paste .btn', 'למלא מההודעה', 300)
    await waitPlace('property')
    await wait(300)
    let pl = await placeOf('property')
    check(`${t}: CRM card: the pasted message fills the neighbourhood and the street`, pl?.hood === 'מרום נווה' && pl.street === 'ביאליק', pl)
    check(`${t}: CRM card: the line the community will see says them`, pl?.seen === 'רחוב ביאליק, מרום נווה, רמת גן', pl)
    const chips = await page.evaluate(() => [...document.querySelectorAll('[data-places="property"] [data-chip]')].map((c) => `${c.dataset.chip}:${c.dataset.name}:${c.classList.contains('is-manual') ? 'manual' : 'list'}`))
    check(`${t}: CRM card: both are chips from the city's list, not names typed by hand`, chips.includes('hood:מרום נווה:list') && chips.includes('street:ביאליק:list'), chips)
    await page.$eval('[data-places="property"]', (el) => el.scrollIntoView({ block: 'center' }))
    await wait(300)
    await shot('1-crm-paste')
    check(`${t}: CRM card: nothing sideways`, (await overflow()) <= 1)
    // an unclear message: the card stays without them (a fresh card: the draft of the first one is put aside)
    await page.evaluate(() => localStorage.removeItem('nadlanup-crm-draft-v1'))
    await go('/app/crm?v=properties', 1000)
    await press('[data-act="new-card"]', 800)
    await pressText('.ga-from-wa', 'למלא מהודעת וואטסאפ', 400)
    await paste('.ga-paste textarea', MESSAGES[7].m)
    await pressText('.ga-paste .btn', 'למלא מההודעה', 1800)
    pl = await placeOf('property')
    check(`${t}: CRM card: a message with two neighbourhoods fills none, and no street`, pl?.hood === '' && pl.street === '' && pl.seen === 'ירושלים', pl)
    await page.keyboard.press('Escape')
    await wait(500)

    // ------------------------------------------------------------ 1c. "מוואטסאפ למערכת"
    await go('/app/community', 900)
    const openWa = async () => {
      await page.evaluate(async () => {
        const src = [...document.querySelectorAll('script[type="module"]')].map((s) => s.src).find((s) => /main-green/.test(s))
        const { greenUi } = await import(`${src.slice(0, src.indexOf('/src/'))}/src/green/ui.ts`)
        greenUi.open({ kind: 'whatsapp' })
      })
      await page.waitForSelector('.ga-samples', { visible: true, timeout: 8000 })
    }
    await openWa()
    await paste('.modal textarea', MESSAGES[2].m)
    await pressText('.ga-go', 'לסדר את ההודעה', 300)
    await waitPlace('wa')
    await wait(300)
    pl = await placeOf('wa')
    check(`${t}: WhatsApp window: a property's neighbourhood and street are filled, to check before publishing`, pl?.hood === 'הדר הכרמל' && pl.street === 'שד מוריה', pl)
    const legend = await page.evaluate(() => document.querySelector('.modal [data-f="address"] legend')?.textContent.replace(/\s+/g, ' ').trim())
    check(`${t}: WhatsApp window: the field says it is not a must`, legend === 'שכונה ורחוב לא חובה', legend)
    await page.$eval('[data-places="wa"]', (el) => el.scrollIntoView({ block: 'center' }))
    await wait(300)
    await shot('2-wa-property')
    check(`${t}: WhatsApp window: nothing sideways`, (await overflow()) <= 1)
    // a request: the neighbourhood goes up with it
    await pressText('.ga-actions .btn', 'חזרה להודעה', 400)
    await paste('.modal textarea', MESSAGES[6].m)
    await pressText('.ga-go', 'לסדר את ההודעה', 300)
    await waitPlace('wa')
    await wait(300)
    pl = await placeOf('wa')
    check(`${t}: WhatsApp window: a request's neighbourhood is filled`, pl?.hood === 'כרמליה' && pl.street === '', pl)
    await pressText('.ga-actions .btn', 'אישור ופרסום בקהילה', 2000)
    const pub = await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('brokers-demo-state-v5') ?? '{}')
      const it = (s.items ?? []).find((i) => /^w\d/.test(i.id))
      return it ? { topic: it.topicId, hoods: it.search?.neighborhoods ?? null } : null
    })
    check(`${t}: WhatsApp window: the published request keeps its neighbourhood`, pub?.topic === 'seeking' && pub.hoods?.[0] === 'כרמליה', pub)
    // a message with no city in it: nothing is read against the form's own city
    await openWa()
    await paste('.modal textarea', MESSAGES[11].m)
    await pressText('.ga-go', 'לסדר את ההודעה', 1800)
    pl = await placeOf('wa')
    check(`${t}: WhatsApp window: a message that names no city fills no neighbourhood and no street`, pl?.hood === '' && pl.street === '', pl)
    await page.keyboard.press('Escape')
    await wait(500)

    // ------------------------------------------------------------ 2. the referral post
    await go('/app/community?topic=referrals', 1200)
    const posts = await page.evaluate((phoneRe) => {
      const re = new RegExp(phoneRe)
      return [...document.querySelectorAll('[data-ref-post]')].map((e) => {
        const card = e.closest('.fb') ?? e
        const fact = (k) => e.querySelector(`[data-ref="${k}"]`)?.textContent.replace(/\s+/g, ' ').trim() ?? null
        return {
          id: card.dataset.id ?? card.id ?? '',
          title: e.querySelector('h3')?.textContent.trim(),
          place: fact('place'),
          who: fact('who'),
          budget: fact('budget'),
          route: !!e.querySelector('.ci-route, .ci-terms'),
          arrows: e.querySelectorAll('svg[class*="arrow"], svg[class*="repeat"], svg[class*="chevron"]').length + card.querySelectorAll('.fb-head svg[class*="repeat"], .fb-head svg[class*="arrow"]').length,
          buttons: [...e.querySelectorAll('.fb-embed-foot button, .fb-embed-foot a')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => b.textContent.trim()),
          phone: re.test(card.textContent),
        }
      })
    }, PHONE.source)
    check(`${t}: the referrals room shows the referral posts`, posts.length >= 4, posts.length)
    check(`${t}: no referral post has the route, the arrows or the terms box`, posts.length > 0 && posts.every((p) => !p.route && p.arrows === 0), posts.map((p) => [p.title, p.route, p.arrows]))
    check(`${t}: every referral post says the city and who the client is (קונה, שוכר or מוכר)`, posts.every((p) => p.place && ['קונה', 'שוכר', 'מוכר'].includes(p.who)), posts.map((p) => [p.place, p.who]))
    check(`${t}: every referral post has exactly one button to answer`, posts.every((p) => p.buttons.length === 1), posts.map((p) => p.buttons))
    check(`${t}: no phone number in any referral post`, posts.every((p) => !p.phone))
    const r1 = posts.find((p) => p.title === 'זוג מנהריה מחפש על הכרמל')
    check(`${t}: a buyer's referral: the city and the neighbourhood, "קונה" and the budget`, r1?.place === 'חיפה, כרמליה' && r1.who === 'קונה' && /^עד ₪?2,400,000/.test(r1.budget ?? ''), r1)
    const r2 = posts.find((p) => p.title === 'יורשים דירה בבאר שבע')
    check(`${t}: a seller's referral: "מוכר", and no budget`, r2?.place === 'באר שבע' && r2.who === 'מוכר' && r2.budget === null, r2)
    const c1 = await contrastOf(page, '[data-ref-post] [data-ref="who"]')
    const c2 = await contrastOf(page, '[data-ref-post] .fb-embed-kicker')
    check(`${t}: the facts and the line on top read clearly (contrast 4.5 or more)`, c1 >= 4.5 && c2 >= 4.5, { c1, c2 })
    check(`${t}: the referrals room: nothing sideways`, (await overflow()) <= 1)
    await page.evaluate(() => {
      const e = [...document.querySelectorAll('[data-ref-post]')].find((x) => x.querySelector('h3')?.textContent.includes('זוג מנהריה'))
      e?.closest('.fb')?.scrollIntoView({ block: 'center' })
    })
    await wait(400)
    await shot('3-referral-post')

    // a new referral, a renter, with a neighbourhood and a budget, through the window
    await press('[data-act="share"]', 500)
    await press('[data-intent="referral"]', 700)
    await page.waitForSelector('[data-picker="referral"]', { visible: true })
    const segs = await page.evaluate(() => [...document.querySelectorAll('[data-picker="referral"] .rf-seg [data-side]')].map((b) => ({ s: b.dataset.side, h: Math.round(b.getBoundingClientRect().height) })))
    check(`${t}: the referral window asks who the client is: מוכר, קונה, שוכר, משכיר (each 44px or taller)`, segs.map((s) => s.s).join('|') === 'seller|buyer|renter|landlord' && segs.every((s) => s.h >= 44), segs)
    await press('[data-picker="referral"] [data-side="renter"]', 300)
    await press('[data-picker="referral"] [data-city="חיפה"]', 600)
    const box = '[data-places="referral"] [data-f="hood-search"]'
    if (!(await page.$(box))) await press('[data-places="referral"] [data-kind="hood"]', 300)
    await page.$eval(box, (el) => el.focus())
    await page.type(box, 'כרמליה')
    await page.waitForSelector('[data-places="referral"] [data-list] [data-pick="כרמליה"]', { timeout: 8000 }).catch(() => {})
    await press('[data-places="referral"] [data-list] [data-pick="כרמליה"]', 400)
    await page.type('[data-picker="referral"] [data-f="budget"]', '6000')
    await page.type('[data-picker="referral"] [data-f="name"]', 'לקוח לבדיקה')
    await page.type('[data-picker="referral"] [data-f="phone"]', '052-555-0190')
    const shown = await page.$eval('[data-picker="referral"] [data-f="budget"]', (el) => el.value)
    check(`${t}: the budget box shows the number with commas`, shown === '6,000', shown)
    await page.$eval('[data-picker="referral"] [data-f="budget"]', (el) => el.scrollIntoView({ block: 'center' }))
    await wait(250)
    await shot('4-referral-window')
    check(`${t}: the referral window: nothing sideways`, (await page.evaluate(() => { const r = document.querySelector('.modal')?.getBoundingClientRect(); return !!r && r.left >= -1 && r.right <= innerWidth + 1 })))
    await press('[data-act="send-referral"]', 1600)
    const mine = await page.evaluate((phoneRe) => {
      const e = [...document.querySelectorAll('[data-ref-post]')].find((x) => x.querySelector('h3')?.textContent.includes('שוכר שמחפש בחיפה'))
      if (!e) return null
      const card = e.closest('.fb') ?? e
      const fact = (k) => e.querySelector(`[data-ref="${k}"]`)?.textContent.replace(/\s+/g, ' ').trim() ?? null
      return { place: fact('place'), who: fact('who'), budget: fact('budget'), phone: new RegExp(phoneRe).test(card.textContent), name: card.textContent.includes('לקוח לבדיקה') }
    }, PHONE.source)
    check(`${t}: the new referral post: "חיפה, כרמליה", "שוכר", the budget a month`, mine?.place === 'חיפה, כרמליה' && mine.who === 'שוכר' && /^עד (₪)?6,000( ₪)? לחודש$/.test(mine.budget ?? ''), mine)
    check(`${t}: the new referral post has neither the client's name nor a phone`, mine && !mine.phone && !mine.name, mine)
    await page.evaluate(() => {
      const e = [...document.querySelectorAll('[data-ref-post]')].find((x) => x.querySelector('h3')?.textContent.includes('שוכר שמחפש בחיפה'))
      e?.closest('.fb')?.scrollIntoView({ block: 'center' })
    })
    await wait(400)
    await shot('5-referral-mine')

    check(`${t}: no page errors`, errors.length === 0, errors.slice(0, 3))
    check(`${t}: nothing sent anywhere (no request other than GET)`, outside.length === 0, outside.slice(0, 5))
    await ctx.close()
  }
}

// ------------------------------------------------------------------ the code
const read = (p) => readFileSync(p, 'utf8')
const wa = read('src/green/whatsapp.ts')
const ga = read('src/green/GreenActions.tsx')
const card = read('src/components/CommunityCard.tsx')
check('code: the neighbourhood and the street are read only from the lists of the city the message named', /export function placeFromText\(text: string, city: string, lists: Lists\): FoundPlace/.test(wa) && /if \(!p\.city\) return/.test(ga) && /d\.city !== p\.city \? d/.test(ga))
check('code: a field the broker already filled is never overwritten', /hood: d\.hood \|\| found\.hood, street: d\.street \|\| found\.street/.test(ga))
check('code: the referral post has no route and no terms box any more', !/ci-route|ci-terms|REFERRAL_DISCLAIMER/.test(card))
const BASE = '8976af6'
const changed = execSync(`git diff --name-only ${BASE} 27a4d7a`, { encoding: 'utf8' }).split('\n').filter(Boolean)
const fresh = execSync(`git diff --name-only --diff-filter=A ${BASE} 27a4d7a`, { encoding: 'utf8' }).split('\n').filter(Boolean)
const all = [...changed, ...fresh]
check('code: nothing in the server, D1, yad2.ts, the yad2-import check or the agent area is touched', !all.some((f) => /^server\/|yad2\.ts$|yad2-import-check|^src\/agent\/(?!AgentPage\.tsx$)/.test(f)) /* prompt 37 redesigned AgentPage.tsx */, all)
const deleted = execSync(`git diff --name-only --diff-filter=D ${BASE}`, { encoding: 'utf8' }).trim()
check('code: no file was deleted', deleted === '', deleted)
const added = execSync(`git diff -U0 ${BASE} -- src`, { encoding: 'utf8' }).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
check('code: no dashes in what was added, and "סוכן" only in the office pages and the agent area: it is in the agent area, and not in the community, the CRM, the owner pages or the shared parts (the rule since prompt 45)', !added.some((l) => /[–—]/.test(l)) && execSync('git grep -l "סוכן" -- src/community src/crm src/owner src/green src/components src/layout src/templates src/data src/lib src/agent/AgentArea.tsx', { encoding: 'utf8' }).trim() === 'src/agent/AgentArea.tsx', added.filter((l) => /[–—]/.test(l)).slice(0, 3))

await browser.close()
console.log(results.join('\n'))
const fails = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - fails} passed, ${fails} failed`)
console.log(fails ? `\n${fails} FAILED` : '\nALL CHECKS PASSED')
process.exit(fails ? 1 : 0)
