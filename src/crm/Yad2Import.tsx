import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowRight, Check, ClipboardPaste, Download, ExternalLink, FolderOpen, LoaderCircle, Megaphone, PencilLine, Plus, RotateCw, ShieldCheck, Sparkles } from 'lucide-react'
import type { CrmItem } from '../data/demo'
import { Modal } from '../components/ui'
import { useStore } from '../store'
import { call } from '../auth/session'
import { AD_MAX, parseYad2, pricePerSqm, readYad2Link, splitPaste } from '../green/yad2'
import { allExtras, knownCities } from '../green/whatsapp'
import { cardToItem, emptyDraft } from '../green/PropertyFields'
import { greenUi } from '../green/ui'
import { closestKind } from '../config/propertyTypes'
import { clearMatch, hasPlaces, loadHoodStreets, loadPlaces, streetVerdict, streetsLocked } from '../config/places'
import type { CityPlaces } from '../config/places'
import { adopt, onServer } from './serverCrm'
import type { Row } from './serverCrm'
import { propertyBody } from './serverRows'
import '../styles/yad2-import.css'

/**
 * Prompt 92: "ייבוא מיד 2". A broker copies the text of an ad on Yad2 (and its link, when they have it), pastes it
 * here, sees the property as a finished card, fixes what was not read, and saves it to their own CRM.
 *
 *   - Nothing here opens Yad2. The link is only checked and kept, as the property's private source.
 *   - No picture is taken from the ad: the broker adds their own.
 *   - A phone number in the text never reaches the description. It is kept, on the private card only, when the
 *     broker presses to keep it.
 *   - A signed-in broker's property is saved on the server (and only there is "already yours?" asked, about that
 *     broker's own properties); a visitor's and the presentation's stay in this browser, as the rest of their CRM.
 *
 * How the details are brought is one step of its own (`bring`): today it reads pasted text. A link fetched by an
 * approved provider, or a browser extension, would give the same `Brought` and everything after it stays as it is.
 */

type Form = {
  deal: 'sale' | 'rent'
  category: 'home' | 'business'
  ptype: string
  city: string
  hood: string
  street: string
  houseNo: string
  rooms: string
  floor: string
  floors: string
  sqm: string
  price: string
  parking: number | null
  renewal: boolean
  extras: string[]
  desc: string
}
/** what a source of details gives: the form, and the phone numbers that were kept out of it */
type Brought = { form: Form; phones: string[] }
type Dup = { cardId: string; rowId: string | null; title: string; price: number; created: number | null }
type Key = 'city' | 'hood' | 'street' | 'rooms' | 'floor' | 'sqm' | 'price' | 'extras' | 'desc'

const EMPTY: Form = { deal: 'sale', category: 'home', ptype: 'דירה', city: '', hood: '', street: '', houseNo: '', rooms: '', floor: '', floors: '', sqm: '', price: '', parking: null, renewal: false, extras: [], desc: '' }
const PARTS: [Key, string][] = [
  ['city', 'עיר'],
  ['hood', 'שכונה'],
  ['street', 'רחוב'],
  ['rooms', 'חדרים'],
  ['floor', 'קומה'],
  ['sqm', 'מ"ר'],
  ['price', 'מחיר'],
  ['extras', 'תוספות'],
  ['desc', 'תיאור'],
]
const EXAMPLE = `דירה למכירה
הדקל 14, כפר גנים, פתח תקווה
₪2,650,000 · 4 חדרים · קומה 3 מתוך 8 · 105 מ"ר`

const digits = (s: string) => s.replace(/[^\d.]/g, '')
const numOf = (s: string) => Number(digits(s)) || 0
const money = (n: number) => `₪${Math.round(n).toLocaleString('en-US')}`
const day = (t: number) => new Date(t).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric' })

/** today's one source: the text the broker pasted */
function bring(text: string): Brought {
  const ad = parseYad2(text)
  const group = ad.business ? 'business' : 'home'
  return {
    form: {
      deal: ad.deal,
      category: group,
      ptype: closestKind(group, text),
      city: ad.city,
      hood: ad.hood,
      street: ad.street,
      houseNo: ad.houseNo,
      rooms: ad.rooms ? String(ad.rooms) : '',
      floor: ad.floor,
      floors: ad.floors ? String(ad.floors) : '',
      sqm: ad.sqm ? String(ad.sqm) : '',
      price: ad.price ? String(ad.price) : '',
      parking: ad.parking === null ? null : Math.min(ad.parking, 3),
      renewal: ad.renewal,
      extras: ad.extras,
      desc: ad.about,
    },
    phones: ad.phones,
  }
}

/** "דירת 4 חדרים למכירה · נווה שאנן, חיפה" */
function headline(f: Form) {
  const rooms = numOf(f.rooms)
  const what = f.ptype === 'דירה' ? (rooms ? `דירת ${rooms} חדרים` : 'דירה') : rooms && f.category === 'home' ? `${f.ptype} ${rooms} חדרים` : f.ptype
  const where = [f.hood.trim(), f.city.trim()].filter(Boolean).join(', ')
  return `${what} ${f.deal === 'rent' ? 'להשכרה' : 'למכירה'}${where ? ` · ${where}` : ''}`
}

const has = (f: Form, k: Key) => (k === 'extras' ? f.extras.length > 0 : k === 'rooms' || k === 'sqm' || k === 'price' ? numOf(f[k]) > 0 : !!f[k].trim())

/** the same bounds the server holds: said here first, so the broker is told beside the field */
function wrong(f: Form): Partial<Record<Key | 'floors', string>> {
  const out: Partial<Record<Key | 'floors', string>> = {}
  if (!f.city.trim()) out.city = 'חסרה עיר.'
  if (f.price.trim() && !(numOf(f.price) > 0 && numOf(f.price) <= 2_000_000_000)) out.price = 'המחיר צריך להיות גדול מ-0.'
  if (f.rooms.trim() && !(numOf(f.rooms) >= 0.5 && numOf(f.rooms) <= 20)) out.rooms = 'בין 0.5 ל-20 חדרים.'
  if (f.sqm.trim() && !(numOf(f.sqm) > 0 && numOf(f.sqm) <= 100_000)) out.sqm = 'הגודל צריך להיות גדול מ-0.'
  const fl = f.floor.trim()
  if (fl && !['קרקע', 'מרתף'].includes(fl) && !(/^-?\d{1,3}$/.test(fl) && Number(fl) >= -2 && Number(fl) <= 100)) out.floor = 'קומה בין -2 ל-100, או "קרקע".'
  if (f.floors.trim() && !(/^\d{1,3}$/.test(f.floors.trim()) && Number(f.floors) >= 1 && Number(f.floors) <= 100)) out.floors = 'בין 1 ל-100 קומות.'
  return out
}

function toItem(f: Form, sourceUrl: string | undefined, sellerPhone: string | undefined): CrmItem {
  const made = cardToItem({ ...emptyDraft, kind: 'property', category: f.category, ptype: f.ptype, deal: f.deal, city: f.city.trim(), hood: f.hood.trim(), street: f.street.trim(), houseNo: f.houseNo, rooms: numOf(f.rooms) ? String(numOf(f.rooms)) : '', sqm: digits(f.sqm), price: digits(f.price), extras: f.extras, parking: f.parking, renewal: f.renewal, desc: f.desc, notes: '' }, '', [])
  return { ...made, floor: f.floor.trim() || undefined, floors: Number(f.floors) || undefined, sourceUrl, sellerPhone }
}

const dupOfRow = (r: Row): Dup => ({ cardId: r.id, rowId: r.id, title: String(r.title ?? ''), price: Number(r.price) || 0, created: Number(r.created_at) || null })

export default function Yad2Import({ onPublish }: { onPublish: (item: CrmItem) => void }) {
  const { crm, addCrm, updateCrm, toast } = useStore()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<'paste' | 'preview' | 'done'>('paste')
  const [link, setLink] = useState('')
  const [text, setText] = useState('')
  const [linkErr, setLinkErr] = useState('')
  const [note, setNote] = useState('')
  const [form, setForm] = useState<Form>(EMPTY)
  const [phones, setPhones] = useState<string[]>([])
  const [keepPhone, setKeepPhone] = useState(false)
  const [manual, setManual] = useState(false)
  const [errs, setErrs] = useState<ReturnType<typeof wrong>>({})
  const [dup, setDup] = useState<Dup | null>(null)
  const [busy, setBusy] = useState<'' | 'save' | 'update'>('')
  const [fail, setFail] = useState('')
  const [saved, setSaved] = useState<{ item: CrmItem; updated: boolean } | null>(null)
  const [places, setPlaces] = useState<CityPlaces | null>(null)
  const [hoodsReady, setHoodsReady] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const textBox = useRef<HTMLTextAreaElement>(null)
  const sending = useRef(false)

  const good = useMemo(() => (link.trim() ? readYad2Link(link) : null), [link])
  const sourceUrl = good?.ok ? good.url : undefined

  const reset = useCallback(() => {
    setStep('paste')
    setLink('')
    setText('')
    setLinkErr('')
    setNote('')
    setForm(EMPTY)
    setPhones([])
    setKeepPhone(false)
    setManual(false)
    setErrs({})
    setDup(null)
    setBusy('')
    setFail('')
    setSaved(null)
    sending.current = false
  }, [])
  const close = useCallback(() => setOpen(false), [])
  const start = () => {
    reset()
    setOpen(true)
  }

  // each screen starts at its top, with the keyboard on its heading
  useEffect(() => {
    if (!open) return
    const id = window.requestAnimationFrame(() => {
      box.current?.closest('.modal')?.scrollTo({ top: 0 })
      box.current?.querySelector<HTMLElement>('[data-head]')?.focus({ preventScroll: true })
    })
    return () => window.cancelAnimationFrame(id)
  }, [open, step])

  // the city's own lists: the names of the neighbourhood and the street are written the way the lists write them
  useEffect(() => {
    if (step !== 'preview') return
    const city = form.city.trim()
    setPlaces(null)
    if (!hasPlaces(city)) return
    let on = true
    void loadPlaces(city).then((p) => {
      if (!on || !p) return
      setPlaces(p)
      setForm((f) => (f.city.trim() !== city ? f : { ...f, hood: clearMatch(p.hoods, f.hood) ?? f.hood, street: clearMatch(p.streets, f.street) ?? f.street }))
    })
    if (streetsLocked(city)) void loadHoodStreets(city).then(() => on && setHoodsReady((n) => n + 1)).catch(() => {})
    return () => {
      on = false
    }
  }, [step, form.city])

  /** what was pasted into one box goes to its two places: the link of Yad2, and the rest */
  const take = (raw: string) => {
    const got = splitPaste(raw.slice(0, AD_MAX + 600))
    if (got.link) {
      setLink(got.link)
      setLinkErr('')
    }
    setText(got.text.slice(0, AD_MAX))
    setNote('')
  }
  const fromClipboard = async () => {
    try {
      const got = await navigator.clipboard.readText()
      if (!got.trim()) throw new Error('empty')
      take(got)
      setNote('הודבק מהלוח.')
    } catch {
      // no permission, or nothing there: said softly, and the box is ready for a paste by hand
      setNote('לא הצלחנו לקרוא מהלוח בדפדפן הזה. אפשר להדביק כאן ידנית, בלחיצה ארוכה על התיבה.')
      textBox.current?.focus()
    }
  }

  const findDup = async (url: string, externalId: string) => {
    if (onServer) {
      const r = await call<{ duplicate: Row | null }>('/api/crm/yad2/check', { method: 'POST', body: { url } })
      // with no answer nothing is said now: the save itself asks the server again
      if (r.ok && r.data.duplicate) setDup(dupOfRow(r.data.duplicate))
      return
    }
    const mine = crm.find((c) => {
      const l = c.kind === 'property' && c.sourceUrl ? readYad2Link(c.sourceUrl) : null
      return !!l && l.ok && l.externalId === externalId
    })
    if (mine) setDup({ cardId: mine.id, rowId: null, title: mine.title, price: mine.price, created: /^n\d{13}$/.test(mine.id) ? Number(mine.id.slice(1)) : null })
  }

  const parse = (byHand = false) => {
    setNote('')
    if (link.trim() && good && !good.ok) {
      setLinkErr(good.error)
      box.current?.querySelector<HTMLElement>('[data-f="link"]')?.focus()
      return
    }
    if (!text.trim() && !byHand) {
      setNote(sourceUrl ? 'לא הודבק טקסט של המודעה. אפשר להדביק אותו, או למלא את הפרטים ידנית.' : 'עוד לא הודבק כלום. מדביקים את הטקסט של המודעה, ואפשר גם את הקישור שלה.')
      setManual(!!sourceUrl)
      textBox.current?.focus()
      return
    }
    const got = bring(text)
    setForm(got.form)
    setPhones(got.phones)
    setKeepPhone(false)
    setErrs({})
    setDup(null)
    setFail('')
    setStep('preview')
    if (good?.ok) void findDup(good.url, good.externalId)
  }

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }))
    setErrs((e) => (k in e ? { ...e, [k]: undefined } : e))
  }
  const focusField = (k: string) => {
    const el = box.current?.querySelector<HTMLElement>(`[data-f="${k}"]`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el?.focus({ preventScroll: true })
  }

  const why = (status: number, error?: string) => (status === 0 ? 'אין חיבור לשרת.' : status === 401 || status === 403 ? 'ההתחברות הסתיימה. צריך להתחבר שוב.' : status === 400 ? (error ?? 'יש פרט לא תקין.') : 'השרת לא הצליח לענות.')

  const save = async (allowDuplicate = false) => {
    if (sending.current) return
    const bad = wrong(form)
    setErrs(bad)
    const first = Object.keys(bad).find((k) => bad[k as Key])
    if (first) return focusField(first)
    const item = toItem(form, sourceUrl, keepPhone ? phones[0] : undefined)
    setFail('')
    if (!onServer) {
      addCrm(item)
      setSaved({ item, updated: false })
      setStep('done')
      return
    }
    sending.current = true
    setBusy('save')
    const r = await call<{ property?: Row; duplicate?: Row | null }>('/api/crm/properties', { method: 'POST', body: { ...propertyBody(item), ...(allowDuplicate ? { allowDuplicate: true } : {}) } })
    sending.current = false
    setBusy('')
    if (r.status === 409) {
      if (r.data.duplicate) setDup(dupOfRow(r.data.duplicate))
      window.requestAnimationFrame(() => box.current?.querySelector('[data-dup]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
      return
    }
    const card = r.ok && r.data.property ? adopt<CrmItem>('property', r.data.property) : null
    if (!card) return setFail(`הנכס לא נשמר. ${why(r.status, r.data.error)} כל הפרטים נשארו כאן, אפשר לנסות שוב.`)
    setSaved({ item: card, updated: false })
    setStep('done')
  }

  /** "עדכן מחיר ופרטים בנכס הקיים": what the ad says now goes onto the property that is already there */
  const update = async () => {
    if (sending.current || !dup) return
    const bad = wrong({ ...form, city: form.city || 'x' })
    setErrs(bad)
    const first = Object.keys(bad).find((k) => bad[k as Key])
    if (first) return focusField(first)
    const patch: Partial<CrmItem> = {
      ...(numOf(form.price) ? { price: numOf(form.price) } : {}),
      ...(numOf(form.rooms) ? { rooms: String(numOf(form.rooms)) } : {}),
      ...(numOf(form.sqm) ? { sqm: numOf(form.sqm) } : {}),
      ...(form.floor.trim() ? { floor: form.floor.trim() } : {}),
      ...(Number(form.floors) ? { floors: Number(form.floors) } : {}),
      ...(form.extras.length ? { extras: form.extras } : {}),
      ...(form.desc.trim() ? { desc: form.desc.trim() } : {}),
      ...(sourceUrl ? { sourceUrl } : {}),
      ...(keepPhone && phones[0] ? { sellerPhone: phones[0] } : {}),
      updated: 'עודכן עכשיו',
    }
    setFail('')
    if (!onServer || !dup.rowId) {
      const was = crm.find((c) => c.id === dup.cardId)
      if (!was) return setFail('הנכס הקיים לא נמצא. אפשר לשמור את הנכס כנכס נפרד.')
      updateCrm(dup.cardId, patch)
      setSaved({ item: { ...was, ...patch }, updated: true })
      setStep('done')
      return
    }
    sending.current = true
    setBusy('update')
    const body = {
      ...(patch.price ? { price: patch.price } : {}),
      ...(patch.rooms ? { rooms: Number(patch.rooms) } : {}),
      ...(patch.sqm ? { sqm: patch.sqm } : {}),
      ...(patch.floor ? { floor: patch.floor } : {}),
      ...(patch.floors ? { total_floors: patch.floors } : {}),
      ...(patch.extras ? { features: patch.extras } : {}),
      ...(patch.desc ? { description: patch.desc } : {}),
      ...(sourceUrl ? { source_url: sourceUrl } : {}),
      ...(patch.sellerPhone ? { seller_phone: patch.sellerPhone } : {}),
    }
    const r = await call<{ property?: Row }>(`/api/crm/properties/${dup.rowId}`, { method: 'PATCH', body })
    sending.current = false
    setBusy('')
    const card = r.ok && r.data.property ? adopt<CrmItem>('property', r.data.property) : null
    if (!card) return setFail(r.status === 404 ? 'הנכס הקיים כבר לא נמצא ב-CRM. אפשר לשמור את הנכס כנכס נפרד.' : `הנכס לא עודכן. ${why(r.status, r.data.error)} כל הפרטים נשארו כאן, אפשר לנסות שוב.`)
    setSaved({ item: card, updated: true })
    setStep('done')
  }

  const openCard = (id: string, fallback?: CrmItem) => {
    const item = crm.find((c) => c.id === id) ?? fallback
    close()
    navigate('/app/crm?v=properties')
    if (item) window.setTimeout(() => greenUi.open({ kind: 'edit', item }), 260)
    else toast('הנכס נמצא בלוח הנכסים')
  }

  // the keyboard stays inside the window
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return
    const modal = box.current?.closest('.modal')
    const all = modal ? [...modal.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), textarea, select, [tabindex="0"]')].filter((el) => el.getClientRects().length) : []
    if (!all.length) return
    const at = document.activeElement
    if (e.shiftKey && (at === all[0] || !modal?.contains(at) || at === modal)) {
      e.preventDefault()
      all[all.length - 1].focus()
    } else if (!e.shiftKey && at === all[all.length - 1]) {
      e.preventDefault()
      all[0].focus()
    }
  }

  const found = PARTS.filter(([k]) => has(form, k))
  const missing = PARTS.filter(([k]) => !has(form, k))
  const price = numOf(form.price)
  const perSqm = pricePerSqm(price, numOf(form.sqm))
  const tags = [form.floor.trim() ? `קומה ${form.floor.trim()}${Number(form.floors) ? ` מתוך ${Number(form.floors)}` : ''}` : '', numOf(form.sqm) ? `${numOf(form.sqm)} מ"ר` : '', form.parking ? (form.parking > 1 ? `${form.parking} חניות` : 'חניה') : '', ...form.extras].filter(Boolean)
  const verdict = useMemo(() => (form.hood.trim() && form.street.trim() ? streetVerdict(form.city.trim(), [form.hood.trim()], form.street.trim()) : 'free'), [form.city, form.hood, form.street, places, hoodsReady]) // eslint-disable-line react-hooks/exhaustive-deps
  const diff = dup && dup.price > 0 && price > 0 ? price - dup.price : 0

  const field = (k: Key | 'floors', label: string, input: React.ReactNode) => (
    <label className={`y2-field${k !== 'floors' && !has(form, k) ? ' is-missing' : ''}${errs[k] ? ' is-bad' : ''}`} data-field={k}>
      <span className="y2-label">{label}</span>
      {input}
      {errs[k] && (
        <span className="y2-err" role="alert" data-err={k}>
          {errs[k]}
        </span>
      )}
    </label>
  )

  return (
    <>
      <button type="button" className="btn btn-ghost y2-open" data-act="yad2-import" onClick={start}>
        <Download aria-hidden />
        ייבוא מיד 2
      </button>
      <Modal open={open} onClose={close} title="ייבוא מיד 2" subtitle={step === 'paste' ? 'מדביקים את המודעה, והנכס נכנס ל-CRM שלך.' : step === 'preview' ? 'בודקים, מתקנים מה שצריך, ושומרים.' : undefined} wide={step === 'preview'}>
        <div className="modal-body y2" ref={box} data-yad2-import data-step={step} onKeyDown={trap}>
          {step === 'paste' && (
            <>
              <h3 className="y2-sr" tabIndex={-1} data-head>
                הדבקת המודעה
              </h3>
              <div className="y2-guide" data-guide>
                <p>
                  <b>1.</b> פותחים את המודעה ביד 2, מסמנים את הטקסט שלה ומעתיקים.
                </p>
                <p>
                  <b>2.</b> מדביקים כאן. אפשר להדביק גם את הקישור, יחד או לחוד.
                </p>
                <pre className="y2-example" dir="rtl" aria-label="דוגמה לטקסט של מודעה">
                  {EXAMPLE}
                </pre>
              </div>
              <button type="button" className="btn btn-gold y2-paste" data-act="paste" onClick={() => void fromClipboard()}>
                <ClipboardPaste aria-hidden />
                הדבק מהלוח
              </button>
              <label className={`y2-field${linkErr ? ' is-bad' : ''}`}>
                <span className="y2-label">קישור למודעה ביד 2 (לא חובה)</span>
                <input
                  className="input ltr"
                  dir="ltr"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={600}
                  placeholder="https://www.yad2.co.il/realestate/item/..."
                  value={link}
                  data-f="link"
                  aria-invalid={!!linkErr}
                  onChange={(e) => {
                    setLink(e.target.value)
                    setLinkErr('')
                  }}
                  onPaste={(e) => {
                    // the words of the ad came with the link: each goes to its own place
                    const got = e.clipboardData.getData('text')
                    if (!/\s/.test(got.trim())) return
                    e.preventDefault()
                    const sp = splitPaste(got)
                    if (sp.link) {
                      setLink(sp.link)
                      setLinkErr('')
                      if (sp.text && !text.trim()) setText(sp.text.slice(0, AD_MAX))
                    } else setText((t) => (t.trim() ? t : got.slice(0, AD_MAX)))
                  }}
                  onBlur={() => link.trim() && good && !good.ok && setLinkErr(good.error)}
                />
                {linkErr ? (
                  <span className="y2-err" role="alert" data-err="link">
                    {linkErr}
                  </span>
                ) : (
                  sourceUrl && (
                    <span className="y2-ok" data-link-ok>
                      <Check aria-hidden />
                      קישור תקין. יישמר כמקור פרטי, רק אצלך.
                    </span>
                  )
                )}
              </label>
              <label className="y2-field">
                <span className="y2-label">
                  טקסט המודעה שהועתק מיד 2
                  <span className="y2-count num">
                    {text.length.toLocaleString('en-US')} / {AD_MAX.toLocaleString('en-US')}
                  </span>
                </span>
                <textarea
                  ref={textBox}
                  className="textarea y2-text"
                  rows={7}
                  maxLength={AD_MAX}
                  placeholder="מדביקים כאן את הטקסט של המודעה"
                  value={text}
                  data-f="text"
                  onChange={(e) => {
                    const v = e.target.value
                    // a link of Yad2 that came inside the text moves to its own field
                    if (!link.trim() && /yad2\.co\.il/i.test(v)) take(v)
                    else {
                      setText(v)
                      setNote('')
                    }
                  }}
                />
              </label>
              {note && (
                <p className="y2-note" role="status" data-y2-note>
                  {note}
                </p>
              )}
              <div className="y2-foot">
                {manual && sourceUrl && !text.trim() && (
                  <button type="button" className="btn btn-ghost" data-act="by-hand" onClick={() => parse(true)}>
                    <PencilLine aria-hidden />
                    למלא ידנית
                  </button>
                )}
                <button type="button" className="btn btn-gold y2-go" data-act="parse" onClick={() => parse()}>
                  <Sparkles aria-hidden />
                  פענוח וצפייה מקדימה
                </button>
              </div>
            </>
          )}

          {step === 'preview' && (
            <>
              <button type="button" className="y2-back" data-act="back" onClick={() => setStep('paste')}>
                <ArrowRight aria-hidden />
                חזרה לטקסט
              </button>

              {dup && (
                <section className="y2-dup" data-dup aria-live="polite">
                  <div className="y2-dup-top">
                    <AlertTriangle aria-hidden />
                    <div>
                      <strong>הנכס הזה כבר נמצא אצלך ב-CRM</strong>
                      <span data-dup-line>
                        {dup.title}
                        {dup.created ? ` · נוסף ב-${day(dup.created)}` : ''}
                      </span>
                      {diff !== 0 && (
                        <b className="y2-diff num" data-dup-diff={diff < 0 ? 'down' : 'up'}>
                          המחיר במודעה {diff < 0 ? 'ירד' : 'עלה'} ב-{Math.abs(diff).toLocaleString('en-US')} ₪
                        </b>
                      )}
                    </div>
                  </div>
                  <div className="y2-dup-acts">
                    <button type="button" className="btn btn-sm" data-act="dup-open" onClick={() => openCard(dup.cardId)}>
                      <FolderOpen aria-hidden />
                      פתח את הנכס הקיים
                    </button>
                    <button type="button" className="btn btn-sm btn-gold" data-act="dup-update" disabled={!!busy} onClick={() => void update()}>
                      {busy === 'update' ? <LoaderCircle className="y2-spin" aria-hidden /> : <RotateCw aria-hidden />}
                      עדכן מחיר ופרטים בנכס הקיים
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost" data-act="dup-keep" disabled={!!busy} onClick={() => void save(true)}>
                      <Plus aria-hidden />
                      שמור בכל זאת כנכס נפרד
                    </button>
                  </div>
                </section>
              )}

              <section className="y2-card" data-summary>
                <span className="y2-eyebrow">
                  <Sparkles aria-hidden />
                  תצוגה מקדימה
                </span>
                <h3 tabIndex={-1} data-head data-title>
                  {headline(form)}
                </h3>
                <div className="y2-price">
                  {price > 0 ? (
                    <>
                      <strong className="num" data-price>
                        {money(price)}
                      </strong>
                      {form.deal === 'rent' && <span>לחודש</span>}
                      {perSqm && form.deal === 'sale' && (
                        <span className="y2-per num" data-per-sqm>
                          {money(perSqm)} למ"ר
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="y2-noprice">המחיר לא זוהה</span>
                  )}
                </div>
                {tags.length > 0 && (
                  <ul className="y2-tags" data-tags>
                    {tags.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                )}
                <div className="y2-meter" data-meter>
                  <div className="y2-meter-top">
                    <span>
                      זוהו <b className="num">{found.length}</b> מתוך <b className="num">{PARTS.length}</b> פרטים
                    </span>
                  </div>
                  <div className="y2-bar" role="progressbar" aria-valuemin={0} aria-valuemax={PARTS.length} aria-valuenow={found.length} aria-label="כמה פרטים זוהו">
                    <i style={{ inlineSize: `${(found.length / PARTS.length) * 100}%` }} />
                  </div>
                  {missing.length > 0 && (
                    <div className="y2-chips" data-missing>
                      {missing.map(([k, label]) => (
                        <button key={k} type="button" className="y2-chip" data-miss={k} onClick={() => focusField(k)}>
                          <Plus aria-hidden />
                          חסר: {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              {phones.length > 0 && (
                <section className="y2-privacy" data-phone-note>
                  <ShieldCheck aria-hidden />
                  <div>
                    <strong>זוהה טלפון בטקסט - הוסר מהתיאור כדי לא להדליף פרטים</strong>
                    {keepPhone ? (
                      <span data-phone-kept>
                        יישמר כטלפון המוכר, פרטי ב-CRM שלך בלבד: <bdi dir="ltr" className="num">{phones[0]}</bdi>
                      </span>
                    ) : (
                      <span>הטלפון לא נשמר בשום מקום, אלא אם בוחרים לשמור אותו.</span>
                    )}
                  </div>
                  <button type="button" className="btn btn-sm" data-act="keep-phone" aria-pressed={keepPhone} onClick={() => setKeepPhone((v) => !v)}>
                    {keepPhone ? 'לא לשמור' : 'שמור בטלפון המוכר הפרטי'}
                  </button>
                </section>
              )}

              <div className="y2-form" data-form>
                <div className="y2-field y2-wide">
                  <span className="y2-label" id="y2-deal">
                    סוג עסקה
                  </span>
                  <div className="y2-seg" role="group" aria-labelledby="y2-deal">
                    {(
                      [
                        ['sale', 'מכירה'],
                        ['rent', 'השכרה'],
                      ] as const
                    ).map(([id, label]) => (
                      <button key={id} type="button" aria-pressed={form.deal === id} data-deal={id} onClick={() => set('deal', id)}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {field('city', 'עיר', <input className="input" list="y2-cities" autoComplete="off" value={form.city} data-f="city" onChange={(e) => set('city', e.target.value)} onBlur={() => set('city', clearMatch(knownCities, form.city) ?? form.city.trim())} />)}
                {field('hood', 'שכונה', <input className="input" list="y2-hoods" autoComplete="off" value={form.hood} data-f="hood" onChange={(e) => set('hood', e.target.value)} onBlur={() => places && set('hood', clearMatch(places.hoods, form.hood) ?? form.hood.trim())} />)}
                {field('street', 'רחוב', <input className="input" list="y2-streets" autoComplete="off" value={form.street} data-f="street" onChange={(e) => set('street', e.target.value)} onBlur={() => places && set('street', clearMatch(places.streets, form.street) ?? form.street.trim())} />)}
                {(verdict === 'bad' || verdict === 'loose') && (
                  <p className="y2-warn y2-wide" role="status" data-street-warn={verdict}>
                    <AlertTriangle aria-hidden />
                    הרחוב {form.street.trim()} לא ממופה לשכונה {form.hood.trim()}. כדאי לאמת את הרחוב או את השכונה לפני השמירה.
                  </p>
                )}
                {field('rooms', 'חדרים', <input className="input num" inputMode="decimal" autoComplete="off" value={form.rooms} data-f="rooms" onChange={(e) => set('rooms', e.target.value)} />)}
                {field('floor', 'קומה', <input className="input num" autoComplete="off" value={form.floor} data-f="floor" onChange={(e) => set('floor', e.target.value)} />)}
                {field('floors', 'מתוך כמה קומות', <input className="input num" inputMode="numeric" autoComplete="off" value={form.floors} data-f="floors" onChange={(e) => set('floors', e.target.value)} />)}
                {field('sqm', 'מ"ר', <input className="input num" inputMode="numeric" autoComplete="off" value={form.sqm} data-f="sqm" onChange={(e) => set('sqm', e.target.value)} />)}
                {field('price', form.deal === 'rent' ? 'מחיר לחודש (₪)' : 'מחיר (₪)', <input className="input num" inputMode="numeric" autoComplete="off" value={form.price ? Number(digits(form.price) || 0).toLocaleString('en-US') : ''} data-f="price" onChange={(e) => set('price', e.target.value.replace(/[^\d-]/g, ''))} />)}
                <div className={`y2-field y2-wide${form.extras.length ? '' : ' is-missing'}`} data-field="extras">
                  <span className="y2-label" id="y2-extras">
                    תוספות
                  </span>
                  <div className="y2-extras" role="group" aria-labelledby="y2-extras">
                    {allExtras.map((x, i) => {
                      const on = form.extras.includes(x)
                      return (
                        <button key={x} type="button" aria-pressed={on} data-extra={x} {...(i === 0 ? { 'data-f': 'extras' } : {})} onClick={() => set('extras', on ? form.extras.filter((e) => e !== x) : [...form.extras, x])}>
                          {on && <Check aria-hidden />}
                          {x}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <label className={`y2-field y2-wide${form.desc.trim() ? '' : ' is-missing'}`} data-field="desc">
                  <span className="y2-label">תיאור הנכס (בלי טלפון ובלי שם של מוכר)</span>
                  <textarea className="textarea" rows={4} maxLength={2000} value={form.desc} data-f="desc" onChange={(e) => set('desc', e.target.value)} />
                </label>
                <datalist id="y2-cities">
                  {knownCities.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <datalist id="y2-hoods">{places?.hoods.slice(0, 400).map((h) => <option key={h} value={h} />)}</datalist>
                <datalist id="y2-streets">{form.street.trim().length >= 2 && places?.streets.filter((s) => s.includes(form.street.trim())).slice(0, 40).map((s) => <option key={s} value={s} />)}</datalist>
              </div>

              <p className="y2-private" data-private-note>
                <ShieldCheck aria-hidden />
                {sourceUrl ? 'הקישור ליד 2 נשמר כמקור פרטי, רק בכרטיס שלך.' : 'לא הודבק קישור, אז הנכס נשמר בלי מקור.'} תמונות מוסיפים משלך, אחרי השמירה.
              </p>

              {fail && (
                <div className="y2-fail" role="alert" data-fail>
                  <AlertTriangle aria-hidden />
                  <span>{fail}</span>
                </div>
              )}
              <div className="y2-foot">
                <button type="button" className="btn btn-gold y2-go" data-act="save" disabled={!!busy} aria-busy={busy === 'save'} onClick={() => void save()}>
                  {busy === 'save' ? <LoaderCircle className="y2-spin" aria-hidden /> : <Check aria-hidden />}
                  {busy === 'save' ? 'שומר...' : fail ? 'לנסות שוב' : 'שמירה ב-CRM'}
                </button>
              </div>
            </>
          )}

          {step === 'done' && saved && (
            <section className="y2-done" data-done>
              <span className="y2-done-mark">
                <Check aria-hidden />
              </span>
              <h3 tabIndex={-1} data-head>
                {saved.updated ? 'הנכס הקיים עודכן' : 'הנכס נשמר ב-CRM שלך'}
              </h3>
              <p data-done-title>{saved.item.title}</p>
              <div className="y2-done-acts">
                <button type="button" className="btn btn-gold" data-act="done-open" onClick={() => openCard(saved.item.id, saved.item)}>
                  <FolderOpen aria-hidden />
                  פתח ב-CRM
                </button>
                <button type="button" className="btn" data-act="done-more" onClick={reset}>
                  <Plus aria-hidden />
                  ייבא נכס נוסף
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  data-act="done-publish"
                  onClick={() => {
                    const item = crm.find((c) => c.id === saved.item.id) ?? saved.item
                    close()
                    onPublish(item)
                  }}
                >
                  <Megaphone aria-hidden />
                  פרסם בקהילה
                </button>
              </div>
              <small>תמונות מוסיפים משלך בכרטיס הנכס. הקישור ליד 2 וטלפון המוכר נשארים פרטיים.</small>
            </section>
          )}
        </div>
      </Modal>
    </>
  )
}

/**
 * On the broker's own property card only: "למודעה ביד 2". The link is checked again here, as it is drawn: only an
 * https link of Yad2 itself becomes a link at all.
 */
export function SourceLink({ item }: { item: CrmItem }) {
  const link = item.sourceUrl ? readYad2Link(item.sourceUrl) : null
  if (!link?.ok && !item.sellerPhone) return null
  return (
    <div className="y2-source" data-source>
      {link?.ok && (
        <a className="y2-source-link" href={link.url} target="_blank" rel="noopener noreferrer" data-act="yad2-ad">
          <ExternalLink aria-hidden />
          למודעה ביד 2
        </a>
      )}
      {item.sellerPhone && (
        <span className="y2-source-phone" data-seller-phone>
          טלפון המוכר (פרטי): <bdi dir="ltr" className="num">{item.sellerPhone}</bdi>
        </span>
      )}
    </div>
  )
}
