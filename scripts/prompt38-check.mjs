// פרומפט 38 (איציק, 11.12.2026): שני תיקוני טלפון ברוחב 390.
// מה הבדיקה הזאת בודקת, ביום ובלילה:
//   1. /join/office: העמוד לא רחב מהמסך (scrollWidth שווה לרוחב המסך), והקצה הימני והשמאלי של הכותרת בתוך המסך.
//      השורה "0% עמלה למשרד, 100% עמלה לסוכן" נשברת לשתי שורות מאוזנות, הניסוח לא השתנה, והקו הדק ממורכז מתחת.
//   2. "מי אנחנו": הכותרת בתוך המסך, באותו גודל גופן כמו בעמוד המשרד, והעמוד לא רחב מהמסך.
//   3. דשבורד האשף (/app/agent אחרי "דמו מהיר" ו"לבנות את הדף"): העמוד לא רחב מהמסך ואין גלילה הצידה,
//      כתובת הדף (.ag-url) בשורה אחת עם שלוש נקודות, כפתור ההעתקה גלוי ובגובה 44 לפחות,
//      והתצוגה המקדימה בתוך המסגרת, בלי שום דבר שבולט החוצה. גם עם שם ארוך מאוד.
//   ובנוסף: גודל הכותרת לא קופץ ב-520, במחשב שום דבר לא השתנה, ורק קובצי העיצוב שהותרו שונו.
// הרצה: node scripts/prompt38-check.mjs   (השרת הירוק על 5240; BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = '_visual/p38-check'
mkdirSync(out, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail) => {
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ']'}`)
}
const browser = await puppeteer.launch({ executablePath: (await import('./chrome-path.mjs')).CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const LINE = '0% עמלה למשרד, 100% עמלה לסוכן'

const newPage = async (vp, mode) => {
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
  return { ctx, page, errors }
}
const widths = (page) => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, vw: innerWidth, body: document.body.scrollWidth }))
/** walk down the page and report the widest it ever gets, and whether it ever moved sideways */
const walk = (page) =>
  page.evaluate(async () => {
    let worst = 0
    for (let y = 0; y < document.body.scrollHeight; y += 420) {
      window.scrollTo(0, y)
      await new Promise((r) => setTimeout(r, 120))
      worst = Math.max(worst, document.documentElement.scrollWidth - innerWidth, Math.abs(window.scrollX))
    }
    window.scrollTo(0, 0)
    return worst
  })
const click = (page, text) => page.evaluate((t) => { const el = [...document.querySelectorAll('button,a')].find((x) => x.textContent.includes(t)); el?.click(); return !!el }, text)
const headline = (page, sel) =>
  page.evaluate((s) => {
    const h = document.querySelector(s)
    const r = h.getBoundingClientRect()
    const cs = getComputedStyle(h)
    return { l: r.left, r: r.right, size: parseFloat(cs.fontSize), lh: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize), text: h.textContent, mode: document.documentElement.dataset.mode }
  }, sel)
const toDashboard = async (page) => {
  await page.goto(green + '/app/agent', { waitUntil: 'networkidle0' })
  await wait(700)
  await click(page, 'תצוגת חבר משרד')
  await wait(1100)
  const a = await click(page, 'דמו מהיר')
  await wait(800)
  const b = (await click(page, 'לסיכום')) && (await wait(900), await click(page, 'לבנות את הדף')) // prompt 51: question 15 leads to the summary, and the page is built from there
  for (let i = 0; i < 25 && !(await page.$('.ag-dash')); i++) await wait(600)
  await wait(900)
  return a && b && !!(await page.$('.ag-dash'))
}

for (const mode of ['day', 'night']) {
  const t = `390 ${mode}`
  const { ctx, page, errors } = await newPage(PHONE, mode)

  // ================================================================ 1. /join/office
  await page.goto(green + '/join/office', { waitUntil: 'networkidle0' })
  await wait(2200)
  const w1 = await widths(page)
  check(`${t}, /join/office: the page is as wide as the screen (scrollWidth ${w1.sw})`, w1.sw === 390 && w1.vw === 390 && w1.body <= 390, w1)
  check(`${t}, /join/office: walking down the page, it never gets wider and never moves sideways`, (await walk(page)) <= 0)
  const h1 = await headline(page, '.jo-hero h1')
  check(`${t}, /join/office: the mode is ${mode}`, h1.mode === mode, h1.mode)
  check(`${t}, /join/office: the right and left edges of the headline are inside the screen`, h1.l >= 0 && h1.r <= 390, [h1.l, h1.r])
  const sp = await page.evaluate(() => {
    const s = document.querySelector('.jo-hero h1 span')
    const r = s.getBoundingClientRect()
    const cs = getComputedStyle(s)
    // the words of the line, each with the top of its box: the lines as they are really drawn
    const node = s.firstChild
    const words = []
    for (const m of node.textContent.matchAll(/\S+/g)) {
      const range = document.createRange()
      range.setStart(node, m.index)
      range.setEnd(node, m.index + m[0].length)
      const b = range.getBoundingClientRect()
      words.push({ w: m[0], top: Math.round(b.top), l: b.left, r: b.right })
    }
    const lines = []
    for (const w of words) {
      const line = lines.find((x) => Math.abs(x.top - w.top) < 6)
      if (line) line.words.push(w.w)
      else lines.push({ top: w.top, words: [w.w] })
    }
    const af = getComputedStyle(s, '::after')
    const h = document.querySelector('.jo-hero h1').getBoundingClientRect()
    return {
      text: s.textContent,
      l: r.left,
      r: r.right,
      ws: cs.whiteSpace,
      wrap: cs.textWrap ?? cs.textWrapStyle,
      lines: lines.map((x) => x.words.join(' ')),
      wordL: Math.min(...words.map((w) => w.l)),
      wordR: Math.max(...words.map((w) => w.r)),
      lastBottom: Math.max(...words.map((w) => w.top)) ,
      after: { w: parseFloat(af.width), l: parseFloat(af.left), r: parseFloat(af.right), h: parseFloat(af.height), bottom: parseFloat(af.bottom), pos: af.position },
      spanW: r.width,
      spanBottom: r.bottom,
      h1Bottom: h.bottom,
      first: document.querySelector('.jo-hero h1').firstChild.textContent.trim(),
    }
  })
  check(`${t}, /join/office: the wording of the line did not change`, sp.text === LINE && sp.first === 'משרד תיווך ארצי', [sp.first, sp.text])
  check(`${t}, /join/office: the line is not cut on either side (every word is inside the screen)`, sp.l >= 0 && sp.r <= 390 && sp.wordL >= 0 && sp.wordR <= 390 && !/nowrap/.test(sp.ws), [sp.l, sp.r, sp.wordL, sp.wordR, sp.ws])
  check(`${t}, /join/office: it breaks into two even lines: "0% עמלה למשרד," and "100% עמלה לסוכן"`, sp.lines.length === 2 && sp.lines[0] === '0% עמלה למשרד,' && sp.lines[1] === '100% עמלה לסוכן' && /balance/.test(String(sp.wrap)), [sp.lines, sp.wrap])
  check(`${t}, /join/office: the size follows the width (${Math.round(h1.size * 10) / 10}px) and the lines are tight`, h1.size >= 34 && h1.size <= 42 && h1.lh >= 1 && h1.lh <= 1.15, [h1.size, h1.lh])
  check(`${t}, /join/office: the thin stroke sits under all the lines, in the middle, shorter than the text`, sp.after.pos === 'absolute' && Math.abs(sp.after.l - sp.after.r) <= 1 && sp.after.w > 60 && sp.after.w < sp.spanW * 0.7 && sp.after.bottom >= 0 && sp.after.bottom <= 2 && sp.spanBottom <= sp.h1Bottom + 1, sp.after)
  // the stroke is below the last line of words, with air between them
  const gap = await page.evaluate(() => {
    const s = document.querySelector('.jo-hero h1 span')
    const node = s.firstChild
    const range = document.createRange()
    range.selectNodeContents(node)
    const rects = [...range.getClientRects()]
    const textBottom = Math.max(...rects.map((r) => r.bottom))
    const af = getComputedStyle(s, '::after')
    const strokeTop = s.getBoundingClientRect().bottom - parseFloat(af.bottom) - parseFloat(af.height)
    return { textBottom, strokeTop, pad: parseFloat(getComputedStyle(s).paddingBottom) }
  })
  check(`${t}, /join/office: there is air between the text and the stroke (${Math.round(gap.pad)}px)`, gap.pad >= 8 && gap.pad <= 22, gap)
  await page.evaluate(() => window.scrollTo(0, 0))
  await wait(250)
  await page.screenshot({ path: `${out}/${mode}-1-office.png` })

  // ================================================================ 2. "מי אנחנו"
  await page.goto(green + '/about', { waitUntil: 'networkidle0' })
  await wait(2000)
  const w2 = await widths(page)
  const ab = await headline(page, '.ab-hero h1')
  check(`${t}, "מי אנחנו": the page is as wide as the screen (scrollWidth ${w2.sw})`, w2.sw === 390 && w2.body <= 390 && (await walk(page)) <= 0, w2)
  check(`${t}, "מי אנחנו": the right and left edges of the headline are inside the screen`, ab.l >= 0 && ab.r <= 390 && ab.text.trim().length > 0, [ab.l, ab.r, ab.text])
  check(`${t}, "מי אנחנו": the same headline size and line height as on the office page`, Math.abs(ab.size - h1.size) <= 0.5 && Math.abs(ab.lh - h1.lh) <= 0.01, [ab.size, h1.size, ab.lh, h1.lh])
  await page.screenshot({ path: `${out}/${mode}-2-about.png` })

  // ================================================================ 3. the wizard's dashboard
  const there = await toDashboard(page)
  check(`${t}, dashboard: after "דמו מהיר" and "לבנות את הדף" the screen "הדף של ... מוכן" is there`, there && /^הדף של .+ מוכן$/.test(await page.evaluate(() => document.querySelector('.ag-dash-head h1')?.textContent ?? '')))
  const w3 = await widths(page)
  check(`${t}, dashboard: the page is as wide as the screen (scrollWidth ${w3.sw})`, w3.sw === 390 && w3.vw === 390 && w3.cw === 390 && w3.body <= 390, w3)
  check(`${t}, dashboard: walking down the page, it never gets wider and never moves sideways`, (await walk(page)) <= 0)
  const dash = await page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const rect = (s) => q(s).getBoundingClientRect()
    const url = q('.ag-url')
    const ucs = getComputedStyle(url)
    const outside = [...document.querySelectorAll('.ag-dash, .ag-dash *')].filter((n) => {
      const r = n.getBoundingClientRect()
      return r.width > 0 && (r.left < -0.5 || r.right > innerWidth + 0.5)
    }).map((n) => `${n.tagName}.${String(n.className.baseVal ?? n.className).slice(0, 24)}`)
    const frame = rect('.ag-frame')
    const panel = q('.ag-frame').closest('.ag-panel').getBoundingClientRect()
    const mini = rect('.ag-frame .agp-mini')
    const inMini = [...document.querySelectorAll('.ag-frame .agp-mini *')].every((n) => {
      const r = n.getBoundingClientRect()
      return r.width === 0 || (r.left >= mini.left - 1 && r.right <= mini.right + 1)
    })
    const fcs = getComputedStyle(q('.ag-frame'))
    const btn = q('.ag-linkrow .btn')
    const code = q('.ag-linkrow code')
    const ccs = getComputedStyle(code)
    const bar = [...document.querySelectorAll('.topbar, .app-top, header')].map((h) => h.getBoundingClientRect()).filter((r) => r.width > 0)
    const gaps = [getComputedStyle(q('.ag-dash')).rowGap, getComputedStyle(q('.ag-dash-grid')).rowGap, getComputedStyle(q('.ag-dash-col')).rowGap]
    return {
      outside,
      url: { h: url.getBoundingClientRect().height, line: parseFloat(ucs.lineHeight), ws: ucs.whiteSpace, to: ucs.textOverflow, of: ucs.overflowX, text: url.textContent.trim(), l: url.getBoundingClientRect().left, r: url.getBoundingClientRect().right, font: ucs.fontFamily },
      barL: rect('.ag-frame-bar').left,
      barR: rect('.ag-frame-bar').right,
      frame: { l: frame.left, r: frame.right, radius: parseFloat(fcs.borderTopLeftRadius), shadow: fcs.boxShadow, of: fcs.overflow },
      panel: { l: panel.left, r: panel.right },
      mini: { l: mini.left, r: mini.right },
      inMini,
      btn: { h: btn.getBoundingClientRect().height, w: btn.getBoundingClientRect().width, l: btn.getBoundingClientRect().left, r: btn.getBoundingClientRect().right, text: btn.textContent.trim(), op: getComputedStyle(btn).opacity },
      code: { ws: ccs.whiteSpace, to: ccs.textOverflow, cut: code.scrollWidth > code.clientWidth, h: code.getBoundingClientRect().height, l: code.getBoundingClientRect().left },
      bars: bar.map((r) => [Math.round(r.left), Math.round(r.right)]),
      gaps,
      cta: [...document.querySelectorAll('.ag-dash-cta .btn')].map((b) => b.textContent.trim()),
      panels: [...document.querySelectorAll('.ag-panel h2')].map((h) => h.textContent.trim()),
    }
  })
  check(`${t}, dashboard: nothing of it sticks out of the screen`, dash.outside.length === 0, dash.outside.slice(0, 6))
  check(`${t}, dashboard: the bar at the top of the site did not move (every bar is inside the screen)`, dash.bars.every(([l, r]) => l >= 0 && r <= 390), dash.bars)
  check(`${t}, dashboard: the address of the page (.ag-url) is on one line, set to end in three dots`, dash.url.h <= dash.url.line + 12 && dash.url.ws === 'nowrap' && dash.url.to === 'ellipsis' && dash.url.of === 'hidden' && /^.?\/agent\//.test(dash.url.text) && dash.url.l >= dash.barL && dash.url.r <= dash.barR, dash.url)
  check(`${t}, dashboard: the address is in a clean fixed-width font`, /mono|Consolas/i.test(dash.url.font), dash.url.font)
  check(`${t}, dashboard: the link under the preview is one line cut with three dots, and "העתקה" beside it is visible and 44px or more`, dash.code.ws === 'nowrap' && dash.code.to === 'ellipsis' && dash.code.cut && ['שיתוף הדף', 'העתקת קישור'].includes(dash.btn.text) && dash.btn.h >= 44 && dash.btn.w >= 44 && dash.btn.l >= 0 && dash.btn.r <= 390 && dash.btn.op === '1', [dash.code, dash.btn])
  check(`${t}, dashboard: the preview is inside its frame and the frame inside its card, like a phone: round corners and a soft shadow`, dash.frame.l >= dash.panel.l && dash.frame.r <= dash.panel.r && dash.mini.l >= dash.frame.l && dash.mini.r <= dash.frame.r && dash.inMini && dash.frame.radius >= 24 && dash.frame.shadow !== 'none' && dash.frame.of === 'hidden', [dash.frame, dash.mini, dash.inMini])
  check(`${t}, dashboard: the gaps between the cards are even (${dash.gaps[0]})`, new Set(dash.gaps).size === 1, dash.gaps)
  check(`${t}, dashboard: the content, the buttons and the order are as they were`, dash.cta.join() === 'לפתיחת הדף,עריכת התשובות' && dash.panels.slice(0, 3).join() === 'הדף שלכם,ככה תופיעו בגוגל,החברות שלכם במשרד', [dash.cta, dash.panels])
  // the copy button really is what a thumb meets there
  const hit = await page.evaluate(async () => {
    const b = document.querySelector('.ag-linkrow .btn')
    b.scrollIntoView({ block: 'center' })
    await new Promise((r) => setTimeout(r, 300))
    const r = b.getBoundingClientRect()
    const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return !!el && (b.contains(el) || el.contains(b))
  })
  check(`${t}, dashboard: nothing lies over the "העתקה" button`, hit)
  await page.screenshot({ path: `${out}/${mode}-3-dashboard-link.png` })
  await page.evaluate(() => window.scrollTo(0, 0))
  await wait(250)
  await page.screenshot({ path: `${out}/${mode}-3-dashboard.png` })

  // ---- a very long name: the address is really cut, and the page still fits
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('nadlanup-agent-v1'))
    s.profile.name = 'אלכסנדרה-מרגריטה בן-שושן-רוזנבלום ויינשטיין-אבוטבול'
    localStorage.setItem('nadlanup-agent-v1', JSON.stringify(s))
  })
  await page.goto(green + '/app/agent', { waitUntil: 'networkidle0' })
  for (let i = 0; i < 20 && !(await page.$('.ag-dash')); i++) await wait(500)
  await wait(900)
  const long = await page.evaluate(() => {
    const u = document.querySelector('.ag-url')
    return { cut: u.scrollWidth > u.clientWidth, h: u.getBoundingClientRect().height, line: parseFloat(getComputedStyle(u).lineHeight), r: u.getBoundingClientRect().right, l: u.getBoundingClientRect().left, barL: document.querySelector('.ag-frame-bar').getBoundingClientRect().left, sw: document.documentElement.scrollWidth }
  })
  check(`${t}, dashboard, a very long name: the address stays on one line, is cut with three dots and stays inside the bar`, long.cut && long.h <= long.line + 12 && long.l >= long.barL && long.r <= 390, long)
  check(`${t}, dashboard, a very long name: the page is still as wide as the screen`, long.sw === 390 && (await walk(page)) <= 0, long.sw)
  await page.evaluate(() => document.querySelector('.ag-frame').scrollIntoView({ block: 'center' }))
  await wait(300)
  await page.screenshot({ path: `${out}/${mode}-4-long-name.png` })

  check(`${t}: no page errors`, errors.length === 0, errors.slice(0, 2))
  await ctx.close()
}

// ---------------------------------------------------------------- the size does not jump at 520, and a wide screen is as it was
{
  const { ctx, page } = await newPage({ width: 520, height: 900 }, 'day')
  const size = async (w, path, sel) => {
    await page.setViewport({ width: w, height: 900 })
    await page.goto(green + path, { waitUntil: 'networkidle0' })
    await wait(900)
    return page.evaluate((s) => ({ size: parseFloat(getComputedStyle(document.querySelector(s)).fontSize), sw: document.documentElement.scrollWidth, vw: innerWidth }), sel)
  }
  for (const [name, path, sel] of [['/join/office', '/join/office', '.jo-hero h1'], ['"מי אנחנו"', '/about', '.ab-hero h1']]) {
    const a = await size(520, path, sel)
    const b = await size(521, path, sel)
    check(`${name}: the headline does not jump between 520 and 521 wide (${a.size}px, ${b.size}px)`, Math.abs(a.size - b.size) <= 1 && a.sw <= a.vw && b.sw <= b.vw, [a, b])
    const c = await size(320, path, sel)
    check(`${name}: on the narrowest phone (320) the page still fits`, c.sw <= c.vw, c)
  }
  await page.setViewport({ width: 1440, height: 900 })
  await page.goto(green + '/join/office', { waitUntil: 'networkidle0' })
  await wait(1500)
  const wide = await page.evaluate(() => {
    const s = document.querySelector('.jo-hero h1 span')
    const range = document.createRange()
    range.selectNodeContents(s.firstChild)
    const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
    const af = getComputedStyle(s, '::after')
    return { lines: tops.size, size: parseFloat(getComputedStyle(document.querySelector('.jo-hero h1')).fontSize), afterW: parseFloat(af.width), spanW: s.getBoundingClientRect().width, sw: document.documentElement.scrollWidth }
  })
  // (at 1440 the line was already two lines before this prompt: the phone rule is the only one that changed)
  check('desktop, /join/office: as it was: the large size, and the stroke along the whole width of the line', wide.size > 90 && Math.abs(wide.afterW - wide.spanW) <= 1 && wide.sw <= 1440, wide)
  const there = await toDashboard(page)
  const cols = await page.evaluate(() => ({ cols: getComputedStyle(document.querySelector('.ag-dash-grid')).gridTemplateColumns.split(' ').length, sw: document.documentElement.scrollWidth, btn: document.querySelector('.ag-linkrow .btn').getBoundingClientRect().height }))
  check('desktop, dashboard: two columns as before, and no sideways scroll', there && cols.cols === 2 && cols.sw <= 1440 && cols.btn >= 44, cols)
  await ctx.close()
}

// ---------------------------------------------------------------- the code
const BASE = '1e1985b'
const run = (c) => execSync(c, { encoding: 'utf8' })
const all = run(`git diff --name-only ${BASE}`).split('\n').concat(run('git ls-files --others --exclude-standard').split('\n')).filter(Boolean)
check('code: the page of prompt 37 (AgentPage.tsx, agent-page.css) is not touched (but for the one address line of prompt 57)', !all.some((f) => /agent-page\.css$/.test(f)) && run('git diff --name-only 6327b81 -- src/agent/AgentPage.tsx').trim() === '', all)
check('code: the server, D1, yad2.ts and the yad2-import check are not touched', !all.some((f) => /^server\/|yad2\.ts$|yad2-import-check/.test(f)), all)
check('code: no file was deleted', run(`git diff --name-only --diff-filter=D ${BASE}`).trim() === '')
const added = run(`git diff -U0 ${BASE} fb632b0 -- src`).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
check('code: no long dashes, no new wording and no "סוכן" in what was added', !added.some((l) => /[\u2013\u2014]|[\u0590-\u05ff]/.test(l)), added.filter((l) => /[\u2013\u2014]|[\u0590-\u05ff]/.test(l)).slice(0, 3))
check('code: the page is not narrowed by hiding the overflow of the body', !added.some((l) => /overflow-x:\s*hidden/.test(l)), added.filter((l) => /overflow-x/.test(l)))

await browser.close().catch(() => {})
console.log(results.join('\n'))
const fails = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - fails} passed, ${fails} failed`)
console.log(fails ? '\nSOME CHECKS FAILED' : '\nALL CHECKS PASSED')
process.exit(fails ? 1 : 0)
