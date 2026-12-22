import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { MapPin, MessageCircle, Search, Users } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../config'
import { Avatar, PageHead } from '../components/ui'
import BrokerProfile from '../components/BrokerProfile'
import type { Broker } from '../data/demo'
import { LiveChat, LiveExpired, LiveSkeleton, LiveTrouble } from './LiveChat'
import { NO_TAGLINE, listedBrokers, loadMembers, useLive } from './live'
import '../styles/brokers.css'
import '../styles/community.css'
import '../styles/live.css'

/**
 * Prompt 83: the list of the brokers of a real broker's community, from the server: every approved broker, with the
 * name, the line under it and the cities they work in. Nothing else is known about a broker here, so nothing else is
 * shown: no phone, no mail, no invented years or specialties. "שלח הודעה" opens the real chat with them.
 */
export default function LiveBrokers() {
  const lv = useLive()
  const [query, setQuery] = useState('')
  const [params, setParams] = useSearchParams()
  const [chat, setChat] = useState<string | null>(null)
  useEffect(() => {
    void loadMembers()
  }, [])
  // "?profile=<id>" (a broker's name on a post, or my own profile) opens that broker's profile window: mine at once,
  // another broker's once the list is in. "שלח הודעה" in the window opens the real chat
  const asked = params.get('profile')
  const [profile, setProfile] = useState<Broker | null>(null)
  useEffect(() => {
    if (!asked) return setProfile(null)
    if (asked === CURRENT_BROKER_ID || lv.members === 'ready') setProfile(listedBrokers().find((b) => b.id === asked) ?? null)
  }, [asked, lv.members, lv.membersRev])
  // closing it takes the word out of the address, so a refresh does not open it again
  const closeProfile = () => {
    setProfile(null)
    if (!params.has('profile')) return
    const next = new URLSearchParams(params)
    next.delete('profile')
    setParams(next, { replace: true })
  }

  const list = useMemo(() => {
    const q = query.trim()
    return listedBrokers().filter((b) => !q || [b.name, b.title, b.area].some((v) => v.includes(q))).sort((a, b) => a.name.localeCompare(b.name, 'he'))
    // the list of brokers is one array that changes in place: `membersRev` says when
  }, [query, lv.membersRev])

  return (
    <>
      <PageHead eyebrow="רשימת המתווכים" title="מי עובד איפה" subtitle="כל המתווכים המאושרים בקהילה, עם שורת האפיון והערים שלהם. לחיצה על שלח הודעה פותחת צ'אט.">
        <label className="search">
          <Search />
          <span className="sr-only">חיפוש מתווך</span>
          <input type="search" placeholder="חיפוש לפי שם, עיר או אפיון" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </PageHead>

      {lv.expired ? (
        <LiveExpired />
      ) : lv.members === 'failed' ? (
        <LiveTrouble text={lv.membersError} onRetry={() => void loadMembers()} />
      ) : lv.members !== 'ready' ? (
        <LiveSkeleton rows={4} kind="row" />
      ) : (
        <>
          <div className="results-bar" aria-live="polite">
            <span>
              נמצאו <b className="num">{list.length}</b> מתווכים
            </span>
          </div>
          {list.length === 0 ? (
            <div className="empty fb" role="status">
              <Users />
              <strong>{query ? 'לא נמצא מתווך שמתאים לחיפוש' : 'עוד אין מתווכים ברשימה'}</strong>
              <span>{query ? 'אפשר לנסות שם אחר או עיר אחרת.' : 'כשמתווכים נוספים יאושרו, הם יופיעו כאן.'}</span>
            </div>
          ) : (
            <div className="broker-grid lv-grid" data-members={list.length}>
              {list.map((b) => {
                const me = b.id === CURRENT_BROKER_ID
                const cities = b.area ? b.area.split(', ').filter(Boolean) : []
                return (
                  <article key={b.id} className="broker-card lv-broker" data-member={b.id}>
                    <div className="lv-broker-top">
                      <Avatar src={b.avatar} name={b.name} size={52} />
                      <span>
                        <strong data-member-name>{b.name}</strong>
                        <small data-member-tagline>{b.title || NO_TAGLINE}</small>
                      </span>
                    </div>
                    {cities.length > 0 ? (
                      <ul className="lv-cities" aria-label="ערי עבודה" data-member-cities>
                        {cities.map((c) => (
                          <li key={c}>
                            <MapPin aria-hidden />
                            {c}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="lv-cities faint">עוד לא נבחרו ערי עבודה</span>
                    )}
                    {me ? (
                      <span className="lv-mine">זה הכרטיס שלך</span>
                    ) : (
                      <button type="button" className="btn btn-gold" onClick={() => setChat(b.id)} data-act="message-member">
                        <MessageCircle aria-hidden /> שלח הודעה
                      </button>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </>
      )}
      {chat && <LiveChat key={chat} peer={chat} open onClose={() => setChat(null)} />}
      <BrokerProfile profile={profile} onClose={closeProfile} />
    </>
  )
}
