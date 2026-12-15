import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ChangeEvent, DragEvent, ReactNode } from 'react'
import { AnimatePresence, motion, useDragControls, useReducedMotion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Camera, Check, Eye, FileCheck, ImagePlus, Pencil, ShieldCheck, Sparkles, Upload, WandSparkles, X } from 'lucide-react'
import { EASE } from '../components/ui'
import { areaOptions, clientOptions, firstLineIdeas, firstName, languageOptions, offHoursIdeas, sampleProfile, specialtyOptions, styleOptions } from './agentData'
import type { AgentProfile } from './agentData'
import { readImage, useAgent } from './useAgent'
import ProfilePreview from './ProfilePreview'
import { signedIn } from '../auth/session'
import '../styles/agent.css'

const TOTAL = 15
/** the place after the last question: the summary "הכול מוכן?". It is kept as the step, so a return opens it again. */
export const SUMMARY_STEP = TOTAL

type Step = {
  kicker: string
  title: string
  hint?: string
  optional?: boolean
  valid: (p: AgentProfile) => boolean
}

const steps: Step[] = [
  { kicker: 'נתחיל בהיכרות', title: 'איך קוראים לך?', hint: 'ככה השם יופיע בדף, וגם בגוגל.', valid: (p) => p.name.trim().length >= 2 },
  { kicker: 'עכשיו הפנים', title: 'תמונה שלך', hint: 'לקוח רוצה לדעת עם מי הוא מדבר. פנים ברורות ורקע פשוט עובדים הכי טוב.', optional: true, valid: () => true },
  { kicker: 'הצעד היחיד שלא כיף', title: 'רישיון מתווך', hint: 'מעלים צילום או קובץ, והצוות בודק. זה מה שגורם ללקוחות לסמוך על הדף.', optional: true, valid: () => true },
  { kicker: 'כמה זמן אתם בזה?', title: 'שנות ניסיון', valid: () => true },
  { kicker: 'המפה נדלקת', title: 'איפה אתם עובדים?', hint: 'אפשר לבחור כמה אזורים. תראו אותם נדלקים במפה.', valid: (p) => p.areas.length > 0 },
  { kicker: 'מה אתם הכי טובים בו', title: 'ההתמחויות שלכם', hint: 'עד ארבע, כדי שהדף יהיה חד.', valid: (p) => p.specialties.length > 0 },
  { kicker: 'מי מגיע אליכם', title: 'עם איזה לקוחות אתם עובדים?', valid: () => true },
  { kicker: 'בשפה שלהם', title: 'באילו שפות אפשר לדבר איתכם?', valid: (p) => p.languages.length > 0 },
  { kicker: 'האופי שלכם', title: 'איך אתם עובדים?', hint: 'בוחרים את מה שהכי דומה. אין תשובה לא נכונה.', valid: (p) => !!p.style },
  { kicker: 'קצת משחק', title: 'לקוחות אומרים שאתם...', hint: 'שלוש מילים, בלי להתאמץ.', optional: true, valid: () => true },
  { kicker: 'הסיפור שלכם', title: 'העסקה שאתם הכי גאים בה', hint: 'שתיים או שלוש שורות. אפשר לדלג ולחזור אחר כך.', optional: true, valid: () => true },
  { kicker: 'פגישה ראשונה', title: 'המשפט הראשון שלכם ללקוח חדש', hint: 'הוא יופיע בדף כציטוט גדול.', optional: true, valid: () => true },
  { kicker: 'הצד האנושי', title: 'מה עושים כשלא עובדים?', hint: 'לקוחות אוהבים לדעת עם מי הם מדברים.', optional: true, valid: () => true },
  { kicker: 'כמעט שם', title: 'תמונות נוספות', hint: 'אפשר עד שלוש. אם אין עכשיו, מדלגים.', optional: true, valid: () => true },
  { kicker: 'השאלה האחרונה', title: 'איך מגיעים אליכם?', hint: 'לקוחות יוכלו ללחוץ ולדבר איתכם ישר מהדף.', valid: (p) => p.phone.replace(/\D/g, '').length >= 9 },
]

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`ag-chip${on ? ' is-on' : ''}`} aria-pressed={on} onClick={onClick}>
      {on && <Check />}
      {children}
    </button>
  )
}

const toggle = (list: string[], v: string, max = 99) => (list.includes(v) ? list.filter((x) => x !== v) : list.length >= max ? list : [...list, v])

function PhotoField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const take = async (file?: File | null) => {
    if (!file) return
    try {
      onChange(await readImage(file))
    } catch {
      /* not an image */
    }
  }
  return (
    <div className="ag-photo-field">
      <div
        className={`ag-drop${over ? ' is-over' : ''}${value ? ' has-photo' : ''}`}
        onDragOver={(e: DragEvent) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e: DragEvent) => {
          e.preventDefault()
          setOver(false)
          take(e.dataTransfer.files?.[0])
        }}
      >
        {value ? (
          <img src={value} alt="" />
        ) : (
          <span className="ag-drop-empty">
            <Camera />
            <b>גוררים תמונה לכאן</b>
            <small>או לוחצים לבחירה</small>
          </span>
        )}
        <button type="button" className="ag-drop-hit" onClick={() => input.current?.click()} aria-label="בחירת תמונה" />
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e: ChangeEvent<HTMLInputElement>) => take(e.target.files?.[0])} />
      <div className="ag-photo-actions">
        <button type="button" className="btn btn-gold btn-sm" onClick={() => input.current?.click()}>
          <Upload /> {value ? 'להחליף תמונה' : 'להעלות תמונה'}
        </button>
        {/* the example user's picture, licence and whole profile are shortcuts for a presentation of the demo:
            on a real person's page they would put her face and her name in place of theirs */}
        {!signedIn && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(sampleProfile.photo)}>
            תמונת דוגמה
          </button>
        )}
        {value && (
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => onChange('')}>
            <X /> הסרה
          </button>
        )}
      </div>
    </div>
  )
}

function GalleryField({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const take = async (files: FileList | null) => {
    if (!files) return
    const room = 3 - value.length
    const next: string[] = []
    for (const f of Array.from(files).slice(0, room)) {
      try {
        next.push(await readImage(f, 800))
      } catch {
        /* skip */
      }
    }
    onChange([...value, ...next])
  }
  return (
    <div className="ag-gallery">
      {value.map((src, i) => (
        <div key={i} className="ag-gal-item">
          <img src={src} alt="" />
          <button type="button" aria-label="הסרה" onClick={() => onChange(value.filter((_, j) => j !== i))}>
            <X />
          </button>
        </div>
      ))}
      {value.length < 3 && (
        <button type="button" className="ag-gal-add" onClick={() => input.current?.click()}>
          <ImagePlus />
          <span>הוספת תמונה</span>
        </button>
      )}
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => take(e.target.files)} />
    </div>
  )
}

/** What the summary shows for each question: its short name and the answer as it was given ("" when nothing was). */
function answersOf(p: AgentProfile): { label: string; value: string; thumb?: string }[] {
  const list = (l: string[]) => l.join(', ')
  const years = p.years === 0 ? 'בתחילת הדרך' : p.years === 1 ? 'שנה אחת' : `${p.years} שנים`
  return [
    { label: 'שם', value: [p.name.trim(), p.name.trim() ? (p.gender === 'f' ? 'מתווכת' : 'מתווך') : '', p.office.trim()].filter(Boolean).join(', ') },
    { label: 'תמונה', value: p.photo ? 'נבחרה תמונה' : '', thumb: p.photo },
    { label: 'רישיון מתווך', value: [p.licenseNo.trim() ? `מספר ${p.licenseNo.trim()}` : '', p.licenseFile ? 'הקובץ הועלה' : ''].filter(Boolean).join(', ') },
    { label: 'שנות ניסיון', value: years },
    { label: 'אזורים', value: list(p.areas.map((id) => areaOptions.find((a) => a.id === id)?.label ?? id)) },
    { label: 'התמחויות', value: list(p.specialties) },
    { label: 'לקוחות', value: list(p.clients) },
    { label: 'שפות', value: list(p.languages) },
    { label: 'סגנון עבודה', value: styleOptions.find((o) => o.id === p.style)?.title ?? '' },
    { label: 'שלוש מילים', value: list(p.threeWords.map((w) => w.trim()).filter(Boolean)) },
    { label: 'העסקה שהכי גאים בה', value: p.proudDeal.trim() },
    { label: 'המשפט הראשון ללקוח', value: p.firstLine.trim() },
    { label: 'מחוץ לעבודה', value: p.offHours.trim() },
    { label: 'תמונות נוספות', value: p.gallery.length === 0 ? '' : p.gallery.length === 1 ? 'תמונה אחת' : `${p.gallery.length} תמונות` },
    { label: 'יצירת קשר', value: [p.phone.trim(), p.whatsapp.trim() && p.whatsapp.trim() !== p.phone.trim() ? `וואטסאפ ${p.whatsapp.trim()}` : '', p.email.trim()].filter(Boolean).join(', ') },
  ]
}

/**
 * The preview of the page on a phone and a tablet, where there is no room for it beside the questions: a small
 * floating button, and a sheet that rises from the bottom with the same card (ProfilePreview). The sheet closes
 * with a tap outside it, with its button, with Escape and with a swipe down on its top.
 * The button never sits on "הבא" and "הקודם" (or on the small links at the foot of the screen): when they come
 * under it, it moves up, above them.
 */
function PhonePreview({ profile }: { profile: AgentProfile }) {
  const [open, setOpen] = useState(false)
  const fab = useRef<HTMLButtonElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const drag = useDragControls()
  const still = useReducedMotion()

  // the button keeps clear of the buttons of the questionnaire
  useEffect(() => {
    let frame = 0
    let lift = 0
    const place = () => {
      frame = 0
      const b = fab.current
      if (!b) return
      const now = b.getBoundingClientRect()
      if (now.width === 0) return
      // where the button rests when nothing is under it
      let top = now.top + lift
      let bottom = now.bottom + lift
      let next = 0
      for (let i = 0; i < 3; i++) {
        const hits = [...document.querySelectorAll<HTMLElement>('.ag-nav .btn, .ag-fill, [data-foot] button, [data-foot] a')]
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.left < now.right + 8 && now.left - 8 < r.right && r.top < bottom - next + 8 && top - next - 8 < r.bottom)
        if (!hits.length) break
        next = bottom - Math.min(...hits.map((r) => r.top)) + 10
      }
      if (next !== lift) {
        lift = next
        b.style.setProperty('--lift', `${-lift}px`)
      }
    }
    const ask = () => {
      if (!frame) frame = requestAnimationFrame(place)
    }
    place()
    const watch = new ResizeObserver(ask)
    watch.observe(document.body)
    window.addEventListener('scroll', ask, { passive: true })
    window.addEventListener('resize', ask)
    return () => {
      cancelAnimationFrame(frame)
      watch.disconnect()
      window.removeEventListener('scroll', ask)
      window.removeEventListener('resize', ask)
    }
  }, [])

  // open: the page behind does not scroll, Escape closes, and the focus goes to the sheet and back
  useEffect(() => {
    if (!open) return
    const was = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeBtn.current?.focus()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', key)
    const back = fab.current
    return () => {
      document.body.style.overflow = was
      window.removeEventListener('keydown', key)
      back?.focus()
    }
  }, [open])

  return createPortal(
    <>
      <button ref={fab} type="button" className="ag-peek" data-act="preview-open" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <Eye aria-hidden /> ככה הדף נראה
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="ag-sheet-wrap" data-preview-sheet initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: still ? 0 : 0.2 }} onClick={() => setOpen(false)}>
            <motion.div
              className="ag-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="תצוגה מקדימה של הדף"
              drag="y"
              dragControls={drag}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.7 }}
              onDragEnd={(_, info) => (info.offset.y > 90 || info.velocity.y > 600) && setOpen(false)}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: still ? 0 : 0.28, ease: EASE }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="ag-sheet-head" data-sheet-grip onPointerDown={(e) => drag.start(e)}>
                <i className="ag-sheet-grip" aria-hidden />
                <b>הדף שלכם, בזמן אמת</b>
                <button ref={closeBtn} type="button" className="ag-sheet-x" data-act="preview-close" aria-label="סגירת התצוגה" onPointerDown={(e) => e.stopPropagation()} onClick={() => setOpen(false)}>
                  <X aria-hidden />
                </button>
              </div>
              <div className="ag-sheet-body" data-sheet-scroll>
                <ProfilePreview profile={profile} />
                <p className="ag-sheet-note">התצוגה מתעדכנת עם כל תשובה. את הדף המלא רואים אחרי הבנייה.</p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body,
  )
}

/**
 * `only` (prompt 52): one question, opened from the dashboard of the finished page to add what is missing. The page
 * stays built, nothing of the place in the questionnaire changes, and `onDone` goes back to the dashboard.
 */
export default function AgentWizard({ only, onDone }: { only?: number; onDone?: () => void } = {}) {
  const { step: saved, profile, patch, setProfile: set } = useAgent()
  const p = profile
  const [dir, setDir] = useState(1)
  const [making, setMaking] = useState(false)
  // a question opened from the summary: it is not kept as the place in the questionnaire, so the summary stays the
  // place to come back to, also for someone who leaves in the middle
  const [editing, setEditing] = useState<number | null>(null)
  const licenseInput = useRef<HTMLInputElement>(null)
  const fixed = only ?? editing
  const onSummary = fixed === null && saved >= TOTAL
  const step = fixed ?? Math.max(0, Math.min(TOTAL - 1, saved))
  const s = steps[step]
  const ok = s.valid(profile)
  const answers = answersOf(profile)
  const missing = steps.map((st, i) => (st.valid(profile) ? '' : answers[i].label)).filter(Boolean)

  const go = (n: number) => {
    setDir(n > step ? 1 : -1)
    patch({ step: Math.max(0, Math.min(TOTAL, n)) })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const edit = (n: number) => {
    setDir(-1)
    setEditing(n)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const toSummary = () => {
    setDir(1)
    setEditing(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const finish = () => {
    setMaking(true)
    window.setTimeout(() => patch({ stage: 'ready', step: 0 }), 3600)
  }
  const fillSample = () => {
    set({ ...sampleProfile, photo: profile.photo || sampleProfile.photo })
    setDir(1)
    patch({ step: TOTAL - 1 })
  }

  const body = (): ReactNode => {
    switch (step) {
      case 0:
        return (
          <div className="ag-fields">
            <label className="ag-field">
              <span>שם מלא</span>
              <input value={p.name} onChange={(e) => set({ name: e.target.value })} placeholder="למשל: ישראל ישראלי" autoFocus />
            </label>
            <div className="ag-field">
              <span>איך פונים אליכם?</span>
              <div className="ag-chips">
                <Chip on={p.gender === 'm'} onClick={() => set({ gender: 'm' })}>
                  מתווך
                </Chip>
                <Chip on={p.gender === 'f'} onClick={() => set({ gender: 'f' })}>
                  מתווכת
                </Chip>
              </div>
            </div>
            <label className="ag-field">
              <span>משרד או סוכנות (לא חובה)</span>
              <input value={p.office} onChange={(e) => set({ office: e.target.value })} placeholder="למשל: מתווכת עצמאית" />
            </label>
          </div>
        )
      case 1:
        return <PhotoField value={p.photo} onChange={(v) => set({ photo: v })} />
      case 2:
        return (
          <div className="ag-fields">
            <div className="ag-license">
              <input ref={licenseInput} type="file" accept="image/*,application/pdf" hidden onChange={(e) => set({ licenseFile: e.target.files?.[0]?.name ?? '' })} />
              <button type="button" className={`ag-license-btn${p.licenseFile ? ' is-done' : ''}`} onClick={() => licenseInput.current?.click()}>
                <span>{p.licenseFile ? <FileCheck /> : <Upload />}</span>
                <b>{p.licenseFile ? p.licenseFile : 'העלאת צילום או קובץ של הרישיון'}</b>
                <small>{p.licenseFile ? 'הועלה. אפשר להחליף' : 'תמונה או PDF'}</small>
              </button>
              {!signedIn && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ licenseFile: sampleProfile.licenseFile, licenseNo: p.licenseNo || sampleProfile.licenseNo })}>
                  קובץ דוגמה
                </button>
              )}
            </div>
            <label className="ag-field">
              <span>מספר רישיון</span>
              <input value={p.licenseNo} onChange={(e) => set({ licenseNo: e.target.value })} inputMode="numeric" placeholder="למשל: 123456" />
            </label>
            <p className="ag-note">
              <ShieldCheck /> הקובץ נשמר רק בדפדפן שלכם, ובדמו אין בדיקה אמיתית. במוצר האמיתי השלב הזה חובה והצוות מאשר כל רישיון.
            </p>
          </div>
        )
      case 3:
        return (
          <div className="ag-years">
            <div className="ag-years-n">
              <b className="num">{p.years}</b>
              <span>{p.years === 1 ? 'שנה' : 'שנים'}</span>
            </div>
            <input type="range" min={0} max={40} value={p.years} onChange={(e) => set({ years: Number(e.target.value) })} aria-label="שנות ניסיון" />
            <small>{p.years < 2 ? 'בתחילת הדרך, עם הרבה אנרגיה' : p.years < 8 ? 'כבר מכירים את השוק מבפנים' : p.years < 16 ? 'ניסיון שרואים בכל עסקה' : 'ותיקי התחום'}</small>
          </div>
        )
      case 4:
        return (
          <div className="ag-chips ag-chips-lg">
            {areaOptions.map((a) => (
              <Chip key={a.id} on={p.areas.includes(a.id)} onClick={() => set({ areas: toggle(p.areas, a.id) })}>
                {a.label}
              </Chip>
            ))}
          </div>
        )
      case 5:
        return (
          <div className="ag-chips ag-chips-lg">
            {specialtyOptions.map((o) => (
              <Chip key={o.id} on={p.specialties.includes(o.id)} onClick={() => set({ specialties: toggle(p.specialties, o.id, 4) })}>
                {o.id}
              </Chip>
            ))}
          </div>
        )
      case 6:
        return (
          <div className="ag-chips ag-chips-lg">
            {clientOptions.map((o) => (
              <Chip key={o} on={p.clients.includes(o)} onClick={() => set({ clients: toggle(p.clients, o) })}>
                {o}
              </Chip>
            ))}
          </div>
        )
      case 7:
        return (
          <div className="ag-chips ag-chips-lg">
            {languageOptions.map((o) => (
              <Chip key={o} on={p.languages.includes(o)} onClick={() => set({ languages: toggle(p.languages, o) })}>
                {o}
              </Chip>
            ))}
          </div>
        )
      case 8:
        return (
          <div className="ag-styles">
            {styleOptions.map((o) => (
              <button key={o.id} type="button" className={`ag-style${p.style === o.id ? ' is-on' : ''}`} aria-pressed={p.style === o.id} onClick={() => set({ style: o.id })}>
                <b>{o.title}</b>
                <small>{o.line}</small>
                {p.style === o.id && (
                  <i>
                    <Check />
                  </i>
                )}
              </button>
            ))}
          </div>
        )
      case 9:
        return (
          <div className="ag-words">
            {[0, 1, 2].map((i) => (
              <input
                key={i}
                value={p.threeWords[i]}
                onChange={(e) => {
                  const w = [...p.threeWords] as AgentProfile['threeWords']
                  w[i] = e.target.value
                  set({ threeWords: w })
                }}
                placeholder={['סבלנית', 'מדויקת', 'כנה'][i]}
                maxLength={14}
                aria-label={`מילה ${i + 1}`}
              />
            ))}
          </div>
        )
      case 10:
        return (
          <label className="ag-field">
            <textarea value={p.proudDeal} onChange={(e) => set({ proudDeal: e.target.value })} rows={5} maxLength={320} placeholder="למשל: משפחה שחיפשה שנתיים, ומצאה בית בשלושה שבועות." />
            <small className="ag-count">{p.proudDeal.length}/320</small>
          </label>
        )
      case 11:
        return (
          <div className="ag-fields">
            <label className="ag-field">
              <textarea value={p.firstLine} onChange={(e) => set({ firstLine: e.target.value })} rows={3} maxLength={140} placeholder="למשל: קודם נבין מה באמת חשוב לכם בבית." />
              <small className="ag-count">{p.firstLine.length}/140</small>
            </label>
            <div className="ag-ideas">
              <span>רעיונות:</span>
              {firstLineIdeas.map((t) => (
                <button key={t} type="button" onClick={() => set({ firstLine: t })}>
                  {t}
                </button>
              ))}
            </div>
          </div>
        )
      case 12:
        return (
          <div className="ag-fields">
            <label className="ag-field">
              <input value={p.offHours} onChange={(e) => set({ offHours: e.target.value })} maxLength={90} placeholder="למשל: ריצה בבוקר, בישול ביום שישי" />
            </label>
            <div className="ag-chips">
              {offHoursIdeas.map((t) => (
                <Chip key={t} on={p.offHours.includes(t)} onClick={() => set({ offHours: p.offHours.includes(t) ? p.offHours.replace(new RegExp(`(, )?${t}`), '').replace(/^, /, '') : p.offHours ? `${p.offHours}, ${t}` : t })}>
                  {t}
                </Chip>
              ))}
            </div>
          </div>
        )
      case 13:
        return <GalleryField value={p.gallery} onChange={(v) => set({ gallery: v })} />
      default:
        return (
          <div className="ag-fields">
            <label className="ag-field">
              <span>טלפון</span>
              <input value={p.phone} onChange={(e) => set({ phone: e.target.value, whatsapp: p.whatsapp && p.whatsapp !== p.phone ? p.whatsapp : e.target.value })} inputMode="tel" placeholder="050-0000000" autoFocus />
            </label>
            <label className="ag-field">
              <span>וואטסאפ</span>
              <input value={p.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} inputMode="tel" placeholder="אותו מספר, אם זה אותו מספר" />
            </label>
            <label className="ag-field">
              <span>אימייל (לא חובה)</span>
              <input value={p.email} onChange={(e) => set({ email: e.target.value })} type="email" placeholder="name@example.com" />
            </label>
          </div>
        )
    }
  }

  const last = step === TOTAL - 1
  const place = onSummary ? `סיכום, אחרי ${TOTAL} שאלות` : `שאלה ${step + 1} מתוך ${TOTAL}`

  return (
    <div className="ag-wiz">
      <div className="ag-wiz-main">
        <div className="ag-prog" aria-label={place} data-wizard-place={onSummary ? 'summary' : step + 1}>
          <div className="ag-prog-bar" aria-hidden>
            {steps.map((_, i) => (
              <i key={i} className={onSummary || i < step ? 'is-done' : i === step ? 'is-now' : ''} />
            ))}
          </div>
          <span className="ag-prog-label">{onSummary ? 'סיכום' : `שאלה ${step + 1} מתוך ${TOTAL}`}</span>
          <span className="ag-saved" data-autosaved>
            <Check aria-hidden /> נשמר אוטומטית
          </span>
        </div>

        <div className="ag-card">
          <AnimatePresence mode="wait" initial={false} custom={dir}>
            <motion.div
              key={onSummary ? 'summary' : step}
              custom={dir}
              initial={{ opacity: 0, x: dir * 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -40 }}
              transition={{ duration: 0.3, ease: EASE }}
              className="ag-step"
            >
              {onSummary ? (
                <div className="ag-sum" data-summary>
                  <span className="ag-kicker">רגע לפני</span>
                  <h2>הכול מוכן?</h2>
                  <p className="ag-hint">אלה התשובות שלכם. אפשר לתקן כל אחת, ולחזור לכאן.</p>
                  <ul className="ag-sum-list">
                    {answers.map((a, i) => (
                      <li key={a.label} className="ag-sum-row" data-sum-row={i + 1} data-filled={a.value ? 'yes' : 'no'}>
                        <div className="ag-sum-text">
                          <small>{a.label}</small>
                          {a.value ? (
                            <b data-sum-value>
                              {a.thumb && <img src={a.thumb} alt="" />}
                              <bdi>{a.value}</bdi>
                            </b>
                          ) : (
                            <em data-sum-empty>לא מולא</em>
                          )}
                        </div>
                        <button type="button" className="ag-sum-edit" data-act="summary-edit" aria-label={`עריכה: ${a.label}`} onClick={() => edit(i)}>
                          <Pencil aria-hidden /> עריכה
                        </button>
                      </li>
                    ))}
                  </ul>
                  {missing.length > 0 && (
                    <p className="ag-sum-missing" data-sum-missing>
                      כדי לבנות את הדף נשאר למלא: {missing.join(', ')}.
                    </p>
                  )}
                </div>
              ) : (
                <>
                  <span className="ag-kicker">{s.kicker}</span>
                  <h2>{s.title}</h2>
                  {s.hint && <p className="ag-hint">{s.hint}</p>}
                  <div className="ag-body">{body()}</div>
                </>
              )}
            </motion.div>
          </AnimatePresence>

          {onSummary ? (
            <div className="ag-nav" data-nav="summary">
              <button type="button" className="btn btn-ghost" data-act="summary-back" onClick={() => go(TOTAL - 1)}>
                <ArrowRight /> הקודם
              </button>
              <span className="ag-nav-mid" />
              <button type="button" className="btn btn-gold btn-lg" data-act="summary-build" disabled={missing.length > 0} onClick={finish}>
                <Sparkles /> לבנות את הדף
              </button>
            </div>
          ) : fixed !== null ? (
            <div className="ag-nav" data-nav="edit">
              <span className="ag-nav-mid" />
              {only !== undefined ? (
                <button type="button" className="btn btn-gold btn-lg" data-act="add-save" onClick={onDone}>
                  <Check /> שמירה וחזרה לדשבורד
                </button>
              ) : (
                <button type="button" className="btn btn-gold btn-lg" data-act="edit-save" onClick={toSummary}>
                  <Check /> שמירה וחזרה לסיכום
                </button>
              )}
            </div>
          ) : (
            <div className="ag-nav" data-nav="questions">
              <button type="button" className="btn btn-ghost" onClick={() => go(step - 1)} disabled={step === 0}>
                <ArrowRight /> הקודם
              </button>
              <span className="ag-nav-mid">
                {s.optional && step !== TOTAL - 1 && (
                  <button type="button" className="btn btn-quiet" onClick={() => go(step + 1)}>
                    לדלג
                  </button>
                )}
              </span>
              <button type="button" className="btn btn-gold btn-lg" disabled={!ok} data-act={last ? 'to-summary' : 'next'} onClick={() => go(step + 1)}>
                {last ? 'לסיכום' : 'הבא'} <ArrowLeft />
              </button>
            </div>
          )}
        </div>

        {!signedIn && !onSummary && fixed === null && (
          <button type="button" className="ag-fill" onClick={fillSample}>
            <WandSparkles /> דמו מהיר: למלא את הכול בדוגמה
          </button>
        )}
      </div>

      <aside className="ag-wiz-side" aria-label="תצוגה מקדימה של הדף">
        <span className="ag-side-title">הדף שלכם, בזמן אמת</span>
        <ProfilePreview profile={profile} />
      </aside>

      {/* from the second question on, and on the summary: by then there is something to look at */}
      {(onSummary || step >= 1) && !making && <PhonePreview profile={profile} />}

      <AnimatePresence>
        {making && (
          <motion.div className="ag-making" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="ag-making-in">
              <div className="ag-orb" aria-hidden>
                <i />
                <i />
                <Sparkles />
              </div>
              <h3>בונים את הדף של {firstName(profile.name) || 'הסוכן'}</h3>
              <ul>
                {['כותבים את הקצת עליי', 'מדליקים את המפה', 'מכינים את הדף לגוגל'].map((t, i) => (
                  <li key={t} style={{ animationDelay: `${0.5 + i * 0.9}s` }}>
                    <Check /> {t}
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
