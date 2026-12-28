import { Handshake, HelpCircle, MapPinned, MessagesSquare, Radar, Trophy } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

// ---------------------------------------------------------------------------
// נושאי הקהילה (ערוצים). זו הרשימה היחידה: כדי להוסיף נושא מוסיפים כאן שורה.
// הסדר כאן הוא הסדר שבו הנושאים מוצגים בקהילה.
// ---------------------------------------------------------------------------

export type TopicId = 'coop' | 'referrals' | 'seeking' | 'knowledge' | 'posts' | 'wins'

/** Which card layout a topic uses. */
export type TopicKind = 'property' | 'referral' | 'search' | 'post'

export type Topic = {
  id: TopicId
  name: string
  /** short label for chips and tags */
  short: string
  description: string
  icon: LucideIcon
  kind: TopicKind
  tone: 'gold' | 'blue' | 'green' | 'violet'
  /** CRM item kinds that can be moved into this topic ("פרסם בקהילה") */
  fromCrm: ('property' | 'client')[]
  /** members can write directly in the topic */
  compose: boolean
  /** label of the main action on a card in this topic */
  cta: string
  /** the same action on a property for rent, when it is said differently (Ofek, prompt 26) */
  ctaRent?: string
}

/** The main action of a card: on a property for rent a broker has a renter, not a buyer. */
export const ctaOf = (topic: Topic, deal?: 'sale' | 'rent') => (deal === 'rent' && topic.ctaRent ? topic.ctaRent : topic.cta)

export const topics: Topic[] = [
  {
    id: 'coop',
    name: 'נכסים לשיתוף פעולה',
    short: 'שיתוף פעולה',
    description: 'נכסים שמתווכים פתחו לשיתוף פעולה. מתווכים מהאזור רואים ופונים.',
    icon: Handshake,
    kind: 'property',
    tone: 'gold',
    fromCrm: ['property'],
    compose: false,
    // "יש לי קונה" (Ofek and Ariel, 26.11.2026): the same button, said the way a broker says it
    cta: 'יש לי קונה',
    // prompt 26 (Ofek): on a property for rent the button says "יש לי שוכר"
    ctaRent: 'יש לי שוכר',
  },
  {
    id: 'referrals',
    // one name everywhere: "הפניות בין מתווכים" (prompt 102; before it, "מתווך בעיר אחרת"). The id stays
    name: 'הפניות בין מתווכים',
    short: 'הפניה',
    description: 'מעבירים קונה או מוכר למתווך שמכיר את העיר האחרת.',
    // prompt 32: no arrows on a referral; a pin in another place
    icon: MapPinned,
    kind: 'referral',
    tone: 'violet',
    fromCrm: ['client', 'property'],
    compose: false,
    cta: 'אני באזור הזה',
  },
  {
    id: 'seeking',
    name: 'מחפש לקונה',
    short: 'מחפש לקונה',
    description: 'בקשות חיפוש שנשמרות. כשמתפרסם נכס מתאים, קופצת התראה.',
    icon: Radar,
    kind: 'search',
    tone: 'blue',
    fromCrm: ['client'],
    compose: false,
    cta: 'יש לי נכס מתאים',
  },
  {
    id: 'knowledge',
    name: 'שאלות וידע',
    short: 'שאלות וידע',
    description: 'התייעצויות על משא ומתן, גיוס בלעדיות ופולואפ למוכרים.',
    icon: HelpCircle,
    kind: 'post',
    tone: 'blue',
    fromCrm: [],
    compose: true,
    cta: '',
  },
  {
    id: 'posts',
    name: 'פוסטים ושיתוף',
    short: 'פוסט',
    description: 'מה שעובר עליכם בשטח: שיתופים, מחשבות ותמיכה.',
    icon: MessagesSquare,
    kind: 'post',
    tone: 'gold',
    fromCrm: [],
    compose: true,
    cta: '',
  },
  {
    id: 'wins',
    name: 'עסקאות שנסגרו והצלחות',
    short: 'הצלחה',
    description: 'סגרתם עסקה? זה המקום לספר ולפרגן.',
    icon: Trophy,
    kind: 'post',
    tone: 'green',
    fromCrm: [],
    compose: true,
    cta: '',
  },
]

/**
 * Prompt 102: rooms that are off the screens for now: no chip, no line in the side list, and nothing offers to write in
 * them. Their posts are kept, show in the feed as they are, and ?topic= still opens the room. Empty the list to bring
 * them back.
 */
const HIDDEN_TOPICS: TopicId[] = ['wins']
export const topicHidden = (id: TopicId) => HIDDEN_TOPICS.includes(id)

export const topicById = (id: TopicId) => topics.find((t) => t.id === id) ?? topics[0]

/**
 * נוסח ההפניה הסטנדרטי ("תצורת הפנייה סטנדרטית של 25%").
 * מוצג בדמו כהצעה בלבד, בלי שום תוקף משפטי. לשנות כאן אם הנוסח המוסכם שונה.
 */
export const REFERRAL_TERMS = 'הפניה סטנדרטית: 25% דמי הפניה'
export const REFERRAL_DISCLAIMER = 'נוסח הצעה לדוגמה בלבד. אין לו תוקף משפטי.'
