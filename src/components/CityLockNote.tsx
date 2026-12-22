import { Lock, UserRoundPen } from 'lucide-react'
import '../styles/city-lock.css'

/** Prompt 81: what a tap on a locked city says, and the way to add it to the broker's own cities */
export function CityLockNote({ city, onEdit }: { city: string; onEdit?: () => void }) {
  return (
    <div className="cl-note" role="status" data-city-locked={city}>
      <Lock aria-hidden />
      <p>
        <b>{city} נעולה.</b> אפשר לעבוד רק בערים שבפרופיל שלך. מוסיפים את העיר בפרופיל, והיא נפתחת.
      </p>
      {onEdit && (
        <button type="button" className="cl-note-go" onClick={onEdit} data-act="unlock-in-profile">
          <UserRoundPen aria-hidden /> לעריכת הפרופיל
        </button>
      )}
    </div>
  )
}
