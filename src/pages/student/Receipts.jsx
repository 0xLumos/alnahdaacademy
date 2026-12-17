import { useState } from "react";
import * as api from "@api";
import { useAuth, useLoad } from "../../lib/auth";
import { fmtDate, money } from "../../lib/format";
import { ErrorNote, Loading, PageTitle } from "../../components/ui";
import ReceiptModal, { receiptLines } from "../../components/Receipt";
import { t } from "../../lib/i18n";

// The student's own receipts: one per cash payment recorded at the academy.
export default function Receipts() {
  const { me } = useAuth();
  const [open, setOpen] = useState(null);
  const { data, error, reload } = useLoad(async () => {
    const [payments, subs, classes, mine, products, cats] = await Promise.all([
      api.myPayments(), api.mySubscriptions(), api.listClasses(), api.myEnrolledClassIds(), api.listProducts(), api.listCategories(),
    ]);
    const sched = { own: classes.filter((c) => mine.includes(c.id)), all: classes, category: me?.category };
    return { payments, ctx: { studentName: me?.full_name, subs, sched, products, cats } };
  });

  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const total = data.payments.reduce((s, p) => s + Number(p.amount), 0);

  return (
    <div className="stack">
      <PageTitle>{t("الإيصالات")}</PageTitle>
      <p className="muted">{t("إيصال لكل دفعة سُجّلت في الأكاديمية. يمكنك عرضه ومشاركته مع ولي الأمر.")}</p>
      {data.payments.length === 0 ? <p className="muted">{t("لا توجد دفعات مسجلة.")}</p> : (
        <section className="panel">
          <div className="panel-head">
            <h2>{t("المدفوعات")}</h2>
            <span className="muted">{t("المجموع:")} <b className="num">{money(total)}</b></span>
          </div>
          <ul className="ledger">
            {data.payments.map((p) => {
              const r = receiptLines(p, data.ctx);
              return (
                <li key={p.id}>
                  <div><b>{r.kind}</b>{r.detail && <span className="muted">{r.detail}</span>}
                    <time className="muted">{fmtDate(p.paid_on)}{r.no ? `${t("، ")}${t("رقم {no}", { no: r.no })}` : ""}</time></div>
                  <b className="num">{r.amount}</b>
                  <button className="btn btn-ghost btn-sm" onClick={() => setOpen(p)}>{t("الإيصال")}</button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {open && <ReceiptModal payment={open} ctx={data.ctx} onClose={() => setOpen(null)} />}
    </div>
  );
}
