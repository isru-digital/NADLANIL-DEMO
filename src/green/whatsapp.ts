import { kindTitle } from '../config/propertyTypes'
import { dealOf } from '../config/deal'
import { cities } from '../data/demo'
import { nameKey } from '../config/places'

/**
 * "מוואטסאפ למערכת" (green version, free for every member): a message copied from a WhatsApp group is taken apart
 * into an orderly property or request. It is pasted by hand; nothing connects to WhatsApp, and nothing is sent
 * anywhere. Names and phone numbers are never published.
 */
export type Parsed = {
  kind: 'property' | 'request'
  city: string
  rooms: number | null
  price: number | null
  /** the size of the home itself, not of its garden or balcony */
  sqm: number | null
  /** what the words say, or what the price says; '' when neither does */
  deal: 'sale' | 'rent' | ''
  extras: string[]
  hadPhone: boolean
}

/** cities the demo knows, in the order they are looked for */
export const knownCities = [...new Set([...cities, 'פתח תקווה', 'חולון', 'בת ים', 'אשדוד', 'אשקלון', 'כפר סבא', 'הוד השרון', 'רחובות', 'נס ציונה', 'קריית אונו', 'בני ברק', 'ראש העין', 'גבעת שמואל', 'חדרה', 'יבנה', 'עפולה', 'טבריה', 'אילת'])]

/** what a message may mention, and how it is written on the card */
export const extraWords: [RegExp, string][] = [
  [/מרפסת/, 'מרפסת שמש'],
  [/חני[הי]/, 'חניה'],
  [/מעלית/, 'מעלית'],
  [/ממ["״']?ד/, 'ממ"ד'],
  // the floor's shared safe room (22.11.2026), next to the flat's own one
  [/ממ["״']?ק/, 'ממ"ק'],
  [/מחסן/, 'מחסן'],
  [/משופצ|שיפוץ/, 'משופצת'],
  [/גינה/, 'גינה'],
  [/נוף/, 'נוף פתוח'],
  [/מיזוג|מזגן|מזגנ/, 'מיזוג'],
]
export const allExtras = extraWords.map(([, label]) => label)

const phone = /(?:\+972|0)[-\s]?\d{1,2}[-\s]?\d{3}[-\s]?\d{4}/g

export const sampleMessage = 'למכירה בפתח תקווה, כפר גנים: דירת 4 חדרים, קומה 3 עם מעלית, מרפסת שמש וחניה. משופצת. 2.65 מיליון. לפרטים דני 052-1234567'
export const sampleRequest = 'לקוח שלי מחפש 3 חדרים ברמת גן עד 2.3 מיליון, חייב מעלית וממ"ד. מישהו? 050-7654321'

export function parseWhatsapp(text: string): Parsed {
  const t = text.replace(/\s+/g, ' ')
  // whoever is looking writes a request, also with "להשכרה" in it: "מחפש לשוכר דירה להשכרה" (prompt 58)
  // but an owner who looks for a tenant, "מחפש שוכר" with no "ל", has a property for rent (prompt 59)
  const owner = /מחפש(?:ת|ים|ות)?\s+שוכר/.test(t)
  const looking = /מחפש/.test(t) && !/למכירה/.test(t) && !owner
  const kind = owner ? 'property' : looking || (/מחפש|דרוש|לקוח שלי|קונה מחפש|מעוניין לקנות|מישהו\?/.test(t) && !/למכירה|להשכרה/.test(t)) ? 'request' : 'property'

  // the city that appears first in the message
  let city = ''
  let at = Infinity
  for (const c of knownCities) {
    const i = t.indexOf(c)
    if (i >= 0 && i < at) {
      at = i
      city = c
    }
  }

  const r = t.match(/(\d+(?:[.,]5)?)\s*(?:חדרים|חדר|חד['׳])/)
  const rooms = r ? Number(r[1].replace(',', '.')) : null

  // "2.65 מיליון", "2,650,000", "950 אלף"
  let price: number | null = null
  const withoutPhones = t.replace(phone, ' ')
  const million = withoutPhones.match(/(\d+(?:[.,]\d+)?)\s*(?:מיליון|מליון|מלש["״]?ח|מ['׳]\s*(?:₪|ש["״]ח))/)
  const full = withoutPhones.match(/(\d{1,3}(?:,\d{3})+)/)
  const thousand = withoutPhones.match(/(\d+)\s*אלף/)
  if (million) price = Math.round(Number(million[1].replace(',', '.')) * 1_000_000)
  else if (full) price = Number(full[1].replace(/,/g, ''))
  else if (thousand) price = Number(thousand[1]) * 1000

  // prompt 34: sale or rent by the message's own words; with none (or both) the price says it
  const rentWord = /להשכרה|השכרה|לשכירות|לחודש/.test(t) || owner || (looking && /לשוכר/.test(t))
  const saleWord = /למכירה|מכירה/.test(t)
  // a rent is often written with no comma: "6500 לחודש"
  if (price === null && rentWord) {
    const month = withoutPhones.match(/(?:^|[^\d])(\d{4,5})\s*(?:₪|ש["״]?ח|שקל|לחודש)/)
    if (month) price = Number(month[1])
  }
  const deal = rentWord !== saleWord ? (rentWord ? 'rent' : 'sale') : price ? dealOf({ price }) : ''

  // "95 מ"ר", but not "גינה 40 מ"ר" and not "40 מ"ר גינה"
  const yard = /גינה|גינת|חצר|מרפסת|מחסן|גג/
  const size = [...t.matchAll(/(\d{2,4})\s*(?:מ["״]ר|מטר(?:ים)? רבוע(?:ים)?)/g)].find(
    (m) => !yard.test(t.slice(Math.max(0, m.index - 12), m.index).split(/[,.]/).pop() ?? '') && !/^\s*(?:של\s+)?(?:גינה|חצר|מרפסת|מחסן|גג)/.test(t.slice(m.index + m[0].length)),
  )
  const sqm = size ? Number(size[1]) : null

  const extras = extraWords.filter(([re]) => re.test(t)).map(([, label]) => label)
  return { kind, city, rooms, price, sqm, deal, extras, hadPhone: withoutPhones !== t }
}

/**
 * Prompt 32: the neighbourhood and the street a message names. They are looked for only in the city's own lists
 * (public/geo), and anything that is not clear stays empty: two neighbourhoods, a name that is only the start of
 * several ("כפר גנים" for א', ב' and ג'), a short single word with no "שכונת" before it, a name after "ליד" or
 * "קרוב ל". A name followed by a building's number is a street ("בהרצל 12"); "רחוב", "רח'" and "שדרות" say so too.
 */
export type FoundPlace = { hood: string; street: string }
type Lists = { hoods: string[]; streets: string[] }

const flat = (s: string) =>
  ` ${s
    .replace(/״/g, '"')
    .replace(/׳/g, "'")
    .replace(/["'`\-\u2013־,.()!?:;/\\|*]/g, ' ')
    .replace(/וו/g, 'ו')
    .replace(/יי/g, 'י')
    .replace(/\s+/g, ' ')
    .trim()} `
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// words a message uses anyway, never a place on their own
const GENERIC = new Set(['מרכז', 'המרכז', 'מרכז העיר', 'צפון', 'דרום', 'מזרח', 'מערב', 'העיר', 'הים', 'נוף', 'גנים', 'פארק', 'חדש', 'החדשה', 'הישנה', 'הותיקה', 'גינה', 'מרפסת', 'חניה', 'מעלית', 'מחסן', 'קומה', 'חדרים', 'דירה', 'בית'].map(nameKey))
// a number that is a building's, not rooms, a floor or a price
const HOUSE_NO = /^\d{1,3}[א-ת]?$/
const NOT_ADDRESS = /^(חדרים|חדר|חד|מיליון|מליון|אלף|מ|מר|קומה|קומות|₪|שח|ש|דקות|שנים|שנה|מטר|מטרים)$/
const NEAR = /^(ליד|קרוב|מול|סמוך|ליד ה)$/

export function placeFromText(text: string, city: string, lists: Lists): FoundPlace {
  let t = flat(text.replace(phone, ' '))
  const streetKeys = new Map(lists.streets.map((s) => [nameKey(s), s] as const))
  const streets = new Set<string>()
  const used: string[] = []
  const words = t.trim().split(' ')

  // "ברחוב הרצל", "רח' ז'בוטינסקי 40", "בשדרות מוריה"
  for (let i = 0; i < words.length; i++) {
    const m = words[i].match(/^(?:ו?ב)?(רחוב|רח|שדרות|שדרת|שד)$/)
    if (!m) continue
    const after = words.slice(i + 1, i + 5)
    for (let n = after.length; n >= 1; n--) {
      const name = after.slice(0, n).join(' ')
      const hit = (/^שד/.test(m[1]) && streetKeys.get(nameKey(`שד ${name}`))) || streetKeys.get(nameKey(name))
      if (hit) {
        streets.add(hit)
        used.push(words.slice(i, i + 1 + n).join(' '))
        break
      }
    }
  }
  // "בהרצל 12", "ביהודה הלוי 40": a name of the list and then a building's number
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    const bare = w.match(/^ו?ב(.+)$/)
    for (const first of bare ? [bare[1], w] : [w]) {
      for (let n = 3; n >= 1; n--) {
        const no = words[i + n]
        if (!no || !HOUSE_NO.test(no) || NOT_ADDRESS.test(words[i + n + 1] ?? '')) continue
        const key = nameKey([first, ...words.slice(i + 1, i + n)].join(' '))
        if (key.length < 3 || GENERIC.has(key) || (n === 1 && key.length < 4)) continue
        const hit = streetKeys.get(key)
        if (hit) {
          streets.add(hit)
          used.push(words.slice(i, i + n).join(' '))
          break
        }
      }
    }
  }
  const street = streets.size === 1 ? [...streets][0] : ''

  // what was read as a street, and every city's name, are not a neighbourhood ("בת ים" is also one of Tel Aviv's)
  for (const u of used) t = t.split(` ${u} `).join(' • ')
  const cityKeys = new Set([...knownCities, city].map(nameKey))
  for (const c of [...knownCities, city]) t = t.replace(new RegExp(` (?:ו?[במל])?${esc(flat(c).trim())}(?= )`, 'g'), ' •')

  const seen = (key: string) => {
    const out: boolean[] = []
    const re = new RegExp(` ((?:ו?ב)?(?:שכונת|שכונה|שכ) )?(?:ו?ב)?${esc(key)}(?= )`, 'g')
    for (const m of t.matchAll(re)) {
      const before = t.slice(0, m.index).trim().split(' ').pop() ?? ''
      const [next = '', then = ''] = t.slice(m.index + m[0].length).trim().split(' ')
      const marked = !!m[1]
      if (!marked && (NEAR.test(before) || (HOUSE_NO.test(next) && !NOT_ADDRESS.test(then)))) continue
      if (!marked && !key.includes(' ') && key.length < 4) continue
      out.push(marked)
    }
    return out.length > 0
  }
  const found: { key: string; name: string }[] = []
  const exact = new Map<string, string>()
  for (const h of lists.hoods) {
    const k = nameKey(h)
    if (k.length >= 3 && !exact.has(k)) exact.set(k, h)
  }
  for (const [k, h] of exact) if (!GENERIC.has(k) && !cityKeys.has(k) && seen(k)) found.push({ key: k, name: h })
  // "רמות" when the list has only "רמות ב'": the one name it starts; with several (א', ב', ג') it is not clear
  const byBase = new Map<string, string[]>()
  for (const [k, h] of exact) {
    const base = k.match(/^(.+) [א-ת]$/)?.[1]
    if (base && !exact.has(base)) byBase.set(base, [...(byBase.get(base) ?? []), h])
  }
  for (const [base, names] of byBase) if (!GENERIC.has(base) && !cityKeys.has(base) && seen(base)) found.push({ key: base, name: names.length === 1 ? names[0] : '' })
  // a name inside a longer one that was found ("נווה שאנן" in "רובע נווה שאנן") is the longer one
  const kept = found.filter((f) => !found.some((g) => g.key !== f.key && ` ${g.key} `.includes(` ${f.key} `)))
  const names = new Set(kept.map((f) => f.name))
  const hood = names.size === 1 && !names.has('') ? [...names][0] : ''
  return { hood, street }
}

/** "דירת 4 חדרים בפתח תקווה" / "מחפש 3 חדרים ברמת גן" */
export const titleOf = (kind: Parsed['kind'], rooms: number | null, city: string) => {
  const r = rooms ? `${rooms} חדרים` : ''
  const where = city ? ` ב${city}` : ''
  // a property's title is written in one place (prompt 57)
  return kind === 'property' ? kindTitle('home', 'דירה', { rooms, city }) : `מחפשים ${r || 'דירה'}${where}`
}
