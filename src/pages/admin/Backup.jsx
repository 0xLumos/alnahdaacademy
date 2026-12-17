import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import * as api from "@api";
import { schedules, catName,
  EXPENSE_CATEGORY, PAYMENT_KIND, STATUS_LABEL, currentSubscription, errText, fmtDate, fmtDateTime, fmtMonth, money, monthRange, todayISO,
} from "../../lib/format";
import { PageTitle } from "../../components/ui";
import { getLang } from "../../lib/i18n";
import { t } from "../../lib/i18n";

const LAST_KEY = "nahda-last-backup";
const readLast = () => { try { return localStorage.getItem(LAST_KEY); } catch { return null; } };
const markBackup = () => { try { localStorage.setItem(LAST_KEY, new Date().toISOString()); } catch { /* ignore */ } };

const sum = (rows) => rows.reduce((s, r) => s + Number(r.amount), 0);
const groupSum = (rows, key) => rows.reduce((m, r) => ({ ...m, [r[key]]: (m[r[key]] ?? 0) + Number(r.amount) }), {});

export default function Backup() {
  const [period, setPeriod] = useState("all"); // "all" or "YYYY-MM"
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const [report, setReport] = useState(null);
  const [last, setLast] = useState(readLast());

  // Print once the report has rendered; the browser's print dialog saves it as PDF.
  useEffect(() => {
    if (!report) return;
    const title = document.title;
    document.title = `nahda-report-${todayISO()}`; // becomes the suggested PDF file name
    const done = () => { document.title = title; setReport(null); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    const t = setTimeout(() => window.print(), 300); // let fonts and layout settle
    return () => clearTimeout(t);
  }, [report]);

  async function makePdf() {
    setBusy("pdf"); setMsg(null);
    try {
      setReport(await api.exportAll());
      markBackup(); setLast(readLast());
    } catch (e) { setMsg({ ok: false, text: errText(e) }); }
    finally { setBusy(null); }
  }

  async function downloadData() {
    setBusy("data"); setMsg(null);
    try {
      const data = await api.exportAll();
      const file = { app: "nahda-academy", version: 1, exported_at: new Date().toISOString(), tables: data };
      const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `nahda-backup-${todayISO()}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      const counts = Object.entries(data).map(([t, rows]) => rows.length).reduce((a, b) => a + b, 0);
      setMsg({ ok: true, text: t("تم تنزيل ملف البيانات ({count} سجلاً).", { count: counts }) });
      markBackup(); setLast(readLast());
    } catch (e) { setMsg({ ok: false, text: errText(e) }); }
    finally { setBusy(null); }
  }

  const months = [...Array(24)].map((_, i) => {
    const d = new Date(todayISO() + "T00:00:00"); d.setDate(1); d.setMonth(d.getMonth() - i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });

  return (
    <div className="stack">
      <PageTitle>{t("النسخ الاحتياطي")}</PageTitle>
      <p className="muted">
        {last ? t("آخر نسخة احتياطية من هذا الجهاز: {date}.", { date: fmtDate(last) }) : t("لم تُنزَّل أي نسخة احتياطية من هذا الجهاز بعد.")}
        {" "}{t("يُنصح بتنزيل نسخة مرة في الشهر على الأقل وحفظها خارج الهاتف، مثلاً في Google Drive أو على حاسوب.")}
      </p>
      {msg && <div className={`note ${msg.ok ? "note-ok" : "note-error"}`} role="status">{msg.text}</div>}

      <section className="panel">
        <h2>{t("تقرير PDF")}</h2>
        <p>{t("كل الطلاب ومبلغ ما دفعه كل واحد، وكل الدفعات، وكل المصروفات، مع المجاميع. للقراءة والطباعة والأرشفة.")}</p>
        <label className="field">
          <span className="field-label">{t("الفترة")}</span>
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="all">{t("كل البيانات")}</option>
            {months.map((m) => <option key={m} value={m}>{fmtMonth(m)}</option>)}
          </select>
        </label>
        <button className="btn btn-red self-start" onClick={makePdf} disabled={Boolean(busy)}>
          {busy === "pdf" ? t("جارٍ التحضير…") : t("تنزيل تقرير PDF")}
        </button>
        <p className="muted">{t("ستظهر نافذة الطباعة: اختر «حفظ كملف PDF» (Save as PDF) كوجهة للطباعة.")}</p>
      </section>

      <section className="panel">
        <h2>{t("ملف البيانات الكامل")}</h2>
        <p>{t("نسخة من كل شيء في قاعدة البيانات: الطلاب، الاشتراكات، الحصص، الدفعات، المصروفات، المنتجات، الإعلانات والمحادثات. هذا الملف هو الذي يمكن استرجاع البيانات منه إذا حدثت مشكلة.")}</p>
        <button className="btn btn-ghost self-start" onClick={downloadData} disabled={Boolean(busy)}>
          {busy === "data" ? t("جارٍ التنزيل…") : t("تنزيل ملف البيانات")}
        </button>
        <p className="muted">{t("كلمات المرور غير موجودة في الملف، فهي محفوظة مشفّرة لدى Supabase فقط.")}</p>
      </section>

      {report && createPortal(<Report data={report} period={period} />, document.body)}
    </div>
  );
}

// The printable report. Hidden on screen; shown only when printing (see .print-report in styles.css).
function Report({ data, period }) {
  const [from, to] = period === "all" ? ["0000-01-01", "9999-12-31"] : monthRange(period);
  const inRange = (d) => d >= from && d <= to;
  const payments = data.payments.filter((p) => inRange(p.paid_on)).sort((a, b) => a.paid_on.localeCompare(b.paid_on));
  const expenses = data.expenses.filter((x) => inRange(x.spent_on)).sort((a, b) => a.spent_on.localeCompare(b.spent_on));
  const income = sum(payments), spent = sum(expenses);
  const byKind = groupSum(payments, "kind"), byCat = groupSum(expenses, "category");

  const profiles = data.profiles;
  const nameOf = (p) => profiles.find((s) => s.id === p.student_id)?.full_name ?? p.payer_name ?? t("بدون اسم");
  const catLabel = (k) => catName(data.categories.find((c) => c.key === k));
  const prodName = (id) => data.products.find((p) => p.id === id)?.name;
  const paidBy = groupSum(payments.filter((p) => p.student_id), "student_id");
  const paidAll = groupSum(data.payments.filter((p) => p.student_id), "student_id");
  const sched = schedules(data.enrollments, data.classes);
  const students = profiles.filter((p) => p.role === "student")
    .map((s) => ({ ...s, paid: paidBy[s.id] ?? 0, paidAll: paidAll[s.id] ?? 0,
      ...currentSubscription(data.subscriptions.filter((x) => x.student_id === s.id), sched(s)) }))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "ar"));
  const label = period === "all" ? t("كل البيانات") : fmtMonth(period);

  return (
    <div className="print-report" dir={getLang() === "en" ? "ltr" : "rtl"} lang={getLang()}>
      <header className="pr-head">
        <h1>{t("أكاديمية النهضة الرياضية")}</h1>
        <p>{t("تقرير مالي ونسخة احتياطية، الفترة:")} {label}</p>
        <p>{t("تاريخ الإنشاء:")} {fmtDateTime(new Date().toISOString())}</p>
      </header>

      <h2>{t("الملخص")}</h2>
      <table className="pr-table pr-summary">
        <tbody>
          <tr><th>{t("مجموع الدخل")}</th><td className="num">{money(income)}</td></tr>
          <tr><th>{t("مجموع المصروفات")}</th><td className="num">{money(spent)}</td></tr>
          <tr><th>{t("الصافي")}</th><td className="num">{money(income - spent)}</td></tr>
          <tr><th>{t("عدد الطلاب")}</th><td className="num">{students.length} {t("(فعّال:")} {students.filter((s) => s.active).length})</td></tr>
        </tbody>
      </table>
      <div className="pr-two">
        <table className="pr-table">
          <thead><tr><th>{t("الدخل حسب النوع")}</th><th>{t("المبلغ")}</th></tr></thead>
          <tbody>{Object.entries(PAYMENT_KIND).map(([k, v]) => <tr key={k}><td>{v}</td><td className="num">{money(byKind[k])}</td></tr>)}</tbody>
        </table>
        <table className="pr-table">
          <thead><tr><th>{t("المصروفات حسب البند")}</th><th>{t("المبلغ")}</th></tr></thead>
          <tbody>{Object.entries(EXPENSE_CATEGORY).map(([k, v]) => <tr key={k}><td>{v}</td><td className="num">{money(byCat[k])}</td></tr>)}</tbody>
        </table>
      </div>

      <h2>{t("الطلاب (")}{students.length})</h2>
      <table className="pr-table">
        <thead>
          <tr><th>#</th><th>{t("الاسم")}</th><th>{t("اسم المستخدم")}</th><th>{t("الهاتف")}</th><th>{t("الفئة")}</th><th>{t("الحالة")}</th><th>{t("الحصص")}</th><th>{t("ينتهي الاشتراك")}</th>
            <th>{t("دفع في الفترة")}</th><th>{t("مجموع ما دفع")}</th></tr>
        </thead>
        <tbody>
          {students.map((s, i) => (
            <tr key={s.id}>
              <td className="num">{i + 1}</td><td>{s.full_name}</td><td dir="ltr">{s.username}</td><td dir="ltr">{s.phone ?? ""}</td>
              <td>{catLabel(s.category)}</td><td>{s.active ? STATUS_LABEL[s.status] : t("موقوف")}</td>
              <td className="num">{s.progress ? `${s.progress.used} / ${s.progress.total}` : ""}</td><td>{s.sub ? fmtDate(s.endsOn) : ""}</td><td className="num">{money(s.paid)}</td><td className="num">{money(s.paidAll)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>{t("الدفعات (")}{payments.length})</h2>
      <table className="pr-table">
        <thead><tr><th>{t("التاريخ")}</th><th>{t("الاسم")}</th><th>{t("النوع")}</th><th>{t("التفاصيل")}</th><th>{t("المبلغ")}</th></tr></thead>
        <tbody>
          {payments.map((p) => (
            <tr key={p.id}>
              <td>{fmtDate(p.paid_on)}</td><td>{nameOf(p)}</td><td>{PAYMENT_KIND[p.kind]}</td>
              <td>{[prodName(p.product_id) && `${prodName(p.product_id)}${p.quantity > 1 ? ` ×${p.quantity}` : ""}`, p.note && t(p.note)].filter(Boolean).join(t("، "))}</td>
              <td className="num">{money(p.amount)}</td>
            </tr>
          ))}
          <tr className="pr-total"><td colSpan={4}>{t("المجموع")}</td><td className="num">{money(income)}</td></tr>
        </tbody>
      </table>

      <h2>{t("المصروفات (")}{expenses.length})</h2>
      <table className="pr-table">
        <thead><tr><th>{t("التاريخ")}</th><th>{t("البند")}</th><th>{t("ملاحظة")}</th><th>{t("المبلغ")}</th></tr></thead>
        <tbody>
          {expenses.map((x) => (
            <tr key={x.id}><td>{fmtDate(x.spent_on)}</td><td>{EXPENSE_CATEGORY[x.category]}</td><td>{x.note ?? ""}</td><td className="num">{money(x.amount)}</td></tr>
          ))}
          <tr className="pr-total"><td colSpan={3}>{t("المجموع")}</td><td className="num">{money(spent)}</td></tr>
        </tbody>
      </table>
    </div>
  );
}
