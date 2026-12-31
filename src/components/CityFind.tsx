import { useEffect, useRef, useState } from 'react'
import { Check, Search, X } from 'lucide-react'
import { findCities } from '../config/cities'
import { hasCity } from '../config/brokerCities'
import { findPlaces } from '../config/localities'
import type { PlaceHit } from '../config/localities'
import { FreePlace, usePlaces } from './usePlaces'
import '../styles/city-find.css'

/**
 * The search of a city, wherever a city is picked (Itzik 26.11.2026): the popular cities stay as shortcuts next to
 * it, and typing here finds any city or local council of Israel. One box and one look in every form.
 * `picked` are the cities already chosen (they show with a tick); `many` keeps the box open after a pick.
 * Prompt 88: `full` says no further city can be added. A city that is not picked is then dimmed, and a press or Enter
 * on it calls `onBlocked` instead of adding it; a picked one can still be taken off.
 * Prompt 118a (the early upload): with `free`, the search reads every place of Israel (config/localities.ts, fetched
 * when the box is first used), a place of a regional council has the council under it, and when nothing is found
 * "לא מצאנו את היישוב. אפשר לכתוב אותו כאן" lets the place be written by hand. Only the sign-up and the referral pass
 * `free`; every other form searches the cities and local councils as before. The arrows move through the rows.
 */
export function CityFind({ id, picked, onPick, many = false, full = false, onBlocked, free = false }: { id: string; picked: string[]; onPick: (city: string) => void; many?: boolean; full?: boolean; onBlocked?: () => void; free?: boolean }) {
  const [typed, setTyped] = useState('')
  const [used, setUsed] = useState(false)
  const [at, setAt] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const { data, ready } = usePlaces(free && used)
  const hits: PlaceHit[] = free ? findPlaces(data, typed) : findCities(typed).map((c) => ({ kind: 'place', value: c, label: c, under: '' }))
  useEffect(() => setAt(0), [typed])
  useEffect(() => {
    box.current?.querySelector<HTMLElement>(`[data-i="${at}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [at])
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
          onFocus={() => setUsed(true)}
          onChange={(e) => (setUsed(true), setTyped(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setAt((i) => Math.min(i + 1, hits.length - 1)))
            else if (e.key === 'ArrowUp') (e.preventDefault(), setAt((i) => Math.max(i - 1, 0)))
            // Enter picks the marked city (the first one, until an arrow moved), and never sends the form around the box
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (hits[at]) pick(hits[at].value)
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
        <div ref={box} className="cf-hits" role="group" aria-label="ערים שנמצאו" data-hits>
          {hits.map((h, i) => {
            const on = hasCity(picked, h.value)
            const shut = full && !on
            return (
              <button key={h.value} type="button" className={`cf-hit${shut ? ' is-full' : ''}${i === at ? ' is-at' : ''}`} aria-pressed={on} aria-disabled={shut || undefined} onClick={() => pick(h.value)} data-i={i} data-city-hit={h.value} data-kind={h.kind}>
                <span className="cf-tick">{on && <Check aria-hidden />}</span>
                {h.under ? (
                  <span className="cf-name">
                    <b>{h.label}</b>
                    <small data-under>{h.under}</small>
                  </span>
                ) : (
                  h.label
                )}
              </button>
            )
          })}
          {hits.length === 0 &&
            (!free || ready) &&
            (free ? (
              <FreePlace start={typed.trim()} onAdd={pick} />
            ) : (
              <p className="cf-none" role="status" data-none>
                לא נמצאה עיר בשם הזה. כדאי לבדוק את האיות.
              </p>
            ))}
        </div>
      )}
    </div>
  )
}
