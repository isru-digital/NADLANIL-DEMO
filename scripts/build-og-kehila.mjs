// בונה את תמונת השיתוף של הקהילה public/og-kehila.jpg (1200x630, מתחת ל-250KB): הלוגו של "מתווכים לעסקאות" במרכז על רקע לבן-ירוק והשורה "הקהילה החינמית למתווכים בישראל".
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const CHROME_PATH = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const logo = fs.readFileSync('public/brand/mitavchim-day-trim.png').toString('base64')
const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Heebo:wght@500;700;800&display=swap" rel="stylesheet">
<style>
  * { margin: 0; box-sizing: border-box; }
  body { width: 1200px; height: 630px; overflow: hidden; font-family: Heebo, Arial, sans-serif;
    background: radial-gradient(900px 520px at 50% 38%, #ffffff 0%, #f6fbf8 55%, #e3f1ea 100%); }
  .frame { position: absolute; inset: 0; border: 18px solid #0B6B49; }
  .in { position: absolute; inset: 18px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 24px; }
  img { width: 500px; height: auto; display: block; }
  .rule { width: 96px; height: 6px; border-radius: 3px; background: #4a9460; }
  h1 { font-size: 52px; font-weight: 800; line-height: 1.15; color: #0b2a1f; text-align: center; }
</style></head><body>
  <div class="frame"></div>
  <div class="in"><img src="data:image/png;base64,${logo}" alt=""><div class="rule"></div><h1><span>הקהילה החינמית<br>למתווכים בישראל</span></h1></div>
</body></html>`

const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new' })
const page = await browser.newPage()
await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 })
await page.setContent(html, { waitUntil: 'networkidle0' })
await page.evaluate(() => document.fonts.ready)
const font = await page.evaluate(() => document.fonts.check('800 52px Heebo'))
const box = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.in img, .in .rule, .in h1 span')].map((e) => e.getBoundingClientRect())
  return { left: Math.min(...r.map((x) => x.left)), right: Math.max(...r.map((x) => x.right)), top: Math.min(...r.map((x) => x.top)), bottom: Math.max(...r.map((x) => x.bottom)) }
})
// the safe square: 560x560 in the middle of 1200x630. WhatsApp may crop the picture to a square
if (box.left < 320 || box.right > 880 || box.top < 35 || box.bottom > 595) throw new Error(`outside the safe square: ${JSON.stringify(box)}`)
await page.screenshot({ path: 'public/og-kehila.jpg', type: 'jpeg', quality: 88 })
await browser.close()
console.log(`og-kehila.jpg: ${fs.statSync('public/og-kehila.jpg').size} bytes, Heebo loaded: ${font}`)
