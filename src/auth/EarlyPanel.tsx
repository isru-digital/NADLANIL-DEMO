import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BadgeCheck, Check, CircleHelp, Clock3, Copy, Crown, Download, LoaderCircle, MailX, MapPin, Megaphone, Phone, RotateCw, Search, Send, Star, Trash2, TriangleAlert, Users, X } from 'lucide-react'
import { call } from './session'
import { ago } from './LeadsPanel'
import '../styles/early-admin.css'
import '../styles/city-find.css'

/**
 * "הרשמה מוקדמת" in the admin (prompt 78): the brokers who left their details on /kehila/early before the community
 * opens. It reads GET /api/admin/early-signups and writes POST /api/admin/early-signups/:id/status, staff only.
 * Prompt 105: DELETE /api/admin/early-signups/:id removes a sign-up for good, after a window that asks first.
 * Prompt 110: "הזמנת VIP ל-MVP" on each card: POST /api/admin/early-signups/:id/vip-invite, after a window that shows
 * who gets it and what the e-mail says. The link comes back once, to copy and pass on by hand.
 * This is the COMMUNITY's list. It has nothing to do with "לידים למשרד" (the office's leads), which is another tab,
 * another table and another address of the server.
 */
type Status = 'new' | 'verified' | 'contacted' | 'invited'
type License = 'verified' | 'not_found' | 'pending_check'
export type Signup = {
  id: string
  full_name: string
  license_no: string
  license_status: License
  phone: string
  email: string
  cities: string[]
  /** prompt 118a: the places written by hand, not on the list of places */
  cities_unlisted?: string[]
  utm_source: string
  utm_medium: string
  utm_campaign: string
  utm_content: string
  fbclid: string
  status: Status
  notes: string
  updated_by: string | null
  /** prompt 104: how many colleagues signed up through this broker, and whether three were reached */
  referral_count?: number
  priority_launch_month?: boolean
  /** the friends this broker invited: 'joined' signed up through them, 'invited' was written down and has not yet */
  friends?: { name: string; phone: string; email: string; status: 'joined' | 'invited' }[]
  /** prompt 110: asked for no more e-mails, so a VIP invitation is a link to copy and no e-mail */
  marketing_opt_out?: boolean
  /** the last VIP invitation: when, by whom, and where it stands */
  vip?: { invited_at: number; sent_by: string; expires_at: number; state: 'open' | 'used' | 'revoked' | 'expired'; send_count: number; sends_today: number } | null
  /** the broker this sign-up became: through the invitation ('vip'), or one who was in the community already ('other') */
  member?: { status: 'approved' | 'pending' | 'rejected'; joined_at: number | null; via: 'vip' | 'other' } | null
  created_at: number
  updated_at: number | null
}
/** what the server answers to an invitation: the link is here once, and kept nowhere but in this screen's memory */
type VipSent = { link: string; mailed: boolean; mail: string; signup: Signup }
const STATUS: { id: Status; label: string }[] = [
  { id: 'new', label: 'חדש' },
  { id: 'verified', label: 'אומת' },
  { id: 'contacted', label: 'בטיפול' },
  { id: 'invited', label: 'הוזמן' },
]
const LICENSE: Record<License, { label: string; icon: typeof BadgeCheck }> = {
  verified: { label: 'רישיון נמצא ברשם המתווכים', icon: BadgeCheck },
  not_found: { label: 'רישיון לא נמצא ברשם', icon: CircleHelp },
  pending_check: { label: 'רישיון ממתין לבדיקה', icon: Clock3 },
}
const TZ = 'Asia/Jerusalem'
const when = (ms: number) => new Date(ms).toLocaleString('he-IL', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
/** prompt 110, round 2: a date and an hour inside a Hebrew line, each kept left to right so neither jumps to the other end */
const stamp = (ms: number) => (
  <>
    <bdi dir="ltr">{new Date(ms).toLocaleDateString('he-IL', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' })}</bdi> בשעה <bdi dir="ltr">{new Date(ms).toLocaleTimeString('he-IL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })}</bdi>
  </>
)
const pretty = (phone: string) => (/^05\d{8}$/.test(phone) ? `${phone.slice(0, 3)}-${phone.slice(3)}` : phone)
const squash = (v: string) => v.replace(/\s+/g, ' ').trim().toLowerCase()

/** where the sign-up came from, in words: "פייסבוק · paid_social · early-dec", or '' when it came with no campaign */
export function sourceOf(s: Pick<Signup, 'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_content' | 'fbclid'>) {
  const from = /^(facebook|fb|meta|ig|instagram)$/i.test(s.utm_source) ? (/^(ig|instagram)$/i.test(s.utm_source) ? 'אינסטגרם' : 'פייסבוק') : s.utm_source || (s.fbclid ? 'פייסבוק' : '')
  return [from, s.utm_medium, s.utm_campaign, s.utm_content].filter(Boolean).join(' · ')
}

/** a sign-up answers a search by name, phone, address, licence number or city */
function matches(s: Signup, q: string) {
  const t = squash(q)
  if (!t) return true
  if ([s.full_name, s.email, ...s.cities].some((v) => squash(v).includes(t))) return true
  const digits = t.replace(/\D/g, '')
  return digits.length >= 2 && !/[^\d\s+()-]/.test(t) && (s.phone.includes(digits.replace(/^972/, '0')) || s.license_no.includes(digits))
}

const cell = (v: string) => {
  // a cell that starts with = + - @ would run as a formula in a spreadsheet: it gets a ' in front
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}
/** the list as a CSV file that Excel opens in Hebrew (UTF-8 with a mark at its start) */
export function toCsv(list: Signup[]) {
  const head = ['תאריך הרשמה', 'שם מלא', 'מספר רישיון', 'סטטוס רישיון', 'טלפון', 'אימייל', 'ערים', 'סטטוס', 'הערה', 'מקור', 'קמפיין', 'מודעה', 'עודכן על ידי']
  const rows = list.map((s) =>
    [when(s.created_at), s.full_name, s.license_no, LICENSE[s.license_status]?.label ?? s.license_status, pretty(s.phone), s.email, s.cities.join(' | '), STATUS.find((x) => x.id === s.status)?.label ?? s.status, s.notes, sourceOf({ ...s, utm_campaign: '', utm_content: '' }), s.utm_campaign, s.utm_content, s.updated_by ?? ''].map((v) => cell(String(v))).join(','),
  )
  return '\uFEFF' + [head.join(','), ...rows].join('\r\n')
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const box = document.createElement('textarea')
    box.value = text
    box.setAttribute('readonly', '')
    box.style.cssText = 'position:fixed;opacity:0;inset:0 auto auto 0'
    document.body.appendChild(box)
    box.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    box.remove()
    return ok
  }
}

/**
 * "מחיקת נרשם לצמיתות": nothing is deleted before this window is answered. "ביטול" is where the focus starts, so
 * Enter by habit cancels. While the request is on its way the window cannot be closed and neither button works.
 */
function DeleteSignup({ who, busy, error, opener, onCancel, onConfirm }: { who: Signup; busy: boolean; error: string; opener: HTMLElement | null; onCancel: () => void; onConfirm: () => void }) {
  const panel = useRef<HTMLDivElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const live = useRef({ busy, onCancel })
  live.current = { busy, onCancel }
  useEffect(() => {
    // a button that was touched is not always the focused one: the button that opened the window is named
    const back = opener ?? (document.activeElement as HTMLElement | null)
    const scroll = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    cancel.current?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (!live.current.busy) live.current.onCancel()
      }
      if (e.key !== 'Tab') return
      const stops = [...(panel.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])]
      if (!stops.length) return e.preventDefault()
      const first = stops[0]
      const last = stops[stops.length - 1]
      if (e.shiftKey && (document.activeElement === first || !panel.current?.contains(document.activeElement))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (document.activeElement === last || !panel.current?.contains(document.activeElement))) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      document.body.style.overflow = scroll
      // after this key press is over: an Enter that closed the window must not press the button under it again
      window.setTimeout(() => back?.isConnected && !document.querySelector('[data-delete-signup]') && back.focus(), 0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // a phone first, an address when there is no phone, and no empty brackets when there is neither
  const contact = who.phone ? pretty(who.phone) : who.email
  return createPortal(
    <div className="es-del-back" data-delete-signup={who.id} data-busy={busy ? 'yes' : undefined} onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div ref={panel} className="es-del" role="alertdialog" aria-modal="true" aria-labelledby="es-del-title" aria-describedby="es-del-text es-del-warn" aria-busy={busy || undefined}>
        <span className="es-del-mark" aria-hidden>
          <Trash2 />
        </span>
        <h3 id="es-del-title">מחיקת נרשם לצמיתות</h3>
        <p id="es-del-text" className="es-del-text" data-text>
          למחוק את <b>{who.full_name}</b>
          {contact && (
            <>
              {' '}
              (
              <bdi dir="ltr" className="num">
                {contact}
              </bdi>
              )
            </>
          )}{' '}
          מרשימת ההמתנה?
        </p>
        <p id="es-del-warn" className="es-del-warn" data-warn>
          <TriangleAlert aria-hidden /> הפעולה מוחקת את הנרשם לצמיתות ואי אפשר לשחזר.
        </p>
        {error && (
          <p className="es-del-fail" role="alert" data-fail>
            <X aria-hidden /> {error}
          </p>
        )}
        <div className="es-del-acts">
          <button ref={cancel} type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy} data-act="cancel-delete">
            ביטול
          </button>
          <button type="button" className="es-del-yes" onClick={onConfirm} disabled={busy} data-act="confirm-delete">
            {busy ? <LoaderCircle className="au-spin" aria-hidden /> : <Trash2 aria-hidden />}
            {busy ? 'מוחק...' : 'כן, למחוק לצמיתות'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** the window's own trap of the keyboard: Escape cancels (never while a request is on its way), Tab stays inside */
function useModal(panel: React.RefObject<HTMLDivElement | null>, first: React.RefObject<HTMLButtonElement | null>, opener: HTMLElement | null, busy: boolean, onCancel: () => void, mark: string) {
  const live = useRef({ busy, onCancel })
  live.current = { busy, onCancel }
  useEffect(() => {
    const back = opener ?? (document.activeElement as HTMLElement | null)
    const scroll = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    first.current?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (!live.current.busy) live.current.onCancel()
      }
      if (e.key !== 'Tab') return
      const stops = [...(panel.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])]
      if (!stops.length) return e.preventDefault()
      const a = stops[0]
      const z = stops[stops.length - 1]
      if (e.shiftKey && (document.activeElement === a || !panel.current?.contains(document.activeElement))) {
        e.preventDefault()
        z.focus()
      } else if (!e.shiftKey && (document.activeElement === z || !panel.current?.contains(document.activeElement))) {
        e.preventDefault()
        a.focus()
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      document.body.style.overflow = scroll
      window.setTimeout(() => back?.isConnected && !document.querySelector(mark) && back.focus(), 0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

/**
 * Prompt 110: "הזמנת VIP ל-MVP". Nothing is sent before this window is answered: who gets it, whether the benefit of
 * three friends goes along, and what the e-mail says. For a broker who asked for no more e-mails it says so, and the
 * button only makes a link to copy.
 */
function VipConfirm({ who, busy, error, opener, onCancel, onConfirm }: { who: Signup; busy: boolean; error: string; opener: HTMLElement | null; onCancel: () => void; onConfirm: () => void }) {
  const panel = useRef<HTMLDivElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  useModal(panel, cancel, opener, busy, onCancel, '[data-vip-confirm]')
  const first = who.full_name.trim().split(/\s+/)[0]
  const again = !!who.vip
  const quiet = !!who.marketing_opt_out
  return createPortal(
    <div className="es-del-back" data-vip-confirm={who.id} data-busy={busy ? 'yes' : undefined} onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div ref={panel} className="es-del es-vipw" role="dialog" aria-modal="true" aria-labelledby="es-vip-title" aria-busy={busy || undefined}>
        <span className="es-vip-mark" aria-hidden>
          <Crown />
        </span>
        <h3 id="es-vip-title">{again ? 'שליחה חוזרת של הזמנת VIP' : 'הזמנת VIP ל-MVP'}</h3>
        <dl className="es-vip-who" data-who>
          <div>
            <dt>שם</dt>
            <dd data-vip-name>{who.full_name}</dd>
          </div>
          <div>
            <dt>מייל</dt>
            <dd dir="ltr" data-vip-email>
              {who.email}
            </dd>
          </div>
          <div>
            <dt>הטבת 3 חברים</dt>
            <dd data-vip-benefit={who.priority_launch_month ? 'yes' : 'no'}>{who.priority_launch_month ? 'זכאי: עדיפות חודש 1' : 'לא זכאי'}</dd>
          </div>
        </dl>
        {quiet ? (
          <p className="es-vip-quiet" data-vip-optout>
            <MailX aria-hidden /> הנרשם ביקש לא לקבל מיילים, ולכן לא יישלח מייל. ייווצר קישור אישי להעתקה, לשליחה ידנית.
          </p>
        ) : (
          <div className="es-vip-mail" data-mail-preview>
            <p className="es-vip-cap">המייל שיישלח</p>
            <p className="es-vip-subject">{first}, נבחרת לכניסה ראשונה לקהילה 🎉</p>
            <ul>
              <li>שיתוף נכסים בין מתווכים</li>
              <li>התאמת נכסים לקונים</li>
              <li>CRM אישי לנכסים וללקוחות שלך</li>
            </ul>
            {who.priority_launch_month && <p className="es-vip-plus">ושורת ההטבה: סמל "מתווך מוביל" ועדיפות חשיפה בחודש הראשון.</p>}
            <span className="es-vip-cta">לכניסה האישית שלי</span>
            <p className="es-vip-small">הקישור אישי ותקף ל-14 יום.</p>
          </div>
        )}
        {again && <p className="es-vip-note">הזמנה חדשה מבטלת את הקישור הקודם.</p>}
        {error && (
          <p className="es-del-fail" role="alert" data-fail>
            <X aria-hidden /> {error}
          </p>
        )}
        <div className="es-del-acts">
          <button ref={cancel} type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy} data-act="cancel-vip">
            ביטול
          </button>
          <button type="button" className="es-vip-yes" onClick={onConfirm} disabled={busy} data-act="confirm-vip">
            {busy ? <LoaderCircle className="au-spin" aria-hidden /> : <Send aria-hidden />}
            {busy ? 'שולח...' : quiet ? 'יצירת קישור' : 'שליחת ההזמנה'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export default function EarlyPanel({ onCount }: { onCount?: (fresh: number) => void }) {
  const [list, setList] = useState<Signup[] | null>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<'all' | Status>('all')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState('')
  const [copied, setCopied] = useState('')
  // the notes being written, by sign-up, and the one that was just saved
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState('')
  const timer = useRef(0)
  const searchBox = useRef<HTMLInputElement>(null)
  // prompt 105: the sign-up that is being asked about, the request on its way, and what went wrong with it
  const [doomed, setDoomed] = useState<Signup | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [delError, setDelError] = useState('')
  const [flash, setFlash] = useState('')
  const [flashKind, setFlashKind] = useState<'deleted' | 'vip'>('deleted')
  // prompt 110: the sign-up being invited, the request on its way, what went wrong, and the links made in this visit
  const [guest, setGuest] = useState<Signup | null>(null)
  const [inviting, setInviting] = useState(false)
  const [vipError, setVipError] = useState('')
  const [links, setLinks] = useState<Record<string, string>>({})
  const flashTimer = useRef(0)
  const opener = useRef<HTMLElement | null>(null)

  const load = useCallback(async () => {
    const r = await call<{ signups: Signup[] }>('/api/admin/early-signups')
    if (!r.ok) return setError(r.data.error ?? 'לא הצלחנו לטעון את הנרשמים.')
    setError('')
    setList(r.data.signups)
  }, [])
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    if (list) onCount?.(list.filter((s) => s.status === 'new').length)
  }, [list, onCount])
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      window.clearTimeout(flashTimer.current)
    },
    [],
  )
  const askDelete = (s: Signup, from: HTMLElement) => {
    opener.current = from
    setDelError('')
    setDoomed(s)
  }
  /** the server deletes, and the whole list is read again: the numbers, the chips and the card of whoever brought them */
  const remove = async () => {
    if (!doomed || deleting) return
    setDeleting(true)
    setDelError('')
    const r = await call<{ deletedId: string }>(`/api/admin/early-signups/${doomed.id}`, { method: 'DELETE' })
    if (!r.ok) {
      setDeleting(false)
      return setDelError(r.data.error ?? 'לא הצלחנו למחוק. הנרשם לא נמחק, אפשר לנסות שוב.')
    }
    await load()
    setDeleting(false)
    setDoomed(null)
    setDrafts(({ [doomed.id]: _gone, ...rest }) => rest)
    setFlashKind('deleted')
    setFlash('הנרשם נמחק')
    window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setFlash(''), 4000)
  }

  const askVip = (s: Signup, from: HTMLElement) => {
    opener.current = from
    setVipError('')
    setGuest(s)
  }
  /** the server makes the invitation and sends it; then the whole list is read again, numbers and chips with it */
  const invite = async () => {
    if (!guest || inviting) return
    setInviting(true)
    setVipError('')
    const r = await call<VipSent>(`/api/admin/early-signups/${guest.id}/vip-invite`, { method: 'POST', body: {} })
    if (!r.ok) {
      setInviting(false)
      // already a member: the card itself says so once the list is read again
      if (r.data.code === 'member') await load()
      return setVipError(r.data.error ?? 'לא הצלחנו לשלוח. ההזמנה לא נשלחה, אפשר לנסות שוב.')
    }
    setLinks((all) => ({ ...all, [guest.id]: r.data.link }))
    await load()
    setInviting(false)
    setGuest(null)
    setFlashKind('vip')
    setFlash(r.data.mailed ? 'ההזמנה נשלחה' : r.data.mail === 'opt_out' ? 'הקישור מוכן להעתקה' : 'ההזמנה נוצרה, אבל המייל לא נשלח. אפשר להעתיק את הקישור.')
    window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setFlash(''), 4500)
  }
  const copyLink = async (s: Signup) => {
    const ok = await copyText(links[s.id] ?? '')
    window.clearTimeout(timer.current)
    setCopied(ok ? `link-${s.id}` : `nolink-${s.id}`)
    timer.current = window.setTimeout(() => setCopied(''), 2200)
  }

  /** one address for both: a new status, and a note (the server keeps the note when none is sent) */
  const save = async (s: Signup, status: Status, notes?: string) => {
    setBusy(s.id)
    const r = await call<{ signup: Signup }>(`/api/admin/early-signups/${s.id}/status`, { method: 'POST', body: { status, ...(notes === undefined ? {} : { notes }) } })
    setBusy('')
    if (!r.ok) return setError(r.data.error ?? 'לא הצלחנו לשמור. נסו שוב.')
    setError('')
    setList((all) => all?.map((x) => (x.id === s.id ? r.data.signup : x)) ?? null)
    if (notes !== undefined) {
      setDrafts(({ [s.id]: _gone, ...rest }) => rest)
      setSaved(s.id)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setSaved(''), 2200)
    }
  }
  const copyPhone = async (s: Signup) => {
    const ok = await copyText(pretty(s.phone))
    window.clearTimeout(timer.current)
    setCopied(ok ? s.id : `no-${s.id}`)
    timer.current = window.setTimeout(() => setCopied(''), 2200)
  }
  const clearSearch = () => {
    setQ('')
    searchBox.current?.focus()
  }

  const count = useMemo(() => {
    const c = { all: list?.length ?? 0, new: 0, verified: 0, contacted: 0, invited: 0 }
    for (const s of list ?? []) c[s.status]++
    return c
  }, [list])
  const shown = useMemo(() => (list ?? []).filter((s) => (filter === 'all' || s.status === filter) && matches(s, q)).sort((a, b) => b.created_at - a.created_at), [list, filter, q])
  const asked = q.trim()

  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(shown)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `early-signups-${new Date().toLocaleDateString('en-CA', { timeZone: TZ })}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section id="dk-early" className="dk-section es" aria-label="הרשמה מוקדמת לקהילה" data-panel="early">
      <div className="es-top">
        <div>
          <h2>הרשמה מוקדמת לקהילה</h2>
          <p className="es-what">מתווכים שהשאירו פרטים בדף ההרשמה המוקדמת של הקהילה. זו רשימה נפרדת מהלידים למשרד.</p>
        </div>
        <button type="button" className="btn btn-ghost es-csv" onClick={download} disabled={!shown.length} data-act="csv">
          <Download aria-hidden /> ייצוא CSV
        </button>
      </div>
      <div className="es-nums" data-nums>
        <p>
          <b className="num" data-num="new">
            {count.new}
          </b>
          <span>חדשים</span>
        </p>
        <p>
          <b className="num" data-num="all">
            {count.all}
          </b>
          <span>סך הכול</span>
        </p>
      </div>
      <div className="es-search" role="search">
        <Search aria-hidden />
        <input
          ref={searchBox}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="חיפוש: שם, טלפון, מייל, רישיון או עיר"
          aria-label="חיפוש נרשם לפי שם, טלפון, מייל, רישיון או עיר"
          data-f="early-search"
        />
        {q && (
          <button type="button" onClick={clearSearch} aria-label="ניקוי חיפוש" data-act="clear-search-x">
            <X aria-hidden />
          </button>
        )}
      </div>
      <div className="es-filter" role="group" aria-label="סינון לפי סטטוס">
        {([{ id: 'all', label: 'הכול' }, ...STATUS] as { id: 'all' | Status; label: string }[]).map((f) => (
          <button key={f.id} type="button" className="es-chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} data-filter={f.id}>
            {f.label} <b className="num">{count[f.id]}</b>
          </button>
        ))}
      </div>
      {error && (
        <p className="au-fail" role="alert">
          <X /> {error}
        </p>
      )}
      {list === null ? (
        !error && (
          <p className="dk-none">
            <LoaderCircle className="au-spin" /> טוענים...
          </p>
        )
      ) : shown.length === 0 ? (
        <div className="es-empty" role="status" data-empty={list.length === 0 ? 'none' : asked ? 'search' : 'status'}>
          <p>{list.length === 0 ? 'עוד אין נרשמים. כשמתווכים ישאירו פרטים בדף ההרשמה המוקדמת, הם יופיעו כאן.' : asked ? `לא נמצא נרשם שמתאים לחיפוש "${asked}"${filter !== 'all' ? ' בסטטוס הזה' : ''}.` : 'אין נרשמים בסטטוס הזה.'}</p>
          {asked && (
            <button type="button" className="btn btn-ghost" onClick={clearSearch} data-act="clear-search">
              <X aria-hidden /> ניקוי חיפוש
            </button>
          )}
        </div>
      ) : (
        <>
          <p className="es-sort" aria-live="polite">
            <b className="num" data-shown={shown.length}>
              {shown.length}
            </b>{' '}
            {shown.length === 1 ? 'נרשם' : 'נרשמים'}
            {asked || filter !== 'all' ? ` מתוך ${count.all}` : ''} · החדשים קודם
          </p>
          <ul className="es-list">
            {shown.map((s) => {
              const lic = LICENSE[s.license_status] ?? LICENSE.pending_check
              const LicIcon = lic.icon
              const source = sourceOf(s)
              const draft = drafts[s.id]
              const note = draft ?? s.notes
              return (
                <li key={s.id} className="es-card" data-signup={s.id} data-status={s.status}>
                  <div className="es-head">
                    <span className="es-face" aria-hidden>
                      {s.full_name.trim().charAt(0)}
                    </span>
                    <span className="es-who">
                      <b data-name>{s.full_name}</b>
                      <span className="es-meta">
                        רישיון{' '}
                        <bdi dir="ltr" className="num" data-license>
                          {s.license_no}
                        </bdi>
                        <i aria-hidden>·</i>
                        <span title={when(s.created_at)} data-ago>
                          {ago(s.created_at)}
                        </span>
                      </span>
                    </span>
                    <span className="es-lic" data-license-status={s.license_status}>
                      <LicIcon aria-hidden /> {lic.label}
                    </span>
                  </div>
                  <ul className="es-cities" aria-label="אזורי עבודה" data-cities>
                    <MapPin aria-hidden />
                    {s.cities.map((c) => (
                      <li key={c}>
                        {c}
                        {s.cities_unlisted?.includes(c) && (
                          <em className="fp-off" data-off-list={c}>
                            יישוב לא מהרשימה
                          </em>
                        )}
                      </li>
                    ))}
                  </ul>
                  <p className="es-mail">
                    <a href={`mailto:${s.email}`} dir="ltr" data-email>
                      {s.email}
                    </a>
                  </p>
                  <p className="es-ref" data-referrals={s.referral_count ?? 0}>
                    <Users aria-hidden /> חברים שהביא:{' '}
                    <b className="num" dir="ltr">
                      {Math.min(3, s.referral_count ?? 0)}/3
                    </b>
                    {(s.referral_count ?? 0) > 3 && <span>(סך הכול {s.referral_count})</span>}
                    {s.priority_launch_month && (
                      <span className="es-prio" data-priority>
                        <Star aria-hidden /> עדיפות חודש 1
                      </span>
                    )}
                  </p>
                  {!!s.friends?.length && (
                    <ul className="es-friends" aria-label="חברים שהזמין" data-friends={s.friends.length}>
                      {s.friends.map((f, i) => (
                        <li key={`${f.phone}-${i}`} data-friend={f.status}>
                          <bdi>{f.name || pretty(f.phone)}</bdi>
                          <span className={`es-fstat is-${f.status}`}>
                            {f.status === 'joined' ? <Check aria-hidden /> : <Clock3 aria-hidden />}
                            {f.status === 'joined' ? 'הצטרף' : 'הוזמן'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {source && (
                    <p className="es-source" data-source>
                      <Megaphone aria-hidden /> הגיע מקמפיין: <bdi>{source}</bdi>
                    </p>
                  )}
                  <div className="es-acts">
                    <a className="es-call" href={`tel:${s.phone}`} aria-label={`התקשרות אל ${s.full_name}, ${pretty(s.phone)}`} data-phone>
                      <Phone aria-hidden />
                      <span>התקשרות</span>
                      <bdi dir="ltr" className="num">
                        {pretty(s.phone)}
                      </bdi>
                    </a>
                    <button type="button" className="es-copy" onClick={() => copyPhone(s)} data-act="copy-phone" data-copied={copied === s.id ? 'yes' : undefined}>
                      {copied === s.id ? <Check aria-hidden /> : <Copy aria-hidden />}
                      <span aria-live="polite">{copied === s.id ? 'הועתק' : copied === `no-${s.id}` ? 'לא הועתק' : 'העתקת טלפון'}</span>
                    </button>
                  </div>
                  {/* prompt 110: the VIP invitation, in a row of its own, far from "מחיקה" at the foot of the card */}
                  <div className="es-vip" data-vip={s.member ? (s.member.via === 'other' ? 'member' : s.member.status === 'approved' ? 'joined' : 'pending') : s.vip ? 'invited' : 'none'}>
                    {s.member ? (
                      s.member.via === 'other' ? (
                        <span className="es-vip-tag is-in" data-vip-tag="member">
                          <BadgeCheck aria-hidden /> כבר חבר
                        </span>
                      ) : s.member.status === 'approved' ? (
                        <span className="es-vip-tag is-in" data-vip-tag="joined">
                          <BadgeCheck aria-hidden />
                          <span>הצטרף ל-MVP ב-{s.member.joined_at ? stamp(s.member.joined_at) : ''}</span>
                        </span>
                      ) : (
                        <span className="es-vip-tag is-wait" data-vip-tag="pending">
                          <Clock3 aria-hidden /> ממתין לאישור רישיון
                        </span>
                      )
                    ) : s.vip ? (
                      <>
                        <span className="es-vip-tag" data-vip-tag="invited">
                          <Crown aria-hidden />
                          <span>
                            הוזמן ל-MVP ב-{stamp(s.vip.invited_at)}
                            {s.vip.state === 'expired' && <em> · הקישור פג</em>}
                          </span>
                        </span>
                        <div className="es-vip-acts">
                          {links[s.id] && (
                            <button type="button" className="es-vip-copy" onClick={() => copyLink(s)} data-act="copy-vip-link" data-copied={copied === `link-${s.id}` ? 'yes' : undefined}>
                              {copied === `link-${s.id}` ? <Check aria-hidden /> : <Copy aria-hidden />}
                              <span aria-live="polite">{copied === `link-${s.id}` ? 'הקישור הועתק' : copied === `nolink-${s.id}` ? 'לא הועתק' : 'העתקת קישור לוואטסאפ'}</span>
                            </button>
                          )}
                          <button type="button" className="es-vip-again" onClick={(e) => askVip(s, e.currentTarget)} aria-haspopup="dialog" data-act="vip-resend">
                            <RotateCw aria-hidden /> {s.marketing_opt_out ? 'קישור חדש' : 'שליחה חוזרת'}
                          </button>
                        </div>
                        {!links[s.id] && <p className="es-vip-hint">הקישור מוצג רק מיד אחרי שליחה. לקישור חדש שולחים שוב.</p>}
                      </>
                    ) : (
                      <button type="button" className="es-vip-btn" onClick={(e) => askVip(s, e.currentTarget)} aria-haspopup="dialog" data-act="vip-invite">
                        <Crown aria-hidden /> {s.marketing_opt_out ? 'קישור VIP להעתקה' : 'הזמנת VIP ל-MVP'}
                      </button>
                    )}
                    {s.marketing_opt_out && !s.member && (
                      <p className="es-vip-hint" data-vip-optout-note>
                        <MailX aria-hidden /> הסיר את עצמו מדיוור: לא נשלח מייל, רק קישור להעתקה.
                      </p>
                    )}
                  </div>
                  <div className="es-status" role="group" aria-label={`הסטטוס של ${s.full_name}`}>
                    {STATUS.map((x) => (
                      <button key={x.id} type="button" aria-pressed={s.status === x.id} data-v={x.id} disabled={busy === s.id} onClick={() => s.status !== x.id && save(s, x.id)}>
                        {x.label}
                      </button>
                    ))}
                  </div>
                  <div className="es-note">
                    <label htmlFor={`es-note-${s.id}`}>הערה פנימית (רק הצוות רואה)</label>
                    <textarea id={`es-note-${s.id}`} rows={2} maxLength={1000} value={note} onChange={(e) => setDrafts((d) => ({ ...d, [s.id]: e.target.value }))} placeholder="למשל: דיברנו, לחזור ביום הפתיחה" data-f="note" />
                    <span className="es-by" data-by>
                      {saved === s.id ? 'ההערה נשמרה' : s.updated_by && s.updated_at ? `עודכן על ידי ${s.updated_by}, ${ago(s.updated_at)}` : ''}
                    </span>
                    {/* "שמירת הערה" at the start of the row, "מחיקה" alone at its far end, away from the phone and the status */}
                    <div className="es-note-row">
                      <button type="button" className="btn btn-ghost" disabled={busy === s.id || draft === undefined || draft.trim() === s.notes} onClick={() => save(s, s.status, note)} data-act="save-note">
                        <Check aria-hidden /> שמירת הערה
                      </button>
                      <button type="button" className="es-del-btn" onClick={(e) => askDelete(s, e.currentTarget)} aria-label={`מחיקת ${s.full_name} מרשימת ההמתנה`} aria-haspopup="dialog" data-act="delete-signup">
                        <Trash2 aria-hidden /> מחיקה
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {doomed && <DeleteSignup who={doomed} busy={deleting} error={delError} opener={opener.current} onCancel={() => setDoomed(null)} onConfirm={remove} />}
      {guest && <VipConfirm who={guest} busy={inviting} error={vipError} opener={opener.current} onCancel={() => setGuest(null)} onConfirm={invite} />}
      {flash &&
        createPortal(
          <p className="es-toast" role="status" data-toast={flashKind}>
            <Check aria-hidden /> {flash}
          </p>,
          document.body,
        )}
    </section>
  )
}
