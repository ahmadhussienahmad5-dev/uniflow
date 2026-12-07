import type { Course } from "@/types/uniflow";

export type SeedCourseInput = Omit<Course, "id" | "created_at" | "updated_at" | "user_id">;

export const SEMESTER_8_COURSES: SeedCourseInput[] = [
  {
    name: "تصميم الويب",
    code: "WEB101",
    instructor: "أ. محمد الحكيم",
    color: "#1E40AF",
    credit_hours: 3,
    drive_folder_url: "",
  },
  {
    name: "التصميم المنطقي الرقمي",
    code: "DLD102",
    instructor: "د. وليد شاهر (العملي: أ. آثار العبسي)",
    color: "#0284C7",
    credit_hours: 3,
    drive_folder_url: "",
  },
  {
    name: "برمجة الحاسوب (2)",
    code: "CS102",
    instructor: "أ. محمد السوطي (العملي: أ. مروان)",
    color: "#10B981",
    credit_hours: 3,
    drive_folder_url: "",
  },
  {
    name: "الإحصاء والاحتمالات",
    code: "STAT201",
    instructor: "د. عبدالعزيز سابع (التمارين: أ. آلاء مريط)",
    color: "#D97706",
    credit_hours: 3,
    drive_folder_url: "",
  },
  {
    name: "الرياضيات (2)",
    code: "MATH102",
    instructor: "د. رفعت الأثوري",
    color: "#0D9488",
    credit_hours: 3,
    drive_folder_url: "",
  },
  {
    name: "أساسيات تقنية المعلومات",
    code: "IT101",
    instructor: "أ.م.د. عبداللطيف غلاب",
    color: "#3B82F6",
    credit_hours: 3,
    drive_folder_url: "",
  },
  {
    name: "مهارات اللغة العربية (2)",
    code: "ARB102",
    instructor: "أ. محمود الفضلي",
    color: "#475569",
    credit_hours: 2,
    drive_folder_url: "",
  },
  {
    name: "مهارات اللغة الإنجليزية (2)",
    code: "ENG102",
    instructor: "أ. عاصم المرحاحي",
    color: "#DC2626",
    credit_hours: 2,
    drive_folder_url: "",
  },
];
