import { NextRequest } from "next/server";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { jsonWithCors } from "@/lib/cors";
import { isSupabaseConfigured } from "./config";
import { createServerSupabaseClient } from "./server";

export const PRIMARY_ADMIN_EMAIL = "ahmadhussienahmad5@gmail.com";

export function createAdminSupabaseClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey) {
    return null;
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

type AdminVerificationResult =
  | {
      ok: true;
      adminClient: SupabaseClient;
      user: User;
    }
  | {
      ok: false;
      response: ReturnType<typeof jsonWithCors>;
    };

export async function verifyAdminRequest(
  request: NextRequest,
  options?: { primaryAdminOnly?: boolean }
): Promise<AdminVerificationResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        { error: "إعدادات Supabase غير مكتملة في الخادم." },
        { status: 500 }
      ),
    };
  }

  const adminClient = createAdminSupabaseClient();
  if (!adminClient) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        {
          error:
            "متغير البيئة SUPABASE_SERVICE_ROLE_KEY غير مضبوط في الخادم.",
        },
        { status: 500 }
      ),
    };
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  let user: User | null = null;

  if (bearerToken) {
    const { data, error } = await adminClient.auth.getUser(bearerToken);
    if (!error && data.user) {
      user = data.user;
    }
  } else {
    const serverSupabase = await createServerSupabaseClient();
    if (serverSupabase) {
      const { data, error } = await serverSupabase.auth.getUser();
      if (!error && data.user) {
        user = data.user;
      }
    }
  }

  if (!user) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        { error: "غير مصرح: يرجى تسجيل الدخول كمسؤول أولاً." },
        { status: 401 }
      ),
    };
  }

  const isPrimaryAdmin =
    (user.email ?? "").toLowerCase() === PRIMARY_ADMIN_EMAIL;

  if (options?.primaryAdminOnly) {
    if (!isPrimaryAdmin) {
      return {
        ok: false,
        response: jsonWithCors(
          request,
          { error: "هذه الصلاحية حصرية للمسؤول الرئيسي فقط" },
          { status: 403 }
        ),
      };
    }
    return { ok: true, adminClient, user };
  }

  let isAdminRole = isPrimaryAdmin;

  if (!isAdminRole) {
    const { data: profile } = await adminClient
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.role === "admin") {
      isAdminRole = true;
    } else if (bearerToken) {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
      if (url && anonKey) {
        const userClient = createClient(url, anonKey, {
          auth: { autoRefreshToken: false, persistSession: false },
          global: { headers: { Authorization: `Bearer ${bearerToken}` } },
        });
        const { data: rpcIsAdmin } = await userClient.rpc("is_admin");
        if (rpcIsAdmin === true) {
          isAdminRole = true;
        }
      }
    }
  }

  if (!isAdminRole) {
    return {
      ok: false,
      response: jsonWithCors(
        request,
        { error: "ممنوع: هذه العملية مخصصة لمسؤول الدفعة فقط." },
        { status: 403 }
      ),
    };
  }

  return { ok: true, adminClient, user };
}
