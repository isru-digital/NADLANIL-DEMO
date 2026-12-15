import { Link } from 'react-router-dom'
import { ArrowLeft, BadgeCheck, Check, Copy, ExternalLink, FileCheck, Globe, Lock, Pencil, RotateCcw, Search, Sparkles, WandSparkles } from 'lucide-react'
import { useStore } from '../store'
import { PLATFORM_NAME } from '../config'
import { useEffect } from 'react'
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

  const checks = [
    { ok: !!p.photo, label: 'תמונה', note: p.photo ? 'הועלתה' : 'אפשר להוסיף בעריכה' },
    { ok: !!p.licenseFile, label: 'רישיון מתווך', note: p.licenseFile ? 'הועלה, בדמו אושר אוטומטית' : 'עוד לא הועלה' },
    { ok: p.areas.length > 0, label: 'מפת אזורים', note: `${p.areas.length} אזורים` },
    { ok: true, label: 'כותרת, תיאור ונתונים מובנים לגוגל', note: 'נוצרו מהתשובות' },
  ]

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
            <button className="btn btn-ghost btn-sm" onClick={copy}>
              <Copy /> העתקה
            </button>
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
            <ul className="ag-checks">
              {checks.map((c) => (
                <li key={c.label} className={c.ok ? 'is-ok' : ''}>
                  <span>{c.ok ? <Check /> : <FileCheck />}</span>
                  <div>
                    <b>{c.label}</b>
                    <small>{c.note}</small>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <button
            className="ag-reset"
            onClick={() => {
              reset()
              toast('אזור הסוכן אופס')
            }}
          >
            <RotateCcw /> איפוס אזור הסוכן
          </button>
        </div>
      </div>
    </div>
  )
}
