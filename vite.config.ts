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
    '%OG_DESC%': pick('משרד תיווך ארצי, והקהילה החינמית מתווכים לעסקאות. 0% עמלה למשרד, 100% עמלה למתווך.', 'הדבר הבא בעולם המתווכים - הקהילה החינמית למתווכי נדל&quot;ן עצמאיים בישראל.'),
    '%OG_URL%': pick('https://isru-digital.github.io/NADLANIL-DEMO/', 'https://nadlanup.co.il/'),
    '%OG_IMAGE%': pick('https://isru-digital.github.io/NADLANIL-DEMO/og.jpg', 'https://nadlanup.co.il/og-share.jpg'),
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

// base is relative to the GitHub Pages project path; override with VITE_BASE if the host changes.
export default defineConfig(({ mode }) => {
  const site = mode === 'site'
  const green = mode === 'green' || site
  const base = process.env.VITE_BASE ?? (site ? '/NADLANIL-DEMO/' : green ? '/NADLANIL-DEMO/green/' : '/NADLANIL-DEMO/')
  return {
    base,
    define: { __THEME__: JSON.stringify(green ? 'green' : 'navy') },
    build: { outDir: site ? 'dist' : green ? 'dist/green' : 'dist' },
    plugins: [react(), themeHtml(green), rootHostNo404(base)],
  }
})
