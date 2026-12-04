import { useEffect, useId, useMemo, useState } from 'react'
import { Check, CircleCheck, Eye, EyeOff, FlaskConical, Pencil, Plus } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../../config'
import { brokerById } from '../../data/demo'
import { Modal } from '../../components/ui'
import { useLearning, usePlan, useTeam, useZone, useZoneIsDemo, zoneActions } from '../data/store'
import { Num } from '../activity/Activity'
import { NO_DETAILS_HELP, STEP_SHORT, TEXT_MAX, TITLE_MAX, cleanText, forManager, lessonsOf, onboardingOf, textError, titleError } from './learnMath'
import type { Course, OnboardingForManager } from './learnMath'
import { ExampleTag, MustTag } from './Learn'
import '../../styles/zone-learn.css'

/**
 * "ניהול תוכן" for a manager (prompt 23, Itzik 3.12.2026): the courses, their chapters and lessons, what is
 * "חובה לקליטה", what is hidden from the agents, and where every agent stands in the three steps of a new agent.
 * Nothing is ever deleted here: a course or a lesson can only be hidden, and shown again.
 *
 * What a manager is handed about an agent is the three steps and nothing else: how many are finished and which are
 * open. Not which lessons that are not "חובה לקליטה" the agent finished, not the CRM, no notes and no meetings.
 *
 * IMPORTANT, for the real server: the permissions here are in the interface only. A real server must take the role
 * from the signed-in account, refuse every change of content from anyone who is not a manager, and hand a manager
 * only the three steps of an agent (see roles.ts and the comment on changeLearning in data/store.ts).
 */

type AgentRow = { id: string; name: string; demo: boolean; state: OnboardingForManager }

/** Every agent of the office with the state of the three steps, and only that. */
function useOnboardingRows(): AgentRow[] {
  const agents = useZone((d) => d.agents)
  const team = useTeam()
  const myPlan = usePlan()
  const learning = useLearning()
  const isDemo = useZoneIsDemo()
  return useMemo(() => {
    const me = brokerById(CURRENT_BROKER_ID)
    const people = [{ id: me.id, name: me.name, demo: isDemo }, ...agents.filter((a) => a.role === 'agent' && a.id !== me.id).map((a) => ({ id: a.id, name: a.name, demo: a.demo }))]
    return people.map((p) => {
      const planDone = p.id === me.id ? myPlan.done : team.plans[p.id]?.done === true
      return { ...p, state: forManager(onboardingOf(learning, p.id, planDone)) }
    })
  }, [agents, team, myPlan, learning, isDemo])
}

function DemoMark() {
  return (
    <em className="ln-tag is-demo" data-demo-agent>
      <FlaskConical aria-hidden /> דמו
    </em>
  )
}
function HiddenTag() {
  return (
    <em className="ln-tag is-hidden" data-hidden-tag>
      <EyeOff aria-hidden /> מוסתר מהסוכנים
    </em>
  )
}

function AgentsCard() {
  const rows = useOnboardingRows()
  return (
    <section className="ln-card" data-content="agents" aria-labelledby="ln-agents-h">
      <h2 id="ln-agents-h">קליטת סוכנים</h2>
      <p className="ln-note" data-agents-note>
        כאן מופיעים רק שלושת צעדי הקליטה של כל סוכן: כמה הושלמו ואיזה צעד פתוח.
      </p>
      <ul className="ln-agents">
        {rows.map((r) => (
          <li key={r.id} className="ln-agent" data-agent={r.id} data-done-count={r.state.doneCount} data-complete={r.state.complete ? 'yes' : 'no'}>
            <p className="ln-agent-name">
              <strong>{r.name}</strong>
              {r.demo && <DemoMark />}
            </p>
            <p className="ln-agent-count" data-agent-count>
              <Num className="ln-agent-num">
                {r.state.doneCount} / {r.state.total}
              </Num>
              <span>צעדים הושלמו</span>
            </p>
            {r.state.complete ? (
              <p className="ln-agent-open is-done" data-agent-open>
                <CircleCheck aria-hidden /> הקליטה הושלמה
              </p>
            ) : (
              <p className="ln-agent-open" data-agent-open>
                <span>פתוח:</span>
                {r.state.open.map((s) => (
                  <em key={s} className="ln-tag is-open" data-open-step={s}>
                    {STEP_SHORT[s]}
                  </em>
                ))}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

// ------------------------------------------------------------------ the form: a course, a chapter or a lesson

type Edit =
  | { kind: 'course'; id?: string; title: string }
  | { kind: 'chapter'; courseId: string; id?: string; title: string }
  | { kind: 'lesson'; courseId: string; chapterId: string; id?: string; title: string; text: string }

const FORM_TITLE = {
  course: ['קורס חדש', 'שינוי שם הקורס'],
  chapter: ['פרק חדש', 'שינוי שם הפרק'],
  lesson: ['שיעור חדש', 'עריכת שיעור'],
} as const
const NAME_LABEL = { course: 'שם הקורס', chapter: 'שם הפרק', lesson: 'שם השיעור' } as const

function ContentForm({ edit, onClose, onDone }: { edit: Edit | null; onClose: () => void; onDone: (text: string) => void }) {
  const id = useId()
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [tried, setTried] = useState(false)
  useEffect(() => {
    if (edit) {
      setTitle(edit.title)
      setText(edit.kind === 'lesson' ? edit.text : '')
      setTried(false)
    }
  }, [edit])
  if (!edit) return null
  const kind = edit.kind
  const isNew = !edit.id
  const titleBad = titleError(title)
  const textBad = kind === 'lesson' ? textError(text) : null
  // a phone number or a text that is too long is said at once; what is still missing only after a try to save
  const showTitle = titleBad && (tried || title.trim() !== '') ? titleBad : null
  const showText = textBad && (tried || text.trim() !== '') ? textBad : null
  const used = cleanText(text).length

  const save = async () => {
    setTried(true)
    if (titleBad || textBad) return
    const ok = edit.kind === 'course' ? await zoneActions.saveCourse({ id: edit.id, title }) : edit.kind === 'chapter' ? await zoneActions.saveChapter({ courseId: edit.courseId, id: edit.id, title }) : await zoneActions.saveLesson({ courseId: edit.courseId, chapterId: edit.chapterId, id: edit.id, title, text })
    if (!ok) return
    onClose()
    onDone(kind === 'course' ? (isNew ? 'הקורס נוסף.' : 'שם הקורס עודכן.') : kind === 'chapter' ? (isNew ? 'הפרק נוסף.' : 'שם הפרק עודכן.') : isNew ? 'השיעור נוסף.' : 'השיעור עודכן.')
  }

  return (
    <Modal open onClose={onClose} title={FORM_TITLE[kind][isNew ? 0 : 1]} subtitle={kind === 'lesson' ? 'שם וטקסט קצר. בלי סרטון, בלי קישור ובלי קובץ.' : undefined}>
      <div className="modal-body ln-form" data-content="form" data-kind={kind}>
        <div className="ln-field">
          <label htmlFor={`${id}-title`}>{NAME_LABEL[kind]}</label>
          <input id={`${id}-title`} type="text" className="ln-input" value={title} maxLength={TITLE_MAX + 20} autoComplete="off" enterKeyHint={kind === 'lesson' ? 'next' : 'done'} data-f="title" aria-invalid={!!showTitle} aria-describedby={`${id}-title-help${showTitle ? ` ${id}-title-err` : ''}`} onChange={(e) => setTitle(e.target.value)} />
          <p className="ln-help" id={`${id}-title-help`}>
            עד <Num>{TITLE_MAX}</Num> תווים. {NO_DETAILS_HELP}.
          </p>
          {showTitle && (
            <p className="ln-error" id={`${id}-title-err`} role="alert" data-content-error="title">
              {showTitle}
            </p>
          )}
        </div>
        {kind === 'lesson' && (
          <div className="ln-field">
            <label htmlFor={`${id}-text`}>הטקסט של השיעור</label>
            <textarea id={`${id}-text`} className="ln-input ln-area" rows={6} value={text} maxLength={TEXT_MAX + 100} data-f="text" aria-invalid={!!showText} aria-describedby={`${id}-text-help${showText ? ` ${id}-text-err` : ''}`} onChange={(e) => setText(e.target.value)} />
            <p className="ln-help" id={`${id}-text-help`}>
              <Num>
                {used} / {TEXT_MAX}
              </Num>{' '}
              תווים. {NO_DETAILS_HELP}.
            </p>
            {showText && (
              <p className="ln-error" id={`${id}-text-err`} role="alert" data-content-error="text">
                {showText}
              </p>
            )}
          </div>
        )}
        <div className="ln-actions">
          <button type="button" className="btn btn-gold" data-act="content-save" onClick={save}>
            <Check aria-hidden /> שמירה
          </button>
          <button type="button" className="btn btn-ghost" data-act="content-cancel" onClick={onClose}>
            ביטול
          </button>
        </div>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ the courses

/** A switch with its words next to it: "חובה לקליטה", or "מוצג לסוכנים". */
function Switch({ on, label, act, onChange }: { on: boolean; label: string; act: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="ln-switch" data-act={act} onClick={() => onChange(!on)}>
      <i aria-hidden />
      <span>{label}</span>
    </button>
  )
}

function CourseCard({ course, onEdit, onDone }: { course: Course; onEdit: (e: Edit) => void; onDone: (text: string) => void }) {
  const total = lessonsOf(course).length
  const hideCourse = async (on: boolean) => {
    if (await zoneActions.setCourseHidden(course.id, on)) onDone(on ? 'הקורס הוסתר מהסוכנים.' : 'הקורס מוצג שוב לסוכנים.')
  }
  return (
    <section className="ln-card ln-m-course" data-m-course={course.id} data-hidden={course.hidden ? 'yes' : 'no'} aria-labelledby={`mc-${course.id}`}>
      <header className="ln-m-head">
        <div className="ln-m-title">
          <h3 id={`mc-${course.id}`}>{course.title}</h3>
          <span className="ln-tags">
            <em className="ln-tag is-plain">
              <Num>{total}</Num> {total === 1 ? 'שיעור' : 'שיעורים'}
            </em>
            {course.demo && <ExampleTag course />}
            {course.hidden && <HiddenTag />}
          </span>
        </div>
        <div className="ln-m-acts">
          <button type="button" className="ln-mini" data-act="course-edit" onClick={() => onEdit({ kind: 'course', id: course.id, title: course.title })}>
            <Pencil aria-hidden /> שינוי שם
          </button>
          <button type="button" className="ln-mini" data-act="chapter-add" onClick={() => onEdit({ kind: 'chapter', courseId: course.id, title: '' })}>
            <Plus aria-hidden /> פרק חדש
          </button>
          <button type="button" className="ln-mini" data-act="course-hide" aria-pressed={course.hidden} onClick={() => hideCourse(!course.hidden)}>
            {course.hidden ? <Eye aria-hidden /> : <EyeOff aria-hidden />} {course.hidden ? 'הצגה לסוכנים' : 'הסתרה מהסוכנים'}
          </button>
        </div>
      </header>
      {course.chapters.length === 0 && <p className="ln-note">עוד אין פרקים בקורס. מוסיפים פרק, ואז שיעורים.</p>}
      {course.chapters.map((ch) => (
        <div key={ch.id} className="ln-m-chapter" data-m-chapter={ch.id}>
          <div className="ln-m-chead">
            <h4>{ch.title}</h4>
            <div className="ln-m-acts">
              <button type="button" className="ln-mini" data-act="chapter-edit" onClick={() => onEdit({ kind: 'chapter', courseId: course.id, id: ch.id, title: ch.title })}>
                <Pencil aria-hidden /> שינוי שם
              </button>
              <button type="button" className="ln-mini" data-act="lesson-add" onClick={() => onEdit({ kind: 'lesson', courseId: course.id, chapterId: ch.id, title: '', text: '' })}>
                <Plus aria-hidden /> שיעור חדש
              </button>
            </div>
          </div>
          {ch.lessons.length === 0 && <p className="ln-note">עוד אין שיעורים בפרק.</p>}
          <ul className="ln-m-lessons">
            {ch.lessons.map((l) => (
              <li key={l.id} className="ln-m-lesson" data-m-lesson={l.id} data-mandatory={l.mandatory ? 'yes' : 'no'} data-hidden={l.hidden ? 'yes' : 'no'}>
                <div className="ln-m-ltitle">
                  <strong>{l.title}</strong>
                  <span className="ln-tags">
                    {l.mandatory && <MustTag />}
                    {l.demo && <ExampleTag />}
                    {l.hidden && <HiddenTag />}
                  </span>
                </div>
                <div className="ln-m-lacts">
                  <Switch on={l.mandatory} label="חובה לקליטה" act="lesson-must" onChange={async (on) => (await zoneActions.setLessonMandatory(l.id, on)) && onDone(on ? 'השיעור סומן כחובה לקליטה.' : 'הסימון "חובה לקליטה" הוסר.')} />
                  <Switch on={!l.hidden} label="מוצג לסוכנים" act="lesson-show" onChange={async (on) => (await zoneActions.setLessonHidden(l.id, !on)) && onDone(on ? 'השיעור מוצג שוב לסוכנים.' : 'השיעור הוסתר מהסוכנים.')} />
                  <button type="button" className="ln-mini" data-act="lesson-edit" onClick={() => onEdit({ kind: 'lesson', courseId: course.id, chapterId: ch.id, id: l.id, title: l.title, text: l.text })}>
                    <Pencil aria-hidden /> עריכה
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

export default function ContentScreen() {
  const data = useLearning()
  const [edit, setEdit] = useState<Edit | null>(null)
  const [status, setStatus] = useState('')
  return (
    <div className="ln ln-m" data-content-screen>
      <header className="ln-head">
        <h1>ניהול תוכן</h1>
        <p>הקורסים שהסוכנים רואים במסך "למידה", ומצב הקליטה של כל סוכן. שום דבר לא נמחק: אפשר להסתיר, ולהציג שוב.</p>
      </header>
      {status && (
        <p className="ln-status" role="status" data-content-status key={status}>
          <Check aria-hidden /> {status}
        </p>
      )}
      <AgentsCard />
      <div className="ln-m-bar">
        <h2>קורסים</h2>
        <button type="button" className="btn btn-gold" data-act="course-add" onClick={() => setEdit({ kind: 'course', title: '' })}>
          <Plus aria-hidden /> קורס חדש
        </button>
      </div>
      {data.courses.length === 0 && <p className="ln-empty">עוד אין קורסים. מתחילים ב"קורס חדש".</p>}
      {data.courses.map((c) => (
        <CourseCard key={c.id} course={c} onEdit={setEdit} onDone={setStatus} />
      ))}
      <ContentForm edit={edit} onClose={() => setEdit(null)} onDone={setStatus} />
    </div>
  )
}
