// Prompt 23 (Itzik 3.12.2026): the library of "למידה" in the agent zone, and the three steps of a new agent.
// On a computer and on a phone (390px), by day and by night:
// 1. "למידה" for the agent: the courses with how many lessons and how many were finished (the big number), the
//    chapters and lessons in order, "חובה לקליטה", an open lesson (a title and a short text, "סרטון יגיע בהמשך", no
//    player, no link, no file, no certificate), "סיימתי את השיעור" and taking it back.
// 2. the three steps on the home: profile ("סיימתי" on the step), the plan (a saved plan), the lessons that are
//    "חובה לקליטה" (done when none can be seen), "הקליטה הושלמה" when all are done, and no tile of "קליטה למשרד".
// 3. "ניהול תוכן" for a manager: add and edit a course, a chapter and a lesson (a phone number is refused),
//    "חובה לקליטה", hiding (never deleting), and every agent with the three steps only.
// 4. the bell of prompt 22 as it was: the dot, "קראתי" and the card of a manager's message. No new alerts.
// 5. kept through src/zone/data/store.ts only, version 7, with a step from version 6 that keeps what was there.
// Usage: node scripts/prompt23-check.mjs [outDir]     (BASE_GREEN overrides the address)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
// the version of the zone's data is read from the code, so this check does not break when the version is raised
const SCHEMA_NOW = Number((await import('node:fs')).readFileSync(new URL('../src/zone/data/schema.ts', import.meta.url), 'utf8').match(/export const SCHEMA_VERSION = (\d+)/)[1])

const L = await import('../src/zone/learn/learnMath.ts')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-23'
mkdirSync(out, { recursive: true })
const browser = await puppeteer.launch({ executablePath: (await import('./chrome-path.mjs')).CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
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
const AGENTS = [
  { id: 'demo-a1', name: 'נועם שגיא', city: 'נתניה', role: 'agent', demo: true },
  { id: 'demo-a2', name: 'טל אברהמי', city: 'חיפה', role: 'agent', demo: true },
  { id: 'demo-a3', name: 'עדי מזרחי', city: 'ראשון לציון', role: 'agent', demo: true },
  { id: 'demo-a4', name: 'שחר לוין', city: 'באר שבע', role: 'agent', demo: true },
]
const IDS = [ME, ...AGENTS.map((a) => a.id)]
const PHONE = '052-1234567'
const PLAN = { demo: true, step: 3, done: true, inputs: { annualIncome: 500000, avgCommission: 30000, meetingsPerDeal: 5, showingsPerMeeting: 4, recruitsPerYear: 4, workWeeks: 46 }, example: { meetingsPerDeal: true, showingsPerMeeting: false }, updatedAt: 5 }
const pad = (n) => String(n).padStart(2, '0')
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const TODAY = keyOf(new Date())

// ============================================================ the rules, with no browser
{
  const seed = L.seedLearning(ME)
  const c1 = () => seed.courses[0]
  const prog = (data, id = ME, i = 0) => ((p) => [p.done, p.total])(L.progressOf(L.visibleCourses(data.courses)[i], data.done[id] ?? []))
  check('rules: the example has two courses, each with one chapter of three short lessons, and two lessons are "חובה לקליטה"', seed.courses.length === 2 && seed.courses.every((c) => c.demo && !c.hidden && c.chapters.length === 1 && c.chapters[0].lessons.length === 3) && eq(L.mandatoryLessons(seed.courses).map((l) => l.id), ['demo-l1', 'demo-l2']))
  const all = seed.courses.flatMap(L.lessonsOf)
  check('rules: every lesson of the example is marked as example content, is short, and carries no phone number', all.length === 6 && all.every((l) => l.demo === true && l.text.length > 40 && l.text.length <= L.TEXT_MAX && l.title.length <= L.TITLE_MAX && !L.hasPhone(l.text) && !L.hasPhone(l.title)))
  const words = seed.courses.map((c) => c.title + ' ' + c.chapters.map((ch) => ch.title + ' ' + ch.lessons.map((l) => l.title + ' ' + l.text).join(' ')).join(' ')).join(' ')
  check('rules: the example texts invent no law, no contract, no legal advice, no price, no hours and no lecturer', !/חוק|הסכם|משפט|עורך דין|עו"ד|₪|ש"ח|שקל|מחיר|שעות|מרצה|מרצים|תעודה|רישיון/.test(words), words.match(/חוק|הסכם|משפט|עורך דין|עו"ד|₪|ש"ח|שקל|מחיר|שעות|מרצה|מרצים|תעודה|רישיון/)?.[0])
  check('rules: the example texts give no sum of money: no figure stands next to a word of money', !/\d[\d,.]*\s*(₪|ש"ח|שקל|אחוז|%)/.test(words) && !/(עמלה|מחיר)[^.]*\d/.test(words))
  check('rules: no dashes in the example texts', !/[–—]/.test(words))
  check('rules: progress is finished lessons out of all the lessons of the course: 2 of 3 for the agent of the demo', eq(prog(seed), [2, 3]) && eq(prog(seed, ME, 1), [0, 3]) && L.progressOf(c1(), ['demo-l1', 'demo-l2', 'demo-l3']).percent === 100 && L.progressOf(c1(), []).percent === 0)
  const marked = L.setLessonDone(seed, ME, 'demo-l3', true)
  const unmarked = L.setLessonDone(marked, ME, 'demo-l3', false)
  check('rules: "סיימתי את השיעור" adds the lesson once, and taking it back removes it', eq(prog(marked), [3, 3]) && L.setLessonDone(marked, ME, 'demo-l3', true) === marked && eq(prog(unmarked), [2, 3]) && eq(unmarked.done[ME], ['demo-l1', 'demo-l2']) && eq(unmarked.done['demo-a1'], seed.done['demo-a1']))
  const hid3 = L.setLessonHidden(seed, 'demo-l3', true)
  const hid1 = L.setLessonHidden(seed, 'demo-l1', true)
  check('rules: a hidden lesson is not counted, finished or not, and it is not handed to the agent', eq(prog(hid3), [2, 2]) && eq(prog(hid1), [1, 2]) && eq(L.lessonsOf(L.visibleCourses(hid3.courses)[0]).map((l) => l.id), ['demo-l1', 'demo-l2']) && L.findLesson(hid3.courses, 'demo-l3') === null && L.setLessonDone(hid3, ME, 'demo-l3', true) === null)
  check('rules: hiding deletes nothing: the lesson, its text and what agents marked are kept, and it can be shown again', hid1.courses[0].chapters[0].lessons.length === 3 && eq(hid1.done, seed.done) && eq(prog(L.setLessonHidden(hid1, 'demo-l1', false)), [2, 3]))
  const hidC = L.setCourseHidden(seed, 'demo-c1', true)
  check('rules: a hidden course is not handed to the agent, and its lessons are not "חובה לקליטה" for anyone while it is hidden', eq(L.visibleCourses(hidC.courses).map((c) => c.id), ['demo-c2']) && hidC.courses.length === 2 && L.mandatoryLessons(hidC.courses).length === 0 && L.findLesson(hidC.courses, 'demo-l1') === null)

  // the three steps
  const on = (data, id, plan) => L.onboardingOf(data, id, plan)
  const steps = (o) => o.steps.map((s) => (s.done ? 1 : 0)).join('')
  check('rules: the three steps are profile, plan and the lessons that are "חובה לקליטה", in this order', eq(L.STEP_IDS, ['profile', 'plan', 'lessons']) && eq(on(seed, ME, false).steps.map((s) => s.id), ['profile', 'plan', 'lessons']))
  check('rules: the profile step is done only by "סיימתי" on the step', steps(on({ ...seed, profileDone: {} }, ME, true)) === '011' && steps(on(L.setProfileDone({ ...seed, profileDone: {} }, ME), ME, true)) === '111' && L.setProfileDone(seed, '') === null)
  check('rules: the plan step is done when the agent has a saved plan, and only then', steps(on(seed, ME, false)) === '101' && steps(on(seed, ME, true)) === '111' && on(seed, ME, true).complete === true && on(seed, ME, false).complete === false)
  check('rules: the lessons step is done when every lesson that is "חובה לקליטה" and can be seen was finished', steps(on(L.setLessonDone(seed, ME, 'demo-l2', false), ME, true)) === '110' && eq(on(L.setLessonDone(seed, ME, 'demo-l2', false), ME, true).mandatory, { total: 2, done: 1 }) && steps(on(L.setLessonHidden(L.setLessonDone(seed, ME, 'demo-l2', false), 'demo-l2', true), ME, true)) === '111')
  const none = L.setMandatory(L.setMandatory(seed, 'demo-l1', false), 'demo-l2', false)
  check('rules: with no lesson that is "חובה לקליטה" to see, the lessons step is done', L.mandatoryLessons(none.courses).length === 0 && steps(on({ ...none, done: {} }, ME, false)) === '101' && steps(on({ ...hidC, done: {} }, ME, false)) === '101')
  const state = IDS.map((id) => L.forManager(on(seed, id, id !== ME && id !== 'demo-a4')))
  check('rules: in the example the agent of the demo finished the profile and the lessons, three agents finished everything, and one did not', eq(state.map((s) => s.doneCount), [2, 3, 3, 3, 1]) && eq(state[0].open, ['plan']) && eq(state[4].open, ['plan', 'lessons']) && L.forManager(on(seed, ME, true)).complete === true)
  check('rules: what a manager is handed about an agent is how many steps are done and which are open, and nothing else', eq(Object.keys(state[1]).sort(), ['complete', 'doneCount', 'open', 'total']) && !JSON.stringify(state).includes('demo-l'))

  // the manager's changes
  const ids = { n: 0 }
  const nid = () => `t${(ids.n += 1)}`
  const withCourse = L.saveCourse(seed, { title: '  קורס   חדש ' }, nid(), false)
  const cid = withCourse.courses[2].id
  const withChapter = L.saveChapter(withCourse, { courseId: cid, title: 'פרק א' }, nid())
  const chid = withChapter.courses[2].chapters[0].id
  const withLesson = L.saveLesson(withChapter, { courseId: cid, chapterId: chid, title: 'שיעור א', text: 'טקסט קצר\n\nועוד שורה' }, nid(), false)
  const les = withLesson.courses[2].chapters[0].lessons[0]
  check('rules: a manager adds a course, a chapter and a lesson: the names are cleaned, and a new lesson is not "חובה לקליטה" and not hidden', withCourse.courses[2].title === 'קורס חדש' && withChapter.courses[2].chapters[0].title === 'פרק א' && eq([les.title, les.mandatory, les.hidden, les.demo], ['שיעור א', false, false, false]) && /\n\n/.test(les.text))
  check('rules: a name and a text can be changed, and the lesson keeps its marks', ((d) => d.courses[0].chapters[0].lessons[0].title === 'שם אחר' && d.courses[0].chapters[0].lessons[0].mandatory === true && d.courses[0].chapters[0].lessons[0].text === 'טקסט אחר')(L.saveLesson(seed, { courseId: 'demo-c1', chapterId: 'demo-c1-p1', id: 'demo-l1', title: 'שם אחר', text: 'טקסט אחר' }, nid(), true)) && L.saveCourse(seed, { id: 'demo-c1', title: 'שם קורס' }, nid(), true).courses[0].title === 'שם קורס' && L.saveChapter(seed, { courseId: 'demo-c1', id: 'demo-c1-p1', title: 'שם פרק' }, nid()).courses[0].chapters[0].title === 'שם פרק')
  check('rules: a phone number is refused in a name and in a text, written in any way', [PHONE, '0521234567', '052 123 45 67', '+972-52-1234567', '(052) 1234567'].every((p) => L.titleError('שם ' + p) !== null && L.textError('טקסט ' + p) !== null && L.saveLesson(withChapter, { courseId: cid, chapterId: chid, title: 'שיעור', text: 'להתקשר ' + p }, nid(), false) === null && L.saveCourse(seed, { title: p }, nid(), false) === null && L.saveChapter(seed, { courseId: 'demo-c1', title: 'פרק ' + p }, nid()) === null) && L.textError('3 צעדים, 12 שיעורים, שנת 2026') === null)
  check('rules: an empty name, an empty text, and a name or a text that is too long are refused', L.titleError('   ') !== null && L.textError('') !== null && L.titleError('א'.repeat(L.TITLE_MAX + 1)) !== null && L.titleError('א'.repeat(L.TITLE_MAX)) === null && L.textError('א'.repeat(L.TEXT_MAX + 1)) !== null && L.saveLesson(seed, { courseId: 'demo-c1', chapterId: 'no-such', title: 'א', text: 'ב' }, nid(), false) === null)
  check('rules: "חובה לקליטה" goes on and off, on a lesson that exists only', L.mandatoryLessons(L.setMandatory(seed, 'demo-l3', true).courses).length === 3 && L.mandatoryLessons(L.setMandatory(seed, 'demo-l1', false).courses).length === 1 && L.setMandatory(seed, 'no-such', true) === null && L.setLessonHidden(seed, 'no-such', true) === null && L.setCourseHidden(seed, 'no-such', true) === null)
  check('rules: kept data that cannot be read is not a library, and good data comes back as it is', L.normalizeLearning('junk') === null && L.normalizeLearning(null) === null && eq(L.normalizeLearning(JSON.parse(JSON.stringify(withLesson))), withLesson))
}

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

for (const dev of [
  { name: 'desktop', vp: { width: 1440, height: 900 } },
  { name: 'phone', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
]) {
  const d = dev.name
  for (const mode of ['day', 'night']) {
    const t = `${d} ${mode}`
    const page = await browser.newPage()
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
    /** a picture of the screen, with `sel` right under the zone's header when it is given */
    const shot = async (name, sel) => {
      await page.evaluate((s) => {
        const el = s && document.querySelector(s)
        const top = document.querySelector('.zn-top')?.getBoundingClientRect().height ?? 0
        window.scrollTo(0, el ? Math.max(0, el.getBoundingClientRect().top + scrollY - top - 14) : 0)
      }, sel ?? null)
      await wait(350)
      await page.screenshot({ path: `${out}/${d}-${mode}-${name}.png` })
    }
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const path = () => page.evaluate(() => (location.pathname + location.search).replace(/^.*\/green/, ''))
    const go = async (p) => {
      await page.goto(green + p, { waitUntil: 'networkidle0' })
      await wait(450)
    }
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('nadlanup-zone') ?? 'null'))
    const write = (env) => page.evaluate((e) => localStorage.setItem('nadlanup-zone', JSON.stringify(e)), env)
    const clean = () => page.evaluate(() => localStorage.removeItem('nadlanup-zone'))
    const click = async (sel, ms = 420) => {
      await page.$eval(sel, (b) => b.click())
      await wait(ms)
    }
    const has = (sel) => page.evaluate((s) => !!document.querySelector(s), sel)
    const count = (sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel)
    const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null, sel)
    const learning = async () => (await stored())?.data?.modules?.learning ?? null
    const asRole = (role) => click(`[data-role-switch] button[data-role="${role}"]`, 600)
    const view = () => page.evaluate(() => document.querySelector('[data-learn-screen]')?.dataset.learnScreen ?? null)
    /** every course on the agent's list: its id, its numbers as data and as the words on the screen */
    const courses = () => page.$$eval('[data-learn-screen="list"] [data-course]', (l) => l.map((c) => ({ id: c.dataset.course, title: c.querySelector('strong').textContent.trim(), lessons: c.querySelector('small').textContent.replace(/\s+/g, ' ').trim(), done: +c.querySelector('[data-progress]').dataset.done, total: +c.querySelector('[data-progress]').dataset.total, big: c.querySelector('.ln-prog-num').textContent.replace(/\s+/g, ' ').trim(), demo: !!c.querySelector('[data-example]'), bar: +c.querySelector('[role="progressbar"]').getAttribute('aria-valuenow') })))
    const lessons = () => page.$$eval('[data-course-view] [data-lesson]', (l) => l.map((a) => ({ id: a.dataset.lesson, done: a.dataset.done, must: !!a.querySelector('[data-must]'), title: a.querySelector('strong').textContent.trim() })))
    const courseProg = () => page.evaluate(() => ((p) => (p ? [+p.dataset.done, +p.dataset.total] : null))(document.querySelector('[data-course-view] [data-progress]')))
    /** the card of the three steps, on the home or on its own screen */
    const card = () =>
      page.evaluate(() => {
        const c = document.querySelector('[data-onboarding]')
        if (!c) return null
        return { state: c.dataset.onboarding, n: +c.dataset.doneCount, tag: c.tagName, title: c.querySelector('h1, h2')?.textContent.trim() ?? c.textContent.trim(), count: c.querySelector('[data-onb-count]')?.textContent.replace(/\s+/g, ' ').trim() ?? null, steps: [...c.querySelectorAll('[data-step]')].map((s) => ({ id: s.dataset.step, done: s.dataset.done, label: s.querySelector('strong').textContent.trim(), state: s.querySelector('[data-step-state]').textContent.replace(/\s+/g, ' ').trim(), to: s.querySelector('[data-act="step-go"]').pathname.replace(/^.*\/green/, ''), btn: s.querySelector('[data-act="profile-done"]')?.textContent.trim() ?? null })) }
      })
    const doneOf = (c) => c?.steps.map((s) => (s.done === 'yes' ? 1 : 0)).join('')
    /** the managers' list of agents: the steps, and the whole text of each line */
    const rows = () => page.$$eval('[data-content="agents"] [data-agent]', (l) => l.map((r) => ({ id: r.dataset.agent, n: +r.dataset.doneCount, complete: r.dataset.complete, name: r.querySelector('strong').textContent.trim(), demo: !!r.querySelector('[data-demo-agent]'), count: r.querySelector('[data-agent-count] bdi').textContent.replace(/\s+/g, ' ').trim(), open: [...r.querySelectorAll('[data-open-step]')].map((s) => s.dataset.openStep), all: r.textContent.replace(/\s+/g, '') })))
    const mLesson = (id) => page.evaluate((i) => ((l) => (l ? { must: l.dataset.mandatory, hidden: l.dataset.hidden, mustSwitch: l.querySelector('[data-act="lesson-must"]').getAttribute('aria-checked'), showSwitch: l.querySelector('[data-act="lesson-show"]').getAttribute('aria-checked'), tags: [...l.querySelectorAll('.ln-tag')].map((x) => x.textContent.trim()) } : null))(document.querySelector(`[data-m-lesson="${i}"]`)), id)
    /** writes into a field of the form the way a person does: the value, and the events the page listens to */
    const fill = async (name, value) => {
      await page.$eval(
        `[data-content="form"] [data-f="${name}"]`,
        (el, v) => {
          Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, v)
          el.dispatchEvent(new Event('input', { bubbles: true }))
          el.dispatchEvent(new Event('change', { bubbles: true }))
        },
        value,
      )
      await wait(160)
    }
    const formOpen = () => has('[data-content="form"]')
    const save = () => click('[data-act="content-save"]', 600)
    const bell = () => page.evaluate(() => ((b) => ({ unread: Number(b?.dataset.unread ?? -1), dot: !!b?.querySelector('[data-bell-dot]'), open: b?.getAttribute('aria-expanded') }))(document.querySelector('.zn-top [data-act="zone-alerts"]')))
    const panel = () => page.evaluate(() => ((p) => (p ? { items: [...p.querySelectorAll('[data-alert]')].map((b) => ({ kind: b.dataset.kind, read: b.dataset.read, title: b.querySelector('strong').textContent.trim() })), all: p.textContent } : null))(document.querySelector('[data-bell-panel]')))
    const ltr = (root) => page.$$eval(`${root} bdi`, (l) => l.length > 0 && l.every((b) => b.dir === 'ltr' && getComputedStyle(b).direction === 'ltr'))
    const tall = (sel, min = 44) => page.$$eval(sel, (l, m) => l.length > 0 && l.every((e) => e.getBoundingClientRect().height >= m), min)
    const contrasts = async (list) => {
      for (const [name, sel, need] of list) {
        const c = await contrastOf(page, sel)
        check(`${t}: ${name} reads clearly (${need} to 1 at least)`, c !== null && c >= need, c)
      }
    }

    // =============================================================== 1. the home of the clean demo: the three steps
    await go('/app/zone')
    const h0 = await card()
    check(`${t}: the home of the clean demo has the card "קליטה למשרד" with exactly three steps, in order`, h0?.tag === 'SECTION' && h0.title === 'קליטה למשרד' && eq(h0.steps.map((s) => s.id), ['profile', 'plan', 'lessons']) && eq(h0.steps.map((s) => s.label), ['להשלים פרופיל', 'לבנות את התוכנית העסקית', 'לצפות בשיעורי החובה']), h0)
    check(`${t}: it shows what is done: 2 of 3, the profile and the lessons done, the plan open (no plan was saved yet)`, h0?.state === 'open' && h0.n === 2 && h0.count === '2 / 3' && doneOf(h0) === '101' && h0.steps[0].state === 'הושלם' && h0.steps[2].state === 'הושלם' && /תוכנית שמורה/.test(h0.steps[1].state), h0?.steps)
    check(`${t}: each step leads to the screen that exists: the profile of the header, "התוכנית שלי" and "למידה"`, eq(h0?.steps.map((s) => s.to), ['/app/zone/profile', '/app/zone/plan', '/app/zone/learn']) && (await page.$eval('.zn-top [data-act="zone-profile"]', (a) => a.pathname.replace(/^.*\/green/, ''))) === '/app/zone/profile')
    check(`${t}: the card took the place of the tile: no tile of "קליטה למשרד", and "למידה" is marked "פתוח"`, !(await has('[data-tile="onboarding"]')) && (await text('[data-tile="learn"] .zn-chip')) === 'פתוח' && (await count('[data-zone-home] [data-onboarding]')) === 1)
    check(`${t}: the home does not scroll sideways, and the numbers of the card are written left to right`, (await sideways()) <= 0 && (await ltr('[data-onboarding]')))
    await contrasts([
      ['the title of the card', '[data-onboarding] h2', 4.5],
      ['the count of the card', '[data-onboarding] [data-onb-count]', 4.5],
      ['the name of a step', '[data-onboarding] [data-step] strong', 4.5],
      ['"הושלם" on a step', '[data-onboarding] [data-step][data-done="yes"] [data-step-state]', 4.5],
      ['the words of an open step', '[data-onboarding] [data-step][data-done="no"] [data-step-state]', 4.5],
      ['the link of a step', '[data-onboarding] [data-act="step-go"]', 4.5],
    ])
    check(`${t}: the links of the steps are tall enough for a finger`, await tall('[data-onboarding] [data-act="step-go"]'))
    await shot('1-home-onboarding-card', '[data-onboarding]')
    // the bell of prompt 22, before anything was touched
    const b0 = await bell()
    await click('.zn-top [data-act="zone-alerts"]', 400)
    const p0 = await panel()
    check(`${t}: the bell is as it was in prompt 22: a dot, and one alert of the quota ("נוספו 10 מודעות")`, eq([b0.unread, b0.dot], [1, true]) && eq(p0?.items.map((i) => [i.kind, i.title, i.read]), [['grant', 'נוספו 10 מודעות', 'no']]) && !/למידה|שיעור|קליטה|קורס/.test(p0.all), p0?.items)
    await click('.zn-top [data-act="zone-alerts"]', 300)

    // =============================================================== 2. "למידה": the courses
    await go('/app/zone/learn')
    const l0 = await courses()
    check(`${t}: "למידה" is a screen, not a "בקרוב" page, and does not scroll sideways`, (await text('[data-learn-screen="list"] h1')) === 'למידה' && !(await has('[data-soon]')) && (await sideways()) <= 0 && (await path()) === '/app/zone/learn')
    check(`${t}: each course shows its name, how many lessons, and how many were finished, in a ring and in words: 2 of 3 and 0 of 3`, eq(l0.map((c) => [c.id, c.title, c.lessons, c.done, c.total, c.big, c.bar]), [['demo-c1', 'הצעדים הראשונים באזור הסוכן', '3 שיעורים', 2, 3, '2', 2], ['demo-c2', 'היומן, המודעות והפעמון', '3 שיעורים', 0, 3, '0', 0]]) && eq((await page.$$eval('[data-learn-screen="list"] [data-ring-words]', (l) => l.map((e) => e.textContent.replace(/\s+/g, ' ').trim()))), ['2 מתוך 3 שיעורים הושלמו', '0 מתוך 3 שיעורים הושלמו']) && (await page.$$eval('[data-learn-screen="list"] [data-course] [data-ring]', (l) => l.length === 2 && l.every((r) => r.getBoundingClientRect().width >= 44))), l0)
    check(`${t}: the number of finished lessons is bold and clear next to the ring, and both courses are marked as demo`, (await page.$$eval('[data-learn-screen="list"] .ln-prog-num', (l) => l.every((e) => parseFloat(getComputedStyle(e).fontSize) >= 16 && Number(getComputedStyle(e).fontWeight) >= 800))) && l0.every((c) => c.demo))
    check(`${t}: the numbers are written left to right, so the Hebrew around them does not turn "2 מתוך 3" over`, (await ltr('[data-learn-screen="list"]')) && (await page.$eval('[data-course="demo-c1"] .ln-prog-num', (e) => e.tagName === 'BDI' && e.closest('[data-ring-words]').getBoundingClientRect().width > 30)))
    await contrasts([
      ['the title', '[data-learn-screen] h1', 4.5],
      ['the line under it', '[data-learn-screen] .ln-head p', 4.5],
      ['the name of a course', '[data-course] strong', 4.5],
      ['how many lessons', '[data-course] small', 4.5],
      ['the big number', '[data-course] .ln-prog-num', 4.5],
      ['the words next to it', '[data-course] [data-ring-words]', 4.5],
      ['the mark of demo', '[data-course] [data-example]', 4.5],
    ])
    await shot('2-learn')

    // a course: its chapters and lessons, in order
    await click('[data-course="demo-c1"]', 600)
    const ls0 = await lessons()
    check(`${t}: a tap on a course opens its chapter and its lessons in order, each with its number or its mark`, (await path()) === '/app/zone/learn?course=demo-c1' && (await view()) === 'course' && (await text('[data-course-view] h1')) === 'הצעדים הראשונים באזור הסוכן' && (await text('[data-chapter="demo-c1-p1"] h2')) === 'מתחילים' && eq(ls0.map((l) => l.id), ['demo-l1', 'demo-l2', 'demo-l3']) && eq(ls0.map((l) => l.done), ['yes', 'yes', 'no']) && (await text('[data-lesson="demo-l3"] .ln-mark')) === '3', ls0)
    check(`${t}: the lessons a manager set are marked "חובה לקליטה", and only they`, eq(ls0.map((l) => l.must), [true, true, false]) && (await text('[data-lesson="demo-l1"] [data-must]')) === 'חובה לקליטה')
    check(`${t}: the course shows 2 / 3 at its top, and its lines are tall enough for a finger`, eq(await courseProg(), [2, 3]) && (await tall('[data-course-view] [data-lesson]', 56)) && (await tall('[data-act="learn-back"]')) && (await sideways()) <= 0)
    await contrasts([
      ['the name of a lesson', '[data-lesson] strong', 4.5],
      ['"חובה לקליטה"', '[data-lesson] [data-must]', 4.5],
      ['"הושלם" on a lesson', '[data-lesson] [data-lesson-state]', 4.5],
      ['the name of the chapter', '[data-chapter] h2', 4.5],
    ])
    await shot('3-course')

    // one lesson, open
    await click('[data-lesson="demo-l3"]', 600)
    const open = await page.evaluate(() => ((v) => (v ? { id: v.dataset.lessonView, done: v.dataset.done, h1: v.querySelector('h1').textContent.trim(), paras: v.querySelectorAll('[data-lesson-text] p').length, chars: v.querySelector('[data-lesson-text]').textContent.length, later: v.querySelector('[data-video-later]')?.textContent.trim(), laterSize: parseFloat(getComputedStyle(v.querySelector('[data-video-later]')).fontSize), textSize: parseFloat(getComputedStyle(v.querySelector('[data-lesson-text] p')).fontSize), example: v.querySelector('[data-example]')?.textContent.trim(), must: !!v.querySelector('[data-must]'), btn: v.querySelector('[data-act="lesson-done"]')?.textContent.trim(), media: v.querySelectorAll('video, audio, iframe, embed, object, input[type="file"], a[href^="http"], a[download]').length, all: v.textContent } : null))(document.querySelector('[data-lesson-view]')))
    check(`${t}: an open lesson shows its title and a short text, marked as example content`, (await path()) === '/app/zone/learn?course=demo-c1&lesson=demo-l3' && open?.id === 'demo-l3' && open.h1 === 'איך קוראים את "השבוע שלי"' && open.paras >= 1 && open.chars > 40 && open.chars <= L.TEXT_MAX && open.example === 'תוכן לדוגמה' && open.must === false && open.textSize >= 16, open)
    check(`${t}: no player, no link out, no file and no certificate: only the small words "סרטון יגיע בהמשך"`, open?.media === 0 && open.later === 'סרטון יגיע בהמשך' && open.laterSize < open.textSize && !/תעודה|יוטיוב|youtube|העלאה|להורדה/i.test(open.all), open?.later)
    check(`${t}: the button "סיימתי את השיעור" is there, big enough for a finger, and the screen does not scroll sideways`, open?.btn === 'סיימתי את השיעור' && (await tall('[data-act="lesson-done"]', 48)) && (await sideways()) <= 0 && !(await has('[data-lesson-done]')))
    await contrasts([
      ['the title of the lesson', '[data-lesson-view] h1', 4.5],
      ['the text of the lesson', '[data-lesson-text] p', 4.5],
      ['"סרטון יגיע בהמשך"', '[data-video-later]', 4.5],
      ['"תוכן לדוגמה"', '[data-lesson-view] [data-example]', 4.5],
      ['the way back', '[data-act="lesson-back"]', 4.5],
    ])
    await shot('4-lesson-open')

    // "סיימתי את השיעור", and taking it back
    await click('[data-act="lesson-done"]', 500)
    const k1 = await learning()
    check(`${t}: "סיימתי את השיעור" marks the lesson: the screen says so, and it is kept for this agent only, in version 7`, (await page.$eval('[data-lesson-view]', (v) => v.dataset.done)) === 'yes' && (await text('[data-lesson-done] p')) === 'השיעור הושלם' && !(await has('[data-act="lesson-done"]')) && eq(k1?.done[ME], ['demo-l1', 'demo-l2', 'demo-l3']) && eq(k1.done['demo-a4'], ['demo-l1']) && (await stored()).version === SCHEMA_NOW && (await stored()).demo === true, k1?.done)
    await contrasts([['"השיעור הושלם"', '[data-lesson-done] p', 4.5]])
    check(`${t}: the button that takes the mark back is big enough for a finger`, await tall('[data-act="lesson-undo"]'))
    await click('[data-act="lesson-back"]', 500)
    check(`${t}: back in the course: 3 / 3, and the lesson carries its mark`, eq(await courseProg(), [3, 3]) && eq((await lessons()).map((l) => l.done), ['yes', 'yes', 'yes']) && (await page.$eval('[data-course-view] [role="progressbar"]', (b) => b.dataset.full)) === 'yes')
    await go('/app/zone/learn')
    check(`${t}: after a refresh the list still shows 3 of 3 for the course, and 0 of 3 for the other`, eq((await page.$$eval('[data-learn-screen="list"] [data-ring-words]', (l) => l.map((e) => e.textContent.replace(/\s+/g, ' ').trim()))), ['3 מתוך 3 שיעורים הושלמו', '0 מתוך 3 שיעורים הושלמו']))
    await go('/app/zone/learn?course=demo-c1&lesson=demo-l3')
    await click('[data-act="lesson-undo"]', 500)
    check(`${t}: the mark can be taken back: the button returns, and the course is 2 / 3 again, also after a refresh`, (await text('[data-act="lesson-done"]')) === 'סיימתי את השיעור' && eq((await learning()).done[ME], ['demo-l1', 'demo-l2']))
    await go('/app/zone/learn?course=demo-c1')
    check(`${t}: the course is back to 2 / 3 after a refresh`, eq(await courseProg(), [2, 3]) && eq((await lessons()).map((l) => l.done), ['yes', 'yes', 'no']))
    // the next lesson, and a lesson that is "חובה לקליטה"
    await go('/app/zone/learn?course=demo-c1&lesson=demo-l1')
    check(`${t}: a lesson that is "חובה לקליטה" says so when it is open, and leads to the next lesson of the course`, (await has('[data-lesson-view] [data-must]')) && (await text('[data-act="lesson-next"] strong')) === 'איך רושמים פעילות' && (await tall('[data-act="lesson-next"]', 56)))
    await click('[data-act="lesson-next"]', 500)
    check(`${t}: "השיעור הבא" opens the next lesson, and the last lesson of a course has none`, (await path()) === '/app/zone/learn?course=demo-c1&lesson=demo-l2')
    await go('/app/zone/learn?course=demo-c1&lesson=demo-l3')
    check(`${t}: the last lesson of a course has no "השיעור הבא"`, !(await has('[data-act="lesson-next"]')))

    // a lesson that is "חובה לקליטה" is taken back: the third step opens, and closes when it is marked again
    await go('/app/zone/learn?course=demo-c1&lesson=demo-l2')
    await click('[data-act="lesson-undo"]', 500)
    await go('/app/zone')
    const h1 = await card()
    check(`${t}: with one of the two lessons that are "חובה לקליטה" not finished, the third step is open: 1 of 2, and 1 / 3 on the card`, doneOf(h1) === '100' && h1.count === '1 / 3' && h1.steps[2].state === 'הושלמו 1 מתוך 2 שיעורי חובה.', h1?.steps[2])
    await click('[data-step="lessons"] [data-act="step-go"]', 600)
    check(`${t}: the link of the third step opens "למידה"`, (await path()) === '/app/zone/learn' && (await view()) === 'list')
    await go('/app/zone/learn?course=demo-c1&lesson=demo-l2')
    await click('[data-act="lesson-done"]', 500)
    await go('/app/zone')
    check(`${t}: when it is finished again the third step is done again`, doneOf(await card()) === '101')

    // =============================================================== 3. the three steps, by the rules
    const seed = L.seedLearning(ME)
    const envOf = (modules, role = 'agent') => ({ version: 7, demo: true, savedAt: 1, data: { role, agents: AGENTS, modules } })
    await write(envOf({ learning: { ...seed, profileDone: { ...seed.profileDone, [ME]: false } } }))
    await go('/app/zone')
    const h2 = await card()
    check(`${t}: an agent who did not press "סיימתי" on the profile step sees it open, with the button on the step`, doneOf(h2) === '001' && h2.steps[0].btn === 'סיימתי' && h2.count === '1 / 3' && (await tall('[data-act="profile-done"]')), h2?.steps[0])
    await click('[data-step="profile"] [data-act="step-go"]', 600)
    check(`${t}: the link of the profile step opens the profile screen of the header, and opening it does not finish the step`, (await path()) === '/app/zone/profile' && (await learning())?.profileDone[ME] !== true)
    await go('/app/zone')
    check(`${t}: back on the home the step is still open`, doneOf(await card()) === '001')
    await click('[data-act="profile-done"]', 500)
    const h3 = await card()
    check(`${t}: "סיימתי" on the step finishes it, the button goes away, and it is kept after a refresh`, doneOf(h3) === '101' && h3.steps[0].btn === null && (await learning()).profileDone[ME] === true)
    await go('/app/zone')
    check(`${t}: after a refresh the profile step is still done`, doneOf(await card()) === '101')
    await click('[data-step="plan"] [data-act="step-go"]', 600)
    check(`${t}: the link of the plan step opens "התוכנית שלי" that exists, with no new wizard`, (await path()) === '/app/zone/plan' && (await has('[data-plan-screen]')))
    // a saved plan finishes the second step, and with it everything
    await write(envOf({ plan: PLAN, learning: seed }))
    await go('/app/zone')
    const h4 = await card()
    check(`${t}: with a saved plan all three are done: the home shows "הקליטה הושלמה" in one quiet line, and no steps to press`, h4?.state === 'complete' && h4.n === 3 && h4.tag === 'P' && h4.title === 'הקליטה הושלמה' && h4.steps.length === 0 && !(await has('[data-zone-home] [data-act="profile-done"]')) && (await page.$eval('[data-onboarding]', (e) => e.getBoundingClientRect().height)) < 80, h4)
    await contrasts([['"הקליטה הושלמה"', '[data-onboarding="complete"]', 4.5]])
    await shot('5-home-onboarding-complete', '[data-onboarding]')
    await go('/app/zone/onboarding')
    const h5 = await card()
    check(`${t}: the address of "קליטה למשרד" is a screen of the three steps, not a "בקרוב" page: all done, "הקליטה הושלמה"`, !(await has('[data-soon]')) && (await has('[data-onboarding-screen]')) && h5?.title === 'הקליטה הושלמה' && doneOf(h5) === '111' && h5.count === '3 / 3' && (await sideways()) <= 0, h5)
    // a plan that was started and not saved does not finish the step
    await write(envOf({ plan: { ...PLAN, done: false }, learning: seed }))
    await go('/app/zone')
    check(`${t}: a plan that was started and not saved does not finish the second step`, doneOf(await card()) === '101')
    // no lesson that is "חובה לקליטה" to see: the third step is done
    const none = L.setMandatory(L.setMandatory(seed, 'demo-l1', false), 'demo-l2', false)
    await write(envOf({ learning: { ...none, done: {} } }))
    await go('/app/zone')
    const h6 = await card()
    check(`${t}: with no lesson that is "חובה לקליטה" the third step is done, though no lesson was finished`, doneOf(h6) === '101' && h6.steps[2].state === 'הושלם', h6?.steps[2])
    await write(envOf({ learning: { ...L.setLessonHidden(L.setLessonHidden(seed, 'demo-l1', true), 'demo-l2', true), done: {} } }))
    await go('/app/zone')
    check(`${t}: and so it is when the lessons that are "חובה לקליטה" are all hidden`, doneOf(await card()) === '101')
    await clean()

    // =============================================================== 4. "ניהול תוכן", on the example data
    await go('/app/zone')
    await asRole('manager')
    await go('/app/zone/content')
    const r0 = await rows()
    const before = await stored()
    const alerts0 = before.data.modules.adQuota?.alerts.length ?? 0
    const msgs0 = before.data.modules.team?.messages.length ?? 0
    check(`${t}: "ניהול תוכן" is a screen, not a "בקרוב" page, and does not scroll sideways`, (await text('[data-content-screen] h1')) === 'ניהול תוכן' && !(await has('[data-soon]')) && (await sideways()) <= 0 && (await path()) === '/app/zone/content')
    check(`${t}: every agent is listed with how many of the three steps are done, and the demo agents are marked`, eq(r0.map((r) => r.id), IDS) && eq(r0.slice(1).map((r) => r.name), AGENTS.map((a) => a.name)) && r0.every((r) => r.demo) && eq(r0.map((r) => r.count), ['2 / 3', '3 / 3', '3 / 3', '3 / 3', '1 / 3']), r0.map((r) => r.count))
    check(`${t}: the open steps are named: the plan for the agent of the demo, the plan and the lessons for שחר לוין, and "הקליטה הושלמה" for the rest`, eq(r0.map((r) => r.open), [['plan'], [], [], [], ['plan', 'lessons']]) && r0.slice(1, 4).every((r) => r.complete === 'yes' && /הקליטההושלמה$/.test(r.all)) && /פתוח:תוכניתעסקיתשיעוריחובה$/.test(r0[4].all), r0.map((r) => r.all))
    check(`${t}: a manager sees the three steps only: no lesson names, no notes, no meetings, no records and no CRM in an agent's line`, r0.every((r) => /^[א-ת]+דמו\d\/3צעדיםהושלמו(פתוח:[א-ת]+|הקליטההושלמה)$/.test(r.all)) && !/איך |יומן|פגיש|הערה|CRM|לקוח|פעילות/.test(r0.map((r) => r.all).join(' ')) && !/פגיש|הערה|CRM|לקוח/.test(await text('[data-content="agents"]')), r0[0]?.all)
    check(`${t}: nothing on the screen deletes: there is no button of deleting or removing`, (await page.$$eval('[data-content-screen] button', (l) => l.length > 10 && l.every((b) => !/מחיק|מחק|הסר/.test(b.textContent)))) && (await ltr('[data-content-screen]')))
    const m0 = await page.$$eval('[data-m-course]', (l) => l.map((c) => ({ id: c.dataset.mCourse, hidden: c.dataset.hidden, title: c.querySelector('h3').textContent.trim(), lessons: [...c.querySelectorAll('[data-m-lesson]')].map((x) => x.dataset.mLesson), chapters: [...c.querySelectorAll('[data-m-chapter] h4')].map((x) => x.textContent.trim()), demo: !!c.querySelector('.ln-m-title [data-example]') })))
    check(`${t}: the courses are listed with their chapters and lessons in order, marked as demo, and each lesson as example content`, eq(m0.map((c) => [c.id, c.hidden, c.demo]), [['demo-c1', 'no', true], ['demo-c2', 'no', true]]) && eq(m0[0].lessons, ['demo-l1', 'demo-l2', 'demo-l3']) && eq(m0[1].lessons, ['demo-l4', 'demo-l5', 'demo-l6']) && eq(m0[0].chapters, ['מתחילים']) && (await count('[data-m-lesson] [data-example]')) === 6, m0)
    check(`${t}: the switches and the small buttons are tall enough for a finger`, (await tall('[data-content-screen] .ln-switch')) && (await tall('[data-content-screen] .ln-mini')) && (await tall('[data-act="course-add"]')))
    await contrasts([
      ['the title', '[data-content-screen] h1', 4.5],
      ['the name of an agent', '[data-agent] strong', 4.5],
      ['the count of an agent', '[data-agent] .ln-agent-num', 4.5],
      ['the words next to the count', '[data-agent-count] span', 4.5],
      ['an open step', '[data-open-step]', 4.5],
      ['"הקליטה הושלמה" of an agent', '[data-agent][data-complete="yes"] [data-agent-open]', 4.5],
      ['the note of the list', '[data-agents-note]', 4.5],
      ['the name of a course', '[data-m-course] h3', 4.5],
      ['the name of a lesson', '[data-m-lesson] strong', 4.5],
      ['the words of a switch', '[data-m-lesson] .ln-switch span', 4.5],
      ['a small button', '[data-content-screen] .ln-mini', 4.5],
      ['"חובה לקליטה" of a lesson', '[data-m-lesson] [data-must]', 4.5],
    ])
    await shot('6-content')
    await shot('7-content-courses', '.ln-m-bar')

    // "חובה לקליטה" off and on
    await click('[data-m-lesson="demo-l1"] [data-act="lesson-must"]')
    await click('[data-m-lesson="demo-l2"] [data-act="lesson-must"]')
    const r1 = await rows()
    check(`${t}: a manager takes "חובה לקליטה" off both lessons: with none left, the lessons step of every agent is done`, eq(((x) => [x.must, x.mustSwitch, x.tags.includes('חובה לקליטה')])(await mLesson('demo-l1')), ['no', 'false', false]) && eq(r1.map((r) => r.n), [2, 3, 3, 3, 2]) && eq(r1[4].open, ['plan']) && L.mandatoryLessons((await learning()).courses).length === 0 && /הוסר/.test(await text('[data-content-status]')), r1.map((r) => r.n))
    await click('[data-m-lesson="demo-l2"] [data-act="lesson-must"]')
    await click('[data-m-lesson="demo-l3"] [data-act="lesson-must"]')
    const r2 = await rows()
    check(`${t}: a manager marks two lessons "חובה לקליטה": whoever did not finish both has the lessons step open, at once`, eq(((x) => [x.must, x.mustSwitch, x.tags.includes('חובה לקליטה')])(await mLesson('demo-l3')), ['yes', 'true', true]) && eq(r2.map((r) => r.n), [1, 3, 2, 2, 1]) && eq(r2[0].open, ['plan', 'lessons']) && eq(r2[2].open, ['lessons']) && /סומן כחובה לקליטה/.test(await text('[data-content-status]')), r2.map((r) => [r.n, r.open]))
    // hiding a lesson
    await click('[data-m-lesson="demo-l3"] [data-act="lesson-show"]')
    const r3 = await rows()
    const k3 = await learning()
    check(`${t}: a manager hides that lesson: it stays on the managers' list marked "מוסתר מהסוכנים", nothing is deleted, and it is no longer asked of anyone`, eq(((x) => [x.hidden, x.showSwitch, x.tags.includes('מוסתר מהסוכנים')])(await mLesson('demo-l3')), ['yes', 'false', true]) && eq(r3.map((r) => r.n), [2, 3, 3, 3, 1]) && k3.courses[0].chapters[0].lessons.length === 3 && k3.courses[0].chapters[0].lessons[2].text.length > 40 && eq(k3.done['demo-a1'], ['demo-l1', 'demo-l2', 'demo-l3']) && /הוסתר/.test(await text('[data-content-status]')), r3.map((r) => r.n))
    await contrasts([['"מוסתר מהסוכנים"', '[data-m-lesson="demo-l3"] [data-hidden-tag]', 4.5]])
    await shot('8-content-hidden', '[data-m-lesson="demo-l2"]')
    await asRole('agent')
    await go('/app/zone/learn')
    check(`${t}: the agent does not see the hidden lesson and it is not counted: the course is 2 of 2`, eq((await courses()).map((c) => c.lessons), ['2 שיעורים', '3 שיעורים']) && eq((await page.$$eval('[data-learn-screen="list"] [data-ring-words]', (l) => l.map((e) => e.textContent.replace(/\s+/g, ' ').trim()))), ['2 מתוך 2 שיעורים הושלמו', '0 מתוך 3 שיעורים הושלמו']))
    await go('/app/zone/learn?course=demo-c1')
    check(`${t}: inside the course the agent has two lessons, and the hidden one is not among them`, eq((await lessons()).map((l) => l.id), ['demo-l1', 'demo-l2']) && eq(await courseProg(), [2, 2]) && !(await text('[data-course-view]')).includes('השבוע שלי'))
    await go('/app/zone/learn?course=demo-c1&lesson=demo-l3')
    check(`${t}: the address of the hidden lesson does not open it: the agent gets the course`, (await view()) === 'course' && !(await has('[data-lesson-view]')))
    await go('/app/zone')
    check(`${t}: on the agent's home the lessons step is done: the hidden lesson, though "חובה לקליטה", is not asked of the agent`, doneOf(await card()) === '101' && (await card()).steps[2].state === 'הושלם')
    check(`${t}: an agent cannot open "ניהול תוכן": the address leads home`, await (async () => (await go('/app/zone/content'), (await path()) === '/app/zone' && !(await has('[data-content-screen]'))))())
    // back to how the example was: the lesson shown and not "חובה לקליטה", the first two "חובה לקליטה"
    await asRole('manager')
    await go('/app/zone/content')
    check(`${t}: a manager cannot open the agent's "למידה": the address leads to the team`, await (async () => (await go('/app/zone/learn'), (await path()) === '/app/zone/team'))())
    await go('/app/zone/content')
    check(`${t}: after a refresh the managers' screen still shows the lesson as hidden and as "חובה לקליטה"`, eq(((x) => [x.hidden, x.must])(await mLesson('demo-l3')), ['yes', 'yes']))
    await click('[data-m-lesson="demo-l3"] [data-act="lesson-show"]')
    await click('[data-m-lesson="demo-l3"] [data-act="lesson-must"]')
    await click('[data-m-lesson="demo-l1"] [data-act="lesson-must"]')
    check(`${t}: shown again and with the marks as they were, every agent is back where the example started`, eq((await rows()).map((r) => r.n), [2, 3, 3, 3, 1]) && eq(L.mandatoryLessons((await learning()).courses).map((l) => l.id), ['demo-l1', 'demo-l2']) && (await mLesson('demo-l3')).hidden === 'no')

    // hiding a whole course
    await click('[data-m-course="demo-c2"] [data-act="course-hide"]')
    check(`${t}: a manager hides a course: it stays on the managers' list, marked "מוסתר מהסוכנים", with all its lessons`, (await page.$eval('[data-m-course="demo-c2"]', (c) => c.dataset.hidden === 'yes' && !!c.querySelector('.ln-m-title [data-hidden-tag]') && c.querySelectorAll('[data-m-lesson]').length === 3 && c.querySelector('[data-act="course-hide"]').textContent.trim() === 'הצגה לסוכנים')) && (await learning()).courses[1].hidden === true)
    await asRole('agent')
    await go('/app/zone/learn')
    check(`${t}: the agent sees one course only`, eq((await courses()).map((c) => c.id), ['demo-c1']))
    await go('/app/zone/learn?course=demo-c2')
    check(`${t}: the address of the hidden course does not open it: the agent gets the list`, (await view()) === 'list' && !(await has('[data-course-view]')))
    await asRole('manager')
    await go('/app/zone/content')
    await click('[data-m-course="demo-c2"] [data-act="course-hide"]')
    check(`${t}: shown again, the course is back for the agents`, (await learning()).courses[1].hidden === false && (await page.$eval('[data-m-course="demo-c2"]', (c) => c.dataset.hidden)) === 'no')

    // a new course, a chapter and a lesson; a phone number is refused
    await click('[data-act="course-add"]', 500)
    check(`${t}: "קורס חדש" opens a form with one field, the name`, (await formOpen()) && (await page.$eval('[data-content="form"]', (f) => f.dataset.kind === 'course' && !!f.querySelector('[data-f="title"]') && !f.querySelector('[data-f="text"]') && !f.querySelector('input[type="file"], input[type="url"]'))))
    await save()
    check(`${t}: an empty name is not kept, and the form says what is missing`, (await formOpen()) && (await text('[data-content-error="title"]')) === 'צריך לכתוב שם' && (await learning()).courses.length === 2)
    await fill('title', 'קורס ' + PHONE)
    const e1 = await text('[data-content-error="title"]')
    await save()
    check(`${t}: a name with a phone number in it is refused at once, and is not kept`, /מספר טלפון/.test(e1 ?? '') && (await formOpen()) && (await learning()).courses.length === 2 && (await page.$eval('[data-content="form"] [data-f="title"]', (i) => i.getAttribute('aria-invalid'))) === 'true', e1)
    await contrasts([['the error of the form', '[data-content-error="title"]', 4.5], ['the label of the form', '[data-content="form"] label', 4.5], ['the help of the form', '[data-content="form"] .ln-help', 4.5]])
    await fill('title', 'קורס בדיקה')
    await save()
    const k4 = await learning()
    const newC = k4.courses[2]
    check(`${t}: a good name is kept: the new course is on the list, shown, with no lessons yet, marked as demo data`, !(await formOpen()) && k4.courses.length === 3 && eq([newC.title, newC.hidden, newC.demo, newC.chapters.length], ['קורס בדיקה', false, true, 0]) && (await has(`[data-m-course="${newC.id}"]`)) && (await text('[data-content-status]')) === 'הקורס נוסף.', newC)
    await click(`[data-m-course="${newC.id}"] [data-act="chapter-add"]`, 500)
    await fill('title', 'פרק ראשון')
    await save()
    const newCh = (await learning()).courses[2].chapters[0]
    check(`${t}: a chapter is added to the course`, newCh?.title === 'פרק ראשון' && (await text(`[data-m-chapter="${newCh.id}"] h4`)) === 'פרק ראשון')
    await click(`[data-m-chapter="${newCh.id}"] [data-act="lesson-add"]`, 500)
    check(`${t}: "שיעור חדש" opens a form with a name and a short text, and nothing to upload or to link`, await page.$eval('[data-content="form"]', (f) => f.dataset.kind === 'lesson' && !!f.querySelector('input[data-f="title"]') && !!f.querySelector('textarea[data-f="text"]') && f.querySelectorAll('input, textarea').length === 2))
    await fill('title', 'שיעור בדיקה')
    await fill('text', 'לשאלות אפשר להתקשר אל ' + PHONE)
    const e2 = await text('[data-content-error="text"]')
    await save()
    check(`${t}: a text with a phone number in it is refused at once, and the lesson is not kept`, /מספר טלפון/.test(e2 ?? '') && (await formOpen()) && (await learning()).courses[2].chapters[0].lessons.length === 0 && !JSON.stringify(await learning()).includes(PHONE), e2)
    await shot('9-content-form-phone')
    await fill('text', 'טקסט קצר של שיעור בדיקה.\n\nשורה שנייה.')
    await save()
    const newL = (await learning()).courses[2].chapters[0].lessons[0]
    check(`${t}: a good lesson is kept: shown, not "חובה לקליטה", with its text`, !(await formOpen()) && eq([newL?.title, newL.mandatory, newL.hidden, newL.demo], ['שיעור בדיקה', false, false, true]) && /שורה שנייה/.test(newL.text) && (await text('[data-content-status]')) === 'השיעור נוסף.', newL)
    await click(`[data-m-lesson="${newL.id}"] [data-act="lesson-edit"]`, 500)
    check(`${t}: "עריכה" opens the lesson with its name and its text`, (await page.$eval('[data-content="form"] [data-f="title"]', (i) => i.value)) === 'שיעור בדיקה' && /שורה שנייה/.test(await page.$eval('[data-content="form"] [data-f="text"]', (i) => i.value)))
    await fill('title', 'שיעור בדיקה, מעודכן')
    await save()
    await click(`[data-m-course="${newC.id}"] [data-act="course-edit"]`, 500)
    await fill('title', 'קורס בדיקה, מעודכן')
    await save()
    const k5 = await learning()
    check(`${t}: the name of a lesson and of a course can be changed, and nothing else moves`, k5.courses[2].title === 'קורס בדיקה, מעודכן' && k5.courses[2].chapters[0].lessons[0].title === 'שיעור בדיקה, מעודכן' && k5.courses[2].chapters[0].lessons[0].id === newL.id && eq(k5.courses.slice(0, 2), k4.courses.slice(0, 2)) && eq(k5.done, k4.done))
    await click(`[data-m-lesson="${newL.id}"] [data-act="lesson-must"]`)
    check(`${t}: the new lesson is marked "חובה לקליטה": nobody finished it, so the lessons step of every agent is open`, eq((await rows()).map((r) => r.n), [1, 2, 2, 2, 1]))
    const after = await stored()
    check(`${t}: nothing a manager did here wrote an alert or a message: the bell's data is as it was`, (after.data.modules.adQuota?.alerts.length ?? 0) === alerts0 && (after.data.modules.team?.messages.length ?? 0) === msgs0 && after.version === SCHEMA_NOW)

    // the agent sees the new course, and finishing its lesson closes the step again
    await asRole('agent')
    await go('/app/zone/learn')
    check(`${t}: the agent sees the new course with its one lesson: 0 of 1`, (await courses()).at(-1)?.title === 'קורס בדיקה, מעודכן' && (await page.$$eval('[data-learn-screen="list"] [data-ring-words]', (l) => l.map((e) => e.textContent.replace(/\s+/g, ' ').trim()))).at(-1) === '0 מתוך 1 שיעור הושלם', (await courses()).at(-1))
    await go(`/app/zone/learn?course=${newC.id}&lesson=${newL.id}`)
    check(`${t}: the new lesson opens with its two paragraphs and "חובה לקליטה"`, (await count('[data-lesson-text] p')) === 2 && (await has('[data-lesson-view] [data-must]')) && (await text('[data-lesson-view] h1')) === 'שיעור בדיקה, מעודכן')
    await click('[data-act="lesson-done"]', 500)
    await go('/app/zone')
    check(`${t}: after "סיימתי את השיעור" the agent's lessons step is done again`, doneOf(await card()) === '101')
    check(`${t}: the bell did not get anything new from all of this: still the one alert of the quota`, eq(((b) => [b.unread, b.dot])(await bell()), [1, true]))

    // =============================================================== 5. the bell of prompt 22, as it was
    const MSG = [{ id: 'msg-old-1', toAgentId: ME, text: 'הודעה ישנה מהמשרד', date: TODAY, createdAt: 12, readAt: null, demo: true }]
    await write(envOf({ learning: seed, team: { plans: {}, messages: MSG } }))
    await go('/app/zone')
    const b1 = await bell()
    await click('.zn-top [data-act="zone-alerts"]', 400)
    const p1 = await panel()
    check(`${t}: a message from a manager is on the bell with the alert of the quota, and its card is on the home above the steps`, eq([b1.unread, b1.dot], [2, true]) && eq(p1.items.map((i) => i.kind).sort(), ['grant', 'message']) && (await has('[data-note="msg-old-1"]')) && (await page.evaluate(() => document.querySelector('[data-office-notes]').compareDocumentPosition(document.querySelector('[data-onboarding]')) === Node.DOCUMENT_POSITION_FOLLOWING)), p1?.items)
    check(`${t}: the bell holds only the four kinds of prompt 22`, p1.items.every((i) => ['grant', 'low', 'out', 'message'].includes(i.kind)))
    await click('.zn-top [data-act="zone-alerts"]', 300)
    await click('[data-note="msg-old-1"] [data-act="note-read"]', 500)
    check(`${t}: "קראתי" takes the card off the home and one off the bell, and the message is kept as read`, !(await has('[data-note="msg-old-1"]')) && (await bell()).unread === 1 && (await stored()).data.modules.team.messages[0].readAt !== null)
    await click('.zn-top [data-act="zone-alerts"]', 400)
    await click('[data-bell-panel] [data-alert][data-kind="grant"]', 600)
    check(`${t}: a tap on the alert of the quota opens "מודעות ונכסים", and the dot goes off`, (await path()) === '/app/zone/listings' && eq(((b) => [b.unread, b.dot])(await bell()), [0, false]))

    // =============================================================== 6. what a browser already holds
    const oldEntries = [{ id: 'act-old-1', type: 'meeting', date: TODAY, note: 'פגישה ראשונה', agentId: ME, demo: true, createdAt: 11 }]
    const oldMeetings = [{ id: 'mt-old-1', agentId: ME, type: 'client', date: TODAY, start: '10:00', end: '11:00', place: 'כרמל', note: 'הערה', seriesId: null, byManager: false, loggedActivityId: null, demo: true, createdAt: 13 }]
    const oldQuota = { moves: [{ id: 'g', agentId: ME, kind: 'grant', amount: 4, date: TODAY, by: 'manager', demo: true, createdAt: 1 }, { id: 'u1', agentId: ME, kind: 'use', amount: 1, site: 'yad2', date: TODAY, note: 'דירה', by: 'agent', demo: true, createdAt: 2 }], alerts: [{ id: 'al-1', agentId: ME, kind: 'grant', amount: 4, date: TODAY, createdAt: 1, readAt: 5, demo: true }] }
    await write({ version: 6, demo: true, savedAt: 1, data: { role: 'agent', agents: AGENTS, modules: { plan: PLAN, activity: { entries: oldEntries }, team: { plans: {}, messages: MSG }, calendar: { meetings: oldMeetings }, adQuota: oldQuota, dashboard: { kept: 7 } } } })
    await go('/app/zone/learn')
    check(`${t}: data of version 6 opens with no error, and the library starts from the example (2 of 3)`, eq((await page.$$eval('[data-learn-screen="list"] [data-ring-words]', (l) => l.map((e) => e.textContent.replace(/\s+/g, ' ').trim()))), ['2 מתוך 3 שיעורים הושלמו', '0 מתוך 3 שיעורים הושלמו']) && errors.length === 0, errors.slice(0, 2))
    await go('/app/zone/learn?course=demo-c1&lesson=demo-l3')
    await click('[data-act="lesson-done"]', 500)
    const env = await stored()
    const q = env?.data.modules.adQuota
    check(`${t}: it is carried to version 7 with the plan, the records, the messages, the meetings, the quota and its alerts untouched, and whatever else was kept`, env?.version === SCHEMA_NOW && eq(env.data.modules.plan.inputs, PLAN.inputs) && env.data.modules.plan.done === true && eq(env.data.modules.activity.entries, oldEntries) && eq(env.data.modules.team.messages, MSG) && eq(env.data.modules.calendar.meetings, oldMeetings) && q.moves.length === 2 && eq(q.moves.map((m) => [m.id, m.kind, m.amount]), [['g', 'grant', 4], ['u1', 'use', 1]]) && q.alerts.length === 1 && q.alerts[0].id === 'al-1' && q.alerts[0].readAt === 5 && env.data.modules.dashboard?.kept === 7 && env.demo === true && eq(env.data.modules.learning.done[ME], ['demo-l1', 'demo-l2', 'demo-l3']), env?.version)
    await go('/app/zone')
    check(`${t}: after the step the home is whole: the old message's card, and "הקליטה הושלמה" because the old plan is a saved one`, (await has('[data-note="msg-old-1"]')) && (await card())?.state === 'complete' && errors.length === 0)
    await go('/app/zone/learn')
    check(`${t}: and the lesson that was finished stays finished after a refresh: 3 of 3`, (await page.$$eval('[data-learn-screen="list"] [data-ring-words]', (l) => l.map((e) => e.textContent.replace(/\s+/g, ' ').trim())))[0] === '3 מתוך 3 שיעורים הושלמו')
    // a slot that is not a library at all
    await write(envOf({ learning: 'junk' }))
    await go('/app/zone/learn')
    check(`${t}: a library slot that cannot be read does not break the screen: the example is shown`, eq((await page.$$eval('[data-learn-screen="list"] [data-ring-words]', (l) => l.map((e) => e.textContent.replace(/\s+/g, ' ').trim()))), ['2 מתוך 3 שיעורים הושלמו', '0 מתוך 3 שיעורים הושלמו']) && errors.length === 0)
    await go('/app/zone')
    check(`${t}: and the home shows the three steps of the example`, doneOf(await card()) === '101')

    check(`${t}: no errors in the page`, errors.length === 0, errors.slice(0, 3))
    await page.close()
  }
}

// ============================================================ the code itself
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const [math, learn, content, css, store, schema, screens, nav, shell] = ['src/zone/learn/learnMath.ts', 'src/zone/learn/Learn.tsx', 'src/zone/learn/Content.tsx', 'src/styles/zone-learn.css', 'src/zone/data/store.ts', 'src/zone/data/schema.ts', 'src/zone/ZoneScreens.tsx', 'src/zone/zoneNav.ts', 'src/zone/ZoneShell.tsx'].map(read)
const code = (s) => s.replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
check('code: the data is version 7, with a step that carries version 6 forward and touches only the library\'s slot', /export const SCHEMA_VERSION = \d+\b/.test(schema) && /\n  6: \(old\) => \{\n    const modules = \{ \.\.\.\(old\?\.modules \?\? \{\}\) \}\n    modules\.learning = normalizeLearningData\(modules\.learning\)\n    return \{ \.\.\.old, modules \}/.test(schema))
check('code: the screens keep nothing by themselves: every change goes through the store', [learn, content].every((s) => !/localStorage|sessionStorage|indexedDB/.test(s)) && /zoneActions\.setLessonDone/.test(learn) && /zoneActions\.setProfileStepDone/.test(learn) && /zoneActions\.saveLesson/.test(content) && /async changeLearning\(/.test(store))
check('code: the store says that the permissions are in the interface only and a real server must enforce them', /IMPORTANT, for the real server[^]*?really a manager[^]*?A real\s+\*\s+server must take the role from the signed-in account and enforce all of it on its own side/.test(store) && /IMPORTANT, for the real server/.test(learn) && /IMPORTANT, for the real server/.test(content))
check('code: the rules are a file with no imports, so they can be checked with no browser', !/^import /m.test(math))
check('code: the three screens are wired, and the "בקרוב" page itself is still there for the screens that are not built', /screen\.id === 'learn'\) return <LearnScreen \/>/.test(screens) && /screen\.id === 'onboarding'\) return <OnboardingScreen \/>/.test(screens) && /screen\.id === 'content'\) return <ContentScreen \/>/.test(screens) && /export function Soon\(/.test(screens) && /return <Soon screen=\{screen\} \/>/.test(screens) && /<OnboardingCard compact \/>/.test(screens))
check('code: the home has no tile of "קליטה למשרד" any more', /export const HOME_TILES = \['plan', 'activity', 'calendar', 'listings', 'learn', 'report', 'alerts'\]/.test(nav))
check('code: a manager\'s screen reads the plans only to know whether one was saved, and reads no records, meetings or CRM', !/useActivity|useCalendar|useQuota|crm|Crm|messages/.test(code(content)) && /team\.plans\[p\.id\]\?\.done === true/.test(content) && /forManager\(onboardingOf\(/.test(content))
check('code: no player, no link out, no upload and no certificate in the screens', [learn, content].every((s) => !/<video|<audio|<iframe|[yY]ou[tT]ube|type="file"|download=|[cC]ertificate/.test(code(s))))
check('code: the bell was not touched: it knows nothing of the library', !/learn|Learning|lesson/i.test(read('src/zone/quota/Bell.tsx')) && /role === 'agent' \? \(\s*<ZoneBell \/>/.test(shell))
check('code: no monthly report and no listings sources in the library files; the settings screen (prompt 47) exists and opens for the manager only', [learn, content, math].every((s) => !/FileBarChart|Settings\b|sources/.test(code(s))) && /screen\.id === 'settings'\) return <SettingsScreen \/>/.test(screens) && /id: 'settings',[\s\S]{0,80}role: 'manager'/.test(nav) && /screen\.role && screen\.role !== role\)\) return <Navigate/.test(screens))
check('code: no dashes in the words of the library files', [learn, content, math].every((s) => !/[–—]/.test(s)))
check('code: the motion is switched off for whoever asks for less of it, and the night has its own colours', /prefers-reduced-motion: reduce/.test(css) && /html\[data-mode='night'\] \.ln,/.test(css))

const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(results.join('\n'))
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : '\nALL CHECKS PASSED')
await browser.close().catch(() => {})
process.exit(failed ? 1 : 0)
