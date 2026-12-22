import { ArrowLeft } from 'lucide-react'
import { WhatsAppIcon } from '../templates/LandingTemplate'
import { waLink } from '../crm/sendProperty'
import { EARLY_LINK } from './EarlySignup'
import '../styles/invite.css'

/** What a colleague reads in WhatsApp. The broker sees it there before sending, and can change it. */
export const INVITE_TEXT = `היי, אני בקהילת "מתווכים לעסקאות", קהילת שיתופי הפעולה של מתווכי ישראל. ההצטרפות חינם למתווכים, שווה להירשם:\n${EARLY_LINK}`

/**
 * "הזמנת קולגה לקהילה" (prompt 79): one line in the menu (the side menu on a computer, "עוד" on a phone). It opens the
 * broker's own WhatsApp with a short message and the link of the early sign-up; the broker picks who gets it.
 */
export default function InviteColleague({ place }: { place: 'side' | 'more' }) {
  return (
    <a href={waLink('', INVITE_TEXT)} target="_blank" rel="noopener noreferrer" className={`inv is-${place}`} data-act="invite-colleague">
      <i aria-hidden>
        <WhatsAppIcon />
      </i>
      <span>
        <strong>הזמנת קולגה לקהילה</strong>
        <small>שיתוף בוואטסאפ</small>
      </span>
      <ArrowLeft className="inv-go" aria-hidden />
    </a>
  )
}
