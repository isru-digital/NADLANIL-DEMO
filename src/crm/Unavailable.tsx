import { SearchX } from 'lucide-react'
import { WhatsAppIcon } from '../templates/LandingTemplate'

/** what a buyer writes to the broker from the page of a property that is no longer offered */
export const UNAVAILABLE_HELLO = 'היי, ראיתי נכס שכבר לא זמין ואשמח לשמוע על נכסים דומים.'

/**
 * Prompt 108, round 2: the page a buyer gets for a frozen or sold property. Buyers are not brokers, so nothing here
 * leads to the closed community. It names the broker and offers one way on: a WhatsApp message to that broker.
 * Nothing of the property is here: no price, no photo, no address and no owner.
 *   `broker`  the name of the broker behind the link, when the server gave one
 *   `href`    the WhatsApp link to that broker; empty when the broker has no phone, and then there is no button
 */
export function Unavailable({ broker, href }: { broker?: string; href?: string }) {
  return (
    <div className="pubp-empty" data-empty="unavailable">
      <span aria-hidden>
        <SearchX />
      </span>
      <h1>הנכס כבר לא זמין</h1>
      <p>הנכס הזה כבר לא מוצע.</p>
      {broker && (
        <p className="ls-broker" data-off-broker>
          <span>לנכסים דומים אפשר לפנות אל</span>
          <strong>{broker}</strong>
        </p>
      )}
      {broker && href && (
        <a className="btn pubp-wa ls-ask" href={href} target="_blank" rel="noopener noreferrer" data-act="ask-broker-off">
          <WhatsAppIcon />
          לפנייה למתווך בוואטסאפ
        </a>
      )}
    </div>
  )
}
