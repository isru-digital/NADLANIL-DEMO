// פרומפט 64 - מילוי כרטיס חדש ב-CRM ממודעה שפרסמתי ב-NadlanUP.
// מה נבדק כאן, בטלפון (390) ובמחשב (1440), ביום ובלילה:
//  1. בחלון "כרטיס חדש" יש אפשרות פעילה "למלא ממודעה שפרסמתי ב-NadlanUP", והכפתור של יד2 נשאר כמו שהיה.
//  2. הרשימה מציגה רק מודעות של המתווך המחובר שעוד אין להן כרטיס ב-CRM, עם תמונה, כותרת, כתובת ומחיר מלא.
//  3. בחירת מודעה ממלאת את הטופס: עיר, שכונה, רחוב (בסדר של פרומפט 57), עסקה, סוג, מחיר מלא, חדרים, שטח,
//     קומה, חניה, תוספות (בלי "משופצת"), תיאור ותמונות.
//  4. שמירה יוצרת כרטיס חדש שמופיע ברשימה ונשאר אחרי רענון, ואחר כך המודעה כבר לא ברשימה ומופיעה הודעה ברורה.
//  5. תצוגה נקייה: בלי גלילה הצידה, שורות בגודל אצבע, ניגודיות טובה.
// הבדיקה רצה על המחשב בלבד, עם נתוני הדמו, ולא שולחת שום דבר לשרת.
// הרצה: node scripts/prompt64-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-64'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const wait = (ms) => settle(() => browser, ms)
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) + ']'}`
  results.push(line)
  if (!ok) console.error(line)
}
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'
const STATE = 'brokers-demo-state-v5'
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const DESK = { width: 1440, height: 900 }
const digits = (s) => (s ?? '').replace(/\D/g, '')

/** the contrast of an element's words against the ground under it (solid grounds) */
const contrast = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return 0
    const rgb = (c) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    let bg = [255, 255, 255]
    const chain = []
    for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor)
    for (const c of chain) {
      const v = rgb(c)
      if (v.length === 4 && v[3] === 0) continue
      const a = v[3] ?? 1
      bg = [0, 1, 2].map((i) => v[i] * a + bg[i] * (1 - a))
    }
    const fg = rgb(getComputedStyle(el).color)
    const [x, y] = [lum(fg), lum(bg)].sort((p, q) => q - p)
    return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100
  }, sel)

for (const [t, vp, mode] of [
  ['phone day', PHONE, 'day'],
  ['phone night', PHONE, 'night'],
  ['desktop day', DESK, 'day'],
  ['desktop night', DESK, 'night'],
]) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  const sent = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
  page.on('request', (r) => r.method() !== 'GET' && !/^(data|blob):/.test(r.url()) && sent.push(`${r.method()} ${r.url()}`))
  await page.setViewport(vp)
  await page.goto(green + '/', { waitUntil: 'load' })
  await page.evaluate(
    (m, p) => {
      localStorage.clear()
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-preview-v1', p)
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 }))
      localStorage.setItem('nadlanup-member-v1', 'office')
      localStorage.setItem('nadlanup-map-flat', '1')
    },
    mode,
    PREVIEW,
  )
  const go = async (p, ms = 900) => {
    await page.goto(green + p, { waitUntil: 'networkidle0' })
    await wait(ms)
  }
  const shot = (n) => page.screenshot({ path: `${out}/${t.replace(' ', '-')}-${n}.png` })
  const has = (s) => page.$(s).then(Boolean)
  const text = (s) => page.evaluate((x) => document.querySelector(x)?.textContent.trim() ?? null, s)
  const click = async (s, ms = 700) => {
    await page.waitForSelector(s, { visible: true, timeout: 10000 })
    await page.$eval(s, (b) => b.click())
    await wait(ms)
  }
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  const state = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), STATE)
  const openNew = async () => {
    await go('/app/crm?v=properties')
    await click('[data-act="new-card"]', 900)
  }

  // ================================================================ 1. the new card's window
  await openNew()
  check(`${t}: "כרטיס חדש" opened`, await has('.ga[data-form="new-property"]'))
  check(`${t}: it offers "למלא ממודעה שפרסמתי ב-NadlanUP"`, (await text('[data-act="from-nadlanup"]')) === 'למלא ממודעה שפרסמתי ב-NadlanUP', await text('[data-act="from-nadlanup"]'))
  check(`${t}: the Yad2 button is still there, as it was`, (await text('[data-act="from-yad2"]')) === 'למלא ממודעה שפרסמתי ביד2', await text('[data-act="from-yad2"]'))
  const btn = await page.$eval('[data-act="from-nadlanup"]', (b) => ({ h: Math.round(b.getBoundingClientRect().height), disabled: b.disabled }))
  check(`${t}: the new button is active and a thumb's size`, !btn.disabled && btn.h >= 44, btn)

  // ================================================================ 2. the list of my posts
  await click('[data-act="from-nadlanup"]', 700)
  const s0 = await state()
  const mine = new Set(s0.items.filter((i) => i.authorId === 'b1' && i.property).map((i) => i.id))
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('[data-panel="nadlanup"] [data-from-post]')].map((r) => ({
      id: r.dataset.fromPost,
      img: !!r.querySelector('.fmp-thumb img'),
      title: r.querySelector('.fmp-text b')?.textContent.trim(),
      place: r.querySelector('[data-place]')?.textContent.trim(),
      price: r.querySelector('[data-price]')?.textContent.trim(),
      h: Math.round(r.getBoundingClientRect().height),
    })),
  )
  check(`${t}: the list opened, with my property on Bialik street`, rows.some((r) => r.id === 'p14'), rows)
  check(`${t}: only my own posts are listed, never another broker's`, rows.length > 0 && rows.every((r) => mine.has(r.id)), rows.map((r) => r.id))
  const p14 = rows.find((r) => r.id === 'p14')
  check(`${t}: the row has a photo, the title, the address in order and the full price`, !!p14 && p14.img && p14.title === 'דירת 4 חדרים משופצת ליד הבורסה' && p14.place === 'רחוב ביאליק, ליד הבורסה, רמת גן' && digits(p14.price) === '2790000' && p14.price.includes('2,790,000'), p14)
  check(`${t}: each row is a thumb's size`, rows.every((r) => r.h >= 44), rows.map((r) => r.h))
  check(`${t}: the row's title and price are readable (contrast)`, (await contrast(page, '[data-from-post="p14"] .fmp-text b')) >= 4.5 && (await contrast(page, '[data-from-post="p14"] [data-price]')) >= 4.5, [await contrast(page, '[data-from-post="p14"] .fmp-text b'), await contrast(page, '[data-from-post="p14"] [data-price]')])
  check(`${t}: the address under it is readable (contrast)`, (await contrast(page, '[data-from-post="p14"] [data-place]')) >= 4.5, await contrast(page, '[data-from-post="p14"] [data-place]'))
  check(`${t}: no sideways scroll`, (await sideways()) <= 0, await sideways())
  await page.$eval('[data-panel="nadlanup"]', (p) => p.scrollIntoView({ block: 'start' }))
  await wait(300)
  await shot('1-picker')
  // "חזרה לטופס" goes back
  await click('[data-act="post-back"]', 500)
  check(`${t}: "חזרה לטופס" goes back to the form`, !(await has('[data-panel="nadlanup"]')) && (await has('[data-act="from-nadlanup"]')))

  // ================================================================ 3. the fill
  await click('[data-act="from-nadlanup"]', 600)
  await click('[data-from-post="p14"]', 1200)
  const f = await page.evaluate(() => {
    const g = document.querySelector('.ga[data-form="new-property"]')
    const on = (s) => [...g.querySelectorAll(s)].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent.trim())
    return {
      done: g.querySelector('[data-post-done] b')?.textContent.trim() ?? null,
      seen: g.querySelector('[data-seen] b')?.textContent.trim() ?? null,
      hood: g.querySelector('[data-places]')?.dataset.hoodValue ?? null,
      street: g.querySelector('[data-places]')?.dataset.streetValue ?? null,
      deal: g.querySelector('[data-deal][aria-pressed="true"]')?.dataset.deal ?? null,
      cat: g.querySelector('[data-cat][aria-pressed="true"]')?.dataset.cat ?? null,
      kind: g.querySelector('.pf-kind[aria-pressed="true"]')?.dataset.kind ?? null,
      price: g.querySelector('[data-f="price"]')?.value ?? null,
      rooms: g.querySelector('[data-rooms][aria-pressed="true"]')?.dataset.rooms ?? null,
      sqm: g.querySelector('[data-f="sqm"]')?.value ?? null,
      parking: g.querySelector('[data-parking][aria-checked="true"]')?.dataset.parking ?? null,
      extras: on('.ga-picks[aria-label="תוספות"] button'),
      extraNames: [...g.querySelectorAll('.ga-picks[aria-label="תוספות"] button')].map((b) => b.textContent.trim()),
      notes: g.querySelector('[data-f="ad-notes"]')?.value ?? null,
      desc: g.querySelector('[data-f="desc-text"]')?.value ?? null,
      photos: Number(g.querySelector('.ga-photos')?.dataset.count ?? 0),
      notesLabel: g.querySelector('[data-f="ad-notes"]')?.closest('label')?.querySelector('.field-label')?.textContent.trim() ?? null,
    }
  })
  check(`${t}: the form says what was filled from the post`, !!f.done && f.done.includes('דירת 4 חדרים משופצת ליד הבורסה') && f.done.includes('רחוב') && f.done.includes('מחיר'), f.done)
  check(`${t}: the city, the neighbourhood and the street, in the order of prompt 57 and the city once`, f.seen === 'רחוב ביאליק, ליד הבורסה, רמת גן' && f.hood === 'ליד הבורסה' && f.street === 'ביאליק', f)
  check(`${t}: the deal, the group and the kind`, f.deal === 'sale' && f.cat === 'home' && f.kind === 'דירה', f)
  check(`${t}: the full price, not shortened`, digits(f.price) === '2790000' && f.price.includes('2,790,000'), f.price)
  check(`${t}: rooms, size and parking`, f.rooms === '4' && f.sqm === '104' && f.parking === '1', f)
  check(`${t}: the extras are filled, and "משופצת" is not one of them`, ['ממ"ד', 'מרפסת שמש', 'מחסן'].every((x) => f.extras.includes(x)) && !f.extraNames.some((x) => /משופצ/.test(x)), f.extras)
  check(`${t}: the floor is kept in the card's private note`, (f.notes ?? '').includes('קומה 4 מתוך 7') && f.notesLabel === 'הערה פנימית (נשארת אצלכם, לא מתפרסמת)', [f.notes, f.notesLabel])
  check(`${t}: the description and the 3 photos came too`, (f.desc ?? '').includes('קומה רביעית עם מעלית') && f.photos === 3, [f.desc, f.photos])
  check(`${t}: the filled form has no sideways scroll`, (await sideways()) <= 0, await sideways())
  await page.$eval('.ga[data-form="new-property"] [data-post-done]', (p) => p.scrollIntoView({ block: 'start' }))
  await wait(300)
  await shot('2-filled')

  // the owner's name and a private note, then save
  await page.$eval('.ga input[placeholder="לדוגמה: משפחת כהן"]', (el) => {
    el.scrollIntoView({ block: 'center' })
    el.focus()
  })
  await page.keyboard.type('משפחת לוי')
  await page.$eval('[data-f="ad-notes"]', (el) => {
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  })
  await page.keyboard.type('\nמפתח אצל השכנים')
  await wait(300)
  await click('.ga-go', 1200)
  const s1 = await state()
  const card = s1.crm.find((c) => c.title === 'דירת 4 חדרים משופצת ליד הבורסה' && c.street === 'ביאליק')
  check(`${t}: a new card was saved in the CRM, with the post's title, the street and the full price`, !!card && card.price === 2790000 && card.neighborhood === 'ליד הבורסה' && card.city === 'רמת גן' && card.sqm === 104 && card.deal === 'sale', card)
  check(`${t}: the owner's name and the private note stay on the card`, card?.client === 'משפחת לוי' && /מפתח אצל השכנים/.test(card?.note ?? ''), card && { client: card.client, note: card.note })
  const post = s1.items.find((i) => i.id === 'p14')
  check(`${t}: the post now belongs to the new card, and carries no owner's name or private note`, post?.sourceId === card?.id && !JSON.stringify(post).includes('משפחת לוי') && !JSON.stringify(post).includes('מפתח אצל השכנים'), post?.sourceId)
  check(`${t}: the window closed and the card is in the list`, !(await has('.ga[data-form="new-property"]')) && (await has(`[data-card="${card?.id}"]`)), card?.id)

  // ================================================================ 4. after a reload, and the empty list
  await go('/app/crm?v=properties')
  check(`${t}: after a reload the card is still in the list`, await has(`[data-card="${card?.id}"]`))
  await click('[data-act="new-card"]', 900)
  await click('[data-act="from-nadlanup"]', 700)
  const empty = await page.evaluate(() => ({ rows: document.querySelectorAll('[data-panel="nadlanup"] [data-from-post]').length, msg: document.querySelector('[data-panel="nadlanup"] [data-empty] b')?.textContent.trim() ?? null, back: !!document.querySelector('[data-act="post-back"]') }))
  check(`${t}: the post is no longer offered, and a short clear word stands in place of an empty list`, empty.rows === 0 && empty.msg === 'אין כרגע מודעה שלך ב-NadlanUP שעוד אין לה כרטיס ב-CRM.' && empty.back, empty)
  check(`${t}: the empty word is readable (contrast)`, (await contrast(page, '[data-empty] b')) >= 4.5, await contrast(page, '[data-empty] b'))
  if (t === 'phone day') await shot('3-empty')
  await click('[data-act="post-back"]', 400)
  check(`${t}: and "חזרה לטופס" goes back to the plain form`, await has('[data-act="from-yad2"]'))

  check(`${t}: nothing was sent to a server`, sent.length === 0, sent)
  check(`${t}: no errors on the page`, errors.length === 0, errors)
  await ctx.close()
}

// ================================================================ 5. the code
const css = readFileSync('src/styles/from-post.css', 'utf8')
const tsx = readFileSync('src/crm/fromMyPost.tsx', 'utf8')
check('code: no new colours in the new style (only the page\'s tokens)', !/#[0-9a-f]{3,8}\b/i.test(css) && !/rgba?\(\s*\d/.test(css))
check('code: no long dashes, and "מתווך", never "סוכן"', !/[–—]/.test(css + tsx) && !/סוכן/.test(tsx))
check('code: only the logged in broker\'s posts are read', /it\.authorId === CURRENT_BROKER_ID/.test(tsx))
const touched = execSync('git status --porcelain', { encoding: 'utf8' })
check('code: nothing in server/, yad2.ts or its check was changed', !/server\/|yad2\.ts|yad2-import/.test(touched), touched)

console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
await closeSafely(browser)
process.exit(failed ? 1 : 0)
