import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Lock, MapPin, Map as MapIcon, PenLine, Search, X } from 'lucide-react'
import { clearMatch, findNames, findStreets, hasMap, loadHoodStreets, loadPlaces, loadStreetHoods, looseStreets, mapNames, nameKey, officialStreet, samePlace, streetInHoods, streetState, streetsIn, streetsLocked } from '../config/places'
import type { CityPlaces, HoodStreets } from '../config/places'
import { HoodMap } from './HoodMap'
import '../styles/places.css'

/**
 * A street and a neighbourhood from a list, or from the map (Itzik 22.11.2026; the way of Scouty Pro's "הוספת נכס
 * שלי"): the city is a blue chip on top; under it "רחוב" and "שכונה"; one letter or more opens a list to scroll, a
 * box to tick by each name; every choice is a blue chip with an X. A property has one street and one
 * neighbourhood; a buyer's search may have several of each. A name that is not in the list is added by hand, and
 * kept marked as such ("ידני"). A name that was typed freely before the lists existed stays as it was; when it is
 * clearly one of the list, the list's name is offered.
 *
 * The order is always city, then neighbourhood, then street (Ofek and Ariel, 26.11.2026): "שכונה" is the first of
 * the two and the one that is open. Until a city is picked the field is locked, and a tap on it says "קודם בוחרים
 * עיר". With several cities, the names in the list are grouped under their city.
 *
 * Prompt 71: a property's street may be picked before its neighbourhood. Where the map knows which drawn
 * neighbourhood the street is in (config/places.ts, loadStreetHoods), a street of one neighbourhood fills it in at
 * once, and replaces the one that was there; a street that runs through several offers only those, and keeps one of
 * them if it was already picked. A street the map does not know, and every other city, changes nothing.
 *
 * Prompt 87: in the ten cities of the beta (config/places.ts, LOCKED_CITIES) the street is locked to the
 * neighbourhood. Until a neighbourhood is picked the street is closed ("בחרו שכונה קודם"); after it, only the
 * streets that run inside it are listed and searched, and none can be added by hand. A neighbourhood with no
 * verified streets says so, and the property goes on without a street. Changing or removing the neighbourhood drops
 * a street that is not inside the new one (the form then clears the building and the flat too) and says so. A
 * street that was already saved is never dropped by opening the form: it is only marked when it is not in the list.
 * The street's own way to its neighbourhood (prompt 71) still serves a street that came with no neighbourhood: a
 * pasted message, an imported ad, an old draft.
 *
 * Prompt 87b, the smart lock: under the neighbourhood's own streets comes a second group, past a clear line: the
 * streets of the city's official list that are tied to no neighbourhood yet. One of them can be picked, and is marked
 * "לא שויך לשכונה". A neighbourhood with no streets of its own opens on that group, with a calm line that says so. A
 * street that is tied to another neighbourhood stays out of both groups, and nothing is added by hand. A buyer's
 * search over a locked city and a free one together: by hand only for the free city.
 */
/** how many of the second group are listed before a letter is typed: the rest is found by typing */
const LOOSE_BROWSE = 30
type Row = { name: string; city: string; g?: 'main' | 'loose' }
export type Picked = { streets: string[]; hoods: string[]; manual: string[] }
type Kind = 'street' | 'hood'

export function PlacePicker({
  id,
  cities: given,
  value,
  onChange,
  many = false,
  streets = true,
  what = 'property',
}: {
  id: string
  cities: string[]
  value: Picked
  /** `streetDropped`: the neighbourhood changed and the street was not inside the new one, so it was taken off */
  onChange: (next: Picked, info?: { streetDropped?: boolean }) => void
  /** a buyer's search: several of each */
  many?: boolean
  /** a field that asks for neighbourhoods only */
  streets?: boolean
  /** what the place is being picked for, so the map says the right thing (23.11.2026) */
  what?: 'property' | 'client'
}) {
  const cities = useMemo(() => given.filter(Boolean), [given.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  const [kind, setKind] = useState<Kind>('hood')
  const [typed, setTyped] = useState('')
  const [loaded, setData] = useState<CityPlaces[]>([])
  // which cities the lists were asked for and have answered: a city with no list says so, and is added by hand
  const [loadedFor, setLoadedFor] = useState('')
  // the locked field was tapped before a city was picked
  const [lockSaid, setLockSaid] = useState(false)
  const [mapOf, setMapOf] = useState<CityPlaces | null>(null)
  // prompt 71: the neighbourhoods of each street of the one city picked, and the neighbourhood a street just filled in
  const [streetHoods, setStreetHoods] = useState<{ city: string; of: Record<string, string[]> }>({ city: '', of: {} })
  const [filled, setFilled] = useState<{ street: string; hood: string } | null>(null)
  const box = useRef<HTMLInputElement>(null)
  const key = cities.join('|')
  // prompt 87: the streets of each neighbourhood, for the cities where the street is locked to it. A city is
  // missing while its file is on the way, and 'error' when it did not come
  const [hoodIdx, setHoodIdx] = useState<Record<string, HoodStreets | 'error'>>({})
  const [tries, setTries] = useState(0)
  const [dropped, setDropped] = useState<false | 'bad' | 'loose'>(false)
  const lockedCities = useMemo(() => (streets ? cities.filter(streetsLocked) : []), [cities, streets])
  // every city picked is a locked one: the street waits for a neighbourhood
  const lockAll = lockedCities.length > 0 && lockedCities.length === cities.length
  const idxOf = (c: string) => {
    const h = hoodIdx[c]
    return h && h !== 'error' ? h : null
  }
  useEffect(() => {
    let live = true
    for (const c of lockedCities)
      loadHoodStreets(c).then(
        (h) => live && setHoodIdx((m) => ({ ...m, [c]: h })),
        () => live && setHoodIdx((m) => ({ ...m, [c]: 'error' })),
      )
    return () => {
      live = false
    }
  }, [key, tries]) // eslint-disable-line react-hooks/exhaustive-deps
  const retry = () => {
    setHoodIdx((m) => Object.fromEntries(Object.entries(m).filter(([, v]) => v !== 'error')))
    setTries((t) => t + 1)
  }
  // the city was changed while a street was picked: the form took it off with the neighbourhood, and the box says so
  const hadStreet = useRef(false)
  const firstKey = useRef(true)
  useEffect(() => {
    if (firstKey.current) {
      firstKey.current = false
      return
    }
    setDropped(hadStreet.current && value.streets.length === 0 && lockedCities.length > 0 ? 'bad' : false)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    hadStreet.current = value.streets.length > 0
  })
  // prompt 57: only the lists of the cities picked now. While the next city's list is on its way, the last city's
  // streets and neighbourhoods are not offered
  const data = useMemo(() => loaded.filter((d) => cities.includes(d.city)), [loaded, cities])
  // a property moved to another city starts again from its neighbourhood, with nothing typed
  useEffect(() => {
    if (many) return
    setTyped('')
    setKind('hood')
    setMapOf(null)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true
    Promise.all(cities.map(loadPlaces)).then((all) => {
      if (!live) return
      setData(all.filter(Boolean) as CityPlaces[])
      setLoadedFor(key)
    })
    if (cities.length) setLockSaid(false)
    if (!many && streets && cities.length === 1) loadStreetHoods(cities[0]).then((of) => live && setStreetHoods({ city: cities[0], of }))
    return () => {
      live = false
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setTyped(''), [kind])

  // prompt 71: the drawn neighbourhoods of a property's street, when the map knows them
  // prompt 81: also when the street was written by hand in another spelling ("רח' הרצל" is "הרצל")
  const byKey = useMemo(() => new Map(Object.entries(streetHoods.of).map(([s, h]) => [nameKey(s), h])), [streetHoods])
  // prompt 103: and in another order of its words, or with the building's number at its end
  const real = (street: string) => {
    for (const d of data) {
      const name = officialStreet(d.streets, street)
      if (name) return name
    }
    return street
  }
  const hoodsOf = (street: string) => (!many && streets && streetHoods.city === cities[0] ? streetHoods.of[street] ?? byKey.get(nameKey(street)) ?? byKey.get(nameKey(real(street))) ?? [] : [])
  // prompt 81: a street that was already there when the map's answer came (a pasted message, a draft, a quick hand)
  // fills an empty neighbourhood too. A neighbourhood the broker took off afterwards is not put back
  const street1 = many ? '' : value.streets[0] ?? ''
  useEffect(() => {
    const its = street1 && !value.hoods.length ? hoodsOf(street1) : []
    if (its.length !== 1) return
    onChange({ streets: [street1], hoods: its, manual: value.manual })
    setFilled({ street: street1, hood: its[0] })
  }, [streetHoods, street1]) // eslint-disable-line react-hooks/exhaustive-deps
  const near = value.streets[0] ? hoodsOf(value.streets[0]) : []
  // the street runs through several, and none of them is picked yet: only those are offered
  const offerNear = near.length > 1 && !near.includes(value.hoods[0] ?? '')
  const several = data.length > 1
  // prompt 87: the streets inside the neighbourhoods picked, of the locked cities whose file has come
  const hoodsKey = value.hoods.join('|')
  // the neighbourhoods picked that are this city's. With one city, or locked cities only, every one of them counts
  // (also one written by hand); beside a free city, only the ones of this city's own list
  const hoodsFor = (d: CityPlaces) => (lockAll ? value.hoods : value.hoods.filter((x) => d.hoods.some((y) => samePlace(x, y))))
  const groups = useMemo(() => {
    const main: Row[] = []
    const loose: Row[] = []
    for (const d of data) {
      const h = idxOf(d.city)
      if (!lockedCities.includes(d.city) || !h || !hoodsFor(d).length) continue
      for (const n of streetsIn(h, hoodsFor(d))) main.push({ name: n, city: d.city, g: 'main' })
      // prompt 87b: the official streets that are tied to no neighbourhood, as a second group
      for (const n of looseStreets(h, d.streets)) loose.push({ name: n, city: d.city, g: 'loose' })
    }
    return { main, loose }
  }, [data, hoodIdx, lockedCities, hoodsKey, lockAll]) // eslint-disable-line react-hooks/exhaustive-deps
  const lock: 'off' | 'need-hood' | 'loading' | 'error' | 'none' | 'ok' = !lockAll
    ? 'off'
    : !value.hoods.length
      ? 'need-hood'
      : lockedCities.some((c) => hoodIdx[c] === 'error')
        ? 'error'
        : lockedCities.some((c) => !hoodIdx[c]) || loadedFor !== key
          ? 'loading'
          : groups.main.length || groups.loose.length
            ? 'ok'
            : 'none'
  // every name of the cities picked, said with its city when there are several
  const names = useMemo(() => {
    const out: Row[] = []
    for (const d of data) {
      // a locked city offers only the streets of the neighbourhoods picked and the ones tied to none, never the whole city
      if (kind === 'street' && lockedCities.includes(d.city)) continue
      for (const n of kind !== 'street' ? d.hoods : d.streets) out.push({ name: n, city: d.city })
    }
    return kind === 'street' ? [...out, ...groups.main] : out
  }, [data, kind, lockedCities, groups]) // eslint-disable-line react-hooks/exhaustive-deps
  // the neighbourhood's own streets are all there to scroll before a letter is typed, until one is picked
  const browse = kind === 'street' && lock === 'ok' && !typed.trim() && (many || !street1)
  const shown = useMemo(() => {
    // several cities: each city's names together, under its name, in the order the cities were picked
    const byCity = (rows: Row[]) => (data.length > 1 ? cities.flatMap((c) => rows.filter((x) => x.city === c)) : rows)
    const looseOn = kind === 'street' ? groups.loose : []
    if (browse) return [...byCity(names), ...byCity(looseOn).slice(0, LOOSE_BROWSE)]
    if (!typed.trim()) return []
    // in the order findNames gives them (23.11.2026): the names that start with what was typed come first, then
    // those whose second or third word does, and only then those that have it somewhere inside. One name that two
    // cities both have stays two rows, each with its own city.
    const find = (from: Row[], max: number) => {
      const rows = new Map<string, Row[]>()
      for (const x of from) rows.set(x.name, [...(rows.get(x.name) ?? []), x])
      const out: Row[] = []
      for (const n of new Set((kind === 'street' ? findStreets : findNames)([...rows.keys()], typed, max))) out.push(...(rows.get(n) ?? []))
      return out
    }
    const out = find(names, 80)
    // prompt 71: the neighbourhoods the picked street runs through come first
    const top = (kind === 'hood' && near.length > 1 ? [...out.filter((x) => near.includes(x.name)), ...out.filter((x) => !near.includes(x.name))] : out).slice(0, 80)
    // prompt 87b: the second group always comes after the first, past its own heading
    return [...byCity(top), ...byCity(find(looseOn, 40))]
  }, [names, groups, typed, data.length, cities, kind, near.join('|'), browse]) // eslint-disable-line react-hooks/exhaustive-deps

  const list = kind === 'street' ? value.streets : value.hoods
  // prompt 87: every change the broker makes goes through here. When the neighbourhoods change in a locked city, a
  // street that is not inside the ones that are left is taken off, and the form is told (it clears the building and
  // the flat). While a city's file has not come the street stays: the form's save checks it again.
  const emit = (next: Picked) => {
    if (lockAll && next.streets.length && next.hoods.join('|') !== hoodsKey) {
      const files = lockedCities.map(idxOf)
      // prompt 87b: a street that is tied to no neighbourhood goes with the neighbourhood it was picked under, so it is
      // looked at again (a buyer's search keeps it while a neighbourhood is left)
      const isLoose = (s: string) => files.every((h) => !!h && !h.mapped.has(nameKey(real(s))))
      const keep = next.streets.filter((s) => (!next.hoods.length ? false : files.some((h) => !h) ? true : files.some((h) => streetInHoods(h!, next.hoods, real(s))) || (many && isLoose(s))))
      if (keep.length !== next.streets.length) {
        setDropped(next.hoods.length && next.streets.filter((s) => !keep.includes(s)).every(isLoose) ? 'loose' : 'bad')
        // the new neighbourhood has its own streets: the box moves on to them, as it does after a first pick
        if (!many && next.hoods.length) setKind('street')
        return onChange({ ...next, streets: keep, manual: next.manual.filter((m) => keep.includes(m) || next.hoods.includes(m)) }, { streetDropped: true })
      }
    }
    if (next.streets.join('|') !== value.streets.join('|') || next.hoods.length) setDropped(false)
    onChange(next)
  }
  const set = (k: Kind, next: string[], manualAdd?: string) => {
    const other = k === 'street' ? value.hoods : value.streets
    const keep = value.manual.filter((m) => next.includes(m) || other.includes(m))
    emit({ streets: k === 'street' ? next : value.streets, hoods: k === 'hood' ? next : value.hoods, manual: manualAdd ? [...keep, manualAdd] : keep })
  }
  // prompt 27 (Ofek): a property's neighbourhood was just picked, from the list or by hand, and no street yet: the
  // same box moves on to "רחוב" and keeps the caret, so the street is typed at once. A buyer's search (several
  // neighbourhoods) and a field of neighbourhoods alone stay where they are.
  const nextToStreet = () => {
    if (!many && streets && kind === 'hood' && value.streets.length === 0) setKind('street')
  }
  const toggle = (n: string) => {
    const on = list.includes(n)
    // prompt 87: in a locked city the street is picked inside the neighbourhood that is already there, which stays
    const its = kind === 'street' && !on && !(lockAll && value.hoods.length) ? hoodsOf(n) : []
    if (its.length === 1) {
      // a street of one neighbourhood: both are set at once, and the neighbourhood that was there gives way
      emit({ streets: [n], hoods: its, manual: value.manual.filter((m) => m === its[0]) })
      setFilled(its[0] === value.hoods[0] ? null : { street: n, hood: its[0] })
    } else if (on) set(kind, list.filter((x) => x !== n))
    else set(kind, many ? [...list, n] : [n])
    if (!many && !on) setTyped('')
    if (!on) nextToStreet()
    // a street of several neighbourhoods, and none of them picked: the box moves to "שכונה", where they are offered
    if (its.length > 1 && !its.includes(value.hoods[0] ?? '')) setKind('hood')
    box.current?.focus({ preventScroll: true })
  }
  const addByHand = () => {
    const n = typed.replace(/\s+/g, ' ').trim()
    // prompt 87: a locked city takes no street by hand, by any way in
    if (kind === 'street' && !byHand) return
    if (!n || list.some((x) => samePlace(x, n))) return
    // prompt 71: a street typed exactly as the city's list writes it is that street, with its neighbourhood. Another
    // spelling of it stays as it was typed ("להחליף לשם האחיד" offers the list's name, as before)
    const known = kind === 'street' && !many && streets ? all.street.find((x) => x === n) : undefined
    if (known) return toggle(known)
    const its = kind === 'street' ? hoodsOf(n) : []
    if (its.length === 1) {
      // the street stays as it was typed, and its neighbourhood is filled in
      emit({ streets: [n], hoods: its, manual: [n] })
      setFilled(its[0] === value.hoods[0] ? null : { street: n, hood: its[0] })
      setTyped('')
      return
    }
    set(kind, many ? [...list, n] : [n], n)
    setTyped('')
    nextToStreet()
    box.current?.focus({ preventScroll: true })
  }
  const remove = (k: Kind, n: string) => set(k, (k === 'street' ? value.streets : value.hoods).filter((x) => x !== n))

  // a name kept from before the lists, not in them: the list's name when it is clearly that one
  const all = useMemo(() => ({ street: data.flatMap((d) => d.streets), hood: data.flatMap((d) => d.hoods) }), [data])
  const offer = (k: Kind, n: string) => {
    const pool = all[k]
    if (!pool.length || pool.includes(n) || value.manual.includes(n)) return null
    const m = clearMatch(pool, n) ?? (k === 'street' ? officialStreet(pool, n) : null)
    return m && m !== n ? m : null
  }
  const free = (k: Kind, n: string) => !!all[k].length && !all[k].includes(n) && !value.manual.includes(n)
  const swap = (k: Kind, from: string, to: string) => set(k, (k === 'street' ? value.streets : value.hoods).map((x) => (x === from ? to : x)))

  const mapCity = data.find((d) => d.map && mapNames(d.map).length > 0)
  // prompt 87: a street that was already there and is not in the list of the neighbourhood: said, never taken off.
  // prompt 87b: an official street that is tied to no neighbourhood is fine, and marked so
  const stateOf = (s: string): 'ok' | 'loose' | 'bad' | null => {
    if (!lockAll || !value.hoods.length || lock === 'loading' || lock === 'error') return null
    const all = data.filter((d) => lockedCities.includes(d.city) && idxOf(d.city)).map((d) => streetState(idxOf(d.city)!, d.streets, hoodsFor(d), s))
    return !all.length ? null : all.includes('ok') ? 'ok' : all.includes('loose') ? 'loose' : 'bad'
  }
  const unverified = !many && !!street1 && stateOf(street1) === 'bad'
  const looseOn = value.streets.filter((s) => stateOf(s) === 'loose')
  // by hand: a street only for the cities that are not locked, and never a name that is a street of a locked city
  const freeCities = cities.filter((c) => !streetsLocked(c))
  const typedKey = nameKey(typed)
  const byHand = kind !== 'street' || !lockedCities.length || (freeCities.length > 0 && !!typedKey && !data.some((d) => lockedCities.includes(d.city) && d.streets.some((x) => nameKey(x) === typedKey)))
  const chips = (k: Kind) =>
    (k === 'street' ? value.streets : value.hoods).map((n) => {
      const better = offer(k, n)
      const isManual = value.manual.includes(n)
      return (
        <span key={`${k}:${n}`} className="pl-chip-wrap">
          <span className={`pl-chip${isManual || free(k, n) ? ' is-manual' : ''}`} data-chip={k} data-name={n} data-loose={k === 'street' && looseOn.includes(n) ? '' : undefined}>
            {k === 'street' ? <MapPin aria-hidden /> : null}
            {n}
            {isManual && <em>ידני</em>}
            {k === 'street' && !isManual && looseOn.includes(n) && <em>לא שויך</em>}
            {!isManual && free(k, n) && !(k === 'street' && looseOn.includes(n)) && <em>מלפני</em>}
            <button type="button" onClick={() => remove(k, n)} aria-label={`הסרת ${n}`} data-act="remove-chip">
              <X aria-hidden />
            </button>
          </span>
          {better && (
            <button type="button" className="pl-offer" onClick={() => swap(k, n, better)} data-offer={better}>
              להחליף לשם האחיד: <b>{better}</b>
            </button>
          )}
        </span>
      )
    })

  return (
    <div className="pl" data-places={id} data-street-value={value.streets.join('|')} data-hood-value={value.hoods.join('|')}>
      {/* the city (or the cities), as blue chips */}
      <div className="pl-cities" aria-label="עיר">
        {cities.length ? cities.map((c) => <span key={c} className="pl-city">{c}</span>) : <span className="pl-hint">בוחרים קודם עיר</span>}
      </div>
      {(value.streets.length > 0 || value.hoods.length > 0) && (
        <div className="pl-chips" aria-live="polite">
          {chips('hood')}
          {chips('street')}
        </div>
      )}
      {cities.length === 0 && (
        <>
          {/* no city yet: the field is there, locked, and a tap on it says what comes first */}
          <button type="button" className="pl-lock" aria-disabled="true" aria-describedby={lockSaid ? `${id}-lock-msg` : undefined} onClick={() => setLockSaid(true)} data-lock="hood">
            <Lock aria-hidden />
            <span>{streets ? 'שכונה ורחוב' : 'שכונה'}</span>
          </button>
          {lockSaid && (
            <p className="pl-lock-msg" id={`${id}-lock-msg`} role="status" data-msg="city-first">
              קודם בוחרים עיר
            </p>
          )}
        </>
      )}
      {cities.length > 0 && (
        <>
          {/* with nothing to choose between (a field of neighbourhoods alone) one tab on its own says nothing */}
          {streets && (
            <div className="pl-kinds" role="radiogroup" aria-label="מה בוחרים">
              <button type="button" role="radio" aria-checked={kind === 'hood'} onClick={() => setKind('hood')} data-kind="hood">
                שכונה{value.hoods.length > 0 && <b className="num">{value.hoods.length}</b>}
              </button>
              <button type="button" role="radio" aria-checked={kind === 'street'} onClick={() => setKind('street')} data-kind="street">
                רחוב{value.streets.length > 0 && <b className="num">{value.streets.length}</b>}
              </button>
            </div>
          )}
          {/* prompt 87: the street of a locked city waits for its neighbourhood, and for the neighbourhood's list */}
          {kind === 'street' && lock !== 'off' && lock !== 'ok' ? (
            <div className={`pl-gate is-${lock}`} role="status" data-gate={lock}>
              {lock === 'need-hood' && (
                <>
                  <Lock aria-hidden />
                  <p data-msg="hood-first">
                    <b>בחרו שכונה קודם</b>
                    <span>הרחובות מוצגים לפי השכונה שנבחרה.</span>
                  </p>
                  <button type="button" className="pl-gate-btn" onClick={() => setKind('hood')} data-act="to-hood">
                    לבחירת שכונה
                  </button>
                </>
              )}
              {lock === 'loading' && (
                <p data-msg="streets-loading">
                  <span className="pl-spin" aria-hidden />
                  <b>טוען רחובות לשכונה...</b>
                </p>
              )}
              {lock === 'error' && (
                <>
                  <p data-msg="streets-error">
                    <b>רשימת הרחובות לא נטענה</b>
                    <span>בלי הרשימה אי אפשר לבחור רחוב. בודקים את החיבור ומנסים שוב.</span>
                  </p>
                  <button type="button" className="pl-gate-btn" onClick={retry} data-act="retry-streets">
                    לנסות שוב
                  </button>
                </>
              )}
              {lock === 'none' && (
                <p data-msg="no-street-list">
                  <b>לשכונה זו עדיין אין רשימת רחובות מאומתת - אפשר להמשיך בלי רחוב</b>
                </p>
              )}
            </div>
          ) : (
          <label className="pl-search">
            <Search aria-hidden />
            <input
              ref={box}
              className="input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              // inside a form (the sign-up page) Enter must not send the form
              onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
              placeholder={kind === 'street' ? (street1 ? 'להחלפה, מקלידים רחוב אחר' : lock === 'ok' ? 'חיפוש רחוב בשכונה שנבחרה' : 'מקלידים שם של רחוב') : 'מקלידים שם של שכונה'}
              aria-label={kind === 'street' ? 'חיפוש רחוב' : 'חיפוש שכונה'}
              autoComplete="off"
              enterKeyHint="search"
              data-f={`${kind}-search`}
            />
          </label>
          )}
          {dropped && value.streets.length === 0 && (
            <p className="pl-dropped" role="status" data-msg="street-cleared">
              {dropped === 'loose' ? 'הרחוב הקודם ומספרי הבניין/דירה הוסרו כי השכונה הוחלפה. בוחרים רחוב מחדש ומוודאים שהוא מתאים לשכונה.' : 'הרחוב הקודם ומספרי הבניין/דירה הוסרו כי הרחוב אינו נמצא בשכונה שנבחרה'}
            </p>
          )}
          {/* prompt 87b: the neighbourhood has no streets of its own: the official list of the city is what is offered */}
          {kind === 'street' && lock === 'ok' && groups.main.length === 0 && (
            <p className="pl-calm" role="status" data-msg="hood-no-mapping">
              לשכונה זו עדיין אין שיוך רחובות מלא - מוצגים רחובות מהרשימה הרשמית של העיר (כדאי לוודא התאמה). אפשר גם להמשיך בלי רחוב.
            </p>
          )}
          {looseOn.length > 0 && (
            <p className="pl-loose" role="status" data-msg="street-loose">
              <MapPin aria-hidden /> {looseOn.length > 1 ? looseOn.join(', ') + ': ' : ''}לא שויך לשכונה - כדאי לוודא התאמה
            </p>
          )}
          {unverified && (
            <p className="pl-unverified" data-msg="street-unverified">
              הרחוב השמור לא נמצא ברשימת הרחובות המאומתת של השכונה. הוא נשאר כמו שהוא, עד שמשנים שכונה או רחוב.
            </p>
          )}
          {/* prompt 81: a property stands in one street: another one takes its place, and is never added to it */}
          {!many && streets && kind === 'street' && street1 && (
            <p className="pl-one" data-msg="one-street">
              לנכס יש רחוב אחד. בחירה ברחוב אחר מחליפה אותו.
            </p>
          )}
          {/* prompt 71: the street filled the neighbourhood in, and says so */}
          {filled && filled.street === value.streets[0] && filled.hood === value.hoods[0] && (
            <p className="pl-filled" role="status" data-msg="hood-filled">
              <Check aria-hidden /> השכונה מולאה לפי הרחוב: <b>{filled.hood}</b>. אפשר לתקן.
            </p>
          )}
          {/* prompt 71: a street that runs through several neighbourhoods offers only those, before anything is typed */}
          {kind === 'hood' && !typed.trim() && offerNear && (
            <div className="pl-list is-near" role="listbox" aria-label={`השכונות של ${value.streets[0]}`} data-list="near">
              <span className="pl-group" role="presentation">
                {value.streets[0]} עובר בכמה שכונות. באיזו הנכס?
              </span>
              {near.map((n) => (
                <button key={n} type="button" role="option" aria-selected={false} className="pl-row" onClick={() => toggle(n)} data-pick={n}>
                  <span className="pl-box" aria-hidden />
                  <span className="pl-row-name">{n}</span>
                </button>
              ))}
            </div>
          )}
          {(typed.trim() || browse) && !(kind === 'street' && lock !== 'off' && lock !== 'ok') && (
            <div className="pl-list" role="listbox" aria-multiselectable={many} data-list={kind} data-browse={browse || undefined}>
              {browse && groups.main.length > 0 && (
                <span className="pl-group" role="presentation" data-group="hood-streets">
                  הרחובות בשכונה שנבחרה ({groups.main.length})
                </span>
              )}
              {shown.length ? (
                shown.map((x, i) => {
                  const on = list.includes(x.name)
                  return (
                    <Fragment key={`${x.g ?? ''}:${x.city}:${x.name}`}>
                      {x.g === 'loose' && shown[i - 1]?.g !== 'loose' && (
                        <span className="pl-group is-loose" role="presentation" data-group="loose-streets">
                          רחובות מהרשימה הרשמית שעדיין לא שויכו לשכונה
                        </span>
                      )}
                      {several && (shown[i - 1]?.city !== x.city || shown[i - 1]?.g !== x.g) && (
                        <span className="pl-group" role="presentation" data-group={x.city}>
                          {x.city}
                        </span>
                      )}
                      <button type="button" role="option" aria-selected={on} className="pl-row" onClick={() => toggle(x.name)} data-pick={x.name} data-g={x.g} data-of={several ? x.city : undefined} aria-label={several ? `${x.name}, ${x.city}` : undefined}>
                        <span className="pl-box" aria-hidden>
                          {on && <Check />}
                        </span>
                        <span className="pl-row-name">{x.name}</span>
                      </button>
                    </Fragment>
                  )
                })
              ) : kind === 'street' && lock === 'ok' ? (
                <div className="pl-none is-locked" data-msg="no-street-in-hood">
                  <p>אין רחוב תואם בשכונה שנבחרה</p>
                  <div className="pl-none-acts">
                    <button
                      type="button"
                      className="pl-gate-btn"
                      onClick={() => {
                        setTyped('')
                        box.current?.focus({ preventScroll: true })
                      }}
                      data-act="clear-search"
                    >
                      ניקוי חיפוש
                    </button>
                    <button type="button" className="pl-link" onClick={() => setKind('hood')} data-act="change-hood">
                      שינוי שכונה
                    </button>
                  </div>
                </div>
              ) : (
                <p className="pl-none">{data.length ? 'לא נמצא ברשימה.' : loadedFor === key ? 'אין לנו עדיין רשימה לעיר הזאת. אפשר להוסיף ידנית.' : 'טוענים את הרשימה'}</p>
              )}
              {browse && groups.loose.length > LOOSE_BROWSE && (
                <p className="pl-more" data-msg="loose-more">
                  מוצגים {LOOSE_BROWSE} מתוך {groups.loose.length}. מקלידים שם של רחוב כדי למצוא את השאר.
                </p>
              )}
              {/* prompt 87: a locked city has no way around its list. Beside a free city, by hand is for that city only */}
              {byHand && typed.trim() && (
                <button type="button" className="pl-manual" onClick={addByHand} data-act="manual" data-manual-for={kind === 'street' && lockedCities.length ? freeCities.join('|') : undefined}>
                  <PenLine aria-hidden /> לא מצאתי, להוסיף ידנית{kind === 'street' && lockedCities.length ? ` ב${freeCities.join(', ')}` : ''}: <b>{typed.trim()}</b>
                </button>
              )}
            </div>
          )}
          {kind === 'hood' && cities.some(hasMap) && (
            <button type="button" className="pl-map-btn" onClick={() => mapCity && setMapOf(mapCity)} disabled={!mapCity} data-act="open-map">
              <MapIcon aria-hidden /> בחירה מהמפה
              <b>{many ? 'אפשר כמה שכונות' : 'השכונה על המפה'}</b>
            </button>
          )}
        </>
      )}
      {mapOf?.map && (
        <HoodMap
          open
          what={what}
          places={mapOf}
          picked={value.hoods.filter((h) => mapNames(mapOf.map!).includes(h))}
          many={many}
          onClose={() => setMapOf(null)}
          onDone={(onMap) => {
            // what was picked on the map replaces what was picked of this city's map; the rest stays
            const offMap = value.hoods.filter((h) => !mapNames(mapOf.map!).includes(h))
            set('hood', many ? [...offMap, ...onMap] : onMap.slice(0, 1).length ? onMap.slice(0, 1) : offMap)
            setMapOf(null)
          }}
        />
      )}
    </div>
  )
}
