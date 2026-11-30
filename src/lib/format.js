import { isEn, t } from "./i18n";

// Wraps a list or label map so every read returns the text in the current language.
// Lets pages keep writing WEEKDAYS[d] or Object.entries(PAYMENT_KIND) unchanged.
const localized = (target) => new Proxy(target, {
  get: (obj, k) => (typeof obj[k] === "string" ? t(obj[k]) : obj[k]),
  getOwnPropertyDescriptor: (obj, k) => {
    const d = Reflect.getOwnPropertyDescriptor(obj, k);
    return d && typeof d.value === "string" ? { ...d, value: t(d.value) } : d;
  },
});

// Weekday 0 = Sunday, matching Postgres classes.weekday and JS Date.getDay().
export const WEEKDAYS = localized(["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"]);

export const time12 = (t) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const suffix = isEn() ? (h < 12 ? "AM" : "PM") : (h < 12 ? "ص" : "م");
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(m).padStart(2, "0")} ${suffix}`;
};

// Date formats follow the current language (Arabic, or British-style English: 30 November 2026).
const locale = () => (isEn() ? "en-GB" : "ar");
const fmt = (opts) => (d) => (d ? new Intl.DateTimeFormat(locale(), opts).format(new Date(d)) : "");
export const fmtDate = fmt({ day: "numeric", month: "long", year: "numeric" });
export const fmtDateTime = fmt({ day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const addDaysISO = (iso, n) => {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// Days left including today. A subscription ending today has 1 day left; ended yesterday = 0.
export const daysLeft = (endISO) => {
  const end = new Date(endISO + "T00:00:00");
  const today = new Date(todayISO() + "T00:00:00");
  return Math.max(0, Math.round((end - today) / 86400000) + 1);
};

// Current subscription = the one covering today with the latest end date; else the most recent one.
export const currentSubscription = (subs) => {
  const t = todayISO();
  const covering = subs.filter((s) => s.start_date <= t && s.end_date >= t)
    .sort((a, b) => b.end_date.localeCompare(a.end_date));
  if (covering.length) return { sub: covering[0], status: daysLeft(covering[0].end_date) <= 7 ? "soon" : "active" };
  const upcoming = subs.filter((s) => s.start_date > t).sort((a, b) => a.start_date.localeCompare(b.start_date));
  if (upcoming.length) return { sub: upcoming[0], status: "upcoming" };
  const past = [...subs].sort((a, b) => b.end_date.localeCompare(a.end_date));
  return { sub: past[0] ?? null, status: past.length ? "expired" : "none" };
};

// Arabic counted noun for days: 1 يوم, 2 يومان, 3-10 أيام, 11+ يوماً.
export const dayWord = (n) => (isEn() ? `${n} ${n === 1 ? "day" : "days"}`
  : n === 1 ? "يوم واحد" : n === 2 ? "يومان" : n <= 10 ? `${n} أيام` : `${n} يوماً`);

// Arabic counted noun for sessions: 1 حصة واحدة, 2 حصتان, 3-10 حصص, 11+ حصة.
export const sessionsWord = (n) => (isEn() ? `${n} ${n === 1 ? "session" : "sessions"}`
  : n === 1 ? "حصة واحدة" : n === 2 ? "حصتان" : n <= 10 ? `${n} حصص` : `${n} حصة`);
export const studentsWord = (n) => (isEn() ? `${n} ${n === 1 ? "student" : "students"}`
  : `${n} ${n === 1 ? "طالب" : n === 2 ? "طالبان" : n <= 10 ? "طلاب" : "طالباً"}`);
export const ABSENCE_RULE = "الاشتراك صالح لمدة شهر، والحصة التي يتم الغياب عنها تُحتسب من الباقة.";

export const STATUS_LABEL = localized({
  active: "فعّال", soon: "ينتهي قريباً", upcoming: "يبدأ قريباً", expired: "منتهي", none: "لا يوجد اشتراك",
});

// Shekels, whole numbers without decimals, halves shown as .5
export const money = (n) => `${Number(n || 0).toLocaleString("en", { maximumFractionDigits: 2 })} ₪`;
export const PAYMENT_KIND = localized({ subscription: "اشتراك", clothing: "ملابس (بكجات)", product: "معدات ومنتجات", other: "أخرى" });
export const EXPENSE_CATEGORY = localized({
  rent: "إيجار", electricity: "كهرباء", water: "مياه", staff: "رواتب موظفين", coaches: "رواتب مدربين", equipment: "معدات وصيانة", other: "أخرى",
});

// Package names are stored in Arabic in the database; English names are looked up by the package key.
const CATEGORY_EN = {
  mma: "MMA, youth (15 and over)", kickboxing: "Kickboxing, youth (15 and over)",
  kids: "Boys and children (under 15)", women: "Ladies", youth: "Youth (15 and over)",
};
export const catName = (c) => (c ? (isEn() ? CATEGORY_EN[c.key] ?? c.label : c.label) : "");
// First and last day of a "YYYY-MM" month, as ISO dates.
export const monthRange = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return [`${ym}-01`, `${ym}-${String(last).padStart(2, "0")}`];
};
export const fmtMonth = (ym) => fmt({ month: "long", year: "numeric" })(ym + "-01T00:00:00");

export const ERRORS = {
  invalid_amount: "أدخل مبلغاً أكبر من صفر.",
  invalid_username: "اسم المستخدم يجب أن يكون 3 إلى 32 حرفاً إنجليزياً صغيراً أو أرقاماً أو _ أو .",
  weak_password: "كلمة المرور يجب أن تكون 8 أحرف على الأقل.",
  invalid_name: "أدخل الاسم الكامل.",
  username_taken: "اسم المستخدم مستخدم من قبل. اختر اسماً آخر.",
  cannot_deactivate_self: "لا يمكنك إيقاف حسابك.",
  cannot_delete_self: "لا يمكنك حذف حسابك.",
  only_students: "يمكن حذف حسابات الطلاب فقط.",
  not_found: "الحساب غير موجود. ربما حُذف من قبل.",
  forbidden: "هذه العملية للمدير فقط.",
  unauthorized: "انتهت الجلسة. سجّل الدخول من جديد.",
  server_misconfigured: "إعدادات الخادم غير مكتملة. تواصل مع المسؤول التقني.",
};
// Known codes get a sentence in the current language; the technical detail (if any) is appended so problems can be diagnosed.
export const errText = (e) => {
  const base = ERRORS[e?.message] ? t(ERRORS[e.message]) : e?.message ?? t("حدث خطأ غير متوقع.");
  return e?.detail ? `${base} (${e.detail})` : base;
};
