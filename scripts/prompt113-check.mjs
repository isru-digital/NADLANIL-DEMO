// פרומפט 113: מנוע ההתאמות, שלב 1א. המנוע והבדיקות בלבד, בלי שינוי במסכים.
// מה נבדק: (1) כל 44 מקרי הבדיקה של האפיון, כל אחד דרך match(), דרך matchesForProperty ודרך matchesForSearch,
// ועוד בדיקות של ההבהרות למתכנת ושל המתאמים (הקובץ src/match/match.test.ts). (2) CFG זהה לאפיון, והתקרות של
// השכירות מיובאות מ-priceLimits. (3) המנוע טהור ואף מסך לא קורא לו. (4) הקבצים הישנים של ההתאמה לא השתנו.
// אין בפרויקט כלי להרצת בדיקות יחידה ולא נוסף כזה: הבדיקות נארזות עם esbuild (מגיע עם vite) ורצות ב-node.
// בלי דפדפן, בלי שרת ובלי רשת. הרצה: node --no-warnings scripts/prompt113-check.mjs
import { build } from 'esbuild'
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

let passed = 0
let failed = 0
const check = (name, ok, detail = '') => {
  ok ? passed++ : failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  [' + JSON.stringify(detail)?.slice(0, 900) + ']'}`)
}
const read = (f) => readFileSync(f, 'utf8')
const git = (cmd) => execSync(`git ${cmd}`, { encoding: 'utf8' })

// ---------------------------------------------------------------- the tests themselves
const dir = 'node_modules/.cache/prompt113'
mkdirSync(dir, { recursive: true })
await build({
  stdin: {
    contents: `export { run } from './src/match/match.test'
export { CFG, LIMITS, NEAR_HOOD_METERS } from './src/config/match'
export { RENT_MAX } from './src/config/priceLimits'
export { NEIGHBOR_HOODS } from './src/config/neighborHoods'
export { PRICE_BANDS, priceTolerance } from './src/config/matchPrice'`,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: `${dir}/tests.mjs`,
  logLevel: 'silent',
})
const mod = await import(pathToFileURL(`${dir}/tests.mjs`).href + `?t=${Date.now()}`)
// the lists of neighbourhoods that exist in public/geo (a city's own list, and the names of its official map), by city
const geo = {}
for (const f of readdirSync('public/geo').filter((x) => x.endsWith('.json'))) {
  const j = JSON.parse(read(`public/geo/${f}`))
  const official = existsSync(`public/geo/official/${f}`) ? JSON.parse(read(`public/geo/official/${f}`)) : null
  geo[j.city] = [...(j.hoods ?? []), ...(official?.map?.geo?.hoods ?? official?.map?.hoods ?? []).map((h) => h.n).filter(Boolean)]
}
check('נקראו רשימות השכונות של public/geo (תל אביב וגבעתיים ביניהן)', geo['תל אביב']?.length > 50 && geo['גבעתיים']?.length > 5, Object.keys(geo).length)
const { checks, table } = mod.run(geo)
for (const c of checks) check(c.name, c.ok, c.detail)
check('רצו כל הבדיקות של הקובץ (לפחות 44 מקרים ועוד 60 בדיקות)', checks.length >= 104, checks.length)

// ---------------------------------------------------------------- the numbers are the spec's
const SPEC = {
  weights: { L: 75, P: 40, R: 25, K: 20, N: 10, F: 5 },
  strong: { score: 86, minLocation: 0.85, minLocationWithPrice: 0.55 },
  maybe: { score: 60 },
  excellentPrice: 0.05,
  price: { bonusCap: 0.1, floor: 0.4 },
  rooms: { bonus: 0.1 },
  location: { maxMeters: 1500, tiers: [{ upTo: 300, score: 0.75 }, { upTo: 800, score: 0.55 }, { upTo: 1500, score: 0.3 }] },
  elevator: { maxFloor: 2 },
  upgrades: { 'דירה': ['דירת גן', 'דופלקס', 'מיני פנטהאוז', 'פנטהאוז', 'דירת גג'], 'מיני פנטהאוז': ['פנטהאוז'], 'בית דו משפחתי': ["קוטג'", 'בית פרטי', 'וילה'], "קוטג'": ['בית פרטי', 'וילה'] },
  searchTtlDays: 45,
  notify: { maxPushPerDay: 3, rescoreJump: 10 },
}
check('CFG: כל הערכים בדיוק כמו בסעיף "קובץ הגדרות" באפיון', JSON.stringify(mod.CFG) === JSON.stringify(SPEC), mod.CFG)
const cfgSrc = read('src/config/match.ts')
check('G0: מכירה 200,000 עד 100,000,000, שכירות מ-1,000, חדרים 1 עד 12 בקפיצות של 0.5', mod.LIMITS.sale.min === 200000 && mod.LIMITS.sale.max === 100000000 && mod.LIMITS.rent.min === 1000 && JSON.stringify(mod.LIMITS.rooms) === JSON.stringify({ min: 1, max: 12, step: 0.5 }), mod.LIMITS)
check('G0: תקרות השכירות הן אלה של priceLimits (100,000 ו-500,000), מיובאות ולא כתובות פעמיים', mod.LIMITS.rent.max === mod.RENT_MAX && mod.RENT_MAX.home === 100000 && mod.RENT_MAX.business === 500000 && /import \{ RENT_MAX \} from '\.\/priceLimits'/.test(cfgSrc) && !/500[_,]?000/.test(cfgSrc))
check('חלון המחיר נשאר ב-matchPrice.ts: המנוע מייבא אותו, והקובץ של ההגדרות לא כותב אותו שוב', /from '\.\.\/config\/matchPrice'/.test(read('src/match/engine.ts')) && !/350[_,]?000|375[_,]?000/.test(cfgSrc + read('src/match/engine.ts')) && mod.priceTolerance(3800000, 'sale') === 350000 && mod.priceTolerance(7000, 'rent') === 700)
check('שכונה מרשימת השכנות נחשבת 400 מ\'', mod.NEAR_HOOD_METERS === 400)

// ---------------------------------------------------------------- the engine is pure, and no screen calls it yet
const engineSrc = read('src/match/engine.ts')
const pureFiles = ['src/match/engine.ts', 'src/config/match.ts', 'src/config/neighborHoods.ts']
const dirty = pureFiles.filter((f) => /localStorage|sessionStorage|\bfetch\(|\bdocument\.|\bwindow\.|import\.meta|navigator\./.test(read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')))
check('המנוע טהור: בלי רשת, בלי localStorage ובלי DOM', dirty.length === 0, dirty)
check('המנוע מייבא רק קובצי הגדרות', [...engineSrc.matchAll(/from '([^']+)'/g)].every((m) => /^\.\.\/config\/(match|matchPrice|neighborHoods)$/.test(m[1])), [...engineSrc.matchAll(/from '([^']+)'/g)].map((m) => m[1]))
const users = git('ls-files --cached --others --exclude-standard -- src').split('\n').filter((f) => /\.tsx?$/.test(f) && !f.startsWith('src/match/') && (f.startsWith('src/config/') ? /from '\.\/(match|neighborHoods)'/ : /from '[^']*(\/match\/(engine|adapters)|\/config\/(match|neighborHoods))'/).test(read(f)))
check('אף מסך ואף קובץ אחר באתר לא קורא למנוע, למתאמים או להגדרות שלו', users.length === 0, users)
// placeKey is a copy of nameKey: the two chains of replacements must stay the same
const chain = (src, name) => (src.split(`export const ${name} = (s: string) =>`)[1] ?? '').split('.trim()\n\n')[0].split('\n').map((l) => l.trim()).filter((l) => l.startsWith('.replace('))
const a = chain(read('src/config/places.ts'), 'nameKey')
const b = chain(engineSrc, 'placeKey')
check('נרמול השמות במנוע זהה ל-nameKey של places.ts', a.length >= 10 && JSON.stringify(a) === JSON.stringify(b), [a.length, b.length])

// ---------------------------------------------------------------- the draft of the neighbours
const near = mod.NEIGHBOR_HOODS
const ta = near['תל אביב'] ?? {}
const drawn = JSON.parse(read('public/geo/official/5000.json')).map.geo.hoods.map((h) => h.n)
check('שכנות: רק לתל אביב יש רשימה, ושאר הערים ריקות', JSON.stringify(Object.keys(near)) === JSON.stringify(['תל אביב']), Object.keys(near))
check('שכנות: כרם התימנים ופלורנטין הן שכנות של נוה צדק', ta['נוה צדק']?.includes('כרם התימנים') && ta['נוה צדק']?.includes('פלורנטין') && ta['כרם התימנים']?.includes('נוה צדק') && ta['פלורנטין']?.includes('נוה צדק'), ta['נוה צדק'])
const names = new Set(drawn)
check('שכנות: כל שכונה ברשימה היא שכונה שיש לה פוליגון ב-public/geo, והרשימה הדדית', Object.keys(ta).length === drawn.length && Object.entries(ta).every(([h, list]) => names.has(h) && list.every((n) => names.has(n) && n !== h && ta[n].includes(h))), Object.keys(ta).length)
const csv = existsSync('docs/match/neighbors-draft.csv') ? read('docs/match/neighbors-draft.csv') : ''
const rows = csv.replace(/^\uFEFF/, '').trim().split(/\r?\n/)
check('docs/match/neighbors-draft.csv: כותרת בעברית ושורה לכל שכונה', rows[0] === 'עיר,שכונה,שכנות' && rows.length === Object.keys(ta).length + 1 && rows.slice(1).every((r) => r.startsWith('"תל אביב",')), [rows[0], rows.length])

// ---------------------------------------------------------------- nothing else was touched
const OLD = ['src/community/match.ts', 'src/data/demo.ts', 'src/crm/clients.ts', 'src/config/matchPrice.ts', 'src/config/deal.ts', 'src/config/priceLimits.ts', 'src/config/propertyTypes.ts', 'src/config/places.ts']
for (const f of OLD) check(`הקובץ הישן לא השתנה: ${f}`, git(`diff HEAD --stat -- ${f}`).trim() === '', git(`diff HEAD --stat -- ${f}`))
check('המנגנונים הישנים במקומם: scoreOf, matchesFor, fitsSearch, matchesFor(Client)', /export function scoreOf\(/.test(read('src/community/match.ts')) && /export function matchesFor\(mine: CommunityItem/.test(read('src/community/match.ts')) && /export const fitsSearch = /.test(read('src/data/demo.ts')) && /export function matchesFor\(cl: Client\)/.test(read('src/crm/clients.ts')))
check('בלי תלות חדשה: package.json ו-package-lock.json לא השתנו', git('diff HEAD --stat -- package.json package-lock.json').trim() === '')
const everything = git('ls-files') + git('ls-files --others --exclude-standard')
check('קובץ האפיון לא נכנס לריפו', !/match-engine-spec|nadlanup-specs/.test(everything))
check('אין מקפים ארוכים בקבצים החדשים', ['src/config/match.ts', 'src/config/neighborHoods.ts', 'src/match/engine.ts', 'src/match/adapters.ts', 'src/match/match.test.ts', 'docs/match/neighbors-draft.csv'].every((f) => !/[\u2013\u2014]/.test(read(f).replace(/\[\^?"'`\\-–־,\.\(\)\]|\[-–־,\.\(\)\]/g, ''))))

// ---------------------------------------------------------------- the table of the 44 cases
console.log('\n#  | מקרה | צפוי | יצא | ציון')
for (const r of table) console.log(`${String(r.n).padStart(2)} | ${r.name} | ${r.expected} | ${r.got} | ${r.score ?? '-'}${r.ok ? '' : '  <<< לא כמו באפיון'}`)

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
