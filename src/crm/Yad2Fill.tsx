import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowRight, ClipboardPaste, Download, LoaderCircle, ShieldCheck, X } from 'lucide-react'
import { AD_MAX, readAdLink, splitPaste } from '../green/yad2'
import { onServer } from './serverCrm'
import { askAd, bring, broughtOf, details, diagOf } from './yad2Pull'
import type { Brought } from './yad2Pull'
import '../styles/yad2-import.css'
import '../styles/yad2-fill.css'

/**
 * Prompt 107: "ייבוא מיד 2" inside the form that publishes a property from the community's feed. The same bringing
 * as the CRM's own import (yad2Pull.ts): a link is read by the server, pasted words are read in this browser. What
 * was brought is handed to the form (`onFill`), which fills its own fields; nothing is saved from here.
 *
 *   - One press is one asking of the server (each costs money): the button is off while it works, and a second
 *     press, or Enter, during that time does nothing.
 *   - Anything that goes wrong is said under the box. The form behind is never touched by a failure.
 *   - No picture is taken from the ad, and a phone number in pasted words goes nowhere.
 */
export function Yad2Open({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" className="ga-from-wa" onClick={onOpen} data-act="from-yad2">
      <Download aria-hidden /> ייבוא מיד 2
    </button>
  )
}

type Dup = { title: string }
const FAIL = 'לא הצלחנו למשוך את פרטי המודעה. אפשר לנסות שוב, להדביק כאן את הטקסט של המודעה, או למלא ידנית.'

export default function Yad2Fill({ onFill, onBack }: { onFill: (got: Brought, sourceUrl: string | undefined) => void; onBack: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [code, setCode] = useState('')
  const [dup, setDup] = useState<Dup | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  // the one asking that is on its way: a second press meanwhile does nothing, and a late answer of a cancelled one is dropped
  const ctl = useRef<AbortController | null>(null)
  const seq = useRef(0)
  const working = useRef(false)

  const stop = useCallback(() => {
    seq.current++
    ctl.current?.abort()
    ctl.current = null
    working.current = false
    setBusy(false)
  }, [])
  useEffect(() => {
    box.current?.focus({ preventScroll: true })
    return () => {
      seq.current++
      ctl.current?.abort()
    }
  }, [])

  const say = (why: string, diag = '') => {
    setErr(why)
    setCode(diag)
    window.requestAnimationFrame(() => box.current?.focus({ preventScroll: true }))
  }

  const pull = async (url: string, force: boolean) => {
    if (working.current) return
    working.current = true
    const mine = ++seq.current
    const c = new AbortController()
    ctl.current = c
    setBusy(true)
    setErr('')
    setCode('')
    setDup(null)
    const r = await askAd(url, force, c.signal)
    if (mine !== seq.current) return
    ctl.current = null
    working.current = false
    setBusy(false)
    const d = r.data
    if (r.ok && d.ok) {
      const got = broughtOf(d)
      // a short link that led to the full ad: the full link is the source
      const end = d.source_url ? readAdLink(d.source_url) : null
      if (got) return onFill(got, end?.ok ? end.url : url)
      return say('המודעה נמצאה, אבל לא זיהינו בה פרטים של נכס. אפשר להדביק כאן את הטקסט של המודעה, או למלא ידנית.')
    }
    if (d.reason === 'duplicate' && d.duplicate) return setDup({ title: String(d.duplicate.title ?? '') })
    if (r.status === 0) return say('אין חיבור לשרת. בודקים את החיבור ומנסים שוב.')
    if (r.status === 401 || r.status === 403) return say('ההתחברות הסתיימה. צריך להתחבר שוב, ואז לייבא.')
    if (r.status === 400) return say(typeof d.error === 'string' ? d.error : 'הקישור לא תקין. מדביקים את הקישור של המודעה מיד 2 כמו שהוא.')
    if (d.reason === 'rate' && typeof d.error === 'string') return say(d.error)
    if (d.reason === 'not_found') return say('המודעה לא נמצאה ביד 2. בודקים שהקישור נכון ושהמודעה עדיין מפורסמת.', diagOf(d))
    if (d.reason === 'unavailable') return say('הייבוא מקישור לא זמין כרגע. אפשר להדביק כאן את הטקסט של המודעה, או למלא ידנית.', diagOf(d))
    say(FAIL, diagOf(d))
  }

  const go = (force = false) => {
    if (working.current) return
    const raw = text.slice(0, AD_MAX + 600)
    if (!raw.trim()) return say('מדביקים כאן קישור של מודעה מיד 2, ואז לוחצים על ייבוא.')
    const sp = splitPaste(raw)
    const lk = sp.link ? readAdLink(sp.link) : null
    // the words of an ad were pasted: they are read here, and nothing is asked of the server
    const got = bring(sp.text.slice(0, AD_MAX))
    if (details(got) > 0) return onFill(got, lk?.ok ? lk.url : undefined)
    if (lk?.ok) {
      if (!onServer) return say('ייבוא מקישור עובד אחרי התחברות. בינתיים אפשר להדביק כאן את הטקסט של המודעה, והטופס יתמלא ממנו.')
      return void pull(lk.url, force)
    }
    if (lk) return say('זה קישור של יד 2, אבל לא של מודעה אחת. פותחים את המודעה עצמה ומעתיקים את הקישור שלה.')
    // one word with a dot or "http" in it and no space: somebody pasted a link, and it is not of Yad2
    const one = raw.trim()
    if (!/\s/.test(one) && (/^[a-z][a-z0-9+.-]*:\/\//i.test(one) || /^[\w-]+(\.[\w-]+)+(\/|$)/i.test(one))) return say('זה לא קישור של יד 2. מדביקים קישור של מודעה שמתחיל ב-https://www.yad2.co.il')
    say('לא זיהינו כאן קישור של יד 2 או פרטי נכס. מדביקים את הקישור של המודעה, או את הטקסט שלה.')
  }

  const fromClipboard = async () => {
    if (working.current) return
    try {
      const got = await navigator.clipboard.readText()
      if (!got.trim()) return say('הלוח ריק. מעתיקים את הקישור של המודעה ביד 2, ואז מדביקים כאן.')
      setText(got.slice(0, AD_MAX))
      setErr('')
      setCode('')
      setDup(null)
    } catch {
      say('הדפדפן לא נתן לקרוא מהלוח. מדביקים ישירות בתיבה, בלחיצה ארוכה עליה.')
    }
  }

  return (
    <div className="ga-paste y2f" data-panel="yad2" data-yad2-fill aria-busy={busy}>
      <button type="button" className="ga-back" onClick={onBack} data-act="y2-back">
        <ArrowRight aria-hidden /> אחורה
      </button>
      <label className="field">
        <span className="field-label">קישור של מודעה מיד 2</span>
        <textarea
          ref={box}
          className="textarea y2f-box"
          rows={2}
          maxLength={AD_MAX}
          dir="auto"
          value={text}
          readOnly={busy}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="מדביקים כאן את הקישור של המודעה, או את הטקסט שלה"
          aria-invalid={!!err}
          aria-describedby={err ? 'y2f-err' : 'y2f-safe'}
          data-f="y2-link"
          onChange={(e) => {
            setText(e.target.value)
            if (err) setErr('')
            if (code) setCode('')
            if (dup) setDup(null)
          }}
          onKeyDown={(e) => {
            // Enter in a box of one link is "ייבוא"; with Shift it is a new line, for pasted words
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !/\n/.test(text)) {
              e.preventDefault()
              go()
            }
          }}
        />
      </label>
      {err && (
        <p className="y2-fail y2f-err" role="alert" id="y2f-err" data-y2-error>
          <AlertTriangle aria-hidden />
          <span>
            {err} מה שכבר מילאתם בטופס נשאר כמו שהוא.
            {code && (
              <small className="y2f-code" data-diag>
                {' '}
                קוד: <bdi dir="ltr">{code}</bdi>
              </small>
            )}
          </span>
        </p>
      )}
      {dup && (
        <div className="y2-dup y2f-dup" role="status" data-y2-dup>
          <div className="y2-dup-top">
            <AlertTriangle aria-hidden />
            <div>
              <strong>המודעה הזאת כבר נמצאת אצלך ב-CRM</strong>
              {dup.title && <span data-dup-line>{dup.title}</span>}
            </div>
          </div>
          <div className="y2-dup-acts">
            <button type="button" className="btn btn-sm btn-ghost" data-act="y2-force" disabled={busy} onClick={() => go(true)}>
              <Download aria-hidden />
              לייבא בכל זאת
            </button>
          </div>
        </div>
      )}
      <div className="y2f-acts">
        <button type="button" className="btn btn-gold y2f-go" data-act="y2-go" disabled={busy} aria-busy={busy} onClick={() => go()}>
          {busy ? <LoaderCircle className="y2-spin" aria-hidden /> : <Download aria-hidden />}
          <span role="status">{busy ? 'מייבא מיד 2...' : 'ייבוא'}</span>
        </button>
        {busy ? (
          <button type="button" className="btn btn-ghost" data-act="y2-cancel" onClick={stop}>
            <X aria-hidden />
            ביטול
          </button>
        ) : (
          <button type="button" className="btn btn-ghost" data-act="y2-paste" onClick={() => void fromClipboard()}>
            <ClipboardPaste aria-hidden />
            הדבק מהלוח
          </button>
        )}
      </div>
      {busy && (
        <p className="y2f-wait" data-y2-wait>
          זה יכול לקחת 15-30 שניות. הטופס נשאר פתוח, ואפשר לבטל בכל רגע.
        </p>
      )}
      <p className="y2-private" id="y2f-safe" data-open-note>
        <ShieldCheck aria-hidden />
        הקישור נשמר כמקור פרטי, רק אצלך. תמונות וטלפון של מוכר לא נלקחים מהמודעה.
      </p>
    </div>
  )
}
