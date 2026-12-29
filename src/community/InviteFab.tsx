import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { Check, Copy, Share2, X } from 'lucide-react'
import { WhatsAppIcon } from '../templates/LandingTemplate'
import { waLink } from '../crm/sendProperty'
import { COMMUNITY_HOME } from '../config/community'
import { EARLY_LINK } from './EarlySignup'
import { INVITE_TEXT } from './InviteColleague'
import '../styles/invite-fab.css'

/**
 * Prompt 84: "הזמנת קולגה" as a floating button, on a phone only (up to 767px), inside the app and on the community's
 * public page. It sits at the bottom left, above the bottom bar where there is one; it shrinks to a round button
 * when the broker scrolls down, and steps aside whenever something else needs the place: an open chat, a window, a
 * menu, a field that is being typed in, the keyboard. A tap opens a sheet from the bottom with the same message and
 * link as "הזמנת קולגה לקהילה" in the menu, which stays where it is.
 */
const PHONE = '(max-width: 767px)'
const TYPING = 'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="range"]):not([type="file"]), textarea, select, [contenteditable=""], [contenteditable="true"]'
const OVER = '.modal-scrim, .story-scrim, [role="dialog"], [aria-modal="true"]'
const CLEAN_LINK = EARLY_LINK.replace(/^https?:\/\//, '')

function usePhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches)
  useEffect(() => {
    const mq = window.matchMedia(PHONE)
    const on = () => setPhone(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return phone
}

/** What is on the screen now: is the place taken (a chat, a window, a field, the keyboard), and how high is the bottom bar. */
function look() {
  const nav = document.querySelector<HTMLElement>('.bottom-nav')
  const bar = nav && getComputedStyle(nav).display !== 'none' ? Math.round(nav.getBoundingClientRect().height) : 0
  const active = document.activeElement
  const vv = window.visualViewport
  const taken =
    document.body.classList.contains('has-chat') ||
    document.body.style.overflow === 'hidden' ||
    [...document.querySelectorAll<HTMLElement>(OVER)].some((el) => el.getClientRects().length > 0) ||
    (active instanceof HTMLElement && active.matches(TYPING)) ||
    (!!vv && window.innerHeight - vv.height > 140)
  return { taken, bar }
}

export default function InviteFab() {
  const { pathname } = useLocation()
  const phone = usePhone()
  const path = pathname.replace(/\/+$/, '') || '/'
  const inApp = path === '/app' || path.startsWith('/app/')
  const here = phone && (inApp || path === COMMUNITY_HOME)

  const [open, setOpen] = useState(false)
  const [small, setSmall] = useState(false)
  const [fresh, setFresh] = useState(true)
  const [seen, setSeen] = useState({ taken: false, bar: 0 })
  const fab = useRef<HTMLButtonElement>(null)

  // another screen: the sheet closes and the button is whole again
  useEffect(() => {
    setOpen(false)
    setSmall(false)
  }, [pathname])

  // watch what takes the place. One look per frame at most, however many things changed
  useLayoutEffect(() => {
    if (!here) return
    let frame = 0
    const see = () => {
      frame = 0
      const now = look()
      setSeen((was) => (was.taken === now.taken && was.bar === now.bar ? was : now))
    }
    const soon = () => {
      if (!frame) frame = window.requestAnimationFrame(see)
    }
    see()
    const mo = new MutationObserver(soon)
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] })
    document.addEventListener('focusin', soon)
    document.addEventListener('focusout', soon)
    window.addEventListener('resize', soon)
    window.visualViewport?.addEventListener('resize', soon)
    return () => {
      if (frame) window.cancelAnimationFrame(frame)
      mo.disconnect()
      document.removeEventListener('focusin', soon)
      document.removeEventListener('focusout', soon)
      window.removeEventListener('resize', soon)
      window.visualViewport?.removeEventListener('resize', soon)
    }
  }, [here, pathname])

  // whole at the top of the page and on the way up, round on the way down past 80px
  useEffect(() => {
    if (!here) return
    let last = window.scrollY
    const on = () => {
      const y = window.scrollY
      if (y <= 80) setSmall(false)
      else if (y > last + 6) setSmall(true)
      else if (y < last - 6) setSmall(false)
      else return
      last = y
    }
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [here, pathname])

  // where there is no bottom bar the day and night switch is in this corner: it moves to the other one
  const low = here && seen.bar === 0
  useEffect(() => {
    if (!low) return
    document.body.classList.add('has-ifab-low')
    return () => document.body.classList.remove('has-ifab-low')
  }, [low])

  // prompt 108, round 2: on the feed and on the CRM the page ends with room of the button's height, so the last
  // post and the last card scroll clear of it and none of their buttons stays under it
  const padded = here && inApp && /\/app\/(community|crm)(\/|$)/.test(pathname)
  useEffect(() => {
    if (!padded) return
    document.body.classList.add('has-ifab-pad')
    return () => document.body.classList.remove('has-ifab-pad')
  }, [padded])

  if (!here) return null
  const hidden = open || seen.taken
  return (
    <>
      <button
        ref={fab}
        type="button"
        className={`ifab${seen.bar ? ' over-bar' : ''}${fresh ? ' is-fresh' : ''}`}
        style={seen.bar ? { ['--ifab-bar' as string]: `${seen.bar}px` } : undefined}
        data-ifab
        data-state={hidden ? 'hidden' : small ? 'small' : 'open'}
        aria-label="הזמנת קולגה לקהילה"
        aria-haspopup="dialog"
        aria-hidden={hidden || undefined}
        tabIndex={hidden ? -1 : 0}
        onClick={() => {
          setFresh(false)
          setOpen(true)
        }}
      >
        <Share2 aria-hidden />
        <span className="ifab-t" aria-hidden>
          הזמנת קולגה
        </span>
      </button>
      {open && (
        <InviteSheet
          onClose={() => {
            setOpen(false)
            window.setTimeout(() => fab.current?.focus({ preventScroll: true }), 60)
          }}
        />
      )}
    </>
  )
}

/** The clipboard, and the old way for a browser or a page that may not use it. */
async function copy(text: string) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // not allowed here: the old way below
  }
  try {
    const box = document.createElement('textarea')
    box.value = text
    box.setAttribute('readonly', '')
    box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px'
    document.body.appendChild(box)
    box.select()
    box.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    box.remove()
    return ok
  } catch {
    return false
  }
}

function InviteSheet({ onClose }: { onClose: () => void }) {
  const [phase, setPhase] = useState<'pre' | 'in' | 'out'>('pre')
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no')
  const sheet = useRef<HTMLElement>(null)
  const drag = useRef<{ from: number; by: number } | null>(null)
  const done = useRef(onClose)
  done.current = onClose
  const canShare = typeof navigator.share === 'function'

  const close = () => {
    setPhase('out')
    window.setTimeout(() => done.current(), window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200)
  }
  const closeRef = useRef(close)
  closeRef.current = close

  // the page under the sheet does not scroll; it does again when the sheet is gone, however it went
  useEffect(() => {
    const was = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const frame = window.requestAnimationFrame(() => setPhase((p) => (p === 'pre' ? 'in' : p)))
    sheet.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return closeRef.current()
      if (e.key !== 'Tab' || !sheet.current) return
      // the keyboard stays inside the sheet
      const stops = [...sheet.current.querySelectorAll<HTMLElement>('a[href], button')]
      const first = stops[0]
      const last = stops[stops.length - 1]
      if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet.current)) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = was
    }
  }, [])

  useEffect(() => {
    if (copied === 'no') return
    const t = window.setTimeout(() => setCopied('no'), copied === 'yes' ? 2000 : 4000)
    return () => window.clearTimeout(t)
  }, [copied])

  // the handle: pulled down far enough, the sheet closes; less than that, it goes back
  const pull = (e: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = { from: e.clientY, by: 0 }
    e.currentTarget.setPointerCapture(e.pointerId)
    sheet.current?.setAttribute('data-pulled', '')
  }
  const pulling = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    drag.current.by = Math.max(0, e.clientY - drag.current.from)
    sheet.current?.style.setProperty('--pull', `${drag.current.by}px`)
  }
  const let_go = () => {
    const by = drag.current?.by ?? 0
    drag.current = null
    sheet.current?.removeAttribute('data-pulled')
    sheet.current?.style.removeProperty('--pull')
    if (by > 90) close()
  }

  const share = async () => {
    try {
      await navigator.share({ text: INVITE_TEXT })
    } catch {
      // the broker closed the system's window, or it could not open: nothing to say
    }
  }

  return createPortal(
    <div className="isheet-wrap" data-phase={phase} data-isheet>
      <div className="isheet-scrim" onClick={close} data-act="ifab-scrim" />
      <section ref={sheet} className="isheet" role="dialog" aria-modal="true" aria-labelledby="isheet-title" tabIndex={-1}>
        <div className="isheet-grab" onPointerDown={pull} onPointerMove={pulling} onPointerUp={let_go} onPointerCancel={let_go} aria-hidden>
          <i />
        </div>
        <button type="button" className="isheet-x" onClick={close} aria-label="סגירה" data-act="ifab-close">
          <X aria-hidden />
        </button>
        <span className="isheet-mark" aria-hidden>
          <Share2 />
        </span>
        <h2 id="isheet-title">הזמינו קולגה לקהילה</h2>
        <p className="isheet-sub">יותר מתווכים בקהילה - יותר שיתופי פעולה ועסקאות.</p>
        <a className="isheet-wa" href={waLink('', INVITE_TEXT)} target="_blank" rel="noopener noreferrer" data-act="ifab-wa">
          <WhatsAppIcon />
          שיתוף מהיר בוואטסאפ
        </a>
        {canShare && (
          <button type="button" className="isheet-more" onClick={share} data-act="ifab-share">
            <Share2 aria-hidden />
            שיתוף דרך אפליקציות נוספות
          </button>
        )}
        <button type="button" className="isheet-copy" onClick={async () => setCopied((await copy(EARLY_LINK)) ? 'yes' : 'failed')} data-act="ifab-copy" data-copied={copied === 'yes' || undefined}>
          <span className="isheet-copy-t">
            <strong>העתקת קישור הזמנה</strong>
            <bdi dir="ltr" data-ifab-link>
              {CLEAN_LINK}
            </bdi>
          </span>
          <span className="isheet-copy-s" aria-live="polite">
            {copied === 'yes' ? (
              <>
                <Check aria-hidden /> הועתק
              </>
            ) : (
              <Copy aria-hidden />
            )}
          </span>
        </button>
        {copied === 'failed' && (
          <p className="isheet-note" role="status" data-ifab-failed>
            ההעתקה לא הצליחה בדפדפן הזה. אפשר לסמן את הקישור ולהעתיק ידנית.
          </p>
        )}
      </section>
    </div>,
    document.body,
  )
}
