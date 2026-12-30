import { Fragment, useEffect } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { COMMUNITY_NAME } from '../config/community'
import { PRIVACY_PATH, TERMS_UPDATED_AT, TERMS_VERSION } from '../config/terms'
import CommunityBrand from '../community/CommunityBrand'
import { ModeButton } from '../crm/BuyerTop'
import { TERMS_BLOCKS } from './termsText'
import type { TermsBlock } from './termsText'
import '../styles/early.css'

/** `**...**` of the draft is bold; everything else is shown letter for letter */
const LTR = /(https?:\/\/[A-Za-z0-9/_-]+(?:\.[A-Za-z0-9/_-]+)*|[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+|\/[a-z][a-z0-9/_-]*)/
/** round 3: an address of the site, a path of it and an address of mail are kept left to right, so "/kehila/early" is not shown turned around */
/** prompt 112: a number inside the Hebrew words (a clause, a sum, a count of years) is kept whole, in its own bdi */
const NUM = /(\d+(?:[.,]\d+)*)/
const numbers = (text: string): ReactNode => text.split(NUM).map((part, i) => (i % 2 ? <bdi key={i} data-num>{part}</bdi> : <Fragment key={i}>{part}</Fragment>))
const plain = (text: string): ReactNode =>
  text.split(LTR).map((part, i) =>
    i % 2 ? (
      <bdi key={i} dir="ltr" data-ltr>
        {part}
      </bdi>
    ) : (
      <Fragment key={i}>{numbers(part)}</Fragment>
    ),
  )
const words = (text: string): ReactNode => text.split(/(\*\*[^*]+\*\*)/).map((part, i) => (part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{plain(part.slice(2, -2))}</strong> : <Fragment key={i}>{plain(part)}</Fragment>))

const VERSION_LINE = '**גרסה 2**'

/** lines of a list that follow one another are one list */
const grouped = TERMS_BLOCKS.reduce<(TermsBlock | ['ul', string[]])[]>((all, b) => {
  const last = all[all.length - 1]
  if (b[0] === 'li' && last?.[0] === 'ul') (last[1] as string[]).push(b[1])
  else all.push(b[0] === 'li' ? ['ul', [b[1]]] : b)
  return all
}, [])

/**
 * /terms (prompt 110): the terms of NadlanUP and of the community, so the VIP invitation has something real to link to.
 * STILL A DRAFT: the wording is the legal adviser's draft (src/pages/termsText.ts) and waits for a lawyer's approval.
 * That is said in the code only; the page shows no draft notice (round 2).
 * Round 2: the small day and night button sits in the top line, like on /kehila/vip, and no switch floats over the text.
 */
export default function Terms() {
  useEffect(() => {
    const prev = document.title
    document.title = `תקנון | ${COMMUNITY_NAME}`
    return () => {
      document.title = prev
    }
  }, [])
  return (
    <div className="pv" dir="rtl" data-terms={TERMS_VERSION}>
      <main className="pv-in">
        <header className="pv-top" data-pv-top>
          <CommunityBrand size="md" />
          <ModeButton />
        </header>
        {grouped.map((b, i) => {
          if (b[0] === 'ul')
            return (
              <ul key={i}>
                {(b[1] as string[]).map((t, j) => (
                  <li key={j}>{words(t)}</li>
                ))}
              </ul>
            )
          const text = words(b[1] as string)
          if (b[0] === 'h1') return <h1 key={i}>{text}</h1>
          if (b[0] === 'h2') return <h2 key={i}>{text}</h2>
          if (b[0] === 'h3') return <h3 key={i}>{text}</h3>
          // prompt 112: the day of the last change, under the line of the version
          if (b[1] === VERSION_LINE)
            return (
              <Fragment key={i}>
                <p data-terms-version>{text}</p>
                <p data-terms-updated>
                  עודכן לאחרונה: <bdi dir="ltr">{TERMS_UPDATED_AT}</bdi>
                </p>
              </Fragment>
            )
          return <p key={i}>{text}</p>
        })}
        <p>
          <Link className="pv-back" to={PRIVACY_PATH}>
            <ArrowRight aria-hidden /> למדיניות הפרטיות
          </Link>
        </p>
      </main>
    </div>
  )
}
