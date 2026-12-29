import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { PLATFORM_NAME } from '../config'
import { COMMUNITY_NAME } from '../config/community'
import CommunityBrand from '../community/CommunityBrand'
import { ModeButton } from '../crm/BuyerTop'
import '../styles/early.css'

/**
 * /privacy (prompt 78): a short and plain privacy page, so the early sign-up has something real to link to.
 * It says only what the site really does with the details.
 * Prompt 110: it covers membership in the community too (the account, the profile, publishing and sharing
 * properties, chats), after the privacy clauses of the draft of the terms (/terms).
 * A DRAFT: the wording waits for a lawyer's approval.
 */
export default function Privacy() {
  useEffect(() => {
    const prev = document.title
    document.title = `מדיניות פרטיות | ${COMMUNITY_NAME}`
    return () => {
      document.title = prev
    }
  }, [])
  return (
    <div className="pv" dir="rtl" data-privacy>
      <main className="pv-in">
        <header className="pv-top" data-pv-top>
          <CommunityBrand size="md" />
          <ModeButton />
        </header>
        <h1>מדיניות פרטיות</h1>
        <p>
          הדף הזה מסביר בפשטות אילו פרטים נשמרים כשנרשמים להרשמה המוקדמת של קהילת {COMMUNITY_NAME} מבית {PLATFORM_NAME}, ומה עושים איתם.
        </p>
        <h2>אילו פרטים נשמרים</h2>
        <ul>
          <li>שם מלא, מספר רישיון תיווך, טלפון נייד, אימייל ואזורי העבודה שבחרתם.</li>
          <li>אם הגעתם ממודעה, נשמר גם מאיזו מודעה הגעתם.</li>
        </ul>
        <h2>למה הפרטים משמשים</h2>
        <ul>
          <li>לבדוק את מספר הרישיון מול רשם המתווכים.</li>
          <li>לעדכן אתכם על פתיחת הקהילה, במייל, בטלפון או בוואטסאפ.</li>
        </ul>
        <h2>מי רואה את הפרטים</h2>
        <p>רק צוות {PLATFORM_NAME}. הפרטים לא מוצגים באתר, לא נמכרים ולא מועברים לגורם אחר לצורכי פרסום.</p>
        <h2>חברות בקהילה</h2>
        <p>מי שמצטרף לקהילה עצמה, מעבר להרשמה המוקדמת, שומר אצלנו גם את הפרטים הבאים:</p>
        <ul data-privacy-member>
          <li>פרטי החשבון: שם, טלפון, אימייל, מספר רישיון תיווך, אם העבודה היא במשרד או באופן עצמאי, שם המשרד ואזורי העבודה.</li>
          <li>הפרופיל: השם שמוצג בקהילה, שורת תיאור קצרה והערים שבחרתם.</li>
          <li>נכסים ולקוחות שהזנתם למערכת, ותמונות שהעליתם.</li>
          <li>מה שפרסמתם בקהילה, כולל תגובות.</li>
          <li>הודעות בצ'אטים עם מתווכים אחרים.</li>
          <li>מועד ההסכמה לתקנון והגרסה שאושרה, ומועדי הכניסה למערכת.</li>
          <li>אם הפעלתם התראות בטלפון, נשמר מזהה של המכשיר כדי לשלוח אותן.</li>
        </ul>
        <h2>מה רואים מתווכים אחרים בקהילה</h2>
        <ul>
          <li>את השם והפרופיל שלכם, ואת מה שפרסמתם בקהילה.</li>
          <li>האימייל והטלפון שלכם לא מוצגים למתווכים אחרים בקהילה.</li>
          <li>פרטי בעל הנכס, מספר הבניין והדירה והערות פנימיות לא מוצגים בפרסום.</li>
          <li>הודעות בצ'אט מוצגות למשתתפים בשיחה.</li>
        </ul>
        <h2>שיתוף נכס עם קונים</h2>
        <p>כשמתווך שולח נכס לקונה בקישור שיתוף, הקונה רואה רק את הפרטים הציבוריים של הנכס, ואת השם והטלפון של המתווך ששלח את הקישור. פרטי בעל הנכס, מספר הבניין והדירה והערות פנימיות לא מוצגים בקישור.</p>
        <h2>פרטים של אנשים אחרים</h2>
        <p>מתווך שמזין או משתף פרטים של אנשים אחרים, כמו בעלי נכסים, קונים ושוכרים, אחראי לכך שיש לו בסיס חוקי לעשות זאת, כמפורט בתקנון.</p>
        <p>
          <Link to="/terms" data-link="terms">
            לתקנון המלא
          </Link>
        </p>
        <h2>הסרה ועדכון</h2>
        <p>אפשר לבקש בכל רגע להפסיק לקבל עדכונים, לתקן את הפרטים או למחוק אותם. מספיק להשיב להודעה שקיבלתם מאיתנו ולבקש.</p>
        <p>
          <Link className="pv-back" to="/kehila/early">
            <ArrowRight aria-hidden /> חזרה להרשמה המוקדמת
          </Link>
        </p>
      </main>
    </div>
  )
}
