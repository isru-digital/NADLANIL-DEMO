import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, Camera, Check, ClipboardPaste, Download, ExternalLink, FolderOpen, Info, Link2, LoaderCircle, PencilLine, Plus, RotateCw, ShieldCheck, Sparkles, X } from 'lucide-react'
import { propPriceShort } from '../data/demo'
import type { CrmItem } from '../data/demo'
import { Modal } from '../components/ui'
import { useStore } from '../store'
import { call } from '../auth/session'
import { AD_MAX, parseYad2, pricePerSqm, readAdLink, splitPaste } from '../green/yad2'
import type { AdLink } from '../green/yad2'
import { allExtras, extraWords, knownCities } from '../green/whatsapp'
import { cardToItem, emptyDraft } from '../green/PropertyFields'
import { greenUi } from '../green/ui'
import { closestKind } from '../config/propertyTypes'
import { clearMatch, hasPlaces, loadHoodStreets, loadPlaces, streetVerdict, streetsLocked } from '../config/places'
import type { CityPlaces } from '../config/places'
import { adopt, onServer } from './serverCrm'
import type { Row } from './serverCrm'
import { propertyBody } from './serverRows'
import { useAddPhotos } from './addPhotos'
import { BUSY_WORDS } from '../green/photoUpload'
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
/** how many details of a property were read, the description aside: free words alone are not an ad */
const details = (b: Brought) => PARTS.filter(([k]) => k !== 'desc' && has(b.form, k)).length
type GoodLink = Extract<AdLink, { ok: true }>

/** Prompt 98: what the server brings from the ad behind a link: facts of the property only (never the advertiser, never a picture) */
type FetchedAd = { deal_type: 'sale' | 'rent'; category: 'home' | 'business'; property_type: string; city_name: string; neighborhood_name: string; street_name: string; rooms: number | null; sqm: number | null; price: number | null; floor: string; total_floors: number | null; parking: number | null; features: string[]; description: string }
type FetchReply = { ok?: boolean; reason?: string; error?: string; diag?: string; source_url?: string; ad?: FetchedAd; text?: string; duplicate?: Row | null }
/** the second source of details: the ad the server read. What the CRM has no switch for is kept as a line of the description. */
function fromAd(a: FetchedAd): Brought {
  const group = a.category === 'business' ? 'business' : 'home'
  const features = Array.isArray(a.features) ? a.features.filter((f) => typeof f === 'string') : []
  const other = features.filter((f) => !extraWords.some(([re]) => re.test(f)))
  return {
    form: {
      deal: a.deal_type === 'rent' ? 'rent' : 'sale',
      category: group,
      ptype: closestKind(group, a.property_type),
      city: clearMatch(knownCities, a.city_name ?? '') ?? (a.city_name ?? ''),
      hood: a.neighborhood_name ?? '',
      street: a.street_name ?? '',
      houseNo: '',
      rooms: a.rooms ? String(a.rooms) : '',
      floor: a.floor ?? '',
      floors: a.total_floors ? String(a.total_floors) : '',
      sqm: a.sqm ? String(a.sqm) : '',
      price: a.price ? String(a.price) : '',
      parking: a.parking === null || a.parking === undefined ? null : Math.min(a.parking, 3),
      renewal: false,
      extras: extraWords.filter(([re, label]) => label !== 'חניה' && features.some((f) => re.test(f))).map(([, label]) => label),
      desc: [a.description ?? '', other.length ? `עוד בנכס: ${other.join(', ')}` : ''].filter(Boolean).join('\n').slice(0, 2000),
    },
    phones: [],
  }
}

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

/** prompt 100: the saved property in one line, only what it has: "דירה · נווה שאנן, חיפה · ₪1.69M" */
const summaryOf = (it: CrmItem) => [it.ptype, [it.neighborhood, it.city].filter(Boolean).join(', '), it.price > 0 ? propPriceShort(it) : ''].filter(Boolean)

export default function Yad2Import() {
  const { crm, addCrm, updateCrm, toast } = useStore()
  const photos = useAddPhotos({ inline: true })
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<'paste' | 'link' | 'fetch' | 'preview' | 'done'>('paste')
  const [link, setLink] = useState('')
  const [text, setText] = useState('')

  const [note, setNote] = useState('')
  const [form, setForm] = useState<Form>(EMPTY)
  const [phones, setPhones] = useState<string[]>([])
  const [keepPhone, setKeepPhone] = useState(false)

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
  const timer = useRef(0)
  const pasted = useRef(false)
  const wantField = useRef(false)
  // prompt 98: the one asking of the server that is on its way, and its number (a late answer of an older one is dropped)
  const pullCtl = useRef<AbortController | null>(null)
  const pullSeq = useRef(0)
  // prompt 100: the ad that is being asked for right now ('' = none), so that one paste is one asking (each costs money)
  const pulling = useRef('')
  // the clipboard is being read: a second tap on the button meanwhile does nothing
  const reading = useRef(false)
  const [pullNote, setPullNote] = useState('')
  // prompt 99: the short code of the server for a bringing that failed (BD-402, BD-TIMEOUT...), for a quiet line
  const [pullCode, setPullCode] = useState('')
  const stopPull = useCallback(() => {
    pullSeq.current++
    pullCtl.current?.abort()
    pullCtl.current = null
    pulling.current = ''
  }, [])

  // the link that was taken from what was pasted, already in its clean form ('' = none)
  const src = useMemo(() => (link ? readAdLink(link) : null), [link])
  const sourceUrl = src?.ok ? src.url : undefined
  const shown = sourceUrl ? sourceUrl.replace(/^https:\/\/www\./, '') : ''

  const reset = useCallback(() => {
    window.clearTimeout(timer.current)
    stopPull()
    setPullNote('')
    setStep('paste')
    setLink('')
    setText('')
    setNote('')
    setForm(EMPTY)
    setPhones([])
    setKeepPhone(false)
    setErrs({})
    setDup(null)
    setBusy('')
    setFail('')
    setSaved(null)
    sending.current = false
    pasted.current = false
    wantField.current = false
  }, [stopPull])
  const close = useCallback(() => setOpen(false), [])
  /** Prompt 100: out of the window. After a save ("אולי אחר כך", X, Escape, a press outside) the saved card is shown. */
  const leave = useCallback(() => {
    setOpen(false)
    if (saved) navigate(`/app/crm?v=properties&p=${encodeURIComponent(saved.item.id)}`, { replace: true })
  }, [saved, navigate])
  const leaveNow = useRef(leave)
  leaveNow.current = leave
  /** the photos are on: on to the property. When some did not reach the server the screen stays, with "לנסות שוב" */
  const addNow = (work: Promise<{ added: number; left: number }>) => {
    const on = saved
    void work.then((r) => r.added > 0 && !r.left && doneNow.current === on && leaveNow.current())
  }
  // which finish screen is in front right now: photos that end after it was left do not move the broker anywhere
  const doneNow = useRef<typeof saved>(null)
  useEffect(() => {
    doneNow.current = open ? saved : null
    return () => {
      doneNow.current = null
    }
  }, [open, saved])
  const start = () => {
    reset()
    setOpen(true)
  }

  // each screen starts at its top, with the keyboard on its heading
  useEffect(() => {
    if (!open) return
    const id = window.requestAnimationFrame(() => {
      box.current?.closest('.modal')?.scrollTo({ top: 0 })
      if (wantField.current && textBox.current) {
        wantField.current = false
        textBox.current.focus({ preventScroll: true })
        return
      }
      box.current?.querySelector<HTMLElement>('[data-head]')?.focus({ preventScroll: true })
    })
    return () => window.cancelAnimationFrame(id)
  }, [open, step])

  // the smart box grows with what is in it, up to a height that leaves the screen readable
  useEffect(() => {
    const el = textBox.current
    if (!el || step !== 'paste') return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, 280)}px`
  }, [text, step, open])
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      stopPull()
    },
    [stopPull],
  )
  // the window was closed: nothing is read later, and an asking on its way is dropped
  useEffect(() => {
    if (open) return
    window.clearTimeout(timer.current)
    stopPull()
  }, [open, stopPull])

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

  /** from the paste screen (or the card of a lone link) to the preview */
  const toPreview = (got: Brought) => {
    window.clearTimeout(timer.current)
    stopPull()
    setPullNote('')
    setForm(got.form)
    setPhones(got.phones)
    setKeepPhone(false)
    setErrs({})
    setFail('')
    setNote('')
    setStep('preview')
  }

  const findDup = async (l: GoodLink) => {
    if (onServer) {
      const r = await call<{ duplicate: Row | null }>('/api/crm/yad2/check', { method: 'POST', body: { url: l.url } })
      // with no answer nothing is said now: the save itself asks the server again
      if (r.ok && r.data.duplicate) setDup(dupOfRow(r.data.duplicate))
      return
    }
    const mine = crm.find((c) => {
      const o = c.kind === 'property' && c.sourceUrl ? readAdLink(c.sourceUrl) : null
      return !!o && o.ok && o.externalId === l.externalId
    })
    if (mine) setDup({ cardId: mine.id, rowId: null, title: mine.title, price: mine.price, created: /^n\d{13}$/.test(mine.id) ? Number(mine.id.slice(1)) : null })
  }

  /**
   * Prompt 98: a signed-in broker pasted a link alone. The server is asked for the details of the ad; while it works
   * a calm screen is shown. Any answer that is not an ad (no key, the ad is gone, the broker already holds it, the
   * limit of the hour, no connection) lands on the card of a lone link, exactly as before.
   */
  const pull = async (l: GoodLink, force = false) => {
    // the same ad is already on its way: it is not asked for (and paid for) twice
    if (pulling.current === l.url) return
    stopPull()
    pulling.current = l.url
    const seq = pullSeq.current
    const ctl = new AbortController()
    pullCtl.current = ctl
    setPullNote('')
    setPullCode('')
    setStep('fetch')
    const r = await call<FetchReply>('/api/crm/properties/yad2-fetch', { method: 'POST', body: { url: l.url, ...(force ? { force: true } : {}) }, signal: ctl.signal })
    // a newer paste, a cancel or a closed window came first: this answer changes nothing
    if (seq !== pullSeq.current) return
    pullCtl.current = null
    pulling.current = ''
    const d = r.data
    if (d.duplicate) setDup(dupOfRow(d.duplicate))
    if (r.ok && d.ok) {
      // a short link that led to the full ad: the full link is the source
      const end = d.source_url ? readAdLink(d.source_url) : null
      if (end?.ok) setLink(end.url)
      const got = d.ad ? fromAd(d.ad) : typeof d.text === 'string' ? bring(d.text) : null
      // the words of a whole page are not a description: only its details are taken
      if (got && !d.ad) got.form.desc = ''
      if (got && details(got) > 0) return toPreview(got)
    }
    setPullNote(d.reason === 'rate' && typeof d.error === 'string' ? d.error : '')
    setPullCode(typeof d.diag === 'string' && /^BD-[A-Z0-9-]{1,20}$/.test(d.diag) ? d.diag : '')
    setStep('link')
  }

  /**
   * Prompt 97: the one smart box. What was pasted or typed is read and goes to its place by itself:
   *   - words of an ad (with or without a link of Yad2 inside them): the link is kept, the rest is read -> the preview
   *   - a link of Yad2 alone: a calm card with the two ways on
   *   - neither: a soft line under the box, which stays open
   * true = the paste screen was left.
   */
  const route = (raw: string, wasPasted: boolean): boolean => {
    window.clearTimeout(timer.current)
    const cut = raw.slice(0, AD_MAX + 600)
    const sp = splitPaste(cut)
    const lk = sp.link ? readAdLink(sp.link) : null
    const got = bring(sp.text.slice(0, AD_MAX))
    if (lk?.ok && lk.url !== link) {
      setLink(lk.url)
      setDup(null)
      void findDup(lk)
    }
    if (details(got) > 0) {
      toPreview(got)
      return true
    }
    if (lk?.ok) {
      setText('')
      setNote('')
      // prompt 98: a signed-in broker's link is read by the server; a visitor's goes straight to the card
      if (onServer) void pull(lk)
      else setStep('link')
      return true
    }
    if (wasPasted) setText(cut.slice(0, AD_MAX))
    if (wasPasted || cut.trim().length >= 12)
      setNote(lk ? 'זה קישור של יד 2, אבל לא של מודעה אחת. פותחים את המודעה עצמה ומעתיקים את הקישור שלה.' : link ? 'לא זיהינו כאן פרטי נכס. אפשר להדביק שוב, או לעבור למילוי ידני מהיר.' : 'לא זיהינו כאן פרטי נכס. מדביקים את הטקסט של המודעה, או את הקישור שלה.')
    return false
  }

  /** the box itself: a paste is read at once, typing after a short rest */
  const typed = (v: string) => {
    stopPull()
    setText(v)
    setNote('')
    window.clearTimeout(timer.current)
    if (pasted.current) {
      pasted.current = false
      route(v, true)
      return
    }
    if (!v.trim()) return
    // a whole ad that was typed or dictated moves on quickly; a line or two waits a little longer, not to cut a thought
    const whole = details(bring(splitPaste(v).text)) >= 3
    timer.current = window.setTimeout(() => route(v, false), whole ? 350 : 1250)
  }

  /**
   * What is on the clipboard, or null when a reading is already under way. Two quick taps on "הדבק מהלוח" used to read
   * it twice, and each reading sent its own asking to the server (prompt 100).
   */
  const readClip = async (): Promise<string | null> => {
    if (reading.current) return null
    reading.current = true
    try {
      return await navigator.clipboard.readText()
    } finally {
      reading.current = false
    }
  }

  const fromClipboard = async () => {
    let got: string | null = ''
    try {
      got = await readClip()
    } catch {
      // no permission in this browser: said softly, and the box is ready for a paste by hand
      setNote('הדפדפן לא נתן לקרוא מהלוח. הדביקו ישירות בתיבה למטה, בלחיצה ארוכה עליה.')
      textBox.current?.focus()
      return
    }
    if (got === null) return
    if (!got.trim()) {
      setNote('הלוח ריק. מעתיקים את המודעה ביד 2, ואז מדביקים כאן.')
      textBox.current?.focus()
      return
    }
    route(got, true)
  }

  /** "הדבקת פרטי המודעה", on the card of a lone link: the link that was taken stays */
  const addDetails = async () => {
    let got: string | null = ''
    try {
      got = await readClip()
    } catch {
      got = ''
    }
    if (got === null) return
    if (got.trim() && details(bring(splitPaste(got).text)) > 0) {
      route(got, true)
      return
    }
    setText('')
    setNote('הדביקו כאן את פרטי המודעה. הקישור כבר נקלט.')
    wantField.current = true
    setStep('paste')
  }
  /** "מילוי ידני מהיר": straight to the form, with the link already on it */
  const byHand = () => toPreview({ form: EMPTY, phones: [] })
  const dropLink = () => {
    setLink('')
    setDup(null)
    setNote('')
    textBox.current?.focus()
  }
  /** "הדבקה מחדש": back to an empty smart box, the window stays open */
  const repaste = () => {
    window.clearTimeout(timer.current)
    stopPull()
    setPullNote('')
    setText('')
    setLink('')
    setDup(null)
    setNote('')
    setForm(EMPTY)
    setPhones([])
    setKeepPhone(false)
    setErrs({})
    setFail('')
    wantField.current = true
    setStep('paste')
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
  const tags = [form.floor.trim() ? `קומה ${form.floor.trim()}${Number(form.floors) ? ` מתוך ${Number(form.floors)}` : ''}` : '', numOf(form.sqm) ? `${numOf(form.sqm)} מ"ר` : '', form.parking ? (form.parking > 1 ? `${form.parking} חניות` : 'חניה') : '', ...form.extras].filter((t, i, all) => !!t && all.indexOf(t) === i)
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
      <Modal open={open} onClose={leave} title="ייבוא מיד 2" subtitle={step === 'paste' ? 'מדביקים מודעה, והנכס נכנס ל-CRM שלך.' : step === 'preview' ? 'בודקים, מתקנים מה שצריך, ושומרים.' : undefined} wide={step === 'preview'}>
        <div className="modal-body y2" ref={box} data-yad2-import data-step={step} onKeyDown={trap}>
          {step === 'paste' && (
            <>
              <h3 className="y2-sr" tabIndex={-1} data-head>
                הדבקת המודעה
              </h3>
              <button type="button" className="btn btn-gold y2-paste" data-act="paste" onClick={() => void fromClipboard()}>
                <ClipboardPaste aria-hidden />
                הדבק מהלוח
              </button>
              {sourceUrl && (
                <div className="y2-kept" data-link-kept>
                  <Link2 aria-hidden />
                  <span>
                    הקישור נקלט
                    <bdi dir="ltr" className="num">
                      {shown}
                    </bdi>
                  </span>
                  <button type="button" className="y2-kept-go" data-act="by-hand" onClick={byHand}>
                    מילוי ידני מהיר
                  </button>
                  <button type="button" className="y2-kept-x" data-act="drop-link" aria-label="הסרת הקישור" onClick={dropLink}>
                    <X aria-hidden />
                  </button>
                </div>
              )}
              <label className="y2-field">
                <span className="y2-sr">טקסט או קישור של מודעה מיד 2</span>
                <textarea
                  ref={textBox}
                  className="textarea y2-smart"
                  rows={3}
                  maxLength={AD_MAX}
                  placeholder="או הדביקו כאן טקסט או קישור של מודעה מיד 2"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={text}
                  data-f="text"
                  data-smart
                  aria-describedby={note ? 'y2-note' : undefined}
                  onPaste={() => {
                    pasted.current = true
                    window.setTimeout(() => (pasted.current = false), 300)
                  }}
                  onChange={(e) => typed(e.target.value)}
                />
                {text.length > 7000 && (
                  <span className="y2-count" data-count>
                    <bdi dir="ltr" className="num">
                      {text.length.toLocaleString('en-US')} / {AD_MAX.toLocaleString('en-US')}
                    </bdi>
                  </span>
                )}
              </label>
              {note && (
                <p className="y2-hint" role="status" id="y2-note" data-y2-note>
                  <Info aria-hidden />
                  <span>{note}</span>
                </p>
              )}
              <details className="y2-help" data-help>
                <summary>איך מעתיקים מיד 2?</summary>
                <ol>
                  <li>פותחים את המודעה ביד 2.</li>
                  <li>מסמנים את הטקסט שלה ומעתיקים. אפשר להעתיק גם את הקישור, יחד או לחוד.</li>
                  <li>חוזרים לכאן ולוחצים "הדבק מהלוח".</li>
                </ol>
                <pre className="y2-example" dir="rtl" aria-label="דוגמה לטקסט של מודעה">
                  {EXAMPLE}
                </pre>
              </details>
              <p className="y2-private" data-open-note>
                <ShieldCheck aria-hidden />
                שום דבר לא נפתח ביד 2. הקישור וטלפון המוכר נשארים פרטיים, רק אצלך.
              </p>
            </>
          )}

          {step === 'fetch' && (
            <section className="y2-linkcard y2-fetch" data-fetching aria-live="polite">
              <span className="y2-linkmark">
                <LoaderCircle className="y2-spin" aria-hidden />
              </span>
              <h3 tabIndex={-1} data-head role="status">
                מושך פרטי מודעה מיד 2...
              </h3>
              {shown && (
                <bdi dir="ltr" className="num y2-url" data-link-url>
                  {shown}
                </bdi>
              )}
              <p>זה יכול לקחת 15-30 שניות...</p>
              <div className="y2-link-acts y2-one">
                <button type="button" className="btn" data-act="by-hand" onClick={byHand}>
                  <PencilLine aria-hidden />
                  מעבר למילוי ידני
                </button>
              </div>
              <button
                type="button"
                className="y2-back"
                data-act="cancel-fetch"
                onClick={() => {
                  stopPull()
                  setStep('link')
                }}
              >
                <X aria-hidden />
                ביטול
              </button>
            </section>
          )}

          {step === 'link' && sourceUrl && (
            <section className="y2-linkcard" data-link-card>
              <span className="y2-linkmark">
                <Link2 aria-hidden />
              </span>
              <h3 tabIndex={-1} data-head>
                קלטנו את הקישור ושמרנו אותו כמקור פרטי
              </h3>
              <bdi dir="ltr" className="num y2-url" data-link-url>
                {shown}
              </bdi>
              <p>בקישור עצמו אין את פרטי הנכס. נשאר רק להוסיף אותם.</p>
              {dup && (
                <div className="y2-dup" data-dup aria-live="polite">
                  <div className="y2-dup-top">
                    <AlertTriangle aria-hidden />
                    <div>
                      <strong>הקישור הזה כבר נמצא אצלך ב-CRM</strong>
                      <span data-dup-line>
                        {dup.title}
                        {dup.created ? ` · נוסף ב-${day(dup.created)}` : ''}
                      </span>
                    </div>
                  </div>
                  <div className="y2-dup-acts">
                    <button type="button" className="btn btn-sm" data-act="dup-open" onClick={() => openCard(dup.cardId)}>
                      <FolderOpen aria-hidden />
                      פתח את הנכס הקיים
                    </button>
                    {onServer && src?.ok && (
                      <button type="button" className="btn btn-sm btn-ghost" data-act="fetch-force" onClick={() => void pull(src, true)}>
                        <Download aria-hidden />
                        למשוך את הפרטים בכל זאת
                      </button>
                    )}
                  </div>
                </div>
              )}
              {pullNote && (
                <p className="y2-hint" role="status" data-pull-note>
                  <Info aria-hidden />
                  <span>{pullNote}</span>
                </p>
              )}
              <div className="y2-link-acts">
                <button type="button" className="btn btn-gold" data-act="add-details" onClick={() => void addDetails()}>
                  <ClipboardPaste aria-hidden />
                  הדבקת פרטי המודעה
                </button>
                <button type="button" className="btn" data-act="by-hand" onClick={byHand}>
                  <PencilLine aria-hidden />
                  מילוי ידני מהיר
                </button>
              </div>
              <button type="button" className="y2-back" data-act="repaste" onClick={repaste}>
                <RotateCw aria-hidden />
                הדבקה מחדש
              </button>
              {pullCode && (
                <p className="y2-diag" data-diag>
                  קוד: <bdi dir="ltr">{pullCode}</bdi>
                </p>
              )}
            </section>
          )}

          {step === 'preview' && (
            <>
              <button type="button" className="y2-back" data-act="repaste" onClick={repaste}>
                <ClipboardPaste aria-hidden />
                הדבקה מחדש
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
                <div className="y2-card-top">
                  <span className="y2-eyebrow">
                    <Sparkles aria-hidden />
                    תצוגה מקדימה
                  </span>
                  {sourceUrl && (
                    <span className="y2-badge" data-source-badge>
                      מיובא מיד 2
                    </span>
                  )}
                </div>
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
                  {found.length > 0 && (
                    <ul className="y2-found" data-found aria-label="מה זוהה">
                      {found.map(([k, label]) => (
                        <li key={k} data-found-k={k}>
                          <Check aria-hidden />
                          {label}
                        </li>
                      ))}
                    </ul>
                  )}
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
              {saved.item.sourceUrl && (
                <span className="y2-badge" data-done-badge>
                  מיובא מיד 2
                </span>
              )}
              <h3 tabIndex={-1} data-head>
                {saved.updated ? 'הנכס הקיים עודכן!' : 'הנכס נמשך ונשמר!'}
              </h3>
              <p className="y2-done-sum" data-done-title>
                {summaryOf(saved.item).map((part) => (
                  <span key={part}>{part}</span>
                ))}
              </p>
              <p className="y2-done-why">כדי שהנכס ייראה מושלם ב-CRM ובקהילה, כדאי להוסיף עכשיו תמונות משלך.</p>
              <div className="y2-done-acts">
                {/* the file input itself lies over the whole button, so the tap lands on it and the picker of the phone
                    opens straight from the tap (Safari on an iPhone refuses one that is opened later, from code) */}
                <label className={`btn btn-gold y2-done-add${photos.busy ? ' is-busy' : ''}`} data-act="done-photos">
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={photos.busy}
                    data-f="done-photos"
                    onChange={(e) => {
                      const files = [...(e.target.files ?? [])]
                      e.target.value = ''
                      addNow(photos.add(saved.item, files))
                    }}
                  />
                  {photos.busy ? <LoaderCircle className="y2-spin" aria-hidden /> : <Camera aria-hidden />}
                  <span role="status">{photos.busy ? BUSY_WORDS : 'העלאת תמונות לנכס'}</span>
                </label>
                {photos.failed && !photos.busy && (
                  <div className="y2-done-bad" role="alert" data-err="done-photos">
                    <p className="y2-err">{photos.failed.why} הנכס עצמו שמור.</p>
                    <button type="button" className="btn btn-ghost" data-act="done-retry" onClick={() => addNow(photos.retry())}>
                      <RotateCw aria-hidden /> לנסות שוב
                    </button>
                  </div>
                )}
                <button type="button" className="btn btn-ghost y2-done-later" data-act="done-open" onClick={leave}>
                  אולי אחר כך
                </button>
              </div>
            </section>
          )}
        </div>
      </Modal>
    </>
  )
}

/** Prompt 99: "מיובא מיד 2", at the top of the broker's own property card, for a property that came from an ad there. */
export function SourceMark({ item }: { item: CrmItem }) {
  if (!item.sourceUrl || !readAdLink(item.sourceUrl).ok) return null
  return (
    <span className="y2-badge y2-badge-card" data-source-badge>
      מיובא מיד 2
    </span>
  )
}

/**
 * On the broker's own property card only: "למודעה ביד 2". The link is checked again here, as it is drawn: only an
 * https link of Yad2 itself becomes a link at all.
 */
export function SourceLink({ item }: { item: CrmItem }) {
  const link = item.sourceUrl ? readAdLink(item.sourceUrl) : null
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
