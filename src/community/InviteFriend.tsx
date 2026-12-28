import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Award, Check, Copy, Gift, Lock, TrendingUp, X } from 'lucide-react'
import { API } from '../auth/session'
import { cleanEmail } from '../auth/cleanEmail'
import { WhatsAppIcon } from '../templates/LandingTemplate'
import { REFERRAL_BADGE_LABEL, REFERRAL_GOAL, codeOf, inviteText, israeliMobile, referralLink, whatsappUrl } from '../config/referral'
import type { Referral } from '../config/referral'
import '../styles/invite-friend.css'

type Field = 'name' | 'phone' | 'email'
const ORDER: Field[] = ['name', 'phone', 'email']

/**
 * Prompt 104: "הזמנת חבר" of the early sign-up. The broker writes down the friend's name, mobile and e-mail (all
 * three are needed), and the invitation goes out from the broker's own WhatsApp. Nothing is ever sent to a friend
 * from here: the e-mail address is kept only so that the friend counts when they sign up.
 *
 * iPhone: WhatsApp is opened inside the tap itself, with nothing awaited before it (Safari blocks a window that is
 * opened later). The three details are told to the server beside it, with keepalive, so they are kept even though
 * the phone has already moved to WhatsApp.
 */
export default function InviteFriend({ mine, open, onClose, opener }: { mine: Referral; open: boolean; onClose: () => void; opener?: RefObject<HTMLElement | null> }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [copied, setCopied] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const code = codeOf(mine)
  const link = referralLink(code)
  const n = Math.max(0, Math.min(REFERRAL_GOAL, mine.referral_count))
  const won = mine.priority_launch_month || n >= REFERRAL_GOAL

  useEffect(() => {
    if (!open) return
    const back = document.activeElement as HTMLElement | null
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panel.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onClose()
      if (e.key !== 'Tab' || !panel.current) return
      // the focus stays inside the window
      const stops = [...panel.current.querySelectorAll<HTMLElement>('button, a[href], input')].filter((el) => !el.hasAttribute('disabled'))
      const first = stops[0]
      const last = stops[stops.length - 1]
      const at = document.activeElement
      if (e.shiftKey && (at === first || at === panel.current)) (e.preventDefault(), last?.focus())
      else if (!e.shiftKey && at === last) (e.preventDefault(), first?.focus())
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
      // Safari does not focus a button that was pressed: the button that opened the window is named
      ;(opener?.current ?? back)?.focus?.()
    }
  }, [open, onClose, opener])
  useEffect(() => {
    if (!copied) return
    const t = window.setTimeout(() => setCopied(false), 2600)
    return () => window.clearTimeout(t)
  }, [copied])

  if (!open) return null

  const touch = (f: Field) => setErrors((old) => (old[f] ? { ...old, [f]: undefined } : old))
  const send = () => {
    const who = name.replace(/\s+/g, ' ').trim()
    const friend = israeliMobile(phone.trim())
    const mail = cleanEmail(email).toLowerCase()
    const bad: Partial<Record<Field, string>> = {}
    if (who.length < 2) bad.name = 'צריך את שם החבר.'
    if (!friend) bad.phone = 'צריך מספר נייד ישראלי, למשל 050-1234567.'
    if (!/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(mail)) bad.email = 'כתובת המייל לא נראית תקינה.'
    setErrors(bad)
    const first = ORDER.find((f) => bad[f])
    if (first) return panel.current?.querySelector<HTMLElement>(`[data-f="friend-${first}"]`)?.focus()
    // first of all, and in the tap itself: WhatsApp, straight to the friend
    window.open(whatsappUrl(inviteText(link, who.split(' ')[0]), friend), '_blank', 'noopener')
    // beside it, never before it: keepalive lets the request finish after the phone left for WhatsApp
    void fetch(`${API}/api/early-signup/invite`, { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, friend_name: who, friend_phone: friend, friend_email: mail }) }).catch(() => null)
    // ready for the next friend
    setName('')
    setPhone('')
    setEmail('')
  }
  const err = (f: Field) =>
    errors[f] && (
      <em id={`if-err-${f}`} className="if-err" role="alert" data-err={`friend-${f}`}>
        {errors[f]}
      </em>
    )
  const aria = (f: Field) => ({ 'aria-invalid': errors[f] ? true : undefined, 'aria-describedby': errors[f] ? `if-err-${f}` : undefined, 'aria-required': true })

  const copy = async () => {
    let ok = false
    try {
      await navigator.clipboard.writeText(link)
      ok = true
    } catch {
      // an old browser, or a page with no permission: the old way
      const t = document.createElement('textarea')
      t.value = link
      t.setAttribute('readonly', '')
      t.style.cssText = 'position:fixed;opacity:0;inset-block-start:0'
      document.body.appendChild(t)
      t.select()
      try {
        ok = document.execCommand('copy')
      } catch {
        ok = false
      }
      t.remove()
    }
    setCopied(ok)
  }

  return (
    <div className="if-back" data-invite-friend onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} className="if" role="dialog" aria-modal="true" aria-labelledby="if-title" tabIndex={-1} dir="rtl">
        <button type="button" className="if-x" onClick={onClose} aria-label="סגירה" data-act="close-invite">
          <X aria-hidden />
        </button>
        <span className="if-gift" aria-hidden>
          <Gift />
        </span>
        <h2 id="if-title">{won ? `הגעת ל-${REFERRAL_GOAL} חברים. ההטבה שלך!` : `מזמינים ${REFERRAL_GOAL} חברים, ונכנסים עם יתרון`}</h2>

        <div className="if-meter" role="progressbar" aria-valuemin={0} aria-valuemax={REFERRAL_GOAL} aria-valuenow={n} aria-valuetext={`${n} מתוך ${REFERRAL_GOAL} חברים הצטרפו דרכך`} data-progress={n}>
          <ol aria-hidden>
            {Array.from({ length: REFERRAL_GOAL }, (_, i) => (
              <li key={i} className={i < n ? 'is-in' : ''}>
                {i < n ? <Check /> : i + 1}
              </li>
            ))}
          </ol>
          <p>
            <b className="num" dir="ltr">
              {n}/{REFERRAL_GOAL}
            </b>{' '}
            חברים הצטרפו דרכך
          </p>
        </div>

        <ul className="if-win" data-benefit>
          <li>
            <Award aria-hidden />
            <span>
              סמל <b>"{REFERRAL_BADGE_LABEL}"</b> בפרופיל שלך
            </span>
          </li>
          <li>
            <TrendingUp aria-hidden />
            <span>
              <b>חודש ראשון של עדיפות חשיפה</b> לנכסים שלך בקהילה, מרגע ההשקה
            </span>
          </li>
        </ul>

        <div className="if-form" data-invite-form>
          <label className="if-field">
            <span>שם החבר</span>
            <input type="text" autoComplete="off" maxLength={80} value={name} onChange={(e) => (setName(e.target.value), touch('name'))} onKeyDown={(e) => e.key === 'Enter' && send()} data-f="friend-name" {...aria('name')} />
            {err('name')}
          </label>
          <label className="if-field">
            <span>טלפון נייד של החבר</span>
            <input type="tel" inputMode="tel" autoComplete="off" dir="ltr" maxLength={20} value={phone} onChange={(e) => (setPhone(e.target.value), touch('phone'))} onKeyDown={(e) => e.key === 'Enter' && send()} data-f="friend-phone" {...aria('phone')} />
            {err('phone')}
          </label>
          <label className="if-field">
            <span>מייל של החבר</span>
            <input type="email" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} dir="ltr" maxLength={160} value={email} onChange={(e) => (setEmail(e.target.value), touch('email'))} onKeyDown={(e) => e.key === 'Enter' && send()} data-f="friend-email" {...aria('email')} />
            {err('email')}
          </label>
        </div>

        <button type="button" className="if-wa" onClick={send} data-act="invite-wa">
          <WhatsAppIcon /> שליחה בוואטסאפ
        </button>
        <button type="button" className={`if-copy${copied ? ' is-done' : ''}`} onClick={copy} data-act="copy-link" data-copied={copied || undefined}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span aria-live="polite">{copied ? 'הועתק!' : 'העתקת הקישור האישי'}</span>
        </button>
        <p className="if-note" data-note>
          <Lock aria-hidden />
          השליחה היא ישירות מהוואטסאפ שלך - שום דבר לא נשלח לבד.
        </p>
      </div>
    </div>
  )
}
