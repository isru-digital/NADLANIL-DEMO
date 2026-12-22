import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { Mail, Phone, X } from 'lucide-react'
import { WhatsAppIcon } from '../templates/LandingTemplate'
import '../styles/built-by.css'

const LOGO = `${import.meta.env.BASE_URL}isru-e-logo.png`
const WHATSAPP =
  'https://api.whatsapp.com/send?phone=972527444984&text=%D7%94%D7%99%D7%99%20%D7%90%D7%99%D7%A6%D7%99%D7%A7%2C%20%D7%94%D7%92%D7%A2%D7%AA%D7%99%20%D7%93%D7%A8%D7%9A%20%D7%94%D7%A7%D7%A8%D7%93%D7%99%D7%98%20%D7%A9%D7%9C%20ISRU-E%20%D7%95%D7%A8%D7%A6%D7%99%D7%AA%D7%99%20%D7%9C%D7%93%D7%91%D7%A8%20%D7%90%D7%99%D7%AA%D7%9A'

/**
 * Prompt 80: the credit of ISRU-E, a quiet line in the flow of the page, never over it.
 *   page  the last line of every public page (mounted once at the root; css hides it where the app has a menu)
 *   side  the foot of the side menu, on a computer
 *   more  the foot of "עוד", on a phone
 *   zone  the end of the page in "אזור הסוכן" on a phone, which has no "עוד"
 * A tap opens the contact card right above it.
 */
export default function BuiltBy({ place = 'page' }: { place?: 'page' | 'side' | 'more' | 'zone' }) {
  const { pathname } = useLocation()
  const line = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [pathname])

  const button = (
    <button ref={line} type="button" className="bb-line" onClick={() => setOpen((v) => !v)} aria-haspopup="dialog" aria-expanded={open}>
      <img src={LOGO} width={22} height={22} alt="" />
      <span>
        המערכת פותחה ע"י <bdi dir="ltr">ISRU-E</bdi>
      </span>
    </button>
  )
  return (
    <>
      {place === 'page' ? (
        <footer className="bb is-page" data-credit={place}>
          {button}
        </footer>
      ) : (
        <div className={`bb is-${place}`} data-credit={place}>
          {button}
        </div>
      )}
      {open && <Card anchor={line} onClose={() => setOpen(false)} />}
    </>
  )
}

function Card({ anchor, onClose }: { anchor: React.RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)

  // above the line that opened it, and always whole inside the window; it is outside the menu so the menu cannot cut it
  useLayoutEffect(() => {
    const put = () => {
      const [c, a] = [card.current, anchor.current?.getBoundingClientRect()]
      if (!c || !a) return
      const vw = document.documentElement.clientWidth
      const left = a.left + a.width / 2 - c.offsetWidth / 2
      const top = a.top - 10 - c.offsetHeight
      c.style.left = `${Math.max(12, Math.min(left, vw - c.offsetWidth - 12))}px`
      c.style.top = `${Math.max(12, Math.min(top, innerHeight - c.offsetHeight - 12))}px`
    }
    put()
    window.addEventListener('scroll', put, { passive: true, capture: true })
    window.addEventListener('resize', put)
    return () => {
      window.removeEventListener('scroll', put, { capture: true })
      window.removeEventListener('resize', put)
    }
  }, [anchor])

  useEffect(() => {
    const back = anchor.current
    close.current?.focus({ preventScroll: true })
    const outside = (e: PointerEvent) => {
      const t = e.target as Node
      if (!card.current?.contains(t) && !back?.contains(t)) onClose()
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // only the card: the "עוד" menu under it stays open
      e.stopPropagation()
      onClose()
      back?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', esc, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return createPortal(
    <div ref={card} className="bb-card" role="dialog" aria-labelledby="bb-title" dir="rtl">
      <button
        ref={close}
        type="button"
        className="bb-x"
        onClick={() => {
          onClose()
          anchor.current?.focus({ preventScroll: true })
        }}
        aria-label="סגירה"
      >
        <X aria-hidden />
      </button>
      <div className="bb-head">
        <img src={LOGO} width={48} height={48} alt="" />
        <h2 id="bb-title">
          פותח ע"י <bdi dir="ltr">ISRU-E</bdi>
        </h2>
      </div>
      <p>רוצים אתר, מערכת או אוטומציה לעסק?</p>
      <div className="bb-ways">
        <a className="bb-way is-wa" href={WHATSAPP} target="_blank" rel="noopener noreferrer">
          <WhatsAppIcon /> <span>וואטסאפ</span>
        </a>
        <a className="bb-way" href="tel:0527444984">
          <Phone aria-hidden /> <bdi dir="ltr">052-744-4984</bdi>
        </a>
        <a className="bb-way" href="mailto:info@isru.co.il">
          <Mail aria-hidden /> <bdi dir="ltr">info@isru.co.il</bdi>
        </a>
      </div>
    </div>,
    document.body,
  )
}
