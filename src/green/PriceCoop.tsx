import { type ChangeEvent, useEffect, useRef, useState } from 'react'
import { ArrowUp, Check, Handshake, X } from 'lucide-react'
import { SnapSlider } from '../components/SnapSlider'
import { COOP_STOPS, RENT_COOP_STOPS, coopFits, coopShekels, monthText, PRICE_LIKELY_LOW, PRICE_TYPED_MAX, coopAmount, coopStop, coopText, priceCaret, priceDigits, priceGroups, priceWords, shekels } from '../config/coop'
import { RENT_NO_PRICE, rentImportText, rentLimitText, rentTooHigh } from '../config/priceLimits'
import type { PropGroup } from '../config/propertyTypes'
import '../styles/post-form.css'

/**
 * The price of a property (Itzik 22.11.2026, in place of the slider): one box, the amount is typed into it. The
 * digits are grouped while they are typed, under the box the size is said in words ("2.79 מיליון שקלים") so a zero
 * that is short is seen at once, and a price under 100,000 ₪ is offered, quietly, times a thousand. What is kept is
 * a plain number, exactly as it was typed, which is what the filter of the feed and the fee's shekels read.
 * 0 means "not chosen yet".
 */
/* prompt 34: `rent` = the price is by the month, so it is low on purpose and is not offered times a thousand */
/* prompt 111: a monthly rent has a ceiling by its group. Above it the box says so at once and keeps what was typed;
   `dropped` = a price that was read from an ad or a message was above it and was not filled in; `missing` = a save
   was tried with no rent at all */
export function PriceField({ price, onPrice, rent = false, group = 'home', dropped = 0, missing = false }: { price: number; onPrice: (n: number) => void; rent?: boolean; group?: PropGroup | ''; dropped?: number; missing?: boolean }) {
  const g: PropGroup = group === 'business' ? 'business' : 'home'
  // round 2: a rent that an import found above the ceiling was not filled in: the box says the sum that was found
  const lost = rent && dropped > 0 && !price
  const over = rent && rentTooHigh('rent', g, price)
  const wrong = lost ? rentImportText(dropped) : over ? rentLimitText(g) : rent && missing && !price ? RENT_NO_PRICE : ''
  const [text, setText] = useState(() => priceGroups(price))
  const box = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  // the form can be filled from elsewhere (a WhatsApp message, a sample): the box follows the price it is given
  useEffect(() => {
    if (priceDigits(text) !== price) setText(priceGroups(price))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [price])
  // put the caret back where it was, after the digits were grouped again
  useEffect(() => {
    if (caret.current !== null && box.current) {
      box.current.setSelectionRange(caret.current, caret.current)
      caret.current = null
    }
  })
  const type = (e: ChangeEvent<HTMLInputElement>) => {
    const el = e.target
    const before = el.value.slice(0, el.selectionStart ?? el.value.length).replace(/\D/g, '').length
    const n = priceDigits(el.value)
    const shown = priceGroups(n)
    caret.current = priceCaret(shown, before)
    setText(shown)
    onPrice(n)
  }
  const clear = () => {
    setText('')
    onPrice(0)
    box.current?.focus()
  }
  const times = !rent && price > 0 && price < PRICE_LIKELY_LOW ? price * 1000 : 0
  return (
    <div className={`field pf-money${wrong ? ' is-missing' : ''}`} data-f="price-field" data-price-value={price || ''} data-price-wrong={wrong ? (lost ? 'import' : over ? 'limit' : 'empty') : undefined}>
      <label className="field-label" htmlFor="pf-price">
        {rent ? 'מחיר לחודש' : 'מחיר'}
      </label>
      <div className={`pf-amount${price ? ' is-filled' : ''}`} data-price-box>
        <span className="pf-cur" aria-hidden>
          ₪
        </span>
        <input
          ref={box}
          id="pf-price"
          className="pf-amount-in num"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="done"
          value={text}
          onChange={type}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              box.current?.blur()
            }
          }}
          placeholder={lost ? 'מחיר לחודש' : rent ? 'למשל 6,500' : 'למשל 2,790,000'}
          aria-label={rent ? 'מחיר השכירות לחודש, בשקלים' : 'מחיר הנכס, בשקלים'}
          aria-describedby={wrong ? 'pf-price-say pf-price-err' : 'pf-price-say'}
          aria-invalid={!!wrong}
          data-f="price"
        />
        {price > 0 && (
          <button type="button" className="pf-amount-clear" onClick={clear} aria-label="ניקוי המחיר" data-act="price-clear">
            <X aria-hidden />
          </button>
        )}
      </div>
      <small className={`pf-hint pf-say${price ? ' is-filled' : ''}`} id="pf-price-say" data-price-say aria-live="polite">
        {price ? `${priceWords(price)}${rent ? ' לחודש' : ''}` : 'כותבים את הסכום בספרות, והוא יסתדר לבד.'}
      </small>
      {wrong && (
        <em className="pf-err" id="pf-price-err" role="alert" data-err="rent-price">
          {wrong}
        </em>
      )}
      {times > 0 && times <= PRICE_TYPED_MAX && (
        <button type="button" className="pf-lift" onClick={() => onPrice(times)} data-act="price-x1000">
          <ArrowUp aria-hidden />
          <span>
            התכוונתם ל-<bdi className="num">{shekels(times)}</bdi>?
          </span>
        </button>
      )}
    </div>
  )
}

/**
 * "עמלת שת"פ" (Itzik 22.11.2026), a must: how much of the price the broker who brings the buyer earns, 0% to 1% in
 * steps of 0.05%. The percent is big; under it, what it is in shekels at this price. null = not chosen yet.
 */
/* prompt 36: `rent` = a rental. Its fee is a part of one month's rent, half a month at most, picked from three buttons */
export function CoopField({ pct, price, onPct, missing, rent = false }: { pct: number | null; price: number; onPct: (p: number) => void; missing?: boolean; rent?: boolean }) {
  // a percent chosen for a sale is not a part of a month: after the deal changed, it is chosen again
  const chosen = pct !== null && coopFits(pct, rent ? 'rent' : 'sale')
  const full = pct === 0
  const line = !chosen
    ? rent
      ? 'כמה ירוויח המתווך שיביא שוכר: חלק מחודש שכירות אחד, עד חצי חודש.'
      : 'כמה ירוויח המתווך שיביא קונה, באחוזים מהמחיר.'
    : full
      ? 'אין תשלום בין המתווכים: כל אחד מקבל את העמלה מהלקוח שלו.'
      : price > 0
        ? rent
          ? `בשכירות של ${shekels(price)} לחודש זה בערך ${shekels(coopShekels(price, pct, 'rent'))}`
          : `בנכס של ${shekels(price)} זה בערך ${shekels(coopAmount(price, pct))}`
        : 'בוחרים מחיר, ונראה כאן כמה זה בשקלים.'
  if (rent)
    return (
      <div className={`field pf-money pf-coop${missing && !chosen ? ' is-missing' : ''}${chosen && full ? ' is-full' : ''}`} data-f="coop" data-coop-unit="month">
        <span className="field-label">
          עמלת שת"פ <b className="pf-must">חובה</b>
        </span>
        <strong className={`pf-big is-coop${chosen ? '' : ' is-empty'}`} data-coop-show aria-live="polite">
          {!chosen ? 'בוחרים חלק מחודש' : full ? 'שת"פ מלא' : monthText(pct)}
        </strong>
        <div className="pf-months" role="group" aria-label="עמלת שת״פ, חלק מחודש שכירות אחד">
          {RENT_COOP_STOPS.map((m) => {
            const on = chosen && pct === m
            return (
              <button key={m} type="button" className={`pf-full${m === 0 ? ' is-gold' : ''}`} aria-pressed={on} onClick={() => onPct(m)} data-act={m === 0 ? 'coop-full' : undefined} data-month={m}>
                {on ? <Check aria-hidden data-mark="on" /> : <Handshake aria-hidden data-mark="off" />}
                {m === 0 ? 'שת"פ מלא' : monthText(m)}
              </button>
            )
          })}
        </div>
        <small className="pf-hint num" data-coop-line>
          {line}
        </small>
        {missing && !chosen && (
          <em className="pf-err" role="alert" data-err="coop">
            בוחרים עמלת שת"פ לפני השמירה. אפשר גם שת"פ מלא.
          </em>
        )}
      </div>
    )
  return (
    <div className={`field pf-money pf-coop${missing && !chosen ? ' is-missing' : ''}${chosen && full ? ' is-full' : ''}`} data-f="coop">
      <span className="field-label">
        עמלת שת"פ <b className="pf-must">חובה</b>
      </span>
      <div className="pf-coop-head">
        <strong className={`pf-big is-coop${chosen ? '' : ' is-empty'}`} data-coop-show aria-live="polite">
          {full ? (
            'שת"פ מלא'
          ) : (
            <bdi dir="ltr" className="num">
              {chosen ? coopText(pct) : 'בוחרים אחוז'}
            </bdi>
          )}
        </strong>
        {/* one tap for the fee that brokers ask for most (Itzik 23.11.2026). It IS the fee at 0%: the slider moves
            to its start, nothing else is kept, so the feed's "שת"פ מלא" button and the tag on the photo read it. */}
        {/* prompt 27 (Ofek): chosen and not chosen look clearly apart, by day and by night, and not by colour
            alone: chosen carries a check mark and a thick border, not chosen the handshake */}
        <button type="button" className="pf-full is-gold" aria-pressed={full} onClick={() => onPct(0)} data-act="coop-full">
          {full ? <Check aria-hidden data-mark="on" /> : <Handshake aria-hidden data-mark="off" />}
          שת"פ מלא
        </button>
      </div>
      <SnapSlider
        id="coop"
        count={COOP_STOPS.length}
        index={chosen ? coopStop(pct) : 10}
        chosen={chosen}
        onChange={(i) => onPct(COOP_STOPS[i])}
        label="עמלת שת״פ"
        valueText={chosen ? coopText(pct) : 'לא נבחרה עמלה'}
        less="פחות אחוז"
        more="יותר אחוז"
        marks={[
          { at: 0, label: '0%' },
          { at: 10, label: '0.5%' },
          { at: 20, label: '1%' },
        ]}
      />
      <small className="pf-hint num" data-coop-line>
        {line}
      </small>
      {missing && !chosen && (
        <em className="pf-err" role="alert" data-err="coop">
          בוחרים עמלת שת"פ לפני השמירה. אפשר גם 0%.
        </em>
      )}
    </div>
  )
}
