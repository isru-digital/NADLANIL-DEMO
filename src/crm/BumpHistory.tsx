import { useState } from 'react'
import { ArrowUp, Check, Clock3, History, Megaphone } from 'lucide-react'
import { atOf, bumpReadyAt, canBump, waitWords } from '../data/demo'
import type { CrmItem } from '../data/demo'
import { postsOfCard, useStore } from '../store'
import { Modal } from '../components/ui'
import { dayOf, hourOf } from './when'
import '../styles/history.css'

/**
 * Prompt 81: "בדוק היסטוריית הקפצות" on every property of the broker's CRM: when it went up, every lift since, and when
 * the next one is possible. The lifts are kept on the post itself, from this prompt on; of the time before it only the
 * last lift is known.
 */
export function BumpHistory({ item }: { item: CrmItem }) {
  const { items } = useStore()
  const [open, setOpen] = useState(false)
  const post = postsOfCard(items, item.id).find((p) => p.post.property)?.post
  const lifts = post ? (post.bumps ?? (post.bumpedAt ? [{ at: post.bumpedAt, why: post.priceUpdatedAt === post.bumpedAt ? ('price' as const) : ('hand' as const) }] : [])) : []
  const readyAt = post ? bumpReadyAt(post) : 0
  const ready = !!post && canBump(post)
  return (
    <>
      <button type="button" className="hs-open" onClick={() => setOpen(true)} aria-haspopup="dialog" data-act="bump-history">
        <History aria-hidden /> בדוק היסטוריית הקפצות
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="היסטוריית הקפצות" subtitle={item.title}>
        <div className="modal-body hs" data-bump-history={item.id}>
          {!post ? (
            <div className="hs-empty" role="status">
              <Megaphone aria-hidden />
              <b>הנכס עדיין לא בקהילה</b>
              <p>אחרי "פרסום בקהילה" יופיעו כאן כל ההקפצות שלו.</p>
            </div>
          ) : (
            <>
              <p className="hs-sum">
                {lifts.length === 0 ? 'עוד לא היו הקפצות.' : lifts.length === 1 ? 'הקפצה אחת עד עכשיו.' : `${lifts.length} הקפצות עד עכשיו.`}
              </p>
              <table className="hs-table">
                <thead>
                  <tr>
                    <th scope="col">תאריך</th>
                    <th scope="col">שעה</th>
                    <th scope="col">סטטוס</th>
                  </tr>
                </thead>
                <tbody>
                  <tr data-lift="next">
                    <td className="num">{ready ? 'עכשיו' : dayOf(readyAt)}</td>
                    <td className="num">{ready ? '-' : hourOf(readyAt)}</td>
                    <td>
                      <span className={`hs-st ${ready ? 'is-ok' : 'is-wait'}`}>
                        <Clock3 aria-hidden /> {ready ? 'אפשר להקפיץ' : `ההקפצה הבאה, ${waitWords(readyAt - Date.now())}`}
                      </span>
                    </td>
                  </tr>
                  {[...lifts].reverse().map((l) => (
                    <tr key={l.at} data-lift={l.why}>
                      <td className="num">{dayOf(l.at)}</td>
                      <td className="num">{hourOf(l.at)}</td>
                      <td>
                        <span className="hs-st is-ok">
                          <ArrowUp aria-hidden /> {l.why === 'price' ? 'בוצעה, עם עדכון מחיר' : 'בוצעה'}
                        </span>
                      </td>
                    </tr>
                  ))}
                  <tr data-lift="publish">
                    <td className="num">{dayOf(atOf(post))}</td>
                    <td className="num">{post.at ? hourOf(post.at) : '-'}</td>
                    <td>
                      <span className="hs-st">
                        <Check aria-hidden /> פורסם בקהילה
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </>
          )}
        </div>
      </Modal>
    </>
  )
}
