import { useState } from 'react'
import { Check, Pencil, RefreshCw } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../config'
import { cleanDesc } from '../config/propDesc'
import type { CommunityItem } from '../data/demo'
import { useStore } from '../store'
import { greenUi } from '../green/ui'
import { Modal } from '../components/ui'
import { MoneyInput } from '../components/MoneyInput'
import { rentLimitText, rentTooHigh } from '../config/priceLimits'
import { dealOf } from '../config/deal'
import '../styles/post-form.css'
import '../styles/crm-edit.css'
import '../styles/post-edit.css'

/**
 * Prompt 63 (17.12.2026): "עריכה" on what I put in the community, in the feed and on the property's page. Only the
 * broker who wrote the post sees it. A property that came from my CRM opens in its own card's form (prompt 54), so
 * the card, the post and the property's page change together; any other post of mine (a question, a request, a
 * share) opens here, with its words, and saves at once.
 */
export function EditMine({ item, className = '' }: { item: CommunityItem; className?: string }) {
  const { crm } = useStore()
  const [open, setOpen] = useState(false)
  if (item.authorId !== CURRENT_BROKER_ID) return null
  const card = item.property && item.sourceId ? crm.find((c) => c.id === item.sourceId && c.kind === 'property') : undefined
  return (
    <>
      <button
        type="button"
        className={`edit-mine ${className}`.trim()}
        onClick={() => (card ? greenUi.open({ kind: 'edit', item: card }) : setOpen(true))}
        data-act={card ? 'edit-property' : 'edit-post'}
        aria-label={item.property ? 'עריכת הנכס' : 'עריכת הפוסט'}
      >
        <Pencil aria-hidden /> עריכה
      </button>
      {!card && <PostEdit item={item} open={open} onClose={() => setOpen(false)} />}
    </>
  )
}

/** the words of a post of mine (and the price of a property that has no card in my CRM) */
function PostEdit({ item, open, onClose }: { item: CommunityItem; open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title={item.property ? 'עריכת הנכס' : 'עריכת הפוסט'} subtitle="משנים מה שצריך ולוחצים שמירה.">
      {/* the form starts again from the post every time it opens */}
      {open && <PostForm item={item} onClose={onClose} />}
    </Modal>
  )
}

function PostForm({ item, onClose }: { item: CommunityItem; onClose: () => void }) {
  const { editItem, toast } = useStore()
  const usesDesc = !!item.desc || (!!item.property && !item.body)
  const [title, setTitle] = useState(item.title ?? '')
  const [text, setText] = useState((usesDesc ? item.desc : item.body) ?? '')
  const [price, setPrice] = useState(item.property?.price ?? 0)
  const [miss, setMiss] = useState(false)
  // prompt 111: the ceiling of a monthly rent, said under the field while it is so; nothing is saved meanwhile
  const group = item.property?.group === 'business' ? 'business' : 'home'
  const rentNote = item.property && rentTooHigh(dealOf(item.property), group, price) ? rentLimitText(group) : ''
  const save = () => {
    if (rentNote) return
    const words = text.trim()
    if (!words) {
      setMiss(true)
      return
    }
    const patch: Partial<CommunityItem> = {}
    if (item.title !== undefined && title.trim() && title.trim() !== item.title) patch.title = title.trim()
    // a property's words go out cleaned of any phone number, as when it was published
    const said = item.property ? cleanDesc(words) || words : words
    if (usesDesc ? said !== item.desc : said !== item.body) patch[usesDesc ? 'desc' : 'body'] = said
    if (item.property && price > 0 && price !== item.property.price) {
      const now = Date.now()
      Object.assign(patch, { property: { ...item.property, price }, priceUpdatedAt: now, bumpedAt: now })
    }
    if (Object.keys(patch).length) editItem(item.id, patch)
    onClose()
    toast(patch.priceUpdatedAt ? 'המחיר עודכן והנכס הוקפץ לראש הפיד' : 'נשמר')
  }
  return (
    <div className="modal-body ga post-edit" data-form="edit-post">
      {item.title !== undefined && (
        <label className="field">
          <span className="field-label">כותרת</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} data-f="post-title" />
        </label>
      )}
      <label className="field">
        <span className="field-label">{item.property ? 'תיאור הנכס' : 'תוכן הפוסט'}</span>
        <textarea
          className={`textarea${miss ? ' is-miss' : ''}`}
          rows={5}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setMiss(false)
          }}
          aria-invalid={miss}
          aria-describedby={miss ? 'post-edit-miss' : undefined}
          data-f="post-text"
        />
        {miss && (
          <small className="pf-err post-edit-miss" id="post-edit-miss" role="alert">
            כותבים כמה מילים לפני השמירה
          </small>
        )}
      </label>
      {item.property && (
        <label className="field">
          <span className="field-label">
            מחיר <small>(מחיר חדש מסומן "עדכון מחיר" ומקפיץ את הנכס לראש הפיד)</small>
          </span>
          <MoneyInput value={price} onValue={setPrice} label="מחיר" name="post-price" />
          {rentNote && (
            <small className="pf-err" role="alert" data-err="rent-price">
              {rentNote}
            </small>
          )}
        </label>
      )}
      <div className="ga-edit-foot">
        <button type="button" className="btn cf-safe" onClick={save} disabled={!!rentNote} data-act="save-post">
          <Check aria-hidden /> שמירה
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClose} data-act="cancel-post">
          ביטול
        </button>
      </div>
    </div>
  )
}

/**
 * "עדכון מחיר" (prompt 103; it said "עודכן מחיר" before): on the property's card in the feed and on its page, after its
 * writer changed the price. When the price is hidden the tag stands alone: it says there is news, never the sum.
 */
export function PriceUpdated({ item }: { item: CommunityItem }) {
  if (!item.priceUpdatedAt || !item.property || (item.property.showPrice !== false && !(item.property.price > 0))) return null
  return (
    <span className="price-new" data-price-updated>
      <RefreshCw aria-hidden /> עדכון מחיר
    </span>
  )
}
