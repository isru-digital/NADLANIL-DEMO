import { useEffect, useRef, useState } from 'react'
import { ExternalLink, ImagePlus, LoaderCircle, RefreshCw, RotateCw, X } from 'lucide-react'
import { asset } from '../config'
import { BUSY_WORDS, SendError, keepPhoto, useDropPhotos } from './photoUpload'

/**
 * Photos for a property in the new CRM card (green version, Itzik 13.11.2026): up to three. Since 17.11.2026 a photo
 * can weigh up to 10 MB (a phone's camera photo fits): it is made smaller in the browser before it is kept (at most
 * 1080 pixels on its long side, JPEG), so a 6 MB photo is kept at about 0.1 to 0.3 MB and the site stays fast.
 * Where it is kept: on the server for a signed-in broker, in this browser only in the demo (photoUpload.ts, prompt 101).
 */
export const MAX_PHOTOS = 3
export const MAX_MB = 10
export const MAX_BYTES = MAX_MB * 1024 * 1024
const TINYPNG = 'https://tinypng.com/'
const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1)

/** a photo that did not reach the server, kept for "לנסות שוב". `at`: the place it was to take, when it replaces another */
type Job = { file: File; at?: number }

/**
 * `swap` (prompt 54, when a property is edited): each photo can also be replaced in its own place.
 * `onBusy`: photos are on their way, so the form waits with its saving.
 */
export default function PhotoPicker({ photos, onChange, swap = false, onBusy }: { photos: string[]; onChange: (next: string[]) => void; swap?: boolean; onBusy?: (busy: boolean) => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<Job[]>([])
  // TinyPNG is offered only when a photo was too heavy even for 10 MB
  const [tooBig, setTooBig] = useState(false)
  const dropPhotos = useDropPhotos()
  // the photos as they are now: each one that arrives joins them, also when one was taken off meanwhile
  const now = useRef(photos)
  now.current = photos
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  const put = (next: string[]) => {
    now.current = next
    onChange(next)
  }
  const full = photos.length >= MAX_PHOTOS

  const run = async (jobs: Job[], notes: string[] = [], heavy = false) => {
    const again: Job[] = []
    const work = (on: boolean) => {
      setBusy(on)
      onBusy?.(on)
    }
    setError('')
    setFailed([])
    setTooBig(false)
    work(true)
    for (const job of jobs) {
      const { file, at } = job
      if (!file.type.startsWith('image/')) {
        notes.push(`"${file.name}" הוא לא קובץ תמונה.`)
        continue
      }
      if (file.size > MAX_BYTES) {
        notes.push(`"${file.name}" שוקלת ${mb(file.size)} מגה. המקסימום הוא ${MAX_MB} מגה, אפשר להקטין אותה ב-TinyPNG.`)
        heavy = true
        continue
      }
      try {
        const kept = await keepPhoto(file)
        // the form was closed meanwhile: nothing will be saved with this photo
        if (!here.current) {
          dropPhotos([kept])
          break
        }
        const was = now.current
        if (at !== undefined && at < was.length) {
          put(was.map((p, i) => (i === at ? kept : p)))
          dropPhotos([was[at]])
        } else if (was.length < MAX_PHOTOS) put([...was, kept])
        else dropPhotos([kept])
      } catch (e) {
        if (e instanceof SendError) {
          again.push(job)
          if (!notes.includes(e.message)) notes.push(e.message)
        } else notes.push(`לא הצלחנו לקרוא את "${file.name}". נסו קובץ JPG או PNG.`)
      }
    }
    onBusy?.(false)
    if (!here.current) return
    work(false)
    setError(notes.join(' '))
    setFailed(again)
    setTooBig(heavy)
  }

  const add = (picked: File[]) => {
    if (!picked.length) return
    const room = MAX_PHOTOS - photos.length
    const notes = picked.length > room ? [`אפשר להעלות עד ${MAX_PHOTOS} תמונות. נוספו רק ${room === 1 ? 'אחת' : room}.`] : []
    void run(picked.slice(0, room).map((file) => ({ file })), notes)
  }

  return (
    <div className="field ga-photos" data-count={photos.length}>
      <span className="field-label">
        תמונות הנכס <small>עד {MAX_PHOTOS} תמונות, עד {MAX_MB} מגה לתמונה. מוקטנות אוטומטית לפני השמירה</small>
      </span>
      <div className="ga-photo-grid">
        {photos.map((p, i) => (
          <figure key={i} className="ga-photo">
            <img src={asset(p)} alt={`תמונה ${i + 1}`} />
            {i === 0 && <figcaption>ראשית</figcaption>}
            <button
              type="button"
              aria-label={`הסרת תמונה ${i + 1}`}
              onClick={() => {
                setError('')
                setFailed([])
                setTooBig(false)
                put(photos.filter((_, j) => j !== i))
                dropPhotos([p])
              }}
            >
              <X />
            </button>
            {swap && (
              <label className="ga-photo-swap" title="החלפת תמונה">
                <input
                  type="file"
                  accept="image/*"
                  aria-label={`החלפת תמונה ${i + 1}`}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) void run([{ file, at: i }])
                    e.target.value = ''
                  }}
                  disabled={busy}
                  data-f="photo-swap"
                />
                <RefreshCw aria-hidden />
              </label>
            )}
          </figure>
        ))}
        {!full && (
          <label className={`ga-photo-add${busy ? ' is-busy' : ''}`}>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                const files = [...(e.target.files ?? [])]
                // the same file can be picked again after it was removed
                e.target.value = ''
                add(files)
              }}
              disabled={busy}
              data-f="photos"
            />
            {busy ? <LoaderCircle className="ga-spin" aria-hidden /> : <ImagePlus aria-hidden />}
            <span role="status">{busy ? BUSY_WORDS : photos.length ? 'עוד תמונה' : 'הוספת תמונות'}</span>
          </label>
        )}
      </div>
      {error && (
        <em className="ga-photo-err" role="alert">
          {error}
        </em>
      )}
      {failed.length > 0 && !busy && (
        <button type="button" className="btn btn-ghost ga-photo-retry" onClick={() => void run(failed)} data-act="photos-retry">
          <RotateCw aria-hidden /> לנסות שוב
        </button>
      )}
      {tooBig && (
        <a className="ga-tiny" href={TINYPNG} target="_blank" rel="noopener noreferrer" data-act="tinypng">
          תמונה כבדה מ-{MAX_MB} מגה? אפשר להקטין אותה בחינם ב-TinyPNG <ExternalLink />
        </a>
      )}
    </div>
  )
}

/** The photos after the first one, small, on a property's card on the board. */
export function CardPhotos({ images }: { images?: string[] }) {
  if (!images || images.length < 2) return null
  return (
    <div className="ga-card-photos" aria-label={`${images.length} תמונות`}>
      {images.slice(1).map((p, i) => (
        <img key={i} src={asset(p)} alt="" loading="lazy" />
      ))}
      <span>
        <b className="num">{images.length}</b> תמונות
      </span>
    </div>
  )
}
