import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "SECURITY VIOLATION: lib/supabase-admin.ts cannot be executed in a browser environment."
    );
  }
}

/**
 * Returns a server-only Supabase client authenticated with SUPABASE_SERVICE_ROLE_KEY.
 * Strictly guarded against client-side execution.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  assertServerOnly();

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
