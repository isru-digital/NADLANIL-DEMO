import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'

/**
 * The demo is the green and white look (src/main-green.tsx), published at the main address:
 *   npm run build:site    green and white -> dist/            -> /NADLANIL-DEMO/        (what is deployed)
 *   npm run dev:green     green, locally  -> /NADLANIL-DEMO/green/ on port 5240          (what the checks use)
 * The navy and gold look is no longer published (Itzik, 12.11.2026). Its entry is still in the repo for the old
 * local scripts, and builds with `npm run build`, but nothing deploys it.
 */
function themeHtml(green: boolean): Plugin {
  const pick = (a: string, b: string) => (green ? b : a)
  const map: Record<string, string> = {
    '%ENTRY%': pick('/src/main.tsx', '/src/main-green.tsx'),
    '%FAVICON%': pick('favicon.png', 'favicon-green.png'),
    '%APPLE_ICON%': pick('apple-touch-icon.png', 'icons/apple-touch-icon-180.png'),
    '%THEME_COLOR%': pick('#0A0F20', '#0B6B49'),
    // the green site is shared as nadlanup.co.il (prompt 72): its own title, words, address and share picture
    '%TITLE%': pick('הדבר הבא בעולם המתווכים - דמו', 'NadlanUP | הדבר הבא בעולם המתווכים'),
    '%OG_TITLE%': pick('הדבר הבא בעולם המתווכים', 'NadlanUP - הדבר הבא בעולם המתווכים'),
    '%DESC%': pick('דמו של NadlanUP: משרד תיווך ארצי, והקהילה החינמית מתווכים לעסקאות. 0% עמלה למשרד, 100% עמלה למתווך.', 'משרד תיווך ארצי - 0% עמלה למשרד, 100% עמלה למתווך.'),
    '%OG_DESC%': pick('משרד תיווך ארצי, והקהילה החינמית מתווכים לעסקאות. 0% עמלה למשרד, 100% עמלה למתווך.', 'משרד תיווך ארצי - 0% עמלה למשרד, 100% עמלה למתווך.'),
    '%OG_URL%': pick('https://isru-digital.github.io/NADLANIL-DEMO/', 'https://nadlanup.co.il/'),
    '%OG_IMAGE%': pick('https://isru-digital.github.io/NADLANIL-DEMO/og.jpg', 'https://nadlanup.co.il/og-share.jpg?v=2'), // ?v= makes WhatsApp fetch a changed picture again
  }
  return {
    name: 'theme-html',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => Object.entries(map).reduce((h, [k, v]) => h.split(k).join(v), html),
    },
  }
}

/**
 * Cloudflare Pages (nadlanup.co.il, built with VITE_BASE=/) answers every path with index.html by itself, but only
 * when the build has no 404.html. GitHub Pages needs that 404.html for its deep links, so the source file stays in
 * public/ and only the build at the root of a domain leaves it out (prompt 72).
 */
function rootHostNo404(base: string): Plugin {
  let out = 'dist'
  return {
    name: 'root-host-no-404',
    apply: 'build',
    configResolved: (c) => { out = path.resolve(c.root, c.build.outDir) },
    closeBundle: () => { if (base === '/') fs.rmSync(path.join(out, '404.html'), { force: true }) },
  }
}

/**
 * WhatsApp reads the share tags from the HTML it is given, before any script runs, so the community page gets its
 * own file (prompt 74): dist/kehila/index.html is dist/index.html with only the title and the share tags changed.
 * It loads the same scripts and styles, so /kehila opens the same app. The home page file is not touched.
 */
function kehilaShareHtml(): Plugin {
  let out = 'dist'
  const swaps: [string, string][] = [
    ['<title>NadlanUP | הדבר הבא בעולם המתווכים</title>', '<title>מתווכים לעסקאות | הקהילה החינמית למתווכים בישראל</title>'],
    ['property="og:title" content="NadlanUP - הדבר הבא בעולם המתווכים"', 'property="og:title" content="מתווכים לעסקאות - הקהילה החינמית למתווכים בישראל"'],
    ['property="og:description" content="משרד תיווך ארצי - 0% עמלה למשרד, 100% עמלה למתווך."', 'property="og:description" content="שיתופי פעולה, נכסים וקונים במקום אחד - מבית NadlanUP."'],
    // the page's own description stays as it was: the new one (prompt 76) speaks of the office
    ['name="description" content="משרד תיווך ארצי - 0% עמלה למשרד, 100% עמלה למתווך."', 'name="description" content="דמו של NadlanUP: משרד תיווך ארצי, והקהילה החינמית מתווכים לעסקאות. 0% עמלה למשרד, 100% עמלה למתווך."'],
    ['property="og:url" content="https://nadlanup.co.il/"', 'property="og:url" content="https://nadlanup.co.il/kehila"'],
    ['property="og:image" content="https://nadlanup.co.il/og-share.jpg?v=2"', 'property="og:image" content="https://nadlanup.co.il/og-kehila.jpg"'],
    ['name="twitter:image" content="https://nadlanup.co.il/og-share.jpg?v=2"', 'name="twitter:image" content="https://nadlanup.co.il/og-kehila.jpg"'],
  ]
  // prompt 78: the early sign-up's landing page, for Facebook ads and WhatsApp: the community's picture, its own words
  const early: [string, string][] = [
    [swaps[0][0], '<title>הרשמה מוקדמת | מתווכים לעסקאות</title>'],
    [swaps[1][0], 'property="og:title" content="הקהילה נפתחת בקרוב - הרשמה מוקדמת למתווכים"'],
    [swaps[2][0], 'property="og:description" content="קהילת שיתופי הפעולה של מתווכי ישראל. משאירים פרטים עכשיו ונכנסים ביום הפתיחה."'],
    [swaps[3][0], 'name="description" content="הרשמה מוקדמת לקהילת מתווכים לעסקאות מבית NadlanUP: קהילת שיתופי הפעולה של מתווכי ישראל."'],
    [swaps[4][0], 'property="og:url" content="https://nadlanup.co.il/kehila/early"'],
    swaps[5],
    swaps[6],
  ]
  const write = (dir: string[], list: [string, string][]) => {
    let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8')
    for (const [from, to] of list) {
      if (html.split(from).length !== 2) throw new Error(`${dir.join('/')} share page: expected once in index.html: ${from}`)
      html = html.replace(from, to)
    }
    fs.mkdirSync(path.join(out, ...dir), { recursive: true })
    fs.writeFileSync(path.join(out, ...dir, 'index.html'), html)
  }
  return {
    name: 'kehila-share-html',
    apply: 'build',
    configResolved: (c) => { out = path.resolve(c.root, c.build.outDir) },
    closeBundle: () => {
      write(['kehila'], swaps)
      write(['kehila', 'early'], early)
    },
  }
}

// base is relative to the GitHub Pages project path; override with VITE_BASE if the host changes.
export default defineConfig(({ mode }) => {
  const site = mode === 'site'
  const green = mode === 'green' || site
  const base = process.env.VITE_BASE ?? (site ? '/NADLANIL-DEMO/' : green ? '/NADLANIL-DEMO/green/' : '/NADLANIL-DEMO/')
  return {
    base,
    define: { __THEME__: JSON.stringify(green ? 'green' : 'navy') },
    build: { outDir: site ? 'dist' : green ? 'dist/green' : 'dist' },
    plugins: [react(), themeHtml(green), rootHostNo404(base), ...(site ? [kehilaShareHtml()] : [])],
  }
})
