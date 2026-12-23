// Prompt 71: which neighbourhood a street is in, for the cities whose neighbourhoods are drawn on the map.
// Run it by hand when the maps of public/geo were rebuilt:
//   node scripts/build-street-hoods.mjs
// It reads the neighbourhood shapes already in public/geo/<code>.json, asks OpenStreetMap (through the Overpass API,
// © OpenStreetMap contributors, ODbL) where each named street of the city runs, and writes
// public/geo/streets/<code>.json: { city, credit, streets: { "<street>": ["<neighbourhood>", ...] } } and
// src/config/street-hoods-index.json (which cities have such a file).
//
// A street is written only when what the map shows is clear:
//  - one neighbourhood, when at least 90% of the street's length lies inside that one drawn neighbourhood;
//  - several, when the street runs through two drawn neighbourhoods or more (each holds 10% of it or more) and no
//    more than 10% of it lies where nothing is drawn.
// A street that runs partly where no neighbourhood is drawn is left out: the app never guesses.
import fs from 'node:fs'
import path from 'node:path'

/** the cities whose map has drawn neighbourhoods: the name in the app, the OpenStreetMap boundary (relation) */
// prompt 86: the ten cities of the beta. A city with no drawn neighbourhoods gets no file, and nothing is guessed.
const CITIES = [
  ['תל אביב', 1382494],
  ['ירושלים', 1381350],
  ['נתניה', 1383391],
  ['ראשון לציון', 1382177],
  ['חיפה', 1387888],
  ['פתח תקווה', 1382816],
  ['רמת גן', 1382493],
  ['חולון', 1382460],
  ['הרצליה', 1382820],
  ['אשדוד', 1380013],
]
const GEO = path.resolve('public/geo')
const OUT = path.join(GEO, 'streets')
const INDEX = path.resolve('src/config/street-hoods-index.json')
const UA = 'nadlanup-geo-build/1.0'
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

const HOSTS = ['https://overpass-api.de', 'https://lz4.overpass-api.de', 'https://z.overpass-api.de']
async function overpass(q) {
  for (let round = 0; round < 4; round++)
    for (const h of HOSTS) {
      try {
        const r = await fetch(h + '/api/interpreter', { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(180000) })
        const t = await r.text()
        if (r.status === 200 && t.startsWith('{')) return JSON.parse(t)
      } catch {
        /* the next one */
      }
      await wait(4000)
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

// --city=<name> (once or more) builds only those again; the other cities keep the file they have
const ONLY = process.argv.filter((a) => a.startsWith('--city=')).map((a) => a.slice(7).trim())
// the index is what is on the disk: a city whose file was written is in it, also when a later city failed
const index = {}
const sync = () => {
  for (const [city] of CITIES) {
    const g = fs.readdirSync(GEO).filter((n) => n.endsWith('.json')).map((n) => JSON.parse(fs.readFileSync(path.join(GEO, n), 'utf8'))).find((x) => x.city === city)
    if (g && fs.existsSync(path.join(OUT, `${g.code}.json`))) index[city] = g.code
  }
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 2) + '\n')
}
sync()
for (const [city, rel] of CITIES.filter((c) => !ONLY.length || ONLY.includes(c[0]))) {
  const file = fs.readdirSync(GEO).filter((n) => n.endsWith('.json')).map((n) => JSON.parse(fs.readFileSync(path.join(GEO, n), 'utf8'))).find((g) => g.city === city)
  // the shapes the app shows: the city's own official layer when it has one, or the OpenStreetMap drawing
  const officialFile = file ? path.join(GEO, 'official', `${file.code}.json`) : ''
  const shown = officialFile && fs.existsSync(officialFile) ? JSON.parse(fs.readFileSync(officialFile, 'utf8')).map : file?.map
  const hoods = (shown?.geo?.hoods ?? []).map((h) => ({ n: h.n, r: h.r, a: areaOf(h.r) })).sort((a, b) => a.a - b.a)
  if (!hoods.length) {
    console.log(city, 'no drawn neighbourhoods')
    continue
  }
  const byKey = new Map(file.streets.map((s) => [nameKey(s), s]))
  const j = await overpass(`[out:json][timeout:170];
area(${3600000000 + rel})->.a;
way["highway"]["highway"!~"^(motorway|motorway_link|trunk|trunk_link)$"]["name"](area.a);
out tags geom;`)
  // per street: how much of its length lies in each drawn neighbourhood, and how much where nothing is drawn
  const sums = new Map()
  const cos = Math.cos((hoods[0].r[0][1] * Math.PI) / 180)
  for (const w of j.elements) {
    const street = byKey.get(nameKey(w.tags?.['name:he'] || w.tags?.name || ''))
    if (!street || !w.geometry) continue
    const row = sums.get(street) ?? sums.set(street, new Map()).get(street)
    for (let i = 1; i < w.geometry.length; i++) {
      const a = w.geometry[i - 1]
      const b = w.geometry[i]
      const len = Math.hypot((b.lon - a.lon) * cos, b.lat - a.lat)
      if (!len) continue
      const mid = [(a.lon + b.lon) / 2, (a.lat + b.lat) / 2]
      const h = hoods.find((x) => inside(mid, x.r))?.n ?? ''
      row.set(h, (row.get(h) ?? 0) + len)
    }
  }
  const streets = {}
  let one = 0
  let several = 0
  for (const [street, row] of [...sums].sort((a, b) => a[0].localeCompare(b[0], 'he'))) {
    const total = [...row.values()].reduce((s, v) => s + v, 0)
    if (!total) continue
    const drawn = [...row].filter(([h]) => h).map(([h, v]) => [h, v / total]).sort((a, b) => b[1] - a[1])
    const out = (row.get('') ?? 0) / total
    if (drawn[0]?.[1] >= 0.9) {
      streets[street] = [drawn[0][0]]
      one++
    } else if (out <= 0.1) {
      const some = drawn.filter(([, share]) => share >= 0.1).map(([h]) => h)
      if (some.length >= 2) {
        streets[street] = some.sort((a, b) => a.localeCompare(b, 'he'))
        several++
      }
    }
  }
  fs.writeFileSync(path.join(OUT, `${file.code}.json`), JSON.stringify({ city, credit: shown.source === 'official' || shown !== file.map ? `רחובות: © OpenStreetMap contributors (ODbL). שכונות: ${shown.credit}` : '© OpenStreetMap contributors (ODbL)', streets }))
  sync()
  console.log(city, 'streets in the list', file.streets.length, 'found on the map', sums.size, 'one neighbourhood', one, 'several', several)
}
sync()
