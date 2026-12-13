import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { animate, motion } from 'framer-motion'
import { ArrowLeft, BadgeCheck, Building2, Calculator, Check, Gem, LoaderCircle, Lock, Megaphone, Plus, Scale, ShieldCheck, Sparkles, Users, Wallet, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { PLATFORM_NAME } from '../config'
import { BackButton, DemoTag, EASE, Logo, Modal, Reveal } from '../components/ui'
import { useAgent } from '../agent/useAgent'
import { useMember } from '../config/member'
import { OFFICE_FEE, OFFICE_NAME, shekel } from '../config/office'
import { AD_PRICE_EXAMPLE, ADS_WHY, EXAMPLE_ONLY, MADLAN_EXTRA, PLANS, TERMS, costOf, pickActions, priceText, usePick } from '../config/pricing'
import { useStore } from '../store'
// the price list is no longer shown on this page (24.11.2026); PlanChooser stays for the hidden calculator
import { PlanChooser } from './PriceList'
import LeadSheet from './LeadSheet'
import '../styles/join-green.css'
import '../styles/leads.css'

const FEE = '0% עמלה למשרד, 100% עמלה לסוכן'
// the calculator compares the plans' monthly prices, so it left the page with them (24.11.2026)
const SHOW_CALC = false

/** A number that glides to its new value, so the calculator feels alive. */
function useGlide(value: number) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(value)
      from.current = value
      return
    }
    const c = animate(from.current, value, { duration: 0.5, ease: EASE, onUpdate: (v) => setShown(v), onComplete: () => (from.current = value) })
    return () => c.stop()
  }, [value])
  return shown
}

const gains: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: BadgeCheck, title: 'דף אישי שמופיע בגוגל', text: 'הסוכן שלנו: דף מרשים בשם שלך, שנבנה כדי שיחפשו אותך ויגיעו אליך.' },
  { icon: Building2, title: 'שם ומותג של משרד ארצי', text: 'מציגים את עצמכם כחלק ממשרד תיווך בפריסה ארצית.' },
  { icon: ShieldCheck, title: 'צוות מאחורי הקלעים', text: 'אנשי מקצוע מהתחום שמלווים, מנהלים ומפקחים.' },
  { icon: Wallet, title: '0% עמלה למשרד, 100% עמלה לסוכן', text: 'המשרד לא לוקח אחוז מהעסקה.' },
  { icon: Gem, title: 'כל הכלים המתקדמים כלולים', text: 'טינדר של הדירות, רדאר ביקוש, ארנק עמלות ועוד, בלי קרדיטים, בתוך מכסה חודשית.' },
  { icon: Users, title: 'קהילה ארצית ושת"פים', text: 'סוכנים מכל הארץ, במקום אחד, וכל העבודה ביחד.' },
]

const rows: { what: string; community: boolean; office: boolean }[] = [
  { what: 'קהילת סוכנים ארצית ופיד שת"פים', community: true, office: true },
  { what: 'CRM ללקוחות ולנכסים', community: true, office: true },
  { what: 'מוואטסאפ למערכת, מדד אמינות והתאמות', community: true, office: true },
  { what: 'דף נחיתה אישי לפי תבנית', community: false, office: true },
  { what: 'פולדר דיגיטלי ללקוח', community: false, office: true },
  { what: 'הסוכן שלנו: דף אישי מרשים שמופיע בגוגל', community: false, office: true },
  { what: 'שם ומותג של משרד תיווך ארצי', community: false, office: true },
  { what: 'ליווי וניהול מקצועי של צוות המשרד', community: false, office: true },
  { what: 'כל הכלים המתקדמים כלולים, במכסה חודשית', community: false, office: true },
]

const faq = [
  // the prices left this page (24.11.2026): who wants to know more leaves details
  { q: 'איך מקבלים פרטים על ההצטרפות?', a: 'לוחצים על "מעוניינים לקבל מידע? לחצו כאן", משאירים שם, טלפון ועיר, וצוות המשרד חוזר אליכם.' },
  { q: 'האם לוקחים אחוז מהעמלה?', a: 'לא. 0% עמלה למשרד, 100% עמלה לסוכן.' },
  { q: 'מתי אפשר להתחיל?', a: 'מיד אחרי ההצטרפות נפתח האזור "הסוכן שלנו", שהוא חלק מהמשרד. עונים על 15 שאלות קלילות, ואנחנו בונים את הדף.' },
  { q: 'אפשר להתחיל בקהילה ולעבור למשרד אחר כך?', a: 'כן. מצטרפים לקהילה בחינם, ועוברים למשרד בכל שלב.' },
  { q: 'צריך רישיון תיווך?', a: 'כן. מעלים אותו בשאלון, והצוות בודק אותו.' },
]

const same = ['שם ומותג של משרד תיווך ארצי', 'צוות מקצועי מאחורי הקלעים', 'קהילת סוכנים ושת"פים בכל הארץ', 'CRM ופולדר דיגיטלי']
const more = ['הסוכן שלנו: דף אישי שמופיע בגוגל', 'כל הכלים המתקדמים כלולים', '0% עמלה למשרד, 100% עמלה לסוכן', 'צוות שמלווה עסקה עד החתימה']

/** Money paid over the years: the office that takes a share climbs steeply, the fixed fee climbs slowly; the space between is what stays. */
function MarathonChart({ perYearToday, perYearOurs, years }: { perYearToday: number; perYearOurs: number; years: number }) {
  const W = 640
  const H = 290
  const padX = 34
  const padTop = 40
  const padBottom = 38
  const maxY = Math.max(perYearToday * years, perYearOurs * years, 1)
  // time runs from right to left, the way Hebrew reads
  const x = (i: number) => W - padX - (i / years) * (W - 2 * padX)
  const y = (v: number) => H - padBottom - (v / maxY) * (H - padTop - padBottom)
  const pts = (per: number) => Array.from({ length: years + 1 }, (_, i) => [x(i), y(per * i)] as const)
  const line = (a: (readonly [number, number])[]) => a.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ')
  const red = pts(perYearToday)
  const green = pts(perYearOurs)
  const area = `${line(red)} ${[...green]
    .reverse()
    .map(([px, py]) => `L${px.toFixed(1)} ${py.toFixed(1)}`)
    .join(' ')} Z`
  const endRed = red[red.length - 1]
  const endGreen = green[green.length - 1]
  const ticks = years <= 6 ? 1 : 2
  return (
    <svg className="jo-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`הוצאה מצטברת ל-${years} שנים: במשרד שלכם ${shekel(perYearToday * years)}, אצלנו ${shekel(perYearOurs * years)}`} key={`${years}-${Math.round(perYearToday)}`}>
      {[0, 0.25, 0.5, 0.75, 1].map((t) => (
        <line key={t} className="jo-grid-line" x1={padX} x2={W - padX} y1={y(maxY * t)} y2={y(maxY * t)} />
      ))}
      <path className="jo-area" d={area} />
      <path className="jo-line is-red" d={line(red)} pathLength={1} />
      <path className="jo-line is-green" d={line(green)} pathLength={1} />
      <circle className="jo-dot is-red" cx={endRed[0]} cy={endRed[1]} r={6} />
      <circle className="jo-dot is-green" cx={endGreen[0]} cy={endGreen[1]} r={6} />
      <text className="jo-end is-red" x={endRed[0] + 10} y={endRed[1] - 10} textAnchor="start">
        {shekel(perYearToday * years)}
      </text>
      <text className="jo-end is-green" x={endGreen[0] + 10} y={endGreen[1] + 38} textAnchor="start">
        {shekel(perYearOurs * years)}
      </text>
      {Array.from({ length: years + 1 }, (_, i) => i)
        .filter((i) => i % ticks === 0 || i === years)
        .map((i) => (
          <text key={i} className="jo-tick" x={x(i)} y={H - 12} textAnchor="middle">
            {i === 0 ? 'היום' : `שנה ${i}`}
          </text>
        ))}
    </svg>
  )
}

export default function JoinOffice() {
  const navigate = useNavigate()
  const { stage, patch } = useAgent()
  const { isOffice, setMember } = useMember()
  const joined = isOffice

  // the calculator: what the broker paid the office, what the same deals would cost here, and the difference; then the long run
  const [deals, setDeals] = useState(6)
  const [fee, setFee] = useState(30000)
  const [pct, setPct] = useState(20)
  const [fixed, setFixed] = useState(0)
  const [monthsWanted, setMonths] = useState(12)
  const [years, setYears] = useState(5)
  // what is paid here: the chosen plan, and Madlan if it was added (all before VAT)
  const pick = usePick()
  const cost = costOf(pick)
  const monthly = cost.month
  const yearOurs = monthly * 12
  // Madlan is a commitment of 6 months, the membership of 3: the calculator does not go under it
  const months = Math.max(monthsWanted, cost.minMonths)
  const { toast } = useStore()
  // the fair side: in a regular office or alone the broker buys the same ads himself, at his own price per ad
  const [adPriceText, setAdPrice] = useState(String(AD_PRICE_EXAMPLE))
  const adPrice = Math.max(0, Number(adPriceText.replace(/[^\d.]/g, '')) || 0)
  const adsIncluded = cost.plan.yad2 + cost.madlanAds
  const adsMonthly = adsIncluded * adPrice
  const yearToday = deals * fee * (pct / 100) + fixed * 12 + adsMonthly * 12
  const today = (yearToday * months) / 12
  const ours = monthly * months
  const diff = today - ours
  const yearGap = yearToday - yearOurs
  const covers = Math.floor(fee / monthly)
  const period = months === 12 ? 'בשנה האחרונה' : `ב-${months} חודשים`
  const perDealToday = deals ? yearToday / deals : 0
  const perDealOurs = deals ? yearOurs / deals : 0
  const top = Math.max(today, ours, 1)
  const gToday = useGlide(today)
  const gOurs = useGlide(ours)
  const gDiff = useGlide(Math.abs(diff))
  const gStay = useGlide(Math.max(yearGap, 0) * years)

  // joining (a simulation: nothing is charged and no card details are asked for)
  const [pay, setPay] = useState<'closed' | 'open' | 'busy' | 'done'>('closed')
  const [agree, setAgree] = useState(false)
  const [open, setOpen] = useState(0)
  // "מעוניינים לקבל מידע? לחצו כאן" (24.11.2026): the short form that took the place of the prices
  const [lead, setLead] = useState(false)
  const ask = () => setLead(true)
  useEffect(() => {
    if (pay !== 'busy') return
    const t = window.setTimeout(() => setPay('done'), 1600)
    return () => window.clearTimeout(t)
  }, [pay])
  const begin = () => {
    setMember('office')
    if (stage === 'locked') patch({ stage: 'onboarding', step: 0, paidAt: new Date().toISOString() })
    navigate('/app/agent')
  }
  const cta = () => (joined ? navigate('/app/agent') : (setAgree(false), setPay('open')))
  // "אני רוצה להצטרף" on the office's page comes here with ?join=1: the joining opens at once
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    if (params.get('join') !== '1') return
    setParams({}, { replace: true })
    if (!joined) {
      setAgree(false)
      setPay('open')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="jo">
      <header className="jc-top">
        <div className="jc-top-start">
          <BackButton fallback="/join" className="is-icon" />
          <Link to="/" aria-label="דף הבית">
            <Logo size={30} withName />
          </Link>
        </div>
        <div className="jc-top-end">
          <Link to="/join/community" className="jo-free">
            הצטרפות לקהילה, בחינם
          </Link>
          <DemoTag />
        </div>
      </header>

      {/* ------------------------------------------------------------ hero */}
      <section className="jo-hero">
        <i className="jo-grid" aria-hidden />
        <div className="jo-in jo-hero-in">
          <motion.span className="jo-kicker" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
            {OFFICE_NAME}
          </motion.span>
          <motion.h1 initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.1, ease: EASE }}>
            משרד תיווך ארצי
            <br />
            <span>0% עמלה למשרד, 100% עמלה לסוכן</span>
          </motion.h1>
          <motion.p className="jo-sub" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.2, ease: EASE }}>
            המשרד נותן את השם, את הכלים ואת הצוות.
          </motion.p>
          <motion.div className="jo-price" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.8, delay: 0.3, ease: EASE }}>
            <b className="num">0%</b>
            <span>
              <strong>עמלה למשרד</strong>
              <small>100% עמלה לסוכן</small>
            </span>
          </motion.div>
          <motion.div className="jo-actions" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.4, ease: EASE }}>
            {joined ? (
              <button className="btn btn-white btn-lg" onClick={cta}>
                לאזור הסוכן שלנו
                <ArrowLeft />
              </button>
            ) : (
              <button className="btn btn-white btn-lg" onClick={ask} data-act="ask-info">
                מעוניינים לקבל מידע? לחצו כאן
                <ArrowLeft />
              </button>
            )}
            <a href="#about" className="btn btn-outline-white btn-lg">
              מה זה {OFFICE_NAME}
            </a>
          </motion.div>
          <ul className="jo-chips">
            <li>
              <Check /> 100% עמלה לסוכן
            </li>
            <li>
              <Check /> דף אישי בגוגל
            </li>
            <li>
              <Check /> מותג משרד ארצי
            </li>
          </ul>
        </div>
      </section>

      {/* ------------------------------------------------------------ the ask for details (24.11.2026): the prices were here */}
      <section className="jo-ask" data-section="ask">
        <div className="jo-in">
          <Reveal className="jo-ask-card">
            <span className="jo-ask-fee">
              <Wallet aria-hidden /> {FEE}
            </span>
            <h2>רוצים לשמוע איך זה עובד אצלנו?</h2>
            <p>משאירים שם, טלפון ועיר, וצוות המשרד חוזר אליכם עם כל הפרטים.</p>
            <button className="btn btn-gold btn-lg" onClick={ask} data-act="ask-info">
              מעוניינים לקבל מידע? לחצו כאן
              <ArrowLeft />
            </button>
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------------------ the network, in Itzik's words (24.11.2026, word for word) */}
      <section className="jo-section is-tint" id="about" data-section="about">
        <div className="jo-in">
          <Reveal className="jo-about">
            <h2>
              <bdi dir="ltr">NADLANUP</bdi> | רשת תיווך נדל"ן ארצית
            </h2>
            {/* prompt 43: the same four paragraphs, word for word, each in its own short card with a small icon */}
            <ul className="jo-about-cards">
              <li>
                <span className="jo-about-ico" aria-hidden>
                  <BadgeCheck />
                </span>
                <p>NADLANUP היא רשת תיווך נדל"ן ארצית הפועלת באמצעות סוכני נדל"ן בעלי רישיון תיווך בתוקף, המצטרפים למשרד במסגרת הסכם התקשרות והשתייכות מקצועית.</p>
              </li>
              <li>
                <span className="jo-about-ico" aria-hidden>
                  <Sparkles />
                </span>
                <p>הרשת מעניקה לסוכניה מעטפת מקצועית ועסקית הכוללת מערכות טכנולוגיות, הכשרות, קהילה מקצועית, תמיכה שוטפת, שירותי שיווק ופרסום משרדיים וכלים לפיתוח פעילות התיווך.</p>
              </li>
              <li>
                <span className="jo-about-ico" aria-hidden>
                  <Scale />
                </span>
                <p>סוכני הרשת פועלים במסגרת נהלי המשרד, תוך שמירה על עצמאותם העסקית בהתאם להסכם ההתקשרות, להוראות הדין ולהסדרי המשרד עם ספקיו.</p>
              </li>
              <li>
                <span className="jo-about-ico" aria-hidden>
                  <Megaphone />
                </span>
                <p>שירותי הפרסום הניתנים לסוכני המשרד מופעלים במסגרת פעילות המשרד, בכפוף לתנאי ההתקשרות עם ספקי הפרסום ולאישורים הנדרשים מהם.</p>
              </li>
            </ul>
          </Reveal>
          {/* the table "מילון מונחים" comes from Itzik later: its place is kept in the code, and nothing is made up for it.
              Prompt 43: an empty area is not shown to a visitor, so it is hidden until it has real content */}
          <div className="jo-glossary" data-glossary="placeholder" hidden>
            <h3>מילון מונחים</h3>
            <p>יתווסף בהמשך.</p>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ the calculator: hidden on 24.11.2026 with the prices,
          since all of it compares the plans' monthly prices. It stays in the code, and can come back without prices */}
      {SHOW_CALC && (
      <section className="jo-section is-tint" id="calc">
        <div className="jo-in">
          <Reveal className="jo-head">
            <span className="jo-tag">בואו נחשב</span>
            <h2>כמה כסף יצא לכם בשנה האחרונה?</h2>
            <p>קודם כמה הוצאתם במשרד רגיל או כעצמאים, כולל מודעות, ואחר כך כמה זה היה עולה עם אותן עסקאות ואותן מודעות אצלנו.</p>
            <span className="jo-example" data-note="example">
              {EXAMPLE_ONLY}
            </span>
          </Reveal>

          <div className="jo-calcs">
            <Reveal className="jo-ccard jo-today">
              <span className="jo-step">1</span>
              <h3>במשרד רגיל או כעצמאים</h3>
              <div className="jo-inputs">
                <label>
                  <span>
                    כמה עסקאות סגרתם בשנה? <b className="num">{deals}</b>
                  </span>
                  <input data-k="deals" type="range" min={1} max={30} value={deals} onChange={(e) => setDeals(Number(e.target.value))} />
                </label>
                <label>
                  <span>
                    עמלה ממוצעת לעסקה <b className="num">{shekel(fee)}</b>
                  </span>
                  <input data-k="fee" type="range" min={5000} max={100000} step={1000} value={fee} onChange={(e) => setFee(Number(e.target.value))} />
                </label>
                <label>
                  <span>
                    כמה אחוזים מהעמלה לוקחים מכם? <b className="num">{pct}%</b>
                  </span>
                  <input data-k="pct" type="range" min={0} max={50} value={pct} onChange={(e) => setPct(Number(e.target.value))} />
                  <small>אם אתם עצמאים, בחרו 0.</small>
                </label>
                <label>
                  <span>
                    תשלום קבוע למשרד בחודש, אם יש <b className="num">{shekel(fixed)}</b>
                  </span>
                  <input data-k="fixed" type="range" min={0} max={5000} step={100} value={fixed} onChange={(e) => setFixed(Number(e.target.value))} />
                </label>
                <label className="jo-adprice">
                  <span>מחיר למודעה בחודש</span>
                  <span className="jo-adprice-in">
                    <input
                      data-k="adPrice"
                      type="text"
                      inputMode="numeric"
                      value={adPriceText}
                      onChange={(e) => setAdPrice(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                      aria-describedby="adprice-note"
                    />
                    <i>₪</i>
                  </span>
                  <small id="adprice-note">
                    {AD_PRICE_EXAMPLE} ₪ הוא ערך לדוגמה בלבד. כתבו כמה אתם משלמים היום על מודעה אחת בחודש, ביד2 או במדלן.
                  </small>
                </label>
              </div>
              <p className="jo-ads-line" data-fact="ads-today">
                {adsIncluded > 0 ? (
                  <>
                    המודעות שכלולות במסלול {cost.plan.name}
                    {cost.pack ? ' ובחבילת המדלן' : ''}, אם קונים אותן לבד: <b className="num">{adsIncluded}</b> × <b className="num">{shekel(adPrice)}</b> ={' '}
                    <b className="num">{shekel(adsMonthly)}</b> בחודש
                  </>
                ) : (
                  <>במסלול {cost.plan.name} אין מודעות כלולות, ולכן לא נוספה כאן עלות מודעות.</>
                )}
              </p>
              <div className="jo-total">
                <small>הוצאתם {period}</small>
                <b className="num jo-big">{shekel(gToday)}</b>
                <em>{[pct > 0 ? 'עמלות' : '', fixed > 0 ? 'תשלום קבוע' : '', adsMonthly > 0 ? 'מודעות' : ''].filter(Boolean).join(', ') || 'אין הוצאות'}</em>
              </div>
            </Reveal>

            <Reveal delay={0.1} className="jo-ccard jo-ours">
              <span className="jo-step">2</span>
              <h3>דרך {PLATFORM_NAME}</h3>
              <PlanChooser compact />
              <div className="jo-inputs">
                <label>
                  <span>
                    כמה חודשים? <b className="num">{months}</b>
                  </span>
                  <input data-k="months" type="range" min={cost.minMonths} max={12} value={months} onChange={(e) => setMonths(Number(e.target.value))} />
                  <small>{cost.pack ? `מינימום ${cost.minMonths} חודשים: פרסום במדלן הוא התחייבות ל-6 חודשים.` : `מינימום ${cost.minMonths} חודשים.`}</small>
                </label>
              </div>
              <ul className="jo-facts">
                <li>
                  <Check />
                  <span data-fact="plan">
                    מסלול {cost.plan.name}: {priceText(cost.plan.price)}
                  </span>
                </li>
                {cost.pack && (
                  <li>
                    <Check />
                    <span data-fact="madlan">
                      מדלן, {cost.madlanAds} מודעות: {priceText(cost.madlan)}
                    </span>
                  </li>
                )}
                <li>
                  <Check />
                  <span>0% מהעמלה, היא כולה אצלכם</span>
                </li>
                {deals > 0 && (
                  <li>
                    <Check />
                    <span>
                      עלות לעסקה: <b className="num">{shekel(perDealOurs)}</b> במקום <b className="num">{shekel(perDealToday)}</b>
                    </span>
                  </li>
                )}
              </ul>
              <div className="jo-total">
                <small>אותן עסקאות, אצלנו זה היה עולה {months === 12 ? 'בשנה' : `ב-${months} חודשים`}</small>
                <b className="num jo-big">{shekel(gOurs)}</b>
                <em data-fact="sum">
                  {monthly.toLocaleString('he-IL')} × {months}, לפני מע"מ
                </em>
              </div>
            </Reveal>
          </div>

          {/* how many ads each plan includes, and what they would cost bought alone, at the visitor's own price */}
          <Reveal className="jo-ads" delay={0.05}>
            <h3>כמה מודעות כלולות בכל מסלול</h3>
            <p className="jo-ads-sub">
              לפי המחיר שכתבתם: <b className="num">{shekel(adPrice)}</b> למודעה בחודש.
            </p>
            <div className="jo-ads-rows" role="radiogroup" aria-label="מסלול">
              {PLANS.map((p) => {
                const on = pick.plan === p.id
                return (
                  <button key={p.id} type="button" role="radio" aria-checked={on} className={`jo-ads-row${on ? ' is-on' : ''}`} data-plan={p.id} onClick={() => pickActions.set({ plan: p.id })}>
                    <b>{p.name}</b>
                    <span className="jo-ads-n">{p.yad2 > 0 ? `${p.yad2} מודעות יד2` : 'ללא מודעות יד2'}</span>
                    <span className="jo-ads-worth">
                      {p.yad2 > 0 ? (
                        <>
                          לקנות לבד: <b className="num">{shekel(p.yad2 * adPrice)}</b> בחודש
                        </>
                      ) : (
                        'אין מודעות לקנות'
                      )}
                    </span>
                    <span className="jo-ads-price num">{priceText(p.price)}</span>
                  </button>
                )
              })}
            </div>
            {cost.pack && (
              <p className="jo-ads-madlan">
                חבילת המדלן שבחרתם מוסיפה <b className="num">{cost.madlanAds}</b> מודעות לכל מסלול, בתשלום נוסף.
              </p>
            )}
            <p className="jo-ads-why" data-note="why">
              {ADS_WHY}
            </p>
          </Reveal>

          <Reveal className={`jo-diff${diff > 0 ? ' is-save' : ''}`}>
            <span className="jo-step">3</span>
            <h3>ההבדל</h3>
            <p className="jo-same-deals">
              אותן <b className="num">{deals}</b> עסקאות, אותה עמלה ממוצעת של <b className="num">{shekel(fee)}</b>.
            </p>
            <div className="jo-bars" aria-hidden>
              <div className="is-red">
                <small>הוצאתם היום</small>
                <i>
                  <u style={{ width: `${(today / top) * 100}%` }} />
                </i>
                <b className="num">{shekel(today)}</b>
              </div>
              <div className="is-us">
                <small>הייתם משלמים ב-{PLATFORM_NAME}</small>
                <i>
                  <u style={{ width: `${(ours / top) * 100}%` }} />
                </i>
                <b className="num">{shekel(ours)}</b>
              </div>
            </div>
            {diff > 0 ? (
              <div className="jo-verdict">
                <Sparkles />
                <div>
                  <small>הכסף הגדול היה נשאר אצלכם {months === 12 ? 'בשנה האחרונה' : `ב-${months} חודשים`}</small>
                  <b className="num">{shekel(gDiff)}</b>
                </div>
              </div>
            ) : (
              <div className="jo-verdict is-plain">
                <div>
                  <small>המנוי עולה {shekel(ours)}</small>
                  <b>ומה שמקבלים בתמורה: מותג משרד, דף בגוגל וצוות מאחורי הקלעים</b>
                </div>
              </div>
            )}
            <p className="jo-cover">
              עסקה אחת בעמלה של <b className="num">{shekel(fee)}</b> מכסה <b className="num">{covers}</b> חודשי מנוי.
            </p>

            <div className="jo-same">
              <h4>אצלנו מקבלים את אותם דברים, ואפילו יותר</h4>
              <div className="jo-same-cols">
                <div>
                  <b>אותו דבר שמשרד נותן</b>
                  <ul>
                    {same.map((t) => (
                      <li key={t}>
                        <Check /> {t}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="is-more">
                  <b>ועוד, רק אצלנו</b>
                  <ul>
                    {more.map((t) => (
                      <li key={t}>
                        <Plus /> {t}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
            <small className="jo-note">{EXAMPLE_ONLY}: לפי המספרים שהזנתם, המחיר למודעה שכתבתם והמסלול שבחרתם. המחירים אצלנו לפני מע"מ. כל משרד עובד אחרת, כדאי לבדוק מה משלמים היום.</small>
          </Reveal>

          <Reveal className="jo-marathon">
            <span className="jo-kicker-red">מרתון, לא ריצה קצרה</span>
            <h3>איתנו זה מרתון, לא ריצה קצרה</h3>
            <p className="jo-marathon-sub">במשרד שלוקח אחוזים, כל שנה עולה לכם שוב אותו סכום. אצלנו המחיר קבוע, והפער רק גדל משנה לשנה.</p>
            <label className="jo-years">
              <span>
                כמה שנים קדימה? <b className="num">{years}</b>
              </span>
              <input data-k="years" type="range" min={1} max={10} value={years} onChange={(e) => setYears(Number(e.target.value))} />
            </label>
            {yearGap > 0 ? (
              <>
                <MarathonChart perYearToday={yearToday} perYearOurs={yearOurs} years={years} />
                <div className="jo-run">
                  <div className="is-red">
                    <small>במשרד שלכם, אחרי {years} {years === 1 ? 'שנה' : 'שנים'}</small>
                    <b className="num">{shekel(yearToday * years)}</b>
                  </div>
                  <div className="is-green">
                    <small>אצלנו, אחרי {years} {years === 1 ? 'שנה' : 'שנים'}</small>
                    <b className="num">{shekel(yearOurs * years)}</b>
                  </div>
                  <div className="is-stay">
                    <small>נשארים אצלכם</small>
                    <b className="num jo-stay">{shekel(gStay)}</b>
                  </div>
                </div>
              </>
            ) : (
              <p className="jo-run-plain">
                אם אתם לא משלמים היום למשרד, המנוי הוא השקעה לטווח ארוך: דף בגוגל, מותג משרד וצוות שעובד בשבילכם. עסקה אחת נוספת בשנה מכסה את המנוי כמה פעמים.
              </p>
            )}
            <small className="jo-note">בהנחה שאותו מספר עסקאות ואותה עמלה בכל שנה.</small>
          </Reveal>
        </div>
      </section>
      )}

      {/* ------------------------------------------------------------ what you get */}
      <section className="jo-section is-tint">
        <div className="jo-in">
          <Reveal className="jo-head">
            <span className="jo-tag">מה מקבלים</span>
            <h2>הרבה יותר ממשרד</h2>
          </Reveal>
          <div className="jo-gains">
            {gains.map((g, i) => (
              <Reveal key={g.title} delay={i * 0.06} className="jo-gain">
                <span>
                  <g.icon />
                </span>
                <h3>{g.title}</h3>
                <p>{g.text}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ the two ways side by side */}
      <section className="jo-section">
        <div className="jo-in">
          <Reveal className="jo-head">
            <span className="jo-tag">קהילה מול משרד</span>
            <h2>מה בכל מסלול</h2>
          </Reveal>
          <Reveal className="jo-table" delay={0.05}>
            <div className="jo-row is-head">
              <span />
              <b>הקהילה</b>
              <b className="is-office">{OFFICE_NAME}</b>
            </div>
            <div className="jo-row is-price">
              <span>עמלה</span>
              <b>אין</b>
              <b className="is-office">{FEE}</b>
            </div>
            {rows.map((r) => (
              <div key={r.what} className="jo-row">
                <span>{r.what}</span>
                <i className={r.community ? 'is-yes' : 'is-no'}>{r.community ? <Check aria-label="כלול" /> : <X aria-label="לא כלול" />}</i>
                <i className={`is-office ${r.office ? 'is-yes' : 'is-no'}`}>{r.office ? <Check aria-label="כלול" /> : <X aria-label="לא כלול" />}</i>
              </div>
            ))}
          </Reveal>
          <Link to="/upgrade" className="jc-compare">
            להשוואה המלאה: קהילה, קרדיטים ומשרד <ArrowLeft />
          </Link>
        </div>
      </section>

      {/* ------------------------------------------------------------ how to join */}
      <section className="jo-section is-tint">
        <div className="jo-in">
          <Reveal className="jo-head">
            <span className="jo-tag">איך מצטרפים</span>
            <h2>שלושה צעדים</h2>
          </Reveal>
          <ol className="jo-steps">
            {[
              ['משאירים פרטים', `לוחצים על "מעוניינים לקבל מידע", וצוות המשרד חוזר אליכם. ${FEE}.`],
              ['עונים על 15 שאלות', 'קלילות, בכיף: תמונה, רישיון, אזורים והסיפור שלכם.'],
              ['הדף והמשרד שלכם מוכנים', 'דף אישי מרשים בשמכם, ומקום במשרד תיווך ארצי.'],
            ].map(([t, d], i) => (
              <Reveal key={t} delay={i * 0.08} as="li">
                <b className="num">{i + 1}</b>
                <h3>{t}</h3>
                <p>{d}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* ------------------------------------------------------------ questions */}
      <section className="jo-section">
        <div className="jo-in jo-faq-wrap">
          <Reveal className="jo-head">
            <span className="jo-tag">שאלות נפוצות</span>
            <h2>לפני שמצטרפים</h2>
          </Reveal>
          <ul className="jo-faq">
            {faq.map((f, i) => (
              <li key={f.q} className={open === i ? 'is-open' : ''}>
                <button onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}>
                  {f.q}
                  <span aria-hidden>+</span>
                </button>
                <div>
                  <p>{f.a}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ------------------------------------------------------------ the close */}
      <section className="jo-final">
        <i className="jo-grid" aria-hidden />
        <div className="jo-in jo-final-in">
          <h2>שווה לכם להצטרף</h2>
          <p>{FEE}.</p>
          <button className="btn btn-white btn-lg" onClick={joined ? cta : ask} data-act={joined ? undefined : 'ask-info'}>
            {joined ? 'לאזור הסוכן שלנו' : 'מעוניינים לקבל מידע? לחצו כאן'}
            <ArrowLeft />
          </button>
          <small>
            <Lock /> הפרטים מגיעים לצוות המשרד בלבד.
          </small>
        </div>
      </section>

      <div className="jo-sticky">
        <div>
          <b className="num">0%</b>
          <small>עמלה למשרד, 100% עמלה לסוכן</small>
        </div>
        <button className="btn btn-gold btn-lg" onClick={joined ? cta : ask} data-act={joined ? undefined : 'ask-info'}>
          {joined ? 'לאזור הסוכן' : 'לקבלת מידע'}
          <ArrowLeft />
        </button>
      </div>

      {/* ------------------------------------------------------------ the simulated joining */}
      <Modal open={pay !== 'closed'} onClose={() => pay !== 'busy' && setPay('closed')} title={`הצטרפות ל${OFFICE_NAME}`} subtitle="בדמו אין חיוב אמיתי ולא מבקשים פרטי אשראי.">
        <div className="modal-body jo-pay">
          {pay === 'done' ? (
            <div className="jo-done">
              <span>
                <Check />
              </span>
              <h3>ברוכים הבאים למשרד</h3>
              <p>מעכשיו רואים את הדמו כחבר משרד. האזור "הסוכן שלנו" נפתח: עונים על 15 שאלות קלילות, ואנחנו בונים את הדף.</p>
              <button className="btn btn-gold btn-lg" onClick={begin}>
                מתחילים <ArrowLeft />
              </button>
            </div>
          ) : (
            <>
              {/* the plans and their prices left this window with the price list (24.11.2026) */}
              <dl className="prc-sum" data-sum>
                <div>
                  <dt>עמלה למשרד</dt>
                  <dd className="num">0%</dd>
                </div>
                <div>
                  <dt>עמלה לסוכן</dt>
                  <dd className="num">100%</dd>
                </div>
                <div>
                  <dt>חיוב היום</dt>
                  <dd>אין, זה דמו</dd>
                </div>
              </dl>
              <label className="jo-agree">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span>אני מאשר/ת את תנאי ההצטרפות. בדמו זה ממשק בלבד: התנאים דורשים אישור עורך דין לפני גרסה אמיתית.</span>
              </label>
              <button className="btn btn-gold btn-lg jo-go" disabled={!agree || pay === 'busy'} onClick={() => setPay('busy')}>
                {pay === 'busy' ? (
                  <>
                    <LoaderCircle className="jo-spin" /> מצרפים אתכם למשרד
                  </>
                ) : (
                  'הצטרפות למשרד, בדמו'
                )}
              </button>
            </>
          )}
        </div>
      </Modal>

      <LeadSheet open={lead} onClose={() => setLead(false)} />
    </div>
  )
}
