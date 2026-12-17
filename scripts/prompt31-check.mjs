// Prompt 31 (Itzik 9.12.2026, two more small fixes from Ofek, in the client's card and the CRM). On a computer and on
// a phone (390px), by day and by night:
// 1. "העבר למתווך בקהילה" shows on a client's card only when the client looks in a city that is not one of "הערים
//    שלי" (the cities the broker gave at sign-up). A buyer in my city has no button; a buyer in several cities with at
//    least one that is not mine has it. The referral window then starts on that city.
// 2. "שיתופי פעולה" no longer sits at the top of "לקוחות": it is called "הפניות" and is a tab beside the types (קונים,
//    מוכרים...). "לקוחות" opens on the clients; only the tab shows the referrals, with a small count when there are any.
// Display only: nothing is sent to a server, nothing sideways on a phone, no page errors.
// Usage: node scripts/prompt31-check.mjs [outDir]     (BASE_GREEN overrides the address)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-31'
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
    /** "הערים שלי", as the broker gave them at sign-up, kept in the demo's own state; then the page again */
    const setMine = async (cities) => {
      await page.evaluate((c) => {
        const s = JSON.parse(localStorage.getItem('brokers-demo-state-v5') ?? '{}')
        s.myCities = c
        localStorage.setItem('brokers-demo-state-v5', JSON.stringify(s))
      }, cities)
      await go('/app/crm?v=clients', 900)
    }
    /** opens a client's card and says whether "העבר למתווך בקהילה" is on it */
    const referOn = async (id) => {
      await page.waitForSelector(`.ct-table tr[data-id="${id}"] .ct-name button`, { timeout: 8000 })
      await page.$eval(`.ct-table tr[data-id="${id}"] .ct-name button`, (b) => b.click())
      await page.waitForSelector(`.ct-det[data-id="${id}"]`, { visible: true, timeout: 6000 })
      await wait(500)
      const r = await page.evaluate(() => {
        const b = document.querySelector('.ct-det [data-act="refer-client"]')
        return b ? b.textContent.trim() : null
      })
      return r
    }
    const closeCard = async () => {
      await page.keyboard.press('Escape')
      await wait(600)
    }

    // ============================================================ 2. "הפניות", a tab of its own
    await go('/app/crm?v=clients', 900)
    let st = await page.evaluate(() => {
      const tab = document.querySelector('[data-act="refs-tab"]')
      const row = document.querySelector('.ct-types')
      const kids = row ? [...row.children] : []
      const b = tab?.getBoundingClientRect()
      const chip = document.querySelector('.ct-types [data-type="buyer"]')?.getBoundingClientRect()
      return {
        inbox: !!document.querySelector('[data-inbox]'),
        oldWord: (document.querySelector('main') ?? document.body).innerText.includes('שיתופי פעולה'),
        table: !!document.querySelector('.ct-wrap'),
        tab: tab?.textContent.replace(/\s+/g, ' ').trim(),
        inRow: !!tab && tab.parentElement === row,
        afterTypes: !!tab && kids.indexOf(tab) === kids.indexOf(document.querySelector('.ct-types [data-type="landlord"]')) + 1,
        pressed: tab?.getAttribute('aria-pressed'),
        n: tab?.querySelector('[data-refs-n]')?.textContent.trim(),
        isNew: !!tab?.querySelector('[data-refs-n].is-new'),
        nLabel: tab?.querySelector('[data-refs-n]')?.getAttribute('aria-label'),
        h: b ? Math.round(b.height) : 0,
        // on a phone the row of types wraps, so only the size is the same
        sameH: !!b && !!chip && Math.abs(b.height - chip.height) <= 1,
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }
    })
    check(`${t}: "לקוחות" opens on the clients: the table, and no referrals and no "שיתופי פעולה" on the screen`, !st.inbox && !st.oldWord && st.table, st)
    check(`${t}: a tab "הפניות" beside the types, right after משכירים, in the row of types and the same size`, st.inRow && st.afterTypes && st.tab?.startsWith('הפניות') && st.sameH && st.h >= 40, st)
    check(`${t}: the tab has a small count (1, the offer waiting in the demo), red while it waits, and says so to a screen reader`, st.n === '1' && st.isNew && st.nLabel === '1 הפניות, 1 חדשות' && st.pressed === 'false', st)
    check(`${t}: nothing sideways`, st.sideways <= 0, st.sideways)
    const cn = await contrastOf(page, '[data-act="refs-tab"] [data-refs-n]')
    check(`${t}: the count reads (${cn})`, cn >= 4.5, cn)
    const ct = await contrastOf(page, '[data-act="refs-tab"]')
    check(`${t}: the tab's word reads (${ct})`, ct >= 4.5, ct)
    await shot('1-clients')

    await press('[data-act="refs-tab"]', 800)
    st = await page.evaluate(() => ({
      pressed: document.querySelector('[data-act="refs-tab"]')?.getAttribute('aria-pressed'),
      head: document.querySelector('[data-inbox] .rfi-head h2')?.textContent.replace(/\s+/g, ' ').trim(),
      label: document.querySelector('[data-inbox]')?.getAttribute('aria-label'),
      offer: !!document.querySelector('[data-inbox] [data-ref="rf-in-1"] [data-act="interested"]'),
      table: !!document.querySelector('.ct-wrap'),
      office: !!document.querySelector('[data-act="office-only"]'),
      typesOn: [...document.querySelectorAll('.ct-types [data-type][aria-pressed="true"]')].length,
      oldWord: document.body.innerText.includes('שיתופי פעולה'),
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }))
    check(`${t}: the tab pressed shows the referrals under "הפניות", in place of the table`, st.pressed === 'true' && st.head?.startsWith('הפניות') && st.label === 'הפניות' && st.offer && !st.table && !st.office && st.typesOn === 0 && !st.oldWord, st)
    check(`${t}: nothing sideways in "הפניות"`, st.sideways <= 0, st.sideways)
    await page.evaluate(() => scrollTo(0, 0))
    await shot('2-refs')
    await press('.ct-types [data-type="buyer"]', 700)
    st = await page.evaluate(() => ({
      inbox: !!document.querySelector('[data-inbox]'),
      tab: document.querySelector('[data-act="refs-tab"]')?.getAttribute('aria-pressed'),
      buyer: document.querySelector('.ct-types [data-type="buyer"]')?.getAttribute('aria-pressed'),
      rows: [...document.querySelectorAll('.ct-table tbody tr .ct-type')].map((x) => x.textContent.trim()),
    }))
    check(`${t}: a type pressed from "הפניות" goes back to the clients, that type on`, !st.inbox && st.tab === 'false' && st.buyer === 'true' && st.rows.length > 0 && st.rows.every((x) => x === 'קונה'), st)
    // a new visit: the clients again, the referrals closed
    await go('/app/crm?v=clients', 800)
    check(`${t}: every new visit opens on the clients`, !(await page.$('[data-inbox]')) && !!(await page.$('.ct-wrap')))

    // no referrals at all: no count, and the tab says so
    await page.evaluate(() => localStorage.setItem('nadlanup-referrals-v2', '[]'))
    await go('/app/crm?v=clients', 800)
    st = await page.evaluate(() => ({ n: !!document.querySelector('[data-act="refs-tab"] [data-refs-n]'), tab: document.querySelector('[data-act="refs-tab"]')?.textContent.trim() }))
    check(`${t}: with no referrals the tab has no count`, !st.n && st.tab === 'הפניות', st)
    await press('[data-act="refs-tab"]', 700)
    st = await page.evaluate(() => document.querySelector('[data-inbox][data-empty="refs"]')?.innerText.replace(/\s+/g, ' ').trim() ?? '')
    check(`${t}: and an empty "הפניות" says what goes there`, st.startsWith('עדיין אין הפניות') && st.includes('מהערים שלך'), st)
    if (mode === 'day') await shot('3-refs-empty')
    await page.evaluate(() => localStorage.removeItem('nadlanup-referrals-v2'))

    // ============================================================ 1. "העבר למתווך בקהילה" only for a city not mine
    // a broker who works in תל אביב and רמת גן
    await setMine(['תל אביב', 'רמת גן'])
    const k1 = await referOn('k1')
    if (d === 'phone' && mode === 'day') await shot('4-card-my-city')
    await closeCard()
    const k7 = await referOn('k7')
    await closeCard()
    const k3 = await referOn('k3')
    await closeCard()
    const k4 = await referOn('k4')
    await shot('5-card-other-city')
    await closeCard()
    check(`${t}: a buyer in my city (תל אביב): no "העבר למתווך בקהילה"`, k1 === null, k1)
    check(`${t}: a buyer in two cities, both mine (תל אביב, רמת גן): no button`, k7 === null, k7)
    check(`${t}: a renter in my city (רמת גן): no button`, k3 === null, k3)
    check(`${t}: a buyer in cities that are not mine (רמת השרון, הרצליה): the button is there`, k4?.startsWith('העבר למתווך בקהילה'), k4)
    // only תל אביב is mine: a buyer in תל אביב or רמת גן has one city that is not mine
    await setMine(['תל אביב'])
    const k7b = await referOn('k7')
    check(`${t}: a buyer in תל אביב or רמת גן, only תל אביב mine: the button is there`, k7b?.startsWith('העבר למתווך בקהילה'), k7b)
    await press('.ct-det [data-act="refer-client"]', 900)
    const city = await page.evaluate(() => document.querySelector('[data-sheet="refer"] .rf-city.is-on')?.dataset.city ?? null)
    check(`${t}: and the referral window starts on the city that is not mine (רמת גן)`, city === 'רמת גן', city)
    await page.keyboard.press('Escape')
    await wait(600)
    const k1b = await referOn('k1')
    await closeCard()
    check(`${t}: the buyer in תל אביב alone still has no button`, k1b === null, k1b)
    // the clean demo: no cities saved, so every city is another one
    await setMine([])
    const k1c = await referOn('k1')
    await closeCard()
    const k2 = await referOn('k2')
    await closeCard()
    check(`${t}: with no cities saved, a buyer in תל אביב (the broker's own profile city, prompt 65) has no button`, k1c === null, k1c)
    check(`${t}: a seller never has it`, k2 === null, k2)

    check(`${t}: no page errors`, errors.length === 0, errors)
    check(`${t}: nothing sent to any server`, outside.length === 0, outside)
    await ctx.close()
  }
}

// ------------------------------------------------------------------ the code
const read = (p) => readFileSync(p, 'utf8')
const table = read('src/crm/ClientsTable.tsx')
const inbox = read('src/crm/ReferralInbox.tsx')
check('code: the button needs a client city outside "הערים שלי"', /export const outsideMine = \(cities: string\[\], mine: string\[\]\) => cities\.some\(\(c\) => !mine\.includes\(c\)\)/.test(table) && /sideOf\(cl\.type\) === 'wants' && outsideMine\(cl\.cities, myCities\)/.test(table))
check('code: "הפניות" is a tab, closed on every visit, and the inbox shows only when it is open', /const \[refsOn, setRefsOn\] = useState\(false\)/.test(table) && /<ReferralInbox open=\{refsOn\} \/>/.test(table) && /\{open && all\.length > 0 && \(/.test(inbox))
check('code: "שיתופי פעולה" is gone from the CRM\'s referrals', !/שיתופי פעולה/.test(inbox.replace(/\/\*[\s\S]*?\*\//g, '')))
const BASE = 'b3f1424'
const changed = execSync(`git diff --name-only ${BASE} 8976af6`, { encoding: 'utf8' }).split('\n').filter(Boolean)
const fresh = execSync(`git diff --name-only --diff-filter=A ${BASE} 8976af6`, { encoding: 'utf8' }).split('\n').filter(Boolean)
const all = [...changed, ...fresh]
check('code: nothing in the server, D1, yad2.ts, the yad2-import check or the agent area is touched', !all.some((f) => /^server\/|yad2\.ts$|yad2-import-check|^src\/agent\/(?!AgentPage\.tsx$)/.test(f)) /* prompt 37 redesigned AgentPage.tsx */, all)
const deleted = execSync(`git diff --name-only --diff-filter=D ${BASE}`, { encoding: 'utf8' }).trim()
check('code: no file was deleted', deleted === '', deleted)
const added = execSync(`git diff -U0 ${BASE} -- src`, { encoding: 'utf8' }).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))
check('code: no dashes in what was added, and "סוכן" only in the office pages and the agent area: it is in the agent area, and not in the community, the CRM, the owner pages or the shared parts (the rule since prompt 45)', !added.some((l) => /[–—]/.test(l)) && execSync('git grep -l "סוכן" -- src/community src/crm src/owner src/green src/components src/layout src/templates src/data src/lib src/agent/AgentArea.tsx', { encoding: 'utf8' }).trim() === 'src/agent/AgentArea.tsx')

await browser.close()
console.log(results.join('\n'))
const fails = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - fails} passed, ${fails} failed`)
console.log(fails ? `\n${fails} FAILED` : '\nALL CHECKS PASSED')
process.exit(fails ? 1 : 0)
