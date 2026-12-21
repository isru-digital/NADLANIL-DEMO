// פרומפט 72: בנייה ל-Cloudflare Pages (VITE_BASE=/) יוצאת בלי dist/404.html כדי שקישורים ישירים ייפתחו, בנייה רגילה ל-GitHub Pages עדיין יוצרת אותו, תגיות השיתוף של nadlanup.co.il נכונות, ותמונת השיתוף 1200x630 ומתחת ל-250KB.
import fs from 'node:fs'
import { execSync } from 'node:child_process'

let fails = 0
const check = (name, ok, info) => {
  if (!ok) fails++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || info === undefined ? '' : '  [' + JSON.stringify(info) + ']'}`)
}
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null)

// 1. direct links. Cloudflare Pages serves index.html for every path only when the build has no 404.html
execSync('npm run build:site', { stdio: 'inherit', env: { ...process.env, VITE_BASE: '/' } })
const root = read('dist/index.html') ?? ''
check('the build for Cloudflare Pages (VITE_BASE=/) has no dist/404.html', !fs.existsSync('dist/404.html'))
check('... and no _redirects, which Cloudflare Pages does not need', !fs.existsSync('dist/_redirects'))
check('... and its page loads the site from the root of the domain', /src="\/assets\/[^"]+\.js"/.test(root) && !root.includes('/NADLANIL-DEMO/'), root.match(/src="[^"]*assets[^"]*"/)?.[0])
check('the source public/404.html was not removed', (read('public/404.html') ?? '').includes("sessionStorage.setItem('spa-path'"))

// the usual build, for GitHub Pages: everything below reads it
const env = { ...process.env }
delete env.VITE_BASE
execSync('npm run build:site', { stdio: 'inherit', env })
check('the usual build for GitHub Pages still has dist/404.html, the same as the source', read('dist/404.html') !== null && read('dist/404.html') === read('public/404.html'))
check('... and its page loads the site from /NADLANIL-DEMO/', /src="\/NADLANIL-DEMO\/assets\/[^"]+\.js"/.test(read('dist/index.html') ?? ''))

// 2. the share tags
const html = read('dist/index.html') ?? ''
const un = (s) => s?.replace(/&quot;/g, '"').replace(/&amp;/g, '&')
const meta = (key) => un(html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1])
const IMG = 'https://nadlanup.co.il/og-share.jpg'
check('dist/index.html is there', html.length > 0)
check('the title is "NadlanUP | הדבר הבא בעולם המתווכים"', html.includes('<title>NadlanUP | הדבר הבא בעולם המתווכים</title>'), html.match(/<title>[^<]*<\/title>/)?.[0])
check('og:title', meta('og:title') === 'NadlanUP - הדבר הבא בעולם המתווכים', meta('og:title'))
check('og:description', meta('og:description') === 'הדבר הבא בעולם המתווכים - הקהילה החינמית למתווכי נדל"ן עצמאיים בישראל.', meta('og:description'))
check('og:url is https://nadlanup.co.il/', meta('og:url') === 'https://nadlanup.co.il/', meta('og:url'))
check('og:image is the share picture of nadlanup.co.il', meta('og:image') === IMG, meta('og:image'))
check('twitter:image is the same picture', meta('twitter:image') === IMG, meta('twitter:image'))
check('og:image:width is 1200', meta('og:image:width') === '1200', meta('og:image:width'))
check('og:image:height is 630', meta('og:image:height') === '630', meta('og:image:height'))
check('og:image:type is image/jpeg', meta('og:image:type') === 'image/jpeg', meta('og:image:type'))
check('each share tag appears once', ['og:title', 'og:description', 'og:url', 'og:image', 'twitter:image'].every((k) => html.split(`="${k}"`).length === 2))
check('no share tag points to the old GitHub address', !/<meta[^>]+isru-digital\.github\.io/.test(html))

// 3. the share picture: a real JPEG, 1200x630, under 250KB
const file = 'dist/og-share.jpg'
const buf = fs.existsSync(file) ? fs.readFileSync(file) : null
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
check('dist/og-share.jpg is there', buf !== null)
check('it is a JPEG of 1200x630', dim?.w === 1200 && dim?.h === 630, dim)
check('it weighs under 250KB', buf !== null && buf.length < 250 * 1024, buf?.length)
check('it is the same file as public/og-share.jpg', buf !== null && fs.existsSync('public/og-share.jpg') && buf.equals(fs.readFileSync('public/og-share.jpg')))

console.log(fails ? `\nSOME CHECKS FAILED (${fails})` : '\nALL CHECKS PASSED')
process.exit(fails ? 1 : 0)
