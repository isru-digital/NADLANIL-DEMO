/**
 * פרומפט 104: הזמנת חברים בהרשמה המוקדמת. המילים שעשויות להשתנות, במקום אחד.
 * אותם ערכים יושבים גם בשרת, ב-server/src/referralMail.js (המיילים).
 */
/** the name of the badge, until the final one is chosen */
export const REFERRAL_BADGE_LABEL = 'מתווך מוביל'
/** how many friends bring the benefit */
export const REFERRAL_GOAL = 3

const EARLY = 'https://nadlanup.co.il/kehila/early'
/** the link a friend gets: whoever signs up through it counts for the broker */
export const referralLink = (code: string) => `${EARLY}?ref=${code}`

/** What a friend reads in WhatsApp. The broker sees it there before sending, and can change it. The emoji are old ones, drawn the same on every phone. */
export const inviteText = (link: string, friend = '') =>
  `היי${friend ? ` ${friend}` : ''} 👋\nנרשמתי מראש לקהילת "מתווכים לעסקאות", קהילת שיתופי הפעולה של מתווכי ישראל 🤝\nשיתופי פעולה מסודרים בין מתווכים, עם עמלה מוגדרת מראש. חינם למתווכים, ונפתחת בקרוב 🚀\nשווה להירשם עכשיו ולהיות בפנים מהיום הראשון 👇\n${link}`

/**
 * Prompt 109: what the button of /kehila/welcome sends: word for word the message of the button in the e-mails
 * (`shareText` in server/src/referralMail.js, prompt 106). The link stands alone on the last line.
 */
export const mailInviteText = (link: string) =>
  ['היי 👋', 'נרשמתי מראש לקהילת "מתווכים לעסקאות", קהילת שיתופי הפעולה של מתווכי ישראל 🤝', 'שיתופי פעולה מסודרים בין מתווכים, עם עמלה מוגדרת מראש. חינם למתווכים, ונפתחת בקרוב 🚀', 'שווה להירשם עכשיו ולהיות בפנים מהיום הראשון. ההרשמה לוקחת דקה, כאן:', link].join('\n')

/** api.whatsapp.com/send, never wa.me: to one phone (05XXXXXXXX) when there is one, else the broker picks in WhatsApp */
export const whatsappUrl = (text: string, mobile = '') => `https://api.whatsapp.com/send?${mobile ? `phone=972${mobile.slice(1)}&` : ''}text=${encodeURIComponent(text)}`

/** An Israeli mobile as 05XXXXXXXX, or '' when it is not one. The same rule as the server's. */
export function israeliMobile(v: string) {
  let d = v.replace(/[\s\-().]/g, '')
  if (d.startsWith('+972')) d = '0' + d.slice(4)
  else if (d.startsWith('972')) d = '0' + d.slice(3)
  return /^05\d{8}$/.test(d) ? d : ''
}

/** what the server says of a broker's invitations, and nothing more */
export type Referral = { first_name: string; referral_count: number; priority_launch_month: boolean; link: string }
export const codeOf = (r: Referral) => {
  try {
    return new URL(r.link).searchParams.get('ref') ?? ''
  } catch {
    return ''
  }
}
