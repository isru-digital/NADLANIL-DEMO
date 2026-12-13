// Prompt 17 (Itzik 1.12.2026): the frame of "אזור הסוכן". On a computer and on a phone (390px), by day and by night:
// 1. it opens from "המשרד שלי", for an office member only.
// 2. the agent's menu (a bottom bar on a phone): בית, התוכנית שלי, מודעות ונכסים, למידה, קהילה; alerts and profile in the header.
// 3. two roles with a small demo switch; the manager's menu: צוות, יומן צוות, מכסות, ניהול תוכן, הגדרות.
// 4. every screen that is not built yet is a "בקרוב" page; "קהילה" leads to the community that exists.
// 5. one data layer over the browser storage, with a version number, and demo data marked as demo.
// Usage: node scripts/prompt17-check.mjs [outDir]     (BASE_GREEN overrides the address)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-17'
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--hide-scrollbars'] })
process.on('unhandledRejection', async (e) => {
  console.error('CRASH', e)
  await browser.close().catch(() => {})
  process.exit(2)
})
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ']'}`
  results.push(line)
  if (!ok) console.error(line)
}
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'

/** the contrast of an element's text against the first solid background under it (WCAG ratio) */
const contrastOf = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const rgb = (c) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const chain = []
    for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor)
    let bg = [255, 255, 255]
    for (const c of chain) {
      const [r, g, b, a = 1] = rgb(c)
      if (c === 'transparent' || a === 0) continue
      bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]
    }
    const [r, g, b, a = 1] = rgb(getComputedStyle(el).color)
    const fg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]
    const [x, y] = [lum(fg), lum(bg)].sort((p, q) => q - p)
    return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100
  }, sel)

for (const dev of [
  { name: 'desktop', vp: { width: 1440, height: 900 } },
  { name: 'phone', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
]) {
  const d = dev.name
  const phone = d === 'phone'
  for (const mode of ['day', 'night']) {
    const t = `${d} ${mode}`
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
    await page.evaluateOnNewDocument(() => {
      try {
        localStorage.setItem('nadlanup-demo-v1', '1')
      } catch {}
    })
    await page.setViewport(dev.vp)
    await page.goto(green + '/', { waitUntil: 'load' })
    await page.evaluate(
      (m, p) => {
        localStorage.clear()
        localStorage.setItem('nadlanup-demo-v1', '1')
        localStorage.setItem('nadlanup-preview-v1', p)
        localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 }))
      },
      mode,
      PREVIEW,
    )
    const shot = async (name, sel) => {
      if (sel) await page.$eval(sel, (el) => el.scrollIntoView({ block: 'center', behavior: 'instant' })).catch(() => {})
      await wait(350)
      await page.screenshot({ path: `${out}/${d}-${mode}-${name}.png` })
    }
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const path = () => page.evaluate(() => location.pathname.replace(/^.*\/green/, ''))
    const go = async (p) => {
      await page.goto(green + p, { waitUntil: 'networkidle0' })
      await wait(450)
    }
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('nadlanup-zone') ?? 'null'))
    /** the menu the visitor sees on this screen size: the bottom bar on a phone, the side menu on a computer */
    const NAV = phone ? '[data-nav="bottom"]' : '[data-nav="side"]'
    const menu = () =>
      page.evaluate((sel) => {
        const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0
        const nav = document.querySelector(sel)
        const other = document.querySelector(sel.includes('bottom') ? '[data-nav="side"]' : '[data-nav="bottom"]')
        const links = [...nav.querySelectorAll('a')]
        return {
          shown: shown(nav),
          otherShown: shown(other),
          labels: links.map((a) => a.textContent.trim()),
          active: links.filter((a) => a.classList.contains('active')).map((a) => a.textContent.trim()),
          small: links.filter((a) => a.getBoundingClientRect().height < 44).length,
          cut: links.filter((a) => [...a.querySelectorAll('span')].some((s) => s.scrollWidth > s.clientWidth + 1)).map((a) => a.textContent.trim()),
          out: links.filter((a) => a.getBoundingClientRect().left < 0 || a.getBoundingClientRect().right > innerWidth + 0.5).length,
          aria: nav.getAttribute('aria-label'),
        }
      }, NAV)
    const soon = () =>
      page.evaluate(() => {
        const s = document.querySelector('[data-soon]')
        if (!s) return null
        return {
          id: s.dataset.soon,
          chip: s.querySelector('[data-chip="soon"]')?.textContent.trim(),
          h1: s.querySelector('h1')?.textContent.trim(),
          line: s.querySelector('.zn-soon-line')?.textContent.trim() ?? '',
          points: s.querySelectorAll('.zn-soon-list li').length,
          icon: !!s.querySelector('.zn-soon-art svg'),
          back: s.querySelector('[data-act="soon-home"]')?.textContent.trim(),
          h: Math.round(s.getBoundingClientRect().height),
          cut: [...s.querySelectorAll('h1, p, li, a')].filter((e) => e.scrollWidth > e.clientWidth + 1).length,
        }
      })

    // =============================================================== 1. the way in: from "המשרד שלי", for the office's agents
    await go('/app/zone')
    check(`${t}: a community member who types the zone's address gets the office's page, not the zone`, (await path()) === '/app/office' && (await page.evaluate(() => !document.querySelector('[data-zone]') && !document.querySelector('[data-act="open-zone"]'))), await path())
    await page.evaluate(() => localStorage.setItem('nadlanup-member-v1', 'office'))
    await go('/app/office')
    const entry = await page.evaluate(() => {
      const a = document.querySelector('[data-act="open-zone"]')
      const r = a?.getBoundingClientRect()
      return { name: a?.querySelector('b')?.textContent.trim(), line: a?.querySelector('small')?.textContent.trim(), h: Math.round(r?.height ?? 0), inside: !!r && r.left >= 0 && r.right <= innerWidth, grid: document.querySelectorAll('.of-grid .of-card').length, h1: document.querySelector('.of-head h1')?.textContent.trim() }
    })
    check(`${t}: "המשרד שלי" of an office member has the way into "אזור הסוכן"`, entry.name === 'אזור הסוכן' && entry.h >= 56 && entry.inside && !!entry.line, entry)
    check(`${t}: nothing was taken from "המשרד שלי": its title and its cards are all there`, entry.h1 === 'המשרד שלי' && entry.grid >= 8, entry)
    for (const [name, sel] of [
      ['the name', '[data-act="open-zone"] b'],
      ['the line', '[data-act="open-zone"] small'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} of the way in reads clearly`, c !== null && c >= 4.5, c)
    }
    await shot('1-office-entry', '[data-act="open-zone"]')
    await page.$eval('[data-act="open-zone"]', (a) => a.click())
    await page.waitForSelector('[data-zone]', { visible: true, timeout: 6000 }).catch(() => {})
    await wait(500)
    check(`${t}: a tap on it opens "אזור הסוכן"`, (await path()) === '/app/zone' && (await page.evaluate(() => !!document.querySelector('[data-zone-home]'))), await path())

    // =============================================================== 2. the agent's frame and menu
    const AGENT = ['בית', 'התוכנית שלי', 'מודעות ונכסים', 'למידה', 'קהילה']
    const am = await menu()
    check(`${t}: the agent's menu is ${phone ? 'a bottom bar' : 'a side menu'} of exactly: ${AGENT.join(', ')}`, am.shown && !am.otherShown && JSON.stringify(am.labels) === JSON.stringify(AGENT), am.labels)
    check(`${t}: "בית" is marked as the open one, and only it`, JSON.stringify(am.active) === JSON.stringify(['בית']), am.active)
    check(`${t}: every line of the menu is 44px at least, whole, and inside the screen`, am.small === 0 && am.cut.length === 0 && am.out === 0, am)
    const head = await page.evaluate(() => {
      const box = (sel) => {
        const e = document.querySelector('.zn-top ' + sel)
        const r = e?.getBoundingClientRect()
        return { ok: !!r && r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth, label: e?.getAttribute('aria-label') ?? '', to: e?.pathname ?? '', tag: e?.tagName ?? '' }
      }
      const menus = [...document.querySelectorAll('[data-nav] a')].map((a) => a.textContent.trim())
      return { bell: box('[data-act="zone-alerts"]'), me: box('[data-act="zone-profile"]'), inMenu: menus.some((x) => /התראות|פרופיל/.test(x)), sticky: getComputedStyle(document.querySelector('.zn-top')).position }
    })
    check(`${t}: the alerts and the profile are in the header (44px at least), not in the menu`, head.bell.ok && head.me.ok && /^התראות(,|$)/.test(head.bell.label) && head.me.label === 'הפרופיל שלי' && head.bell.tag === 'BUTTON' && head.me.to.endsWith('/app/zone/profile') && !head.inMenu && head.sticky === 'sticky', head)
    const home = await page.evaluate(() => {
      const root = document.querySelector('[data-zone-home]')
      const tiles = [...root.querySelectorAll('[data-tile]')]
      return {
        hello: root.querySelector('h1')?.textContent.trim(),
        log: root.querySelector('.zn-hero [data-act="log-open"]')?.textContent.trim(),
        week: !!root.querySelector('.ac-week'),
        tiles: tiles.map((a) => a.dataset.tile),
        allSoon: tiles.every((a) => a.querySelector('.zn-chip')?.textContent.trim() === (['plan', 'activity', 'calendar', 'listings', 'learn', 'report', 'alerts'].includes(a.dataset.tile) ? 'פתוח' : 'בקרוב') && a.querySelector('strong')?.textContent.trim() && a.querySelector('small')?.textContent.trim()),
        cut: tiles.filter((a) => [...a.querySelectorAll('strong, small')].some((e) => e.scrollWidth > e.clientWidth + 1)).length,
        small: tiles.filter((a) => a.getBoundingClientRect().height < 88).length,
        text: document.querySelector('[data-zone]').innerText,
        foot: document.querySelector('[data-zone-foot]')?.textContent.trim() ?? '',
      }
    })
    // since prompt 19 the home is built: the hello carries "רישום פעילות", and the card "השבוע שלי" stands under it
    check(`${t}: the agent's home says hello by name, with "רישום פעילות" and the card of the week: it is not an empty page`, /^שלום, \S+$/.test(home.hello ?? '') && home.log === 'רישום פעילות' && home.week, home.hello)
    check(`${t}: the home has a tile for each module that has no place in the menu, each marked "בקרוב" (and "פתוח" on the two that are built, the plan and the activity)`, JSON.stringify(home.tiles) === JSON.stringify(['plan', 'activity', 'calendar', 'listings', 'learn', 'report', 'alerts']) && home.allSoon && home.cut === 0 && home.small === 0, home.tiles)
    check(`${t}: the zone says that its data is demo data`, /נתוני דמו/.test(home.foot), home.foot)
    check(`${t}: no dashes in the zone's words`, !/[–—]/.test(home.text))
    for (const [name, sel, need] of [
      ['a tile’s name', '.zn-tile strong', 4.5],
      ['a tile’s line', '.zn-tile small', 4.5],
      ['a tile’s "בקרוב"', '.zn-tile .zn-chip', 4.5],
      ['the title of the tiles', '.zn-h2', 4.5],
      ['the demo line at the foot', '[data-zone-foot]', 4.5],
      ['the open line of the menu', `${NAV} a.active`, 4.5],
      ['a closed line of the menu', `${NAV} a:not(.active)`, 4.5],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly (${need} to 1 at least)`, c !== null && c >= need, c)
    }
    check(`${t}: the home does not scroll sideways`, (await sideways()) <= 0)
    if (phone) {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await wait(300)
      const under = await page.evaluate(() => document.querySelector('[data-zone-foot]').getBoundingClientRect().bottom <= document.querySelector('[data-nav="bottom"]').getBoundingClientRect().top + 1)
      check(`${t}: the bottom bar does not cover the end of the page`, under)
      await page.evaluate(() => window.scrollTo(0, 0))
    }
    await shot('2-agent-home')

    // every screen that is not built yet: a "בקרוב" page with what will be there, never an empty page
    // "התוכנית שלי" is built since prompt 18: the menu opens the plan itself, not a "בקרוב" page
    await page.evaluate((sel) => [...document.querySelectorAll(sel + ' a')].find((a) => a.textContent.trim() === 'התוכנית שלי').click(), NAV)
    await wait(500)
    check(`${t}: the menu's "התוכנית שלי" opens the plan (built in prompt 18), and is the open line`, (await path()) === '/app/zone/plan' && (await page.evaluate(() => !!document.querySelector('[data-plan-screen]') && !document.querySelector('[data-soon]'))) && JSON.stringify((await menu()).active) === JSON.stringify(['התוכנית שלי']))
    // "מודעות ונכסים" is built since prompt 22: the menu opens the quota itself, not a "בקרוב" page
    await page.evaluate((sel) => [...document.querySelectorAll(sel + ' a')].find((a) => a.textContent.trim() === 'מודעות ונכסים').click(), NAV)
    await wait(500)
    check(`${t}: the menu's "מודעות ונכסים" opens the quota (built in prompt 22), and is the open line`, (await path()) === '/app/zone/listings' && (await page.evaluate(() => document.querySelector('[data-quota-screen] h1')?.textContent.trim() === 'מודעות ונכסים' && !document.querySelector('[data-soon]'))) && JSON.stringify((await menu()).active) === JSON.stringify(['מודעות ונכסים']) && (await sideways()) <= 0)
    // "למידה" and "קליטה למשרד" are built since prompt 23: the menu opens the courses, and the address of the steps opens them
    await page.evaluate((sel) => [...document.querySelectorAll(sel + ' a')].find((a) => a.textContent.trim() === 'למידה').click(), NAV)
    await wait(500)
    check(`${t}: the menu's "למידה" opens the courses (built in prompt 23), and is the open line`, (await path()) === '/app/zone/learn' && (await page.evaluate(() => document.querySelector('[data-learn-screen="list"] h1')?.textContent.trim() === 'למידה' && !document.querySelector('[data-soon]'))) && JSON.stringify((await menu()).active) === JSON.stringify(['למידה']) && (await sideways()) <= 0)
    await go('/app/zone/onboarding')
    check(`${t}: /app/zone/onboarding opens the three steps of "קליטה למשרד" (built in prompt 23), and does not scroll sideways`, (await page.evaluate(() => document.querySelectorAll('[data-onboarding-screen] [data-step]').length === 3 && !document.querySelector('[data-soon]'))) && (await sideways()) <= 0)
    // "דוח חודשי" is built since prompt 24: its address opens the report itself, not a "בקרוב" page
    await go('/app/zone/report')
    check(`${t}: /app/zone/report opens "דוח חודשי" (built in prompt 24), and does not scroll sideways`, (await page.evaluate(() => document.querySelector('[data-report-screen] h1')?.textContent.trim() === 'דוח חודשי' && !document.querySelector('[data-soon]'))) && (await sideways()) <= 0)
    // "התראות" is built since prompt 45: its address opens the alerts themselves, not a "בקרוב" page
    await go('/app/zone/alerts')
    check(`${t}: /app/zone/alerts opens "התראות" (built in prompt 45), and does not scroll sideways`, (await page.evaluate(() => document.querySelector('[data-alerts-screen="agent"] h1')?.textContent.trim() === 'התראות' && !document.querySelector('[data-soon]'))) && (await sideways()) <= 0)
    // "הפרופיל שלי" is built since prompt 46: its address opens the profile itself, not a "בקרוב" page
    await go('/app/zone/profile')
    check(`${t}: /app/zone/profile opens "הפרופיל שלי" (built in prompt 46), and does not scroll sideways`, (await page.evaluate(() => document.querySelector('[data-profile-screen] h1')?.textContent.trim() === 'הפרופיל שלי' && !document.querySelector('[data-soon]'))) && (await sideways()) <= 0)
    // the agent has no "בקרוב" page any more: the list is kept for a day one is added
    const agentScreens = []
    // no screen of the menu is a "בקרוב" page any more: the loop is kept for a day one is added
    for (const [id, title] of agentScreens.slice(0, 0)) {
      // through the menu itself
      await page.evaluate((sel, label) => [...document.querySelectorAll(sel + ' a')].find((a) => a.textContent.trim() === label).click(), NAV, title)
      await wait(500)
      const s = await soon()
      const m = await menu()
      check(`${t}: the menu's "${title}" opens a "בקרוב" page of its own, and is the open line`, (await path()) === '/app/zone/' + id && s?.id === id && s.chip === 'בקרוב' && s.h1 === title && JSON.stringify(m.active) === JSON.stringify([title]), { s, a: m.active })
    }
    for (const [id, title] of agentScreens) {
      await go('/app/zone/' + id)
      const s = await soon()
      check(`${t}: /app/zone/${id}: "${title}", "בקרוב", one line and three points of what will be there`, s?.h1 === title && s.chip === 'בקרוב' && s.line.length > 8 && s.points === 3 && s.icon && s.back === 'חזרה לבית' && s.h > 300 && s.cut === 0, s)
      check(`${t}: /app/zone/${id} does not scroll sideways`, (await sideways()) <= 0)
    }
    // "יומן ופגישות" is built since prompt 21: its address opens the calendar itself, not a "בקרוב" page
    await go('/app/zone/calendar')
    check(`${t}: /app/zone/calendar opens "יומן ופגישות" (built in prompt 21), and does not scroll sideways`, (await page.evaluate(() => document.querySelector('[data-calendar-screen] h1')?.textContent.trim() === 'יומן ופגישות' && !document.querySelector('[data-soon]'))) && (await sideways()) <= 0)
    // "הפעילות שלי" is built since prompt 19: its address opens the list itself, not a "בקרוב" page
    await go('/app/zone/activity')
    check(`${t}: /app/zone/activity opens "הפעילות שלי" (built in prompt 19), and does not scroll sideways`, (await page.evaluate(() => document.querySelector('[data-activity-screen] h1')?.textContent.trim() === 'הפעילות שלי' && !document.querySelector('[data-soon]'))) && (await sideways()) <= 0)
    // since prompt 46 the agent has no "בקרוב" page: the look of one is checked on the manager's "הגדרות", further down
    await go('/app/zone/no-such-screen')
    check(`${t}: an address of no screen leads home, not to an empty page`, (await path()) === '/app/zone' && (await page.evaluate(() => !!document.querySelector('[data-zone-home]'))))

    // "קהילה" leads to the community that exists, it is not copied into the zone
    const comm = await page.evaluate((sel) => {
      const a = [...document.querySelectorAll(sel + ' a')].find((x) => x.textContent.trim() === 'קהילה')
      a.click()
      return a.pathname
    }, NAV)
    await wait(900)
    const there = await page.evaluate(() => ({ zone: !!document.querySelector('[data-zone]'), shell: !!document.querySelector('.shell'), soon: !!document.querySelector('[data-soon]') }))
    check(`${t}: "קהילה" leads to the community that exists (/app/community), with no copy inside the zone`, comm.endsWith('/app/community') && (await path()) === '/app/community' && !there.zone && there.shell && !there.soon, { comm, there })

    // =============================================================== 3. two roles, and the demo's switch
    await go('/app/zone')
    const sw = await page.evaluate(() => {
      const box = document.querySelector('.zn-top [data-role-switch]')
      const btns = [...box.querySelectorAll('button')]
      const r = box.getBoundingClientRect()
      return {
        mark: box.querySelector('[data-demo-mark]')?.textContent.trim(),
        labels: btns.map((b) => b.textContent.trim()),
        pressed: btns.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.role),
        small: btns.filter((b) => b.getBoundingClientRect().height < (innerWidth < 981 ? 44 : 38)).length,
        cut: btns.filter((b) => b.scrollWidth > b.clientWidth + 1).length,
        inside: r.left >= 0 && r.right <= innerWidth,
        h: Math.round(r.height),
        group: box.querySelector('[role="group"]')?.getAttribute('aria-label'),
      }
    })
    check(`${t}: the role switch is there: "צפייה כסוכן" / "צפייה כמנהל", marked "מצב דמו"`, JSON.stringify(sw.labels) === JSON.stringify(['צפייה כסוכן', 'צפייה כמנהל']) && sw.mark === 'מצב דמו' && /דמו/.test(sw.group ?? ''), sw)
    check(`${t}: it is small and clear: one row, whole words, inside the screen, and "צפייה כסוכן" is the pressed one`, sw.h <= 56 && sw.small === 0 && sw.cut === 0 && sw.inside && JSON.stringify(sw.pressed) === JSON.stringify(['agent']), sw)
    for (const [name, sel] of [
      ['the pressed side of the switch', '[data-role-switch] button[aria-pressed="true"]'],
      ['the other side of the switch', '[data-role-switch] button[aria-pressed="false"]'],
      ['"מצב דמו"', '[data-demo-mark]'],
    ]) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${name} reads clearly`, c !== null && c >= 4.5, c)
    }
    await page.$eval('[data-role-switch] button[data-role="manager"]', (b) => b.click())
    await wait(600)
    const MANAGER = ['צוות', 'יומן צוות', 'מכסות', 'ניהול תוכן', 'הגדרות']
    const mm = await menu()
    check(`${t}: "צפייה כמנהל" opens the manager's first screen (צוות)`, (await path()) === '/app/zone/team' && (await page.evaluate(() => document.querySelector('[data-team-screen] h1')?.textContent.trim())) === 'צוות' && (await page.evaluate(() => document.querySelector('[data-zone]').dataset.role)) === 'manager', await path())
    check(`${t}: the manager's menu is exactly: ${MANAGER.join(', ')}`, mm.shown && JSON.stringify(mm.labels) === JSON.stringify(MANAGER) && JSON.stringify(mm.active) === JSON.stringify(['צוות']), mm.labels)
    check(`${t}: every line of the manager's menu is 44px at least, whole, and inside the screen`, mm.small === 0 && mm.cut.length === 0 && mm.out === 0, mm)
    await shot('4-manager-team')
    // "צוות" is built since prompt 20: its address opens the team itself, not a "בקרוב" page
    await go('/app/zone/team')
    check(`${t}: manager, /app/zone/team opens "צוות" (built in prompt 20), and does not scroll sideways`, (await page.evaluate(() => document.querySelector('[data-team-screen] h1')?.textContent.trim() === 'צוות' && !document.querySelector('[data-soon]'))) && (await sideways()) <= 0)
    // "יומן צוות" is built since prompt 21: its address opens the team's week itself, not a "בקרוב" page
    await go('/app/zone/team-calendar')
    check(`${t}: manager, /app/zone/team-calendar opens "יומן צוות" (built in prompt 21), and does not scroll sideways`, (await page.evaluate(() => document.querySelector('[data-team-calendar] h1')?.textContent.trim() === 'יומן צוות' && !document.querySelector('[data-soon]'))) && (await sideways()) <= 0)
    // "מכסות" is built since prompt 22: its address opens every agent's quota, not a "בקרוב" page
    await go('/app/zone/quotas')
    check(`${t}: manager, /app/zone/quotas opens "מכסות" (built in prompt 22), and does not scroll sideways`, (await page.evaluate(() => document.querySelector('[data-quotas-screen] h1')?.textContent.trim() === 'מכסות' && !document.querySelector('[data-soon]'))) && (await sideways()) <= 0)
    // "ניהול תוכן" is built since prompt 23: its address opens the courses and the agents' steps, not a "בקרוב" page
    await go('/app/zone/content')
    check(`${t}: manager, /app/zone/content opens "ניהול תוכן" (built in prompt 23), and does not scroll sideways`, (await page.evaluate(() => document.querySelector('[data-content-screen] h1')?.textContent.trim() === 'ניהול תוכן' && !document.querySelector('[data-soon]'))) && (await sideways()) <= 0)
    for (const [id, title] of [['settings', 'הגדרות']]) {
      await go('/app/zone/' + id)
      const s = await soon()
      check(`${t}: manager, /app/zone/${id}: "${title}", "בקרוב", and what will be there`, s?.h1 === title && s.chip === 'בקרוב' && s.points === 3 && s.back === 'חזרה לצוות' && s.cut === 0 && (await sideways()) <= 0, s)
      for (const [name, sel, need] of [
        ['the title', '[data-soon] h1', 3],
        ['the line', '[data-soon] .zn-soon-line', 4.5],
        ['"בקרוב"', '[data-soon] [data-chip="soon"]', 4.5],
        ['a point', '[data-soon] .zn-soon-list li', 4.5],
      ]) {
        const c = await contrastOf(page, sel)
        check(`${t}: ${name} of a "בקרוב" page reads clearly (${need} to 1 at least)`, c !== null && c >= need, c)
      }
      await shot('3-soon-alerts')
      await page.$eval('[data-act="soon-home"]', (a) => a.click())
      await wait(450)
      check(`${t}: "חזרה לצוות" on a "בקרוב" page leads to the manager's first screen`, (await path()) === '/app/zone/team')
    }
    // "התראות" is built since prompt 45: a manager gets the team's alerts, not a "בקרוב" page
    await go('/app/zone/alerts')
    check(`${t}: manager, /app/zone/alerts opens "התראות" (built in prompt 45), and does not scroll sideways`, (await page.evaluate(() => document.querySelector('[data-alerts-screen="manager"] h1')?.textContent.trim() === 'התראות' && !document.querySelector('[data-soon]'))) && (await sideways()) <= 0)
    // the role is kept through the data layer, with a version, and the demo data is marked as demo
    const env = await stored()
    check(`${t}: the zone keeps its data in ONE place, with a version number, marked as demo`, env?.version === 7 && env.demo === true && env.data?.role === 'manager' && typeof env.savedAt === 'number', env && { v: env.version, demo: env.demo, role: env.data?.role })
    check(`${t}: every example record is marked demo, and each module has a place kept for it`, Array.isArray(env?.data?.agents) && env.data.agents.length > 0 && env.data.agents.every((a) => a.demo === true) && typeof env.data.modules === 'object', env?.data?.agents?.length)
    check(`${t}: after a reload the manager's view is still on`, (await path()) === '/app/zone/alerts' && (await page.evaluate(() => document.querySelector('[data-role-switch] button[aria-pressed="true"]').dataset.role)) === 'manager')
    // in the interface, a role does not open the other role's screens
    await go('/app/zone/listings')
    check(`${t}: a manager who types an agent's screen is sent to the manager's first screen`, (await path()) === '/app/zone/team', await path())
    await go('/app/zone')
    check(`${t}: the zone's own address leads a manager to "צוות"`, (await path()) === '/app/zone/team', await path())
    await page.$eval('[data-role-switch] button[data-role="agent"]', (b) => b.click())
    await wait(600)
    check(`${t}: "צפייה כסוכן" goes back to the agent's home and menu`, (await path()) === '/app/zone' && JSON.stringify((await menu()).labels) === JSON.stringify(AGENT))
    await go('/app/zone/quotas')
    check(`${t}: an agent who types a manager's screen is sent home`, (await path()) === '/app/zone' && (await page.evaluate(() => !!document.querySelector('[data-zone-home]'))), await path())

    // =============================================================== 4. the data layer: one place, a version, safe on bad data
    for (const [name, value] of [
      ['broken text', '{not json'],
      ['a shape with no version', JSON.stringify({ role: 'manager' })],
      ['a version from a newer build', JSON.stringify({ version: 99, demo: true, data: { role: 'manager', agents: [], modules: {} } })],
    ]) {
      await page.evaluate((v) => localStorage.setItem('nadlanup-zone', v), value)
      await go('/app/zone')
      check(`${t}: with ${name} in storage the zone still opens, on its example data`, (await page.evaluate(() => !!document.querySelector('[data-zone-home]'))) && (await path()) === '/app/zone')
    }
    await page.evaluate(() => localStorage.setItem('nadlanup-zone', JSON.stringify({ version: 1, demo: true, savedAt: 1, data: { role: 'manager', agents: [{ id: 'x', name: 'בדיקה', city: '', role: 'agent', demo: true }], modules: { dashboard: { kept: 7 } } } })))
    await go('/app/zone')
    await page.$eval('[data-role-switch] button[data-role="agent"]', (b) => b.click())
    await wait(400)
    const kept = await stored()
    check(`${t}: what a browser already holds (written by version 1) is read, carried to the version of today and kept: a change of one thing does not lose the rest`, kept?.data?.role === 'agent' && kept.data.agents?.[0]?.id === 'x' && kept.data.modules?.dashboard?.kept === 7 && kept.version === 7, kept?.data)

    check(`${t}: no errors in the page`, errors.length === 0, errors.slice(0, 3))
    await page.close()
  }
}

// =============================================================== the code itself
const zoneFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? zoneFiles(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))
const files = zoneFiles('src/zone')
const touching = files.filter((f) => /localStorage|sessionStorage/.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')))
check('code: only the data layer (src/zone/data/store.ts) touches the browser storage; no screen does', JSON.stringify(touching) === JSON.stringify(['src/zone/data/store.ts']), touching)
const schema = readFileSync('src/zone/data/schema.ts', 'utf8')
check('code: the data has a version number and a place for the steps between versions', /export const SCHEMA_VERSION = \d+\b/.test(schema) && /1: \(old\) =>/.test(schema) && /export const migrations/.test(schema) && /demo: true/.test(schema))
const roles = readFileSync('src/zone/roles.ts', 'utf8')
check('code: a note says that the permissions are interface only and that a real server must enforce them', /INTERFACE/.test(roles) && /checked on the SERVER/.test(roles))
check('code: the zone does not touch the CRM', !files.some((f) => /from '\.\.\/(\.\.\/)?crm\//.test(readFileSync(f, 'utf8'))))
check('code: no dashes in the zone\'s words', !files.some((f) => /['"`>][^'"`<\n]*[–—]/.test(readFileSync(f, 'utf8'))))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed}/${results.length} passed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
await browser.close().catch(() => {})
process.exit(failed ? 1 : 0)
