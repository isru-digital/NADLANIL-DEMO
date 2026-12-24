import { EARLY_PATH } from '../community/EarlySignup'

/**
 * סרטון ההזמנה של "מתווכים לעסקאות" (פרומפט 93): כל ההגדרות שלו במקום אחד.
 * היום הקבצים יושבים באתר עצמו, בתיקייה public/video. מעבר ל-Cloudflare R2 בעתיד הוא החלפת השורה VIDEO_BASE בלבד
 * (למשל 'https://media.nadlanup.co.il/video/'), בלי לגעת בנגן.
 */
const VIDEO_BASE = `${import.meta.env.BASE_URL}video/`

export const INVITE_VIDEO = {
  src: `${VIDEO_BASE}nadlanup-invite.mp4`,
  poster: `${VIDEO_BASE}nadlanup-invite-poster.jpg`,
  /** the length shown until the file itself says how long it is (seconds) */
  seconds: 44,
  width: 720,
  height: 1280,
} as const

/** 0:44 */
export const clock = (s: number) => {
  const n = Number.isFinite(s) && s > 0 ? Math.floor(s) : 0
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`
}
export const INVITE_VIDEO_LENGTH = clock(INVITE_VIDEO.seconds)

/** where "הצטרפו בחינם" leads: the early sign-up, with whatever the visitor's address carried (utm and the like) */
export const joinPath = (search = '') => `${EARLY_PATH}${search}`

/** One at a time: whoever starts playing stops the one that was. `stop` is the player's own way of going quiet. */
let playing: (() => void) | null = null
export function takeTheFloor(stop: () => void) {
  if (playing && playing !== stop) playing()
  playing = stop
}
export function leaveTheFloor(stop: () => void) {
  if (playing === stop) playing = null
}
