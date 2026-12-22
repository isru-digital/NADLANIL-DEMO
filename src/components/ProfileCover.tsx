import { asset } from '../config'
import '../styles/profile-cover.css'

/** Prompt 81: the strip behind a broker's picture. The green one of the community, or the broker's own background
    (fills it) or logo (shown whole, on a clean ground) */
export type CoverKind = 'photo' | 'logo'
export function CoverArt({ cover, kind = 'photo', className = '' }: { cover?: string; kind?: CoverKind; className?: string }) {
  return (
    <div className={`pcv ${className}${cover ? ` has-own is-${kind}` : ''}`} data-cover={cover ? kind : 'green'}>
      {cover && <img src={asset(cover)} alt="" />}
    </div>
  )
}
