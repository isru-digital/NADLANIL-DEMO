// פרומפט 39 - מסך הניהול, בקשות הצטרפות: שלושה שיפורים. הבדיקה רצה מול השרת המקומי בלבד (server/, TEST_MODE=1).
// מה נבדק כאן:
//  1. בטלפון ברוחב 390 (יום ולילה): סרגל בהיר/כהה/שעון כבר לא צף על הכרטיסים. הוא קטן, יושב בשורה העליונה של
//     המסך, לא נוגע ב"מסך הניהול" וב"רענון", ובסוף הגלילה שום כפתור בכרטיס לא מוסתר (גם לא מתחת לסרגל התחתון).
//     בשאר האתר הסרגל נשאר כמו שהיה.
//  2. בראש כל בקשה שורת סטטוס: תג רישיון בשלושה מצבים ("נמצא ברשם המתווכים", "לא נמצא, לבדוק ידנית", "לא נבדק")
//     ותג "ממתין ..." לפי תאריך השליחה. השורות הקיימות ("רשם המתווכים", "נשלחה") נשארות.
//  3. לפני אישור נפתח חלון "לאשר את <שם>? יישלח אליו מייל כניסה" עם "כן, לאשר" ו"ביטול". "ביטול" לא שולח כלום.
//     אחרי אישור או דחייה מופיעה הודעת הצלחה למטה, מעל הסרגל, גם כשהמסך גלול, והיא נעלמת לבד.
//  4. הקוד: session.ts ותיקיית server לא השתנו, והשינוי נשאר בקבצים שהותרו.
// שימוש: node scripts/prompt39-check.mjs [outDir]
import puppeteer from 'puppeteer-core'
import http from 'node:http'
import { mkdirSync } from 'node:fs'
import { execSync } from 'node:child_process'

const API = process.env.API ?? 'http://localhost:8787'
const ORIGIN = 'http://localhost:5240'
const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(API)) throw new Error('local test server only')
const out = process.argv[2] ?? '_visual/p39-check'
mkdirSync(out, { recursive: true })
const BASE = 'fb632b0' // the commit of prompt 38
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ']' : ''}`
  results.push(line)
  console.log(line)
}
const api = async (path, { method = 'GET', body, token } = {}) => {
  const headers = { origin: ORIGIN, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }
  const res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text()
  try {
    return { status: res.status, data: JSON.parse(text) }
  } catch {
    return { status: res.status, data: null }
  }
}
const outbox = async () => (await api('/api/test/outbox')).data.outbox
const lastTo = async (email, has = '') => (await outbox()).filter((m) => m.to_email === email && m.subject.includes(has)).at(-1)
const links = (html) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'))
const tokenOf = (html) => new URL(links(html).find((l) => l.includes('/kehila/enter'))).searchParams.get('t')

// ---------------------------------------------------------------- the code
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8' }).trim()
const next = git(`rev-list --reverse ${BASE}..HEAD`).split('\n').filter(Boolean)[0]
const changed = (next ? git(`diff --name-only ${BASE} ${next}`) : git(`diff --name-only ${BASE}`)).split('\n').filter(Boolean)
const ALLOWED = ['src/auth/Admin.tsx', 'src/styles/admin.css', 'src/styles/admin-nav.css', 'src/styles/admin-dash.css']
check('code: session.ts and the server folder are untouched', !changed.some((f) => f === 'src/auth/session.ts' || f.startsWith('server/')), changed)
check('code: in src only the approvers\' screen and its styles changed', changed.filter((f) => f.startsWith('src/')).every((f) => ALLOWED.includes(f)), changed)
check('code: yad2.ts and its check are untouched', !changed.some((f) => /yad2/.test(f)), changed)

// ---------------------------------------------------------------- the fake registry (as in license-check)
const REAL = { 3141592: 'נועה ישראלי', 2468024: 'אבי בן דוד' }
let down = false
const fake = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  const n = Number(JSON.parse(u.searchParams.get('filters') ?? '{}')['מס רשיון'])
  if (down) {
    res.writeHead(500)
    return res.end('error')
  }
  const name = REAL[n]
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ success: true, result: { total: name ? 1 : 0, records: name ? [{ _id: 1, 'מס רשיון': n, 'שם המתווך': name, 'עיר מגורים': 'תל אביב' }] : [] } }))
})
await new Promise((r) => fake.listen(8799, '127.0.0.1', r))

// ---------------------------------------------------------------- the known requests
await api('/api/test/rate', { method: 'DELETE' })
await api('/api/test/outbox', { method: 'DELETE' })
await api('/api/login', { method: 'POST', body: { email: 'itzik@test.local' } })
const staffToken = (await api('/api/session', { method: 'POST', body: { token: tokenOf((await lastTo('itzik@test.local')).html) } })).data.token
const stamp = Date.now().toString(36)
const mails = { ok: `p39-ok-${stamp}@test.local`, fake: `p39-fake-${stamp}@test.local`, down: `p39-down-${stamp}@test.local`, test: `p39-test-${stamp}@test.local` }
const reg = async (email, name, license) => {
  await api('/api/test/rate', { method: 'DELETE' })
  return api('/api/register', { method: 'POST', body: { name, phone: '052-555-0139', email, license, work: 'solo', office_name: '', cities: ['תל אביב'], areas: 'לב העיר' } })
}
let r = await reg(mails.ok, 'נועה ישראלי', '3141592')
check('data: a request with a number that is in the registry', r.status === 200 && r.data.license === 'verified', r.data)
r = await reg(mails.fake, 'גיל ברק', '000000')
check('data: a request with a number that is not in the registry', r.status === 200 && r.data.license === 'not_found', r.data)
down = true
r = await reg(mails.down, 'דנה שחר', '2468024')
down = false
check('data: a request sent while the registry did not answer', r.status === 200 && r.data.license === 'unavailable', r.data)
r = await api('/api/admin/test', { method: 'POST', token: staffToken, body: { name: 'בדיקה של פרומפט 39', email: mails.test } })
check('data: a test registrant, which the registry never checked', r.status === 200, r.status)
// known waiting times: 3 hours and 5 minutes, 2 days, 40 minutes
await api('/api/test/backdate', { method: 'POST', body: { email: mails.ok, created_days_ago: 0, created_minutes_ago: 185 } })
await api('/api/test/backdate', { method: 'POST', body: { email: mails.fake, created_days_ago: 2, created_minutes_ago: 10 } })
await api('/api/test/backdate', { method: 'POST', body: { email: mails.down, created_days_ago: 0, created_minutes_ago: 40 } })
const membersNow = async () => (await api('/api/admin/members', { token: staffToken })).data.members
const row = async (email) => (await membersNow()).find((m) => m.email === email)
const first = await membersNow()
const st = (e) => first.find((m) => m.email === e)?.license_status ?? ''
check('data: the server keeps verified, not_found, unavailable, and nothing for the test registrant', st(mails.ok) === 'verified' && st(mails.fake) === 'not_found' && st(mails.down) === 'unavailable' && !st(mails.test), [st(mails.ok), st(mails.fake), st(mails.down), st(mails.test)])

// ---------------------------------------------------------------- the screen
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--hide-scrollbars'] })
const signIn = async (vp, mode) => {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  const posts = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('request', (q) => q.method() !== 'GET' && q.method() !== 'OPTIONS' && q.url().includes('/api/admin/members/') && posts.push(`${q.method()} ${new URL(q.url()).pathname}`))
  await page.setViewport(vp)
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await page.goto(green + '/', { waitUntil: 'load' })
  await page.evaluate((m) => localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 })), mode)
  await api('/api/test/rate', { method: 'DELETE' })
  await api('/api/login', { method: 'POST', body: { email: 'itzik@test.local' } })
  await page.goto(links((await lastTo('itzik@test.local')).html).find((l) => l.includes('/kehila/enter')), { waitUntil: 'load' })
  await page.waitForFunction(() => location.pathname.endsWith('/kehila/admin'), { timeout: 20000 })
  await page.waitForSelector('.dk-kpi[data-kpi]', { timeout: 15000 })
  await wait(700)
  return { ctx, page, errors, posts }
}
const view = async (page, v) => {
  await page.evaluate((x) => document.querySelector(`[data-view="${x}"]`).click(), v)
  await page.waitForFunction((x) => document.querySelector('[data-view-shown]')?.dataset.viewShown === x, { timeout: 5000 }, v)
  await wait(600)
}
// the card of one request, read from the screen
const card = (page, email) =>
  page.evaluate((mail) => {
    const li = [...document.querySelectorAll('.ad-row')].find((x) => x.textContent.includes(mail))
    if (!li) return null
    const tag = (n) => li.querySelector(`.ad-status [data-tag="${n}"]`)
    const fact = (t) => [...li.querySelectorAll('.ad-facts > div')].find((d) => d.querySelector('dt').textContent.trim() === t)?.querySelector('dd').textContent.trim() ?? null
    const who = li.querySelector('.ad-who').getBoundingClientRect()
    const row = li.querySelector('.ad-status')?.getBoundingClientRect()
    const facts = li.querySelector('.ad-facts').getBoundingClientRect()
    return {
      license: tag('license')?.textContent.trim() ?? null,
      state: tag('license')?.dataset.state ?? null,
      icon: !!tag('license')?.querySelector('svg'),
      waiting: tag('waiting')?.textContent.trim() ?? null,
      registry: fact('רשם המתווכים'),
      sent: fact('נשלחה'),
      // the row is at the head of the card: inside the name block, and above the facts on a phone
      atHead: !!row && row.top >= who.top && row.bottom <= who.bottom + 1 && (facts.top >= row.bottom || facts.left + facts.width <= who.left + 1 || facts.left >= who.left + who.width - 1),
      inside: !!row && row.left >= li.getBoundingClientRect().left && row.right <= li.getBoundingClientRect().right,
    }
  }, email)
// contrast of a tag's words on its own background
const contrast = (page, sel) =>
  page.evaluate((s) => {
    const cv = document.createElement('canvas')
    cv.width = cv.height = 1
    const cx = cv.getContext('2d', { willReadFrequently: true })
    const px = (c, under) => {
      cx.clearRect(0, 0, 1, 1)
      if (under) {
        cx.fillStyle = `rgb(${under.join(',')})`
        cx.fillRect(0, 0, 1, 1)
      }
      cx.fillStyle = c
      cx.fillRect(0, 0, 1, 1)
      return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3)
    }
    const el = document.querySelector(s)
    if (!el) return 0
    // the page under the tag: the card's own colour
    let under = [255, 255, 255]
    const chain = []
    for (let e = el; e; e = e.parentElement) chain.unshift(e)
    for (const e of chain) under = px(getComputedStyle(e).backgroundColor, under)
    const fg = px(getComputedStyle(el).color, under)
    const lum = (c) => {
      const [r, g, b] = c.map((v) => {
        v /= 255
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const [a, b] = [lum(fg), lum(under)].sort((x, y) => y - x)
    return Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100
  }, sel)
const rectsApart = (a, b) => !a || !b || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top

const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const runs = [
  ['phone night', PHONE, 'night'],
  ['desktop', { width: 1280, height: 860 }, 'day'],
  // last: this run approves and rejects for real, so the two requests leave the waiting list
  ['phone day', PHONE, 'day'],
]

for (const [t, vp, mode] of runs) {
  const phone = vp.width < 641
  const { ctx, page, errors, posts } = await signIn(vp, mode)
  try {
    await view(page, 'requests')
    check(`${t}: the page is not wider than the screen`, (await page.evaluate(() => document.documentElement.scrollWidth)) <= vp.width, await page.evaluate(() => document.documentElement.scrollWidth))

    // ------------------------------------------------------------ 2: the status row
    const ok = await card(page, mails.ok)
    const fk = await card(page, mails.fake)
    const dn = await card(page, mails.down)
    const ts = await card(page, mails.test)
    check(`${t}: a number in the registry: the tag says "נמצא ברשם המתווכים"`, ok?.license === 'נמצא ברשם המתווכים' && ok.state === 'verified' && ok.icon, ok)
    check(`${t}: a number not in the registry: the tag says "לא נמצא, לבדוק ידנית"`, fk?.license === 'לא נמצא, לבדוק ידנית' && fk.state === 'not_found' && fk.icon, fk)
    check(`${t}: a request the registry never checked: the tag says "לא נבדק"`, ts?.license === 'לא נבדק' && ts.state === 'unchecked' && ts.icon, ts)
    check(`${t}: the registry did not answer: the tag says "לא נבדק", and the full line still says why`, dn?.license === 'לא נבדק' && dn.registry === 'המאגר לא ענה, לבדוק ידנית', dn)
    check(`${t}: the waiting tag comes from the time the request was sent: 3 hours, 2 days, 40 minutes`, ok?.waiting === 'ממתין 3 שעות' && fk?.waiting === 'ממתין יומיים' && dn?.waiting === 'ממתין 40 דקות', [ok?.waiting, fk?.waiting, dn?.waiting])
    check(`${t}: the lines that were there stay: "רשם המתווכים" and "נשלחה"`, ok?.registry === 'אומת' && fk?.registry === 'לא נמצא, לבדוק ידנית' && ts?.registry === 'לא נבדק' && [ok, fk, dn, ts].every((c) => c?.sent), [ok, fk, dn, ts])
    check(`${t}: the status row is at the head of the card and inside it`, [ok, fk, dn, ts].every((c) => c?.atHead && c.inside), [ok, fk, dn, ts])
    check(`${t}: no long dashes in the tags`, ![ok, fk, dn, ts].some((c) => /[\u2013\u2014]/.test(`${c?.license}${c?.waiting}`)))
    for (const [n, sel] of [
      ['found', '.ad-tag[data-state="verified"]'],
      ['not found', '.ad-tag[data-state="not_found"]'],
      ['not checked', '.ad-tag[data-state="unchecked"]'],
      ['waiting', '.ad-tag[data-tag="waiting"]'],
    ]) {
      const c = await contrast(page, sel)
      check(`${t}: the "${n}" tag reads well (contrast 4.5 or more)`, c >= 4.5, c)
    }
    await page.evaluate((mail) => [...document.querySelectorAll('.ad-row')].find((x) => x.textContent.includes(mail)).scrollIntoView({ block: 'start' }), mails.ok)
    await wait(300)
    await page.screenshot({ path: `${out}/${t.replace(' ', '-')}-1-tags.png` })
    await page.evaluate(() => window.scrollTo(0, 0))

    // ------------------------------------------------------------ 1: the floating switch
    if (phone) {
      const top = await page.evaluate(() => {
        const r = (s) => {
          const e = document.querySelector(s)
          if (!e) return null
          const b = e.getBoundingClientRect()
          return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, w: b.width, h: b.height }
        }
        const dn = document.querySelector('.dn')
        return { dn: r('.dn'), pos: getComputedStyle(dn).position, kicker: r('.ad-head .au-kicker'), reload: r('[data-act="reload"]'), out: r('.ad-out'), h1: r('.ad-head h1'), btns: [...dn.querySelectorAll('button')].map((b) => ({ w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height, name: b.getAttribute('aria-label') || b.textContent.trim() })) }
      })
      check(`${t}: the switch no longer floats over the page (it scrolls away with it)`, top.pos === 'absolute', top.pos)
      check(`${t}: the switch is smaller than on the rest of the site`, top.dn.w <= 140 && top.dn.w >= 80, top.dn)
      check(`${t}: the switch touches nothing in the top rows ("מסך הניהול", "רענון", "יציאה", the headline)`, ['kicker', 'reload', 'out', 'h1'].every((k) => rectsApart(top.dn, top[k])), top)
      check(`${t}: the switch is inside the screen`, top.dn.left >= 0 && top.dn.right <= vp.width, top.dn)
      check(`${t}: every button of the switch is 40px or more, and keeps its name`, top.btns.length >= 2 && top.btns.every((b) => b.w >= 40 && b.h >= 40 && b.name), top.btns)
      // scroll through the whole page: nothing fixed sits on a card's button
      const walk = await page.evaluate(async () => {
        const bad = []
        const end = document.documentElement.scrollHeight - innerHeight
        const nav = document.querySelector('.an-tabs').getBoundingClientRect()
        for (let y = 0; y <= end + 200; y += 160) {
          window.scrollTo(0, Math.min(y, end))
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
          for (const b of document.querySelectorAll('.ad-row .ad-acts button')) {
            const q = b.getBoundingClientRect()
            // a button that is fully in the part of the screen above the bottom bar must be the thing under the finger
            if (q.top < 0 || q.bottom > nav.top) continue
            for (const [px, py] of [
              [q.left + 8, q.top + q.height / 2],
              [q.left + q.width / 2, q.top + q.height / 2],
              [q.right - 8, q.top + q.height / 2],
            ]) {
              const hit = document.elementFromPoint(px, py)
              if (!hit || !(hit === b || b.contains(hit))) bad.push(`${b.textContent.trim()} at ${Math.round(window.scrollY)}: ${hit?.className}`)
            }
          }
        }
        window.scrollTo(0, end)
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        const last = [...document.querySelectorAll('.ad-row')].at(-1)
        const lastBtns = [...last.querySelectorAll('.ad-acts button')].map((b) => ({ name: b.textContent.trim(), bottom: b.getBoundingClientRect().bottom, top: b.getBoundingClientRect().top }))
        const dn = document.querySelector('.dn').getBoundingClientRect()
        return { bad, lastBtns, navTop: nav.top, dnBottom: dn.bottom, pageEnd: document.querySelector('.ad-main').getBoundingClientRect().bottom }
      })
      check(`${t}: along the whole scroll no button of a card is covered`, walk.bad.length === 0, walk.bad.slice(0, 4))
      check(`${t}: at the end of the scroll the last card's buttons ("פרטים מלאים" and the rest) are above the bottom bar`, walk.lastBtns.length > 0 && walk.lastBtns.every((b) => b.bottom <= walk.navTop - 8 && b.top >= 0), walk)
      check(`${t}: at the end of the scroll the switch is off the screen, not on a card`, walk.dnBottom < 0, walk.dnBottom)
      await page.screenshot({ path: `${out}/${t.replace(' ', '-')}-2-end-of-scroll.png` })
      await page.evaluate(() => window.scrollTo(0, 0))
      await wait(200)
      await page.screenshot({ path: `${out}/${t.replace(' ', '-')}-3-top.png` })
    }

    // ------------------------------------------------------------ 3: the question before a yes
    const before = posts.length
    // the page is scrolled, as it is when the approver works down the list
    await page.evaluate((mail) => {
      const li = [...document.querySelectorAll('.ad-row')].find((x) => x.textContent.includes(mail))
      li.querySelector('[data-act="approve"]').scrollIntoView({ block: 'center' })
      li.querySelector('[data-act="approve"]').click()
    }, mails.ok)
    await page.waitForSelector('[data-act="confirm-approve"]', { timeout: 5000 }).catch(() => null)
    await wait(450)
    const ask = await page.evaluate(() => {
      const m = document.querySelector('.modal')
      return m ? { words: m.innerText.replace(/\s+/g, ' ').trim(), btns: [...m.querySelectorAll('[data-confirm="approve"] button')].map((b) => b.textContent.trim()), h: [...m.querySelectorAll('[data-confirm="approve"] button')].map((b) => b.getBoundingClientRect().height), inScreen: m.getBoundingClientRect().bottom <= innerHeight + 1 && m.getBoundingClientRect().top >= 0 } : null
    })
    check(`${t}: "כן, לאשר" opens a question first: "לאשר את נועה ישראלי? יישלח אליו מייל כניסה"`, !!ask && ask.words.includes('לאשר את נועה ישראלי?') && ask.words.includes('יישלח אליו מייל כניסה'), ask)
    check(`${t}: the question has two buttons, "כן, לאשר" and "ביטול", 44px or more`, !!ask && ask.btns.join('|') === 'כן, לאשר|ביטול' && ask.h.every((h) => h >= 44) && ask.inScreen, ask)
    check(`${t}: opening the question sends nothing`, posts.length === before, posts.slice(before))
    await page.screenshot({ path: `${out}/${t.replace(' ', '-')}-4-question.png` })
    await page.click('[data-act="cancel-approve"]')
    await page.waitForFunction(() => !document.querySelector('[data-act="confirm-approve"]'), { timeout: 5000 }).catch(() => null)
    await wait(300)
    check(`${t}: "ביטול" closes the question and sends nothing`, !(await page.$('[data-act="confirm-approve"]')) && posts.length === before, posts.slice(before))
    check(`${t}: after "ביטול" the request is still waiting on the server`, (await row(mails.ok))?.status === 'pending')
    check(`${t}: after "ביטול" there is no word of success`, !(await page.$('.ad-toast')))

    // the same question from the short list on "סקירה"
    await view(page, 'overview')
    const short = await page.evaluate(() => {
      const b = document.querySelector('[data-pending] [data-act="approve"]')
      if (!b) return null
      const name = b.closest('[data-pending]').querySelector('b').childNodes[0].textContent.trim()
      b.click()
      return name
    })
    await page.waitForSelector('[data-act="confirm-approve"]', { timeout: 5000 }).catch(() => null)
    await wait(350)
    const shortAsk = await page.evaluate(() => document.querySelector('.modal')?.innerText.replace(/\s+/g, ' ').trim() ?? '')
    check(`${t}: the short list on "סקירה" asks the same question, and sends nothing`, !!short && shortAsk.includes(`לאשר את ${short}?`) && posts.length === before, { short, shortAsk, sent: posts.slice(before) })
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('[data-act="confirm-approve"]'), { timeout: 5000 }).catch(() => null)
    check(`${t}: Escape closes the question and sends nothing`, !(await page.$('[data-act="confirm-approve"]')) && posts.length === before)
    await view(page, 'requests')

    // only the last run approves and rejects for real: the two requests are used once
    if (t === 'phone day') {
      await page.evaluate((mail) => {
        const li = [...document.querySelectorAll('.ad-row')].find((x) => x.textContent.includes(mail))
        li.querySelector('[data-act="approve"]').scrollIntoView({ block: 'center' })
        li.querySelector('[data-act="approve"]').click()
      }, mails.ok)
      await page.waitForSelector('[data-act="confirm-approve"]', { timeout: 5000 })
      await wait(350)
      const scrolledAt = await page.evaluate(() => window.scrollY)
      await page.click('[data-act="confirm-approve"]')
      await page.waitForSelector('.ad-toast', { timeout: 15000 }).catch(() => null)
      const shownAt = Date.now()
      await wait(350)
      const toast = await page.evaluate(() => {
        const e = document.querySelector('.ad-toast')
        if (!e) return null
        const b = e.getBoundingClientRect()
        const nav = document.querySelector('.an-tabs').getBoundingClientRect()
        return { words: e.textContent.trim(), pos: getComputedStyle(e).position, top: b.top, bottom: b.bottom, left: b.left, right: b.right, navTop: nav.top, y: window.scrollY, role: e.getAttribute('role'), onTop: e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)) }
      })
      check(`${t}: "כן, לאשר" in the question sends one approval`, posts.slice(before).filter((p) => p.endsWith('/approve')).length === 1, posts.slice(before))
      check(`${t}: the word of success keeps its wording: "נועה ישראלי אושר, ונשלח אליו מייל"`, !!toast && toast.words.includes('נועה ישראלי אושר, ונשלח אליו מייל'), toast)
      check(`${t}: the word of success is seen while the page is scrolled (${scrolledAt}px down): fixed, at the bottom, above the bar`, !!toast && toast.pos === 'fixed' && scrolledAt > 100 && toast.bottom <= toast.navTop - 4 && toast.top > 844 / 2 && toast.left >= 0 && toast.right <= 390 && toast.onTop && toast.role === 'status', { toast, scrolledAt })
      await page.screenshot({ path: `${out}/phone-day-5-success.png` })
      const cT = await contrast(page, '.ad-toast')
      check(`${t}: the word of success reads well (contrast 4.5 or more)`, cT >= 4.5, cT)
      check(`${t}: the question closed after the yes`, !(await page.$('[data-act="confirm-approve"]')))
      check(`${t}: the request is approved on the server, and the welcome e-mail went out`, (await row(mails.ok))?.status === 'approved' && !!(await lastTo(mails.ok, 'ברוכים הבאים')))
      await page.waitForFunction(() => !document.querySelector('.ad-toast'), { timeout: 12000 }).catch(() => null)
      const gone = Date.now() - shownAt
      check(`${t}: the word of success leaves by itself after a few seconds`, !(await page.$('.ad-toast')) && gone >= 3000 && gone <= 11000, gone)

      // a no still asks for a reason, and ends with the same kind of word
      await page.evaluate((mail) => {
        const li = [...document.querySelectorAll('.ad-row')].find((x) => x.textContent.includes(mail))
        li.querySelector('[data-act="reject"]').scrollIntoView({ block: 'center' })
        li.querySelector('[data-act="reject"]').click()
      }, mails.fake)
      await page.waitForSelector('[data-f="reason"]', { timeout: 5000 })
      await wait(350)
      check(`${t}: a no still asks for a reason, and cannot be sent without one`, await page.evaluate(() => document.querySelector('[data-act="confirm-reject"]').disabled))
      await page.type('[data-f="reason"]', 'לא הצלחנו לאמת את מספר הרישיון.')
      await page.click('[data-act="confirm-reject"]')
      await page.waitForSelector('.ad-toast', { timeout: 15000 }).catch(() => null)
      await wait(300)
      const no = await page.evaluate(() => {
        const e = document.querySelector('.ad-toast')
        return e ? { words: e.textContent.trim(), pos: getComputedStyle(e).position, bottom: e.getBoundingClientRect().bottom, navTop: document.querySelector('.an-tabs').getBoundingClientRect().top } : null
      })
      check(`${t}: after a no the word of success is at the bottom too, with its wording`, !!no && no.words.includes('הבקשה של גיל ברק נדחתה, ונשלח אליו מייל עם הסיבה') && no.pos === 'fixed' && no.bottom <= no.navTop - 4, no)
      check(`${t}: the request is rejected on the server`, (await row(mails.fake))?.status === 'rejected')
    }
    check(`${t}: no error on the page`, errors.length === 0, errors.slice(0, 2))
  } catch (e) {
    check(`${t}: ran to the end`, false, String(e))
  }
  await ctx.close().catch(() => {})
}

// ---------------------------------------------------------------- the switch on the rest of the site is as it was
{
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport(PHONE)
  await page.goto(green + '/', { waitUntil: 'load' })
  await wait(800)
  const sw = await page.evaluate(() => {
    const e = document.querySelector('.dn')
    if (!e) return null
    const b = e.getBoundingClientRect()
    return { pos: getComputedStyle(e).position, w: b.width, left: b.left, fromBottom: innerHeight - b.bottom, font: getComputedStyle(e.querySelector('button')).fontSize, words: e.innerText.replace(/\s+/g, ' ').trim() }
  })
  check('phone: on the rest of the site the switch is as it was: fixed at the corner, with its words', !!sw && sw.pos === 'fixed' && sw.left === 12 && sw.fromBottom === 12 && sw.font === '13.5px' && sw.words.includes('בהיר') && sw.words.includes('כהה'), sw)
  await ctx.close().catch(() => {})
}

// ---------------------------------------------------------------- tidy up: nothing of this run stays waiting
for (const e of [mails.down]) {
  const m = await row(e)
  if (m?.status === 'pending') await api(`/api/admin/members/${m.id}/reject`, { method: 'POST', token: staffToken, body: { reason: 'בדיקה של פרומפט 39.' } })
}
{
  const m = await row(mails.test)
  if (m) await api(`/api/admin/members/${m.id}`, { method: 'DELETE', token: staffToken })
}
await browser.close().catch(() => {})
fake.close()

const failed = results.filter((l) => l.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? '\nSOME CHECKS FAILED' : '\nALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
