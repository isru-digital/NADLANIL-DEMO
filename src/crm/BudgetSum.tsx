import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Pencil } from 'lucide-react'
import { priceCaret, priceDigits, priceGroups } from '../config/coop'
import '../styles/budget-sum.css'

/**
 * Prompt 65 (17.12.2026): a sum of the client's budget ("מ-" or "עד"), typed by hand. It shows the sum in full, with
 * commas and ₪ (prompt 56); a tap opens it as a box that takes digits only and groups them while they are typed.
 * Enter or leaving the box keeps the sum; Escape, or an empty box, leaves the sum as it was.
 */
export function BudgetSum({ which, label, word, value, shown, onType }: { which: 'min' | 'max'; label: string; word: string; value: number; shown: string; onType: (n: number) => void }) {
  const [typing, setTyping] = useState(false)
  const [text, setText] = useState('')
  const box = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  useEffect(() => {
    if (typing) box.current?.select()
  }, [typing])
  useEffect(() => {
    if (caret.current !== null && box.current) {
      box.current.setSelectionRange(caret.current, caret.current)
      caret.current = null
    }
  })
  const open = () => {
    setText(priceGroups(value))
    setTyping(true)
  }
  const done = () => {
    const n = priceDigits(text)
    setTyping(false)
    if (n > 0 && n !== value) onType(n)
  }
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      done()
    }
    if (e.key === 'Escape') {
      // the form's own window closes on Escape: here it only leaves the box
      e.stopPropagation()
      setTyping(false)
    }
  }
  return (
    <span className={`nc-sum${typing ? ' is-typing' : ''}`}>
      <small>{word}</small>
      {typing ? (
        <span className="nc-sum-box">
          <input
            ref={box}
            className="num"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            value={text}
            onChange={(e) => {
              const el = e.target
              const before = el.value.slice(0, el.selectionStart ?? el.value.length).replace(/\D/g, '').length
              const shownNow = priceGroups(priceDigits(el.value))
              caret.current = priceCaret(shownNow, before)
              setText(shownNow)
            }}
            onBlur={done}
            onKeyDown={key}
            aria-label={`${label}, בשקלים`}
            data-f={`budget-${which}`}
          />
          <span aria-hidden>₪</span>
        </span>
      ) : (
        <button type="button" className="nc-sum-btn" onClick={open} aria-label={`${label}: ${shown}. לחיצה להקלדת סכום`} data-act={`type-${which}`}>
          <b className="num" data-budget={which}>
            {shown}
          </b>
          <Pencil aria-hidden />
        </button>
      )}
    </span>
  )
}
