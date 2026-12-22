import { addressLine } from './place'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { CheckCheck, ChevronLeft, KeyRound, MessageCircle, RefreshCw, Search, Send, TriangleAlert, Users, X } from 'lucide-react'
import { asset } from '../config'
import { brokerById, formatPriceShort, roomsLabel } from '../data/demo'
import type { CommunityItem } from '../data/demo'
import { signInAgain } from '../auth/session'
import { Avatar, PageHead } from '../components/ui'
import { dayOf, hourOf } from '../crm/when'
import { priceText } from './PropertyPage'
import { brokerIdOf, listChats, openChatWith, readMessages, refreshUnread, sendMessage, useLive } from './live'
import type { ApiChat, ApiMessage } from './live'
import '../styles/offer.css'
import '../styles/chat.css'
import '../styles/chats-room.css'
import '../styles/live.css'

/**
 * Prompt 83: the chats of a real broker, on the server. One chat for every two brokers, whatever it started from: the
 * property or the buyer at the top of the window is only what the talk was opened about, here on this screen. Nothing
 * answers by itself. While the window is open and the tab is on the screen, the messages are read again every 15
 * seconds; when it closes, or the tab is hidden, nothing is asked.
 */
const EVERY = 15_000
const stamp = (at: number) => (dayOf(at) === dayOf(Date.now()) ? hourOf(at) : `${dayOf(at)} ${hourOf(at)}`)

/** "ההתחברות הסתיימה": the one way out of a session that ran out, on every screen of the community */
export function LiveExpired({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`lv-box is-expired${compact ? ' is-compact' : ''}`} role="alert" data-live="expired">
      <KeyRound aria-hidden />
      <b>ההתחברות הסתיימה</b>
      <p>כדי להמשיך צריך להתחבר שוב, עם קוד מהמייל. מה שכבר נשמר בשרת נשאר שם.</p>
      <button type="button" className="btn btn-gold" onClick={signInAgain} data-act="sign-in-again">
        להתחברות מחדש
      </button>
    </div>
  )
}
/** something did not load: what happened, and "לנסות שוב" */
export function LiveTrouble({ text, onRetry, compact = false }: { text: string; onRetry: () => void; compact?: boolean }) {
  return (
    <div className={`lv-box is-trouble${compact ? ' is-compact' : ''}`} role="alert" data-live="failed">
      <TriangleAlert aria-hidden />
      <b>לא הצלחנו לטעון</b>
      <p>{text}</p>
      <button type="button" className="btn btn-ghost" onClick={onRetry} data-act="live-retry">
        <RefreshCw aria-hidden /> לנסות שוב
      </button>
    </div>
  )
}
/** grey lines in place of what is on its way */
export function LiveSkeleton({ rows = 3, kind = 'post' }: { rows?: number; kind?: 'post' | 'row' }) {
  return (
    <div className="lv-skel" role="status" aria-label="טוען" data-live="loading">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className={`lv-skel-${kind}`} aria-hidden>
          <i />
          <b />
          <em />
        </span>
      ))}
    </div>
  )
}

export function LiveChat({ peer, about, open, onClose, opener }: { peer: string; about?: CommunityItem; open: boolean; onClose: () => void; opener?: string }) {
  const broker = brokerById(peer)
  const first = broker.name.split(' ')[0]
  const { expired } = useLive()
  const [chat, setChat] = useState<ApiChat | null>(null)
  const [msgs, setMsgs] = useState<ApiMessage[] | null>(null)
  const [error, setError] = useState('')
  const [text, setText] = useState(opener ?? '')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  // an answer that comes back after the window was closed is dropped
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const start = useCallback(async () => {
    setError('')
    const c = await openChatWith(peer)
    if (!alive.current) return
    if (!c.ok) return setError(c.error)
    setChat(c.data)
    const m = await readMessages(c.data.id)
    if (!alive.current) return
    if (!m.ok) return setError(m.error)
    setMsgs(m.data)
    // what I have just read is not "new" on the menu any more
    void refreshUnread()
  }, [peer])
  useEffect(() => {
    if (open && !chat) void start()
  }, [open, chat, start])

  // gently, every 15 seconds, only while the window is open and the tab is on the screen
  const chatId = chat?.id
  useEffect(() => {
    if (!open || !chatId || expired) return
    const read = async () => {
      if (document.hidden) return
      const m = await readMessages(chatId)
      if (alive.current && m.ok) setMsgs((now) => (now && now.length === m.data.length && now[now.length - 1]?.id === m.data[m.data.length - 1]?.id && now.every((x, i) => x.read_at === m.data[i].read_at) ? now : m.data))
    }
    const t = window.setInterval(read, EVERY)
    const back = () => !document.hidden && void read()
    document.addEventListener('visibilitychange', back)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', back)
    }
  }, [open, chatId, expired])

  const count = msgs?.length ?? 0
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' })
  }, [count, open])
  useEffect(() => {
    if (!open) return
    document.body.classList.add('has-chat')
    const t = window.setTimeout(() => input.current?.focus(), 120)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(t)
      document.removeEventListener('keydown', onKey)
      document.body.classList.remove('has-chat')
    }
  }, [open, onClose])

  const send = async (body: string) => {
    const t = body.trim()
    if (!t || !chat || sending) return
    setSending(true)
    setSendError('')
    const r = await sendMessage(chat.id, t)
    if (!alive.current) return
    setSending(false)
    // what was written stays in the box until the server took it
    if (!r.ok) return setSendError(r.error)
    setMsgs((now) => [...(now ?? []), r.data])
    setText('')
    input.current?.focus()
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void send(text)
  }
  if (!open) return null
  const lastMine = [...(msgs ?? [])].reverse().find((m) => m.is_mine)
  const p = about?.property
  const buyer = !p && !!about?.search

  return createPortal(
    <section className="cw is-live" role="dialog" aria-label={`צ'אט עם ${broker.name}`} data-chat={chat?.id ?? 'opening'} data-chat-with={peer} data-live-chat>
      <header className="cw-head">
        <Avatar src={broker.avatar} name={broker.name} size={40} />
        <div className="cw-who">
          <b>{broker.name}</b>
          <small>{broker.title}</small>
        </div>
        <button type="button" className="cw-close" onClick={onClose} aria-label="סגירת הצ'אט" data-act="close-chat">
          <X />
        </button>
      </header>
      {about && p && (
        <div className="cw-prop" data-chat-property>
          {about.image ? <img src={asset(about.image)} alt="" /> : <span className="cw-prop-ph" aria-hidden />}
          <span>
            <b>{about.title}</b>
            <small>{addressLine({ area: p.area, city: about.city })}</small>
            {p.showPrice !== false && p.price > 0 && <small className="cw-prop-price num">{priceText(p)}</small>}
          </span>
        </div>
      )}
      {about && buyer && about.search && (
        <div className="cw-prop" data-chat-property>
          <span className="cw-prop-ph is-buyer" aria-hidden>
            <Search />
          </span>
          <span>
            <b>{about.title}</b>
            <small>
              {roomsLabel(about.search)} · {about.search.cities.join(', ')}
            </small>
            {about.search.budget > 0 && <small className="cw-prop-price num">עד {formatPriceShort(about.search.budget)}</small>}
          </span>
        </div>
      )}
      <div className="cw-list" ref={list} aria-live="polite">
        {expired ? (
          <LiveExpired compact />
        ) : error ? (
          <LiveTrouble compact text={error} onRetry={() => void start()} />
        ) : !msgs ? (
          <LiveSkeleton rows={3} kind="row" />
        ) : (
          <>
            {msgs.length === 0 && (
              <div className="cw-start" data-chat-empty>
                <Avatar src={broker.avatar} name={broker.name} size={64} />
                <b>{broker.name}</b>
                <small>עוד לא נכתב כאן כלום. כותבים ל{first} הודעה ראשונה, והיא תגיע ישר אליו בקהילה.</small>
              </div>
            )}
            {msgs.map((m, i) => {
              const next = msgs[i + 1]
              const from = m.is_mine ? 'me' : 'them'
              const tail = !next || next.is_mine !== m.is_mine
              return (
                <div key={m.id} className={`cw-row is-${from}${tail ? ' is-tail' : ''}`} data-msg={from} data-msg-id={m.id}>
                  {!m.is_mine && <span className="cw-face">{tail && <Avatar src={broker.avatar} name={broker.name} size={28} />}</span>}
                  <div className="cw-bubble">
                    <span className="cw-words">{m.body}</span>
                    <time className="num">{stamp(m.created_at)}</time>
                  </div>
                  {m === lastMine && (
                    <small className="cw-read" data-read={m.read_at ? 'yes' : 'no'}>
                      {m.read_at ? (
                        <>
                          <CheckCheck aria-hidden /> נקרא
                        </>
                      ) : (
                        'נשלח'
                      )}
                    </small>
                  )}
                </div>
              )
            })}
          </>
        )}
      </div>
      {sendError && (
        <p className="lv-send-err" role="alert" data-chat-error>
          ההודעה לא נשלחה. {sendError}
        </p>
      )}
      <form className="cw-compose" onSubmit={submit}>
        <textarea
          ref={input}
          className="cw-input"
          rows={Math.min(4, Math.max(1, Math.ceil(text.length / 34)))}
          value={text}
          maxLength={2000}
          onChange={(e) => {
            setText(e.target.value)
            setSendError('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send(text)
            }
          }}
          placeholder={`הודעה ל${first}`}
          aria-label="הודעה"
          enterKeyHint="send"
          disabled={!msgs || expired}
          data-f="chat-input"
        />
        <button type="submit" className="cw-send" disabled={!text.trim() || sending || !msgs || expired} aria-label="שליחה" aria-busy={sending} data-act="send-chat">
          <Send />
        </button>
      </form>
    </section>,
    document.body,
  )
}

/** "צ'אטים" of a real broker: every chat with another broker, the newest first, with what was not read yet. */
export function LiveChatsRoom() {
  const { expired } = useLive()
  const [chats, setChats] = useState<ApiChat[] | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const load = useCallback(async () => {
    const r = await listChats()
    if (r.ok) {
      setChats(r.data)
      setError('')
    } else setError(r.error)
  }, [])
  useEffect(() => {
    void load()
    const t = window.setInterval(() => !document.hidden && void load(), EVERY)
    const back = () => !document.hidden && void load()
    document.addEventListener('visibilitychange', back)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', back)
    }
  }, [load])
  const today = dayOf(Date.now())
  // only chats in which something was said: an opened window with no message is not a talk yet
  const rows = (chats ?? []).filter((c) => c.last_message)

  return (
    <>
      <PageHead eyebrow="הודעות" title="צ'אטים" subtitle="כל השיחות שלך עם מתווכים אחרים בקהילה, במקום אחד." />
      {expired ? (
        <LiveExpired />
      ) : error && !chats ? (
        <LiveTrouble text={error} onRetry={() => void load()} />
      ) : !chats ? (
        <LiveSkeleton rows={4} kind="row" />
      ) : rows.length === 0 ? (
        <div className="cr-none" role="status" data-chats="empty">
          <MessageCircle aria-hidden />
          <b>עוד אין שיחות</b>
          <p>בוחרים מתווך מהרשימה ולוחצים "שלח הודעה", או פותחים שיחה מתוך פוסט בקהילה. השיחה תישמר כאן.</p>
          <Link to="/app/brokers" className="btn btn-gold">
            <Users aria-hidden /> לרשימת המתווכים
          </Link>
        </div>
      ) : (
        <ul className="crm-chats" data-chats={rows.length}>
          {rows.map((c) => {
            const b = brokerById(brokerIdOf(c.peer.id))
            const last = c.last_message!
            const unread = c.unread_count ?? 0
            return (
              <li key={c.id}>
                <button type="button" className={`chr${unread ? ' is-unread' : ''}`} onClick={() => {
                    setOpen(brokerIdOf(c.peer.id))
                    // opening the chat reads it: the number leaves the row at once
                    setChats((all) => all && all.map((x) => (x.id === c.id ? { ...x, unread_count: 0 } : x)))
                  }} data-chat-row={c.id} data-unread={unread}>
                  <Avatar src={b.avatar} name={b.name} size={52} />
                  <span className="chr-text">
                    <span className="chr-top">
                      <b>{b.name}</b>
                      <time className="num">{dayOf(last.created_at) === today ? hourOf(last.created_at) : dayOf(last.created_at)}</time>
                    </span>
                    <span className="chr-about">{b.title}</span>
                    <span className="chr-last">
                      {last.is_mine ? 'אני: ' : ''}
                      {last.body}
                    </span>
                  </span>
                  {unread > 0 ? (
                    <b className="lv-count num" aria-label={`${unread} הודעות שלא נקראו`}>
                      {unread > 99 ? '99+' : unread}
                    </b>
                  ) : (
                    <ChevronLeft aria-hidden />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {open && (
        <LiveChat
          key={open}
          peer={open}
          open
          onClose={() => {
            setOpen(null)
            void load()
          }}
        />
      )}
    </>
  )
}
