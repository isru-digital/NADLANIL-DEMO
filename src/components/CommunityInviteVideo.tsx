import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, LoaderCircle, Maximize, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react'
import { COMMUNITY_NAME } from '../config/community'
import { INVITE_VIDEO, INVITE_VIDEO_LENGTH, clock, joinPath, leaveTheFloor, takeTheFloor } from '../config/communityVideo'
import '../styles/invite-video.css'

/**
 * Prompt 93: the community's invitation film, 9:16, in a frame of its own. One component for both places it stands
 * in: the community's home page and the window a guest of the feed gets.
 *
 * Nothing of the film comes down before the first press (preload="none"): until it really plays, a picture lies over
 * it, so a phone never shows a black box. The press calls play() right there, inside the click, as iPhones ask.
 * The controls are its own, there is no other player's mark on it. Only one of these plays at a time, and it goes
 * quiet whenever it leaves the page.
 */
export type InviteVideoHandle = { stop: () => void }
type Props = {
  /** 'width': as wide as --civ-w says (the home page). 'height': as tall as --civ-h says (the window). */
  fit?: 'width' | 'height'
  /** the window of the feed's guest leaves with a full load, like its other ways out */
  fullLoad?: boolean
  /** told just before "הצטרפו בחינם" takes the visitor away */
  onJoin?: () => void
  className?: string
}
type Phase = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'

const base = import.meta.env.BASE_URL.replace(/\/$/, '')

const CommunityInviteVideo = forwardRef<InviteVideoHandle, Props>(function CommunityInviteVideo({ fit = 'width', fullLoad, onJoin, className }, ref) {
  const { search } = useLocation()
  const video = useRef<HTMLVideoElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  /** the film has really shown a moving picture: only then the still picture over it goes */
  const [live, setLive] = useState(false)
  const [muted, setMuted] = useState(false)
  const [at, setAt] = useState(0)
  const [total, setTotal] = useState<number>(INVITE_VIDEO.seconds)
  const [posterOk, setPosterOk] = useState(true)

  /** quiet and back at the start: for leaving the page, closing the window, or another film starting */
  const stop = useCallback((rewind = true) => {
    const v = video.current
    if (!v) return
    v.pause()
    v.muted = true
    if (rewind) {
      try {
        v.currentTime = 0
      } catch {
        /* nothing was loaded yet */
      }
    }
  }, [])
  /** another film took the floor: this one only pauses where it is */
  const yieldFloor = useRef(() => stop(false))
  useImperativeHandle(ref, () => ({ stop: () => stop(true) }), [stop])
  useEffect(() => {
    const mine = yieldFloor.current
    const v = video.current
    return () => {
      leaveTheFloor(mine)
      if (v) {
        v.pause()
        v.muted = true
      }
    }
  }, [])

  /** always from inside the press itself: no waiting before play(), or an iPhone refuses it */
  const play = (fromStart = false) => {
    const v = video.current
    if (!v) return
    takeTheFloor(yieldFloor.current)
    v.muted = muted
    if (fromStart || phase === 'ended') {
      try {
        v.currentTime = 0
      } catch {
        /* not loaded yet: it starts from the start anyway */
      }
    }
    if (!live) setPhase('loading')
    const going = v.play()
    if (going && typeof going.catch === 'function') {
      going.catch((e: unknown) => {
        const name = e instanceof DOMException ? e.name : ''
        // a pause that came before the film began is not a failure
        if (name === 'AbortError') return
        if (name === 'NotAllowedError') return setPhase(v.currentTime > 0 ? 'paused' : 'idle')
        setPhase('error')
      })
    }
  }
  const toggle = () => {
    const v = video.current
    if (!v) return
    if (v.paused || v.ended) play()
    else v.pause()
  }
  const toggleMute = () => {
    const v = video.current
    const next = !muted
    setMuted(next)
    if (v) v.muted = next
  }
  const fullScreen = () => {
    const v = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
    const f = frame.current
    try {
      if (document.fullscreenElement) return void document.exitFullscreen()
      if (f?.requestFullscreen) return void f.requestFullscreen().catch(() => v?.webkitEnterFullscreen?.())
      // an iPhone opens only the film itself in full screen
      v?.webkitEnterFullscreen?.()
    } catch {
      /* no full screen here: the film goes on as it is */
    }
  }

  const length = Number.isFinite(total) && total > 0 ? total : INVITE_VIDEO.seconds
  const seekTo = (clientX: number) => {
    const v = video.current
    const el = bar.current
    if (!v || !el) return
    const box = el.getBoundingClientRect()
    if (!box.width) return
    const part = Math.min(1, Math.max(0, (clientX - box.left) / box.width))
    try {
      v.currentTime = part * length
      setAt(part * length)
    } catch {
      /* not loaded yet */
    }
  }
  const onBarDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    seekTo(e.clientX)
  }
  const onBarMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.buttons || e.pointerType === 'touch') seekTo(e.clientX)
  }
  const onBarKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const v = video.current
    if (!v) return
    const step = e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : e.key === 'Home' ? -length : e.key === 'End' ? length : 0
    if (!step) return
    e.preventDefault()
    try {
      v.currentTime = Math.min(length, Math.max(0, v.currentTime + step))
    } catch {
      /* not loaded yet */
    }
  }

  const join = fullLoad ? (
    <a href={`${base}${joinPath(search)}`} className="civ-join" data-act="video-join" onClick={onJoin}>
      הצטרפו בחינם לקהילה <ArrowLeft aria-hidden />
    </a>
  ) : (
    <Link to={joinPath(search)} className="civ-join" data-act="video-join" onClick={onJoin}>
      הצטרפו בחינם לקהילה <ArrowLeft aria-hidden />
    </Link>
  )

  const started = live && phase !== 'error'
  const showPoster = !live || phase === 'ended' || phase === 'error'
  const done = Math.min(1, Math.max(0, at / length))

  return (
    <div className={`civ is-by-${fit}${className ? ` ${className}` : ''}`} data-invite-video data-phase={phase}>
      <span className="civ-grid" aria-hidden />
      <span className="civ-glow" aria-hidden />
      <div className="civ-phone">
        <div className="civ-screen" ref={frame} data-screen>
          <video
            ref={video}
            src={INVITE_VIDEO.src}
            preload="none"
            playsInline
            width={INVITE_VIDEO.width}
            height={INVITE_VIDEO.height}
            aria-label={`סרטון ההזמנה של ${COMMUNITY_NAME}`}
            tabIndex={-1}
            onPlaying={() => {
              setLive(true)
              setPhase('playing')
            }}
            onPause={(e) => {
              if (!e.currentTarget.ended) setPhase((p) => (p === 'error' || p === 'ended' || p === 'idle' ? p : live || e.currentTarget.currentTime > 0 ? 'paused' : 'idle'))
            }}
            onWaiting={() => setPhase((p) => (p === 'playing' ? 'loading' : p))}
            onEnded={() => setPhase('ended')}
            onError={() => setPhase('error')}
            onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration
              if (Number.isFinite(d) && d > 0) setTotal(d)
            }}
          />

          {/* the still picture, over the film until the film itself moves */}
          {posterOk && (
            <img
              className={`civ-poster${showPoster ? '' : ' is-away'}`}
              src={INVITE_VIDEO.poster}
              alt=""
              width={INVITE_VIDEO.width}
              height={INVITE_VIDEO.height}
              decoding="async"
              draggable={false}
              data-poster
              onError={() => setPosterOk(false)}
            />
          )}

          {(phase === 'idle' || (phase === 'loading' && !live)) && (
            <button type="button" className="civ-start" aria-label="הפעלת הסרטון" data-act="video-play" onClick={() => play()}>
              <span className="civ-start-ring" aria-hidden>
                {phase === 'loading' ? <LoaderCircle className="civ-spin" /> : <Play />}
              </span>
              <span className="civ-length" dir="ltr" data-length>
                {INVITE_VIDEO_LENGTH}
              </span>
            </button>
          )}

          {started && phase !== 'ended' && (
            <>
              <button type="button" className="civ-surface" aria-label={phase === 'playing' ? 'השהיית הסרטון' : 'המשך הסרטון'} data-act="video-surface" onClick={toggle}>
                {phase === 'paused' && (
                  <span className="civ-start-ring is-small" aria-hidden>
                    <Play />
                  </span>
                )}
                {phase === 'loading' && <LoaderCircle className="civ-spin civ-wait" aria-hidden />}
              </button>
              <div className="civ-controls" data-controls>
                <div
                  ref={bar}
                  className="civ-bar"
                  role="slider"
                  tabIndex={0}
                  aria-label="התקדמות הסרטון"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(length)}
                  aria-valuenow={Math.round(at)}
                  aria-valuetext={`${clock(at)} מתוך ${clock(length)}`}
                  data-act="video-seek"
                  onPointerDown={onBarDown}
                  onPointerMove={onBarMove}
                  onKeyDown={onBarKey}
                >
                  <span className="civ-bar-track">
                    <i style={{ transform: `scaleX(${done})` }} />
                  </span>
                </div>
                <div className="civ-row">
                  <button type="button" className="civ-btn" aria-label={phase === 'playing' ? 'השהיה' : 'הפעלה'} data-act="video-toggle" onClick={toggle}>
                    {phase === 'playing' ? <Pause /> : <Play />}
                  </button>
                  <button type="button" className="civ-btn" aria-label={muted ? 'הפעלת הסאונד' : 'השתקה'} aria-pressed={muted} data-act="video-mute" onClick={toggleMute}>
                    {muted ? <VolumeX /> : <Volume2 />}
                  </button>
                  <span className="civ-time" dir="ltr" data-time>
                    {clock(at)} / {clock(length)}
                  </span>
                  <button type="button" className="civ-btn is-end" aria-label="מסך מלא" data-act="video-full" onClick={fullScreen}>
                    <Maximize />
                  </button>
                </div>
              </div>
            </>
          )}

          {phase === 'ended' && (
            <div className="civ-over" data-end>
              <strong>{COMMUNITY_NAME}</strong>
              <p>קהילת המתווכים, בחינם.</p>
              {join}
              <button type="button" className="civ-again" data-act="video-again" onClick={() => play(true)}>
                <RotateCcw aria-hidden /> צפו שוב
              </button>
            </div>
          )}

          {phase === 'error' && (
            <div className="civ-over is-error" role="alert" data-error>
              <p>לא הצלחנו לטעון את הסרטון כרגע</p>
              {join}
            </div>
          )}
        </div>
      </div>
    </div>
  )
})

export default CommunityInviteVideo
