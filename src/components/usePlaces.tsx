import { useEffect, useState } from 'react'
import { freePlaceError, loadLocalities, localitiesNow, NOT_FOUND, OFF_LIST, onList } from '../config/localities'
import '../styles/city-find.css'
import type { Localities } from '../config/localities'

/**
 * Prompt 118a: the list of every place of Israel, for a search box. Nothing is fetched until `wanted` is true (the box
 * was opened or typed in). `ready` turns true when the fetch ended, well or badly: only then may a search say that it
 * found nothing.
 */
export function usePlaces(wanted: boolean): { data: Localities; ready: boolean } {
  const [state, setState] = useState(() => ({ data: localitiesNow(), ready: localitiesNow().full }))
  useEffect(() => {
    if (!wanted || state.ready) return
    let on = true
    loadLocalities().then((data) => on && setState({ data, ready: true }))
    return () => {
      on = false
    }
  }, [wanted, state.ready])
  return state
}

/**
 * "לא מצאנו את היישוב. אפשר לכתוב אותו כאן": the way out when the search found nothing, so that nobody is stuck on a
 * form. The name is kept as it was written. `start` is what was typed in the search.
 */
export function FreePlace({ start, onAdd, tone = 'cf' }: { start: string; onAdd: (name: string) => void; tone?: 'cf' | 'cc' }) {
  const [name, setName] = useState(start)
  const [error, setError] = useState('')
  useEffect(() => (setName(start), setError('')), [start])
  const add = () => {
    const clean = name.replace(/\s+/g, ' ').trim()
    const bad = freePlaceError(clean)
    if (bad) return setError(bad)
    onAdd(clean)
  }
  return (
    <div className={`fp fp-${tone}`} data-none data-free-place onClick={(e) => e.stopPropagation()}>
      <p className="fp-say" role="status">
        {NOT_FOUND}
      </p>
      <div className="fp-row">
        <input
          className="input fp-input"
          type="text"
          value={name}
          maxLength={40}
          aria-label="שם היישוב, בכתיבה חופשית"
          aria-invalid={!!error || undefined}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => (setName(e.target.value), setError(''))}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            e.stopPropagation()
            add()
          }}
          data-f="free-place"
        />
        <button type="button" className="fp-add" onClick={add} data-act="add-free-place">
          הוספה
        </button>
      </div>
      {error && (
        <p className="fp-err" role="alert" data-err="free-place">
          {error}
        </p>
      )}
    </div>
  )
}

/** the small mark next to a picked place that is not on the list. Shown only once the list is at hand */
export function OffListMark({ name }: { name: string }) {
  const { data } = usePlaces(false)
  if (!data.full || onList(data, name)) return null
  return (
    <em className="fp-off" data-off-list>
      {OFF_LIST}
    </em>
  )
}
