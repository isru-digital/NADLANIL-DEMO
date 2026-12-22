import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { EARLY_PATH } from './EarlySignup'
import '../styles/invite.css'

/** The last thing on a property's public page (/p/:id and /n/p): a broker who was sent the link can join (prompt 79). */
export default function JoinBlock() {
  return (
    <aside className="jnb" aria-label="הצטרפות לקהילת המתווכים" data-join-block>
      <p>הצטרף לקהילת המתווכים הצומחת בישראל ותתחיל להתאים נכסים לקונים כדי לייצר יותר עסקאות בצורה חכמה יותר. הפלטפורמה חינמית למתווכים.</p>
      <Link to={EARLY_PATH} className="jnb-go" data-act="join-early">
        להצטרפות לקהילה
        <ArrowLeft aria-hidden />
      </Link>
    </aside>
  )
}
