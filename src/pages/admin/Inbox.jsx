import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import * as api from "@api";
import { useLoad } from "../../lib/auth";
import { fmtDateTime } from "../../lib/format";
import { Badge, ErrorNote, Loading, PageTitle } from "../../components/ui";
import { t } from "../../lib/i18n";

export default function Inbox() {
  const nav = useNavigate();
  const [pick, setPick] = useState("");
  const { data, error, reload } = useLoad(async () => {
    const [threads, students] = await Promise.all([api.adminThreads(), api.listStudents()]);
    return { threads, students: students.filter((s) => s.active) };
  });
  useEffect(() => api.subscribe("chat_messages", reload), [reload]);

  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  return (
    <div className="stack">
      <PageTitle>{t("المحادثات")}</PageTitle>
      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); if (pick) nav(`/admin/inbox/${pick}`); }}>
        <select aria-label={t("اختر طالباً")} value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">{t("اختر طالباً لبدء محادثة")}</option>
          {data.students.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
        </select>
        <button className="btn btn-ghost" disabled={!pick}>{t("فتح المحادثة")}</button>
      </form>
      {data.threads.length === 0 && <p className="muted">{t("لا توجد محادثات بعد.")}</p>}
      <ul className="threads">
        {data.threads.map((th) => (
          <li key={th.student_id}>
            <Link to={`/admin/inbox/${th.student_id}`} className={Number(th.unread) ? "is-unread" : ""}>
              <span className="thread-name">{th.full_name}<Badge n={Number(th.unread)} /></span>
              <span className="thread-last">{th.last_body}</span>
              <time className="muted">{fmtDateTime(th.last_at)}</time>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
