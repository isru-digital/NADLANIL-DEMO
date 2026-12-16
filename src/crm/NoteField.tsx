import { useEffect, useId, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { clientActions } from './clients'
import type { Client } from './clients'

/** how long after the last letter the note is saved */
const PAUSE = 1000

/**
 * Prompt 59: the note of a client's card saves itself. A second after the typing stops, and at once when the field is
 * left, anything else on the screen is pressed, the card is closed or the page is put away. "נשמר" is said only when
 * the browser really kept it.
 */
export function NoteField({ cl }: { cl: Client }) {
  const id = useId()
  // what was typed and is not saved yet; null when the field shows the card's own note
  const [draft, setDraft] = useState<string | null>(null)
  const [state, setState] = useState<'' | 'saving' | 'saved' | 'failed'>('')
  const waiting = useRef<string | null>(null)
  const timer = useRef(0)

  const save = () => {
    window.clearTimeout(timer.current)
    const note = waiting.current
    if (note === null) return
    waiting.current = null
    const kept = clientActions.patch(cl.id, { note })
    setDraft(null)
    setState(kept ? 'saved' : 'failed')
  }
  const saveNow = useRef(save)
  saveNow.current = save

  useEffect(() => {
    const now = () => saveNow.current()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && now()
    const hidden = () => document.visibilityState === 'hidden' && now()
    document.addEventListener('pointerdown', now, true)
    document.addEventListener('keydown', key, true)
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', now)
    return () => {
      document.removeEventListener('pointerdown', now, true)
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', now)
      now()
    }
  }, [])

  const type = (v: string) => {
    waiting.current = v
    setDraft(v)
    setState('saving')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => saveNow.current(), PAUSE)
  }

  return (
    <div className="ct-field">
      <div className="ct-note-head">
        <label className="ct-label" htmlFor={id}>
          הערה קצרה
        </label>
        <span className={`ct-note-state${state ? ` is-${state}` : ''}`} role="status" data-note-state={state}>
          {state === 'saving' && 'שומר...'}
          {state === 'saved' && (
            <>
              <Check aria-hidden /> נשמר
            </>
          )}
          {state === 'failed' && 'לא נשמר, אין מקום בדפדפן'}
        </span>
      </div>
      <input id={id} className="input ct-note-area" value={draft ?? cl.note} maxLength={120} onChange={(e) => type(e.target.value)} onBlur={save} placeholder="למשל: לחזור אחרי החג" />
    </div>
  )
}
