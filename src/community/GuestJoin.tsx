import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, Clock, ShieldCheck, Sparkles } from 'lucide-react'
import { asset } from '../config'
import { COMMUNITY_JOIN } from '../config/community'
import { guest, isFeed } from '../auth/session'
import { LOGIN_PATH } from '../auth/SignInPrompt'
import { EASE } from '../components/ui'
import CommunityBrand from './CommunityBrand'
import CommunityLine from './CommunityLine'
import '../styles/guest-join.css'

/**
 * Prompt 67: the invitation to join. A visitor who is not signed in walks straight into the feed and may scroll it.
 * The invitation comes up after ten seconds, or at once on the first tap on anything (the tap itself does nothing
 * else). Whoever is signed in, and a presentation of the demo, never gets here: `guest` is false for them, so nothing
 * is listened to and nothing is timed.
 *
 * Prompt 70: once it is up it stays. It has no close button, a press on what is behind it or on Escape does nothing,
 * and the feed behind it does not scroll. The two ways on are its own: joining, or the members' door.
 *
 * The card itself is a members' club card: who it is for, a title that answers what was tapped, and one small picture
 * of the difference, the same message in a WhatsApp group and here.
 */
const WAIT_MS = 10000

const TITLES = {
  property: 'רוצים לפתוח את הנכס ולדבר עם המתווך?',
  seeking: 'יש לכם נכס מתאים? כנסו להציע אותו ישירות',
  share: 'הצטרפו כדי לשתף נכסים ולסגור עסקאות',
  any: 'הצטרפו לקהילת המתווכים של ישראל',
} as const
type Why = keyof typeof TITLES

/** what brings something up, or opens a conversation, wherever it stands (a post's own "שיתוף" too) */
const SHARE = '[data-act="share"], [data-act="banner-add"], .topic-head .btn, [data-act="side-buyer"], [data-act*="chat"]'

/** What was tapped, by the area it stands in. Anything that is not clearly one of the three is the general title. */
function whyOf(at: EventTarget | null): Why {
  if (!(at instanceof Element)) return 'any'
  if (at.closest(SHARE)) return 'share'
  if (at.closest('.ci-property')) return 'property'
  if (at.closest('.ci-search')) return 'seeking'
  return 'any'
}

const HOME_PHOTO = asset('img/il-ramat-gan-living.webp')

// full loads, not moves inside the app: the page that opens is a visitor's usual page, no longer a guest's feed
const page = (path: string) => `${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`

export default function GuestJoin() {
  return guest ? <Invitation /> : null
}

function Invitation() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [why, setWhy] = useState<Why>('any')
  const shown = useRef(false)
  const card = useRef<HTMLDivElement>(null)
  shown.current = open

  // "back" to another page of the site: it opens as it always does for a visitor
  useEffect(() => {
    if (!isFeed(pathname)) location.reload()
  }, [pathname])

  useEffect(() => {
    let timer = 0
    const show = (reason: Why) => {
      window.clearTimeout(timer)
      if (shown.current) return
      setWhy(reason)
      setOpen(true)
    }
    timer = window.setTimeout(() => show('any'), WAIT_MS)
    // its one photo is here before the card is
    new Image().src = HOME_PHOTO

    // in the capture phase on the window, before any button of the feed hears of it
    const ours = (e: Event) => e.target instanceof Element && !!e.target.closest('[data-guest-join], .skip-link')
    const stop = (e: Event) => {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    const onClick = (e: MouseEvent) => {
      if (ours(e)) return
      stop(e)
      show(whyOf(e.target))
    }
    // a list or a field opens before the click does: by the mouse's press, or by a key
    const field = (e: Event) => e.target instanceof Element && !!e.target.closest('input, select, textarea, [contenteditable="true"]')
    const onPress = (e: MouseEvent) => {
      if (!ours(e) && field(e)) e.preventDefault()
    }
    const onKey = (e: KeyboardEvent) => {
      if (shown.current) {
        // Escape closes nothing here, and nothing behind the card hears of it
        if (e.key === 'Escape') stop(e)
        return
      }
      if (ours(e) || !field(e) || ['Tab', 'Shift', 'Escape'].includes(e.key)) return
      stop(e)
      show(whyOf(e.target))
    }
    window.addEventListener('click', onClick, true)
    window.addEventListener('mousedown', onPress, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('click', onClick, true)
      window.removeEventListener('mousedown', onPress, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])

  // while it is open the feed stays in sight behind it, still and out of the keyboard's way
  useEffect(() => {
    if (!open) return
    const before = document.activeElement as HTMLElement | null
    const root = document.getElementById('root')
    const html = document.documentElement
    const overflow = [html.style.overflow, document.body.style.overflow]
    root?.setAttribute('inert', '')
    // the page and its body both: a wheel, a finger and the keys all find nothing to scroll
    html.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    // a finger that drags on the dimmed feed, or on the card's edge, does not pull the page along (phones)
    const still = (e: TouchEvent) => {
      const el = card.current
      if (!el || !(e.target instanceof Node) || !el.contains(e.target) || el.scrollHeight <= el.clientHeight) e.preventDefault()
    }
    window.addEventListener('touchmove', still, { passive: false })
    card.current?.focus({ preventScroll: true })
    return () => {
      root?.removeAttribute('inert')
      window.removeEventListener('touchmove', still)
      html.style.overflow = overflow[0]
      document.body.style.overflow = overflow[1]
      before?.focus?.({ preventScroll: true })
    }
  }, [open])

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="gj" data-guest-join initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.18 } }} transition={{ duration: 0.32, ease: EASE }}>
          <motion.div
            ref={card}
            className="gj-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gj-title"
            tabIndex={-1}
            initial={{ opacity: 0, y: 22, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98, transition: { duration: 0.18 } }}
            transition={{ duration: 0.38, ease: EASE }}
          >
            <span className="gj-tag" data-guest-tag>
              <ShieldCheck aria-hidden />
              למתווכים בעלי רישיון בלבד
            </span>
            <CommunityBrand size="lg" />
            <h2 id="gj-title" data-why={why}>
              {TITLES[why]}
            </h2>
            <Versus />
            <CommunityLine />
            <a href={page(COMMUNITY_JOIN)} className="gj-join" data-act="guest-join">
              הצטרפות לקהילה בחינם
              <ArrowLeft aria-hidden />
            </a>
            <a href={page(LOGIN_PATH)} className="gj-login" data-act="guest-login">
              כבר יש לך חשבון? כניסה לחברים
            </a>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/** The same message twice: sinking under the next ones in a group, and here, a tidy card that keeps working. */
function Versus() {
  return (
    <div className="gj-vs" data-guest-versus>
      <section className="gj-box is-wa" data-box="whatsapp">
        <h3>בוואטסאפ</h3>
        <div className="gj-pic">
          <p className="gj-msg">דירת 4 חדרים...</p>
          <i className="gj-over" aria-hidden />
          <i className="gj-over is-2" aria-hidden />
        </div>
        <p className="gj-foot">
          <Clock aria-hidden />
          נעלמת תוך דקות
        </p>
      </section>
      <section className="gj-box is-us" data-box="ours">
        <h3>אצלנו</h3>
        <div className="gj-pic">
          <div className="gj-prop">
            <img src={HOME_PHOTO} alt="" width="1100" height="829" draggable={false} />
            <strong>דירת 4 חדרים</strong>
            <em>
              <Sparkles aria-hidden />
              התאמה אוטומטית
            </em>
          </div>
        </div>
        <p className="gj-foot">ממשיכה לעבוד בשבילך</p>
      </section>
    </div>
  )
}
