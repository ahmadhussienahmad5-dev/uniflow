import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    "/api/staff/:path*",
    "/((?!api/|_next/static|_next/image|favicon.ico|manifest.json|manifest-staff.json|sw.js|sw-precache.json|icons/.*|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
