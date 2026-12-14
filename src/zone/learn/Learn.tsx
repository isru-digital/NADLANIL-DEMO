import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BookOpen, Check, CircleCheck, FlaskConical, GraduationCap, PartyPopper, Play, Star, Target, Undo2, UserRound, Video } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../../config'
import { useLearning, usePlan, zoneActions } from '../data/store'
import { ZONE } from '../zoneNav'
import { Num } from '../activity/Activity'
import { STEP_LABEL, VIDEO_LATER, findLesson, lessonsOf, onboardingOf, progressOf, visibleCourses } from './learnMath'
import type { Course, Lesson, StepId } from './learnMath'
import '../../styles/zone-learn.css'

/**
 * "למידה" for the agent and the three steps of a new agent (prompt 23, Itzik 3.12.2026).
 *
 * The agent sees only what a manager did not hide. A lesson is a title and a short text: no video player, no link
 * out, no file and no certificate. "סיימתי את השיעור" marks it, and the mark can be taken back.
 *
 * IMPORTANT, for the real server: as everywhere in the zone, this is the interface only. A real server must never
 * hand an agent a hidden course or lesson, and must check by itself whose marks an agent may change (see roles.ts).
 */

const LEARN = `${ZONE}/learn`
const ME = CURRENT_BROKER_ID

export function MustTag() {
  return (
    <em className="ln-tag is-must" data-must>
      <Star aria-hidden /> חובה לקליטה
    </em>
  )
}
export function ExampleTag({ course = false }: { course?: boolean }) {
  return (
    <em className="ln-tag is-demo" data-example>
      <FlaskConical aria-hidden /> {course ? 'דמו' : 'תוכן לדוגמה'}
    </em>
  )
}

/** "2 מתוך 3", with the bar under it. The numbers are the big thing of a course's card. */
function ProgressLine({ done, total, name, big = false }: { done: number; total: number; name: string; big?: boolean }) {
  return (
    <div className={`ln-prog${big ? ' is-big' : ''}`} data-progress data-done={done} data-total={total}>
      <p>
        <Num className="ln-prog-num">
          {done} / {total}
        </Num>
        <span>{total === 1 ? 'שיעור הושלם' : 'שיעורים הושלמו'}</span>
      </p>
      <div className="ln-bar" role="progressbar" aria-label={`${name}: שיעורים שהושלמו`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} data-full={total > 0 && done === total ? 'yes' : 'no'}>
        <i style={{ transform: `scaleX(${total > 0 ? done / total : 0})` }} />
      </div>
    </div>
  )
}

/**
 * Prompt 50: the small ring of a course on the library screen, in place of the bare "2 / 3". The ring is the picture,
 * and the words next to it say the same thing, so nothing is told by colour alone.
 */
const RING_R = 22
const RING_LEN = 2 * Math.PI * RING_R
function ProgressRing({ done, total, percent, name }: { done: number; total: number; percent: number; name: string }) {
  const full = total > 0 && done === total
  return (
    <span className="ln-prog ln-ringrow" data-progress data-done={done} data-total={total}>
      <span className="ln-ring" role="progressbar" aria-label={`${name}: שיעורים שהושלמו`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} data-ring data-full={full ? 'yes' : 'no'}>
        <svg viewBox="0 0 52 52" aria-hidden>
          <circle className="ln-ring-track" cx="26" cy="26" r={RING_R} />
          <circle className="ln-ring-fill" cx="26" cy="26" r={RING_R} strokeDasharray={RING_LEN} strokeDashoffset={RING_LEN * (1 - (total > 0 ? done / total : 0))} />
        </svg>
        <span className="ln-ring-in" aria-hidden>
          {full ? <Check /> : <Num>{percent}%</Num>}
        </span>
      </span>
      <span className="ln-ring-words" data-ring-words>
        <Num className="ln-prog-num">{done}</Num> מתוך <Num>{total}</Num> {total === 1 ? 'שיעור הושלם' : 'שיעורים הושלמו'}
      </span>
    </span>
  )
}

/**
 * Prompt 50: where to go on from. The first lesson that is not finished, in a course that was already started when
 * there is one, and otherwise in the first course with something left. It is worked out from the same lists the
 * screen already has (the visible courses and the agent's own marks), and nothing new is kept.
 */
function nextUp(courses: Course[], mine: string[]): { course: Course; lesson: Lesson; started: boolean } | null {
  const open = courses.map((course) => ({ course, lesson: lessonsOf(course).find((l) => !mine.includes(l.id)), started: lessonsOf(course).some((l) => mine.includes(l.id)) })).filter((x): x is { course: Course; lesson: Lesson; started: boolean } => !!x.lesson)
  return open.find((x) => x.started) ?? open[0] ?? null
}

function ContinueCard({ courses, mine }: { courses: Course[]; mine: string[] }) {
  const up = nextUp(courses, mine)
  if (!up)
    return (
      <p className="ln-alldone" data-continue="done">
        <PartyPopper aria-hidden /> כל השיעורים הושלמו. כל הכבוד על ההתמדה, אפשר לחזור לכל שיעור בכל זמן.
      </p>
    )
  const all = lessonsOf(up.course)
  const any = mine.length > 0 && courses.some((c) => lessonsOf(c).some((l) => mine.includes(l.id)))
  return (
    <Link to={`${LEARN}?course=${up.course.id}&lesson=${up.lesson.id}`} className="ln-continue" data-continue={up.lesson.id} data-continue-course={up.course.id} data-act="continue">
      <span className="ln-continue-ico" aria-hidden>
        <Play />
      </span>
      <span className="ln-continue-main">
        <small data-continue-label>{any ? 'המשך מהמקום שעצרת' : 'מתחילים מכאן'}</small>
        <strong data-continue-title>{up.lesson.title}</strong>
        <span data-continue-where>
          {up.course.title}, שיעור <Num>{all.indexOf(up.lesson) + 1}</Num> מתוך <Num>{all.length}</Num>
        </span>
      </span>
      <span className="ln-continue-go">
        {any ? 'להמשך' : 'להתחלה'} <ArrowLeft aria-hidden />
      </span>
    </Link>
  )
}

// ------------------------------------------------------------------ the list of courses

function CourseList({ courses, mine }: { courses: Course[]; mine: string[] }) {
  return (
    <div className="ln" data-learn-screen="list">
      <header className="ln-head">
        <h1>למידה</h1>
        <p>הקורסים של המשרד, שיעור אחרי שיעור. מסמנים שיעור שהושלם, וההתקדמות מתעדכנת.</p>
      </header>
      {courses.length === 0 ? (
        <p className="ln-empty" data-learn-empty>
          <BookOpen aria-hidden /> עוד אין קורסים להצגה. כשהמשרד יוסיף קורס, הוא יופיע כאן.
        </p>
      ) : (
        <>
        <ContinueCard courses={courses} mine={mine} />
        <ul className="ln-courses">
          {courses.map((c) => {
            const p = progressOf(c, mine)
            return (
              <li key={c.id}>
                <Link to={`${LEARN}?course=${c.id}`} className="ln-course" data-course={c.id} data-act="course-open">
                  <span className="ln-ico" aria-hidden>
                    <GraduationCap />
                  </span>
                  <span className="ln-course-main">
                    <strong>{c.title}</strong>
                    <small>
                      <Num>{p.total}</Num> {p.total === 1 ? 'שיעור' : 'שיעורים'}
                    </small>
                    {c.demo && <ExampleTag course />}
                  </span>
                  <ArrowLeft aria-hidden className="ln-go" />
                  <ProgressRing done={p.done} total={p.total} percent={p.percent} name={c.title} />
                </Link>
              </li>
            )
          })}
        </ul>
        </>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ one course: its chapters and lessons, in order

function CourseView({ course, mine }: { course: Course; mine: string[] }) {
  const p = progressOf(course, mine)
  let n = 0
  return (
    <div className="ln" data-learn-screen="course" data-course-view={course.id}>
      <Link to={LEARN} className="ln-back" data-act="learn-back">
        <ArrowRight aria-hidden /> כל הקורסים
      </Link>
      <header className="ln-head">
        <h1>{course.title}</h1>
        {course.demo && <ExampleTag course />}
      </header>
      <section className="ln-card" aria-label="ההתקדמות בקורס">
        <ProgressLine done={p.done} total={p.total} name={course.title} big />
      </section>
      {course.chapters.map((ch) => (
        <section key={ch.id} className="ln-card" data-chapter={ch.id} aria-labelledby={`ch-${ch.id}`}>
          <h2 id={`ch-${ch.id}`}>{ch.title}</h2>
          <ol className="ln-lessons">
            {ch.lessons.map((l) => {
              n += 1
              const done = mine.includes(l.id)
              return (
                <li key={l.id}>
                  <Link to={`${LEARN}?course=${course.id}&lesson=${l.id}`} className="ln-lesson" data-lesson={l.id} data-done={done ? 'yes' : 'no'} data-act="lesson-open">
                    <span className="ln-mark" aria-hidden>
                      {done ? <Check /> : <Num>{n}</Num>}
                    </span>
                    <span className="ln-lesson-main">
                      <strong>{l.title}</strong>
                      <span className="ln-tags">
                        {done && (
                          <em className="ln-tag is-done" data-lesson-state>
                            הושלם
                          </em>
                        )}
                        {l.mandatory && <MustTag />}
                      </span>
                    </span>
                    <ArrowLeft aria-hidden className="ln-go" />
                  </Link>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
    </div>
  )
}

// ------------------------------------------------------------------ one lesson, open

function LessonView({ course, lesson, next, done }: { course: Course; lesson: Lesson; next: Lesson | null; done: boolean }) {
  // prompt 50: where this lesson stands in its course, and the lesson before it
  const all = lessonsOf(course)
  const at = all.findIndex((l) => l.id === lesson.id)
  const prev = at > 0 ? all[at - 1] : null
  return (
    <div className="ln" data-learn-screen="lesson" data-lesson-view={lesson.id} data-done={done ? 'yes' : 'no'}>
      <Link to={`${LEARN}?course=${course.id}`} className="ln-back" data-act="lesson-back">
        <ArrowRight aria-hidden /> {course.title}
      </Link>
      <div className="ln-pos" data-lesson-pos data-at={at + 1} data-of={all.length}>
        <p>
          שיעור <Num>{at + 1}</Num> מתוך <Num>{all.length}</Num>
        </p>
        <div className="ln-bar" role="progressbar" aria-label={`${course.title}: המקום של השיעור בקורס`} aria-valuemin={1} aria-valuemax={all.length} aria-valuenow={at + 1}>
          <i style={{ transform: `scaleX(${all.length > 0 ? (at + 1) / all.length : 0})` }} />
        </div>
      </div>
      <article className="ln-card ln-read">
        <div className="ln-tags">
          {lesson.mandatory && <MustTag />}
          {lesson.demo && <ExampleTag />}
        </div>
        <h1>{lesson.title}</h1>
        <div className="ln-text" data-lesson-text>
          {lesson.text.split(/\n{2,}/).map((para, i) => (
            <p key={i}>{para}</p>
          ))}
        </div>
        <p className="ln-video" data-video-later>
          <Video aria-hidden /> {VIDEO_LATER}
        </p>
        {done ? (
          <div className="ln-done" data-lesson-done>
            <p role="status">
              <CircleCheck aria-hidden /> השיעור הושלם
            </p>
            <button type="button" className="btn btn-ghost ln-undo" data-act="lesson-undo" onClick={() => zoneActions.setLessonDone(lesson.id, ME, false)}>
              <Undo2 aria-hidden /> ביטול הסימון
            </button>
          </div>
        ) : (
          // the button stays in reach while reading: on a phone it holds above the bottom bar (see zone-learn.css)
          <div className="ln-finish-hold" data-finish-hold>
            <button type="button" className="btn btn-gold ln-finish" data-act="lesson-done" onClick={() => zoneActions.setLessonDone(lesson.id, ME, true)}>
              <Check aria-hidden /> סיימתי את השיעור
            </button>
          </div>
        )}
        {(prev || next) && (
          <nav className="ln-pager" aria-label="מעבר בין השיעורים" data-lesson-pager>
            {next && (
              <Link to={`${LEARN}?course=${course.id}&lesson=${next.id}`} className="ln-next" data-act="lesson-next">
                <span>
                  <small>השיעור הבא</small>
                  <strong>{next.title}</strong>
                </span>
                <ArrowLeft aria-hidden />
              </Link>
            )}
            {prev && (
              <Link to={`${LEARN}?course=${course.id}&lesson=${prev.id}`} className="ln-next ln-prev" data-act="lesson-prev">
                <ArrowRight aria-hidden />
                <span>
                  <small>השיעור הקודם</small>
                  <strong>{prev.title}</strong>
                </span>
              </Link>
            )}
          </nav>
        )}
      </article>
    </div>
  )
}

export default function LearnScreen() {
  const data = useLearning()
  const [params] = useSearchParams()
  const courses = useMemo(() => visibleCourses(data.courses), [data.courses])
  const mine = data.done[ME] ?? []
  const course = courses.find((c) => c.id === params.get('course'))
  const found = course && params.get('lesson') ? findLesson(data.courses, params.get('lesson')!) : null
  // an address of a hidden or a missing course or lesson falls back to what the agent can see
  if (course && found && found.course.id === course.id) return <LessonView course={course} lesson={found.lesson} next={found.next} done={mine.includes(found.lesson.id)} />
  if (course) return <CourseView course={course} mine={mine} />
  return <CourseList courses={courses} mine={mine} />
}

// ------------------------------------------------------------------ "קליטה למשרד": the three steps of a new agent

const STEP: Record<StepId, { icon: LucideIcon; to: string; go: string }> = {
  profile: { icon: UserRound, to: `${ZONE}/profile`, go: 'למסך הפרופיל' },
  plan: { icon: Target, to: `${ZONE}/plan`, go: 'לתוכנית שלי' },
  lessons: { icon: GraduationCap, to: LEARN, go: 'למסך הלמידה' },
}

/** The state of the signed-in agent's three steps. The plan step follows the agent's own saved plan. */
export function useMyOnboarding() {
  const data = useLearning()
  const plan = usePlan()
  return useMemo(() => onboardingOf(data, ME, plan.done), [data, plan.done])
}

/**
 * The card of the three steps. On the home (`compact`) it shrinks to one quiet line once everything is finished;
 * on its own screen it always shows the steps.
 */
export function OnboardingCard({ compact = false }: { compact?: boolean }) {
  const o = useMyOnboarding()
  if (compact && o.complete)
    return (
      <p className="ln-onb-done" data-onboarding="complete" data-done-count={o.doneCount}>
        <PartyPopper aria-hidden /> הקליטה הושלמה
      </p>
    )
  const Title = compact ? 'h2' : 'h1'
  return (
    <section className="ln-onb" data-onboarding={o.complete ? 'complete' : 'open'} data-done-count={o.doneCount} aria-label="קליטה למשרד">
      <header className="ln-onb-head">
        <div>
          <Title>{o.complete ? 'הקליטה הושלמה' : 'קליטה למשרד'}</Title>
          <p>{o.complete ? 'כל שלושת הצעדים הושלמו. אפשר לחזור לכל אחד מהם בכל זמן.' : 'שלושה צעדים קצרים, לפי הסדר.'}</p>
        </div>
        <p className="ln-onb-count" data-onb-count>
          <Num>{o.doneCount} / 3</Num>
        </p>
      </header>
      <ol className="ln-steps">
        {o.steps.map((s, i) => {
          const def = STEP[s.id]
          // prompt 50: the step to do now is the first one that is not finished
          const current = !s.done && o.steps.findIndex((x) => !x.done) === i
          return (
            <li key={s.id} className="ln-step" data-step={s.id} data-done={s.done ? 'yes' : 'no'} data-current={current ? 'yes' : 'no'} aria-current={current ? 'step' : undefined}>
              <span className="ln-mark" aria-hidden>
                {s.done ? <Check /> : <Num>{i + 1}</Num>}
              </span>
              <div className="ln-step-main">
                <strong>{STEP_LABEL[s.id]}</strong>
                {current && (
                  <em className="ln-tag is-now" data-step-now>
                    הצעד הבא
                  </em>
                )}
                <span className="ln-step-state" data-step-state>
                  {s.done ? (
                    'הושלם'
                  ) : s.id === 'profile' ? (
                    'ממלאים את הפרטים, ואז מסמנים כאן "סיימתי".'
                  ) : s.id === 'plan' ? (
                    'הצעד יושלם כשתהיה תוכנית שמורה.'
                  ) : (
                    <>
                      הושלמו <Num>{o.mandatory.done}</Num> מתוך <Num>{o.mandatory.total}</Num> שיעורי חובה.
                    </>
                  )}
                </span>
                <div className="ln-step-acts">
                  <Link to={def.to} className="ln-step-go" data-act="step-go">
                    <def.icon aria-hidden /> {def.go} <ArrowLeft aria-hidden />
                  </Link>
                  {s.id === 'profile' && !s.done && (
                    <button type="button" className="btn btn-gold ln-step-btn" data-act="profile-done" onClick={() => zoneActions.setProfileStepDone(ME)}>
                      <Check aria-hidden /> סיימתי
                    </button>
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/** The screen of "קליטה למשרד": the same three steps, as a page of their own. */
export function OnboardingScreen() {
  return (
    <div className="ln" data-onboarding-screen>
      <OnboardingCard />
    </div>
  )
}
