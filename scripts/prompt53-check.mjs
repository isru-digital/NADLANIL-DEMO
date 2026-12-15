// פרומפט 53 - בדיקות אוטומטיות: מריץ אחד (scripts/run-all.mjs), נתיב הדפדפן במקום אחד, וייצוב.
// הבדיקה הזו בודקת את המריץ עצמו, לא את האתר. היא לא פותחת דפדפן בעצמה ולא שולחת שום דבר.
// הכשל המכוון הוא זמני: שלוש בדיקות קטנות נכתבות לתיקייה זמנית של המחשב (לא בתוך הפרויקט),
// המריץ מופעל עליהן עם --dir, והן לא נכנסות לקומיט ולא נוגעות באף בדיקה אמיתית.
// מה נבדק כאן:
//  1. עם --only על שלוש בדיקות קטנות אמיתיות הטבלה מודפסת, עם שם, תוצאה, מספר שורות וזמן, והיציאה נקייה.
//  2. כשל מכוון נותן קוד יציאה שונה מאפס, והבדיקה מסומנת "נכשל" אחרי שני ניסיונות.
//  3. בדיקה שנכשלת פעם אחת ועוברת בניסיון השני מסומנת "עבר בניסיון שני", והיציאה נקייה.
//  4. בדיקה שתלויה באחרת רצה אחריה, גם בהרצה חלקית (prompt40 אחרי admin-dash).
//  5. כשהשרת המקומי לא רץ, בדיקת השרת מדולגת בשורה אחת ולא נחשבת ככישלון. שם לא מוכר נעצר עם הודעה.
//  6. הקוד: כל הבדיקות לוקחות את נתיב הדפדפן מ-chrome-path.mjs (חוץ מ-yad2-import שלא נוגעים בה),
//     CHROME_PATH מהסביבה גובר, יש npm run test:all, והאתר, השרת ו-yad2 לא שונו בפרומפט הזה.
// הרצה: node scripts/prompt53-check.mjs
import { spawnSync, execSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const BASE_COMMIT = 'fb30ffe'
const results = []
const check = (name, ok, detail = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : '  [' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ']'}`
  results.push(line)
  if (!ok) console.error(line)
}
const read = (f) => readFileSync(f, 'utf8')
const runner = (args, env = {}) => {
  const r = spawnSync(process.execPath, ['scripts/run-all.mjs', ...args], { encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 })
  return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') }
}
/** the row of one check in the printed table: its words after the name */
const row = (out, name) => out.split(/\r?\n/).filter((l) => new RegExp(`^${name}\\s{2,}`).test(l)).pop() ?? ''

// ================================================================= 1. three small real checks
const logsA = mkdtempSync(join(tmpdir(), 'p53-real-'))
const a = runner(['--only', 'about,principle,crm-menu', '--logs', logsA])
check('three small checks with --only: the run ends clean, with code 0', a.code === 0 && /RUN-ALL: CLEAN/.test(a.out), [a.code, a.out.slice(-400)])
check('the table is printed, with its headings', /בדיקה\s+תוצאה\s+עברו\s+נכשלו\s+זמן/.test(a.out))
for (const n of ['about', 'principle', 'crm-menu']) {
  const r = row(a.out, n)
  check(`the table has a row for ${n}: passed, with how many lines passed and failed, and the time`, /\sעבר(\s| בניסיון שני\s)/.test(r) && /\s[1-9]\d*\s+0\s+\d/.test(r) && /(שנ'|דק')/.test(r), r)
}
check('only the three that were asked for ran', /סך הכול 3 בדיקות: \d עברו, \d עברו בניסיון שני, 0 נכשלו/.test(a.out), a.out.split(/\r?\n/).filter((l) => l.startsWith('סך הכול')))
check('the table and each log are also written to the folder of the logs', existsSync(join(logsA, 'table.txt')) && existsSync(join(logsA, 'table.json')) && ['about', 'principle', 'crm-menu'].every((n) => existsSync(join(logsA, `${n}.log`))))

// ================================================================= 2-4. small checks of this file's own, in a temporary folder
const fix = mkdtempSync(join(tmpdir(), 'p53-fix-'))
const logsB = join(fix, 'logs')
mkdirSync(logsB)
const mark = join(fix, 'second-time.mark').replace(/\\/g, '/')
const order = join(fix, 'order.txt').replace(/\\/g, '/')
writeFileSync(join(fix, 'fine-check.mjs'), `console.log('PASS  one')\nconsole.log('PASS  two')\nconsole.log('ALL CHECKS PASSED')\n`)
// the failure on purpose: it lives only here, in the temporary folder
writeFileSync(join(fix, 'always-fail-check.mjs'), `console.log('PASS  one')\nconsole.log('FAIL  two, on purpose')\nconsole.log('SOME CHECKS FAILED')\nprocess.exit(1)\n`)
writeFileSync(join(fix, 'second-time-check.mjs'), `import { existsSync, writeFileSync } from 'node:fs'\nif (!existsSync('${mark}')) {\n  writeFileSync('${mark}', '1')\n  console.log('FAIL  first time, on purpose')\n  process.exit(1)\n}\nconsole.log('PASS  one')\nconsole.log('PASS  two')\nconsole.log('PASS  three')\n`)
writeFileSync(join(fix, 'quiet-fail-check.mjs'), `console.log('PASS  one')\nconsole.log('FAIL  a line failed, yet the check left with code 0')\n`)
for (const n of ['admin-dash', 'prompt40', 'zz-last']) writeFileSync(join(fix, `${n}-check.mjs`), `import { appendFileSync } from 'node:fs'\nappendFileSync('${order}', '${n},')\nconsole.log('PASS  ran')\n`)

const b = runner(['--dir', fix, '--logs', logsB, '--only', 'fine,always-fail,second-time,quiet-fail'])
check('a failure on purpose gives a code that is not 0', b.code !== 0 && /RUN-ALL: FAILED/.test(b.out), [b.code])
check('the check that always fails is marked "נכשל", with its lines counted (1 passed, 1 failed)', /\sנכשל\s+1\s+1\s/.test(row(b.out, 'always-fail')), row(b.out, 'always-fail'))
check('it was run a second time, alone, before it was called failed', /ניסיון שני, כל אחת לבד/.test(b.out) && /always-fail: נכשל גם בניסיון השני/.test(b.out) && existsSync(join(logsB, 'always-fail.second.log')))
check('a check that passes on its second run is marked "עבר בניסיון שני", with the lines of the run that passed', /\sעבר בניסיון שני\s+3\s+0\s/.test(row(b.out, 'second-time')), row(b.out, 'second-time'))
check('a check that passed stays "עבר" and is not run again', /\sעבר\s+2\s+0\s/.test(row(b.out, 'fine')) && !existsSync(join(logsB, 'fine.second.log')), row(b.out, 'fine'))
check('a check whose line failed counts as failed even if it left with code 0', /\sנכשל\s+1\s+1\s/.test(row(b.out, 'quiet-fail')), row(b.out, 'quiet-fail'))
check('the last line names what failed also the second time', /נכשלו גם בניסיון השני: always-fail, quiet-fail/.test(b.out), b.out.split(/\r?\n/).filter((l) => l.startsWith('נכשלו גם')))
check('the summary counts them: 1 passed, 1 on the second run, 2 failed', /סך הכול 4 בדיקות: 1 עברו, 1 עברו בניסיון שני, 2 נכשלו/.test(b.out), b.out.split(/\r?\n/).filter((l) => l.startsWith('סך הכול')))

// alone, the check that passes the second time does not make the run fail
// a fresh mark, so it fails once again and then passes
writeFileSync(join(fix, 'second-time-check.mjs'), read(join(fix, 'second-time-check.mjs')).replaceAll(mark, mark + '2'))
const c = runner(['--dir', fix, '--logs', logsB, '--only', 'fine,second-time'])
check('with only a check that passes on the second run, the code is 0 and the run is clean', c.code === 0 && /RUN-ALL: CLEAN/.test(c.out) && /\sעבר בניסיון שני\s/.test(row(c.out, 'second-time')), [c.code, row(c.out, 'second-time')])

// the order: prompt40 after admin-dash, in a partial run too
const d = runner(['--dir', fix, '--logs', logsB, '--only', 'prompt40'])
check('a partial run of prompt40 takes admin-dash along, and runs it first', d.code === 0 && read(order) === 'admin-dash,prompt40,', read(order))
writeFileSync(order, '')
const e = runner(['--dir', fix, '--logs', logsB, '--only', 'zz-last,prompt40,admin-dash'])
check('whatever the order of the names, the run keeps its own order: admin-dash, prompt40, and the rest by name', e.code === 0 && read(order) === 'admin-dash,prompt40,zz-last,', read(order))

// ================================================================= 5. the server test and an unknown name
const s = runner(['--only', 'server-test', '--logs', logsA], { BASE_API: 'http://localhost:59998' })
check('with no local server, the server test is skipped in one line and the run does not fail', s.code === 0 && s.out.split(/\r?\n/).filter((l) => /השרת המקומי .* לא רץ/.test(l)).length === 1 && /דולג \(השרת לא רץ\)/.test(row(s.out, 'server-test')), [s.code, row(s.out, 'server-test')])
const u = runner(['--only', 'nothing-like-this'])
check('a name that is no check stops the run with a message', u.code === 2 && /אין בדיקה בשם: nothing-like-this/.test(u.out), [u.code, u.out.slice(0, 120)])

// ================================================================= 6. the code
const checks = readdirSync('scripts').filter((f) => f.endsWith('-check.mjs'))
const OLD = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const viaHelper = checks.filter((f) => f !== 'yad2-import-check.mjs' && f !== 'prompt53-check.mjs').filter((f) => !read(join('scripts', f)).includes("./chrome-path.mjs") || read(join('scripts', f)).includes(OLD))
check('every check that opens a browser takes its path from chrome-path.mjs, and none keeps the Windows path of its own', viaHelper.length === 0, viaHelper)
const envPath = spawnSync(process.execPath, ['-e', "import('./scripts/chrome-path.mjs').then((m) => console.log(m.CHROME_PATH))"], { encoding: 'utf8', env: { ...process.env, CHROME_PATH: '/opt/somewhere/chrome' } }).stdout.trim()
const noEnv = { ...process.env }
delete noEnv.CHROME_PATH
const defPath = spawnSync(process.execPath, ['-e', "import('./scripts/chrome-path.mjs').then((m) => console.log(m.CHROME_PATH))"], { encoding: 'utf8', env: noEnv }).stdout.trim()
check('CHROME_PATH of the environment wins, and with none the Windows path is used', envPath === '/opt/somewhere/chrome' && defPath === OLD, [envPath, defPath])
// the commit of this prompt, once there is one; until then, the folder as it is
const own = execSync('git log --diff-filter=A --format=%h -1 -- scripts/run-all.mjs', { encoding: 'utf8' }).trim()
check('package.json has the command test:all and tsx for the checks (approved), and nothing else of it changed', JSON.parse(read('package.json')).scripts['test:all'] === 'node scripts/run-all.mjs' && !!JSON.parse(read('package.json')).devDependencies.tsx && execSync(`git diff --numstat ${BASE_COMMIT} ${own} -- package.json`, { encoding: 'utf8' }).trim().replace(/\s+/g, ' ').startsWith('3 1 '))
check('the runner changes no check and no file of the site: it writes only into its folder of logs', (read('scripts/run-all.mjs').match(/writeFileSync\(/g) ?? []).length === 3 && [...read('scripts/run-all.mjs').matchAll(/writeFileSync\(join\((\w+)/g)].every((m) => m[1] === 'logs') && !/unlink|rmSync|rename/.test(read('scripts/run-all.mjs')))
const changed = execSync(`git diff --name-only ${BASE_COMMIT} ${own} --`, { encoding: 'utf8' }).split('\n').filter(Boolean)
check('the site was not changed: nothing in src, in the server, in public or in index.html', !changed.some((f) => /^(src|server|public)\/|^index.*\.html$/.test(f)), changed.filter((f) => !f.startsWith('scripts/')))
check('yad2.ts and the check of the yad2 import were not touched', !changed.some((f) => /yad2/.test(f)))
check('only checks, the runner, the helper and package.json were changed', changed.every((f) => /^scripts\/[\w-]+(-check|-flow)\.mjs$/.test(f) || ['scripts/run-all.mjs', 'scripts/chrome-path.mjs', 'package.json', 'package-lock.json'].includes(f)), changed.filter((f) => !/^scripts\//.test(f)))
check('no file was deleted', execSync(`git diff --name-only --diff-filter=D ${BASE_COMMIT} ${own} --`, { encoding: 'utf8' }).trim() === '')
const STABLE = ['crm-tidy', 'post-form', 'pickers', 'admin-dash', 'buyer-form', 'client-phone', 'crm-form', 'crm-menu', 'hood-map', 'day-night', 'stage-a', 'agent', 'prompt19', 'prompt40', 'categories', 'prompt37', 'prompt44', 'kehila', 'logo-home']
const loose = STABLE.filter((n) => {
  const t = read(`scripts/${n}-check.mjs`)
  return !/const wait = \(ms\) => settle\(\(\) => browser, ms\)/.test(t) || !/await closeSafely\(browser\)/.test(t) || !/(guard\(\(\) => browser\)|process\.on\('unhandledRejection')/.test(t) || /const wait = \(ms\) => new Promise/.test(t)
})
check('the 19 checks that were known as unstable wait for the page to settle, close the browser safely, and close it on a crash', loose.length === 0, loose)
check('no long dashes in the new files', ['scripts/run-all.mjs', 'scripts/chrome-path.mjs', 'scripts/prompt53-check.mjs'].every((f) => !/[\u2013\u2014]/.test(read(f))))

console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
console.log(failed ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED')
process.exit(failed ? 1 : 0)
