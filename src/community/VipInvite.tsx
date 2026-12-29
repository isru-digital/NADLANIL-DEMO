import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, BadgeCheck, Check, Clock3, Link2Off, LoaderCircle, Lock, Mail, MailCheck, MapPin, Star, TriangleAlert } from 'lucide-react'
import { call, go, sessionActions } from '../auth/session'
import type { MemberInfo, StaffInfo } from '../auth/session'
import { COMMUNITY_NAME } from '../config/community'
import { MAX_BROKER_CITIES } from '../config/brokerCities'
import { REFERRAL_BADGE_LABEL, israeliMobile } from '../config/referral'
import { PRIVACY_PATH, TERMS_PATH } from '../config/terms'
import { VIP_CONTACT_EMAIL } from '../config/vip'
import { BuyerTop } from '../crm/BuyerTop'
import CityCombo from './CityCombo'
import '../styles/public-property.css'
import '../styles/vip.css'

/** what the server hands the page of one invitation, and nothing more */
type Invite = { name: string; first_name: string; phone: string; email: string; cities: string[]; priority: boolean; license_missing: boolean }
type Gone = 'bad' | 'expired' | 'revoked' | 'used' | 'member' | 'rate' | 'down'
type View = { at: 'wait' } | { at: 'form'; invite: Invite } | { at: 'in'; name: string; signed: boolean } | { at: 'pending'; name: string } | { at: 'gone'; why: Gone }
type Field = 'name' | 'phone' | 'cities' | 'work' | 'office_name' | 'license' | 'accept_terms'
const ORDER: Field[] = ['name', 'phone', 'cities', 'work', 'office_name', 'license', 'accept_terms']
const base = import.meta.env.BASE_URL.replace(/\/$/, '')
const pretty = (phone: string) => (/^05\d{8}$/.test(phone) ? `${phone.slice(0, 3)}-${phone.slice(3)}` : phone)

/**
 * The secret of the link. It is read once from the address and taken out of it at the same moment, so it is not in
 * the address bar, not in the history of the browser, and not in what a link from this page tells the next site.
 * From then on it lives only here, in the memory of this page: never in localStorage, never in a cookie.
 */
let held = ''
function takeSecret() {
  try {
    const url = new URL(window.location.href)
    const t = url.searchParams.get('t')
    if (t !== null) {
      held = t
      url.searchParams.delete('t')
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    }
  } catch {
    /* an address that cannot be read: there is no invitation to open */
  }
  return held
}

const GONE: Record<Gone, { title: string; text: string; act: 'mail' | 'login' | 'again' }> = {
  bad: { title: 'הקישור לא תקין', text: 'ייתכן שהקישור לא הועתק במלואו. אפשר לפתוח אותו שוב מהמייל, או לבקש מאיתנו קישור חדש.', act: 'mail' },
  expired: { title: 'הקישור פג תוקף', text: 'קישור ההזמנה תקף ל-14 יום. בקשו מאיתנו קישור חדש, ונשלח לך קישור חדש.', act: 'mail' },
  revoked: { title: 'הקישור הזה הוחלף', text: 'נשלחה אליך הזמנה חדשה יותר. הקישור שעובד נמצא במייל האחרון שקיבלת מאיתנו.', act: 'mail' },
  used: { title: 'הקישור הזה כבר שימש לכניסה', text: 'ההזמנה נוצלה. מכאן נכנסים לקהילה מדף ההתחברות, עם קוד שנשלח למייל.', act: 'login' },
  member: { title: 'כבר יש לך חשבון בקהילה', text: 'אין צורך בהזמנה. נכנסים מדף ההתחברות, עם קוד שנשלח למייל.', act: 'login' },
  rate: { title: 'יותר מדי ניסיונות', text: 'נסו שוב בעוד שעה. הקישור שלך נשאר בתוקף.', act: 'mail' },
  down: { title: 'לא הצלחנו לטעון את ההזמנה', text: 'אין חיבור לשרת כרגע. בדקו את החיבור לאינטרנט ונסו שוב.', act: 'again' },
}

/** a quiet fall of paper, drawn with CSS alone. It is not drawn at all for whoever asked for less motion (vip.css) */
function Confetti() {
  return (
    <div className="vip-confetti" aria-hidden>
      {Array.from({ length: 22 }, (_, i) => (
        <i key={i} style={{ insetInlineStart: `${4 + ((i * 41) % 92)}%`, animationDelay: `${(i % 7) * 0.09}s`, animationDuration: `${2.1 + (i % 5) * 0.28}s` }} data-c={i % 4} />
      ))}
    </div>
  )
}

/** the founding member's card: the name, the cities, and the badge of three friends for whoever earned it */
function MemberCard({ name, cities, priority }: { name: string; cities: string[]; priority: boolean }) {
  return (
    <div className="vip-card" data-vip-card data-priority={priority ? 'yes' : undefined}>
      <span className="vip-card-shine" aria-hidden />
      <p className="vip-card-kind">
        <BadgeCheck aria-hidden /> חברות מייסדים
      </p>
      <p className="vip-card-name" data-card-name>
        {name}
      </p>
      {!!cities.length && (
        <p className="vip-card-city" data-card-city>
          <MapPin aria-hidden /> {cities.join(' · ')}
        </p>
      )}
      <div className="vip-card-foot">
        <span>{COMMUNITY_NAME}</span>
        <span>כניסה ראשונה</span>
      </div>
      {priority && (
        <p className="vip-card-badge" data-card-badge>
          <Star aria-hidden />
          <b>{REFERRAL_BADGE_LABEL}</b>
          <span>עדיפות חשיפה בחודש הראשון</span>
        </p>
      )}
    </div>
  )
}

/**
 * Prompt 110: nadlanup.co.il/kehila/vip, the page a VIP invitation opens. The broker's details are already here; they
 * say where they work, agree to the terms, and are inside the community (/app), signed in, with no code.
 * A broker whose licence number is not found in the registry is kept as a request that waits for staff.
 */
export default function VipInvite() {
  const [secret] = useState(takeSecret)
  const [view, setView] = useState<View>(secret ? { at: 'wait' } : { at: 'gone', why: 'bad' })
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [cities, setCities] = useState<string[]>([])
  const [work, setWork] = useState<'' | 'office' | 'solo'>('')
  const [office, setOffice] = useState('')
  const [license, setLicense] = useState('')
  const [agree, setAgree] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [fail, setFail] = useState('')
  const [sending, setSending] = useState(false)
  const [round, setRound] = useState(0)
  const form = useRef<HTMLFormElement>(null)
  const leave = useRef(0)

  // the page is nobody's to find or to follow: no search engine, and no word of where a visitor came from
  useEffect(() => {
    const prev = document.title
    document.title = `הזמנה אישית | ${COMMUNITY_NAME}`
    const metas = [
      ['robots', 'noindex, nofollow'],
      ['referrer', 'no-referrer'],
    ].map(([n, c]) => {
      const m = document.createElement('meta')
      m.name = n
      m.content = c
      m.dataset.vip = ''
      document.head.appendChild(m)
      return m
    })
    return () => {
      document.title = prev
      metas.forEach((m) => m.remove())
      window.clearTimeout(leave.current)
    }
  }, [])

  useEffect(() => {
    if (!secret) return
    let on = true
    void call<Invite>('/api/vip-invite/lookup', { method: 'POST', body: { token: secret }, token: '' }).then((r) => {
      if (!on) return
      if (!r.ok) {
        const code = r.data.code as Gone | undefined
        return setView({ at: 'gone', why: r.status === 0 ? 'down' : code && code in GONE ? code : r.status === 429 ? 'rate' : r.status >= 500 ? 'down' : 'bad' })
      }
      setName(r.data.name)
      setPhone(pretty(r.data.phone))
      setCities(r.data.cities ?? [])
      setView({ at: 'form', invite: r.data })
    })
    return () => {
      on = false
    }
  }, [secret, round])

  const touch = (f: Field) => {
    setFail('')
    setErrors(({ [f]: _gone, ...rest }) => rest)
  }
  const err = (f: Field) =>
    errors[f] ? (
      <p className="vip-err" id={`vip-err-${f}`} role="alert" data-err={f}>
        {errors[f]}
      </p>
    ) : null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (view.at !== 'form' || sending) return
    const bad: Partial<Record<Field, string>> = {}
    if (name.trim().length < 2) bad.name = 'צריך שם מלא.'
    if (!israeliMobile(phone)) bad.phone = 'צריך מספר נייד ישראלי, למשל 050-1234567.'
    if (!cities.length) bad.cities = 'בוחרים לפחות עיר אחת.'
    if (!work) bad.work = 'בוחרים: במשרד או עצמאי.'
    if (work === 'office' && office.trim().length < 2) bad.office_name = 'מה שם המשרד?'
    if (view.invite.license_missing && !/^\d{4,10}$/.test(license.replace(/[\s-]/g, ''))) bad.license = 'מספר רישיון תיווך הוא ספרות בלבד.'
    if (!agree) bad.accept_terms = 'צריך לאשר את התקנון ואת מדיניות הפרטיות.'
    setErrors(bad)
    const first = ORDER.find((f) => bad[f])
    if (first) return form.current?.querySelector<HTMLElement>(`[data-f="${first}"]`)?.focus()
    setFail('')
    setSending(true)
    const r = await call<{ status: 'approved' | 'pending'; name: string; token: string | null; member: MemberInfo | null; staff: StaffInfo | null }>('/api/vip-invite/accept', {
      method: 'POST',
      token: '',
      body: { token: secret, name: name.trim(), phone: phone.trim(), cities, work, office_name: work === 'office' ? office.trim() : '', ...(view.invite.license_missing ? { license: license.replace(/[\s-]/g, '') } : {}), accept_terms: true },
    })
    setSending(false)
    if (!r.ok) {
      const code = r.data.code as Gone | undefined
      // what was filled in stays as it is: only the field that was refused, or a line that says to try again
      if (r.data.fields) {
        setErrors(r.data.fields as Partial<Record<Field, string>>)
        const at = ORDER.find((f) => (r.data.fields as Record<string, string>)[f])
        window.setTimeout(() => form.current?.querySelector<HTMLElement>(`[data-f="${at}"]`)?.focus(), 0)
        return
      }
      if (code && code !== 'rate' && code !== 'down' && code in GONE) return setView({ at: 'gone', why: code })
      return setFail(r.status === 429 ? (r.data.error ?? 'יותר מדי ניסיונות. נסו שוב בעוד שעה.') : r.status === 0 ? 'אין חיבור לשרת. מה שמילאת נשאר כאן, אפשר לנסות שוב.' : 'משהו השתבש אצלנו. מה שמילאת נשאר כאן, אפשר לנסות שוב בעוד רגע.')
    }
    held = ''
    if (r.data.status === 'pending') return setView({ at: 'pending', name: r.data.name })
    const signed = !!r.data.token && (!!r.data.member || !!r.data.staff)
    // the session is kept exactly as a sign-in keeps it (auth/session.ts), and the community opens by itself
    if (signed) {
      sessionActions.save({ token: r.data.token as string, member: r.data.member, staff: r.data.staff })
      leave.current = window.setTimeout(() => go('/app'), 2600)
    }
    setView({ at: 'in', name: r.data.name, signed })
  }

  const state = view.at === 'gone' ? view.why : view.at
  return (
    <div className="pubp vip" data-page="vip" data-state={state}>
      <BuyerTop />
      <main className="vip-main">
        {view.at === 'wait' && (
          <div className="vip-wait" role="status" aria-label="טוענים את ההזמנה">
            <div className="vip-bone is-card" />
            <div className="vip-bone" />
            <div className="vip-bone" />
          </div>
        )}

        {view.at === 'form' && (
          <>
            <header className="vip-hello">
              <p className="vip-eyebrow">הזמנה אישית</p>
              <h1 data-hello>{view.invite.first_name}, נבחרת לכניסה ראשונה</h1>
              <p className="vip-sub">הפרטים שלך כבר כאן. מאשרים, ונכנסים לקהילה.</p>
            </header>
            <MemberCard name={name.trim() || view.invite.name} cities={cities} priority={view.invite.priority} />
            <form ref={form} className="vip-form" onSubmit={submit} noValidate aria-busy={sending || undefined} data-form>
              <div className="vip-field">
                <label htmlFor="vip-name">שם מלא</label>
                <input id="vip-name" type="text" autoComplete="name" value={name} onChange={(e) => (setName(e.target.value), touch('name'))} maxLength={80} aria-invalid={!!errors.name || undefined} aria-describedby={errors.name ? 'vip-err-name' : undefined} disabled={sending} data-f="name" />
                {err('name')}
              </div>
              <div className="vip-field">
                <label htmlFor="vip-phone">טלפון נייד</label>
                <input id="vip-phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" value={phone} onChange={(e) => (setPhone(e.target.value), touch('phone'))} maxLength={20} aria-invalid={!!errors.phone || undefined} aria-describedby={errors.phone ? 'vip-err-phone' : undefined} disabled={sending} data-f="phone" />
                {err('phone')}
              </div>
              <div className="vip-field">
                <label htmlFor="vip-mail">
                  אימייל <Lock aria-hidden />
                </label>
                <input id="vip-mail" type="email" dir="ltr" value={view.invite.email} readOnly aria-describedby="vip-mail-note" data-f="email" />
                <p className="vip-hint" id="vip-mail-note">
                  האימייל הוא זה של ההרשמה המוקדמת, ואיתו נכנסים לקהילה.
                </p>
              </div>
              <div className="vip-field">
                <label htmlFor="vip-cities">אזורי עבודה</label>
                <CityCombo id="vip-cities" picked={cities} onChange={(c) => (setCities(c), touch('cities'))} invalid={!!errors.cities} describedBy={errors.cities ? 'vip-err-cities' : undefined} max={MAX_BROKER_CITIES} />
                {err('cities')}
              </div>
              <fieldset className="vip-field vip-work" aria-describedby={errors.work ? 'vip-err-work' : undefined}>
                <legend>איפה עובדים?</legend>
                <div className="vip-seg" role="radiogroup" aria-label="במשרד או עצמאי">
                  {(
                    [
                      ['office', 'במשרד'],
                      ['solo', 'עצמאי'],
                    ] as const
                  ).map(([v, label], i) => (
                    <label key={v} data-on={work === v || undefined}>
                      <input type="radio" name="vip-work" value={v} checked={work === v} onChange={() => (setWork(v), touch('work'))} disabled={sending} data-f={i === 0 ? 'work' : undefined} data-work={v} />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                {err('work')}
              </fieldset>
              {work === 'office' && (
                <div className="vip-field">
                  <label htmlFor="vip-office">שם המשרד</label>
                  <input id="vip-office" type="text" autoComplete="organization" value={office} onChange={(e) => (setOffice(e.target.value), touch('office_name'))} maxLength={80} aria-invalid={!!errors.office_name || undefined} aria-describedby={errors.office_name ? 'vip-err-office_name' : undefined} disabled={sending} data-f="office_name" />
                  {err('office_name')}
                </div>
              )}
              {view.invite.license_missing && (
                <div className="vip-field">
                  <label htmlFor="vip-license">מספר רישיון תיווך</label>
                  <input id="vip-license" type="text" inputMode="numeric" dir="ltr" value={license} onChange={(e) => (setLicense(e.target.value), touch('license'))} maxLength={12} aria-invalid={!!errors.license || undefined} aria-describedby={errors.license ? 'vip-err-license' : undefined} disabled={sending} data-f="license" />
                  {err('license')}
                </div>
              )}
              <div className="vip-agree">
                <label>
                  <input type="checkbox" checked={agree} onChange={(e) => (setAgree(e.target.checked), touch('accept_terms'))} aria-invalid={!!errors.accept_terms || undefined} aria-describedby={errors.accept_terms ? 'vip-err-accept_terms' : undefined} disabled={sending} data-f="accept_terms" />
                  <span>
                    קראתי ואני מאשר/ת את{' '}
                    <a href={`${base}${TERMS_PATH}`} target="_blank" rel="noopener noreferrer" data-link="terms">
                      התקנון
                    </a>{' '}
                    ואת{' '}
                    <a href={`${base}${PRIVACY_PATH}`} target="_blank" rel="noopener noreferrer" data-link="privacy">
                      מדיניות הפרטיות
                    </a>
                  </span>
                </label>
                {err('accept_terms')}
              </div>
              {fail && (
                <p className="vip-fail" role="alert" data-fail>
                  <TriangleAlert aria-hidden /> {fail}
                </p>
              )}
              <button type="submit" className="vip-btn is-go" disabled={sending} data-act="vip-enter">
                {sending ? <LoaderCircle className="vip-spin" aria-hidden /> : null}
                <span aria-live="polite">{sending ? 'רגע, מכינים לך את הכניסה...' : 'כניסה לקהילה'}</span>
                {!sending && <ArrowLeft aria-hidden />}
              </button>
            </form>
          </>
        )}

        {view.at === 'in' && (
          <section className="vip-done" data-done="in" aria-live="polite">
            <Confetti />
            <span className="vip-mark is-ok" aria-hidden>
              <Check />
            </span>
            <h1>ברוכים הבאים לקהילה</h1>
            <p className="vip-sub">
              {view.name}, המקום שלך ב{COMMUNITY_NAME} מוכן. {view.signed ? 'עוד רגע נכנסים.' : 'נכנסים מדף ההתחברות, עם קוד שנשלח למייל.'}
            </p>
            {view.signed ? (
              <button type="button" className="vip-btn is-go" onClick={() => go('/app')} data-act="vip-app">
                כניסה לקהילה <ArrowLeft aria-hidden />
              </button>
            ) : (
              <a className="vip-btn is-go" href={`${base}/kehila/login`} data-act="vip-login">
                להתחברות <ArrowLeft aria-hidden />
              </a>
            )}
          </section>
        )}

        {view.at === 'pending' && (
          <section className="vip-done" data-done="pending" aria-live="polite">
            <span className="vip-mark is-wait" aria-hidden>
              <MailCheck />
            </span>
            <h1>קיבלנו!</h1>
            <p className="vip-sub">{view.name}, נבדוק את הרישיון ונעדכן במייל. אין צורך לעשות שום דבר נוסף.</p>
            <a className="vip-home" href={`${base}/kehila/`} data-act="vip-home">
              לדף הבית של הקהילה
            </a>
          </section>
        )}

        {view.at === 'gone' && (
          <section className="vip-done" data-done="gone" data-gone={view.why} role="alert">
            <span className={`vip-mark ${view.why === 'used' || view.why === 'member' ? 'is-ok' : 'is-off'}`} aria-hidden>
              {view.why === 'expired' ? <Clock3 /> : view.why === 'used' || view.why === 'member' ? <Check /> : view.why === 'down' || view.why === 'rate' ? <TriangleAlert /> : <Link2Off />}
            </span>
            <h1>{GONE[view.why].title}</h1>
            <p className="vip-sub">{GONE[view.why].text}</p>
            {GONE[view.why].act === 'login' && (
              <a className="vip-btn is-go" href={`${base}/kehila/login`} data-act="vip-login">
                להתחברות <ArrowLeft aria-hidden />
              </a>
            )}
            {GONE[view.why].act === 'mail' && (
              <a className="vip-btn is-go is-mail" href={`mailto:${VIP_CONTACT_EMAIL}?subject=${encodeURIComponent('בקשה לקישור הזמנה חדש')}`} aria-label={`שליחת מייל אל ${VIP_CONTACT_EMAIL}`} data-act="vip-mail">
                <Mail aria-hidden />
                <bdi dir="ltr">{VIP_CONTACT_EMAIL}</bdi>
              </a>
            )}
            {GONE[view.why].act === 'again' && (
              <button type="button" className="vip-btn is-quiet" onClick={() => (setView({ at: 'wait' }), setRound((n) => n + 1))} data-act="vip-again">
                לנסות שוב
              </button>
            )}
          </section>
        )}
      </main>
    </div>
  )
}
