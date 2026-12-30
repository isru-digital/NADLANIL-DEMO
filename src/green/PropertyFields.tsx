import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Eye, Home, Lock, Search } from 'lucide-react'
import { formatPriceShort } from '../data/demo'
import type { CrmItem } from '../data/demo'
import { DEALS } from '../config/deal'
import { rentProblem, rentTooHigh } from '../config/priceLimits'
import type { Deal } from '../config/deal'
import { useStore } from '../store'
import { allExtras, knownCities, titleOf } from './whatsapp'
import { CATEGORIES, commercialExtras } from '../crm/categories'
import type { PropCategory } from '../crm/categories'
import { DEFAULT_KIND, KINDS, hasRooms, isKind, kindTitle } from '../config/propertyTypes'
import { DESC_MAX, cleanDesc, descProblem } from '../config/propDesc'
import { addressLine, streetOf } from '../community/place'
import { Toggle } from '../components/Toggle'
import { CityFind } from '../components/CityFind'
import { PlacePicker } from '../components/PlacePicker'
import { streetVerdict } from '../config/places'
import { CoopField, PriceField } from './PriceCoop'
import { coopFits } from '../config/coop'

/**
 * The fields of a property (prompt 35: moved here from GreenActions as they were, so the new CRM card and a new seller
 * or landlord fill the very same form, with the same musts, and save the same card).
 */
export type Draft = {
  kind: 'property' | 'request'
  city: string
  rooms: string
  price: string
  /** prompt 111: a monthly rent that was read from an ad or a message, was above the ceiling, and so was not filled in */
  priceDropped?: number
  extras: string[]
  /** step 1: "מגורים" or "מסחרי" ('' until it is picked); step 2: the kind, one of that group's list */
  category: PropCategory | ''
  ptype: string
  /** sale or rent: '' until it is picked, and a property is not saved without it (prompt 34) */
  deal: Deal | ''
  sqm: string
  /** the address: the city, the neighbourhood and the street are shown in the community; the building's number only
      when `showHouseNo` is on; the flat's number stays on the broker's own card */
  hood: string
  street: string
  houseNo: string
  aptNo: string
  /** the names that were added by hand, not picked from the city's lists */
  placeManual: string[]
  showHouseNo: boolean
  /** "להעלות גם כסטורי" */
  asStory: boolean
  /** "עמלת שת"פ" in percent (0 to 1); null until it is chosen, and a property cannot be saved without it */
  coopPct: number | null
  /** parking spaces: null = not chosen yet, 3 = three or more */
  parking: number | null
  renewal: boolean
  /** "מצב הנכס": one of CONDITIONS, or '' until it is picked */
  condition: string
  /** what an ad pasted from Yad2 says and the card has no field for (floor, size, entry, the description): the card's note */
  notes: string
  /** "תיאור הנכס": free words that go up with the property (never a phone, never a client's name) */
  desc: string
}
export const emptyDraft: Draft = { kind: 'property', city: 'פתח תקווה', rooms: '4', price: '', extras: [], category: '', ptype: '', deal: '', sqm: '', hood: '', street: '', houseNo: '', aptNo: '', placeManual: [], showHouseNo: false, asStory: false, coopPct: null, parking: null, renewal: false, condition: '', notes: '', desc: '' }
/** no rooms, a size in square metres: a commercial property, or a plot of land */
export const bySize = (d: Draft) => d.kind === 'property' && !!d.category && !hasRooms(d.category, d.ptype || DEFAULT_KIND[d.category])
export const num = (s: string) => Number(s.replace(/[^\d.]/g, '')) || 0

/** rooms as big buttons: the usual sizes, and "6+" for six and more */
const ROOMS = ['1.5', '2', '2.5', '3', '3.5', '4', '4.5', '5', '5.5', '6+']
const PARKING: [number, string][] = [
  [0, 'אין'],
  [1, '1'],
  [2, '2'],
  [3, '3+'],
]
/** "מצב הנכס" (Itzik 25.11.2026): five tags, one is picked */
export const CONDITIONS = ['חדש מקבלן', 'חדש עד 5 שנים', 'משופץ', 'שמור', 'דרוש שיפוץ']
/** the cities shown first, before "עוד ערים" */
const FIRST_CITIES = ['תל אביב', 'רמת גן', 'פתח תקווה', 'חיפה', 'ירושלים', 'באר שבע', 'נתניה', 'ראשון לציון']

function CityPick({ city, onPick }: { city: string; onPick: (c: string) => void }) {
  const { myCities } = useStore()
  const [all, setAll] = useState(false)
  // a city found by the search (26.11.2026) is not one of the shortcuts, and still shows as the one picked
  const first = [...new Set([city, ...myCities, ...FIRST_CITIES])].filter((c) => c && (c === city || knownCities.includes(c))).slice(0, 9)
  const shown = all ? [...knownCities].sort((a, b) => a.localeCompare(b, 'he')) : first
  return (
    <div className="field" data-f="city">
      <span className="field-label">עיר</span>
      <div className="ga-picks" role="group" aria-label="עיר">
        {shown.map((c) => (
          <button key={c} type="button" className="ga-pick" aria-pressed={city === c} onClick={() => onPick(c)} data-city={c}>
            {c}
          </button>
        ))}
        <button type="button" className="ga-pick is-more" aria-expanded={all} onClick={() => setAll(!all)} data-act="more-cities">
          {all ? 'פחות ערים' : 'עוד ערים'}
        </button>
      </div>
      <CityFind id="property" picked={city ? [city] : []} onPick={onPick} />
    </div>
  )
}

/** The fields a property or a request is made of; shared by the CRM card and the WhatsApp confirmation. */
/**
 * The fields of a card. `kinds` are the two words of the "מה זה?" choice; without them the choice is not shown at
 * all and the card is a property (Itzik 23.11.2026: a card in the CRM is a property. A client who is looking is
 * added in "לקוחות", where the form asks everything a search needs).
 */
export function Fields({ draft, set, kinds, categories = false, full = false, place = false, missing = false, missingCoop = false, missingHood = false, missingDeal = false, missingStreet = false, missingPrice = false }: { missingPrice?: boolean; draft: Draft; set: (d: Partial<Draft>) => void; kinds?: [string, string]; categories?: boolean; full?: boolean; place?: boolean; missing?: boolean; missingCoop?: boolean; missingHood?: boolean; missingDeal?: boolean; missingStreet?: boolean }) {
  const property = draft.kind === 'property'
  // a commercial property (and a plot of land) is measured in square metres; a commercial one has its own extras
  const commercial = categories && bySize(draft)
  const business = categories && property && draft.category === 'business'
  // the CRM card asks for parking as a number, so "חניה" leaves the list of extras there
  // prompt 60: "משופצת" is no longer offered for a property (its state is the "מצב הנכס" field). A card that already
  // has it keeps it: the word stays in draft.extras and is saved as it was, it is only not shown as a choice here.
  const extras = (business ? commercialExtras : allExtras).filter((x) => !(full && property && x === 'חניה') && !(property && x === 'משופצת'))
  // what every broker in the community will see of the address, as it is being typed
  const seen = addressLine({ street: streetOf({ street: draft.street.trim(), houseNo: draft.showHouseNo ? draft.houseNo.trim() : '' }), hood: draft.hood, city: draft.city })
  const roomsOn = (r: string) => (r === '6+' ? num(draft.rooms) >= 6 : draft.rooms === r)
  // prompt 87: a save that was stopped because the street is not inside the neighbourhood picked says so at the address
  const street = missingStreet && property ? streetVerdict(draft.city, [draft.hood], draft.street) : 'free'
  const streetErr =
    street === 'bad' || street === 'wait' ? (
      <em className="pf-err" role="alert" data-err="street">
        {street === 'wait' ? 'רשימת הרחובות של העיר עוד לא נטענה. מחכים רגע ושומרים שוב.' : 'הרחוב לא נמצא בשכונה שנבחרה. בוחרים רחוב מרשימת השכונה, או מסירים אותו ושומרים בלי רחוב.'}
      </em>
    ) : null
  return (
    <div className="ga-fields">
      {kinds && (
        <div className="field">
          <span className="field-label">מה זה?</span>
          <div className="ga-picks is-two" role="group" aria-label="מה זה">
            <button type="button" className="ga-pick is-big" aria-pressed={property} onClick={() => set({ kind: 'property' })}>
              <Home /> {kinds[0]}
            </button>
            <button type="button" className="ga-pick is-big" aria-pressed={!property} onClick={() => set({ kind: 'request' })}>
              <Search /> {kinds[1]}
            </button>
          </div>
        </div>
      )}
      {categories && property && (
        <div className="field pf-step" data-f="category">
          <span className="field-label">סוג הנכס</span>
          {/* step 1: two big buttons */}
          <div className="pf-groups" role="group" aria-label="מגורים או מסחרי">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                className="pf-group"
                aria-pressed={draft.category === c.id}
                data-cat={c.id}
                onClick={() => {
                  if (draft.category === c.id) return
                  // the two lists of extras are different: keep only what the new group also has; a kind that is in
                  // both lists (a plot of land) stays picked, any other one is picked again from the new list
                  const list = c.id === 'home' ? allExtras : commercialExtras
                  set({ category: c.id, ptype: isKind(c.id, draft.ptype) ? draft.ptype : '', extras: draft.extras.filter((x) => list.includes(x)) })
                }}
              >
                <c.icon aria-hidden /> {c.label}
              </button>
            ))}
          </div>
          {/* step 2: the kinds of the group that was picked */}
          <AnimatePresence initial={false} mode="wait">
            {draft.category && (
              <motion.div key={draft.category} className="pf-kinds" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }}>
                <div className="pf-kinds-in" data-f="kinds" data-group={draft.category}>
                  <span id="pf-kinds-label">{draft.category === 'business' ? 'איזה נכס מסחרי?' : 'איזה נכס למגורים?'}</span>
                  <div className="pf-kinds-list" role="group" aria-labelledby="pf-kinds-label">
                    {KINDS[draft.category].map((k) => (
                      <button key={k} type="button" className="pf-kind" aria-pressed={draft.ptype === k} onClick={() => set({ ptype: k })} data-kind={k}>
                        {draft.ptype === k && <Check aria-hidden />}
                        {k}
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          {missing && (!draft.category || !draft.ptype) && (
            <em className="pf-err" role="alert" data-err="kind">
              {draft.category ? 'בוחרים איזה נכס זה מהרשימה.' : 'בוחרים קודם: מגורים או מסחרי.'}
            </em>
          )}
        </div>
      )}

      {/* prompt 34: two buttons; the price right below is then for the whole property or by the month */}
      {property && (
        <div className="field" data-f="deal">
          <span className="field-label">מכירה או השכרה</span>
          <div className="ga-picks is-two" role="group" aria-label="מכירה או השכרה">
            {DEALS.map(([id, label]) => (
              <button key={id} type="button" className="ga-pick is-big" aria-pressed={draft.deal === id} onClick={() => set({ deal: id })} data-deal={id}>
                {draft.deal === id && <Check aria-hidden />}
                {label}
              </button>
            ))}
          </div>
          {missingDeal && !draft.deal && (
            <em className="pf-err" role="alert" data-err="deal">
              בוחרים: מכירה או השכרה.
            </em>
          )}
        </div>
      )}

      <CityPick city={draft.city} onPick={(city) => set(city === draft.city ? { city } : { city, street: '', hood: '', houseNo: '', aptNo: '', placeManual: [] })} />

      {/* prompt 32: the WhatsApp window shows the neighbourhood and the street it read, to check or change */}
      {place && !full && (
        <fieldset className="ga-address" data-f="address">
          <legend className="field-label">
            שכונה ורחוב <small className="pf-need">לא חובה</small>
          </legend>
          <PlacePicker
            id="wa"
            cities={[draft.city]}
            what={property ? 'property' : 'client'}
            value={{ streets: draft.street ? [draft.street] : [], hoods: draft.hood ? [draft.hood] : [], manual: draft.placeManual }}
            // prompt 87: a street taken off because it is not in the new neighbourhood takes its building and flat with it
            onChange={(p, info) => set({ street: p.streets[0] ?? '', hood: p.hoods[0] ?? '', placeManual: p.manual, ...(info?.streetDropped ? { houseNo: '', aptNo: '' } : {}) })}
          />
          {streetErr}
        </fieldset>
      )}
      {full && property && (
        <fieldset className="ga-address" data-f="address">
          {/* prompt 28: the neighbourhood is a must, the street is not, and the legend says so before anything is pressed */}
          <legend className="field-label">
            הכתובת <small className="pf-need">שכונה חובה, רחוב לא חובה</small>
          </legend>
          {/* the street and the neighbourhood from the lists of the city (or the map), one of each (22.11.2026) */}
          <PlacePicker
            id="property"
            cities={[draft.city]}
            value={{ streets: draft.street ? [draft.street] : [], hoods: draft.hood ? [draft.hood] : [], manual: draft.placeManual }}
            // prompt 87: a street taken off because it is not in the new neighbourhood takes its building and flat with it
            onChange={(p, info) => set({ street: p.streets[0] ?? '', hood: p.hoods[0] ?? '', placeManual: p.manual, ...(info?.streetDropped ? { houseNo: '', aptNo: '' } : {}) })}
          />
          {/* a card with no neighbourhood is not saved: said here, at the picker, and gone once one is picked */}
          {missingHood && !draft.hood.trim() && (
            <em className="pf-err" role="alert" data-err="hood">
              חסרה שכונה. בוחרים שכונה מהרשימה או מהמפה, ואז שומרים.
            </em>
          )}
          {streetErr}
          <div className="ga-address-row is-two">
            <label className="field is-no">
              <span className="field-sub">מספר בניין</span>
              <input className="input num" inputMode="numeric" value={draft.houseNo} onChange={(e) => set({ houseNo: e.target.value })} placeholder="12" autoComplete="off" enterKeyHint="next" data-f="house" />
            </label>
            <label className="field is-no">
              <span className="field-sub">דירה</span>
              <input className="input num" inputMode="numeric" value={draft.aptNo} onChange={(e) => set({ aptNo: e.target.value })} placeholder="7" autoComplete="off" enterKeyHint="next" data-f="apt" />
            </label>
          </div>
          <Toggle id="house-no" on={draft.showHouseNo} onChange={(showHouseNo) => set({ showHouseNo })} label="להציג מספר בניין" hint={draft.showHouseNo ? 'המתווכים בקהילה יראו גם את מספר הבניין.' : 'כבוי: המתווכים בקהילה רואים את הרחוב, בלי המספר.'} />
          <p className="pf-seen" data-seen aria-live="polite">
            <span>
              <Eye /> כך יראו המתווכים בקהילה
            </span>
            <b>{seen}</b>
          </p>
          <p className="ga-private">
            <Lock /> מספר הדירה והכתובת המלאה נשמרים רק אצלכם, בכרטיס שלכם. שם וטלפון של בעל הנכס לא מתפרסמים אף פעם.
          </p>
        </fieldset>
      )}

      {!commercial && (
        <div className="field" data-f="rooms">
          <span className="field-label">חדרים</span>
          <div className="ga-picks is-rooms" role="group" aria-label="חדרים">
            {ROOMS.map((r) => (
              <button key={r} type="button" className="ga-pick num" aria-pressed={roomsOn(r)} onClick={() => set({ rooms: r === '6+' ? '6' : r })} data-rooms={r}>
                <bdi dir="ltr">{r}</bdi>
              </button>
            ))}
          </div>
        </div>
      )}
      {/* prompt 34: every property has a size; it is not a must */}
      {property && (
        <label className="field">
          <span className="field-label">
            שטח, במ"ר <small className="pf-need">לא חובה</small>
          </span>
          <input className="input" inputMode="numeric" autoComplete="off" maxLength={6} value={draft.sqm} onChange={(e) => set({ sqm: e.target.value })} placeholder={commercial ? '120' : '95'} data-f="sqm" />
        </label>
      )}

      {/* a property: the price on a slider, and "עמלת שת"פ" (a must) right under it; a buyer's budget stays a box */}
      {property ? (
        <>
          <PriceField price={num(draft.price)} onPrice={(n) => set({ price: String(n), priceDropped: 0 })} rent={draft.deal === 'rent'} group={draft.category} dropped={draft.priceDropped || 0} missing={missingPrice} />
          <CoopField pct={draft.coopPct} price={num(draft.price)} onPct={(coopPct) => set({ coopPct })} missing={missingCoop} rent={draft.deal === 'rent'} />
        </>
      ) : (
        <label className="field">
          <span className="field-label">תקציב, בשקלים</span>
          <input className="input num" inputMode="numeric" value={draft.price} onChange={(e) => set({ price: e.target.value })} placeholder="למשל 2,650,000" data-f="price" />
          {num(draft.price) > 0 && <small className="ga-price-say">{formatPriceShort(num(draft.price))}</small>}
        </label>
      )}

      {full && property && (
        <div className="field" data-f="parking">
          <span className="field-label">חניה</span>
          <div className="ga-seg" role="radiogroup" aria-label="מספר חניות">
            {PARKING.map(([n, label]) => (
              <button key={n} type="button" role="radio" aria-checked={draft.parking === n} className="ga-seg-btn num" onClick={() => set({ parking: n })} data-parking={n}>
                <bdi dir="ltr">{label}</bdi>
              </button>
            ))}
          </div>
        </div>
      )}

      {full && property && (
        <div className="field" data-f="condition">
          <span className="field-label">מצב הנכס</span>
          <div className="ga-picks" role="group" aria-label="מצב הנכס">
            {CONDITIONS.map((c) => (
              <button key={c} type="button" className="ga-pick" aria-pressed={draft.condition === c} onClick={() => set({ condition: draft.condition === c ? '' : c })} data-condition={c}>
                {draft.condition === c && <Check aria-hidden />}
                {c}
              </button>
            ))}
          </div>
        </div>
      )}

      {full && property && (
        <button type="button" role="switch" aria-checked={draft.renewal} className="ga-renew" onClick={() => set({ renewal: !draft.renewal })} data-f="renewal">
          <span className="ga-renew-box" aria-hidden>
            {draft.renewal && <Check />}
          </span>
          <span className="ga-renew-text">
            <b>מיועד להתחדשות עירונית</b>
            <small>תמ"א 38 או פינוי בינוי. יופיע כתגית בכרטיס ובדף הנכס.</small>
          </span>
        </button>
      )}

      <div className="field">
        <span className="field-label">תוספות</span>
        <div className="ga-picks" role="group" aria-label="תוספות">
          {extras.map((x) => (
            <button
              key={x}
              type="button"
              className="ga-pick"
              aria-pressed={draft.extras.includes(x)}
              onClick={() => set({ extras: draft.extras.includes(x) ? draft.extras.filter((e) => e !== x) : [...draft.extras, x] })}
            >
              {x}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * "תיאור הנכס" (Itzik 27.11.2026): a few free lines, not a must. They show on the property's page and on its post, so
 * the note under the box says what does not belong there, and a phone number or the owner's name is said at the box.
 */
export function DescField({ desc, owner, onChange, showProblem }: { desc: string; owner: string; onChange: (v: string) => void; showProblem: boolean }) {
  const problem = descProblem(desc, owner)
  // a phone number is said the moment it is typed; the owner's name only once saving was tried, so typing is not nagged
  const say = problem === 'phone' || (problem === 'name' && showProblem) ? problem : ''
  return (
    <div className="field ga-desc" data-f="desc">
      <label className="field-label" htmlFor="ga-desc">
        תיאור הנכס <small>(לא חובה)</small>
      </label>
      <textarea
        id="ga-desc"
        className="textarea"
        rows={4}
        maxLength={DESC_MAX}
        value={desc}
        onChange={(e) => onChange(e.target.value)}
        placeholder="לדוגמה: דירה מוארת עם שלושה כיווני אוויר, משופצת מהיסוד, קרובה לפארק ולבתי הספר."
        aria-describedby="ga-desc-note"
        aria-invalid={say ? true : undefined}
        data-f="desc-text"
      />
      <div className="ga-desc-foot">
        <p className="ga-desc-note" id="ga-desc-note" data-note="desc">
          <Lock aria-hidden /> התיאור מופיע בדף הנכס ובפוסט בקהילה. בלי טלפון ובלי שם של לקוח.
        </p>
        <span className="ga-desc-count num" aria-hidden data-count>
          {desc.length}/{DESC_MAX}
        </span>
      </div>
      {say && (
        <em className="pf-err" role="alert" data-err="desc">
          {say === 'phone' ? 'יש מספר טלפון בתיאור. מוחקים אותו, והתיאור יישמר.' : 'שם בעל הנכס מופיע בתיאור. מוחקים אותו, והתיאור יישמר.'}
        </em>
      )}
    </div>
  )
}

/** what stops a card from being saved, said at its field */
export type Miss = { kind?: boolean; deal?: boolean; hood?: boolean; coop?: boolean; story?: boolean; desc?: boolean; street?: boolean; price?: boolean }

/**
 * prompt 111: the save button is off while the price is above the ceiling of a monthly rent. A price that an import
 * left out keeps it off only where the save also puts the property up in the feed (`needPrice`): a card of the CRM
 * may be saved with no price, and the line about the import stays in view.
 */
export const rentBlocks = (d: Draft | null | undefined, needPrice = false) => !!d && d.kind === 'property' && d.deal === 'rent' && (rentTooHigh('rent', d.category, num(d.price)) || (needPrice && !!d.priceDropped && !num(d.price)))

/**
 * null when the card can be saved. Round 2 of prompt 111: a card of the CRM may be a rent with no price; one that
 * goes up in the feed with this save (`needPrice`) may not.
 */
export function missOf(card: Draft, client: string, photos: string[], needPrice = false): Miss | null {
  const property = card.kind === 'property'
  // a property needs its kind, and a story needs a picture: said at the field itself, and brought into view
  // the description is read by every broker: one with a phone number or the owner's name in it does not go up
  // prompt 28: and a property is not saved without its neighbourhood (the street stays a choice)
  const miss = { kind: property && (!card.category || !card.ptype), deal: property && !card.deal, hood: property && !card.hood.trim(), coop: property && !coopFits(card.coopPct, card.deal || undefined), desc: property && !!descProblem(card.desc, client), price: property && !!rentProblem(card.deal, card.category, num(card.price), !needPrice), story: property && card.asStory && photos.length === 0 }
  // prompt 87: in a locked city a street that is not inside the neighbourhood picked is not saved, however it got
  // into the form (a paste, a draft, a quick hand); while the city's list has not come the save waits for it
  const sv = property ? streetVerdict(card.city, [card.hood.trim()], card.street) : 'free'
  const all = { ...miss, street: sv === 'bad' || sv === 'wait' }
  return Object.values(all).some(Boolean) ? all : null
}

/** brings the first field that stops the card into view */
export function showMiss(miss: Miss) {
  const first = miss.kind ? '.ga [data-f="category"]' : miss.deal ? '.ga [data-f="deal"]' : miss.hood || miss.street ? '.ga [data-f="address"]' : miss.price ? '.ga [data-f="price-field"]' : miss.coop ? '.ga [data-f="coop"]' : miss.desc ? '.ga [data-f="desc"]' : '.ga [data-toggle="as-story"]'
  window.setTimeout(() => document.querySelector(first)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60)
}

/** the form as a card of the CRM. `client` stays on the card: it is never read by what goes up to the community */
export function cardToItem(card: Draft, client: string, photos: string[]): CrmItem {
  const rooms = num(card.rooms)
  const property = card.kind === 'property'
  const group = card.category || 'home'
  const commercial = bySize(card)
  return {
    id: `n${Date.now()}`,
    kind: property ? 'property' : 'client',
    title: property ? kindTitle(group, card.ptype, { rooms: rooms || null, sqm: num(card.sqm) || null, city: card.city }) : titleOf(card.kind, rooms || null, card.city),
    // the area is the city and the neighbourhood: this is what the community sees
    area: card.kind === 'property' && card.hood.trim() ? `${card.city} - ${card.hood.trim()}` : card.city,
    city: card.city,
    ...(card.kind === 'property'
      ? {
          neighborhood: card.hood.trim() || undefined,
          street: card.street.trim() || undefined,
          houseNo: card.houseNo.trim() || undefined,
          aptNo: card.aptNo.trim() || undefined,
          placeManual: card.placeManual.length ? card.placeManual : undefined,
          // always a yes or a no: a card that carries this was saved under the rule that the street is shown
          showHouseNo: card.showHouseNo,
          parking: card.parking ?? undefined,
          renewal: card.renewal || undefined,
          condition: card.condition || undefined,
          desc: cleanDesc(card.desc) || undefined,
          extras: card.extras.length ? card.extras : undefined,
          asStory: card.asStory || undefined,
          coopPct: card.coopPct ?? undefined,
        }
      : {}),
    rooms: commercial ? '-' : card.rooms || '-',
    sqm: property ? num(card.sqm) || undefined : undefined,
    deal: property ? card.deal || undefined : undefined,
    category: property ? group : undefined,
    ptype: property ? card.ptype : undefined,
    price: num(card.price),
    status: 'new',
    client: client.trim() || (card.kind === 'property' ? 'בעל הנכס' : 'לקוח חדש'),
    // the extras, and what a pasted ad said that has no field of its own (only on the broker's own card)
    note: [card.extras.join(', '), card.kind === 'property' ? card.notes.trim() : ''].filter(Boolean).join('\n'),
    updated: 'נוסף עכשיו',
    // photos belong to a property only; the first one is the card's and the post's picture
    image: card.kind === 'property' ? photos[0] : undefined,
    images: card.kind === 'property' && photos.length ? photos : undefined,
    search: card.kind === 'request' ? { cities: [card.city], roomsMin: Math.floor(rooms) || 1, roomsMax: Math.ceil(rooms) || 6, budget: num(card.price), wants: card.extras } : undefined,
  }
}
