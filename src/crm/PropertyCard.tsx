import { useCallback, useRef, useState } from 'react'
import { Camera, Pencil, Trash2 } from 'lucide-react'
import { PLATFORM_NAME, asset } from '../config'
import type { CrmItem } from '../data/demo'
import { postsOfCard, useStore } from '../store'
import { greenUi } from '../green/ui'
import { MAX_BYTES, MAX_MB, shrinkPhoto } from '../green/PhotoPicker'
import { ConfirmDelete } from './Confirm'
import { LogButton } from './ActivityLog'
import { postFollows } from './editProperty'
import { PhotosSoon } from './ServerNote'
import { BumpButton } from '../community/BumpButton'
import { BumpHistory } from './BumpHistory'
import { SourceLink } from './Yad2Import'
import '../styles/crm-edit.css'

/**
 * Prompt 54 (16.12.2026): the picture of a property on the CRM's board, always the same size. A photo fills it without
 * being stretched; a tall or a very wide one is shown whole, over a soft copy of itself, so the property is not cut.
 * With no photo there is a clean ground with the logo, and a small button that adds one.
 */
export function CardFrame({ item }: { item: CrmItem }) {
  const { updateCrm, toast } = useStore()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  // a photo that does not fit the frame's shape: known once it has loaded
  const [whole, setWhole] = useState('')

  const add = async (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) return toast('זה לא קובץ תמונה. בוחרים JPG או PNG.')
    if (file.size > MAX_BYTES) return toast(`התמונה כבדה מדי. המקסימום הוא ${MAX_MB} מגה.`)
    setBusy(true)
    try {
      const photo = await shrinkPhoto(file)
      const patch = { image: photo, images: [photo], updated: 'עודכן עכשיו' }
      updateCrm(item.id, patch, postFollows(item, patch))
      toast('התמונה נשמרה')
    } catch {
      toast('לא הצלחנו לקרוא את התמונה. נסו קובץ JPG או PNG.')
    }
    setBusy(false)
  }

  if (item.image)
    return (
      <div className={`photo kan-photo cr-frame${whole === item.image ? ' is-whole' : ''}`} data-frame="photo">
        <img
          src={asset(item.image)}
          alt={item.title}
          loading="lazy"
          decoding="async"
          onLoad={(e) => {
            const r = e.currentTarget.naturalWidth / Math.max(1, e.currentTarget.naturalHeight)
            if (r < 1.05 || r > 2) setWhole(item.image!)
          }}
        />
        {whole === item.image && <img className="cr-frame-back" src={asset(item.image)} alt="" aria-hidden />}
      </div>
    )
  return (
    <div className="cr-frame is-empty" data-frame="logo">
      <img className="cr-frame-logo" src={asset('brand/nadlanup-light.png')} alt={PLATFORM_NAME} />
      <label className={`cr-add${busy ? ' is-busy' : ''}`}>
        <input
          ref={input}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0]
            void add(file)
            // the same file can be picked again
            e.target.value = ''
          }}
          disabled={busy}
          data-f="card-photo"
        />
        <Camera aria-hidden />
        {busy ? 'מעלה...' : 'הוספת תמונה'}
      </label>
      <PhotosSoon />
    </div>
  )
}

/** At the foot of a property's card: "עריכה", and a quiet bin away from it. */
export function CardTools({ item }: { item: CrmItem }) {
  const { crm, items, removeCrm, restoreCrm, toast } = useStore()
  const [asking, setAsking] = useState(false)
  // a property that is in the community goes down from there too, and "ביטול" brings both back
  const posts = postsOfCard(items, item.id)
  const no = useCallback(() => setAsking(false), [])
  const remove = () => {
    const at = crm.findIndex((x) => x.id === item.id)
    setAsking(false)
    removeCrm(item.id)
    toast('נמחק', { label: 'ביטול', run: () => restoreCrm(item, at, posts) })
  }
  return (
    <>
    <BumpHistory item={item} />
    {/* prompt 92: the ad on Yad2 this property came from. On the broker's own card only */}
    <SourceLink item={item} />
    <div className="cr-tools">
      <button type="button" className="btn btn-sm cr-edit" onClick={() => greenUi.open({ kind: 'edit', item })} data-act="edit-property">
        <Pencil aria-hidden />
        עריכה
      </button>
      <LogButton where="property" note={item.title} />
      <button type="button" className="cr-bin" onClick={() => setAsking(true)} aria-label={`מחיקת ${item.title}`} title="מחיקה" data-act="delete-property">
        <Trash2 aria-hidden />
      </button>
      <ConfirmDelete name={item.title} note={posts.length ? 'הנכס יירד גם מהקהילה' : undefined} open={asking} onNo={no} onYes={remove} />
    </div>
    </>
  )
}

/**
 * Prompt 62: on a property already in the community, beside "פורסם בקהילה": "הקפצה", or while it waits the countdown
 * to the next lift. It is the same button as in the community, on the same post, so the two always agree.
 */
export function CardBump({ item }: { item: CrmItem }) {
  const { items } = useStore()
  const post = postsOfCard(items, item.id).find((p) => p.post.property)?.post
  if (!post) return null
  return <BumpButton post={post} className="ci-bump cr-bump" done="הנכס הוקפץ לראש הפיד" />
}
