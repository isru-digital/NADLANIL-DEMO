// פרומפט 60 - "משופצת" יורדת מרשימת התוספות, וכרטיסי הנכסים ב-CRM צפופים ונקיים.
// מה נבדק כאן, בטלפון (390) ובמחשב (1440), ביום ובלילה:
//  1. בטופס נכס חדש ב-CRM, בטופס נכס חדש מהקהילה ובטופס עריכת נכס: "משופצת" לא מופיעה ברשימת התוספות,
//     שאר התוספות שם, והשדה "מצב הנכס" נשאר עם חמש האפשרויות שלו.
//  2. נכס ששמור אצלו "משופצת": העריכה לא מוחקת את זה מהנתונים.
//  3. כל כרטיסי הנכסים ב-CRM באותו גודל, עם אזור תמונה 4 על 3 בראש הכרטיס, ובלי מרווחים מיותרים בתוך הכרטיס ובין הכרטיסים.
//  4. כרטיס בלי תמונה: בראשו אזור תמונה ריק עם הלוגו וכפתור "הוספת תמונה", והתמונה שנבחרת נשמרת לנכס.
// הבדיקה רצה על המחשב בלבד, עם נתוני הדמו, ולא שולחת שום דבר לשרת.
// הרצה: node scripts/prompt60-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
process.env.TZ = 'Asia/Jerusalem'
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-60'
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
const EXTRAS_SEEN = ['מרפסת שמש', 'מעלית', 'ממ"ד', 'מחסן']

// a picture of our own (made here, so nothing real is used)
const pics = mkdtempSync(join(tmpdir(), 'p60-'))
const painter = await browser.newPage()
const url = await painter.evaluate(() => {
  const cv = document.createElement('canvas')
  cv.width = 1200
  cv.height = 900
  const x = cv.getContext('2d')
  x.fillStyle = '#2f6e3b'
  x.fillRect(0, 0, 1200, 900)
  x.fillStyle = '#fff'
  x.fillRect(300, 300, 600, 300)
  return cv.toDataURL('image/png')
})
writeFileSync(join(pics, 'wide.png'), Buffer.from(url.split(',')[1], 'base64'))
await painter.close()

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
  const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
  const kept = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k)
  const card = async (id) => (await kept(STATE)).crm.find((c) => c.id === id)
  const shot = (n) => page.screenshot({ path: `${out}/${t.replace(' ', '-')}-${n}.png` })
  /** the words of the "תוספות" list and of "מצב הנכס" in the open form */
  const lists = () =>
    page.evaluate(() => {
      const g = document.querySelector('.ga-fields [role="group"][aria-label="תוספות"]')
      return {
        extras: g ? [...g.querySelectorAll('button')].map((b) => b.innerText.trim()) : null,
        cond: [...document.querySelectorAll('.ga-fields [data-f="condition"] [data-condition]')].map((b) => b.dataset.condition),
      }
    })
  const listOk = (l) => Array.isArray(l.extras) && !l.extras.includes('משופצת') && EXTRAS_SEEN.every((x) => l.extras.includes(x))
  const condOk = (l) => l.cond.join() === 'חדש מקבלן,חדש עד 5 שנים,משופץ,שמור,דרוש שיפוץ'
  const pickHome = async () => {
    // a new card asks first: home or business. The list of a home is the one that had "משופצת"
    if (await has('.pf-group[data-cat="home"]')) {
      await tap('.pf-group[data-cat="home"]', 400)
      const k = await page.$('.pf-kind')
      if (k) {
        await k.evaluate((b) => b.click())
        await wait(300)
      }
    }
  }

  // ================================================================= 1. a new property in the CRM
  await go('/app/crm?v=properties')
  await tap('[data-act="new-card"]', 800)
  await pickHome()
  let l = await lists()
  check(`${t}: new property in the CRM - "משופצת" is not in the extras, the others are`, listOk(l), l)
  check(`${t}: new property in the CRM - "מצב הנכס" keeps its five tags`, condOk(l), l.cond)
  await page.$eval('.ga-fields [aria-label="תוספות"]', (e) => e.scrollIntoView({ block: 'center' }))
  await wait(400)
  await shot('1-extras')
  await page.keyboard.press('Escape')
  await wait(500)
  if (await has('[data-confirm="leave"] [data-act="confirm-yes"]')) await tap('[data-confirm="leave"] [data-act="confirm-yes"]', 500)

  // ================================================================= 2. a new property from the community
  await go('/app/community')
  await tap('[data-act="share"]', 700)
  await tap('[data-intent="property"]', 900)
  await tap('[data-act="new-property"]', 900)
  await pickHome()
  l = await lists()
  check(`${t}: new property from the community - "משופצת" is not in the extras, the others are`, listOk(l), l)

  // ================================================================= 3. editing a property that already has "משופצת"
  await go('/app/crm?v=properties')
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k))
    const c = s.crm.find((x) => x.id === 'c1')
    c.extras = ['משופצת', 'מחסן']
    localStorage.setItem(k, JSON.stringify(s))
  }, STATE)
  await go('/app/crm?v=properties')
  await tap('[data-card="c1"] [data-act="edit-property"]', 800)
  l = await lists()
  check(`${t}: editing a property - "משופצת" is not in the extras, the others are`, listOk(l), l)
  check(`${t}: editing a property - "מצב הנכס" keeps its five tags`, condOk(l), l.cond)
  // change one extra and save: what was saved before stays
  await page.evaluate(() => [...document.querySelectorAll('.ga-fields [aria-label="תוספות"] button')].find((b) => b.innerText.trim() === 'מעלית')?.click())
  await wait(300)
  await tap('[data-act="save-edit"]', 900)
  const c1 = await card('c1')
  check(`${t}: a property saved with "משופצת" keeps it after editing, with the new extra`, ['משופצת', 'מחסן', 'מעלית'].every((x) => c1?.extras?.includes(x)), c1?.extras)

  // ================================================================= 4. the cards: one size, tight, a picture on top
  await go('/app/crm?v=properties')
  const s = await page.evaluate(() => {
    const g = document.querySelector('.kan-flat')
    const cs = getComputedStyle(g)
    return {
      gap: parseFloat(cs.rowGap),
      cards: [...g.querySelectorAll('.kan-card')].map((c) => {
        const r = c.getBoundingClientRect()
        const f = c.querySelector('.cr-frame').getBoundingClientRect()
        const body = c.querySelector('.kan-body')
        const kids = [...body.children].filter((k) => k.getBoundingClientRect().height > 0)
        // the largest empty space between two parts of the card
        let hole = 0
        for (let i = 1; i < kids.length; i++) hole = Math.max(hole, kids[i].getBoundingClientRect().top - kids[i - 1].getBoundingClientRect().bottom)
        const last = kids[kids.length - 1].getBoundingClientRect()
        return {
          id: c.dataset.card,
          h: Math.round(r.height),
          w: Math.round(r.width),
          fh: Math.round(f.height),
          top: Math.round(f.top - r.top),
          ratio: Math.round((f.width / f.height) * 100) / 100,
          kind: c.querySelector('.cr-frame').dataset.frame,
          hole: Math.round(hole),
          foot: Math.round(r.bottom - last.bottom),
          pad: parseFloat(getComputedStyle(body).paddingTop),
        }
      }),
    }
  })
  const span = (k) => Math.max(...s.cards.map((x) => x[k])) - Math.min(...s.cards.map((x) => x[k]))
  check(`${t}: every property's card is exactly the same size (${s.cards.length} cards)`, s.cards.length >= 8 && span('h') <= 1 && span('w') <= 1 && span('fh') <= 1, s.cards)
  check(`${t}: the picture is at the very top of every card, 4 by 3, with a photo and without one`, s.cards.every((x) => x.top <= 1 && Math.abs(x.ratio - 4 / 3) < 0.03) && s.cards.some((x) => x.kind === 'logo') && s.cards.some((x) => x.kind === 'photo'), s.cards)
  check(`${t}: no extra space inside the cards (at most 12px between parts, 14px at the edges)`, s.cards.every((x) => x.hole <= 12 && x.foot <= 14 && x.pad <= 12), s.cards.map((x) => [x.id, x.hole, x.foot, x.pad]))
  check(`${t}: no extra space between the cards (at most 12px)`, s.gap <= 12, s.gap)
  check(`${t}: the page does not scroll sideways`, (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0)

  // ================================================================= 5. a card with no photo: an empty picture with a button
  const empty = '[data-card="cm2"]'
  const e = await page.evaluate((sel) => {
    const f = document.querySelector(`${sel} .cr-frame`)
    const b = f?.querySelector('.cr-add')
    const i = b?.querySelector('input[type="file"]')
    const B = b?.getBoundingClientRect()
    const F = f?.getBoundingClientRect()
    return { kind: f?.dataset.frame, logo: !!f?.querySelector('.cr-frame-logo')?.naturalWidth, word: b?.innerText.trim(), h: B?.height, inside: B && B.top >= F.top && B.bottom <= F.bottom, accept: i?.accept }
  }, empty)
  check(`${t}: a card with no photo has an empty picture on top, with the logo`, e.kind === 'logo' && e.logo, e)
  check(`${t}: and a clear "הוספת תמונה" button inside it that opens a picture picker`, e.word === 'הוספת תמונה' && e.h >= 44 && e.inside && e.accept === 'image/*', e)
  await page.$eval(empty, (x) => x.scrollIntoView({ block: 'center' }))
  await wait(400)
  await shot('2-cards')
  const input = await page.$(`${empty} [data-f="card-photo"]`)
  await input.uploadFile(join(pics, 'wide.png'))
  await wait(1200)
  const cm2 = await card('cm2')
  check(`${t}: the picture that was picked is saved to the property and shown on top`, !!cm2?.image && (await page.$eval(`${empty} .cr-frame`, (f) => f.dataset.frame)) === 'photo')
  const h2 = await page.evaluate(() => [...document.querySelectorAll('.kan-flat .kan-card')].map((c) => Math.round(c.getBoundingClientRect().height)))
  check(`${t}: and the cards are still the same size`, Math.max(...h2) - Math.min(...h2) <= 1, h2)

  check(`${t}: nothing was sent to the server, and no errors on the pages`, sent.length === 0 && errors.length === 0, [...sent, ...errors].slice(0, 3))
  await ctx.close()
}
await closeSafely(browser)

// ================================================================= the code
const read = (f) => readFileSync(f, 'utf8')
const BASE = '551d2f9'
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const own = git('log --diff-filter=A --format=%h -- scripts/prompt60-check.mjs').split('\n').filter(Boolean).pop() ?? ''
const changed = [...git(`diff --name-only ${BASE} ${own} --`).split('\n'), ...(own ? [] : git('ls-files --others --exclude-standard').split('\n'))].filter(Boolean)
check('code: the server, D1, yad2.ts, its check and the construction page were not touched', !changed.some((f) => /^server\/|yad2|construction/.test(f)), changed)
check('code: no file was deleted', git(`diff --name-only --diff-filter=D ${BASE} ${own} --`) === '')
check('code: a WhatsApp message still reads "משופצת" (only the form stopped offering it)', /\[\/משופצ\|שיפוץ\/, 'משופצת'\]/.test(read('src/green/whatsapp.ts')))
const mine = ['src/green/PropertyFields.tsx', 'src/styles/crm-edit.css', 'scripts/prompt60-check.mjs']
check('code: no long dashes in the changed files', !mine.some((f) => [8211, 8212].some((n) => read(f).includes(String.fromCharCode(n)))))

console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
