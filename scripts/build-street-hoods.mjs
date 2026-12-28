// Prompt 71: which neighbourhood a street is in, for the cities whose neighbourhoods are drawn on the map.
// Prompt 87: the same file is now also the list of each neighbourhood's own streets (the street field is locked to
// the neighbourhood picked), so a street is written with EVERY drawn neighbourhood it really runs through.
// Run it by hand when the maps of public/geo were rebuilt:
//   node scripts/build-street-hoods.mjs                    all ten cities
//   node scripts/build-street-hoods.mjs --city=חולון       that city again (the flag may be given more than once)
//   node scripts/build-street-hoods.mjs --add            what the file has stays, only streets that had no
//                                                       neighbourhood are added to it (prompt 103)
//   node scripts/build-street-hoods.mjs --cache=<folder>   keeps OpenStreetMap's answers there, and reads them back
// It reads the neighbourhood shapes the app shows (the city's official layer in public/geo/official/<code>.json, or
// the OpenStreetMap drawing in public/geo/<code>.json), asks OpenStreetMap (through the Overpass API,
// © OpenStreetMap contributors, ODbL) where each named street runs, and writes
// public/geo/streets/<code>.json:
//   { city, credit, streets: { "<street>": ["<neighbourhood>", ...] }, alias: { "<list name>": "<drawn name>" } }
// and src/config/street-hoods-index.json (which cities have such a file).
//
// Nothing is guessed. A street is tied to a neighbourhood only when OpenStreetMap draws a real piece of it inside the
// neighbourhood's boundary: 60 metres or more, or a quarter of the whole street (and 15 metres at least) for a short
// one. A long street (אבן גבירול, דיזנגוף) is therefore written with all the neighbourhoods it crosses, and a street
// on the line between two is written with both. Before prompt 87 a neighbourhood that held less than a tenth of a
// long street was dropped, which left אבן גבירול with the three northern ones only.
// `alias`: a name of the city's list that has no shape of its own, and is one of the names the city itself joined into
// one drawn neighbourhood ("נווה אביבים" in "נוה אביבים וסביבתה", "ביצרון" in "ביצרון ורמת ישראל"), gets that drawn
// neighbourhood's streets. Only a whole name of such a joined name counts, and only when one drawn name fits: a name
// drawn in parts by the city ("הצפון הישן - החלק הצפוני", "הצפון הישן-החלק הדרומי") gets the streets of all its parts,
// as a list of names. A name that merely starts like another ("רמת אביב החדשה" and "רמת-אביב", "רובע י"ד" and "רובע י") is not tied to it.
import fs from 'node:fs'
import path from 'node:path'

/** the ten cities of the beta: the name in the app */
const CITIES = ['תל אביב', 'ירושלים', 'נתניה', 'ראשון לציון', 'חיפה', 'פתח תקווה', 'רמת גן', 'חולון', 'הרצליה', 'אשדוד']
const GEO = path.resolve('public/geo')
const OUT = path.join(GEO, 'streets')
const INDEX = path.resolve('src/config/street-hoods-index.json')
const UA = 'nadlanup-geo-build/1.0'
/** no request waits longer than this (Itzik, prompt 87: nothing may hang) */
const NET_MS = 30000
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
fs.mkdirSync(OUT, { recursive: true })

/** the same key as src/config/places.ts */
const nameKey = (s) =>
  s
    .replace(/\s+/g, ' ')
    .replace(/״/g, '"')
    .replace(/׳/g, "'")
    .trim()
    .replace(/^(שכונת|שכונה|שכ'|שכ|ש'|ש|רחוב|רח'|רח)\s+/, '')
    .replace(/^(שדרות|שדרת|שד')\s*/, 'שד ')
    .replace(/^(סמטת|סמטה|סמ')\s*/, 'סמ ')
    .replace(/^כיכר\s+/, 'ככר ')
    .replace(/["'`\-–־,.()]/g, ' ')
    .replace(/וו/g, 'ו')
    .replace(/יי/g, 'י')
    .replace(/\s+/g, ' ')
    .trim()
/** a street's key with no "שדרות" or "סמטת" before it: the state's list and the map do not always agree on it */
const bareKey = (s) => nameKey(s).replace(/^(שד|סמ) /, '')
/**
 * Prompt 103, the same rule as src/config/places.ts: the state's list says "קורצ'ק יאנוש" and the map "יאנוש קורצ'אק".
 * The words in any order, with no quote marks and without א, ו and י inside a word. A name of one word, or a short one,
 * gets no such key: too many streets would share it.
 */
const variantKey = (s) => {
  const words = s.replace(/["'`״׳]/g, '').replace(/[-–־,.()]/g, ' ').trim().split(/\s+/).filter((w) => !/^(רחוב|רח)$/.test(w))
  const bones = words.map((w) => w[0] + w.slice(1).replace(/[אוי]/g, ''))
  return words.length >= 2 && bones.join('').length >= 5 ? bones.sort().join(' ') : ''
}

// the public Overpass servers of OpenStreetMap's own data: the main one and its mirrors, whichever answers. They
// fall over now and then, so a frame is asked for several times, and with --cache what came is never asked for again
const HOSTS = ['https://overpass.kumi.systems', 'https://overpass-api.de', 'https://maps.mail.ru/osm/tools/overpass']
async function overpass(q) {
  for (let round = 0; round < 6; round++) {
    for (const h of HOSTS) {
      try {
        const r = await fetch(h + '/api/interpreter', { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(NET_MS) })
        const t = await r.text()
        if (r.status === 200 && t.startsWith('{')) return JSON.parse(t)
      } catch {
        /* the next one */
      }
    }
    await wait(6000)
  }
  throw new Error('Overpass did not answer')
}

const inside = ([x, y], ring) => {
  let on = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on
  }
  return on
}
const areaOf = (ring) => Math.abs(ring.reduce((s, p, i) => s + p[0] * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * p[1], 0)) / 2
const boxOf = (ring) => ring.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity])

// --city=<name> (once or more) builds only those again; the other cities keep the file they have
const ONLY = process.argv.filter((a) => a.startsWith('--city=')).map((a) => a.slice(7).trim())
const ADD = process.argv.includes('--add')
const CACHE = process.argv.find((a) => a.startsWith('--cache='))?.slice(8)
if (CACHE) fs.mkdirSync(CACHE, { recursive: true })
const cityFile = (city) => fs.readdirSync(GEO).filter((n) => n.endsWith('.json')).map((n) => JSON.parse(fs.readFileSync(path.join(GEO, n), 'utf8'))).find((x) => x.city === city)
// the index is what is on the disk: a city whose file was written is in it, also when a later city failed
const index = {}
const sync = () => {
  for (const city of CITIES) {
    const g = cityFile(city)
    if (g && fs.existsSync(path.join(OUT, `${g.code}.json`))) index[city] = g.code
  }
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 2) + '\n')
}
sync()

/** every named street of a frame, in small frames so no answer takes long; a way that crosses two frames comes once */
async function ways(code, [w, s, e, n]) {
  const STEP = 0.045
  const out = new Map()
  let i = 0
  for (let x = w; x < e; x += STEP)
    for (let y = s; y < n; y += STEP) {
      const tile = [y, x, Math.min(y + STEP, n), Math.min(x + STEP, e)].map((v) => v.toFixed(5)).join(',')
      const keep = CACHE ? path.join(CACHE, `${code}-${i}.json`) : ''
      i++
      let j
      if (keep && fs.existsSync(keep)) j = JSON.parse(fs.readFileSync(keep, 'utf8'))
      else {
        j = await overpass(`[out:json][timeout:25];way["highway"]["highway"!~"^(motorway|motorway_link|trunk|trunk_link)$"]["name"](${tile});out tags geom;`)
        if (keep) fs.writeFileSync(keep, JSON.stringify(j))
        await wait(1200)
      }
      for (const el of j.elements ?? []) if (el.geometry) out.set(el.id, el)
    }
  return [...out.values()]
}

const M = 111320 // metres in a degree of latitude
const rows = []
for (const city of CITIES.filter((c) => !ONLY.length || ONLY.includes(c))) {
  const file = cityFile(city)
  // the shapes the app shows: the city's own official layer when it has one, or the OpenStreetMap drawing
  const officialFile = file ? path.join(GEO, 'official', `${file.code}.json`) : ''
  const shown = officialFile && fs.existsSync(officialFile) ? JSON.parse(fs.readFileSync(officialFile, 'utf8')).map : file?.map
  const hoods = (shown?.geo?.hoods ?? []).map((h) => ({ n: h.n, r: h.r, a: areaOf(h.r), b: boxOf(h.r) })).sort((a, b) => a.a - b.a)
  if (!hoods.length) {
    console.log(city, 'no drawn neighbourhoods')
    continue
  }
  const outFile = path.join(OUT, `${file.code}.json`)
  const had = fs.existsSync(outFile) ? (JSON.parse(fs.readFileSync(outFile, 'utf8')).streets ?? {}) : {}
  const before = Object.keys(had).length
  // the state's list is the only source of a street's name; the map's spelling is tied to it by the shared key,
  // then by the key with no "שדרות" before it (only where that fits one street of the list)
  const byKey = new Map(file.streets.map((s) => [nameKey(s), s]))
  const bare = new Map()
  for (const s of file.streets) bare.set(bareKey(s), bare.has(bareKey(s)) ? null : s)
  // and last, the same words in another order or spelling, only where that is one street of the list
  const variants = new Map()
  for (const s of file.streets) if (variantKey(s)) variants.set(variantKey(s), variants.has(variantKey(s)) ? null : s)
  const listed = (name) => (name ? byKey.get(nameKey(name)) ?? bare.get(bareKey(name)) ?? variants.get(variantKey(name)) ?? null : null)
  const frame = hoods.reduce((b, h) => [Math.min(b[0], h.b[0]), Math.min(b[1], h.b[1]), Math.max(b[2], h.b[2]), Math.max(b[3], h.b[3])], [Infinity, Infinity, -Infinity, -Infinity])
  let all
  try {
    all = await ways(file.code, frame)
  } catch (e) {
    console.log(city, 'OpenStreetMap did not answer, the file it had is kept:', e.message)
    continue
  }
  // per street: how many metres of it lie in each drawn neighbourhood, and how long it is in all
  const sums = new Map()
  const cos = Math.cos((hoods[0].r[0][1] * Math.PI) / 180)
  for (const w of all) {
    // the name on the sign, or one of the other names the map keeps for the same street
    const names = [w.tags?.['name:he'], w.tags?.name, ...String(w.tags?.alt_name ?? '').split(';'), ...String(w.tags?.official_name ?? '').split(';'), ...String(w.tags?.['alt_name:he'] ?? '').split(';')].map((x) => (x ?? '').trim()).filter(Boolean)
    const street = names.map(listed).find(Boolean)
    if (!street) continue
    const row = sums.get(street) ?? sums.set(street, new Map()).get(street)
    for (let i = 1; i < w.geometry.length; i++) {
      const a = w.geometry[i - 1]
      const b = w.geometry[i]
      const len = Math.hypot((b.lon - a.lon) * cos, b.lat - a.lat) * M
      if (!len) continue
      const mid = [(a.lon + b.lon) / 2, (a.lat + b.lat) / 2]
      const h = hoods.find((x) => mid[0] >= x.b[0] && mid[0] <= x.b[2] && mid[1] >= x.b[1] && mid[1] <= x.b[3] && inside(mid, x.r))?.n ?? ''
      row.set(h, (row.get(h) ?? 0) + len)
    }
  }
  const streets = {}
  let one = 0
  let several = 0
  for (const [street, row] of [...sums].sort((a, b) => a[0].localeCompare(b[0], 'he'))) {
    const total = [...row.values()].reduce((s, v) => s + v, 0)
    if (!total) continue
    const its = [...row].filter(([h, m]) => h && (m >= 60 || (m >= 15 && m / total >= 0.25))).map(([h]) => h).sort((a, b) => a.localeCompare(b, 'he'))
    if (!its.length) continue
    streets[street] = its
    if (its.length === 1) one++
    else several++
  }
  if (ADD) {
    const fresh = Object.keys(streets).filter((s) => !had[s])
    console.log(city, 'added', fresh.length, fresh.join(' | '))
    const all = { ...streets, ...had }
    for (const s of Object.keys(streets)) delete streets[s]
    for (const s of Object.keys(all).sort((a, b) => a.localeCompare(b, 'he'))) streets[s] = all[s]
  }
  // a list name with no shape of its own that is clearly one drawn neighbourhood
  const withStreets = new Set(Object.values(streets).flat())
  const drawnKeys = new Map(hoods.map((h) => [nameKey(h.n), h.n]))
  const alias = {}
  for (const name of file.hoods) {
    const k = nameKey(name)
    if (!k || drawnKeys.has(k) || k.length < 4) continue
    // the names a drawn neighbourhood is made of: split at a comma or a dash, and at "ו" only when what follows is
    // itself a neighbourhood of the city's list, or "וסביבתה" ("ותיקים" is a word of the name, not a second name)
    const listKeys = new Set(file.hoods.map(nameKey))
    const partsOf = (n) =>
      n
        .split(/\s*[,–—]\s*|\s*-\s*/)
        .flatMap((part) => {
          const m = part.match(/^(.+?)\s+ו([א-ת].+)$/)
          return m && (m[2] === 'סביבתה' || listKeys.has(nameKey(m[2]))) ? [m[1], m[2]] : [part]
        })
        .map(nameKey)
        .filter((x) => x && x !== 'סביבתה')
    const fits = hoods.map((h) => h.n).filter((n) => partsOf(n).includes(k))
    if (fits.length === 1 && withStreets.has(fits[0])) alias[name] = fits[0]
    // prompt 87b: a neighbourhood the city itself drew in parts ("הצפון הישן - החלק הצפוני", "הצפון הישן-החלק הדרומי")
    // is all of its parts: every drawn name that fits starts with this very name, before a dash or a comma
    else if (fits.length > 1 && fits.every((n) => nameKey(n.split(/\s*[,–—]\s*|\s*-\s*/)[0]) === k) && fits.some((n) => withStreets.has(n))) alias[name] = fits.filter((n) => withStreets.has(n))
  }
  const credit = shown.source === 'official' || shown !== file.map ? `רחובות: © OpenStreetMap contributors (ODbL). שכונות: ${shown.credit}` : '© OpenStreetMap contributors (ODbL)'
  fs.writeFileSync(outFile, JSON.stringify({ city, credit, streets, alias }))
  sync()
  const empty = file.hoods.filter((h) => !withStreets.has(drawnKeys.get(nameKey(h)) ?? '') && !alias[h]).length
  const drawnEmpty = hoods.filter((h) => !withStreets.has(h.n)).length
  rows.push({ city, list: file.streets.length, before, after: Object.keys(streets).length, one, several, hoods: file.hoods.length, drawn: hoods.length, drawnEmpty, alias: Object.keys(alias).length, empty })
  console.log(city, JSON.stringify(rows[rows.length - 1]))
}
sync()
console.table(rows)
