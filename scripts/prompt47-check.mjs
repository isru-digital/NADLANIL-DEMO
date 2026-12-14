// פרומפט 47 - אזור הסוכן: "הגדרות" למנהל במקום "בקרוב".
// הבדיקה פותחת את הדמו המקומי בלבד, ולא שולחת שום דבר לשרת. כדי שיהיו התראות בפעמון היא כותבת
// שלוש התראות לדוגמה והודעה אחת לאחסון של הדפדפן שלה, בגרסה 7 של הנתונים (כך נבדקת גם ההעברה לגרסה 8).
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב):
//  1. המסך /app/zone/settings מציג שלושה כרטיסים (יעדי ברירת מחדל, התראות בפעמון, הצוות) ולא "בקרוב",
//     וכרטיס "מה עוד יהיה כאן" שכותב בכנות מה מחכה לשרת, בלי תאריך.
//  2. יעד ברירת מחדל שנשמר מופיע כערך התחלתי באשף "התוכנית שלי" של סוכן שעוד אין לו תוכנית,
//     ולא משנה תוכנית של סוכן שכבר התחיל. שדה ריק מבטל את ברירת המחדל. מספר לא תקין לא נשמר.
//  3. התראה שכובתה לא מופיעה בפעמון, ונשארת במסך "התראות". כשהכול כבוי הפעמון ריק ובלי נקודה.
//  4. הצוות מוצג לקריאה בלבד, עם התפקיד, בלי טלפונים.
//  5. הנתונים נשמרים בגרסה 8, ומה שהיה שמור בגרסה 7 (התראות, הודעות) נשאר כמו שהיה.
//  6. אין גלילה הצידה ברוחב 390, ניגודיות טובה ביום ובלילה, ומגע של 44 פיקסלים לפחות.
//  7. הקוד: רק הקבצים של הפרומפט שונו, roles.ts, השרת ו-yad2 לא שונו.
// הרצה: node scripts/prompt47-check.mjs [outDir]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const BASE_COMMIT = 'f935d85'
const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_visual/p47-check'
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--hide-scrollbars'], protocolTimeout: 240000 })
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

const AGENTS = [
  { id: 'demo-a1', name: 'נועם שגיא', city: 'נתניה', role: 'agent', demo: true },
  { id: 'demo-a2', name: 'טל אברהמי', city: 'חיפה', role: 'agent', demo: true },
  { id: 'demo-a3', name: 'עדי מזרחי', city: 'ראשון לציון', role: 'agent', demo: true },
  { id: 'demo-a4', name: 'שחר לוין', city: 'באר שבע', role: 'agent', demo: true },
]
const DAY = new Date().toISOString().slice(0, 10)
const ALERTS = ['low', 'out', 'grant'].map((kind, i) => ({ id: `t47-${kind}`, agentId: ME, kind, amount: kind === 'low' ? 2 : kind === 'grant' ? 5 : 0, date: DAY, createdAt: Date.now() - (i + 1) * 60000, readAt: null, demo: true }))
const MESSAGE = { id: 't47-msg', toAgentId: ME, text: 'בדיקה: הודעה מהמשרד', date: DAY, createdAt: Date.now() - 300000, readAt: null, demo: true }
const digits = (s) => String(s ?? '').replace(/\D/g, '')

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
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()))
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
    await page.screenshot({ path: `${out}/${dev.name}-${mode}-${name}.png`, fullPage: true })
  }
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  const path = () => page.evaluate(() => (location.pathname + location.search).replace(/^.*\/green/, ''))
  const go = async (p) => {
    await page.goto(green + p, { waitUntil: 'networkidle0' })
    await wait(450)
  }
  const click = async (sel, ms = 500) => {
    await page.$eval(sel, (b) => b.click())
    await wait(ms)
  }
  const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
  const zone = () => page.evaluate(() => JSON.parse(localStorage.getItem('nadlanup-zone') ?? 'null'))
  const setZone = (env) => page.evaluate((e) => localStorage.setItem('nadlanup-zone', JSON.stringify(e)), env)
  /** changes what the browser keeps (the role, or the plan), the way the switch of the demo would */
  const change = async (fn) => {
    const env = await zone()
    fn(env.data)
    await setZone(env)
  }
  const fill = async (field, text) => {
    const sel = `[data-settings-card="defaults"] [data-field="${field}"] input`
    await page.$eval(sel, (e) => {
      e.focus()
      e.select()
    })
    await page.keyboard.press('Backspace')
    if (text) await page.keyboard.type(text)
  }
  const fieldValue = (sel) => page.$eval(sel, (e) => e.value).catch(() => null)
  const bellKinds = async () => {
    await go('/app/zone')
    await click('[data-bell] > button')
    return page.evaluate(() => ({
      kinds: [...document.querySelectorAll('[data-bell-panel] [data-alert]')].map((b) => b.dataset.kind).sort(),
      empty: !!document.querySelector('[data-bell-panel] [data-bell-empty]'),
      dot: !!document.querySelector('[data-bell-dot]'),
    }))
  }

  // =============================================================== 0. before any setting: the wizard is empty, the bell shows all
  await setZone({ version: 7, demo: true, savedAt: 1, data: { role: 'agent', agents: AGENTS, modules: { adQuota: { moves: [], alerts: ALERTS }, team: { plans: {}, messages: [MESSAGE] } } } })
  await go('/app/zone/plan')
  // prompt 48: a short opening comes before question 1, and "מתחילים" opens the wizard
  await click('[data-act="plan-start"]')
  check(`${t}: before any setting, the wizard of an agent with no plan starts empty`, (await fieldValue('[data-plan="wizard"] [data-field="annualIncome"] input')) === '')
  const bell0 = await bellKinds()
  check(`${t}: before any setting, the bell shows the three alerts and the message`, eq(bell0.kinds, ['grant', 'low', 'message', 'out']) && bell0.dot, bell0)
  await go('/app/zone/settings')
  check(`${t}: an agent cannot open the settings: the address leads home`, (await path()) === '/app/zone' && !(await has('[data-settings-screen]')))

  // =============================================================== 1. the screen
  await change((d) => (d.role = 'manager'))
  await go('/app/zone/settings')
  const s = await page.evaluate(() => {
    const root = document.querySelector('[data-settings-screen]')
    if (!root) return null
    const h = (sel) => Math.round(root.querySelector(sel)?.getBoundingClientRect().height ?? 0)
    return {
      soon: !!document.querySelector('[data-soon]'),
      words: root.innerText,
      h1: root.querySelector('h1')?.textContent.trim(),
      cards: [...root.querySelectorAll('[data-settings-card]')].map((c) => [c.dataset.settingsCard, c.querySelector('h2')?.textContent.trim()]),
      demoMarks: [...root.querySelectorAll('[data-settings-card] [data-demo-label]')].map((m) => m.closest('[data-settings-card]').dataset.settingsCard),
      fields: [...root.querySelectorAll('[data-settings-card="defaults"] [data-field]')].map((f) => [f.dataset.field, f.querySelector('label')?.textContent.trim(), f.querySelector('input').value]),
      switches: [...root.querySelectorAll('[data-switch]')].map((b) => [b.dataset.switch, b.getAttribute('role'), b.getAttribute('aria-checked'), b.querySelector('strong').textContent.trim(), b.querySelector('.zs-switch-state').textContent.trim(), Math.round(b.getBoundingClientRect().height)]),
      team: [...root.querySelectorAll('[data-team-list] li')].map((li) => [li.querySelector('strong').textContent.trim(), li.querySelector('[data-role]').textContent.trim()]),
      teamControls: root.querySelectorAll('[data-settings-card="team"] button, [data-settings-card="team"] input, [data-settings-card="team"] a, [data-settings-card="team"] select').length,
      teamWords: root.querySelector('[data-settings-card="team"]').innerText,
      later: root.querySelector('[data-settings-later]')?.innerText ?? '',
      laterControls: root.querySelectorAll('[data-settings-later] button, [data-settings-later] a, [data-settings-later] input').length,
      inputH: h('[data-field="annualIncome"] .zs-input'),
      saveH: h('[data-act="settings-save"]'),
    }
  })
  check(`${t}: /app/zone/settings opens "הגדרות", and it is not a "בקרוב" page`, s?.h1 === 'הגדרות' && !s.soon && !/בקרוב/.test(s.words), s && { h1: s.h1, soon: s.soon })
  check(`${t}: three cards: the plan's starting goals, the bell's alerts, and the team`, eq(s.cards, [['defaults', 'יעדי ברירת מחדל לסוכן חדש'], ['bell', 'התראות בפעמון'], ['team', 'הצוות']]), s.cards)
  check(`${t}: what is kept in the browser carries a demo label`, eq(s.demoMarks, ['defaults', 'bell']) && /דמו/.test(s.words), s.demoMarks)
  check(`${t}: the three starting goals have a written label each, and start empty`, eq(s.fields, [['annualIncome', 'יעד הכנסה שנתי מעמלות', ''], ['avgCommission', 'עמלה ממוצעת לעסקה', ''], ['recruitsPerYear', 'יעד גיוסים שנתי', '']]), s.fields)
  check(`${t}: four switches of the bell, all on, each says what it is and "פועל"`, eq(s.switches.map((x) => x.slice(0, 5)), [['low', 'switch', 'true', 'נשארו מעט מודעות', 'פועל'], ['out', 'switch', 'true', 'המכסה נגמרה', 'פועל'], ['grant', 'switch', 'true', 'הוקצו מודעות', 'פועל'], ['message', 'switch', 'true', 'הודעה מהמשרד', 'פועל']]), s.switches)
  check(`${t}: a switch, a field and the save button are a full finger high (44px at least)`, s.switches.every((x) => x[5] >= 44) && s.inputH >= 44 && s.saveH >= 44, { sw: s.switches.map((x) => x[5]), input: s.inputH, save: s.saveH })
  check(`${t}: the team is listed with each one's role, the four of the demo and the one signed in`, s.team.length === 5 && AGENTS.every((a) => s.team.some((p) => p[0] === a.name)) && s.team.every((p) => p[1] === 'סוכן'), s.team)
  check(`${t}: the team is for reading only: nothing to press, and no phone number`, s.teamControls === 0 && /לקריאה בלבד/.test(s.teamWords) && !/(?:\d[\s\-.]*){7,}/.test(s.teamWords))
  check(`${t}: "מה עוד יהיה כאן" says plainly what waits for a server, with no date and nothing to press`, /מה עוד יהיה כאן/.test(s.later) && /הרשאות/.test(s.later) && /מי מנהל ומי סוכן/.test(s.later) && /התראות לטלפון/.test(s.later) && /שרת/.test(s.later) && !/\d/.test(s.later) && s.laterControls === 0, s.later)
  check(`${t}: the screen does not scroll sideways`, (await sideways()) <= 0, await sideways())
  for (const [name, sel, need] of [
    ['the title', '[data-settings-screen] h1', 3],
    ['the line under it', '.zs-head p', 4.5],
    ['a card title', '.zs-card-head h2', 4.5],
    ['a card line', '.zs-card-head p', 4.5],
    ['the demo label', '.zs-card [data-demo-label]', 4.5],
    ['a field label', '.zs-field label', 4.5],
    ['a field hint', '.zs-field small', 4.5],
    ['a switch name', '.zs-switch-text strong', 4.5],
    ['a switch hint', '.zs-switch-text small', 4.5],
    ['"פועל"', '.zs-switch-state', 4.5],
    ['the note of the bell', '.zs-note', 4.5],
    ['a name in the team', '.zs-team-who strong', 4.5],
    ['a city in the team', '.zs-team-who small', 4.5],
    ['a role in the team', '.zs-team [data-role]', 4.5],
    ['"מה עוד יהיה כאן"', '.zs-later h2', 4.5],
    ['the words of what waits', '.zs-later p', 4.5],
  ]) {
    const c = await contrastOf(page, sel)
    check(`${t}: ${name} reads clearly (${need} to 1 at least)`, c !== null && c >= need, c)
  }
  await shot('1-settings')
  check(`${t}: looking at the screen writes nothing: the data is as it was`, (await zone())?.version === 7 && !(await zone()).data.modules.settings)

  // =============================================================== 2. the starting goals
  await fill('annualIncome', '0')
  await click('[data-act="settings-save"]')
  const bad = await page.evaluate(() => ({ err: document.querySelector('[data-error="annualIncome"]')?.textContent.trim() ?? null, saved: document.querySelector('[data-saved]')?.dataset.saved }))
  check(`${t}: a number that cannot be a goal is refused in plain words, next to its field, and nothing is kept`, !!bad.err && bad.saved === 'no' && !(await zone()).data.modules.settings, bad)
  const cErr = await contrastOf(page, '[data-error="annualIncome"]')
  check(`${t}: the words of the refusal read clearly (4.5 to 1 at least)`, cErr !== null && cErr >= 4.5, cErr)
  await fill('annualIncome', '480000')
  await fill('avgCommission', '24000')
  await fill('recruitsPerYear', '3')
  await click('[data-act="settings-save"]')
  const env1 = await zone()
  const saved1 = await page.evaluate(() => ({ mark: document.querySelector('[data-saved]')?.textContent.trim(), err: document.querySelectorAll('[data-error]').length, value: document.querySelector('[data-field="annualIncome"] input').value }))
  check(`${t}: "שמירה" keeps the three goals and says "נשמר"`, saved1.mark === 'נשמר' && saved1.err === 0 && digits(saved1.value) === '480000' && eq(env1.data.modules.settings?.planDefaults, { annualIncome: 480000, avgCommission: 24000, recruitsPerYear: 3 }), { saved1, kept: env1.data.modules.settings })
  check(`${t}: the data is kept at version 8, marked as demo, and what version 7 held is as it was`, env1.version === 8 && env1.data.modules.settings.demo === true && eq(env1.data.modules.adQuota.alerts, ALERTS) && eq(env1.data.modules.team.messages, [MESSAGE]) && env1.data.modules.plan === undefined && env1.data.role === 'manager', { v: env1.version })
  await shot('2-saved')

  // =============================================================== 3. the switches
  await click('[data-switch="low"]')
  const sw = await page.evaluate(() => ((b) => [b.getAttribute('aria-checked'), b.querySelector('.zs-switch-state').textContent.trim()])(document.querySelector('[data-switch="low"]')))
  const env2 = await zone()
  check(`${t}: a switch that is turned off says "כבוי", and only it changes`, eq(sw, ['false', 'כבוי']) && eq(env2.data.modules.settings.bell, { low: false, out: true, grant: true, message: true }) && eq(env2.data.modules.settings.planDefaults, env1.data.modules.settings.planDefaults), { sw, bell: env2.data.modules.settings.bell })
  const cOff = await contrastOf(page, '[data-switch="low"] .zs-switch-state')
  check(`${t}: "כבוי" reads clearly (4.5 to 1 at least)`, cOff !== null && cOff >= 4.5, cOff)
  await go('/app/zone/settings')
  const again = await page.evaluate(() => ({ income: document.querySelector('[data-field="annualIncome"] input').value, low: document.querySelector('[data-switch="low"]').getAttribute('aria-checked'), out: document.querySelector('[data-switch="out"]').getAttribute('aria-checked') }))
  check(`${t}: after a refresh the goals and the switches are as they were left`, digits(again.income) === '480000' && again.low === 'false' && again.out === 'true', again)

  // =============================================================== 4. what an agent gets
  await change((d) => (d.role = 'agent'))
  await go('/app/zone/plan')
  // prompt 48: a short opening comes before question 1, and "מתחילים" opens the wizard
  await click('[data-act="plan-start"]')
  const w1 = await fieldValue('[data-plan="wizard"] [data-field="annualIncome"] input')
  check(`${t}: the wizard of an agent with no plan starts with the yearly goal that was set`, digits(w1) === '480000', w1)
  await shot('3-wizard')
  await click('[data-act="plan-next"]')
  const w2 = await fieldValue('[data-plan="wizard"] [data-field="avgCommission"] input')
  check(`${t}: the next question starts with the commission that was set`, digits(w2) === '24000', w2)
  await click('[data-act="plan-next"]')
  await click('[data-act="plan-next"]')
  const w4 = await fieldValue('[data-plan="wizard"] [data-field="recruitsPerYear"] input')
  check(`${t}: the last step starts with the recruits that were set`, digits(w4) === '3', w4)
  const bell1 = await bellKinds()
  check(`${t}: the alert that was turned off is not in the bell, the others are`, eq(bell1.kinds, ['grant', 'message', 'out']) && bell1.dot, bell1)
  await shot('4-bell')
  await go('/app/zone/alerts')
  check(`${t}: it was not written off: the screen "התראות" still shows it`, await has('[data-alerts-screen="agent"] [data-alert="t47-low"]'))
  // an agent who already started a plan keeps their own numbers
  await change((d) => (d.modules.plan = { demo: true, step: 0, done: false, inputs: { annualIncome: 700000, avgCommission: null, meetingsPerDeal: 5, showingsPerMeeting: 3, recruitsPerYear: null, workWeeks: 46 }, example: { meetingsPerDeal: true, showingsPerMeeting: true }, updatedAt: 1 }))
  await go('/app/zone/plan')
  const own = await fieldValue('[data-plan="wizard"] [data-field="annualIncome"] input')
  check(`${t}: an agent who already started a plan keeps their own number`, digits(own) === '700000', own)

  // =============================================================== 5. everything off, and a default that is removed
  await change((d) => {
    d.role = 'manager'
    delete d.modules.plan
  })
  await go('/app/zone/settings')
  for (const k of ['out', 'grant', 'message']) await click(`[data-switch="${k}"]`, 300)
  await fill('annualIncome', '')
  await click('[data-act="settings-save"]')
  const env3 = await zone()
  check(`${t}: an emptied field removes its default, and the others stay`, eq(env3.data.modules.settings.planDefaults, { annualIncome: null, avgCommission: 24000, recruitsPerYear: 3 }) && eq(env3.data.modules.settings.bell, { low: false, out: false, grant: false, message: false }), env3.data.modules.settings)
  await change((d) => (d.role = 'agent'))
  const bell2 = await bellKinds()
  check(`${t}: with all four off the bell is empty and has no dot`, bell2.kinds.length === 0 && bell2.empty && !bell2.dot, bell2)
  await go('/app/zone/plan')
  // prompt 48: a short opening comes before question 1, and "מתחילים" opens the wizard
  await click('[data-act="plan-start"]')
  check(`${t}: with the default removed the wizard starts empty again`, (await fieldValue('[data-plan="wizard"] [data-field="annualIncome"] input')) === '')
  const end = await zone()
  check(`${t}: nothing else of the zone changed on the way: the alerts and the message are whole and unread`, eq(end.data.modules.adQuota.alerts, ALERTS) && eq(end.data.modules.team.messages, [MESSAGE]))
  check(`${t}: no errors on the page`, errors.length === 0, errors.slice(0, 2))
  await ctx.close()
}

// =============================================================== the code
const read = (f) => readFileSync(f, 'utf8')
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8' }).trim()
const code = read('src/zone/settings/Settings.tsx')
const schema = read('src/zone/data/schema.ts')
const store = read('src/zone/data/store.ts')
const changed = git(`diff --name-only ${BASE_COMMIT} -- src server`).split('\n').filter(Boolean)
const fresh = git('ls-files --others --exclude-standard -- src server').split('\n').filter(Boolean)
const ALLOWED = ['src/zone/ZoneScreens.tsx', 'src/zone/zoneNav.ts', 'src/zone/settings/Settings.tsx', 'src/zone/data/schema.ts', 'src/zone/data/store.ts', 'src/styles/zone.css', 'src/zone/quota/Bell.tsx']
check('code: only the files of this prompt were changed (and the bell, for the one line that hides a kind); roles.ts, the server and yad2 were not touched', [...changed, ...fresh].every((f) => ALLOWED.includes(f)), [...changed, ...fresh])
check('code: the screen is wired, and the settings are marked as built', /screen\.id === 'settings'\) return <SettingsScreen \/>/.test(read('src/zone/ZoneScreens.tsx')) && /id: 'settings',[\s\S]{0,260}built: true/.test(read('src/zone/zoneNav.ts')))
check('code: the data is version 8, with a step that carries version 7 forward and touches only the settings', /export const SCHEMA_VERSION = 8\b/.test(schema) && /\n  7: \(old\) => \{\n    const modules = \{ \.\.\.\(old\?\.modules \?\? \{\}\) \}\n    if \('settings' in modules\) modules\.settings = normalizeSettings\(modules\.settings\)\n    return \{ \.\.\.old, modules \}/.test(schema))
check('code: the screen keeps nothing by itself: it reads and writes through the one data layer', /zoneActions\.setSettings/.test(code) && /useSettings\(\)/.test(code) && !/localStorage|sessionStorage|fetch\(/.test(code))
check('code: the wizard gets its starting numbers from the data layer, and only when there is no plan', /d\.modules\.plan \?\? startingPlan\(d\.modules\.settings\)/.test(store))
check('code: the bell leaves out a kind that is off', /useSettings\(\)\.bell/.test(read('src/zone/quota/Bell.tsx')) && /\.filter\(\(i\) => show\[i\.kind\]\)/.test(read('src/zone/quota/Bell.tsx')))
check('code: no long dashes in the new words', !/[–—]/.test(code))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await browser.close().catch(() => {})
process.exit(failed ? 1 : 0)
