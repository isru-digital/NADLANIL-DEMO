import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Check, Copy, Play } from 'lucide-react'
import { call } from '../auth/session'
import { COMMUNITY_NAME } from '../config/community'
import { REFERRAL_GOAL, mailInviteText, whatsappUrl } from '../config/referral'
import { WELCOME_VIDEO } from '../config/welcomeVideo'
import { BuyerTop } from '../crm/BuyerTop'
import { WhatsAppIcon } from '../templates/LandingTemplate'
import { EARLY_PATH } from './EarlySignup'
import '../styles/public-property.css'
import '../styles/listing.css'
import '../styles/welcome.css'

/** what the server says of one broker's invitations here: a count and the link. Never a name, an address or a phone. */
type Progress = { referral_count: number; goal: number; link: string }
type View = { at: 'wait' } | { at: 'plain' } | ({ at: 'mine' } & Progress)

const codeIn = () => {
  const v = (new URLSearchParams(window.location.search).get('ref') ?? '').toLowerCase()
  return /^[a-f0-9]{10}$/.test(v) ? v : ''
}

/** three marks: the friends who joined are full. The count is said in words too, never by colour alone. */
function Meter({ n, goal }: { n: number; goal: number }) {
  return (
    <div className="wlc-meter" role="img" aria-label={`${n} מתוך ${goal} חברים`} data-meter={n}>
      <div className="wlc-dots" aria-hidden>
        {Array.from({ length: goal }, (_, i) => (
          <span key={i} className={i < n ? 'is-on' : ''}>
            {i < n ? <Check /> : i + 1}
          </span>
        ))}
      </div>
      <p>
        {n} מתוך {goal} חברים
      </p>
    </div>
  )
}

/**
 * Prompt 109: nadlanup.co.il/kehila/welcome, the page the video card of the welcome e-mail opens. The film plays
 * here, and right under it waits what the e-mail is for: "הזמנת חבר בוואטסאפ" with the broker's own link and count
 * (?ref=<code>). With no code, or one that is not known, the film and the way to the early sign-up, and no error.
 * Nothing of the broker is shown or asked from the server here but the count and the link.
 */
export default function Welcome() {
  const [code] = useState(codeIn)
  const [view, setView] = useState<View>(code ? { at: 'wait' } : { at: 'plain' })
  const [copied, setCopied] = useState(false)
  const timer = useRef(0)
  // the still picture lies over the film until it is started: every phone shows it, an iPhone too (which draws the
  // `poster` of a <video> late or not at all on a slow line), and the browser's own waiting mark is not seen on it
  const [started, setStarted] = useState(false)
  const film = useRef<HTMLVideoElement>(null)
  const start = () => {
    setStarted(true)
    void film.current?.play().catch(() => {})
  }

  useEffect(() => {
    const prev = document.title
    document.title = `ברוכים הבאים | ${COMMUNITY_NAME}`
    return () => {
      document.title = prev
    }
  }, [])
  useEffect(() => {
    if (!code) return
    let on = true
    void call<Progress>(`/api/early-signup/progress/${code}`, { token: '' }).then((r) => {
      if (!on) return
      // a code nobody has, or a server that does not answer: the film stays, with the way to sign up
      if (r.ok && r.data.link) setView({ at: 'mine', referral_count: Number(r.data.referral_count) || 0, goal: Number(r.data.goal) || REFERRAL_GOAL, link: r.data.link })
      else setView({ at: 'plain' })
    })
    return () => {
      on = false
    }
  }, [code])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copy = async (link: string) => {
    let ok = false
    try {
      await navigator.clipboard.writeText(link)
      ok = true
    } catch {
      const t = document.createElement('textarea')
      t.value = link
      t.setAttribute('readonly', '')
      t.style.position = 'fixed'
      t.style.opacity = '0'
      document.body.appendChild(t)
      t.select()
      try {
        ok = document.execCommand('copy')
      } catch {
        ok = false
      }
      t.remove()
    }
    if (!ok) return
    setCopied(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 2600)
  }

  const v = WELCOME_VIDEO
  const tall = v.height > v.width
  return (
    <div className="pubp wlc" data-page="welcome" data-state={view.at}>
      <BuyerTop />
      <main className="wlc-main" data-shape={tall ? 'tall' : 'wide'}>
        <h1>ברוכים הבאים לקהילת מתווכים לעסקאות</h1>
        <div className="wlc-film" style={{ aspectRatio: `${v.width} / ${v.height}` }} data-film="file">
          <video ref={film} controls playsInline preload="metadata" poster={v.poster} width={v.width} height={v.height} aria-label="סרטון הקהילה" onPlay={() => setStarted(true)}>
            <source src={v.src} type="video/mp4" />
          </video>
          {!started && (
            <button type="button" className="wlc-poster" onClick={start} aria-label="הפעלת סרטון הקהילה" data-poster>
              <img src={v.poster} alt="" width={v.width} height={v.height} decoding="async" />
              <span aria-hidden>
                <Play />
              </span>
            </button>
          )}
        </div>
        <section className="wlc-next" aria-live="polite">
          {view.at === 'wait' && <div className="wlc-bone" aria-hidden />}
          {view.at === 'mine' && (
            <div className="wlc-card" data-invite>
              <h2>מזמינים {view.goal} חברים, ונכנסים עם יתרון</h2>
              <a className="wlc-btn is-wa" href={whatsappUrl(mailInviteText(view.link))} target="_blank" rel="noopener noreferrer" data-act="invite-whatsapp">
                <WhatsAppIcon />
                הזמנת חבר בוואטסאפ
              </a>
              <Meter n={Math.max(0, Math.min(view.goal, view.referral_count))} goal={view.goal} />
              <button type="button" className="wlc-btn is-quiet" onClick={() => copy(view.link)} data-act="copy-link" data-copied={copied || undefined}>
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                {copied ? 'הקישור הועתק' : 'העתקת הקישור האישי'}
              </button>
              <p className="wlc-link" dir="ltr" data-link>
                {view.link}
              </p>
              <p className="wlc-note">השליחה היא מהוואטסאפ שלך, למי שרוצים. אנחנו לא שולחים שום דבר לחברים.</p>
            </div>
          )}
          {view.at === 'plain' && (
            <div className="wlc-card" data-signup>
              <h2>קהילת שיתופי הפעולה של מתווכי ישראל נפתחת בקרוב</h2>
              <p className="wlc-note">נרשמים מראש ונכנסים ביום הפתיחה. חינם למתווכים.</p>
              <Link className="wlc-btn is-go" to={EARLY_PATH} data-act="early-signup">
                להרשמה מוקדמת
                <ArrowLeft aria-hidden />
              </Link>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
