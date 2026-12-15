// פרומפט 50 - אזור הסוכן: ספריית למידה וקליטה למשרד, חוויית קריאה.
// הבדיקה פותחת את הדמו המקומי בלבד, ולא שולחת שום דבר לשרת. מצבי הלמידה לדוגמה נכתבים רק לאחסון
// של הדפדפן שלה, והם בנויים מנתוני הדוגמה של learnMath.ts עצמו (הקובץ שהפרומפט לא נוגע בו).
// מה נבדק כאן (טלפון ברוחב 390 ביום ובלילה, ומחשב):
//  1. הספרייה: כרטיס "המשך מהמקום שעצרת" מוביל לשיעור הבא שלא הושלם. כשהכול הושלם יש משפט חם
//     במקום הכרטיס, וכשאין קורס יש משפט חם. לכל קורס טבעת התקדמות קטנה במקום "2 / 3".
//  2. מסך שיעור: מחוון "שיעור X מתוך Y", הכפתורים "השיעור הקודם" ו"השיעור הבא" עובדים,
//     והכפתור "סיימתי את השיעור" לא מוסתר מאחורי הסרגל התחתון ברוחב 390, גם אחרי גלילה.
//  3. טיפוגרפיה של קריאה: גודל, רווח בין שורות ורוחב שורה נוחים.
//  4. קליטה למשרד: הצעד הנוכחי מודגש, צעד שהושלם מקבל וי, ובסיום הכרטיס בבית הופך לשורה שקטה.
//     הצעד "להשלים פרופיל" מוביל למסך "הפרופיל שלי". הכפתורים לא מוסתרים ברוחב 390.
//  5. התכנים עדיין מסומנים "דמו" ו"תוכן לדוגמה", ולא נוסף אף קורס.
//  6. אין גלילה הצידה ברוחב 390, ניגודיות טובה ביום ובלילה, ומגע של 44 פיקסלים לפחות.
//  7. הקוד: רק הקבצים של הפרומפט שונו. learnMath.ts, הסכמה, השרת ו-yad2 לא שונו.
// הרצה: node scripts/prompt50-check.mjs [outDir]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const BASE_COMMIT = '29d6a05'
const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_visual/p50-check'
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
const SCHEMA_NOW = Number(readFileSync('src/zone/data/schema.ts', 'utf8').match(/export const SCHEMA_VERSION = (\d+)/)[1])
const L = await import('../src/zone/learn/learnMath.ts')

const seed = L.seedLearning(ME)
const COURSES = L.visibleCourses(seed.courses)
const IDS = COURSES.map((c) => L.lessonsOf(c).map((l) => l.id))
const titleOf = (id) => COURSES.flatMap(L.lessonsOf).find((l) => l.id === id).title
const PLAN = { demo: true, step: 3, done: true, inputs: { annualIncome: 500000, avgCommission: 30000, meetingsPerDeal: 5, showingsPerMeeting: 4, recruitsPerYear: 4, workWeeks: 46 }, example: { meetingsPerDeal: true, showingsPerMeeting: false }, updatedAt: 5 }
const withDone = (ids) => ({ ...seed, done: { ...seed.done, [ME]: ids } })
check('rules: the example of the demo is still two courses of three lessons, all marked as demo', COURSES.length === 2 && IDS.every((l) => l.length === 3) && COURSES.every((c) => c.demo && L.lessonsOf(c).every((l) => l.demo)), IDS)
check('rules: in the example the agent finished the first two lessons of the first course', eq(seed.done[ME], IDS[0].slice(0, 2)))

for (const dev of [
  { name: 'phone', mode: 'day', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { name: 'phone', mode: 'night', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { name: 'desktop', mode: 'day', vp: { width: 1440, height: 900 } },
]) {
  const { mode } = dev
  const phone = dev.name === 'phone'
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
  const go = async (p) => {
    await page.goto(green + p, { waitUntil: 'networkidle0' })
    await wait(450)
  }
  const click = async (sel, ms = 500) => {
    await page.$eval(sel, (b) => b.click())
    await wait(ms)
  }
  const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
  const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null, sel)
  const path = () => page.evaluate(() => location.pathname.replace(/^.*\/green/, '') + location.search)
  const write = (modules) => page.evaluate((e) => localStorage.setItem('nadlanup-zone', JSON.stringify(e)), { version: SCHEMA_NOW, demo: true, savedAt: 1, data: { role: 'agent', agents: [], modules } })
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('nadlanup-zone')).data.modules.learning)
  const heightOf = (sel) => page.evaluate((s) => Math.round(document.querySelector(s)?.getBoundingClientRect().height ?? 0), sel)
  const contrasts = async (list) => {
    for (const [what, sel] of list) {
      const c = await contrastOf(page, sel)
      check(`${t}: ${what} reads well (4.5 at least)`, c !== null && c >= 4.5, c)
    }
  }
  /** is the element really on the screen and on top: inside the window, above the bottom bar, and what a finger meets */
  const reachable = (sel) =>
    page.evaluate((s) => {
      const el = document.querySelector(s)
      if (!el) return { found: false }
      const r = el.getBoundingClientRect()
      const bar = document.querySelector('.zn-bottom')
      const barTop = bar && getComputedStyle(bar).position === 'fixed' ? bar.getBoundingClientRect().top : innerHeight
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return { found: true, inside: r.top >= 0 && r.bottom <= innerHeight + 0.5, clear: r.bottom <= barTop + 0.5, top: !!hit && (hit === el || el.contains(hit)), h: Math.round(r.height) }
    }, sel)
  const ok = (r) => r.found && r.inside && r.clear && r.top

  // =============================================================== the library
  await write({ learning: seed })
  await go('/app/zone/learn')
  const card = () =>
    page.evaluate(() => ((c) => (c ? { lesson: c.dataset.continue, course: c.dataset.continueCourse, tag: c.tagName, href: c.getAttribute('href'), label: c.querySelector('[data-continue-label]')?.textContent.trim(), title: c.querySelector('[data-continue-title]')?.textContent.trim(), where: c.querySelector('[data-continue-where]')?.textContent.replace(/\s+/g, ' ').trim() } : null))(document.querySelector('[data-continue]')))
  const c1 = await card()
  check(`${t}: "המשך מהמקום שעצרת" is at the top and names the next lesson that is not finished`, c1?.lesson === IDS[0][2] && c1.course === COURSES[0].id && c1.label === 'המשך מהמקום שעצרת' && c1.title === titleOf(IDS[0][2]) && c1.where === `${COURSES[0].title}, שיעור 3 מתוך 3` && (await page.evaluate(() => document.querySelector('[data-continue]').getBoundingClientRect().top < document.querySelector('[data-course]').getBoundingClientRect().top)), c1)
  const rings = await page.$$eval('[data-learn-screen="list"] [data-course]', (l) => l.map((c) => ({ id: c.dataset.course, done: +c.querySelector('[data-progress]').dataset.done, total: +c.querySelector('[data-progress]').dataset.total, ring: Math.round(c.querySelector('[data-ring]')?.getBoundingClientRect().width ?? 0), now: c.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow'), words: c.querySelector('[data-ring-words]')?.textContent.replace(/\s+/g, ' ').trim(), inside: c.querySelector('.ln-ring-in')?.textContent.trim(), dry: /\d\s*\/\s*\d/.test(c.textContent), demo: c.querySelector('[data-example]')?.textContent.trim() })))
  check(`${t}: every course has a small ring of progress, with the same numbers as learnMath.ts`, eq(rings.map((r) => [r.id, r.done, r.total, r.now]), COURSES.map((c) => ((p) => [c.id, p.done, p.total, String(p.done)])(L.progressOf(c, seed.done[ME])))) && rings.every((r) => r.ring >= 44 && r.ring <= 64), rings)
  check(`${t}: the ring says the progress in words too, and the bare "2 / 3" is gone`, rings[0].words === '2 מתוך 3 שיעורים הושלמו' && rings[0].inside === '67%' && rings[1].words === '0 מתוך 3 שיעורים הושלמו' && rings[1].inside === '0%' && rings.every((r) => !r.dry), rings)
  check(`${t}: the courses are still marked "דמו", and no course was added`, rings.length === 2 && rings.every((r) => r.demo === 'דמו'))
  await contrasts([
    ['the label of the card', '[data-continue-label]'],
    ['the lesson of the card', '[data-continue-title]'],
    ['the course of the card', '[data-continue-where]'],
    ['"להמשך"', '.ln-continue-go'],
    ['the words of a ring', '[data-ring-words]'],
    ['the number inside a ring', '.ln-ring-in'],
  ])
  check(`${t}: the card is big enough for a finger, and the library does not scroll sideways`, (await heightOf('[data-continue]')) >= 88 && (await heightOf('.ln-continue-go')) >= 44 && (await sideways()) <= 0, await sideways())
  await shot('1-library')
  await click('[data-continue]', 600)
  check(`${t}: a tap on the card opens that lesson`, (await path()) === `/app/zone/learn?course=${COURSES[0].id}&lesson=${IDS[0][2]}` && (await page.evaluate(() => document.querySelector('[data-lesson-view]')?.dataset.lessonView)) === IDS[0][2], await path())

  // a course that was started comes before a course that was not
  await write({ learning: withDone([IDS[1][0]]) })
  await go('/app/zone/learn')
  check(`${t}: the card goes on with the course that was started, not with the first one on the list`, eq(((c) => [c?.lesson, c?.course, c?.label])(await card()), [IDS[1][1], COURSES[1].id, 'המשך מהמקום שעצרת']), await card())
  await write({ learning: withDone([]) })
  await go('/app/zone/learn')
  check(`${t}: with nothing finished yet the card opens the first lesson and says "מתחילים מכאן"`, eq(((c) => [c?.lesson, c?.label])(await card()), [IDS[0][0], 'מתחילים מכאן']), await card())
  await write({ learning: withDone(IDS.flat()) })
  await go('/app/zone/learn')
  const all = await page.evaluate(() => ({ state: document.querySelector('[data-continue]')?.dataset.continue, tag: document.querySelector('[data-continue]')?.tagName, words: document.querySelector('[data-continue]')?.textContent.replace(/\s+/g, ' ').trim(), rings: [...document.querySelectorAll('[data-ring]')].map((r) => r.dataset.full), text: [...document.querySelectorAll('[data-ring-words]')].map((r) => r.textContent.trim()) }))
  check(`${t}: when everything is finished a warm line stands in place of the card, and the rings are full`, all.state === 'done' && all.tag === 'P' && /^כל השיעורים הושלמו\./.test(all.words) && eq(all.rings, ['yes', 'yes']) && eq(all.text, ['3 מתוך 3 שיעורים הושלמו', '3 מתוך 3 שיעורים הושלמו']), all)
  await contrasts([['the warm line', '[data-continue="done"]']])
  check(`${t}: the finished library does not scroll sideways`, (await sideways()) <= 0)
  await shot('2-library-done')
  await write({ learning: { ...seed, courses: seed.courses.map((c) => ({ ...c, hidden: true })) } })
  await go('/app/zone/learn')
  check(`${t}: with no course to show there is a warm line, and no card`, /^עוד אין קורסים להצגה\./.test((await text('[data-learn-empty]')) ?? '') && !(await has('[data-continue]')) && !(await has('[data-course]')) && (await sideways()) <= 0)

  // =============================================================== a lesson
  await write({ learning: seed })
  await go(`/app/zone/learn?course=${COURSES[0].id}&lesson=${IDS[0][1]}`)
  const pos = () => page.evaluate(() => ((p) => (p ? { at: +p.dataset.at, of: +p.dataset.of, words: p.querySelector('p').textContent.replace(/\s+/g, ' ').trim(), now: p.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'), aboveTitle: p.getBoundingClientRect().top < document.querySelector('[data-lesson-view] h1').getBoundingClientRect().top } : null))(document.querySelector('[data-lesson-pos]')))
  check(`${t}: the lesson opens with "שיעור 2 מתוך 3" and its bar, above the title`, eq(await pos(), { at: 2, of: 3, words: 'שיעור 2 מתוך 3', now: '2', aboveTitle: true }), await pos())
  const pager = () => page.evaluate(() => ['lesson-prev', 'lesson-next'].map((a) => ((el) => (el ? [el.querySelector('small').textContent.trim(), el.querySelector('strong').textContent.trim(), Math.round(el.getBoundingClientRect().height)] : null))(document.querySelector(`[data-lesson-pager] [data-act="${a}"]`))))
  const pg = await pager()
  check(`${t}: at the bottom: "השיעור הקודם" and "השיעור הבא", each with the name of its lesson`, eq(pg.map((x) => x?.slice(0, 2)), [['השיעור הקודם', titleOf(IDS[0][0])], ['השיעור הבא', titleOf(IDS[0][2])]]) && pg.every((x) => x[2] >= 56) && (await page.evaluate(() => document.querySelector('[data-lesson-pager]').getBoundingClientRect().top > document.querySelector('[data-lesson-text]').getBoundingClientRect().bottom)), pg)
  const read = await page.evaluate(() => ((p) => ({ size: parseFloat(getComputedStyle(p).fontSize), lh: parseFloat(getComputedStyle(p).lineHeight) / parseFloat(getComputedStyle(p).fontSize), em: p.getBoundingClientRect().width / parseFloat(getComputedStyle(p).fontSize), n: document.querySelectorAll('[data-lesson-text] p').length }))(document.querySelector('[data-lesson-text] p')))
  check(`${t}: the text is set for reading: 18 pixels at least, airy lines, and a line that is not too long`, read.size >= 18 && read.lh >= 1.7 && read.lh <= 1.9 && read.em <= 34.5 && read.em >= 14 && read.n >= 1, read)
  check(`${t}: the lesson is still marked "תוכן לדוגמה", and "סרטון יגיע בהמשך" stays`, (await text('[data-lesson-view] [data-example]')) === 'תוכן לדוגמה' && (await text('[data-video-later]')) === L.VIDEO_LATER)
  await contrasts([
    ['"שיעור 2 מתוך 3"', '[data-lesson-pos] p'],
    ['the text of the lesson', '[data-lesson-text] p'],
    ['the name of the lesson before', '[data-act="lesson-prev"] strong'],
    ['"השיעור הקודם"', '[data-act="lesson-prev"] small'],
  ])
  check(`${t}: the lesson does not scroll sideways`, (await sideways()) <= 0, await sideways())
  await shot('3-lesson')
  await click('[data-act="lesson-next"]', 600)
  check(`${t}: "השיעור הבא" opens the next lesson: "שיעור 3 מתוך 3", with no next after the last`, (await path()) === `/app/zone/learn?course=${COURSES[0].id}&lesson=${IDS[0][2]}` && (await pos())?.words === 'שיעור 3 מתוך 3' && !(await has('[data-act="lesson-next"]')) && (await has('[data-act="lesson-prev"]')))
  await click('[data-act="lesson-prev"]', 600)
  await click('[data-act="lesson-prev"]', 600)
  check(`${t}: "השיעור הקודם" goes back lesson by lesson, and the first lesson has no "קודם"`, (await path()) === `/app/zone/learn?course=${COURSES[0].id}&lesson=${IDS[0][0]}` && (await pos())?.words === 'שיעור 1 מתוך 3' && !(await has('[data-act="lesson-prev"]')) && (await has('[data-act="lesson-next"]')))
  check(`${t}: moving between lessons marks nothing by itself`, eq((await kept()).done[ME], seed.done[ME]))

  // the button of a lesson that is not finished
  await go(`/app/zone/learn?course=${COURSES[0].id}&lesson=${IDS[0][2]}`)
  const b0 = await reachable('[data-act="lesson-done"]')
  check(`${t}: "סיימתי את השיעור" is on the screen as the lesson opens: not under the bottom bar, and a finger meets it`, ok(b0) && b0.h >= 48 && (await text('[data-act="lesson-done"]')) === 'סיימתי את השיעור', b0)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await wait(400)
  const b1 = await reachable('[data-act="lesson-done"]')
  check(`${t}: at the end of the page it is still clear of the bottom bar`, ok(b1), b1)
  if (phone) {
    // a short window, as with a keyboard or a small phone: the button holds above the bar while the text is read
    await page.setViewport({ ...dev.vp, height: 560 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await wait(500)
    const b2 = await reachable('[data-act="lesson-done"]')
    check(`${t}: in a short window the button holds above the bottom bar, and is not hidden behind it`, ok(b2) && (await page.evaluate(() => getComputedStyle(document.querySelector('[data-finish-hold]')).position)) === 'sticky', b2)
    check(`${t}: the short window does not scroll sideways`, (await sideways()) <= 0)
    await shot('4-lesson-short')
    await page.setViewport(dev.vp)
    await wait(400)
  }
  await click('[data-act="lesson-done"]', 600)
  check(`${t}: a tap marks the lesson, and it is kept`, (await text('[data-lesson-done] p')) === 'השיעור הושלם' && eq((await kept()).done[ME], IDS[0]) && !(await has('[data-act="lesson-done"]')))
  const u = await reachable('[data-act="lesson-undo"]')
  check(`${t}: "ביטול הסימון" is in reach too`, u.found && u.clear && u.h >= 44, u)
  await go('/app/zone/learn')
  check(`${t}: back in the library the first course is full, and the card moves on to the second course`, eq(((c) => [c?.lesson, c?.course])(await card()), [IDS[1][0], COURSES[1].id]) && (await page.$eval(`[data-course="${COURSES[0].id}"] [data-ring]`, (r) => r.dataset.full)) === 'yes')

  // =============================================================== "קליטה למשרד"
  const steps = () => page.evaluate(() => ((c) => (c ? { state: c.dataset.onboarding, n: +c.dataset.doneCount, steps: [...c.querySelectorAll('[data-step]')].map((s) => [s.dataset.step, s.dataset.done, s.dataset.current, s.getAttribute('aria-current'), s.querySelector('[data-step-now]')?.textContent.trim() ?? null, !!s.querySelector('.ln-mark svg')]) } : null))(document.querySelector('[data-onboarding]')))
  await write({ learning: { ...seed, profileDone: {}, done: {} } })
  await go('/app/zone/onboarding')
  const s0 = await steps()
  check(`${t}: with nothing done the first step is the one to do now, and only it is marked`, s0?.state === 'open' && s0.n === 0 && eq(s0.steps, [['profile', 'no', 'yes', 'step', 'הצעד הבא', false], ['plan', 'no', 'no', null, null, false], ['lessons', 'no', 'no', null, null, false]]), s0)
  const look = await page.evaluate(() => ['profile', 'plan'].map((id) => ((s) => [parseFloat(getComputedStyle(s).borderTopWidth), getComputedStyle(s).backgroundColor])(document.querySelector(`[data-step="${id}"]`))))
  check(`${t}: the step to do now stands out from a step that waits`, look[0][0] > look[1][0] && look[0][1] !== look[1][1], look)
  for (const sel of ['[data-step="profile"] [data-act="step-go"]', '[data-step="profile"] [data-act="profile-done"]', '[data-step="lessons"] [data-act="step-go"]']) {
    await page.$eval(sel, (el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await wait(250)
    const r = await reachable(sel)
    check(`${t}: ${sel.includes('profile-done') ? '"סיימתי"' : sel.includes('lessons') ? 'the link of the last step' : 'the link of the first step'} is not hidden: inside the window, clear of the bottom bar, 44 at least`, ok(r) && r.h >= 44, r)
  }
  await contrasts([
    ['"הצעד הבא"', '[data-step-now]'],
    ['the name of the step to do now', '[data-step][data-current="yes"] strong'],
    ['the words of the step to do now', '[data-step][data-current="yes"] [data-step-state]'],
    ['the name of a step that waits', '[data-step="plan"] strong'],
  ])
  check(`${t}: the three steps do not scroll sideways`, (await sideways()) <= 0, await sideways())
  await shot('5-onboarding')
  await click('[data-step="profile"] [data-act="step-go"]', 700)
  check(`${t}: "להשלים פרופיל" opens the screen "הפרופיל שלי"`, (await path()) === '/app/zone/profile', await path())
  await go('/app/zone/onboarding')
  await click('[data-act="profile-done"]', 600)
  const s1 = await steps()
  check(`${t}: after "סיימתי" the first step gets its calm mark, and the next step is the one to do now`, s1.n === 1 && eq(s1.steps, [['profile', 'yes', 'no', null, null, true], ['plan', 'no', 'yes', 'step', 'הצעד הבא', false], ['lessons', 'no', 'no', null, null, false]]), s1)
  await contrasts([
    ['"הושלם" on a finished step', '[data-step][data-done="yes"] [data-step-state]'],
    ['the name of a finished step', '[data-step][data-done="yes"] strong'],
  ])
  await shot('6-onboarding-step2')
  await write({ plan: PLAN, learning: seed })
  await go('/app/zone')
  check(`${t}: with all three done the card on the home is one quiet line`, (await page.evaluate(() => ((c) => [c?.tagName, c?.dataset.onboarding, c?.textContent.trim()])(document.querySelector('[data-onboarding]')))).join() === 'P,complete,הקליטה הושלמה' && !(await has('[data-step]')))
  await go('/app/zone/onboarding')
  const s2 = await steps()
  check(`${t}: on its own screen the three steps stay, all with their mark and none "הצעד הבא"`, s2.state === 'complete' && s2.n === 3 && s2.steps.every((s) => s[1] === 'yes' && s[2] === 'no' && s[4] === null && s[5]), s2)
  check(`${t}: no error in the console`, errors.length === 0, errors.slice(0, 3))
  await ctx.close()
}

// =============================================================== the code
const read = (f) => readFileSync(f, 'utf8')
const git = (c) => execSync(`git ${c}`, { encoding: 'utf8' }).trim()
const learn = read('src/zone/learn/Learn.tsx')
const css = read('src/styles/zone-learn.css')
const changed = git(`diff --name-only ${BASE_COMMIT} 43da73e -- src server`).split('\n').filter(Boolean)
const fresh = git(`diff --name-only --diff-filter=A ${BASE_COMMIT} 43da73e -- src server`).split('\n').filter(Boolean)
const ALLOWED = ['src/zone/learn/Learn.tsx', 'src/zone/learn/Content.tsx', 'src/styles/zone-learn.css']
check('code: only the files of this prompt were changed; learnMath.ts, the data, the server and yad2 were not touched', [...changed, ...fresh].every((x) => ALLOWED.includes(x)), [...changed, ...fresh])
check('code: the version of the data did not move', SCHEMA_NOW === 8)
check('code: where to go on from is worked out from what the screen already has, and keeps nothing', /function nextUp\(courses: Course\[\], mine: string\[\]\)/.test(learn) && !/function nextUp[\s\S]{0,900}(zoneActions|localStorage)/.test(learn) && !/function ContinueCard[\s\S]{0,1800}(zoneActions|localStorage)/.test(learn))
check('code: the numbers of progress still come from learnMath.ts', /progressOf\(c, mine\)/.test(learn) && /<ProgressRing done=\{p\.done\} total=\{p\.total\} percent=\{p\.percent\}/.test(learn))
check('code: the words of the tags did not change: "דמו", "תוכן לדוגמה" and "חובה לקליטה"', /\{course \? 'דמו' : 'תוכן לדוגמה'\}/.test(learn) && /חובה לקליטה/.test(learn))
check('code: nothing is sent and no link leads out of the site', !/fetch\(|XMLHttpRequest|sendBeacon|https?:\/\//.test(learn))
check('code: no long dashes in the screen', !/[–—]/.test(learn))
check('code: the new motion is switched off for whoever asks for less of it', /prefers-reduced-motion: reduce[\s\S]*\.ln-continue,\s*\.ln-ring-fill/.test(css))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await browser.close().catch(() => {})
process.exit(failed ? 1 : 0)
