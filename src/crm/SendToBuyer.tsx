import { useCallback, useEffect, useMemo, useState } from 'react'
import { BedDouble, Check, Copy, Lock, Pencil, RotateCcw, UserRound, UsersRound } from 'lucide-react'
import { asset, CURRENT_BROKER_ID } from '../config'
import { demo, signedIn } from '../auth/session'
import { useMember } from '../config/member'
import { useStore } from '../store'
import { Modal } from '../components/ui'
import { WhatsAppIcon } from '../templates/LandingTemplate'
import { brokerById } from '../data/demo'
import type { CommunityItem, CrmItem } from '../data/demo'
import { postToDraft } from './fromMyPost'
import ClientPicker from './ClientPicker'
import NewClient from './NewClient'
import { AskPhone } from './AskPhone'
import { cleanStreet } from '../config/cleanAddress'
import { clientActions, useClients } from './clients'
import type { Client } from './clients'
import { descOf, fromCard, headline, linkFor, messageFor, placeLine, priceWords, waLink } from './sendProperty'
import type { SendMode, SendProp } from './sendProperty'
import { RENT_NO_PRICE } from '../config/priceLimits'
import '../styles/referral.css'

/** WhatsApp shows *...* in bold and a link in blue: the preview does the same (a long link is cut to one line) */
const asWhatsApp = (text: string) =>
  text.split(/(\*[^*\n]+\*|https?:\/\/\S+)/g).map((part, i) =>
    /^\*[^*\n]+\*$/.test(part) ? <b key={i}>{part.slice(1, -1)}</b> : /^https?:\/\//.test(part) ? <span key={i} className="sh-url" data-url>{part}</span> : <span key={i}>{part}</span>,
  )

/**
 * Sending a property of the CRM to WhatsApp (24.11.2026, and prompt 75). Two ways, at the top of the window:
 *  - "ללקוח": a buyer of the CRM is picked (or a name is typed), and the message greets them;
 *  - "לקבוצת וואטסאפ": no name, the broker's own name at the end, and WhatsApp opens with no number, so the broker
 *    picks any group or chat.
 * The message is shown as WhatsApp will show it: the card of the link, and the words under it. "עריכת טקסט" opens the
 * words for a change only when one is wanted. The green button opens the broker's own WhatsApp; the broker sends.
 * The site sends nothing.
 */
export default function SendToBuyer({ prop, preset, onClose }: { prop: SendProp | null; preset?: string; onClose: () => void }) {
  const { isOffice } = useMember()
  const { toast } = useStore()
  const all = useClients()
  // keep the last property mounted while the window animates out
  const [last, setLast] = useState<SendProp | null>(prop)
  if (prop && prop !== last) setLast(prop)
  const p = prop ?? last
  const [mode, setMode] = useState<SendMode>('client')
  const [pick, setPick] = useState<string | null>(preset ?? null)
  const [typed, setTyped] = useState('')
  const [adding, setAdding] = useState(false)
  // the broker's own words, once they changed the message; null while it is the automatic one
  const [own, setOwn] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)
  const closeAdd = useCallback(() => setAdding(false), [])
  // a client with no phone cannot be picked for a WhatsApp message (26.11.2026): "הוסף טלפון" on the row asks for it
  const [askFor, setAskFor] = useState<string | null>(null)
  const closeAsk = useCallback(() => setAskFor(null), [])

  // a property for sale goes to buyers only, a rent to renters only (prompt 58); the ones looking in its city first
  const side = p?.rent ? 'renter' : 'buyer'
  const people = useMemo(() => all.filter((c) => c.type === side), [all, side])
  const fits = useCallback((cl: Client) => (p && cl.cities.includes(p.city) ? `מחפש ב${p.city}` : null), [p])
  const picked = people.find((c) => c.id === pick) ?? null
  // only a client with a phone is really picked; one that came in without a phone waits, grey, in the list
  const client = picked?.phone ? picked : null
  const asking = people.find((c) => c.id === askFor) ?? null
  // the broker who is signed in; in the demo, the demo's own broker
  const me = signedIn?.name ?? (demo ? brokerById(CURRENT_BROKER_ID).name : undefined)
  const link = p ? linkFor(p) : ''
  const name = mode === 'client' ? (client?.name ?? typed.trim()) : ''
  const auto = p ? messageFor(p, { mode, name, me, link }) : ''
  const text = own ?? auto

  // a new window starts clean
  useEffect(() => {
    if (!prop) return
    setMode('client')
    setPick(preset ?? null)
    setTyped('')
    setOwn(null)
    setEditing(false)
    setCopied(false)
  }, [prop, preset])
  useEffect(() => {
    if (!copied) return
    const t = window.setTimeout(() => setCopied(false), 2200)
    return () => window.clearTimeout(t)
  }, [copied])

  if (!p) return null
  // a message to a group is another message: what was written for a client does not go with it
  const turn = (to: SendMode) => {
    if (to === mode) return
    setMode(to)
    setOwn(null)
    setEditing(false)
  }
  // a picked client with a phone opens their own chat. A group, or a name that was only typed, opens with no number
  const phone = mode === 'client' && client ? client.phone : ''
  const open = () => {
    if (p.noPrice) return
    window.open(waLink(phone, text), '_blank', 'noopener')
    if (mode === 'client' && client) clientActions.patch(client.id, {})
    toast(mode === 'group' ? 'וואטסאפ נפתח. בוחרים קבוצה ושולחים בעצמכם.' : 'וואטסאפ נפתח עם ההודעה. בודקים ושולחים בעצמכם.')
    onClose()
  }
  const copy = async () => {
    if (p.noPrice) return
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // a browser that keeps the clipboard closed: the old way, through a field
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    setCopied(true)
    toast('ההודעה הועתקה')
  }
  const short = [p.rooms ? `${p.rooms} חדרים` : '', p.sqm ? `${p.sqm} מ"ר` : ''].filter(Boolean).join(' · ')

  return (
    <>
      <Modal open={!!prop && !adding && !askFor} onClose={onClose} title="שיתוף בוואטסאפ" subtitle="רואים את ההודעה, ושולחים מהוואטסאפ שלכם.">
        <div className="modal-body sh" data-sheet="send-buyer" data-mode={mode} data-prop={p.id}>
          <div className="sh-modes" role="radiogroup" aria-label="למי שולחים">
            <button type="button" role="radio" aria-checked={mode === 'client'} className="sh-mode" onClick={() => turn('client')} data-send-mode="client">
              <UserRound aria-hidden />
              ללקוח
            </button>
            <button type="button" role="radio" aria-checked={mode === 'group'} className="sh-mode" onClick={() => turn('group')} data-send-mode="group">
              <UsersRound aria-hidden />
              לקבוצת וואטסאפ
            </button>
          </div>

          {mode === 'client' ? (
            <>
              <ClientPicker clients={people} value={client ? pick : null} onChange={setPick} onNew={() => setAdding(true)} fits={fits} label="למי לשלוח" needPhone onAddPhone={(cl) => setAskFor(cl.id)} />
              {!client && (
                <label className="field sh-name">
                  <span className="field-label">או מקלידים שם (לא חובה)</span>
                  <input className="input" type="text" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="לדוגמה: דנה" maxLength={40} autoComplete="off" data-f="wa-name" />
                  <small>עם שם שהוקלד, וואטסאפ ייפתח בלי מספר ובוחרים שם את הצ'אט.</small>
                </label>
              )}
            </>
          ) : (
            <p className="sh-group-note" data-note="group">
              <UsersRound aria-hidden />
              וואטסאפ ייפתח בלי מספר טלפון, ובוחרים שם כל קבוצה או צ'אט.
            </p>
          )}

          <div className="sh-wa" data-preview>
            <div className="sh-wa-head">
              <span className="cp-label">כך ההודעה תיראה בוואטסאפ</span>
              {editing ? (
                <span className="sh-edit-acts">
                  {own !== null && own !== auto && (
                    <button type="button" className="sh-edit" onClick={() => setOwn(null)} data-act="reset-text">
                      <RotateCcw aria-hidden />
                      איפוס
                    </button>
                  )}
                  <button type="button" className="sh-edit" onClick={() => setEditing(false)} data-act="done-text">
                    <Check aria-hidden />
                    סיום
                  </button>
                </span>
              ) : (
                <button type="button" className="sh-edit" onClick={() => setEditing(true)} data-act="edit-text">
                  <Pencil aria-hidden />
                  עריכת טקסט
                </button>
              )}
            </div>
            <div className="sh-chat">
              <div className="sh-bubble" data-bubble>
                <div className="sh-link" data-link-card>
                  {p.image ? <img src={asset(p.image)} alt="" /> : <i className="sh-link-ph" aria-hidden><BedDouble /></i>}
                  <span>
                    <b>{headline(p)}</b>
                    <small>
                      {p.price > 0 && <span className="num">{priceWords(p)}</span>}
                      {p.price > 0 && short ? ' · ' : ''}
                      {short}
                    </small>
                    <small>{placeLine(p)}</small>
                    <em>nadlanup.co.il</em>
                  </span>
                </div>
                {editing ? (
                  <label className="sh-edit-box">
                    <span className="sr-only">ההודעה, אפשר לשנות אותה</span>
                    <textarea value={text} onChange={(e) => setOwn(e.target.value)} rows={12} dir="rtl" data-f="wa-text" />
                  </label>
                ) : (
                  <p className="sh-text" dir="rtl" data-wa-text={text}>
                    {asWhatsApp(text)}
                  </p>
                )}
              </div>
            </div>
            <p className="sh-safe">
              <Lock aria-hidden />
              בלי שם וטלפון של בעל הנכס, בלי מספר בניין ובלי מספר דירה.
            </p>
          </div>
        </div>
        {p.noPrice && (
          <em className="pf-err sh-rent" role="alert" data-err="rent-price">
            {RENT_NO_PRICE} מעדכנים את המחיר בכרטיס הנכס, ואז שולחים.
          </em>
        )}
        <div className="modal-foot sh-foot">
          <button type="button" className="btn sh-wa-btn" onClick={open} disabled={!!p.noPrice} data-act="open-whatsapp" data-wa-link={waLink(phone, text)}>
            <WhatsAppIcon />
            פתיחה בוואטסאפ
          </button>
          <button type="button" className="btn btn-quiet sh-copy" onClick={copy} disabled={!!p.noPrice} data-act="copy-message" aria-live="polite">
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? 'ההודעה הועתקה' : 'העתקת הודעה'}
          </button>
        </div>
      </Modal>
      <AskPhone open={!!askFor && !!prop} client={asking} what="לשלוח ללקוח בוואטסאפ" onClose={closeAsk} onReady={() => asking && setPick(asking.id)} />
      <NewClient
        open={adding}
        onClose={closeAdd}
        isOffice={isOffice}
        first={side}
        onAdd={(input) => {
          const id = clientActions.add(input)
          setAdding(false)
          setPick(id)
          toast(`${input.name} נוסף לרשימת הלקוחות`)
        }}
      />
    </>
  )
}

/** A post of mine that has no card in the CRM: what the post itself says. A price that was kept to itself stays so. */
function fromPost(post: CommunityItem): SendProp {
  const { draft: d } = postToDraft(post)
  const p = post.property!
  return {
    id: post.id,
    title: post.title ?? '',
    city: post.city,
    hood: d.hood,
    rooms: d.rooms,
    sqm: p.sqm,
    price: p.showPrice === false ? 0 : p.price,
    rent: d.deal === 'rent',
    // a price that is hidden is still a price; only a rent that has none is held
    noPrice: d.deal === 'rent' && !(p.price > 0),
    image: p.images?.[0] ?? post.image,
    group: d.category === 'business' ? 'business' : 'home',
    kind: d.ptype || undefined,
    street: cleanStreet(p.street) || undefined,
    floor: p.floor?.trim() || undefined,
    parking: d.parking || undefined,
    condition: d.condition || undefined,
    renewal: d.renewal,
    extras: d.extras,
    desc: descOf({ desc: d.desc, client: '', street: p.street, houseNo: p.houseNo }),
  }
}

/**
 * "וואטסאפ" in the row under a property's post (prompt 79). Only on the broker's own property: the card of the CRM it
 * came from is the source, and a post with no card tells what it has.
 */
export function SendPostButton({ post }: { post: CommunityItem }) {
  const { crm } = useStore()
  const [prop, setProp] = useState<SendProp | null>(null)
  const close = useCallback(() => setProp(null), [])
  if (!post.property || post.authorId !== CURRENT_BROKER_ID) return null
  const card = post.sourceId ? crm.find((c) => c.id === post.sourceId && c.kind === 'property') : undefined
  return (
    <>
      <button type="button" className="fb-action is-wa" onClick={() => setProp(card ? fromCard(card) : fromPost(post))} aria-label="שיתוף בוואטסאפ" aria-haspopup="dialog" data-act="share-whatsapp">
        <WhatsAppIcon />
        וואטסאפ
      </button>
      <SendToBuyer prop={prop} onClose={close} />
    </>
  )
}

/** The button on a property card of the CRM's board. */
export function SendCardButton({ item }: { item: CrmItem }) {
  const [prop, setProp] = useState<SendProp | null>(null)
  const close = useCallback(() => setProp(null), [])
  if (item.kind !== 'property') return null
  return (
    <>
      <button type="button" className="sh-card-btn" onClick={() => setProp(fromCard(item))} data-act="send-to-buyer">
        <WhatsAppIcon />
        שיתוף בוואטסאפ
      </button>
      <SendToBuyer prop={prop} onClose={close} />
    </>
  )
}
