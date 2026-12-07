import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DEMO_PREVIEW_COOKIE, isSupabaseConfigured } from "./config";

const PUBLIC_PATHS = ["/login", "/auth", "/reset-password"];
const ASSET_PREFIXES = ["/_next", "/icons", "/manifest.json", "/sw.js", "/favicon.ico"];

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

  const isPublic = PUBLIC_PATHS.some((path) => pathname.startsWith(path));

  // في حال عدم ضبط متغيرات Supabase بعد: السماح بصفحة الدخول أو وضع المعاينة المحلي المخصص
  if (!isSupabaseConfigured()) {
    const hasDemoCookie = request.cookies.get(DEMO_PREVIEW_COOKIE)?.value === "1";
    if (!hasDemoCookie && !isPublic) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      return NextResponse.redirect(loginUrl);
    }
    if (hasDemoCookie && pathname === "/login") {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = "/";
      return NextResponse.redirect(homeUrl);
    }
    return NextResponse.next();
  }

  // عند تفعيل Supabase: التحقق الصارم من الجلسة بدون أي استثناءات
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
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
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

  if (!user && !isPublic) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    return NextResponse.redirect(loginUrl);
  }

  if (user && pathname === "/login") {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/";
    return NextResponse.redirect(homeUrl);
  }

  return supabaseResponse;
}
