// פרומפט 118א - העלאה מוקדמת: כל היישובים של ישראל בטפסי ההרשמה בלבד (הרשמה מוקדמת, הצטרפות, הזמנת VIP והפניה).
// בלי אזורים, בלי טופס הנכס, בלי מנוע ההתאמות ובלי מיגרציה. הענף hotfix-localities יוצא מ-origin/main.
// מה נבדק:
//  unit:   קובץ היישובים (1,301 יישובים; קיסריה, עתלית, צור יצחק, כפר חב"ד ושער שומרון), החיפוש (כתיב, שמות נרדפים,
//          מיון, שם המועצה מתחת ליישוב, אף אזור בתוצאות), רשימת השרת אחד לאחד ובלי אזורים, כלל הטקסט החופשי,
//          הקובץ לא בטעינה הראשונה, ושום דבר מ-114 ומ-115 לא נכנס לענף.
//  server: הרשמה מוקדמת, הצטרפות, הזמנת VIP והפניה מקיסריה; טקסט חופשי נשמר ומסומן בניהול; שם עם קישור או טלפון
//          נדחה; ההרשמה נשמרת רק בטבלאות הקהילה; פרופיל של מתווך מקיסריה נטען ונשמר; אין מיגרציה.
//  390-day, 390-night, 1440-day, 1440-night: ארבעת הטפסים מקצה לקצה מול השרת המקומי, הניהול, המסכים הקיימים
//          (/app ועריכת פרופיל) למתווך מקיסריה, "אזור" לא מופיע בשום מסך, וצילומי המסך.
// השרת הוא הקוד האמיתי מעל מסד בזיכרון עם נרשמי דמה בלבד, ומרשם רישיונות מדומה. שום בקשה לא יוצאת לשרת החי, ל-D1 החי או למייל.
// הרצה: node --no-warnings scripts/prompt118a-check.mjs [תיקייה]   PART=unit,server,390-day,390-night,1440-day,1440-night
import puppeteer from 'puppeteer-core'
import { build } from 'esbuild'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { createHash } from 'node:crypto'
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { CHROME_PATH, closeSafely, guard, settle } from './chrome-path.mjs'

registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = () => { throw new Error("no sockets in a check") }', shortCircuit: true } : next(name, ctx)) })
const { default: worker } = await import('../server/src/index.js')
const serverList = await import('../server/src/localities.js')
const serverCities = await import('../server/src/cities.js')

const green = process.env.BASE_GREEN ?? 'http://localhost:5240/NADLANIL-DEMO/green'
const out = process.argv[2] ?? '_shots/prompt-118a'
mkdirSync(out, { recursive: true })
const chosen = (process.env.PART ?? 'unit,server,390-day,390-night,1440-day,1440-night').split(',')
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
const until = async (is, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) {
    const got = await is()
    if (got) return got
  }
  return false
}
const read = (f) => readFileSync(f, 'utf8')
const git = (cmd) => execSync(`git ${cmd}`, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESK = { width: 1440, height: 900 }
const LIVE = 'https://api.nadlanup.co.il'
const STAFF = 's118a'
const sha = (v) => createHash('sha256').update(v).digest('hex')
const FREE = 'גבעת הבדיקה'
const NOT_FOUND = 'לא מצאנו את היישוב. אפשר לכתוב אותו כאן'
const ASKED = ['קיסריה', 'עתלית', 'צור יצחק', 'כפר חב"ד', 'שער שומרון']
/** the word "אזור" on its own (not "אזורי עבודה"), or the mark of an area */
const AREA_WORD = /(^|[^א-ת])אזור([^א-ת]|$)/

// ---------------------------------------------------------------- a registry of licences that exists only here
const REGISTRY = 'http://registry.test/search'
const known = new Map()
const realFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input)
  if (url.endsWith('geo/localities.json') && !url.startsWith('http')) return new Response(read('public/geo/localities.json'), { headers: { 'content-type': 'application/json' } })
  if (!url.startsWith(REGISTRY)) return realFetch(input, init)
  const n = String(JSON.parse(new URL(url).searchParams.get('filters'))['מס רשיון'])
  return new Response(JSON.stringify({ success: true, result: { records: known.has(n) ? [{ 'מס רשיון': Number(n), 'שם המתווך': known.get(n) }] : [] } }), { headers: { 'content-type': 'application/json' } })
}

// ---------------------------------------------------------------- the server, over a database in memory
const A = { id: '118a000000000001', name: 'רון לוי', phone: '050-555-0142', email: 'ron118@example.com', license: '4455667' }
// a broker of קיסריה and of a place written by hand, for the screens that are live today
const B = { id: '118b000000000002', name: 'דנה כרמל', phone: '050-555-0143', email: 'dana118@example.com', license: '4455668' }
function makeServer() {
  const db = new DatabaseSync(':memory:')
  db.exec(read('server/schema.sql'))
  const env = {
    TEST_MODE: '1',
    SITE_URL: 'http://localhost:5240/NADLANIL-DEMO/green',
    SHARE_URL: LIVE,
    MAIL_FROM: 'test@test.local',
    MAIL_NAME: 'NadlanUP',
    REGISTRY_API: REGISTRY,
    DB: {
      prepare: (sql) => {
        const st = db.prepare(sql)
        let args = []
        const me = {
          bind: (...a) => ((args = a), me),
          all: async () => ({ results: st.all(...args) }),
          first: async () => st.get(...args) ?? null,
          run: async () => ({ meta: { changes: Number(st.run(...args).changes) } }),
        }
        return me
      },
      batch: async (list) => {
        const done = []
        for (const x of list) done.push(await x.run())
        return done
      },
    },
  }
  const works = []
  const s = { db, env, rows: (t) => db.prepare(`SELECT * FROM ${t}`).all() }
  s.fetch = async (request) => {
    const res = await worker.fetch(request, env, { waitUntil: (p) => works.push(p) })
    while (works.length) await works.shift()
    return res
  }
  s.call = async (path, { method = 'GET', body, token, origin = 'http://localhost:5240' } = {}) => {
    const headers = { ...(origin ? { origin } : {}), 'user-agent': 'Mozilla/5.0 check', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }
    const res = await s.fetch(new Request(LIVE + path, { method, headers, redirect: 'manual', ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }))
    const text = await res.text()
    let data = null
    try {
      data = JSON.parse(text)
    } catch {
      /* not JSON */
    }
    return { status: res.status, data, text }
  }
  s.calm = () => s.call('/api/test/rate', { method: 'DELETE' })
  s.signIn = async (email) => {
    await s.calm()
    await s.call('/api/login', { method: 'POST', body: { email } })
    const code = s.rows('outbox').filter((m) => m.to_email === email).at(-1)?.subject.match(/^(\d{6})/)?.[1]
    return (await s.call('/api/session', { method: 'POST', body: { email, code } })).data?.token
  }
  db.prepare("INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status) VALUES (?,?,?,?,?,'solo','','[\"חיפה\"]','','approved',?,'')").run(A.id, A.name, A.phone, A.email, A.license, Date.now())
  db.prepare("INSERT INTO members (id, name, phone, email, license, work, office_name, cities, areas, status, created_at, license_status) VALUES (?,?,?,?,?,'solo','',?,'','approved',?,'')").run(B.id, B.name, B.phone, B.email, B.license, JSON.stringify(['קיסריה', FREE]), Date.now())
  db.prepare('INSERT INTO staff (email, name, approver, created_at) VALUES (?, ?, 1, ?)').run('itzik@test.local', 'איציק', Date.now())
  db.prepare('INSERT INTO sessions (hash, member_id, staff_email, created_at, expires_at) VALUES (?, NULL, ?, ?, ?)').run(sha(STAFF), 'itzik@test.local', Date.now(), Date.now() + 864e5)
  return s
}
let serial = 0
/** a dummy broker for a sign-up: a licence the fake registry knows, a phone and an address that exist nowhere */
const person = (name) => {
  serial++
  const p = { full_name: name, license_no: String(6300000 + serial * 7), phone: `054-72${String(10000 + serial).slice(1)}0`, email: `p118n${serial}@test.local` }
  known.set(p.license_no, name)
  return p
}
const early = async (s, name, cities) => {
  const p = person(name)
  await s.calm()
  const r = await s.call('/api/early-signup', { method: 'POST', body: { ...p, cities, consent_privacy: true } })
  return { r, p, row: s.rows('community_waitlist').find((x) => x.email === p.email) }
}
const signups = async (s) => (await s.call('/api/admin/early-signups', { token: STAFF })).data.signups
const parts = {}
// ================================================================ 1. the list and the search
parts.unit = async () => {
  const dir = 'node_modules/.cache/prompt118a'
  mkdirSync(dir, { recursive: true })
  await build({
    stdin: { contents: `export * from './src/config/localities'\nexport { ALL_CITIES } from './src/config/cities'\nexport { cityCount, CITIES_FULL } from './src/config/brokerCities'`, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    define: { 'import.meta.env': '{"BASE_URL":"/","DEV":false,"PROD":true,"MODE":"test"}', __THEME__: '"green"' },
    outfile: `${dir}/site.mjs`,
    logLevel: 'silent',
  })
  const site = await import(pathToFileURL(`${dir}/site.mjs`).href + `?t=${Date.now()}`)
  const raw = JSON.parse(read('public/geo/localities.json'))
  const d = site.readLocalities(raw)
  const names = d.places.map((p) => p.name)
  const find = (q, o) => site.findPlaces(d, q, o)
  const labels = (q) => find(q).map((h) => h.value)

  // --- the file
  check('קובץ: 1,301 יישובים, וכל 202 היישובים שהיו ברשימה נמצאים בו', d.places.length === 1301 && site.ALL_CITIES.length === 202 && site.ALL_CITIES.every((c) => names.includes(c)), [d.places.length, site.ALL_CITIES.filter((c) => !names.includes(c))])
  check('קובץ: קיסריה, עתלית, צור יצחק, כפר חב"ד ושער שומרון בפנים', ASKED.every((n) => names.includes(n)), ASKED.filter((n) => !names.includes(n)))
  check('קובץ: לכל יישוב סמל יישוב, ואין סמל שמופיע פעמיים', d.places.every((p) => p.code > 0) && new Set(d.places.map((p) => p.code)).size === d.places.length)
  const size = Buffer.byteLength(read('public/geo/localities.json'))
  const zipped = gzipSync(read('public/geo/localities.json')).length
  console.log(`      localities.json: ${size} bytes, ${zipped} bytes gzip`)
  check('קובץ: קטן מ-60KB לפני דחיסה ומ-20KB אחריה', size < 60_000 && zipped < 20_000, [size, zipped])
  check('קובץ המקור (מחוץ לריפו) לא נכנס לריפו', !/missing-localities|nadlanup-specs/.test(git('ls-files') + git('ls-files --others --exclude-standard')))

  // --- the search
  check('חיפוש: קיסריה, עתלית, צור יצחק, כפר חב"ד ושער שומרון נמצאים, כל אחד ראשון בתוצאות', ASKED.every((n) => labels(n)[0] === n), ASKED.map((n) => labels(n)[0]))
  check('חיפוש: "קרית" ו"קריית", "נוה" ו"נווה" מוצאים את אותם יישובים', labels('קרית').length > 5 && JSON.stringify(labels('קרית')) === JSON.stringify(labels('קריית')) && labels('נוה').length > 5 && JSON.stringify(labels('נוה')) === JSON.stringify(labels('נווה')))
  check('חיפוש: "תל אביב יפו", "תל אביב - יפו" ו"תל-אביב" מוצאים את תל אביב; "כפר חבד" את כפר חב"ד', ['תל אביב יפו', 'תל אביב - יפו', 'תל-אביב', 'תל אביב'].every((q) => labels(q)[0] === 'תל אביב') && labels('כפר חבד')[0] === 'כפר חב"ד' && labels('כפר  חב״ד')[0] === 'כפר חב"ד')
  check('חיפוש: שמות נרדפים (מודיעין-מכבים-רעות)', labels('מודיעין-מכבים-רעות')[0] === 'מודיעין', labels('מודיעין-מכבים-רעות').slice(0, 2))
  const ram = find('רמת')
  const rank = (h) => (site.searchKey(h.label) === 'רמת' ? 0 : site.searchKey(h.label).startsWith('רמת') ? 1 : 2)
  const size2 = (h) => d.places.find((p) => p.name === h.value).people
  check('מיון: התאמה מדויקת, אחר כך תחילת שם, אחר כך שם שמכיל; בתוך כל קבוצה לפי גודל', ram.length > 10 && ram.every((h, i) => i === 0 || rank(ram[i - 1]) < rank(h) || (rank(ram[i - 1]) === rank(h) && size2(ram[i - 1]) >= size2(h))) && ram[0].value === 'רמת גן' && labels('יבנה')[0] === 'יבנה', ram.slice(0, 4).map((h) => h.value))
  check('תצוגה: "קיסריה" ו"עתלית" עם "חוף הכרמל" בשורה מתחת; עיר רגילה בלי שורה מתחת', find('קיסריה')[0].under === 'חוף הכרמל' && find('עתלית')[0].under === 'חוף הכרמל' && find('חיפה')[0].under === '')
  const councils = raw.regions
  const offered = councils.filter((c) => find(c).some((h) => h.value === c && !names.includes(c)))
  check('בלי אזורים: כל תוצאה היא יישוב, ושום מועצה אזורית לא מוצעת לבחירה ("חוף הכרמל" לא נמצא)', councils.length === 54 && offered.length === 0 && find('חוף הכרמל').every((h) => h.kind === 'place' && h.value !== 'חוף הכרמל') && ['רמת', 'גזר', 'כפר', 'עמק'].every((q) => find(q).every((h) => h.kind === 'place' && names.includes(h.value))), offered)
  check('בלי אזורים: בקוד של האתר אין סימון אזור ואין פונקציות של אזורים', !('REGION_MARK' in site) && !('isRegion' in site) && !('openAreas' in site) && !('placesOfRegion' in site))
  check('אין תוצאה: שם שאינו יישוב מחזיר רשימה ריקה (ואז מוצע טקסט חופשי)', find('קקקקק').length === 0 && find('').length === 0)
  check('טקסט חופשי באתר: שם בעברית או באנגלית עובר; קישור, טלפון, 41 תווים ותו אחד נדחים', site.freePlaceError(FREE) === '' && site.freePlaceError('Givat Test') === '' && !!site.freePlaceError('www.site.co.il') && !!site.freePlaceError('https://x.y') && !!site.freePlaceError('יישוב 050-1234567') && !!site.freePlaceError('א'.repeat(41)) && !!site.freePlaceError('א'))

  // --- the Worker's list
  check('שרת: רשימת היישובים של ה-Worker זהה לזו של האתר, אחד לאחד, ובלי אזורים', JSON.stringify(serverList.LOCALITIES) === JSON.stringify(names) && JSON.stringify(serverList.ALIASES) === JSON.stringify(Object.values(raw.alias).flat()) && JSON.stringify(Object.keys(serverList).sort()) === JSON.stringify(['ALIASES', 'LOCALITIES']) && !read('server/src/localities.js').includes('חוף הכרמל'), Object.keys(serverList))
  check('שרת: כל יישוב של האתר מוכר לשרת; שם חופשי ושם של מועצה לא', names.every((n) => serverCities.isListed(n)) && !serverCities.isListed(FREE) && !serverCities.isListed('חוף הכרמל') && serverCities.isListed('תל אביב - יפו'))
  const samples = [FREE, 'Givat Test', 'www.site.co.il', 'https://x.y', 'יישוב 050-1234567', 'א'.repeat(41), '<b>', 'a@b', 'כפר 12']
  check('שרת: כלל הטקסט החופשי זהה לזה של האתר, על אותן דוגמאות', samples.every((x) => !!serverCities.freeCityError(x) === !!site.freePlaceError(x)), samples.map((x) => [x, serverCities.freeCityError(x), site.freePlaceError(x)]))
  check('שרת: הכלל חל רק בטפסי ההרשמה. בלי הסימון free הקריאה כמו קודם (שם שאינו ברשימה לא נבדק)', !!serverCities.readBrokerCities(['www.site.co.il'], { free: true }).error && !serverCities.readBrokerCities(['www.site.co.il']).error && !!serverCities.readBrokerCities(['קיסריה', FREE], { free: true }).cities)
  const callers = ['index.js', 'waitlist.js', 'vip.js', 'community.js'].map((f) => [f, (read(`server/src/${f}`).match(/readBrokerCities\([^)]*\)/g) ?? []).filter((c) => !c.startsWith('readBrokerCities(v)') || f !== 'cities.js')])
  check('שרת: הרשמה מוקדמת, הצטרפות ו-VIP קוראים עם free; עדכון הפרופיל (community.js) בלי', callers.every(([f, calls]) => calls.length === 1 && calls[0].includes('free: true') === (f !== 'community.js')), callers)

  // --- the words
  check('נוסח: "עד 3 יישובים (נבחרו 0/3)", ובשגיאות "אפשר לבחור עד 3 יישובים"', site.cityCount(0) === 'עד 3 יישובים (נבחרו 0/3)' && site.CITIES_FULL.startsWith('אפשר לבחור עד 3 יישובים. ') && serverCities.TOO_MANY_CITIES === 'אפשר לבחור עד 3 יישובים.')
  const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const worded = ['src/components/CityFind.tsx', 'src/community/CityCombo.tsx', 'src/components/usePlaces.tsx', 'src/components/CityLimit.tsx', 'src/config/brokerCities.ts', 'src/config/localities.ts', 'server/src/cities.js', 'src/auth/EarlyPanel.tsx', 'src/auth/SignUp.tsx', 'src/community/VipInvite.tsx', 'src/community/EarlySignup.tsx'].filter((f) => AREA_WORD.test(code(f)) || /עד 3 ערים/.test(code(f)))
  check('נוסח: המילה "אזור" (לבדה) ו"עד 3 ערים" לא כתובות בקוד של החיפוש, של הטפסים ושל השרת', worded.length === 0, worded)

  // --- nothing of it in the first load
  if (existsSync('dist/assets')) {
    const js = readdirSync('dist/assets').filter((f) => f.endsWith('.js'))
    const holds = js.filter((f) => /צור יצחק|בת חפר|יד בנימין|שער שומרון/.test(read(`dist/assets/${f}`)))
    check('build: שמות היישובים החדשים לא נמצאים באף קובץ JS של האתר (נטענים רק מ-geo/localities.json)', js.length > 0 && holds.length === 0, holds)
    check('build: הקובץ geo/localities.json נמצא ב-dist, ואף דף HTML לא טוען אותו מראש', existsSync('dist/geo/localities.json') && !readdirSync('dist').filter((f) => f.endsWith('.html')).some((f) => read(`dist/${f}`).includes('localities.json')))
  } else check('build: יש תיקיית dist (להריץ npm run build:site לפני הבדיקה)', false)
  const tsFiles = (git('ls-files -- src') + git('ls-files --others --exclude-standard -- src')).split('\n').filter((f) => /\.tsx?$/.test(f) && existsSync(f))
  check('קוד: הקובץ נטען ב-fetch ולא ב-import, ורק כשמבקשים אותו', read('src/config/localities.ts').includes('fetch(`${import.meta.env.BASE_URL}geo/localities.json`)') && !tsFiles.some((f) => /^import[^\n]*localities\.json/m.test(read(f))))
  check('קוד: החיפוש המלא רק בהרשמה ובהפניה. פרופיל, בקשת קונה וטופס הנכס קוראים ל-CityFind בלי free', ['src/auth/SignUp.tsx', 'src/community/PublishPickers.tsx', 'src/pages/Crm.tsx'].every((f) => /<CityFind id="(signup|referral|crm-referral)"[^>]* free /.test(read(f))) && tsFiles.every((f) => (read(f).match(/<CityFind [^>]*>/g) ?? []).every((t) => / free /.test(t) === /id="(signup|referral|crm-referral)"/.test(t))), tsFiles.flatMap((f) => (read(f).match(/<CityFind [^>]{0,60}/g) ?? []).map((t) => [f, t])))

  // --- nothing of prompts 114 and 115 on this branch
  const changed = [...new Set((git('diff --name-only origin/main') + git('ls-files --others --exclude-standard')).split('\n').filter(Boolean))].filter((f) => f !== 'tsconfig.tsbuildinfo')
  const forbidden = changed.filter((f) => /^src\/match\/|^src\/green\/|^server\/migrations\/|^server\/schema\.sql$|^server\/src\/(crm|community)\.js$|matchReady|FloorLift|NewClient|Yad2Import|PropertyPage/.test(f))
  check('ענף: שום קובץ של טופס הנכס, של crm.js, של הפוסטים בשרת, של src/match או של מיגרציה לא השתנה מול origin/main', forbidden.length === 0, forbidden)
  const from114 = ['src/config/matchReady.ts', 'server/migrations/0012_floor_elevator.sql'].filter((f) => existsSync(f)).concat(tsFiles.filter((f) => /FloorLift|hoodCanon|matchReady/.test(read(f))))
  check('ענף: אין בו matchReady, FloorLift, hoodCanon או מיגרציה 0012', from114.length === 0, from114)
  console.log('      קבצים שהשתנו מול origin/main: ' + changed.join(', '))
}

// ================================================================ 2. the server
parts.server = async () => {
  const s = makeServer()
  const leads = JSON.stringify(s.rows('leads'))
  const kes = await early(s, 'מתווך מקיסריה', ['קיסריה'])
  const atl = await early(s, 'מתווכת מעתלית', ['עתלית', 'צור יצחק', 'כפר חב"ד'])
  check('הרשמה מוקדמת: מתווך מקיסריה ומתווכת מעתלית, צור יצחק וכפר חב"ד נרשמים', kes.r.status < 300 && atl.r.status < 300 && JSON.parse(kes.row.cities_json)[0] === 'קיסריה' && JSON.stringify(JSON.parse(atl.row.cities_json)) === JSON.stringify(['עתלית', 'צור יצחק', 'כפר חב"ד']), [kes.r.status, kes.r.data, atl.r.status])
  const free = await early(s, 'מתווך מיישוב חדש', [FREE, 'שער שומרון'])
  check('הרשמה מוקדמת: יישוב בכתיבה חופשית נשמר כמו שנכתב', free.r.status < 300 && JSON.parse(free.row.cities_json)[0] === FREE, [free.r.status, free.r.data])
  const adm = await signups(s)
  const seen = (email) => adm.find((x) => x.email === email)
  check('ניהול: הנרשמים מופיעים עם היישוב הנכון, ורק היישוב החופשי מסומן "לא מהרשימה"', seen(kes.p.email).cities[0] === 'קיסריה' && seen(kes.p.email).cities_unlisted.length === 0 && seen(atl.p.email).cities_unlisted.length === 0 && JSON.stringify(seen(free.p.email).cities_unlisted) === JSON.stringify([FREE]), [seen(free.p.email).cities_unlisted])
  const bad = []
  for (const name of ['www.site.co.il', 'https://x.y/z', 'יישוב 050-1234567', 'התקשרו 0521234567', '<script>', 'a@b.com']) bad.push([name, (await early(s, 'ניסיון', [name])).r])
  check('הרשמה מוקדמת: שם עם קישור או עם מספר טלפון נדחה (400) ולא נשמר', bad.every(([, r]) => r.status === 400 && r.data.fields?.cities) && s.rows('community_waitlist').length === 3, bad.map(([n, r]) => [n, r.status]))
  check('הרשמה מוקדמת: שם של 41 תווים נדחה, ו-40 תווים מתקבל', (await early(s, 'ניסיון', ['א'.repeat(41)])).r.status === 400 && (await early(s, 'ארבעים תווים', ['א'.repeat(20) + ' ' + 'ב'.repeat(19)])).r.status < 300)
  const four = await early(s, 'ארבעה יישובים', ['חיפה', 'עתלית', 'קיסריה', 'נשר'])
  check('הרשמה מוקדמת: יישוב רביעי נדחה עם "אפשר לבחור עד 3 יישובים."', four.r.status === 400 && four.r.data.fields?.cities === 'אפשר לבחור עד 3 יישובים.' && (await early(s, 'בלי עיר', [])).r.status === 400, four.r.data)
  check('ההרשמה נשמרת רק בטבלאות הקהילה: טבלת leads לא השתנתה, ואף חבר לא נוסף', JSON.stringify(s.rows('leads')) === leads && s.rows('members').length === 2)

  // --- the request to join
  const reg = async (cities, name = 'מצטרף חדש') => {
    const p = person(name)
    await s.calm()
    const r = await s.call('/api/register', { method: 'POST', body: { name: p.full_name, phone: p.phone, email: p.email, license: p.license_no, work: 'solo', office_name: '', cities, areas: '' } })
    return { r, p, row: s.rows('members').find((m) => m.email === p.email) }
  }
  const j1 = await reg(['קיסריה'])
  const j2 = await reg(['עתלית', FREE])
  const j3 = await reg(['www.site.co.il'])
  const j4 = await reg(['יישוב 0521234567'])
  check('הצטרפות: מתווך מקיסריה ויישוב חופשי מתקבלים; קישור וטלפון נדחים', j1.r.status < 300 && JSON.parse(j1.row.cities)[0] === 'קיסריה' && j2.r.status < 300 && JSON.stringify(JSON.parse(j2.row.cities)) === JSON.stringify(['עתלית', FREE]) && j3.r.status === 400 && !j3.row && j4.r.status === 400 && !j4.row, [j1.r.status, j1.r.data, j2.r.status, j3.r.status, j4.r.status])
  const members = (await s.call('/api/admin/members', { token: STAFF })).data
  const ml = (members.members ?? members.pending ?? Object.values(members).flat()).filter((m) => m && m.email)
  check('ניהול: המצטרפים מופיעים עם היישוב הנכון, והיישוב החופשי מסומן', ml.find((m) => m.email === j1.p.email)?.cities[0] === 'קיסריה' && JSON.stringify(ml.find((m) => m.email === j2.p.email)?.cities_unlisted) === JSON.stringify([FREE]) && ml.find((m) => m.email === j1.p.email).cities_unlisted.length === 0, ml.map((m) => [m.cities, m.cities_unlisted]))

  // --- the VIP invitation
  const inv = await s.call(`/api/admin/early-signups/${kes.row.id}/vip-invite`, { method: 'POST', token: STAFF, body: {} })
  const key = new URL(inv.data.link).searchParams.get('t')
  const look = await s.call('/api/vip-invite/lookup', { method: 'POST', body: { token: key } })
  const acc = (cities) => s.call('/api/vip-invite/accept', { method: 'POST', body: { token: key, name: kes.p.full_name, phone: kes.p.phone, cities, work: 'solo', office_name: '', accept_terms: true } })
  const v0 = await acc(['https://x.y'])
  const v1 = await acc(['קיסריה', 'עתלית', FREE])
  const vm = s.rows('members').find((m) => m.email === kes.p.email)
  check('הזמנת VIP: הדף מקבל את "קיסריה" מההרשמה, והמתווך נכנס עם קיסריה, עתלית ויישוב חופשי; קישור נדחה', look.data.cities[0] === 'קיסריה' && v0.status === 400 && v1.status === 200 && JSON.stringify(JSON.parse(vm.cities)) === JSON.stringify(['קיסריה', 'עתלית', FREE]), [look.data, v0.status, v1.status, v1.data])

  // --- a referral, as the Worker of origin/main reads it (no change there)
  const token = await s.signIn(A.email)
  const post = (body) => s.call('/api/community/posts', { method: 'POST', token, body })
  const r1 = await post({ topic: 'referrals', body: 'קונה שמחפש בקיסריה', city: 'קיסריה' })
  const r2 = await post({ topic: 'referrals', body: 'קונה שמחפש ביישוב חדש', city: FREE })
  check('הפניה: הפניה לקיסריה ולהיישוב החופשי נשמרות בשרת', r1.status === 201 && r1.data.post.city === 'קיסריה' && r2.status === 201 && r2.data.post.city === FREE, [r1.status, r1.data, r2.status])

  // --- the screens that are live today: a broker of קיסריה and of a place written by hand
  const tb = await s.signIn(B.email)
  const g = await s.call('/api/community/profile', { token: tb })
  const p1 = await s.call('/api/community/profile', { method: 'PATCH', token: tb, body: { tagline: 'מתווך בקיסריה' } })
  const p2 = await s.call('/api/community/profile', { method: 'PATCH', token: tb, body: { cities: ['קיסריה', FREE, 'עתלית'] } })
  check('פרופיל קיים: מתווך מקיסריה ומיישוב חופשי נכנס, הפרופיל נטען עם שני היישובים, ועדכון בלי ערים לא מאבד אותם', !!tb && g.status === 200 && JSON.stringify(g.data.profile.cities) === JSON.stringify(['קיסריה', FREE]) && p1.status === 200 && JSON.stringify(p1.data.profile.cities) === JSON.stringify(['קיסריה', FREE]), [g.status, g.data, p1.status, p1.data])
  check('פרופיל קיים: שמירת הערים מהפרופיל מקבלת את קיסריה, את היישוב החופשי ואת עתלית', p2.status === 200 && JSON.stringify(p2.data.profile.cities) === JSON.stringify(['קיסריה', FREE, 'עתלית']), [p2.status, p2.data])
  const feed = await s.call(`/api/community/posts?limit=50&cities=${encodeURIComponent('קיסריה')}`, { token: tb })
  check('פיד קיים: מתווך מקיסריה מקבל את הפוסט מקיסריה', feed.status === 200 && feed.data.posts.some((p) => p.city === 'קיסריה'), [feed.status])

  // --- what was kept before stays as it was
  const old = await early(s, 'נרשם ותיק', ['תל אביב - יפו', 'קרית אונו', 'חיפה'])
  check('נתונים ישנים: "תל אביב - יפו" ו"קרית אונו" נשמרים כמו שנכתבו ואינם מסומנים', old.r.status < 300 && JSON.stringify(JSON.parse(old.row.cities_json)) === JSON.stringify(['תל אביב - יפו', 'קרית אונו', 'חיפה']) && (await signups(s)).find((x) => x.email === old.p.email).cities_unlisted.length === 0)
  check('בלי מיגרציה: אין קובץ מיגרציה חדש, ו-schema.sql זהה ל-origin/main', (git('diff --name-only origin/main -- server/migrations server/schema.sql') + git('ls-files --others --exclude-standard -- server/migrations')).trim() === '')
}

// ================================================================ 3. the screens
function addScreens() {
  let marked = []
  async function device(s, { who = 'nobody', vp, mode, token, me = A, cities = ['חיפה'] }) {
    const ctx = await browser.createBrowserContext()
    const page = await ctx.newPage()
    await page.setViewport(vp)
    page.errors = []
    page.asked = []
    page.on('pageerror', (e) => page.errors.push(String(e).slice(0, 250)))
    await page.setRequestInterception(true)
    page.on('request', async (req) => {
      page.asked.push(req.url())
      const to = req.url().startsWith(LIVE) ? req.url() : req.url().startsWith('http://localhost:8787') ? LIVE + req.url().slice('http://localhost:8787'.length) : ''
      if (!to) return req.continue().catch(() => {})
      const body = req.postData()
      const r = await s.fetch(new Request(to, { method: req.method(), headers: req.headers(), ...(body ? { body } : {}) }))
      return req.respond({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) }).catch(() => {})
    })
    await page.evaluateOnNewDocument((o) => {
      if (o.who === 'staff') localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: o.staff, member: null, staff: { name: 'איציק', email: 'itzik@test.local', approver: true } }))
      if (o.who === 'broker') {
        localStorage.setItem('nadlanup-session-v1', JSON.stringify({ token: o.token, member: o.me, staff: null }))
        localStorage.setItem('nadlanup-member-v1', 'community')
      }
      localStorage.setItem('nadlanup-mode-v1', JSON.stringify({ mode: o.mode, until: 4e12 }))
    }, { who, mode, staff: STAFF, token, me: { ...me, work: 'solo', office_name: '', cities, areas: '', status: 'approved', license_status: '', registry_name: '' } })
    page.go = async (path, ms = 1200) => {
      await page.goto(green + path, { waitUntil: 'domcontentloaded', timeout: 60000 })
      await page.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 40000 })
      await wait(ms)
    }
    page.sideways = () =>
      page.evaluate(() => {
        const modal = document.querySelector('.modal')
        return Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, modal ? modal.scrollWidth - modal.clientWidth : 0)
      })
    page.tap = async (sel, ms = 250) => {
      await page.waitForSelector(sel, { visible: true, timeout: 10000 })
      await page.$eval(sel, (e) => e.click())
      await wait(ms)
    }
    page.fill = async (sel, text) => {
      await page.waitForSelector(sel, { visible: true, timeout: 10000 })
      // the field is emptied only when it holds something: Backspace in an empty search of cities takes the last picked city off
      const full = await page.$eval(sel, (e) => (e.scrollIntoView({ block: 'center' }), e.focus(), e.select?.(), e.value.length > 0))
      if (full) await page.keyboard.press('Backspace')
      if (text) await page.type(sel, text)
      await wait(250)
    }
    page.has = (sel) => page.$(sel).then(Boolean)
    page.words = (sel = 'body') => page.$eval(sel, (e) => e.innerText).catch(() => '')
    page.shot = async (name, sel) => {
      for (let i = 0; sel && i < 2; i++) {
        await page.$eval(sel, (e) => e.scrollIntoView({ block: 'center' })).catch(() => {})
        await wait(300)
      }
      await page.screenshot({ path: `${out}/${name}.png` })
    }
    /** the rows a search shows right now: what is kept, what is written, the small line under it, and the mark of an area */
    page.hits = (root, row) =>
      page.evaluate(
        (root, row) =>
          [...document.querySelectorAll(`${root} ${row}`)].map((e) => ({
            value: e.dataset.cityHit ?? e.dataset.city,
            kind: e.dataset.kind,
            under: e.querySelector('[data-under]')?.textContent.trim() ?? '',
            area: e.querySelector('[data-area]')?.textContent.trim() ?? '',
            text: e.innerText.replace(/\s+/g, ' ').trim(),
          })),
        root,
        row,
      )
    // no area anywhere: a screen is read before it closes. "אזור" is also a city of Israel, so the word is looked for in
    // the words of the forms (labels, notes, tags), and the marks of an area are looked for in the whole page
    page.done = async (name) => {
      const got = await page.evaluate(() => ({
        text: document.body.innerText,
        marks: document.querySelectorAll('[data-area], .cc-area, .cf-area, .pn-area, [data-region]').length,
        forms: [...document.querySelectorAll('label, legend, [data-city-count], .cm-note, [data-city-tag], [data-picked-city], .fp, .ke-field, .vip-field')].map((e) => e.innerText).join(' | '),
      }))
      if (got.text.includes('(אזור)')) marked.push([name, '(אזור)'])
      if (got.marks) marked.push([name, 'תג של אזור'])
      const m = AREA_WORD.exec(got.forms)
      if (m) marked.push([name, got.forms.slice(Math.max(0, m.index - 40), m.index + 20)])
      await ctx.close().catch(() => {})
    }
    return page
  }
  /** types into a search and waits until its rows hold `want` (the list of places is fetched on the first use) */
  const search = async (page, input, root, row, typed, want) => {
    await page.fill(input, typed)
    await until(async () => (want ? (await page.hits(root, row)).some((h) => h.value === want) : true), 8000)
    return page.hits(root, row)
  }
  for (const [tag, vp, mode] of [['390-day', PHONE, 'day'], ['390-night', PHONE, 'night'], ['1440-day', DESK, 'day'], ['1440-night', DESK, 'night']])
    parts[tag] = async () => {
      const T = (t) => `${tag}: ${t}`
      const s = makeServer()
      const CC = ['[data-f="cities"]', '[data-city-list]', '[data-city]']
      marked = []

      // ============================================================ the early sign-up, from end to end
      const page = await device(s, { vp, mode })
      await page.go('/kehila/early')
      const asksBefore = page.asked.filter((u) => u.includes('localities.json')).length
      const count = await page.words('[data-form="early"] [data-city-count]')
      check(T('נוסח: "עד 3 יישובים (נבחרו 0/3)" ליד אזורי העבודה'), count === 'עד 3 יישובים (נבחרו 0/3)' && !(await page.words('[data-form="early"]')).includes('עד 3 ערים'), count)
      await page.tap(CC[0], 300)
      const k = await search(page, ...CC, 'קיסריה', 'קיסריה')
      check(T('הרשמה מוקדמת: קובץ היישובים לא נטען עם הדף, רק כשפותחים את החיפוש'), asksBefore === 0 && page.asked.filter((u) => u.includes('geo/localities.json')).length === 1, [asksBefore, page.asked.filter((u) => u.includes('localities.json')).length])
      check(T('הרשמה מוקדמת: חיפוש "קיסריה" מוצא את קיסריה, ראשונה, עם "חוף הכרמל" בשורה קטנה מתחת'), k[0]?.value === 'קיסריה' && k[0].under === 'חוף הכרמל', k.slice(0, 3))
      const strip = await page.evaluate(() => getComputedStyle(document.querySelector('.ke-check')).visibility)
      check(T('מתחת לרשימת התוצאות לא מציץ פס של השורה שמתחתיה (שורת האישור לא מצוירת כשהרשימה פתוחה)'), strip === 'hidden', strip)
      await wait(400)
      await page.shot(`${tag}-1-early-kesaria`, '[data-city-list]')
      const look = await page.evaluate(() => {
        const row = document.querySelector('[data-city-list] [data-city="קיסריה"]')
        const under = row.querySelector('[data-under]')
        const name = row.querySelector('.cc-name span')
        return { below: under.getBoundingClientRect().top >= name.getBoundingClientRect().bottom - 2, small: parseFloat(getComputedStyle(under).fontSize) < parseFloat(getComputedStyle(name).fontSize), h: Math.round(row.getBoundingClientRect().height) }
      })
      check(T('תצוגה: שם המועצה מתחת לשם היישוב, באות קטנה יותר, בשורה של 44px לפחות'), look.below && look.small && look.h >= 44, look)
      await page.tap('[data-city-list] [data-city="קיסריה"]')
      const firsts = []
      for (const n of ASKED.slice(1)) firsts.push((await search(page, ...CC, n, n))[0]?.value)
      check(T('הרשמה מוקדמת: גם עתלית, צור יצחק, כפר חב"ד ושער שומרון נמצאים בחיפוש, כל אחד ראשון'), JSON.stringify(firsts) === JSON.stringify(ASKED.slice(1)), firsts)
      // a regional council is not offered: the search finds no such row
      await page.fill(CC[0], 'חוף הכרמל')
      await page.waitForSelector('[data-city-list] [data-free-place]', { visible: true, timeout: 8000 }).catch(() => {})
      const council = await page.evaluate(() => ({ rows: [...document.querySelectorAll('[data-city-list] [data-city]')].map((e) => e.dataset.city), marks: document.querySelectorAll('[data-area], .cc-area, .cf-area, .pn-area').length }))
      check(T('בלי אזורים: "חוף הכרמל" לא מוצע לבחירה, ואין תג של אזור'), council.rows.length === 0 && council.marks === 0, council)
      // nothing found: the place is written by hand
      await page.fill(CC[0], 'קקקקק')
      await page.waitForSelector('[data-city-list] [data-free-place]', { visible: true, timeout: 8000 })
      await wait(300)
      const nf = await page.evaluate(() => ({ say: document.querySelector('[data-free-place] .fp-say')?.innerText.trim(), start: document.querySelector('[data-f="free-place"]')?.value, h: Math.round(document.querySelector('[data-f="free-place"]').getBoundingClientRect().height), btn: Math.round(document.querySelector('[data-act="add-free-place"]').getBoundingClientRect().height) }))
      check(T('אין תוצאה: "לא מצאנו את היישוב. אפשר לכתוב אותו כאן" עם שדה טקסט חופשי שמתחיל במה שהוקלד'), nf.say === NOT_FOUND && nf.start === 'קקקקק' && nf.h >= 44 && nf.btn >= 44, nf)
      const solid = await page.evaluate(() => {
        const alpha = (el) => {
          const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g)
          return m.length < 4 ? 1 : Number(m[3])
        }
        const list = document.querySelector('[data-city-list]')
        const box = list.getBoundingClientRect()
        const go = document.querySelector('[data-act="send"]').getBoundingClientRect()
        const over = []
        for (let y = Math.max(box.top, go.top) + 3; y < Math.min(box.bottom, go.bottom) - 2; y += 8) over.push(list.contains(document.elementFromPoint(box.left + box.width / 2, y)))
        const add = getComputedStyle(document.querySelector('[data-act="add-free-place"]'))
        return { list: alpha(list), input: alpha(document.querySelector('[data-f="free-place"]')), over, add: add.backgroundColor, addText: add.color, z: Number(getComputedStyle(list).zIndex) }
      })
      check(T('"לא מצאנו את היישוב": החלון אטום (גם שדה הכתיבה), מעל התוכן, ומה שמתחתיו לא נראה דרכו'), solid.list === 1 && solid.input === 1 && solid.over.every(Boolean) && solid.z >= 30, solid)
      check(T('"לא מצאנו את היישוב": כפתור "הוספה" ירוק, עם כתב לבן'), solid.add === 'rgb(11, 125, 80)' && solid.addText === 'rgb(255, 255, 255)', solid)
      await page.shot(`${tag}-2-not-found`, '[data-free-place]')
      await page.fill('[data-f="free-place"]', 'www.site.co.il')
      await page.tap('[data-act="add-free-place"]')
      const refused = await page.words('[data-err="free-place"]')
      await page.fill('[data-f="free-place"]', 'יישוב 0521234567')
      await page.tap('[data-act="add-free-place"]')
      const refused2 = await page.words('[data-err="free-place"]')
      check(T('טקסט חופשי: קישור ומספר טלפון לא מתקבלים, עם הודעה ליד השדה'), /בלי קישורים/.test(refused) && /בלי מספרי טלפון/.test(refused2) && (await page.$$eval('[data-city-tag]', (l) => l.length)) === 1, [refused, refused2])
      await page.fill('[data-f="free-place"]', FREE)
      await page.keyboard.press('Enter')
      await wait(400)
      const tags2 = await page.evaluate(() => [...document.querySelectorAll('[data-city-tag]')].map((e) => [e.dataset.cityTag, e.querySelector('[data-off-list]')?.textContent.trim() ?? '']))
      check(T('טקסט חופשי: השם נשמר כמו שנכתב, כתג עם הסימון "יישוב לא מהרשימה"; קיסריה בלי סימון'), JSON.stringify(tags2) === JSON.stringify([['קיסריה', ''], [FREE, 'יישוב לא מהרשימה']]), tags2)
      const p1 = person('מתווך מקיסריה')
      await page.fill('[data-f="full_name"]', p1.full_name)
      await page.fill('[data-f="license_no"]', p1.license_no)
      await page.fill('[data-f="phone"]', p1.phone)
      await page.fill('[data-f="email"]', p1.email)
      await page.mouse.click(4, 4)
      const backNow = await until(() => page.evaluate(() => !document.querySelector('[data-city-list]') && getComputedStyle(document.querySelector('.ke-check')).visibility === 'visible'), 4000)
      check(T('כשהרשימה נסגרת שורת האישור חוזרת'), !!backNow)
      await page.evaluate(() => document.querySelector('[data-f="consent"]').click())
      await wait(200)
      await page.tap('[data-act="send"]')
      const row1 = await until(() => s.rows('community_waitlist').find((r) => r.email === p1.email), 10000)
      check(T('הרשמה מוקדמת מקצה לקצה: מתווך מקיסריה נרשם, והשרת שמר קיסריה ואת היישוב החופשי'), !!row1 && JSON.stringify(JSON.parse(row1.cities_json)) === JSON.stringify(['קיסריה', FREE]), [row1?.cities_json, await page.words('[data-fail]')])
      check(T('ההרשמה המוקדמת נשמרה רק ב-community_waitlist (לא ב-leads ולא ב-members)'), s.rows('leads').length === 0 && s.rows('members').length === 2, [s.rows('leads').length, s.rows('members').length])
      check(T('הרשמה מוקדמת: בלי שגיאות בדף ובלי גלילה לצדדים'), page.errors.length === 0 && (await page.sideways()) <= 0, page.errors)
      await page.done('הרשמה מוקדמת')

      // ============================================================ the staff screen
      const admin = await device(s, { who: 'staff', vp, mode })
      await admin.go('/kehila/admin#early', 1200)
      await admin.waitForSelector(`li.es-card[data-signup="${row1.id}"]`, { timeout: 15000 })
      const card = await admin.evaluate((a) => {
        const li = document.querySelector(`li.es-card[data-signup="${a}"]`)
        return { cities: [...li.querySelectorAll('[data-cities] li')].map((e) => e.firstChild.textContent.trim()), off: [...li.querySelectorAll('[data-off-list]')].map((e) => [e.dataset.offList, e.textContent.trim()]) }
      }, row1.id)
      check(T('ניהול: הנרשם מופיע עם קיסריה ועם היישוב החופשי, ורק החופשי מסומן "יישוב לא מהרשימה"'), JSON.stringify(card.cities) === JSON.stringify(['קיסריה', FREE]) && JSON.stringify(card.off) === JSON.stringify([[FREE, 'יישוב לא מהרשימה']]), card)
      await admin.shot(`${tag}-3-admin-off-list`, `li.es-card[data-signup="${row1.id}"] [data-off-list]`)
      check(T('ניהול: בלי שגיאות בדף ובלי גלילה לצדדים'), admin.errors.length === 0 && (await admin.sideways()) <= 0, admin.errors)

      // ============================================================ the VIP invitation
      const inv = await s.call(`/api/admin/early-signups/${row1.id}/vip-invite`, { method: 'POST', token: STAFF, body: {} })
      await admin.done('ניהול, הרשמה מוקדמת')
      const vip = await device(s, { vp, mode })
      await vip.go(`/kehila/vip?t=${new URL(inv.data.link).searchParams.get('t')}`, 600)
      await vip.waitForSelector('[data-act="vip-enter"]', { visible: true, timeout: 15000 })
      const v0 = await vip.$$eval('[data-city-tag]', (es) => es.map((e) => e.dataset.cityTag))
      await vip.tap(CC[0], 300)
      const va = await search(vip, ...CC, 'עתלית', 'עתלית')
      await vip.tap('[data-city-list] [data-city="עתלית"]')
      const v1 = await vip.$$eval('[data-city-tag]', (es) => es.map((e) => e.dataset.cityTag))
      check(T('הזמנת VIP: הדף נפתח עם קיסריה והיישוב החופשי מההרשמה, ומוסיפים את עתלית (עם "חוף הכרמל" מתחת)'), JSON.stringify(v0) === JSON.stringify(['קיסריה', FREE]) && va[0]?.under === 'חוף הכרמל' && JSON.stringify(v1) === JSON.stringify(['קיסריה', FREE, 'עתלית']), [v0, v1])
      await vip.keyboard.press('Escape')
      await vip.tap('[data-work="solo"]')
      await vip.tap('.vip-agree input')
      await vip.tap('[data-act="vip-enter"]')
      const vm = await until(() => s.rows('members').find((m) => m.email === p1.email), 10000)
      check(T('הזמנת VIP מקצה לקצה: המתווך מקיסריה נכנס לקהילה עם קיסריה, היישוב החופשי ועתלית'), !!vm && JSON.stringify(JSON.parse(vm.cities)) === JSON.stringify(['קיסריה', FREE, 'עתלית']), [vm?.cities, await vip.words('[data-fail]')])
      check(T('הזמנת VIP: בלי שגיאות בדף ובלי גלילה לצדדים'), vip.errors.length === 0 && (await vip.sideways()) <= 0, vip.errors)
      await vip.done('הזמנת VIP')

      // ============================================================ the request to join
      const join = await device(s, { vp, mode })
      await join.go('/kehila/join')
      const SF = ['[data-city-find="signup"] [data-f="city-find-all"]', '[data-city-find="signup"]', '[data-city-hit]']
      await join.waitForSelector(SF[0], { timeout: 15000 })
      const quick = await join.$$eval('.au-cities [data-city]', (l) => l.length).catch(() => 0)
      const jk = await search(join, ...SF, 'קיסריה', 'קיסריה')
      await join.tap('[data-city-find="signup"] [data-city-hit="קיסריה"]')
      await join.fill(SF[0], 'חוף הכרמל')
      const jfree = await join.waitForSelector('[data-city-find="signup"] [data-free-place]', { visible: true, timeout: 8000 }).then(() => true, () => false)
      const jrows = await join.hits(SF[1], SF[2])
      check(T('הצטרפות: כפתורי הבחירה המהירה נשארו, "קיסריה" עם המועצה מתחת, "חוף הכרמל" לא מוצע, ו"לא מצאנו את היישוב" עם טקסט חופשי'), quick > 3 && jk[0]?.value === 'קיסריה' && jk[0].under === 'חוף הכרמל' && jrows.length === 0 && jfree, [quick, jk.slice(0, 2), jrows, jfree])
      await join.fill('[data-city-find="signup"] [data-f="free-place"]', FREE)
      await join.tap('[data-city-find="signup"] [data-act="add-free-place"]')
      const jcount = await join.words('[data-city-count]')
      const jp = person('מצטרף מקיסריה')
      await join.fill('[data-f="name"]', jp.full_name)
      await join.fill('[data-f="phone"]', jp.phone)
      await join.fill('[data-f="email"]', jp.email)
      await join.fill('[data-f="license"]', jp.license_no)
      await join.tap('.au-choice [data-v="solo"]')
      await join.tap('[data-act="register"]')
      const jm = await until(() => s.rows('members').find((m) => m.email === jp.email), 10000)
      check(T('הצטרפות מקצה לקצה: מתווך מקיסריה שולח בקשה, והשרת שמר קיסריה ואת היישוב החופשי'), !!jm && JSON.stringify(JSON.parse(jm.cities)) === JSON.stringify(['קיסריה', FREE]) && jcount === 'עד 3 יישובים (נבחרו 2/3)', [jm?.cities, jcount, (await join.words('form')).slice(-300)])
      check(T('הצטרפות: בלי שגיאות בדף ובלי גלילה לצדדים'), join.errors.length === 0 && (await join.sideways()) <= 0, join.errors)
      await join.done('הצטרפות')
      const pend = await device(s, { who: 'staff', vp, mode })
      await pend.go('/kehila/admin', 1500)
      const seen = await until(async () => (await pend.words('body')).includes(jp.full_name) && (await pend.words('body')), 10000)
      check(T('ניהול: בקשת ההצטרפות מופיעה עם קיסריה, ועם הסימון של יישוב לא מהרשימה'), !!seen && seen.includes('קיסריה') && seen.includes(FREE) && seen.includes('יישוב לא מהרשימה'), String(seen).slice(0, 300))
      await pend.done('ניהול, בקשות הצטרפות')

      // ============================================================ a referral
      const token = await s.signIn(A.email)
      const feed = await device(s, { who: 'broker', vp, mode, token })
      await feed.go('/app/community', 2200)
      await feed.tap('[data-act="share"]', 500)
      await feed.tap('[data-intent="referral"]', 700)
      const RF = ['[data-city-find="referral"] [data-f="city-find-all"]', '[data-city-find="referral"]', '[data-city-hit]']
      await feed.waitForSelector(RF[0], { visible: true, timeout: 10000 })
      const picks = await feed.$$eval('.rf-picks .rf-pick[data-city]', (l) => l.length)
      await feed.fill(RF[0], 'קקקקק')
      const rfree = await feed.waitForSelector('[data-city-find="referral"] [data-free-place]', { visible: true, timeout: 8000 }).then(() => true, () => false)
      const rk = await search(feed, ...RF, 'קיסריה', 'קיסריה')
      check(T('הפניה: כפתורי הבחירה המהירה נשארו, "קיסריה" עם המועצה מתחת, ו"לא מצאנו את היישוב" עם טקסט חופשי'), picks > 3 && rk[0]?.value === 'קיסריה' && rk[0].under === 'חוף הכרמל' && rfree, [picks, rk.slice(0, 2), rfree])
      await feed.tap('[data-city-find="referral"] [data-city-hit="קיסריה"]')
      await feed.tap('[data-side="buyer"]')
      await feed.tap('[data-act="send-referral"]', 600)
      const rp = await until(() => s.rows('community_posts').find((p) => p.topic === 'referrals' && p.city === 'קיסריה'), 10000)
      check(T('הפניה מקצה לקצה: הפניה לקיסריה פורסמה ונשמרה בשרת'), !!rp, [s.rows('community_posts').map((p) => [p.topic, p.city]), (await feed.words('.rf')).slice(-200)])
      check(T('הפניה: בלי שגיאות בדף'), feed.errors.length === 0, feed.errors)
      await feed.done('הפניה')

      // ============================================================ the screens that are live today, for a broker of קיסריה
      const tb = await s.signIn(B.email)
      const mine = await device(s, { who: 'broker', vp, mode, token: tb, me: B, cities: ['קיסריה', FREE] })
      await mine.go('/app/community', 2200)
      const posts = await until(async () => (await mine.words('body')).includes('קיסריה'), 10000)
      check(T('/app קיים: מתווך מקיסריה נכנס לפיד בלי שגיאה, ורואה את ההפניה לקיסריה'), !!posts && mine.errors.length === 0, [mine.errors, (await mine.words('body')).slice(0, 200)])
      // the way in on a phone is the account menu of the top bar; on a computer, the card at the side of the feed
      if (vp === PHONE) (await mine.tap('[data-act="open-profile"]', 600), await mine.tap('[data-act="edit-profile"]', 900))
      else await mine.tap('[data-act="me-edit"]', 900)
      await mine.waitForSelector('[data-profile-edit]', { timeout: 8000 })
      const kept = await until(async () => {
        const l = await mine.$$eval('[data-profile-edit] [data-picked-city]', (es) => es.map((e) => e.dataset.pickedCity))
        return l.length === 2 && l
      }, 8000)
      check(T('עריכת פרופיל קיימת: שני היישובים (קיסריה והיישוב החופשי) מוצגים כתגים, אף אחד לא אבד'), JSON.stringify(kept) === JSON.stringify(['קיסריה', FREE]), kept)
      await mine.fill('[data-profile-edit] [data-f="tagline"]', 'מתווך בקיסריה')
      await mine.tap('[data-profile-edit] [data-act="save-profile"]', 900)
      const prof = await until(() => s.rows('member_profiles').find((r) => r.member_id === B.id && r.tagline === 'מתווך בקיסריה'), 10000)
      const still = JSON.parse(s.rows('members').find((m) => m.id === B.id).cities)
      check(T('עריכת פרופיל קיימת: שמירה מהמסך עוברת, והיישובים נשארים קיסריה והיישוב החופשי'), !!prof && JSON.stringify(still) === JSON.stringify(['קיסריה', FREE]) && (!prof.cities_json || ['[]', JSON.stringify(['קיסריה', FREE])].includes(prof.cities_json)), [prof?.cities_json, still, (await mine.words('[data-profile-edit]')).slice(-200)])
      check(T('מסכים קיימים: בלי שגיאות בדף'), mine.errors.length === 0, mine.errors)
      await mine.done('פיד ועריכת פרופיל')

      check(T('"אזור" לא מופיע בשום מסך שנבדק: בלי "(אזור)", בלי תג של אזור, ובלי המילה בטקסט של הטפסים'), marked.length === 0, marked)
    }
}
const screens = chosen.some((p) => /^\d/.test(p))
if (screens) {
  browser = await puppeteer.launch({ executablePath: CHROME_PATH, headless: true, args: ['--no-sandbox', '--hide-scrollbars'] })
  addScreens()
  // the dev server may still be cold after a build: one page is opened before anything is measured
  const first = await browser.newPage()
  await first.goto(green + '/kehila/early', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await first.waitForFunction(() => document.querySelector('#root')?.innerText.trim().length > 20, { timeout: 90000 })
  await first.close()
}
await Promise.all(
  [['unit', 'server'], ['390-day'], ['390-night'], ['1440-day'], ['1440-night']].map(async (lane) => {
    for (const p of lane.filter((x) => chosen.includes(x))) {
      const from = Date.now()
      try {
        await parts[p]()
      } catch (e) {
        failed++
        console.log(`FAIL  the part "${p}" stopped: ` + String(e?.stack ?? e).slice(0, 700))
      }
      console.log(`--- ${p}: ${Math.round((Date.now() - from) / 1000)}s`)
    }
  }),
)
if (browser) await closeSafely(browser)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)

