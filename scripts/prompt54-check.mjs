// פרומפט 54 - CRM: מחיקה, עריכת נכסים וכרטיסים באותו גודל.
// מה נבדק כאן, בטלפון (390) ביום ובלילה ובמחשב (1440) ביום ובלילה:
//  1. מחיקה של נכס, לקוח והפניה: חלון אישור, "ביטול" לא מוחק, "מחיקה" מוחקת, והמחיקה נשמרת אחרי רענון.
//  2. החזרה: הכפתור "ביטול" בהודעה "נמחק" מחזיר את הרשומה לאותו מקום בדיוק.
//     נכס שפורסם בקהילה: החלון אומר "הנכס יירד גם מהקהילה", הפוסט יורד יחד עם הנכס, ו"ביטול" מחזיר את שניהם.
//  3. עריכה של נכס קיים: הטופס נפתח מלא, שומרים, הכרטיס והפוסט בקהילה מתעדכנים, ומה שלא שונה נשאר כמו שהיה.
//     תמונות: הוספה, החלפה והסרה. יציאה עם שינויים שואלת "לצאת בלי לשמור?".
//  4. כל כרטיסי הנכסים באותו גודל, עם תמונה ובלי, וגם כשיש תמונה עומדת או כמה תמונות.
//  5. נכס בלי תמונה: רקע עם הלוגו של NadlanUP וכפתור "הוספת תמונה" ששומר תמונה לנכס.
// הבדיקה רצה על המחשב בלבד, עם נתוני הדמו, ולא שולחת שום דבר לשרת.
// הרצה: node scripts/prompt54-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-54'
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
const CLIENTS = 'nadlanup-clients-v1'
const REFS = 'nadlanup-referrals-v2'

// ---- two pictures of our own: a wide one and a tall one (made here, so nothing real is used)
const pics = mkdtempSync(join(tmpdir(), 'p54-'))
const painter = await browser.newPage()
for (const [name, w, h, c] of [['wide', 1200, 900, '#2f6e3b'], ['tall', 700, 1400, '#7a4f9a'], ['other', 1200, 900, '#0f6f8f']]) {
  const url = await painter.evaluate((w, h, c) => {
    const cv = document.createElement('canvas')
    cv.width = w
    cv.height = h
    const x = cv.getContext('2d')
    x.fillStyle = c
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#fff'
    x.fillRect(w / 4, h / 3, w / 2, h / 3)
    return cv.toDataURL('image/png')
  }, w, h, c)
  writeFileSync(join(pics, `${name}.png`), Buffer.from(url.split(',')[1], 'base64'))
}
await painter.close()
const pic = (n) => join(pics, `${n}.png`)

/** the contrast of an element's words against the grounds under it; a gradient counts as its worst stop */
const contrastOf = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return 0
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
    const over = ([r, g, b, a = 1], bg) => [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]
    const chain = []
    for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n))
    let bgs = [[255, 255, 255]]
    for (const st of chain) {
      const stops = (st.backgroundImage.match(/rgba?\([^)]+\)/g) ?? []).map(rgb)
      if (stops.length) {
        bgs = stops.map((c) => over(c, bgs[0]))
        continue
      }
      const c = rgb(st.backgroundColor)
      if (st.backgroundColor === 'transparent' || c[3] === 0) continue
      bgs = bgs.map((bg) => over(c, bg))
    }
    const fg = rgb(getComputedStyle(el).color)
    return Math.min(
      ...bgs.map((bg) => {
        const [x, y] = [lum(over(fg, bg)), lum(bg)].sort((p, q) => q - p)
        return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100
      }),
    )
  }, sel)

const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const DESK = { width: 1440, height: 900 }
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
  const tap = async (sel, ms = 450) => {
    await page.waitForSelector(sel, { timeout: 12000 })
    await page.$eval(sel, (b) => b.click())
    await wait(ms)
  }
  const type_ = async (sel, v) => {
    await page.$eval(sel, (el) => {
      el.scrollIntoView({ block: 'center' })
      el.focus()
      el.select()
    })
    await page.keyboard.press('Backspace')
    if (v) await page.keyboard.type(v)
    await wait(150)
  }
  const text = (sel) => page.evaluate((s) => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() ?? null, sel)
  const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
  const kept = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k)
  const crm = async () => (await kept(STATE)).crm
  const card = async (id) => (await crm()).find((c) => c.id === id)
  const ids = () => page.evaluate(() => [...document.querySelectorAll('.kan-flat [data-card]')].map((c) => c.dataset.card))
  const shot = (n) => page.screenshot({ path: `${out}/${t.replace(' ', '-')}-${n}.png` })
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  const locked = () => page.evaluate(() => document.body.style.overflow)
  /** every card of the board: its size, the size of its picture, and how far the picture is from being stretched */
  const sizes = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.kan-flat .kan-card')].map((c) => {
        const r = c.getBoundingClientRect()
        const f = c.querySelector('.cr-frame').getBoundingClientRect()
        const im = c.querySelector('.cr-frame > img')
        const act = c.querySelector('.cr-tools').getBoundingClientRect()
        return { id: c.dataset.card, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, fw: Math.round(f.width * 10) / 10, fh: Math.round(f.height * 10) / 10, kind: c.querySelector('.cr-frame').dataset.frame, fit: getComputedStyle(im).objectFit, spill: c.scrollHeight - c.clientHeight, foot: Math.round(r.bottom - act.bottom) }
      }),
    )
  const even = (s) => s.length > 0 && ['w', 'h', 'fw', 'fh', 'foot'].every((k) => Math.max(...s.map((x) => x[k])) - Math.min(...s.map((x) => x[k])) <= 1)
  const pickFile = async (sel, ...files) => {
    const input = await page.waitForSelector(sel, { timeout: 8000 })
    await input.uploadFile(...files)
    await wait(900)
  }

  // ================================================================= the cards: one size
  await go('/app/crm?v=properties')
  let s = await sizes()
  check(`${t}: every property's card is exactly the same size (${s.length} cards)`, s.length >= 8 && even(s), s)
  check(`${t}: with a photo and without one, in the same picture frame of 4 by 3`, s.some((x) => x.kind === 'logo') && s.some((x) => x.kind === 'photo') && s.every((x) => Math.abs(x.fw / x.fh - 4 / 3) < 0.03), s)
  check(`${t}: no photo is stretched, and nothing in a card is cut`, s.every((x) => x.fit === 'cover' || x.fit === 'contain') && s.every((x) => x.spill <= 1), s)
  check(`${t}: the page does not scroll sideways`, (await sideways()) <= 0, await sideways())

  // ================================================================= a property with no photo: the logo and the button
  const empty = '[data-card="cm2"]'
  await page.$eval(empty, (e) => e.scrollIntoView({ block: 'center' }))
  await wait(500)
  const logo = await page.evaluate((sel) => {
    const f = document.querySelector(`${sel} .cr-frame`)
    const l = f.querySelector('.cr-frame-logo')
    const b = f.querySelector('.cr-add')
    const [F, L, B] = [f, l, b].map((e) => e.getBoundingClientRect())
    return { src: l.getAttribute('src'), loaded: l.naturalWidth > 0, part: L.width / F.width, mid: Math.abs(L.left + L.width / 2 - (F.left + F.width / 2)), word: b.innerText.trim(), icon: !!b.querySelector('svg'), h: B.height, apart: B.top - L.bottom, inside: B.bottom <= F.bottom && B.left >= F.left && B.right <= F.right }
  }, empty)
  check(`${t}: the logo of NadlanUP is in the middle, at a middle size`, /brand\/nadlanup-light\.png$/.test(logo.src) && logo.loaded && logo.part > 0.35 && logo.part < 0.65 && logo.mid < 2, logo)
  check(`${t}: "הוספת תמונה" with a camera is on it, easy to press and not on the logo`, logo.word === 'הוספת תמונה' && logo.icon && logo.h >= 44 && logo.apart >= 4 && logo.inside, logo)
  await shot('1-list')
  if (vp === PHONE && mode === 'day') await page.screenshot({ path: `${out}/phone-day-1-list-full.png`, fullPage: true })

  // ================================================================= deleting a property
  const was = await ids()
  const name = await text(`${empty} h3`)
  const bin = await page.$eval(`${empty} [data-act="delete-property"]`, (b) => {
    const r = b.getBoundingClientRect()
    const st = getComputedStyle(b)
    return { w: r.width, h: r.height, bg: st.backgroundColor, label: b.getAttribute('aria-label'), icon: !!b.querySelector('svg') }
  })
  check(`${t}: the bin is quiet (no ground of its own), big enough for a finger, and says what it deletes`, /rgba\(0, 0, 0, 0\)/.test(bin.bg) && bin.w >= 44 && bin.h >= 44 && bin.icon && bin.label.includes(name), bin)
  await tap(`${empty} [data-act="delete-property"]`)
  const dlg = await page.evaluate(() => {
    const m = document.querySelector('[data-confirm="delete"]').closest('.modal')
    const [no, yes] = ['confirm-no', 'confirm-yes'].map((a) => m.querySelector(`[data-act="${a}"]`))
    return { title: m.querySelector('h2').innerText, sub: m.querySelector('.modal-head p').innerText, no: no.innerText, yes: yes.innerText, noBg: getComputedStyle(no).backgroundColor, yesBg: getComputedStyle(yes).backgroundColor, h: Math.min(no.getBoundingClientRect().height, yes.getBoundingClientRect().height) }
  })
  check(`${t}: the window asks "למחוק את ${name}?" and says there are 7 seconds to undo`, dlg.title === `למחוק את ${name}?` && dlg.sub === 'אפשר לבטל תוך 7 שניות', dlg)
  check(`${t}: "מחיקה" and "ביטול", and "ביטול" is the filled, stronger one`, dlg.yes === 'מחיקה' && dlg.no === 'ביטול' && /^rgb\(8, 106, 67\)$/.test(dlg.noBg) && /rgba\(0, 0, 0, 0\)/.test(dlg.yesBg) && dlg.h >= 44, dlg)
  const con = [await contrastOf(page, '[data-act="confirm-no"]'), await contrastOf(page, '[data-act="confirm-yes"]')]
  check(`${t}: the words of both buttons read well`, con.every((c) => c >= 4.5), con)
  await shot('2-delete')
  await tap('[data-act="confirm-no"]', 600)
  check(`${t}: "ביטול" deletes nothing and closes the window`, !(await has('[data-confirm]')) && (await ids()).join() === was.join() && (await locked()) === '')
  await tap(`${empty} [data-act="delete-property"]`)
  await page.keyboard.press('Escape')
  await wait(500)
  check(`${t}: Escape deletes nothing either`, !(await has('[data-confirm]')) && (await ids()).join() === was.join())

  await tap(`${empty} [data-act="delete-property"]`)
  await tap('[data-act="confirm-yes"]', 500)
  check(`${t}: "מחיקה" takes the card off the board, and "נמחק" rises with "ביטול" in it`, !(await ids()).includes('cm2') && /^נמחק ביטול$/.test((await text('.toast')) ?? ''), await text('.toast'))
  check(`${t}: "ביטול" of the message reads well`, (await contrastOf(page, '.toast-act')) >= 4.5, await contrastOf(page, '.toast-act'))
  await shot('3-deleted')
  await tap('[data-act="toast-action"]', 700)
  check(`${t}: "ביטול" in the message brings the card back to the very same place`, (await ids()).join() === was.join(), [was, await ids()])
  await tap(`${empty} [data-act="delete-property"]`)
  await tap('[data-act="confirm-yes"]', 500)
  await tap('[data-card="c2"] [data-act="delete-property"]')
  await tap('[data-act="confirm-yes"]', 500)
  await go('/app/crm?v=properties')
  let now = await ids()
  check(`${t}: after a reload the two deleted cards are still gone, also the demo's own example`, !now.includes('cm2') && !now.includes('c2') && now.length === was.length - 2, now)
  check(`${t}: and the cards are still all of one size`, even(await sizes()), await sizes())

  // ================================================================= editing a property that is already there
  const before = await card('c1')
  await tap('[data-card="c1"] .kan-publish', 700)
  await page.evaluate(() => document.querySelector('[data-slider="coop"] [data-step="more"]')?.click())
  await wait(200)
  await page.evaluate(() => [...document.querySelectorAll('.modal-foot .btn')].find((b) => b.textContent.includes('אישור ופרסום')).click())
  await wait(1700)
  const post = async () => (await kept(STATE)).items.find((i) => i.sourceId === 'c1')
  const posted = await post()
  check(`${t}: (the property is published first, so that its post can be followed)`, !!posted)
  await go('/app/crm?v=properties')
  check(`${t}: "עריכה" with a pencil is on every card`, await page.evaluate(() => [...document.querySelectorAll('.kan-flat .kan-card')].every((c) => c.querySelector('[data-act="edit-property"]')?.innerText.trim() === 'עריכה' && c.querySelector('[data-act="edit-property"] svg') && c.querySelector('[data-act="edit-property"]').getBoundingClientRect().height >= 44)))
  await tap('[data-card="c1"] [data-act="edit-property"]', 700)
  const form = await page.evaluate(() => {
    const f = document.querySelector('[data-form="edit-property"]')
    const on = (s) => f.querySelector(s)?.textContent.trim()
    return { head: f.closest('.modal').querySelector('h2').innerText, title: f.querySelector('[data-f="title"]').value, city: on('.ga-pick[data-city][aria-pressed="true"]'), kind: on('.pf-kind[aria-pressed="true"]'), deal: on('[data-deal][aria-pressed="true"]'), rooms: on('[data-rooms][aria-pressed="true"]'), sqm: f.querySelector('[data-f="sqm"]').value, notes: f.querySelector('[data-f="ad-notes"]').value, photos: f.querySelectorAll('.ga-photo').length, text: f.innerText, price: /9[,.]4/.test(f.innerText) || [...f.querySelectorAll('input')].some((i) => i.value.replace(/\D/g, '') === '9450000'), save: f.querySelector('[data-act="save-edit"]').innerText.trim(), cancel: f.querySelector('[data-act="cancel-edit"]').innerText.trim() }
  })
  check(`${t}: the same form opens, already filled: title, city, kind, deal, rooms, size, price, notes and the photo`, form.head === 'עריכת נכס' && form.title === before.title && form.city === before.city && form.kind === 'פנטהאוז' && form.deal === 'מכירה' && form.rooms === '5' && form.sqm === '182' && form.notes === before.note && form.photos === 1 && form.price && form.text.includes('הצפון הישן'), { ...form, text: '' })
  check(`${t}: "שמירה" and "ביטול" at its foot, always in sight`, form.save === 'שמירה' && form.cancel === 'ביטול' && (await page.$eval('.ga-edit-foot', (e) => e.getBoundingClientRect().bottom <= innerHeight + 2 && e.getBoundingClientRect().top > 0)))
  await shot('4-edit')

  await tap('[data-act="cancel-edit"]', 600)
  check(`${t}: "ביטול" with nothing changed closes at once`, !(await has('[data-form="edit-property"]')) && !(await has('[data-confirm]')))

  await tap('[data-card="c1"] [data-act="edit-property"]', 700)
  await type_('[data-f="sqm"]', '190')
  await tap('[data-act="cancel-edit"]', 500)
  check(`${t}: leaving with a change asks "לצאת בלי לשמור?"`, (await text('[data-confirm="leave"]')) !== null && (await page.evaluate(() => document.querySelector('[data-confirm="leave"]').closest('.modal').querySelector('h2').innerText)) === 'לצאת בלי לשמור?')
  await shot('5-leave')
  await tap('[data-act="confirm-no"]', 500)
  check(`${t}: "להמשיך לערוך" goes back to the form, with what was typed`, (await page.$eval('[data-f="sqm"]', (i) => i.value)) === '190')
  await page.keyboard.press('Escape')
  await wait(500)
  check(`${t}: Escape asks too`, await has('[data-confirm="leave"]'))
  await tap('[data-act="confirm-yes"]', 700)
  check(`${t}: "לצאת בלי לשמור" changes nothing, and the page scrolls again`, !(await has('.modal')) && (await card('c1')).sqm === 182 && (await locked()) === '', [await locked()])

  // ---- saving
  await tap('[data-card="c1"] [data-act="edit-property"]', 700)
  await type_('[data-f="title"]', 'פנטהאוז משופץ עם נוף לים')
  await type_('[data-f="sqm"]', '190')
  await tap('[data-condition="משופץ"]', 150)
  await tap('[data-parking="2"]', 150)
  await pickFile('.ga-photo-add input', pic('wide'))
  check(`${t}: a photo is added beside the one that was there`, (await page.evaluate(() => document.querySelectorAll('.ga-photo').length)) === 2)
  const second = await page.$eval('.ga-photo:nth-child(2) img', (i) => i.src)
  await pickFile('.ga-photo:nth-child(2) [data-f="photo-swap"]', pic('other'))
  check(`${t}: a photo is replaced in its own place`, (await page.evaluate(() => document.querySelectorAll('.ga-photo').length)) === 2 && (await page.$eval('.ga-photo:nth-child(2) img', (i) => i.src)) !== second)
  await tap('[data-act="save-edit"]', 600)
  check(`${t}: "נשמר" is said, and the card changes at once`, (await text('.toast')) === 'נשמר' && (await text('[data-card="c1"] h3')) === 'פנטהאוז משופץ עם נוף לים' && (await text('[data-card="c1"] [data-sqm]')).includes('190') && (await text('[data-card="c1"] .kan-cond')) === 'משופץ', [await text('.toast'), await text('[data-card="c1"]')])
  const after = await card('c1')
  const keep = ['id', 'city', 'area', 'price', 'rooms', 'floor', 'client', 'note', 'status', 'kind']
  check(`${t}: what was not changed stays exactly as it was (the area, the price, the floor, the owner, the note)`, keep.every((k) => after[k] === before[k]), keep.map((k) => [k, before[k], after[k]]))
  check(`${t}: what was changed is kept: size, state, parking and two photos`, after.sqm === 190 && after.condition === 'משופץ' && after.parking === 2 && after.images.length === 2, { ...after, images: after.images?.length, image: '' })
  const p2 = await post()
  check(`${t}: its post in the community says the same, without the owner's name or the note`, p2.property.sqm === 190 && p2.property.parking === 2 && p2.property.price === posted.property.price && p2.property.coopPct === posted.property.coopPct && p2.body === posted.body && !JSON.stringify({ ...p2, image: '' }).includes(before.client) && !JSON.stringify({ ...p2, image: '' }).includes(before.note), { ...p2, image: '' })
  s = await sizes()
  check(`${t}: a published card with more photos, a tag and more lines is the same size as the rest`, even(s), s)
  await page.$eval('[data-card="c1"]', (e) => e.scrollIntoView({ block: 'start' }))
  await wait(400)
  await shot('6-saved')
  await go('/app/crm?v=properties')
  check(`${t}: the edit is still there after a reload`, (await text('[data-card="c1"] h3')) === 'פנטהאוז משופץ עם נוף לים' && (await card('c1')).images.length === 2)

  // ---- removing photos leaves the logo, and the button puts a (tall) photo in its place
  await tap('[data-card="c1"] [data-act="edit-property"]', 700)
  await tap('.ga-photo button', 250)
  await tap('.ga-photo button', 250)
  await tap('[data-act="save-edit"]', 700)
  check(`${t}: a property whose photos were removed shows the logo`, (await page.$eval('[data-card="c1"] .cr-frame', (f) => f.dataset.frame)) === 'logo' && !(await card('c1')).image)
  await pickFile('[data-card="c1"] [data-f="card-photo"]', pic('tall'))
  await page.$eval('[data-card="c1"]', (e) => e.scrollIntoView({ block: 'center' }))
  await wait(700)
  const tall = await page.evaluate(() => {
    const f = document.querySelector('[data-card="c1"] .cr-frame')
    return { kind: f.dataset.frame, whole: f.classList.contains('is-whole'), fit: getComputedStyle(f.querySelector('img')).objectFit }
  })
  check(`${t}: "הוספת תמונה" puts a photo on the card, and a tall one is shown whole, not cut`, tall.kind === 'photo' && tall.whole && tall.fit === 'contain', tall)
  check(`${t}: and the cards are still all of one size`, even(await sizes()), await sizes())
  await shot('7-tall')
  await go('/app/crm?v=properties')
  check(`${t}: the photo is kept with the property after a reload`, /^data:image\/jpeg/.test((await card('c1')).image ?? '') || /^data:image\/jpeg/.test((await card('c1')).images?.[0] ?? ''))

  // ---- from the property's own page
  const pid = (await post()).id
  await go(`/app/property/${pid}`)
  check(`${t}: "עריכה" is on the property's page too`, (await text('.pp-edit')) === 'עריכה')
  await tap('.pp-edit', 700)
  await type_('[data-f="sqm"]', '201')
  await tap('[data-act="save-edit"]', 700)
  check(`${t}: and what was saved there shows on the page at once`, (await text('[data-fact="שטח"]'))?.includes('201'), await text('[data-fact="שטח"]'))
  const other = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).items.find((i) => i.property && i.authorId !== 'b1')?.id, STATE)
  await go(`/app/property/${other}`)
  check(`${t}: on another broker's property there is no "עריכה"`, (await has('.pp')) && !(await has('.pp-edit')))

  // ================================================================= a published property goes down from the community too
  const noteOf = () => text('[data-confirm="delete"] .cf-note')
  const posts = async () => (await kept(STATE)).items.map((i) => i.id)
  const inFeed = () => page.evaluate((id) => !!document.getElementById(`ci-${id}`), pid)
  // someone's comment on the post and my own reaction: they must come back with it
  await page.evaluate((k, id) => {
    const s = JSON.parse(localStorage.getItem(k))
    s.items.find((i) => i.id === id).comments = [{ authorId: 'b2', body: 'יש לי קונה לנכס', time: 'עכשיו' }]
    s.liked[id] = 'like'
    localStorage.setItem(k, JSON.stringify(s))
  }, STATE, pid)
  await go('/app/community?topic=coop')
  check(`${t}: (the published property is in the community)`, await inFeed())
  await go('/app/crm?v=properties')
  const posts0 = await posts()
  const cards0 = await ids()
  const full0 = JSON.stringify(await post())
  const free = cards0.find((id) => id !== 'c1')
  await tap(`[data-card="${free}"] [data-act="delete-property"]`)
  check(`${t}: a property that was not published is asked about without a word on the community`, (await noteOf()) === null, await noteOf())
  await tap('[data-act="confirm-no"]', 600)
  await tap('[data-card="c1"] [data-act="delete-property"]', 600)
  check(`${t}: a published one says "הנכס יירד גם מהקהילה", in words that read well`, (await noteOf()) === 'הנכס יירד גם מהקהילה' && (await contrastOf(page, '.cf-note')) >= 4.5, [await noteOf(), await contrastOf(page, '.cf-note')])
  await shot('9-delete-published')
  await tap('[data-act="confirm-no"]', 600)
  check(`${t}: "ביטול" in the window leaves the property and its post`, (await posts()).join() === posts0.join() && (await ids()).join() === cards0.join())
  await tap('[data-card="c1"] [data-act="delete-property"]')
  await tap('[data-act="confirm-yes"]', 600)
  check(`${t}: "מחיקה" takes down the property and its post, and no other post`, !(await ids()).includes('c1') && (await posts()).join() === posts0.filter((x) => x !== pid).join(), [posts0.length, (await posts()).length])
  await tap('[data-act="toast-action"]', 700)
  check(`${t}: "ביטול" brings both back to their places, the post with its comment and my reaction`, (await ids()).join() === cards0.join() && (await posts()).join() === posts0.join() && JSON.stringify(await post()) === full0 && (await kept(STATE)).liked[pid] === 'like')
  await go('/app/community?topic=coop')
  check(`${t}: and the post is in the community again`, await inFeed())
  await go('/app/crm?v=properties')
  await tap('[data-card="c1"] [data-act="delete-property"]')
  await tap('[data-act="confirm-yes"]', 600)
  await go('/app/community?topic=coop')
  check(`${t}: after a reload the post is still not in the community`, !(await inFeed()) && !(await posts()).includes(pid))
  await go(`/app/property/${pid}`)
  check(`${t}: and an old link to it opens a tidy page, with a way back to the community`, (await has('.pp-missing')) && (await page.evaluate(() => [...document.querySelectorAll('a')].some((a) => a.textContent.includes('לכל הנכסים בקהילה')))))
  await go('/app/crm?v=properties')
  check(`${t}: the property is still gone from the CRM as well`, !(await ids()).includes('c1') && (await ids()).length === cards0.length - 1)

  // ================================================================= deleting a client
  await go('/app/crm')
  const rows = () => page.evaluate(() => [...document.querySelectorAll('.ct-table tbody tr')].map((r) => r.dataset.id))
  const r0 = await rows()
  const who = await text('tr[data-id="k1"] .ct-name b')
  await tap('tr[data-id="k1"] .ct-name button', 600)
  await tap('[data-act="delete-client"]', 500)
  check(`${t}: a client's bin asks by name`, (await page.evaluate(() => document.querySelector('[data-confirm="delete"]')?.closest('.modal').querySelector('h2').innerText)) === `למחוק את ${who}?`)
  await tap('[data-act="confirm-no"]', 500)
  check(`${t}: "ביטול" goes back to the client's card`, (await has('.ct-det')) && (await rows()).length === r0.length)
  await tap('[data-act="delete-client"]', 500)
  await tap('[data-act="confirm-yes"]', 700)
  check(`${t}: the client is gone, the card is closed and the page scrolls`, !(await rows()).includes('k1') && !(await has('.modal')) && (await locked()) === '', [await locked()])
  await tap('[data-act="toast-action"]', 600)
  check(`${t}: "ביטול" brings the client back to the same place`, (await rows()).join() === r0.join() && (await crm()).some((c) => c.id === 'c7'))
  await tap('tr[data-id="k1"] .ct-name button', 600)
  await tap('[data-act="delete-client"]', 500)
  await tap('[data-act="confirm-yes"]', 700)
  await go('/app/crm')
  check(`${t}: after a reload the client is still gone`, !(await rows()).includes('k1') && !(await kept(CLIENTS)).some((c) => c.id === 'k1'))

  // ================================================================= deleting a referral
  await tap('[data-act="refs-tab"]', 600)
  const refs = () => page.evaluate(() => [...document.querySelectorAll('[data-ref]')].map((r) => r.dataset.ref))
  const f0 = await refs()
  await tap(`[data-ref="${f0[0]}"] [data-act="delete-ref"]`, 500)
  await shot('8-referral')
  await tap('[data-act="confirm-yes"]', 700)
  check(`${t}: a referral is deleted after a yes`, f0.length > 0 && !(await refs()).includes(f0[0]), [f0, await refs()])
  await tap('[data-act="toast-action"]', 600)
  check(`${t}: and "ביטול" brings it back`, (await refs()).join() === f0.join(), [f0, await refs()])
  await tap(`[data-ref="${f0[0]}"] [data-act="delete-ref"]`, 500)
  await tap('[data-act="confirm-yes"]', 700)
  await page.reload({ waitUntil: 'networkidle0' })
  await wait(700)
  check(`${t}: after a reload the referral is still gone`, !(await kept(REFS)).some((r) => r.id === f0[0]))

  check(`${t}: nothing was sent to the server, and no errors on the pages`, sent.length === 0 && errors.length === 0, [...sent, ...errors].slice(0, 3))
  await ctx.close()
}
await closeSafely(browser)

// ================================================================= the code
const read = (f) => readFileSync(f, 'utf8')
const BASE = 'f490b6b'
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
// against this prompt's own commit once there is one, and until then against what is in the folder now
const own = git('log --diff-filter=A --format=%h -- scripts/prompt54-check.mjs').split('\n').filter(Boolean).pop() ?? ''
const changed = [...git(`diff --name-only ${BASE} ${own} --`).split('\n'), ...(own ? [] : git('ls-files --others --exclude-standard').split('\n'))].filter(Boolean)
check('code: the server, D1, yad2.ts, its check and the construction page were not touched', !changed.some((f) => /^server\/|yad2|construction/.test(f)), changed)
check('code: no file was deleted', git(`diff --name-only --diff-filter=D ${BASE} ${own} --`) === '')
const mine = ['src/crm/Confirm.tsx', 'src/crm/PropertyCard.tsx', 'src/crm/editProperty.ts', 'src/styles/crm-edit.css', 'scripts/prompt54-check.mjs']
check('code: no long dashes in the new files', !mine.some((f) => [8211, 8212].some((n) => read(f).includes(String.fromCharCode(n)))))

console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
