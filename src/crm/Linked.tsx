import { addressLine } from '../community/place'
import { Link } from 'react-router-dom'
import { Check, ChevronLeft, Clock, Home, Lock, UserRound } from 'lucide-react'
import { asset } from '../config'
import { propPriceShort } from '../data/demo'
import type { CrmItem } from '../data/demo'
import { useClients } from './clients'
import '../styles/linked.css'

/**
 * Prompt 35: a seller or a landlord and their property, opened together, point at each other. The client's card shows
 * the property, the property's card shows the owner, and each opens the other. Only the broker's own CRM reads this:
 * nothing here is on a post.
 */
export function OwnerOfProperty({ item }: { item: CrmItem }) {
  const cl = useClients().find((x) => x.id === item.ownerId)
  if (!cl)
    return (
      <div className="kan-client">
        <Lock />
        <span>{item.client}</span>
      </div>
    )
  return (
    <Link to={`/app/crm?client=${encodeURIComponent(cl.id)}`} className="lk lk-owner" data-owner={cl.id} draggable={false}>
      <span className="lk-ico" aria-hidden>
        <UserRound />
      </span>
      <span className="lk-text">
        <small>
          <Lock aria-hidden /> בעל הנכס, רק אצלך
        </small>
        <b>{cl.name}</b>
        {cl.phone && (
          <bdi dir="ltr" className="num">
            {cl.phone}
          </bdi>
        )}
      </span>
      <ChevronLeft className="lk-go" aria-hidden />
    </Link>
  )
}

export function PropertyOfClient({ item, published, onOpen }: { item: CrmItem; published: boolean; onOpen: () => void }) {
  const facts = [addressLine({ area: item.area, hood: item.neighborhood, city: item.city }), item.sqm ? `${item.sqm} מ"ר` : ''].filter(Boolean).join(' · ')
  return (
    <Link to={`/app/crm?v=properties&p=${encodeURIComponent(item.id)}`} className="lk" onClick={onOpen} data-property-of={item.id}>
      <span className="lk-ico" aria-hidden>
        {item.image ? <img src={asset(item.image)} alt="" /> : <Home />}
      </span>
      <span className="lk-text">
        <b>{item.title}</b>
        <small>{facts}</small>
        {item.price > 0 && <strong className="num">{propPriceShort(item)}</strong>}
        <em className={published ? 'is-on' : ''} data-published={published ? 'yes' : 'no'}>
          {published ? <Check aria-hidden /> : <Clock aria-hidden />}
          {published ? 'פורסם בקהילה' : 'עוד לא פורסם בקהילה'}
        </em>
      </span>
      <ChevronLeft className="lk-go" aria-hidden />
    </Link>
  )
}
