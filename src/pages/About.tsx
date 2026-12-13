import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowLeft, BadgeCheck, Coins, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { PLATFORM_NAME, asset } from '../config'
import { COMMUNITY_NAME } from '../config/community'
import { initials } from '../config/initials'
import { TEAM } from '../config/team'
import { BackButton, DemoTag, EASE, Logo, Reveal } from '../components/ui'
import '../styles/join-green.css'
import '../styles/about.css'

/**
 * The about page (green version). Everything here follows the business idea only: an office in national spread,
 * 0% of the commission to the office and 100% to the broker, with a free community around it. No dates, no
 * numbers of brokers, no biographies: those are filled in when they are real.
 */
const layers: { icon: LucideIcon; tag: string; title: string; text: string }[] = [
  { icon: Users, tag: 'הקהילה, תמיד בחינם', title: COMMUNITY_NAME, text: 'פיד לפי נושאים, רשימת המתווכים ו-CRM. שיתוף נכסים, איתור קונים והתייעצויות, בלי לשלם.' },
  { icon: Coins, tag: 'לפי שימוש', title: 'כלים מתקדמים', text: 'למי שרוצה יותר בלי להצטרף למשרד: כלים מתקדמים שפותחים רק כשצריך אותם.' },
  { icon: BadgeCheck, tag: 'המסלול המלא', title: 'המשרד', text: 'שם ומותג של משרד ארצי, דף אישי, דף נחיתה ופולדר ללקוח, צוות שמלווה, וכל הכלים המתקדמים כלולים. והעמלה כולה שלכם.' },
]

/** The short row of anchors under the top of the page (prompt 44): only the names of areas that are on the page. */
const anchors: [id: string, label: string][] = [
  ['who', 'מי אנחנו'],
  ['what', 'מה אנחנו עושים'],
  ['road', 'מאיפה באנו ולאן הולכים'],
  ...(TEAM.length > 0 ? ([['team', 'הצוות']] as [string, string][]) : []),
  ['join', 'הצטרפות'],
]
const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })

export default function About() {
  return (
    <div className="jo ab">
      <header className="jc-top">
        <div className="jc-top-start">
          <BackButton fallback="/" className="is-icon" />
          <Link to="/" aria-label="דף הבית">
            <Logo size={30} withName />
          </Link>
        </div>
        <div className="jc-top-end">
          <Link to="/join" className="jo-free">
            הצטרפות
          </Link>
          <DemoTag />
        </div>
      </header>

      <nav className="ab-anchors" aria-label="אזורי העמוד" data-anchors>
        <div>
          {anchors.map(([id, label]) => (
            <button key={id} type="button" onClick={() => goTo(id)} data-to={id}>
              {label}
            </button>
          ))}
        </div>
      </nav>

      <section className="jo-hero ab-hero">
        <i className="jo-grid" aria-hidden />
        <div className="jo-in jo-hero-in">
          <motion.span className="jo-kicker" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
            אודות
          </motion.span>
          <motion.h1 initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.1, ease: EASE }}>
            {PLATFORM_NAME}
          </motion.h1>
          <motion.p className="jo-sub" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.2, ease: EASE }}>
            משרד תיווך בפריסה ארצית, שבו העמלה נשארת אצל מי שעשה את העבודה.
          </motion.p>
          <motion.div className="ab-split" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.8, delay: 0.3, ease: EASE }}>
            <div>
              <b className="num">0%</b>
              <span>עמלה למשרד</span>
            </div>
            <i aria-hidden />
            <div>
              <b className="num">100%</b>
              <span>עמלה למתווך</span>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="jo-section" id="who">
        <div className="jo-in ab-text">
          <Reveal className="jo-head">
            <span className="jo-tag">מי אנחנו</span>
            <h2>משרד אחד, מתווכים חופשיים</h2>
          </Reveal>
          <Reveal delay={0.05}>
            <p>
              {PLATFORM_NAME} הוא משרד תיווך בפריסה ארצית, ומסביבו קהילה פתוחה של מתווכים. אנחנו מאמינים במתווך חופשי: עצמאי בעבודה שלו, עם גב של משרד מאחוריו.
            </p>
            <p>ההבדל מתחיל בעמלה. במשרד שלנו 0% מהעמלה הולך למשרד, ו-100% נשאר אצל המתווך.</p>
          </Reveal>
        </div>
      </section>

      <section className="jo-section is-tint" id="what">
        <div className="jo-in">
          <Reveal className="jo-head">
            <span className="jo-tag">מה אנחנו עושים</span>
            <h2>שלוש דרכים לעבוד איתנו</h2>
            <p>מתחילים בחינם בקהילה, ועולים שלב רק כשזה משתלם לכם.</p>
          </Reveal>
          <div className="jo-gains ab-layers">
            {layers.map((l, i) => (
              <Reveal key={l.title} delay={i * 0.07} className={`jo-gain${i === 2 ? ' is-top' : ''}`}>
                <span>
                  <l.icon />
                </span>
                <em>{l.tag}</em>
                <h3>{l.title}</h3>
                <p>{l.text}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="jo-section" id="road">
        <div className="jo-in">
          <Reveal className="jo-head">
            <span className="jo-tag">מאיפה באנו ולאן הולכים</span>
            <h2>מהרעיון ועד להקמה</h2>
          </Reveal>
          <div className="ab-road">
            <Reveal className="ab-road-card">
              <small>מאיפה באנו</small>
              <h3>שאלה אחת פשוטה</h3>
              <p>מתווך עובד קשה על כל עסקה, במשרדים רבים חלק מהעמלה (לרוב 50%) נשאר במשרד. שאלנו מה יקרה אם המשרד ייתן את הגב, והעמלה תישאר אצל המתווך.</p>
            </Reveal>
            <Reveal delay={0.08} className="ab-road-card is-next">
              <small>לאן הולכים</small>
              <h3>קודם קהילה, ואז UP</h3>
              <p>הקהילה החינמית, {COMMUNITY_NAME}, מחברת מתווכים מכל הארץ ונותנת ערך לכל מי שנכנס. המשרד הוא השלב הבא, למי שרוצה את כל הכלים, את המותג ואת הצוות.</p>
            </Reveal>
          </div>
        </div>
      </section>

      {/* the team (prompt 44): the people come from src/config/team.ts. While that list is empty the whole area is not shown */}
      {TEAM.length > 0 && (
        <section className="jo-section is-tint" id="team" data-section="team">
          <div className="jo-in">
            <Reveal className="jo-head">
              <span className="jo-tag">הצוות</span>
              <h2>האנשים שמאחורי {PLATFORM_NAME}</h2>
            </Reveal>
            <ul className="ab-members" data-count={TEAM.length}>
              {TEAM.map((p, i) => (
                <Reveal as="li" key={p.name} delay={i * 0.06} className="ab-member">
                  <img src={p.photo ? asset(p.photo) : initials(p.name)} alt="" width={96} height={96} loading="lazy" data-photo={p.photo ? 'photo' : 'initials'} />
                  <b>{p.name}</b>
                  <small>{p.role}</small>
                </Reveal>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="jo-final" id="join">
        <i className="jo-grid" aria-hidden />
        <div className="jo-in jo-final-in">
          <h2>בואו להיות מתווכים חופשיים</h2>
          <p>מתחילים בקהילה, בחינם.</p>
          <div className="ab-final-cta">
            <Link to="/join" className="btn btn-white btn-lg">
              הצטרפות <ArrowLeft />
            </Link>
            <Link to="/join/office" className="btn btn-outline-white btn-lg">
              להכיר את המשרד
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
