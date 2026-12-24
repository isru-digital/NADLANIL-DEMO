// פרומפט 94: שני תיקונים בראש דף הבית של "מתווכים לעסקאות" (/kehila).
// מה נבדק כאן, ביום ובלילה, בטלפון 390 ובמחשב 1440:
//  1. בכותרת העליונה (.kh-top) אין יותר תג "נתוני דמו", "כניסה" נשאר ועובד, אין רווח ריק ואין גלילה אופקית.
//     הקומפוננטה המשותפת DemoTag נשארת בקוד, ותגיות "דוגמה" על פריטים לדוגמה נשארות בעמוד.
//  2. בשורת "מבית" (.kh-from) יש המילה "מבית" והלוגו האמיתי של NadlanUP (1000 על 243, alt="NadlanUP"),
//     בלי המילה NadlanUP כטקסט לידו, הקובץ הבהיר ביום והכהה בלילה, בגובה עדין, על קו הבסיס ובלי חיתוך של החץ.
//  3. התמונה של הסרטון עדיין נטענת, ו"הצטרפו בחינם" מוביל ל-/kehila/early.
// שום בקשה לא יוצאת לשרת החי. הרצה: node --no-warnings scripts/prompt94-check.mjs [תיקיית צילומים]
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, guard } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-94'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 700) + ']'}`)
}
const VIEWS = [
  ['phone', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, [18, 22]],
  ['desk', { width: 1440, height: 900 }, [20, 24]],
]

// the shared tag is still in the code, for the other pages
const ui = readFileSync('src/components/ui.tsx', 'utf8')
check('the shared DemoTag is still in components/ui.tsx', /export function DemoTag\(/.test(ui))
check('the home page of the community no longer uses it', !/DemoTag/.test(readFileSync('src/community/CommunityHome.tsx', 'utf8')))

browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
for (const [dev, vp, [lo, hi]] of VIEWS)
  for (const mode of ['day', 'night']) {
    const t = `${dev} ${mode}`
    const ctx = await browser.createBrowserContext()
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
    await page.setViewport(vp)
    await page.evaluateOnNewDocument((m) => localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: m, until: Date.now() + 9e9 })), mode)
    await page.goto(green + '/kehila', { waitUntil: 'load', timeout: 90000 })
    await page.waitForSelector('.kh-from img', { timeout: 30000 })
    await page.waitForFunction(() => [...document.querySelectorAll('.kh-from img, [data-invite-video] [data-poster]')].every((i) => i.complete && i.naturalWidth), { timeout: 30000 }).catch(() => {})
    await sleep(1600) // the entrance of the hero
    const s = await page.evaluate(() => {
      const box = (e) => {
        const r = e.getBoundingClientRect()
        return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }
      }
      const top = document.querySelector('.kh-top')
      const end = top.querySelector('.jc-top-end')
      const login = end.querySelector('a')
      const from = document.querySelector('.kh-from')
      const img = from.querySelector('img')
      const word = from.querySelector('span:not(.logo)')
      const wrap = img.closest('.logo')
      const ws = getComputedStyle(wrap)
      const ib = box(img)
      // the foot of the Hebrew letters: a probe with no size, standing on the line of the word
      const probe = document.createElement('i')
      probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'
      word.appendChild(probe)
      const base = probe.getBoundingClientRect().bottom
      probe.remove()
      const poster = document.querySelector('[data-invite-video] [data-poster]')
      return {
        tag: !!top.querySelector('.demo-tag'),
        topText: top.textContent.replace(/\s+/g, ' ').trim(),
        endKids: [...end.children].map((c) => [c.tagName, c.textContent.trim(), Math.round(c.getBoundingClientRect().width)]),
        login: { text: login.textContent.trim(), href: login.getAttribute('href'), box: box(login), shown: !!login.getClientRects().length },
        brand: box(top.querySelector('.kh-brand')),
        topBox: box(top),
        pad: [parseFloat(getComputedStyle(top).paddingLeft), parseFloat(getComputedStyle(top).paddingRight)],
        padV: parseFloat(getComputedStyle(top).paddingTop) + parseFloat(getComputedStyle(top).paddingBottom),
        endShown: end.getClientRects().length,
        heroLogin: (() => { const a = [...document.querySelectorAll('.kh-hero a')].find((e) => e.textContent.trim() === 'כניסה לחברים'); return a ? { shown: !!a.getClientRects().length, href: a.getAttribute('href'), h: a.getBoundingClientRect().height } : {} })(),
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        mode: document.documentElement.dataset.mode ?? document.documentElement.className,
        fromText: from.textContent.replace(/\s+/g, ' ').trim(),
        imgs: from.querySelectorAll('img').length,
        img: { nw: img.naturalWidth, nh: img.naturalHeight, alt: img.alt, src: img.currentSrc, done: img.complete, drag: img.draggable, box: ib, ratio: ib.w / ib.h },
        word: box(word),
        base,
        from: box(from),
        clip: [getComputedStyle(from).overflow, ws.overflow],
        frame: [ws.borderTopWidth, ws.backgroundColor, ws.boxShadow],
        // the arrow is at the top right of the picture: what is really painted there
        arrowOnTop: document.elementFromPoint(ib.r - ib.w * 0.06, ib.t + ib.h * 0.12) === img,
        h1: box(document.querySelector('.kh-hero h1')),
        examples: [...document.querySelectorAll('body *')].filter((e) => !e.children.length && e.textContent.trim() === 'דוגמה').length,
        poster: poster ? [poster.naturalWidth, poster.naturalHeight, poster.complete] : null,
        join: document.querySelector('[data-act="join-free"]')?.getAttribute('href'),
        joinText: document.querySelector('[data-act="join-free"]')?.textContent.trim(),
      }
    })
    // ---- 1. the header
    check(`${t}: no "נתוני דמו" tag in the header`, !s.tag && !/נתוני דמו|דמו/.test(s.topText), s.topText)
    const gapL = s.login.box.l - s.topBox.l
    const gapR = s.topBox.r - s.brand.r
    if (dev === 'phone') {
      // on a phone "כניסה" was never in the header (the big "כניסה לחברים" button is in the hero): the logo is alone
      check(`${t}: the header holds the community's logo alone, in the middle, with no empty side`, !s.login.shown && s.endShown === 0 && Math.abs((s.brand.l + s.brand.r) / 2 - vp.width / 2) <= 1, [s.brand, s.endShown])
      check(`${t}: the sign-in is one press away: "כניסה לחברים" in the hero`, s.heroLogin.shown && /\/kehila\/login$/.test(s.heroLogin.href) && s.heroLogin.h >= 44, s.heroLogin)
    } else {
      check(`${t}: what is left at its end is "כניסה" alone, with no empty box beside it`, s.endKids.length === 1 && s.endKids[0][1] === 'כניסה' && s.endKids[0][2] > 20, s.endKids)
      check(`${t}: "כניסה" is seen, inside the screen, and leads to the sign-in`, s.login.shown && /\/kehila\/login$/.test(s.login.href) && s.login.box.h >= 20 && s.login.box.l >= 0 && s.login.box.r <= vp.width, s.login)
      check(`${t}: the header is balanced: the logo at one edge, "כניסה" at the other, the same distance from each`, Math.abs(gapL - s.pad[0]) <= 1 && Math.abs(gapR - s.pad[1]) <= 1 && Math.abs(s.pad[0] - s.pad[1]) <= 1 && s.brand.l > s.login.box.r, [gapL, gapR, s.pad])
    }
    check(`${t}: the header kept its height: nothing jumped`, Math.abs(s.topBox.h - s.brand.h - s.padV) <= 1 && s.brand.h >= 44, [s.topBox.h, s.brand.h, s.padV])
    check(`${t}: nothing scrolls sideways`, s.sideways <= 0, s.sideways)
    // ---- 2. "מבית" + the logo
    check(`${t}: the line says "מבית", with no typed NadlanUP beside the picture`, s.fromText === 'מבית', s.fromText)
    check(`${t}: one real logo picture, loaded: 1000 x 243, alt="NadlanUP", not draggable`, s.imgs === 1 && s.img.done && s.img.nw === 1000 && s.img.nh === 243 && s.img.alt === 'NadlanUP' && s.img.drag === false, s.img)
    const file = mode === 'night' ? 'brand/nadlanup-dark.png' : 'brand/nadlanup-light.png'
    check(`${t}: it is ${file}`, s.img.src.endsWith('/NADLANIL-DEMO/green/' + file), s.img.src)
    check(`${t}: its height is gentle (${lo}-${hi}px) and its shape is the file's own`, s.img.box.h >= lo && s.img.box.h <= hi && Math.abs(s.img.ratio - 1000 / 243) < 0.06, [s.img.box.h, s.img.ratio])
    check(`${t}: RTL: "מבית" on the right, the logo to its left, a small space between`, s.word.l >= s.img.box.r + 3 && s.word.l - s.img.box.r <= 14, [s.img.box.r, s.word.l])
    check(`${t}: the letters of the logo stand on the line of "מבית"`, Math.abs(s.img.box.b - s.base) <= 1, [s.img.box.b, s.base])
    check(`${t}: the arrow is not cut: nothing clips the picture and nothing lies over it`, s.clip.every((c) => c === 'visible') && s.arrowOnTop && s.img.box.t >= s.h1.b - 12, { clip: s.clip, top: s.img.box.t, h1: s.h1.b })
    check(`${t}: no box or frame around it`, s.frame[0] === '0px' && /rgba\(0, 0, 0, 0\)|transparent/.test(s.frame[1]) && s.frame[2] === 'none', s.frame)
    check(`${t}: the line is centred under the name, inside the screen`, s.from.l >= 0 && s.from.r <= vp.width && Math.abs((s.from.l + s.from.r) / 2 - (s.h1.l + s.h1.r) / 2) <= 2, [s.from, s.h1])
    check(`${t}: the "דוגמה" tags on the example items are still there`, s.examples > 0, s.examples)
    // ---- 3. the film and the way in
    check(`${t}: the film's still picture is loaded`, !!s.poster && s.poster[0] === 720 && s.poster[1] === 1280 && s.poster[2], s.poster)
    check(`${t}: "הצטרפו בחינם" leads to /kehila/early`, s.joinText === 'הצטרפו בחינם' && /\/kehila\/early$/.test(s.join), [s.joinText, s.join])
    check(`${t}: no errors on the page`, errors.length === 0, errors.slice(0, 2))
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: `${out}/${dev}-${mode}.png` })
    const fb = s.from
    await page.screenshot({ path: `${out}/${dev}-${mode}-from.png`, clip: { x: Math.max(0, fb.l - 40), y: Math.max(0, fb.t - 30), width: Math.min(vp.width, fb.w + 80), height: fb.h + 60 } })
    await ctx.close()
  }
await browser.close()
console.log(`\n${passed} passed, ${failed} failed\n${failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED'}`)
process.exit(failed ? 1 : 0)
