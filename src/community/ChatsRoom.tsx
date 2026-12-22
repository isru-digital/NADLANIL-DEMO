import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, MessageCircle } from 'lucide-react'
import { brokerById } from '../data/demo'
import { useStore } from '../store'
import { Avatar, PageHead } from '../components/ui'
import ReferralChat from '../crm/ReferralChat'
import { openChat, useReferrals } from '../crm/referral'
import { dayOf, hourOf } from '../crm/when'
import ChatWindow, { chatRows, onChats } from './ChatWindow'
import type { ChatRow } from './ChatWindow'
import { live } from './live'
import { LiveChatsRoom } from './LiveChat'
import '../styles/chats-room.css'

/**
 * Prompt 81: "צ'אטים" in the main menu: every talk of the broker with another broker in one list, the newest first: the
 * talks about a property or a buyer, and the talks of a referral. A tap opens the same chat window as everywhere.
 */
export default function ChatsRoom() {
  // prompt 83: a real broker's chats are on the server
  return live ? <LiveChatsRoom /> : <DemoChatsRoom />
}

function DemoChatsRoom() {
  const { items } = useStore()
  const refs = useReferrals()
  const [, again] = useState(0)
  useEffect(() => onChats(() => again((n) => n + 1)), [])
  const [open, setOpen] = useState<ChatRow | null>(null)
  // a referral's window that stayed open from another screen does not jump up here
  useEffect(() => () => openChat(null), [])

  const list = [
    ...chatRows(items).map((r) => ({
      key: r.item.id,
      broker: r.item.authorId,
      about: r.refer ? 'קונה שהפנית' : (r.item.title ?? 'שיחה'),
      last: `${r.last.from === 'me' ? 'אני: ' : ''}${r.last.text || 'נשלח נכס'}`,
      at: r.last.at,
      referral: !!r.refer,
      go: () => setOpen(r),
    })),
    ...refs
      .filter((r) => (r.msgs?.length ?? 0) > 0 || r.status === 'talking')
      .map((r) => {
        const m = r.msgs?.[r.msgs.length - 1]
        return {
          key: r.id,
          broker: r.otherId,
          about: `הפניה ב${r.city}`,
          last: m ? `${m.from === 'me' ? 'אני: ' : ''}${m.kind === 'contact' ? 'פרטי הלקוח נשלחו' : m.text}` : 'השיחה נפתחה, עוד לא נכתבה הודעה',
          at: m?.at ?? r.at,
          referral: true,
          go: () => openChat(r.id),
        }
      }),
  ].sort((a, b) => b.at - a.at)
  const today = dayOf(Date.now())

  return (
    <>
      <PageHead eyebrow="הודעות" title="צ'אטים" subtitle="כל השיחות שלך עם מתווכים אחרים, במקום אחד." />
      {list.length === 0 ? (
        <div className="cr-none" role="status" data-chats="empty">
          <MessageCircle aria-hidden />
          <b>עוד אין שיחות</b>
          <p>פותחים שיחה מתוך נכס או קונה בקהילה, והיא תישמר כאן.</p>
          <Link to="/app/community?topic=coop" className="btn btn-gold">
            לנכסים בקהילה
          </Link>
        </div>
      ) : (
        <ul className="crm-chats" data-chats={list.length}>
          {list.map((c) => {
            const b = brokerById(c.broker)
            return (
              <li key={c.key}>
                <button type="button" className="chr" onClick={c.go} data-chat-row={c.key} data-referral={c.referral || undefined}>
                  <Avatar src={b.avatar} name={b.name} size={52} />
                  <span className="chr-text">
                    <span className="chr-top">
                      <b>{b.name}</b>
                      <time className="num">{dayOf(c.at) === today ? hourOf(c.at) : dayOf(c.at)}</time>
                    </span>
                    <span className="chr-about">{c.about}</span>
                    <span className="chr-last">{c.last}</span>
                  </span>
                  <ChevronLeft aria-hidden />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <p className="chr-note">השיחות נשמרות במכשיר הזה בלבד.</p>
      {open && <ChatWindow key={open.item.id} item={open.item} open refer={open.refer} onClose={() => setOpen(null)} />}
      <ReferralChat />
    </>
  )
}
