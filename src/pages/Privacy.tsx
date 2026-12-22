import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { PLATFORM_NAME } from '../config'
import { COMMUNITY_NAME } from '../config/community'
import CommunityBrand from '../community/CommunityBrand'
import '../styles/early.css'

/**
 * /privacy (prompt 78): a short and plain privacy page, so the early sign-up has something real to link to.
 * It says only what the site really does with the details. A DRAFT: the wording waits for Itzik's approval.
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
        <CommunityBrand size="md" />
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
