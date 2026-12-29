import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { EARLY_PATH } from './EarlySignup'
import '../styles/invite.css'

/** the words of prompt 79, still on /n/p */
const JOIN_FIRST = 'הצטרף לקהילת המתווכים הצומחת בישראל ותתחיל להתאים נכסים לקונים כדי לייצר יותר עסקאות בצורה חכמה יותר. הפלטפורמה חינמית למתווכים.'
/** prompt 108, round 4: /p/:id speaks to nobody in the singular */
const JOIN_NEUTRAL = 'מתווכים? הקהילה של מתווכים לעסקאות עוזרת להתאים נכסים לקונים ולסגור יותר עסקאות. ההצטרפות חינמית.'

/**
 * The last thing on a property's public page (/p/:id and /n/p): a broker who was sent the link can join (prompt 79).
 *   `neutral`  the wording of /p/:id since prompt 108, round 4: it speaks to nobody in the singular
 */
export default function JoinBlock({ neutral = false }: { neutral?: boolean }) {
  return (
    <aside className="jnb" aria-label="הצטרפות לקהילת המתווכים" data-join-block>
      <p data-join-text>{neutral ? JOIN_NEUTRAL : JOIN_FIRST}</p>
      <Link to={EARLY_PATH} className="jnb-go" data-act="join-early">
        להצטרפות לקהילה
        <ArrowLeft aria-hidden />
      </Link>
    </aside>
  )
}
