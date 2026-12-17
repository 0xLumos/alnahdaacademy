import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import logo from "../assets/logo.jpg";
import { SITE } from "../content";
import { PAYMENT_KIND, catName, fmtDate, money, sessionsWord } from "../lib/format";
import { getLang, t } from "../lib/i18n";
import { Modal } from "./ui";

// Local mobile number -> international digits for a WhatsApp link (059/056 are +970, other 05x +972).
const waNumber = (phone) => {
  const d = String(phone ?? "").replace(/\D/g, "");
  if (/^(970|972)\d{9}$/.test(d)) return d;
  if (/^05\d{8}$/.test(d)) return (/^05[69]/.test(d) ? "970" : "972") + d.slice(1);
  return "";
};

// Everything a receipt shows, worked out once so the screen, the printout and the shared text agree.
// ctx: { studentName, subs, sched, products, cats }
export function receiptLines(p, ctx) {
  const sub = p.subscription_id ? ctx.subs?.find((s) => s.id === p.subscription_id) : null;
  const product = p.product_id ? ctx.products?.find((x) => x.id === p.product_id) : null;
  const cat = sub?.category ? ctx.cats?.find((c) => c.key === sub.category) : null;
  const catLabel = cat ? catName(cat) : "";
  const detail = sub ? [t(sub.plan), catLabel].filter(Boolean).join(t("، "))
    : product ? `${product.name}${p.quantity > 1 ? ` × ${p.quantity}` : ""}`
    : p.note ? t(p.note) : "";
  return {
    no: p.receipt_no ?? null,
    date: fmtDate(p.paid_on),
    name: ctx.studentName ?? p.payer_name ?? "",
    kind: PAYMENT_KIND[p.kind],
    detail,
    // The full period as recorded (a 30-day month), with the number of sessions it covers.
    from: sub ? fmtDate(sub.start_date) : null,
    to: sub ? fmtDate(sub.end_date) : null,
    sessions: sub?.sessions_total ? sessionsWord(sub.sessions_total) : null,
    amount: money(p.amount),
  };
}

const asText = (r) => [
  t("أكاديمية النهضة الرياضية"),
  r.no ? t("إيصال قبض رقم {no}", { no: r.no }) : t("إيصال قبض"),
  `${t("التاريخ")}: ${r.date}`,
  r.name && `${t("استلمنا من")}: ${r.name}`,
  `${t("مقابل")}: ${[r.kind, r.detail].filter(Boolean).join(t("، "))}`,
  r.from && `${t("مدة الاشتراك")}: ${t("من {from} إلى {to}", { from: r.from, to: r.to })}`,
  r.sessions && `${t("عدد الحصص")}: ${t("{n} خلال هذه المدة", { n: r.sessions })}`,
  `${t("المبلغ المدفوع نقداً")}: ${r.amount}`,
].filter(Boolean).join("\n");

function Sheet({ r }) {
  return (
    <div className="receipt">
      <header className="receipt-head">
        <img src={logo} alt="" width="56" height="56" />
        <div>
          <b>{t("أكاديمية النهضة الرياضية")}</b>
          <span>{SITE.address}</span>
          <span dir="ltr">{SITE.phones.join("  ·  ")}</span>
        </div>
      </header>
      <div className="receipt-title">
        <b>{t("إيصال قبض")}</b>
        <span>{r.no ? t("رقم {no}", { no: r.no }) : ""}</span>
      </div>
      <dl className="receipt-rows">
        <div><dt>{t("التاريخ")}</dt><dd>{r.date}</dd></div>
        {r.name && <div><dt>{t("استلمنا من")}</dt><dd>{r.name}</dd></div>}
        <div><dt>{t("مقابل")}</dt><dd>{r.kind}{r.detail && <small>{r.detail}</small>}</dd></div>
        {r.from && <div><dt>{t("مدة الاشتراك")}</dt><dd>{t("من {from} إلى {to}", { from: r.from, to: r.to })}</dd></div>}
        {r.sessions && <div><dt>{t("عدد الحصص")}</dt><dd>{t("{n} خلال هذه المدة", { n: r.sessions })}</dd></div>}
      </dl>
      <div className="receipt-total"><span>{t("المبلغ المدفوع نقداً")}</span><b className="num">{r.amount}</b></div>
      <p className="receipt-foot">{t("شكراً لكم. يُحتفظ بهذا الإيصال كإثبات للدفع.")}</p>
    </div>
  );
}

// phone: when given (admin), the share button opens WhatsApp to that number.
export default function ReceiptModal({ payment, ctx, phone, onClose }) {
  const r = receiptLines(payment, ctx);
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const done = () => { setPrinting(false); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    const timer = setTimeout(() => window.print(), 300); // let the logo and fonts settle
    return () => clearTimeout(timer);
  }, [printing]);

  const wa = waNumber(phone);
  async function share() {
    const text = asText(r);
    if (wa) { window.open(`https://wa.me/${wa}?text=${encodeURIComponent(text)}`, "_blank", "noopener"); return; }
    if (navigator.share) { try { await navigator.share({ text }); } catch { /* cancelled */ } return; }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  }

  return (
    <Modal title={t("إيصال قبض")} onClose={onClose}>
      <Sheet r={r} />
      <div className="row-end receipt-actions">
        <button type="button" className="btn btn-ghost" onClick={share}>{wa ? t("إرسال عبر واتساب") : t("مشاركة")}</button>
        <button type="button" className="btn btn-red" onClick={() => setPrinting(true)}>{t("طباعة / حفظ PDF")}</button>
      </div>
      {printing && createPortal(
        <div className="print-report print-receipt" dir={getLang() === "en" ? "ltr" : "rtl"} lang={getLang()}><Sheet r={r} /></div>,
        document.body)}
    </Modal>
  );
}
