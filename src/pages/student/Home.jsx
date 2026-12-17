import { Link } from "react-router-dom";
import * as api from "@api";
import { useAuth, useLoad } from "../../lib/auth";
import { STATUS_LABEL, WEEKDAYS, currentSubscription, daysLeft, gymNow, fmtDate, fmtDateTime, time12 } from "../../lib/format";
import { ErrorNote, Loading, Ropes } from "../../components/ui";
import { t } from "../../lib/i18n";

// Next occurrence of an enrolled class from now, looking ahead one week.
export function nextClass(classes) {
  const now = gymNow(); // the academy's day and time, not the device's
  const nowMin = now.minutes;
  let best = null;
  for (const c of classes) {
    const [h, m] = c.start_time.split(":").map(Number);
    let ahead = (c.weekday - now.weekday + 7) % 7;
    if (ahead === 0 && h * 60 + m <= nowMin) ahead = 7;
    const score = ahead * 1440 + h * 60 + m;
    if (!best || score < best.score) best = { c, ahead, score };
  }
  return best;
}

export default function Home() {
  const { me } = useAuth();
  const { data, error, reload } = useLoad(async () => {
    const [subs, classes, mine, news] = await Promise.all([
      api.mySubscriptions(), api.listClasses(), api.myEnrolledClassIds(), api.listAnnouncements(),
    ]);
    return { subs, classes, myClasses: classes.filter((c) => mine.includes(c.id)), news };
  });

  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  // Students see the full period of the subscription (its end date), the same as on their receipt.
  // When the sessions run out first, the status becomes "used" and the page says so.
  const { sub, status } = currentSubscription(data.subs, { own: data.myClasses, all: data.classes, category: me?.category });
  const days = sub && (status === "active" || status === "soon") ? daysLeft(sub.end_date) : 0;
  const next = nextClass(data.myClasses);
  const fresh = data.news.filter((a) => a.created_at > me.announcements_seen_at);

  return (
    <div className="stack">
      <section className={`countdown status-${status}`} aria-label={t("حالة الاشتراك")}>
        <Ropes />
        <div className="countdown-body">
          {status === "active" || status === "soon" ? (
            <>
              <span className="countdown-num">{days}</span>
              <div>
                <p className="countdown-label">{days === 1 ? t("يوم متبقٍ في اشتراكك") : days === 2 ? t("يومان متبقيان في اشتراكك") : days <= 10 ? t("أيام متبقية في اشتراكك") : t("يوماً متبقياً في اشتراكك")}</p>
                <p className="muted">{t("{plan}، ينتهي في {date}", { plan: t(sub.plan), date: fmtDate(sub.end_date) })}</p>
                {status === "soon" && <p className="warn">{t("جدّد اشتراكك عند الاستقبال قبل انتهائه.")}</p>}
              </div>
            </>
          ) : (
            <div>
              <p className="countdown-label">{STATUS_LABEL[status]}</p>
              <p className="muted">
                {status === "upcoming" && t("يبدأ اشتراكك في {date}.", { date: fmtDate(sub.start_date) })}
                {status === "expired" && t("انتهى اشتراكك في {date}. جدّده عند الاستقبال.", { date: fmtDate(sub.end_date) })}
                {status === "used" && t("استُخدمت كل حصص اشتراكك. جدّده عند الاستقبال.")}
                {status === "none" && t("سجّل اشتراكك عند الاستقبال في الأكاديمية.")}
              </p>
            </div>
          )}
        </div>
        <Ropes />
      </section>

      <section className="panel">
        <h2>{t("حصتك القادمة")}</h2>
        {next ? (
          <div className="next-class">
            <p className="next-title">{next.c.title}</p>
            <p>
              {next.ahead === 0 ? t("اليوم") : next.ahead === 1 ? t("غداً") : WEEKDAYS[next.c.weekday]}{t("،")}{" "}
              {t("{start} إلى {end}", { start: time12(next.c.start_time), end: time12(next.c.end_time) })}
            </p>
            <p className="muted">{[next.c.coach_name, next.c.location].filter(Boolean).join(t("، "))}</p>
          </div>
        ) : <p className="muted">{t("لست مسجلاً في أي حصة بعد. اطلب من الإدارة تسجيلك.")}</p>}
        <Link className="link" to="/portal/schedule">{t("عرض الجدول الأسبوعي")}</Link>
      </section>

      <section className="panel">
        <h2>{t("آخر الإعلانات")}</h2>
        {data.news.length === 0 && <p className="muted">{t("لا توجد إعلانات.")}</p>}
        {data.news.slice(0, 2).map((a) => (
          <article key={a.id} className="news-item">
            <h3>{a.title}{fresh.includes(a) && <span className="tag-new">{t("جديد")}</span>}</h3>
            <p>{a.body}</p>
            <time className="muted">{fmtDateTime(a.created_at)}</time>
          </article>
        ))}
        {data.news.length > 2 && <Link className="link" to="/portal/news">{t("كل الإعلانات")}</Link>}
      </section>
    </div>
  );
}
