// Prompt 26 (Itzik 6.12.2026, the first round of Ofek's notes): words in the community "מתווכים לעסקאות".
// On a computer and on a phone (390px), by day and by night, as a community member in the clean demo:
// 1. a property for rent says "יש לי שוכר", a property for sale says "יש לי קונה"; on the property's own page too.
// 2. "זמין לחברי המשרד" is now "זמין במשרד NadlanUP".
// 3. (skipped by Itzik: the empty blue bar was not found)
// 4. "בחירת קונה מה-CRM" is now "בחירה מהקונים שלי".
// 5. "אינדקס מתווכים" is now "רשימת המתווכים": the menu, the page's title, the links.
// Words and display only: the buttons still do what they did, nothing sideways on a phone, contrast holds.
// Usage: node scripts/prompt26-check.mjs [outDir]     (BASE_GREEN overrides the address)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-26'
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
const OLD = /זמין לחברי המשרד|בחירת קונה מה-CRM|אינדקס/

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
    for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n))
    let bgs = [[255, 255, 255]]
    for (const st of chain) {
      // a gradient (the gold buttons) counts as all of its colours: the worst one decides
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
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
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
      },
      mode,
      PREVIEW,
    )
    const go = async (p, ms = 900) => {
      await page.goto(green + p, { waitUntil: 'networkidle0' })
      await wait(ms)
    }
    const shot = async (name, sel) => {
      await page.evaluate((s) => {
        const el = s && document.querySelector(s)
        window.scrollTo(0, el ? Math.max(0, el.getBoundingClientRect().top + scrollY - 180) : 0)
      }, sel ?? null)
      await wait(400)
      await page.screenshot({ path: `${out}/${d}-${mode}-${name}.png` })
    }
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const body = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '))

    // ============================================================ 1. "יש לי שוכר" on a property for rent
    await go('/app/community?topic=coop', 1600)
    const cards = await page.evaluate(() =>
      [...document.querySelectorAll('article.ci-property')].map((a) => ({
        id: a.id,
        rent: !!a.querySelector('.fb-deal') && a.querySelector('.fb-deal').textContent.trim() === 'להשכרה',
        cta: a.querySelector('.ci-cta')?.textContent.trim() ?? null,
      })),
    )
    const rents = cards.filter((c) => c.rent && c.cta)
    const sales = cards.filter((c) => !c.rent && c.cta)
    check(`${t}: 1. the feed has properties for rent and for sale with the button`, rents.length > 0 && sales.length > 0, cards)
    check(`${t}: 1. every property for rent says "יש לי שוכר"`, rents.every((c) => c.cta === 'יש לי שוכר'), rents)
    check(`${t}: 1. every property for sale still says "יש לי קונה"`, sales.every((c) => c.cta === 'יש לי קונה'), sales)
    const rentSel = rents[0] ? `#${rents[0].id} .ci-cta` : '.ci-cta'
    if (rents[0]) {
      await shot('1-rent-card', `#${rents[0].id}`)
      const c1 = await contrastOf(page, rentSel)
      // the gold button keeps the app's own colours: the same as on a sale (its contrast is the existing style, not changed here)
      const cSale = await contrastOf(page, `#${sales[0].id} .ci-cta`)
      check(`${t}: 1. "יש לי שוכר" has the same colours as "יש לי קונה" (contrast ${c1})`, c1 !== null && c1 === cSale, { c1, cSale })
      await page.$eval(rentSel, (b) => b.click())
      await wait(500)
      const sent = await page.evaluate((s) => ({ text: document.querySelector(s)?.textContent.trim(), pressed: document.querySelector(s)?.getAttribute('aria-pressed'), toast: document.body.textContent.includes('הפנייה נשלחה אל') }), rentSel)
      check(`${t}: 1. on a rental it does what it did: the approach is sent`, sent.text === 'הפנייה נשלחה' && sent.pressed === 'true' && sent.toast, sent)
      await page.$eval(rentSel, (b) => b.click())
      await wait(400)
      check(`${t}: 1. a second press takes it back to "יש לי שוכר"`, (await page.$eval(rentSel, (b) => b.textContent.trim())) === 'יש לי שוכר')
    }
    check(`${t}: 1. nothing sideways in the feed`, (await sideways()) <= 0, String(await sideways()))

    // the property's own page
    const rentId = rents[0]?.id.replace(/^ci-/, '')
    const saleId = sales[0]?.id.replace(/^ci-/, '')
    await go(`/app/property/${rentId}`)
    const pr = await page.evaluate(() => ({ deal: document.querySelector('.pp-deal')?.textContent.trim(), btn: document.querySelector('[data-act="buyer"]')?.textContent.trim(), price: document.querySelector('.pp-price strong')?.textContent }))
    check(`${t}: 1. a rental's page says "יש לי שוכר לנכס"`, pr.deal === 'להשכרה' && pr.btn === 'יש לי שוכר לנכס', pr)
    check(`${t}: 1. the rent keeps its number whole and "לחודש" after it`, /\d[\d,]*/.test(pr.price ?? '') && (pr.price ?? '').includes('לחודש'), pr.price)
    await shot('1-rent-page', '[data-act="buyer"]')
    await page.$eval('[data-act="buyer"]', (b) => b.click())
    await wait(500)
    await page.keyboard.press('Escape')
    await wait(400)
    const prSent = await page.$eval('[data-act="buyer"]', (b) => ({ pressed: b.getAttribute('aria-pressed'), text: b.textContent.trim() }))
    check(`${t}: 1. pressing it still works, and it says "עדכנת שיש לך שוכר לנכס"`, prSent.pressed === 'true' && prSent.text === 'עדכנת שיש לך שוכר לנכס', prSent)
    check(`${t}: 1. nothing sideways on the rental's page`, (await sideways()) <= 0, String(await sideways()))
    await go(`/app/property/${saleId}`)
    const ps = await page.evaluate(() => ({ deal: document.querySelector('.pp-deal')?.textContent.trim(), btn: document.querySelector('[data-act="buyer"]')?.textContent.trim() }))
    check(`${t}: 1. a sale's page still says "יש לי קונה לנכס"`, ps.deal === 'למכירה' && ps.btn === 'יש לי קונה לנכס', ps)

    // ============================================================ 2. "זמין במשרד NadlanUP"
    await go('/kehila')
    const k = await body()
    check(`${t}: 2. the community's page says "זמין במשרד NadlanUP" twice, and no more "זמין לחברי המשרד"`, (k.match(/זמין במשרד NadlanUP/g) ?? []).length === 2 && !k.includes('זמין לחברי המשרד'), (k.match(/זמין[^.]{0,30}/g) ?? []).join(' | '))
    check(`${t}: 2. the community's page has no "סוכן"`, !/סוכן/.test(k))
    await shot('2-kehila', '.kh-lock, [class*="lock"]')

    // ============================================================ 4. "בחירה מהקונים שלי"
    await go('/app/community?topic=seeking', 1400)
    const pick = await page.evaluate(() => document.querySelector('[data-act="pick-buyer"]')?.textContent.trim())
    check(`${t}: 4. "מחפש לקונה" says "בחירה מהקונים שלי"`, pick === 'בחירה מהקונים שלי', pick)
    check(`${t}: 4. no more "בחירת קונה מה-CRM"`, !(await body()).includes('בחירת קונה מה-CRM'))
    await shot('4-pick', '[data-act="pick-buyer"]')
    const c4 = await contrastOf(page, '[data-act="pick-buyer"]')
    check(`${t}: 4. the button keeps its gold style (contrast ${c4})`, await page.$eval('[data-act="pick-buyer"]', (b) => b.classList.contains('btn-gold')) && c4 !== null, String(c4))
    await page.$eval('[data-act="pick-buyer"]', (b) => b.click())
    await wait(600)
    check(`${t}: 4. it still opens the list of my buyers`, await page.evaluate(() => !!document.querySelector('[role="dialog"]')))
    check(`${t}: 4. nothing sideways`, (await sideways()) <= 0, String(await sideways()))

    // ============================================================ 5. "רשימת המתווכים"
    await go('/app/brokers', 1200)
    const br = await page.evaluate(() => ({
      text: document.body.innerText,
      nav: [...document.querySelectorAll('a[href$="/app/brokers"]')].map((a) => a.textContent.replace(/\s+/g, ' ').trim()),
      cards: document.querySelectorAll('.broker-card').length,
    }))
    check(`${t}: 5. the brokers' page is titled "רשימת המתווכים"`, br.text.includes('רשימת המתווכים') && br.cards > 0, { cards: br.cards })
    if (d === 'desktop') check(`${t}: 5. the menu says "רשימת המתווכים"`, br.nav.includes('רשימת המתווכים'), br.nav)
    else check(`${t}: 5. the phone's bottom bar keeps its short "מתווכים"`, br.nav.includes('מתווכים'), br.nav)
    await shot('5-brokers')
    for (const p of ['/app/community', '/app/brokers', '/kehila', '/app/crm']) {
      await go(p, 900)
      check(`${t}: 5. no old words on ${p} ("אינדקס", "זמין לחברי המשרד", "בחירת קונה מה-CRM")`, !OLD.test(await body()))
    }
    check(`${t}: no page errors`, errors.length === 0, errors.slice(0, 3))
    await page.close()
  }
}
await browser.close()

// ============================================================ code
const read = (p) => readFileSync(p, 'utf8')
const topics = read('src/config/topics.ts')
const community = read('src/config/community.ts')
check('code: "נכסים לשיתוף פעולה" keeps "יש לי קונה" and says "יש לי שוכר" on a rental', /cta: 'יש לי קונה',[\s\S]{0,140}ctaRent: 'יש לי שוכר'/.test(topics) && /export const ctaOf = /.test(topics))
check('code: "זמין במשרד" is written from the platform\'s name', /export const OFFICE_ONLY = `זמין במשרד \$\{PLATFORM_NAME\}`/.test(community))
const changed = execSync('git diff --name-only da77fe0', { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
const words = changed.filter((f) => f.startsWith('src/')).map(read)
check('code: no dashes in the words of the changed files', words.every((s) => !/[–—]/.test(s)), changed)
// the only old words left are in the notes that say what was replaced
const left = execSync('git grep -n -e "אינדקס" -e "זמין לחברי המשרד" -e "בחירת קונה מה-CRM" -- src || true', { encoding: 'utf8' }).trim().split('\n').filter((l) => l && !/prompt 26/.test(l))
check('code: no old words left in src, other than the notes of prompt 26', left.length === 0, left)
let diff = 'git failed'
try {
  diff = execSync('git diff --name-only da77fe0 -- server src/green/yad2.ts scripts/yad2-import-check.mjs src/store.tsx src/zone', { encoding: 'utf8' }).trim()
} catch {
  /* left as "git failed" */
}
check('code: the server, yad2.ts, its check, the store and the agent zone were not touched since prompt 25', diff === '', diff)
check('code: words only, no file was deleted', !execSync('git diff --name-only --diff-filter=D da77fe0', { encoding: 'utf8' }).trim())

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await wait(50)
process.exit(failed ? 1 : 0)
