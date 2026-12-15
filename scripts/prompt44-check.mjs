// פרומפט 44 - "מי אנחנו" ועמודי המשרד: בלי "שם ימולא בהמשך".
// הבדיקה פותחת את הדמו המקומי ולא שולחת ולא שומרת שום דבר בשרת.
// כדי לראות כרטיס של אדם בלי להמציא אדם בקוד האתר, הבדיקה מחליפה את הקובץ src/config/team.ts בדפדפן של
// הבדיקה בלבד, באנשים לדוגמה. בקוד האתר הרשימה נשארת ריקה.
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב):
//  1. הטקסט "ימולא בהמשך" לא מופיע בשום עמוד באתר, וגם לא בקוד של האתר.
//  2. כשהרשימה ב-team.ts ריקה: האזור "האנשים שמאחורי NadlanUP" לא מוצג בעמוד /about, ואין קישור "הצוות" בשורת העוגנים.
//  3. כשיש אנשים (לדוגמה, בתוך הבדיקה): מופיע כרטיס לכל אדם עם השם, התפקיד ועיגול (תמונה, או ראשי תיבות כשאין
//     תמונה), ומופיע הקישור "הצוות".
//  4. ב"המשרד שלי": "המנטור שלך ייקבע כשתצטרפו" ו"מנהלת העסקה תוצג כאן" בלי שם, ועם שם כשהוא ממולא.
//  5. שורת העוגנים ב-/about וב-/office: צמודה לראש המסך, רק שמות של אזורים שקיימים בעמוד, וכל לחיצה מגלגלת לאזור.
//  6. אין גלילה הצידה ברוחב 390, ניגודיות טובה ביום ובלילה, והקוד: השרת, yad2 ו-src/join לא השתנו.
// שימוש: node scripts/prompt44-check.mjs [outDir]
import puppeteer from 'puppeteer-core'
import { closeSafely, guard, settle } from './chrome-path.mjs'
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { join } from 'node:path'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_visual/p44-check'
mkdirSync(out, { recursive: true })
const BASE = 'bea91ac' // the commit of prompt 43
const wait = (ms) => settle(() => browser, ms) // prompt 53: the short wait, and then until the page has settled
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ']' : ''}`
  results.push(line)
  console.log(line)
}
const GONE = 'ימולא' // "ימולא בהמשך" and "ימולאו בהמשך"

// ---------------------------------------------------------------- the code
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8' }).trim()
const next = git(`rev-list --reverse ${BASE}..HEAD`).split('\n').filter(Boolean)[0]
const changed = [...new Set([...(next ? git(`diff --name-only ${BASE} ${next}`) : git(`diff --name-only ${BASE}`)).split('\n'), ...(next ? [] : git('ls-files --others --exclude-standard src scripts server').split('\n'))])].filter(Boolean)
const ALLOWED = ['src/pages/About.tsx', 'src/styles/about.css', 'src/office/OfficeScreens.tsx', 'src/office/OfficeStory.tsx', 'src/styles/office-story.css', 'src/config/team.ts']
check('code: the server folder is untouched', !changed.some((f) => f.startsWith('server/')), changed)
check('code: yad2.ts and its check are untouched', !changed.some((f) => /yad2/.test(f)), changed)
check('code: nothing in src/join changed', !changed.some((f) => f.startsWith('src/join/')), changed)
check('code: in src only the six files of this prompt changed', changed.filter((f) => f.startsWith('src/')).every((f) => ALLOWED.includes(f)), changed)
const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]))
const withIt = walk('src').filter((f) => /\.(tsx?|css|json)$/.test(f) && readFileSync(f, 'utf8').includes(GONE))
check('code: no file of the site says "ימולא בהמשך"', withIt.length === 0, withIt)
const team = readFileSync('src/config/team.ts', 'utf8')
check('code: team.ts opens with a Hebrew note that says where to fill', /^\/\*\*[\s\S]*כאן ממלאים[\s\S]*\*\//.test(team) && team.includes('TEAM') && team.includes('photo'))
check('code: the team list in the site is empty, and no name is filled', /export const TEAM: TeamPerson\[\] = \[\]\s/.test(team) && /export const MENTOR_NAME = ''/.test(team) && /export const DEAL_MANAGER_NAME = ''/.test(team))
check('code: a person is a name, a role and maybe a photo', team.includes('export type TeamPerson = { name: string; role: string; photo?: string }'))
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
for (const f of ALLOWED.filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'))) check(`code: no long dash in ${f}`, !/[\u2013\u2014]/.test(noComments(readFileSync(f, 'utf8'))))

// ---------------------------------------------------------------- the pages
const lum = (c) => {
  const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
// the colour of an element and the solid colour behind it (walking up and laying the layers one on another)
const colours = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const parse = (c) => {
      const srgb = c.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/)
      if (srgb) return { rgb: srgb.slice(1, 4).map((v) => Number(v) * 255), a: srgb[4] === undefined ? 1 : Number(srgb[4]) }
      const m = c.match(/[\d.]+/g).map(Number)
      return { rgb: m.slice(0, 3), a: m.length > 3 ? m[3] : 1 }
    }
    const layers = []
    for (let e = el; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor)
      if (c.a > 0) layers.push(c)
      if (c.a === 1) break
    }
    let bg = [255, 255, 255]
    for (const l of layers.reverse()) bg = bg.map((v, i) => v * (1 - l.a) + l.rgb[i] * l.a)
    return { fg: parse(getComputedStyle(el).color).rgb, bg }
  }, sel)
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const SAMPLE_TEAM = [
  { name: 'דוגמה ראשונה', role: 'תפקיד לדוגמה' },
  { name: 'דוגמה שנייה', role: 'תפקיד לדוגמה', photo: 'img/skyline.webp' },
  { name: 'דוגמה שלישית עם שם ארוך מאוד', role: 'תפקיד לדוגמה ארוך יותר מהרגיל' },
]
const sampleModule = (people, mentor = '', manager = '') => `export const TEAM = ${JSON.stringify(people)}; export const MENTOR_NAME = ${JSON.stringify(mentor)}; export const DEAL_MANAGER_NAME = ${JSON.stringify(manager)};`

const browser = await puppeteer.launch({ executablePath: (await import('./chrome-path.mjs')).CHROME_PATH, headless: 'new', protocolTimeout: 300000, args: ['--hide-scrollbars'] })
guard(() => browser) // prompt 53: a crash in the middle closes the browser and leaves with code 2
const phone = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
// a page of the demo; with `sample` the file team.ts is replaced in this browser only
const open = async (vp, mode, sample) => {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewport(vp)
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  let swapped = 0
  if (sample) {
    await page.setRequestInterception(true)
    page.on('request', (req) => {
      if (!/\/src\/config\/team\.ts/.test(req.url())) return req.continue()
      swapped++
      req.respond({ status: 200, contentType: 'text/javascript', body: sample })
    })
  }
  await page.goto(green + '/about', { waitUntil: 'load' })
  await page.evaluate((m) => {
    localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 }))
    localStorage.setItem('nadlanup-demo-v1', '1')
  }, mode)
  const go = async (path, ms = 1100) => {
    await page.goto(green + path, { waitUntil: 'load' })
    await wait(ms)
  }
  return { ctx, page, errors, go, swapped: () => swapped }
}
// the row of anchors of a page: where it is, what it says, and whether a tap brings its area to the top
const anchorsOf = async (page, navSel) => {
  const before = await page.evaluate((s) => {
    const nav = document.querySelector(s)
    if (!nav) return null
    const st = getComputedStyle(nav)
    const tags = [...document.querySelectorAll('.jo-tag, .os-tag')].map((e) => e.textContent.trim())
    const words = document.body.innerText
    const buttons = [...nav.querySelectorAll('button')]
    return {
      position: st.position,
      top: st.top,
      labels: buttons.map((b) => b.textContent.trim()),
      ids: buttons.map((b) => b.dataset.to),
      targets: buttons.map((b) => !!document.getElementById(b.dataset.to)),
      known: buttons.map((b) => tags.includes(b.textContent.trim()) || words.split(b.textContent.trim()).length > 2),
      tall: Math.min(...buttons.map((b) => b.getBoundingClientRect().height)),
      font: Math.min(...buttons.map((b) => parseFloat(getComputedStyle(b).fontSize))),
      height: nav.getBoundingClientRect().height,
      named: !!nav.getAttribute('aria-label'),
      inPage: nav.getBoundingClientRect().left >= -1 && nav.getBoundingClientRect().right <= innerWidth + 1,
    }
  }, navSel)
  if (!before) return null
  const taps = []
  for (const id of before.ids) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await wait(150)
    await page.evaluate((s, i) => document.querySelector(`${s} button[data-to="${i}"]`).click(), navSel, id)
    await wait(450)
    taps.push(
      await page.evaluate(
        (s, i) => {
          const nav = document.querySelector(s).getBoundingClientRect()
          const target = document.getElementById(i).getBoundingClientRect()
          const atEnd = Math.abs(scrollY + innerHeight - document.documentElement.scrollHeight) < 3
          return { id: i, navTop: Math.round(nav.top), targetTop: Math.round(target.top), ok: Math.abs(nav.top) <= 1 && ((target.top >= nav.bottom - 2 && target.top <= nav.bottom + 90) || (atEnd && target.top < innerHeight)), scrolled: scrollY > 100 }
        },
        navSel,
        id,
      ),
    )
  }
  return { ...before, taps }
}

for (const [t, vp, mode] of [
  ['phone day', phone, 'day'],
  ['phone night', phone, 'night'],
  ['desktop', { width: 1280, height: 900 }, 'day'],
]) {
  const isPhone = vp.width < 760
  const tag = t.replace(' ', '-')

  // ============================================================ the site as it is: an empty team
  {
    const { ctx, page, errors, go } = await open(vp, mode, null)
    await go('/about')
    const about = await page.evaluate(() => ({
      team: !!document.querySelector('#team, [data-section="team"], .ab-members, .ab-team, .ab-person'),
      heading: document.body.innerText.includes('האנשים שמאחורי'),
      tags: [...document.querySelectorAll('.jo-tag')].map((e) => e.textContent.trim()),
      sections: document.querySelectorAll('.ab > section').length,
    }))
    check(`${t}: with an empty list the team area is not on /about at all`, !about.team && !about.heading && !about.tags.includes('הצוות'), about)
    check(`${t}: the other areas of /about are all there`, ['מי אנחנו', 'מה אנחנו עושים', 'מאיפה באנו ולאן הולכים'].every((h) => about.tags.includes(h)) && about.sections === 5, about)
    const nav = await anchorsOf(page, '.ab-anchors')
    check(`${t}: /about has a row of anchors that stays at the top`, !!nav && nav.position === 'sticky' && nav.top === '0px' && nav.named, nav)
    check(`${t}: /about anchors: the names of its areas, and no "הצוות" without a team`, JSON.stringify(nav.labels) === JSON.stringify(['מי אנחנו', 'מה אנחנו עושים', 'מאיפה באנו ולאן הולכים', 'הצטרפות']), nav.labels)
    check(`${t}: /about anchors: every name is already written on the page`, nav.known.every(Boolean) && nav.targets.every(Boolean), nav)
    check(`${t}: /about anchors: a tap brings its area under the row`, nav.taps.every((x) => x.ok && x.scrolled), nav.taps)
    check(`${t}: /about anchors: 44px high to tap, 15px to read, and a short row`, nav.tall >= 44 && nav.font >= 15 && nav.height <= 64 && nav.inPage, nav)
    const ac = await colours(page, '.ab-anchors button')
    check(`${t}: /about anchors read well (4.5 or more)`, ratio(ac.fg, ac.bg) >= 4.5, ratio(ac.fg, ac.bg).toFixed(2))
    const al = await colours(page, '.ab-anchors button:last-child')
    check(`${t}: /about: the last anchor reads well (4.5 or more)`, ratio(al.fg, al.bg) >= 4.5, ratio(al.fg, al.bg).toFixed(2))
    check(`${t}: /about: nothing slides sideways`, (await sideways(page)) <= 0, await sideways(page))
    await page.evaluate(() => window.scrollTo(0, 0))
    await wait(300)
    await page.screenshot({ path: `${out}/${tag}-1-about-top.png` })

    await go('/office', 1300)
    const onav = await anchorsOf(page, '.os-anchors')
    check(`${t}: /office has a row of anchors that stays at the top`, !!onav && onav.position === 'sticky' && onav.top === '0px' && onav.named, onav)
    check(`${t}: /office anchors: the names of its areas`, JSON.stringify(onav.labels) === JSON.stringify(['מי אנחנו', 'איך זה מרגיש', 'המעטפת', 'לקבלת מידע']), onav.labels)
    check(`${t}: /office anchors: every area is on the page`, onav.targets.every(Boolean), onav)
    check(`${t}: /office anchors: a tap brings its area under the row`, onav.taps.every((x) => x.ok && x.scrolled), onav.taps)
    check(`${t}: /office anchors: 44px high to tap, 15px to read, and a short row`, onav.tall >= 44 && onav.font >= 15 && onav.height <= 64 && onav.inPage, onav)
    const oc = await colours(page, '.os-anchors button')
    check(`${t}: /office anchors read well (4.5 or more)`, ratio(oc.fg, oc.bg) >= 4.5, ratio(oc.fg, oc.bg).toFixed(2))
    const ol = await colours(page, '.os-anchors button:last-child')
    check(`${t}: /office: the last anchor reads well (4.5 or more)`, ratio(ol.fg, ol.bg) >= 4.5, ratio(ol.fg, ol.bg).toFixed(2))
    for (const y of [0, 1500, 99999]) {
      await page.evaluate((v) => window.scrollTo(0, v), y)
      await wait(300)
      check(`${t}: /office at ${y === 99999 ? 'the end' : y}: nothing slides sideways`, (await sideways(page)) <= 0, await sideways(page))
    }
    const wide = await page.evaluate(() => {
      const os = document.querySelector('.os').getBoundingClientRect()
      return { left: os.left, right: os.right, w: innerWidth }
    })
    check(`${t}: /office: the row did not widen the page`, wide.left >= -1 && wide.right <= wide.w + 1, wide)
    await page.evaluate(() => window.scrollTo(0, 0))
    await wait(300)
    await page.screenshot({ path: `${out}/${tag}-2-office-top.png` })

    // the office story inside the app (a community member) has no row of anchors: the row is for the long page alone
    await go('/app/office', 1300)
    check(`${t}: inside the app the office's page has no row of anchors`, await page.evaluate(() => !!document.querySelector('[data-office-story]') && !document.querySelector('.os-anchors')))

    // "המשרד שלי": the two lines, with no name
    await page.evaluate(() => localStorage.setItem('nadlanup-member-v1', 'office'))
    await go('/app/office/growth', 1400)
    const mentor = await page.evaluate(() => ({ text: document.querySelector('.of-mentor')?.innerText.replace(/\s+/g, ' ').trim() ?? '', who: document.querySelector('.of-mentor b')?.dataset.who }))
    check(`${t}: my office: "המנטור שלך ייקבע כשתצטרפו", with no name`, mentor.text === 'המנטור שלך ייקבע כשתצטרפו' && mentor.who === 'none', mentor)
    const mc = await colours(page, '.of-mentor b')
    check(`${t}: my office: the mentor line reads well (4.5 or more)`, ratio(mc.fg, mc.bg) >= 4.5, ratio(mc.fg, mc.bg).toFixed(2))
    check(`${t}: my office, growth: nothing slides sideways`, (await sideways(page)) <= 0)
    await page.evaluate(() => document.querySelector('.of-mentor').scrollIntoView({ block: 'center' }))
    await wait(300)
    await page.screenshot({ path: `${out}/${tag}-3-mentor.png` })
    await go('/app/office/deal', 1400)
    const who = await page.evaluate(() => ({ text: document.querySelector('.of-deal-who')?.innerText.replace(/\s+/g, ' ').trim() ?? '', who: document.querySelector('.of-deal-who b')?.dataset.who }))
    check(`${t}: my office: "מנהלת העסקה, מצוות המשרד" and "תוצג כאן", with no name`, who.text === 'מנהלת העסקה, מצוות המשרד תוצג כאן' && who.who === 'none', who)
    const dc = await colours(page, '.of-deal-who b')
    check(`${t}: my office: the deal manager line reads well (4.5 or more)`, ratio(dc.fg, dc.bg) >= 4.5, ratio(dc.fg, dc.bg).toFixed(2))
    check(`${t}: my office, deal: nothing slides sideways`, (await sideways(page)) <= 0)
    await page.screenshot({ path: `${out}/${tag}-4-deal.png` })

    // 1: the text is nowhere on the site
    if (t !== 'phone night') {
      const routes = ['/', '/join', '/join/office', '/join/community', '/about', '/office', '/upgrade', '/kehila', '/kehila/join', '/app', '/app/community', '/app/brokers', '/app/crm', '/app/office', '/app/office/leads', '/app/office/report', '/app/office/pitch', '/app/office/growth', '/app/office/deal', '/app/office/assistant', '/app/office/benefits', '/app/office/badge', '/app/agent', '/b/demo', '/f/demo', '/agent/demo', '/o/p']
      for (const member of ['office', 'community']) {
        await page.evaluate((m) => localStorage.setItem('nadlanup-member-v1', m), member)
        const found = []
        for (const r of routes) {
          await go(r, 650)
          if (await page.evaluate((g) => document.body.textContent.includes(g), GONE)) found.push(r)
        }
        check(`${t}, ${member} member: "ימולא בהמשך" is on none of ${routes.length} pages`, found.length === 0, found)
      }
    }
    check(`${t}: no errors on the pages`, errors.length === 0, errors)
    await ctx.close()
  }

  // ============================================================ with sample people, in this check only
  {
    const { ctx, page, errors, go, swapped } = await open(vp, mode, sampleModule(SAMPLE_TEAM, 'מנטור לדוגמה', 'מנהלת לדוגמה'))
    await go('/about')
    check(`${t}, sample: the check put its sample people in place of team.ts, in this browser only`, swapped() > 0, swapped())
    // the pictures load only when the area comes near the screen
    await page.evaluate(() => document.querySelector('#team')?.scrollIntoView({ block: 'center' }))
    await wait(900)
    const team = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#team .ab-member')]
      const box = document.querySelector('#team .ab-members')?.getBoundingClientRect()
      return {
        shown: !!document.querySelector('#team') && document.querySelector('#team').getBoundingClientRect().height > 100,
        heading: document.querySelector('#team h2')?.textContent.replace(/\s+/g, ' ').trim(),
        tag: document.querySelector('#team .jo-tag')?.textContent.trim(),
        people: cards.map((c) => [c.querySelector('b').textContent, c.querySelector('small').textContent, c.querySelector('img').dataset.photo]),
        round: cards.every((c) => getComputedStyle(c.querySelector('img')).borderRadius === '50%' && Math.abs(c.querySelector('img').getBoundingClientRect().width - c.querySelector('img').getBoundingClientRect().height) < 1 && c.querySelector('img').getBoundingClientRect().width >= 72),
        loaded: cards.map((c) => c.querySelector('img').complete && c.querySelector('img').naturalWidth > 0),
        initials: cards[0]?.querySelector('img').src.startsWith('data:image/svg+xml') && decodeURIComponent(cards[0].querySelector('img').src).includes('>דר<'),
        photo: cards[1]?.querySelector('img').src.endsWith('img/skyline.webp'),
        inside: cards.every((c) => c.getBoundingClientRect().left >= box.left - 1 && c.getBoundingClientRect().right <= box.right + 1 && c.scrollWidth <= c.clientWidth + 1),
        cols: new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left))).size,
        solid: cards.every((c) => getComputedStyle(c).borderStyle === 'solid'),
        nameFont: parseFloat(getComputedStyle(cards[0].querySelector('b')).fontSize),
        roleFont: parseFloat(getComputedStyle(cards[0].querySelector('small')).fontSize),
        empty: document.body.textContent.includes('ימולא'),
      }
    })
    check(`${t}, sample: the team area is shown, with its heading`, team.shown && team.tag === 'הצוות' && team.heading === 'האנשים שמאחורי NadlanUP', team)
    check(`${t}, sample: a card for each person, with the name and the role`, JSON.stringify(team.people.map((p) => p.slice(0, 2))) === JSON.stringify(SAMPLE_TEAM.map((p) => [p.name, p.role])), team.people)
    check(`${t}, sample: a round picture on every card, and every picture loads`, team.round && team.loaded.every(Boolean), team)
    check(`${t}, sample: without a photo the circle shows the initials of the name`, team.initials && team.people[0][2] === 'initials', team)
    check(`${t}, sample: with a photo the circle shows the photo`, team.photo && team.people[1][2] === 'photo', team)
    check(`${t}, sample: a long name stays inside its card`, team.inside, team)
    check(`${t}, sample: ${isPhone ? 'two cards in a row on a phone' : 'three cards in a row'}`, team.cols === (isPhone ? 2 : 3), team)
    check(`${t}, sample: a finished card (a full border, not a dashed one), and readable sizes`, team.solid && team.nameFont >= 16 && team.roleFont >= 14, team)
    check(`${t}, sample: no "ימולא בהמשך" with people either`, !team.empty)
    const nc = await colours(page, '#team .ab-member b')
    check(`${t}, sample: the name reads well (4.5 or more)`, ratio(nc.fg, nc.bg) >= 4.5, ratio(nc.fg, nc.bg).toFixed(2))
    const rc = await colours(page, '#team .ab-member small')
    check(`${t}, sample: the role reads well (4.5 or more)`, ratio(rc.fg, rc.bg) >= 4.5, ratio(rc.fg, rc.bg).toFixed(2))
    const nav = await anchorsOf(page, '.ab-anchors')
    check(`${t}, sample: the anchors now have "הצוות", before the last one`, JSON.stringify(nav.labels) === JSON.stringify(['מי אנחנו', 'מה אנחנו עושים', 'מאיפה באנו ולאן הולכים', 'הצוות', 'הצטרפות']), nav.labels)
    check(`${t}, sample: a tap on "הצוות" brings the team under the row`, nav.taps.every((x) => x.ok && x.scrolled), nav.taps)
    check(`${t}, sample: nothing slides sideways`, (await sideways(page)) <= 0, await sideways(page))
    await page.evaluate(() => window.scrollTo(0, document.querySelector('#team').getBoundingClientRect().top + scrollY - 60))
    await wait(500)
    await page.screenshot({ path: `${out}/${tag}-5-team-sample.png` })

    await page.evaluate(() => localStorage.setItem('nadlanup-member-v1', 'office'))
    await go('/app/office/growth', 1400)
    const mentor = await page.evaluate(() => ({ text: document.querySelector('.of-mentor')?.innerText.replace(/\s+/g, ' ').trim() ?? '', who: document.querySelector('.of-mentor b')?.dataset.who }))
    check(`${t}, sample: a filled mentor name is shown in its place`, mentor.text === 'המנטור שלך מנטור לדוגמה' && mentor.who === 'name', mentor)
    await go('/app/office/deal', 1400)
    const who = await page.evaluate(() => ({ text: document.querySelector('.of-deal-who')?.innerText.replace(/\s+/g, ' ').trim() ?? '', who: document.querySelector('.of-deal-who b')?.dataset.who }))
    check(`${t}, sample: a filled deal manager name is shown in its place`, who.text === 'מנהלת העסקה, מצוות המשרד מנהלת לדוגמה' && who.who === 'name', who)
    check(`${t}, sample: no errors on the pages`, errors.length === 0, errors)
    await ctx.close()
  }

  // a single person: the area is shown for one too
  if (t === 'phone day') {
    const { ctx, page, go } = await open(vp, mode, sampleModule([SAMPLE_TEAM[0]]))
    await go('/about')
    check(`${t}, one sample person: one card is shown`, (await page.evaluate(() => document.querySelectorAll('#team .ab-member').length)) === 1 && (await sideways(page)) <= 0)
    await ctx.close()
  }
}
await closeSafely(browser)

const failed = results.filter((l) => l.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
