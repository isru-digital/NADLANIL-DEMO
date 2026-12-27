import { useState } from 'react'
import type { CrmItem } from '../data/demo'
import { useStore } from '../store'
import { MAX_BYTES, MAX_MB, MAX_PHOTOS, shrinkPhoto } from '../green/PhotoPicker'
import { postFollows } from './editProperty'

/**
 * Adding the broker's own photos to a property that is already in the CRM. One way for the two places that do it: the
 * "הוספת תמונה" of the card (prompt 54) and the screen after an import from Yad2 (prompt 100). When photos are kept on
 * the server too, this is the one place to send them from.
 *
 * `add` gives back how many photos were added.
 */
export function useAddPhotos() {
  const { crm, updateCrm, toast } = useStore()
  const [busy, setBusy] = useState(false)

  const add = async (to: CrmItem, files: File[]): Promise<number> => {
    if (!files.length || busy) return 0
    // the card as it is now, not as it was when the screen opened
    const item = crm.find((c) => c.id === to.id) ?? to
    const had = item.images?.length ? item.images : item.image ? [item.image] : []
    const room = MAX_PHOTOS - had.length
    if (room <= 0) {
      toast(`בנכס כבר יש ${MAX_PHOTOS} תמונות, זה המקסימום.`)
      return 0
    }
    const good: string[] = []
    let trouble = ''
    setBusy(true)
    for (const file of files.slice(0, room)) {
      if (!file.type.startsWith('image/')) trouble = 'זה לא קובץ תמונה. בוחרים JPG או PNG.'
      else if (file.size > MAX_BYTES) trouble = `התמונה כבדה מדי. המקסימום הוא ${MAX_MB} מגה.`
      else {
        try {
          good.push(await shrinkPhoto(file))
        } catch {
          trouble = 'לא הצלחנו לקרוא את התמונה. נסו קובץ JPG או PNG.'
        }
      }
    }
    setBusy(false)
    if (good.length) {
      const images = [...had, ...good]
      const patch = { image: images[0], images, updated: 'עודכן עכשיו' }
      updateCrm(item.id, patch, postFollows(item, patch))
    }
    const saved = good.length === 1 ? 'התמונה נשמרה' : `${good.length} תמונות נשמרו`
    if (!good.length) toast(trouble)
    else if (trouble) toast(`${saved}. ${trouble}`)
    else if (files.length > room) toast(`${saved}. אפשר עד ${MAX_PHOTOS} תמונות לנכס.`)
    else toast(saved)
    return good.length
  }
  return { add, busy }
}
