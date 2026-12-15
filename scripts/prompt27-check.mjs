// Prompt 27 (Itzik 6.12.2026, the second round of Ofek's notes): four small things in the community.
// On a computer and on a phone (390px), by day and by night, as a community member in the clean demo:
// 1. the property form: once a neighbourhood is picked, the same box moves on to "רחוב" and keeps the caret, so the
//    street is typed at once. A buyer's search (several neighbourhoods) does not move.
// 2. under "הבקשות השמורות שלי" one short line says what the card is. (On a phone the side column is not shown.)
// 3. the author's name on a post opens the broker's profile, the one of "רשימת המתווכים"; closing it goes back to
//    the post. No client's name or phone in it.
// 4. "שת"פ מלא" (in the form and in the feed's filter): chosen and not chosen are clearly apart, and not by colour
//    alone: a check mark and a thick border when chosen, the handshake when not; the text reads clearly in both.
// Display and behaviour only: nothing is sent to a server, nothing sideways on a phone, no page errors.
// Usage: node scripts/prompt27-check.mjs [outDir]     (BASE_GREEN overrides the address)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-27'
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
const PHONE = /0\d{1,2}[- ]?\d{3}[- ]?\d{4}|05\d{8}/

/** the contrast of an element's text against the backgrounds under it (WCAG ratio); a gradient counts as its worst stop */
const contrastOf = (page, sel) =>
  page.evaluate((s) => {
    const el = typeof s === 'string' ? document.querySelector(s) : null
    if (!el) return null
    // "color(srgb 0.85 0.92 0.89)" (a color-mix) is in 0..1, "rgb(...)" in 0..255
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
    const page = await browser.newPage()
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
    const go = async (p, ms = 900) => {
      await page.goto(green + p, { waitUntil: 'networkidle0' })
      await wait(ms)
    }
    const click = async (sel, ms = 280) => {
      await page.waitForSelector(sel, { visible: true, timeout: 8000 })
      await page.$eval(sel, (el) => el.scrollIntoView({ block: 'center' }))
      await wait(120)
      await page.$eval(sel, (el) => el.click())
      await wait(ms)
    }
    const shot = async (name, sel) => {
      if (sel) await page.$eval(sel, (el) => el.scrollIntoView({ block: 'center' })).catch(() => {})
      await wait(350)
      await page.screenshot({ path: `${out}/${d}-${mode}-${name}.png` })
    }
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const picker = (id) =>
      page.evaluate((id) => {
        const p = document.querySelector(`[data-places="${id}"]`)
        const box = p?.querySelector('.pl-search input')
        return {
          kinds: [...(p?.querySelectorAll('.pl-kinds [data-kind]') ?? [])].map((b) => `${b.dataset.kind}:${b.getAttribute('aria-checked')}`).join(),
          chips: [...(p?.querySelectorAll('[data-chip]') ?? [])].map((c) => `${c.dataset.chip}:${c.dataset.name}`).join(),
          box: box?.dataset.f ?? null,
          focused: !!box && document.activeElement === box,
          typed: box?.value ?? null,
          rows: [...(p?.querySelectorAll('[data-list] [data-pick]') ?? [])].map((b) => b.dataset.pick),
        }
      }, id)
    const listUp = (id) => page.waitForFunction((id) => !!document.querySelector(`[data-places="${id}"] [data-list] [data-pick], [data-places="${id}"] .pl-none`), { timeout: 8000 }, id).catch(() => {})
    const typeIn = async (id, kind, text) => {
      const sel = `[data-places="${id}"] [data-f="${kind}-search"]`
      await page.waitForSelector(sel, { visible: true, timeout: 8000 })
      await page.$eval(sel, (el) => {
        el.scrollIntoView({ block: 'center' })
        el.focus()
      })
      await page.keyboard.type(text)
      await listUp(id)
      await wait(250)
    }
    const pickRow = (id, startsWith) =>
      page.evaluate((id, s) => {
        const b = [...document.querySelectorAll(`[data-places="${id}"] [data-pick]`)].find((x) => x.dataset.pick.startsWith(s))
        b?.click()
        return b?.dataset.pick ?? null
      }, id, startsWith)
    const openForm = async () => {
      await go('/app/crm?v=properties', 600)
      await click('[data-act="new-card"]')
      await page.waitForSelector('.ga-fields', { visible: true })
      await wait(400)
      if (!(await page.$('.ga [data-city="תל אביב"]'))) await click('.ga [data-act="more-cities"]')
      await click('.ga [data-city="תל אביב"]')
      await click('.ga [data-cat="home"]')
      await click('.ga .pf-kind[data-kind="דירה"]')
      await page.$eval('[data-places="property"]', (el) => el.scrollIntoView({ block: 'start' }))
      await wait(250)
    }

    // ============================================================ 1. the neighbourhood, then the street at once
    await openForm()
    let p = await picker('property')
    check(`${t}: the property form opens on "שכונה", as before (city, then neighbourhood, then street)`, p.kinds === 'hood:true,street:false' && p.box === 'hood-search', p)
    await typeIn('property', 'hood', 'צפון')
    const north = await pickRow('property', 'הצפון הישן')
    await wait(350)
    p = await picker('property')
    check(`${t}: a neighbourhood picked from the list: the box moves on to "רחוב" by itself`, !!north && p.chips === `hood:${north}` && p.kinds === 'hood:false,street:true' && p.box === 'street-search', p)
    check(`${t}: ... and keeps the caret, empty, so the street is typed at once`, p.focused && p.typed === '', p)
    await shot('1-street-next', '[data-places="property"]')
    // typing straight away, with no tap in between, searches the streets
    await page.keyboard.type('דיזנ')
    await listUp('property')
    await wait(250)
    p = await picker('property')
    check(`${t}: typing straight on, with no tap, searches the streets ("דיזנגוף")`, p.rows[0] === 'דיזנגוף', p.rows.slice(0, 4))
    await pickRow('property', 'דיזנגוף')
    await wait(300)
    p = await picker('property')
    check(`${t}: one neighbourhood and one street, two chips`, p.chips === `hood:${north},street:דיזנגוף`, p.chips)
    const seen = await page.evaluate(() => document.querySelector('[data-seen] b')?.textContent.trim())
    check(`${t}: "כך יראו המתווכים" says the neighbourhood and the street`, seen === `תל אביב - ${north}, רחוב דיזנגוף`, seen)
    // a street already there: picking a neighbourhood again does not move the box away from it
    await click('[data-places="property"] [data-kind="hood"]')
    await typeIn('property', 'hood', 'בבלי')
    const bavli = await pickRow('property', 'בבלי')
    await wait(300)
    p = await picker('property')
    check(`${t}: with a street already picked, changing the neighbourhood stays on "שכונה"`, !!bavli && p.kinds === 'hood:true,street:false' && p.chips === `hood:${bavli},street:דיזנגוף`, p)
    // a neighbourhood added by hand moves on too
    await page.evaluate(() => document.querySelector('[data-places="property"] [data-chip="street"] [data-act="remove-chip"]')?.click())
    await page.evaluate(() => document.querySelector('[data-places="property"] [data-chip="hood"] [data-act="remove-chip"]')?.click())
    await wait(250)
    await typeIn('property', 'hood', 'שכונת הבדיקה')
    await click('[data-places="property"] [data-act="manual"]', 350)
    p = await picker('property')
    check(`${t}: a neighbourhood added by hand moves on to "רחוב" too, with the caret`, p.chips === 'hood:שכונת הבדיקה' && p.kinds === 'hood:false,street:true' && p.focused, p)
    check(`${t}: the form does not scroll sideways`, (await sideways()) <= 0)

    // ============================================================ 4a. "שת"פ מלא" in the form
    const fullState = (sel) =>
      page.evaluate((s) => {
        const b = document.querySelector(s)
        if (!b) return null
        const st = getComputedStyle(b)
        return { pressed: b.getAttribute('aria-pressed'), mark: b.querySelector('svg')?.dataset.mark ?? null, icon: b.querySelector('svg')?.getAttribute('class') ?? '', border: parseFloat(st.borderTopWidth), bg: st.backgroundColor, w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height), text: b.textContent.trim() }
      }, sel)
    const FORM = '.ga [data-act="coop-full"]'
    await page.$eval(FORM, (el) => el.scrollIntoView({ block: 'center' }))
    await wait(250)
    const fOff = await fullState(FORM)
    const cOff = await contrastOf(page, FORM)
    await click(FORM, 350)
    const fOn = await fullState(FORM)
    const cOn = await contrastOf(page, FORM)
    check(`${t}: form, "שת"פ מלא" not chosen: the handshake, a thin border`, fOff?.pressed === 'false' && fOff.mark === 'off' && /handshake/.test(fOff.icon) && fOff.border <= 1.6, fOff)
    check(`${t}: form, "שת"פ מלא" chosen: a check mark in its place and a thick border (not colour alone)`, fOn?.pressed === 'true' && fOn.mark === 'on' && /check/.test(fOn.icon) && fOn.border >= 2 && fOn.border > fOff.border, fOn)
    check(`${t}: form, the two states also differ in fill`, fOff && fOn && fOff.bg !== fOn.bg, { off: fOff?.bg, on: fOn?.bg })
    check(`${t}: form, the words read clearly in both states (${cOff} / ${cOn}, 4.5 at least)`, cOff >= 4.5 && cOn >= 4.5, { cOff, cOn })
    check(`${t}: form, the button keeps its size when chosen (nothing jumps), 42px high`, fOff && fOn && Math.abs(fOff.w - fOn.w) <= 1 && fOn.h >= 42, { off: fOff?.w, on: fOn?.w, h: fOn?.h })
    check(`${t}: form, it still sets the fee to 0% ("שת"פ מלא" in the big line)`, (await page.$eval('[data-coop-show]', (e) => e.textContent.trim())) === 'שת"פ מלא')
    await shot('4a-form-full-on', FORM)
    await page.keyboard.press('Escape')
    await wait(500)

    // ============================================================ 4b. "שת"פ מלא" in the feed's filter
    const FLT = '[data-filter="full-coop"]'
    await go('/app/community?topic=coop', 1300)
    await page.$eval(FLT, (el) => el.scrollIntoView({ block: 'center' }))
    await wait(250)
    const gOff = await fullState(FLT)
    const gcOff = await contrastOf(page, FLT)
    await page.$eval(FLT, (el) => el.click())
    await wait(900)
    const gOn = await fullState(FLT)
    const gcOn = await contrastOf(page, FLT)
    check(`${t}: filter, "שת"פ מלא" not chosen: the handshake, a thin border`, gOff?.pressed === 'false' && gOff.mark === 'off' && /handshake/.test(gOff.icon) && gOff.border <= 1.6, gOff)
    check(`${t}: filter, "שת"פ מלא" chosen: a check mark and a thick border, and a fill`, gOn?.pressed === 'true' && gOn.mark === 'on' && /check/.test(gOn.icon) && gOn.border >= 2 && gOn.border > gOff.border && gOn.bg !== gOff.bg, gOn)
    check(`${t}: filter, the words read clearly in both states (${gcOff} / ${gcOn})`, gcOff >= 4.5 && gcOn >= 4.5, { gcOff, gcOn })
    check(`${t}: filter, the button keeps its size when chosen`, gOff && gOn && Math.abs(gOff.w - gOn.w) <= 1, { off: gOff?.w, on: gOn?.w })
    const onlyFull = await page.evaluate(() => Number(document.querySelector('[data-count]')?.textContent))
    check(`${t}: filter, it still filters (${onlyFull} properties with שת"פ מלא)`, onlyFull >= 1)
    await shot('4b-filter-full-on', FLT)
    await page.$eval(FLT, (el) => el.click())
    await wait(700)
    check(`${t}: filter, a second tap takes it off: the handshake is back`, (await fullState(FLT))?.mark === 'off')

    // ============================================================ 3. the author's name opens the profile
    await go('/app/community', 1300)
    const names = await page.evaluate(() => {
      const heads = [...document.querySelectorAll('article.ci .fb-head .fb-name')]
      return { posts: heads.length, links: heads.filter((h) => h.querySelector('[data-act="author-profile"]')).length }
    })
    check(`${t}: every post's author name in the feed is a link to the profile (${names.links} of ${names.posts})`, names.posts > 3 && names.links === names.posts, names)
    const first = await page.evaluate(() => {
      const a = document.querySelector('article.ci [data-act="author-profile"]')
      a.scrollIntoView({ block: 'center' })
      const r = a.getBoundingClientRect()
      return { name: a.textContent.trim(), href: a.getAttribute('href'), label: a.getAttribute('aria-label'), h: Math.round(r.height), id: a.closest('article').id }
    })
    check(`${t}: the name looks like the name it was, and has a name for a screen reader`, first.label === `לפרופיל של ${first.name}` && first.h >= 32, first)
    const cName = await contrastOf(page, 'article.ci [data-act="author-profile"] strong')
    check(`${t}: the name reads clearly (${cName})`, cName >= 4.5, cName)
    await page.evaluate(() => document.querySelector('article.ci [data-act="author-profile"]').click())
    await page.waitForSelector('[role="dialog"]', { visible: true, timeout: 8000 }).catch(() => {})
    await wait(900)
    const prof = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]')
      return { path: location.pathname + location.search, title: dlg?.querySelector('h2, h3')?.textContent.trim(), text: dlg?.innerText.replace(/\s+/g, ' ') ?? '' }
    })
    // prompt 30: the profile opens over the feed, and the page stays the community (it no longer moves to the brokers list)
    check(`${t}: a tap on the name opens that broker's profile, the one of "רשימת המתווכים"`, /\/app\/community$/.test(prof.path) && prof.title === first.name && /אזור פעילות/.test(prof.text), prof)
    check(`${t}: the profile has no phone number and no client's name`, !PHONE.test(prof.text) && !/לקוח(ות)? בשם|טלפון/.test(prof.text), prof.text.slice(0, 200))
    check(`${t}: the profile does not scroll sideways`, (await sideways()) <= 0)
    await shot('3-profile')
    await page.evaluate(() => document.querySelector('[role="dialog"] [aria-label="סגירה"], [role="dialog"] .modal-close, [role="dialog"] button[aria-label]')?.click())
    await wait(1100)
    const back = await page.evaluate(() => ({ path: location.pathname + location.search, dialog: !!document.querySelector('[role="dialog"]') }))
    check(`${t}: closing the profile goes back to the post in the community`, /\/app\/community$/.test(back.path) && !back.dialog, back)
    // the profile also opens from the address alone, and closing it then stays on the list
    await go('/app/brokers?profile=b8', 900)
    const direct = await page.evaluate(() => document.querySelector('[role="dialog"] h2, [role="dialog"] h3')?.textContent.trim() ?? null)
    check(`${t}: "?profile=" opens the profile on the brokers page too`, !!direct, direct)

    // ============================================================ 2. the line under "הבקשות השמורות שלי"
    await go('/app/community', 1200)
    const say = await page.evaluate(() => {
      const s = document.querySelector('[data-side-say="searches"]')
      if (!s) return null
      const card = s.closest('.side-card')
      const r = s.getBoundingClientRect()
      return {
        text: s.textContent.trim(),
        shown: r.height > 0,
        cardShown: !!card && card.getBoundingClientRect().height > 0,
        afterTitle: s.previousElementSibling?.querySelector('h2')?.textContent.trim() ?? null,
        lines: Math.round(r.height / parseFloat(getComputedStyle(s).lineHeight)),
        size: parseFloat(getComputedStyle(s).fontSize),
      }
    })
    check(`${t}: one short neutral line under the title: what the card is, and what happens with it`, say?.text === 'הקונים שפרסמת. הבקשה פעילה עד שנמצא נכס.' && say.afterTitle === 'הבקשות השמורות שלי' && !/[–—]/.test(say.text) && !/סוכן/.test(say.text), say)
    if (d === 'desktop') {
      check(`${t}: the line is shown, in one line, 13px at least`, say?.shown && say.lines === 1 && say.size >= 13, say)
      const cSay = await contrastOf(page, '[data-side-say="searches"]')
      check(`${t}: the line reads clearly (${cSay})`, cSay >= 4.5, cSay)
      await shot('2-side-say', '[data-side-say="searches"]')
    } else {
      check(`${t}: on a phone the side column (and this card in it) is not shown, as before this prompt`, say && !say.cardShown, say)
    }
    check(`${t}: the community does not scroll sideways`, (await sideways()) <= 0)
    check(`${t}: no page errors`, errors.length === 0, errors.slice(0, 3))
    check(`${t}: nothing was sent to a server (no POST, PUT or DELETE)`, outside.length === 0, outside.slice(0, 5))
    await page.close()
  }
}
await browser.close()

// ================================================================ the code
const src = (f) => readFileSync(f, 'utf8')
const picker = src('src/components/PlacePicker.tsx')
check('code: the box moves on to the street only for one neighbourhood with streets (the property), and never for a search', /const nextToStreet = \(\) => \{\s*if \(!many && streets && kind === 'hood' && value\.streets\.length === 0\) setKind\('street'\)/.test(picker))
const card = src('src/components/CommunityCard.tsx')
check('code: the name links only for an author who is in the brokers list (no made up profile)', /brokers\.some\(\(b\) => b\.id === item\.authorId\)/.test(card) && /\/app\/brokers\?profile=\$\{author\.id\}/.test(card))
const brokersPage = src('src/pages/Brokers.tsx')
check('code: the brokers page opens a profile from "?profile=" and goes back to the post when it came from one', /params\.get\('profile'\)/.test(brokersPage) && /fromPost/.test(brokersPage) && /navigate\(-1\)/.test(brokersPage))
check('code: both "שת"פ מלא" buttons show a check mark when chosen and the handshake when not', /full \? <Check aria-hidden data-mark="on" \/> : <Handshake aria-hidden data-mark="off" \/>/.test(src('src/green/PriceCoop.tsx')) && /filter\.fullCoop \? <Check aria-hidden data-mark="on" \/> : <Handshake aria-hidden data-mark="off" \/>/.test(src('src/pages/Community.tsx')))
const diff = (paths) => execSync(`git diff 7fe1e67 ad9b5ce --name-only -- ${paths}`, { encoding: 'utf8' }).trim()
check('code: nothing changed in the server, D1, yad2.ts, the yad2-import check, the agent area or the store', diff('server src/green/yad2.ts scripts/yad2-import-check.mjs src/agent/AgentArea.tsx src/agent/AgentTeaser.tsx src/agent/AgentWizard.tsx src/agent/AreasMap.tsx src/agent/ProfilePreview.tsx src/agent/agentData.ts src/agent/useAgent.ts src/store.tsx') === '', diff('server src/green/yad2.ts scripts/yad2-import-check.mjs src/agent/AgentArea.tsx src/agent/AgentTeaser.tsx src/agent/AgentWizard.tsx src/agent/AreasMap.tsx src/agent/ProfilePreview.tsx src/agent/agentData.ts src/agent/useAgent.ts src/store.tsx'))
check('code: no file was deleted', execSync('git diff 7fe1e67 --diff-filter=D --name-only', { encoding: 'utf8' }).trim() === '')
const added = execSync('git diff 7fe1e67 -U0 -- src', { encoding: 'utf8' })
  .split('\n')
  .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
check('code: no long dashes in the lines this prompt added', !added.some((l) => /[–—]/.test(l)), added.filter((l) => /[–—]/.test(l)).slice(0, 3))
check('code: "סוכן" only in the office pages and the agent area: it is in the agent area, and not in the community, the CRM, the owner pages or the shared parts (the rule since prompt 45)', execSync('git grep -l "סוכן" -- src/community src/crm src/owner src/green src/components src/layout src/templates src/data src/lib src/agent/AgentArea.tsx', { encoding: 'utf8' }).trim() === 'src/agent/AgentArea.tsx')

console.log(results.join('\n'))
const failed = results.filter((l) => l.startsWith('FAIL')).length
console.log(`\n${results.length - failed}/${results.length} passed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
