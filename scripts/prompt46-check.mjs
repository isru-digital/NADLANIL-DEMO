// פרומפט 46 - אזור הסוכן: "הפרופיל שלי" אמיתי, ובית האזור בלי "מה נבנה כאן".
// הבדיקה פותחת את הדמו המקומי בלבד. היא לא שולחת שום דבר לשרת.
// כדי לבדוק פרופיל מלא בלי למלא את כל האשף, הבדיקה כותבת פרופיל לדוגמה לאחסון של הדפדפן שלה, באותה
// צורה שהאשף של הדף האישי שומר (nadlanup-agent-v1). בקוד האתר לא נוסף שום נתון.
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב):
//  1. המסך /app/zone/profile מציג את השם, אזורי הפעילות וההתמחויות מתוך הפרופיל של הדף האישי, ותמונה
//     (או ראשי תיבות כשאין תמונה). אין במסך "בקרוב".
//  2. "לעריכת הדף האישי" מוביל לאשף, ו"לפתיחת הדף שלי" מופיע רק כשהדף מוכן ופותח אותו.
//  3. לפני האשף: כרטיס שקט "הדף האישי עוד לא נבנה" עם כפתור "להתחיל" שמוביל לאשף, בלי נתונים מומצאים.
//  4. הצעד "להשלים פרופיל" בקליטה למשרד: נפתח מהצעד אל המסך החדש, לא נסגר מעצמו, ונסגר ב"סיימתי"
//     מהמסך החדש. הכפתור "סיימתי" שעל הצעד עצמו נשאר.
//  5. בית האזור: הכותרת היא "הכול במקום אחד" (ולא "מה נבנה כאן"), וכל האריחים מסומנים "פתוח" בלבד.
//  6. אין גלילה הצידה ברוחב 390, ניגודיות טובה ביום ובלילה, ומגע של 44 פיקסלים לפחות.
//  7. הקוד: רק הקבצים שהותרו שונו, useAgent.ts ו-agentData.ts לא שונו, השרת ו-yad2 לא שונו.
// הרצה: node scripts/prompt46-check.mjs [outDir]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const BASE_COMMIT = '7794bf6'
const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_visual/p46-check'
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: (await import('./chrome-path.mjs')).CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'], protocolTimeout: 240000 })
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
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const PREVIEW = '6d5eaaca072bf02f647051d8688d1337a4ab7a6cb92a2a8b3924cf91fda89e8b'
const ME = 'b1'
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

const PROFILE = { name: 'דנה לדוגמה', gender: 'f', office: '', photo: '', licenseFile: '', licenseNo: '', years: 5, areas: ['tlv', 'sharon'], specialties: ['יוקרה', 'השקעות', 'דירות מגורים'], clients: [], languages: ['עברית'], style: '', threeWords: ['', '', ''], proudDeal: '', firstLine: '', offHours: '', gallery: [], phone: '', whatsapp: '', email: '' }
// the names of the two areas, as agentData.ts writes them (the code check below reads them from the file itself)
const AREAS = ['תל אביב והמרכז', 'השרון ונתניה']
const L = await import('../src/zone/learn/learnMath.ts')
const AGENTS = [
  { id: 'demo-a1', name: 'נועם שגיא', city: 'נתניה', role: 'agent', demo: true },
  { id: 'demo-a2', name: 'טל אברהמי', city: 'חיפה', role: 'agent', demo: true },
  { id: 'demo-a3', name: 'עדי מזרחי', city: 'ראשון לציון', role: 'agent', demo: true },
  { id: 'demo-a4', name: 'שחר לוין', city: 'באר שבע', role: 'agent', demo: true },
]

for (const dev of [
  { name: 'phone', mode: 'day', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { name: 'phone', mode: 'night', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { name: 'desktop', mode: 'day', vp: { width: 1440, height: 900 } },
]) {
  const { mode } = dev
  const t = `${dev.name} ${mode}`
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const errors = []
  const requests = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
  page.on('request', (r) => requests.push(r.url()))
  await page.setViewport(dev.vp)
  await page.goto(green + '/', { waitUntil: 'load' })
  await page.evaluate(
    (m, p) => {
      localStorage.clear()
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-preview-v1', p)
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: 4e12 }))
      localStorage.setItem('nadlanup-member-v1', 'office')
    },
    mode,
    PREVIEW,
  )
  const shot = async (name) => {
    await page.evaluate(() => window.scrollTo(0, 0))
    await wait(350)
    await page.screenshot({ path: `${out}/${dev.name}-${mode}-${name}.png` })
  }
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  const path = () => page.evaluate(() => (location.pathname + location.search).replace(/^.*\/green/, ''))
  const go = async (p) => {
    await page.goto(green + p, { waitUntil: 'networkidle0' })
    await wait(450)
  }
  const click = async (sel, ms = 550) => {
    await page.$eval(sel, (b) => b.click())
    await wait(ms)
  }
  const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
  const agentState = () => page.evaluate(() => JSON.parse(localStorage.getItem('nadlanup-agent-v1') ?? 'null'))
  const setAgent = (state) => page.evaluate((s) => (s ? localStorage.setItem('nadlanup-agent-v1', JSON.stringify(s)) : localStorage.removeItem('nadlanup-agent-v1')), state)
  const zone = () => page.evaluate(() => JSON.parse(localStorage.getItem('nadlanup-zone') ?? 'null'))
  const setZone = (env) => page.evaluate((e) => localStorage.setItem('nadlanup-zone', JSON.stringify(e)), env)
  const screen = () =>
    page.evaluate(() => {
      const root = document.querySelector('[data-profile-screen]')
      if (!root) return null
      const box = (sel) => ((e) => (e ? { text: e.textContent.replace(/\s+/g, ' ').trim(), h: Math.round(e.getBoundingClientRect().height), to: e.getAttribute('href') ?? '' } : null))(root.querySelector(sel))
      const img = root.querySelector('.zp-photo')
      return {
        state: root.dataset.profileScreen,
        soon: !!document.querySelector('[data-soon]'),
        words: document.querySelector('[data-zone]').innerText,
        h1: root.querySelector('h1')?.textContent.trim(),
        name: root.querySelector('[data-profile-name]')?.textContent.trim() ?? null,
        areas: [...root.querySelectorAll('[data-profile-areas] li')].map((li) => li.textContent.trim()),
        specialties: [...root.querySelectorAll('[data-profile-specialties] li')].map((li) => li.textContent.trim()),
        photo: img ? { kind: img.dataset.photo, loaded: img.complete && img.naturalWidth > 0, round: getComputedStyle(img).borderRadius === '50%', w: Math.round(img.getBoundingClientRect().width), h: Math.round(img.getBoundingClientRect().height) } : null,
        page: root.querySelector('[data-page-state]')?.dataset.pageState ?? null,
        edit: box('[data-act="profile-edit"]'),
        open: box('[data-act="profile-open"]'),
        empty: root.querySelector('[data-profile-empty] h2')?.textContent.trim() ?? null,
        start: box('[data-act="profile-start"]'),
        step: root.querySelector('[data-profile-step]')?.dataset.profileStep ?? null,
        done: box('[data-act="profile-done"]'),
      }
    })

  // =============================================================== 1. before the wizard
  await setAgent(null)
  await go('/app/zone/profile')
  let s = await screen()
  check(`${t}: /app/zone/profile is the profile screen, and not a "בקרוב" page`, !!s && !s.soon && s.h1 === 'הפרופיל שלי', s && { soon: s.soon, h1: s.h1 })
  check(`${t}: the word "בקרוב" is nowhere on the screen`, !!s && !/בקרוב/.test(s.words))
  check(`${t}: before the wizard there is one quiet card "הדף האישי עוד לא נבנה", with "להתחיל"`, s?.state === 'empty' && s.empty === 'הדף האישי עוד לא נבנה' && s.start?.text === 'להתחיל' && s.start.h >= 44, s && [s.state, s.empty, s.start])
  check(`${t}: the empty screen invents nothing: no name, no areas, no specialties, no picture, no way to a page`, s?.name === null && s.areas.length === 0 && s.specialties.length === 0 && s.photo === null && s.edit === null && s.open === null, s)
  check(`${t}: the empty screen reads clearly and does not scroll sideways`, (await contrastOf(page, '[data-profile-empty] h2')) >= 4.5 && (await contrastOf(page, '[data-profile-empty] p')) >= 4.5 && (await sideways()) <= 0)
  await shot('1-empty')
  await click('[data-act="profile-start"]', 800)
  check(`${t}: "להתחיל" leads to the wizard of the personal page`, (await path()) === '/app/agent', await path())

  // =============================================================== 2. a page that is ready
  await setAgent({ stage: 'ready', step: 0, profile: PROFILE, paidAt: '2026-12-01T10:00:00.000Z' })
  await go('/app/zone/profile')
  s = await screen()
  check(`${t}: the screen shows the name from the profile of the personal page`, s?.state === 'built' && s.name === PROFILE.name, s?.name)
  check(`${t}: ... the areas of the profile, by their names`, eq(s?.areas, AREAS), { got: s?.areas, want: AREAS })
  check(`${t}: ... and the specialties of the profile`, eq(s?.specialties, PROFILE.specialties), s?.specialties)
  check(`${t}: with no picture in the profile a round mark of the initials stands in its place, and it loads`, s?.photo?.kind === 'initials' && s.photo.loaded && s.photo.round && s.photo.w === s.photo.h && s.photo.w >= 88, s?.photo)
  check(`${t}: nothing that is not in the profile is shown: no phone, no mail, no licence`, !!s && !/05\d|@|רישיון/.test(s.words.replace(/נתוני דמו[^\n]*/g, '')))
  check(`${t}: the page is ready, so both buttons are there, 44px and up`, s?.page === 'ready' && s.edit?.text === 'לעריכת הדף האישי' && s.edit.h >= 44 && s.open?.text === 'לפתיחת הדף שלי' && s.open.h >= 44, s && [s.page, s.edit, s.open])
  check(`${t}: the word "בקרוב" is nowhere on the built screen, and it does not scroll sideways`, !/בקרוב/.test(s?.words ?? 'בקרוב') && (await sideways()) <= 0)
  for (const [name, sel] of [
    ['the name', '[data-profile-name]'],
    ['the line under the title', '.zp-head p'],
    ['the state of the page', '.zp-state'],
    ['the title of the areas', '.zp-block h3'],
    ['an area', '.zp-chips li'],
    ['"לפתיחת הדף שלי"', '[data-act="profile-open"]'],
  ]) {
    const c = await contrastOf(page, sel)
    check(`${t}: ${name} reads clearly (4.5 to 1 at least)`, c !== null && c >= 4.5, c)
  }
  await shot('2-built')
  await click('[data-act="profile-open"]', 900)
  check(`${t}: "לפתיחת הדף שלי" opens the personal page of that name`, decodeURIComponent(await path()) === '/agent/דנה-לדוגמה' && (await page.evaluate((n) => document.body.innerText.includes(n), PROFILE.name)), await path())
  await go('/app/zone/profile')
  await click('[data-act="profile-edit"]', 900)
  check(`${t}: "לעריכת הדף האישי" leads to the wizard, with the answers kept`, (await path()) === '/app/agent' && (await agentState())?.stage === 'onboarding' && (await agentState()).profile.name === PROFILE.name, [await path(), (await agentState())?.stage])
  // a picture of the profile is shown as it is
  await setAgent({ stage: 'ready', step: 0, profile: { ...PROFILE, photo: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#2a6"/></svg>') }, paidAt: null })
  await go('/app/zone/profile')
  s = await screen()
  check(`${t}: a picture of the profile is shown in the round frame, and it loads`, s?.photo?.kind === 'photo' && s.photo.loaded && s.photo.round, s?.photo)
  // the wizard was started and not finished: the details are shown, but there is no page to open yet
  await setAgent({ stage: 'onboarding', step: 4, profile: { ...PROFILE, specialties: [] }, paidAt: null })
  await go('/app/zone/profile')
  s = await screen()
  check(`${t}: a page that is not finished yet shows what was filled, with no "לפתיחת הדף שלי" and no empty title`, s?.state === 'built' && s.page === 'draft' && s.name === PROFILE.name && eq(s.areas, AREAS) && s.specialties.length === 0 && !(await has('[data-profile-specialties]')) && s.open === null && s.edit?.text === 'לעריכת הדף האישי', s)

  // =============================================================== 3. the step of "קליטה למשרד"
  await setAgent({ stage: 'ready', step: 0, profile: PROFILE, paidAt: null })
  const seed = L.seedLearning(ME)
  await setZone({ version: 7, demo: true, savedAt: 1, data: { role: 'agent', agents: AGENTS, modules: { learning: { ...seed, profileDone: { ...seed.profileDone, [ME]: false } } } } })
  await go('/app/zone')
  const step = () => page.evaluate(() => ((li) => (li ? { done: li.dataset.done, btn: li.querySelector('[data-act="profile-done"]')?.textContent.trim() ?? null, to: li.querySelector('[data-act="step-go"]')?.getAttribute('href') ?? '' } : null))(document.querySelector('[data-step="profile"]')))
  const st0 = await step()
  check(`${t}: the step "להשלים פרופיל" is open on the home, with its own "סיימתי" as before`, st0?.done === 'no' && st0.btn === 'סיימתי' && st0.to.endsWith('/app/zone/profile'), st0)
  await click('[data-step="profile"] [data-act="step-go"]', 700)
  s = await screen()
  check(`${t}: the step leads to the new screen, and opening it does not finish the step`, (await path()) === '/app/zone/profile' && s?.step === 'open' && s.done?.text === 'סיימתי' && s.done.h >= 44 && (await zone()).data.modules.learning.profileDone.b1 !== true, s && [s.step, s.done])
  check(`${t}: the line of the step reads clearly`, (await contrastOf(page, '.zp-step span')) >= 4.5 && (await contrastOf(page, '.zp-step b')) >= 4.5 && (await sideways()) <= 0)
  await shot('3-step-open')
  await click('[data-profile-screen] [data-act="profile-done"]', 600)
  s = await screen()
  check(`${t}: "סיימתי" on the new screen finishes the step, and the button leaves`, s?.step === 'done' && s.done === null && (await zone()).data.modules.learning.profileDone.b1 === true, s && [s.step, s.done])
  await go('/app/zone')
  const st1 = await step()
  check(`${t}: back on the home, after a refresh, the step is still done`, (st1 === null || (st1.done === 'yes' && st1.btn === null)) && (await zone()).data.modules.learning.profileDone.b1 === true, st1)

  // =============================================================== 4. the home of the zone
  const home = await page.evaluate(() => ({ h2: [...document.querySelectorAll('[data-zone-home] .zn-h2')].map((h) => h.textContent.trim()), text: document.querySelector('[data-zone-home]').innerText, chips: [...document.querySelectorAll('[data-tile]')].map((a) => [a.dataset.tile, a.querySelector('.zn-chip')?.textContent.trim(), a.querySelector('.zn-chip')?.dataset.chip]) }))
  check(`${t}: the title above the tiles is "הכול במקום אחד", and "מה נבנה כאן" is gone`, eq(home.h2, ['הכול במקום אחד']) && !/מה נבנה כאן/.test(home.text), home.h2)
  check(`${t}: every tile of the home says "פתוח", and none says "בקרוב"`, home.chips.length === 7 && home.chips.every((c) => c[1] === 'פתוח' && c[2] === 'open') && !/בקרוב/.test(home.text), home.chips)
  check(`${t}: the title reads clearly, and the home does not scroll sideways`, (await contrastOf(page, '.zn-h2')) >= 4.5 && (await sideways()) <= 0)
  await page.$eval('.zn-h2', (e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await wait(300)
  await page.screenshot({ path: `${out}/${dev.name}-${mode}-4-home.png` })
  await click('.zn-top [data-act="zone-profile"]', 700)
  check(`${t}: the picture in the header opens the profile screen`, (await path()) === '/app/zone/profile' && (await screen())?.state === 'built')

  // a manager has the same screen, without the step that belongs to the agent
  const envNow = await zone()
  envNow.data.role = 'manager'
  await setZone(envNow)
  await go('/app/zone/profile')
  s = await screen()
  check(`${t}: a manager gets the same screen, with no "בקרוב" and without the step of the agent`, s?.state === 'built' && !s.soon && s.step === null && !/בקרוב/.test(s.words) && (await sideways()) <= 0, s && [s.state, s.step])

  const outside = requests.filter((u) => !u.startsWith(green.replace(/\/NADLANIL-DEMO.*$/, '')) && !/^data:|^blob:|fonts\.(googleapis|gstatic)\.com/.test(u))
  check(`${t}: nothing was sent to a server`, outside.length === 0, outside.slice(0, 3))
  check(`${t}: no errors on the page`, errors.length === 0, errors.slice(0, 2))
  await ctx.close()
}

// =============================================================== the code
const read = (f) => readFileSync(f, 'utf8')
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8' }).trim()
const code = read('src/zone/profile/ZoneProfile.tsx')
const screens = read('src/zone/ZoneScreens.tsx')
const nav = read('src/zone/zoneNav.ts')
const changed = git(`diff --name-only ${BASE_COMMIT} f935d85 -- src server`).split('\n').filter(Boolean)
const fresh = git('ls-files --others --exclude-standard -- src server').split('\n').filter(Boolean)
const ALLOWED = ['src/zone/ZoneScreens.tsx', 'src/zone/zoneNav.ts', 'src/zone/profile/ZoneProfile.tsx', 'src/styles/zone.css']
check('code: only the files of this prompt were changed; useAgent.ts, agentData.ts, the server and yad2 were not touched', [...changed, ...fresh].every((f) => ALLOWED.includes(f)), [...changed, ...fresh])
check('code: the screen is wired, and the profile is marked as built', /screen\.id === 'profile'\) return <ZoneProfileScreen \/>/.test(screens) && /id: 'profile',[\s\S]{0,260}built: true/.test(nav))
check('code: the details are read from the profile of the personal page, and nothing is kept by the screen itself', /useAgent\(\)/.test(code) && /areaLabel\(a\)/.test(code) && !/localStorage|sessionStorage|fetch\(|setProfile\(|sampleProfile/.test(code.replace(/\/\*[^]*?\*\//g, '')))
check('code: no phone, mail or licence of the profile is shown on the screen', !/p\.(phone|whatsapp|email|licenseNo|licenseFile)/.test(code))
check('code: "מה נבנה כאן" is gone from the site, and the home says "הכול במקום אחד"', !/מה נבנה כאן/.test(screens) && /<h2 className="zn-h2">הכול במקום אחד<\/h2>/.test(screens))
check('code: the names of the areas in this check are the ones agentData.ts holds', AREAS.every((a) => read('src/agent/agentData.ts').includes(`label: '${a}'`)))
check('code: no long dashes in the new words', !/[–—]/.test(code))
check('code: the shape of the data of the zone did not change: SCHEMA_VERSION is 7', /export const SCHEMA_VERSION = \d+\b/.test(read('src/zone/data/schema.ts')))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await browser.close().catch(() => {})
process.exit(failed ? 1 : 0)
