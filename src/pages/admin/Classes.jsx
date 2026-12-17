import { useState } from "react";
import * as api from "@api";
import { confirmAction } from "../../lib/config";
import { useLoad } from "../../lib/auth";
import { WEEKDAYS, catName, gymNow, errText, studentsWord, time12 } from "../../lib/format";
import { ErrorNote, Field, Loading, Modal, PageTitle } from "../../components/ui";
import { t } from "../../lib/i18n";

const EMPTY = { title: "", coach_name: "", location: "", category: "", weekday: gymNow().weekday, start_time: "17:00", end_time: "18:00", active: true };

export default function Classes() {
  const [editing, setEditing] = useState(null);
  const { data, error, reload } = useLoad(async () => {
    const [classes, cats] = await Promise.all([api.listClasses(), api.listCategories()]);
    const counts = await Promise.all(classes.map((c) => api.classRoster(c.id).then((r) => r.length)));
    return { classes: classes.map((c, i) => ({ ...c, count: counts[i] })), cats };
  });
  const cats = data?.cats ?? [];
  const groupOf = (c) => catName(cats.find((x) => x.key === c.category));

  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  return (
    <div className="stack">
      <PageTitle action={<button className="btn btn-red" onClick={() => setEditing(EMPTY)}>{t("إضافة حصة")}</button>}>{t("الحصص")}</PageTitle>
      {data.classes.length === 0 && <p className="muted">{t("لا توجد حصص. أضف أول حصة في الجدول الأسبوعي.")}</p>}
      {WEEKDAYS.map((name, d) => {
        const list = data.classes.filter((c) => c.weekday === d);
        if (!list.length) return null;
        return (
          <section key={d} className="day">
            <h2>{name}</h2>
            {list.map((c) => (
              <div key={c.id} className={`slot ${c.active ? "" : "is-off"}`}>
                <div className="slot-time">{time12(c.start_time)}<span>{time12(c.end_time)}</span></div>
                <div>
                  <p className="slot-title">{c.title}{!c.active && <span className="chip chip-off">{t("متوقفة")}</span>}
                    {c.active && !c.category && <span className="chip chip-soon">{t("بدون فئة")}</span>}</p>
                  <p className="muted">{[groupOf(c), c.coach_name, c.location, studentsWord(c.count)].filter(Boolean).join(t("، "))}</p>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => setEditing(c)}>{t("تعديل")}</button>
              </div>
            ))}
          </section>
        );
      })}
      {editing && <ClassForm cats={cats} initial={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); reload(); }} />}
    </div>
  );
}

function ClassForm({ initial, cats, onClose, onDone }) {
  const [f, setF] = useState(initial);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  async function submit(e) {
    e.preventDefault();
    if (f.end_time <= f.start_time) { setErr(t("وقت النهاية يجب أن يكون بعد وقت البداية.")); return; }
    try { await api.saveClass(f); onDone(); } catch (e2) { setErr(errText(e2)); }
  }
  async function remove() {
    if (!confirmAction(t("حذف حصة {title}؟ سيُلغى تسجيل كل الطلاب فيها وتُحذف إعلاناتها.", { title: f.title }))) return;
    try { await api.deleteClass(f.id); onDone(); } catch (e2) { setErr(errText(e2)); }
  }

  return (
    <Modal title={f.id ? t("تعديل الحصة") : t("إضافة حصة")} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Field label={t("اسم الحصة")}><input required maxLength={80} value={f.title} onChange={set("title")} /></Field>
        <Field label={t("الفئة")} hint={t("تُخصم حصة من اشتراك كل طالب في هذه الفئة عند كل موعد لهذه الحصة.")}>
          <select value={f.category ?? ""} onChange={set("category")}>
            <option value="">{t("بدون فئة")}</option>
            {cats.map((c) => <option key={c.key} value={c.key}>{catName(c)}</option>)}
          </select>
        </Field>
        <Field label={t("المدرب")}><input maxLength={80} value={f.coach_name ?? ""} onChange={set("coach_name")} /></Field>
        <Field label={t("المكان")}><input maxLength={80} value={f.location ?? ""} onChange={set("location")} /></Field>
        <Field label={t("اليوم")}>
          <select value={f.weekday} onChange={set("weekday")}>
            {WEEKDAYS.map((n, i) => <option key={i} value={i}>{n}</option>)}
          </select>
        </Field>
        <div className="form-row">
          <Field label={t("من")}><input type="time" required value={f.start_time.slice(0, 5)} onChange={set("start_time")} /></Field>
          <Field label={t("إلى")}><input type="time" required value={f.end_time.slice(0, 5)} onChange={set("end_time")} /></Field>
        </div>
        <label className="check"><input type="checkbox" checked={f.active} onChange={set("active")} />
          <span><b>{t("الحصة فعّالة")}</b><small>{t("الحصص المتوقفة لا تظهر للطلاب")}</small></span></label>
        {err && <div className="note note-error">{err}</div>}
        <div className="row-end">
          {f.id && <button type="button" className="btn btn-ghost btn-danger" onClick={remove}>{t("حذف الحصة")}</button>}
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t("إلغاء")}</button>
          <button className="btn btn-red">{f.id ? t("حفظ التعديلات") : t("إضافة الحصة")}</button>
        </div>
      </form>
    </Modal>
  );
}
