// פרומפט 74: לעמוד הקהילה /kehila יש תצוגת שיתוף משלו. אחרי הבנייה יש dist/og-kehila.jpg (1200x630, מתחת ל-250KB), dist/kehila/index.html עם תגיות השיתוף של הקהילה, עמוד הבית נשאר עם התגיות של NadlanUP, ו-/kehila נפתח גם בבנייה של Cloudflare Pages וגם בבנייה של GitHub Pages.
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { execSync } from 'node:child_process'
import puppeteer from 'puppeteer-core'

let fails = 0
const check = (name, ok, info) => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || info === undefined ? '' : '  [' + JSON.stringify(info) + ']'}`)
}
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null)
const un = (s) => s?.replace(/&quot;/g, '"').replace(/&amp;/g, '&')
const meta = (html, key) => un(html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1])
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' }
const PORT = 5298
const dist = path.resolve('dist')

// a small copy of each host: Cloudflare Pages gives index.html to a path it has no file for (the build has no 404.html),
// GitHub Pages gives 404.html. Both send a folder asked for without its last "/" to the same address with it.
const serve = (prefix, fallback) => new Promise((ok) => {
  const s = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0])
    const inside = url === prefix.slice(0, -1) || url.startsWith(prefix)
    let file = inside ? path.join(dist, url.slice(prefix.length - 1)) : ''
    if (file && file.startsWith(dist) && fs.existsSync(file) && fs.statSync(file).isDirectory()) {
      if (!url.endsWith('/')) { res.writeHead(301, { location: url + '/' }); return res.end() }
      file = path.join(file, 'index.html')
    }
    if (file && file.startsWith(dist) && fs.existsSync(file)) {
      res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' })
      return fs.createReadStream(file).pipe(res)
    }
    res.writeHead(fallback === 'index.html' ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' })
    fs.createReadStream(path.join(dist, fallback)).pipe(res)
  })
  s.listen(PORT, () => ok(s))
})

const { CHROME_PATH } = await import('./chrome-path.mjs')

// the share tags of both pages, read from the files the host will hand to WhatsApp
const tags = (host) => {
  const home = read('dist/index.html') ?? ''
  const k = read('dist/kehila/index.html') ?? ''
  const IMG = 'https://nadlanup.co.il/og-kehila.jpg'
  check(`${host}: dist/kehila/index.html is there`, k.length > 0)
  check(`${host}: its title is "מתווכים לעסקאות | הקהילה החינמית למתווכים בישראל"`, k.includes('<title>מתווכים לעסקאות | הקהילה החינמית למתווכים בישראל</title>'), k.match(/<title>[^<]*<\/title>/)?.[0])
  check(`${host}: its og:title`, meta(k, 'og:title') === 'מתווכים לעסקאות - הקהילה החינמית למתווכים בישראל', meta(k, 'og:title'))
  check(`${host}: its og:description`, meta(k, 'og:description') === 'שיתופי פעולה, נכסים וקונים במקום אחד - מבית NadlanUP.', meta(k, 'og:description'))
  check(`${host}: its og:url is https://nadlanup.co.il/kehila`, meta(k, 'og:url') === 'https://nadlanup.co.il/kehila', meta(k, 'og:url'))
  check(`${host}: its og:image and twitter:image are the community's picture`, meta(k, 'og:image') === IMG && meta(k, 'twitter:image') === IMG, [meta(k, 'og:image'), meta(k, 'twitter:image')])
  check(`${host}: the picture is said to be a 1200x630 JPEG`, meta(k, 'og:image:width') === '1200' && meta(k, 'og:image:height') === '630' && meta(k, 'og:image:type') === 'image/jpeg')
  check(`${host}: each of its share tags appears once, and none is left from the home page`, ['og:title', 'og:description', 'og:url', 'og:image', 'twitter:image'].every((x) => k.split(`="${x}"`).length === 2) && !k.includes('og-share.jpg') && !k.includes('הדבר הבא בעולם המתווכים'))
  const strip = (h) => h.replace(/<title>[^<]*<\/title>/, '').replace(/<meta (?:property="og:(?:title|description|url|image)"|name="(?:twitter:image|description)") content="[^"]*" \/>/g, '')
  check(`${host}: but for the title, the description and those tags it is the home page file, with the same scripts and styles`, k.length > 0 && strip(k) === strip(home))
  check(`${host}: the home page keeps the tags of NadlanUP and og-share.jpg`, home.includes('<title>NadlanUP | הדבר הבא בעולם המתווכים</title>') && meta(home, 'og:title') === 'NadlanUP - הדבר הבא בעולם המתווכים' && meta(home, 'og:url') === 'https://nadlanup.co.il/' && meta(home, 'og:image') === 'https://nadlanup.co.il/og-share.jpg?v=2' && meta(home, 'twitter:image') === 'https://nadlanup.co.il/og-share.jpg?v=2' && !home.includes('og-kehila'), [meta(home, 'og:title'), meta(home, 'og:image')])
}

// /kehila in a real browser: the community's page, the same app, no loop, no errors
const open = async (host, prefix, fallback) => {
  const server = await serve(prefix, fallback)
  // the browser is opened after the build and closed before the next one, and the server drops its open lines, so nothing waits on the other
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: 'new', args: ['--hide-scrollbars'] })
  const page = await browser.newPage()
  await page.setViewport({ width: 390, height: 844, isMobile: true })
  const errors = []
  let loads = 0
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|api|fetch/i.test(m.text())) errors.push(m.text()) })
  page.on('load', () => loads++)
  const at = async (p) => {
    loads = 0
    const res = await page.goto(`http://localhost:${PORT}${prefix.slice(0, -1)}${p}`, { waitUntil: 'load', timeout: 45000 })
    await wait(2500)
    return { status: res?.status(), loads, path: location_(page), ...(await page.evaluate(() => ({ kh: document.querySelector('.kh-hero h1')?.textContent.trim(), hg: !!document.querySelector('.hg-hero'), wide: document.documentElement.scrollWidth - innerWidth }))) }
  }
  const k = await at('/kehila')
  check(`${host}: /kehila opens the community's page, once, with no loop`, k.status === 200 && k.kh === 'מתווכים לעסקאות' && k.loads === 1 && /\/kehila\/?$/.test(k.path), k)
  check(`${host}: /kehila has no sideways scroll on a phone`, k.wide <= 1, k.wide)
  const h = await at('/')
  check(`${host}: the home page still opens as NadlanUP`, h.status === 200 && h.hg && !h.kh, h)
  const l = await at('/kehila/login')
  check(`${host}: a deeper link, /kehila/login, still reaches the sign-in page`, await page.evaluate(() => !!document.querySelector('form.au-card [data-f="email"]')) && /\/kehila\/login$/.test(l.path), l)
  check(`${host}: no errors in the console`, errors.length === 0, errors.slice(0, 3))
  await browser.close()
  server.closeAllConnections()
  await new Promise((r) => server.close(r))
}
const location_ = (page) => new URL(page.url()).pathname

// 1. the build for Cloudflare Pages (nadlanup.co.il, at the root of the domain)
execSync('npm run build:site', { stdio: 'inherit', env: { ...process.env, VITE_BASE: '/' } })
check('Cloudflare Pages: the build still has no 404.html (prompt 72)', !fs.existsSync('dist/404.html'))
tags('Cloudflare Pages')
check('Cloudflare Pages: the community page loads the site from the root of the domain', /src="\/assets\/[^"]+\.js"/.test(read('dist/kehila/index.html') ?? ''))
await open('Cloudflare Pages', '/', 'index.html')

// 2. the usual build, for GitHub Pages
const env = { ...process.env }
delete env.VITE_BASE
execSync('npm run build:site', { stdio: 'inherit', env })
check('GitHub Pages: the build still has its 404.html', fs.existsSync('dist/404.html'))
tags('GitHub Pages')
check('GitHub Pages: the community page loads the site from /NADLANIL-DEMO/', /src="\/NADLANIL-DEMO\/assets\/[^"]+\.js"/.test(read('dist/kehila/index.html') ?? ''))
await open('GitHub Pages', '/NADLANIL-DEMO/', '404.html')

// 3. the community's share picture: a real JPEG, 1200x630, under 250KB
const buf = fs.existsSync('dist/og-kehila.jpg') ? fs.readFileSync('dist/og-kehila.jpg') : null
const size = (b) => {
  if (!b || b[0] !== 0xff || b[1] !== 0xd8) return null
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return null
    const m = b[i + 1]
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) }
    i += 2 + b.readUInt16BE(i + 2)
  }
  return null
}
const dim = size(buf)
check('dist/og-kehila.jpg is there', buf !== null)
check('it is a JPEG of 1200x630', dim?.w === 1200 && dim?.h === 630, dim)
check('it weighs under 250KB', buf !== null && buf.length < 250 * 1024, buf?.length)
check('it is the same file as public/og-kehila.jpg', buf !== null && fs.existsSync('public/og-kehila.jpg') && buf.equals(fs.readFileSync('public/og-kehila.jpg')))
check('the home page picture og-share.jpg is still there', fs.existsSync('dist/og-share.jpg'))

console.log(fails ? `\nSOME CHECKS FAILED (${fails})` : '\nALL CHECKS PASSED')
process.exit(fails ? 1 : 0)
