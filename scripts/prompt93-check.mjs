// פרומפט 93: סרטון ההזמנה של "מתווכים לעסקאות" בדף הבית של הקהילה ובחלון שקופץ לאורח בפיד.
// מה נבדק כאן:
//  files   הקבצים ב-public/video (פעם אחת, בגודל הנכון), השרת המקומי מחזיר 200/206 לסרטון, ואין _headers או CSP שחוסם.
//  home    /kehila: מסגרת 9:16, שכבת תמונה שנטענה, preload="none" ואפס הורדה של הסרטון בטעינה, 0:44 ב-dir="ltr" בלי NaN,
//          "הצטרפו בחינם" שומר ?utm_source=test, יום ולילה, 390 ו-1440, בלי גלילה אופקית.
//  play    לחיצה על Play קוראת ל-play() בתוך הלחיצה עצמה, playsInline, הפקדים (השהיה, השתקה, פס התקדמות, מקלדת, מסך מלא),
//          מסך הסיום עם "הצטרפו בחינם" ו"צפו שוב", ורק סרטון אחד מתנגן בכל רגע. מדווח אם הדפדפן פענח H.264.
//  popup   האורח בפיד: אין חלון בשנייה הראשונה, נפתח נקי ב-390 וב-1440, נועל ומשחרר גלילה, מסתיר את "הזמנת קולגה",
//          X / Escape / רקע / "אחר כך" עוצרים מיד ניגון וסאונד, ואחרי סגירה השעון לא מחזיר אותו.
//  member  מתווך מחובר לא רואה את החלון של האורח.
//  error   סרטון שלא נטען: התמונה, ההודעה ו"הצטרפו בחינם", בלי קופסה שחורה ובלי שגיאה לא מטופלת.
//  sw      public/sw.js לא נוגע בבקשות /video/ ולא בבקשות Range.
//  teaser  עמוד הטיזר / לא השתנה: בלי סרטון, והקבצים שלו לא נגעו בהם.
//  shots   צילומים: טלפון 390 ומחשב 1440, יום ולילה.
// שום בקשה לא יוצאת לשרת החי. הרצה: node --no-warnings scripts/prompt93-check.mjs [תיקייה]   PART=files,home,play,popup,member,error,sw,teaser,shots
import puppeteer from 'puppeteer-core'
import vm from 'node:vm'
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-93'
mkdirSync(out, { recursive: true })
const want = (process.env.PART ?? 'files,home,play,popup,member,error,sw,teaser,shots').split(',')
let browser
guard(() => browser)
const wait = (ms) => settle(() => browser, ms)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 900) + ']'}`)
}
const note = (s) => console.log(`NOTE  ${s}`)
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }
const VIEWS = [
  ['phone', PHONE],
  ['desk', DESK],
]
const MP4 = '/video/nadlanup-invite.mp4'
const ME = { id: '93a0000000000009', name: 'חשבון בדיקה', phone: '050-555-0193', email: 'check93@example.com', license: '1234567', work: 'solo', office_name: '', cities: ['חיפה'], areas: '', status: 'approved', license_status: '', registry_name: '' }
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' }

/** A page of its own: who is looking (a visitor, or a signed-in broker), day or night, and what happens to the film. */
async function open(view, { mode = 'day', who = 'visitor', film = 'ok' } = {}) {
  // a clean browser of its own for every page: no session, no kept film and no "אחר כך" left over from the page before
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  const shut = page.close.bind(page)
  page.close = async () => {
    await shut().catch(() => {})
    await ctx.close().catch(() => {})
  }
  await page.setViewport(view)
  page.errors = []
  page.film = []
  page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
  page.on('console', (m) => {
    if (m.type() === 'error' && /Unhandled|Uncaught/i.test(m.text())) page.errors.push(m.text().slice(0, 250))
  })
  page.on('response', (res) => {
    if (res.url().includes(MP4)) page.film.push({ status: res.status(), range: res.request().headers().range ?? '' })
  })
  await page.setRequestInterception(true)
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (film === 'broken' && url.pathname.endsWith(MP4)) return req.respond({ status: 404, contentType: 'text/plain', body: 'gone' }).catch(() => {})
    if (url.host !== 'localhost:8787') return req.continue().catch(() => {})
    if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: CORS }).catch(() => {})
    const data = url.pathname === '/api/me' ? { member: ME, staff: null } : { ok: true, properties: [], clients: [], posts: [], items: [], chats: [], members: [], unread: 0, profile: null, enabled: false }
    return req.respond({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(data) }).catch(() => {})
  })
  await page.evaluateOnNewDocument(
    (o) => {
      if (o.who === 'member') localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: 'local-only', member: o.me, staff: null }))
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
      // every play(): was it called from inside the click itself (window.event is the click only while its listeners run)
      window.__plays = []
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        window.__plays.push({ inEvent: window.event?.type ?? '', active: navigator.userActivation?.isActive ?? null })
        return play.apply(this, arguments)
      }
      window.addEventListener('unhandledrejection', (e) => (window.__rejected = [...(window.__rejected ?? []), String(e.reason)]))
    },
    { who, mode, me: ME },
  )
  page.go = async (path, ms = 1200) => {
    await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 }).catch(async (e) => {
      // a page that never drew: say what it shows and what it complained about, then fail as before
      console.log('NOTE  nothing drew at', path, JSON.stringify([page.errors, await page.evaluate(() => [location.href, document.body.innerText.slice(0, 200)]).catch(() => 'no page')]))
      throw e
    })
    await wait(ms)
  }
  page.sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  page.pops = () => page.$$eval('[data-guest-join]', (a) => a.length)
  return page
}

/** what the frame looks like right now, measured in the page; `root` is the place the player stands in */
const look = (page, root = '') =>
  page.evaluate((root) => {
    const civ = document.querySelector(`${root} [data-invite-video]`.trim())
    if (!civ) return null
    const box = (el) => {
      const r = el?.getBoundingClientRect()
      return r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null
    }
    const screen = civ.querySelector('[data-screen]')
    const v = civ.querySelector('video')
    const img = civ.querySelector('[data-poster]')
    const cs = img ? getComputedStyle(img) : null
    return {
      phase: civ.dataset.phase,
      screen: box(screen),
      video: box(v),
      fit: getComputedStyle(v).objectFit,
      at: getComputedStyle(v).objectPosition,
      preload: v.getAttribute('preload'),
      inline: v.playsInline,
      src: v.getAttribute('src'),
      controls: v.controls,
      paused: v.paused,
      muted: v.muted,
      time: v.currentTime,
      duration: v.duration,
      vw: v.videoWidth,
      ready: v.readyState,
      poster: img ? { w: img.naturalWidth, h: img.naturalHeight, done: img.complete, seen: cs.visibility !== 'hidden' && Number(cs.opacity) > 0.9, box: box(img) } : null,
      length: civ.querySelector('[data-length]') ? { text: civ.querySelector('[data-length]').textContent.trim(), dir: civ.querySelector('[data-length]').getAttribute('dir') } : null,
      timer: civ.querySelector('[data-time]') ? { text: civ.querySelector('[data-time]').textContent.trim(), dir: civ.querySelector('[data-time]').getAttribute('dir') } : null,
      start: civ.querySelector('[data-act="video-play"]')?.getAttribute('aria-label') ?? null,
      text: civ.innerText,
      vp: { w: innerWidth, h: innerHeight },
    }
  }, root)
const ratioOk = (b) => !!b && Math.abs(b.w / b.h - 9 / 16) < 0.004
const same = (a, b) => !!a && !!b && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.w - b.w) < 1 && Math.abs(a.h - b.h) < 1
const press = async (page, sel) => {
  await page.waitForSelector(sel, { visible: true, timeout: 10000 })
  await page.$eval(sel, (e) => e.scrollIntoView({ block: 'center' }))
  await sleep(250)
  await page.click(sel)
}
/** waits until the film really moves; says whether it did */
const moving = (page, root = '', ms = 20000) =>
  page
    .waitForFunction((root) => {
      const v = document.querySelector(`${root} [data-invite-video] video`.trim())
      return !!v && !v.paused && v.currentTime > 0.4 && v.videoWidth > 0
    }, { timeout: ms }, root)
    .then(() => true, () => false)

browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars', '--mute-audio'] })

// ---------------------------------------------------------------- files
if (want.includes('files')) {
  console.log('--- files')
  const dir = 'public/video'
  const names = existsSync(dir) ? readdirSync(dir).sort() : []
  check('public/video holds the film and its picture, and nothing else', JSON.stringify(names) === JSON.stringify(['nadlanup-invite-poster.jpg', 'nadlanup-invite.mp4']), names)
  const mp4 = existsSync(`${dir}/nadlanup-invite.mp4`) ? statSync(`${dir}/nadlanup-invite.mp4`).size : 0
  const jpg = existsSync(`${dir}/nadlanup-invite-poster.jpg`) ? statSync(`${dir}/nadlanup-invite-poster.jpg`).size : 0
  check('the film is the 9.8 MB one (not the 191 MB source), the picture is 57 KB', mp4 > 9.5e6 && mp4 < 10.6e6 && jpg > 50e3 && jpg < 64e3, [mp4, jpg])
  const all = execSync('git ls-files --others --cached --exclude-standard', { encoding: 'utf8' }).split('\n').filter((f) => /nadlanup-invite|\.mov$/i.test(f))
  check('the film and its picture are in the project once each, and the big source file is not in it', JSON.stringify(all.sort()) === JSON.stringify(['public/video/nadlanup-invite-poster.jpg', 'public/video/nadlanup-invite.mp4']), all)
  const whole = await fetch(`${green}${MP4}`, { method: 'HEAD' })
  const part = await fetch(`${green}${MP4}`, { headers: { range: 'bytes=0-1023' } })
  const bytes = (await part.arrayBuffer()).byteLength
  check('the local server answers 200 for the film, as a video', whole.status === 200 && /video\/mp4/.test(whole.headers.get('content-type') ?? ''), [whole.status, whole.headers.get('content-type')])
  check('... and 206 with just the asked part for a Range request', part.status === 206 && bytes === 1024 && /bytes 0-1023\//.test(part.headers.get('content-range') ?? ''), [part.status, bytes, part.headers.get('content-range')])
  const head = readFileSync('public/video/nadlanup-invite.mp4').subarray(0, 4096).toString('latin1')
  check('the film is "faststart": its index comes before its pictures', head.indexOf('moov') > 0 && (head.indexOf('mdat') < 0 || head.indexOf('moov') < head.indexOf('mdat')))
  const csp = ['index.html', 'green.html', 'public/404.html'].filter((f) => existsSync(f) && /Content-Security-Policy/i.test(readFileSync(f, 'utf8')))
  check('no _headers file and no Content-Security-Policy that could block the film', !existsSync('public/_headers') && csp.length === 0, csp)
  const cfg = readFileSync('src/config/communityVideo.ts', 'utf8')
  check('the addresses are in one settings file, built on BASE_URL', /import\.meta\.env\.BASE_URL/.test(cfg) && /nadlanup-invite\.mp4/.test(cfg) && /seconds: 44/.test(cfg))
  const uses = execSync('git grep --untracked -l -I "nadlanup-invite" -- src', { encoding: 'utf8' }).trim().split('\n')
  check('... and nowhere else in the code', JSON.stringify(uses) === JSON.stringify(['src/config/communityVideo.ts']), uses)
  const third = execSync('git grep --untracked -l -I -i -E "youtube|youtu\\.be|vimeo" -- src index.html green.html || true', { encoding: 'utf8' }).trim()
  check('no YouTube and no Vimeo anywhere in the site', third === '', third)
}

// ---------------------------------------------------------------- home
if (want.includes('home')) {
  console.log('--- home')
  for (const [dev, view] of VIEWS) {
    for (const mode of ['day', 'night']) {
      const t = `${dev}, ${mode}`
      const page = await open(view, { mode })
      await page.go('/kehila?utm_source=test')
      const f = await look(page)
      check(`${t}: the film's frame is on the community's home page`, !!f && f.phase === 'idle', f?.phase)
      if (!f) continue
      check(`${t}: the frame is 9:16 exactly`, ratioOk(f.screen), f.screen)
      check(`${t}: the film fills it edge to edge (cover, centre): no black bars`, same(f.screen, f.video) && f.fit === 'cover' && /50% 50%|center/.test(f.at), [f.video, f.fit, f.at])
      check(`${t}: the picture over it has loaded and covers it`, f.poster?.done && f.poster.w === 720 && f.poster.h === 1280 && f.poster.seen && same(f.screen, f.poster.box), f.poster)
      check(`${t}: preload="none", and not one byte of the film came down with the page`, f.preload === 'none' && page.film.length === 0 && f.ready === 0, [f.preload, page.film, f.ready])
      check(`${t}: playsInline, its own controls (not the browser's), the film's address from the settings`, f.inline && !f.controls && f.src.endsWith(MP4), [f.inline, f.controls, f.src])
      check(`${t}: the play button says "הפעלת הסרטון", and the length is 0:44 in dir="ltr"`, f.start === 'הפעלת הסרטון' && f.length?.text === '0:44' && f.length.dir === 'ltr', [f.start, f.length])
      check(`${t}: no NaN anywhere in the frame`, !/NaN/.test(f.text), f.text)
      const join = await page.$eval('[data-act="join-free"]', (a) => ({ text: a.textContent.trim(), href: a.getAttribute('href'), box: a.getBoundingClientRect().toJSON(), vh: innerHeight }))
      check(`${t}: "הצטרפו בחינם" leads to /kehila/early and keeps ?utm_source=test`, join.text === 'הצטרפו בחינם' && join.href.endsWith('/kehila/early?utm_source=test'), join)
      check(`${t}: nothing scrolls sideways`, (await page.sideways()) <= 1, await page.sideways())
      const tags = await page.$$eval('.khv-film-tags li', (a) => a.map((li) => ({ text: li.innerText.replace(/\s+/g, ' ').trim(), box: li.getBoundingClientRect().toJSON() })))
      const sc = f.screen
      const over = tags.filter((g) => g.box.left < sc.x + sc.w - 1 && g.box.right > sc.x + 1 && g.box.top < sc.y + sc.h - 1 && g.box.bottom > sc.y + 1)
      check(`${t}: three small tags beside the film, none of them over it`, tags.length === 3 && tags[0].text === 'רישיון תיווך בתוקף' && tags[1].text === 'חינם למתווכים' && /שיתוף נכסים וקונים/.test(tags[2].text) && over.length === 0, [tags.map((g) => g.text), over])
      if (dev === 'phone') {
        check(`${t}: on a phone the frame is 280 to 300 wide and in the middle`, sc.w >= 280 && sc.w <= 300 && Math.abs(sc.x + sc.w / 2 - 195) < 2, sc)
        check(`${t}: "הצטרפו בחינם" is on the first screen, a full-width button`, join.box.bottom < join.vh && join.box.width > 300 && join.box.height >= 48, join.box)
      } else {
        const copy = await page.$eval('.khv-copy', (e) => e.getBoundingClientRect().toJSON())
        check(`${t}: two columns: the words on the right, the film on the left, both on the first screen`, copy.left > sc.x + sc.w && sc.y > 0 && sc.y + sc.h < 900 && join.box.bottom < 900, [copy.left, sc])
      }
      const old = await page.evaluate(() => ({ collage: !!document.querySelector('.khv-collage'), hub: document.querySelectorAll('.kh-pillar').length, list: document.querySelectorAll('.kh-list li').length, peek: !!document.querySelector('.khv-peek') }))
      check(`${t}: what the page had is still there (the floating cards, the three pillars, the list, the peek into the feed)`, old.collage && old.hub === 3 && old.list === 6 && old.peek, old)
      check(`${t}: no errors`, page.errors.length === 0, page.errors)
      await page.close()
    }
  }
  // the other two addresses the request named: what they really are
  const page = await open(DESK)
  for (const path of ['/kehila/join', '/join/community']) {
    await page.go(path)
    const is = await page.evaluate(() => ({ form: !!document.querySelector('form'), film: !!document.querySelector('[data-invite-video]') }))
    note(`${path} is the sign-up form itself (form: ${is.form}), not a home page; the film is ${is.film ? 'on it' : 'not on it'}`)
  }
  await page.go('/kehila/early?utm_source=test')
  check('/kehila/early opens (the early sign-up form), with no film on it', await page.evaluate(() => !!document.querySelector('form') && !document.querySelector('[data-invite-video]')))
  await page.close()
}

// ---------------------------------------------------------------- play
if (want.includes('play')) {
  console.log('--- play')
  for (const [dev, view] of VIEWS) {
    const t = dev
    const page = await open(view)
    await page.go('/kehila?utm_source=test')
    await press(page, '[data-act="video-play"]')
    const calls = await page.evaluate(() => window.__plays)
    check(`${t}: the press calls play() once, from inside the click itself (no waiting before it)`, calls.length === 1 && calls[0].inEvent === 'click' && calls[0].active !== false, calls)
    const went = await moving(page)
    if (dev === 'phone') note(`the browser of this check ${went ? 'DID decode H.264: the film really played' : 'did NOT decode H.264: the film did not play here'}`)
    check(`${t}: the film plays (H.264 decoded by this browser)`, went)
    if (!went) {
      await page.close()
      continue
    }
    await sleep(700)
    let f = await look(page)
    check(`${t}: the film came from the local server as 200 or 206 `, page.film.length > 0 && page.film.every((r) => r.status === 200 || r.status === 206), page.film)
    check(`${t}: once it moves the still picture is gone, and the sound is on`, f.phase === 'playing' && f.poster && !f.poster.seen && !f.muted && f.vw === 720, [f.phase, f.poster?.seen, f.muted, f.vw])
    check(`${t}: the timer is "0:0x / 0:44" in dir="ltr", never NaN`, /^0:0\d \/ 0:44$/.test(f.timer?.text ?? '') && f.timer.dir === 'ltr' && !/NaN/.test(f.text), f.timer)
    check(`${t}: the frame is still 9:16 and the film still fills it`, ratioOk(f.screen) && same(f.screen, f.video), [f.screen, f.video])
    const ctl = await page.evaluate(() => {
      const c = document.querySelector('[data-controls]')
      const s = document.querySelector('[data-screen]').getBoundingClientRect()
      const r = c.getBoundingClientRect()
      return { inside: r.left >= s.left - 1 && r.right <= s.right + 1 && r.bottom <= s.bottom + 1, labels: [...c.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')), slider: c.querySelector('[role="slider"]').getAttribute('aria-valuetext'), sizes: [...c.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().width)) }
    })
    check(`${t}: its own strip of controls at the bottom of the frame: pause, mute, progress, full screen`, ctl.inside && JSON.stringify(ctl.labels) === JSON.stringify(['השהיה', 'השתקה', 'מסך מלא']) && / מתוך 0:44$/.test(ctl.slider) && ctl.sizes.every((n) => n >= 40), ctl)

    await press(page, '[data-act="video-toggle"]')
    await sleep(300)
    f = await look(page)
    check(`${t}: the pause button pauses`, f.paused && f.phase === 'paused', [f.paused, f.phase])
    await press(page, '[data-act="video-surface"]')
    await sleep(500)
    f = await look(page)
    check(`${t}: a press on the film itself plays it again`, !f.paused && f.phase === 'playing', [f.paused, f.phase])
    await press(page, '[data-act="video-surface"]')
    await sleep(300)
    check(`${t}: ... and another press pauses it`, (await look(page)).paused)
    // the keyboard: the film's own button, Space and Enter
    await page.focus('[data-act="video-surface"]')
    await page.keyboard.press('Space')
    await sleep(500)
    const bySpace = !(await look(page)).paused
    await page.keyboard.press('Enter')
    await sleep(300)
    const byEnter = (await look(page)).paused
    check(`${t}: Space plays and Enter pauses, from the keyboard`, bySpace && byEnter, [bySpace, byEnter])
    await press(page, '[data-act="video-mute"]')
    await sleep(200)
    const m1 = await look(page)
    await press(page, '[data-act="video-mute"]')
    await sleep(200)
    const m2 = await look(page)
    check(`${t}: the mute button silences the film and brings the sound back`, m1.muted && !m2.muted, [m1.muted, m2.muted])
    // the progress line: a press in its middle
    const bar = await page.$eval('[data-act="video-seek"]', (e) => e.getBoundingClientRect().toJSON())
    await page.mouse.click(bar.left + bar.width / 2, bar.top + bar.height / 2)
    await sleep(600)
    f = await look(page)
    check(`${t}: a press in the middle of the progress line jumps to about 0:22`, Math.abs(f.time - f.duration / 2) < 3 && /^0:2\d \/ 0:44$/.test(f.timer.text), [f.time, f.timer])
    await page.focus('[data-act="video-seek"]')
    await page.keyboard.press('ArrowLeft')
    await sleep(400)
    const back = (await look(page)).time
    check(`${t}: the arrow keys move it by 5 seconds`, Math.abs(f.time - 5 - back) < 1.5, [f.time, back])
    // full screen: it either opens or does nothing, never an error
    await press(page, '[data-act="video-full"]')
    await sleep(700)
    const full = await page.evaluate(() => !!document.fullscreenElement?.matches('[data-screen]'))
    if (full) await page.evaluate(() => document.exitFullscreen())
    await sleep(400)
    check(`${t}: full screen ${full ? 'opens on the frame and closes' : 'is not there in this browser'}, with no error`, page.errors.length === 0, page.errors)

    // one at a time: another player takes the floor, through the same module the window's player uses
    await press(page, '[data-act="video-toggle"]')
    await sleep(600)
    const before = await look(page)
    await page.evaluate(async (url) => (await import(url)).takeTheFloor(() => {}), `${new URL(green).pathname}/src/config/communityVideo.ts`)
    await sleep(400)
    const after = await look(page)
    check(`${t}: when another player starts, this one stops at once`, !before.paused && after.paused && after.muted, [before.paused, after.paused, after.muted])

    // the end of the film
    await page.evaluate(() => {
      const v = document.querySelector('[data-invite-video] video')
      v.currentTime = v.duration - 1.2
    })
    await press(page, '[data-act="video-toggle"]')
    await page.waitForSelector('[data-end]', { timeout: 15000 }).catch(() => {})
    await sleep(500)
    const end = await page.evaluate(() => {
      const e = document.querySelector('[data-end]')
      if (!e) return null
      const s = document.querySelector('[data-screen]').getBoundingClientRect()
      const r = e.getBoundingClientRect()
      const a = e.querySelector('[data-act="video-join"]')
      const b = e.querySelector('[data-act="video-again"]')
      return { inside: Math.abs(r.width - s.width) < 1 && Math.abs(r.height - s.height) < 1, join: a?.textContent.trim(), href: a?.getAttribute('href'), again: b?.textContent.trim(), fits: a.getBoundingClientRect().right <= s.right && b.getBoundingClientRect().bottom <= s.bottom, phase: document.querySelector('[data-invite-video]').dataset.phase }
    })
    check(`${t}: at 0:44 the end sheet comes up inside the frame`, !!end && end.inside && end.phase === 'ended' && end.fits, end)
    check(`${t}: ... with "הצטרפו בחינם לקהילה" (to /kehila/early, ?utm_source=test kept) and "צפו שוב"`, end?.join === 'הצטרפו בחינם לקהילה' && end.href.endsWith('/kehila/early?utm_source=test') && end.again === 'צפו שוב', end)
    await page.$eval('[data-film]', (e) => window.scrollTo(0, Math.max(0, e.getBoundingClientRect().top + scrollY - 96)))
    await sleep(400)
    await page.screenshot({ path: `${out}/2-end-${dev === 'phone' ? 390 : 1440}-day.png` })
    await press(page, '[data-act="video-again"]')
    const again = await moving(page)
    f = await look(page)
    check(`${t}: "צפו שוב" plays it from the start`, again && f.time < 4 && f.phase === 'playing', [again, f.time, f.phase])
    // leaving the page: the film is quiet
    await page.evaluate(() => (window.__v = document.querySelector('[data-invite-video] video')))
    await page.$eval('.kh-foot a[href$="/kehila/login"]', (a) => a.click())
    await page.waitForFunction(() => !document.querySelector('[data-invite-video]'), { timeout: 10000 }).catch(() => {})
    const left = await page.evaluate(() => ({ paused: window.__v?.paused, muted: window.__v?.muted, path: location.pathname }))
    check(`${t}: moving to another page stops the film and its sound`, left.paused === true && left.muted === true && /\/kehila\/login$/.test(left.path), left)
    check(`${t}: no errors and no unhandled rejections on the way`, page.errors.length === 0 && !(await page.evaluate(() => window.__rejected)), [page.errors, await page.evaluate(() => window.__rejected)])
    await page.close()
  }
}

// ---------------------------------------------------------------- popup
const popLook = (page) =>
  page.evaluate(() => {
    const g = document.querySelector('[data-guest-join]')
    if (!g) return null
    const d = g.querySelector('[role="dialog"]')
    const inView = (el) => {
      const r = el?.getBoundingClientRect()
      return !!r && r.width > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5
    }
    const q = (s) => d.querySelector(s)
    const fab = [...document.querySelectorAll('.ifab')].some((f) => f.getClientRects().length && Number(getComputedStyle(f).opacity) > 0.05 && getComputedStyle(f).visibility !== 'hidden' && getComputedStyle(f).pointerEvents !== 'none')
    return {
      modal: d.getAttribute('aria-modal'),
      labelled: !!document.getElementById(d.getAttribute('aria-labelledby'))?.textContent.trim(),
      title: q('h2')?.textContent.trim(),
      film: !!q('[data-invite-video]'),
      screen: q('[data-screen]')?.getBoundingClientRect().toJSON(),
      card: d.getBoundingClientRect().toJSON(),
      scrolls: d.scrollHeight - d.clientHeight,
      fits: { card: inView(d), film: inView(q('[data-screen]')), title: inView(q('h2')), join: inView(q('[data-act="guest-join"]')), later: inView(q('[data-act="guest-later"]')), x: inView(q('[data-act="guest-close"]')) },
      join: { text: q('[data-act="guest-join"]')?.textContent.trim(), href: q('[data-act="guest-join"]')?.getAttribute('href') },
      later: q('[data-act="guest-later"]')?.textContent.trim(),
      x: q('[data-act="guest-close"]')?.getAttribute('aria-label'),
      value: q('[data-guest-value]')?.textContent.trim(),
      valueSeen: !!q('[data-guest-value]')?.getClientRects().length,
      lock: [document.documentElement.style.overflow, document.body.style.overflow],
      inert: document.getElementById('root').hasAttribute('inert'),
      focusIn: d.contains(document.activeElement),
      fab,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      agent: /סוכן/.test(d.innerText),
      dash: /[\u2013\u2014]/.test(d.innerText),
    }
  })
/** the film of the window, kept in hand so it can be asked about after the window is gone */
const keep = (page) => page.evaluate(() => (window.__v = document.querySelector('[data-guest-join] video')))
const kept = (page) => page.evaluate(() => ({ paused: window.__v.paused, muted: window.__v.muted, time: window.__v.currentTime, there: document.contains(window.__v) }))
const free = (page) => page.evaluate(() => ({ lock: [document.documentElement.style.overflow, document.body.style.overflow], inert: document.getElementById('root').hasAttribute('inert') }))
/** a real button of the feed, focused and pressed by the keyboard, so there is something to give the focus back to */
const tapFeed = (page) =>
  page.evaluate(() => {
    const b = [...document.querySelectorAll('#root main button, #root main a')].find((e) => e.getClientRects().length && e.getBoundingClientRect().top > 80 && e.getBoundingClientRect().top < innerHeight - 120)
    if (!b) return false
    b.setAttribute('data-p93-opener', '')
    b.focus()
    b.click()
    return true
  })

if (want.includes('popup')) {
  console.log('--- popup')
  for (const [dev, view] of VIEWS) {
    for (const mode of dev === 'phone' ? ['day', 'night'] : ['day']) {
      const t = `${dev}, ${mode}`
      const page = await open(view, { mode })
      await page.go('/app/community?utm_source=test', 1500)
      check(`${t}: a guest walks into the feed, and no window jumps up in the first seconds`, (await page.pops()) === 0 && (await page.evaluate(() => document.querySelectorAll('#root main button').length > 3)))
      check(`${t}: with no window, the page scrolls freely`, (await free(page)).lock.join() === ',' && !(await free(page)).inert, await free(page))
      const tapped = await tapFeed(page)
      await page.waitForSelector('[data-guest-join] [data-invite-video]', { timeout: 8000 }).catch(() => {})
      await wait(700)
      let g = await popLook(page)
      check(`${t}: a press on something in the feed brings the window, with the film in it`, tapped && !!g && g.film, g && [g.film, g.title])
      if (!g) {
        await page.close()
        continue
      }
      check(`${t}: role="dialog", aria-modal="true", and aria-labelledby points at its title`, g.modal === 'true' && g.labelled && !!g.title, [g.modal, g.labelled, g.title])
      check(`${t}: the page behind it is locked and out of the keyboard's way, the focus is inside`, g.lock.join() === 'hidden,hidden' && g.inert && g.focusIn, [g.lock, g.inert, g.focusIn])
      check(`${t}: the film, the title, "הצטרפו בחינם", "אחר כך" and the X are all on one screen, nothing cut`, Object.values(g.fits).every(Boolean) && g.scrolls <= 1 && g.sideways <= 1, [g.fits, g.scrolls, g.sideways])
      const limit = dev === 'phone' ? Math.min(0.56 * view.height, 440) : Math.min(0.66 * view.height, 500)
      check(`${t}: the film is 9:16 and no taller than its limit (${Math.round(limit)}px)`, ratioOk({ w: g.screen.width, h: g.screen.height }) && g.screen.height <= limit + 0.5, g.screen)
      check(`${t}: "הצטרפו בחינם" leads to /kehila/early with ?utm_source=test, and there is "אחר כך" and a "סגירה" X`, g.join.text === 'הצטרפו בחינם' && g.join.href.endsWith('/kehila/early?utm_source=test') && g.later === 'אחר כך' && g.x === 'סגירה', [g.join, g.later, g.x])
      check(`${t}: the words say "מתווך", never "סוכן", and have no long dash`, /מתווכים/.test(g.value) && /בחינם/.test(g.value) && /רישיון תיווך בתוקף/.test(g.value) && !g.agent && !g.dash, g.value)
      if (dev === 'phone') check(`${t}: the floating "הזמנת קולגה" is hidden while the window is open`, g.fab === false)
      else {
        const side = await page.$eval('[data-guest-join] .gj-side', (e) => e.getBoundingClientRect().toJSON())
        check(`${t}: on a computer: the film on one side, the words on the other`, side.left > g.screen.right || side.right < g.screen.left, [side.left, g.screen])
        check(`${t}: ... with the sentence about brokers shown`, g.valueSeen)
      }
      const f0 = await look(page, '[data-guest-join]')
      check(`${t}: its film waits too: preload="none", the picture over it, nothing downloaded`, f0.preload === 'none' && f0.poster?.seen && f0.poster.w === 720 && page.film.length === 0, [f0.preload, f0.poster, page.film])
      await page.screenshot({ path: `${out}/3-popup-${dev === 'phone' ? 390 : 1440}-${mode}.png` })

      // the film plays inside the window, and every way out silences it at once
      await press(page, '[data-guest-join] [data-act="video-play"]')
      const calls = await page.evaluate(() => window.__plays)
      const went = await moving(page, '[data-guest-join]')
      check(`${t}: the film plays inside the window, started from inside the click`, went && calls.at(-1)?.inEvent === 'click', [went, calls])
      await keep(page)
      await page.keyboard.press('Escape')
      const now = await kept(page)
      check(`${t}: Escape stops the film and its sound that very moment, back at 0:00`, now.paused && now.muted && now.time === 0, now)
      await page.waitForFunction(() => !document.querySelector('[data-guest-join]'), { timeout: 5000 }).catch(() => {})
      const fr = await free(page)
      check(`${t}: ... the window is gone and the page scrolls again`, (await page.pops()) === 0 && fr.lock.join() === ',' && !fr.inert, fr)
      check(`${t}: ... and the focus is back on the button that opened it`, await page.evaluate(() => document.activeElement?.hasAttribute('data-p93-opener')))

      // after "אחר כך" the guest is left to read: plain text does not bring it back, a button does
      await page.mouse.click(view.width / 2, 4)
      await page.evaluate(() => document.querySelector('#root main')?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
      await sleep(500)
      check(`${t}: after closing, a press on an empty place does not bring it back`, (await page.pops()) === 0)
      for (const [how, close] of [
        ['the X', () => page.click('[data-act="guest-close"]')],
        ['"אחר כך"', () => page.click('[data-act="guest-later"]')],
        ['a press on what is behind it', () => page.mouse.click(4, 4)],
      ]) {
        await tapFeed(page)
        await page.waitForSelector('[data-guest-join] [data-act="video-play"]', { visible: true, timeout: 8000 }).catch(() => {})
        await wait(500)
        const back = (await page.pops()) === 1
        await press(page, '[data-guest-join] [data-act="video-play"]')
        const playing = await moving(page, '[data-guest-join]')
        await keep(page)
        await close()
        const s = await kept(page)
        await page.waitForFunction(() => !document.querySelector('[data-guest-join]'), { timeout: 5000 }).catch(() => {})
        const f = await free(page)
        check(`${t}: a press on a button brings it back; ${how} closes it, silences the film and frees the page`, back && playing && s.paused && s.muted && s.time === 0 && (await page.pops()) === 0 && f.lock.join() === ',' && !f.inert, [back, playing, s, f])
      }
      // "הצטרפו בחינם": the film goes quiet and the early sign-up opens, free to scroll
      await tapFeed(page)
      await page.waitForSelector('[data-guest-join] [data-act="video-play"]', { visible: true, timeout: 8000 }).catch(() => {})
      await wait(400)
      await press(page, '[data-guest-join] [data-act="video-play"]')
      await moving(page, '[data-guest-join]')
      await page.evaluate(() => {
        window.__v = document.querySelector('[data-guest-join] video')
        // the state of the film at the moment the link is pressed, before the page leaves
        document.querySelector('[data-act="guest-join"]').addEventListener('click', () => setTimeout(() => sessionStorage.setItem('p93-left', JSON.stringify([window.__v.paused, window.__v.muted]))), { once: true })
      })
      await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {}), page.click('[data-act="guest-join"]')])
      await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 30000 }).catch(() => {})
      await wait(600)
      const there = await page.evaluate(() => ({ path: location.pathname, search: location.search, form: !!document.querySelector('form'), lock: [document.documentElement.style.overflow, document.body.style.overflow], pops: document.querySelectorAll('[data-guest-join]').length, left: sessionStorage.getItem('p93-left') }))
      check(`${t}: "הצטרפו בחינם" opens /kehila/early?utm_source=test, with the film silenced and the page free`, /\/kehila\/early$/.test(there.path) && there.search === '?utm_source=test' && there.form && there.lock.join() === ',' && there.pops === 0 && (there.left === null || there.left === '[true,true]'), there)

      if (dev === 'phone' && mode === 'day') {
        // closed once in this visit: the clock does not bring it up again, even after a reload
        await page.go('/app/community', 800)
        const at = Date.now()
        await sleep(11500)
        check(`${t}: a guest who closed it is not called again by the 10-second clock, also after a reload`, (await page.pops()) === 0, Date.now() - at)
      }
      check(`${t}: no errors on the way`, page.errors.length === 0, page.errors)
      await page.close()
    }
  }
  // a guest who never pressed anything: the window still comes by itself, but not at the first second
  const page = await open(PHONE)
  await page.go('/app/community', 600)
  const at = Date.now()
  await sleep(3000)
  const early = await page.pops()
  await page.waitForSelector('[data-guest-join]', { timeout: 12000 }).catch(() => {})
  const came = Date.now() - at
  check('with no press at all: nothing in the first seconds, and the window comes by itself at about 10 seconds', early === 0 && (await page.pops()) === 1 && came > 7500 && came < 12000, [early, came])
  await page.close()
}

// ---------------------------------------------------------------- member
if (want.includes('member')) {
  console.log('--- member')
  for (const [dev, view] of VIEWS) {
    const page = await open(view, { who: 'member' })
    await page.go('/app/community', 1500)
    const seen = []
    for (let i = 0; i < 12; i++) {
      seen.push(await page.evaluate(() => document.querySelectorAll('[data-guest-join], [data-invite-video]').length))
      if (i === 2) await page.evaluate(() => document.querySelector('#root main').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
      await sleep(1000)
    }
    const s = await page.evaluate(() => ({ feed: document.querySelector('#root').innerText.length > 200, lock: document.body.style.overflow, path: location.pathname }))
    check(`${dev}: a signed-in broker is in the feed and never sees the guest's window: not at once, not after a press, not after 12 seconds`, s.feed && seen.every((n) => n === 0) && /\/app\/community$/.test(s.path), [seen, s])
    check(`${dev}: ... and not one byte of the film is asked for`, page.film.length === 0, page.film)
    await page.close()
  }
}

// ---------------------------------------------------------------- error
if (want.includes('error')) {
  console.log('--- error')
  for (const [dev, view] of VIEWS) {
    const page = await open(view, { film: 'broken' })
    await page.go('/kehila?utm_source=test')
    await press(page, '[data-act="video-play"]')
    await page.waitForSelector('[data-error]', { timeout: 15000 }).catch(() => {})
    await sleep(500)
    const e = await page.evaluate(() => {
      const el = document.querySelector('[data-error]')
      if (!el) return null
      const a = el.querySelector('[data-act="video-join"]')
      const s = document.querySelector('[data-screen]').getBoundingClientRect()
      return { text: el.querySelector('p')?.textContent.trim(), role: el.getAttribute('role'), join: a?.textContent.trim(), href: a?.getAttribute('href'), inside: a.getBoundingClientRect().bottom <= s.bottom && a.getBoundingClientRect().left >= s.left, play: !!document.querySelector('[data-act="video-play"]'), controls: !!document.querySelector('[data-controls]') }
    })
    const f = await look(page)
    check(`${dev}: a film that does not load says "לא הצלחנו לטעון את הסרטון כרגע"`, e?.text === 'לא הצלחנו לטעון את הסרטון כרגע' && e.role === 'alert', e)
    check(`${dev}: ... over the still picture, not a black box, in the same 9:16 frame`, f.phase === 'error' && f.poster?.seen && f.poster.w === 720 && ratioOk(f.screen) && !e?.play && !e?.controls, [f.phase, f.poster, f.screen])
    check(`${dev}: ... with "הצטרפו בחינם לקהילה" (to /kehila/early, ?utm_source=test kept)`, e?.join === 'הצטרפו בחינם לקהילה' && e.href.endsWith('/kehila/early?utm_source=test') && e.inside, e)
    check(`${dev}: ... and no error or unhandled rejection in the page`, page.errors.length === 0 && !(await page.evaluate(() => window.__rejected)), [page.errors, await page.evaluate(() => window.__rejected)])
    await page.screenshot({ path: `${out}/x-error-${dev === 'phone' ? 390 : 1440}.png` })
    await page.close()
  }
}

// ---------------------------------------------------------------- sw
if (want.includes('sw')) {
  console.log('--- sw')
  const src = readFileSync('public/sw.js', 'utf8')
  const changed = execSync('git status --porcelain -- public/sw.js', { encoding: 'utf8' }).trim()
  check('public/sw.js was not touched', changed === '', changed)
  // the worker's own code, run here with a stand-in for the browser: which requests does it answer by itself
  const heard = {}
  const self = { location: new URL('https://nadlanup.co.il/sw.js'), addEventListener: (type, fn) => (heard[type] = fn), skipWaiting() {}, clients: { claim() {} }, registration: {} }
  const never = () => new Promise(() => {})
  vm.runInNewContext(src, { self, URL, caches: { open: never, match: never, keys: never }, fetch: never, Promise, console })
  const answers = (path, { range, mode = 'no-cors' } = {}) => {
    let took = false
    heard.fetch({ request: { method: 'GET', url: `https://nadlanup.co.il${path}`, mode, headers: new Map(range ? [['range', range]] : []) }, respondWith: () => (took = true), waitUntil() {} })
    return took
  }
  check('the worker does answer a built file under assets/ (so this check can tell)', answers('/assets/index-abc.js') === true)
  check('the worker leaves the film alone: a plain request for /video/', answers(MP4) === false)
  check('... a Range request for the film', answers(MP4, { range: 'bytes=0-' }) === false && answers(MP4, { range: 'bytes=4096-9999' }) === false)
  check('... and the still picture', answers('/video/nadlanup-invite-poster.jpg') === false)
  check('the worker\'s code has no word about video or Range at all', !/video|range/i.test(src))
}

// ---------------------------------------------------------------- teaser
if (want.includes('teaser')) {
  console.log('--- teaser')
  const touched = execSync('git status --porcelain', { encoding: 'utf8' }).split('\n').map((l) => l.slice(3).trim()).filter(Boolean)
  const teaserFiles = touched.filter((f) => /Teaser|teaser|launchMode|EarlySignup|early|server\/|migrations/.test(f))
  check('the teaser, the launch switch and the server were not touched (prompt 96 changed the early sign-up form on purpose)', teaserFiles.filter((f) => f !== 'src/community/EarlySignup.tsx').length === 0, teaserFiles)
  check('NADLANUP_TEASER_MODE is still on', /export const NADLANUP_TEASER_MODE = true/.test(readFileSync('src/config/launchMode.ts', 'utf8')))
  for (const [dev, view] of VIEWS) {
    const page = await open(view)
    await page.go('/')
    const s = await page.evaluate(() => ({ film: document.querySelectorAll('[data-invite-video], video').length, title: document.title, text: document.querySelector('#root').innerText.length }))
    check(`${dev}: / is still the teaser, with no film on it and nothing of the film asked for`, s.film === 0 && /בקרוב/.test(s.title) && s.text > 20 && page.film.length === 0 && (await page.sideways()) <= 1, s)
    check(`${dev}: ... and no errors`, page.errors.length === 0, page.errors)
    await page.close()
  }
  const page = await open(DESK)
  for (const path of ['/kehila', '/kehila/join', '/join/community', '/kehila/early']) {
    await page.go(path, 500)
    const p = await page.evaluate(() => ({ path: location.pathname, title: document.title }))
    check(`with the teaser on, ${path} is open (it does not fall back to /)`, p.path.endsWith(path) && !/בקרוב/.test(p.title), p)
  }
  await page.close()
}

// ---------------------------------------------------------------- shots
if (want.includes('shots')) {
  console.log('--- shots')
  for (const [dev, view] of VIEWS) {
    const w = dev === 'phone' ? 390 : 1440
    for (const mode of ['day', 'night']) {
      const page = await open(view, { mode })
      await page.go('/kehila', 2200)
      await page.screenshot({ path: `${out}/1-home-${w}-${mode}.png` })
      if (dev === 'phone') {
        await page.$eval('[data-film]', (e) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 96))
        await wait(900)
        await page.screenshot({ path: `${out}/1b-home-film-${w}-${mode}.png` })
      }
      if (mode === 'day') {
        await press(page, '[data-act="video-play"]')
        if (await moving(page)) {
          await page.evaluate(() => (document.querySelector('[data-invite-video] video').currentTime = 12))
          await sleep(1500)
          if (dev === 'phone') await page.$eval('[data-film]', (e) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 96))
          await sleep(300)
          await page.screenshot({ path: `${out}/2-playing-${w}-${mode}.png` })
        }
      }
      await page.close()
      if (dev === 'desk' && mode === 'night') {
        const p = await open(view, { mode })
        await p.go('/app/community', 1500)
        await tapFeed(p)
        await p.waitForSelector('[data-guest-join] [data-invite-video]', { timeout: 8000 }).catch(() => {})
        await wait(900)
        await p.screenshot({ path: `${out}/3-popup-${w}-${mode}.png` })
        await p.close()
      }
    }
  }
  check('the screenshots are in ' + out, readdirSync(out).length >= 8, readdirSync(out))
}

await closeSafely(browser)
console.log(`\n${failed ? failed + ' FAILED, ' + passed + ' passed' : 'ALL CHECKS PASSED (' + passed + ')'}`)
process.exit(failed ? 1 : 0)
