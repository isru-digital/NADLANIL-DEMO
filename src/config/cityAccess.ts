import { signedIn } from '../auth/session'

/**
 * Prompt 81: the cities a broker is assigned to are the ones given when signing up, or later in "עריכת פרופיל". Every
 * other city is seen in the lists with a lock, and is not opened. Whoever has no city at all (a visitor, one of the
 * staff, the example user of a presentation) has nothing locked, as before.
 */
export const assignedCities = (): string[] => signedIn?.cities ?? []
export const cityLocked = (city: string): boolean => {
  const mine = assignedCities()
  return mine.length > 0 && !mine.includes(city)
}
