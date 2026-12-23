import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { ALL_CITIES, findCities } from '../config/cities'
import { hasCity, sameCity } from '../config/brokerCities'

/**
 * A classic drop-down of the cities and local councils of Israel, with a search, for picking a few (prompt 78).
 * A press on the field opens the whole list; a typed letter shows the names that start with it first, then the names
 * that hold it. Each picked city becomes a tag with an X. Arrows, Enter, Escape and Backspace work as expected.
 * Prompt 88: with `max` cities picked no further one is added. The others are dimmed, and a press or Enter on one of
 * them calls `onBlocked`; a picked city can always be taken off.
 */
export default function CityCombo({ id, picked, onChange, invalid, describedBy, max = Infinity, onBlocked }: { id: string; picked: string[]; onChange: (next: string[]) => void; invalid?: boolean; describedBy?: string; max?: number; onBlocked?: () => void }) {
  const full = picked.length >= max
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [at, setAt] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const listId = useId()
  const hits = useMemo(() => {
    const q = typed.trim()
    if (!q) return ALL_CITIES
    const found = findCities(q, ALL_CITIES.length)
    // "ג" brings גבעתיים before ג'לג'וליה: a name that goes on with a letter comes before one that goes on with an apostrophe
    const plain = (c: string) => c.startsWith(q) && !/^['׳]/.test(c.slice(q.length))
    return [...found.filter(plain), ...found.filter((c) => !plain(c))]
  }, [typed])

  useEffect(() => setAt(0), [typed])
  // a press outside closes the list
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])
  // the marked row stays in sight while the arrows move it
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${at}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [at, open])

  const toggle = (city: string) => {
    const on = hasCity(picked, city)
    if (!on && full) return onBlocked?.()
    onChange(on ? picked.filter((c) => !sameCity(c, city)) : [...picked, city])
    setTyped('')
    input.current?.focus()
  }

  return (
    <div ref={root} className={`cc${open ? ' is-open' : ''}${invalid ? ' is-bad' : ''}`} data-city-combo>
      <div className="cc-field" onClick={() => (setOpen(true), input.current?.focus())}>
        {picked.map((c) => (
          <span key={c} className="cc-tag" data-city-tag={c}>
            {c}
            <button
              type="button"
              aria-label={`הסרת ${c}`}
              onClick={(e) => {
                e.stopPropagation()
                onChange(picked.filter((x) => x !== c))
              }}
            >
              <X aria-hidden />
            </button>
          </span>
        ))}
        <span className="cc-type">
          <Search aria-hidden />
          <input
            ref={input}
            id={id}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && hits[at] ? `${listId}-${at}` : undefined}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            value={typed}
            placeholder={full ? 'נבחרו 3 ערים' : picked.length ? 'עוד עיר...' : 'בחרו עיר או הקלידו לחיפוש'}
            onFocus={() => setOpen(true)}
            onChange={(e) => (setTyped(e.target.value), setOpen(true))}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') (e.preventDefault(), setOpen(true), setAt((i) => Math.min(i + 1, hits.length - 1)))
              else if (e.key === 'ArrowUp') (e.preventDefault(), setAt((i) => Math.max(i - 1, 0)))
              else if (e.key === 'Enter') {
                // Enter picks a city and never sends the form around the field
                e.preventDefault()
                if (open && hits[at]) toggle(hits[at])
              } else if (e.key === 'Escape') setOpen(false)
              else if (e.key === 'Backspace' && !typed && picked.length) onChange(picked.slice(0, -1))
            }}
            data-f="cities"
          />
        </span>
        <ChevronDown className="cc-arrow" aria-hidden />
      </div>
      {open && (
        <ul ref={list} id={listId} className="cc-list" role="listbox" aria-multiselectable="true" aria-label="ערים ויישובים" data-city-list>
          {hits.map((c, i) => {
            const on = hasCity(picked, c)
            const shut = full && !on
            return (
              <li key={c} id={`${listId}-${i}`} role="option" aria-selected={on} aria-disabled={shut || undefined} className={`cc-opt${i === at ? ' is-at' : ''}${shut ? ' is-full' : ''}`} data-i={i} data-city={c} onPointerMove={() => setAt(i)} onClick={() => toggle(c)}>
                <span>{c}</span>
                {on && <Check aria-hidden />}
              </li>
            )
          })}
          {hits.length === 0 && (
            <li className="cc-none" role="status" data-none>
              לא נמצאה עיר בשם הזה. כדאי לבדוק את האיות.
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
