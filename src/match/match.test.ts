/**
 * THE TESTS OF THE MATCH ENGINE (prompt 113). The 44 cases of Ofek's spec ("מקרי בדיקה"), each one run three ways:
 * match() itself, through matchesForProperty (the property came up first) and through matchesForSearch (the buyer
 * came up first). Then the rules of "הבהרות למתכנת" and the adapters.
 *
 * No test runner is installed in the project and none is added: this file only builds a list of checks, and
 * scripts/prompt113-check.mjs bundles it (esbuild, which comes with vite) and prints each line.
 * No screen imports this file, so it is never part of the site.
 */
import { CFG } from '../config/match'
import type { MatchConfig } from '../config/match'
import type { CommunityItem, CrmItem } from '../data/demo'
import type { Client } from '../crm/clients'
import { distanceTo, match, matchesForProperty, matchesForSearch, placeKey, reasonsOf, samePlace, toExtras } from './engine'
import type { Label, MatchOptions, MatchProperty, MatchSearch, Result } from './engine'
import { floorOf, floorParts, hoodFromArea, toMatchProperty, toMatchSearch } from './adapters'

export type Check = { name: string; ok: boolean; detail?: unknown }
export type Row = { n: number; name: string; expected: string; got: string; score: number | null; ok: boolean }

const TA = 'תל אביב'
/** the base of every case: a buyer in תל אביב, נוה צדק, a flat, 3 to 4 rooms, 3,800,000, parking and a lift are a must */
const BUYER: MatchSearch = { id: 's-base', deal: 'sale', group: 'home', cities: [TA], hoods: [{ city: TA, hood: 'נוה צדק' }], streets: [], kinds: ['דירה'], roomsMin: 3, roomsMax: 4, budget: 3_800_000, must: ['חניה', 'מעלית'], nice: [], expiresAt: null }
/** the base property: נוה צדק, רחוב שבזי, a flat, 4 rooms, 3,700,000, parking, a lift, a safe room */
const HOME: MatchProperty = { id: 'p-base', deal: 'sale', group: 'home', kind: 'דירה', city: TA, hood: 'נוה צדק', street: 'שבזי', price: 3_700_000, rooms: 4, floor: 3, parking: 1, elevator: true, extras: ['ממ"ד'], status: 'active' }

type Case = { n: number; name: string; p?: Partial<MatchProperty>; s?: Partial<MatchSearch>; dist?: number; label: Label; score?: number; gate?: string; flag?: string }
const LABELS: Record<Label, string> = { strong: 'נמצאה התאמה', maybe: 'יכול להתאים', none: 'לא מוצג' }

/** the 44 cases, in the spec's order. In each one only what is written changes. `dist` is the distance the spec fixed */
export const CASES: Case[] = [
  { n: 1, name: 'הכול מתאים', label: 'strong', score: 96 },
  { n: 2, name: 'שכונה צמודה, 359 מ\' (כרם התימנים)', p: { hood: 'כרם התימנים', street: 'הכובשים' }, dist: 359, label: 'maybe', score: 81 },
  { n: 3, name: 'שכונה צמודה, 300 מ\' (פלורנטין)', p: { hood: 'פלורנטין', street: 'ויטל' }, dist: 300, label: 'maybe', score: 90 },
  { n: 4, name: 'שכונה אחרת, 800 מ\'', p: { hood: 'לב תל-אביב', street: 'נחמני' }, dist: 800, label: 'maybe', score: 81 },
  { n: 5, name: 'שכונה אחרת, 1.8 ק"מ (יפו א\')', p: { hood: "יפו א'", street: 'יפת' }, dist: 1800, label: 'none', gate: 'G4' },
  { n: 6, name: 'הקונה לא ביקש שכונה, הנכס ברמת אביב ג\'', s: { hoods: [] }, p: { hood: "רמת אביב ג'", street: 'אחימאיר' }, label: 'strong', score: 94 },
  { n: 7, name: 'הנכס בבורסה, רמת גן', p: { city: 'רמת גן', hood: 'הבורסה', street: 'תובל' }, label: 'none', gate: 'G4' },
  { n: 8, name: 'מחיר 3,950,000 (150 אלף מעל)', p: { price: 3_950_000 }, label: 'strong', score: 90 },
  { n: 9, name: 'מחיר 4,150,000 (קצה החלון)', p: { price: 4_150_000 }, label: 'maybe', score: 82 },
  { n: 10, name: 'מחיר 4,200,000 (מחוץ לחלון)', p: { price: 4_200_000 }, label: 'none', gate: 'G5' },
  { n: 11, name: 'מחיר 3,450,000', p: { price: 3_450_000 }, label: 'strong', score: 98 },
  { n: 12, name: 'מחיר 3,200,000', p: { price: 3_200_000 }, label: 'strong', score: 98 },
  { n: 13, name: 'מחיר 2,200,000 (40% מתחת)', p: { price: 2_200_000 }, label: 'strong', score: 98 },
  { n: 14, name: 'תקציב מינימלי 3,000,000, מחיר 2,500,000', s: { budgetMin: 3_000_000 }, p: { price: 2_500_000 }, label: 'strong', score: 98 },
  { n: 15, name: '4.5 חדרים', p: { rooms: 4.5 }, label: 'strong', score: 98 },
  { n: 16, name: '5 חדרים', p: { rooms: 5 }, label: 'strong', score: 98 },
  { n: 17, name: '5 חדרים ב-4,000,000', p: { rooms: 5, price: 4_000_000 }, label: 'strong', score: 89 },
  { n: 18, name: '2.5 חדרים', p: { rooms: 2.5 }, label: 'none', gate: 'G6' },
  { n: 19, name: 'הקונה ביקש 4 חדרים, הנכס 3.5', s: { roomsMin: 4, roomsMax: 4 }, p: { rooms: 3.5 }, label: 'none', gate: 'G6' },
  { n: 20, name: 'בלי חניה', p: { parking: 0 }, label: 'none', gate: 'G8' },
  { n: 21, name: 'בלי מעלית, קומה 4', p: { elevator: false, floor: 4 }, label: 'none', gate: 'G8' },
  { n: 22, name: 'מעלית לא סומנה', p: { elevator: false }, label: 'none', gate: 'G8' },
  { n: 23, name: 'בלי מעלית, קומה 2, מחיר 3,400,000', p: { elevator: false, floor: 2, price: 3_400_000 }, label: 'maybe', score: 98, flag: 'NO_ELEVATOR' },
  { n: 24, name: 'דירת גן בקומת קרקע, בלי מעלית', p: { kind: 'דירת גן', floor: 0, elevator: false }, label: 'strong', score: 96 },
  { n: 25, name: 'הקונה דורש מרפסת, לנכס אין', s: { must: ['חניה', 'מעלית', 'מרפסת'] }, label: 'none', gate: 'G8' },
  { n: 26, name: 'הקונה דורש מרפסת, לנכס יש מרפסת שמש', s: { must: ['חניה', 'מעלית', 'מרפסת'] }, p: { extras: toExtras(['ממ"ד', 'מרפסת שמש']) }, label: 'strong', score: 96 },
  { n: 27, name: 'דירת גן (הקונה ביקש דירה)', p: { kind: 'דירת גן' }, label: 'strong', score: 96 },
  { n: 28, name: 'פנטהאוז (הקונה ביקש דירה)', p: { kind: 'פנטהאוז' }, label: 'strong', score: 96 },
  { n: 29, name: 'פנטהאוז ב-4,100,000', p: { kind: 'פנטהאוז', price: 4_100_000 }, label: 'maybe', score: 84 },
  { n: 30, name: 'קוטג\' (הקונה ביקש דירה)', p: { kind: "קוטג'" }, label: 'none', gate: 'G7' },
  { n: 31, name: 'נכס מסחרי', p: { group: 'business', kind: 'משרד', rooms: null }, label: 'none', gate: 'G2' },
  // a rent is a sum a month: with the sale's 3,700,000 the record itself would be refused first (G0), so the case
  // carries a real monthly rent and shows what it is about, the kind of deal
  { n: 32, name: 'נכס להשכרה', p: { deal: 'rent', price: 7_000 }, label: 'none', gate: 'G1' },
  { n: 33, name: 'שכונה צמודה 350 מ\', מחיר 3,300,000', p: { hood: 'כרם התימנים', street: 'הכובשים', price: 3_300_000 }, dist: 350, label: 'strong', score: 83 },
  { n: 34, name: 'שכונה צמודה 359 מ\', 3,950,000, 4.5 חדרים', p: { hood: 'כרם התימנים', street: 'הכובשים', price: 3_950_000, rooms: 4.5 }, dist: 359, label: 'maybe', score: 76 },
  { n: 35, name: 'בין שתי שכונות שביקש, 250 מ\' מכל אחת', s: { hoods: [{ city: TA, hood: 'נוה צדק' }, { city: TA, hood: 'כרם התימנים' }] }, p: { hood: 'לב תל-אביב', street: 'נחלת בנימין' }, dist: 250, label: 'maybe', score: 90 },
  { n: 36, name: 'ברחוב שהקונה ביקש', s: { streets: [{ city: TA, street: 'שבזי' }] }, label: 'strong', score: 101 },
  { n: 37, name: 'קונה בגבעתיים, נכס ברמת גן 400 מ\' מהגבול', s: { cities: ['גבעתיים'], hoods: [] }, p: { city: 'רמת גן', hood: '', street: 'הרא"ה' }, dist: 400, label: 'maybe', score: 81 },
  { n: 38, name: 'שכירות: תקציב 7,000, נכס 7,400', s: { deal: 'rent', budget: 7_000 }, p: { deal: 'rent', price: 7_400 }, label: 'strong', score: 88 },
  { n: 39, name: 'שכירות: תקציב 7,000, נכס 6,000', s: { deal: 'rent', budget: 7_000 }, p: { deal: 'rent', price: 6_000 }, label: 'strong', score: 98 },
  // 40, 41 and 43: the date of entry, the square metres and the co-operation fee are not read by the match at all,
  // so the engine has no field for them and the pair is the base pair
  { n: 40, name: 'תאריך כניסה שלא מתאים', label: 'strong', score: 96 },
  { n: 41, name: '4 חדרים ב-60 מ"ר', label: 'strong', score: 96 },
  { n: 42, name: 'המחיר מוסתר מהקהילה', p: { hidePrice: true }, label: 'strong', score: 96 },
  { n: 43, name: 'בלי עמלת שת"פ', label: 'strong', score: 96 },
  { n: 44, name: 'שכונה רחוקה + סוג שגוי + בלי חובות', p: { hood: 'צהלה', street: 'צה"ל', kind: "קוטג'", parking: 0, elevator: false }, label: 'none' },
]

const same = (a: Result, b: Result) => JSON.stringify(a) === JSON.stringify(b)
const gateNo = (r: Result) => r.gate?.split(' ')[0] ?? ''

export function run(geo?: Record<string, readonly string[]>): { checks: Check[]; table: Row[] } {
  const checks: Check[] = []
  const table: Row[] = []
  const check = (name: string, ok: boolean, detail?: unknown) => checks.push({ name, ok, detail: ok ? undefined : detail })

  // ---------------------------------------------------------------- the 44 cases, both ways
  for (const c of CASES) {
    const p: MatchProperty = { ...HOME, id: `p${c.n}`, ...c.p }
    const s: MatchSearch = { ...BUYER, id: `s${c.n}`, ...c.s }
    const o: MatchOptions = c.dist === undefined ? {} : { distance: c.dist }
    const r = match(p, s, o)
    const forP = matchesForProperty(p, [s], o)
    const forS = matchesForSearch(s, [p], o)
    const expected = `${LABELS[c.label]}${c.gate ? ` (${c.gate})` : ''}${c.flag ? ` + ${c.flag}` : ''}`
    const got = `${LABELS[r.label]}${r.label === 'none' ? ` (${gateNo(r)})` : ''}${r.flags.includes('NO_ELEVATOR') ? ' + NO_ELEVATOR' : ''}`
    const okLabel = r.label === c.label
    const okScore = c.score === undefined || Math.abs(r.score - c.score) <= 1
    const okGate = c.label !== 'none' || (c.gate ? gateNo(r) === c.gate : !!r.gate)
    const okFlag = c.flag ? r.flags.includes(c.flag) : !r.flags.includes('NO_ELEVATOR')
    const okWays =
      c.label === 'none'
        ? forP.length === 0 && forS.length === 0
        : forP.length === 1 && forS.length === 1 && same(forP[0].result, r) && same(forS[0].result, r) && forP[0].search.id === s.id && forS[0].property.id === p.id
    const ok = okLabel && okScore && okGate && okFlag && okWays
    check(`מקרה ${c.n}: ${c.name}: ${expected}${c.score !== undefined ? `, ציון ${c.score}` : ''}`, ok, { got, score: r.score, gate: r.gate, flags: r.flags, parts: r.parts, forP: forP.length, forS: forS.length })
    table.push({ n: c.n, name: c.name, expected: `${expected}${c.score !== undefined ? ` ${c.score}` : ''}`, got, score: r.label === 'none' ? null : r.score, ok })
  }
  check('יש בדיוק 44 מקרים, ממוספרים 1 עד 44', CASES.length === 44 && CASES.every((c, i) => c.n === i + 1))

  const P = (x: Partial<MatchProperty> = {}): MatchProperty => ({ ...HOME, ...x })
  const S = (x: Partial<MatchSearch> = {}): MatchSearch => ({ ...BUYER, ...x }); // the semicolon keeps the block below apart

  // ---------------------------------------------------------------- CFG decides
  {
    const base = match(P(), S())
    const strict: MatchConfig = { ...CFG, strong: { ...CFG.strong, score: 99 } }
    const r = match(P(), S(), { cfg: strict })
    check('שינוי ב-CFG (strong.score ל-99) הופך את מקרה הבסיס מ"נמצאה התאמה" ל"יכול להתאים"', base.label === 'strong' && r.label === 'maybe' && r.score === base.score, [base, r])
    const heavy: MatchConfig = { ...CFG, weights: { ...CFG.weights, P: 80 } }
    check('שינוי משקל המחיר ב-CFG משנה את הציון', match(P({ price: 3_950_000 }), S(), { cfg: heavy }).score !== match(P({ price: 3_950_000 }), S()).score)
    const far: MatchConfig = { ...CFG, location: { ...CFG.location, maxMeters: 2000, tiers: [...CFG.location.tiers, { upTo: 2000, score: 0.2 }] } }
    check('שינוי המרחק המקסימלי ב-CFG מכניס נכס ב-1,800 מ\'', match(P({ hood: "יפו א'" }), S(), { distance: 1800 }).label === 'none' && match(P({ hood: "יפו א'" }), S(), { distance: 1800, cfg: far }).label !== 'none')
  }

  // ---------------------------------------------------------------- names of places
  {
    check('"צהלה" ו"גני צהלה" הן שכונות שונות (בלי "מוכל בתוך")', !samePlace('צהלה', 'גני צהלה') && match(P({ hood: 'צהלה' }), S({ hoods: [{ city: TA, hood: 'גני צהלה' }] }), { neighbors: {} }).gate === 'G4 location' && match(P({ hood: 'גני צהלה' }), S({ hoods: [{ city: TA, hood: 'צהלה' }] }), { neighbors: {} }).gate === 'G4 location')
    check('נרמול כתיב: נוה ונווה, מקפים ורווחים, שד\' ושדרות', samePlace('נוה צדק', 'נווה-צדק') && samePlace('נווה  צדק', 'נוה צדק') && samePlace("שד' רוטשילד", 'שדרות רוטשילד') && placeKey('שכונת נווה שאנן') === placeKey('נוה שאנן'))
    check('הקונה כתב "נווה צדק" והנכס "נוה צדק": אותה שכונה, L של 0.9', match(P(), S({ hoods: [{ city: TA, hood: 'נווה-צדק' }] })).parts.L === 0.9)
  }

  // ---------------------------------------------------------------- a street counts only with its city
  {
    const twoCities = S({ cities: [TA, 'רמת גן'], hoods: [], streets: [{ city: 'רמת גן', street: 'שבזי' }] })
    const r = match(P(), twoCities)
    check('רחוב עם אותו שם בעיר אחרת לא מקבל 1.0', r.parts.L === 0.85 && r.label !== 'none', r)
    check('אותו רחוב באותה עיר מקבל 1.0, גם כשכתוב "רחוב שבזי"', match(P(), S({ streets: [{ city: TA, street: 'רחוב שבזי' }] })).parts.L === 1)
    check('רחוב שעירו לא ידועה לא נספר', match(P(), S({ streets: [{ city: '', street: 'שבזי' }] })).parts.L === 0.9)
    check('נכס ברחוב שביקש, בשכונה אחרת של אותה עיר: בתוך האזור, L של 1.0', match(P({ hood: 'צהלה' }), S({ streets: [{ city: TA, street: 'שבזי' }] })).parts.L === 1)
  }

  // ---------------------------------------------------------------- the lift
  {
    check('קומה -1 בלי מעלית נפסלת, גם במחיר מצוין', match(P({ elevator: false, floor: -1, price: 3_400_000 }), S()).gate === 'G8 must:מעלית')
    check('קומה 1 בלי מעלית, מחיר 5% מתחת: עובר עם NO_ELEVATOR', match(P({ elevator: false, floor: 1, price: 3_610_000 }), S()).flags.includes('NO_ELEVATOR'))
    check('קומה 2 בלי מעלית, מחיר רק 2.6% מתחת: נפסל', match(P({ elevator: false, floor: 2 }), S()).gate === 'G8 must:מעלית')
    check('קומה 3 בלי מעלית, מחיר מצוין: נפסל', match(P({ elevator: false, floor: 3, price: 3_400_000 }), S()).gate === 'G8 must:מעלית')
    check('קומה לא ידועה בלי מעלית: נפסל', match(P({ elevator: false, floor: null, price: 3_400_000 }), S()).gate === 'G8 must:מעלית')
    const r = match(P({ elevator: false, floor: 2, price: 3_400_000 }), S())
    const why = reasonsOf(r, P({ elevator: false, floor: 2, price: 3_400_000 }), S())
    check('NO_ELEVATOR: הנימוק הראשון אדום, "אין מעלית, קומה 2"', why[0]?.tone === 'alert' && why[0].text === 'אין מעלית, קומה 2', why)
    check('"מעלית" בין התוספות נחשבת מעלית', match(P({ elevator: false, extras: toExtras(['מעלית', 'ממ"ד']) }), S()).label === 'strong')
  }

  // ---------------------------------------------------------------- every city by its own rule
  {
    const s = S({ cities: ['גבעתיים', TA], hoods: [{ city: TA, hood: 'נוה צדק' }] })
    const giv = match(P({ city: 'גבעתיים', hood: 'בורוכוב', street: 'ויצמן' }), s)
    const inHood = match(P(), s)
    const other = match(P({ hood: 'צהלה', street: 'צה"ל' }), s)
    check('גבעתיים + נוה צדק: נכס בגבעתיים מקבל 0.85 (העיר כולה)', giv.parts.L === 0.85 && giv.label === 'strong', giv)
    check('גבעתיים + נוה צדק: נכס בנוה צדק מקבל 0.90', inHood.parts.L === 0.9 && inHood.label === 'strong', inHood)
    check('גבעתיים + נוה צדק: נכס בשכונה רחוקה בתל אביב נפסל (G4)', other.gate === 'G4 location', other)
    check('קונה בלי שכונה: כל נכס בעיר שביקש במרחק 0', distanceTo(P({ hood: 'צהלה' }), S({ hoods: [] })) === 0 && distanceTo(P({ hood: '' }), S({ hoods: [] })) === 0 && distanceTo(P({ city: 'חולון' }), S({ hoods: [] })) === Infinity)
    check('נכס בלי שכונה, כשהקונה ביקש שכונה: נפסל (G4)', match(P({ hood: '', street: '' }), S()).gate === 'G4 location')
    // prompt 113, round 2: a neighbourhood that no list knows narrows no city, and is itself "inside" by its name
    const loose = S({ cities: [TA, 'חיפה'], hoods: [{ city: '', hood: 'שכונה לא מוכרת' }] })
    check('שכונה שעירה לא ידועה לא מצמצמת אף עיר: נכס בכל אחת מהערים בתוך האזור, L של 0.85', match(P({ hood: 'צהלה' }), loose).parts.L === 0.85 && match(P({ city: 'חיפה', hood: 'הדר' }), loose).parts.L === 0.85 && distanceTo(P({ hood: '' }), loose) === 0, [match(P({ hood: 'צהלה' }), loose), match(P({ city: 'חיפה', hood: 'הדר' }), loose)])
    check('נכס שהשכונה שלו זהה בשם לשכונה הלא מוכרת, באחת הערים שבבקשה: בתוכה, L של 0.9', match(P({ hood: 'שכונה לא-מוכרת' }), loose).parts.L === 0.9 && match(P({ city: 'חיפה', hood: 'שכונה לא מוכרת' }), loose).parts.L === 0.9)
    check('אותו שם שכונה בעיר שלא בבקשה: נפסל (G4)', match(P({ city: 'חולון', hood: 'שכונה לא מוכרת' }), loose).gate === 'G4 location')
    const mixed = S({ cities: [TA, 'חיפה'], hoods: [{ city: TA, hood: 'נוה צדק' }, { city: '', hood: 'שכונה לא מוכרת' }] })
    check('שכונה לא מוכרת לצד שכונה מוכרת: תל אביב נשארת מצומצמת לנוה צדק, חיפה כולה', match(P({ hood: 'צהלה', street: 'צה"ל' }), mixed).gate === 'G4 location' && match(P(), mixed).parts.L === 0.9 && match(P({ hood: 'שכונה לא מוכרת', street: '' }), mixed).parts.L === 0.9 && match(P({ city: 'חיפה', hood: 'הדר' }), mixed).parts.L === 0.85)
    check('רחוב שביקש נחשב רק בעיר שלו: אותו שם רחוב בעיר אחרת שבבקשה לא מכניס נכס משכונה אחרת', match(P({ hood: 'צהלה' }), S({ cities: [TA, 'רמת גן'], streets: [{ city: 'רמת גן', street: 'שבזי' }] })).gate === 'G4 location' && match(P({ city: 'חולון' }), S({ streets: [{ city: TA, street: 'שבזי' }] })).gate === 'G4 location')
  }

  // ---------------------------------------------------------------- stage 1: the list of neighbours stands in for a distance
  {
    const kerem = P({ hood: 'כרם התימנים', street: 'הכובשים' })
    const r = match(kerem, S())
    check('בלי מרחק קבוע: כרם התימנים היא שכנה של נוה צדק (400 מ\', L של 0.55), "יכול להתאים" 81', r.label === 'maybe' && r.score === 81 && r.parts.D === 400 && r.parts.L === 0.55 && r.flags.includes('NEAR_HOOD'), r)
    const flor = match(P({ hood: 'פלורנטין', street: 'ויטל' }), S())
    check('בלי מרחק קבוע: פלורנטין היא שכנה של נוה צדק', flor.label === 'maybe' && flor.parts.D === 400, flor)
    check('שכנות פועלת לשני הכיוונים', distanceTo(P({ hood: 'נוה צדק' }), S({ hoods: [{ city: TA, hood: 'כרם התימנים' }] })) === 400 && distanceTo(P({ hood: 'נוה צדק' }), S({ hoods: [{ city: TA, hood: 'פלורנטין' }] })) === 400)
    check('שכונה שאינה ברשימת השכנות: אינסוף, נפסל (G4)', distanceTo(P({ hood: 'צהלה' }), S()) === Infinity && distanceTo(P({ hood: 'שכונה שאין לה פוליגון' }), S()) === Infinity)
    check('עיר בלי רשימת שכנות: רק אותה שכונה מתאימה', distanceTo(P({ city: 'חולון', hood: 'קריית שרת' }), S({ cities: ['חולון'], hoods: [{ city: 'חולון', hood: 'קריית שרת' }] })) === 0 && distanceTo(P({ city: 'חולון', hood: 'נאות רחל' }), S({ cities: ['חולון'], hoods: [{ city: 'חולון', hood: 'קריית שרת' }] })) === Infinity)
    const why = reasonsOf(r, kerem, S())
    check('שכונה מרשימת השכנות: הנימוק "שכונה צמודה" בלי מספר מטרים (המרחק אינו מדוד)', why.some((x) => x.tone === 'compromise' && x.text === 'שכונה צמודה') && !why.some((x) => /מ'/.test(x.text)), why)
    const measured = match(kerem, S(), { distance: 359 })
    check('מרחק מדוד: הנימוק "שכונה צמודה, 359 מ\'" בכתום', reasonsOf(measured, kerem, S()).some((x) => x.tone === 'compromise' && x.text === "שכונה צמודה, 359 מ'"), reasonsOf(measured, kerem, S()))
  }

  // ---------------------------------------------------------------- reasons, and a hidden price
  {
    const cheap = P({ price: 3_500_000 })
    const shown = reasonsOf(match(cheap, S()), cheap, S())
    check('מחיר גלוי: "זול ב-8% מהתקציב" בירוק', shown.some((x) => x.tone === 'good' && x.text === 'זול ב-8% מהתקציב'), shown)
    const hidden = P({ price: 3_500_000, hidePrice: true })
    const rh = match(hidden, S())
    const why = reasonsOf(rh, hidden, S())
    check('מחיר מוסתר: ההתאמה על המחיר האמיתי (אותו ציון), והנימוק בלי אחוז ובלי סכום', rh.score === match(cheap, S()).score && why.length > 0 && why.every((x) => !/[\d%]/.test(x.text)) && why.some((x) => x.text === 'זול מהתקציב'), why)
    const over = P({ price: 3_950_000 })
    check('מעל התקציב, מחיר גלוי: "150 אלף מעל התקציב" בכתום', reasonsOf(match(over, S()), over, S()).some((x) => x.tone === 'compromise' && x.text === '150 אלף מעל התקציב'), reasonsOf(match(over, S()), over, S()))
    const overHidden = P({ price: 3_950_000, hidePrice: true })
    const whyOver = reasonsOf(match(overHidden, S()), overHidden, S())
    check('מעל התקציב, מחיר מוסתר: "מעל התקציב" בלי סכום', whyOver.some((x) => x.text === 'מעל התקציב') && whyOver.every((x) => !/[\d%]/.test(x.text)), whyOver)
    const big = P({ rooms: 5, kind: 'פנטהאוז', price: 3_300_000 })
    const whyBig = reasonsOf(match(big, S()), big, S())
    check('שדרוגים בירוק: מחיר, "5 חדרים, חדר יותר מהבקשה", "פנטהאוז"', whyBig.length === 3 && whyBig.every((x) => x.tone === 'good') && whyBig.some((x) => x.text === '5 חדרים, חדר יותר מהבקשה') && whyBig.some((x) => x.text === 'פנטהאוז') && whyBig.some((x) => x.text === 'זול ב-13% מהתקציב'), whyBig)
    const half = P({ rooms: 4.5 })
    check('"4.5 חדרים, חצי חדר יותר מהבקשה"', reasonsOf(match(half, S()), half, S()).some((x) => x.text === '4.5 חדרים, חצי חדר יותר מהבקשה'))
    const many = P({ elevator: false, floor: 2, price: 3_300_000, rooms: 5, kind: 'פנטהאוז', hood: 'כרם התימנים' })
    const whyMany = reasonsOf(match(many, S(), { distance: 350 }), many, S())
    check('לא יותר מ-3 נימוקים: אדום, אחריו כתום, אחריו ירוק', whyMany.length === 3 && whyMany[0].tone === 'alert' && whyMany[1].tone === 'compromise' && whyMany[2].tone === 'good', whyMany)
    check('זוג שלא מוצג: בלי נימוקים', reasonsOf(match(P({ price: 4_200_000 }), S()), P({ price: 4_200_000 }), S()).length === 0)
    const rent = P({ deal: 'rent', price: 7_400 })
    const renter = S({ deal: 'rent', budget: 7_000 })
    check('שכירות מעל התקציב: "400 ש"ח מעל התקציב"', reasonsOf(match(rent, renter), rent, renter).some((x) => x.text === '400 ש"ח מעל התקציב'), reasonsOf(match(rent, renter), rent, renter))
  }

  // ---------------------------------------------------------------- G0: the data itself
  {
    const g = (p: Partial<MatchProperty>, s: Partial<MatchSearch> = {}) => match(P(p), S(s)).gate
    check('G0: מחיר מכירה 150,000 (מתחת ל-200,000) נפסל', g({ price: 150_000 }) === 'G0 data:price')
    check('G0: מחיר מכירה 120,000,000 נפסל', g({ price: 120_000_000 }) === 'G0 data:price')
    check('G0: מחיר 0 נפסל', g({ price: 0 }) === 'G0 data:price')
    check('G0: תקציב קנייה 2,000 (הוקלד בטעות) נפסל, ולא הופך לשכירות', g({}, { budget: 2_000 }) === 'G0 data:budget')
    check('G0: שכירות מגורים 150,000 לחודש נפסלת', g({ deal: 'rent', price: 150_000 }, { deal: 'rent', budget: 90_000 }) === 'G0 data:price')
    check('G0: שכירות 800 לחודש נפסלת', g({ deal: 'rent', price: 800 }, { deal: 'rent', budget: 7_000 }) === 'G0 data:price')
    check('G0: נכס מגורים בלי חדרים נפסל', g({ rooms: null }) === 'G0 data:rooms')
    check('G0: 4.25 חדרים או 13 חדרים נפסלים', g({ rooms: 4.25 }) === 'G0 data:rooms' && g({ rooms: 13 }) === 'G0 data:rooms' && g({ rooms: 0.5 }) === 'G0 data:rooms')
    const plot = match(P({ kind: 'מגרש', rooms: null, floor: null, elevator: false, parking: 0 }), S({ kinds: ['מגרש'], must: [] }))
    check('מגרש במגורים פטור מחדרים, גם ב-G0 וגם ב-G6', plot.label === 'strong' && plot.parts.R === 1, plot)
    const shop = P({ group: 'business', kind: 'חנות', rooms: null, deal: 'rent', price: 450_000 })
    const tenant = S({ group: 'business', kinds: ['חנות'], deal: 'rent', budget: 450_000, must: [], roomsMin: 0, roomsMax: 0 })
    check('נכס מסחרי בשכירות של 450,000 (עד 500,000) עובר את G0 ומתאים', match(shop, tenant).label === 'strong', match(shop, tenant))
    check('נכס מסחרי בשכירות של 500,000 בדיוק עובר, ו-500,001 נפסל', match({ ...shop, price: 500_000 }, { ...tenant, budget: 500_000 }).label !== 'none' && match({ ...shop, price: 500_001 }, { ...tenant, budget: 500_000 }).gate === 'G0 data:price')
    check('G0 רץ לפני G1: נכס לא תקין נפסל על הנתונים גם כשסוג העסקה שונה', g({ deal: 'rent', price: 3_700_000 }) === 'G0 data:price')
  }

  // ---------------------------------------------------------------- G3: status, a search that ran out, "לא מעניין"
  {
    check('G3: נכס שנמכר או בעסקה נפסל', match(P({ status: 'sold' }), S()).gate === 'G3 status' && match(P({ status: 'in_deal' }), S()).gate === 'G3 status')
    const now = new Date('2026-12-30T12:00:00Z')
    check('G3: בקשה שפג תוקפה נפסלת, ובקשה בתוקף עוברת', match(P(), S({ expiresAt: new Date('2026-12-29T12:00:00Z') }), { now }).gate === 'G3 expired' && match(P(), S({ expiresAt: new Date('2026-12-31T12:00:00Z') }), { now }).label === 'strong')
    const no = [['p-base', 's-base']] as const
    check('G3: זוג שסומן "לא מעניין" נפסל, וזוג אחר של אותו נכס לא', match(P(), S(), { notInterested: no }).gate === 'G3 not-interested' && match(P(), S({ id: 's-other' }), { notInterested: no }).label === 'strong' && matchesForProperty(P(), [S(), S({ id: 's-other' })], { notInterested: no }).length === 1)
  }

  // ---------------------------------------------------------------- the lists
  {
    const props = [P({ id: 'a', price: 3_950_000 }), P({ id: 'b', price: 3_200_000, rooms: 5 }), P({ id: 'c', price: 4_200_000 }), P({ id: 'd' }), P({ id: 'e', hood: 'כרם התימנים' })]
    const list = matchesForSearch(S(), props)
    check('matchesForSearch: רק מה שמוצג, ממוין לפי ציון יורד', list.map((x) => x.property.id).join(',') === 'b,d,a,e' && list.every((x, i) => i === 0 || list[i - 1].result.score >= x.result.score), list.map((x) => [x.property.id, x.result.score]))
    const searches = [S({ id: 'x' }), S({ id: 'y', budget: 4_200_000 }), S({ id: 'z', roomsMin: 5, roomsMax: 5 }), S({ id: 'w', hoods: [] })]
    const back = matchesForProperty(P(), searches)
    check('matchesForProperty: רק מה שמוצג, ממוין לפי ציון יורד', back.every((x, i) => i === 0 || back[i - 1].result.score >= x.result.score) && back.length === 3 && !back.some((x) => x.search.id === 'z'), back.map((x) => [x.search.id, x.result.score]))
    check('אותו זוג מקבל בדיוק אותה תוצאה בשני הכיוונים', props.every((p) => searches.every((s) => { const a = matchesForProperty(p, [s])[0]?.result ?? null; const b = matchesForSearch(s, [p])[0]?.result ?? null; return JSON.stringify(a) === JSON.stringify(b) })))
    const calls = match(P(), S())
    check('match() לא משנה את מה שקיבל, ונותן אותה תוצאה בכל קריאה', same(calls, match(P(), S())) && JSON.stringify(P()) === JSON.stringify(HOME) && JSON.stringify(S()) === JSON.stringify(BUYER))
    check('רצויים: חצי מהרצויים קיימים מוריד את N ל-0.5', match(P(), S({ nice: ['ממ"ד', 'מחסן'] })).parts.N === 0.5 && match(P(), S({ nice: ['ממ"ד'] })).parts.N === 1)
    check('הקונה לא ציין סוג: כל סוג בקבוצה מתאים', match(P({ kind: "קוטג'" }), S({ kinds: [] })).label === 'strong')
  }

  // ---------------------------------------------------------------- the one vocabulary of extras
  {
    check('אוצר תוספות אחד: "מרפסת שמש" היא "מרפסת", ומה שאינו תוספת נשמט', JSON.stringify(toExtras(['מרפסת שמש', 'מרפסת', 'חנייה', 'ממד', 'ממ״ק', 'מזגן', 'נוף פתוח', 'משופצת', 'בלי מעלית'])) === JSON.stringify(['מרפסת', 'חניה', 'ממ"ד', 'ממ"ק', 'מיזוג']), toExtras(['מרפסת שמש', 'מרפסת', 'חנייה', 'ממד', 'ממ״ק', 'מזגן', 'נוף פתוח', 'משופצת', 'בלי מעלית']))
  }

  // ---------------------------------------------------------------- the adapters
  {
    check('שכונה מתוך area: עם " - ", עם פסיק ועם " · "', hoodFromArea('תל אביב - נווה צדק', TA) === 'נווה צדק' && hoodFromArea('תל אביב, נווה צדק', TA) === 'נווה צדק' && hoodFromArea('רמת גן - הבורסה · ליד הרכבת', 'רמת גן') === 'הבורסה' && hoodFromArea('פתח תקווה, כפר גנים', 'פתח תקווה') === 'כפר גנים', [hoodFromArea('תל אביב - נווה צדק', TA), hoodFromArea('תל אביב, נווה צדק', TA), hoodFromArea('רמת גן - הבורסה · ליד הרכבת', 'רמת גן')])
    check('area שהוא רק העיר, או עיר עם מקף: בלי שכונה', hoodFromArea('תל אביב', TA) === '' && hoodFromArea('תל אביב - יפו', TA) === '' && hoodFromArea('תל אביב - יפו, נווה צדק', TA) === 'נווה צדק' && hoodFromArea('', TA) === '')
    const fl = (t: string | number | undefined) => JSON.stringify(floorParts(t))
    const FLOORS: [string | number | undefined, number | null, number?][] = [
      ['קרקע', 0], ['קומת קרקע', 0], ['0', 0], ['קומת קרקע, גינה 90 מ"ר', 0],
      ['3', 3], ['קומה 3', 3], ['3 מתוך 8', 3, 8], ['3/8', 3, 8], ['קומה 9 מתוך 9', 9, 9], ['3 / 8', 3, 8],
      ['-1', -1], ['-2', -2], ['מרתף', -1], ['קומת מרתף', -1], ['-1 מתוך 5', -1, 5],
      ['', null], [undefined, null], ['גבוהה', null], ['שתי קומות ומרתף', null], ['קומות 5 ו-6, גג פרטי', null], ['3.5', null], ['3 או 4', null],
    ]
    for (const [text, floor, total] of FLOORS) check(`קומה: ${text === undefined ? 'שדה חסר' : text === '' ? 'ריק' : `"${text}"`} הוא ${floor === null ? 'null (לא ידוע)' : `קומה ${floor}`}${total ? ` מתוך ${total}` : ''}`, fl(text) === JSON.stringify({ floor, ...(total ? { total } : {}) }) && floorOf(text) === floor, floorParts(text))

    const card = { id: 'c1', kind: 'property', title: 'דירת 4 חדרים', area: 'תל אביב, נווה צדק', rooms: '4', price: 3_700_000, status: 'active', client: '', note: '', updated: '', city: TA, category: 'home', ptype: 'דירה', deal: 'sale', street: 'שבזי', floor: '3 מתוך 8', parking: 1, extras: ['מעלית', 'ממ"ד', 'מרפסת שמש'] } as CrmItem
    const mp = toMatchProperty(card)!
    check('נכס מה-CRM: שדות המנוע מלאים, השכונה מ-area עם פסיק, "מרפסת שמש" היא "מרפסת"', mp.deal === 'sale' && mp.group === 'home' && mp.kind === 'דירה' && mp.city === TA && mp.hood === 'נווה צדק' && mp.street === 'שבזי' && mp.rooms === 4 && mp.floor === 3 && mp.totalFloors === 8 && mp.parking === 1 && mp.elevator === true && mp.extras.includes('מרפסת') && mp.status === 'active' && !mp.flags, mp)
    check('נכס מה-CRM מול קונה הבסיס: "נמצאה התאמה" 96, כמו מקרה 1', match(mp, S({ must: ['חניה', 'מעלית', 'מרפסת'] })).label === 'strong' && match(mp, S()).score === 96, match(mp, S()))
    check('שדה שכונה אמיתי קודם ל-area', toMatchProperty({ ...card, neighborhood: 'פלורנטין' })!.hood === 'פלורנטין')
    const bare = toMatchProperty({ ...card, floor: undefined, extras: undefined, parking: undefined, deal: undefined })!
    check('שדות חסרים: קומה null, מעלית "אין", חניה 0, וסוג העסקה נגזר עם DEAL_GUESSED', bare.floor === null && bare.elevator === false && bare.parking === 0 && bare.deal === 'sale' && bare.flags?.includes('DEAL_GUESSED') === true, bare)
    check('נכס שנמכר, שעסקתו נסגרה או שהוקפא אינו פעיל', toMatchProperty({ ...card, listing: 'sold' })!.status === 'sold' && toMatchProperty({ ...card, status: 'closed' })!.status === 'sold' && toMatchProperty({ ...card, listing: 'frozen' })!.status === 'in_deal')
    check('נכס מסחרי ומגרש: חדרים null', toMatchProperty({ ...card, category: 'office', ptype: 'משרד', rooms: '-' })!.rooms === null && toMatchProperty({ ...card, category: 'office', ptype: 'משרד' })!.group === 'business' && toMatchProperty({ ...card, ptype: 'מגרש' })!.rooms === null)

    const post = { id: 'post1', topicId: 'coop', authorId: 'b2', city: TA, time: '', body: '', likes: 0, comments: [], title: 'דירת 4 חדרים', property: { area: 'תל אביב - נוה צדק', rooms: '4', price: 3_700_000, deal: 'sale', kind: 'דירה', group: 'home', street: 'שבזי', floor: 'קרקע', parking: 2, elevator: true, extra: ['ממ"ד'], showPrice: false } } as unknown as CommunityItem
    const pp = toMatchProperty(post)!
    check('נכס שפורסם בקהילה: מחיר מוסתר מסומן, וההתאמה על המחיר האמיתי', pp.hidePrice === true && pp.price === 3_700_000 && pp.hood === 'נוה צדק' && pp.floor === 0 && pp.elevator === true && pp.parking === 2 && match(pp, S()).score === 96, pp)
    check('פוסט שאינו נכס אינו נכס', toMatchProperty({ ...post, property: undefined } as CommunityItem) === null && toMatchSearch(post) === null)

    const ask = { id: 'post2', topicId: 'seeking', authorId: 'b3', city: TA, time: '', body: '', likes: 0, comments: [], at: Date.UTC(2026, 11, 1), search: { cities: [TA], neighborhoods: ['נווה צדק'], kinds: ['דירה'], group: 'home', deal: 'sale', roomsMin: 3, roomsMax: 4, budget: 3_800_000, budgetMin: 3_000_000, wants: ['חניה', 'מעלית', 'מרפסת שמש'], streets: ['שבזי'] } } as unknown as CommunityItem
    const ms = toMatchSearch(ask)!
    check('בקשה בקהילה: עיר אחת, אז השכונה והרחוב שלה; חובות מאוצר אחד; תוקף 45 יום', ms.deal === 'sale' && !ms.flags && ms.hoods[0].city === TA && ms.streets[0].city === TA && JSON.stringify(ms.must) === JSON.stringify(['חניה', 'מעלית', 'מרפסת']) && ms.nice.length === 0 && ms.budgetMin === 3_000_000 && ms.expiresAt?.getTime() === Date.UTC(2026, 11, 1) + 45 * 86_400_000, ms)
    check('בקשה בקהילה מול נכס הקהילה: רחוב שביקש, 101', match({ ...pp, extras: toExtras(['ממ"ד', 'מרפסת שמש']) }, ms, { now: new Date(Date.UTC(2026, 11, 30)) }).score === 101)
    check('בקשה שעברו עליה 45 יום פגה', match(pp, { ...ms, must: [] }, { now: new Date(Date.UTC(2027, 0, 20)) }).gate === 'G3 expired')
    const old = toMatchSearch({ ...ask, at: undefined, search: { cities: [TA], roomsMin: 2, roomsMax: 3, budget: 5_500, wants: [] } } as unknown as CommunityItem)!
    check('בקשה בלי סוג עסקה: נגזר כמו היום (5,500 הוא שכירות) עם DEAL_GUESSED, ובלי תוקף ידוע', old.deal === 'rent' && old.flags?.includes('DEAL_GUESSED') === true && old.expiresAt === null && match(P({ deal: 'rent', price: 5_400, rooms: 3 }), old).flags.includes('DEAL_GUESSED'), old)
    const twoSpec = (search: Record<string, unknown>, o = {}) => toMatchSearch({ ...ask, search: { ...ask.search!, streets: [], wants: [], ...search } } as CommunityItem, o)!
    const NOW = { now: new Date(Date.UTC(2026, 11, 30)) }
    // (א) the user's case, through the adapter and with the lists as they are: תל אביב + נווה צדק, and גבעתיים
    const two = twoSpec({ cities: [TA, 'גבעתיים'] })
    check('(א) תל אביב + נווה צדק, ועוד גבעתיים: השכונה משויכת לתל אביב לפי הרשימה, בלי דגל', two.hoods.length === 1 && two.hoods[0].city === TA && !two.flags, two)
    const aGiv = match(P({ city: 'גבעתיים', hood: 'בורוכוב', street: 'ויצמן' }), two, NOW)
    const aHood = match(P(), two, NOW)
    const aFar = match(P({ hood: "רמת אביב ג'", street: 'אחימאיר' }), two, NOW)
    check('(א) נכס בגבעתיים: בתוך האזור, L של 0.85', aGiv.label !== 'none' && aGiv.parts.L === 0.85, aGiv)
    check('(א) נכס בנווה צדק: L של 0.9', aHood.label !== 'none' && aHood.parts.L === 0.9, aHood)
    check('(א) נכס ברמת אביב ג\': נפסל ב-G4', aFar.gate === 'G4 location', aFar)
    // (ב) one name in two cities of the search
    const LISTS = { 'עיר א': ['הגפן', 'הדקל'], 'עיר ב': ['הגפן', 'הזית'], 'עיר ג': ['הברוש'] }
    const both = twoSpec({ cities: ['עיר א', 'עיר ב', 'עיר ג'], neighborhoods: ['הגפן'] }, { hoodLists: LISTS })
    check('(ב) שכונה עם אותו שם בשתי ערים שבבקשה משויכת לשתיהן, ולא לעיר השלישית', both.hoods.length === 2 && both.hoods.map((h) => h.city).join('|') === 'עיר א|עיר ב' && !both.flags, both)
    check('(ב) נכס ב"הגפן" בכל אחת משתי הערים: L של 0.9; שכונה אחרת בהן נפסלת; העיר השלישית כולה (0.85)', match(P({ city: 'עיר א', hood: 'הגפן' }), both, NOW).parts.L === 0.9 && match(P({ city: 'עיר ב', hood: 'הגפן' }), both, NOW).parts.L === 0.9 && match(P({ city: 'עיר א', hood: 'הדקל', street: '' }), both, NOW).gate === 'G4 location' && match(P({ city: 'עיר ב', hood: 'הזית', street: '' }), both, NOW).gate === 'G4 location' && match(P({ city: 'עיר ג', hood: 'הברוש' }), both, NOW).parts.L === 0.85)
    if (geo) {
      const real = twoSpec({ cities: [TA, 'גבעתיים'], neighborhoods: ['נחלת יצחק'] }, { hoodLists: geo })
      check('(ב) ברשימות האמיתיות של public/geo: "נחלת יצחק" מופיעה גם בתל אביב וגם בגבעתיים, ומשויכת לשתיהן', real.hoods.length === 2 && real.hoods.some((h) => h.city === TA) && real.hoods.some((h) => h.city === 'גבעתיים') && !real.flags, real)
      const givOnly = twoSpec({ cities: [TA, 'גבעתיים'], neighborhoods: ['בורוכוב'] }, { hoodLists: geo })
      check('ברשימות האמיתיות: "בורוכוב" משויכת לגבעתיים בלבד, ותל אביב נחשבת כולה', givOnly.hoods.length === 1 && givOnly.hoods[0].city === 'גבעתיים' && match(P({ hood: 'צהלה' }), givOnly, NOW).parts.L === 0.85 && match(P({ city: 'גבעתיים', hood: 'בורוכוב' }), givOnly, NOW).parts.L === 0.9 && match(P({ city: 'גבעתיים', hood: 'ארלוזורוב', street: '' }), givOnly, NOW).gate === 'G4 location', givOnly)
    }
    // (ג) a neighbourhood no list knows
    const odd = twoSpec({ cities: [TA, 'גבעתיים'], neighborhoods: ['נווה צדק', 'שכונה שאין באף רשימה'] })
    check('(ג) שכונה לא מוכרת: נשמרת בלי עיר ומסומנת HOOD_CITY_UNKNOWN', odd.hoods.length === 2 && odd.hoods[1].city === '' && odd.flags?.includes('HOOD_CITY_UNKNOWN') === true && match(P(), odd, NOW).flags.includes('HOOD_CITY_UNKNOWN'), odd)
    check('(ג) שכונה לא מוכרת לא מבטלת "כל העיר" של גבעתיים: נכס שם עם L של 0.85', match(P({ city: 'גבעתיים', hood: 'בורוכוב', street: 'ויצמן' }), odd, NOW).parts.L === 0.85)
    check('(ג) וגם לא מרחיבה את תל אביב: נכס ברמת אביב ג\' עדיין נפסל ב-G4, ונכס בנווה צדק 0.9', match(P({ hood: "רמת אביב ג'", street: 'אחימאיר' }), odd, NOW).gate === 'G4 location' && match(P(), odd, NOW).parts.L === 0.9)
    const onlyOdd = twoSpec({ cities: [TA, 'גבעתיים'], neighborhoods: ['שכונה שאין באף רשימה'] })
    check('(ג) רק שכונה לא מוכרת: שתי הערים כולן (0.85), ונכס שהשכונה שלו בשם הזה 0.9', match(P({ hood: 'צהלה' }), onlyOdd, NOW).parts.L === 0.85 && match(P({ city: 'גבעתיים', hood: 'בורוכוב' }), onlyOdd, NOW).parts.L === 0.85 && match(P({ city: 'גבעתיים', hood: 'שכונה שאין באף רשימה' }), onlyOdd, NOW).parts.L === 0.9)
    const one = twoSpec({ cities: ['חולון'], neighborhoods: ['שכונה שאין באף רשימה'] })
    check('עיר אחת בבקשה: כל שכונה שלה, גם כשאין רשימה, בלי דגל', one.hoods[0].city === 'חולון' && !one.flags && match(P({ city: 'חולון', hood: 'אחרת', street: '' }), one, NOW).gate === 'G4 location')
    const st = twoSpec({ cities: [TA, 'גבעתיים'], streets: ['שבזי'] })
    check('רחוב בבקשה עם כמה ערים: בלי עיר, לא נספר, מסומן STREET_CITY_UNKNOWN (ולא HOOD_CITY_UNKNOWN)', st.streets[0].city === '' && st.flags?.includes('STREET_CITY_UNKNOWN') === true && !st.flags?.includes('HOOD_CITY_UNKNOWN') && match(P(), st, NOW).parts.L === 0.9, st)
    const solved = twoSpec({ cities: [TA, 'גבעתיים'], neighborhoods: ['שכונה שאין באף רשימה'], streets: ['שבזי'] }, { cityOf: () => TA })
    check('כמה ערים, עם מי שיודע לאיזו עיר שייכים השכונה והרחוב (cityOf): גובר על הרשימות, בלי דגלים', solved.hoods[0].city === TA && solved.streets[0].city === TA && !solved.flags && match(P({ city: 'גבעתיים', hood: 'בורוכוב', street: 'ויצמן' }), solved, NOW).parts.L === 0.85 && match(P({ hood: 'צהלה' }), solved, NOW).parts.L === 1, solved)

    // ---------------------------------------------------------------- the lift, by its source
    const lift = (property: Record<string, unknown>) => toMatchProperty({ ...post, property: { ...post.property!, ...property } } as CommunityItem)!
    check('מעלית בפוסט בקהילה: השדה "כן" הוא מעלית', lift({ elevator: true, extra: [] }).elevator === true)
    check('מעלית בפוסט בקהילה: השדה "לא" הוא בלי מעלית', lift({ elevator: false, extra: ['ממ"ד'] }).elevator === false)
    check('מעלית בפוסט בקהילה: השדה "לא" קובע גם כשהמילה "מעלית" בתוספות', lift({ elevator: false, extra: ['מעלית', 'ממ"ד'] }).elevator === false && !lift({ elevator: false, extra: ['מעלית', 'ממ"ד'] }).extras.includes('מעלית') && match(lift({ elevator: false, extra: ['מעלית'], floor: '3' }), S()).gate === 'G8 must:מעלית')
    check('מעלית בפוסט ישן בלי השדה: לפי המילה בתוספות', lift({ elevator: undefined, extra: ['מעלית'] }).elevator === true && lift({ elevator: undefined, extra: ['ממ"ד'] }).elevator === false)
    check('מעלית ב-CRM: המילה "מעלית" בתוספות היא כן', toMatchProperty({ ...card, extras: ['מעלית', 'חניה'] })!.elevator === true && match(toMatchProperty({ ...card, extras: ['מעלית'] })!, S()).label === 'strong')
    check('מעלית ב-CRM: בלי המילה בתוספות זה לא, והנכס נפסל למי שמעלית חובה אצלו', toMatchProperty({ ...card, extras: ['ממ"ד', 'מרפסת שמש'] })!.elevator === false && toMatchProperty({ ...card, extras: undefined })!.elevator === false && match(toMatchProperty({ ...card, extras: ['ממ"ד'] })!, S()).gate === 'G8 must:מעלית')
    check('קומה דרך המתאם: "3/8" ב-CRM היא קומה 3 מתוך 8, ושדה floors קודם לטקסט', toMatchProperty({ ...card, floor: '3/8' })!.floor === 3 && toMatchProperty({ ...card, floor: '3/8' })!.totalFloors === 8 && toMatchProperty({ ...card, floor: '3/8', floors: 10 })!.totalFloors === 10 && toMatchProperty({ ...card, floor: 'שתי קומות ומרתף' })!.floor === null)

    const buyer = { id: 'k1', name: '', type: 'buyer', phone: '', about: '', cities: [TA], rooms: 3, sum: 3_200_000, neighborhoods: ['נווה צדק', 'פלורנטין'], kinds: ['דירה'], must: ['חניה', 'מרפסת'] } as unknown as Client
    const cs = toMatchSearch(buyer)!
    check('קונה מה-CRM: סוג העסקה מסוג הלקוח (בלי ניחוש), חדרים ממספר אחד, חובות', cs.deal === 'sale' && !cs.flags && cs.roomsMin === 3 && cs.roomsMax === 3 && cs.budget === 3_200_000 && cs.hoods.length === 2 && cs.must.includes('מרפסת') && cs.expiresAt === null, cs)
    check('שוכר מה-CRM הוא שכירות, ומוכר או משכיר אינם בקשה', toMatchSearch({ ...buyer, type: 'renter', sum: 5_500 } as Client)!.deal === 'rent' && toMatchSearch({ ...buyer, type: 'seller' } as Client) === null && toMatchSearch({ ...buyer, type: 'landlord' } as Client) === null)
    const req = { ...card, id: 'c2', kind: 'client', search: { cities: [TA], roomsMin: 3, roomsMax: 4, budget: 3_800_000, wants: ['חניה'] } } as CrmItem
    check('כרטיס "בקשה" של ה-CRM: בקשה בלי שכונה, סוג וסוג עסקה (כמו שנשמר היום), מסומן DEAL_GUESSED', toMatchSearch(req)!.hoods.length === 0 && toMatchSearch(req)!.kinds.length === 0 && toMatchSearch(req)!.flags?.includes('DEAL_GUESSED') === true && toMatchProperty(req) === null)
  }

  return { checks, table }
}
