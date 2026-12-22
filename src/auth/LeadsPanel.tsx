import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownWideNarrow, Check, Copy, LoaderCircle, Phone, Search, X } from 'lucide-react'
import { call } from './session'
import '../styles/leads.css'
import '../styles/early-admin.css'

/**
 * "לידים נכנסים" in the admin (24.11.2026): everyone who asked for details on the office page, newest first. Each card
 * has the date, the name, a phone to call, the city and the note, and three states: חדש, בטיפול, נסגר. The server
 * gives this list to signed-in staff only; nothing of it is shown anywhere public.
 *
 * 12.12.2026 (prompt 41): a card that reads at a glance on a phone (a large name, under it the city and "לפני X",
 * the full date on a tap, a clear button to call and a small one that copies the phone), and a search by name, phone
 * or city above the list. What the server keeps and sends is unchanged.
 */
export type Lead = { id: string; name: string; phone: string; city: string; note: string; status: LeadStatus; created_at: number; updated_at: number | null; updated_by: string | null }
type LeadStatus = 'new' | 'working' | 'closed'
const STATUS: { id: LeadStatus; label: string }[] = [
  { id: 'new', label: 'חדש' },
  { id: 'working', label: 'בטיפול' },
  { id: 'closed', label: 'נסגר' },
]
const TZ = 'Asia/Jerusalem'
const when = (ms: number) => new Date(ms).toLocaleString('he-IL', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const dayOf = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ })
const telOf = (phone: string) => phone.replace(/[^\d+]/g, '')

/** "עכשיו", "לפני 12 דקות", "לפני שעתיים", "אתמול", "לפני 5 ימים", and after a month the date itself. */
export function ago(ms: number, now = Date.now()) {
  const min = Math.floor((now - ms) / 60_000)
  if (min < 1) return 'עכשיו'
  if (min < 60) return min === 1 ? 'לפני דקה' : `לפני ${min} דקות`
  const h = Math.floor(min / 60)
  if (h < 24 && dayOf(ms) === dayOf(now)) return h === 1 ? 'לפני שעה' : h === 2 ? 'לפני שעתיים' : `לפני ${h} שעות`
  const days = Math.round((Date.parse(dayOf(now)) - Date.parse(dayOf(ms))) / 86_400_000)
  if (days <= 0) return h === 1 ? 'לפני שעה' : h === 2 ? 'לפני שעתיים' : `לפני ${h} שעות`
  if (days === 1) return 'אתמול'
  if (days === 2) return 'לפני יומיים'
  if (days < 31) return `לפני ${days} ימים`
  return new Date(ms).toLocaleDateString('he-IL', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' })
}

const squash = (v: string) => v.replace(/\s+/g, ' ').trim().toLowerCase()
/** A lead answers a search by its name, its city, or its phone (with or without the dashes). */
function matches(l: Lead, q: string) {
  const t = squash(q)
  if (!t) return true
  if (squash(l.name).includes(t) || squash(l.city).includes(t)) return true
  const digits = t.replace(/\D/g, '')
  return digits.length >= 2 && !/[^\d\s+()-]/.test(t) && l.phone.replace(/\D/g, '').includes(digits)
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // an old browser, or a page that may not use the clipboard: the old way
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

export default function LeadsPanel({ onCount }: { onCount?: (fresh: number) => void }) {
  const [leads, setLeads] = useState<Lead[] | null>(null)
  // the one address the server sends every lead's e-mail to (its setting LEADS_TO), '' when none is set
  const [mailTo, setMailTo] = useState('')
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<'all' | LeadStatus>('all')
  const [busy, setBusy] = useState('')
  const [q, setQ] = useState('')
  // the lead whose full date is open, and the lead whose phone was just copied
  const [dated, setDated] = useState('')
  const [copied, setCopied] = useState('')
  const copyTimer = useRef(0)
  const searchBox = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    const r = await call<{ leads: Lead[]; mail_to: string }>('/api/admin/leads')
    if (!r.ok) return setError(r.data.error ?? 'לא הצלחנו לטעון את הלידים.')
    setError('')
    setLeads(r.data.leads)
    setMailTo(r.data.mail_to ?? '')
  }, [])
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    if (leads) onCount?.(leads.filter((l) => l.status === 'new').length)
  }, [leads, onCount])
  useEffect(() => () => window.clearTimeout(copyTimer.current), [])

  const setStatus = async (lead: Lead, status: LeadStatus) => {
    if (lead.status === status) return
    setBusy(lead.id)
    // the card moves at once; a failure puts it back
    setLeads((list) => list?.map((l) => (l.id === lead.id ? { ...l, status } : l)) ?? null)
    const r = await call(`/api/admin/leads/${lead.id}/status`, { method: 'POST', body: { status } })
    setBusy('')
    if (!r.ok) {
      setLeads((list) => list?.map((l) => (l.id === lead.id ? { ...l, status: lead.status } : l)) ?? null)
      setError(r.data.error ?? 'לא הצלחנו לעדכן את הסטטוס.')
    }
  }
  const copyPhone = async (l: Lead) => {
    const ok = await copyText(l.phone)
    window.clearTimeout(copyTimer.current)
    setCopied(ok ? l.id : `no-${l.id}`)
    copyTimer.current = window.setTimeout(() => setCopied(''), 2200)
  }
  const clearSearch = () => {
    setQ('')
    searchBox.current?.focus()
  }

  const count = useMemo(() => {
    const c = { all: leads?.length ?? 0, new: 0, working: 0, closed: 0 }
    for (const l of leads ?? []) c[l.status]++
    return c
  }, [leads])
  // the newest first, whatever order the list came in
  const shown = useMemo(
    () =>
      (leads ?? [])
        .filter((l) => (filter === 'all' || l.status === filter) && matches(l, q))
        .sort((a, b) => b.created_at - a.created_at),
    [leads, filter, q],
  )
  const asked = q.trim()

  return (
    <section id="dk-leads" className="dk-section" aria-label="לידים למשרד" data-panel="leads">
      <h2 className="lds-title">לידים למשרד</h2>
      <p className="lds-what">מי שהשאיר פרטים בדף המשרד של NadlanUP. הנרשמים של הקהילה נמצאים בלשונית "הרשמה מוקדמת".</p>
      <p className="lds-mode" data-mail-mode={mailTo ? 'set' : 'none'}>
        {mailTo ? (
          <>
            על כל ליד חדש נשלח מייל אל <bdi dir="ltr">{mailTo}</bdi>.
          </>
        ) : (
          'לא הוגדרה כתובת למיילים של הלידים. הלידים נשמרים כאן, ומייל לא נשלח.'
        )}
      </p>
      <div className="lds-search" role="search">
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
          placeholder="חיפוש לפי שם, טלפון או עיר"
          aria-label="חיפוש ליד לפי שם, טלפון או עיר"
          data-f="lead-search"
        />
        {q && (
          <button type="button" onClick={clearSearch} aria-label="ניקוי חיפוש" data-act="clear-search-x">
            <X aria-hidden />
          </button>
        )}
      </div>
      <div className="lds-filter" role="group" aria-label="סינון לפי סטטוס">
        {([{ id: 'all', label: 'הכול' }, ...STATUS] as { id: 'all' | LeadStatus; label: string }[]).map((f) => (
          <button key={f.id} type="button" className="lds-chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} data-filter={f.id}>
            {f.label} <b className="num">{count[f.id]}</b>
          </button>
        ))}
      </div>
      {error && (
        <p className="au-fail" role="alert">
          <X /> {error}
        </p>
      )}
      {leads === null ? (
        <p className="dk-none">
          <LoaderCircle className="au-spin" /> טוענים...
        </p>
      ) : shown.length === 0 ? (
        asked ? (
          <div className="lds-empty" data-empty="search" role="status">
            <p>
              לא נמצא ליד שמתאים לחיפוש <bdi>"{asked}"</bdi>
              {filter !== 'all' ? ' בסטטוס הזה' : ''}. אפשר לנסות שם, טלפון או עיר.
            </p>
            <button type="button" className="btn btn-ghost" onClick={clearSearch} data-act="clear-search">
              <X aria-hidden /> ניקוי חיפוש
            </button>
          </div>
        ) : (
          <p className="lds-empty" data-empty={leads.length === 0 ? 'none' : 'status'}>
            {leads.length === 0 ? 'עוד לא הגיעו לידים. כשמישהו ישאיר פרטים בדף ההצטרפות למשרד, הוא יופיע כאן.' : 'אין לידים בסטטוס הזה.'}
          </p>
        )
      ) : (
        <>
          <p className="lds-sort" data-sort="newest" aria-live="polite">
            <ArrowDownWideNarrow aria-hidden />
            <span>
              <b className="num" data-shown={shown.length}>
                {shown.length}
              </b>{' '}
              {shown.length === 1 ? 'ליד' : 'לידים'}
              {asked || filter !== 'all' ? ` מתוך ${count.all}` : ''} · החדשים קודם
            </span>
          </p>
          <ul className="lds-list">
            {shown.map((l) => (
              <li key={l.id} className="lds-card" data-lead={l.id} data-status={l.status}>
                <div className="lds-head">
                  <span className="lds-face" aria-hidden>
                    {l.name.trim().charAt(0)}
                  </span>
                  <span className="lds-who">
                    <b data-lead-name>{l.name}</b>
                    <span className="lds-meta">
                      <span data-lead-city>{l.city}</span>
                      <i aria-hidden>·</i>
                      <button type="button" className="lds-ago" aria-expanded={dated === l.id} aria-controls={`lds-date-${l.id}`} onClick={() => setDated(dated === l.id ? '' : l.id)} title={when(l.created_at)} data-lead-ago>
                        {ago(l.created_at)}
                      </button>
                    </span>
                    <span id={`lds-date-${l.id}`} className="lds-date num" hidden={dated !== l.id} data-lead-date>
                      התקבל ב-{when(l.created_at)}
                    </span>
                  </span>
                </div>
                {l.note && <p className="lds-note">{l.note}</p>}
                <div className="lds-acts">
                  <a className="lds-call" href={`tel:${telOf(l.phone)}`} data-lead-phone aria-label={`התקשרות אל ${l.name}, ${l.phone}`}>
                    <Phone aria-hidden />
                    <span>התקשרות</span>
                    <bdi dir="ltr" className="num">
                      {l.phone}
                    </bdi>
                  </a>
                  <button type="button" className="lds-copy" onClick={() => copyPhone(l)} data-act="copy-phone" data-copied={copied === l.id ? 'yes' : undefined}>
                    {copied === l.id ? <Check aria-hidden /> : <Copy aria-hidden />}
                    <span aria-live="polite">{copied === l.id ? 'הועתק' : copied === `no-${l.id}` ? 'לא הועתק' : 'העתקת טלפון'}</span>
                  </button>
                </div>
                <div className="lds-status" role="group" aria-label={`הסטטוס של ${l.name}`}>
                  {STATUS.map((s) => (
                    <button key={s.id} type="button" aria-pressed={l.status === s.id} data-v={s.id} disabled={busy === l.id} onClick={() => setStatus(l, s.id)}>
                      {s.label}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
