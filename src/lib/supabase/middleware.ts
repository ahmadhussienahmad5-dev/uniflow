import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DEMO_PREVIEW_COOKIE, isSupabaseConfigured } from "./config";
import {
  getStaffDashboardPath,
  isStaffRole,
  requiresMfaForRole,
} from "@/lib/attendance-auth";

const PUBLIC_PATHS = [
  "/login",
  "/activate",
  "/staff/login",
  "/auth",
  "/reset-password",
];
const ASSET_PREFIXES = [
  "/_next",
  "/icons",
  "/manifest.json",
  "/sw.js",
  "/favicon.ico",
];

function applySecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(self), microphone=(), geolocation=()"
  );
  return response;
}

function redirectTo(request: NextRequest, targetPath: string, query?: string) {
  const url = request.nextUrl.clone();
  url.pathname = targetPath;
  url.search = query ?? "";
  return applySecurityHeaders(NextResponse.redirect(url));
}

export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    request.method === "OPTIONS" ||
    pathname.startsWith("/api/") ||
    pathname === "/api" ||
    ASSET_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  ) {
    return NextResponse.next();
  }

  const isStaffPath = pathname === "/staff" || pathname.startsWith("/staff/");
  const isStaffLoginPath = pathname === "/staff/login";
  const isPublic = PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );

  // في حال عدم ضبط متغيرات Supabase بعد: السماح بصفحات الدخول أو وضع المعاينة المحلي المخصص
  if (!isSupabaseConfigured()) {
    if (isStaffPath && !isStaffLoginPath) {
      return redirectTo(request, "/login");
    }
    const hasDemoCookie =
      request.cookies.get(DEMO_PREVIEW_COOKIE)?.value === "1";
    if (!hasDemoCookie && !isPublic) {
      return redirectTo(request, "/login");
    }
    if (hasDemoCookie && pathname === "/login") {
      return redirectTo(request, "/");
    }
    return NextResponse.next();
  }

  // عند تفعيل Supabase: التحقق الصارم من الجلسة والصلاحيات بدون استثناءات
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // حارس مسارات /staff/* (بوابة الدكاترة والمنسقين والمشرف الأعلى)
  if (isStaffPath) {
    if (!user) {
      if (isStaffLoginPath) {
        return supabaseResponse;
      }
      // رفض المستخدم غير المسجل وإعادته تلقائياً لبوابة الطلاب
      return redirectTo(request, "/login");
    }

    const { data: roleRow } = await supabase
      .from("user_roles")
      .select("role, is_suspended")
      .eq("user_id", user.id)
      .maybeSingle();

    const role = roleRow?.role ?? null;

    if (roleRow?.is_suspended === true) {
      return redirectTo(request, "/staff/login", "?suspended=1");
    }

    // رفض أي مستخدم يحمل دور student أو بدون دور كادر وإعادته تلقائياً لصفحة الطلاب
    if (!isStaffRole(role)) {
      return redirectTo(request, "/");
    }

    const expectedDashboard = getStaffDashboardPath(role) ?? "/staff/login";
    const { data: aalData } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    const currentAal = aalData?.currentLevel ?? "aal1";
    const nextAal = aalData?.nextLevel ?? "aal1";

    const needsMfa =
      (requiresMfaForRole(role) && currentAal !== "aal2") ||
      (nextAal === "aal2" && currentAal !== "aal2");

    if (isStaffLoginPath) {
      if (needsMfa) {
        return supabaseResponse;
      }
      return redirectTo(request, expectedDashboard);
    }

    if (needsMfa) {
      return redirectTo(request, "/staff/login", "?mfa=required");
    }

    // توجيه المسار الجذري /staff أو أي مسار لا يطابق دور المستخدم إلى لوحته المخصصة
    if (pathname === "/staff") {
      return redirectTo(request, expectedDashboard);
    }

    if (pathname.startsWith("/staff/admin") && role !== "super_admin") {
      return redirectTo(request, expectedDashboard);
    }

    if (
      pathname.startsWith("/staff/coordinator") &&
      role !== "coordinator" &&
      role !== "super_admin"
    ) {
      return redirectTo(request, expectedDashboard);
    }

    if (
      pathname.startsWith("/staff/lecturer") &&
      role !== "lecturer" &&
      role !== "super_admin"
    ) {
      return redirectTo(request, expectedDashboard);
    }

    return applySecurityHeaders(supabaseResponse);
  }

  // حارس بوابة الطلاب (يسمح لـ super_admin بالصلاحية المزدوجة على واجهة الطالب أيضاً)
  if (!user && !isPublic) {
    return redirectTo(request, "/login");
  }

  if (user && (pathname === "/login" || pathname === "/activate")) {
    return redirectTo(request, "/");
  }

  return applySecurityHeaders(supabaseResponse);
}
