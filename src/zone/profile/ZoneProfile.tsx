import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, ExternalLink, Eye, MapPin, Pencil, Sparkles, UserRound } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../../config'
import { initials } from '../../config/initials'
import { useAgent } from '../../agent/useAgent'
import { areaLabel, slugOf } from '../../agent/agentData'
import { useLearning, usePlan, zoneActions } from '../data/store'
import { useRole } from '../roles'
import { onboardingOf } from '../learn/learnMath'

/**
 * "הפרופיל שלי" (prompt 46, Itzik 13.12.2026): the agent's own details in the zone, in place of the "בקרוב" page.
 *
 * Nothing new is kept. The picture, the name, the areas and the specialties are read from the profile that the
 * wizard of the personal page built (agent/useAgent.ts), and nothing is invented: a detail that was not filled is
 * simply not shown. Before the wizard was filled the screen is one quiet card with the way to start.
 *
 * The step "להשלים פרופיל" of "קליטה למשרד" works as it did: it is finished only by "סיימתי", which stands on the
 * step itself and, since this prompt, here too.
 */

const ME = CURRENT_BROKER_ID
const WIZARD = '/app/agent'

export default function ZoneProfileScreen() {
  const { profile: p, stage, patch } = useAgent()
  const { role } = useRole()
  const learning = useLearning()
  const plan = usePlan()
  const navigate = useNavigate()
  const name = p.name.trim()
  const ready = stage === 'ready' && name.length > 1
  // the wizard asks the name first: with no name nothing of the page was built yet
  const built = name.length > 1
  const stepDone = onboardingOf(learning, ME, plan.done).steps.find((s) => s.id === 'profile')?.done === true

  const edit = () => {
    // the same as "עריכת התשובות" of the personal page: the wizard opens again from its first question
    if (stage === 'ready') patch({ stage: 'onboarding', step: 0 })
    navigate(WIZARD)
  }

  return (
    <section className="zp" data-profile-screen={built ? 'built' : 'empty'}>
      <header className="zp-head">
        <h1>הפרופיל שלי</h1>
        <p>
          <Eye aria-hidden /> מה שהמשרד רואה, מתוך הדף האישי.
        </p>
      </header>

      {built ? (
        <article className="zp-card" data-profile-card>
          <div className="zp-who">
            <img className="zp-photo" src={p.photo || initials(name)} alt="" width={104} height={104} data-photo={p.photo ? 'photo' : 'initials'} />
            <div>
              <h2 data-profile-name>{name}</h2>
              <span className="zp-state" data-page-state={ready ? 'ready' : 'draft'}>
                {ready ? (
                  <>
                    <Check aria-hidden /> הדף האישי מוכן
                  </>
                ) : (
                  'הדף האישי עוד לא הושלם'
                )}
              </span>
            </div>
          </div>
          {p.areas.length > 0 && (
            <div className="zp-block" data-profile-areas>
              <h3>
                <MapPin aria-hidden /> אזורי פעילות
              </h3>
              <ul className="zp-chips">
                {p.areas.map((a) => (
                  <li key={a}>{areaLabel(a)}</li>
                ))}
              </ul>
            </div>
          )}
          {p.specialties.length > 0 && (
            <div className="zp-block" data-profile-specialties>
              <h3>
                <Sparkles aria-hidden /> התמחויות
              </h3>
              <ul className="zp-chips">
                {p.specialties.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="zp-acts">
            <button type="button" className="btn btn-gold zp-btn" data-act="profile-edit" onClick={edit}>
              <Pencil aria-hidden /> לעריכת הדף האישי
            </button>
            {ready && (
              <Link to={`/agent/${slugOf(name)}`} className="btn btn-ghost zp-btn" data-act="profile-open">
                לפתיחת הדף שלי <ExternalLink aria-hidden />
              </Link>
            )}
          </div>
        </article>
      ) : (
        <article className="zp-card is-empty" data-profile-empty>
          <span className="zp-empty-ico" aria-hidden>
            <UserRound />
          </span>
          <h2>הדף האישי עוד לא נבנה</h2>
          <p>כמה שאלות קצרות, והפרטים יופיעו כאן.</p>
          <Link to={WIZARD} className="btn btn-gold zp-btn" data-act="profile-start">
            להתחיל <ArrowLeft aria-hidden />
          </Link>
        </article>
      )}

      {role === 'agent' && (
        <div className="zp-step" data-profile-step={stepDone ? 'done' : 'open'}>
          <span>
            <b>קליטה למשרד</b>
            {stepDone ? 'הצעד "להשלים פרופיל" הושלם.' : 'הצעד "להשלים פרופיל" מחכה לסימון.'}
          </span>
          {stepDone ? (
            <Check className="zp-step-ok" aria-hidden />
          ) : (
            <button type="button" className="btn btn-gold zp-btn" data-act="profile-done" onClick={() => zoneActions.setProfileStepDone(ME)}>
              <Check aria-hidden /> סיימתי
            </button>
          )}
        </div>
      )}
    </section>
  )
}
