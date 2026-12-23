import { useState } from 'react'
import { Check, Search, X } from 'lucide-react'
import { findCities } from '../config/cities'
import { hasCity } from '../config/brokerCities'
import '../styles/city-find.css'

/**
 * The search of a city, wherever a city is picked (Itzik 26.11.2026): the popular cities stay as shortcuts next to
 * it, and typing here finds any city or local council of Israel. One box and one look in every form.
 * `picked` are the cities already chosen (they show with a tick); `many` keeps the box open after a pick.
 * Prompt 88: `full` says no further city can be added. A city that is not picked is then dimmed, and a press or Enter
 * on it calls `onBlocked` instead of adding it; a picked one can still be taken off.
 */
export function CityFind({ id, picked, onPick, many = false, full = false, onBlocked }: { id: string; picked: string[]; onPick: (city: string) => void; many?: boolean; full?: boolean; onBlocked?: () => void }) {
  const [typed, setTyped] = useState('')
  const hits = findCities(typed)
  const pick = (c: string) => {
    if (full && !hasCity(picked, c)) return onBlocked?.()
    onPick(c)
    if (!many) setTyped('')
  }
  return (
    <div className="cf" data-city-find={id}>
      <label className="cf-box">
        <Search aria-hidden />
        <span className="sr-only">חיפוש עיר, כל הערים בישראל</span>
        <input
          type="search"
          className="input"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            // Enter picks the first city found, and never sends the form around the box
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (hits[0]) pick(hits[0])
          }}
          placeholder="חיפוש עיר, כל הערים בישראל"
          autoComplete="off"
          enterKeyHint="search"
          data-f="city-find-all"
        />
        {typed && (
          <button type="button" className="cf-clear" aria-label="ניקוי החיפוש" onClick={() => setTyped('')}>
            <X aria-hidden />
          </button>
        )}
      </label>
      {typed.trim() && (
        <div className="cf-hits" role="group" aria-label="ערים שנמצאו" data-hits>
          {hits.map((c) => {
            const on = hasCity(picked, c)
            const shut = full && !on
            return (
              <button key={c} type="button" className={`cf-hit${shut ? ' is-full' : ''}`} aria-pressed={on} aria-disabled={shut || undefined} onClick={() => pick(c)} data-city-hit={c}>
                <span className="cf-tick">{on && <Check aria-hidden />}</span>
                {c}
              </button>
            )
          })}
          {hits.length === 0 && (
            <p className="cf-none" role="status" data-none>
              לא נמצאה עיר בשם הזה. כדאי לבדוק את האיות.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
