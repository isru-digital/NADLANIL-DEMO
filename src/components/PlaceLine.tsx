import { addressLine, streetOf } from '../community/place'
import type { PropertyInfo } from '../data/demo'

/** The address under a property's title, as the community sees it: the street, the neighbourhood, the city (prompt 57). */
export function PlaceLine({ property, city }: { property: Pick<PropertyInfo, 'area' | 'street' | 'houseNo'>; city?: string }) {
  const street = streetOf(property)
  const rest = addressLine({ area: property.area, city })
  return (
    <span className="pf-place">
      {street && <span data-street>{street}</span>}
      {street && rest ? ', ' : ''}
      {rest}
    </span>
  )
}
