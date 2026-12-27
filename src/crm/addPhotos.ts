import { useRef, useState } from 'react'
import type { CrmItem } from '../data/demo'
import { useStore } from '../store'
import { MAX_BYTES, MAX_MB, MAX_PHOTOS } from '../green/PhotoPicker'
import { SendError, keepPhoto, sendOld, useDropPhotos } from '../green/photoUpload'
import { postFollows } from './editProperty'

type Added = { added: number; left: number }
const NONE: Added = { added: 0, left: 0 }

/**
 * Adding the broker's own photos to a property that is already in the CRM. One way for the two places that do it: the
 * "הוספת תמונה" of the card (prompt 54) and the screen after an import from Yad2 (prompt 100). For a signed-in broker
 * the photos go to the server (prompt 101), and with them a photo this property had in this browser only.
 *
 * `add` gives back how many photos were added, and how many are left to send again. `failed`: these, with `retry`.
 * `inline`: the screen shows `failed` by itself, so it is not said a second time in the passing message.
 */
export function useAddPhotos({ inline = false } = {}) {
  const { crm, updateCrm, toast } = useStore()
  const dropPhotos = useDropPhotos()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<{ to: CrmItem; files: File[]; why: string } | null>(null)
  // the board as it is now, also at the end of an upload that took a while
  const board = useRef(crm)
  board.current = crm
  const working = useRef(false)
  const photosOf = (item: CrmItem) => (item.images?.length ? item.images : item.image ? [item.image] : [])

  const add = async (to: CrmItem, files: File[]): Promise<Added> => {
    if (!files.length || working.current) return NONE
    // the card as it is now, not as it was when the screen opened
    const find = () => board.current.find((c) => c.id === to.id)
    const room = MAX_PHOTOS - photosOf(find() ?? to).length
    if (room <= 0) {
      toast(`בנכס כבר יש ${MAX_PHOTOS} תמונות, זה המקסימום.`)
      return NONE
    }
    const good: string[] = []
    const again: File[] = []
    let trouble = ''
    working.current = true
    setBusy(true)
    setFailed(null)
    for (const file of files.slice(0, room)) {
      if (!file.type.startsWith('image/')) trouble = 'זה לא קובץ תמונה. בוחרים JPG או PNG.'
      else if (file.size > MAX_BYTES) trouble = `התמונה כבדה מדי. המקסימום הוא ${MAX_MB} מגה.`
      else {
        try {
          good.push(await keepPhoto(file))
        } catch (e) {
          if (e instanceof SendError) again.push(file)
          trouble = e instanceof SendError ? e.message : 'לא הצלחנו לקרוא את התמונה. נסו קובץ JPG או PNG.'
        }
      }
    }
    const old = new Map<string, string>()
    if (good.length) for (const p of photosOf(find() ?? to)) old.set(p, await sendOld(p))
    working.current = false
    setBusy(false)
    if (again.length) setFailed({ to, files: again, why: trouble })
    if (good.length) {
      const item = find()
      // the property was deleted while its photos were on their way
      if (!item) {
        dropPhotos([...good, ...old.values()])
        return NONE
      }
      const images = [...photosOf(item).map((p) => old.get(p) ?? p), ...good].slice(0, MAX_PHOTOS)
      const patch = { image: images[0], images, updated: 'עודכן עכשיו' }
      updateCrm(item.id, patch, postFollows(item, patch))
    }
    const saved = good.length === 1 ? 'התמונה נשמרה' : `${good.length} תמונות נשמרו`
    const retry = again.length ? { label: 'לנסות שוב', run: () => void add(to, again) } : undefined
    if (inline && again.length) {
      if (good.length) toast(saved)
    } else if (!good.length) toast(trouble, retry)
    else if (trouble) toast(`${saved}. ${trouble}`, retry)
    else if (files.length > room) toast(`${saved}. אפשר עד ${MAX_PHOTOS} תמונות לנכס.`)
    else toast(saved)
    return { added: good.length, left: again.length }
  }
  return { add, busy, failed, retry: () => (failed ? add(failed.to, failed.files) : Promise.resolve(NONE)) }
}
