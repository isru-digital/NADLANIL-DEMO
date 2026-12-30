import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { ArrowUp, Check, EyeOff, Tag } from 'lucide-react'
import { live, repriceCard } from '../community/live'
import { PRICE_TYPED_MAX, priceCaret, priceGroups } from '../config/coop'
import { dealOf } from '../config/deal'
import { rentLimitText, rentTooHigh } from '../config/priceLimits'
import { propPriceShort } from '../data/demo'
import type { CommunityItem, CrmItem } from '../data/demo'
import { postsOfCard, useStore } from '../store'
import { postFollows } from './editProperty'
import '../styles/property-panel.css'

/**
 * Prompt 103: "עדכון מחיר", in one small window: the price now, the new one, and what it does to the post. A property
 * that is in the community goes up to the top of the feed with the tag "עדכון מחיר"; one that is not only changes in
 * the CRM. In the demo it all stays in this browser; for a signed-in broker the server does it (server/src/crm.js).
 */

/** a sum as it is typed or pasted ("2,450,000", "2 450 000 ₪"): a whole number above 0, or what is wrong with it */
export function readPrice(text: string): { price: number } | { error: string } {
  // spaces of every kind, commas, the shekel, and the marks of direction a paste from a message brings along
  const t = text.replace(/[\s,₪\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
  if (!t) return { error: 'כותבים מחיר חדש.' }
  if (!/^\d+$/.test(t)) return { error: 'המחיר צריך להיות מספר שלם, בלי נקודה ובלי אותיות.' }
  const price = Number(t)
  if (price <= 0) return { error: 'המחיר צריך להיות גדול מ-0.' }
  if (price > PRICE_TYPED_MAX) return { error: 'המחיר גבוה מדי. בודקים שלא נוספה ספרה.' }
  return { price }
}

/** the post of this property that is up in the community now */
export const postOfCard = (items: CommunityItem[], id: string) => postsOfCard(items, id).find((p) => p.post.property)?.post

/** the small button beside the price, on the card and in the details */
export function PriceButton({ item, onOpen }: { item: CrmItem; onOpen: () => void }) {
  return (
    <button
      type="button"
      className="pu-btn"
      aria-haspopup="dialog"
      aria-label={`עדכון מחיר, ${item.title}`}
      data-act="update-price"
      onClick={(e) => {
        // the card under it opens the details: this press is not for it
        e.stopPropagation()
        onOpen()
      }}
    >
      <Tag aria-hidden />
      עדכון מחיר
    </button>
  )
}

export function PriceForm({ item, onDone, onCancel }: { item: CrmItem; onDone: () => void; onCancel: () => void }) {
  const { items, updateCrm, toast } = useStore()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  const post = postOfCard(items, item.id)
  const hidden = post?.property?.showPrice === false
  const rent = dealOf(item) === 'rent'
  // prompt 111: the ceiling of a monthly rent, said as it is typed; the button is off while it shows
  const group = item.category && item.category !== 'home' ? 'business' : 'home'
  const typed = readPrice(text)
  const rentNote = rent && 'price' in typed && rentTooHigh('rent', group, typed.price) ? rentLimitText(group) : ''

  // the window takes the focus as it opens; a moment later it goes to the one field there is to fill
  useEffect(() => {
    const t = window.setTimeout(() => box.current?.focus({ preventScroll: true }), 60)
    return () => window.clearTimeout(t)
  }, [])
  useEffect(() => {
    if (caret.current === null || !box.current) return
    box.current.setSelectionRange(caret.current, caret.current)
    caret.current = null
  })

  const type = (e: ChangeEvent<HTMLInputElement>) => {
    const el = e.target
    const read = readPrice(el.value)
    setError('')
    // a clean sum is grouped while it is typed; anything else stays as it was written, for the broker to see
    if (!('price' in read)) return setText(el.value)
    const shown = priceGroups(read.price)
    caret.current = priceCaret(shown, el.value.slice(0, el.selectionStart ?? el.value.length).replace(/\D/g, '').length)
    setText(shown)
  }
  const refuse = (why: string) => {
    setError(why)
    box.current?.focus()
  }
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const read = readPrice(text)
    if (!('price' in read)) return refuse(read.error)
    if (rentNote) return
    if (read.price === Math.round(item.price)) return refuse('זה כבר המחיר של הנכס. כותבים מחיר אחר.')
    if (live) {
      setBusy(true)
      const bad = await repriceCard(item.id, read.price)
      setBusy(false)
      if (bad) return refuse(`המחיר לא עודכן. ${bad}`)
    } else {
      const patch = { price: read.price }
      updateCrm(item.id, { ...patch, updated: 'עודכן עכשיו' }, postFollows(item, patch))
    }
    toast(post ? 'המחיר עודכן והפוסט הוקפץ לראש הפיד' : 'המחיר עודכן ב-CRM')
    onDone()
  }

  return (
    <form className="modal-body pu" onSubmit={(e) => void save(e)} noValidate data-price-window={item.id}>
      <dl className="pu-now">
        <dt>המחיר הנוכחי</dt>
        <dd className="num" data-price-now>
          {item.price > 0 ? propPriceShort(item) : 'לא נקבע מחיר'}
        </dd>
      </dl>
      <div className="field">
        <label className="field-label" htmlFor="pu-new">
          {rent ? 'שכירות חדשה לחודש' : 'מחיר חדש'}
        </label>
        <span className={`mny pu-field${error || rentNote ? ' is-wrong' : ''}`}>
          <input
            ref={box}
            id="pu-new"
            className="mny-in num"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            value={text}
            onChange={type}
            aria-invalid={!!error || !!rentNote}
            aria-describedby={error || rentNote ? 'pu-err' : undefined}
            data-f="new-price"
          />
          <span className="mny-cur" aria-hidden>
            ₪
          </span>
        </span>
        {(error || rentNote) && (
          <p className="pf-err pu-err" id="pu-err" role="alert" data-err={rentNote ? 'rent-price' : 'price'}>
            {rentNote || error}
          </p>
        )}
      </div>
      {post && (
        <p className="pu-note" data-note="lift">
          <ArrowUp aria-hidden />
          <span>הפוסט בקהילה יעודכן ויוקפץ לראש הפיד עם תגית "עדכון מחיר".</span>
        </p>
      )}
      {hidden && (
        <p className="pu-note" data-note="hidden">
          <EyeOff aria-hidden />
          <span>המחיר מוסתר בפוסט, והוא יישאר מוסתר.</span>
        </p>
      )}
      <div className="pu-foot">
        <button type="submit" className="btn cf-safe" disabled={busy || !!rentNote} data-act="save-price">
          {busy ? <span className="pu-spin" aria-hidden /> : <Check aria-hidden />}
          {busy ? 'מעדכן...' : 'עדכון המחיר'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel} data-act="cancel-price">
          ביטול
        </button>
      </div>
    </form>
  )
}
