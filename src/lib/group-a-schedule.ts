import type { WeeklyScheduleItem, WeeklySessionType } from "@/types/uniflow";

export const UNIVERSITY_WEEK_DAYS: { value: number; label: string; short: string }[] = [
  { value: 6, label: "السبت", short: "سبت" },
  { value: 0, label: "الأحد", short: "أحد" },
  { value: 1, label: "الإثنين", short: "إثنين" },
  { value: 2, label: "الثلاثاء", short: "ثلاثاء" },
  { value: 3, label: "الأربعاء", short: "أربعاء" },
  { value: 4, label: "الخميس", short: "خميس" },
  { value: 5, label: "الجمعة", short: "جمعة" },
];

export const SESSION_TYPE_STYLES: Record<
  WeeklySessionType,
  { badge: string; accent: string }
> = {
  نظري: {
    badge: "bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 border-indigo-500/30",
    accent: "#6366F1",
  },
  عملي: {
    badge: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30",
    accent: "#10B981",
  },
  تمارين: {
    badge: "bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30",
    accent: "#F59E0B",
  },
  نشاط: {
    badge: "bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30",
    accent: "#8B5CF6",
  },
};

export type NewWeeklyScheduleInput = Omit<
  WeeklyScheduleItem,
  "id" | "created_at" | "updated_at" | "user_id"
>;

export const GROUP_A_DEFAULT_SCHEDULE: NewWeeklyScheduleInput[] = [
  {
    day_of_week: 6,
    start_time: "08:00",
    end_time: "10:00",
    subject_name: "تصميم الويب",
    session_type: "نظري",
    room: "BOY ق 504",
    lecturer: "أ. محمد الحكيم",
    notes: "",
  },
  {
    day_of_week: 6,
    start_time: "12:00",
    end_time: "14:00",
    subject_name: "التصميم المنطقي الرقمي",
    session_type: "عملي",
    room: "معمل التصميم الرقمي ق طيبة",
    lecturer: "أ. آثار العبسي",
    notes: "",
  },
  {
    day_of_week: 0,
    start_time: "08:00",
    end_time: "10:00",
    subject_name: "الإحصاء والاحتمالات",
    session_type: "تمارين",
    room: "BOY معمل 201 ق طيبة",
    lecturer: "أ. آلاء مريط",
    notes: "",
  },
  {
    day_of_week: 0,
    start_time: "10:00",
    end_time: "12:00",
    subject_name: "الرياضيات (2)",
    session_type: "نظري",
    room: "BOY ق 505",
    lecturer: "د. رفعت الأثوري",
    notes: "",
  },
  {
    day_of_week: 0,
    start_time: "12:00",
    end_time: "14:00",
    subject_name: "مهارات اللغة العربية (2)",
    session_type: "نظري",
    room: "BOY ق الشهيد أبو طالب",
    lecturer: "أ. محمود الفضلي",
    notes: "",
  },
  {
    day_of_week: 1,
    start_time: "08:00",
    end_time: "10:00",
    subject_name: "التصميم المنطقي الرقمي",
    session_type: "نظري",
    room: "BOY ق الشهيد أبو طالب",
    lecturer: "د. وليد شاهر",
    notes: "",
  },
  {
    day_of_week: 1,
    start_time: "12:00",
    end_time: "14:00",
    subject_name: "مهارات اللغة الإنجليزية (2)",
    session_type: "نظري",
    room: "BOY ق الشهيد أبو طالب",
    lecturer: "أ. عاصم المرحاحي",
    notes: "",
  },
  {
    day_of_week: 2,
    start_time: "08:00",
    end_time: "10:00",
    subject_name: "تصميم الويب",
    session_type: "عملي",
    room: "BOY معمل 301",
    lecturer: "أ. محمد الحكيم",
    notes: "",
  },
  {
    day_of_week: 2,
    start_time: "10:00",
    end_time: "12:00",
    subject_name: "النشاط الطلابي",
    session_type: "نشاط",
    room: "—",
    lecturer: "—",
    notes: "",
  },
  {
    day_of_week: 2,
    start_time: "12:00",
    end_time: "14:00",
    subject_name: "الإحصاء والاحتمالات",
    session_type: "نظري",
    room: "BOY ق 507 مدني",
    lecturer: "د. عبدالعزيز سابع",
    notes: "",
  },
  {
    day_of_week: 3,
    start_time: "08:00",
    end_time: "11:00",
    subject_name: "أساسيات تقنية المعلومات",
    session_type: "نظري",
    room: "BOY ق 508",
    lecturer: "أ.م.د. عبداللطيف غلاب",
    notes: "",
  },
  {
    day_of_week: 3,
    start_time: "12:00",
    end_time: "14:00",
    subject_name: "برمجة الحاسوب (2)",
    session_type: "عملي",
    room: "BOY معمل مركز الحاسوب",
    lecturer: "أ. مروان",
    notes: "",
  },
  {
    day_of_week: 4,
    start_time: "10:00",
    end_time: "12:00",
    subject_name: "برمجة الحاسوب (2)",
    session_type: "نظري",
    room: "BOY ق 504",
    lecturer: "أ. محمد السوطي",
    notes: "",
  },
  {
    day_of_week: 4,
    start_time: "12:00",
    end_time: "14:00",
    subject_name: "الرياضيات (2)",
    session_type: "تمارين",
    room: "BOY ق 505",
    lecturer: "د. رفعت الأثوري",
    notes: "",
  },
];

export function scheduleSignature(item: {
  day_of_week: number;
  start_time: string;
  end_time: string;
  subject_name: string;
}): string {
  const start = item.start_time.slice(0, 5);
  const end = item.end_time.slice(0, 5);
  return `${item.day_of_week}|${start}|${end}|${item.subject_name.trim()}`;
}
