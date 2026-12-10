import { dealOf } from '../config/deal'
import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, ExternalLink, Link2, Lock, Megaphone } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../config'
import { COMMUNITY_NAME } from '../config/community'
import { crmItems } from '../data/demo'
import type { CommunityItem, CrmItem } from '../data/demo'
import { useStore } from '../store'
import { Modal } from '../components/ui'
import { signedIn } from '../auth/session'
import { CardPhotos } from '../green/PhotoPicker'
import { cardKind, categoryOf, commercialBody, commercialSeedIds, isCommercial } from '../crm/categories'
import { hasRooms } from '../config/propertyTypes'
import { cleanDesc } from '../config/propDesc'
import { publicPlace } from '../community/place'
import { dateHe, ownerActions, ownerLink, usePublishDates, viewersIn } from './ownerLink'
import '../styles/owner.css'

/** The properties the demo starts with. Anything else in the CRM was put there by the broker. */
const seed = new Set([...crmItems.map((x) => x.id), ...commercialSeedIds])
/** Being published right now (the store updates a moment later). */
const pending = new Set<string>()

/**
 * What the community sees of a property: the property itself and a fixed line. The owner's name, the owner's phone
 * and the broker's internal note are not read here at all.
 * The place (Itzik 22.11.2026): the city, the neighbourhood and the street, always; the building's number only when
 * the broker turned "להציג מספר בניין" on; the flat's number never (see community/place.ts).
 * Where it shows: in the feed; in the row of stories too only when the broker asked for it and there is a photo.
 */
export const postOf = (item: CrmItem, authorId: string): CommunityItem => {
  const group = categoryOf(item)
  const kind = cardKind(item)
  // "עמלת שת"פ" in place of the old "חלוקת עמלה": as the broker chose it; a card from before has none, and none is made up
  const deal = dealOf(item)
  const shared = { price: item.price, deal, sqm: item.sqm, coopPct: item.coopPct, showPrice: true, kind, group, parking: item.parking, extra: item.extras?.length ? item.extras : undefined, ...publicPlace(item) }
  return {
    id: `m-${item.id}-${Date.now()}`,
    topicId: 'coop',
    authorId,
    time: 'עכשיו',
    likes: 0,
    comments: [],
    sourceId: item.id,
    city: item.city,
    title: item.title,
    body: isCommercial(item) ? commercialBody : `נכס חדש אצלי. פתוח לשיתוף פעולה עם מתווך שיש לו ${deal === 'rent' ? 'שוכר' : 'קונה'} מתאים.`,
    // the broker's own description, cleaned of any phone number once more on its way out
    desc: cleanDesc(item.desc) || undefined,
    image: item.image,
    show: item.asStory && item.image ? 'both' : 'feed',
    // a commercial property and a plot of land have no rooms, only a size in square metres
    property: hasRooms(group, kind) ? { ...shared, area: item.area, rooms: item.rooms, renewal: item.renewal || undefined } : { ...shared, area: item.area, rooms: '' },
    fresh: true,
  }
}

/**
 * Every property the broker puts in the CRM (the new card form, the pull from Yad2, the first property of the
 * joining steps) goes up to the community by itself, in the property's own area. Renders nothing.
 * Not a property that was opened together with its owner (prompt 35, `hold`): it waits for "פרסום בקהילה".
 */
export function AutoPublish() {
  const { crm, publishedIds, addItem } = useStore()
  useEffect(() => {
    crm.forEach((item) => {
      if (item.kind !== 'property') return
      if (publishedIds[item.id]) return ownerActions.stamp(item.id)
      if (item.hold || seed.has(item.id) || pending.has(item.id)) return
      pending.add(item.id)
      addItem(postOf(item, CURRENT_BROKER_ID), item.id)
    })
  }, [crm, publishedIds, addItem])
  return null
}

/** The line at the top of the properties board, in place of the old on / off switch. */
export function AutoPublishNote() {
  return (
    <div className="ol-note" data-note="auto-publish">
      <span className="ol-note-ico">
        <Megaphone />
      </span>
      <span>
        <strong>כל נכס שעולה ל-CRM מתפרסם אוטומטית בקהילה, באזור של הנכס</strong>
        <small>
          <Lock /> שם בעל הנכס, הטלפון שלו וההערות הפנימיות לא מתפרסמים אף פעם.
        </small>
        <small data-note="hold">נכס שנפתח יחד עם מוכר או משכיר מתפרסם רק אחרי לחיצה על "פרסום בקהילה".</small>
      </span>
    </div>
  )
}

/** At the bottom of a property's card: its other photos, and once it is published, the link for the owner. */
export function OwnerLinkButton({ item, publishedTo }: { item: CrmItem; publishedTo?: string }) {
  return (
    <>
      <CardPhotos images={item.images} />
      <OwnerLink item={item} publishedTo={publishedTo} />
    </>
  )
}

function OwnerLink({ item, publishedTo }: { item: CrmItem; publishedTo?: string }) {
  const dates = usePublishDates()
  const { toast } = useStore()
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  if (item.kind !== 'property' || !publishedTo) return null
  const date = dates[item.id]
  const url = ownerLink(item, date, CURRENT_BROKER_ID, signedIn ? { name: signedIn.name, title: signedIn.title } : undefined)

  const copy = async () => {
    let ok = false
    try {
      await navigator.clipboard.writeText(url)
      ok = true
    } catch {
      // no clipboard here (an old browser, or a page that is not secure): the older way, from the selected field
      const field = document.querySelector<HTMLInputElement>('.ol-url input')
      field?.focus()
      field?.select()
      try {
        ok = document.execCommand('copy')
      } catch {
        ok = false
      }
    }
    setCopied(ok)
    // never say "copied" when it was not: the link stays selected, ready for a manual copy
    toast(ok ? 'הקישור הועתק. שולחים אותו לבעל הנכס בעצמכם.' : 'הקישור מסומן. העתיקו אותו ושלחו לבעל הנכס בעצמכם.')
  }

  return (
    <>
      <button
        type="button"
        className="btn btn-sm ol-btn"
        data-act="owner-link"
        onClick={() => {
          setCopied(false)
          setOpen(true)
        }}
      >
        <Link2 />
        הוכחת פרסום לבעל הנכס
      </button>
      <Modal open={open} onClose={close} title="הוכחת פרסום לבעל הנכס" subtitle="עמוד קטן שמראה לבעל הנכס שהנכס פורסם. מעתיקים ושולחים לו בעצמכם.">
        <div className="modal-body ol" data-id={item.id}>
          <ul className="ol-facts">
            <li>
              <span>הנכס</span>
              <b>{item.title}</b>
            </li>
            <li>
              <span>פורסם ב</span>
              <b>קהילת {COMMUNITY_NAME}</b>
            </li>
            <li>
              <span>תאריך הפרסום</span>
              <b className="num">{date ? dateHe(date) : 'היום'}</b>
            </li>
            <li>
              <span>מתווכים באזור שרואים אותו</span>
              <b>
                <span className="num">{viewersIn(item.city)}</span> <em>נתון דמו</em>
              </b>
            </li>
          </ul>
          <label className="ol-url">
            <span>הקישור</span>
            <input className="input ltr" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
          </label>
          <p className="ol-private">
            <Lock /> בעמוד מופיע הנכס בלבד. שם בעל הנכס, הטלפון שלו וההערות הפנימיות לא נמצאים בו.
          </p>
        </div>
        <div className="modal-foot">
          <button className="btn btn-gold" data-act="copy-owner-link" onClick={copy}>
            {copied ? <Check /> : <Copy />}
            {copied ? 'הקישור הועתק' : 'העתקת הקישור'}
          </button>
          <a className="btn btn-ghost" href={url} target="_blank" rel="noreferrer" data-act="open-owner-link">
            <ExternalLink />
            צפייה בעמוד
          </a>
        </div>
      </Modal>
    </>
  )
}
