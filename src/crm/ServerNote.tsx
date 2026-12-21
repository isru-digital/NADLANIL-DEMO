import { ImageOff, LoaderCircle, RotateCw, WifiOff } from 'lucide-react'
import { useClients } from './clients'
import { onServer, retryServer, useServerCrm } from './serverCrm'
import '../styles/server-crm.css'

/** The server has not answered yet, and this browser has nothing of its own to show meanwhile. */
export function useServerWait(rows: number) {
  const { phase } = useServerCrm()
  return onServer && rows === 0 && phase !== 'ready'
}

/**
 * Prompt 77: what a signed-in broker sees at the top of the CRM while the server is read, and when it did not answer
 * or did not save. Nothing at all in the demo, and nothing when all is well. `rows`: how many properties the board
 * has; null on the clients' screen.
 */
export function ServerNote({ rows }: { rows: number | null }) {
  const { phase, busy, left, error } = useServerCrm()
  const clients = useClients().length
  const bare = useServerWait(rows ?? clients)
  if (!onServer) return null
  if (error)
    return (
      <div className="sv-note is-bad" role="alert" data-server="error">
        <WifiOff aria-hidden />
        <span>
          <b>{error}</b>
          <small>{left > 0 ? 'מה ששיניתם שמור בדפדפן הזה ולא הלך לאיבוד. הוא יישלח ברגע שהשרת יענה.' : 'אפשר לנסות שוב.'}</small>
        </span>
        <button type="button" className="btn btn-ghost" onClick={retryServer} disabled={busy} data-act="server-retry">
          {busy ? <LoaderCircle className="sv-spin" aria-hidden /> : <RotateCw aria-hidden />}
          לנסות שוב
        </button>
      </div>
    )
  if (phase === 'ready') return null
  return (
    <div data-server="loading">
      <p className="sv-note" role="status">
        <LoaderCircle className="sv-spin" aria-hidden />
        <span>{rows === null ? 'טוענים את הלקוחות שלך...' : 'טוענים את הנכסים שלך...'}</span>
      </p>
      {bare && (
        <div className={`sv-bones${rows === null ? ' is-rows' : ''}`} aria-hidden>
          <i />
          <i />
          <i />
        </div>
      )}
    </div>
  )
}

/** Beside the place where a property's photos are added: the server keeps no photos yet, only this browser does. */
export function PhotosSoon() {
  if (!onServer) return null
  return (
    <small className="sv-photos" data-note="photos-soon">
      <ImageOff aria-hidden />
      שמירת תמונות בשרת תיפתח בקרוב
    </small>
  )
}
