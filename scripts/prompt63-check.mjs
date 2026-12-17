// פרומפט 63 - עריכת נכס או פוסט שהעליתי, בדף הנכס ובפיד, תגית "עודכן מחיר" והצגת הרחוב.
// מה נבדק כאן, בטלפון (390) ובמחשב (1440), ביום ובלילה:
//  1. שם הרחוב מופיע בבירור בכרטיס בפיד ובדף הנכס, בסדר רחוב, שכונה, עיר, בלי עיר כפולה,
//     ומספר הבניין לא מופיע כשהמתווך לא סימן להציג אותו.
//  2. רק מי שהעלה רואה "עריכה" (בפיד ובדף הנכס). נכס מה-CRM נפתח בטופס של הכרטיס (פרומפט 54),
//     ושמירה מעדכנת מיד את ה-CRM, את הפוסט ואת דף הנכס, גם אחרי רענון. פוסט אחר שלי נערך בחלון קטן.
//  3. מחיר חדש מציג "עודכן מחיר" בפיד ובדף הנכס ומקפיץ את הנכס לראש הפיד, והטיימר של פרומפט 62 מתחיל מחדש.
//  4. תצוגה נקייה: בלי גלילה הצידה, כפתור בגודל אצבע שלא עולה על השם, ניגודיות טובה.
// הבדיקה רצה על המחשב בלבד, עם נתוני הדמו, ולא שולחת שום דבר לשרת.
// הרצה: node scripts/prompt63-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-63'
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
const DAY = 24 * 3600000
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
    await page.waitForSelector(s, { visible: true, timeout: 8000 })
    await page.$eval(s, (b) => b.click())
    await wait(ms)
  }
  /** writes into a box the way a person does: everything in it is chosen, then typed over */
  const typeInto = async (s, words) => {
    await page.waitForSelector(s, { visible: true, timeout: 8000 })
    await page.$eval(s, (el) => {
      el.scrollIntoView({ block: 'center' })
      el.focus()
      el.select()
    })
    await page.keyboard.press('Backspace')
    await page.keyboard.type(words)
    await wait(250)
  }
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  const toast = () => text('.toast')
  const state = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), STATE)
  const setState = (fn, arg) =>
    page.evaluate(
      (k, f, a) => {
        const s = JSON.parse(localStorage.getItem(k))
        // eslint-disable-next-line no-new-func
        localStorage.setItem(k, JSON.stringify(new Function('s', 'a', f)(s, a)))
      },
      STATE,
      fn,
      arg,
    )
  const firstInFeed = () => page.evaluate(() => document.querySelector('.ci-list article')?.id ?? null)
  /** the address line of a card or a page, and the street in it */
  const placeOf = (root) =>
    page.evaluate((r) => {
      const el = document.querySelector(r)
      if (!el) return null
      const street = el.querySelector('[data-street]')
      const cs = street && getComputedStyle(street)
      return { line: el.textContent.trim(), street: street?.textContent.trim() ?? null, weight: cs ? Number(cs.fontWeight) : 0, visible: !!street && street.getBoundingClientRect().width > 0 }
    }, root)

  // ============================================================ A. my property with no card in the CRM (p14)
  await go('/app/community')
  // it was published five days ago and is far from the top, so the lift can be seen
  check(`${t}: my property p14 is not at the top before the edit`, (await firstInFeed()) !== 'ci-p14', await firstInFeed())
  const feedPlace = await placeOf('#ci-p14 .fb-embed-kicker .pf-place')
  check(`${t}: the feed card says the street clearly, first: "רחוב ביאליק, ליד הבורסה, רמת גן"`, feedPlace?.line === 'רחוב ביאליק, ליד הבורסה, רמת גן' && feedPlace.street === 'רחוב ביאליק' && feedPlace.visible && feedPlace.weight >= 700, feedPlace)
  check(`${t}: the city is said once in the card's address`, (feedPlace?.line.match(/רמת גן/g) ?? []).length === 1, feedPlace?.line)
  // the edit button: mine only
  const head = await page.evaluate(() => {
    const a = document.querySelector('#ci-p14')
    const b = a?.querySelector('.ci-edit')
    if (!b) return null
    const r = b.getBoundingClientRect()
    const meet = (el) => {
      if (!el) return false
      const x = el.getBoundingClientRect()
      return !(x.right <= r.left || x.left >= r.right || x.bottom <= r.top || x.top >= r.bottom)
    }
    return { text: b.textContent.trim(), icon: !!b.querySelector('svg'), h: Math.round(r.height), act: b.dataset.act, name: meet(a.querySelector('.fb-name strong')), topic: meet(a.querySelector('.fb-topic')), menu: meet(a.querySelector('.fb-menu')), inside: r.left >= a.getBoundingClientRect().left && r.right <= a.getBoundingClientRect().right }
  })
  check(`${t}: my post in the feed has a clear "עריכה" with a pencil, a thumb's size`, !!head && head.text === 'עריכה' && head.icon && head.h >= 44, head)
  check(`${t}: "עריכה" does not lie over the name, the topic or the menu`, !!head && !head.name && !head.topic && !head.menu && head.inside, head)
  const others = await page.evaluate(() => {
    const all = [...document.querySelectorAll('.ci-list article')]
    return { theirs: all.filter((a) => !a.querySelector('.ci-mine')).length, withEdit: all.filter((a) => !a.querySelector('.ci-mine') && a.querySelector('.edit-mine')).length, mine: all.filter((a) => a.querySelector('.ci-mine')).length }
  })
  check(`${t}: no post of another broker has "עריכה"`, others.theirs > 5 && others.withEdit === 0, others)
  check(`${t}: the street's words are readable (contrast)`, (await contrast(page, '#ci-p14 [data-street]')) >= 4.5, await contrast(page, '#ci-p14 [data-street]'))
  check(`${t}: "עריכה" is readable (contrast)`, (await contrast(page, '#ci-p14 .ci-edit')) >= 4.5, await contrast(page, '#ci-p14 .ci-edit'))
  if (t === 'phone day') await shot('1-feed-before')

  // the property's page: the street, and "עריכה" under the price
  await go('/app/property/p14')
  const pagePlace = await placeOf('.pp-area .pf-place')
  check(`${t}: the property's page says the street clearly, in the same order`, pagePlace?.line === 'רחוב ביאליק, ליד הבורסה, רמת גן' && pagePlace.street === 'רחוב ביאליק' && pagePlace.weight >= 700, pagePlace)
  const ppEdit = await page.evaluate(() => {
    const b = document.querySelector('.pp-edit')
    const price = document.querySelector('.pp-price')
    if (!b || !price) return null
    return { text: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height), under: b.getBoundingClientRect().top >= price.getBoundingClientRect().bottom - 1, act: b.dataset.act }
  })
  check(`${t}: on my property's page "עריכה" is right under the price, a thumb's size`, !!ppEdit && ppEdit.text === 'עריכה' && ppEdit.h >= 44 && ppEdit.under && ppEdit.act === 'edit-post', ppEdit)
  check(`${t}: no "עודכן מחיר" before the price changed`, !(await has('[data-price-updated]')))

  // the edit: the words stay, the price changes
  await click('.pp-edit')
  const form = await page.evaluate(() => {
    const f = document.querySelector('[data-form="edit-post"]')
    return f && { price: f.querySelector('[data-f="post-price"]')?.value ?? null, text: f.querySelector('[data-f="post-text"]')?.value ?? null, title: f.querySelector('[data-f="post-title"]')?.value ?? null }
  })
  check(`${t}: "עריכה" opens my property filled: its title, its words and its price`, !!form && digits(form.price) === '2790000' && form.title === 'דירת 4 חדרים משופצת ליד הבורסה' && form.text?.length > 10, form)
  if (t === 'phone day') await shot('2-edit-window')
  await typeInto('[data-f="post-price"]', '2690000')
  await click('[data-act="save-post"]', 900)
  check(`${t}: saving a new price says the property was lifted`, (await toast()) === 'המחיר עודכן והנכס הוקפץ לראש הפיד', await toast())
  const pp1 = await page.evaluate(() => ({ tag: document.querySelector('.pp-price [data-price-updated]')?.textContent.trim() ?? null, price: document.querySelector('.pp-price strong')?.textContent.trim() ?? null, open: !!document.querySelector('[data-form="edit-post"]') }))
  check(`${t}: at once the page shows the new price and "עודכן מחיר" beside it`, pp1.tag === 'עודכן מחיר' && digits(pp1.price) === '2690000' && !pp1.open, pp1)
  check(`${t}: "עודכן מחיר" is readable on the page (contrast)`, (await contrast(page, '.pp-price [data-price-updated]')) >= 4.5, await contrast(page, '.pp-price [data-price-updated]'))
  check(`${t}: the page has no sideways scroll`, (await sideways()) <= 0, await sideways())
  if (t.startsWith('phone')) {
    await page.evaluate(() => {
      const i = document.querySelector('.pp-info')
      window.scrollTo({ top: i.getBoundingClientRect().top + scrollY - 70 })
    })
    await wait(400)
    await shot('3-property-page')
  } else await shot('3-property-page')

  // the feed: at the top, with the tag; and after a reload too
  await go('/app/community')
  const feed1 = await page.evaluate(() => {
    const a = document.querySelector('#ci-p14')
    return { first: document.querySelector('.ci-list article')?.id, tag: a?.querySelector('.fb-facts [data-price-updated]')?.textContent.trim() ?? null, price: a?.querySelector('.fb-facts strong')?.textContent.trim() ?? null, bump: a?.querySelector('[data-act="bump"]')?.dataset.ready, time: a?.querySelector('.bump-clock-time')?.textContent.trim() ?? null }
  })
  check(`${t}: the property went up to the top of the feed`, feed1.first === 'ci-p14', feed1)
  check(`${t}: the feed card shows the new price with "עודכן מחיר"`, feed1.tag === 'עודכן מחיר' && digits(feed1.price) === '2690000', feed1)
  check(`${t}: the lift restarts the countdown of prompt 62 (23:5x)`, feed1.bump === '0' && /^23:5\d$/.test(feed1.time ?? ''), feed1)
  check(`${t}: "עודכן מחיר" is readable in the feed (contrast)`, (await contrast(page, '#ci-p14 [data-price-updated]')) >= 4.5, await contrast(page, '#ci-p14 [data-price-updated]'))
  const tagGeo = await page.evaluate(() => {
    const a = document.querySelector('#ci-p14')
    const tag = a.querySelector('[data-price-updated]').getBoundingClientRect()
    const price = a.querySelector('.fb-facts strong').getBoundingClientRect()
    const box = a.getBoundingClientRect()
    return { meet: !(tag.right <= price.left || tag.left >= price.right || tag.bottom <= price.top || tag.top >= price.bottom), inside: tag.left >= box.left && tag.right <= box.right }
  })
  check(`${t}: the tag does not cover the price and stays inside the card`, !tagGeo.meet && tagGeo.inside, tagGeo)
  check(`${t}: the feed has no sideways scroll`, (await sideways()) <= 0, await sideways())
  if (t.startsWith('phone')) {
    await page.$eval('#ci-p14', (a) => window.scrollTo({ top: a.getBoundingClientRect().top + scrollY - 120 }))
    await wait(400)
    await shot('4-feed-card')
  } else await shot('4-feed-card')
  await go('/app/community')
  const kept = await state()
  const p14 = kept.items.find((i) => i.id === 'p14')
  check(`${t}: after a reload: still at the top, still the new price and the tag`, (await firstInFeed()) === 'ci-p14' && p14?.property.price === 2690000 && typeof p14?.priceUpdatedAt === 'number' && (await text('#ci-p14 [data-price-updated]')) === 'עודכן מחיר', { first: await firstInFeed(), price: p14?.property.price })

  // ============================================================ B. a property from my CRM, shared, edited from the feed
  // the card gets a street and a building number that is NOT to be shown, as a broker saves them on the form today
  await setState(`s.crm = s.crm.map((c) => c.id === 'c1' ? { ...c, street: 'הרצל', houseNo: '12', aptNo: '3', showHouseNo: false, neighborhood: 'הצפון הישן' } : c); return s`)
  await go('/app/community?topic=coop')
  await page.waitForSelector('[data-act="pick-property"]', { visible: true, timeout: 12000 })
  await page.$eval('[data-act="pick-property"]', (b) => b.click())
  await page.waitForSelector('[data-picker="property"] [data-pick="c1"]', { visible: true, timeout: 8000 })
  await wait(500)
  await page.$eval('[data-picker="property"] button[data-pick="c1"]', (b) => b.click())
  await wait(1300)
  let post = (await state()).items.find((it) => it.sourceId === 'c1' && it.authorId === 'b1')
  check(`${t}: the CRM property c1 was shared`, !!post, post?.id)
  // as if it was shared three days ago, so the lift can be seen
  await setState(`s.items = s.items.map((it) => it.id === a ? { ...it, at: Date.now() - 3 * ${DAY}, bumpedAt: undefined, fresh: false } : it); return s`, post.id)
  await go('/app/community')
  const C = `#ci-${post.id}`
  const cPlace = await placeOf(`${C} .fb-embed-kicker .pf-place`)
  check(`${t}: the shared card says "רחוב הרצל, הצפון הישן, תל אביב", without the building's number`, cPlace?.line === 'רחוב הרצל, הצפון הישן, תל אביב' && cPlace.street === 'רחוב הרצל' && !/12/.test(cPlace.line), cPlace)
  check(`${t}: before the edit it is not at the top`, (await firstInFeed()) !== `ci-${post.id}`, await firstInFeed())
  check(`${t}: its "עריכה" in the feed opens the CRM card's form (prompt 54)`, (await page.$eval(`${C} .ci-edit`, (b) => b.dataset.act)) === 'edit-property')
  await click(`${C} .ci-edit`, 900)
  check(`${t}: the CRM form opened, filled with the card`, (await has('.ga[data-form="edit-property"]')) && digits(await page.$eval('.ga [data-f="price"]', (i) => i.value)) === '9450000', await page.$eval('.ga [data-f="price"]', (i) => i.value).catch(() => null))
  await typeInto('.ga [data-f="price"]', '8650000')
  await click('[data-act="save-edit"]', 900)
  check(`${t}: saving says it was saved and lifted`, (await toast()) === 'נשמר. המחיר עודכן והנכס הוקפץ לראש הפיד', await toast())
  const now1 = await page.evaluate((c) => {
    const a = document.querySelector(c)
    return { first: document.querySelector('.ci-list article')?.id, tag: a?.querySelector('[data-price-updated]')?.textContent.trim() ?? null, price: a?.querySelector('.fb-facts strong')?.textContent.trim() ?? null }
  }, C)
  check(`${t}: at once, in the feed: at the top, the new price, "עודכן מחיר"`, now1.first === `ci-${post.id}` && now1.tag === 'עודכן מחיר' && digits(now1.price) === '8650000', now1)
  const s1 = await state()
  post = s1.items.find((it) => it.id === post.id)
  check(`${t}: the CRM card has the new price too`, s1.crm.find((c) => c.id === 'c1')?.price === 8650000 && post.property.price === 8650000, s1.crm.find((c) => c.id === 'c1')?.price)
  check(`${t}: the post did not get the flat's number, the building's number or the owner's name`, !post.property.houseNo && !JSON.stringify(post).includes('"aptNo"') && !JSON.stringify(post).includes(s1.crm.find((c) => c.id === 'c1').client), post.property)
  await go(`/app/property/${post.id}`)
  const cp = await page.evaluate(() => ({ tag: document.querySelector('.pp-price [data-price-updated]')?.textContent.trim() ?? null, price: document.querySelector('.pp-price strong')?.textContent.trim() ?? null, street: document.querySelector('.pp-area [data-street]')?.textContent.trim() ?? null, act: document.querySelector('.pp-edit')?.dataset.act, exact: document.querySelector('[data-exact] b')?.textContent.trim() ?? null }))
  check(`${t}: its page after a reload: the street, the new price, "עודכן מחיר", and "עריכה" of the CRM card`, cp.street === 'רחוב הרצל' && digits(cp.price) === '8650000' && cp.tag === 'עודכן מחיר' && cp.act === 'edit-property', cp)
  check(`${t}: the full address stays for me only, on my own page`, cp.exact === 'הרצל 12, דירה 3, הצפון הישן, תל אביב', cp.exact)
  await go('/app/crm?v=properties')
  check(`${t}: the CRM board shows the new price on the card`, digits(await text('[data-card="c1"]')).includes('865') , await text('[data-card="c1"]'))

  // ============================================================ C. another post of mine (a share of a closed deal)
  await go('/app/community')
  check(`${t}: my other post (k14) has "עריכה" too`, (await page.$eval('#ci-k14 .ci-edit', (b) => b.dataset.act).catch(() => null)) === 'edit-post')
  await click('#ci-k14 .ci-edit')
  check(`${t}: the post's window has its words and no price`, (await has('[data-form="edit-post"] [data-f="post-text"]')) && !(await has('[data-form="edit-post"] [data-f="post-price"]')))
  await typeInto('[data-f="post-text"]', ' ')
  await page.$eval('[data-f="post-text"]', (el) => el.select())
  await page.keyboard.press('Backspace')
  await click('[data-act="save-post"]', 500)
  check(`${t}: an empty post is not saved, and it says why, next to the box`, (await has('[data-form="edit-post"]')) && (await text('.post-edit-miss')) === 'כותבים כמה מילים לפני השמירה')
  await typeInto('[data-f="post-text"]', 'נסגרה עסקה בתל אביב, תודה לכל מי שעזר')
  await click('[data-act="save-post"]', 800)
  check(`${t}: saved at once: the new words are in the feed`, (await toast()) === 'נשמר' && (await text('#ci-k14 .fb-text')) === 'נסגרה עסקה בתל אביב, תודה לכל מי שעזר' && !(await has('#ci-k14 [data-price-updated]')), [await toast(), await text('#ci-k14 .fb-text')])
  await go('/app/community')
  check(`${t}: and after a reload`, (await text('#ci-k14 .fb-text')) === 'נסגרה עסקה בתל אביב, תודה לכל מי שעזר')

  // ============================================================ D. another broker's property: no "עריכה"
  const theirs = await page.evaluate(() => [...document.querySelectorAll('.ci-list article')].find((a) => !a.querySelector('.ci-mine') && a.querySelector('[data-open-property]'))?.querySelector('[data-open-property]').dataset.openProperty)
  await go(`/app/property/${theirs}`)
  check(`${t}: on another broker's property page there is no "עריכה", only the chat`, (await has('.pp')) && !(await has('.pp-edit')) && !(await has('.edit-mine')) && (await has('[data-act="open-chat"]')), theirs)

  check(`${t}: nothing was sent to a server`, sent.length === 0, sent)
  check(`${t}: no errors on the page`, errors.length === 0, errors)
  await ctx.close()
}

// ============================================================ E. the code
const css = readFileSync('src/styles/post-edit.css', 'utf8')
const tsx = readFileSync('src/community/EditMine.tsx', 'utf8')
check('code: no new colours in the new style (only the page\'s tokens)', !/#[0-9a-f]{3,8}\b/i.test(css) && !/rgba?\(\s*\d/.test(css))
check('code: no long dashes, and "מתווך", never "סוכן"', !/[–—]/.test(css + tsx) && !/סוכן/.test(tsx))
check('code: the 24 hours between lifts did not change', /BUMP_GAP = 24 \* 60 \* 60 \* 1000/.test(readFileSync('src/data/demo.ts', 'utf8')))
const touched = execSync('git status --porcelain', { encoding: 'utf8' })
check('code: nothing in server/, yad2.ts or its check was changed', !/server\/|yad2\.ts|yad2-import/.test(touched), touched)

console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
await closeSafely(browser)
process.exit(failed ? 1 : 0)
