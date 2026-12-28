/**
 * Prompt 103: the server's copy of src/config/cleanAddress.ts, rule for rule, so a building's or a flat's number is
 * already gone from the raw JSON and not only from the page that shows it. The two files must stay the same:
 * scripts/prompt103-check.mjs runs both over one list of streets and texts and compares the answers.
 * Goes out: "14א", "8/4", "דירה 5", "ברחוב הרצל 12 דירה 5". Stays: "ה-5 במאי", "צ"ג בנות", "4 חדרים", "98 מ"ר", "קומה 3".
 */

/** words that only lead to a number; alone they are not a street */
const LEADS = /(?:^|[\s,])(?:דירה|דירת|בית|בניין|בנין|כניסה|קומה|מגרש|מספר|מס['׳]?|סמ['׳]?|ה)$/
const NOT_A_NAME = /^(?:רחוב|רח['׳]?|שדרות|שד['׳]?|שדרת|סמטה|סמטת|דרך|כיכר|ככר|מעבר|מבוא|שביל|כביש|גוש|גדוד|יחידה|גבעה|ה|ב)$/
/** a flat or an entrance that is said with a letter: "דירה ג'", "כניסה ב" */
const BY_LETTER = /[\s,]+(?:דירה|כניסה|בניין|בנין)\s+[א-ת]['׳]?(?=[\s,]|$).*$/
const MONTH = /^\s*ב(?:ינואר|פברואר|מרץ|מרס|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר)/

/** does the number belong to the name? */
const inName = (before, after) =>
  MONTH.test(after) || (/(?:^|\s)ה\s?[-־]\s?$/.test(before) && /^\s*[א-ת]{2}/.test(after)) || (/^(?:כיכר|ככר)\s$/.test(before) && /^\s*ה[א-ת]{2}/.test(after))

export function cleanStreet(street) {
  let s = (street ?? '').replace(/\s+/g, ' ').trim().replace(BY_LETTER, '')
  // a number that was typed before the name: "14 הדקל", "8/4 הרצל"
  while (/^\d/.test(s) && !MONTH.test(s.replace(/^\d+/, ''))) s = s.replace(/^\d+[\s,/\\.־-]*/, '')
  for (const m of s.matchAll(/\d+/g)) {
    if (inName(s.slice(0, m.index), s.slice(m.index + m[0].length))) continue
    s = s.slice(0, m.index)
    for (let was = ''; was !== s; ) {
      was = s
      s = s.replace(/[\s,/\\.(#:־-]+$/, '').replace(LEADS, '')
    }
    break
  }
  s = s.replace(/^[\s,]+|[\s,]+$/g, '')
  return NOT_A_NAME.test(s) ? '' : s
}

const safe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const NUMBER = String.raw`\d+[א-ת]?(?:\s?[/\\]\s?\d+[א-ת]?)?(?![א-ת\d]|[.,]\d)`
/** after a bare number: the end of the words, or another part of an address. "4 חדרים" and "120 מ"ר" are not one */
const CLOSED = String.raw`(?=\s*(?:$|[,.;:)\n]|ו?ב?(?:דירה|קומה|כניסה|בניין|בנין)(?![א-ת])))`
const NOT_A_SIZE = String.raw`(?!\s*(?:חד|מ["״']|מטר|קומ|דונם|דק|שנ|ש["״]ח|₪|%|אלף|מיליון|מליון))`

/**
 * Free words that a buyer reads (a title, a description): the number after the property's own street, after any
 * "רחוב ...", and after "דירה", "בניין" or "בית" goes out. Rooms, sizes and prices stay.
 */
export function hideNumbers(text, street = '') {
  const src = text ?? ''
  const name = cleanStreet(street)
  let out = src
  if (name.length >= 2) out = out.replace(new RegExp(String.raw`(${safe(name)})[\s,]*(?:מספר\s*|מס['׳]?\s*)?${NUMBER}${NOT_A_SIZE}`, 'g'), '$1')
  out = out
    // the flat first: with its number still there, "ברחוב הרצל דירה 5" would lose the number and keep the word
    .replace(new RegExp(String.raw`[ \t,]*(^|[\s,(])[בלהמו]?(?:דירה|בניין|בנין|בית|כניסה)\s+(?:(?:מספר|מס['׳]?)\s*${NUMBER}${NOT_A_SIZE}|${NUMBER}${CLOSED})`, 'gm'), '$1')
    .replace(new RegExp(String.raw`((?:^|[\s,(])[בלהמו]?(?:רחוב|רח['׳])(?:\s+[א-ת"׳״']+){1,3})\s+${NUMBER}${CLOSED}`, 'g'), '$1')
  if (out === src) return src
  return out.replace(/[ \t]*,(?=[ \t]*[.,\n]|[ \t]*$)/g, '').replace(/[ \t]{2,}/g, ' ').replace(/ +([.,])/g, '$1').trim()
}
