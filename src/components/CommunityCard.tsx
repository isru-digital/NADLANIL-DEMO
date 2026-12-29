import { dealOf, searchDeal } from '../config/deal'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BedDouble,
  Bookmark,
  Check,
  ChevronLeft,
  Flag,
  Globe2,
  MapPinned,
  Link2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Radar,
  Send,
  Sparkles,
  ThumbsUp,
  Trophy,
  UserRound,
  Wallet, Building2, ArrowUp, Home, Repeat2 } from 'lucide-react'
import { CURRENT_BROKER_ID } from '../config'
import { reactionById, reactions, topicReactions } from '../config/reactions'
import type { ReactionId } from '../config/reactions'
import { ctaOf, topicById } from '../config/topics'
import { brokerById, brokers, formatPrice, postedWords, roomsLabel } from '../data/demo'
import { BumpButton } from '../community/BumpButton'
import { priceText } from '../community/PropertyPage'
import type { Comment, CommunityItem } from '../data/demo'
import { useStore } from '../store'
import { actionSlots, nameSlots } from '../config/navExtras'
import { Avatar, EASE, Photo } from './ui'
import '../styles/community.css'
import '../styles/feed.css'
import '../styles/topics.css'
import '../styles/property.css'
import '../styles/post-form.css'
import '../styles/crm-15.css'
import { propertyKind } from '../community/match'
import { searchGroup } from '../config/propertyTypes'
import { PlaceLine } from './PlaceLine'
import { EditMine, PriceUpdated } from '../community/EditMine'
import { CoopBadge } from './CoopBadge'
import OfferProperty from '../community/OfferProperty'
import type { PropCard } from '../community/OfferProperty'
import ChatWindow from '../community/ChatWindow'
import { Trash2 } from 'lucide-react'
import { live, postIdOf } from '../community/live'
import BuyerShare from '../community/BuyerShare'
import { WhatsAppIcon } from '../templates/LandingTemplate'
import { LiveChat } from '../community/LiveChat'
import '../styles/live.css'
import '../styles/yad2-badge.css'
import BrokerProfile from './BrokerProfile'
import { SendPostButton } from '../crm/SendToBuyer'
import { OffFeedNote, PostStale, soldWord, useListing } from '../crm/Listing'
import { BadgeCheck, Snowflake } from 'lucide-react'

/**
 * One community post, Facebook-style. The same component renders the feed and the
 * "this is exactly what will be published" preview in the CRM (preview = true).
 */
export default function CommunityCard({
  item,
  preview = false,
  match,
}: {
  item: CommunityItem
  preview?: boolean
  /** shown when this post fits something of mine (a saved search or a property) */
  match?: string
}) {
  const { liked, react, interested, toggleInterested, toast, addComment, readComments, removeComment, removeItem, crm } = useStore()
  // prompt 83, a real broker: the comments are read from the server when they are opened, and the chat is the real one
  const [cState, setCState] = useState<'' | 'loading' | 'ready'>('')
  const [cError, setCError] = useState('')
  const [sending, setSending] = useState(false)
  const [talk, setTalk] = useState<string | null>(null)
  const topic = topicById(item.topicId)
  const author = brokerById(item.authorId)
  const me = brokerById(CURRENT_BROKER_ID)
  const mine = item.authorId === me.id
  const myReaction = liked[item.id] as ReactionId | undefined
  const sent = !!interested[item.id]

  const [open, setOpen] = useState(false)
  const [reply, setReply] = useState('')
  const [replyTo, setReplyTo] = useState<number | null>(null)
  const [picker, setPicker] = useState(false)
  const [menu, setMenu] = useState(false)
  // "הצעת נכס" on a buyer's post (27.11.2026): the window of my properties, then the chat with the property's card
  const [offering, setOffering] = useState(false)
  const [offered, setOffered] = useState<PropCard | null>(null)
  // prompt 30: the author's profile, open over the feed (the page and the place in it stay as they are)
  const [profileOpen, setProfileOpen] = useState(false)
  // prompt 90: "שיתוף לקונה", the message and my own link to this property for a buyer of mine
  const [buyerShare, setBuyerShare] = useState(false)
  const pickerTimer = useRef<number>()
  const inputRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const commentCount = item.commentsCount ?? item.comments.reduce((n, c) => n + 1 + (c.replies?.length ?? 0), 0)
  const total = item.likes + (myReaction ? 1 : 0)
  // summary icons: what this kind of post usually collects, with my own reaction first
  // a real broker's community: the server counts "אהבתי" only, so no other kind of reaction is drawn for others
  const seed: ReactionId[] = item.likes > 0 ? (live ? ['like'] : topicReactions[item.topicId]) : []
  const summary = [...new Set([...(myReaction ? [myReaction] : []), ...seed])].slice(0, 3)

  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [menu])
  useEffect(() => () => window.clearTimeout(pickerTimer.current), [])

  const showPicker = (delay: number) => {
    window.clearTimeout(pickerTimer.current)
    pickerTimer.current = window.setTimeout(() => setPicker(true), delay)
  }
  const hidePicker = (delay = 250) => {
    window.clearTimeout(pickerTimer.current)
    pickerTimer.current = window.setTimeout(() => setPicker(false), delay)
  }
  const choose = (id: ReactionId | null) => {
    react(item.id, id)
    hidePicker(0)
  }

  const fetchComments = async () => {
    setCState('loading')
    setCError('')
    const bad = await readComments(item.id)
    setCError(bad)
    setCState(bad ? '' : 'ready')
  }
  const openComments = () => {
    setOpen(true)
    if (live) void fetchComments()
    window.setTimeout(() => inputRef.current?.focus(), 250)
  }

  const send = async (e: FormEvent) => {
    e.preventDefault()
    const body = reply.trim()
    if (!body || sending) return
    if (live) {
      // the words stay in the box until the server took the comment
      setSending(true)
      const bad = (await addComment(item.id, { authorId: me.id, body, time: 'עכשיו' })) || ''
      setSending(false)
      setCError(bad ? `התגובה לא נשלחה. ${bad}` : '')
      if (bad) return
    } else addComment(item.id, { authorId: me.id, body, time: 'עכשיו' }, replyTo ?? undefined)
    setReply('')
    setReplyTo(null)
  }
  const dropComment = async (commentId: string) => {
    const bad = await removeComment(item.id, commentId)
    setCError(bad ? `התגובה לא נמחקה. ${bad}` : '')
  }
  // the three lines of the post's menu. For a real broker only what really works: the link, and taking my post down
  const copyLink = async () => {
    const url = window.location.href.replace(/\/app\/.*$/, `/app/property/${postIdOf(item.id)}`)
    try {
      await navigator.clipboard.writeText(url)
      toast('הקישור הועתק')
    } catch {
      toast('לא הצלחנו להעתיק את הקישור')
    }
  }
  // prompt 108: the status of my own property, from the menu of its post (the card of my CRM it came from)
  const myCard = !preview && item.authorId === CURRENT_BROKER_ID && item.property && item.sourceId ? crm.find((c) => c.id === item.sourceId && c.kind === 'property') : undefined
  const listing = useListing(myCard)
  // round 2: my post of a frozen or sold property is not shared with a buyer
  const offFeed = !!(item.listing ?? myCard?.listing)
  const listingItems = myCard
    ? [
        { Icon: Snowflake, label: 'להקפיא את הנכס', run: () => void listing.set('frozen') },
        { Icon: BadgeCheck, label: `סימון כ${soldWord(myCard)}`, run: () => void listing.set('sold') },
      ]
    : []
  const menuItems: { Icon: typeof Bookmark; label: string; run: () => void; danger?: boolean }[] = live
    ? [
        ...(item.property ? [{ Icon: Link2, label: 'העתקת קישור', run: () => void copyLink() }] : []),
        ...listingItems,
        ...(mine
          ? [
              {
                Icon: Trash2,
                label: 'מחיקת הפוסט',
                danger: true,
                run: () => {
                  if (window.confirm('למחוק את הפוסט מהקהילה? אי אפשר לבטל את המחיקה.')) removeItem(item.id)
                },
              },
            ]
          : []),
      ]
    : [
        { Icon: Bookmark, label: 'שמירת הפוסט', run: () => toast('הפוסט נשמר אצלך') },
        { Icon: Link2, label: 'העתקת קישור', run: () => toast('הקישור הועתק') },
        { Icon: Flag, label: 'דיווח למנהלי הקהילה', run: () => toast('הדיווח התקבל, תודה') },
        ...listingItems,
      ]

  const mineReaction = myReaction ? reactionById(myReaction) : null
  const LikeIcon = mineReaction?.icon ?? ThumbsUp

  /**
   * "הקפצה למעלה" (Itzik 22.11.2026): my own property goes back to the top of the feed, as if it were published now,
   * once in two days. Before the two days are up the button is quiet and grey and says how long is left, so nobody
   * presses it for nothing. Only the broker who shared the property sees it: `mine`.
   */
  // "הקפצה" (27.11.2026): on every post of mine that has this line (a property, a buyer, a referral), once in 24 hours.
  // The button can always be pressed: before the 24 hours are up it says when it will be possible again.
  // prompt 62: while it waits, the button counts down to the next lift ("הקפצה הבאה בעוד 23:59")
  const bump = mine && !preview && <BumpButton post={item} className="ci-bump" done="הפוסט עלה לראש הפיד" />

  const cta = topic.cta && !preview && (
    <div className={`fb-embed-cta${!mine && item.search ? ' has-offer' : ''}`}>
      {!mine && item.search && (
        <button type="button" className="btn btn-sm btn-gold ci-offer" onClick={() => setOffering(true)} data-act="offer-property">
          <Home aria-hidden />
          הצעת נכס
        </button>
      )}
      {mine ? (
        <>
          <span className="tag tag-green">
            <Check />
            הפרסום שלך באוויר
          </span>
          {bump}
        </>
      ) : item.search ? null : (
        <button
          className={`btn btn-sm ci-cta ${sent ? 'btn-ghost is-sent' : 'btn-gold'}`}
          aria-pressed={sent}
          onClick={() => {
            // a real broker: the real chat with the writer opens, with a line ready to send. Nothing is sent by itself
            if (live) {
              const deal = item.property && dealOf(item.property)
              return setTalk(item.property ? `היי, יש לי ${deal === 'rent' ? 'שוכר' : 'קונה'} שיכול להתאים לנכס "${item.title ?? ''}". אפשר לדבר?` : `היי, ראיתי את הפוסט שלך${item.title ? ` "${item.title}"` : ''} ואשמח לדבר.`)
            }
            toggleInterested(item.id)
            if (!sent) toast(`הפנייה נשלחה אל ${author.name}`)
          }}
        >
          {sent ? (
            <>
              <Check />
              הפנייה נשלחה
            </>
          ) : (
            // prompt 26: "יש לי שוכר" on a property for rent, "יש לי קונה" on a property for sale
            <span data-cta>{ctaOf(topic, item.property && dealOf(item.property))}</span>
          )}
        </button>
      )}
      {/* prompt 90: on every property post, mine or another broker's. Nothing is sent from here: it opens a window */}
      {item.property && !offFeed && (
        <button type="button" className="btn btn-sm btn-ghost ci-buyer-share" onClick={() => setBuyerShare(true)} aria-haspopup="dialog" data-act="buyer-share">
          <WhatsAppIcon />
          שיתוף לקונה
        </button>
      )}
      {item.property && <BuyerShare item={item} open={buyerShare} onClose={() => setBuyerShare(false)} />}
    </div>
  )

  return (
    <article
      id={preview ? undefined : `ci-${item.id}`}
      className={`fb ci ci-${topic.kind} tone-${topic.tone}${item.fresh ? ' is-fresh' : ''}${match ? ' is-match' : ''}`}
    >
      {/* ------------------------------------------------------------ header */}
      <header className="fb-head">
        <Avatar src={author.avatar} name={author.name} size={42} />
        <div className="fb-who">
          <div className="fb-name">
            {/* prompt 27 (Ofek): the name opens the broker's profile, the same one as in "רשימת המתווכים". Only
                an author who is in that list has a profile; any other name stays plain text, no page is made up. */}
            {!preview && brokers.some((b) => b.id === item.authorId) ? (
              <Link
                to={`/app/brokers?profile=${author.id}`}
                state={{ fromPost: true }}
                className="fb-name-link"
                aria-label={`לפרופיל של ${author.name}`}
                aria-haspopup="dialog"
                data-act="author-profile"
                onClick={(e) => {
                  // prompt 30 (Ofek): a tap opens the profile right here, and the feed stays behind it. The address
                  // is kept for a new tab (ctrl, cmd, shift or the middle button), which still opens the brokers page.
                  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return
                  e.preventDefault()
                  setProfileOpen(true)
                }}
              >
                <strong>{author.name}</strong>
              </Link>
            ) : (
              <strong>{author.name}</strong>
            )}
            {nameSlots.Badge && <nameSlots.Badge brokerId={author.id} />}
            <ChevronLeft aria-hidden />
            {preview ? (
              <span className="fb-topic">
                <topic.icon />
                {topic.name}
              </span>
            ) : (
              <Link to={`/app/community?topic=${topic.id}`} className="fb-topic">
                <topic.icon />
                {topic.name}
              </Link>
            )}
          </div>
          <div className="fb-meta">
            {/* in the line under the name (19.11.2026): hanging from the top of the post it covered the topic's name
                on a phone. The older look still places it at the top of the post, through its own style. */}
            {item.fresh && !preview && <span className="fb-new">חדש</span>}
            {/* prompt 107: a property that was brought from an ad on Yad2 says so at the top of its post */}
            {item.fromYad2 && item.property && (
              <span className="y2-badge" data-source-badge>
                מיובא מיד 2
              </span>
            )}
            {/* the date stays the day it was published, also after "הקפצה למעלה": a post that was lifted says so, so
                that nobody reads it as brand new (22.11.2026) */}
            <span data-posted>{preview ? item.time : postedWords(item)}</span>
            {!!item.bumpedAt && !preview && (
              <>
                <i aria-hidden>·</i>
                <span className="fb-bumped" data-bumped>
                  <ArrowUp aria-hidden />
                  הוקפץ
                </span>
              </>
            )}
            <i aria-hidden>·</i>
            {/* a post by one of the staff, who work in no city, has none */}
            {item.city && (
              <>
                <span className="fb-city">
                  <MapPin />
                  {item.city}
                </span>
                <i aria-hidden>·</i>
              </>
            )}
            <Globe2 aria-label="גלוי לחברי הקהילה" />
            {mine && !preview && <em className="ci-mine">הפרסום שלך</em>}
            {/* prompt 63: the writer edits a post of their own right from the feed, beside "הפרסום שלך"; nobody else
                sees the button */}
            {mine && !preview && <EditMine item={item} className="ci-edit" />}
          </div>
        </div>
        {!preview && menuItems.length > 0 && (
          <div className="fb-menu" ref={menuRef}>
            <button className="icon-btn" aria-label="אפשרויות נוספות" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
              <MoreHorizontal />
            </button>
            <AnimatePresence>
              {menu && (
                <motion.div
                  className="fb-pop"
                  role="menu"
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: EASE }}
                >
                  {menuItems.map(({ Icon, label, run, danger }) => (
                    <button
                      key={label}
                      role="menuitem"
                      className={danger ? 'is-danger' : undefined}
                      data-menu={danger ? 'delete' : undefined}
                      onClick={() => {
                        setMenu(false)
                        run()
                      }}
                    >
                      <Icon />
                      {label}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </header>

      {/* prompt 108: my own property that went quiet: when it goes down, and the one press that keeps it up */}
      {mine && !preview && item.property && <PostStale sourceId={item.sourceId} until={item.staleRemoveAt} />}
      {mine && !preview && item.property && offFeed && <OffFeedNote />}

      {match && (
        <div className="ci-match" role="status">
          <Sparkles />
          <span>{match}</span>
        </div>
      )}

      {/* -------------------------------------------------------------- text */}
      {topic.kind === 'post' && item.topicId === 'wins' && (
        <span className="ci-win">
          <Trophy />
          עסקה נסגרה
        </span>
      )}
      {/* a property with a description (27.11.2026) says it in the broker's own words, in place of the fixed line */}
      {item.desc ? (
        <p className="fb-text ci-desc" data-desc>
          {item.desc}
        </p>
      ) : (
        item.body && <p className={`fb-text${item.body.length < 90 && topic.kind === 'post' && !item.image ? ' is-big' : ''}`}>{item.body}</p>
      )}

      {/* ------------------------------------------------ property (שת"פ) */}
      {item.property && (
        <div className="fb-embed fb-prop">
          {(() => {
            // a property shared in the community has a page of its own: its photos and every detail
            // the photo, with the red "עמלת שת"פ" tag in its corner (a property from before has no fee, and no tag)
            const inner = item.image ? (
              <div className="fb-media-wrap">
                <Photo src={item.image} alt={item.title ?? ''} ratio="16 / 9" className="fb-media" eager={preview} />
                <CoopBadge pct={item.property.coopPct} sample={item.property.sample} deal={dealOf(item.property)} />
              </div>
            ) : null
            return preview ? inner : (
              <Link to={`/app/property/${item.id}`} className="fb-prop-link" aria-label={`לדף הנכס: ${item.title}`} data-open-property={item.id}>
                {inner}
              </Link>
            )
          })()}
          <div className={`fb-embed-body${mine ? ' is-mine' : ''}`}>
            <div className="fb-embed-main">
              {preview ? (
                <h3>{item.title}</h3>
              ) : (
                <Link to={`/app/property/${item.id}`} className="fb-prop-link">
                  <h3>{item.title}</h3>
                </Link>
              )}
              <span className="fb-embed-kicker">
                <MapPin />
                {/* under the title: the street, the neighbourhood, the city, for every broker in the community; the
                    building's number only when the broker chose to show it */}
                <PlaceLine property={item.property} city={item.city} />
              </span>
              {/* prompt 81: the address has a line of its own, and the tags stand in a row under it */}
              {(dealOf(item.property) === 'rent' || item.property.renewal) && (
                <span className="fb-tags" data-tags>
                  {dealOf(item.property) === 'rent' && <em className="fb-deal">להשכרה</em>}
                  {item.property.renewal && (
                    <em className="fb-renew" data-renewal>
                      התחדשות עירונית
                    </em>
                  )}
                </span>
              )}
              <div className="fb-facts">
                <span className="fb-kind" data-kind={propertyKind(item.property, item.title).kind}>
                  {propertyKind(item.property, item.title).kind}
                </span>
                {item.property.rooms && (
                  <span>
                    <BedDouble />
                    <span className="num">{item.property.rooms}</span> חדרים
                  </span>
                )}
                {item.property.sqm && (
                  <span>
                    <span className="num">{item.property.sqm}</span> מ"ר
                  </span>
                )}
                {/* the price in full, in a line of its own right under the title (prompt 56); no price, no line */}
                {item.property.showPrice !== false && item.property.price > 0 && <strong className="num">{priceText(item.property)}</strong>}
                <PriceUpdated item={item} />
                {/* no photo to carry the tag: it stands in the line of facts */}
                {!item.image && <CoopBadge pct={item.property.coopPct} at="line" sample={item.property.sample} deal={dealOf(item.property)} />}
              </div>
              {/* what the property has: a safe room, a lift... (the first few; the property's page has them all) */}
              {(item.property.extra?.length ?? 0) > 0 && (
                <ul className="fb-extras" data-extras aria-label="מה יש בנכס">
                  {item.property.extra!.slice(0, 4).map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                  {item.property.extra!.length > 4 && <li className="is-more num">+{item.property.extra!.length - 4}</li>}
                </ul>
              )}
              {!preview && (item.property.images?.length ?? 0) > 0 && (
                <Link to={`/app/property/${item.id}`} className="fb-more">
                  לכל הפרטים ו-{item.property.images!.length} תמונות <ChevronLeft />
                </Link>
              )}
            </div>
            {cta}
          </div>
        </div>
      )}

      {/* ------------------------------------------- saved search (מחפש לקונה) */}
      {item.search && (
        <div className="fb-embed fb-search">
          <div className="fb-embed-body is-stack">
            <span className="fb-embed-kicker">
              <i className="radar" aria-hidden>
                <Radar />
              </i>
              בקשת חיפוש שמורה
              {item.otherCity && (
                <em className="ci-othercity" data-other-city>
                  <Repeat2 aria-hidden />
                  הפניה מעיר אחרת
                </em>
              )}
              {item.search.sample && (
                <em className="sample-tag" data-sample>
                  דוגמה
                </em>
              )}
            </span>
            <h3>{item.title}</h3>
            <ul className="ci-params">
              <li>
                <MapPin />
                {item.search.cities.join(', ')}
              </li>
              <li data-search-what>
                {searchGroup(item.search) === 'business' ? <Building2 /> : <BedDouble />}
                {roomsLabel(item.search)}
              </li>
              <li>
                <Wallet />
                עד <span className="num">{formatPrice(item.search.budget)}</span>
                {searchDeal(item.search) === 'rent' && ' לחודש'}
              </li>
              {searchDeal(item.search) === 'rent' && (
                <li>
                  <em className="fb-deal">שכירות</em>
                </li>
              )}
            </ul>
            {item.search.wants.length > 0 && (
              <div className="ci-wants">
                {item.search.wants.map((w) => (
                  <span key={w}>
                    <Check />
                    {w}
                  </span>
                ))}
              </div>
            )}
            <div className="fb-embed-foot">
              <span className="ci-saved">הבקשה נשמרה ולא נבלעת. כשיתפרסם נכס מתאים, תישלח התראה.</span>
              {cta}
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------- referral (הפניה)
          prompt 32: like the other posts, no route and no arrows: the city and the neighbourhood, who the client is,
          the budget, and one button. No name and no phone, of the client or of the broker. */}
      {item.referral && (
        <div className="fb-embed fb-ref" data-ref-post>
          <div className="fb-embed-body is-stack">
            <span className="fb-embed-kicker">
              <MapPinned aria-hidden />
              הפניה למתווך מקומי
            </span>
            <h3>{item.title}</h3>
            <ul className="ci-params" data-ref-facts>
              <li data-ref="place">
                <MapPin aria-hidden />
                {item.referral.toCity}
                {item.referral.hood ? `, ${item.referral.hood}` : ''}
              </li>
              <li data-ref="who">
                <UserRound aria-hidden />
                {item.referral.side === 'seller' ? (item.referral.deal === 'rent' ? 'משכיר' : 'מוכר') : item.referral.deal === 'rent' ? 'שוכר' : 'קונה'}
              </li>
              {item.referral.side !== 'seller' && (item.referral.budget ?? 0) > 0 && (
                <li data-ref="budget">
                  <Wallet aria-hidden />
                  עד <span className="num">{formatPrice(item.referral.budget!)}</span>
                  {item.referral.deal === 'rent' && ' לחודש'}
                </li>
              )}
            </ul>
            <div className="fb-embed-foot">{cta}</div>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------- post photo */}
      {topic.kind === 'post' && item.image && <Photo src={item.image} alt="" ratio="16 / 9" className="fb-media" />}

      {!preview && (
        <>
          {/* --------------------------------------------------- stats row */}
          <div className="fb-stats">
            <button className="fb-reacts" onClick={() => choose(myReaction ? null : 'like')} aria-label={`${total} תגובות רגש`}>
              {summary.length > 0 && (
                <span className="fb-react-icons">
                  {summary.map((id) => {
                    const r = reactionById(id)
                    return (
                      <i key={id} style={{ background: r.color }}>
                        <r.icon />
                      </i>
                    )
                  })}
                </span>
              )}
              <span className="num">{total > 0 ? total : 'עוד אין תגובות רגש'}</span>
            </button>
            <button className="fb-counts" onClick={() => (open ? setOpen(false) : openComments())}>
              <span className="num">{commentCount}</span> תגובות
            </button>
          </div>

          {/* ---------------------------------------------------- action bar */}
          {/* prompt 79: from the right: "וואטסאפ" (only on a property of mine), "תגובה", and "אהבתי" at the far left */}
          <div className="fb-actions">
            {item.property && mine && !offFeed && <SendPostButton post={item} />}
            <button className="fb-action" onClick={openComments}>
              <MessageCircle />
              תגובה
            </button>
            <div className="fb-like-wrap" onMouseEnter={() => showPicker(420)} onMouseLeave={() => hidePicker()}>
              <AnimatePresence>
                {picker && (
                  <motion.div
                    className="fb-picker"
                    role="menu"
                    aria-label="בחירת תגובת רגש"
                    initial={{ opacity: 0, y: 12, scale: 0.86 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.92 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 30 }}
                  >
                    {reactions.map((r, i) => (
                      <motion.button
                        key={r.id}
                        role="menuitem"
                        aria-label={r.label}
                        className={myReaction === r.id ? 'is-on' : ''}
                        style={{ background: r.color }}
                        initial={{ opacity: 0, y: 14, scale: 0.5 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 22, delay: i * 0.035 }}
                        whileHover={{ scale: 1.28, y: -6 }}
                        onClick={() => choose(r.id)}
                      >
                        <r.icon />
                        <span>{r.label}</span>
                      </motion.button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
              <button
                className={`fb-action like${myReaction ? ' is-liked' : ''}`}
                style={mineReaction ? { color: mineReaction.color } : undefined}
                aria-pressed={!!myReaction}
                onClick={() => choose(myReaction ? null : 'like')}
                onTouchStart={() => showPicker(450)}
                onTouchEnd={() => window.clearTimeout(pickerTimer.current)}
              >
                <motion.span
                  key={myReaction ?? 'none'}
                  className="fb-action-icon"
                  initial={{ scale: myReaction ? 0.3 : 1, rotate: myReaction ? -30 : 0 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 13 }}
                >
                  <LikeIcon />
                </motion.span>
                {mineReaction?.label ?? 'אהבתי'}
              </button>
            </div>
          </div>

          {/* ------------------------------------------------------ comments */}
          <AnimatePresence initial={false}>
            {open && (
              <motion.div
                className="comments"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.32, ease: EASE }}
              >
                <div className="fb-comments">
                  {live && cState === 'loading' && item.comments.length === 0 && (
                    <p className="lv-line" role="status" data-comments="loading">
                      טוען תגובות...
                    </p>
                  )}
                  {live && cError && (
                    <p className="lv-line is-bad" role="alert" data-comments="error">
                      {cError}
                      {cState !== 'ready' && (
                        <button type="button" onClick={() => void fetchComments()}>
                          לנסות שוב
                        </button>
                      )}
                    </p>
                  )}
                  {item.comments.map((c, i) => (
                    <div className="thread" key={c.id ?? i}>
                      <CommentRow
                        c={c}
                        onReply={live ? undefined : () => setReplyTo(replyTo === i ? null : i)}
                        active={replyTo === i}
                        plain={live}
                        onDelete={live && c.mine && c.id ? () => void dropComment(c.id!) : undefined}
                      />
                      {c.replies && c.replies.length > 0 && (
                        <div className="thread-replies">
                          {c.replies.map((r, j) => (
                            <CommentRow key={j} c={r} small />
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  <form className="fb-reply" onSubmit={send}>
                    <Avatar src={me.avatar} name={me.name} size={34} />
                    <label className="sr-only" htmlFor={`reply-${item.id}`}>
                      כתיבת תגובה
                    </label>
                    <div className="fb-reply-box">
                      <input
                        ref={inputRef}
                        id={`reply-${item.id}`}
                        placeholder={
                          replyTo != null
                            ? `תגובה אל ${brokerById(item.comments[replyTo].authorId).name}...`
                            : item.comments.length === 0
                              ? 'היו הראשונים להגיב...'
                              : 'כתיבת תגובה...'
                        }
                        value={reply}
                        maxLength={live ? 1000 : undefined}
                        onChange={(e) => setReply(e.target.value)}
                      />
                      <button aria-label="שליחת תגובה" disabled={!reply.trim() || sending} aria-busy={sending}>
                        <Send />
                      </button>
                    </div>
                  </form>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
      {!preview && <BrokerProfile profile={profileOpen ? author : null} onClose={() => setProfileOpen(false)} />}
      {talk !== null && <LiveChat peer={item.authorId} about={item} open opener={talk} onClose={() => setTalk(null)} />}
      {!preview && !mine && item.search && (
        <>
          <OfferProperty
            buyer={item}
            open={offering}
            onClose={() => setOffering(false)}
            onSend={(card) => {
              setOffering(false)
              setOffered(card)
            }}
          />
          {offered && <ChatWindow key={`${item.id}-${offered.id}`} item={item} open offer={offered} onClose={() => setOffered(null)} />}
        </>
      )}
    </article>
  )
}

function CommentRow({
  c,
  onReply,
  active,
  small,
  plain,
  onDelete,
}: {
  c: Comment
  onReply?: () => void
  active?: boolean
  small?: boolean
  /** a real broker's community: no "אהבתי" on a comment that would be kept nowhere */
  plain?: boolean
  onDelete?: () => void
}) {
  const a = brokerById(c.authorId)
  const [liked, setLiked] = useState(false)
  return (
    <div className="fb-comment">
      <Avatar src={a.avatar} name={a.name} size={small ? 28 : 34} />
      <div className="fb-comment-main">
        <div className="fb-bubble">
          <strong>
            {a.name}
            {nameSlots.Badge && <nameSlots.Badge brokerId={a.id} />}
          </strong>
          <p>{c.body}</p>
          {liked && (
            <span className="fb-bubble-like">
              <i>
                <ThumbsUp />
              </i>
              1
            </span>
          )}
        </div>
        <div className="fb-comment-actions">
          {!plain && (
            <button className={liked ? 'is-on' : ''} aria-pressed={liked} onClick={() => setLiked((l) => !l)}>
              אהבתי
            </button>
          )}
          {onDelete && (
            <button type="button" className="fb-comment-del" onClick={onDelete} data-act="delete-comment">
              <Trash2 aria-hidden /> מחיקה
            </button>
          )}
          {onReply && (
            <button className={active ? 'is-on' : ''} onClick={onReply}>
              {active ? 'ביטול' : 'הגב'}
            </button>
          )}
          <time>{c.time}</time>
        </div>
      </div>
    </div>
  )
}
