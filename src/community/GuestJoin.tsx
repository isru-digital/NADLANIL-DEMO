import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ShieldCheck, X } from 'lucide-react'
import { guest, isFeed } from '../auth/session'
import { LOGIN_PATH } from '../auth/SignInPrompt'
import { EASE } from '../components/ui'
import CommunityBrand from './CommunityBrand'
import CommunityInviteVideo from '../components/CommunityInviteVideo'
import type { InviteVideoHandle } from '../components/CommunityInviteVideo'
import { joinPath } from '../config/communityVideo'
import '../styles/guest-join.css'

/**
 * Prompt 67: the invitation to join. A visitor who is not signed in walks straight into the feed and may scroll it.
 * The invitation comes up after ten seconds, or at once on the first tap on anything (the tap itself does nothing
 * else). Whoever is signed in, and a presentation of the demo, never gets here: `guest` is false for them, so nothing
 * is listened to and nothing is timed.
 *
 * Prompt 93: the window carries the community's invitation film (components/CommunityInviteVideo), and it closes:
 * by its X, by "אחר כך", by Escape or by a press on what is behind it. Closing always silences the film. A guest who
 * closed it is left to read: the clock does not bring it back in this visit, and it comes up again only as the answer
 * to a press on something a guest cannot do (a button, a link, a field, a post). While it is up the feed behind it
 * does not scroll.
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

/** what a guest cannot do: after "אחר כך" only a press on one of these brings the window back */
const ACTION = 'a, button, input, select, textarea, label, summary, [role="button"], [role="tab"], [role="link"], [role="menuitem"], [data-act], [contenteditable="true"], .ci-property, .ci-search'
/** the guest closed the window in this visit (kept for the tab, so a reload does not start the clock again) */
const LATER = 'nadlanup-guest-later-v1'
const saidLater = () => {
  try {
    return sessionStorage.getItem(LATER) === '1'
  } catch {
    return false
  }
}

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
  const player = useRef<InviteVideoHandle>(null)
  const later = useRef(saidLater())
  const { search } = useLocation()
  shown.current = open

  /** every way out of the window goes through here: the film is quiet and back at its start at once */
  const close = () => {
    player.current?.stop()
    later.current = true
    try {
      sessionStorage.setItem(LATER, '1')
    } catch {
      /* a browser that keeps nothing: the window simply closes */
    }
    setOpen(false)
  }
  const closeNow = useRef(close)
  closeNow.current = close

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
    // a guest who already said "אחר כך" in this visit is not called again by the clock
    if (!later.current) timer = window.setTimeout(() => show('any'), WAIT_MS)

    // in the capture phase on the window, before any button of the feed hears of it
    const ours = (e: Event) => e.target instanceof Element && !!e.target.closest('[data-guest-join], .skip-link')
    const stop = (e: Event) => {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    const onClick = (e: MouseEvent) => {
      if (ours(e)) return
      stop(e)
      // after "אחר כך" a press on plain text or on an empty place is left alone
      if (later.current && !(e.target instanceof Element && e.target.closest(ACTION))) return
      show(whyOf(e.target))
    }
    // a list or a field opens before the click does: by the mouse's press, or by a key
    const field = (e: Event) => e.target instanceof Element && !!e.target.closest('input, select, textarea, [contenteditable="true"]')
    const onPress = (e: MouseEvent) => {
      if (!ours(e) && field(e)) e.preventDefault()
    }
    const onKey = (e: KeyboardEvent) => {
      if (shown.current) {
        // Escape closes the window, and nothing behind it hears of the key
        if (e.key === 'Escape') {
          stop(e)
          closeNow.current()
        }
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
        <motion.div
          className="gj"
          data-guest-join
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.18 } }}
          transition={{ duration: 0.32, ease: EASE }}
          onClick={(e) => {
            if (e.target === e.currentTarget) close()
          }}
        >
          <motion.div
            ref={card}
            className="gj-card is-film"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gj-title"
            tabIndex={-1}
            initial={{ opacity: 0, y: 22, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98, transition: { duration: 0.18 } }}
            transition={{ duration: 0.38, ease: EASE }}
          >
            <button type="button" className="gj-x" aria-label="סגירה" data-act="guest-close" onClick={close}>
              <X aria-hidden />
            </button>
            <div className="gj-film">
              <CommunityInviteVideo ref={player} fit="height" fullLoad onJoin={() => player.current?.stop()} />
            </div>
            <div className="gj-side">
              <CommunityBrand size="lg" />
              <span className="gj-tag" data-guest-tag>
                <ShieldCheck aria-hidden />
                למתווכים בעלי רישיון בלבד
              </span>
              <h2 id="gj-title" data-why={why}>
                {TITLES[why]}
              </h2>
              <p className="gj-value" data-guest-value>
                מתווכים מכל הארץ מתחברים כאן, משתפים נכסים ומאתרים קונים. בחינם, עם רישיון תיווך בתוקף.
              </p>
              <a href={page(joinPath(search))} className="gj-join" data-act="guest-join" onClick={() => player.current?.stop()}>
                הצטרפו בחינם
                <ArrowLeft aria-hidden />
              </a>
              <div className="gj-more">
                <button type="button" className="gj-later" data-act="guest-later" onClick={close}>
                  אחר כך
                </button>
                <a href={page(LOGIN_PATH)} className="gj-login" data-act="guest-login" onClick={() => player.current?.stop()}>
                  כבר יש לך חשבון? כניסה
                </a>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
