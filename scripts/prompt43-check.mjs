// פרומפט 43 - עמוד ההצטרפות למשרד (/join/office): קריאות ורצף, בלי מחירון ובלי מילון ריק.
// הבדיקה פותחת את העמוד בדמו המקומי ולא שולחת ולא שומרת שום דבר.
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב):
//  1. אין גלילה הצידה בעמוד, בראש העמוד, באמצע ובסוף.
//  2. אין בעמוד אף מחיר ואף חישוב: בלי ₪, בלי "לחודש", בלי מחירון ובלי מחשבון. SHOW_CALC נשאר false,
//     ו-PriceList.tsx וקבצי pricing לא השתנו.
//  3. הטקסט "NADLANUP | רשת תיווך נדל"ן ארצית" וארבע הפסקאות שלו לא השתנו במילה אחת, ומוצגים כארבעה כרטיסים
//     קצרים, כל אחד עם אייקון קטן.
//  4. מילון המונחים הריק ("יתווסף בהמשך") מוסתר מהגולש לגמרי.
//  5. בטלפון יש רק סרגל תחתון אחד (jo-sticky), הוא אטום, והפס של בהיר/כהה לא מכסה אותו ולא את הכפתור שלו,
//     והוא עצמו נשאר גלוי וניתן ללחיצה.
//  6. טבלת "מה בכל מסלול": עמודת התיאור רחבה, סימוני V ו-X גדולים ובלי אדום, שורות בגובה נוח, והעמודה של
//     המשרד מודגשת.
//  7. ניגודיות טובה ביום ובלילה, והקוד: השרת, yad2 והמתג המשותף של בהיר/כהה לא השתנו.
// שימוש: node scripts/prompt43-check.mjs [outDir]
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_visual/p43-check'
mkdirSync(out, { recursive: true })
const BASE = '44c36fc' // the commit of prompt 42
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ']' : ''}`
  results.push(line)
  console.log(line)
}

// the words of the network, as Itzik wrote them (24.11.2026): not one word may change
const ABOUT = [
  'NADLANUP | רשת תיווך נדל"ן ארצית',
  'NADLANUP היא רשת תיווך נדל"ן ארצית הפועלת באמצעות סוכני נדל"ן בעלי רישיון תיווך בתוקף, המצטרפים למשרד במסגרת הסכם התקשרות והשתייכות מקצועית.',
  'הרשת מעניקה לסוכניה מעטפת מקצועית ועסקית הכוללת מערכות טכנולוגיות, הכשרות, קהילה מקצועית, תמיכה שוטפת, שירותי שיווק ופרסום משרדיים וכלים לפיתוח פעילות התיווך.',
  'סוכני הרשת פועלים במסגרת נהלי המשרד, תוך שמירה על עצמאותם העסקית בהתאם להסכם ההתקשרות, להוראות הדין ולהסדרי המשרד עם ספקיו.',
  'שירותי הפרסום הניתנים לסוכני המשרד מופעלים במסגרת פעילות המשרד, בכפוף לתנאי ההתקשרות עם ספקי הפרסום ולאישורים הנדרשים מהם.',
]

// ---------------------------------------------------------------- the code
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8' }).trim()
const next = git(`rev-list --reverse ${BASE}..HEAD`).split('\n').filter(Boolean)[0]
const changed = (next ? git(`diff --name-only ${BASE} ${next}`) : git(`diff --name-only ${BASE}`)).split('\n').filter(Boolean)
const src = readFileSync('src/join/JoinOffice.tsx', 'utf8')
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
check('code: the server folder is untouched', !changed.some((f) => f.startsWith('server/')), changed)
check('code: yad2.ts and its check are untouched', !changed.some((f) => /yad2/.test(f)), changed)
check('code: PriceList.tsx and the pricing files are untouched', !changed.some((f) => /PriceList|pricing/i.test(f)), changed)
check('code: the shared light and dark switch is untouched', !changed.some((f) => /DayNightSwitch|day-night\.css|dayNight/.test(f)), changed)
check('code: in src only the office page and its two style files changed', changed.filter((f) => f.startsWith('src/')).every((f) => ['src/join/JoinOffice.tsx', 'src/styles/join-green.css', 'src/styles/leads.css'].includes(f)), changed)
check('code: SHOW_CALC is still false', /^const SHOW_CALC = false$/m.test(src))
check('code: the glossary stays in the code, hidden', src.includes('<div className="jo-glossary" data-glossary="placeholder" hidden>') && src.includes('<h3>מילון מונחים</h3>'))
for (const p of ABOUT.slice(1)) check(`code: the paragraph is in the page as written (${p.slice(0, 22)}...)`, src.includes(`<p>${p}</p>`))
check('code: no long dash in the wording', !/[\u2013\u2014]/.test(noComments(src)))

// ---------------------------------------------------------------- the page
const lum = (c) => {
  const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
// the colour of an element and the solid colour behind it (walking up and laying the layers one on another)
const colours = (page, sel, prop = 'color') =>
  page.evaluate(
    (s, p) => {
      const el = document.querySelector(s)
      if (!el) return null
      const parse = (c) => {
        const m = c.match(/[\d.]+/g).map(Number)
        return { rgb: m.slice(0, 3), a: m.length > 3 ? m[3] : 1 }
      }
      const layers = []
      for (let e = el; e; e = e.parentElement) {
        const st = getComputedStyle(e)
        const c = parse(st.backgroundColor)
        if (c.a > 0) layers.push(c)
        if (c.a === 1 && st.backgroundImage === 'none') break
        // a soft gradient: its first colour, as see-through as it really is, and on to what is behind it
        if (st.backgroundImage !== 'none' && c.a === 0) {
          const g = st.backgroundImage.match(/rgba?\([^)]+\)/)
          if (g) layers.push(parse(g[0]))
          if (g && parse(g[0]).a === 1) break
        }
      }
      let bg = [255, 255, 255]
      for (const l of layers.reverse()) bg = bg.map((v, i) => v * (1 - l.a) + l.rgb[i] * l.a)
      return { fg: parse(getComputedStyle(el)[p]).rgb, bg }
    },
    sel,
    prop,
  )
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--hide-scrollbars'] })
const phone = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
for (const [t, vp, mode] of [
  ['phone day', phone, 'day'],
  ['phone night', phone, 'night'],
  ['desktop', { width: 1280, height: 900 }, 'day'],
]) {
  const isPhone = vp.width < 760
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewport(vp)
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await page.goto(green + '/about', { waitUntil: 'load' })
  await page.evaluate((m) => localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 })), mode)
  await page.goto(green + '/join/office', { waitUntil: 'load' })
  await page.waitForSelector('.jo-about', { timeout: 15000 })
  await wait(900)
  const tag = t.replace(' ', '-')
  const to = async (sel, off = 100) => {
    await page.evaluate((s, o) => window.scrollTo(0, document.querySelector(s).getBoundingClientRect().top + scrollY - o), sel, off)
    await wait(500)
  }

  // 2: no price and no calculation
  const money = await page.evaluate(() => {
    const text = document.body.innerText
    return {
      shekel: (text.match(/₪/g) ?? []).length,
      words: (text.match(/ש"ח|שקלים|לחודש|מע"מ|BASIC|PLUS\b|PRO\b|מחירון|מחשבון/g) ?? []).join(' '),
      parts: [...document.querySelectorAll('#calc, .jo-calcs, .jo-chart, .prc, [data-plans], input[type="range"]')].length,
    }
  })
  check(`${t}: no price sign on the page`, money.shekel === 0, money)
  check(`${t}: no word of a price or of a calculation`, money.words === '', money)
  check(`${t}: no price list and no calculator on the page`, money.parts === 0, money)

  // 3: the words of the network
  const about = await page.evaluate(() => {
    const clean = (e) => e.textContent.replace(/\s+/g, ' ').trim()
    const cards = [...document.querySelectorAll('.jo-about-cards > li')]
    return {
      all: [...document.querySelectorAll('.jo-about h2, .jo-about p')].map(clean),
      shown: document.querySelector('.jo-about').innerText.replace(/\s+/g, ' ').trim(),
      cards: cards.length,
      each: cards.every((li) => li.querySelectorAll('p').length === 1 && li.querySelectorAll('.jo-about-ico svg').length === 1 && li.children.length === 2),
      headings: document.querySelectorAll('.jo-about h3, .jo-about h4, .jo-about button, .jo-about a').length,
      seen: cards.every((li) => {
        const r = li.querySelector('p').getBoundingClientRect()
        const st = getComputedStyle(li.querySelector('p'))
        return r.height > 20 && st.display !== 'none' && st.visibility === 'visible' && !st.webkitLineClamp?.match(/\d/) && li.scrollHeight <= li.clientHeight + 1
      }),
      cols: new Set(cards.map((li) => Math.round(li.getBoundingClientRect().left))).size,
      font: parseFloat(getComputedStyle(cards[0].querySelector('p')).fontSize),
      lh: parseFloat(getComputedStyle(cards[0].querySelector('p')).lineHeight) / parseFloat(getComputedStyle(cards[0].querySelector('p')).fontSize),
      tallest: Math.max(...cards.map((li) => li.getBoundingClientRect().height)),
      ico: cards[0].querySelector('.jo-about-ico').getBoundingClientRect().width,
    }
  })
  check(`${t}: the heading and the four paragraphs are word for word`, JSON.stringify(about.all) === JSON.stringify(ABOUT), about.all)
  check(`${t}: nothing else is written in that area`, about.shown === ABOUT.join(' '), about.shown)
  check(`${t}: four cards, each with one paragraph and one small icon`, about.cards === 4 && about.each, about)
  check(`${t}: no added headings, links or "read more" in the cards`, about.headings === 0, about)
  check(`${t}: every paragraph is shown in full, none is cut`, about.seen, about)
  check(`${t}: the cards are ${isPhone ? 'one under another' : 'two in a row'}`, about.cols === (isPhone ? 1 : 2), about)
  check(`${t}: the text is 16px or more with open lines`, about.font >= 16 && about.lh >= 1.5, about)
  check(`${t}: the icon is small`, about.ico >= 32 && about.ico <= 48, about)
  if (isPhone) check(`${t}: a card is short, less than a third of the screen`, about.tallest <= 844 / 3, about)
  const pc = await colours(page, '.jo-about-cards li p')
  check(`${t}: the paragraph reads well on its card (4.5 or more)`, ratio(pc.fg, pc.bg) >= 4.5, ratio(pc.fg, pc.bg).toFixed(2))
  const hc = await colours(page, '.jo-about h2')
  check(`${t}: the heading reads well (4.5 or more)`, ratio(hc.fg, hc.bg) >= 4.5, ratio(hc.fg, hc.bg).toFixed(2))
  const ic = await colours(page, '.jo-about-ico svg')
  check(`${t}: the icon is clear on its tile (3 or more)`, ratio(ic.fg, ic.bg) >= 3, ratio(ic.fg, ic.bg).toFixed(2))
  await to('#about', 20)
  await page.screenshot({ path: `${out}/${tag}-1-about.png` })

  // 4: the empty glossary
  const glossary = await page.evaluate(() => {
    const el = document.querySelector('[data-glossary="placeholder"]')
    const text = document.body.innerText
    return { shown: !!el && (el.getClientRects().length > 0 || getComputedStyle(el).display !== 'none'), words: text.includes('מילון מונחים') || text.includes('יתווסף בהמשך') }
  })
  check(`${t}: the empty glossary takes no place on the page`, !glossary.shown, glossary)
  check(`${t}: a visitor reads neither "מילון מונחים" nor "יתווסף בהמשך"`, !glossary.words, glossary)

  // 6: the comparison
  await to('.jo-table', 150)
  const table = await page.evaluate(() => {
    const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number)
    const rows = [...document.querySelectorAll('.jo-table .jo-row:not(.is-head):not(.is-price)')]
    const marks = [...document.querySelectorAll('.jo-table .jo-row i svg')]
    const tableBox = document.querySelector('.jo-table').getBoundingClientRect()
    const office = document.querySelector('.jo-table .jo-row:not(.is-head) i.is-office')
    const community = document.querySelector('.jo-table .jo-row:not(.is-head) i:not(.is-office)')
    return {
      rows: rows.length,
      what: Math.min(...rows.map((r) => r.querySelector('span').getBoundingClientRect().width)),
      share: Math.min(...rows.map((r) => r.querySelector('span').getBoundingClientRect().width)) / tableBox.width,
      height: Math.min(...rows.map((r) => r.getBoundingClientRect().height)),
      font: parseFloat(getComputedStyle(rows[0].querySelector('span')).fontSize),
      mark: Math.min(...marks.map((m) => m.getBoundingClientRect().width)),
      red: marks.map((m) => [rgb(getComputedStyle(m).color), rgb(getComputedStyle(m).backgroundColor)]).flat().filter(([r, g, b]) => r > g + 25 && r > b + 25),
      opacity: Math.min(...marks.map((m) => Number(getComputedStyle(m).opacity))),
      yes: document.querySelectorAll('.jo-table i.is-yes svg').length,
      no: document.querySelectorAll('.jo-table i.is-no svg').length,
      officeBg: getComputedStyle(office).backgroundColor,
      communityBg: getComputedStyle(community).backgroundColor,
      officeMark: getComputedStyle(office.querySelector('svg')).backgroundColor,
      communityMark: getComputedStyle(document.querySelector('.jo-table i.is-yes:not(.is-office) svg')).backgroundColor,
      officeFills: [...document.querySelectorAll('.jo-table .jo-row:not(.is-head) .is-office')].every((c) => Math.abs(c.getBoundingClientRect().height - c.parentElement.getBoundingClientRect().height) <= 1.5),
      fee: document.querySelector('.jo-row.is-price b.is-office').textContent.trim(),
      feeFits: (() => {
        const b = document.querySelector('.jo-row.is-price b.is-office')
        return b.scrollWidth <= b.clientWidth + 1
      })(),
      inside: [...document.querySelectorAll('.jo-table .jo-row > *')].every((c) => c.getBoundingClientRect().left >= tableBox.left - 1 && c.getBoundingClientRect().right <= tableBox.right + 1),
    }
  })
  check(`${t}: the table has its nine rows, with 12 V marks and 6 X marks`, table.rows === 9 && table.yes === 12 && table.no === 6, table)
  if (isPhone) check(`${t}: the column of words is wide (175px or more, half the table)`, table.what >= 175 && table.share >= 0.5, table)
  check(`${t}: the rows are comfortably high (56px or more)`, table.height >= 56, table)
  check(`${t}: the words of a row are 15px or more`, table.font >= 15, table)
  check(`${t}: the V and X marks are big (28px or more) and fully shown`, table.mark >= 28 && table.opacity === 1, table)
  check(`${t}: no red in the marks`, table.red.length === 0, table.red)
  check(`${t}: the office column is tinted and the community column is not`, table.officeBg !== table.communityBg && !/rgba\(0, 0, 0, 0\)/.test(table.officeBg), table)
  check(`${t}: the office column is tinted along the whole row`, table.officeFills, table)
  check(`${t}: the V of the office is stronger than the V of the community`, table.officeMark !== table.communityMark, table)
  check(`${t}: the fee line is as it was and fits its cell`, table.fee === '0% עמלה למשרד, 100% עמלה לסוכן' && table.feeFits, table)
  check(`${t}: nothing sticks out of the table`, table.inside, table)
  const wc = await colours(page, '.jo-table .jo-row:not(.is-head):not(.is-price) > span')
  check(`${t}: the words of a row read well (4.5 or more)`, ratio(wc.fg, wc.bg) >= 4.5, ratio(wc.fg, wc.bg).toFixed(2))
  for (const [name, sel] of [
    ['the X', '.jo-table i.is-no svg'],
    ['the V of the community', '.jo-table i.is-yes:not(.is-office) svg'],
    ['the V of the office', '.jo-table i.is-office.is-yes svg'],
  ]) {
    const c = await colours(page, sel)
    check(`${t}: ${name} is clear on its circle (3 or more)`, ratio(c.fg, c.bg) >= 3, ratio(c.fg, c.bg).toFixed(2))
  }
  const fc = await colours(page, '.jo-row.is-price b.is-office')
  check(`${t}: the fee line of the office reads well (4.5 or more)`, ratio(fc.fg, fc.bg) >= 4.5, ratio(fc.fg, fc.bg).toFixed(2))
  await page.screenshot({ path: `${out}/${tag}-2-table.png` })

  // 1 and 5: no sideways scroll, and the bottom of the screen, at the top, in the middle and at the end
  const height = await page.evaluate(() => document.documentElement.scrollHeight)
  for (const [where, y] of [
    ['top', 0],
    ['middle', Math.round(height / 2)],
    ['end', height],
  ]) {
    await page.evaluate((v) => window.scrollTo(0, v), y)
    await wait(450)
    check(`${t}, ${where}: nothing slides sideways`, (await sideways(page)) <= 0, await sideways(page))
    const wide = await page.evaluate(() => [...document.querySelectorAll('.jo *')].filter((e) => e.getClientRects().length && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1) && !e.closest('.jo-grid, .jo-hero, .jo-final')).map((e) => e.className?.toString().slice(0, 30)))
    check(`${t}, ${where}: no part is wider than the screen`, wide.length === 0, wide.slice(0, 5))
    const floor = await page.evaluate(() => {
      const box = (e) => {
        const r = e.getBoundingClientRect()
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }
      }
      const fixed = [...document.querySelectorAll('body *')].filter((e) => {
        const st = getComputedStyle(e)
        return ['fixed', 'sticky'].includes(st.position) && st.display !== 'none' && st.visibility === 'visible' && e.getBoundingClientRect().height > 0
      })
      // a bar: a fixed part that sits on the bottom of the screen across most of its width
      const bars = fixed.filter((e) => box(e).bottom >= innerHeight - 2 && box(e).w >= innerWidth * 0.6 && box(e).top > innerHeight / 2).map((e) => e.className.toString())
      const bar = document.querySelector('.jo-sticky')
      const dn = document.querySelector('.dn')
      const b = box(bar)
      const d = dn ? box(dn) : null
      const shownBar = getComputedStyle(bar).display !== 'none'
      const btn = bar.querySelector('button')
      const hit = (e) => {
        const r = e.getBoundingClientRect()
        const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        return !!at && (at === e || e.contains(at))
      }
      return {
        bars,
        shownBar,
        barBg: getComputedStyle(bar).backgroundColor,
        barH: b.h,
        btnH: shownBar ? box(btn).h : 0,
        btnHit: shownBar ? hit(btn) : false,
        btnText: btn.textContent.trim(),
        dn: d,
        dnOnBar: !!d && shownBar && d.bottom > b.top && d.top < b.bottom,
        dnGap: d ? b.top - d.bottom : null,
        dnHit: dn ? [...dn.querySelectorAll('button')].every(hit) : false,
        dnBtn: dn ? Math.min(...[...dn.querySelectorAll('button')].map((x) => Math.min(box(x).w, box(x).h))) : 0,
        dnWide: d ? d.w : 0,
        dnNamed: dn ? [...dn.querySelectorAll('button')].every((x) => (x.getAttribute('aria-label') ?? x.textContent).trim().length > 1) : false,
        others: fixed.filter((e) => !e.closest('.jo-sticky, .dn') && e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().bottom > innerHeight - 120).map((e) => e.className.toString()),
      }
    })
    if (isPhone) {
      check(`${t}, ${where}: only one bar at the bottom, and it is the office bar`, floor.bars.length === 1 && floor.bars[0] === 'jo-sticky', floor.bars)
      check(`${t}, ${where}: the bar is solid, nothing shows through it`, /^rgb\(/.test(floor.barBg), floor.barBg)
      check(`${t}, ${where}: the button of the bar is 44px or more and nothing covers it`, floor.btnH >= 44 && floor.btnHit && floor.btnText === 'לקבלת מידע', floor)
      check(`${t}, ${where}: the light and dark switch is not on the bar, with a gap of 8px or more`, !floor.dnOnBar && floor.dnGap >= 8, floor)
      check(`${t}, ${where}: the switch itself is in view and can be tapped`, floor.dnHit && floor.dn.left >= 0 && floor.dn.top >= 0, floor)
      check(`${t}, ${where}: the switch is small here (icons only, 40px buttons, named for a screen reader)`, floor.dnBtn >= 40 && floor.dnWide <= 140 && floor.dnNamed, floor)
      check(`${t}, ${where}: no other floating button near the bottom`, floor.others.length === 0, floor.others)
    } else {
      check(`${t}, ${where}: no bottom bar on a computer`, !floor.shownBar && floor.bars.length === 0, floor)
      check(`${t}, ${where}: the switch is as on every page, with its words`, floor.dnWide > 140 && floor.dnHit, floor)
    }
    if (where === 'end') {
      const last = await page.evaluate(() => {
        const small = document.querySelector('.jo-final small').getBoundingClientRect()
        const bar = document.querySelector('.jo-sticky')
        const dn = document.querySelector('.dn').getBoundingClientRect()
        const barTop = getComputedStyle(bar).display === 'none' ? innerHeight : bar.getBoundingClientRect().top
        return { bottom: small.bottom, barTop, dnTop: dn.top, left: small.left, dnRight: dn.right }
      })
      if (isPhone) check(`${t}: the last line of the page ends above the bar and above the switch`, last.bottom <= last.barTop && (last.bottom <= last.dnTop || last.left >= last.dnRight), last)
      await page.screenshot({ path: `${out}/${tag}-4-end.png` })
    }
    if (where === 'top') await page.screenshot({ path: `${out}/${tag}-0-top.png` })
  }

  // the bar still opens the short form, and nothing is sent by opening it
  if (isPhone) {
    await page.evaluate(() => window.scrollTo(0, 600))
    await wait(300)
    await page.click('.jo-sticky button')
    await wait(700)
    const sheet = await page.evaluate(() => ({ open: !!document.querySelector('[role="dialog"]'), text: document.querySelector('[role="dialog"]')?.innerText.slice(0, 200) ?? '' }))
    check(`${t}: "לקבלת מידע" on the bar opens the short form`, sheet.open, sheet)
    await page.screenshot({ path: `${out}/${tag}-5-form.png` })
  }
  check(`${t}: no errors on the page`, errors.length === 0, errors)
  await ctx.close()
}
await browser.close()

const failed = results.filter((l) => l.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
