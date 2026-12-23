import { useEffect, useState } from 'react'
import { Bell, BellOff, BellRing, CircleCheck, Handshake, LoaderCircle, MessageCircle, MessageSquareText, Share, Smartphone, SquarePlus } from 'lucide-react'
import { Modal } from '../components/ui'
import { ALL_ON, readPush, savePref, turnOff, turnOn, type Prefs, type PushState } from './push'
import '../styles/notice-settings.css'

const SWITCHES: { key: keyof Prefs; name: string; hint: string; icon: typeof Bell }[] = [
  { key: 'notify_chat', name: "הודעה חדשה בצ'אט", hint: 'כשמתווך מהקהילה כותב לך', icon: MessageCircle },
  { key: 'notify_comment', name: 'תגובה על פוסט שלי', hint: 'כשמגיבים על פוסט שפרסמת', icon: MessageSquareText },
  { key: 'notify_match', name: 'התאמה חדשה', hint: 'כשנמצאת התאמה לנכס או לקונה שלך', icon: Handshake },
]

/**
 * Prompt 89: "התראות" in "החשבון שלי", for a signed-in broker only. One of five plain states, read from the device
 * when the window opens. The browser is asked for permission only by the press on "הפעלת התראות", never before.
 */
export default function NoticeSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')

  useEffect(() => {
    if (!open) return
    let on = true
    setSaid('')
    setState(null)
    void readPush().then((s) => on && setState(s))
    return () => {
      on = false
    }
  }, [open])

  const enable = async () => {
    setBusy(true)
    setSaid('')
    const r = await turnOn()
    setBusy(false)
    if ('error' in r) setSaid(r.error)
    else setState(r)
  }
  const disable = async () => {
    setBusy(true)
    setSaid('')
    setState(await turnOff())
    setBusy(false)
    setSaid('ההתראות כובו במכשיר הזה.')
  }
  const flip = async (key: keyof Prefs) => {
    if (state?.at !== 'on') return
    const was = state.prefs
    const next = { ...was, [key]: !was[key] }
    setState({ at: 'on', prefs: next })
    setSaid('')
    const kept = await savePref({ [key]: next[key] })
    if (kept) setState({ at: 'on', prefs: kept })
    else {
      // the server did not take it: the switch goes back, and says so
      setState({ at: 'on', prefs: was })
      setSaid('השינוי לא נשמר. בדקו את החיבור ונסו שוב.')
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="התראות" subtitle="התראה קצרה על מסך הטלפון, גם כשהאפליקציה סגורה.">
      <div className="modal-body ntf" data-notice-settings data-state={state?.at ?? 'loading'} dir="rtl">
        {!state && (
          <p className="ntf-wait" role="status">
            <LoaderCircle aria-hidden /> בודקים את המכשיר...
          </p>
        )}

        {state?.at === 'ios-install' && (
          <section className="ntf-card" data-push="ios-install">
            <h3>
              <Smartphone aria-hidden /> כדי לקבל התראות באייפון
            </h3>
            <ol className="ntf-steps">
              <li>
                <i aria-hidden>
                  <Share />
                </i>
                <span>לוחצים על כפתור השיתוף בספארי</span>
              </li>
              <li>
                <i aria-hidden>
                  <SquarePlus />
                </i>
                <span>בוחרים "הוספה למסך הבית"</span>
              </li>
              <li>
                <i aria-hidden>
                  <BellRing />
                </i>
                <span>פותחים את האפליקציה ממסך הבית, ואז מפעילים כאן התראות</span>
              </li>
            </ol>
            <p className="ntf-quiet">אפל מאפשרת התראות רק לאתר שנוסף למסך הבית (iOS 16.4 ומעלה).</p>
          </section>
        )}

        {state?.at === 'off' && (
          <section className="ntf-card" data-push="off">
            <h3>
              <Bell aria-hidden /> ההתראות כבויות במכשיר הזה
            </h3>
            <p>אפשר לקבל התראה על הודעה חדשה, על תגובה על פוסט שלך ועל התאמה חדשה. בכל רגע אפשר לכבות.</p>
            <button type="button" className="btn btn-gold ntf-main" onClick={enable} disabled={busy} data-act="push-on">
              {busy ? <LoaderCircle className="ntf-spin" aria-hidden /> : <BellRing aria-hidden />}
              הפעלת התראות
            </button>
          </section>
        )}

        {state?.at === 'on' && (
          <section className="ntf-card" data-push="on">
            <p className="ntf-ok" data-push-status>
              <CircleCheck aria-hidden /> ההתראות פעילות במכשיר זה
            </p>
            <ul className="ntf-list">
              {SWITCHES.map((s) => {
                const on = (state.prefs ?? ALL_ON)[s.key]
                return (
                  <li key={s.key}>
                    <i aria-hidden>
                      <s.icon />
                    </i>
                    <span id={`ntf-${s.key}`}>
                      <b>{s.name}</b>
                      <small>{s.hint}</small>
                    </span>
                    <button type="button" role="switch" aria-checked={on} aria-labelledby={`ntf-${s.key}`} className="ntf-switch" onClick={() => flip(s.key)} data-switch={s.key}>
                      <span aria-hidden />
                    </button>
                  </li>
                )
              })}
            </ul>
            <button type="button" className="btn btn-ghost ntf-off" onClick={disable} disabled={busy} data-act="push-off">
              <BellOff aria-hidden /> כיבוי התראות במכשיר זה
            </button>
          </section>
        )}

        {state?.at === 'denied' && (
          <section className="ntf-card" data-push="denied">
            <h3>
              <BellOff aria-hidden /> ההתראות חסומות במכשיר הזה
            </h3>
            <p>זה קורה כשנבחר "לא לאפשר". אפשר לפתוח אותן שוב מהגדרות המכשיר:</p>
            <ol className="ntf-plain">
              <li>פותחים את ההגדרות של הטלפון או של הדפדפן.</li>
              <li>נכנסים אל "התראות" ובוחרים את "מתווכים".</li>
              <li>מאשרים התראות, וחוזרים לכאן.</li>
            </ol>
          </section>
        )}

        {state?.at === 'unsupported' && (
          <p className="ntf-quiet" data-push="unsupported">
            הדפדפן הזה לא תומך בהתראות. אפשר להפעיל אותן מהטלפון או מדפדפן אחר.
          </p>
        )}
        {state?.at === 'soon' && (
          <p className="ntf-quiet" data-push="soon">
            התראות לטלפון ייפתחו כאן בקרוב. אין צורך לעשות דבר בינתיים.
          </p>
        )}

        <p className="ntf-said" aria-live="polite" data-push-said>
          {said}
        </p>
      </div>
    </Modal>
  )
}
