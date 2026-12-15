// עזר משותף לבדיקות האוטומטיות (פרומפט 53). אין כאן שום בדיקה, רק מה שכל הבדיקות צריכות מהדפדפן:
//  1. CHROME_PATH - איפה Chrome נמצא. קודם משתנה הסביבה CHROME_PATH, ואם אין, הנתיב הרגיל ב-Windows.
//  2. guard - אם בדיקה קורסת באמצע, הדפדפן נסגר והבדיקה יוצאת עם קוד 2, במקום להשאיר Chrome פתוח ברקע.
//  3. closeSafely - סגירה של הדפדפן שלא מפילה בדיקה שעברה (למשל כש-Windows עוד מחזיק קובץ זמני של Chrome).
//  4. settle - המתנה למצב ולא רק לזמן: אחרי ההשהיה הקצרה שהבדיקה ביקשה, מחכים עוד קצת עד שהעמוד נרגע
//     (נטען, בלי שינויים ב-DOM ובלי אנימציה שרצה). ככה בדיקה לא קוראת את המסך באמצע תנועה כשהמחשב עמוס.
export const CHROME_PATH = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Closes the browser without ever throwing, and without hanging for more than 15 seconds. */
export async function closeSafely(browser) {
  if (!browser) return
  await Promise.race([Promise.resolve().then(() => browser.close()).catch(() => {}), sleep(15000)])
}

/** A crash in the middle of a check: say so, close the browser, leave with code 2. `get` returns the browser (or nothing yet). */
export function guard(get) {
  let closing = false
  const stop = async (e) => {
    if (closing) return
    closing = true
    console.error('CRASH', e)
    await closeSafely(get())
    process.exit(2)
  }
  process.on('unhandledRejection', stop)
  process.on('uncaughtException', stop)
}

/** Runs in the page: resolves once the page has loaded and nothing moved in it for a short while. */
const QUIET = () =>
  new Promise((done) => {
    let t
    const moving = () => document.getAnimations().some((a) => a.playState === 'running' && Number.isFinite(Number(a.effect?.getComputedTiming().endTime)))
    const look = () => {
      if (document.readyState !== 'complete' || moving()) return arm()
      seen.disconnect()
      done(true)
    }
    const arm = () => {
      clearTimeout(t)
      t = setTimeout(look, 120)
    }
    const seen = new MutationObserver(arm)
    seen.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
    arm()
  })

/**
 * The wait of a check. First the short time the check asked for, as before (some waits are for a timer of the site
 * itself, where there is nothing to look for). Then, in place of trusting that time alone, every open page is asked
 * whether it has settled, for at most as long again (and never more than 1.5 seconds), so a slow moment of the
 * computer does not make a check read a screen that is still moving. It never throws and it checks nothing itself.
 */
export async function settle(get, ms) {
  await sleep(ms)
  let browser
  try {
    browser = typeof get === 'function' ? get() : get
  } catch {
    return // the browser is not open yet
  }
  if (!browser || !browser.connected) return
  const cap = Math.min(1500, Math.max(250, ms))
  try {
    const pages = (await browser.pages()).filter((p) => !p.isClosed() && /^https?:/.test(p.url()))
    await Promise.race([Promise.all(pages.map((p) => p.evaluate(QUIET).catch(() => {}))), sleep(cap)])
  } catch {
    /* a page that closed or moved on in the meantime: nothing to wait for */
  }
}
