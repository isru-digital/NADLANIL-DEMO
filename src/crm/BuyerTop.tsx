import { Moon, Sun } from 'lucide-react'
import CommunityBrand from '../community/CommunityBrand'
import { dayNight, useDayNight } from '../config/dayNight'
import '../styles/buyer-share.css'

/** light or dark, one tap: in the page's top line, where it covers nothing (prompt 91; on both buyer pages since prompt 108, round 4) */
export function ModeButton() {
  const { mode } = useDayNight()
  const night = mode === 'night'
  return (
    <button type="button" className="bsp-mode" onClick={() => dayNight.set(night ? 'day' : 'night')} aria-label={night ? 'מעבר לתצוגה בהירה' : 'מעבר לתצוגה כהה'} aria-pressed={night} data-act="mode">
      {night ? <Moon aria-hidden /> : <Sun aria-hidden />}
      <span>{night ? 'כהה' : 'בהיר'}</span>
    </button>
  )
}

/**
 * Prompt 108, round 3: the top of the two pages a buyer opens, /p/:id and /p/s/:token, for a property that is offered
 * and for one that is not. The same mark on both: the logo of the community, as a picture only. A buyer is not a
 * broker, so the logo leads nowhere.
 * Round 4: the small day and night button sits at the other end of the line on both pages; the floating switch is
 * not drawn on them (it covered "על הנכס" on a phone and the banner on a desktop).
 */
export function BuyerTop() {
  return (
    <header className="pubp-top" data-buyer-top>
      <span className="pubp-brand" data-buyer-brand>
        <CommunityBrand size="sm" />
      </span>
      <ModeButton />
    </header>
  )
}
