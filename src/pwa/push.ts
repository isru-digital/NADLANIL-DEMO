import { call } from '../auth/session'
import { platformOf, runningAsApp } from './pwa'

/**
 * Prompt 89: notices on the phone's own screen, for a signed-in broker. Nothing here ever asks the browser for
 * permission by itself: `turnOn` is the only place that does, and it is called from a press on "הפעלת התראות".
 */
export type Prefs = { notify_chat: boolean; notify_match: boolean; notify_comment: boolean }
export type PushState =
  /** an iPhone or iPad in Safari, not yet on the home screen: Apple gives notices only to the installed app */
  | { at: 'ios-install' }
  /** this browser has no notices at all */
  | { at: 'unsupported' }
  /** the broker (or the device) said no: only the device's own settings open it again */
  | { at: 'denied' }
  /** the server has no key yet, so nothing can be sent */
  | { at: 'soon' }
  | { at: 'off' }
  | { at: 'on'; prefs: Prefs }
export const ALL_ON: Prefs = { notify_chat: true, notify_match: true, notify_comment: true }

const base = () => import.meta.env.BASE_URL
const can = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** the server's key as the browser takes it */
function keyBytes(text: string) {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=')
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}
/** the Service Worker of the site: the one that is registered, or registered now (a local run has none until asked) */
async function worker() {
  const reg = (await navigator.serviceWorker.getRegistration(base())) ?? (await navigator.serviceWorker.register(`${base()}sw.js`, { scope: base() }))
  if (reg.active) return reg
  return Promise.race([navigator.serviceWorker.ready, new Promise<ServiceWorkerRegistration>((_, no) => setTimeout(() => no(new Error('no worker')), 8000))])
}
const current = async () => (await (await navigator.serviceWorker.getRegistration(base()))?.pushManager?.getSubscription()) ?? null

type SubAnswer = { enabled: boolean; preferences: Prefs }
/** tells the server about this device; the answer carries the broker's three choices */
async function register(sub: PushSubscription): Promise<PushState | { error: string }> {
  const j = sub.toJSON()
  const r = await call<SubAnswer>('/api/push/subscribe', { method: 'POST', body: { endpoint: j.endpoint, keys: { p256dh: j.keys?.p256dh, auth: j.keys?.auth } } })
  if (r.ok) return { at: 'on', prefs: r.data.preferences ?? ALL_ON }
  return { error: r.status === 0 ? 'אין חיבור לשרת. בדקו את החיבור לאינטרנט ונסו שוב.' : r.status === 401 || r.status === 403 ? 'כדי להפעיל התראות צריך להיות מחוברים לחשבון.' : (r.data.error ?? 'לא הצלחנו להפעיל את ההתראות. נסו שוב בעוד רגע.') }
}

/** What this device can do now. Asks the browser nothing that shows a window. */
export async function readPush(): Promise<PushState> {
  if (!can()) return platformOf() === 'ios' && !runningAsApp() ? { at: 'ios-install' } : { at: 'unsupported' }
  if (Notification.permission === 'denied') return { at: 'denied' }
  if (Notification.permission !== 'granted') return { at: 'off' }
  try {
    const sub = await current()
    if (!sub) return { at: 'off' }
    const r = await register(sub)
    return 'error' in r ? { at: 'on', prefs: ALL_ON } : r
  } catch {
    return { at: 'off' }
  }
}

/** "הפעלת התראות": the one place that asks for permission. Called from a press of the broker only. */
export async function turnOn(): Promise<PushState | { error: string }> {
  if (!can()) return { at: 'unsupported' }
  try {
    const answer = await Notification.requestPermission()
    if (answer === 'denied') return { at: 'denied' }
    if (answer !== 'granted') return { at: 'off' }
    const key = await call<{ enabled: boolean; publicKey?: string }>('/api/push/public-key', { token: '' })
    if (!key.ok) return { error: 'אין חיבור לשרת. בדקו את החיבור לאינטרנט ונסו שוב.' }
    if (!key.data.enabled || !key.data.publicKey) return { at: 'soon' }
    const reg = await worker()
    const ask = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key.data.publicKey!) })
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      sub = await ask()
    } else {
      // a registration that was made with another key of the server is of no use: a new one takes its place
      const had = sub.options?.applicationServerKey ? btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))) : ''
      const want = btoa(String.fromCharCode(...keyBytes(key.data.publicKey)))
      if (had && had !== want) {
        await sub.unsubscribe().catch(() => false)
        sub = await ask()
      }
    }
    return await register(sub)
  } catch {
    return typeof Notification !== 'undefined' && Notification.permission === 'denied' ? { at: 'denied' } : { error: 'לא הצלחנו להפעיל את ההתראות במכשיר הזה. נסו שוב בעוד רגע.' }
  }
}

/** "כיבוי התראות במכשיר זה": the browser forgets, and so does the server */
export async function turnOff(): Promise<PushState> {
  try {
    const sub = await current()
    if (sub) {
      const endpoint = sub.endpoint
      await sub.unsubscribe().catch(() => false)
      await call('/api/push/subscribe', { method: 'DELETE', body: { endpoint } })
    }
  } catch {
    // whatever failed, this device no longer shows as on
  }
  return { at: 'off' }
}

/** one of the three switches. The answer is what the server now holds, or null when it did not take it */
export async function savePref(change: Partial<Prefs>): Promise<Prefs | null> {
  const r = await call<{ preferences: Prefs }>('/api/push/preferences', { method: 'PATCH', body: change })
  return r.ok ? r.data.preferences : null
}
