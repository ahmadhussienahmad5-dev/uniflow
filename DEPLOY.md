# دليل نشر تطبيق UniFlow على Vercel وربطه بـ Supabase

يشرح هذا الدليل خطوة بخطوة كيفية تجهيز قاعدة بيانات **Supabase** ونشر تطبيق **UniFlow** على منصة **Vercel** ليعمل بسلاسة على الجوال وكمبيوتر الويندوز كتطبيق مستقل (PWA).

---

## الخطوة 1: إعداد مشروع Supabase وتنفيذ `supabase/schema.sql`

1. سجّل الدخول إلى لوحة تحكم [Supabase](https://supabase.com/dashboard) وأنشئ مشروعاً جديداً (**New Project**).
2. بعد جاهزية المشروع، افتح **SQL Editor** من القائمة الجانبية واضغط **New query**.
3. انسخ كامل محتوى الملف `supabase/schema.sql` من مجلد المشروع، ثم الصقه في محرر SQL واضغط **Run**.
4. سيعمل السكربت تلقائياً على إنشاء:
   - **8 جداول محمية بسياسات RLS** (`auth.uid() = user_id` بحيث لا يرى البيانات إلا صاحب الحساب):
     1. `courses` (المواد الدراسية)
     2. `lectures` (المحاضرات الأسبوعية)
     3. `assignments` (التكاليف والمهام)
     4. `resources` (المراجع والملفات)
     5. `notes` (الملاحظات الذكية)
     6. `study_sessions` (جلسات المذاكرة والبومودورو)
     7. `course_grades` (الدرجات وتوزيع التقييمات)
     8. `ai_settings` (إعدادات مزوّد الذكاء الاصطناعي للمستخدم)
   - **حاوية تخزين خاصة (Storage Bucket)** باسم `resources` بحد أقصى 50 ميجابايت للملف، مع سياسات حماية تقصر الوصول على مجلد المستخدم الخاص (`<user_id>/...`).
5. للتحقق بعد التنفيذ:
   - افتح **Table Editor** وتأكد من ظهور الجداول الـ 8.
   - افتح **Storage** وتأكد من وجود Bucket باسم `resources` (غير عام / Private).
   - افتح **Authentication → Providers** وتأكد من تفعيل مزوّد **Email** (البريد الإلكتروني وكلمة المرور).

---

## الخطوة 2: استخراج متغيرات البيئة من Supabase

من لوحة تحكم مشروعك في Supabase:
1. انتقل إلى **Project Settings** (أيقونة الترس) ← **API** (أو **Data API** / **API Keys**).
2. انسخ القيمتين التاليتين:
   - **Project URL** ← يُستخدم في `NEXT_PUBLIC_SUPABASE_URL`
   - **anon / public key** (أو Publishable key) ← يُستخدم في `NEXT_PUBLIC_SUPABASE_ANON_KEY`

*(ملاحظة للتشغيل المحلي: انسخ `.env.example` إلى `.env.local` وضع القيمتين بداخله ثم شغّل `npm run dev`).*

---

## الخطوة 3: نشر المشروع على Vercel

1. ارفع مجلد المشروع إلى مستودع على **GitHub** (أو **GitLab** / **Bitbucket**).
2. افتح [Vercel Dashboard](https://vercel.com/new) واختر **Add New… → Project** ثم استورد مستودع المشروع.
3. تأكد من الإعدادات التالية:
   - **Framework Preset:** `Next.js` (يتعرف عليه Vercel تلقائياً).
   - **Root Directory:** اتركه `./` (أو حدّد مجلد `uniflow` إذا رفعت مجلداً أباً يحتوي عليه).
4. افتح قسم **Environment Variables** وأضف المتغيرين التاليين (لبيئة Production وPreview):

| الاسم (Key) | القيمة (Value) |
| :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | رابط مشروعك من Supabase (مثل `https://xxxx.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | مفتاح `anon public` من Supabase |

5. اضغط **Deploy** وانتظر اكتمال البناء وظهور رابط الموقع النهائي (مثل `https://uniflow-app.vercel.app`).

### ضبط روابط إعادة التوجيه في Supabase بعد النشر
1. عد إلى Supabase ← **Authentication → URL Configuration**.
2. في حقل **Site URL** ضع رابط موقعك على Vercel (مثل `https://uniflow-app.vercel.app`).
3. في **Redirect URLs** أضف:
   - `https://uniflow-app.vercel.app/**`
   - `http://localhost:3000/**` (للتطوير المحلي).

---

## الخطوة 4: تثبيت UniFlow كتطبيق مستقل (PWA)

بعد فتح رابط موقعك المنشور على Vercel:
- **على كمبيوتر الويندوز (Microsoft Edge / Google Chrome):** اضغط على أيقونة **تثبيت التطبيق** في شريط العنوان أو من قائمة المتصفح ← **التطبيقات (Apps) ← تثبيت UniFlow**.
- **على الجوال (Android Chrome):** افتح قائمة المتصفح (⋮) واختر **تثبيت التطبيق / Add to Home screen**.
- **على الآيفون (iOS Safari):** اضغط زر المشاركة (Share) ثم **إضافة إلى الشاشة الرئيسية (Add to Home Screen)**.

---

## الخطوة 5: تفعيل المساعد الذكي للمراجع (اختياري)

بعد تسجيل الدخول إلى التطبيق:
1. افتح صفحة **الإعدادات**.
2. اختر مزوّد الذكاء الاصطناعي (**Gemini API** أو **OpenRouter** أو **Groq**) وأدخل اسم النموذج ومفتاح API الخاص بك ثم اضغط **حفظ إعدادات المساعد الذكي**.
3. انتقل إلى صفحة **مكتبة المراجع** لرفع ملفات PDF واستخدام أزرار **«لخّص المرجع»** و**«ولّد اختباراً تدريبياً»**.
