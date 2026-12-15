import { Link } from 'react-router-dom'
import { ArrowLeft, BadgeCheck, Check, Copy, ExternalLink, FileCheck, Globe, Lock, Pencil, Plus, RotateCcw, Search, Share2, Sparkles, WandSparkles } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import { PLATFORM_NAME } from '../config'
import { useEffect, useRef, useState } from 'react'
import { useMember } from '../config/member'
import { OFFICE_NAME } from '../config/office'
import { TERMS, costOf, priceText, usePick } from '../config/pricing'
import { emptyProfile, firstName, inArea, sampleProfile, slugOf } from './agentData'
import { demo, signedIn } from '../auth/session'
import { useAgent } from './useAgent'
import AgentWizard, { SUMMARY_STEP } from './AgentWizard'
import ProfilePreview from './ProfilePreview'
import '../styles/agent.css'

/**
 * The "הסוכן שלנו" area. It is part of the office, not a product of its own: a community member sees the gate,
 * an office member gets the questionnaire and then the dashboard of the finished page.
 */
export default function AgentArea() {
  const { stage, patch } = useAgent()
  const { isOffice } = useMember()
  // an office member who has not started yet goes straight into the questionnaire
  useEffect(() => {
    if (isOffice && stage === 'locked') patch({ stage: 'onboarding', step: 0, paidAt: new Date().toISOString() })
  }, [isOffice, stage, patch])
  return (
    <div className="ag">
      {!isOffice && <Gate />}
      {isOffice && stage !== 'ready' && <AgentWizard />}
      {isOffice && stage === 'ready' && <Dashboard />}
    </div>
  )
}

/* ---------------------------------------------------------------- for a community member */

function Gate() {
  return (
    <section className="ag-gate">
      <div className="ag-gate-copy">
        <span className="ag-tag">
          <BadgeCheck /> לחברי {OFFICE_NAME}
        </span>
        <h1>הסוכן שלנו</h1>
        <p className="ag-lead">דף אישי ויפה בשמך, שנבנה כדי שיחפשו אותך בגוגל ויגיעו אליך.</p>
        <ul className="ag-points">
          <li>
            <span>
              <Sparkles />
            </span>
            <div>
              <b>דף מרשים, לא תבנית</b>
              <small>תמונה, סיפור, מפה ופרטי קשר, בעיצוב שמרגיש כמו משרד גדול.</small>
            </div>
          </li>
          <li>
            <span>
              <WandSparkles />
            </span>
            <div>
              <b>15 שאלות קלילות</b>
              <small>עונים בכיף, ואנחנו כותבים את הדף. בלי למלא טפסים ארוכים.</small>
            </div>
          </li>
          <li>
            <span>
              <Search />
            </span>
            <div>
              <b>נבנה להימצא בגוגל</b>
              <small>כותרת, תיאור ונתונים מובנים לפי השם שלך, כדי שמי שמחפש אותך ימצא אותך.</small>
            </div>
          </li>
        </ul>
        <div className="ag-gate-cta">
          <Link to="/join/office" className="btn btn-gold btn-lg">
            להצטרפות למשרד <ArrowLeft />
          </Link>
          {/* the sample page is the example user's: offered inside a presentation of the demo only */}
          {demo && (
            <Link to="/agent/demo" className="btn btn-ghost btn-lg">
              לראות דף לדוגמה
            </Link>
          )}
        </div>
        <Link to="/upgrade" className="ag-compare">
          מה כלול במשרד? להשוואת המסלולים <ArrowLeft />
        </Link>
        <p className="ag-note">
          <Lock /> האזור כלול במשרד ונפתח לחברי המשרד.
        </p>
      </div>

      <div className="ag-gate-visual" aria-hidden>
        {/* a real person sees their own name on the picture of the page, with nothing invented about them */}
        <div className="ag-float">
          <ProfilePreview profile={signedIn ? { ...emptyProfile, gender: 'm', name: signedIn.name } : demo ? sampleProfile : emptyProfile} />
        </div>
        {signedIn || !demo ? (
          <div className="ag-serp is-float" data-serp="mine">
            <small>
              {PLATFORM_NAME} › agent › {signedIn ? slugOf(signedIn.name) : '...'}
            </small>
            <b>{signedIn ? `${signedIn.name} | ` : ''}תיווך נדל"ן</b>
            <span>כך הדף שלך יופיע בגוגל, עם האזורים וההתמחויות שלך.</span>
          </div>
        ) : (
          <div className="ag-serp is-float">
            <small>{PLATFORM_NAME} › agent › maya-landau</small>
            <b>מאיה לנדאו, מתווכת נדל"ן בתל אביב והמרכז</b>
            <span>מלווה לקוחות בתל אביב והמרכז כבר 11 שנים. יוקרה, דירות מגורים ותושבי חוץ.</span>
          </div>
        )}
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- the finished page */

function Dashboard() {
  const cost = costOf(usePick())
  const { profile: p, patch, reset, paidAt } = useAgent()
  const { toast } = useStore()
  const slug = slugOf(p.name)
  const base = typeof window !== 'undefined' ? `${window.location.origin}${import.meta.env.BASE_URL}` : ''
  const link = `${base}agent/${slug}`
  const role = p.gender === 'f' ? 'מתווכת נדל"ן' : 'מתווך נדל"ן'
  const where = p.areas.length ? ` ${inArea(p.areas[0])}` : ''

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast('הקישור הועתק')
    } catch {
      toast('אפשר להעתיק את הקישור ידנית')
    }
  }

  // the device's own share window, on a phone or a tablet whose browser has one. Anywhere else: copying the link.
  const [canShare] = useState(() => typeof navigator !== 'undefined' && typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches)
  // only ever from a tap on the button: the site sends nothing by itself
  const share = async () => {
    try {
      await navigator.share({ title: `${p.name}, ${role}`, text: `הדף האישי של ${p.name}, ${role}`, url: link })
    } catch (e) {
      // closing the share window is not an error; anything else falls back to copying
      if ((e as { name?: string } | null)?.name !== 'AbortError') void copy()
    }
  }

  // `step` is the question of the questionnaire that fills the item
  const checks = [
    { ok: !!p.photo, label: 'תמונה', note: p.photo ? 'הועלתה' : 'עוד לא נבחרה', step: 1 },
    { ok: !!p.licenseFile, label: 'רישיון מתווך', note: p.licenseFile ? 'הועלה, בדמו אושר אוטומטית' : 'עוד לא הועלה', step: 2 },
    { ok: p.areas.length > 0, label: 'מפת אזורים', note: `${p.areas.length} אזורים`, step: 4 },
    { ok: true, label: 'כותרת, תיאור ונתונים מובנים לגוגל', note: 'נוצרו מהתשובות', step: 0 },
  ]
  const allDone = checks.every((c) => c.ok)

  // one question opened to add what is missing: the page stays built, and the save comes back here
  const [adding, setAdding] = useState<number | null>(null)
  const [asking, setAsking] = useState(false)
  const toTop = () => window.scrollTo({ top: 0 })
  if (adding !== null)
    return (
      <AgentWizard
        only={adding}
        onDone={() => {
          setAdding(null)
          toTop()
        }}
      />
    )

  return (
    <div className="ag-dash">
      <header className="ag-dash-head">
        <div>
          <span className="ag-tag is-ok">
            <Check /> הדף פעיל, בדמו
          </span>
          <h1>הדף של {firstName(p.name)} מוכן</h1>
          <p className="ag-lead">ככה לקוחות יראו אתכם, וככה גוגל יציג אתכם כשיחפשו את השם שלכם.</p>
        </div>
        <div className="ag-dash-cta">
          <Link to={`/agent/${slug}`} className="btn btn-gold btn-lg">
            לפתיחת הדף <ExternalLink />
          </Link>
          <button className="btn btn-ghost btn-lg" data-act="edit-answers" onClick={() => patch({ stage: 'onboarding', step: SUMMARY_STEP })}>
            <Pencil /> עריכת התשובות
          </button>
        </div>
      </header>

      <div className="ag-dash-grid">
        <section className="ag-panel">
          <h2>הדף שלכם</h2>
          <div className="ag-frame">
            <div className="ag-frame-bar">
              <i />
              <i />
              <i />
              <span className="ag-url">
                <Globe /> ‎/agent/{slug}
              </span>
            </div>
            <div className="ag-frame-body">
              <ProfilePreview profile={p} />
            </div>
          </div>
          <div className="ag-linkrow">
            <code>{link}</code>
            {canShare ? (
              <button className="btn btn-sm ag-share" data-act="share-page" onClick={share}>
                <Share2 /> שיתוף הדף
              </button>
            ) : (
              <button className="btn btn-sm ag-share" data-act="copy-link" onClick={copy}>
                <Copy /> העתקת קישור
              </button>
            )}
          </div>
        </section>

        <div className="ag-dash-col">
          <section className="ag-panel">
            <h2>ככה תופיעו בגוגל</h2>
            <div className="ag-serp">
              <small>{`${PLATFORM_NAME} › agent › ${slug}`}</small>
              <b>
                {p.name}, {role}
                {where}
              </b>
              <span>{`${firstName(p.name)} מלווה לקוחות${where}${p.years ? ` כבר ${p.years} שנים` : ''}. ${p.specialties.slice(0, 3).join(', ')}.`}</span>
            </div>
            <p className="ag-note">תצוגה לדוגמה. בגוגל האמיתי מופיע מה שהמנוע בוחר, והדף נבנה כדי לעזור לו.</p>
          </section>

          <section className="ag-panel">
            <h2>החברות שלכם במשרד</h2>
            <dl className="ag-member">
              <div>
                <dt>מסלול</dt>
                <dd>
                  {OFFICE_NAME}, {cost.plan.name}
                </dd>
              </div>
              <div>
                <dt>עמלה למשרד</dt>
                <dd className="num">0%</dd>
              </div>
              {/* no price (Itzik, 24.11.2026): the fee as everywhere else */}
              <div>
                <dt>עמלה למתווך</dt>
                <dd className="num">100%</dd>
              </div>
              <div>
                <dt>הצטרפות</dt>
                <dd>{paidAt ? new Date(paidAt).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' }) : 'בדמו'}</dd>
              </div>
            </dl>
            <p className="ag-note">
              {TERMS[0][0]}: {TERMS[0][1]}. בדמו אין חיוב אמיתי.
            </p>
          </section>

          <section className="ag-panel">
            <h2>מה כבר מוכן</h2>
            {allDone ? (
              <p className="ag-alldone" data-all-done>
                <span>
                  <Check />
                </span>
                הכול מוכן. הדף שלכם שלם, ואפשר לשתף אותו בלב שלם.
              </p>
            ) : (
              <ul className="ag-checks">
                {checks.map((c) => (
                  <li key={c.label} className={c.ok ? 'is-ok' : ''} data-check={c.ok ? 'ok' : 'missing'}>
                    <span>{c.ok ? <Check /> : <FileCheck />}</span>
                    <div>
                      <b>{c.label}</b>
                      <small>{c.note}</small>
                    </div>
                    {!c.ok && (
                      <button
                        type="button"
                        className="ag-add"
                        data-act="add-missing"
                        aria-label={`להוסיף: ${c.label}`}
                        onClick={() => {
                          setAdding(c.step)
                          toTop()
                        }}
                      >
                        <Plus aria-hidden /> להוסיף
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* at the very end, a quiet link: the reset asks before it deletes anything */}
      <button type="button" className="ag-reset" data-act="reset" onClick={() => setAsking(true)}>
        <RotateCcw aria-hidden /> איפוס אזור הסוכן
      </button>
      {asking && (
        <ConfirmReset
          onCancel={() => setAsking(false)}
          onYes={() => {
            setAsking(false)
            reset()
            toast('אזור הסוכן אופס')
          }}
        />
      )}
    </div>
  )
}

/**
 * The question before the reset. "ביטול", a tap outside the window and Escape close it and delete nothing; only
 * "כן, למחוק" deletes. The focus starts on "ביטול", so a quick Enter is the safe answer.
 */
function ConfirmReset({ onCancel, onYes }: { onCancel: () => void; onYes: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    const was = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    cancel.current?.focus()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', key)
    return () => {
      document.body.style.overflow = was
      window.removeEventListener('keydown', key)
      back?.focus?.()
    }
  }, [onCancel])
  return createPortal(
    <div className="ag-confirm-wrap" data-reset-confirm onClick={onCancel}>
      <div className="ag-confirm" role="alertdialog" aria-modal="true" aria-labelledby="ag-confirm-title" aria-describedby="ag-confirm-text" onClick={(e) => e.stopPropagation()}>
        <h2 id="ag-confirm-title">למחוק את כל התשובות ולהתחיל מחדש?</h2>
        <p id="ag-confirm-text">הדף האישי והתשובות יימחקו מהמכשיר הזה. אי אפשר לשחזר אותם אחר כך.</p>
        <div className="ag-confirm-btns">
          <button ref={cancel} type="button" className="btn btn-ghost btn-lg" data-act="reset-cancel" onClick={onCancel}>
            ביטול
          </button>
          <button type="button" className="ag-confirm-yes" data-act="reset-yes" onClick={onYes}>
            כן, למחוק
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
