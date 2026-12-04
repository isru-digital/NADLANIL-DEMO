/**
 * "למידה" and "קליטה למשרד" (prompt 23, Itzik 3.12.2026): the office's short courses, what each agent marked as
 * finished, and the three steps of a new agent.
 *
 * A course holds chapters, a chapter holds lessons, in the order they were written. A lesson is a title and a short
 * text: no video player, no link out, no file and no certificate. A manager can hide a course or a lesson (nothing is
 * ever deleted) and can mark a lesson "חובה לקליטה".
 *
 * The sums are open:
 *   progress of a course = lessons marked as finished / all the lessons of the course, hidden lessons left out.
 *   the three steps of a new agent, in this order:
 *     1. profile: finished only when the agent pressed "סיימתי" on the step.
 *     2. plan:    finished when the agent has a saved plan ("התוכנית שלי", prompt 18).
 *     3. lessons: finished when every lesson marked "חובה לקליטה" that an agent can see was marked as finished.
 *                 With no such lesson to see, the step is finished: there is nothing to watch.
 *
 * This file runs nothing of its own and imports nothing, so the checks run it as it is.
 */

export type Lesson = {
  id: string
  title: string
  text: string
  /** "חובה לקליטה": counts for the third step of a new agent */
  mandatory: boolean
  /** hidden by a manager: an agent does not see it and it is not counted */
  hidden: boolean
  /** true for the invented content of the demo ("תוכן לדוגמה") */
  demo: boolean
}
export type Chapter = { id: string; title: string; lessons: Lesson[] }
export type Course = { id: string; title: string; hidden: boolean; demo: boolean; chapters: Chapter[] }

export type LearningData = {
  courses: Course[]
  /** by agent id: the ids of the lessons that agent marked as finished */
  done: Record<string, string[]>
  /** by agent id: true once that agent pressed "סיימתי" on the profile step */
  profileDone: Record<string, boolean>
}
export const emptyLearning = (): LearningData => ({ courses: [], done: {}, profileDone: {} })

export const TITLE_MAX = 60
export const TEXT_MAX = 600
export const VIDEO_LATER = 'סרטון יגיע בהמשך'
export const NO_DETAILS_HELP = 'בלי טלפונים ובלי פרטי לקוחות'

/** The same rule as the activity note (activity/activityMath.ts, hasPhone): nine figures or more read as a phone. */
export const hasPhone = (text: string) => /(?:\d[\s\-.()+/]*){9,}/.test(text)
export const cleanTitle = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')
/** A lesson's text keeps its line breaks, and nothing else of its spacing. */
export const cleanText = (v: unknown) =>
  typeof v === 'string'
    ? v
        .split(/\r?\n/)
        .map((l) => l.replace(/[ \t]+/g, ' ').trim())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    : ''

/** Why a name cannot be kept, in plain words, or null when it can. */
export function titleError(title: string): string | null {
  const t = cleanTitle(title)
  if (!t) return 'צריך לכתוב שם'
  if (hasPhone(t)) return 'נראה שיש כאן מספר טלפון. השם נשמר בלי טלפונים.'
  if (t.length > TITLE_MAX) return `השם ארוך מדי. עד ${TITLE_MAX} תווים.`
  return null
}
/** Why a lesson's text cannot be kept, or null when it can. */
export function textError(text: string): string | null {
  const t = cleanText(text)
  if (!t) return 'צריך לכתוב טקסט קצר לשיעור'
  if (hasPhone(t)) return 'נראה שיש כאן מספר טלפון. הטקסט נשמר בלי טלפונים.'
  if (t.length > TEXT_MAX) return `הטקסט ארוך מדי. עד ${TEXT_MAX} תווים.`
  return null
}

// ------------------------------------------------------------------ what an agent sees

/** The courses as an agent sees them: no hidden course, no hidden lesson, no chapter left empty. */
export function visibleCourses(courses: Course[]): Course[] {
  return courses
    .filter((c) => !c.hidden)
    .map((c) => ({ ...c, chapters: c.chapters.map((ch) => ({ ...ch, lessons: ch.lessons.filter((l) => !l.hidden) })).filter((ch) => ch.lessons.length > 0) }))
}
export const lessonsOf = (course: Course): Lesson[] => course.chapters.flatMap((ch) => ch.lessons)

export type Progress = { done: number; total: number; percent: number }
/** How far an agent is in one course. Pass the course as the agent sees it (see visibleCourses). */
export function progressOf(course: Course, doneIds: string[]): Progress {
  const all = lessonsOf(course).filter((l) => !l.hidden)
  const done = all.filter((l) => doneIds.includes(l.id)).length
  return { done, total: all.length, percent: all.length > 0 ? Math.round((done / all.length) * 100) : 0 }
}

/** Every lesson marked "חובה לקליטה" that an agent can see. */
export const mandatoryLessons = (courses: Course[]): Lesson[] => visibleCourses(courses).flatMap(lessonsOf).filter((l) => l.mandatory)

/** A lesson by its id, with where it stands, as an agent sees it. Null for a hidden or a missing one. */
export function findLesson(courses: Course[], lessonId: string): { course: Course; chapter: Chapter; lesson: Lesson; index: number; next: Lesson | null } | null {
  for (const course of visibleCourses(courses)) {
    const all = lessonsOf(course)
    const index = all.findIndex((l) => l.id === lessonId)
    if (index < 0) continue
    const chapter = course.chapters.find((ch) => ch.lessons.some((l) => l.id === lessonId))!
    return { course, chapter, lesson: all[index], index, next: all[index + 1] ?? null }
  }
  return null
}

// ------------------------------------------------------------------ the three steps of a new agent

export const STEP_IDS = ['profile', 'plan', 'lessons'] as const
export type StepId = (typeof STEP_IDS)[number]
export const STEP_LABEL: Record<StepId, string> = { profile: 'להשלים פרופיל', plan: 'לבנות את התוכנית העסקית', lessons: 'לצפות בשיעורי החובה' }
/** The short name of a step, for the managers' list ("עוד פתוח: ..."). */
export const STEP_SHORT: Record<StepId, string> = { profile: 'פרופיל', plan: 'תוכנית עסקית', lessons: 'שיעורי חובה' }

export type Step = { id: StepId; done: boolean }
export type Onboarding = {
  steps: Step[]
  doneCount: number
  complete: boolean
  /** how many lessons marked "חובה לקליטה" an agent can see, and how many of them this agent finished */
  mandatory: { total: number; done: number }
}

/** The state of one agent's three steps. `planDone` is whether that agent has a saved plan. */
export function onboardingOf(data: LearningData, agentId: string, planDone: boolean): Onboarding {
  const must = mandatoryLessons(data.courses)
  const mine = data.done[agentId] ?? []
  const seen = must.filter((l) => mine.includes(l.id)).length
  const steps: Step[] = [
    { id: 'profile', done: data.profileDone[agentId] === true },
    { id: 'plan', done: planDone === true },
    // with no mandatory lesson to see there is nothing to watch, so the step is finished
    { id: 'lessons', done: seen === must.length },
  ]
  const doneCount = steps.filter((s) => s.done).length
  return { steps, doneCount, complete: doneCount === steps.length, mandatory: { total: must.length, done: seen } }
}

/**
 * What a manager is handed of an agent's learning: the three steps and nothing else. Which lessons that are not
 * mandatory the agent finished is not in it.
 */
export type OnboardingForManager = { doneCount: number; total: number; complete: boolean; open: StepId[] }
export function forManager(o: Onboarding): OnboardingForManager {
  return { doneCount: o.doneCount, total: o.steps.length, complete: o.complete, open: o.steps.filter((s) => !s.done).map((s) => s.id) }
}

// ------------------------------------------------------------------ changes (every one hands back new data, or null)

const mapCourses = (data: LearningData, fn: (c: Course) => Course): LearningData => ({ ...data, courses: data.courses.map(fn) })
const mapLessons = (data: LearningData, lessonId: string, fn: (l: Lesson) => Lesson): LearningData =>
  mapCourses(data, (c) => ({ ...c, chapters: c.chapters.map((ch) => ({ ...ch, lessons: ch.lessons.map((l) => (l.id === lessonId ? fn(l) : l)) })) }))
const hasLesson = (data: LearningData, lessonId: string) => data.courses.some((c) => lessonsOf(c).some((l) => l.id === lessonId))

/** A new course, or a new name for one. `demo` is the mark of the data the zone runs on. */
export function saveCourse(data: LearningData, input: { id?: string; title: string }, newId: string, demo: boolean): LearningData | null {
  if (titleError(input.title) !== null) return null
  const title = cleanTitle(input.title)
  if (input.id) return data.courses.some((c) => c.id === input.id) ? mapCourses(data, (c) => (c.id === input.id ? { ...c, title } : c)) : null
  return { ...data, courses: [...data.courses, { id: newId, title, hidden: false, demo, chapters: [] }] }
}
/** A new chapter at the end of a course, or a new name for one. */
export function saveChapter(data: LearningData, input: { courseId: string; id?: string; title: string }, newId: string): LearningData | null {
  if (titleError(input.title) !== null) return null
  const course = data.courses.find((c) => c.id === input.courseId)
  if (!course || (input.id && !course.chapters.some((ch) => ch.id === input.id))) return null
  const title = cleanTitle(input.title)
  return mapCourses(data, (c) => (c.id !== input.courseId ? c : { ...c, chapters: input.id ? c.chapters.map((ch) => (ch.id === input.id ? { ...ch, title } : ch)) : [...c.chapters, { id: newId, title, lessons: [] }] }))
}
/** A new lesson at the end of a chapter, or a new name and text for one. */
export function saveLesson(data: LearningData, input: { courseId: string; chapterId: string; id?: string; title: string; text: string }, newId: string, demo: boolean): LearningData | null {
  if (titleError(input.title) !== null || textError(input.text) !== null) return null
  const chapter = data.courses.find((c) => c.id === input.courseId)?.chapters.find((ch) => ch.id === input.chapterId)
  if (!chapter || (input.id && !chapter.lessons.some((l) => l.id === input.id))) return null
  const title = cleanTitle(input.title)
  const text = cleanText(input.text)
  return mapCourses(data, (c) =>
    c.id !== input.courseId
      ? c
      : { ...c, chapters: c.chapters.map((ch) => (ch.id !== input.chapterId ? ch : { ...ch, lessons: input.id ? ch.lessons.map((l) => (l.id === input.id ? { ...l, title, text } : l)) : [...ch.lessons, { id: newId, title, text, mandatory: false, hidden: false, demo }] })) },
  )
}
/** "חובה לקליטה" on a lesson, or off. */
export const setMandatory = (data: LearningData, lessonId: string, on: boolean): LearningData | null => (hasLesson(data, lessonId) ? mapLessons(data, lessonId, (l) => ({ ...l, mandatory: on })) : null)
/** A lesson is hidden from the agents, or shown again. Nothing is deleted, and what agents marked is kept. */
export const setLessonHidden = (data: LearningData, lessonId: string, on: boolean): LearningData | null => (hasLesson(data, lessonId) ? mapLessons(data, lessonId, (l) => ({ ...l, hidden: on })) : null)
/** A whole course is hidden from the agents, or shown again. */
export const setCourseHidden = (data: LearningData, courseId: string, on: boolean): LearningData | null => (data.courses.some((c) => c.id === courseId) ? mapCourses(data, (c) => (c.id === courseId ? { ...c, hidden: on } : c)) : null)

/** "סיימתי את השיעור", or taking the mark back. Only a lesson the agent can see can be marked. */
export function setLessonDone(data: LearningData, agentId: string, lessonId: string, on: boolean): LearningData | null {
  if (!agentId) return null
  const mine = data.done[agentId] ?? []
  if (on) {
    if (!findLesson(data.courses, lessonId)) return null
    return mine.includes(lessonId) ? data : { ...data, done: { ...data.done, [agentId]: [...mine, lessonId] } }
  }
  return mine.includes(lessonId) ? { ...data, done: { ...data.done, [agentId]: mine.filter((id) => id !== lessonId) } } : data
}
/** "סיימתי" on the profile step. */
export const setProfileDone = (data: LearningData, agentId: string): LearningData | null => (agentId ? (data.profileDone[agentId] === true ? data : { ...data, profileDone: { ...data.profileDone, [agentId]: true } }) : null)

// ------------------------------------------------------------------ the example content of the demo

const demoLesson = (id: string, title: string, text: string, mandatory = false): Lesson => ({ id, title, text, mandatory, hidden: false, demo: true })

/**
 * The invented courses of the demo. The texts explain the tools of the agent zone and nothing else: no law, no
 * contract, no legal advice, no prices, no hours and no lecturers. Every lesson is marked as example content.
 */
export function demoCourses(): Course[] {
  return [
    {
      id: 'demo-c1',
      title: 'הצעדים הראשונים באזור הסוכן',
      hidden: false,
      demo: true,
      chapters: [
        {
          id: 'demo-c1-p1',
          title: 'מתחילים',
          lessons: [
            demoLesson('demo-l1', 'איך בונים את התוכנית העסקית', 'נכנסים למסך "התוכנית שלי" ועונים על כמה שאלות קצרות: היעד השנתי, העמלה הממוצעת, וכמה פגישות והצגות נכס מובילות לעסקה.\n\nבסוף מתקבלים יעדים לשבוע: כמה פגישות, כמה הצגות נכס וכמה עסקאות. אפשר לחזור ולעדכן את התוכנית בכל זמן.', true),
            demoLesson('demo-l2', 'איך רושמים פעילות', 'במסך הבית יש כפתור "רישום פעילות". נגיעה על סוג הפעילות, והיא נרשמת להיום. אפשר להוסיף תאריך אחר והערה קצרה.\n\nכל רישום מקדם את השבוע מול היעדים שבתוכנית. בהערה לא כותבים שמות או טלפונים של לקוחות.', true),
            demoLesson('demo-l3', 'איך קוראים את "השבוע שלי"', 'הכרטיס "השבוע שלי" במסך הבית מראה לכל סוג פעילות כמה נרשם השבוע מול היעד השבועי.\n\nהשבוע מתחיל ביום ראשון ומסתיים בשבת. כדי לראות את כל הרשומות לפי יום נכנסים למסך "הפעילות שלי".'),
          ],
        },
      ],
    },
    {
      id: 'demo-c2',
      title: 'היומן, המודעות והפעמון',
      hidden: false,
      demo: true,
      chapters: [
        {
          id: 'demo-c2-p1',
          title: 'כלים ליום יום',
          lessons: [
            demoLesson('demo-l4', 'איך קובעים פגישה ביומן', 'במסך "יומן ופגישות" לוחצים "קביעת פגישה", בוחרים סוג, יום ושעה, ומוסיפים מקום או שכונה.\n\nאפשר לקבוע פגישה שחוזרת כל שבוע. אחרי שפגישה עברה אפשר לרשום אותה כפעילות בנגיעה אחת.'),
            demoLesson('demo-l5', 'איך עוקבים אחרי מכסת המודעות', 'במסך "מודעות ונכסים" רואים כמה מודעות הוקצו, כמה בשימוש וכמה נשארו.\n\nכשמשתמשים במודעה לוחצים "רישום שימוש במודעה". הרישום הוא למעקב בלבד, ושום דבר לא מתפרסם מכאן.'),
            demoLesson('demo-l6', 'מה מופיע בפעמון', 'הפעמון בראש המסך מרכז התראות: כשנשארו מעט מודעות, כשהמכסה נגמרה, כשהמשרד הוסיף מודעות, וכשהגיעה הודעה מהמשרד.\n\nנקודה אדומה על הפעמון אומרת שיש התראה שעוד לא נקראה.'),
          ],
        },
      ],
    },
  ]
}

/**
 * The example state of the demo, everything invented:
 *   the agent who is signed in: pressed "סיימתי" on the profile, finished both mandatory lessons. The plan step
 *     follows that agent's own saved plan and is never written here.
 *   demo-a1, demo-a2, demo-a3: profile done and both mandatory lessons finished (their example plans exist).
 *   demo-a4: profile done, one of the two mandatory lessons finished, and no plan (as in "צוות").
 */
export function seedLearning(meId: string): LearningData {
  const both = ['demo-l1', 'demo-l2']
  return {
    courses: demoCourses(),
    done: { [meId]: [...both], 'demo-a1': [...both, 'demo-l3'], 'demo-a2': [...both], 'demo-a3': [...both, 'demo-l4', 'demo-l5'], 'demo-a4': ['demo-l1'] },
    profileDone: { [meId]: true, 'demo-a1': true, 'demo-a2': true, 'demo-a3': true, 'demo-a4': true },
  }
}

// ------------------------------------------------------------------ reading what was kept

const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0

/**
 * Whatever stood in the learning slot, as data the screens can trust, or null when it is not that at all (the
 * caller then puts the example in). A course, a chapter or a lesson that cannot be used is dropped, and a phone
 * number that was kept in a name or a text drops its lesson.
 */
export function normalizeLearning(raw: unknown): LearningData | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, any>
  if (!Array.isArray(r.courses)) return null
  const seen = new Set<string>()
  const fresh = (id: unknown): id is string => isId(id) && !seen.has(id) && (seen.add(id), true)
  const courses: Course[] = []
  for (const c of r.courses as any[]) {
    if (!c || typeof c !== 'object' || titleError(String(c.title ?? '')) !== null || !fresh(c.id)) continue
    const chapters: Chapter[] = []
    for (const ch of Array.isArray(c.chapters) ? (c.chapters as any[]) : []) {
      if (!ch || typeof ch !== 'object' || titleError(String(ch.title ?? '')) !== null || !fresh(ch.id)) continue
      const lessons: Lesson[] = []
      for (const l of Array.isArray(ch.lessons) ? (ch.lessons as any[]) : []) {
        if (!l || typeof l !== 'object' || titleError(String(l.title ?? '')) !== null || textError(String(l.text ?? '')) !== null || !fresh(l.id)) continue
        lessons.push({ id: l.id, title: cleanTitle(l.title), text: cleanText(l.text), mandatory: l.mandatory === true, hidden: l.hidden === true, demo: l.demo !== false })
      }
      chapters.push({ id: ch.id, title: cleanTitle(ch.title), lessons })
    }
    courses.push({ id: c.id, title: cleanTitle(c.title), hidden: c.hidden === true, demo: c.demo !== false, chapters })
  }
  const lessonIds = new Set(courses.flatMap(lessonsOf).map((l) => l.id))
  const done: Record<string, string[]> = {}
  if (r.done && typeof r.done === 'object')
    for (const agentId of Object.keys(r.done)) if (Array.isArray(r.done[agentId])) done[agentId] = [...new Set((r.done[agentId] as unknown[]).filter((id): id is string => isId(id) && lessonIds.has(id)))]
  const profileDone: Record<string, boolean> = {}
  if (r.profileDone && typeof r.profileDone === 'object') for (const agentId of Object.keys(r.profileDone)) if (r.profileDone[agentId] === true) profileDone[agentId] = true
  return { courses, done, profileDone }
}
