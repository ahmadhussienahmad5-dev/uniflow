import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/staff/audit-logs
 * Returns recent append-only audit logs:
 * - super_admin: full view (up to 100 entries)
 * - coordinator: filtered strictly to their program_id
 */
export async function GET(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin", "coordinator"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, role, programId } = auth;

  const { data, error } = await adminClient
    .from("audit_logs")
    .select(
      "id, actor_user_id, actor_role, action, target_table, target_id, old_data, new_data, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(150);

  if (error) {
    return jsonWithCors(
      request,
      {
        code: "AUDIT_LOGS_QUERY_ERROR",
        reason: "AUDIT_LOGS_QUERY_FAILED",
        error: "تعذر تحميل سجل التدقيق.",
        details: { dbCode: error.code ?? null, dbMessage: error.message },
      },
      { status: 500 }
    );
  }

  let logs = data ?? [];
  if (role === "coordinator") {
    if (!programId) {
      logs = [];
    } else {
      logs = logs.filter((entry) => {
        const newP = (entry.new_data as Record<string, unknown> | null)
          ?.program_id;
        const oldP = (entry.old_data as Record<string, unknown> | null)
          ?.program_id;
        return newP === programId || oldP === programId;
      });
    }
  }

  return jsonWithCors(request, { logs: logs.slice(0, 80) });
}
