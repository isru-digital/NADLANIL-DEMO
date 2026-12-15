// Prompt 37 (Itzik 11.12.2026): the broker's personal page, /agent/:slug, is redesigned. Only how it looks and how it
// scrolls changed, not what it says and not the data.
//   1. a field the broker did not fill in is not shown at all: no hole, no line in its place, nothing of the example
//   2. nothing covers the line "רישיון מתווך מספר" (the round arrow of the demo floated over it), nor any other text
//   3. at 390 the page does not scroll sideways, with the gallery and the properties sliding inside their own rows
//   and beside them: the cover of the first screen, the numbers that count up from the broker's own answers, the three
//   words, the card of the deal, the tags, the gallery, reduced motion, and that only the page's two files were touched.
// The page keeps its own light palette by day and by night (scripts/day-night-check.mjs), so "night" here is the same
// page with the night mode on, and it is checked that it reads just as well.
// Usage: node scripts/prompt37-check.mjs      (the green dev server on 5240; BASE_GREEN overrides the address)
import puppeteer from 'puppeteer-core'
import { closeSafely, guard, settle } from './chrome-path.mjs'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = '_visual/p37-check'
mkdirSync(out, { recursive: true })
const wait = (ms) => settle(() => browser, ms) // prompt 53: the short wait, and then until the page has settled
const results = []
const check = (name, ok, detail) => {
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ']'}`)
}
const browser = await puppeteer.launch({ executablePath: (await import('./chrome-path.mjs')).CHROME_PATH, headless: 'new', protocolTimeout: 300000, args: ['--hide-scrollbars'] })
guard(() => browser) // prompt 53: a crash in the middle closes the browser and leaves with code 2
const root = new URL(green).pathname.replace(/\/$/, '') // the pictures of the build are served beside the page
const img = (n) => `${root}/img/prop-0${n}.webp`

// a broker who filled in everything, with a gallery (the example user's page has none), and one who filled in the
// least there is: a name and a phone
const FULL = {
  name: 'נועה ברק',
  gender: 'f',
  office: 'משרד תיווך בדיקה',
  photo: `${root}/img/broker-01.webp`,
  licenseFile: 'r.pdf',
  licenseNo: '654321',
  years: 9,
  areas: ['tlv', 'haifa'],
  specialties: ['יוקרה', 'השקעות', 'דירות מגורים', 'פרויקטים חדשים'],
  clients: ['משפחות', 'משקיעים'],
  languages: ['עברית', 'אנגלית'],
  style: 'sharp',
  threeWords: ['יסודית', 'זמינה', 'ישרה'],
  proudDeal: 'העסקה שאני הכי גאה בה: זוג צעיר שקנה דירה ראשונה בלי לוותר על המרפסת.',
  firstLine: 'אני לא ממהרת, אני מדייקת.',
  offHours: 'טיולים',
  gallery: [img(1), img(2), img(3), img(1), img(2)],
  phone: '050-7654321',
  whatsapp: '050-7654321',
  email: 'noa@example.com',
}
const BARE = { name: 'דן שקט', gender: 'm', office: '', photo: '', licenseFile: '', licenseNo: '', years: 0, areas: [], specialties: [], clients: [], languages: [], style: '', threeWords: ['', '', ''], proudDeal: '', firstLine: '', offHours: '', gallery: [], phone: '050-1112223', whatsapp: '', email: '' }
// two of three words, a deal with no label in front of it, and the rest left out
const PART = { ...BARE, name: 'מיכל חלקי', gender: 'f', years: 4, threeWords: ['קשובה', '', 'חדה'], proudDeal: 'מכרתי בית ילדות תוך שבוע, במחיר שהמשפחה לא האמינה שיגיע.', languages: ['עברית'] }
const slug = (n) => encodeURIComponent(n.trim().replace(/\s+/g, '-'))

/** The weakest contrast of an element's words against what is painted behind them (a gradient counts with every stop). */
const contrastOf = (page, sel) =>
  page.evaluate((s) => {
    const rgb = (c) => {
      const m = c.match(/color\(srgb ([^)]+)\)/)
      if (m) {
        const p = m[1].split(/[ /]+/).filter(Boolean).map(Number)
        return [p[0] * 255, p[1] * 255, p[2] * 255, p[3] ?? 1]
      }
      return (c.match(/[\d.]+/g) ?? []).map(Number)
    }
    const el = document.querySelector(s)
    if (!el) return null
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const chain = []
    for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n))
    let bgs = [[255, 255, 255]]
    const over = ([r, g, b, a = 1], under) => [r * a + under[0] * (1 - a), g * a + under[1] * (1 - a), b * a + under[2] * (1 - a)]
    for (const st of chain) {
      const c = rgb(st.backgroundColor)
      if (c.length >= 3 && (c[3] ?? 1) > 0) bgs = bgs.map((u) => over(c, u))
      const stops = (st.backgroundImage.match(/rgba?\([^)]+\)|color\(srgb [^)]+\)/g) ?? []).map(rgb)
      if (stops.length && !st.backgroundClip.includes('text')) bgs = bgs.flatMap((u) => stops.map((x) => over(x, u)))
    }
    const l1 = lum(rgb(getComputedStyle(el).color))
    return Math.min(
      ...bgs.map((bg) => {
        const l2 = lum(bg)
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
      }),
    )
  }, sel)

/** Is the element, brought to the middle of the screen, the thing that is really there (nothing lies over its words)? */
const uncovered = (page, sel) =>
  page.evaluate(async (s) => {
    const el = document.querySelector(s)
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    await new Promise((r) => setTimeout(r, 250))
    const r = el.getBoundingClientRect()
    const hits = [0.08, 0.5, 0.92].map((k) => document.elementFromPoint(r.left + r.width * k, r.top + r.height / 2))
    return hits.every((h) => h && (el.contains(h) || h.contains(el)))
  }, sel)
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const walk = (page) =>
  page.evaluate(async () => {
    let worst = 0
    for (let y = 0; y < document.body.scrollHeight; y += 420) {
      window.scrollTo(0, y)
      await new Promise((r) => setTimeout(r, 140))
      worst = Math.max(worst, document.documentElement.scrollWidth - document.documentElement.clientWidth, Math.abs(window.scrollX))
    }
    return worst
  })

const VIEWS = [
  ['phone day', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'day'],
  ['phone night', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'night'],
  ['desktop', { width: 1440, height: 900 }, 'day'],
]
const looks = {}

for (const [t, vp, mode] of VIEWS) {
  const phone = vp.width < 700
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewport(vp)
  await page.evaluateOnNewDocument((m) => {
    try {
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 }))
    } catch {}
  }, mode)
  const open = async (profile) => {
    await page.goto(green + '/', { waitUntil: 'load' })
    await page.evaluate((p) => localStorage.setItem('nadlanup-agent-v1', JSON.stringify({ stage: 'ready', step: 0, paidAt: '2026-12-01T10:00:00.000Z', profile: p })), profile)
    await page.goto(`${green}/agent/${slug(profile.name)}`, { waitUntil: 'networkidle0' })
    await wait(1700)
  }
  const shot = (name) => page.screenshot({ path: `${out}/${t.replace(' ', '-')}-${name}.png` })

  // ================================================================ the full page
  await open(FULL)
  const top = await page.evaluate(() => {
    const r = (s) => document.querySelector(s)?.getBoundingClientRect()
    const cs = (s) => getComputedStyle(document.querySelector(s))
    const h1 = r('.agp-hero h1')
    const ph = r('.agp-arch img')
    const tg = r('.agp-tagline')
    return {
      mode: document.documentElement.dataset.mode,
      h1: document.querySelector('.agp-hero h1').textContent,
      h1Size: parseFloat(cs('.agp-hero h1').fontSize),
      h1Top: h1.top,
      h1Bottom: h1.bottom,
      photoH: ph.height,
      photoW: ph.width,
      photoTop: ph.top,
      photoOk: document.querySelector('.agp-arch img').naturalWidth > 0,
      tag: document.querySelector('.agp-tagline').textContent.trim(),
      tagSize: parseFloat(cs('.agp-tagline').fontSize),
      tagFont: cs('.agp-tagline').fontFamily,
      tagTop: tg.top,
      vh: innerHeight,
      vw: innerWidth,
      bar: cs('.agp-bar').position,
      back: !!document.querySelector('.agp-bar .back-btn'),
      backIn: !!document.querySelector('.agp-nav .agp-bar'),
      actions: cs('.agp-actions').display,
      actionLinks: [...document.querySelectorAll('.agp-actions a')].map((a) => a.textContent.trim()),
    }
  })
  check(`${t}: the page keeps its own light palette (the night mode does not darken it)`, top.mode === 'day', top.mode)
  check(`${t}: the name is large on the cover (${Math.round(top.h1Size)}px)`, top.h1 === FULL.name && top.h1Size >= (phone ? 50 : 64) && top.photoOk, [top.h1Size, top.photoOk])
  check(`${t}: the opening line is set as a headline: the broker's own words, in the serif, ${Math.round(top.tagSize)}px`, top.tag === FULL.firstLine && top.tagSize >= 24 && /Frank Ruhl/.test(top.tagFont), [top.tag, top.tagSize, top.tagFont])
  if (phone) {
    check(`${t}: the first screen is a cover: the photo is the full width and close to half the screen's height or more`, top.photoW >= top.vw - 1 && top.photoH >= top.vh * 0.45 && top.photoTop < top.vh * 0.25, [top.photoW, top.photoH, top.vh])
    check(`${t}: ... and the name and the start of the opening line are on it, above the two fixed buttons`, top.h1Top > top.photoTop && top.h1Bottom < top.vh - 76 && top.tagTop < top.vh - 76, [top.h1Top, top.h1Bottom, top.tagTop, top.vh])
    check(`${t}: the two fixed buttons at the bottom are as they were: "וואטסאפ" and "התקשרו"`, top.actions === 'grid' && top.actionLinks.join() === 'וואטסאפ,התקשרו', [top.actions, top.actionLinks])
  } else {
    check(`${t}: the photo is large beside the name (${Math.round(top.photoW)}x${Math.round(top.photoH)})`, top.photoW >= 520 && top.photoH >= 560, [top.photoW, top.photoH])
    check(`${t}: the fixed phone buttons stay hidden on a wide screen`, top.actions === 'none', top.actions)
  }
  await shot('1-cover')

  // ---- 2. nothing covers the licence line, nor the other words of the cover
  check(`${t}: the demo's arrow is in the bar at the top, in the flow of the page: it floats over nothing`, top.back && top.backIn && top.bar !== 'fixed' && top.bar !== 'absolute', [top.bar, top.backIn])
  const lic = await page.evaluate(() => document.querySelector('[data-line="license"]')?.textContent.replace(/\s+/g, ' ').trim())
  check(`${t}: the line "רישיון מתווך מספר ${FULL.licenseNo}" is there`, lic === `רישיון מתווך מספר ${FULL.licenseNo}`, lic)
  await page.evaluate(() => window.scrollTo(0, 0))
  await wait(200)
  const atLoad = await page.evaluate(() => {
    const el = document.querySelector('[data-line="license"]')
    const r = el.getBoundingClientRect()
    const floats = [...document.querySelectorAll('.agp *')].filter((n) => ['fixed', 'sticky'].includes(getComputedStyle(n).position) && getComputedStyle(n).display !== 'none')
    const over = floats
      .filter((n) => {
        const f = n.getBoundingClientRect()
        return f.width > 0 && f.left < r.right && f.right > r.left && f.top < r.bottom && f.bottom > r.top
      })
      .map((n) => String(n.className))
    return { over, floats: floats.map((n) => String(n.className).split(' ')[0]) }
  })
  check(`${t}: as the page opens, no fixed or sticky part lies over the licence line`, atLoad.over.length === 0, atLoad)
  check(`${t}: the only parts that stay on the screen are the bar at the top${phone ? ' and the two buttons at the bottom' : ''}`, atLoad.floats.every((c) => ['agp-nav', 'agp-actions'].includes(c)), atLoad.floats)
  for (const [what, sel] of [
    ['the licence line', '[data-line="license"]'],
    ['the office', '.agp-trust li:last-child'],
    ['the opening line', '.agp-tagline'],
    ['the name', '.agp-hero h1'],
    ['the first tag', '.agp-chip.is-a'],
    ['the path', '.agp-crumbs'],
    ['the numbers', '.agp-stats'],
  ])
    check(`${t}: nothing covers ${what}`, (await uncovered(page, sel)) === true)
  await page.evaluate(() => document.querySelector('[data-line="license"]').scrollIntoView({ block: 'center' }))
  await wait(300)
  await shot('2-licence-line')

  // ---- the numbers count up, from the broker's own answers
  const want = [`${FULL.years}+`, String(FULL.areas.length), String(FULL.languages.length), String(FULL.specialties.length)]
  await open(FULL)
  if (phone) {
    const seen = await page.evaluate(async () => {
      const dt = document.querySelector('.agp-stats dt')
      const vals = []
      dt.scrollIntoView({ block: 'center' })
      for (let i = 0; i < 40; i++) {
        vals.push(parseInt(dt.textContent, 10))
        await new Promise((r) => setTimeout(r, 55))
      }
      return vals
    })
    const moving = seen.slice(seen.indexOf(Math.min(...seen)))
    check(`${t}: the years count up when the numbers come into view, and stop on ${FULL.years}`, new Set(seen).size >= 4 && moving.every((v, i) => i === 0 || v >= moving[i - 1]) && seen.at(-1) === FULL.years, seen.join(' '))
  }
  await wait(1900)
  const nums = await page.evaluate(() => ({ n: [...document.querySelectorAll('.agp-stats dt')].map((d) => d.textContent.trim()), l: [...document.querySelectorAll('.agp-stats dd')].map((d) => d.textContent.trim()) }))
  check(`${t}: the numbers are the broker's own: ${want.join(', ')}`, nums.n.join() === want.join() && nums.l.join() === 'שנות ניסיון,אזורי עבודה,שפות,תחומי התמחות', nums)

  // ---- the deal, the three words, the tags, the map
  const mid = await page.evaluate(() => {
    const q = (s) => [...document.querySelectorAll(s)]
    const words = q('.agp-word').map((w) => ({ t: w.textContent, size: parseFloat(getComputedStyle(w).fontSize), l: w.getBoundingClientRect().left, r: w.getBoundingClientRect().right }))
    const card = document.querySelector('.agp-areas-map').getBoundingClientRect()
    return {
      proud: document.querySelector('.agp-proud blockquote')?.textContent.trim(),
      kick: document.querySelector('.agp-proud-kick')?.textContent.trim(),
      about: q('.agp-about-text > p').map((p) => p.textContent.trim()),
      words,
      vw: document.documentElement.clientWidth,
      areas: q('[data-tags="areas"] li').map((l) => l.textContent.trim()),
      langs: q('[data-tags="languages"] li').map((l) => l.textContent.trim()),
      spec: q('.agp-spec-card h3').map((l) => l.textContent.trim()),
      mapIn: !!document.querySelector('.agp-areas-map .agm'),
      mapOn: q('.agp-areas-map .agm-node.is-on').length,
      mapNames: q('.agp-areas-map .agm-node em').map((e) => e.textContent),
      mapFits: q('.agp-areas-map .agm-node em').every((e) => {
        const r = e.getBoundingClientRect()
        return r.left >= card.left - 1 && r.right <= card.right + 1
      }),
    }
  })
  check(`${t}: "העסקה שאני הכי גאה בה" has a quote card of its own, and its title is not said twice`, mid.kick === 'העסקה שאני הכי גאה בה' && mid.proud === 'זוג צעיר שקנה דירה ראשונה בלי לוותר על המרפסת.', [mid.kick, mid.proud])
  check(`${t}: ... and it is not repeated in the text beside it`, mid.about.length >= 3 && !mid.about.some((p) => p.includes('זוג צעיר')), mid.about)
  check(`${t}: the three words are a strip of big words (${mid.words.map((w) => Math.round(w.size)).join(', ')}px), none cut by the edge`, mid.words.map((w) => w.t).join() === FULL.threeWords.join() && mid.words.every((w) => w.size >= 44 && w.l >= 0 && w.r <= mid.vw), mid.words)
  check(`${t}: the areas, the specialties and the languages are tags, each one the broker's own`, mid.areas.join() === 'תל אביב והמרכז,חיפה והכרמל' && mid.langs.join() === FULL.languages.join() && mid.spec.join() === FULL.specialties.join(), [mid.areas, mid.langs, mid.spec])
  check(`${t}: the map of the areas is on its own card, with the two areas lit and their names inside the card`, mid.mapIn && mid.mapOn === 2 && mid.mapNames.length === 2 && mid.mapFits, [mid.mapOn, mid.mapNames, mid.mapFits])
  for (const [what, sel] of [
    ['the deal', '.agp-proud blockquote'],
    ['the words', '.agp-word.is-1'],
    ['the area tags', '[data-tags="areas"] li'],
    ['the map', '.agp-areas-map'],
  ])
    check(`${t}: nothing covers ${what}`, (await uncovered(page, sel)) === true)

  // ---- the gallery slides sideways, inside its own row
  const gal = await page.evaluate(async () => {
    const g = document.querySelector('.agp-gallery')
    g.scrollIntoView({ block: 'center' })
    await new Promise((r) => setTimeout(r, 500))
    const cs = getComputedStyle(g)
    const first = g.firstElementChild
    const start = g.scrollLeft
    g.scrollBy({ left: -(first.offsetWidth + 12), behavior: 'auto' })
    await new Promise((r) => setTimeout(r, 500))
    const moved = g.scrollLeft
    const second = g.children[1].getBoundingClientRect()
    const box = g.getBoundingClientRect()
    return {
      n: g.children.length,
      ox: cs.overflowX,
      snap: cs.scrollSnapType,
      align: getComputedStyle(first).scrollSnapAlign,
      wider: g.scrollWidth > g.clientWidth + 20,
      start,
      moved,
      snapped: Math.abs(second.right - (box.right - parseFloat(cs.scrollPaddingRight || '0'))) <= 3,
      w: first.offsetWidth,
      vw: innerWidth,
      count: first.querySelector('figcaption')?.textContent.trim(),
      loaded: [...g.querySelectorAll('img')].slice(0, 2).every((i) => i.complete && i.naturalWidth > 0),
      pageX: window.scrollX,
    }
  })
  check(`${t}: the gallery is one row that slides sideways and stops on a picture (${gal.n} pictures, ${gal.w}px each)`, gal.n === 5 && gal.ox === 'auto' && gal.snap.startsWith('x') && gal.align !== 'none' && gal.wider && gal.count === '1/5' && gal.loaded, gal)
  check(`${t}: sliding it moves the row and not the page, and it lands on the next picture`, gal.moved !== gal.start && gal.snapped && gal.pageX === 0, gal)
  if (phone) check(`${t}: on a phone a picture fills most of the screen, with the next one peeking in`, gal.w >= gal.vw * 0.7 && gal.w <= gal.vw * 0.85, [gal.w, gal.vw])
  else {
    const before = await page.evaluate(() => document.querySelector('.agp-gallery').scrollLeft)
    await page.click('.agp-gal-nav button:last-child')
    await wait(900)
    const after = await page.evaluate(() => document.querySelector('.agp-gallery').scrollLeft)
    check(`${t}: the arrow under the gallery brings the next picture`, after < before, [before, after])
  }
  await shot('3-gallery')

  // ---- 3. no sideways scroll, anywhere down the page
  const side = [await sideways(page), await walk(page)]
  check(`${t}: the page does not scroll sideways (${vp.width} wide)`, side[0] <= 0 && side[1] <= 0, side)
  if (phone) {
    const props = await page.evaluate(() => {
      const p = document.querySelector('.agp-props')
      return { ox: getComputedStyle(p).overflowX, wider: p.scrollWidth > p.clientWidth + 20 }
    })
    check(`${t}: the properties slide sideways in their own row too`, props.ox === 'auto' && props.wider, props)
  }

  // ---- it reads: by day and with the night mode on
  const pairs = {
    'the opening line': '.agp-tagline',
    'the licence line': '[data-line="license"]',
    'the line above the name': '.agp-eyebrow',
    'the path': '.agp-crumbs li:nth-child(2)',
    'a tag of the cover': '.agp-chip.is-b',
    'a number': '.agp-stats dt',
    'the word under a number': '.agp-stats dd',
    "the deal's title": '.agp-proud-kick',
    'the deal': '.agp-proud blockquote',
    'the first big word': '.agp-word.is-1',
    'an area tag': '[data-tags="areas"] li',
    'a language tag': '[data-tags="languages"] li',
    'a client tag': '.agp-clients li',
    'a specialty': '.agp-spec-card h3',
    'the about text': '.agp-about-text > p',
    "a picture's number": '.agp-gal figcaption',
  }
  const ink = {}
  for (const [what, sel] of Object.entries(pairs)) ink[what] = Math.round((await contrastOf(page, sel)) * 10) / 10
  const weak = Object.entries(ink).filter(([, c]) => !(c >= 4.5))
  check(`${t}: every line reads clearly, 4.5:1 or more (the weakest: ${Math.min(...Object.values(ink))})`, weak.length === 0, ink)
  const touch = await page.evaluate(() => [...document.querySelectorAll('.agp-nav .back-btn, .agp-wa-pill, .agp-gal-nav button, .agp-faq button, .agp-actions a')].filter((b) => b.getBoundingClientRect().height > 0).map((b) => Math.round(b.getBoundingClientRect().height)))
  check(`${t}: what is pressed is 44px or more`, touch.every((h) => h >= 44), touch)
  looks[t] = await page.evaluate(() =>
    ['.agp', '.agp-hero', '.agp-tagline', '.agp-stats', '.agp-proud', '.agp-words-sec']
      .map((s) => {
        const c = getComputedStyle(document.querySelector(s))
        return c.backgroundColor + c.color
      })
      .join('|'),
  )

  // ---- reduced motion: nothing waits for an animation
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await open(FULL)
  const calm = await page.evaluate(async () => {
    const hidden = [...document.querySelectorAll('.agp .reveal')].filter((r) => parseFloat(getComputedStyle(r).opacity) < 1 || getComputedStyle(r).transform !== 'none').length
    const dt = document.querySelector('.agp-stats dt')
    dt.scrollIntoView({ block: 'center' })
    const vals = []
    for (let i = 0; i < 8; i++) {
      vals.push(dt.textContent.trim())
      await new Promise((r) => setTimeout(r, 60))
    }
    return { hidden, vals: [...new Set(vals)], hero: parseFloat(getComputedStyle(document.querySelector('.agp-hero h1')).opacity) }
  })
  check(`${t}: with reduced motion every part is simply there, and the numbers do not run`, calm.hidden === 0 && calm.vals.join() === `${FULL.years}+` && calm.hero === 1, calm)
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }])

  // ================================================================ 1. a broker who filled in almost nothing
  await open(BARE)
  const bare = await page.evaluate(() => {
    const has = (s) => !!document.querySelector(s)
    const text = document.querySelector('.agp').innerText
    const empties = [...document.querySelectorAll('.agp li, .agp dd, .agp dt, .agp h2, .agp h3, .agp p, .agp blockquote, .agp-chip, .agp-eyebrow, .agp-tagline')].filter((n) => !n.textContent.trim()).map((n) => String(n.className) || n.tagName)
    return {
      h1: document.querySelector('.agp-hero h1')?.textContent,
      shown: ['.agp-tagline', '.agp-trust', '[data-line="license"]', '.agp-chip', '.agp-numbers', '.agp-stats', '.agp-proud', '#spec', '.agp-clients', '.agp-words-sec', '.agp-word', '#areas', '.agp-areas-map', '.agp-langs', '#gallery', '.agp-gallery', '.agp-style', '.agp-arch img', 'a[href^="mailto:"]'].filter(has),
      nav: [...document.querySelectorAll('.agp-nav nav a')].map((a) => a.getAttribute('href')),
      faq: [...document.querySelectorAll('.agp-faq button')].map((b) => b.textContent.trim()),
      about: [...document.querySelectorAll('.agp-about-text > p')].map((p) => p.textContent.trim()),
      eyebrow: document.querySelector('.agp-eyebrow')?.textContent.trim(),
      empties,
      junk: /undefined|null|NaN/.test(text),
      text,
      initial: document.querySelector('.agp-arch > span')?.textContent,
    }
  })
  const borrowed = /מאיה|לנדאו|קודם נבין|משפחה שחיפשה|סבלנית|בכל הארץ|שנות ניסיון|רישיון/g
  check(`${t}, nothing filled in: the page is the broker's, with the name and the first letter in place of a photo`, bare.h1 === BARE.name && bare.initial === 'ד' && bare.eyebrow === 'מתווך נדל"ן', [bare.h1, bare.initial, bare.eyebrow])
  check(`${t}, nothing filled in: no opening line, licence, office, tags, numbers, deal, specialties, clients, words, areas, map, languages, gallery, style or mail`, bare.shown.length === 0, bare.shown)
  check(`${t}, nothing filled in: the bar at the top and the questions do not point at what is not there`, !bare.nav.includes('#spec') && !bare.nav.includes('#areas') && bare.faq.length === 2 && !bare.faq.some((q) => /שפות|אזורים/.test(q)), [bare.nav, bare.faq])
  check(`${t}, nothing filled in: no empty line, tag or title is left as a hole`, bare.empties.length === 0 && !bare.junk, bare.empties)
  check(`${t}, nothing filled in: nothing of the example broker and no line in place of an answer`, !bare.text.match(borrowed), bare.text.match(borrowed))
  check(`${t}, nothing filled in: the text about the broker says only what is known`, bare.about.join(' | ') === 'אני מלווה לקוחות.', bare.about)
  const bareSide = [await sideways(page), await walk(page)]
  check(`${t}, nothing filled in: the page does not scroll sideways`, bareSide[0] <= 0 && bareSide[1] <= 0, bareSide)
  await page.evaluate(() => window.scrollTo(0, 0))
  await wait(300)
  await shot('4-nothing-filled')

  // ---- a broker who filled in a part
  await open(PART)
  const part = await page.evaluate(() => ({
    words: [...document.querySelectorAll('.agp-word')].map((w) => w.textContent),
    proud: document.querySelector('.agp-proud blockquote')?.textContent.trim(),
    stats: [...document.querySelectorAll('.agp-stats > div')].map((d) => d.textContent.trim()),
    langs: [...document.querySelectorAll('[data-tags="languages"] li')].map((l) => l.textContent.trim()),
    areasTags: !!document.querySelector('[data-tags="areas"]'),
    map: !!document.querySelector('.agp-areas-map'),
    chips: [...document.querySelectorAll('.agp-chip')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()),
  }))
  check(`${t}, a part filled in: two words are two words, and a deal with no title in front is said whole`, part.words.join() === 'קשובה,חדה' && part.proud === PART.proudDeal, [part.words, part.proud])
  check(`${t}, a part filled in: only the numbers that are there (the years and one language), and no area or map`, part.stats.join() === '4+שנות ניסיון,1שפות' && part.langs.join() === 'עברית' && !part.areasTags && !part.map, part)
  check(`${t}, a part filled in: with no licence the first tag is the years, and there is no tag for an area`, part.chips.join(' | ') === '4+שנות ניסיון | עברית', part.chips)
  check(`${t}, a part filled in: the page does not scroll sideways`, (await sideways(page)) <= 0)

  check(`${t}: no page errors`, errors.length === 0, errors.slice(0, 2))
  await ctx.close()
}
check('the page looks the same by day and with the night mode on (its own light palette)', looks['phone day'] === looks['phone night'], [looks['phone day'], looks['phone night']])

// ---------------------------------------------------------------- the code
// the change of prompt 37 itself: from the commit before it to its own commit (later prompts touch other files)
const BASE = '7cf9347'
const DONE = '1e1985b'
const run = (c) => execSync(c, { encoding: 'utf8' })
const all = run(`git diff --name-only ${BASE} ${DONE}`).split('\n').filter(Boolean)
const site = all.filter((f) => !f.startsWith('scripts/') && !f.startsWith('_visual/') && f !== 'tsconfig.tsbuildinfo')
check('code: only the page and its stylesheet were changed on the site', site.every((f) => ['src/agent/AgentPage.tsx', 'src/styles/agent-page.css'].includes(f)), site)
check('code: the wizard, agentData.ts, the agent area, yad2.ts, the server and D1 are not touched', !all.some((f) => /^server\/|yad2\.ts$|yad2-import-check|AgentWizard|agentData|AgentArea|useAgent|AreasMap|ProfilePreview|AgentTeaser|^src\/styles\/agent\.css$/.test(f)), all)
check('code: no file was deleted', run(`git diff --name-only --diff-filter=D ${BASE} ${DONE}`).trim() === '')
const added = run(`git diff -U0 ${BASE} ${DONE} -- src`).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
check('code: no long dashes and no "סוכן" in what was added', !added.some((l) => /[\u2013\u2014]|סוכן/.test(l)), added.filter((l) => /[\u2013\u2014]|סוכן/.test(l)).slice(0, 3))
const css = readFileSync('src/styles/agent-page.css', 'utf8')
const moved = [...css.matchAll(/transition:([^;]+);/g)].map((m) => m[1].replace(/\s+/g, ' ').trim()).filter((v) => /\b(width|height|top|left|right|bottom|margin|padding)\b/.test(v))
check('code: the stylesheet answers to reduced motion, and nothing animates a size or a place', /prefers-reduced-motion: reduce/.test(css) && moved.length === 0 && !/@keyframes/.test(css), moved)

await closeSafely(browser)
console.log(results.join('\n'))
const fails = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - fails} passed, ${fails} failed`)
console.log(fails ? '\nSOME CHECKS FAILED' : '\nALL CHECKS PASSED')
process.exit(fails ? 1 : 0)
