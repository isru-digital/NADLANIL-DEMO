import { PLATFORM_NAME } from '../config'

/**
 * The free community has its own name and its own entry page (Itzik, 12.11.2026). The office is NadlanUP, on the main
 * address; the community will live on an address of its own (for example kehila.nadlanup.co.il). In the demo that
 * address is the /kehila path. These are the only places the community's words are written.
 */
export const COMMUNITY_NAME = 'מתווכים לעסקאות'
export const COMMUNITY_FROM = `מבית ${PLATFORM_NAME}`
export const COMMUNITY_SUB = ['נכסים', 'קונים', 'שיתופי פעולה']
export const COMMUNITY_DESC = 'הקהילה החינמית שמחברת בין מתווכים מכל הארץ, לשיתוף נכסים, איתור קונים, התייעצויות ויצירת הזדמנויות עסקיות.'

/** prompt 55: the community's strong sentence, in its two parts (the quiet one, and the one in colour). Word for word. */
export const COMMUNITY_LINE = ['בוואטסאפ ההודעה שלך נעלמת.', 'אצלנו היא ממשיכה לעבוד בשבילך.'] as const

/** The community's own home: stands for its own address. */
export const COMMUNITY_HOME = '/kehila'
export const COMMUNITY_JOIN = '/kehila/join'
/** After entering, a community member lands in the feed, not in a dashboard. */
export const COMMUNITY_FEED = '/app/community'

/** The one call that leads from the community to the office's page. */
// 27.11.2026 (Itzik): the same neutral words everywhere, in place of "שדרג למשרד NadlanUP"
export const UPGRADE_LABEL = 'בדיקת התאמה למשרד'
/** On a locked tool of the office (Itzik 27.11.2026): the office picks who joins, so the call is to check the fit, not to buy. */
export const FIT_LABEL = UPGRADE_LABEL
/** Inside the app the office's page is "המשרד" itself; outside it (the community's public page) the same page stands alone. */
export const OFFICE_PAGE = '/app/office'
export const OFFICE_STORY = '/office'
/** What a community member reads on the landing page builder and the digital folder. */
// prompt 26 (Ofek): the office by its name, in place of "זמין לחברי המשרד"
export const OFFICE_ONLY = `זמין במשרד ${PLATFORM_NAME}`
/**
 * Prompt 102: the three locked things of the paid office in the community's CRM (the strip "רישום פעילות", the locked
 * kinds of clients, and the line that offers them) are off, so the clients and the properties are seen at once.
 * true puts all three back. An office member's CRM does not look here.
 */
export const CRM_OFFICE_TEASERS: boolean = false
