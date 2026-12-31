import { useState } from 'react'
import { X } from 'lucide-react'
import { CITIES_FULL, MAX_BROKER_CITIES, citiesOver, cityCount } from '../config/brokerCities'
import '../styles/city-limit.css'

/**
 * Prompt 88: the three small pieces every screen of a broker's cities of work shares. The count next to the title,
 * the picked cities as tags with an X (so nobody is ever stuck on 3/3 without seeing which three), and the line
 * under the field once three are picked.
 */

/** "עד 3 יישובים (נבחרו 2/3)" */
export function CityCount({ n }: { n: number }) {
  return (
    <i className={`cm-count${n >= MAX_BROKER_CITIES ? ' is-full' : ''}`} data-city-count={n}>
      {cityCount(n)}
    </i>
  )
}

/** every picked city, also one that came from the search, with an X that takes it off */
export function PickedCities({ cities, onRemove }: { cities: string[]; onRemove: (city: string) => void }) {
  if (!cities.length) return null
  return (
    <ul className="cm-picked" aria-label="הערים שנבחרו" data-picked-cities>
      {cities.map((c) => (
        <li key={c} className="cm-tag" data-picked-city={c}>
          <span>{c}</span>
          <button type="button" aria-label={`הסרת ${c}`} onClick={() => onRemove(c)} data-act="remove-city">
            <X aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * The line under the field. The box is always there, so a screen reader hears the words when they come
 * (aria-live="polite"). `nudge` changes when a locked city was pressed: the line moves once, so the eye finds it.
 */
export function CityLimitNote({ n, nudge = 0 }: { n: number; nudge?: number }) {
  const text = n > MAX_BROKER_CITIES ? citiesOver(n) : n === MAX_BROKER_CITIES ? CITIES_FULL : ''
  return (
    <div className="cm-live" aria-live="polite" data-city-limit={text ? (n > MAX_BROKER_CITIES ? 'over' : 'full') : ''}>
      {text && (
        <p key={nudge} className={`cm-note${nudge ? ' is-nudged' : ''}`} data-msg="city-limit">
          {text}
        </p>
      )}
    </div>
  )
}

/** counts the presses on a locked city, for the note's small move */
export function useCityNudge(): [number, () => void] {
  const [n, setN] = useState(0)
  return [n, () => setN((x) => x + 1)]
}
