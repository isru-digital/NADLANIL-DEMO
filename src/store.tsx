import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { TopicId } from './config/topics'
import { CURRENT_BROKER_ID } from './config'
import { guest } from './auth/session'
import { feedFor } from './auth/profile'
import { cityOnce } from './config/propertyTypes'
import { builderDefaults, canBump, communityItems as seedItems, crmItems as seedCrm, notices as seedNotices } from './data/demo'
import type { BuilderState, Comment, CommunityItem, CrmItem, CrmStatus, Notice } from './data/demo'
import { connect, onServer, onServerTrouble, seen } from './crm/serverCrm'
import { propertyBody, propertyFrom } from './crm/serverRows'
import { connectFeed, deleteComment, likePost, liftPost, live, loadComments, seenPosts, sendComment } from './community/live'

// Client-side state. Only the CRM's properties of a signed-in, approved broker reach a server (prompt 77): this list
// is then the copy of what crm/serverCrm.ts reads and sends.

export type MatchAlert = {
  id: string
  /** 'found' = my property fits someone's saved search, 'incoming' = a new listing fits my saved search */
  kind: 'found' | 'incoming'
  title: string
  text: string
  topicId: TopicId
  itemId: string
  brokerId: string
}

type State = {
  /** post id -> the reaction I gave it (see config/reactions.ts) */
  liked: Record<string, string>
  items: CommunityItem[]
  crm: CrmItem[]
  /** CRM item id -> the community topic it was published to */
  publishedIds: Record<string, TopicId>
  interested: Record<string, boolean>
  remindersDone: Record<string, boolean>
  notices: Notice[]
  /** cities the broker follows in the community; empty = the whole country */
  myCities: string[]
  autoPublish: boolean
  onboarded: boolean
  builder: BuilderState
  pagePublished: boolean
  /** prompt 54: the cards the broker deleted from the CRM, so the demo does not put its own examples back */
  removedCrm: string[]
}

/**
 * The posts of mine that came from a CRM card, each with its place in the community. A deleted property takes them
 * down with it, and "ביטול" puts them back where they were, with their likes and their comments.
 */
export type CardPost = { post: CommunityItem; at: number }
export const postsOfCard = (items: CommunityItem[], id: string): CardPost[] =>
  items.map((post, at) => ({ post, at })).filter(({ post }) => post.sourceId === id && post.authorId === CURRENT_BROKER_ID)

/** prompt 54: a button inside the message that rises from the bottom ("ביטול" after a delete) */
export type ToastAction = { label: string; run: () => void }

const STORAGE_KEY = 'brokers-demo-state-v5'

/** prompt 81: a post that was just lifted keeps the lift in its history (by hand, or by a new price) */
const keepBump = (before: CommunityItem, after: CommunityItem, why: 'hand' | 'price'): CommunityItem => {
  if (!after.bumpedAt || after.bumpedAt === before.bumpedAt) return after
  // a lift from before the history was kept is known by its moment alone
  const was = before.bumps ?? (before.bumpedAt ? [{ at: before.bumpedAt, why: before.priceUpdatedAt === before.bumpedAt ? ('price' as const) : ('hand' as const) }] : [])
  return { ...after, bumps: [...was, { at: after.bumpedAt, why }].slice(-60) }
}

/**
 * Prompt 83: a post of mine that came from a card of my CRM shows the card's own photo on my screen, when that photo is
 * in this browser only (from before prompt 101): the server does not have it, so it is not in what it sends back.
 */
const withCardPhotos = (items: CommunityItem[], crm: CrmItem[]): CommunityItem[] => {
  let changed = false
  const out = items.map((it) => {
    if (it.image || !it.property || !it.sourceId || it.authorId !== CURRENT_BROKER_ID) return it
    const card = crm.find((c) => c.id === it.sourceId)
    if (!isUpload(card?.image) || it.hidePhotos) return it
    changed = true
    return { ...it, image: card!.image, property: { ...it.property, images: card!.images } }
  })
  return changed ? out : items
}

const initial = (): State => ({
  liked: {},
  items: seedItems,
  crm: seedCrm,
  publishedIds: {},
  interested: {},
  remindersDone: {},
  notices: seedNotices,
  myCities: [],
  autoPublish: false,
  onboarded: false,
  builder: builderDefaults,
  pagePublished: false,
  removedCrm: [],
})

/**
 * The few properties of the demo that are marked "שת"פ מלא" with a "דוגמה" tag (Itzik 23.11.2026) are refreshed
 * onto what a browser already keeps, so a broker who was here before the mark existed sees them too. Only those two
 * marks are taken from the seed; everything else of the saved post (its likes, its comments, a lift) stays as it is,
 * and nothing is removed.
 */
const withSamples = (saved: CommunityItem[]): CommunityItem[] => {
  const marks = new Map(seedItems.filter((i) => i.property?.sample).map((i) => [i.id, i.property!]))
  return saved.map((it) => (it.property && marks.has(it.id) ? { ...it, property: { ...it.property, coopPct: marks.get(it.id)!.coopPct, sample: true } } : it))
}

/**
 * A photo the broker uploaded is kept once (26.11.2026). It used to be written three times for every property: the
 * card's `image`, the first of its `images`, and the photo of its post in the community. A few properties with photos
 * filled the browser's storage, nothing more could be saved, and the property's post was published again on every
 * entry (with the match window on top of it). On the way to the storage the two copies become short marks, and on
 * the way back they are the photo again. Nothing else of the state changes.
 */
const SAME = '@first-photo'
const FROM_CARD = '@card-photo'
const isUpload = (v?: string) => !!v && v.startsWith('data:')
const slim = (s: State): State => {
  const photoOf = new Map(s.crm.filter((c) => isUpload(c.image)).map((c) => [c.id, c.image]))
  if (!photoOf.size) return s
  return {
    ...s,
    crm: s.crm.map((c) => (isUpload(c.image) && c.images?.[0] === c.image ? { ...c, image: SAME } : c)),
    items: s.items.map((it) => (it.sourceId && isUpload(it.image) && photoOf.get(it.sourceId) === it.image ? { ...it, image: FROM_CARD } : it)),
  }
}
const full = (s: State): State => {
  const crm = s.crm.map((c) => (c.image === SAME ? { ...c, image: c.images?.[0] } : c))
  const photoOf = new Map(crm.map((c) => [c.id, c.image]))
  return { ...s, crm, items: s.items.map((it) => (it.image === FROM_CARD ? { ...it, image: it.sourceId ? photoOf.get(it.sourceId) : undefined } : it)) }
}

/** prompt 57: a saved automatic title that says its city twice says it once, on the card and on its post */
const titlesOnce = (s: State): State => ({
  ...s,
  crm: s.crm.map((c) => (c.kind === 'property' ? { ...c, title: cityOnce({ title: c.title, city: c.city, group: c.category && (c.category === 'home' ? 'home' : 'business'), kind: c.ptype, rooms: c.rooms, sqm: c.sqm }) ?? c.title } : c)),
  items: s.items.map((it) => (it.property ? { ...it, title: cityOnce({ title: it.title, city: it.city, group: it.property.group, kind: it.property.kind, rooms: it.property.rooms, sqm: it.property.sqm }) } : it)),
})

const load = (): State => {
  // prompt 67: a guest sees the feed and has nothing of their own: no clients, no properties, no notices
  if (guest) return { ...initial(), items: feedFor(seedItems), crm: [], notices: [] }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const kept = full({ ...initial(), ...(JSON.parse(raw) as Partial<State>) })
      // prompt 83: a real broker's feed is the server's. Nothing of the example feed, and no like that was kept here
      if (live) return titlesOnce({ ...kept, items: [], liked: {}, publishedIds: {}, notices: kept.notices.filter((n) => !n.itemId) })
      return titlesOnce({ ...kept, items: withSamples(kept.items) })
    }
  } catch {
    /* storage unavailable: start clean */
  }
  return live ? { ...initial(), items: [], crm: [], notices: [] } : initial()
}

type Store = State & {
  /** prompt 108: every post, also mine of a property that is frozen or sold (`items` leaves those out) */
  allItems: CommunityItem[]
  /** set my reaction on a post; the same reaction again (or null) removes it */
  react: (itemId: string, reaction: string | null) => void
  addItem: (item: CommunityItem, sourceId?: string) => void
  /** "הקפצה למעלה" (22.11.2026): my own post goes to the top of the feed, once in two days.
      Prompt 83: for a real broker the server decides, and the answer comes back: true when the post went up */
  bumpItem: (id: string) => void | Promise<boolean>
  /** prompt 83: takes a post of mine down */
  removeItem: (id: string) => void
  /** prompt 83, a real broker's community: reads a post's comments from the server; gives back what went wrong, or '' */
  readComments: (itemId: string) => Promise<string>
  /** prompt 83: deletes a comment I wrote */
  removeComment: (itemId: string, commentId: string) => Promise<string>
  /** prompt 63: what I changed in a post of my own, from the feed or from the property's page; no one else's post */
  editItem: (id: string, patch: Partial<CommunityItem>) => void
  /** prompt 64: a post of mine that a new CRM card was filled from now belongs to that card, as if it was shared from it */
  linkPost: (postId: string, cardId: string) => void
  /** prompt 83: for a real broker the comment is sent, and what went wrong comes back ('' when it is in) */
  addComment: (itemId: string, comment: Comment, parentIndex?: number) => void | Promise<string>
  clearFresh: () => void
  toggleInterested: (itemId: string) => void
  moveCrm: (id: string, status: CrmStatus) => void
  addCrm: (item: CrmItem) => void
  /** prompt 54: what changed in a card, and the same change on the posts that came from it (when there are any) */
  updateCrm: (id: string, patch: Partial<CrmItem>, onPost?: (post: CommunityItem) => CommunityItem) => void
  /** deletes a card; a property goes down from the community too */
  removeCrm: (id: string) => void
  /** puts a deleted card back where it was, and the posts that went down with it */
  restoreCrm: (item: CrmItem, at: number, posts?: CardPost[]) => void
  toggleReminder: (id: string) => void
  addNotice: (notice: Notice) => void
  markNoticesRead: () => void
  setMyCities: (cities: string[]) => void
  setAutoPublish: (v: boolean) => void
  setOnboarded: (v: boolean) => void
  setBuilder: (patch: Partial<BuilderState>) => void
  setPagePublished: (v: boolean) => void
  reset: () => void
  toast: (message: string, action?: ToastAction) => void
  toastMessage: string | null
  toastAction: ToastAction | null
  closeToast: () => void
  matchAlert: MatchAlert | null
  showMatch: (alert: MatchAlert | null) => void
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(load)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [toastAction, setToastAction] = useState<ToastAction | null>(null)
  const [matchAlert, setMatchAlert] = useState<MatchAlert | null>(null)
  const toastTimer = useRef<number>()
  // a card was just edited: when the browser has no room left, "נשמר" would not be true, so it is said
  const edited = useRef(false)

  const closeToast = useCallback(() => {
    window.clearTimeout(toastTimer.current)
    setToastMessage(null)
  }, [])
  const toast = useCallback((message: string, action?: ToastAction) => {
    setToastMessage(message)
    setToastAction(action ?? null)
    window.clearTimeout(toastTimer.current)
    // with a button in it the message waits longer, so there is time to press it
    toastTimer.current = window.setTimeout(() => setToastMessage(null), action ? 7000 : 3400)
  }, [])

  useEffect(() => {
    // and nothing of a guest's visit is written over what this browser keeps
    if (guest) return
    try {
      // a real broker's feed is read from the server every time: it is not kept here
      localStorage.setItem(STORAGE_KEY, JSON.stringify(slim(live ? { ...state, items: [], liked: {}, publishedIds: {} } : state)))
    } catch {
      if (edited.current) toast('אין מקום בדפדפן, והשינוי לא נשמר. מסירים תמונה מאחד הנכסים ומנסים שוב.')
    }
    edited.current = false
  }, [state, toast])

  // prompt 77: the properties of a real broker. What changes here is sent, and what the server has comes in here
  const crmNow = useRef(state.crm)
  useEffect(() => {
    crmNow.current = state.crm
    if (onServer) seen('property', state.crm.filter((c) => c.kind === 'property'))
  }, [state.crm])
  useEffect(() => {
    if (!onServer) return
    onServerTrouble((text) => toast(text))
    connect<CrmItem>('property', {
      get: () => crmNow.current.filter((c) => c.kind === 'property'),
      put: (merge) =>
        setState((s) => {
          const next = merge(s.crm.filter((c) => c.kind === 'property'))
          const stays = new Set(next.map((c) => c.id))
          // a property that was deleted on another device goes down from the community here too, as it does by hand
          const gone = new Set(s.crm.filter((c) => c.kind === 'property' && !stays.has(c.id)).map((c) => c.id))
          return {
            ...s,
            crm: [...next, ...s.crm.filter((c) => c.kind !== 'property')],
            items: gone.size ? s.items.filter((p) => !(p.sourceId && gone.has(p.sourceId) && p.authorId === CURRENT_BROKER_ID)) : s.items,
          }
        }),
      body: propertyBody,
      read: propertyFrom,
    })
  }, [toast])

  // prompt 83: the feed of a real broker. The server's posts come in here, and what I do to a post of mine goes out
  const itemsNow = useRef(state.items)
  const likedNow = useRef(state.liked)
  useEffect(() => {
    itemsNow.current = state.items
    likedNow.current = state.liked
    if (live) seenPosts(state.items)
  }, [state.items, state.liked])
  useEffect(() => {
    if (!live) return
    connectFeed({
      get: () => itemsNow.current,
      put: (change, liked) =>
        setState((s) => {
          const items = withCardPhotos(change(s.items), s.crm)
          const nextLiked = liked ? liked(s.liked) : s.liked
          return items === s.items && nextLiked === s.liked ? s : { ...s, items, liked: nextLiked }
        }),
      say: (text) => toast(text),
    })
  }, [toast])
  // the cards of my CRM came in after the feed: their photos go onto my posts
  useEffect(() => {
    if (live) setState((s) => (withCardPhotos(s.items, s.crm) === s.items ? s : { ...s, items: withCardPhotos(s.items, s.crm) }))
  }, [state.crm])

  const actions = useMemo(
    () => ({
      react: (itemId: string, reaction: string | null) => {
        const had = !!likedNow.current[itemId]
        setState((s) => {
          const liked = { ...s.liked }
          if (!reaction || liked[itemId] === reaction) delete liked[itemId]
          else liked[itemId] = reaction
          return { ...s, liked }
        })
        // for a real broker "אהבתי" is kept on the server: on, or off (another kind of reaction is the same "on")
        const has = !!reaction && likedNow.current[itemId] !== reaction
        if (live && had !== has) void likePost(itemId)
      },
      removeItem: (id: string) => setState((s) => ({ ...s, items: s.items.filter((it) => !(it.id === id && it.authorId === CURRENT_BROKER_ID)) })),
      readComments: (itemId: string) => (live ? loadComments(itemId) : Promise.resolve('')),
      removeComment: (itemId: string, commentId: string) => (live ? deleteComment(itemId, commentId) : Promise.resolve('')),
      addItem: (item: CommunityItem, sourceId?: string) =>
        setState((s) => ({
          ...s,
          // the moment it was published (22.11.2026): it is what puts the post at the top of the feed, and what the
          // two days before it may be lifted are counted from. Every way of publishing passes through here.
          // the post remembers the CRM card or the client it came from (26.11.2026), so the match window knows it
          // has already been shown for that property or buyer
          items: [{ at: Date.now(), ...item, sourceId: item.sourceId ?? sourceId }, ...s.items.map((c) => (c.fresh ? { ...c, fresh: false } : c))],
          publishedIds: sourceId ? { ...s.publishedIds, [sourceId]: item.topicId } : s.publishedIds,
        })),
      /**
       * "הקפצה למעלה": the post goes to the top of the feed, as if it were published now. Its own date does not move.
       * The two days are asked here as well, not only of the button, so that a second press (or two devices at once)
       * cannot lift it early.
       */
      bumpItem: (id: string) => {
        if (live) return liftPost(id)
        setState((s) => ({
          ...s,
          items: s.items.map((it) => (it.id === id && it.authorId === CURRENT_BROKER_ID && canBump(it) ? keepBump(it, { ...it, bumpedAt: Date.now() }, 'hand') : it)),
        }))
      },
      editItem: (id: string, patch: Partial<CommunityItem>) => {
        edited.current = true
        setState((s) => ({ ...s, items: s.items.map((it) => (it.id === id && it.authorId === CURRENT_BROKER_ID ? keepBump(it, { ...it, ...patch }, 'price') : it)) }))
      },
      linkPost: (postId: string, cardId: string) =>
        setState((s) => {
          const post = s.items.find((it) => it.id === postId && it.authorId === CURRENT_BROKER_ID)
          if (!post) return s
          return { ...s, items: s.items.map((it) => (it.id === postId ? { ...it, sourceId: cardId } : it)), publishedIds: { ...s.publishedIds, [cardId]: post.topicId } }
        }),
      addComment: (itemId: string, comment: Comment, parentIndex?: number) => {
        if (live) return sendComment(itemId, comment.body)
        setState((s) => ({
          ...s,
          items: s.items.map((it) => {
            if (it.id !== itemId) return it
            if (parentIndex == null) return { ...it, comments: [...it.comments, comment] }
            return {
              ...it,
              comments: it.comments.map((c, i) =>
                i === parentIndex ? { ...c, replies: [...(c.replies ?? []), comment] } : c,
              ),
            }
          }),
        }))
      },
      clearFresh: () =>
        setState((s) =>
          s.items.some((c) => c.fresh) ? { ...s, items: s.items.map((c) => ({ ...c, fresh: false })) } : s,
        ),
      toggleInterested: (itemId: string) =>
        setState((s) => ({ ...s, interested: { ...s.interested, [itemId]: !s.interested[itemId] } })),
      moveCrm: (id: string, status: CrmStatus) =>
        setState((s) => ({
          ...s,
          crm: s.crm.map((it) => (it.id === id ? { ...it, status, updated: 'עודכן עכשיו' } : it)),
        })),
      addCrm: (item: CrmItem) => setState((s) => ({ ...s, crm: [item, ...s.crm] })),
      updateCrm: (id: string, patch: Partial<CrmItem>, onPost?: (post: CommunityItem) => CommunityItem) => {
        edited.current = true
        setState((s) => ({
          ...s,
          crm: s.crm.map((it) => (it.id === id ? { ...it, ...patch } : it)),
          items: onPost ? s.items.map((p) => (p.sourceId === id && p.authorId === CURRENT_BROKER_ID ? keepBump(p, onPost(p), 'price') : p)) : s.items,
        }))
      },
      removeCrm: (id: string) =>
        setState((s) => {
          const down = new Set(s.crm.some((it) => it.id === id && it.kind === 'property') ? postsOfCard(s.items, id).map((p) => p.post.id) : [])
          return {
            ...s,
            crm: s.crm.filter((it) => it.id !== id),
            items: down.size ? s.items.filter((p) => !down.has(p.id)) : s.items,
            removedCrm: [...s.removedCrm.filter((x) => x !== id), id],
          }
        }),
      restoreCrm: (item: CrmItem, at: number, posts: CardPost[] = []) =>
        setState((s) => {
          if (s.crm.some((it) => it.id === item.id)) return s
          const items = [...s.items]
          for (const { post, at: place } of posts) if (!items.some((p) => p.id === post.id)) items.splice(place, 0, post)
          return { ...s, items, crm: [...s.crm.slice(0, at), item, ...s.crm.slice(at)], removedCrm: s.removedCrm.filter((x) => x !== item.id) }
        }),
      toggleReminder: (id: string) =>
        setState((s) => ({ ...s, remindersDone: { ...s.remindersDone, [id]: !s.remindersDone[id] } })),
      addNotice: (notice: Notice) => setState((s) => ({ ...s, notices: [notice, ...s.notices] })),
      markNoticesRead: () =>
        setState((s) =>
          s.notices.some((n) => !n.read) ? { ...s, notices: s.notices.map((n) => ({ ...n, read: true })) } : s,
        ),
      setMyCities: (myCities: string[]) => setState((s) => ({ ...s, myCities })),
      setAutoPublish: (autoPublish: boolean) => setState((s) => ({ ...s, autoPublish })),
      setOnboarded: (onboarded: boolean) => setState((s) => ({ ...s, onboarded })),
      setBuilder: (patch: Partial<BuilderState>) =>
        setState((s) => ({ ...s, builder: { ...s.builder, ...patch } })),
      setPagePublished: (v: boolean) => setState((s) => ({ ...s, pagePublished: v })),
      reset: () => {
        setMatchAlert(null)
        // a real broker's posts are on the server: "start again" is the demo's, and never takes them down
        if (!live) setState(initial())
      },
    }),
    [],
  )

  // for a real broker, what is "in the community" is what the server holds of mine: no list of its own is kept
  const publishedIds = useMemo(
    () => (live ? Object.fromEntries(state.items.filter((it) => it.authorId === CURRENT_BROKER_ID && it.sourceId).map((it) => [it.sourceId!, it.topicId])) : state.publishedIds),
    [state.items, state.publishedIds],
  )
  // prompt 108: a post of mine whose property is frozen or sold is kept (so it comes back as it was) and is not shown:
  // not in the feed, not in a search, not in a match and not in a count. `allItems` is the whole list, for the few
  // places that must know of every post of mine (the CRM, the photos that are in use).
  const shown = useMemo(() => {
    const off = new Set(state.crm.filter((c) => c.kind === 'property' && c.listing).map((c) => c.id))
    const hidden = (it: CommunityItem) => it.authorId === CURRENT_BROKER_ID && (!!it.listing || (!!it.sourceId && off.has(it.sourceId)))
    return state.items.some(hidden) ? state.items.filter((it) => !hidden(it)) : state.items
  }, [state.items, state.crm])
  const value = useMemo(
    () => ({ ...state, items: shown, allItems: state.items, publishedIds, ...actions, toast, toastMessage, toastAction, closeToast, matchAlert, showMatch: setMatchAlert }),
    [state, shown, publishedIds, actions, toast, toastMessage, toastAction, closeToast, matchAlert],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useStore must be used inside StoreProvider')
  return ctx
}
