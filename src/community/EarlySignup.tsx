import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, BadgeCheck, Gift, Handshake, LoaderCircle, PartyPopper, X } from 'lucide-react'
import { PLATFORM_NAME } from '../config'
import { COMMUNITY_NAME } from '../config/community'
import { call } from '../auth/session'
import { cleanEmail } from '../auth/cleanEmail'
import { WhatsAppIcon } from '../templates/LandingTemplate'
import CommunityBrand from './CommunityBrand'
import CityCombo from './CityCombo'
import { CityCount, CityLimitNote, useCityNudge } from '../components/CityLimit'
import { MAX_BROKER_CITIES } from '../config/brokerCities'
import InviteFriend from './InviteFriend'
import { REFERRAL_BADGE_LABEL, REFERRAL_GOAL } from '../config/referral'
import type { Referral } from '../config/referral'
import '../styles/early.css'

/**
 * Prompt 78: /kehila/early, the landing page of the early sign-up, built for a Facebook campaign. A broker leaves a
 * name, a licence number, a mobile phone, an address and the cities they work in; it goes to POST /api/early-signup
 * with the campaign's marks of the address (utm_*, fbclid). It is kept apart from the office's leads and is not a
 * request to join. The page is deep green on every device, whatever the hour.
 */
export const EARLY_PATH = '/kehila/early'
export const EARLY_LINK = 'https://nadlanup.co.il/kehila/early'
const SHARE_TEXT = `קהילת שיתופי הפעולה של מתווכי ישראל נפתחת בקרוב. נרשמים מראש ונכנסים ביום הפתיחה:\n${EARLY_LINK}`
const MARKS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'fbclid'] as const

type Field = 'full_name' | 'license_no' | 'phone' | 'email' | 'cities' | 'consent_privacy'
const ORDER: Field[] = ['full_name', 'license_no', 'phone', 'email', 'cities', 'consent_privacy']

const mobile = (v: string) => {
  let d = v.replace(/[\s\-().]/g, '')
  if (d.startsWith('+972')) d = '0' + d.slice(4)
  else if (d.startsWith('972')) d = '0' + d.slice(3)
  return /^05\d{8}$/.test(d)
}

/** the campaign's marks of the address the visitor came with */
function campaign() {
  const q = new URLSearchParams(window.location.search)
  return Object.fromEntries(MARKS.map((k) => [k, (q.get(k) ?? '').slice(0, k === 'fbclid' ? 500 : 200)]).filter(([, v]) => v)) as Partial<Record<(typeof MARKS)[number], string>>
}

/** prompt 104: the code of whoever sent this visitor (?ref=), and the code of a broker who came to invite (?invite=) */
const codeIn = (key: 'ref' | 'invite') => {
  const v = (new URLSearchParams(window.location.search).get(key) ?? '').toLowerCase()
  return /^[a-f0-9]{10}$/.test(v) ? v : ''
}

export default function EarlySignup() {
  const [marks] = useState(campaign)
  const [ref] = useState(() => codeIn('ref'))
  // prompt 104: this broker's own invitations (after a sign-up, or from the button of the welcome e-mail)
  const [mine, setMine] = useState<Referral | null>(null)
  const [inviting, setInviting] = useState(false)
  const closeInvite = useCallback(() => setInviting(false), [])
  const inviteBtn = useRef<HTMLButtonElement>(null)
  const [name, setName] = useState('')
  const [license, setLicense] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [cities, setCities] = useState<string[]>([])
  // prompt 88: up to three cities of work
  const [nudge, blocked] = useCityNudge()
  const [consent, setConsent] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [done, setDone] = useState<null | 'new' | 'already' | 'invite'>(null)
  const form = useRef<HTMLFormElement>(null)
  const after = useRef<HTMLElement>(null)

  useEffect(() => {
    const prev = document.title
    document.title = `הרשמה מוקדמת | ${COMMUNITY_NAME}`
    return () => {
      document.title = prev
    }
  }, [])
  useEffect(() => {
    if (done) after.current?.focus()
  }, [done])
  // the button of the welcome e-mail: /kehila/early?invite=<code> opens "הזמנת חבר" at once
  useEffect(() => {
    const code = codeIn('invite')
    if (!code) return
    let on = true
    void call<Referral>(`/api/early-signup/referral/${code}`, { token: '' }).then((r) => {
      if (!on || !r.ok || !r.data.link) return
      setMine(r.data)
      setDone('invite')
      setInviting(true)
    })
    return () => {
      on = false
    }
  }, [])

  // prompt 96: a field that is being changed loses its own red line at once (the others keep theirs), and so does the line over the button
  const touch = (f: Field) => {
    setErrors((old) => {
      if (!old[f]) return old
      const left = { ...old }
      delete left[f]
      return left
    })
    setFailure('')
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const mail = cleanEmail(email)
    const bad: Partial<Record<Field, string>> = {}
    if (name.trim().length < 2) bad.full_name = 'צריך שם מלא.'
    if (!/^\d{4,10}$/.test(license.replace(/[\s-]/g, ''))) bad.license_no = 'מספר רישיון תיווך הוא ספרות בלבד.'
    if (!mobile(phone)) bad.phone = 'צריך מספר נייד ישראלי, למשל 050-1234567.'
    if (!/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(mail)) bad.email = 'כתובת המייל לא נראית תקינה.'
    if (!cities.length) bad.cities = 'בוחרים לפחות עיר אחת.'
    if (!consent) bad.consent_privacy = 'צריך לאשר כדי להירשם.'
    setErrors(bad)
    setFailure('')
    const first = ORDER.find((f) => bad[f])
    if (first) return form.current?.querySelector<HTMLElement>(`[data-f="${first === 'consent_privacy' ? 'consent' : first === 'cities' ? 'cities' : first}"]`)?.focus()

    setBusy(true)
    const r = await call<{ name?: string; referral?: Referral }>('/api/early-signup', {
      method: 'POST',
      token: '',
      body: { full_name: name.trim(), license_no: license.replace(/[\s-]/g, ''), phone: phone.trim(), email: mail, cities, consent_privacy: true, ...marks, ...(ref ? { ref } : {}) },
    })
    setBusy(false)
    if (r.data.referral?.link) setMine(r.data.referral)
    if (r.ok) {
      // the campaign's own pixel, only when the page carries one
      const fbq = (window as unknown as { fbq?: (...a: unknown[]) => void }).fbq
      if (typeof fbq === 'function') fbq('track', 'Lead')
      return setDone('new')
    }
    if (r.status === 409 || r.data.code === 'already') return setDone('already')
    if (r.data.fields) setErrors(r.data.fields as Partial<Record<Field, string>>)
    setFailure(r.data.fields ? 'כמה פרטים צריכים תיקון.' : (r.data.error ?? 'משהו השתבש. נסו שוב בעוד רגע.'))
  }

  const err = (f: Field) =>
    errors[f] && (
      <em id={`ke-err-${f}`} className="ke-err" role="alert" data-err={f}>
        {errors[f]}
      </em>
    )
  const aria = (f: Field) => ({ 'aria-invalid': errors[f] ? true : undefined, 'aria-describedby': errors[f] ? `ke-err-${f}` : undefined })

  return (
    <div className="ke" dir="rtl" data-early>
      <a className="sr-only" href="#ke-form">
        דילוג לטופס
      </a>
      <main className="ke-main">
        <section className="ke-pitch" aria-labelledby="ke-title">
          <CommunityBrand size="lg" tone="white" />
          <p className="ke-pill" data-pill>
            <i aria-hidden />
            הרשמה מוקדמת פתוחה
          </p>
          <h1 id="ke-title" data-title>
            הקהילה נפתחת <mark>בקרוב.</mark> תהיו בפנים מהיום הראשון.
          </h1>
          <p className="ke-sub" data-sub>
            קהילת שיתופי הפעולה של מתווכי ישראל. השאירו פרטים עכשיו, ונכניס את כל הנרשמים המאומתים ביחד, ביום הפתיחה.
          </p>
        </section>

        <div className="ke-side" id="ke-form">
          {done ? (
            <section ref={after} tabIndex={-1} className="ke-card ke-done" data-state={done} aria-live="polite">
              <span className="ke-mark" aria-hidden>
                {done === 'new' ? <PartyPopper /> : done === 'invite' ? <Gift /> : <BadgeCheck />}
              </span>
              <h2>{done === 'new' ? 'נרשמתם. נתראה ביום הפתיחה.' : done === 'invite' ? `היי ${mine?.first_name ?? ''}, מזמינים חברים?` : 'כבר נרשמתם להרשמה המוקדמת.'}</h2>
              <p>
                {done === 'new'
                  ? 'נאמת את הרישיון, ונעדכן אתכם במייל ובטלפון ברגע שהקהילה נפתחת.'
                  : done === 'invite'
                    ? 'ההרשמה המוקדמת שלך אצלנו. מכאן מזמינים חברים, והם נרשמים דרך הקישור האישי שלך.'
                    : 'הפרטים שלכם כבר אצלנו, ואין צורך להירשם שוב. נעדכן אתכם ברגע שהקהילה נפתחת.'}
              </p>
              {mine ? (
                <>
                  <div className="ke-invite" data-invite-block>
                    <p>
                      מזמינים {REFERRAL_GOAL} חברים ומקבלים סמל <b>"{REFERRAL_BADGE_LABEL}"</b> וחודש ראשון של <b>עדיפות חשיפה</b> לנכסים שלך בקהילה.
                    </p>
                    <button ref={inviteBtn} type="button" className="ke-btn ke-gold" onClick={() => setInviting(true)} data-act="invite-friend">
                      <Gift aria-hidden /> הזמנת חבר
                    </button>
                    <p className="ke-count" data-count={Math.min(REFERRAL_GOAL, mine.referral_count)}>
                      <b className="num" dir="ltr">
                        {Math.min(REFERRAL_GOAL, mine.referral_count)}/{REFERRAL_GOAL}
                      </b>{' '}
                      חברים הצטרפו דרכך
                    </p>
                  </div>
                  <InviteFriend mine={mine} open={inviting} onClose={closeInvite} opener={inviteBtn} />
                </>
              ) : (
                <>
                  <a className="ke-btn ke-wa" href={`https://api.whatsapp.com/send?text=${encodeURIComponent(SHARE_TEXT)}`} target="_blank" rel="noopener noreferrer" data-act="share-wa">
                    <WhatsAppIcon /> לשתף עם עוד מתווכים בוואטסאפ
                  </a>
                  <p className="ke-small">ככל שיותר מתווכים בפנים, יש יותר שיתופי פעולה לכולם.</p>
                </>
              )}
            </section>
          ) : (
            <form ref={form} className="ke-card" onSubmit={submit} noValidate data-form="early">
              <h2>הרשמה מוקדמת</h2>
              <p className="ke-lead">לוקח 20 שניות. נאמת את הרישיון ונעדכן אתכם.</p>

              <label className="ke-field">
                <span>שם מלא</span>
                <input className="ke-input" value={name} onChange={(e) => (setName(e.target.value), touch('full_name'))} autoComplete="name" maxLength={80} data-f="full_name" {...aria('full_name')} />
                {err('full_name')}
              </label>
              <label className="ke-field">
                <span>מספר רישיון תיווך</span>
                <input className="ke-input" value={license} onChange={(e) => (setLicense(e.target.value), touch('license_no'))} inputMode="numeric" autoComplete="off" maxLength={12} dir="ltr" data-f="license_no" {...aria('license_no')} />
                {err('license_no')}
              </label>
              <div className="ke-two">
                <label className="ke-field">
                  <span>טלפון נייד</span>
                  <input className="ke-input" type="tel" value={phone} onChange={(e) => (setPhone(e.target.value), touch('phone'))} inputMode="tel" autoComplete="tel" maxLength={20} dir="ltr" data-f="phone" {...aria('phone')} />
                  {err('phone')}
                </label>
                <label className="ke-field">
                  <span>אימייל</span>
                  <input className="ke-input" type="email" value={email} onChange={(e) => (setEmail(e.target.value), touch('email'))} inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={160} dir="ltr" data-f="email" {...aria('email')} />
                  {err('email')}
                </label>
              </div>
              <div className="ke-field">
                <label htmlFor="ke-cities">
                  אזורי עבודה <CityCount n={cities.length} />
                </label>
                <CityCombo id="ke-cities" picked={cities} onChange={(c) => (setCities(c), touch('cities'))} invalid={!!errors.cities} describedBy={errors.cities ? 'ke-err-cities' : undefined} max={MAX_BROKER_CITIES} onBlocked={blocked} />
                <CityLimitNote n={cities.length} nudge={nudge} />
                {err('cities')}
              </div>

              <label className="ke-check">
                <input type="checkbox" checked={consent} onChange={(e) => (setConsent(e.target.checked), touch('consent_privacy'))} data-f="consent" {...aria('consent_privacy')} />
                <span>
                  מאשרים לקבל עדכון על פתיחת הקהילה במייל, בטלפון או בוואטסאפ, לפי{' '}
                  <Link to="/privacy" target="_blank" rel="noopener" data-link="privacy">
                    מדיניות הפרטיות
                  </Link>
                  .
                </span>
              </label>
              {err('consent_privacy')}

              {failure && (
                <p className="ke-fail" role="alert" data-fail>
                  <X aria-hidden /> {failure}
                </p>
              )}
              <button type="submit" className="ke-btn" disabled={busy} data-act="send">
                {busy ? (
                  <>
                    <LoaderCircle className="ke-spin" aria-hidden /> שולחים...
                  </>
                ) : (
                  <>
                    להרשמה מוקדמת <ArrowLeft aria-hidden />
                  </>
                )}
              </button>
              <p className="ke-small">בלי תשלום ובלי התחייבות. הפרטים נשמרים אצלנו ולא מוצגים לאף אחד.</p>
            </form>
          )}
        </div>
        {/* on a computer it closes the column of the words; on a phone it comes under the card, so the form is right after the headings */}
        <p className="ke-value" data-value>
          <Handshake aria-hidden />
          שיתופי פעולה מסודרים בין מתווכים, עם עמלה מוגדרת מראש
        </p>
      </main>
      <footer className="ke-foot">
        <span>
          {COMMUNITY_NAME} מבית {PLATFORM_NAME}
        </span>
        <Link to="/privacy">מדיניות הפרטיות</Link>
      </footer>
    </div>
  )
}
