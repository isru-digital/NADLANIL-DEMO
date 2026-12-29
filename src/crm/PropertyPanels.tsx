import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Camera, Check, ExternalLink, Handshake, Lock, MapPin, Pencil, Phone, Share2 } from 'lucide-react'
import { asset } from '../config'
import { crmSlots } from '../config/navExtras'
import type { CardView } from '../config/navExtras'
import { coopText } from '../config/coop'
import { dealOf } from '../config/deal'
import { addressLine, fullAddress } from '../community/place'
import { agoWords, feedAt, propPriceShort } from '../data/demo'
import type { CrmItem } from '../data/demo'
import { Modal } from '../components/ui'
import { BUSY_WORDS } from '../green/photoUpload'
import { greenUi } from '../green/ui'
import { useStore } from '../store'
import { WhatsAppIcon } from '../templates/LandingTemplate'
import { useAddPhotos } from './addPhotos'
import { useClients } from './clients'
import { itemToDraft, ownerNameOf, photosOf } from './editProperty'
import { PriceButton, PriceForm, postOfCard } from './PriceUpdate'
import SendToBuyer from './SendToBuyer'
import { fromCard } from './sendProperty'
import type { SendProp } from './sendProperty'
import { SourceMark } from './Yad2Import'
import { ListingBlock, ListingTag, OffFeedNote } from './Listing'
import { readAdLink } from '../green/yad2'
import '../styles/property-panel.css'

/**
 * Prompt 103: what a property's card opens in the CRM. Two windows, one at a time: every detail that was saved, and the
 * new price. What belongs to the broker alone (the full address, the owner, the notes, the ad) stands in a part of its
 * own that says so. A detail that was never written takes no place at all.
 *
 * An action that has a window of its own (the edit form, publishing, sharing) closes this one first, so two windows
 * never lie one on the other. Photos are added right here.
 */
export default function PropertyPanels({ view, setView, onPublish }: { view: CardView | null; setView: (v: CardView | null) => void; onPublish: (item: CrmItem) => void }) {
  const { crm } = useStore()
  // the window keeps what it showed while it leaves the screen
  const [last, setLast] = useState<CardView | null>(view)
  if (view && (view.id !== last?.id || view.show !== last?.show)) setLast(view)
  const [sending, setSending] = useState<SendProp | null>(null)
  const item = crm.find((c) => c.id === (view ?? last)?.id && c.kind === 'property')
  const show = view?.show
  const shown = (view ?? last)?.id
  // back to the card it was opened from, for whoever works with a keyboard
  const close = useCallback(() => {
    setView(null)
    window.setTimeout(() => [...document.querySelectorAll<HTMLElement>('[data-card]')].find((e) => e.dataset.card === shown)?.querySelector<HTMLElement>('.kan-open')?.focus({ preventScroll: true }), 0)
  }, [setView, shown])
  const endSend = useCallback(() => setSending(null), [])
  // the property was deleted (here, in another tab) while its window was open
  const gone = !!view && !item
  useEffect(() => {
    if (gone) setView(null)
  }, [gone, setView])

  return (
    <>
      <Modal open={show === 'details' && !!item} onClose={close} title={item?.title ?? 'פרטי הנכס'} wide>
        {item && (
          <Details
            item={item}
            onPrice={() => setView({ id: item.id, show: 'price' })}
            onEdit={() => {
              setView(null)
              greenUi.open({ kind: 'edit', item })
            }}
            onPublish={() => {
              setView(null)
              onPublish(item)
            }}
            onSend={() => {
              setView(null)
              setSending(fromCard(item))
            }}
          />
        )}
      </Modal>
      <Modal open={show === 'price' && !!item} onClose={close} title="עדכון מחיר" subtitle={item?.title}>
        {item && <PriceForm key={item.id} item={item} onDone={close} onCancel={close} />}
      </Modal>
      <SendToBuyer prop={sending} onClose={endSend} />
    </>
  )
}

const PARKING = ['אין', 'חניה אחת', '2 חניות', '3 חניות או יותר']

function Details({ item, onPrice, onEdit, onPublish, onSend }: { item: CrmItem; onPrice: () => void; onEdit: () => void; onPublish: () => void; onSend: () => void }) {
  const { items, publishedIds } = useStore()
  const { add, busy } = useAddPhotos()
  const clients = useClients()
  const photos = photosOf(item)
  const post = postOfCard(items, item.id)
  const topic = publishedIds[item.id]

  const noRooms = crmSlots.noRooms?.(item)
  const floor = item.floor?.trim() ? (item.floors && !/מתוך/.test(item.floor) ? `${item.floor} מתוך ${item.floors}` : item.floor) : item.floors ? `${item.floors} קומות בבניין` : ''
  const facts: [string, string, string][] = (
    [
      ['type', 'סוג הנכס', crmSlots.kindOf?.(item) ?? item.ptype ?? ''],
      ['rooms', 'חדרים', noRooms || item.rooms === '-' ? '' : item.rooms],
      ['sqm', 'שטח', item.sqm ? `${item.sqm} מ"ר` : ''],
      ['floor', 'קומה', floor],
      ['parking', 'חניה', item.parking === undefined ? '' : (PARKING[Math.min(item.parking, 3)] ?? '')],
      ['condition', 'מצב הנכס', item.condition ?? ''],
      ['coop', 'עמלת שת"פ', item.coopPct === undefined ? '' : coopText(item.coopPct)],
    ] as [string, string, string][]
  ).filter(([, , v]) => v.trim())
  const extras = [...(item.renewal ? ['התחדשות עירונית'] : []), ...(item.extras ?? [])]

  // the broker's own: the owner may be a client of the CRM, with a phone of their own
  const owner = clients.find((c) => c.id === item.ownerId)
  const seller = owner?.name || ownerNameOf(item)
  const phone = item.sellerPhone || owner?.phone || ''
  const notes = itemToDraft(item).notes.trim()
  const exact = fullAddress(item)
  const ad = item.sourceUrl ? readAdLink(item.sourceUrl) : null
  const place = addressLine({ area: item.area, hood: item.neighborhood, city: item.city })
  const mine: [string, string, ReactNode][] = []
  if (exact) mine.push(['address', 'כתובת מלאה', exact])
  if (seller) mine.push(['seller', dealOf(item) === 'rent' ? 'שם המשכיר' : 'שם המוכר', seller])
  if (phone)
    mine.push([
      'phone',
      'טלפון',
      <a key="tel" className="pd-tel" href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
        <Phone aria-hidden />
        <bdi dir="ltr" className="num">
          {phone}
        </bdi>
      </a>,
    ])
  if (notes) mine.push(['notes', 'הערות פנימיות', <span key="n" className="pd-words">{notes}</span>])
  if (ad?.ok)
    mine.push([
      'ad',
      'המודעה',
      <a key="ad" className="pd-tel" href={ad.url} target="_blank" rel="noopener noreferrer">
        <ExternalLink aria-hidden />
        למודעה ביד 2
      </a>,
    ])

  return (
    <div className="pd" data-details={item.id}>
      <div className="modal-body pd-body">
        {photos.length > 0 && <Gallery photos={photos} title={item.title} />}

        <div className="pd-top">
          <p className="pd-place" data-pd="place">
            <MapPin aria-hidden />
            {place}
          </p>
          <div className="pd-marks">
            {topic && item.listing ? (
              <span className="pd-status" data-status="off-feed">
                לא מוצג בפיד
              </span>
            ) : topic ? (
              <span className="pd-status is-on" data-status="published">
                <Check aria-hidden />
                {post ? `פורסם בקהילה, בפיד ${agoWords(feedAt(post))}` : 'פורסם בקהילה'}
              </span>
            ) : (
              <span className="pd-status" data-status="none">
                לא פורסם בקהילה
              </span>
            )}
            {post?.property?.showPrice === false && <span className="pd-status">המחיר מוסתר בפוסט</span>}
            <SourceMark item={item} />
            <ListingTag item={item} />
          </div>
        </div>
        {/* prompt 108: the status of the property, and the reminder when one is waiting */}
        <ListingBlock item={item} inFeed={!!topic} />

        <div className="pd-price">
          <div>
            <span>{dealOf(item) === 'rent' ? 'שכירות' : 'מחיר'}</span>
            <strong className="num" data-pd="price">
              {item.price > 0 ? propPriceShort(item) : 'לא נקבע מחיר'}
            </strong>
          </div>
          {!item.listing && <PriceButton item={item} onOpen={onPrice} />}
        </div>

        {facts.length > 0 && (
          <dl className="pd-facts">
            {facts.map(([id, label, value]) => (
              <div key={id} data-fact={id}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {extras.length > 0 && (
          <section data-pd="extras">
            <h3>תוספות</h3>
            <ul className="pd-extras">
              {extras.map((x) => (
                <li key={x}>
                  <Check aria-hidden />
                  {x}
                </li>
              ))}
            </ul>
          </section>
        )}
        {item.desc?.trim() && (
          <section data-pd="desc">
            <h3>תיאור הנכס</h3>
            <p className="pd-words">{item.desc.trim()}</p>
          </section>
        )}
        {mine.length > 0 && (
          <section className="pd-mine" data-pd="private" aria-labelledby="pd-mine-h">
            <h3 id="pd-mine-h">
              <Lock aria-hidden />
              פרטי שלך בלבד
            </h3>
            <dl>
              {mine.map(([id, label, value]) => (
                <div key={id} data-mine={id}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>

      <div className="pd-foot" role="group" aria-label="פעולות על הנכס">
        <button type="button" className="pd-act" onClick={onEdit} data-act="pd-edit">
          <Pencil aria-hidden />
          עריכה
        </button>
        <label className={`pd-act${busy ? ' is-busy' : ''}`}>
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={busy}
            onChange={(e) => {
              void add(item, [...(e.target.files ?? [])])
              // the same file can be picked again
              e.target.value = ''
            }}
            data-f="pd-photos"
          />
          <Camera aria-hidden />
          <span role="status">{busy ? BUSY_WORDS : photos.length ? 'הוספת תמונות' : 'תמונות'}</span>
        </label>
        {item.listing ? null : topic ? (
          <Link className="pd-act" to={`/app/community?topic=${topic}${post ? `&item=${post.id}` : ''}`} data-act="pd-view">
            <Handshake aria-hidden />
            צפייה בקהילה
          </Link>
        ) : (
          <button type="button" className="pd-act" onClick={onPublish} data-act="pd-publish">
            <Share2 aria-hidden />
            פרסום בקהילה
          </button>
        )}
        {!item.listing && (
          <button type="button" className="pd-act is-main" onClick={onSend} data-act="pd-send">
            <WhatsAppIcon />
            שיתוף לקונה
          </button>
        )}
        {/* round 2: a frozen or sold property is not shared. One line says why, in place of the buttons */}
        {item.listing && <OffFeedNote />}
      </div>
    </div>
  )
}

/** the photos: a big one, and the rest in a row to pick from */
function Gallery({ photos, title }: { photos: string[]; title: string }) {
  const [at, setAt] = useState(0)
  const now = Math.min(at, photos.length - 1)
  return (
    <div className="pd-gallery" data-pd="gallery">
      <div className="pd-photo">
        <img src={asset(photos[now])} alt={photos.length > 1 ? `${title}, תמונה ${now + 1} מתוך ${photos.length}` : title} decoding="async" />
        {photos.length > 1 && (
          <span className="pd-count num" aria-hidden>
            {now + 1}/{photos.length}
          </span>
        )}
      </div>
      {photos.length > 1 && (
        <div className="pd-thumbs" role="group" aria-label="תמונות הנכס">
          {photos.map((p, i) => (
            <button key={`${i}:${p.slice(-40)}`} type="button" aria-label={`תמונה ${i + 1}`} aria-pressed={i === now} onClick={() => setAt(i)}>
              <img src={asset(p)} alt="" loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
