import { call } from '../auth/session'
import { onServer } from '../crm/serverCrm'
import { useStore } from '../store'

/**
 * Prompt 101: where a photo the broker picks is kept. For a signed-in broker: made smaller here, sent to the server
 * (POST /api/media/upload, Cloudflare R2), and from then on it is an address like any other picture's. In the demo and
 * for a guest: in this browser only, as before, and nothing is sent.
 */
/** the longest side of a photo of this browser: light enough for the browser's own small storage */
const SIDE = 1080
/** and of one the server keeps */
const SENT_SIDE = 1400
const SENT_QUALITY = 0.82
/** a phone with a weak signal gets this long for one photo */
const PATIENCE = 60_000

export const BUSY_WORDS = onServer ? 'מעלה תמונות...' : 'מעלה...'

/** The photo was read well, and did not reach the server: the same photo can be sent again. */
export class SendError extends Error {}

/** Reads a picture and draws it smaller. Drawing it anew also leaves out what a phone writes inside a photo (the place). */
function draw(file: Blob, side: number): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
      const ctx = canvas.getContext('2d')
      URL.revokeObjectURL(url)
      if (!ctx) return reject(new Error('no canvas'))
      // a white ground, so a see-through PNG does not turn black as a JPEG
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('not an image'))
    }
    img.src = url
  })
}

/** A picture for this browser only: a JPEG data address. */
export const shrinkPhoto = async (file: Blob) => (await draw(file, SIDE)).toDataURL('image/jpeg', 0.74)

async function send(file: Blob): Promise<string> {
  const canvas = await draw(file, SENT_SIDE)
  const small = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', SENT_QUALITY))
  if (!small) throw new Error('no picture')
  const form = new FormData()
  // the name of the file on the phone stays on the phone
  form.append('file', small, 'photo.jpg')
  const stop = new AbortController()
  const t = window.setTimeout(() => stop.abort(), PATIENCE)
  const r = await call<{ url: string }>('/api/media/upload', { method: 'POST', body: form, signal: stop.signal })
  window.clearTimeout(t)
  if (r.ok && r.data.url) return r.data.url
  throw new SendError(r.status === 401 ? 'צריך להתחבר מחדש כדי להעלות תמונות.' : (r.data.error ?? 'התמונה לא הועלתה. נסו שוב.'))
}

/** Keeps a photo, and gives back its address. Throws SendError when it only did not reach the server. */
export const keepPhoto = (file: Blob): Promise<string> => (onServer ? send(file) : shrinkPhoto(file))

/** a photo from before the server kept any: it is only in this browser. Sent now, or left as it is when it cannot be */
export async function sendOld(photo: string): Promise<string> {
  if (!onServer || !photo.startsWith('data:image/')) return photo
  try {
    return await send(await (await fetch(photo)).blob())
  } catch {
    return photo
  }
}

const UPLOADED = /\/api\/media\/(u\/[^/?#]+\/[^/?#]+)$/
/**
 * Photos that were uploaded and then given up before anything was saved with them (a photo taken off a form, a form that
 * was closed). One that a property or a post still shows is left alone; when those change, the server cleans up by itself.
 */
export function useDropPhotos() {
  // every post of mine, also one that is not shown now (prompt 108): its photos are still in use
  const { crm, allItems: items } = useStore()
  return (photos: (string | undefined)[]) => {
    if (!onServer) return
    const used = new Set([...crm.flatMap((c) => [c.image, ...(c.images ?? [])]), ...items.flatMap((p) => [p.image, ...(p.property?.images ?? [])])])
    for (const p of photos) {
      const key = p?.match(UPLOADED)?.[1]
      if (key && !used.has(p)) void call(`/api/media/${key}`, { method: 'DELETE' })
    }
  }
}
