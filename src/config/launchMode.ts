/**
 * THE LAUNCH SWITCH of the office's site (prompt 85). One word on the line below, then commit and push. Nothing else.
 *   true  = teaser: the home page (/) is the "coming soon" page, and every address of the NadlanUP office
 *           (/join, /join/office, /office, /upgrade, /about, /agent/:slug) leads to it.
 *   false = the office's site is back, exactly as it was: nothing of it was deleted, it only waits behind this line.
 * The community and the system are never touched by this switch: /kehila, /kehila/early, /kehila/login,
 * /kehila/admin, /app and everything under it, /p/:id and /privacy stay open either way.
 * The words a shared link shows (vite.config.ts) follow the same switch.
 */
export const NADLANUP_TEASER_MODE = true

/** what the browser's tab and a shared link say while the teaser is up */
export const TEASER_TITLE = 'NadlanUP - המהפך של עולם התיווך | בקרוב'
export const TEASER_DESC = 'בונים פה שינוי. בינתיים - קהילת מתווכים לעסקאות כבר פתוחה בחינם.'
