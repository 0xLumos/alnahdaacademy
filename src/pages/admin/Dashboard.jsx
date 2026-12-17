import { Link } from "react-router-dom";
import * as api from "@api";
import { useLoad } from "../../lib/auth";
import { gymNow, schedules, fmtDate, sessionsWord, WEEKDAYS, currentSubscription, dayWord, daysLeft, time12 } from "../../lib/format";
import { ErrorNote, Loading, PageTitle } from "../../components/ui";
import { t } from "../../lib/i18n";

export default function Dashboard() {
  const { data, error, reload } = useLoad(async () => {
    const [students, subs, classes, threads, enrollments] = await Promise.all([
      api.listStudents(), api.allSubscriptions(), api.listClasses(), api.adminThreads(), api.allEnrollments(),
    ]);
    const sched = schedules(enrollments, classes);
    const rows = students.filter((s) => s.active).map((s) => ({
      ...s, ...currentSubscription(subs.filter((x) => x.student_id === s.id), sched(s)),
    }));
    return { rows, classes, threads, suspended: students.length - rows.length };
  });

  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const { rows, classes, threads } = data;
  const soon = rows.filter((r) => r.status === "soon").sort((a, b) => a.endsOn.localeCompare(b.endsOn));
  const lapsed = rows.filter((r) => r.status === "expired" || r.status === "used" || r.status === "none");
  const usedUp = rows.filter((r) => r.status === "used");
  // Running subscriptions that cannot be counted: no class is set for the student or for their group.
  const uncounted = rows.filter((r) => (r.status === "active" || r.status === "soon") && !r.progress);
  const paying = rows.filter((r) => r.status === "active" || r.status === "soon").length;
  const unread = threads.filter((th) => Number(th.unread) > 0);
  const today = gymNow().weekday;
  const todays = classes.filter((c) => c.active && c.weekday === today);

  return (
    <div className="stack">
      <PageTitle>{t("لوحة التحكم")}</PageTitle>
      <div className="stats">
        <Link to="/admin/students" className="stat"><b>{rows.length}</b><span>{t("طالب فعّال")}</span></Link>
        <Link to="/admin/students?f=paid" className="stat"><b>{paying}</b><span>{t("اشتراك ساري")}</span></Link>
        <Link to="/admin/students?f=soon" className="stat stat-warn"><b>{soon.length}</b><span>{t("ينتهي خلال 7 أيام")}</span></Link>
        <Link to="/admin/students?f=expired" className="stat stat-bad"><b>{lapsed.length}</b><span>{t("بدون اشتراك ساري")}</span></Link>
      </div>

      <div className="grid-2">
        <section className="panel">
          <h2>{t("اشتراكات تنتهي قريباً")}</h2>
          {soon.length === 0 && <p className="muted">{t("لا يوجد اشتراك ينتهي خلال الأيام السبعة القادمة.")}</p>}
          <ul className="list">
            {soon.map((r) => (
              <li key={r.id}>
                <Link to={`/admin/students/${r.id}`}>{r.full_name}</Link>
                <span className="chip chip-soon">
                  {r.progress ? `${t("باقي {n}", { n: sessionsWord(r.progress.left) })}${t("، ")}` : ""}{dayWord(daysLeft(r.endsOn))}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <h2>{t("انتهت حصصهم")}</h2>
          {usedUp.length === 0 && <p className="muted">{t("لا يوجد طالب استنفد حصص باقته.")}</p>}
          <ul className="list">
            {usedUp.map((r) => (
              <li key={r.id}>
                <Link to={`/admin/students/${r.id}`}>{r.full_name}</Link>
                <span className="chip chip-used">{r.progress.used} / {r.progress.total}{t("، ")}{fmtDate(r.endsOn)}</span>
              </li>
            ))}
          </ul>
        </section>

        {uncounted.length > 0 && (
          <section className="panel">
            <h2>{t("حصص لا تُحتسب")}</h2>
            <p className="muted">{t("لا توجد حصص في الجدول لفئة هؤلاء الطلاب، لذلك لا يمكن عدّ حصصهم. حدّد فئة كل حصة من صفحة الحصص.")}</p>
            <ul className="list">
              {uncounted.map((r) => <li key={r.id}><Link to={`/admin/students/${r.id}`}>{r.full_name}</Link></li>)}
            </ul>
          </section>
        )}

        <section className="panel">
          <h2>{t("رسائل غير مقروءة")}</h2>
          {unread.length === 0 && <p className="muted">{t("لا توجد رسائل جديدة.")}</p>}
          <ul className="list">
            {unread.map((th) => (
              <li key={th.student_id}>
                <Link to={`/admin/inbox/${th.student_id}`}>{th.full_name}</Link>
                <span className="badge">{th.unread}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <h2>{t("حصص اليوم،")} {WEEKDAYS[today]}</h2>
          {todays.length === 0 && <p className="muted">{t("لا توجد حصص اليوم.")}</p>}
          <ul className="list">
            {todays.map((c) => (
              <li key={c.id}><span>{c.title}</span><span className="muted">{time12(c.start_time)}</span></li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
