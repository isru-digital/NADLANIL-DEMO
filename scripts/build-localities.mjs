// פרומפט 118: בונה את קובץ היישובים האחד של האתר ושל השרת, כדי שכל מתווך בישראל ימצא את היישוב שלו.
// מה נכנס: 202 הערים והמועצות המקומיות שכבר ברשימה (src/config/cities-il.json), כל היישובים שבמועצות אזוריות,
// המועצה המקומית שער שומרון, ו-54 המועצות האזוריות כ"אזור". 30 השורות "ללא שיוך מוניציפלי" לא נכנסות.
// מקורות, פתוחים, בלי גרידה:
//   1. קובץ היישובים החסרים (מחוץ לריפו, לא נכנס לקומיט). הנתיב שלו ניתן כפרמטר או ב-LOCALITIES_CSV.
//   2. "רשימת יישובים" ו"תושבים ביישובים" של רשות האוכלוסין ב-data.gov.il: סמל היישוב והאוכלוסייה של 202 הקיימים.
// כותב שני קבצים מאותם נתונים, כדי שלא יהיו שתי רשימות שונות:
//   public/geo/localities.json   לאתר. נטען רק כשפותחים חיפוש של יישוב, ולא נכנס ל-bundle הראשי.
//   server/src/localities.js     לשרת (Worker), אותם שמות אחד לאחד.
// הרצה: node scripts/build-localities.mjs "C:\...\missing-localities-2026-12-30.csv"
import fs from 'node:fs'

const CSV = process.argv[2] ?? process.env.LOCALITIES_CSV ?? 'C:/Users/itzik/Desktop/CLAUDE/nadlanup-specs/missing-localities-2026-12-30.csv'
const API = 'https://data.gov.il/api/3/action/datastore_search?limit=5000&resource_id='
const LIST = '5c78e9fa-c2e2-4771-93ff-7f400a12f7ba'
const PEOPLE = '64edd0ee-3d5d-43ce-8562-c336c24dbc1f'
/** how a regional council shows once it is kept as a place of work: its name, and this mark after it */
export const REGION_MARK = ' (אזור)'

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
/** the app writes "קריית" (קריית אונו, קריית שמונה), and a bracket has a space before it */
const appName = (s) => clean(s).replace(/^קרית /, 'קריית ').replace(/(\S)\(/g, '$1 (')
/** the same key as cityKey of src/config/brokerCities.ts, with brackets dropped as well */
const key = (s) =>
  clean(s)
    .replace(/["'`׳״]/g, '')
    .replace(/[-–—־()]/g, ' ')
    .replace(/יי/g, 'י')
    .replace(/וו/g, 'ו')
    .replace(/\s+/g, ' ')
    .trim()
/** the name the app already uses, where the state writes it another way (scripts/build-cities.mjs) */
const STATE_NAME = { 'תל אביב': 'תל אביב - יפו', 'מודיעין': 'מודיעין-מכבים-רעות', 'פקיעין': 'פקיעין (בוקייעה)' }
/** other names a place is looked for by. The search reads them; the name that is kept stays the first one */
const ALIAS = {
  'תל אביב': ['תל אביב - יפו', 'תל אביב יפו', 'יפו'],
  'מודיעין': ['מודיעין-מכבים-רעות', 'מכבים', 'רעות'],
  'פקיעין': ['פקיעין (בוקייעה)', 'בוקייעה'],
  'בית אריה': ['בית אריה-עופרים', 'עופרים'],
  "ג'ולס": ["ג'וליס"],
}
/** one council is written in two ways inside the source file */
const REGION_FIX = { "מועצה אזורית בוסתאן אל-מרג'": "מועצה אזורית בוסתן אל-מרג'" }
const regionName = (s) => clean((REGION_FIX[clean(s)] ?? s).replace(/^מועצה אזורית\s+/, ''))

/** a small reader of a CSV with quoted cells */
function rows(text) {
  const out = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') (row.push(cell), (cell = ''))
    else if (c === '\n') (row.push(cell), out.push(row), (row = []), (cell = ''))
    else if (c !== '\r') cell += c
  }
  if (cell || row.length) (row.push(cell), out.push(row))
  return out
}
const get = async (id) => {
  const r = await fetch(API + id, { headers: { 'user-agent': 'nadlanup-geo-build/1.0' } })
  if (!r.ok) throw new Error(`data.gov.il: ${r.status}`)
  return (await r.json()).result.records
}

const source = rows(fs.readFileSync(CSV, 'utf8').replace(/^\uFEFF/, '')).slice(1).filter((r) => r.length >= 5 && clean(r[0]))
const has = JSON.parse(fs.readFileSync('src/config/cities-il.json', 'utf8'))
const [list, people] = await Promise.all([get(LIST), get(PEOPLE)])
const codeOf = new Map(list.map((x) => [key(x['שם_ישוב']), Number(x['סמל_ישוב'])]))
const popOf = new Map(people.map((x) => [Number(x['סמל_ישוב']), Number(x['סהכ']) || 0]))

const regions = source.filter((r) => r[2].startsWith('מועצה אזורית')).map((r) => regionName(r[0])).sort((a, b) => a.localeCompare(b, 'he'))
const regionAt = new Map(regions.map((n, i) => [key(n), i]))
const places = []
const noCode = []
for (const name of has) {
  const code = codeOf.get(key(STATE_NAME[name] ?? name)) ?? codeOf.get(key(name)) ?? codeOf.get(key(name.replace(/^קריית /, 'קרית '))) ?? 0
  if (!code) noCode.push(name)
  places.push([name, code, popOf.get(code) ?? 0, -1])
}
const left = []
for (const r of source) {
  const kind = clean(r[2])
  if (kind === 'ללא שיוך מוניציפלי') left.push(clean(r[0]))
  if (kind !== 'יישוב במועצה אזורית' && kind !== 'מועצה מקומית') continue
  const at = clean(r[4]) ? regionAt.get(key(regionName(r[4]))) : -1
  if (at === undefined) throw new Error(`no such council: ${r[4]} (${r[0]})`)
  places.push([appName(r[0]), Number(r[1]) || 0, Number(r[3]) || 0, at])
}
const seen = new Map()
for (const p of places) {
  if (seen.has(key(p[0]))) throw new Error(`one name twice: ${p[0]} and ${seen.get(key(p[0]))}`)
  seen.set(key(p[0]), p[0])
}
for (const [name, others] of Object.entries(ALIAS)) {
  if (!seen.has(key(name))) throw new Error(`an alias of a place that is not on the list: ${name}`)
  for (const o of others) if (seen.has(key(o)) && seen.get(key(o)) !== name) throw new Error(`an alias that is a place of its own: ${o}`)
}
if (places.length < 1200 || regions.length !== 54) throw new Error(`${places.length} places and ${regions.length} councils: the list looks broken, nothing written`)
places.sort((a, b) => a[0].localeCompare(b[0], 'he'))

const json = `{\n"regions":${JSON.stringify(regions)},\n"alias":${JSON.stringify(ALIAS)},\n"places":[\n${places.map((p) => JSON.stringify(p)).join(',\n')}\n]\n}\n`
fs.writeFileSync('public/geo/localities.json', json)
const q = (s) => JSON.stringify(s)
fs.writeFileSync(
  'server/src/localities.js',
  `/**
 * THE PLACES OF ISRAEL, FOR THE WORKER (prompt 118). Built by scripts/build-localities.mjs from the same data as the
 * site's public/geo/localities.json, name for name. Do not edit this file by hand: run the script again.
 * LOCALITIES: every city, local council and place of a regional council. ALIASES: other names a place is known by.
 * Prompt 118a (the early upload): the places alone. The regional councils are not here, and no area can be picked.
 */
export const LOCALITIES = [\n${places.map((p) => q(p[0])).join(',\n')}\n]
export const ALIASES = ${JSON.stringify(Object.values(ALIAS).flat())}
`,
)
console.log(JSON.stringify({ had: has.length, places: places.length, regions: regions.length, leftOut: left.length, noCode, noPeople: places.filter((p) => !p[2]).length }))
console.log('left out:', left.join(' | '))
