import { useState } from 'react'
import type { CSSProperties } from 'react'
import { live } from '../community/live'
import { LiveChat } from '../community/LiveChat'
import { Link } from 'react-router-dom'
import { ArrowLeft, Handshake, MessageCircle } from 'lucide-react'
import { CURRENT_BROKER_ID, asset } from '../config'
import type { Broker } from '../data/demo'
import { useStore } from '../store'
import { Modal, iniColor, initialsOf } from './ui'
import { CoverArt } from './ProfileCover'
import '../styles/brokers.css'

/**
 * A broker's profile window (prompt 30, 8.12.2026): the one of "רשימת המתווכים", taken out of that page so the name on
 * a post opens it right where the broker is reading, with no change of page. Closing it leaves the feed as it was.
 * null = closed. Area, years, specialties and the bio only: no phone and no client's name.
 */
export default function BrokerProfile({ profile, onClose }: { profile: Broker | null; onClose: () => void }) {
  const { toast } = useStore()
  // prompt 83: for a real broker "הודעה" opens the real chat with this broker
  const [chat, setChat] = useState<string | null>(null)
  return (
    <>
    <Modal open={!!profile} onClose={onClose} title={profile?.name} subtitle={profile?.title}>
      {profile && (
        <div className="modal-body profile">
          {/* prompt 81: the strip of the broker's profile, on my own always, on another's when they put one */}
          {(profile.id === CURRENT_BROKER_ID || profile.cover) && <CoverArt cover={profile.cover} kind={profile.coverKind} />}
          <div className="profile-top">
            {profile.avatar ? (
              <img src={asset(profile.avatar)} alt={profile.name} />
            ) : (
              <span className="profile-ini" style={{ '--ini': iniColor(profile.name) } as CSSProperties} aria-hidden>
                {initialsOf(profile.name)}
              </span>
            )}
            <ul>
              <li>
                <span>אזור פעילות</span>
                <strong>{profile.area}</strong>
              </li>
              {!live && (
              <>
              <li>
                <span>ניסיון</span>
                <strong>
                  {profile.years > 0 ? (
                    <>
                      <span className="num">{profile.years}</span> שנים
                    </>
                  ) : (
                    'לא צוין'
                  )}
                </strong>
              </li>
              <li>
                <span>התמחויות</span>
                <strong>{profile.specialties.join(', ')}</strong>
              </li>
              </>
              )}
            </ul>
          </div>
          <p className="profile-bio">{profile.bio}</p>
          {profile.id === CURRENT_BROKER_ID ? (
            <Link to="/b/demo" className="btn btn-gold btn-block">
              לדף הנחיתה שלי
              <ArrowLeft />
            </Link>
          ) : (
            <div className="profile-actions">
              {live ? null : (
              <button
                className="btn btn-gold"
                onClick={() => {
                  toast(`הצעת שיתוף פעולה נשלחה אל ${profile.name}`)
                  onClose()
                }}
              >
                <Handshake />
                הצעת שיתוף פעולה
              </button>
              )}
              <button
                className={live ? 'btn btn-gold' : 'btn btn-ghost'}
                data-act="profile-message"
                onClick={() => {
                  if (live) setChat(profile.id)
                  else toast(`הצ'אט עם ${profile.name} ייפתח בקרוב`)
                  onClose()
                }}
              >
                <MessageCircle />
                {live ? 'שלח הודעה' : 'הודעה'}
              </button>
            </div>
          )}
        </div>
      )}
    </Modal>
    {chat && <LiveChat key={chat} peer={chat} open onClose={() => setChat(null)} />}
    </>
  )
}
