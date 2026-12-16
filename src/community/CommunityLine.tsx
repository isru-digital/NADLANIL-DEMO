import { COMMUNITY_LINE } from '../config/community'
import '../styles/community-line.css'

/**
 * Prompt 55: the community's sentence as a small, quiet slogan, like the signature of a brand. The first part is grey,
 * the second is in NadlanUP's green by day and in gold at night. `small` is for the card of the sign-up screen.
 */
export default function CommunityLine({ small = false }: { small?: boolean }) {
  const [quiet, strong] = COMMUNITY_LINE
  return (
    <p className={`cline${small ? ' is-small' : ''}`} data-community-line>
      <span>{quiet}</span> <em>{strong}</em>
    </p>
  )
}
