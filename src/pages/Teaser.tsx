import { useEffect } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { ArrowLeft, Lock } from 'lucide-react'
import { PLATFORM_NAME } from '../config'
import { TEASER_TITLE } from '../config/launchMode'
import { session } from '../auth/session'
import { EARLY_PATH } from '../community/EarlySignup'
import '../styles/teaser.css'

/**
 * Prompt 85: the home page while the office's site waits behind NADLANUP_TEASER_MODE (config/launchMode.ts): a dark
 * page on which a skyline is being drawn, "coming soon", and one clear way to the free community. Nothing here says
 * what the office will be: no price, no promise, no detail. The office's own pages are all still in the code.
 */
const TOWERS = [
  'M40 380V262H118V380',
  'M140 380V196H182V164H226V380',
  'M252 380V132L300 96L348 132V380',
  'M372 380V228H448V380',
  'M476 380V70H548V380',
  'M512 70V22',
  'M576 380V158H606V118H668V158H698V380',
  'M637 118V44M604 44H712M700 44V74',
  'M724 380V246H796V380',
  'M824 380V98Q874 52 924 98V380',
  'M952 380V206H1012V174H1056V380',
  'M1082 380V268H1162V380',
]
/** the lit windows of three towers: [first x, first y, columns, rows, step x, step y] */
const WINDOWS: [number, number, number, number, number, number][] = [
  [268, 152, 3, 6, 28, 38],
  [489, 92, 3, 8, 20, 34],
  [842, 124, 4, 7, 21, 36],
]
const LOCKED = ['פלטפורמה חדשה', 'כלי עבודה מתקדמים', 'מודל אחר בענף']

export default function Teaser() {
  const { search } = useLocation()
  useEffect(() => {
    const prev = document.title
    document.title = TEASER_TITLE
    return () => {
      document.title = prev
    }
  }, [])

  return (
    <div className="tz" data-teaser>
      <div className="tz-grid" aria-hidden />
      <header className="tz-top">
        <img src={`${import.meta.env.BASE_URL}brand/nadlanup-ongreen.png`} alt={PLATFORM_NAME} width={160} height={40} />
      </header>

      <main className="tz-main">
        <p className="tz-tag">
          <i aria-hidden />
          בונים פה שינוי
        </p>
        <h1>המהפך של עולם התיווך</h1>
        <p className="tz-soon" aria-label="בקרוב">
          <span aria-hidden>ב-ק-ר-ו-ב</span>
        </p>

        <svg className="tz-sky" viewBox="0 0 1200 400" preserveAspectRatio="xMidYMax meet" aria-hidden data-skyline>
          <g className="tz-halo">
            {TOWERS.map((d) => (
              <path key={d} d={d} />
            ))}
          </g>
          <g className="tz-lights">
            {WINDOWS.flatMap(([x, y, cols, rows, dx, dy], w) =>
              Array.from({ length: cols * rows }, (_, i) => [i % cols, Math.floor(i / cols)])
                .filter(([c, r]) => (c * 7 + r * 3 + w) % 4 !== 0)
                .map(([c, r]) => <rect key={`${w}-${c}-${r}`} x={x + c * dx} y={y + r * dy} width={9} height={13} rx={1.5} style={{ animationDelay: `${2.6 + ((c * 5 + r * 3 + w * 2) % 9) * 0.16}s` }} />),
            )}
          </g>
          <g className="tz-lines">
            <path d="M0 380H1200" pathLength={1} style={{ animationDelay: '0s' }} />
            {TOWERS.map((d, i) => (
              <path key={d} d={d} pathLength={1} style={{ animationDelay: `${0.25 + i * 0.2}s` }} />
            ))}
          </g>
        </svg>

        <section className="tz-bridge" aria-label="קהילת מתווכים לעסקאות">
          <p>בינתיים - קהילת מתווכים לעסקאות כבר פתוחה בחינם.</p>
          <Link className="tz-go" to={{ pathname: EARLY_PATH, search }} data-act="teaser-join">
            הצטרפו לקהילה עכשיו
            <ArrowLeft aria-hidden />
          </Link>
          <Link className="tz-in" to={session ? '/app' : '/kehila/login'} data-act="teaser-login">
            כבר חברים בקהילה? <strong>כניסה</strong>
          </Link>
        </section>

        <ul className="tz-locked" aria-label="מה בדרך">
          {LOCKED.map((name) => (
            <li key={name}>
              <i aria-hidden>
                <Lock />
              </i>
              <span>{name}</span>
              <em>בקרוב</em>
            </li>
          ))}
        </ul>
      </main>

      <footer className="tz-foot">
        <Link to="/privacy">מדיניות פרטיות</Link>
      </footer>
    </div>
  )
}

/** An address of the office while the teaser is up: it leads to the teaser, and keeps the campaign's marks. */
export function ToTeaser() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/', search }} replace />
}
