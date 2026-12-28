import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Building2, CarFront, Check, HardHat, Home, ImageOff, Layers, LoaderCircle, Lock, MapPin, Moon, Phone, RotateCw, Ruler, SearchX, Sun, WifiOff } from 'lucide-react'
import { call } from '../auth/session'
import { PLATFORM_NAME } from '../config'
import { dayNight, useDayNight } from '../config/dayNight'
import { initials } from '../config/initials'
import { Avatar } from '../components/ui'
import { WhatsAppIcon } from '../templates/LandingTemplate'
import { cleanStreet } from '../config/cleanAddress'
import { addressLine } from './place'
import { headline, priceLine, sizeLine, waTo, type SharedProperty, type Sharer } from './shareText'
import '../styles/public-property.css'
import '../styles/buyer-share.css'

/** light or dark, one tap: in the page's top line, where it covers nothing (prompt 91) */
function ModeButton() {
  const { mode } = useDayNight()
  const night = mode === 'night'
  return (
    <button type="button" className="bsp-mode" onClick={() => dayNight.set(night ? 'day' : 'night')} aria-label={night ? 'מעבר לתצוגה בהירה' : 'מעבר לתצוגה כהה'} aria-pressed={night} data-act="mode">
      {night ? <Moon aria-hidden /> : <Sun aria-hidden />}
      <span>{night ? 'כהה' : 'בהיר'}</span>
    </button>
  )
}

type Answer = { property: SharedProperty; sharer: Sharer }
type View = { at: 'loading' } | { at: 'gone' } | { at: 'failed'; why: string } | ({ at: 'ready' } & Answer)

const parkingWords = (n: number) => (n === 1 ? 'חניה אחת' : n === 2 ? '2 חניות' : '3 חניות או יותר')

/**
 * Prompt 90: nadlanup.co.il/p/s/:token, the page a buyer opens from the message of the broker who sent it. The
 * address carries a token alone; the server says which property it is and who sent it. The page shows the public
 * details of the property and one way on: writing to, or calling, the broker who SENT the link. Nothing of the
 * community's own screens is linked from here, and nothing of the broker who published the property is known here.
 */
export default function BuyerSharePage() {
  const { token = '' } = useParams()
  const [view, setView] = useState<View>({ at: 'loading' })

  const load = useCallback(() => {
    let on = true
    setView({ at: 'loading' })
    // no sign-in goes along: a broker who opens the link sees exactly what the buyer sees
    void call<Answer>(`/api/public/buyer-share/${encodeURIComponent(token)}`, { token: '' }).then((r) => {
      if (!on) return
      if (r.ok && r.data.property && r.data.sharer) setView({ at: 'ready', property: r.data.property, sharer: r.data.sharer })
      else if (r.status === 404 || r.status === 410) setView({ at: 'gone' })
      else setView({ at: 'failed', why: r.status === 0 ? 'אין חיבור לשרת. בדקו את החיבור לאינטרנט ונסו שוב.' : 'השרת לא הצליח לענות. נסו שוב בעוד רגע.' })
    })
    return () => {
      on = false
    }
  }, [token])
  useEffect(load, [load])

  const title = view.at === 'ready' ? headline(view.property) : view.at === 'gone' ? 'הנכס כבר לא זמין' : 'נכס'
  useEffect(() => {
    const prev = document.title
    document.title = `${title} | ${PLATFORM_NAME}`
    return () => {
      document.title = prev
    }
  }, [title])

  return (
    <div className="pubp bsp" data-page="buyer-share" data-state={view.at}>
      <header className="bsp-top">
        <span className="bsp-brand" dir="ltr">
          {PLATFORM_NAME}
        </span>
        <ModeButton />
      </header>
      {view.at === 'loading' && (
        <main className="bsp-main is-narrow" role="status">
          <p className="pubp-wait">
            <LoaderCircle className="pubp-spin" aria-hidden />
            טוענים את הנכס...
          </p>
          <div className="pubp-bone" aria-hidden />
        </main>
      )}
      {view.at === 'gone' && (
        <main className="bsp-main is-narrow">
          <div className="pubp-empty" data-empty="gone">
            <span aria-hidden>
              <SearchX />
            </span>
            <h1>הנכס הזה כבר לא זמין או שהקישור פג תוקף</h1>
            <p>אפשר לבקש קישור חדש ממי ששלח אותו.</p>
          </div>
        </main>
      )}
      {view.at === 'failed' && (
        <main className="bsp-main is-narrow">
          <div className="pubp-empty" role="alert" data-empty="failed">
            <span aria-hidden>
              <WifiOff />
            </span>
            <h1>לא הצלחנו לטעון את הנכס</h1>
            <p>{view.why}</p>
            <button type="button" className="btn btn-gold" onClick={load} data-act="reload-share">
              <RotateCw aria-hidden />
              לנסות שוב
            </button>
          </div>
        </main>
      )}
      {view.at === 'ready' && <Ready property={view.property} sharer={view.sharer} />}
    </div>
  )
}

function Ready({ property: p, sharer }: Answer) {
  const rent = p.deal === 'rent'
  const name = headline(p)
  // a picture that is not there any more leaves no broken frame
  const [bad, setBad] = useState<string[]>([])
  const photos = p.photos.filter((x) => /^(https?:\/\/|\/)/.test(x) && !bad.includes(x))
  const [shown, setShown] = useState(0)
  const main = photos[Math.min(shown, photos.length - 1)]
  const facts = [
    { icon: MapPin, name: 'מיקום', value: addressLine({ street: cleanStreet(p.street), hood: p.neighborhood, city: p.city }), key: 'place' },
    { icon: Ruler, name: 'גודל', value: sizeLine({ ...p, floor: '' }, ' · '), key: 'size' },
    { icon: Layers, name: 'קומה', value: p.floor, key: 'floor' },
    { icon: CarFront, name: 'חניה', value: p.parking ? parkingWords(p.parking) : '', key: 'parking' },
    { icon: Check, name: 'מעלית', value: p.elevator ? 'יש' : '', key: 'elevator' },
    { icon: HardHat, name: 'התחדשות עירונית', value: p.renewal ? 'כן' : '', key: 'renewal' },
  ].filter((f) => f.value)
  const extras = p.extras.filter((x) => !(p.parking && /^חני(ה|ות)$/.test(x)) && !(p.elevator && x === 'מעלית'))
  const price = priceLine(p)
  const hello = `היי ${sharer.name}, ראיתי את הנכס ששלחת לי (${name}) ואשמח לתאם סיור בנכס.`

  return (
    <main className="bsp-main">
      <div className="bsp-media">
        {main ? (
          <div className="pubp-photo">
            <img src={main} alt={name} onError={() => setBad((b) => [...b, main])} data-share-photo />
            {/* the words on the picture: sale or rent, never the colour alone */}
            <em>{rent ? 'להשכרה' : 'למכירה'}</em>
          </div>
        ) : (
          <div className="bsp-nophoto" data-no-photos>
            <span aria-hidden>
              <ImageOff />
            </span>
            <b>{rent ? 'נכס להשכרה' : 'נכס למכירה'}</b>
            <p>לנכס הזה אין כרגע תמונות. אפשר לבקש תמונות מ{sharer.name}.</p>
          </div>
        )}
        {photos.length > 1 && (
          <div className="pubp-thumbs" role="group" aria-label="תמונות הנכס">
            {photos.map((x, i) => (
              <button key={x} type="button" aria-label={`תמונה ${i + 1} מתוך ${photos.length}`} aria-pressed={x === main} onClick={() => setShown(i)}>
                <img src={x} alt="" loading="lazy" onError={() => setBad((b) => [...b, x])} />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="bsp-info">
        <div className="pubp-head">
          <p className="pubp-kind">
            {p.group === 'home' ? <Home aria-hidden /> : <Building2 aria-hidden />}
            {p.type || 'נכס'}
          </p>
          <h1 data-share-title>{name}</h1>
          {price && (
            <p className="pubp-price" data-share-price>
              <span dir="rtl">{price.replace(' לחודש', '')}</span>
              {rent && <small>לחודש</small>}
            </p>
          )}
        </div>

        <section className="bsp-from" aria-label="מי שלח את הנכס" data-sharer>
          <Avatar src={initials(sharer.name)} name={sharer.name} size={52} ring />
          <div>
            <small>נשלח אליך על ידי:</small>
            <b data-sharer-name>{sharer.name}</b>
          </div>
        </section>

        {/* the way to the broker who sent it: under the name on a computer, and always in reach at the bottom of a phone */}
        <div className="pubp-act" data-contact>
          {sharer.phone ? (
            <>
              <a className="btn pubp-wa" href={waTo(sharer.phone, hello)} target="_blank" rel="noopener noreferrer" data-act="wa-sharer">
                <WhatsAppIcon />
                הודעה בוואטסאפ
              </a>
              <a className="btn btn-ghost pubp-call" href={`tel:+${sharer.phone}`} aria-label={`חיוג אל ${sharer.name}`} data-act="call-sharer">
                <Phone aria-hidden />
                <span>חיוג</span>
              </a>
            </>
          ) : (
            <p className="pubp-reply">רוצים פרטים? עונים אל {sharer.name} באותה שיחה שבה קיבלתם את הקישור.</p>
          )}
        </div>

        {facts.length > 0 && (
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
        )}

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
        <p className="pubp-safe">
          <Lock aria-hidden />
          הכתובת המדויקת נמסרת בתיאום עם {sharer.name}.
        </p>
      </div>
    </main>
  )
}
