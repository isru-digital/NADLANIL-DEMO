import { useEffect, useState } from 'react'
import { ArrowUp, Clock3 } from 'lucide-react'
import { bumpReadyAt, canBump, waitWords, type CommunityItem } from '../data/demo'
import { useStore } from '../store'
import '../styles/bump-timer.css'

/**
 * Prompt 62 (17.12.2026): "הקפצה" with a countdown. The rule is the one that was already there: 24 hours (BUMP_GAP)
 * from when the post was published (`at`) or last lifted (`bumpedAt`), both kept on the post itself, so the count is
 * right after a refresh too. While it waits, the button says "הקפצה הבאה בעוד 23:59" and ticks every minute; the
 * moment the time is up it turns back into "הקפצה", ready. Pressed early, it still says when, as before.
 */

/** hours and minutes left, "23:59": whole minutes, never 00:00 while there is still time */
export function clockOf(ms: number): string {
  const mins = Math.max(1, Math.floor(ms / 60000))
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** the same wait in words, for a screen reader: "23 שעות ו-59 דקות" */
function spokenOf(ms: number): string {
  const mins = Math.max(1, Math.floor(ms / 60000))
  const h = Math.floor(mins / 60)
  const m = mins % 60
  const hs = h === 0 ? '' : h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`
  const ms_ = m === 0 ? '' : m === 1 ? 'דקה' : `${m} דקות`
  return [hs, ms_].filter(Boolean).join(' ו-')
}

/**
 * "now", read again at every render (so a lift just made counts from that moment), and a render brought at every
 * change of the minute shown and exactly when the wait ends
 */
function useBumpClock(readyAt: number): number {
  const [tick, setTick] = useState(0)
  const now = Date.now()
  useEffect(() => {
    const left = readyAt - Date.now()
    if (left <= 0) return
    // the next moment the minutes on the clock change, or the end of the wait if it comes first
    const step = left % 60000 || 60000
    const t = window.setTimeout(() => setTick((n) => n + 1), Math.min(step, left) + 30)
    return () => window.clearTimeout(t)
  }, [readyAt, tick])
  useEffect(() => {
    // a phone that slept, or a tab that came back: the clock is read again at once
    const wake = () => document.visibilityState === 'visible' && setTick((n) => n + 1)
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('focus', wake)
    return () => {
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('focus', wake)
    }
  }, [])
  return now
}

export function BumpButton({ post, className, done }: { post: CommunityItem; className: string; done: string }) {
  const { bumpItem, toast } = useStore()
  const readyAt = bumpReadyAt(post)
  const now = useBumpClock(readyAt)
  const ready = canBump(post, now)
  const left = readyAt - now
  return (
    <button
      type="button"
      className={`${className}${ready ? '' : ' is-waiting'}`}
      aria-disabled={!ready}
      aria-label={ready ? undefined : `הקפצה הבאה בעוד ${spokenOf(left)}`}
      title={ready ? 'הפוסט יחזור לראש הפיד' : 'אפשר להקפיץ פעם ב-24 שעות'}
      data-act="bump"
      data-ready={ready ? '1' : '0'}
      data-left={ready ? undefined : clockOf(left)}
      onClick={() => {
        if (!canBump(post)) return toast(`אפשר להקפיץ שוב ${waitWords(bumpReadyAt(post) - Date.now())}`)
        // prompt 83: for a real broker the server answers, and "עלה לראש הפיד" is said only when it did
        const went = bumpItem(post.id)
        if (went instanceof Promise) return void went.then((ok) => ok && toast(done))
        toast(done)
      }}
    >
      {ready ? (
        <>
          <ArrowUp aria-hidden /> הקפצה
        </>
      ) : (
        <span className="bump-clock" data-bump-timer>
          <Clock3 aria-hidden />
          <span className="bump-clock-words">הקפצה הבאה בעוד</span>
          <span className="num bump-clock-time" dir="ltr">
            {clockOf(left)}
          </span>
        </span>
      )}
    </button>
  )
}
