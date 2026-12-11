import { Handshake } from 'lucide-react'
import { coopFits, coopText, monthText } from '../config/coop'
import '../styles/post-form.css'

/**
 * The tag of the fee (Itzik 22.11.2026): on the photo of a post in the feed and on the main photo of the property's
 * page, in its corner, so a broker sees at once what working together earns. A property with no fee (one published
 * before the fee existed) shows nothing: no number is made up for it.
 * 0% is not "nothing" but the best there is (Itzik 23.11.2026): each side takes from its own client, so it is said
 * in words, "שת"פ מלא".
 * Prompt 36 (Itzik 11.12.2026): the red tag read as an error. Every fee is now one gold tag, the same in the feed, on
 * the CRM's card and on the property's page: a light cream ground, a thin gold border, dark gold words and a small
 * handshake. No red and no orange near a fee. In a rental the fee is a part of a month: "שת"פ: חצי חודש".
 * A few properties of the demo are marked that way so the filter has what to show; those carry a "דוגמה" tag of
 * their own beside the fee, so no one takes them for a real property of a real broker.
 */
export function CoopBadge({ pct, at = 'photo', sample = false, deal }: { pct: unknown; at?: 'photo' | 'line'; sample?: boolean; deal?: string }) {
  if (!coopFits(pct, deal)) return null
  const full = pct === 0
  const rent = deal === 'rent'
  return (
    <span className={`coop-wrap is-${at}`}>
      <span className={`coop-badge is-${at}${full ? ' is-full' : ''}`} data-coop={pct} data-coop-deal={rent ? 'rent' : 'sale'}>
        <Handshake aria-hidden className="coop-ico" />
        {full ? (
          'שת"פ מלא'
        ) : rent ? (
          <>שת"פ: {monthText(pct)}</>
        ) : (
          <>
            עמלת שת"פ{' '}
            <bdi dir="ltr" className="num">
              {coopText(pct)}
            </bdi>
          </>
        )}
      </span>
      {sample && (
        <span className={`coop-badge is-${at} is-sample`} data-sample>
          דוגמה
        </span>
      )}
    </span>
  )
}
