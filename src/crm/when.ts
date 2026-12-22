/** Prompt 81: a moment as the history lists write it, in Israel's time: "22.12.2026" and "14:05" */
const TZ = 'Asia/Jerusalem'
export const dayOf = (at: number) => new Date(at).toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TZ })
export const hourOf = (at: number) => new Date(at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: TZ })
