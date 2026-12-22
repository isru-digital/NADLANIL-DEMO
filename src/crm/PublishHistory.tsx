import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronLeft, CircleDashed, FileText, History, Home, UserRound } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../config'
import { topicById } from '../config/topics'
import { atOf } from '../data/demo'
import type { CommunityItem } from '../data/demo'
import { useStore } from '../store'
import { Modal } from '../components/ui'
import { clientKey } from '../community/PublishPickers'
import { useClients } from './clients'
import { dayOf, hourOf } from './when'
import '../styles/history.css'

type Row = { id: string; what: 'property' | 'client' | 'post'; title: string; sub: string; post?: CommunityItem; to: string }
type Show = 'all' | 'on' | 'off'

/**
 * Prompt 81: "היסטוריית פרסומים", at the top of the CRM: every property and every buyer of the broker with one word
 * beside it, in the community (and since when) or not yet, and the posts written straight in the community. Only the
 * broker sees it.
 */
export function PublishHistory() {
  const { crm, items } = useStore()
  const clients = useClients()
  const [open, setOpen] = useState(false)
  const [show, setShow] = useState<Show>('all')

  const mine = items.filter((it) => it.authorId === CURRENT_BROKER_ID)
  const postOf = (key: string) => mine.find((it) => it.sourceId === key)
  const cards: Row[] = [
    ...crm.filter((c) => c.kind === 'property').map((c) => ({ id: c.id, what: 'property' as const, title: c.title, sub: c.city, post: postOf(c.id), to: `/app/crm?v=properties&p=${encodeURIComponent(c.id)}` })),
    ...clients.filter((c) => c.type === 'buyer' || c.type === 'renter').map((c) => ({ id: clientKey(c.id), what: 'client' as const, title: c.name, sub: `${c.type === 'renter' ? 'שוכר' : 'קונה'}${c.cities.length ? `, ${c.cities.join(', ')}` : ''}`, post: postOf(clientKey(c.id)), to: '/app/crm' })),
  ]
  const known = new Set(cards.map((c) => c.id))
  const free: Row[] = mine.filter((it) => !it.sourceId || !known.has(it.sourceId)).map((it) => ({ id: it.id, what: 'post', title: it.title ?? it.body, sub: topicById(it.topicId).name, post: it, to: '' }))
  const on = [...cards.filter((r) => r.post), ...free].sort((a, b) => atOf(b.post!) - atOf(a.post!))
  const off = cards.filter((r) => !r.post)
  const rows = show === 'on' ? on : show === 'off' ? off : [...on, ...off]
  const Icon = { property: Home, client: UserRound, post: FileText }

  return (
    <>
      <button type="button" className="ph-bar" onClick={() => setOpen(true)} aria-haspopup="dialog" data-act="publish-history" data-on={on.length} data-off={off.length}>
        <History aria-hidden className="ph-bar-ico" />
        <span>
          <b>היסטוריית פרסומים</b>
          <small>
            <span className="num">{on.length}</span> באוויר · <span className="num">{off.length}</span> עוד לא פורסמו
          </small>
        </span>
        <ChevronLeft aria-hidden />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="היסטוריית פרסומים" subtitle="מה באוויר בקהילה, ממתי, ומה עוד לא. רק אצלך.">
        <div className="modal-body hs" data-publish-history>
          <div className="hs-tabs" role="group" aria-label="מה להציג">
            {(
              [
                ['all', 'הכול', on.length + off.length],
                ['on', 'באוויר', on.length],
                ['off', 'לא פורסמו', off.length],
              ] as const
            ).map(([id, label, n]) => (
              <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)} data-show={id}>
                {label} <b className="num">{n}</b>
              </button>
            ))}
          </div>
          {rows.length === 0 ? (
            <div className="hs-empty" role="status">
              <History aria-hidden />
              <b>{show === 'off' ? 'הכול כבר פורסם' : show === 'on' ? 'עוד אין פרסומים באוויר' : 'עוד אין מה להציג'}</b>
              <p>{show === 'off' ? 'כל הנכסים והקונים שלך כבר בקהילה.' : 'מפרסמים נכס או קונה מה-CRM, והתאריך יופיע כאן.'}</p>
            </div>
          ) : (
            <ul className="ph-list">
              {rows.map((r) => {
                const I = Icon[r.what]
                return (
                  <li key={r.id}>
                    <Link to={r.post ? `/app/community?topic=${r.post.topicId}&item=${r.post.id}` : r.to} className="ph-row" onClick={() => setOpen(false)} data-row={r.id} data-state={r.post ? 'on' : 'off'}>
                      <I aria-hidden className="ph-ico" />
                      <span className="ph-text">
                        <b>{r.title}</b>
                        <small>{r.sub}</small>
                        <span className={`hs-st ${r.post ? 'is-ok' : 'is-off'}`}>
                          {r.post ? <Check aria-hidden /> : <CircleDashed aria-hidden />}
                          {r.post ? (
                            <span>
                              באוויר מ-<bdi className="num">{dayOf(atOf(r.post))}</bdi>
                              {r.post.at && <>, בשעה <bdi className="num">{hourOf(r.post.at)}</bdi></>}
                            </span>
                          ) : (
                            'עוד לא פורסם'
                          )}
                        </span>
                      </span>
                      <ChevronLeft aria-hidden className="ph-go" />
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </Modal>
    </>
  )
}
