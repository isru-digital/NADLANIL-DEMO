// פרומפט 75: שליחת נכס מה-CRM לוואטסאפ. חלון אחד עם "ללקוח" ו"לקבוצת וואטסאפ", הודעה מסודרת עם כל מה שהוזן לנכס
// (בלי שורות ריקות, בלי שם וטלפון של בעל הנכס, בלי מספר בניין ובלי מספר דירה), תצוגה מקדימה כמו בוואטסאפ,
// "עריכת טקסט" עם "איפוס", "פתיחה בוואטסאפ" ו"העתקת הודעה". טלפון (390) ומחשב (1440), ביום ובלילה, בלי גלילה הצידה.
// הרצה: node scripts/prompt75-check.mjs [תיקיית צילומים]     (BASE_GREEN מחליף את הכתובת)
import puppeteer from 'puppeteer-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-75'
mkdirSync(out, { recursive: true })
let browser
guard(() => browser)
browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
const wait = (ms) => settle(() => browser, ms)
let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail).slice(0, 900) + ']'}`)
}
const STATE = 'brokers-demo-state-v5'

// the code: one button on a card, and a place for the short link of the MVP
const code = readFileSync('src/crm/sendProperty.ts', 'utf8')
const win = readFileSync('src/crm/SendToBuyer.tsx', 'utf8')
check('הקוד: יש מקום אחד לקישור הקצר nadlanup.co.il/p/ שהשרת ימלא', code.includes("SHORT_LINK_BASE = 'https://nadlanup.co.il/p/'") && /export function shortLink\(/.test(code) && code.includes("shortLink(p) ?? ''") && !/linkFor[^\n]*buyerLink/.test(code))
check('הקוד: האימוג\'ים שמורים תקין, בלי תו שבור', !code.includes('\uFFFD') && !win.includes('\uFFFD') && ['👋', '🏠', '📍', '📐', '🚗', '✨', '🏗️', '✅', '💰'].every((e) => code.includes(e)))
check('הקוד: הקישור לוואטסאפ הוא api.whatsapp.com/send ולא wa.me', code.includes('https://api.whatsapp.com/send?') && !/https:\/\/wa\.me/.test(code) && !/https:\/\/wa\.me/.test(win))
check('הקוד: כפתור אחד בכרטיס הנכס, לא שניים', win.split('data-act="send-to-buyer"').length === 2)
check('הקוד: ההודעה לא קוראת את שם בעל הנכס, מספר הבניין, מספר הדירה או ההערות, חוץ מהניקוי של תיאור הנכס', !/it\.(client|note|houseNo|aptNo|desc|ownerId)\b/.test(code.replace(/export function descOf[\s\S]*?\n}\r?\n/, '')) && !/it\.(note|ownerId)\b/.test(code))

// a property with everything filled in, and what must never leave the card
const FULL = { id: 'p75', kind: 'property', title: 'דירת 4 חדרים בתל אביב', area: 'תל אביב', rooms: '4', price: 3450000, deal: 'sale', category: 'home', ptype: 'דירה', sqm: 112, floor: '3', city: 'תל אביב', street: 'הרצל', houseNo: '17', aptNo: '9', showHouseNo: true, neighborhood: 'נוה צדק', extras: ['מרפסת שמש', 'מעלית', 'ממ"ד', 'מחסן'], parking: 2, renewal: true, condition: 'משופצת', client: 'יוסי המוכר 054-7771234', note: 'הערה פנימית סודית', desc: 'תיאור שנכתב בכרטיס', image: undefined, images: undefined, ownerId: undefined, hold: true }
// and one with almost nothing: a rent, with no street, no neighbourhood and nothing ticked
const BARE = { id: 'p75r', kind: 'property', title: 'דירת 2 חדרים ברמת גן', area: 'רמת גן', rooms: '2', price: 5200, deal: 'rent', category: 'home', ptype: 'דירה', city: 'רמת גן', client: 'בעלת הדירה 052-1112233', note: 'לא לפרסם', sqm: undefined, floor: undefined, street: undefined, houseNo: '4', aptNo: '2', neighborhood: undefined, extras: [], parking: undefined, renewal: undefined, condition: undefined, image: undefined, images: undefined, ownerId: undefined, hold: true }
const BODY = ['🏠 *דירת 4 חדרים למכירה*', "📍 רח' הרצל, שכונת נוה צדק, תל אביב", '📐 4 חדרים · 112 מ"ר · קומה 3', '🚗 2 חניות', '✨ משופצת', '🏗️ התחדשות עירונית (תמ"א 38 / פינוי בינוי)', '✅ מרפסת שמש · מעלית · ממ"ד · מחסן', '💰 *3,450,000 ₪*']
const SECRET = ['יוסי', '054', '7771234', 'הערה פנימית', 'תיאור שנכתב', '17', 'דירה 9', 'לא צוין', 'undefined', 'null']
/** the words with the link taken out: the link is the site's own page, with the title and the price in it */
const words = (text) => text.replace(/\nלפרטים ותמונות: \S+/, '\nלפרטים ותמונות: LINK')
const linkOf = (text) => text.match(/לפרטים ותמונות: (\S+)/)?.[1] ?? ''

for (const [dev, vp] of [['phone', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ['desktop', { width: 1440, height: 900 }]]) {
  for (const mode of ['day', 'night']) {
    const t = `${dev === 'phone' ? 'טלפון 390' : 'מחשב 1440'}, ${mode === 'day' ? 'יום' : 'לילה'}`
    const ctx = await browser.createBrowserContext()
    const page = await ctx.newPage()
    await page.setViewport(vp)
    const errors = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)))
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
    await page.evaluateOnNewDocument((mode) => {
      localStorage.setItem('nadlanup-demo-v1', '1')
      localStorage.setItem('nadlanup-member-v1', 'community')
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode, until: 4e12 }))
      // what the two buttons do is kept here, so nothing really opens and nothing asks for the clipboard
      window.__opened = []
      window.__copied = []
      window.open = (url) => { window.__opened.push(String(url)); return null }
      try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (v) => { window.__copied.push(v) } } }) } catch {}
    }, mode)
    const go = async (path) => {
      await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
      await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 40, { timeout: 30000 })
      await wait(900)
    }
    const tap = async (sel, ms = 350) => {
      await page.waitForSelector(sel, { timeout: 8000 })
      await page.$eval(sel, (el) => { el.scrollIntoView({ block: 'center' }); el.click() })
      await wait(ms)
    }
    const type = async (sel, v) => {
      await page.$eval(sel, (el, v) => {
        Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, v)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }, v)
      await wait(250)
    }
    /** the window as it stands */
    const sheet = () =>
      page.evaluate(() => {
        const s = document.querySelector('[data-sheet="send-buyer"]')
        if (!s) return null
        const m = s.closest('.modal')
        const box = (e) => { const r = e?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right) } : null }
        const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
        const bubble = s.querySelector('[data-bubble]')
        const txt = s.querySelector('.sh-text')
        const ratio = txt ? (() => { const a = lum(getComputedStyle(txt).color), b = lum(getComputedStyle(bubble).backgroundColor); return +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2) })() : null
        const openBtn = m.querySelector('[data-act="open-whatsapp"]')
        return {
          mode: s.dataset.mode,
          modes: [...s.querySelectorAll('[data-send-mode]')].map((b) => ({ id: b.dataset.sendMode, text: b.textContent.trim(), on: b.getAttribute('aria-checked') === 'true', ...box(b) })),
          text: txt?.dataset.waText ?? null,
          url: (() => { const u = s.querySelector('[data-url]')?.getBoundingClientRect(); return u ? Math.round(u.height) : null })(),
          shown: txt?.innerText ?? null,
          bold: [...(txt?.querySelectorAll('b') ?? [])].map((b) => b.textContent),
          card: s.querySelector('[data-link-card]')?.innerText.replace(/\s+/g, ' ').trim() ?? null,
          picker: !!s.querySelector('.cp-row, .cp-list, [data-act="picker-new-client"]'),
          picked: s.querySelector('.cp-row.is-on')?.dataset.id ?? null,
          nameField: !!s.querySelector('[data-f="wa-name"]'),
          groupNote: !!s.querySelector('[data-note="group"]'),
          editing: !!s.querySelector('[data-f="wa-text"]'),
          area: s.querySelector('[data-f="wa-text"]')?.value ?? null,
          reset: !!s.querySelector('[data-act="reset-text"]'),
          link: openBtn?.dataset.waLink ?? null,
          foot: [...m.querySelectorAll('.modal-foot button')].map((b) => ({ text: b.textContent.trim(), ...box(b), off: b.disabled })),
          edit: box(s.querySelector('[data-act="edit-text"], [data-act="done-text"]')),
          fits: (() => { const r = m.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 })(),
          inside: [...s.querySelectorAll('.sh-modes, .sh-wa, .sh-chat, [data-bubble], [data-link-card], .sh-text, textarea')].every((e) => { const r = e.getBoundingClientRect(), R = m.getBoundingClientRect(); return r.left >= R.left - 1 && r.right <= R.right + 1 }),
          ratio,
          size: txt ? parseFloat(getComputedStyle(txt).fontSize) : null,
          wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }
      })
    const text = (link) => decodeURIComponent(link.split(/[?&]text=/)[1] ?? '')

    // the two properties go into the broker's own CRM
    await go('/app/crm?v=properties')
    await page.evaluate((k, cards) => {
      const s = JSON.parse(localStorage.getItem(k))
      s.crm = s.crm.filter((c) => !cards.some((x) => x.id === c.id))
      s.crm.push(...cards)
      localStorage.setItem(k, JSON.stringify(s))
    }, STATE, [FULL, BARE])
    await go('/app/crm?v=properties')
    check(`${t}: בכרטיס הנכס יש כפתור שליחה אחד`, (await page.$$eval('[data-card="p75"] [data-act="send-to-buyer"]', (b) => b.length)) === 1)
    await tap('[data-card="p75"] [data-act="send-to-buyer"]', 800)

    // ------------------------------------------------------------ 1. the window, and "ללקוח"
    let s = await sheet()
    check(`${t}: חלון השליחה נפתח מנכס ב-CRM, עם "ללקוח" ו"לקבוצת וואטסאפ" בראשו, ו"ללקוח" מסומן`, !!s && s.modes.map((m) => m.text).join('|') === 'ללקוח|לקבוצת וואטסאפ' && s.modes[0].on && !s.modes[1].on && s.mode === 'client', s?.modes)
    check(`${t}: בלי לקוח: הפתיח הוא "היי 👋" ושורת ההתאמה, ואפשר לבחור לקוח או להקליד שם`, s.text.startsWith('היי 👋\nמצאתי נכס שנראה לי מתאים בדיוק למה שחיפשת:\n\n') && s.picker && s.nameField && !s.groupNote, s.text.slice(0, 90))
    check(`${t}: כל מה שהוזן לנכס מופיע, שורה לכל דבר, בסדר הנכון`, s.text.includes(BODY.join('\n')), s.text)
    check(`${t}: בהודעה אין קישור ארוך: בלי "לפרטים ותמונות", בלי כתובת ובלי ?t=, והיא נגמרת במחיר`, s.url === null && !/https?:|\?t=|%D7|לפרטים ותמונות/.test(s.text) && s.text.endsWith('💰 *3,450,000 ₪*'), s.text.slice(-80))
    check(`${t}: אין תו שבור, לא בהודעה ולא בקישור לוואטסאפ, והאימוג'ים מקודדים כ-UTF-8`, !s.text.includes('\uFFFD') && !text(s.link).includes('\uFFFD') && s.link.includes('%F0%9F%91%8B') && s.link.includes('%F0%9F%8F%A0') && s.link.includes('%F0%9F%92%B0'), s.link.slice(0, 120))
    check(`${t}: התצוגה מראה את ההדגשות כמו בוואטסאפ, בלי כוכביות`, s.bold.join('|') === 'דירת 4 חדרים למכירה|3,450,000 ₪' && !s.shown.includes('*'), s.bold)
    check(`${t}: כרטיסיית הנכס בראש הבועה: כותרת, מחיר, פרטים קצרים ו-nadlanup.co.il`, /דירת 4 חדרים למכירה/.test(s.card) && /3,450,000/.test(s.card) && /4 חדרים/.test(s.card) && /nadlanup\.co\.il/.test(s.card), s.card)
    check(`${t}: בלי לקוח וואטסאפ נפתח בלי מספר`, s.link.startsWith('https://api.whatsapp.com/send?text=') && text(s.link) === s.text, s.link.slice(0, 40))
    await type('[data-f="wa-name"]', 'דנה כהן')
    s = await sheet()
    check(`${t}: שם שהוקלד נכנס לפתיח בשמו הפרטי, ועדיין בלי מספר`, s.text.startsWith('היי דנה 👋\n') && s.link.startsWith('https://api.whatsapp.com/send?text='), s.text.slice(0, 30))
    // a buyer of the CRM
    const row = await page.evaluate(() => { const r = document.querySelector('[data-sheet="send-buyer"] button.cp-row[data-id]'); r?.click(); return r?.dataset.id ?? null })
    await wait(500)
    s = await sheet()
    // the demo's own clients live in the code, so the name is read from the picked row and the phone from the link
    const cl = { name: await page.evaluate(() => document.querySelector('[data-sheet="send-buyer"] .cp-row.is-on b')?.textContent.trim() ?? '') }
    const digits = s.link.match(/^https:\/\/api\.whatsapp\.com\/send\?phone=(972\d{8,9})&text=/)?.[1] ?? ''
    check(`${t}: קונה מה-CRM: השם שלו בפתיח, והצ'אט שלו נפתח במספר שלו`, !!cl.name && s.picked === row && s.text.startsWith(`היי ${cl.name.split(/\s+/)[0]} 👋\n`) && digits.length >= 11 && !s.nameField, { cl: cl.name, link: s.link.slice(0, 40) })
    check(`${t}: הטלפון של הלקוח לא כתוב בהודעה עצמה`, digits.length >= 11 && !s.text.includes(digits.slice(-7)), s.text.slice(0, 60))
    const clientText = s.text
    if (dev === 'phone' && mode === 'day') { await page.evaluate(() => document.querySelector('.sh-modes').scrollIntoView({ block: 'start' })); await wait(250); await page.screenshot({ path: `${out}/phone-day-client.png` }) }
    if (dev === 'desktop' && mode === 'day') { await wait(250); await page.screenshot({ path: `${out}/desktop-day-client.png` }) }

    // ------------------------------------------------------------ 2. "לקבוצת וואטסאפ"
    await tap('[data-send-mode="group"]')
    s = await sheet()
    const groupText = s.text
    check(`${t}: "לקבוצת וואטסאפ": בלי בחירת לקוח ובלי שדה שם, עם הסבר קצר`, s.mode === 'group' && s.modes[1].on && !s.picker && !s.nameField && s.groupNote, { picker: s.picker, name: s.nameField })
    check(`${t}: ההודעה לקבוצה, מילה במילה: פתיח לקבוצה, הפרטים, תיאור הנכס, וחתימת המתווך בסוף`, words(groupText) === ['נכס חדש למכירה:', '', ...BODY, '', 'תיאור שנכתב בכרטיס', '', 'לפרטים ותיאום: מאיה לנדאו'].join('\n'), words(groupText))
    check(`${t}: בהודעה לקבוצה אין שם של לקוח ואין "היי"`, !groupText.includes('היי') && !groupText.includes(cl?.name.split(/\s+/)[0] ?? 'xxx'), groupText.slice(0, 40))
    check(`${t}: הקישור לקבוצה הוא api.whatsapp.com/send?text= בלי מספר טלפון, עם ההודעה כולה`, s.link.startsWith('https://api.whatsapp.com/send?text=') && !s.link.includes('phone=') && text(s.link) === groupText, s.link.slice(0, 50))
    check(`${t}: אין שורה ריקה מיותרת, אין "לא צוין", ואין שורה שהיא רק סימן`, !/\n\n\n/.test(groupText) && !groupText.includes('לא צוין') && !/https?:|\?t=/.test(groupText) && !groupText.includes('\uFFFD') && groupText.endsWith('לפרטים ותיאום: מאיה לנדאו') && groupText.split('\n').every((l) => l === '' || l.replace(/[^א-תa-zA-Z0-9]/g, '').length > 1), groupText)
    for (const [where, v] of [['ללקוח', clientText], ['לקבוצה', groupText]]) {
      const bad = SECRET.filter((x) => v.replace(/3,450,000/, '').includes(x))
      const link = decodeURIComponent(linkOf(v))
      const badLink = ['יוסי', '054', 'הערה', 'h=17', '17', 'תיאור שנכתב'].filter((x) => link.replace(/p=3450000/, '').includes(x))
      check(`${t}: פרטיות, ${where}: בלי שם וטלפון של בעל הנכס, בלי מספר בניין, בלי מספר דירה ובלי הערות, גם בקישור, ותיאור הנכס מופיע רק בהודעה לקבוצה`, bad.join() === (where === 'לקבוצה' ? 'תיאור שנכתב' : '') && badLink.length === 0, { bad, badLink })
    }
    if (dev === 'phone' && mode === 'night') { await page.evaluate(() => document.querySelector('.sh-modes').scrollIntoView({ block: 'start' })); await wait(250); await page.screenshot({ path: `${out}/phone-night-group.png` }) }

    // ------------------------------------------------------------ 3. the look
    check(`${t}: החלון בתוך המסך, שום חלק שלו לא יוצא ממנו, ואין גלילה הצידה`, s.fits && s.inside && s.wide <= 1, { fits: s.fits, inside: s.inside, wide: s.wide })
    check(`${t}: שני המצבים שווים ברוחב ובגובה אצבע (44 לפחות)`, Math.abs(s.modes[0].w - s.modes[1].w) <= 1 && s.modes.every((m) => m.h >= 44), s.modes)
    check(`${t}: למטה "פתיחה בוואטסאפ" ו"העתקת הודעה", פעילים ובגובה אצבע`, s.foot.map((b) => b.text).join('|') === 'פתיחה בוואטסאפ|העתקת הודעה' && s.foot.every((b) => b.h >= 44 && !b.off), s.foot)
    check(`${t}: "עריכת טקסט" הוא כפתור קטן ליד הבועה (36 לפחות), וההודעה נקראת היטב (15 לפחות, ניגודיות 4.5 לפחות)`, s.edit && s.edit.h >= 36 && s.edit.h <= 44 && !s.editing && s.size >= 15 && s.ratio >= 4.5, { edit: s.edit, size: s.size, ratio: s.ratio })

    // ------------------------------------------------------------ 4. "עריכת טקסט" and "איפוס"
    await tap('[data-act="edit-text"]')
    s = await sheet()
    check(`${t}: "עריכת טקסט" פותח את ההודעה לעריכה, עם הטקסט האוטומטי ובלי "איפוס" עדיין`, s.editing && s.area === groupText && !s.reset, { editing: s.editing })
    await type('[data-f="wa-text"]', groupText + '\nאפשר לתאם ביקור כבר השבוע')
    s = await sheet()
    check(`${t}: מה שנכתב נכנס לקישור של וואטסאפ, ומופיע "איפוס"`, text(s.link).endsWith('\nאפשר לתאם ביקור כבר השבוע') && s.reset && s.inside && s.wide <= 1, s.link.slice(-60))
    await tap('[data-act="done-text"]')
    s = await sheet()
    check(`${t}: "סיום" סוגר את העריכה, והתצוגה מראה את הטקסט החדש`, !s.editing && s.text.endsWith('\nאפשר לתאם ביקור כבר השבוע'), s.text.slice(-50))
    await tap('[data-act="edit-text"]')
    await tap('[data-act="reset-text"]')
    s = await sheet()
    check(`${t}: "איפוס" מחזיר את הטקסט האוטומטי`, s.area === groupText && !s.reset && text(s.link) === groupText, s.area?.slice(-50))
    await tap('[data-act="done-text"]')

    // ------------------------------------------------------------ 5. copy, and open
    await tap('[data-act="copy-message"]', 450)
    const copied = await page.evaluate(() => ({ v: window.__copied, label: document.querySelector('[data-act="copy-message"]')?.textContent.trim(), toast: document.body.innerText.includes('ההודעה הועתקה') }))
    check(`${t}: "העתקת הודעה" מעתיק את ההודעה כולה, עם חיווי קצר`, copied.v.length === 1 && copied.v[0] === groupText && copied.label === 'ההודעה הועתקה' && copied.toast, copied)
    check(`${t}: ההעתקה לא סוגרת את החלון`, !!(await sheet()))
    await tap('[data-act="open-whatsapp"]', 700)
    const opened = await page.evaluate(() => ({ v: window.__opened, up: !!document.querySelector('[data-sheet="send-buyer"]')?.closest('.modal')?.offsetParent }))
    check(`${t}: "פתיחה בוואטסאפ" פותח api.whatsapp.com/send עם ההודעה המקודדת, בלי מספר`, opened.v.length === 1 && opened.v[0] === `https://api.whatsapp.com/send?text=${encodeURIComponent(groupText)}`, opened.v[0]?.slice(0, 60))

    // ------------------------------------------------------------ 6. a property with almost nothing: only what it has
    await go('/app/crm?v=properties')
    await tap('[data-card="p75r"] [data-act="send-to-buyer"]', 800)
    s = await sheet()
    check(`${t}: נכס להשכרה שכמעט לא מולא: רק סוג, עיר, חדרים ומחיר לחודש, בלי שורות של מה שלא הוזן`, words(s.text) === ['היי 👋', 'מצאתי נכס שנראה לי מתאים בדיוק למה שחיפשת:', '', '🏠 *דירת 2 חדרים להשכרה*', '📍 רמת גן', '📐 2 חדרים', '💰 *5,200 ₪ לחודש*'].join('\n'), words(s.text))
    await tap('[data-send-mode="group"]')
    s = await sheet()
    check(`${t}: לקבוצה הפתיח שלו הוא "נכס חדש להשכרה:", בלי טלפון של בעלת הדירה`, s.text.startsWith('נכס חדש להשכרה:\n') && !/052|1112233|בעלת|לא לפרסם/.test(s.text) && s.wide <= 1, s.text.slice(0, 60))

    // ------------------------------------------------------------ 7. from a match of a buyer: the buyer is already picked
    if (mode === 'day') {
      await go('/app/crm?v=clients')
      const from = await page.evaluate(() => { const b = document.querySelector('[data-act="match"]'); b?.scrollIntoView({ block: 'center' }); b?.click(); return !!b })
      await wait(900)
      const sendBtn = await page.$('.ct-m-send[data-act="send-to-buyer"]')
      if (from && sendBtn) {
        await page.$eval('.ct-m-send[data-act="send-to-buyer"]', (b) => b.click())
        await wait(800)
        s = await sheet()
        const who = await page.evaluate(() => document.querySelector('[data-sheet="send-buyer"] .cp-row.is-on b')?.textContent.trim() ?? '')
        check(`${t}: מתוך התאמה לקונה: אותו חלון, הקונה כבר נבחר, והשם והטלפון שלו כבר שם`, !!s && s.mode === 'client' && !!s.picked && !!who && s.text.startsWith(`היי ${who.split(/\s+/)[0]} 👋\n`) && /^https:\/\/api\.whatsapp\.com\/send\?phone=972\d{8,9}&text=/.test(s.link) && s.modes.length === 2 && s.wide <= 1, { picked: s?.picked, who, link: s?.link?.slice(0, 40) })
        check(`${t}: מהתאמה, ההודעה היא רק ממה שידוע על הנכס: בלי שורות ריקות`, !/\n\n\n/.test(s.text) && !/undefined|null|לא צוין/.test(s.text) && /🏠 \*.+\*/.test(s.text) && /💰 \*.+₪.*\*/.test(s.text), s.text)
      } else check(`${t}: בהתאמות של קונה (נכסים של מתווכים אחרים) אין שיתוף בוואטסאפ`, from && !sendBtn && !!(await page.$('.ct-matches .ct-m')), { from, sendBtn: !!sendBtn })
    }
    check(`${t}: אין שגיאות בקונסול`, errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }
}

console.log(`\n${passed} passed, ${failed} failed\n${failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED'}`)
await closeSafely(browser).catch(() => {})
process.exit(failed ? 1 : 0)
