import { generateId } from "./utils";
import type {
  Announcement,
  Assignment,
  Course,
  CourseGrade,
  Exam,
  Lecture,
  Note,
  Resource,
  StudySession,
} from "@/types/uniflow";

export function createSampleDataset(userId?: string) {
  const now = new Date();
  const isoNow = now.toISOString();

  const hoursFromNow = (h: number) =>
    new Date(now.getTime() + h * 60 * 60 * 1000).toISOString();

  const daysAgo = (d: number) =>
    new Date(now.getTime() - d * 24 * 60 * 60 * 1000).toISOString();

  const course1Id = generateId();
  const course2Id = generateId();
  const course3Id = generateId();

  const courses: Course[] = [
    {
      id: course1Id,
      user_id: userId,
      name: "هياكل البيانات والخوارزميات",
      code: "CS204",
      instructor: "د. أحمد المنصور",
      color: "#6366F1",
      credit_hours: 3,
      created_at: isoNow,
    },
    {
      id: course2Id,
      user_id: userId,
      name: "الجبر الخطي والتحليل العددي",
      code: "MATH201",
      instructor: "د. سارة العتيبي",
      color: "#10B981",
      credit_hours: 3,
      created_at: isoNow,
    },
    {
      id: course3Id,
      user_id: userId,
      name: "هندسة البرمجيات الحديثة",
      code: "SE301",
      instructor: "د. خالد الزهراني",
      color: "#F59E0B",
      credit_hours: 3,
      created_at: isoNow,
    },
  ];

  const today = now.getDay();
  const nextDay = (today + 1) % 7;
  const twoDaysLater = (today + 2) % 7;

  const lectures: Lecture[] = [
    {
      id: generateId(),
      user_id: userId,
      course_id: course1Id,
      title: "أشجار البحث الثنائية والمتوازنة (AVL)",
      day_of_week: today,
      start_time: "21:00",
      end_time: "22:30",
      location: "مبنى الحاسب - قاعة 204",
      lecture_type: "lecture",
      created_at: isoNow,
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course2Id,
      title: "القيم الذاتية والمتجهات الذاتية",
      day_of_week: nextDay,
      start_time: "10:00",
      end_time: "11:30",
      location: "مدرج العلوم 1",
      lecture_type: "lecture",
      created_at: isoNow,
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course3Id,
      title: "تطبيق معمارية Clean Architecture",
      day_of_week: nextDay,
      start_time: "13:00",
      end_time: "14:30",
      location: "معمل الهندسة B3",
      lecture_type: "lab",
      created_at: isoNow,
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course1Id,
      title: "تطبيق عملي: خوارزمية Dijkstra",
      day_of_week: twoDaysLater,
      start_time: "09:00",
      end_time: "10:30",
      location: "أونلاين - Zoom",
      lecture_type: "section",
      created_at: isoNow,
    },
  ];

  const assignments: Assignment[] = [
    {
      id: generateId(),
      user_id: userId,
      course_id: course1Id,
      title: "برمجة شجرة AVL وحساب التعقيد الزمني",
      description: "تنفيذ عمليات الإدراج والدوران مع اختبار الأداء على 10,000 عنصر.",
      due_date: hoursFromNow(18),
      status: "in_progress",
      priority: "urgent",
      created_at: isoNow,
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course2Id,
      title: "ورقة تمارين تحليل المصفوفات (Sheet 4)",
      description: "حل المسائل من 1 إلى 8 وتوضيح خطوات إيجاد القيم الذاتية.",
      due_date: hoursFromNow(38),
      status: "pending",
      priority: "urgent",
      created_at: isoNow,
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course3Id,
      title: "تسليم مخطط حالات الاستخدام (Use Case Diagram)",
      description: "إعداد مخطط UML متكامل لمشروع التخرج المبدئي.",
      due_date: hoursFromNow(-10), // متأخر تلقائياً
      status: "pending",
      priority: "medium",
      created_at: daysAgo(4),
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course1Id,
      title: "واجب القوائم المترابطة والمكدسات",
      description: "تنفيذ Stack و Queue باستخدام المؤشرات.",
      due_date: daysAgo(2),
      status: "completed",
      priority: "normal",
      completed_at: daysAgo(3),
      created_at: daysAgo(7),
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course3Id,
      title: "مراجعة متطلبات الأداء غير الوظيفية",
      description: "توثيق معايير الأمان والاستجابة في مستند SRS.",
      due_date: hoursFromNow(120),
      status: "pending",
      priority: "normal",
      created_at: isoNow,
    },
  ];

  const notes: Note[] = [
    {
      id: generateId(),
      user_id: userId,
      course_id: course1Id,
      lecture_id: lectures[0].id,
      title: "ملخص تعقيد خوارزميات الفرز والأشجار",
      content: `# ملخص أشجار البحث المتوازنة (AVL)

تضمن شجرة **AVL** بقاء فرق الارتفاع بين الفرع الأيمن والأيسر لا يتجاوز $1$:

$$|h(L) - h(R)| \\le 1$$

وبذلك يكون التعقيد الزمني للبحث والإدراج والحذف في أسوأ الحالات:

$$T(n) = O(\\log n)$$

\`\`\`typescript
interface TreeNode<T> {
  value: T;
  height: number;
  left: TreeNode<T> | null;
  right: TreeNode<T> | null;
}

function getBalance<T>(node: TreeNode<T> | null): number {
  if (!node) return 0;
  const lh = node.left?.height ?? 0;
  const rh = node.right?.height ?? 0;
  return lh - rh;
}
\`\`\`

> **ملاحظة مهمة للامتحان:** تذكّر حالات الدوران الأربع: \`LL\`, \`RR\`, \`LR\`, \`RL\`.`,
      created_at: isoNow,
      updated_at: isoNow,
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course2Id,
      lecture_id: lectures[1].id,
      title: "معادلة القيم الذاتية والمحددات",
      content: `# حساب القيم الذاتية (Eigenvalues)

لإيجاد القيم الذاتية $\\lambda$ لمصفوفة مربعة $A$، نحل المعادلة المميزة:

$$\\det(A - \\lambda I) = 0$$

- إذا كانت المصفوفة مثلثية، فإن القيم الذاتية هي عناصر القطر الرئيسي مباشرة.
- مجموع القيم الذاتية يساوي أثر المصفوفة $\\text{tr}(A) = \\sum_{i=1}^{n} a_{ii}$.`,
      created_at: isoNow,
      updated_at: isoNow,
    },
  ];

  const resources: Resource[] = [
    {
      id: generateId(),
      user_id: userId,
      course_id: course1Id,
      title: "ملخص خوارزميات الأشجار والرسوم البيانية",
      category: "summary",
      source_type: "link",
      is_official: true,
      external_url: "https://visualgo.net/en/bst",
      created_at: isoNow,
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course2Id,
      title: "سلسلة الجبر الخطي المرئية - 3Blue1Brown",
      category: "slides",
      source_type: "link",
      is_official: true,
      external_url: "https://www.youtube.com/watch?v=fNk_zzaMoSs",
      created_at: isoNow,
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course3Id,
      title: "نموذج امتحان منتصف الفصل - هندسة البرمجيات",
      category: "past_exam",
      source_type: "gdrive",
      is_official: false,
      external_url: "https://drive.google.com/",
      created_at: isoNow,
    },
  ];

  const study_sessions: StudySession[] = [
    {
      id: generateId(),
      user_id: userId,
      course_id: course1Id,
      assignment_id: assignments[0].id,
      duration_minutes: 50,
      session_type: "pomodoro",
      started_at: daysAgo(1),
      ended_at: daysAgo(1),
      created_at: daysAgo(1),
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course2Id,
      duration_minutes: 25,
      session_type: "pomodoro",
      started_at: daysAgo(2),
      ended_at: daysAgo(2),
      created_at: daysAgo(2),
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course3Id,
      duration_minutes: 45,
      session_type: "custom",
      started_at: isoNow,
      ended_at: isoNow,
      created_at: isoNow,
    },
  ];

  const course_grades: CourseGrade[] = [
    {
      id: generateId(),
      user_id: userId,
      course_id: course1Id,
      coursework_max: 20,
      midterm_max: 20,
      lab_max: 10,
      final_max: 50,
      coursework_score: 18,
      midterm_score: 17.5,
      lab_score: 9,
      final_score: null,
      created_at: isoNow,
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course2Id,
      coursework_max: 20,
      midterm_max: 25,
      lab_max: 5,
      final_max: 50,
      coursework_score: 19,
      midterm_score: 23,
      lab_score: 5,
      final_score: 46,
      created_at: isoNow,
    },
    {
      id: generateId(),
      user_id: userId,
      course_id: course3Id,
      coursework_max: 25,
      midterm_max: 20,
      lab_max: 15,
      final_max: 40,
      coursework_score: 21,
      midterm_score: 16,
      lab_score: 13,
      final_score: null,
      created_at: isoNow,
    },
  ];

  const daysFromNow = (d: number, hour = 9) => {
    const dt = new Date(now.getTime() + d * 24 * 60 * 60 * 1000);
    dt.setHours(hour, 0, 0, 0);
    return dt.toISOString();
  };

  const announcements: Announcement[] = [
    {
      id: generateId(),
      title: "تنبيه مهم: تقديم موعد معمل البرمجة للمجموعة A",
      content:
        "تُعقد جلسة العملي القادمة في معمل مركز الحاسوب الساعة 12:00 ظهراً بدلاً من 12:30 مع إحضار التكليف العملي.",
      priority: "urgent",
      target_group: "A",
      course_id: course1Id,
      is_pinned: true,
      expires_at: daysFromNow(14, 23),
      created_by: userId,
      created_at: isoNow,
    },
    {
      id: generateId(),
      title: "رفع ملخصات وملفات الفصل الثاني على المكتبة",
      content:
        "تم تحديث مجلدات Google Drive الرسمية لجميع المواد الثماني؛ يمكنك تصفحها الآن وحفظها للعمل بدون إنترنت.",
      priority: "important",
      target_group: "all",
      course_id: null,
      is_pinned: false,
      expires_at: daysFromNow(30, 23),
      created_by: userId,
      created_at: daysAgo(1),
    },
  ];

  const exams: Exam[] = [
    {
      id: generateId(),
      course_id: course1Id,
      title: "الاختبار العملي الأول - التراكيب والبرمجة",
      exam_type: "practical",
      exam_date: daysFromNow(2, 10),
      location: "معمل مركز الحاسوب",
      target_group: "all",
      notes: "يشمل المصفوفات والدوال وتمرير المؤشرات.",
      created_at: isoNow,
    },
    {
      id: generateId(),
      course_id: course2Id,
      title: "الاختبار النصفي - الجبر والرياضيات (2)",
      exam_type: "midterm",
      exam_date: daysFromNow(5, 9),
      location: "قاعة 505",
      target_group: "all",
      notes: "مراجعة الفصل الأول والثاني.",
      created_at: isoNow,
    },
    {
      id: generateId(),
      course_id: course3Id,
      title: "الاختبار النهائي - هندسة البرمجيات",
      exam_type: "final",
      exam_date: daysFromNow(14, 9),
      location: "القاعة الكبرى",
      target_group: "all",
      notes: "",
      created_at: isoNow,
    },
  ];

  return {
    courses,
    lectures,
    assignments,
    resources,
    notes,
    study_sessions,
    course_grades,
    announcements,
    exams,
  };
}
