/**
 * Prompt 104: the e-mails of "הזמנת חבר" in the early sign-up, and the few words that may change.
 * They go only to a broker who signed up alone: never to the friend a broker invites (that one gets a WhatsApp
 * from the broker's own phone, and nothing from here).
 *
 * E-mail HTML here is tables and inline styles, right to left, with no <svg> at all (Gmail drops it): the video card,
 * the steps and the badge are drawn with table cells, borders and plain characters.
 */
import { COMMUNITY, DEEP, DIM, FONT, GREEN, INK, esc, frame, h1, p } from './templates.js'

// ---------------------------------------------------------------- one line each, to change later
/** the name of the badge, until the final one is chosen */
export const REFERRAL_BADGE_LABEL = 'מתווך מוביל'
/** how many friends bring the benefit */
export const REFERRAL_GOAL = 3
/**
 * Prompt 109: the video card of the welcome e-mail opens OUR page, /kehila/welcome, where the film plays and the
 * button of the invitation waits under it (a film that opens elsewhere takes the broker away from the invitation).
 * The picture of the card is a short moving one (GIF, no sound, the Play mark is drawn in it): Gmail plays no video.
 */
export const WELCOME_VIDEO_URL = 'https://nadlanup.co.il/kehila/welcome'
export const WELCOME_VIDEO_GIF = 'https://nadlanup.co.il/mail/kehila-welcome.gif'
/** the old name of the picture of the card, kept for whoever reads it */
export const WELCOME_VIDEO_THUMB = WELCOME_VIDEO_GIF
/** the page of the film for one broker: their own code goes along, so the page shows their own button and count */
export const welcomeVideoUrl = (code) => (/^[a-f0-9]{10}$/.test(String(code ?? '')) ? `${WELCOME_VIDEO_URL}?ref=${code}` : WELCOME_VIDEO_URL)
/**
 * Every address in these e-mails is on the live site, whatever server wrote them: a link that leads to a test
 * address is a link a broker cannot use.
 */
export const PUBLIC_SITE = 'https://nadlanup.co.il'
export const PUBLIC_API = 'https://api.nadlanup.co.il'
/** the head of these e-mails: the community's own mark ("מתווכים לעסקאות", and under it "מבית NadlanUP") */
const BRAND = { src: `${PUBLIC_SITE}/brand/mitavchim-day-trim.png`, alt: `${COMMUNITY}, מבית NadlanUP`, width: 230 }
const mail = (inner, opts) => frame(PUBLIC_SITE, inner, { ...opts, brand: BRAND })

const GOLD = '#f2cf6b'
const BENEFIT = `סמל "${REFERRAL_BADGE_LABEL}" בפרופיל, וחודש ראשון של עדיפות חשיפה לנכסים שלך בקהילה, מרגע ההשקה`
export const firstName = (name) => String(name ?? '').trim().split(/\s+/)[0] || ''

/** the addresses of one broker: the link friends get, the page that opens "הזמנת חבר", the way out of updates */
export const linksOf = (row) => ({
  ref: `${PUBLIC_SITE}/kehila/early?ref=${row.referral_code}`,
  invite: `${PUBLIC_SITE}/kehila/early?invite=${row.referral_code}`,
  unsubscribe: `${PUBLIC_API}/api/early-signup/unsubscribe?token=${row.unsubscribe_token}`,
})

const band = (small, big) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;"><tr><td align="center" style="background:${DEEP};background-image:linear-gradient(140deg,${DEEP},${GREEN});border-radius:18px;padding:26px 18px;">
     <div style="font-family:${FONT};font-size:15px;font-weight:700;color:#9ff0c9;">${small}</div>
     <div style="font-family:${FONT};font-size:30px;line-height:1.2;font-weight:700;color:#ffffff;padding-top:6px;">${big}</div>
   </td></tr></table>`

/**
 * The video: a short moving picture in a frame like a phone's, with the Play mark drawn in the picture itself (an
 * e-mail cannot lay one thing over another). All of it is one link, to the page of the film with the broker's code.
 */
const videoCard = (href) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px;" data-video-card><tr><td align="center" style="background:${DEEP};background-image:linear-gradient(160deg,#06251b,${GREEN});border-radius:20px;padding:24px 14px 18px;">
     <a href="${esc(href)}" title="לצפייה בסרטון" style="display:inline-block;text-decoration:none;"><img src="${esc(WELCOME_VIDEO_GIF)}" width="224" height="398" alt="צפייה בסרטון הקהילה" style="display:block;width:224px;max-width:100%;height:auto;border:5px solid #ffffff;border-radius:28px;background-color:#0b2a1f;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;" /></a>
     <div dir="rtl" style="padding-top:14px;font-family:${FONT};font-size:16px;font-weight:700;text-align:center;"><a href="${esc(href)}" style="color:#ffffff;text-decoration:underline;">לצפייה בסרטון הקהילה</a></div>
   </td></tr></table>`

/** three steps: the ones that are done are full */
const steps = (n) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:6px auto 8px;" data-steps="${n}"><tr>${[1, 2, 3]
    .map(
      (i) =>
        `<td style="padding:0 6px;"><div style="width:52px;height:52px;line-height:52px;border-radius:50%;text-align:center;font-family:${FONT};font-size:21px;font-weight:700;${
          i <= n ? `background:${GREEN};color:#ffffff;border:2px solid ${GREEN};` : `background:#f3f8f5;color:#8aa093;border:2px dashed #b9cdc2;`
        }">${i <= n ? '&#10003;' : i}</div></td>`,
    )
    .join('')}</tr></table>
   <div dir="rtl" style="font-family:${FONT};font-size:15px;font-weight:700;color:${INK};text-align:center;padding-bottom:16px;">${n} מתוך ${REFERRAL_GOAL} חברים</div>`

/** the badge, with no picture: a dark pill with a gold line and a star that is a plain character */
const badge = () =>
  `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:4px auto 20px;" data-badge><tr><td align="center" dir="rtl" style="background:${DEEP};background-image:linear-gradient(140deg,#06251b,${GREEN});border:3px solid ${GOLD};border-radius:999px;padding:14px 30px;font-family:${FONT};">
     <span style="font-size:22px;line-height:1;color:${GOLD};">&#9733;</span>
     <span style="font-size:22px;line-height:1.2;font-weight:700;color:#ffffff;padding-right:6px;">${esc(REFERRAL_BADGE_LABEL)}</span>
   </td></tr></table>`

const benefitBox = (title) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;"><tr><td dir="rtl" style="background:#f3faf6;border:1px solid #cfe5d9;border-radius:16px;padding:18px 18px 16px;text-align:right;font-family:${FONT};">
     <div style="font-size:19px;line-height:1.35;font-weight:700;color:${INK};padding-bottom:6px;">${title}</div>
     <div style="font-size:16px;line-height:1.6;color:${DIM};">${esc(BENEFIT)}.</div>
   </td></tr></table>`

const linkBox = (href) =>
  `<div dir="rtl" style="font-family:${FONT};font-size:14px;color:${DIM};padding:16px 0 6px;">הקישור האישי שלך:</div>
   <div dir="ltr" style="font-family:${FONT};font-size:15px;line-height:1.5;font-weight:700;text-align:left;background:#f3f8f5;border:1px dashed #b9cdc2;border-radius:12px;padding:12px 14px;word-break:break-all;"><a href="${esc(href)}" style="color:${GREEN};text-decoration:none;">${esc(href)}</a></div>`

const out = (href) => `<a href="${esc(href)}" style="color:#6b8275;text-decoration:underline;">להסרה מעדכונים</a>`
/**
 * Prompt 106: what a friend reads in WhatsApp when the button of an e-mail is pressed. The broker's own link stands
 * alone on the last line, with nothing after it, so WhatsApp makes exactly it a link.
 */
export const shareText = (ref) =>
  [
    'היי 👋',
    `נרשמתי מראש לקהילת "${COMMUNITY}", קהילת שיתופי הפעולה של מתווכי ישראל 🤝`,
    'שיתופי פעולה מסודרים בין מתווכים, עם עמלה מוגדרת מראש. חינם למתווכים, ונפתחת בקרוב 🚀',
    'שווה להירשם עכשיו ולהיות בפנים מהיום הראשון. ההרשמה לוקחת דקה, כאן:',
    ref,
  ].join('\n')
/** api.whatsapp.com/send, never wa.me: WhatsApp opens with the message ready, and the broker picks who gets it */
export const whatsappShare = (ref) => `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText(ref))}`
/** "הזמנת חבר בוואטסאפ": straight to WhatsApp, in a new tab. `ref` is the broker's own link */
const cta = (ref) =>
  `<div style="padding:4px 0 2px;text-align:center;"><a href="${esc(whatsappShare(ref))}" target="_blank" rel="noopener noreferrer" data-cta="whatsapp" style="display:inline-block;padding:14px 30px;border-radius:999px;font-family:${FONT};font-size:17px;font-weight:700;text-decoration:none;background:${GREEN};color:#ffffff;border:2px solid ${GREEN};">הזמנת חבר בוואטסאפ</a></div>`
/** List-Unsubscribe: the mail program's own "unsubscribe" button, in one click */
const head = (unsubscribe) => [
  ['List-Unsubscribe', `<${unsubscribe}>`],
  ['List-Unsubscribe-Post', 'List-Unsubscribe=One-Click'],
]

/**
 * 1. Right after the sign-up. Prompt 109: the invitation comes first (the benefit of three friends, the count, the
 * button and the broker's own link), and the video card after it.
 */
export function earlyWelcomeMail({ row }) {
  const l = linksOf(row)
  const name = firstName(row.full_name)
  const subject = `${name}, נרשמת לקהילת ${COMMUNITY}`
  const watch = welcomeVideoUrl(row.referral_code)
  const html = mail(
    `${band('ההרשמה המוקדמת נקלטה', `${esc(name)}, נתראה ביום הפתיחה`)}
     ${p('נאמת את הרישיון, ונעדכן אותך ברגע שהקהילה נפתחת.')}
     ${benefitBox(`מזמינים ${REFERRAL_GOAL} חברים, ונכנסים עם יתרון`)}
     ${steps(0)}
     ${cta(l.ref)}
     ${linkBox(l.ref)}
     ${p('השליחה היא מהוואטסאפ שלך, למי שרוצים. אנחנו לא שולחים שום דבר לחברים.', 'font-size:14px;margin:14px 0 26px;')}
     ${p('ודקה אחת על מה שמחכה בפנים:')}
     ${videoCard(watch)}`,
    { preheader: `מזמינים ${REFERRAL_GOAL} חברים ומקבלים עדיפות חשיפה בחודש הראשון`, foot: `קיבלת את המייל הזה כי נרשמת להרשמה המוקדמת. ${out(l.unsubscribe)}` },
  )
  const text = [
    `${name}, ההרשמה המוקדמת נקלטה. נתראה ביום הפתיחה.`,
    '',
    `מזמינים ${REFERRAL_GOAL} חברים ומקבלים: ${BENEFIT}.`,
    `הזמנת חבר בוואטסאפ: ${whatsappShare(l.ref)}`,
    `הקישור האישי שלך: ${l.ref}`,
    '',
    `סרטון הקהילה: ${watch}`,
    '',
    `להסרה מעדכונים: ${l.unsubscribe}`,
  ].join('\n')
  return { subject, html, text, headers: head(l.unsubscribe) }
}

/** 2. A friend signed up through this broker. One or two: how many are left. Three: the badge and the priority. */
export function referralProgressMail({ row, count }) {
  const l = linksOf(row)
  const name = firstName(row.full_name)
  const foot = `קיבלת את המייל הזה כי נרשמת להרשמה המוקדמת. ${out(l.unsubscribe)}`
  if (count >= REFERRAL_GOAL) {
    const won = `הגעת ל-${REFERRAL_GOAL} חברים! זכית בסמל המיוחד ובחודש ראשון של עדיפות חשיפה לנכסים שלך מרגע ההשקה`
    const subject = `${name}, הגעת ל-${REFERRAL_GOAL} חברים! הסמל והעדיפות שלך`
    const html = mail(
      `${band('כל הכבוד', `הגעת ל-${REFERRAL_GOAL} חברים!`)}
       ${badge()}
       ${h1(`${esc(name)}, זכית בסמל המיוחד ובחודש ראשון של עדיפות חשיפה לנכסים שלך מרגע ההשקה.`)}
       ${steps(REFERRAL_GOAL)}
       ${p('אין מה לעשות עכשיו: ביום הפתיחה הסמל יופיע בפרופיל שלך, והנכסים שלך יקבלו עדיפות חשיפה בקהילה במשך החודש הראשון.')}
       ${p('רוצה להביא עוד חברים? הקישור האישי שלך ממשיך לעבוד.', 'margin:0;')}
       ${linkBox(l.ref)}`,
      { preheader: won, foot },
    )
    const text = [`${name}, ${won}.`, '', `הסמל: ${REFERRAL_BADGE_LABEL}`, '', `הקישור האישי שלך: ${l.ref}`, '', `להסרה מעדכונים: ${l.unsubscribe}`].join('\n')
    return { subject, html, text, headers: head(l.unsubscribe) }
  }
  const left = REFERRAL_GOAL - count
  const line = `חבר הצטרף דרכך! ${left === 1 ? 'נשאר לך עוד אחד' : `נשארו לך עוד ${left}`} לעדיפות חשיפה בחודש הראשון`
  const subject = `${name}, ${line}`
  const html = mail(
    `${band('יש התקדמות', 'חבר הצטרף דרכך!')}
     ${steps(count)}
     ${p(`${left === 1 ? 'נשאר לך עוד חבר אחד' : `נשארו לך עוד ${left} חברים`} כדי לקבל: ${esc(BENEFIT)}.`)}
     ${cta(l.ref)}
     ${linkBox(l.ref)}`,
    { preheader: line, foot },
  )
  const text = [`${name}, ${line}.`, '', `הזמנת חבר בוואטסאפ: ${whatsappShare(l.ref)}`, `הקישור האישי שלך: ${l.ref}`, '', `להסרה מעדכונים: ${l.unsubscribe}`].join('\n')
  return { subject, html, text, headers: head(l.unsubscribe) }
}

// ---------------------------------------------------------------- prompt 110: the VIP invitation to the MVP
/** how long the link of a VIP invitation lives */
export const VIP_DAYS = 14
/** what waits inside, in three short lines */
const VIP_INSIDE = ['שיתוף נכסים בין מתווכים', 'התאמת נכסים לקונים', 'CRM אישי לנכסים וללקוחות שלך']
const VIP_BENEFIT = `ההטבה שלך שמורה: סמל "${REFERRAL_BADGE_LABEL}" ועדיפות חשיפה בחודש הראשון.`

/**
 * To one broker of the early sign-up, sent by staff from the broker's card: "you were chosen to come in first".
 * One big button, to the broker's own page (/kehila/vip), where the details are already filled in. The line of the
 * benefit is there only for a broker who brought three friends.
 * `link` carries the secret of the invitation: it is written into this one e-mail and kept nowhere.
 */
export function vipInviteMail({ row, link }) {
  const l = linksOf(row)
  const name = firstName(row.full_name)
  const won = !!row.priority_launch_month
  const subject = `${name}, נבחרת לכניסה ראשונה לקהילה 🎉`
  const lines = VIP_INSIDE.map(
    (t) =>
      `<tr><td width="34" valign="top" style="padding:7px 0;"><div style="width:26px;height:26px;line-height:26px;border-radius:50%;background:${GREEN};color:#ffffff;font-family:${FONT};font-size:15px;font-weight:700;text-align:center;">&#10003;</div></td><td dir="rtl" valign="top" style="padding:8px 8px 7px 0;font-family:${FONT};font-size:17px;line-height:1.45;font-weight:700;color:${INK};text-align:right;">${esc(t)}</td></tr>`,
  ).join('')
  const html = mail(
    `${band('הזמנה אישית', `${esc(name)}, נבחרת לכניסה ראשונה`)}
     ${p(`קהילת ${COMMUNITY} נפתחת לקבוצה ראשונה של מתווכים, והמקום שלך שמור. הפרטים שלך כבר מחכים בפנים: נשאר רק לאשר ולהיכנס.`)}
     <div dir="rtl" style="font-family:${FONT};font-size:15px;font-weight:700;color:${DIM};padding:4px 0 2px;">מה מחכה בפנים</div>
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;" data-vip-inside>${lines}</table>
     ${
       won
         ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;" data-vip-benefit><tr><td dir="rtl" style="background:#fff8e1;border:2px solid ${GOLD};border-radius:16px;padding:14px 16px;font-family:${FONT};font-size:16px;line-height:1.5;font-weight:700;color:#4a3800;text-align:right;"><span style="color:#b8860b;">&#9733;</span> ${esc(VIP_BENEFIT)}</td></tr></table>`
         : ''
     }
     <div style="padding:6px 0 4px;text-align:center;"><a href="${esc(link)}" data-cta="vip" style="display:inline-block;padding:17px 38px;border-radius:999px;font-family:${FONT};font-size:19px;font-weight:700;text-decoration:none;background:${GREEN};color:#ffffff;border:2px solid ${GREEN};">לכניסה האישית שלי</a></div>
     ${p(`הקישור אישי ותקף ל-${VIP_DAYS} יום.`, 'font-size:14px;margin:12px 0 0;text-align:center;')}`,
    { preheader: 'המקום שלך שמור, והפרטים שלך כבר מחכים בפנים', foot: `קיבלת את המייל הזה כי נרשמת להרשמה המוקדמת. ${out(l.unsubscribe)}` },
  )
  const text = [
    `${name}, נבחרת לכניסה ראשונה לקהילת ${COMMUNITY}.`,
    'המקום שלך שמור. הפרטים שלך כבר מחכים בפנים: נשאר רק לאשר ולהיכנס.',
    '',
    'מה מחכה בפנים:',
    ...VIP_INSIDE.map((t) => `- ${t}`),
    ...(won ? ['', VIP_BENEFIT] : []),
    '',
    `לכניסה האישית שלי: ${link}`,
    `הקישור אישי ותקף ל-${VIP_DAYS} יום.`,
    '',
    `להסרה מעדכונים: ${l.unsubscribe}`,
  ].join('\n')
  return { subject, html, text, headers: head(l.unsubscribe) }
}
