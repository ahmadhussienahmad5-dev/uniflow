import {
  createClient,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "SECURITY VIOLATION: lib/supabase-admin.ts cannot be executed in a browser environment."
    );
  }
}

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return "";
  let trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export type ServiceRoleKeyKind =
  | "missing"
  | "service_role_jwt"
  | "secret_key"
  | "anon_or_publishable"
  | "unknown";

/**
 * Safely classifies SUPABASE_SERVICE_ROLE_KEY without ever exposing its value.
 * Helps immediately detect misconfigured Vercel/staging keys (e.g. anon key pasted instead of service_role).
 */
export function inspectSupabaseServiceKey(): {
  urlPresent: boolean;
  keyKind: ServiceRoleKeyKind;
  jwtRoleClaim: string | null;
} {
  assertServerOnly();

  const url =
    cleanEnvValue(process.env.SUPABASE_URL) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);

  if (!key) {
    return { urlPresent: Boolean(url), keyKind: "missing", jwtRoleClaim: null };
  }

  if (key.startsWith("sb_publishable_")) {
    return {
      urlPresent: Boolean(url),
      keyKind: "anon_or_publishable",
      jwtRoleClaim: "publishable",
    };
  }

  if (key.startsWith("sb_secret_")) {
    return {
      urlPresent: Boolean(url),
      keyKind: "secret_key",
      jwtRoleClaim: "service_role",
    };
  }

  const parts = key.split(".");
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1], "base64url").toString("utf8")
      ) as { role?: string };
      const roleClaim = typeof payload.role === "string" ? payload.role : null;
      if (roleClaim === "service_role") {
        return {
          urlPresent: Boolean(url),
          keyKind: "service_role_jwt",
          jwtRoleClaim: roleClaim,
        };
      }
      if (roleClaim === "anon" || roleClaim === "authenticated") {
        return {
          urlPresent: Boolean(url),
          keyKind: "anon_or_publishable",
          jwtRoleClaim: roleClaim,
        };
      }
      return {
        urlPresent: Boolean(url),
        keyKind: "unknown",
        jwtRoleClaim: roleClaim,
      };
    } catch {
      return {
        urlPresent: Boolean(url),
        keyKind: "unknown",
        jwtRoleClaim: null,
      };
    }
  }

  return { urlPresent: Boolean(url), keyKind: "unknown", jwtRoleClaim: null };
}

/**
 * Returns a server-only Supabase client authenticated with SUPABASE_SERVICE_ROLE_KEY.
 * Strictly guarded against client-side execution.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  assertServerOnly();

  const url =
    cleanEnvValue(process.env.SUPABASE_URL) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const serviceRoleKey = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);

  if (!url || !serviceRoleKey) {
    return null;
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

export function requireSupabaseAdminClient(): SupabaseClient {
  const client = createSupabaseAdminClient();
  if (!client) {
    throw new Error(
      "Supabase admin client is not configured. Check NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
    );
  }
  return client;
}

export interface AuditLogInput {
  actor_user_id?: string | null;
  actor_role?: string | null;
  action: string;
  target_table: string;
  target_id?: string | null;
  old_data?: Record<string, unknown> | null;
  new_data?: Record<string, unknown> | null;
}

/**
 * Appends an immutable record to public.audit_logs using the service_role client.
 */
export async function writeAuditLog(
  adminClient: SupabaseClient,
  entry: AuditLogInput
): Promise<void> {
  assertServerOnly();

  const { error } = await adminClient.from("audit_logs").insert({
    actor_user_id: entry.actor_user_id ?? null,
    actor_role: entry.actor_role ?? null,
    action: entry.action,
    target_table: entry.target_table,
    target_id: entry.target_id ?? null,
    old_data: entry.old_data ?? null,
    new_data: entry.new_data ?? null,
  });

  if (error) {
    console.error("[audit_logs] Failed to write audit entry:", error.message);
  }
}

/**
 * Finds an existing Supabase Auth user by email (case-insensitive) via paginated Admin API.
 * Server-only helper shared across student auto-activation and staff password reset flows.
 */
export async function findAuthUserByEmail(
  adminClient: SupabaseClient,
  email: string
): Promise<User | null> {
  assertServerOnly();
  const target = email.trim().toLowerCase();
  const perPage = 1000;

  for (let page = 1; page <= 20; page++) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error || !data?.users) {
      console.error("[supabase-admin] listUsers failed:", error?.message);
      return null;
    }

    const match = data.users.find(
      (user) => (user.email ?? "").trim().toLowerCase() === target
    );
    if (match) return match;

    if (data.users.length < perPage) {
      break;
    }
  }

  return null;
}
