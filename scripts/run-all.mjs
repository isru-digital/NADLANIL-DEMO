// המריץ של כל הבדיקות האוטומטיות (פרומפט 53). פקודה אחת: npm run test:all
// מה הוא עושה:
//  - מריץ את כל scripts/*-check.mjs אחד אחרי השני, ואחריהם את topics-flow (מחשב וטלפון),
//    ובנפרד את server/test.mjs מול השרת המקומי. אם השרת המקומי לא רץ, הוא כותב את זה בשורה אחת ולא נכשל.
//  - בדיקה שתלויה באחרת רצה אחריה (prompt40 אחרי admin-dash), גם בהרצה חלקית וגם בניסיון השני.
//  - בדיקה שנכשלה מורצת שוב פעם אחת לבד, בסוף. אם עברה, היא מסומנת "עבר בניסיון שני".
//  - בסוף מודפסת טבלה: שם, עבר או נכשל, כמה שורות עברו ונכשלו, וכמה זמן.
//  - קוד היציאה שונה מאפס רק אם בדיקה נכשלה גם בניסיון השני.
// הסקריפט לא משנה שום בדיקה ושום קובץ של האתר. הוא רק מריץ, קורא את הפלט וכותב יומנים.
// אפשרויות:
//   --only שם1,שם2   הרצה חלקית (השם בלי "-check.mjs", למשל: about,wording,server-test)
//   --logs תיקייה     לאן לכתוב את היומנים והטבלה (ברירת מחדל: _visual/run-all)
//   --dir תיקייה      תיקיית בדיקות אחרת (משמש את prompt53-check, שבודק את המריץ על בדיקות קטנות משלו)
//   --live           להריץ גם את login-live-check, שפונה לאתר החי. בלי זה היא מדולגת.
import { spawn, execSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const arg = (name) => {
  const i = process.argv.indexOf(name)
  return i > -1 ? process.argv[i + 1] : undefined
}
const dir = resolve(arg('--dir') ?? 'scripts')
const own = !arg('--dir') // the project's own checks: the extras and the server test belong to them only
const logs = resolve(arg('--logs') ?? '_visual/run-all')
const only = arg('--only')?.split(',').map((s) => s.trim().replace(/-check(\.mjs)?$/, '')).filter(Boolean)
const live = process.argv.includes('--live')
const LIMIT = 25 * 60 * 1000 // no single check may hold the run for more than 25 minutes
const API = process.env.BASE_API ?? 'http://localhost:8787'
mkdirSync(logs, { recursive: true })

/** a check that reads what another one left on the local server runs after it */
const AFTER = { prompt40: ['admin-dash'] }
/** checks that speak to the live site: never part of a usual run */
const LIVE = ['login-live']

// ----------------------------------------------------------------- the list
const jobs = readdirSync(dir)
  .filter((f) => f.endsWith('-check.mjs'))
  .sort()
  .map((f) => ({ name: f.replace(/-check\.mjs$/, ''), cmd: [join(dir, f)] }))
if (own) {
  jobs.push({ name: 'topics-flow', cmd: [join(dir, 'topics-flow.mjs'), join(logs, 'shots-topics')] })
  jobs.push({ name: 'topics-flow-mobile', cmd: [join(dir, 'topics-flow.mjs'), join(logs, 'shots-topics-m'), 'mobile'] })
  jobs.push({ name: 'server-test', cmd: [resolve('server/test.mjs')], server: true })
}
const known = new Set(jobs.map((j) => j.name))
const unknown = (only ?? []).filter((n) => !known.has(n))
if (unknown.length) {
  console.error(`אין בדיקה בשם: ${unknown.join(', ')}`)
  process.exit(2)
}
// a partial run takes along what its checks depend on, in the right order
const wanted = only ? new Set(only.flatMap((n) => [...(AFTER[n] ?? []), n])) : null
const list = jobs.filter((j) => (wanted ? wanted.has(j.name) : live || !LIVE.includes(j.name)))
const skippedLive = !wanted && !live ? jobs.filter((j) => LIVE.includes(j.name)).map((j) => j.name) : []
// dependencies first: stable, so everything else keeps its alphabetical place
for (const [late, firsts] of Object.entries(AFTER)) {
  const at = list.findIndex((j) => j.name === late)
  for (const first of firsts) {
    const from = list.findIndex((j) => j.name === first)
    if (at > -1 && from > at) list.splice(at, 0, ...list.splice(from, 1))
  }
}

// ----------------------------------------------------------------- running one check
const serverUp = async () => {
  try {
    const c = new AbortController()
    const t = setTimeout(() => c.abort(), 4000)
    await fetch(API + '/', { signal: c.signal })
    clearTimeout(t)
    return true
  } catch {
    return false
  }
}
const killTree = (pid) => {
  try {
    if (process.platform === 'win32') execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' })
    else process.kill(-pid, 'SIGKILL')
  } catch {
    /* already gone */
  }
}
/** what a check wrote: its lines of PASS and FAIL (or the marks of the older checks) */
const count = (text) => {
  const lines = text.split(/\r?\n/)
  let pass = lines.filter((l) => /^PASS\b/.test(l)).length
  // a check may print a failed line twice (as it happens, and again in its summary): each line counts once
  let fail = new Set(lines.filter((l) => /^FAIL\b/.test(l))).size
  if (pass + fail === 0) {
    pass = lines.filter((l) => /^\s*(✓|✔|ok\b)/.test(l)).length
    fail = lines.filter((l) => /^\s*(✗|✘|not ok\b)/.test(l) || /\bFAIL\b/.test(l)).length
  }
  // a check that prints only its last line ("39 passed, 0 failed" or "26/28 checks passed")
  if (pass + fail === 0) {
    const sum = text.match(/(\d+) passed, (\d+) failed/g)?.pop()?.match(/(\d+) passed, (\d+) failed/)
    const of = text.match(/(\d+)\/(\d+) checks passed/g)?.pop()?.match(/(\d+)\/(\d+)/)
    if (sum) [pass, fail] = [+sum[1], +sum[2]]
    else if (of) [pass, fail] = [+of[1], +of[2] - +of[1]]
  }
  return { pass, fail }
}
const run = (job, attempt) =>
  new Promise((done) => {
    const started = Date.now()
    let text = ''
    let late = false
    const child = spawn(process.execPath, job.cmd, { cwd: process.cwd(), env: process.env, detached: process.platform !== 'win32' })
    const timer = setTimeout(() => {
      late = true
      killTree(child.pid)
    }, LIMIT)
    child.stdout.on('data', (d) => (text += d))
    child.stderr.on('data', (d) => (text += d))
    child.on('close', (code) => {
      clearTimeout(timer)
      writeFileSync(join(logs, `${job.name}${attempt > 1 ? '.second' : ''}.log`), text)
      const { pass, fail } = count(text)
      const crashed = /(^|\n)CRASH\b|ProtocolError|TimeoutError|Error \[/.test(text) && code !== 0
      done({ ok: code === 0 && fail === 0 && !late, code, pass, fail, late, crashed, ms: Date.now() - started })
    })
  })

// ----------------------------------------------------------------- the run
const time = (ms) => (ms >= 60000 ? `${Math.floor(ms / 60000)}:${String(Math.round((ms % 60000) / 1000)).padStart(2, '0')} דק'` : `${(ms / 1000).toFixed(1)} שנ'`)
const began = Date.now()
const rows = []
console.log(`מריץ ${list.length} בדיקות, אחת אחרי השנייה. יומנים: ${logs}`)
if (skippedLive.length) console.log(`מדולגת (פונה לאתר החי, רק עם --live): ${skippedLive.join(', ')}`)
for (const [i, job] of list.entries()) {
  if (job.server && !(await serverUp())) {
    console.log(`[${i + 1}/${list.length}] ${job.name}: השרת המקומי (${API}) לא רץ, הבדיקה מדולגת ולא נחשבת ככישלון`)
    rows.push({ name: job.name, state: 'skipped', pass: 0, fail: 0, ms: 0 })
    continue
  }
  const r = await run(job, 1)
  console.log(`[${i + 1}/${list.length}] ${job.name}: ${r.ok ? 'עבר' : 'נכשל'} (${r.pass} עברו, ${r.fail} נכשלו${r.late ? ', נעצרה אחרי 25 דקות' : r.crashed ? ', נעצרה באמצע' : ''}) ${time(r.ms)}`)
  rows.push({ name: job.name, job, state: r.ok ? 'passed' : 'failed', first: r, ...r })
}

// a check that failed runs once more, alone, after everything else. What it depends on runs before it again.
const again = rows.filter((r) => r.state === 'failed')
if (again.length) console.log(`\nניסיון שני, כל אחת לבד: ${again.map((r) => r.name).join(', ')}`)
for (const row of again) {
  for (const dep of AFTER[row.name] ?? []) {
    const d = jobs.find((j) => j.name === dep)
    if (d) {
      const dr = await run(d, 2)
      console.log(`  קודם ${dep} (${row.name} תלויה בה): ${dr.ok ? 'עבר' : 'נכשל'}`)
    }
  }
  const r = await run(row.job, 2)
  console.log(`  ${row.name}: ${r.ok ? 'עבר בניסיון שני' : 'נכשל גם בניסיון השני'} (${r.pass} עברו, ${r.fail} נכשלו) ${time(r.ms)}`)
  Object.assign(row, { state: r.ok ? 'second' : 'failed', pass: r.pass, fail: r.fail, code: r.code, late: r.late, crashed: r.crashed, ms: row.ms + r.ms })
}

// ----------------------------------------------------------------- the table
const WORD = { passed: 'עבר', second: 'עבר בניסיון שני', failed: 'נכשל', skipped: 'דולג (השרת לא רץ)' }
const pad = (s, n) => String(s) + ' '.repeat(Math.max(0, n - String(s).length))
const wide = Math.max(22, ...rows.map((r) => r.name.length + 2))
const head = `${pad('בדיקה', wide)}${pad('תוצאה', 22)}${pad('עברו', 8)}${pad('נכשלו', 8)}זמן`
const out = ['', head, '-'.repeat(head.length + 6)]
for (const r of rows) out.push(`${pad(r.name, wide)}${pad(WORD[r.state], 22)}${pad(r.pass, 8)}${pad(r.fail, 8)}${time(r.ms)}${r.state === 'failed' && (r.late || r.crashed) ? (r.late ? '  (נעצרה אחרי 25 דקות)' : '  (נעצרה באמצע)') : ''}`)
const n = (s) => rows.filter((r) => r.state === s).length
out.push('-'.repeat(head.length + 6))
out.push(`סך הכול ${rows.length} בדיקות: ${n('passed')} עברו, ${n('second')} עברו בניסיון שני, ${n('failed')} נכשלו${n('skipped') ? `, ${n('skipped')} דולגו` : ''}. שורות: ${rows.reduce((a, r) => a + r.pass, 0)} עברו, ${rows.reduce((a, r) => a + r.fail, 0)} נכשלו. זמן כולל: ${time(Date.now() - began)}`)
if (n('failed')) out.push(`נכשלו גם בניסיון השני: ${rows.filter((r) => r.state === 'failed').map((r) => r.name).join(', ')}`)
out.push(n('failed') ? 'RUN-ALL: FAILED' : 'RUN-ALL: CLEAN')
console.log(out.join('\n'))
writeFileSync(join(logs, 'table.txt'), out.join('\n') + '\n')
writeFileSync(join(logs, 'table.json'), JSON.stringify(rows.map(({ job, first, ...r }) => r), null, 2))
process.exit(n('failed') ? 1 : 0)
