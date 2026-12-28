import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Copy, Images, LoaderCircle, RotateCw, Share2 } from 'lucide-react'
import type { CommunityItem } from '../data/demo'
import { call } from '../auth/session'
import { Modal } from '../components/ui'
import { WhatsAppIcon } from '../templates/LandingTemplate'
import { live, postIdOf } from './live'
import { buyerMessage, fromItem, waShare, type ShareAnswer, type SharedProperty } from './shareText'
import '../styles/buyer-share.css'

type View = { at: 'loading' } | { at: 'failed'; why: string } | { at: 'ready'; property: SharedProperty; link?: string }

/** The clipboard, and the old way for a browser or a page that may not use it. */
async function copyText(text: string) {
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

/** The pictures as files a phone can hand to WhatsApp. One that cannot be read cleanly is left out, with no error. */
async function photoFiles(urls: string[]) {
  const out: File[] = []
  for (const [i, url] of urls.slice(0, 3).entries()) {
    try {
      const res = await fetch(url, { mode: 'cors', credentials: 'omit' })
      if (!res.ok) continue
      const blob = await res.blob()
      const kind = blob.type.match(/^image\/(jpeg|png|webp)$/)?.[1]
      if (!kind || blob.size > 8_000_000) continue
      out.push(new File([blob], `nadlanup-${i + 1}.${kind === 'jpeg' ? 'jpg' : kind}`, { type: blob.type }))
    } catch {
      // another site that does not let a page read its pictures: the message goes without this one
    }
  }
  return out
}

/**
 * Prompt 90: "שיתוף לקונה" on a property post. The broker gets a message that is ready to be changed, with a link of
 * his own to a page that shows the property in his name. Nothing is sent from here: every one of the three actions
 * only opens WhatsApp or the phone's own sharing window, or copies, and the broker sends by hand.
 * The message is built from the closed list the server gives (never from the post's own words), so a phone or a fee
 * that a broker wrote in a post cannot reach a buyer through it.
 */
export default function BuyerShare({ item, open, onClose }: { item: CommunityItem; open: boolean; onClose: () => void }) {
  const [view, setView] = useState<View>({ at: 'loading' })
  const [text, setText] = useState('')
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no')
  const [said, setSaid] = useState('')
  const files = useRef<File[]>([])
  const [ready, setReady] = useState(0)

  const load = useCallback(() => {
    let on = true
    setSaid('')
    setCopied('no')
    files.current = []
    setReady(0)
    const show = (property: SharedProperty, link?: string) => {
      setText(buyerMessage(property, { link }))
      setView({ at: 'ready', property, link })
      // the pictures are read now, so that the press on "שיתוף" opens the phone's window at once
      void photoFiles(property.photos).then((list) => {
        if (!on) return
        files.current = list
        setReady(list.length)
      })
    }
    if (!live) {
      // the presentation of the demo: nobody is signed in, so no link is made
      const property = fromItem(item)
      if (property) show(property)
      else setView({ at: 'failed', why: 'אפשר לשתף לקונה רק פוסט של נכס.' })
      return () => {
        on = false
      }
    }
    setView({ at: 'loading' })
    void call<ShareAnswer>(`/api/community/posts/${encodeURIComponent(postIdOf(item.id))}/buyer-share`, { method: 'POST' }).then((r) => {
      if (!on) return
      if (r.ok && r.data.token && r.data.property) {
        // the street as the broker reads it on the post, without its number: the server's own cut also takes the "5" of "ה-5 במאי"
        const street = r.data.property.street && fromItem(item)?.street
        return show({ ...r.data.property, street: street || r.data.property.street }, r.data.ogUrl)
      }
      const why =
        r.status === 0
          ? 'אין חיבור לשרת. בדקו את החיבור לאינטרנט ונסו שוב.'
          : r.status === 401 || r.status === 403
            ? 'כדי ליצור קישור אישי צריך להיות מחוברים לחשבון.'
            : r.status === 404
              ? 'הפוסט כבר לא נמצא בקהילה.'
              : (r.data.error ?? 'לא הצלחנו ליצור את הקישור. נסו שוב בעוד רגע.')
      setView({ at: 'failed', why })
    })
    return () => {
      on = false
    }
  }, [item])

  useEffect(() => {
    if (open) return load()
  }, [open, load])

  useEffect(() => {
    if (copied === 'no') return
    const t = window.setTimeout(() => setCopied('no'), copied === 'yes' ? 2200 : 5000)
    return () => window.clearTimeout(t)
  }, [copied])

  const copy = async () => setCopied((await copyText(text)) ? 'yes' : 'failed')

  const share = async () => {
    setSaid('')
    const fallback = async () => setSaid((await copyText(text)) ? 'בדפדפן הזה אין חלון שיתוף. ההודעה והקישור הועתקו, ואפשר להדביק אותם בוואטסאפ.' : 'בדפדפן הזה אין חלון שיתוף. אפשר לסמן את ההודעה ולהעתיק אותה.')
    if (typeof navigator.share !== 'function') return fallback()
    const gone = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError'
    const list = files.current
    try {
      if (list.length && navigator.canShare?.({ files: list })) return await navigator.share({ files: list, text })
      return await navigator.share({ text })
    } catch (e) {
      // the broker closed the phone's window: nothing to say
      if (gone(e)) return
    }
    // the phone refused the pictures: the message and the link alone
    try {
      await navigator.share({ text })
    } catch (e) {
      if (!gone(e)) await fallback()
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="שיתוף לקונה" subtitle="הודעה מוכנה בשם שלך. שום דבר לא נשלח לבד: השליחה היא שלך, מהוואטסאפ שלך.">
      <div className="bshare" data-buyer-share data-state={view.at} dir="rtl">
        {view.at === 'loading' && (
          <p className="bshare-wait" role="status">
            <LoaderCircle aria-hidden />
            מכינים את הקישור האישי שלך...
          </p>
        )}
        {view.at === 'failed' && (
          <div className="bshare-failed" role="alert">
            <p>{view.why}</p>
            {live && (
              <button type="button" className="btn btn-ghost" onClick={load} data-act="share-retry">
                <RotateCw aria-hidden />
                לנסות שוב
              </button>
            )}
          </div>
        )}
        {view.at === 'ready' && (
          <>
            {!view.link && (
              <p className="bshare-demo" data-note="demo">
                זו תצוגת הדגמה. קישור אישי חי נוצר רק בחשבון מחובר של מתווך, ולכן ההודעה כאן בלי קישור.
              </p>
            )}
            <label className="bshare-field" htmlFor="bshare-text">
              <span>ההודעה לקונה</span>
              <textarea id="bshare-text" data-share-text dir="rtl" rows={11} value={text} onChange={(e) => setText(e.target.value)} aria-describedby="bshare-hint" />
            </label>
            <p className="bshare-hint" id="bshare-hint">
              לפני שליחה כדאי לבדוק את הנוסח ולוודא שאין פרטים פנימיים.
            </p>
            {view.property.photos.length === 0 && (
              <p className="bshare-nophoto" data-note="no-photos">
                <Images aria-hidden />
                לנכס זה אין כרגע תמונות שמורות - ההודעה והקישור יישלחו עם כל הפרטים.
              </p>
            )}
            <div className="bshare-acts">
              <a className="btn bshare-wa" href={waShare(text)} target="_blank" rel="noopener noreferrer" data-act="share-wa">
                <WhatsAppIcon />
                שליחה בוואטסאפ
              </a>
              <button type="button" className="btn btn-ghost" onClick={share} data-act="share-photos" data-share-files={ready}>
                <Share2 aria-hidden />
                שיתוף עם תמונות (נייד)
              </button>
              <button type="button" className="btn btn-ghost" onClick={copy} data-act="share-copy" data-copied={copied === 'yes' || undefined}>
                {copied === 'yes' ? <Check aria-hidden /> : <Copy aria-hidden />}
                {copied === 'yes' ? 'הועתק' : 'העתקת הודעה וקישור'}
              </button>
            </div>
            <p className="bshare-said" aria-live="polite" data-share-said>
              {copied === 'yes' ? 'ההודעה והקישור הועתקו.' : copied === 'failed' ? 'ההעתקה לא הצליחה בדפדפן הזה. אפשר לסמן את ההודעה ולהעתיק ידנית.' : said}
            </p>
            <p className="bshare-foot">מומלץ לוודא עמידה בכללי השיתוף וזכויות התמונות.</p>
          </>
        )}
      </div>
    </Modal>
  )
}
