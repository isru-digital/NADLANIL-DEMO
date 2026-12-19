import { PLATFORM_NAME, asset } from '../config'
import { COMMUNITY_NAME } from '../config/community'
import { useDayNight } from '../config/dayNight'
import '../styles/kehila.css'

/** the height of the logo in each place, in px */
const HEIGHT = { sm: 52, md: 60, lg: 104 } as const
/** the two pictures, each 960 px wide: the whole logo, and the one for small headers, without its line of dedication */
const FULL = { name: 'trim', h: 479 } as const
const HEADER = { name: 'header', h: 440 } as const

/**
 * The community's own logo ("מתווכים לעסקאות", מבית NadlanUP): the supplied picture, never a substitute icon.
 * By day the file for light pages, at night the file for dark pages (white words, and the left house, the hand and the
 * arrow filled in white). `tone="white"` is for green and photo backgrounds, where the file for dark pages is always right.
 * The small one (`size="sm"`, the headers) is the mark and the name only, so both are larger; the others are whole.
 * The files are cut copies of public/brand/mitavchim-logo-day.png and -night.png. Prompt 66: the night one is
 * mitavchim-logo-green.png with its green background taken out.
 */
export default function CommunityBrand({ size = 'md', tone = 'ink' }: { size?: 'sm' | 'md' | 'lg'; tone?: 'ink' | 'white' }) {
  const night = useDayNight().mode === 'night'
  const dark = tone === 'white' || night
  const h = HEIGHT[size]
  const pic = size === 'sm' ? HEADER : FULL
  return (
    <span className={`cb is-${size} is-${tone}`} data-community-logo={dark ? 'night' : 'day'}>
      <img className="cb-logo" src={asset(`brand/mitavchim-${dark ? 'night' : 'day'}-${pic.name}.png`)} alt={`${COMMUNITY_NAME} מבית ${PLATFORM_NAME}`} width={Math.round((h * 960) / pic.h)} height={h} draggable={false} />
    </span>
  )
}
