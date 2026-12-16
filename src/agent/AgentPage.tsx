import { addressLine } from '../community/place'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { animate, motion, useInView } from 'framer-motion'
import { Briefcase, Building2, ChevronDown, ChevronLeft, ChevronRight, Download, Gem, Globe, Heart, Home, KeyRound, Languages, Mail, MapPin, MessageCircle, Phone, Quote, ShieldCheck, Sun, TrendingUp } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { PLATFORM_NAME, asset } from '../config'
import { formatPriceShort } from '../data/demo'
import { useStore } from '../store'
import { BackButton, DemoTag, EASE, Logo, Reveal } from '../components/ui'
import { areaLabel, composeAbout, firstName, inArea, joinList, sampleProfile, slugOf, specialtyOptions, styleOptions } from './agentData'
import type { AgentProfile } from './agentData'
import { demo, signedIn } from '../auth/session'
import { useAgent } from './useAgent'
import AreasMap from './AreasMap'
import HomeStrip from '../components/HomeStrip'
import '../styles/agent-page.css'

const icons: Record<string, LucideIcon> = { home: Home, key: KeyRound, gem: Gem, building: Building2, trend: TrendingUp, briefcase: Briefcase, sun: Sun, globe: Globe }

const sampleProps = [
  { img: 'img/prop-01.webp', title: 'פנטהאוז עם נוף לים', area: 'תל אביב, הצפון הישן', rooms: 5, price: 9450000 },
  { img: 'img/prop-03.webp', title: 'דירת אבן עם קשתות', area: 'ירושלים, רחביה', rooms: 4, price: 6900000 },
  { img: 'img/prop-02.webp', title: 'וילה עם בריכה וגינה', area: 'הרצליה פיתוח', rooms: 7, price: 14900000 },
]

const phoneDigits = (s: string) => s.replace(/\D/g, '').replace(/^0/, '972')

const faqOf = (p: AgentProfile) => {
  const t = p.gender === 'f' ? 'ת' : ''
  return [
    // prompt 37: what the broker did not fill in is not shown, and nothing is said in its place. No areas, no question
    // about areas; no language, no question about languages
    ...(p.areas.length ? [{ q: 'באילו אזורים אפשר לעבוד איתי?', a: `אני עובד${t} ${joinList(p.areas.map(inArea))}.` }] : []),
    ...(p.languages.filter(Boolean).length ? [{ q: 'באילו שפות אפשר לדבר איתי?', a: `${joinList(p.languages)}.` }] : []),
    { q: 'איך מתחילים?', a: `שולחים הודעה בוואטסאפ או ממלאים את הטופס, ואני חוזר${t} אליכם. שיחת ההיכרות לא מחייבת.` },
    { q: 'מה עושים אחרי שיחת ההיכרות?', a: `מגדירים יחד מה מחפשים, ואני מחפש${t} ו${t ? 'מסננת' : 'מסנן'} בשבילכם, עד שנמצא הנכס הנכון.` },
  ]
}

/** Titles, description and structured data (the agent, the breadcrumb and the questions), so a search engine can understand the page. */
function useSeo(p: AgentProfile | null, slug: string) {
  useEffect(() => {
    if (!p) return
    const role = p.gender === 'f' ? 'מתווכת נדל"ן' : 'מתווך נדל"ן'
    const where = p.areas.length ? ` ${inArea(p.areas[0])}` : ''
    const prevTitle = document.title
    document.title = `${p.name}, ${role}${where}`
    const description = `${firstName(p.name)} מלווה לקוחות${where}${p.years ? ` כבר ${p.years} שנים` : ''}.${p.specialties.length ? ` ${p.specialties.slice(0, 3).join(', ')}.` : ''}`
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    const prevDesc = meta?.content
    if (!meta) {
      meta = document.createElement('meta')
      meta.name = 'description'
      document.head.appendChild(meta)
    }
    meta.content = description
    const url = window.location.href
    const ld = document.createElement('script')
    ld.type = 'application/ld+json'
    ld.id = 'agent-ld'
    ld.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'RealEstateAgent',
          name: p.name,
          jobTitle: role,
          description,
          telephone: p.phone,
          email: p.email || undefined,
          image: p.photo.startsWith('data:') ? undefined : p.photo,
          areaServed: p.areas.map(areaLabel),
          knowsLanguage: p.languages,
          knowsAbout: p.specialties,
          url,
          identifier: p.licenseNo || undefined,
          memberOf: { '@type': 'Organization', name: PLATFORM_NAME },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'עמוד הבית' },
            { '@type': 'ListItem', position: 2, name: `הסוכנים של ${PLATFORM_NAME}` },
            { '@type': 'ListItem', position: 3, name: p.name, item: url },
          ],
        },
        {
          '@type': 'FAQPage',
          mainEntity: faqOf(p).map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
        },
      ],
    })
    document.head.appendChild(ld)
    window.scrollTo({ top: 0 })
    return () => {
      document.title = prevTitle
      if (prevDesc !== undefined && meta) meta.content = prevDesc
      ld.remove()
    }
  }, [p, slug])
}

/** A number that counts up when it comes into view (the final number is what renders first). */
function Stat({ to, suffix = '' }: { to: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true })
  useEffect(() => {
    const el = ref.current
    if (!el || !inView || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const c = animate(0, to, { duration: 1.4, ease: [0.22, 1, 0.36, 1], onUpdate: (v) => (el.textContent = `${Math.round(v)}${suffix}`) })
    return () => c.stop()
  }, [inView, to, suffix])
  return <span ref={ref}>{`${to}${suffix}`}</span>
}

/** Saves the broker as a contact on the visitor's phone. */
function saveContact(p: AgentProfile, role: string) {
  const card = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${p.name}`, `TITLE:${role}`, `TEL;TYPE=CELL:${p.phone}`, p.email ? `EMAIL:${p.email}` : '', `ORG:${p.office || PLATFORM_NAME}`, 'END:VCARD']
    .filter(Boolean)
    .join('\r\n')
  const url = URL.createObjectURL(new Blob([card], { type: 'text/vcard;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${p.name}.vcf`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function AgentPage() {
  const { slug = '' } = useParams()
  const decoded = decodeURIComponent(slug)
  const mine = useAgent().profile
  const isMine = mine.name.trim().length > 1 && slugOf(mine.name) === decoded
  // the sample page is the example user's (מאיה): it is shown inside a presentation of the demo only (Itzik
  // 19.11.2026). Anybody else who follows an old link to it lands where their own page is made, or on the home page
  const sample = decoded === 'demo'
  const p = isMine ? mine : sample && demo ? sampleProfile : null
  useSeo(p, decoded)

  if (!p && sample) return <Navigate to={signedIn ? '/app/agent' : '/'} replace />

  if (!p)
    return (
      <div className="agp agp-missing">
        <h1>הדף לא נמצא</h1>
        <p>עוד לא נבנה דף בשם הזה.</p>
        <Link to="/app/agent" className="btn btn-gold btn-lg">
          לאזור הסוכן
        </Link>
      </div>
    )
  return <Page p={p} />
}

/** The gallery: one row that slides sideways under the thumb and stops on a picture, like the pictures of a post. */
function Gallery({ images }: { images: string[] }) {
  const row = useRef<HTMLDivElement>(null)
  // the page is read right to left, so the next picture is to the left
  const slide = (dir: 1 | -1) => {
    const el = row.current
    if (!el) return
    const step = (el.firstElementChild as HTMLElement | null)?.offsetWidth ?? 300
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollBy({ left: -dir * (step + 12), behavior: calm ? 'auto' : 'smooth' })
  }
  return (
    <div className="agp-gallery-box">
      <div className="agp-gallery" ref={row} tabIndex={0} role="group" aria-label="תמונות מהעבודה">
        {images.map((g, i) => (
          <figure key={i} className="agp-gal">
            <img src={g} alt="" loading="lazy" />
            <figcaption className="num">
              {i + 1}/{images.length}
            </figcaption>
          </figure>
        ))}
      </div>
      {images.length > 1 && (
        <div className="agp-gal-nav">
          <button type="button" onClick={() => slide(-1)} aria-label="התמונה הקודמת">
            <ChevronRight />
          </button>
          <button type="button" onClick={() => slide(1)} aria-label="התמונה הבאה">
            <ChevronLeft />
          </button>
        </div>
      )}
    </div>
  )
}

function Page({ p }: { p: AgentProfile }) {
  const { toast } = useStore()
  const [open, setOpen] = useState(0)
  const name = p.name.trim()
  const fn = firstName(name)
  const fem = p.gender === 'f' ? 'ת' : ''
  const role = p.gender === 'f' ? 'מתווכת נדל"ן' : 'מתווך נדל"ן'
  const first = p.areas[0] ? inArea(p.areas[0]) : ''
  // "העסקה שאני הכי גאה בה" has a card of its own (prompt 37), so it is not said twice in the text beside it
  const proud = p.proudDeal.trim()
  const proudText = proud.replace(/^העסקה שאני הכי גאה בה\s*[:,-]?\s*/, '') || proud
  const about = composeAbout(p).filter((t) => t !== proud)
  const words = p.threeWords.map((w) => w.trim()).filter(Boolean)
  const langs = p.languages.filter(Boolean)
  const wa = `https://wa.me/${phoneDigits(p.whatsapp || p.phone)}`
  const styleTitle = styleOptions.find((s) => s.id === p.style)?.title
  const specs = p.specialties.map((id) => specialtyOptions.find((o) => o.id === id)).filter(Boolean) as (typeof specialtyOptions)[number][]
  // only what the broker filled in is counted: a number that is not there has no place in the row
  const stats = [
    { to: p.years, suffix: '+', label: 'שנות ניסיון' },
    { to: p.areas.length, suffix: '', label: 'אזורי עבודה' },
    { to: langs.length, suffix: '', label: 'שפות' },
    { to: specs.length, suffix: '', label: 'תחומי התמחות' },
  ].filter((s) => s.to > 0)

  const faq = faqOf(p)
  const [active, setActive] = useState('')

  useEffect(() => {
    const ids = ['about', 'spec', 'areas', 'props', 'faq']
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[]
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: '-45% 0px -50% 0px' },
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  const send = (e: FormEvent) => {
    e.preventDefault()
    toast('בדמו ההודעה לא נשלחת, אבל ככה זה ייראה אצל הלקוח')
  }
  const rise = (delay: number) => ({ initial: { opacity: 0, y: 22 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.8, delay, ease: EASE } })

  return (
    <div className="agp">
      <HomeStrip />
      <header className="agp-nav">
        <div className="agp-wrap agp-nav-in">
          {/* the demo's own strip sits in the bar at the top, where it covers nothing (it floated over the text before) */}
          <div className="agp-bar" role="region" aria-label="סרגל הדמו">
            <BackButton fallback="/app/agent" className="is-icon public-back" />
            <DemoTag />
            <span>ככה לקוחות יראו את הדף</span>
          </div>
          <a href="#top" className="agp-brand" aria-label={name}>
            <span>{name}</span>
          </a>
          <nav aria-label="ניווט בדף">
            <a href="#about" className={active === 'about' ? 'is-on' : ''}>קצת עליי</a>
            {specs.length > 0 && <a href="#spec" className={active === 'spec' ? 'is-on' : ''}>התמחויות</a>}
            {p.areas.length > 0 && <a href="#areas" className={active === 'areas' ? 'is-on' : ''}>אזורים</a>}
            <a href="#props" className={active === 'props' ? 'is-on' : ''}>נכסים</a>
            <a href="#faq" className={active === 'faq' ? 'is-on' : ''}>שאלות</a>
          </nav>
          <a href={wa} target="_blank" rel="noreferrer" className="agp-wa-pill">
            <MessageCircle /> וואטסאפ
          </a>
        </div>
      </header>

      {/* ------------------------------------------------------------ hero: the cover */}
      <section className="agp-hero" id="top">
        <div className="agp-cover">
          <motion.div className="agp-arch" initial={{ opacity: 0, scale: 1.05 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.2, ease: EASE }}>
            {p.photo ? <img src={p.photo} alt={name} /> : <span>{name[0]}</span>}
          </motion.div>
        </div>
        <div className="agp-wrap agp-hero-in">
          <div className="agp-hero-copy">
            <ol className="agp-crumbs" aria-label="נתיב">
              <li>
                <Link to="/">עמוד הבית</Link>
              </li>
              <li>הסוכנים של {PLATFORM_NAME}</li>
              <li aria-current="page">
                <b>{name}</b>
              </li>
            </ol>
            <motion.span className="agp-eyebrow" {...rise(0)}>
              {role}
              {first && ` ${first}`}
            </motion.span>
            <motion.h1 {...rise(0.08)}>{name}</motion.h1>
            {p.firstLine && (
              <motion.p className="agp-tagline" {...rise(0.18)}>
                {p.firstLine}
              </motion.p>
            )}
            {(p.licenseNo || p.office) && (
              <motion.ul className="agp-trust" {...rise(0.26)}>
                {p.licenseNo && (
                  <li data-line="license">
                    <ShieldCheck /> רישיון מתווך מספר {p.licenseNo}
                  </li>
                )}
                {p.office && <li>{p.office}</li>}
              </motion.ul>
            )}
            <motion.div className="agp-cta" {...rise(0.34)}>
              <a href={wa} target="_blank" rel="noreferrer" className="agp-btn is-wa">
                <MessageCircle /> לשיחה בוואטסאפ
              </a>
              {p.phone && (
                <a href={`tel:${p.phone}`} className="agp-btn">
                  <Phone /> {p.phone}
                </a>
              )}
            </motion.div>
            <motion.div className="agp-chips" {...rise(0.42)}>
              {p.licenseNo ? (
                <div className="agp-chip is-a">
                  <ShieldCheck /> רישיון מתווך מאושר
                </div>
              ) : (
                p.years > 0 && (
                  <div className="agp-chip is-a">
                    <b className="num">{p.years}+</b>
                    <span>שנות ניסיון</span>
                  </div>
                )
              )}
              {langs.length > 0 && (
                <div className="agp-chip is-b">
                  <Languages /> {joinList(langs.slice(0, 3))}
                </div>
              )}
              {first && (
                <div className="agp-chip is-c">
                  <MapPin /> {first}
                </div>
              )}
            </motion.div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ the numbers, counted when they come into view */}
      {stats.length > 0 && (
        <div className="agp-numbers">
          <div className="agp-wrap">
            <Reveal>
              <dl className="agp-stats" data-n={stats.length}>
                {stats.map((s) => (
                  <div key={s.label}>
                    <dt className="num">
                      <Stat to={s.to} suffix={s.suffix} />
                    </dt>
                    <dd>{s.label}</dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------ about */}
      <section className="agp-section" id="about">
        <div className={`agp-wrap agp-about${proud ? '' : ' is-solo'}`}>
          <Reveal className="agp-about-text">
            <span className="agp-kick">קצת עליי</span>
            <h2>{`היי, אני ${fn}`}</h2>
            {about.map((t, i) => (
              <p key={i}>{t}</p>
            ))}
            {styleTitle && (
              <div className="agp-style">
                <Heart /> סגנון עבודה: <b>{styleTitle}</b>
              </div>
            )}
          </Reveal>
          {proud && (
            <Reveal delay={0.1} className="agp-proud">
              <Quote aria-hidden />
              <span className="agp-proud-kick">העסקה שאני הכי גאה בה</span>
              <blockquote>{proudText}</blockquote>
              <div className="agp-proud-by">
                {p.photo ? <img src={p.photo} alt="" loading="lazy" /> : <i aria-hidden>{name[0]}</i>}
                <span>
                  <b>{name}</b>
                  <small>{role}</small>
                </span>
              </div>
            </Reveal>
          )}
        </div>
      </section>

      {/* ------------------------------------------------------------ specialties */}
      {specs.length > 0 && (
        <section className="agp-section is-tint" id="spec">
          <div className="agp-wrap">
            <Reveal className="agp-head">
              <span className="agp-kick">במה אני מתמחה</span>
              <h2>מה אני עושה הכי טוב</h2>
            </Reveal>
            <div className="agp-spec">
              {specs.map((s, i) => {
                const Icon = icons[s.icon] ?? Home
                return (
                  <Reveal key={s.id} delay={i * 0.06} className="agp-spec-card">
                    <span>
                      <Icon />
                    </span>
                    <h3>{s.id}</h3>
                  </Reveal>
                )
              })}
            </div>
            {p.clients.length > 0 && (
              <Reveal className="agp-clients">
                <b>לקוחות שאני עובד{fem} איתם:</b>
                <ul>
                  {p.clients.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </Reveal>
            )}
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------ three words: a strip of big words */}
      {words.length > 0 && (
        <section className="agp-section agp-words-sec">
          <div className="agp-wrap">
            <Reveal className="agp-head is-center">
              <span className="agp-kick is-light">בשלוש מילים</span>
              <h2>כך אני מתאר{fem} את עצמי</h2>
            </Reveal>
            <div className="agp-words" style={{ '--len': Math.max(...words.map((w) => w.length)), '--sum': words.join('').length + words.length } as CSSProperties}>
              {words.map((w, i) => (
                <Reveal key={`${w}-${i}`} delay={i * 0.12} className={`agp-word is-${i + 1}`}>
                  {w}
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------ areas and languages */}
      {(p.areas.length > 0 || langs.length > 0) && (
        <section className="agp-section is-mint" id="areas">
          <div className={`agp-wrap agp-areas${p.areas.length ? '' : ' is-solo'}`}>
            <Reveal className="agp-areas-copy">
              {p.areas.length > 0 && (
                <>
                  <span className="agp-kick">איפה אני עובד{fem}</span>
                  <h2>האזורים שלי</h2>
                  <ul className="agp-tags" data-tags="areas">
                    {p.areas.map((a) => (
                      <li key={a}>
                        <MapPin /> {areaLabel(a)}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {langs.length > 0 && (
                <div className="agp-langs">
                  <b>
                    <Languages /> שפות
                  </b>
                  <ul className="agp-tags is-soft" data-tags="languages">
                    {langs.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </div>
              )}
            </Reveal>
            {p.areas.length > 0 && (
              <Reveal delay={0.1} className="agp-areas-map">
                <AreasMap selected={p.areas} labels width={170} />
              </Reveal>
            )}
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------ how I work */}
      <section className="agp-section">
        <div className="agp-wrap">
          <Reveal className="agp-head is-center">
            <span className="agp-kick">איך עובדים איתי</span>
            <h2>ארבעה צעדים עד המפתח</h2>
          </Reveal>
          <ol className="agp-steps">
            {['שיחת היכרות קצרה', 'מגדירים מה באמת מחפשים', 'מחפשים, מסננים ומבקרים', 'משא ומתן וליווי עד החתימה'].map((t, i) => (
              <Reveal key={t} delay={i * 0.08} as="li">
                <b className="num">{i + 1}</b>
                <span>{t}</span>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* ------------------------------------------------------------ properties */}
      <section className="agp-section is-tint" id="props">
        <div className="agp-wrap">
          <Reveal className="agp-head">
            <span className="agp-kick">נכסים נבחרים</span>
            <h2>כמה מהנכסים שלי</h2>
            <p>נכסים לדוגמה, נתוני דמו.</p>
          </Reveal>
          <div className="agp-props">
            {sampleProps.map((x, i) => (
              <Reveal key={x.title} delay={i * 0.08} className="agp-prop">
                <div className="agp-prop-img">
                  <img src={asset(x.img)} alt="" loading="lazy" />
                  <b className="num">{formatPriceShort(x.price)}</b>
                </div>
                <h3>{x.title}</h3>
                <p>
                  <MapPin /> {addressLine({ area: x.area })}, {x.rooms} חדרים
                </p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ gallery */}
      {p.gallery.length > 0 && (
        <section className="agp-section" id="gallery">
          <div className="agp-wrap">
            <Reveal className="agp-head">
              <span className="agp-kick">מהשטח</span>
              <h2>רגעים מהעבודה</h2>
            </Reveal>
            <Reveal>
              <Gallery images={p.gallery} />
            </Reveal>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------ faq */}
      <section className="agp-section" id="faq">
        <div className="agp-wrap agp-faq-wrap">
          <Reveal className="agp-head">
            <span className="agp-kick">שאלות נפוצות</span>
            <h2>לפני שמדברים</h2>
          </Reveal>
          <ul className="agp-faq">
            {faq.map((f, i) => (
              <li key={f.q} className={open === i ? 'is-open' : ''}>
                <button onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}>
                  {f.q}
                  <ChevronDown />
                </button>
                <div>
                  <p>{f.a}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ------------------------------------------------------------ contact */}
      <section className="agp-contact" id="contact">
        <div className="agp-wrap agp-contact-in">
          <div className="agp-contact-copy">
            <span className="agp-kick is-light">דברו איתי</span>
            <h2>בואו נתחיל בשיחה</h2>
            <p>ספרו לי מה מחפשים, ואחזור אליכם בהקדם.</p>
            <div className="agp-contact-links">
              {(p.whatsapp || p.phone) && (
                <a href={wa} target="_blank" rel="noreferrer">
                  <MessageCircle /> {p.whatsapp || p.phone}
                </a>
              )}
              {p.phone && (
                <a href={`tel:${p.phone}`}>
                  <Phone /> {p.phone}
                </a>
              )}
              <button type="button" onClick={() => saveContact(p, role)}>
                <Download /> שמירת איש קשר
              </button>
              {p.email && (
                <a href={`mailto:${p.email}`}>
                  <Mail /> {p.email}
                </a>
              )}
            </div>
          </div>
          <form className="agp-form" onSubmit={send}>
            <label>
              <span>שם</span>
              <input placeholder="איך קוראים לכם?" required />
            </label>
            <label>
              <span>טלפון</span>
              <input placeholder="050-0000000" inputMode="tel" required />
            </label>
            <label>
              <span>מה מחפשים?</span>
              <textarea rows={3} placeholder="כמה מילים על הנכס שאתם מחפשים" />
            </label>
            <button className="agp-btn is-wa" type="submit">
              שליחה
            </button>
          </form>
        </div>
      </section>

      <footer className="agp-foot">
        <div className="agp-wrap agp-foot-in">
          <span className="agp-foot-brand">
            <span>הדף נבנה ב</span>
            <Logo size={24} />
          </span>
          <small>אב טיפוס להדגמה. הנכסים והנתונים בדף מומצאים.</small>
        </div>
      </footer>

      <div className="agp-actions" role="group" aria-label="יצירת קשר מהירה">
        <a href={wa} target="_blank" rel="noreferrer" className="is-wa">
          <MessageCircle /> וואטסאפ
        </a>
        <a href={`tel:${p.phone}`}>
          <Phone /> התקשרו
        </a>
      </div>
    </div>
  )
}
