/**
 * THE LAUNCH SWITCH of the office's site (prompt 85). One word on the line below, then commit and push. Nothing else.
 *   true  = teaser: the home page (/) is the "coming soon" page, and every address of the NadlanUP office
 *           (/join, /join/office, /office, /upgrade, /about, /agent/:slug) leads to it.
 *   false = the office's site is back, exactly as it was: nothing of it was deleted, it only waits behind this line.
 * The community and the system are never touched by this switch: /kehila, /kehila/early, /kehila/login,
 * /kehila/admin, /app and the community's screens under it, /p/:id, /p/s/:token (prompt 90: the page a buyer opens
 * from a broker's message) and /privacy stay open either way.
 * Inside the app only the office's own screens (/app/office, /app/office/:id, /app/agent) lead to the teaser.
 * The words a shared link shows (vite.config.ts) follow the same switch.
 */
export const NADLANUP_TEASER_MODE = true

/**
 * Inside the app, the one call that leads to the office ("בדיקת התאמה למשרד", in the account's menu and in the feed):
 * while the teaser is up it leads to the teaser, and the line under it says only that NadlanUP is on its way.
 * The office's own line is the second one: it is back by itself with the switch.
 */
export const OFFICE_CALL_LINE = NADLANUP_TEASER_MODE ? 'NadlanUP - ב-ק-ר-ו-ב' : '0% עמלה למשרד, 100% עמלה למתווך'
export const officeCallTo = (path: string) => (NADLANUP_TEASER_MODE ? '/' : path)

/** what the browser's tab and a shared link say while the teaser is up */
export const TEASER_TITLE = 'NadlanUP - המהפך של עולם התיווך | בקרוב'
export const TEASER_DESC = 'בונים פה שינוי. בינתיים - קהילת מתווכים לעסקאות כבר פתוחה בחינם.'
