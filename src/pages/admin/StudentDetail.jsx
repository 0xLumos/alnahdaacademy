import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import * as api from "@api";
import { confirmAction } from "../../lib/config";
import { useLoad } from "../../lib/auth";
import { sessionProgress, catName,
  PAYMENT_KIND, STATUS_LABEL, WEEKDAYS, addDaysISO, currentSubscription, dayWord, daysLeft, errText, fmtDate, money, sessionsWord, time12, todayISO,
} from "../../lib/format";
import { ErrorNote, Field, Loading, Modal, PageTitle, genPassword } from "../../components/ui";
import { PaymentForm } from "../../components/MoneyForms";
import ReceiptModal from "../../components/Receipt";
import { t } from "../../lib/i18n";

// Plan presets: name, length in days (end = start + days - 1), and months for the default price.
// [name, days, months]. A month is shown as 30 days (17 Dec to 15 Jan). The dates are only the
// period the sessions may be used in: the session count (8, or 12 for ladies) is what ends the
// subscription, so a 9th class is never included even when the dates would fit one.
const PLANS = [["شهري", 30, 1], ["3 أشهر", 90, 3], ["6 أشهر", 180, 6], ["سنوي", 365, 12]];

export default function StudentDetail() {
  const { id } = useParams();
  const { data, error, reload } = useLoad(async () => {
    const [p, subs, classes, enrolled, cats, payments, products] = await Promise.all([
      api.getProfile(id), api.studentSubscriptions(id), api.listClasses(), api.studentEnrolledClassIds(id),
      api.listCategories(), api.studentPayments(id), api.listProducts(),
    ]);
    return { p, subs, classes, enrolled: new Set(enrolled), cats, payments, products };
  }, [id]);
  const [msg, setMsg] = useState(null);
  const [paying, setPaying] = useState(false);
  const [receipt, setReceipt] = useState(null);

  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const { p, subs, classes, enrolled, cats, payments } = data;
  const catLabel = (k) => catName(cats.find((c) => c.key === k));
  const paidTotal = payments.reduce((s, x) => s + Number(x.amount), 0);
  const myClasses = classes.filter((c) => enrolled.has(c.id));
  // Enrolled classes count; with none, every class of the subscription's group counts.
  const sched = { own: myClasses, all: classes, category: p.category };
  const cur = currentSubscription(subs, sched);
  const running = cur.status === "active" || cur.status === "soon";

  const act = (fn, ok) => async () => {
    try { await fn(); setMsg({ ok: true, text: ok }); reload(); }
    catch (e) { setMsg({ ok: false, text: errText(e) }); }
  };

  return (
    <div className="stack">
      <Link className="link back" to="/admin/students">{t("الطلاب")}</Link>
      <PageTitle action={<Link className="btn btn-ghost" to={`/admin/inbox/${p.id}`}>{t("مراسلة")}</Link>}>
        {p.full_name}
      </PageTitle>
      {msg && <div className={`note ${msg.ok ? "note-ok" : "note-error"}`} role="status">{msg.text}</div>}

      <div className="grid-2">
        <ProfileCard p={p} cats={cats} onSaved={() => { setMsg({ ok: true, text: t("تم حفظ البيانات.") }); reload(); }} />
        <AccountCard p={p} act={act} />
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>{t("الاشتراكات")}</h2>
          {p.active
            ? <span className={`chip chip-${cur.status}`}>{STATUS_LABEL[cur.status]}
                {cur.progress && (running || cur.status === "used") && `${t("، ")}${t("{used} من {total} حصة", { used: cur.progress.used, total: cur.progress.total })}`}
                {running && `${t("، ")}${dayWord(daysLeft(cur.sub.end_date))}`}</span>
            : <span className="chip chip-off">{t("موقوف")}</span>}
        </div>
        {cur.status === "used" && (
          <div className="note note-error" role="status">
            {t("استنفد الطالب حصص باقته ({total}) في {date}. سجّل اشتراكاً جديداً ليكمل التدريب.", { total: cur.progress.total, date: fmtDate(cur.endsOn) })}
          </div>
        )}
        {running && !cur.progress && (
          <div className="note note-warn" role="status">
            {cur.sub.sessions_total
              ? t("لا يمكن عدّ الحصص: لا توجد حصص في الجدول لفئة هذا الاشتراك. حدّد فئة كل حصة من صفحة الحصص.")
              : t("لا يمكن عدّ الحصص: حدّد فئة الطالب، ثم سجّل اشتراكه القادم.")}
          </div>
        )}
        <AddSubscription key={subs.length} studentId={p.id} subs={subs} sched={sched} cats={cats} category={p.category} onAdded={() => { setMsg({ ok: true, text: t("تمت إضافة الاشتراك.") }); reload(); }} />
        {subs.length === 0 ? <p className="muted">{t("لا توجد اشتراكات مسجلة.")}</p> : (
          <div className="table-wrap">
            <table className="table table-stack">
              <thead><tr><th>{t("الخطة")}</th><th>{t("الفئة")}</th><th>{t("من")}</th><th>{t("إلى")}</th><th>{t("الحصص")}</th><th>{t("المبلغ")}</th><th>{t("ملاحظات")}</th><th /></tr></thead>
              <tbody>
                {subs.map((s) => (
                  <tr key={s.id}>
                    <td className="cell-title">{t(s.plan)}</td><td data-label={t("الفئة")}>{catLabel(s.category) ?? ""}</td><td data-label={t("من")}>{fmtDate(s.start_date)}</td><td data-label={t("إلى")}>{fmtDate(s.end_date)}</td><td data-label={t("الحصص")} className="num">{subSessions(s, sched)}</td>
                    <td data-label={t("المبلغ")}>{s.amount ? money(s.amount) : ""}</td><td data-label={t("ملاحظات")} className="muted">{s.notes}</td>
                    <td className="cell-action">
                      <button className="btn btn-ghost btn-sm" onClick={() => {
                        if (confirmAction(t("حذف هذا الاشتراك؟ دفعته المسجلة في المالية تُحذف معه."))) act(() => api.deleteSubscription(s.id), t("تم حذف الاشتراك."))();
                      }}>{t("حذف")}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>{t("المدفوعات")}</h2>
          <span className="muted">{t("المجموع:")} <b className="num">{money(paidTotal)}</b></span>
        </div>
        <button className="btn btn-ghost self-start" onClick={() => setPaying(true)}>{t("تسجيل دفعة (ملابس، منتج، أخرى)")}</button>
        {payments.length === 0 ? <p className="muted">{t("لا توجد دفعات مسجلة.")}</p> : (
          <ul className="ledger">
            {payments.map((x) => (
              <li key={x.id}>
                <div><b>{PAYMENT_KIND[x.kind]}</b>{x.note && <span className="muted">{t(x.note)}</span>}<time className="muted">{fmtDate(x.paid_on)}</time></div>
                <b className="num amount-in">+{money(x.amount)}</b>
                <button className="btn btn-ghost btn-sm" onClick={() => setReceipt(x)}>{t("الإيصال")}</button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {receipt && (
        <ReceiptModal payment={receipt} phone={p.phone} onClose={() => setReceipt(null)}
          ctx={{ studentName: p.full_name, subs, sched, products: data.products, cats }} />
      )}
      {paying && (
        <PaymentForm preset={{ student_id: p.id, kind: "clothing" }} onClose={() => setPaying(false)}
          onDone={() => { setPaying(false); setMsg({ ok: true, text: t("تم تسجيل الدفعة.") }); reload(); }} />
      )}

      <section className="panel">
        <h2>{t("الحصص المسجّل فيها")}</h2>
        {classes.length === 0 && <p className="muted">{t("أضف حصصاً من صفحة الحصص أولاً.")}</p>}
        <div className="checks">
          {classes.map((c) => (
            <label key={c.id} className={`check ${c.active ? "" : "is-off"}`}>
              <input type="checkbox" checked={enrolled.has(c.id)}
                onChange={(e) => act(() => api.setEnrollment(p.id, c.id, e.target.checked),
                  e.target.checked ? t("تم تسجيله في {title}.", { title: c.title }) : t("تم إلغاء تسجيله من {title}.", { title: c.title }))()} />
              <span>
                <b>{c.title}</b>
                <small>{WEEKDAYS[c.weekday]}{t("،")} {time12(c.start_time)}{c.active ? "" : t("، متوقفة")}</small>
              </span>
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}

function ProfileCard({ p, cats, onSaved }) {
  const [f, setF] = useState({ full_name: p.full_name, phone: p.phone ?? "", category: p.category ?? "" });
  const [err, setErr] = useState("");
  async function save(e) {
    e.preventDefault();
    try { await api.updateProfile(p.id, { full_name: f.full_name.trim(), phone: f.phone.trim() || null, category: f.category || null }); setErr(""); onSaved(); }
    catch (e2) { setErr(errText(e2)); }
  }
  return (
    <section className="panel">
      <h2>{t("البيانات")}</h2>
      <form className="form" onSubmit={save}>
        <Field label={t("الاسم الكامل")}><input required minLength={2} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
        <Field label={t("رقم الهاتف")}><input dir="ltr" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label={t("الفئة")} hint={t("تحدد سعر الاشتراك الافتراضي")}>
          <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            <option value="">{t("لم تُحدَّد")}</option>
            {cats.map((c) => <option key={c.key} value={c.key}>{catName(c)} ({c.sessions_per_month ? `${sessionsWord(c.sessions_per_month)}${t("، ")}` : ""}{money(c.monthly_price)})</option>)}
          </select>
        </Field>
        <Field label={t("اسم المستخدم")}><input dir="ltr" value={p.username} disabled /></Field>
        {err && <div className="note note-error">{err}</div>}
        <div className="row-end"><button className="btn btn-ghost">{t("حفظ البيانات")}</button></div>
      </form>
    </section>
  );
}

function AccountCard({ p, act }) {
  const [newPw, setNewPw] = useState(null);
  const [deleting, setDeleting] = useState(false);
  return (
    <section className="panel">
      <h2>{t("الحساب")}</h2>
      <p className="muted">{t("إذا نسي الطالب كلمة المرور، عيّن له كلمة جديدة وأعطه إياها.")}</p>
      <div className="row-start">
        <button className="btn btn-ghost" onClick={() => setNewPw(genPassword())}>{t("تعيين كلمة مرور جديدة")}</button>
        {p.active
          ? <button className="btn btn-ghost btn-danger" onClick={() => {
              if (confirmAction(t("إيقاف حساب {name}؟ لن يتمكن من الدخول حتى تعيد تفعيله.", { name: p.full_name }))) act(() => api.setActive(p.id, false), t("تم إيقاف الحساب."))();
            }}>{t("إيقاف الحساب")}</button>
          : <button className="btn btn-red" onClick={act(() => api.setActive(p.id, true), t("تم تفعيل الحساب."))}>{t("تفعيل الحساب")}</button>}
        <button className="btn btn-ghost btn-danger" onClick={() => setDeleting(true)}>{t("حذف الطالب")}</button>
      </div>
      {deleting && <DeleteStudent p={p} onClose={() => setDeleting(false)} />}
      {newPw !== null && (
        <Modal title={t("كلمة مرور جديدة")} onClose={() => setNewPw(null)}>
          <form className="form" onSubmit={async (e) => {
            e.preventDefault();
            await act(() => api.resetPassword(p.id, newPw), t("تم تعيين كلمة المرور الجديدة: {pw}", { pw: newPw }))();
            setNewPw(null);
          }}>
            <Field label={t("كلمة المرور")} hint={t("8 أحرف على الأقل")}>
              <input dir="ltr" minLength={8} required value={newPw} onChange={(e) => setNewPw(e.target.value)} />
            </Field>
            <div className="row-end">
              <button type="button" className="btn btn-ghost" onClick={() => setNewPw(null)}>{t("إلغاء")}</button>
              <button className="btn btn-red">{t("حفظ كلمة المرور")}</button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}

// Permanent delete, confirmed by typing the student's username so it cannot happen by a stray tap.
function DeleteStudent({ p, onClose }) {
  const nav = useNavigate();
  const [typed, setTyped] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try { await api.deleteStudent(p.id); nav("/admin/students", { replace: true }); }
    catch (e2) { setErr(errText(e2)); setBusy(false); }
  }
  return (
    <Modal title={t("حذف {name}", { name: p.full_name })} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p>{t("سيُحذف الحساب نهائياً مع الاشتراكات والحصص والمحادثة، ولا يمكن التراجع.")}</p>
        <p className="muted">{t("المدفوعات السابقة تبقى في المالية باسم الطالب. إذا كان الطالب سيعود لاحقاً، استخدم «إيقاف الحساب» بدلاً من الحذف.")}</p>
        <Field label={t("للتأكيد اكتب اسم المستخدم: {username}", { username: p.username })}>
          <input dir="ltr" autoCapitalize="none" spellCheck="false" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </Field>
        {err && <div className="note note-error" role="alert">{err}</div>}
        <div className="row-end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t("إلغاء")}</button>
          <button className="btn btn-red" disabled={busy || typed.trim().toLowerCase() !== p.username}>
            {busy ? t("جارٍ الحذف…") : t("حذف الطالب نهائياً")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// "5 / 8" for a subscription; just the allowance when it cannot be counted.
const subSessions = (s, sched) => {
  const p = sessionProgress(s, sched);
  return p ? `${p.used} / ${p.total}` : s.sessions_total ?? "";
};

function AddSubscription({ studentId, subs, sched, cats, category, onAdded }) {
  // A renewal starts the day after the previous subscription really ends: its end date, or the day of
  // its last session when the sessions run out first. If that is already past, it starts today.
  const latestEnd = subs.reduce((m, s) => {
    const end = sessionProgress(s, sched)?.lastDate ?? s.end_date;
    return end > m ? end : m;
  }, "");
  const defStart = latestEnd >= todayISO() ? addDaysISO(latestEnd, 1) : todayISO();
  const [open, setOpen] = useState(false);
  // Default amount = category monthly price x plan months. Typing an amount (e.g. a discount) stops the auto-fill.
  const priceFor = (cat, plan) => {
    const c = cats.find((x) => x.key === cat); const months = PLANS.find(([n]) => n === plan)?.[2];
    return c && months ? String(c.monthly_price * months) : "";
  };
  const [f, setF] = useState({ plan: t("شهري"), category: category ?? "", start_date: defStart, end_date: addDaysISO(defStart, 29),
    amount: priceFor(category, t("شهري")), notes: "" });
  const [err, setErr] = useState("");
  const [touched, setTouched] = useState(false);

  const pick = (plan) => {
    const days = PLANS.find(([n]) => n === plan)?.[1];
    setF({ ...f, plan, end_date: days ? addDaysISO(f.start_date, days - 1) : f.end_date, amount: touched ? f.amount : priceFor(f.category, plan) });
  };
  const setStart = (start_date) => {
    const days = PLANS.find(([n]) => n === f.plan)?.[1];
    setF({ ...f, start_date, end_date: days ? addDaysISO(start_date, days - 1) : f.end_date });
  };

  // What these dates buy: same allowance rule as the database (sessions per month x months).
  const cat = cats.find((x) => x.key === (f.category || category));
  const months = Math.max(1, Math.round(((new Date(f.end_date) - new Date(f.start_date)) / 86400000 + 1) / 30));
  const plan = f.end_date >= f.start_date && cat?.sessions_per_month
    ? sessionProgress({ start_date: f.start_date, end_date: f.end_date, category: f.category || null,
        sessions_total: cat.sessions_per_month * months }, sched)
    : null;

  async function submit(e) {
    e.preventDefault();
    if (f.end_date < f.start_date) { setErr(t("تاريخ الانتهاء قبل تاريخ البداية.")); return; }
    try {
      await api.addSubscription({ student_id: studentId, category: f.category || null, plan: f.plan, start_date: f.start_date, end_date: f.end_date,
        amount: f.amount, notes: f.notes.trim() || null });
      setOpen(false); setErr(""); onAdded();
    } catch (e2) { setErr(errText(e2)); }
  }

  if (!open) return <button className="btn btn-red self-start" onClick={() => setOpen(true)}>{t("تسجيل اشتراك")}</button>;
  return (
    <form className="form form-inline" onSubmit={submit}>
      <Field label={t("الخطة")}>
        <select value={PLANS.some(([n]) => n === f.plan) ? f.plan : "other"}
          onChange={(e) => (e.target.value === "other" ? setF({ ...f, plan: "" }) : pick(e.target.value))}>
          {PLANS.map(([n]) => <option key={n} value={n}>{t(n)}</option>)}
          <option value="other">{t("خطة أخرى")}</option>
        </select>
      </Field>
      {!PLANS.some(([n]) => n === f.plan) && (
        <Field label={t("اسم الخطة")}><input required value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })} /></Field>
      )}
      <Field label={t("الفئة")}>
        <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value, amount: touched ? f.amount : priceFor(e.target.value, f.plan) })}>
          <option value="">{t("بدون فئة")}</option>
          {cats.map((c) => <option key={c.key} value={c.key}>{catName(c)}</option>)}
        </select>
      </Field>
      <Field label={t("من")}><input type="date" required value={f.start_date} onChange={(e) => setStart(e.target.value)} /></Field>
      <Field label={t("إلى")}><input type="date" required value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} /></Field>
      {plan && (
        <div className={`note ${plan.scheduled < plan.total ? "note-warn" : "note-ok"}`} role="status">
          {plan.scheduled < plan.total
            ? t("في هذه المدة {n} من {total} حصة فقط حسب الجدول. آخر حصة: {date}.", { n: plan.scheduled, total: plan.total, date: fmtDate(plan.lastSession) })
            : t("{total} حصة. آخر حصة مدفوعة: {date}، وبعدها ينتهي الاشتراك.", { total: plan.total, date: fmtDate(plan.lastSession) })}
        </div>
      )}
      <Field label={t("المبلغ المدفوع نقداً (₪)")} hint={t("يُسجَّل في المالية تلقائياً")}>
        <input type="number" min="0" step="0.5" inputMode="decimal" dir="ltr" value={f.amount}
          onChange={(e) => { setTouched(true); setF({ ...f, amount: e.target.value }); }} />
      </Field>
      <Field label={t("ملاحظات")}><input maxLength={500} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      {err && <div className="note note-error">{err}</div>}
      <div className="row-end">
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>{t("إلغاء")}</button>
        <button className="btn btn-red">{t("حفظ الاشتراك")}</button>
      </div>
    </form>
  );
}
