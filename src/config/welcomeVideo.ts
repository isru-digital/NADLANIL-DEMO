import { INVITE_VIDEO } from './communityVideo'

/**
 * פרומפט 109: הסרטון של דף הצפייה /kehila/welcome (הדף שנפתח מכרטיס הסרטון במייל הוולקאם).
 * זה המקום היחיד שמגדיר איזה סרטון מתנגן שם. להחלפה כשיגיע הסרטון החדש משנים רק את WELCOME_VIDEO:
 *   { src: '<כתובת ה-mp4>', poster: '<כתובת התמונה>', width: 720, height: 1280 }
 * הדף מנגן רק קובץ סרטון שמוגש מהאתר שלנו.
 * width ו-height הם המידות של הסרטון עצמו: מהן הדף יודע אם הוא לאורך (9:16) או לרוחב (16:9), ולא חותך אותו.
 */
export type WelcomeVideo = { src: string; poster: string; width: number; height: number }

export const WELCOME_VIDEO: WelcomeVideo = { src: INVITE_VIDEO.src, poster: INVITE_VIDEO.poster, width: INVITE_VIDEO.width, height: INVITE_VIDEO.height }

export const WELCOME_PATH = '/kehila/welcome'
