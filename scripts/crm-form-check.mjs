// The CRM property card (16.11.2026): exact address (street, number, neighbourhood), parking as a number (0, 1, 2, 3+),
// "מיועד להתחדשות עירונית" with a tag and a filter, big buttons instead of lists, and a draft that saves itself.
// Since 22.11.2026 the street is shown to every broker in the community; the building's number only when the broker
// turns "להציג מספר בניין" on, and the flat's number never (scripts/post-form-check.mjs). The full address is seen
// only by the broker who put the property in.
// Usage: node scripts/crm-form-check.mjs [outDir]     (BASE_GREEN overrides the address)
import puppeteer from 'puppeteer-core'
import { closeSafely, guard, settle } from './chrome-path.mjs'
import { mkdirSync } from 'node:fs'
import { publishSaved } from './publish-saved.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/crm-form'
mkdirSync(out, { recursive: true })
const wait = (ms) => settle(() => browser, ms) // prompt 53: the short wait, and then until the page has settled
const browser = await puppeteer.launch({ executablePath: (await import('./chrome-path.mjs')).CHROME_PATH, headless: 'new', protocolTimeout: 300000, args: ['--hide-scrollbars'] })
guard(() => browser) // prompt 53: a crash in the middle closes the browser and leaves with code 2
let fails = 0
const check = (name, ok, info) => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || info === undefined ? '' : '  [' + JSON.stringify(info) + ']'}`)
}
/** picks a street or a neighbourhood from the city's list (since 22.11.2026 they are not typed freely): the exact
    name when the list has it, added by hand otherwise, so the names in this check stay the same */
const pickPlace = async (page, kind, name, scope = '') => {
  const nap = (ms) => new Promise((r) => setTimeout(r, ms))
  await page.evaluate((s, k) => document.querySelector(`${s} [data-places] [data-kind="${k}"]`)?.click(), scope, kind)
  await nap(200)
  const box = `${scope} [data-places] [data-f="${kind}-search"]`
  await page.waitForSelector(box, { visible: true, timeout: 8000 })
  await page.$eval(box, (el) => {
    el.scrollIntoView({ block: 'center' })
    el.focus()
    el.select()
  })
  await page.keyboard.press('Backspace')
  await page.type(box, name)
  await page
    .waitForFunction((s) => !!document.querySelector(`${s} [data-places] [data-list] [data-pick]`) || document.querySelector(`${s} [data-places] .pl-none`)?.textContent === 'לא נמצא ברשימה.', { timeout: 8000 }, scope)
    .catch(() => {})
  await nap(200)
  const hit = await page.evaluate(
    (s, n) => {
      const b = [...document.querySelectorAll(`${s} [data-places] [data-pick]`)].find((x) => x.dataset.pick === n)
      if (b) b.click()
      else document.querySelector(`${s} [data-places] [data-act="manual"]`)?.click()
      return !!b
    },
    scope,
    name,
  )
  await nap(250)
  return hit
}
const STREET = 'סמטת הכרמים'

for (const [tag, vp] of [
  ['desktop', { width: 1366, height: 900 }],
  ['phone', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
]) {
  const page = await browser.newPage()
  await page.setViewport(vp)
  await page.evaluateOnNewDocument(() => {
    try {
      localStorage.setItem('nadlanup-demo-v1', '1')
      // while the live site is under construction: the preview key's hash (public in src/config/construction.ts)
      localStorage.setItem('nadlanup-preview-v1', '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b')
    } catch {}
  })
  await page.goto(green + '/', { waitUntil: 'load' })
  await page.evaluate(() => {
    localStorage.clear()
    localStorage.setItem('nadlanup-preview-v1', '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b')
    // the day look for the pictures (the night look is checked by the other checks)
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: 'day', until: Date.now() + 9e9 }))
  })
  await page.goto(green + '/app/crm?v=properties', { waitUntil: 'networkidle0' })
  await wait(600)
  const click = async (sel) => {
    await page.waitForSelector(sel, { visible: true, timeout: 8000 })
    await page.$eval(sel, (el) => el.scrollIntoView({ block: 'center' }))
    await page.click(sel)
  }
  const open = async () => {
    await click('[data-act="new-card"]')
    await page.waitForSelector('.ga-fields', { visible: true })
    await wait(450)
  }
  // ---- the properties board: one list, no stages (17.11.2026), and the owner's button by its new name
  const flatBoard = await page.evaluate(() => ({
    flat: !!document.querySelector('[data-flat]'),
    cols: document.querySelectorAll('.kan-col').length,
    tabs: !!document.querySelector('.stage-tabs'),
    next: document.querySelectorAll('.kan-next').length,
    // the stage names as labels (a card's own note may say "סיור", that is not a stage)
    words: ['בטיפול', 'משא ומתן'].filter((w) => (document.querySelector('main')?.innerText ?? '').includes(w)),
    cards: document.querySelectorAll('.kan-card').length,
    owner: [...document.querySelectorAll('[data-act="owner-link"]')].map((b) => b.textContent.trim()),
  }))
  check(`${tag}: the properties are one list, with no stages (no "בטיפול", "משא ומתן" or columns)`, flatBoard.flat && flatBoard.cols === 0 && !flatBoard.tabs && flatBoard.next === 0 && flatBoard.words.length === 0 && flatBoard.cards >= 6, flatBoard)
  await page.screenshot({ path: `${out}/${tag}-board.png` })
  await open()

  // ---- big buttons, no lists
  const look = await page.evaluate(() => {
    const m = document.querySelector('.modal-body.ga')
    const picks = [...m.querySelectorAll('.ga-pick, .ga-seg-btn, .ga-renew')]
    return {
      selects: m.querySelectorAll('select').length,
      picks: picks.length,
      small: picks.filter((p) => p.getBoundingClientRect().height < 44).map((p) => p.textContent).slice(0, 4),
      draft: m.querySelector('[data-draft]')?.textContent,
      address: !!m.querySelector('[data-places="property"]') && !!m.querySelector('[data-f="house"]'),
      parking: [...m.querySelectorAll('[data-parking]')].map((b) => b.textContent),
      renewal: !!m.querySelector('[data-f="renewal"]'),
      inputs: Math.min(...[...m.querySelectorAll('input:not([type=file])')].map((i) => parseFloat(getComputedStyle(i).fontSize))),
      wide: m.scrollWidth - m.clientWidth,
    }
  })
  check(`${tag}: no lists in the card, only big buttons (44px and up)`, look.selects === 0 && look.picks >= 20 && look.small.length === 0, look)
  check(`${tag}: exact address fields (neighbourhood, street, number)`, look.address, look)
  check(`${tag}: parking as 0 / 1 / 2 / 3+`, JSON.stringify(look.parking) === JSON.stringify(['אין', '1', '2', '3+']), look.parking)
  check(`${tag}: an urban renewal box, and a line saying the draft saves itself`, look.renewal && /אוטומטית/.test(look.draft ?? ''), look.draft)
  check(`${tag}: inputs 16px (no zoom on a phone), nothing spills sideways`, look.inputs >= 16 && look.wide <= 1, look)

  // ---- fill it in
  await click('[data-city="חיפה"]')
  await pickPlace(page, 'hood', 'נווה שאנן')
  await pickPlace(page, 'street', STREET)
  await page.type('[data-f="house"]', '12')
  await click('[data-rooms="4"]')
  // the price is one box that is typed into (22.11.2026, in place of the slider)
  await page.type('[data-f="price"]', '1690000')
  await wait(200)
  await click('[data-parking="2"]')
  await click('[data-f="renewal"]')
  await wait(900)
  const saved = await page.evaluate(() => ({ line: document.querySelector('[data-draft]')?.textContent, state: document.querySelector('[data-draft]')?.dataset.draft, stored: JSON.parse(localStorage.getItem('nadlanup-crm-draft-v1') ?? 'null')?.card }))
  check(`${tag}: the draft saves itself while typing`, saved.state === 'saved' && /נשמרה/.test(saved.line) && saved.stored?.street === STREET && saved.stored?.parking === 2 && saved.stored?.renewal === true, saved)
  await page.evaluate(() => document.querySelector('[data-draft]').scrollIntoView({ block: 'start' }))
  await wait(200)
  await page.screenshot({ path: `${out}/${tag}-form.png`, fullPage: false })
  // the whole form, top to bottom
  await page.evaluate(() => document.querySelector('[data-f="parking"]').scrollIntoView({ block: 'center' }))
  await wait(200)
  await page.screenshot({ path: `${out}/${tag}-form-2.png` })

  // ---- close and open again: it comes back
  await page.keyboard.press('Escape')
  await wait(500)
  await open()
  const back = await page.evaluate(() => ({
    line: document.querySelector('[data-draft]')?.textContent,
    street: document.querySelector('[data-places]')?.dataset.streetValue,
    house: document.querySelector('[data-f="house"]')?.value,
    city: document.querySelector('[data-city][aria-pressed="true"]')?.textContent,
    parking: document.querySelector('[data-parking][aria-checked="true"]')?.textContent,
    renewal: document.querySelector('[data-f="renewal"]')?.getAttribute('aria-checked'),
  }))
  check(`${tag}: closing and opening again brings the draft back`, /המשכנו מהטיוטה/.test(back.line) && back.street === STREET && back.house === '12' && back.city === 'חיפה' && back.parking === '2' && back.renewal === 'true', back)

  // a property needs its kind since 22.11.2026: "מגורים", then "דירה"
  await page.evaluate(() => document.querySelector('.ga [data-cat="home"]')?.click())
  await wait(500)
  await page.evaluate(() => document.querySelector('.ga .pf-kind[data-kind="דירה"]')?.click())
  await wait(200)
  // "עמלת שת"פ" is a must since 22.11.2026: its "+" picks 0.5% (post-form-check walks the slider itself)
  // prompt 34: a property says sale or rent
  await page.evaluate(() => document.querySelector('.ga [data-f="deal"] [data-deal="sale"]')?.click())
  await page.evaluate(() => document.querySelector('[data-slider="coop"] [data-step="more"]')?.click())
  await wait(200)
  // ---- save
  await click('.ga-go')
  await wait(900)
  // prompt 36: it goes up only after "פרסום בקהילה" and the confirm, as a broker does it now
  await publishSaved(page, green)
  // the new property goes up to the community, and the match screen comes up (scripts/match-check.mjs): closed here
  await page.waitForSelector('[data-match-screen]', { visible: true, timeout: 3000 }).catch(() => {})
  await page.$eval('[data-act="close-match"]', (b) => b.click()).catch(() => {})
  await wait(500)
  const after = await page.evaluate(() => ({ draft: localStorage.getItem('nadlanup-crm-draft-v1') }))
  check(`${tag}: saving the card clears the draft`, after.draft === null, after)
  const owner = await page.evaluate(() => ({ btn: [...document.querySelectorAll('[data-act="owner-link"]')].map((b) => b.textContent.trim()), any: document.body.innerText.includes('קישור לבעל הנכס') }))
  check(`${tag}: a published property's button is called "הוכחת פרסום לבעל הנכס" (the old name is gone)`, owner.btn.length > 0 && owner.btn.every((t) => t === 'הוכחת פרסום לבעל הנכס') && !owner.any, owner)
  const card = await page.evaluate((street) => {
    const c = [...document.querySelectorAll('.kan-card')].find((k) => k.textContent.includes(street))
    return c ? { address: c.querySelector('[data-exact]')?.textContent, renewal: !!c.querySelector('[data-renewal]'), area: c.querySelector('.kan-meta')?.textContent } : null
  }, STREET)
  check(`${tag}: the CRM card (the broker's own) shows the exact address with a lock, and the renewal tag`, card && /סמטת הכרמים 12, נווה שאנן/.test(card.address) && card.renewal, card)
  await page.evaluate((street) => [...document.querySelectorAll('.kan-card')].find((k) => k.textContent.includes(street))?.scrollIntoView({ block: 'center' }), STREET)
  await wait(300)
  await page.screenshot({ path: `${out}/${tag}-crm-card.png` })

  // ---- the board filter
  await click('[data-filter="renewal"]')
  await wait(500)
  const board = await page.evaluate(() => [...document.querySelectorAll('.kan-card')].map((k) => !!k.querySelector('[data-renewal]')))
  check(`${tag}: the board filters to urban renewal only`, board.length >= 1 && board.every(Boolean), board)
  await click('[data-filter="renewal"]')

  // ---- what the community got: city and neighbourhood, never the street
  await wait(600)
  const store = await page.evaluate(() => JSON.parse(localStorage.getItem('brokers-demo-state-v5') ?? '{}'))
  const posted = (store.items ?? []).filter((it) => it.property && JSON.stringify(it).includes('נווה שאנן') && it.authorId === 'b1')
  // since 22.11.2026 the street is shown to every broker; the building's number only when the broker asks for it
  // (scripts/post-form-check.mjs walks the switch). Here the switch is off: the street is there, the number is not
  const leak = (store.items ?? []).filter((it) => JSON.stringify(it).includes(`${STREET} 12`) || it.property?.houseNo)
  check(`${tag}: the property went up to the community with city and neighbourhood, parking and the renewal mark`, posted.length === 1 && posted[0].property.area === 'חיפה - נווה שאנן' && posted[0].property.parking === 2 && posted[0].property.renewal === true, posted.map((p) => p.property))
  check(`${tag}: the community got the street, and not the building's number`, leak.length === 0 && posted[0]?.property.street === STREET, { leak: leak.map((l) => l.id), street: posted[0]?.property.street })

  await page.goto(green + '/app/community?topic=coop', { waitUntil: 'networkidle0' })
  await wait(900)
  const feed = await page.evaluate((street) => ({
    text: document.querySelector('main')?.innerText.includes(`${street} 12`),
    mine: [...document.querySelectorAll('.fb-prop')].find((c) => c.textContent.includes('נווה שאנן') && c.querySelector('[data-renewal]'))?.querySelector('.fb-embed-kicker')?.textContent,
  }), STREET)
  check(`${tag}: in the feed: "חיפה - נווה שאנן", the street without its number, and the tag`, !feed.text && /חיפה - נווה שאנן, סמטת הכרמים/.test(feed.mine ?? '') && /התחדשות עירונית/.test(feed.mine ?? ''), feed)

  // ---- the feed filter (a tap on the button itself: on a phone the bottom bar was taken for it once the filter grew a
  // "שכונה" row, 22.11.2026; by hand the button is reached as before)
  await page.$eval('[data-filter="renewal"]', (el) => {
    el.scrollIntoView({ block: 'center' })
    el.click()
  })
  await wait(1300)
  const f = await page.evaluate(() => ({
    count: Number(document.querySelector('[data-count]')?.textContent),
    cards: [...document.querySelectorAll('.fb-prop')].map((c) => !!c.querySelector('[data-renewal]')),
  }))
  check(`${tag}: the feed filters to urban renewal only (2 from the demo and the new one)`, f.count === 3 && f.cards.length === 3 && f.cards.every(Boolean), f)
  await page.evaluate(() => document.querySelector('[data-filters]')?.scrollIntoView({ block: 'start' }))
  await wait(300)
  await page.screenshot({ path: `${out}/${tag}-feed-filter.png` })

  // ---- the page of the new property (mine): the exact address for me only
  const id = posted[0]?.id
  await page.goto(green + `/app/property/${id}`, { waitUntil: 'networkidle0' })
  await wait(700)
  const mine = await page.evaluate(() => ({
    exact: document.querySelector('[data-exact]')?.textContent,
    renewal: !!document.querySelector('.pp [data-renewal]'),
    parking: document.querySelector('[data-fact="חניה"] dd')?.textContent,
    area: document.querySelector('.pp-area')?.textContent,
    noPhoto: (() => {
      const n = document.querySelector('[data-nophoto]')
      if (!n) return null
      const r = n.getBoundingClientRect()
      return { text: n.textContent, icon: !!n.querySelector('svg'), h: Math.round(r.height), img: !!document.querySelector('.pp-main img') }
    })(),
  }))
  check(`${tag}: a property with no photos gets a picture of its own: a house and the city, not an empty frame`, mine.noPhoto && mine.noPhoto.icon && /חיפה/.test(mine.noPhoto.text) && mine.noPhoto.h > 150 && !mine.noPhoto.img, mine.noPhoto)
  check(`${tag}: my own property page shows me the exact address (marked "רק אתם רואים"), the tag and "2 חניות"`, /סמטת הכרמים 12, נווה שאנן, חיפה/.test(mine.exact ?? '') && /רק אתם/.test(mine.exact ?? '') && mine.renewal && mine.parking === '2 חניות', mine)
  await page.screenshot({ path: `${out}/${tag}-my-property.png` })

  // ---- another broker's property marked for renewal: the tag, and no address
  await page.goto(green + '/app/property/p12', { waitUntil: 'networkidle0' })
  await wait(700)
  const other = await page.evaluate(() => ({ nophoto: !!document.querySelector('[data-nophoto]'), exact: !!document.querySelector('[data-exact]'), renewal: !!document.querySelector('.pp [data-renewal]'), area: document.querySelector('.pp-area')?.textContent }))
  check(`${tag}: another broker's property page: the tag, the city and neighbourhood, no exact address (and its own photos)`, !other.nophoto && !other.exact && other.renewal && /ראשון לציון - רמז/.test(other.area ?? ''), other)
  await page.screenshot({ path: `${out}/${tag}-other-property.png` })

  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  check(`${tag}: no sideways scroll`, wide <= 1, { wide })
  await page.close()
}

console.log(fails ? '\nSOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await closeSafely(browser)
process.exit(0)
