import { Modal } from '../components/ui'
import '../styles/crm-edit.css'

/**
 * Prompt 54: the small window that asks before something is lost. The safe answer is the big filled button; the other
 * one is quiet. A press outside, the X and Escape are all the safe answer.
 */
export function Confirm({ open, title, text, note, safe, go, danger = false, onSafe, onGo, kind }: { open: boolean; title: string; text?: string; note?: string; safe: string; go: string; danger?: boolean; onSafe: () => void; onGo: () => void; kind: 'delete' | 'leave' | 'listing-back' }) {
  return (
    <Modal open={open} onClose={onSafe} title={title} subtitle={text}>
      <div className="modal-body cf" data-confirm={kind}>
        {note && <p className="cf-note">{note}</p>}
        <button type="button" className="btn cf-safe" onClick={onSafe} data-act="confirm-no">
          {safe}
        </button>
        <button type="button" className={`btn cf-go${danger ? ' is-danger' : ''}`} onClick={onGo} data-act="confirm-yes">
          {go}
        </button>
      </div>
    </Modal>
  )
}

/** "למחוק את דירת 4 חדרים?" */
export const ConfirmDelete = ({ name, note, open, onNo, onYes }: { name: string; note?: string; open: boolean; onNo: () => void; onYes: () => void }) => (
  <Confirm kind="delete" open={open} title={`למחוק את ${name}?`} text="אפשר לבטל תוך 7 שניות" note={note} safe="ביטול" go="מחיקה" danger onSafe={onNo} onGo={onYes} />
)
