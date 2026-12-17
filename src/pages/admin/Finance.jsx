import { useState } from "react";
import { Link } from "react-router-dom";
import * as api from "@api";
import { confirmAction } from "../../lib/config";
import { useLoad } from "../../lib/auth";
import { schedules, catName,
  EXPENSE_CATEGORY, PAYMENT_KIND, STATUS_LABEL, currentSubscription, errText, fmtDate, fmtMonth, money, monthRange, todayISO,
} from "../../lib/format";
import { ErrorNote, Loading, PageTitle } from "../../components/ui";
import { ExpenseForm, PaymentForm } from "../../components/MoneyForms";
import { t } from "../../lib/i18n";

const sum = (rows) => rows.reduce((s, r) => s + Number(r.amount), 0);
const groupSum = (rows, key) => rows.reduce((m, r) => ({ ...m, [r[key]]: (m[r[key]] ?? 0) + Number(r.amount) }), {});

export default function Finance() {
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [modal, setModal] = useState(null);
  const [msg, setMsg] = useState(null);
  const { data, error, reload } = useLoad(async () => {
    const [from, to] = monthRange(month);
    const [payments, expenses, students, subs, cats, products, enrollments, classes] = await Promise.all([
      api.listPayments(from, to), api.listExpenses(from, to), api.listStudents(), api.allSubscriptions(),
      api.listCategories(), api.listProducts(), api.allEnrollments(), api.listClasses(),
    ]);
    return { payments, expenses, students, subs, cats, products, sched: schedules(enrollments, classes) };
  }, [month]);

  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const { payments, expenses, students, subs, cats, products } = data;
  const income = sum(payments), spent = sum(expenses), net = income - spent;
  const byKind = groupSum(payments, "kind"), byCat = groupSum(expenses, "category");
  const name = (p) => students.find((s) => s.id === p.student_id)?.full_name ?? p.payer_name ?? t("بدون اسم");
  const catLabel = (k) => catName(cats.find((c) => c.key === k)) || t("بدون فئة");
  const prodName = (id) => products.find((p) => p.id === id)?.name;

  // Per-person: every active student plus anyone who paid this month.
  const paidBy = groupSum(payments.filter((p) => p.student_id), "student_id");
  const people = students.filter((s) => s.active || paidBy[s.id])
    .map((s) => ({ ...s, paid: paidBy[s.id] ?? 0, ...currentSubscription(subs.filter((x) => x.student_id === s.id), data.sched(s)) }))
    .sort((a, b) => b.paid - a.paid || a.full_name.localeCompare(b.full_name, "ar"));

  const del = async (fn, text) => {
    try { await fn(); setMsg({ ok: true, text }); reload(); } catch (e) { setMsg({ ok: false, text: errText(e) }); }
  };
  const done = (text) => () => { setModal(null); setMsg({ ok: true, text }); reload(); };

  return (
    <div className="stack">
      <PageTitle action={
        <label className="month-pick">
          <span className="muted">{t("الشهر")}</span>
          <input type="month" value={month} max={todayISO().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        </label>
      }>{t("المالية")}</PageTitle>
      {msg && <div className={`note ${msg.ok ? "note-ok" : "note-error"}`} role="status">{msg.text}</div>}

      <div className="stats">
        <div className="stat"><b>{money(income)}</b><span>{t("الدخل في")} {fmtMonth(month)}</span></div>
        <div className="stat stat-bad"><b>{money(spent)}</b><span>{t("المصروفات")}</span></div>
        <div className={`stat ${net >= 0 ? "stat-ok" : "stat-bad"}`}><b>{money(net)}</b><span>{t("الصافي")}</span></div>
      </div>

      <div className="row-start">
        <button className="btn btn-red" onClick={() => setModal("pay")}>{t("تسجيل دفعة نقدية")}</button>
        <button className="btn btn-ghost" onClick={() => setModal("exp")}>{t("تسجيل مصروف")}</button>
      </div>

      <div className="grid-2">
        <section className="panel">
          <h2>{t("الدخل حسب النوع")}</h2>
          <ul className="list">
            {Object.entries(PAYMENT_KIND).map(([k, v]) => (
              <li key={k}><span>{v}</span><b className="num">{money(byKind[k])}</b></li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h2>{t("المصروفات حسب البند")}</h2>
          <ul className="list">
            {Object.entries(EXPENSE_CATEGORY).map(([k, v]) => (
              <li key={k}><span>{v}</span><b className="num">{money(byCat[k])}</b></li>
            ))}
          </ul>
        </section>
      </div>

      <section className="panel">
        <h2>{t("مدفوعات كل طالب في")} {fmtMonth(month)}</h2>
        <div className="table-wrap">
          <table className="table table-stack">
            <thead><tr><th>{t("الاسم")}</th><th>{t("الفئة")}</th><th>{t("الاشتراك الآن")}</th><th>{t("دفع هذا الشهر")}</th></tr></thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id}>
                  <td className="cell-title"><Link to={`/admin/students/${p.id}`}>{p.full_name}</Link></td>
                  <td data-label={t("الفئة")}>{p.category ? catLabel(p.category) : <span className="muted">{t("لم تُحدَّد")}</span>}</td>
                  <td data-label={t("الاشتراك الآن")}>
                    {p.active ? <span className={`chip chip-${p.status}`}>{STATUS_LABEL[p.status]}</span> : <span className="chip chip-off">{t("موقوف")}</span>}
                  </td>
                  <td data-label={t("دفع هذا الشهر")}><b className={`num ${p.paid ? "" : "muted"}`}>{money(p.paid)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
          {people.length === 0 && <p className="muted pad">{t("لا يوجد طلاب.")}</p>}
        </div>
      </section>

      <section className="panel">
        <h2>{t("سجل الدفعات")}</h2>
        {payments.length === 0 ? <p className="muted">{t("لا توجد دفعات مسجلة في هذا الشهر.")}</p> : (
          <ul className="ledger">
            {payments.map((p) => (
              <li key={p.id}>
                <div>
                  <b>{name(p)}</b>
                  <span className="muted">
                    {PAYMENT_KIND[p.kind]}{p.product_id && prodName(p.product_id) ? `: ${prodName(p.product_id)}${p.quantity > 1 ? ` ×${p.quantity}` : ""}` : ""}
                    {p.note ? `${t("، ")}${t(p.note)}` : ""}
                  </span>
                  <time className="muted">{fmtDate(p.paid_on)}</time>
                </div>
                <b className="num amount-in">+{money(p.amount)}</b>
                <button className="btn btn-ghost btn-sm" aria-label={t("حذف دفعة {name}", { name: name(p) })} onClick={() => {
                  if (confirmAction(p.subscription_id ? t("هذه دفعة اشتراك. حذفها لا يحذف الاشتراك نفسه. متابعة؟") : t("حذف هذه الدفعة؟")))
                    del(() => api.deletePayment(p.id), t("تم حذف الدفعة."));
                }}>{t("حذف")}</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <h2>{t("سجل المصروفات")}</h2>
        {expenses.length === 0 ? <p className="muted">{t("لا توجد مصروفات مسجلة في هذا الشهر.")}</p> : (
          <ul className="ledger">
            {expenses.map((x) => (
              <li key={x.id}>
                <div>
                  <b>{EXPENSE_CATEGORY[x.category]}</b>
                  {x.note && <span className="muted">{x.note}</span>}
                  <time className="muted">{fmtDate(x.spent_on)}</time>
                </div>
                <b className="num amount-out">−{money(x.amount)}</b>
                <button className="btn btn-ghost btn-sm" aria-label={t("حذف مصروف {item}", { item: EXPENSE_CATEGORY[x.category] })} onClick={() => {
                  if (confirmAction(t("حذف هذا المصروف؟"))) del(() => api.deleteExpense(x.id), t("تم حذف المصروف."));
                }}>{t("حذف")}</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <PriceEditor cats={cats} onSaved={() => { setMsg({ ok: true, text: t("تم حفظ الباقات.") }); reload(); }} />

      {modal === "pay" && <PaymentForm onClose={() => setModal(null)} onDone={done(t("تم تسجيل الدفعة."))} />}
      {modal === "exp" && <ExpenseForm onClose={() => setModal(null)} onDone={done(t("تم تسجيل المصروف."))} />}
    </div>
  );
}

function PriceEditor({ cats, onSaved }) {
  const [prices, setPrices] = useState(Object.fromEntries(cats.map((c) => [c.key, String(c.monthly_price)])));
  const [sessions, setSessions] = useState(Object.fromEntries(cats.map((c) => [c.key, String(c.sessions_per_month ?? "")])));
  const [err, setErr] = useState("");
  const changed = cats.filter((c) => Number(prices[c.key]) !== Number(c.monthly_price)
    || String(sessions[c.key]) !== String(c.sessions_per_month ?? ""));
  async function save(e) {
    e.preventDefault();
    try {
      for (const c of changed) await api.updateCategory(c.key, {
        monthly_price: Number(prices[c.key]),
        sessions_per_month: sessions[c.key] === "" ? null : Number(sessions[c.key]),
      });
      setErr(""); onSaved();
    } catch (e2) { setErr(errText(e2)); }
  }
  return (
    <section className="panel">
      <h2>{t("الباقات الشهرية")}</h2>
      <p className="muted">{t("عدد الحصص والسعر لكل باقة. تظهر في الصفحة الرئيسية، والسعر يُستخدم كمبلغ افتراضي عند تسجيل اشتراك. الحصة التي يغيب عنها الطالب تُحتسب.")}</p>
      <form className="form" onSubmit={save}>
        {cats.map((c) => (
          <label key={c.key} className="price-row">
            <span>{catName(c)}{c.description && <small className="muted">{c.description}</small>}</span>
            <span className="price-inputs">
              <input type="number" min="1" max="60" step="1" inputMode="numeric" dir="ltr" value={sessions[c.key]}
                aria-label={t("عدد حصص {name}", { name: catName(c) })} onChange={(e) => setSessions({ ...sessions, [c.key]: e.target.value })} />
              <span className="muted">{t("حصة")}</span>
              <input type="number" min="0" step="1" inputMode="numeric" dir="ltr" required value={prices[c.key]}
                aria-label={t("سعر {name}", { name: catName(c) })} onChange={(e) => setPrices({ ...prices, [c.key]: e.target.value })} />
              <span className="muted">₪</span>
            </span>
          </label>
        ))}
        {err && <div className="note note-error">{err}</div>}
        <div className="row-end"><button className="btn btn-ghost" disabled={!changed.length}>{t("حفظ الباقات")}</button></div>
      </form>
    </section>
  );
}
