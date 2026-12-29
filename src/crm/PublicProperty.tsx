import '../styles/listing.css'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Building2, CarFront, Check, HardHat, Home, Layers, LoaderCircle, Lock, MapPin, Phone, RotateCw, Ruler, SearchX, Sparkles, WifiOff } from 'lucide-react'
import { call } from '../auth/session'
import { asset, PLATFORM_NAME } from '../config'
import { COMMUNITY_HOME, COMMUNITY_NAME } from '../config/community'
import { initials } from '../config/initials'
import { Avatar } from '../components/ui'
import CommunityBrand from '../community/CommunityBrand'
import { addressLine } from '../community/place'
import { WhatsAppIcon } from '../templates/LandingTemplate'
import JoinBlock from '../community/JoinBlock'
import { cleanStreet, hideNumbers } from '../config/cleanAddress'
import { SHORT_LINK_BASE, waLink } from './sendProperty'
import { UNAVAILABLE_HELLO, Unavailable } from './Unavailable'
import { BuyerTop } from './BuyerTop'

/** the broker's phone as the open page uses it: digits only, and nothing when there are too few to be a phone */
const offPhone = (v?: string) => {
  const d = (v ?? '').replace(/[^\d+]/g, '')
  return d.replace(/\D/g, '').length >= 9 ? d : ''
}
import '../styles/public-property.css'
import '../styles/yad2-badge.css'

/** GET /api/public/property/:id: the closed list the server gives. Nothing of the owner and no building or flat number is in it. */
type PublicProp = {
  id: string
  title: string
  deal_type: 'sale' | 'rent'
  category: string
  property_type: string
  city_name: string
  neighborhood_name: string
  street_name: string
  floor: string
  total_floors: number | null
  rooms: number | null
  sqm: number | null
  price: number
  parking: number | null
  condition: string
  description: string
  urban_renewal: boolean
  /** prompt 107: brought from an ad on Yad2 (the link itself never leaves the server) */
  imported?: boolean
  features: string[]
  photos: string[]
}
type Answer = { property: PublicProp; broker: { name: string; phone: string; office_name: string } }
type View = { at: 'loading' } | { at: 'none' } | { at: 'off'; broker?: { name?: string; phone?: string } } | { at: 'failed'; why: string } | ({ at: 'ready' } & Answer)

const parkingWords = (n: number) => (n === 1 ? 'חניה אחת' : n === 2 ? '2 חניות' : '3 חניות או יותר')

/**
 * Prompt 77: nadlanup.co.il/p/:id, the page a client opens from the link at the end of the broker's WhatsApp message.
 * It is read from the server by the property's short id, needs no sign-in, and leads to one thing: writing to the
 * broker. A property that was deleted, or an address with a mistake in it, gets a tidy page of its own.
 */
export default function PublicProperty() {
  const { id = '' } = useParams()
  const [view, setView] = useState<View>({ at: 'loading' })

  const load = useCallback(() => {
    let on = true
    setView({ at: 'loading' })
    // no sign-in goes along: a broker who opens the link sees exactly what the client sees
    void call<Answer>(`/api/public/property/${encodeURIComponent(id)}`, { token: '' }).then((r) => {
      if (!on) return
      if (r.ok && r.data.property) setView({ at: 'ready', property: r.data.property, broker: r.data.broker })
      // prompt 108: the property is frozen or sold: the server gives nothing of it
      else if (r.status === 410) setView({ at: 'off', broker: (r.data as { broker?: { name?: string; phone?: string } }).broker })
      else if (r.status === 404) setView({ at: 'none' })
      else setView({ at: 'failed', why: r.status === 0 ? 'אין חיבור לשרת. בדקו את החיבור לאינטרנט ונסו שוב.' : 'השרת לא הצליח לענות. נסו שוב בעוד רגע.' })
    })
    return () => {
      on = false
    }
  }, [id])
  useEffect(load, [load])

  const title = view.at === 'ready' ? titleOf(view.property) : view.at === 'none' ? 'הנכס לא נמצא' : view.at === 'off' ? 'הנכס כבר לא זמין' : 'נכס'
  useEffect(() => {
    const prev = document.title
    document.title = `${title} | ${PLATFORM_NAME}`
    return () => {
      document.title = prev
    }
  }, [title])

  return (
    <div className="pubp" data-page="public-property" data-state={view.at}>
      <BuyerTop />
      {view.at === 'loading' && (
        <main className="pubp-main" role="status">
          <p className="pubp-wait">
            <LoaderCircle className="pubp-spin" aria-hidden />
            טוענים את הנכס...
          </p>
          <div className="pubp-bone" aria-hidden />
        </main>
      )}
      {view.at === 'off' && (
        <main className="pubp-main">
          <Unavailable broker={view.broker?.name} href={offPhone(view.broker?.phone) ? waLink(offPhone(view.broker?.phone), UNAVAILABLE_HELLO) : ''} />
        </main>
      )}
      {view.at === 'none' && (
        <main className="pubp-main">
          <div className="pubp-empty" data-empty="property">
            <span aria-hidden>
              <SearchX />
            </span>
            <h1>הנכס לא נמצא</h1>
            <p>ייתכן שהנכס כבר לא מוצע, או שהקישור לא הועתק עד הסוף. אפשר לבקש קישור חדש מהמתווך ששלח אותו.</p>
          </div>
        </main>
      )}
      {view.at === 'failed' && (
        <main className="pubp-main">
          <div className="pubp-empty" role="alert" data-empty="failed">
            <span aria-hidden>
              <WifiOff />
            </span>
            <h1>לא הצלחנו לטעון את הנכס</h1>
            <p>{view.why}</p>
            <button type="button" className="btn btn-gold" onClick={load} data-act="reload-property">
              <RotateCw aria-hidden />
              לנסות שוב
            </button>
          </div>
        </main>
      )}
      {view.at === 'ready' && <Ready property={view.property} broker={view.broker} />}
    </div>
  )
}

/** the title as a buyer reads it, on the page and on the browser's tab: no building's or flat's number (prompt 102) */
const titleOf = (p: Answer['property']) => hideNumbers(p.title, p.street_name) || p.property_type || 'נכס'

function Ready({ property: p, broker }: Answer) {
  const rent = p.deal_type === 'rent'
  // the street's name alone: a number that was typed into it is not for a client to see
  const street = cleanStreet(p.street_name)
  // the same for the broker's own words (prompt 102)
  const title = titleOf(p)
  const description = hideNumbers(p.description, p.street_name)
  const where = addressLine({ street, hood: p.neighborhood_name, city: p.city_name })
  // a picture that is not there any more leaves no broken frame
  const [bad, setBad] = useState<string[]>([])
  const photos = p.photos.filter((x) => /^(https?:\/\/|\/)/.test(x) && !bad.includes(x))
  const [shown, setShown] = useState(0)
  const main = photos[Math.min(shown, photos.length - 1)]
  const size = [p.rooms ? `${p.rooms} חדרים` : '', p.sqm ? `${p.sqm.toLocaleString('he-IL')} מ"ר` : ''].filter(Boolean).join(' · ')
  const floor = p.floor ? `${p.floor}${p.total_floors ? ` מתוך ${p.total_floors}` : ''}` : ''
  const facts = [
    { icon: MapPin, name: 'מיקום', value: where, key: 'place' },
    { icon: Ruler, name: 'גודל', value: size, key: 'size' },
    { icon: Layers, name: 'קומה', value: floor, key: 'floor' },
    { icon: CarFront, name: 'חניה', value: p.parking ? parkingWords(p.parking) : '', key: 'parking' },
    { icon: Sparkles, name: 'מצב הנכס', value: p.condition, key: 'condition' },
    { icon: HardHat, name: 'התחדשות עירונית', value: p.urban_renewal ? 'כן' : '', key: 'renewal' },
  ].filter((f) => f.value)
  const extras = p.features.filter((x) => !(p.parking && /^חני(ה|ות)$/.test(x)))
  const phone = broker.phone.replace(/[^\d+]/g, '')
  const hello = `היי ${broker.name}, ראיתי את הנכס "${title}" ואשמח לתאם סיור בנכס.\n${SHORT_LINK_BASE}${p.id}`

  return (
    <main className="pubp-main">
      <div className="pubp-photo">
        {main ? <img src={main} alt={title} onError={() => setBad((b) => [...b, main])} /> : <img className="pubp-logo" src={asset('brand/nadlanup-light.png')} alt={PLATFORM_NAME} />}
        {/* the words on the picture: sale or rent, never the colour alone */}
        <em>{rent ? 'להשכרה' : 'למכירה'}</em>
      </div>
      {photos.length > 1 && (
        <div className="pubp-thumbs" role="group" aria-label="תמונות הנכס">
          {photos.map((x, i) => (
            <button key={x} type="button" aria-label={`תמונה ${i + 1} מתוך ${photos.length}`} aria-pressed={x === main} onClick={() => setShown(i)}>
              <img src={x} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}

      <div className="pubp-head">
        <p className="pubp-kind">
          {p.category === 'home' ? <Home aria-hidden /> : <Building2 aria-hidden />}
          {p.property_type || 'נכס'}
        </p>
        {p.imported && (
          <span className="y2-badge" data-source-badge>
            מיובא מיד 2
          </span>
        )}
        <h1 data-public-title>{title}</h1>
        {p.price > 0 && (
          <p className="pubp-price" data-public-price>
            <span dir="rtl">{p.price.toLocaleString('he-IL')} ₪</span>
            {rent && <small>לחודש</small>}
          </p>
        )}
      </div>

      {/* the way to the broker: under the price on a computer, and always in reach at the bottom of a phone */}
      <div className="pubp-act" data-contact>
        {phone.length >= 9 ? (
          <>
            <a className="btn pubp-wa" href={waLink(phone, hello)} target="_blank" rel="noopener noreferrer" data-act="ask-broker">
              <WhatsAppIcon />
              פנייה למתווך בוואטסאפ
            </a>
            <a className="btn btn-ghost pubp-call" href={`tel:${phone}`} aria-label={`חיוג אל ${broker.name}`} data-act="call-broker">
              <Phone aria-hidden />
              <span>חיוג</span>
            </a>
          </>
        ) : (
          <p className="pubp-reply">רוצים פרטים? עונים למתווך באותה שיחה שבה קיבלתם את הקישור.</p>
        )}
      </div>

      <dl className="pubp-facts">
        {facts.map((f) => (
          <div key={f.key} data-fact={f.key}>
            <dt>
              <f.icon aria-hidden />
              {f.name}
            </dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>

      {extras.length > 0 && (
        <section className="pubp-part">
          <h2>מה יש בנכס</h2>
          <ul className="pubp-extras">
            {extras.map((x) => (
              <li key={x}>
                <Check aria-hidden />
                {x}
              </li>
            ))}
          </ul>
        </section>
      )}
      {description && (
        <section className="pubp-part">
          <h2>על הנכס</h2>
          <p className="pubp-words">{description}</p>
        </section>
      )}

      <section className="pubp-broker" aria-label="המתווך של הנכס">
        <Avatar src={initials(broker.name)} name={broker.name} size={52} ring />
        <div>
          <small>המתווך של הנכס</small>
          <b data-broker-name>{broker.name}</b>
          <span>{broker.office_name || 'מתווך עצמאי'}</span>
        </div>
      </section>
      <p className="pubp-safe">
        <Lock aria-hidden />
        הכתובת המדויקת נמסרת בתיאום עם המתווך.
      </p>
      <JoinBlock neutral />
    </main>
  )
}
