import { useSyncExternalStore } from 'react'
import { applyServerProfile, asMember, call, ownProfileNow } from '../auth/session'
import type { Reply } from '../auth/session'
import { CURRENT_BROKER_ID } from '../config'
import { assignedCities } from '../config/cityAccess'
import { initials } from '../config/initials'
import type { TopicId } from '../config/topics'
import { topicById, topics } from '../config/topics'
import { agoWords, brokers, waitWords } from '../data/demo'
import type { Comment, CommunityItem, CrmItem, PropertyInfo, SearchSpec } from '../data/demo'
import { cardOfRow, serverId, settle } from '../crm/serverCrm'
import { listingOfRow } from '../crm/serverRows'

/**
 * Prompt 83 (22.12.2026): the community of a real, approved broker lives on the server (/api/community/*, see
 * server/src/community.js). The demo, a guest and staff with no broker's card never reach this file's work: `live` is
 * false for them, and everything stays as it always was, in the browser, with the example data.
 *
 * How it works, in one paragraph. The screens keep reading the one list of posts they always read (store.tsx), so no
 * screen had to be written twice. For a real broker that list holds what the server gave and nothing else: no example
 * post, no example broker, no automatic answer. What the broker does to a post of their own (publishes, edits, deletes)
 * is seen here as a change of the list (`seenPosts`) and sent; a like, a comment, a lift and a chat message are asked of
 * the server directly, and the screen changes when the server said yes. When it says no, the broker is told why.
 */
export const live = !!asMember
const ME = asMember?.id ?? ''

// ---------------------------------------------------------------- the topics, as the server names them
/** The server takes a topic as a small English word (/^[a-z][a-z0-9_-]{0,39}$/). The six rooms, one to one. */
export const TOPIC_SLUG: Record<TopicId, string> = { coop: 'coop', referrals: 'referrals', seeking: 'seeking', knowledge: 'knowledge', posts: 'posts', wins: 'wins' }
const topicOf = (slug: string): TopicId => (topics.find((t) => TOPIC_SLUG[t.id] === slug)?.id ?? 'posts')

// ---------------------------------------------------------------- what the server sends
export type Author = { id: string; display_name: string; tagline: string; cities: string[] }
type ApiPost = {
  id: string
  author: Author
  is_mine: boolean
  property_id: string | null
  topic: string
  title: string
  body: string
  city: string
  neighborhood: string
  street: string
  price: number | null
  rooms: number | null
  sqm: number | null
  property_type: string
  commission_pct: number | null
  full_coop: boolean
  tags: string[]
  show_price: boolean
  show_image: boolean
  image_url: string
  /** the photos of the property the post is tied to, when its picture is shown (prompt 101) */
  photos?: string[]
  /** prompt 107: the property behind the post came from an ad on Yad2 */
  imported?: boolean
  /** prompt 108, my own post only: the property behind it is frozen or sold, and the day it goes down by itself */
  listing_status?: string
  stale_remove_at?: number | null
  bumped_at: number | null
  created_at: number
  updated_at: number
  likes_count: number
  comments_count: number
  liked_by_me: boolean
  bump_history?: { at: number; status: string }[]
  next_bump_at?: number
}
type ApiComment = { id: string; post_id: string; author: Author; is_mine: boolean; body: string; created_at: number }
export type ApiMessage = { id: string; chat_id: string; sender_id: string; is_mine: boolean; body: string; created_at: number; read_at: number | null }
export type ApiChat = { id: string; peer: Author; property_id: string | null; last_message_at: number | null; created_at: number; unread_count?: number; last_message?: { body: string; is_mine: boolean; created_at: number } | null }
export type ApiProfile = Author & { name_locked: boolean; updated_at: number | null }

// ---------------------------------------------------------------- the brokers
/** a broker of the server, by the id the screens know them by (the signed-in broker is always the app's "current") */
export const brokerIdOf = (memberId: string) => (memberId === ME ? CURRENT_BROKER_ID : memberId)
export const memberIdOf = (brokerId: string) => (brokerId === CURRENT_BROKER_ID ? ME : brokerId)
/** the line under a broker's name when they wrote none */
export const NO_TAGLINE = 'מתווך בקהילה'

/**
 * A broker the server told about takes a place in the app's list of brokers, with what the server gives and nothing
 * else: the name, the line under it and the cities. No phone (so none is ever invented), no picture, no years.
 */
function know(a: Author): string {
  const id = brokerIdOf(a.id)
  // my own card is written by auth/profile.ts, from my own profile
  if (id === CURRENT_BROKER_ID) return id
  const next = { name: a.display_name, title: a.tagline || NO_TAGLINE, area: a.cities.join(', '), region: '', specialties: [], avatar: initials(a.display_name), bio: '', years: 0, phone: '' }
  const was = brokers.find((b) => b.id === id)
  if (was) Object.assign(was, next)
  else brokers.push({ id, ...next })
  return id
}
/**
 * The example brokers stay in the app's list (the home page and the product tours draw them by their place in it), and
 * no screen of a real broker's community lists them: the list of the brokers shows `listedBrokers()` only.
 */
const listed = new Set<string>()
export const listedBrokers = () => brokers.filter((b) => b.id === CURRENT_BROKER_ID || listed.has(b.id))

// ---------------------------------------------------------------- what the screens show
export type Phase = 'off' | 'idle' | 'loading' | 'ready' | 'failed'
export type LiveState = {
  /** the feed */
  phase: Phase
  error: string
  /** the session ran out (401): every screen says so, with the way back in */
  expired: boolean
  /** messages of other brokers I have not read yet, in all my chats */
  unread: number
  /** the list of the brokers */
  members: Phase
  membersError: string
  /** grows when the list of brokers changed, so a screen that shows it draws again */
  membersRev: number
}
let state: LiveState = { phase: live ? 'idle' : 'off', error: '', expired: false, unread: 0, members: live ? 'idle' : 'off', membersError: '', membersRev: 0 }
const listeners = new Set<() => void>()
const show = (p: Partial<LiveState>) => {
  state = { ...state, ...p }
  listeners.forEach((l) => l())
}
const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
export const useLive = () => useSyncExternalStore(subscribe, () => state)

/** why a call failed, in the broker's words */
export const why = (r: Reply<unknown>): string => {
  if (r.status === 0) return 'אין חיבור לשרת. בודקים את האינטרנט ומנסים שוב.'
  if (r.status === 401) return 'ההתחברות הסתיימה. צריך להתחבר שוב.'
  const field = r.data.fields ? Object.values(r.data.fields)[0] : ''
  if (r.data.error) return field && r.status === 400 ? `${r.data.error} (${field})` : r.data.error
  return 'השרת לא הצליח לענות. מנסים שוב בעוד רגע.'
}
/** One call to the community. A session that ran out is remembered, so every screen can say it. */
async function api<T = Record<string, unknown>>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<Reply<T>> {
  const r = await call<T>(`/api/community${path}`, opts)
  if (r.status === 401 && !state.expired) show({ expired: true })
  return r
}

// ---------------------------------------------------------------- a post, between the server's row and the app's card
/**
 * What the server has a column for goes into its column. What it has none for (the floor, the parking, a buyer's other
 * cities, who a referral's client is) rides in the post's tags as small marked words ("~floor=3"): the server keeps up
 * to 20 tags of up to 40 letters, and only this file reads the marked ones. The plain tags are the plain words: what
 * a property has, what a buyer wants.
 */
const MARK = '~'
const TAGS = 20
const TAG_LEN = 40
const marks = (pairs: [string, string | number | boolean | undefined | null][]) =>
  pairs.flatMap(([k, v]) => (v === undefined || v === null || v === '' || v === false ? [] : [`${MARK}${k}=${v === true ? 1 : v}`])).filter((t) => t.length <= TAG_LEN)
const many = (key: string, list: string[] | undefined) => (list ?? []).map((v) => `${MARK}${key}=${v}`).filter((t) => t.length <= TAG_LEN)
const plainTags = (list: string[] | undefined) => [...new Set((list ?? []).map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t && !t.startsWith(MARK) && t.length <= TAG_LEN))]
function readTags(tags: string[]) {
  const plain: string[] = []
  const one: Record<string, string> = {}
  const all: Record<string, string[]> = {}
  for (const t of tags) {
    const m = t.startsWith(MARK) ? t.slice(1).match(/^([a-z]+)=(.*)$/) : null
    if (!m) {
      if (!t.startsWith(MARK)) plain.push(t)
      continue
    }
    one[m[1]] = m[2]
    ;(all[m[1]] ??= []).push(m[2])
  }
  return { plain, one, all }
}
const numOf = (v: string | undefined) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined)
const hoodOf = (area: string) => area.split(' - ')[1]?.split(' · ')[0].trim() ?? ''
/** The picture of a post, as the server takes it: https://... or a path of the site. One of this browser only (data:) is left out. */
const imageFor = (v: string | undefined) => (v && v.length <= 500 && /^(https:\/\/[^\s"'<>\\]+|\/(?![/\\])[^\s"'<>\\]*)$/.test(v) ? v : '')

export type PostBody = Record<string, unknown>
/** The post as the server takes it. Never the building's or the flat's number, an owner's name, a phone or a note. */
export function bodyOfPost(it: CommunityItem): PostBody {
  const base = { topic: TOPIC_SLUG[it.topicId], title: (it.title ?? '').slice(0, 140), property_id: null as string | null, show_image: !it.hidePhotos }
  if (it.property) {
    const p = it.property
    const rooms = parseFloat(p.rooms)
    return {
      ...base,
      property_id: serverId('property', it.sourceId),
      body: (it.desc || it.body || '').slice(0, 4000),
      city: it.city,
      neighborhood: hoodOf(p.area).slice(0, 80),
      // the street's name only: the building's number never leaves the broker's own card
      street: (p.street ?? '').slice(0, 80),
      price: p.price > 0 ? Math.round(p.price) : null,
      rooms: Number.isFinite(rooms) ? rooms : null,
      sqm: p.sqm ?? null,
      property_type: (p.kind ?? '').slice(0, 40),
      commission_pct: p.coopPct ?? null,
      full_coop: p.coopPct === 0,
      show_price: p.showPrice !== false,
      image_url: imageFor(it.image),
      tags: [
        ...marks([
          ['is', 'property'],
          ['deal', p.deal === 'rent' ? 'rent' : ''],
          ['group', p.group === 'business' ? 'business' : ''],
          ['floor', p.floor],
          ['parking', p.parking],
          ['elev', p.elevator],
          ['renewal', p.renewal],
          ['priceat', it.priceUpdatedAt],
        ]),
        ...plainTags(p.extra),
      ].slice(0, TAGS),
    }
  }
  if (it.search) {
    const s = it.search
    return {
      ...base,
      body: it.body.slice(0, 4000),
      // the first city the buyer looks in is the post's city: it is what the feed of that city's brokers asks for
      city: s.cities[0] ?? it.city,
      neighborhood: (s.neighborhoods?.[0] ?? '').slice(0, 80),
      street: '',
      price: s.budget > 0 ? Math.round(s.budget) : null,
      rooms: s.roomsMin,
      sqm: null,
      property_type: '',
      commission_pct: null,
      full_coop: false,
      show_price: true,
      image_url: '',
      tags: [
        ...marks([
          ['is', 'search'],
          ['deal', s.deal === 'rent' ? 'rent' : ''],
          ['group', s.group === 'business' ? 'business' : ''],
          ['rmax', s.roomsMax],
          ['bmin', s.budgetMin],
          ['other', it.otherCity],
          ['from', it.city !== (s.cities[0] ?? it.city) ? it.city : ''],
        ]),
        ...many('city', s.cities.slice(1)),
        ...many('hood', s.neighborhoods?.slice(1)),
        ...many('kind', s.kinds),
        ...many('street', s.streets),
        ...plainTags(s.wants),
      ].slice(0, TAGS),
    }
  }
  if (it.referral) {
    const r = it.referral
    return {
      ...base,
      body: it.body.slice(0, 4000),
      // a referral is for the brokers of the city it leads to
      city: r.toCity,
      neighborhood: (r.hood ?? '').slice(0, 80),
      street: '',
      price: r.budget && r.budget > 0 ? Math.round(r.budget) : null,
      rooms: null,
      sqm: null,
      property_type: '',
      commission_pct: null,
      full_coop: false,
      show_price: true,
      image_url: '',
      tags: marks([
        ['is', 'referral'],
        ['side', r.side],
        ['deal', r.deal === 'rent' ? 'rent' : ''],
        ['terms', r.terms.slice(0, TAG_LEN - 8)],
        ['from', it.city !== r.toCity ? it.city : ''],
      ]),
    }
  }
  return { ...base, body: it.body.slice(0, 4000), city: it.city, neighborhood: '', street: '', price: null, rooms: null, sqm: null, property_type: '', commission_pct: null, full_coop: false, show_price: true, image_url: imageFor(it.image), tags: marks([['show', it.show && it.show !== 'feed' ? it.show : '']]) }
}

/** the server's post as a card of the feed */
function itemOfPost(p: ApiPost, was?: CommunityItem): CommunityItem {
  const { plain, one, all } = readTags(p.tags)
  const topicId = topicOf(p.topic)
  const is = one.is ?? { property: 'property', search: 'search', referral: 'referral', post: 'post' }[topicById(topicId).kind]
  const deal = one.deal === 'rent' ? ('rent' as const) : undefined
  const authorId = know(p.author)
  const item: CommunityItem = {
    id: localOf.get(p.id) ?? p.id,
    topicId,
    authorId,
    city: p.city,
    time: agoWords(p.created_at),
    title: p.title || undefined,
    body: p.body,
    // the card adds my own like to this number by itself
    likes: p.likes_count - (p.liked_by_me ? 1 : 0),
    comments: was?.comments ?? [],
    commentsCount: p.comments_count,
    image: p.image_url || p.photos?.[0] || undefined,
    hidePhotos: p.is_mine && !p.show_image ? true : undefined,
    at: p.created_at,
    bumpedAt: p.bumped_at ?? undefined,
    // my own post whose card is still on its way to the server keeps the mark it went up with
    fromYad2: p.imported || (p.is_mine && was?.fromYad2) || undefined,
    show: one.show === 'story' || one.show === 'both' ? one.show : 'feed',
  }
  if (p.is_mine) {
    item.bumps = (p.bump_history ?? []).map((b) => ({ at: b.at, why: b.status.includes('מחיר') ? ('price' as const) : ('hand' as const) }))
    item.nextBumpAt = p.next_bump_at
    // the card of my CRM this post came from, or the buyer it was published for (kept in this browser)
    item.sourceId = p.property_id ? cardOfRow('property', p.property_id) : sources()[p.id]
    // prompt 108: frozen or sold, the post stays mine and is not shown in the feed (store.tsx)
    item.listing = p.listing_status === 'frozen' || p.listing_status === 'sold' ? p.listing_status : undefined
    item.staleRemoveAt = !item.listing && typeof p.stale_remove_at === 'number' ? p.stale_remove_at : undefined
  }
  if (is === 'property') {
    const property: PropertyInfo = {
      area: p.neighborhood ? `${p.city} - ${p.neighborhood}` : p.city,
      rooms: p.rooms === null ? '' : String(p.rooms),
      price: p.price ?? 0,
      showPrice: p.show_price,
      deal,
      kind: p.property_type || undefined,
      group: one.group === 'business' ? 'business' : 'home',
      street: p.street || undefined,
      sqm: p.sqm ?? undefined,
      floor: one.floor,
      parking: numOf(one.parking),
      elevator: one.elev === '1' || undefined,
      renewal: one.renewal === '1' || undefined,
      coopPct: p.commission_pct ?? undefined,
      extra: plain.length ? plain : undefined,
      images: p.photos?.length ? p.photos : undefined,
    }
    item.property = property
    // a property's words are its description, in its writer's own words
    item.desc = p.body || undefined
    item.body = ''
    item.priceUpdatedAt = numOf(one.priceat)
  } else if (is === 'search') {
    const search: SearchSpec = {
      cities: [p.city, ...(all.city ?? [])].filter(Boolean),
      roomsMin: p.rooms ?? 0,
      roomsMax: numOf(one.rmax) ?? p.rooms ?? 0,
      budget: p.price ?? 0,
      wants: plain,
      deal,
      neighborhoods: [p.neighborhood, ...(all.hood ?? [])].filter(Boolean),
      streets: all.street,
      kinds: all.kind,
      group: one.group === 'business' ? 'business' : undefined,
      budgetMin: numOf(one.bmin),
    }
    item.search = search
    item.otherCity = one.other === '1' || undefined
    if (one.from) item.city = one.from
  } else if (is === 'referral') {
    item.referral = { side: one.side === 'seller' ? 'seller' : 'buyer', toCity: p.city, terms: one.terms ?? '', deal, hood: p.neighborhood || undefined, budget: p.price ?? undefined }
    if (one.from) item.city = one.from
  }
  return item
}

// ---------------------------------------------------------------- what this browser remembers
/** a post of mine that came from a buyer of my CRM: which one (the server has no column for it) */
const SRC = `nadlanup-post-src-v1:${ME}`
function sources(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(SRC) ?? '{}') as Record<string, string>
  } catch {
    return {}
  }
}
function setSource(post: string, source: string | null) {
  try {
    const all = sources()
    if (source) all[post] = source
    else delete all[post]
    localStorage.setItem(SRC, JSON.stringify(all))
  } catch {
    /* no storage: the post is still in the feed, only "מאיפה הוא בא" is not remembered */
  }
}

// ---------------------------------------------------------------- the list of posts, and the store that holds it
type Side = {
  get: () => CommunityItem[]
  /** changes the store's list, and my likes with it when they are given */
  put: (change: (now: CommunityItem[]) => CommunityItem[], liked?: (now: Record<string, string>) => Record<string, string>) => void
  say: (text: string) => void
}
let side: Side | null = null
/** a post that was born in this browser keeps its id here until the page is loaded again: which row of the server it is */
const rowOf = new Map<string, string>()
const localOf = new Map<string, string>()
const sid = (id: string) => rowOf.get(id) ?? id
/** the id of a post as every broker knows it (a post that was born here has another one until the page loads again) */
export const postIdOf = sid
/** what the server is known to hold of each post of mine, as the text of its body */
const sent = new Map<string, string>()
/** the posts of mine that are on the server, or on their way to it */
const known = new Set<string>()
let lastMine = new Map<string, CommunityItem>()
/** a change of a post that is already on its way, so it is not asked twice */
const asked = new Map<string, string>()
const isMine = (it: CommunityItem) => it.authorId === CURRENT_BROKER_ID

/** one thing at a time: what the broker did is sent in the order it was done */
let line: Promise<unknown> = Promise.resolve()
let waiting = 0
const queue = <T>(job: () => Promise<T>): Promise<T> => {
  waiting++
  const next = line.then(job, job).finally(() => waiting--)
  line = next.catch(() => null)
  return next
}

export function connectFeed(s: Side) {
  if (!live) return
  side = s
  // the profile first: it says which cities are mine, and the feed is asked for those
  show({ phase: 'loading' })
  void loadProfile().then(() => loadFeed())
  void refreshUnread()
  void loadMembers()
}

let loading: Promise<boolean> | null = null
/** Reads the feed: the posts of the cities I work in, and every post of mine wherever it is. */
export function loadFeed(quiet = false): Promise<boolean> {
  if (!live || !side) return Promise.resolve(false)
  if (loading) return loading
  if (!quiet || state.phase !== 'ready') show({ phase: state.phase === 'ready' ? 'ready' : 'loading', error: '' })
  loading = (async () => {
    // a change that is on its way is not run over by an older picture of the feed
    await line
    const cities = assignedCities().slice(0, 30)
    const pages = async (query: string) => {
      const out: ApiPost[] = []
      let cursor = ''
      // up to 200 posts a list; a community with more than that gets "עוד" in a later stage
      for (let i = 0; i < 4; i++) {
        const r = await api<{ posts: ApiPost[]; next_cursor: string | null }>(`/posts?limit=50${query}${cursor ? `&cursor=${cursor}` : ''}`)
        if (!r.ok || !Array.isArray(r.data.posts)) return r
        out.push(...r.data.posts)
        if (!r.data.next_cursor) break
        cursor = r.data.next_cursor
      }
      return out
    }
    const [around, mine] = await Promise.all([pages(cities.length ? `&cities=${encodeURIComponent(cities.join(','))}` : ''), pages('&mine=1')])
    const bad = !Array.isArray(around) ? around : !Array.isArray(mine) ? mine : null
    if (bad) {
      show({ phase: state.phase === 'ready' && quiet ? 'ready' : 'failed', error: why(bad) })
      return false
    }
    // something was done meanwhile: its own answer is newer than this picture
    if (waiting > 0) return true
    const posts = [...new Map([...(mine as ApiPost[]), ...(around as ApiPost[])].map((p) => [p.id, p])).values()]
    take(posts)
    show({ phase: 'ready', error: '' })
    return true
  })().finally(() => (loading = null))
  return loading
}

function take(posts: ApiPost[]) {
  if (!side) return
  const was = new Map(side.get().map((it) => [it.id, it]))
  const items = posts.map((p) => itemOfPost(p, was.get(localOf.get(p.id) ?? p.id)))
  const here = new Set(items.map((it) => it.id))
  // a post of mine that is still on its way up stays on the screen
  const pending = [...was.values()].filter((it) => isMine(it) && !here.has(it.id) && known.has(it.id) && !rowOf.has(it.id) && !sent.has(it.id))
  const next = [...pending, ...items]
  known.clear()
  for (const it of next) if (isMine(it)) known.add(it.id)
  for (const id of [...sent.keys()]) if (!here.has(id)) sent.delete(id)
  for (const it of items) if (isMine(it)) sent.set(it.id, JSON.stringify(bodyOfPost(it)))
  lastMine = new Map(next.filter(isMine).map((it) => [it.id, it]))
  const likedNow = Object.fromEntries(posts.filter((p) => p.liked_by_me).map((p) => [localOf.get(p.id) ?? p.id, 'like']))
  // the kind of reaction I picked stays (the server keeps "אהבתי" as one thing)
  side.put(
    () => next,
    (old) => Object.fromEntries(Object.keys(likedNow).map((id) => [id, old[id] ?? 'like'])),
  )
}

/** puts one post the server answered with in its place in the list. `keep`: what stays of the card as it is here */
function putPost(localId: string, p: ApiPost, keep: (was: CommunityItem) => Partial<CommunityItem> = () => ({})) {
  if (!side) return
  sent.set(localId, JSON.stringify(bodyOfPost(itemOfPost(p))))
  side.put((now) =>
    now.map((it) => {
      if (it.id !== localId) return it
      const next = itemOfPost(p, it)
      // my own card's photos may still be on their way there, so the ones on my screen are the newer
      if (next.property && it.image && it.property?.images?.length) next.property.images = it.property.images
      return { ...next, fresh: it.fresh, ...keep(it) }
    }),
  )
}
/** a photo from before the server kept photos is in this browser only: it stays on my own screen */
const ownPhoto = (was: CommunityItem): Partial<CommunityItem> =>
  was.image?.startsWith('data:') ? { image: was.image, ...(was.property ? { property: { ...was.property, images: was.property.images } } : {}) } : {}
const drop = (id: string) => {
  known.delete(id)
  sent.delete(id)
  lastMine.delete(id)
  side?.put((now) => now.filter((it) => it.id !== id))
}

/**
 * The list as it is now. A post of mine that is new is published, one that changed is updated, one that is gone is
 * taken down. Everything else on the list (other brokers' posts) is the server's, and is never sent.
 */
export function seenPosts(list: CommunityItem[]) {
  if (!live || !side) return
  const mine = list.filter(isMine)
  const now = new Map(mine.map((it) => [it.id, it]))
  for (const it of mine) {
    const before = lastMine.get(it.id)
    if (before === it) continue
    if (!known.has(it.id)) {
      known.add(it.id)
      void queue(() => create(it.id))
      continue
    }
    // only what the server keeps counts as a change: a like or a comment on my post is not one
    const text = JSON.stringify(bodyOfPost(it))
    if (!sent.has(it.id) || text === sent.get(it.id) || text === asked.get(it.id)) continue
    asked.set(it.id, text)
    const lifted = !!before && !!it.bumpedAt && it.bumpedAt !== before.bumpedAt
    void queue(() => update(it.id, lifted))
  }
  for (const id of [...known]) {
    if (now.has(id)) continue
    known.delete(id)
    void queue(() => remove(id))
  }
  lastMine = now
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function create(id: string) {
  let it = side?.get().find((x) => x.id === id)
  if (!it) return
  // a property of my CRM: its card may still be on its way to the server. The post waits for it a little, so the two
  // are tied there too
  if (it.property && it.sourceId) for (let i = 0; i < 24 && !serverId('property', it.sourceId); i++) await wait(250)
  it = side?.get().find((x) => x.id === id)
  if (!it) return
  const body = bodyOfPost(it)
  // a picture the server cannot take (one of the examples), with no words: there would be nothing to publish
  if (!body.title && !body.body && !body.image_url && it.image) {
    drop(id)
    side?.say('עוד אי אפשר לפרסם תמונה בלי מילים. מוסיפים כמה מילים ומפרסמים שוב.')
    return
  }
  const r = await api<{ post: ApiPost }>('/posts', { method: 'POST', body })
  if (!r.ok || !r.data.post) {
    drop(id)
    side?.say(`הפוסט לא פורסם. ${why(r)}`)
    return
  }
  rowOf.set(id, r.data.post.id)
  localOf.set(r.data.post.id, id)
  const source = it.sourceId
  if (source && !r.data.post.property_id) setSource(r.data.post.id, source)
  putPost(id, r.data.post, (was) => ({ ...ownPhoto(was), sourceId: source }))
}

async function update(id: string, lifted: boolean) {
  const it = side?.get().find((x) => x.id === id)
  asked.delete(id)
  if (!it) return
  const body = bodyOfPost(it)
  const old = JSON.parse(sent.get(id) ?? '{}') as PostBody
  let changed = Object.fromEntries(Object.entries(body).filter(([k, v]) => JSON.stringify(old[k]) !== JSON.stringify(v)))
  // a new price lifts the property to the top of the feed, when 24 hours have passed since the last lift
  if (lifted && 'price' in changed && typeof changed.price === 'number') {
    const b = await api<{ post: ApiPost; next_bump_at?: number }>(`/posts/${sid(id)}/bump`, { method: 'POST', body: { price: changed.price } })
    if (b.ok && b.data.post) {
      delete changed.price
      old.price = b.data.post.price
      sent.set(id, JSON.stringify(old))
      if (!Object.keys(changed).length) return putPost(id, b.data.post, ownPhoto)
    } else if (b.status === 429 && b.data.next_bump_at) {
      side?.say(`המחיר עודכן. הקפצה אפשרית שוב ${waitWords(b.data.next_bump_at - Date.now())}.`)
    }
  }
  if (!Object.keys(changed).length) return
  const r = await api<{ post: ApiPost }>(`/posts/${sid(id)}`, { method: 'PATCH', body: changed })
  if (!r.ok || !r.data.post) {
    side?.say(`השינוי לא נשמר. ${why(r)}`)
    // what the server holds is the truth: the screen goes back to it
    void loadFeed(true)
    return
  }
  putPost(id, r.data.post, (was) => ({ ...ownPhoto(was), sourceId: was.sourceId }))
}

async function remove(id: string) {
  const row = rowOf.get(id) ?? (sent.has(id) ? id : null)
  sent.delete(id)
  if (!row) return
  const r = await api(`/posts/${row}`, { method: 'DELETE' })
  setSource(row, null)
  if (!r.ok && r.status !== 404) {
    side?.say(`הפוסט לא ירד מהקהילה. ${why(r)}`)
    void loadFeed(true)
  }
}

/** "הקפצה": true when the post went up. Too early, the server says when, and so does the button. */
export async function liftPost(id: string): Promise<boolean> {
  return queue(async () => {
    const r = await api<{ post: ApiPost; next_bump_at?: number }>(`/posts/${sid(id)}/bump`, { method: 'POST' })
    if (r.ok && r.data.post) {
      putPost(id, r.data.post, (was) => ({ ...ownPhoto(was), sourceId: was.sourceId }))
      return true
    }
    if (r.status === 429 && r.data.next_bump_at) {
      const next = r.data.next_bump_at as number
      side?.put((now) => now.map((it) => (it.id === id ? { ...it, nextBumpAt: next } : it)))
      side?.say(`אפשר להקפיץ שוב ${waitWords(next - Date.now())}`)
    } else side?.say(`ההקפצה לא בוצעה. ${why(r)}`)
    return false
  })
}

/**
 * Prompt 108: the status of a property of mine ("אקטואלי", "מוקפא", "נמכר"), and "הנכס עדיין אקטואלי". The server
 * changes the property and says what its posts look like now; the screen follows it. Gives back what went wrong, or ''.
 */
export async function listCard(cardId: string, status: 'active' | 'frozen' | 'sold'): Promise<string> {
  return queue(async () => {
    const row = serverId('property', cardId)
    if (!row) return 'הנכס עדיין נשמר בשרת. אפשר לנסות שוב בעוד רגע.'
    const r = await call<{ property: Record<string, unknown>; posts: ApiPost[] }>(`/api/crm/properties/${row}/listing`, { method: 'POST', body: { status } })
    if (!r.ok || !r.data.property) return r.status === 403 || r.status === 404 ? (r.data.error ?? why(r)) : why(r)
    settle<CrmItem>('property', cardId, {}, listingOfRow(r.data.property))
    for (const p of r.data.posts ?? []) putPost(localOf.get(p.id) ?? p.id, p, (was) => ({ ...ownPhoto(was), sourceId: was.sourceId }))
    return ''
  })
}

/**
 * Prompt 103: "עדכון מחיר" of a property in my CRM. The server changes the CRM and the post that is up together, and
 * lifts it; the screen follows what it answered. Gives back what went wrong, or ''.
 */
export async function repriceCard(cardId: string, price: number): Promise<string> {
  return queue(async () => {
    const row = serverId('property', cardId)
    if (!row) return 'הנכס עדיין נשמר בשרת. אפשר לנסות שוב בעוד רגע.'
    const r = await call<{ property: { price: number }; posts: ApiPost[] }>(`/api/crm/properties/${row}/price`, { method: 'POST', body: { price } })
    if (!r.ok || !r.data.property) return r.status === 409 || r.status === 404 ? (r.data.error ?? why(r)) : why(r)
    settle<CrmItem>('property', cardId, { price: r.data.property.price }, { price: r.data.property.price, updated: 'עודכן עכשיו' })
    for (const p of r.data.posts ?? []) putPost(localOf.get(p.id) ?? p.id, p, (was) => ({ ...ownPhoto(was), sourceId: was.sourceId }))
    return ''
  })
}

/** "אהבתי" on and off. The number is the server's. */
export async function likePost(id: string): Promise<void> {
  const r = await api<{ liked: boolean; likes_count: number }>(`/posts/${sid(id)}/like`, { method: 'POST' })
  if (!r.ok) {
    side?.say(`הסימון לא נשמר. ${why(r)}`)
    // back to what the server holds
    side?.put(
      (now) => now,
      (old) => {
        const next = { ...old }
        if (next[id]) delete next[id]
        else next[id] = 'like'
        return next
      },
    )
    return
  }
  const { liked, likes_count } = r.data
  side?.put(
    (now) => now.map((it) => (it.id === id ? { ...it, likes: likes_count - (liked ? 1 : 0) } : it)),
    (old) => {
      const next = { ...old }
      if (liked) next[id] = old[id] ?? 'like'
      else delete next[id]
      return next
    },
  )
}

const commentOf = (c: ApiComment): Comment => ({ id: c.id, mine: c.is_mine, authorId: know(c.author), body: c.body, time: agoWords(c.created_at) })
/** The comments of a post, read when the post's comments are opened. Gives back what went wrong, or ''. */
export async function loadComments(id: string): Promise<string> {
  const r = await api<{ comments: ApiComment[] }>(`/posts/${sid(id)}/comments`)
  if (!r.ok || !Array.isArray(r.data.comments)) return why(r)
  const comments = r.data.comments.map(commentOf)
  side?.put((now) => now.map((it) => (it.id === id ? { ...it, comments, commentsCount: comments.length } : it)))
  return ''
}
export async function sendComment(id: string, body: string): Promise<string> {
  const r = await api<{ comment: ApiComment }>(`/posts/${sid(id)}/comments`, { method: 'POST', body: { body } })
  if (!r.ok || !r.data.comment) return why(r)
  const c = commentOf(r.data.comment)
  side?.put((now) => now.map((it) => (it.id === id ? { ...it, comments: [...it.comments.filter((x) => x.id !== c.id), c], commentsCount: (it.commentsCount ?? it.comments.length) + 1 } : it)))
  return ''
}
export async function deleteComment(id: string, commentId: string): Promise<string> {
  const r = await api(`/comments/${commentId}`, { method: 'DELETE' })
  if (!r.ok && r.status !== 404) return why(r)
  side?.put((now) => now.map((it) => (it.id === id ? { ...it, comments: it.comments.filter((c) => c.id !== commentId), commentsCount: Math.max(0, (it.commentsCount ?? it.comments.length) - 1) } : it)))
  return ''
}

// ---------------------------------------------------------------- chats, one broker with one broker
export type Got<T> = { ok: true; data: T } | { ok: false; error: string; status: number }
const got = <T>(r: Reply<unknown>, data: T | undefined): Got<T> => (r.ok && data !== undefined ? { ok: true, data } : { ok: false, error: why(r), status: r.status })

export async function listChats(): Promise<Got<ApiChat[]>> {
  const r = await api<{ chats: ApiChat[] }>('/chats')
  if (r.ok && Array.isArray(r.data.chats)) {
    r.data.chats.forEach((c) => know(c.peer))
    show({ unread: r.data.chats.reduce((n, c) => n + (c.unread_count ?? 0), 0) })
  }
  return got(r, r.data.chats)
}
/** the number on "צ'אטים" */
export async function refreshUnread() {
  if (live && !state.expired) await listChats()
}
/** Opens the chat with a broker, or gives back the one that is already open with them. */
export async function openChatWith(brokerId: string): Promise<Got<ApiChat>> {
  const r = await api<{ chat: ApiChat }>('/chats', { method: 'POST', body: { peer_member_id: memberIdOf(brokerId) } })
  if (r.ok && r.data.chat) know(r.data.chat.peer)
  return got(r, r.data.chat)
}
/** The messages, oldest first. Reading them marks what the other broker sent as read. */
export async function readMessages(chatId: string): Promise<Got<ApiMessage[]>> {
  const r = await api<{ messages: ApiMessage[] }>(`/chats/${chatId}/messages`)
  return got(r, r.data.messages)
}
export async function sendMessage(chatId: string, body: string): Promise<Got<ApiMessage>> {
  const r = await api<{ message: ApiMessage }>(`/chats/${chatId}/messages`, { method: 'POST', body: { body } })
  return got(r, r.data.message)
}

// ---------------------------------------------------------------- my profile, and the list of the brokers
let profileRead = false
/**
 * My profile as the server holds it: the name, the line under it and the cities I work in. A broker who never saved a
 * profile gets the cities they signed up with (the server gives those); and with no city at all nothing is locked.
 * What a broker wrote in "עריכת פרופיל" before the server kept profiles goes up once, so it is not lost.
 */
export async function loadProfile() {
  if (!live) return
  const r = await api<{ profile: ApiProfile }>('/profile')
  if (!r.ok || !r.data.profile) return
  const p = r.data.profile
  const own = ownProfileNow()
  if (p.updated_at === null && own && !profileRead) {
    profileRead = true
    const body: Record<string, unknown> = {}
    if (own.tagline) body.tagline = own.tagline.slice(0, 40)
    if (own.cities?.length) body.cities = own.cities.slice(0, 30)
    if (!p.name_locked && own.name && own.name.trim().length >= 2 && own.name.trim() !== p.display_name) body.display_name = own.name.trim().slice(0, 40)
    if (Object.keys(body).length) {
      const up = await api<{ profile: ApiProfile }>('/profile', { method: 'PATCH', body })
      if (up.ok && up.data.profile) return void applyProfile(up.data.profile)
    }
  }
  profileRead = true
  applyProfile(p)
}
function applyProfile(p: ApiProfile) {
  const before = assignedCities().join('|')
  applyServerProfile({ name: p.display_name, tagline: p.tagline, cities: p.cities, nameLocked: p.name_locked })
  // other cities are open now: the feed is read again for them
  if (assignedCities().join('|') !== before && state.phase === 'ready') void loadFeed(true)
}
/** Saves the name, the line and the cities on the server. Gives back what went wrong, or ''. */
export async function saveProfile(next: { name?: string; tagline: string; cities?: string[] }): Promise<string> {
  const body: Record<string, unknown> = { tagline: next.tagline }
  if (next.name !== undefined) body.display_name = next.name
  // prompt 88: the cities go only when the broker changed them, so whoever has more than three kept from before can
  // still change a name or a line
  if (next.cities?.length) body.cities = next.cities
  const r = await api<{ profile: ApiProfile }>('/profile', { method: 'PATCH', body })
  // what the server says about the cities is said in its own words ("אפשר לבחור עד 3 ערים.")
  const aboutCities = r.status === 400 ? (r.data.fields as Record<string, string> | undefined)?.cities : ''
  if (aboutCities) return aboutCities
  if (!r.ok || !r.data.profile) return why(r)
  profileRead = true
  return ''
}

/** The approved brokers of the community, into the app's list of brokers. */
export async function loadMembers(): Promise<boolean> {
  if (!live) return false
  show({ members: state.members === 'ready' ? 'ready' : 'loading', membersError: '' })
  const r = await api<{ members: Author[] }>('/members')
  if (!r.ok || !Array.isArray(r.data.members)) {
    show({ members: 'failed', membersError: why(r) })
    return false
  }
  listed.clear()
  r.data.members.forEach((m) => listed.add(know(m)))
  show({ members: 'ready', membersRev: state.membersRev + 1 })
  return true
}
// ---------------------------------------------------------------- staying fresh, gently
/**
 * While the page is on the screen: the feed and the number on "צ'אטים" are read again once a minute, and at once when
 * the broker comes back to the tab. Nothing is asked while the tab is hidden.
 */
if (live) {
  const again = () => {
    if (document.hidden || state.expired || !side) return
    void loadFeed(true)
    void refreshUnread()
  }
  window.setInterval(again, 60_000)
  document.addEventListener('visibilitychange', again)
  window.addEventListener('online', again)
}
