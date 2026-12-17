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
// The academy's clock. Every "today", "now" and displayed time uses it, so the site shows the same
// dates on a phone in Palestine and on a computer abroad.
export const GYM_TZ = "Asia/Hebron";
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
// A stored date such as 2026-12-17 is a calendar day, not a moment: it is formatted as written,
// never shifted by the device's time zone. Timestamps are shown in the academy's time.
const fmt = (opts) => (d) => {
  if (!d) return "";
  const day = typeof d === "string" && DATE_ONLY.test(d);
  return new Intl.DateTimeFormat(locale(), { ...opts, timeZone: day ? "UTC" : GYM_TZ }).format(new Date(day ? d + "T00:00:00Z" : d));
};

// Date, weekday (0 = Sunday) and minutes since midnight at the academy right now.
export const gymNow = () => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: GYM_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const iso = `${parts.year}-${parts.month}-${parts.day}`;
  return { iso, weekday: new Date(iso + "T00:00:00Z").getUTCDay(), minutes: Number(parts.hour) * 60 + Number(parts.minute) };
};
export const fmtDate = fmt({ day: "numeric", month: "long", year: "numeric" });
export const fmtDateTime = fmt({ day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const todayISO = () => gymNow().iso;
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

// Which weekly classes count against a subscription. A schedule is { own, all, category }:
//  - own: the classes the student is enrolled in. When there is at least one active one, those count.
//  - otherwise every active class of the subscription's group counts (all = every class,
//    category = the student's group, used when the subscription itself has none).
// So sessions are deducted whether or not the student was enrolled in classes by hand.
export const scheduleOf = (sub, sched) => {
  const active = (list) => (list ?? []).filter((c) => c.active !== false);
  const own = active(sched?.own);
  if (own.length) return own;
  const cat = sub?.category ?? sched?.category;
  return cat ? active(sched?.all).filter((c) => c.category === cat) : [];
};

// Session count of one subscription. Every scheduled class from the start date counts, attended or
// not. Returns null when it cannot be counted (no allowance stored, or no class to count).
// lastDate is the day of the final session when the allowance runs out before the end date.
// scheduled is how many sessions fit between the two dates (at most total), lastSession the day of the last of them.
export const sessionProgress = (sub, sched) => {
  const total = sub?.sessions_total;
  const classes = scheduleOf(sub, sched).sort((a, b) => a.start_time.localeCompare(b.start_time));
  if (!total || !classes.length) return null;
  const today = todayISO();
  const nowMin = gymNow().minutes;
  let used = 0, counted = 0, lastDate = null;
  for (let iso = sub.start_date; iso <= sub.end_date && counted < total; iso = addDaysISO(iso, 1)) {
    const wd = new Date(iso + "T00:00:00").getDay();
    for (const c of classes) {
      if (c.weekday !== wd || counted >= total) continue;
      counted++; lastDate = iso;
      const [h, m] = c.start_time.split(":").map(Number);
      if (iso < today || (iso === today && h * 60 + m <= nowMin)) used++;
    }
  }
  return { total, used, left: total - used, done: used >= total, lastDate: counted >= total ? lastDate : null,
    scheduled: counted, lastSession: lastDate };
};

// Returns a function giving each student's schedule (see scheduleOf).
export const schedules = (enrollments, classes) => {
  const byId = new Map(classes.map((c) => [c.id, c]));
  const own = new Map();
  for (const e of enrollments) {
    const c = byId.get(e.class_id);
    if (c) own.set(e.student_id, [...(own.get(e.student_id) ?? []), c]);
  }
  return (student) => ({ own: own.get(student.id) ?? [], all: classes, category: student.category });
};

// Current subscription = the one covering today that still has sessions left (latest end date first);
// else an upcoming one; else one whose sessions are used up ("used"); else the most recent past one.
// `classes` = the student's enrolled classes. endsOn = the day it really ends: the last session's day
// when the allowance runs out first, otherwise the end date.
export const currentSubscription = (subs, sched) => {
  const t = todayISO();
  const withProgress = (sub, status) => {
    const progress = sessionProgress(sub, sched);
    return { sub, status, progress, endsOn: progress?.lastDate ?? sub.end_date };
  };
  const covering = subs.filter((s) => s.start_date <= t && s.end_date >= t)
    .sort((a, b) => b.end_date.localeCompare(a.end_date));
  const live = covering.find((s) => !sessionProgress(s, sched)?.done);
  if (live) {
    const r = withProgress(live, "active");
    if (daysLeft(r.endsOn) <= 7 || (r.progress && r.progress.left <= 2)) r.status = "soon";
    return r;
  }
  const upcoming = subs.filter((s) => s.start_date > t).sort((a, b) => a.start_date.localeCompare(b.start_date));
  if (upcoming.length) return withProgress(upcoming[0], "upcoming");
  if (covering.length) return withProgress(covering[0], "used");
  const past = [...subs].sort((a, b) => b.end_date.localeCompare(a.end_date));
  return past.length ? withProgress(past[0], "expired") : { sub: null, status: "none", progress: null, endsOn: null };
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
  active: "فعّال", soon: "ينتهي قريباً", upcoming: "يبدأ قريباً", expired: "منتهي", used: "انتهت الحصص", none: "لا يوجد اشتراك",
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
export const fmtMonth = (ym) => fmt({ month: "long", year: "numeric" })(ym + "-01");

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
