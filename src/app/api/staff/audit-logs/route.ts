import { NextRequest } from "next/server";
import { corsOptionsResponse, jsonWithCors } from "@/lib/cors";
import { verifyStaffRequest } from "@/lib/staff-server-auth";

export async function OPTIONS(request: NextRequest) {
  return corsOptionsResponse(request);
}

/**
 * GET /api/staff/audit-logs
 * Returns recent append-only audit logs with optional server-side filters
 * (action, role, q):
 * - super_admin: full view (up to 200 entries)
 * - coordinator: filtered strictly to their program_id
 */
export async function GET(request: NextRequest) {
  const auth = await verifyStaffRequest(request, {
    allowedRoles: ["super_admin", "coordinator"],
  });
  if (!auth.ok) return auth.response;

  const { adminClient, role, programId } = auth;
  const searchParams = request.nextUrl.searchParams;
  const actionFilter = (searchParams.get("action") ?? "").trim();
  const roleFilter = (searchParams.get("role") ?? "").trim();
  const qFilter = (searchParams.get("q") ?? "").trim().toLowerCase();

  let query = adminClient
    .from("audit_logs")
    .select(
      "id, actor_user_id, actor_role, action, target_table, target_id, old_data, new_data, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(role === "coordinator" ? 300 : 200);

  if (actionFilter && actionFilter !== "all") {
    query = query.eq("action", actionFilter);
  }
  if (roleFilter && roleFilter !== "all") {
    query = query.eq("actor_role", roleFilter);
  }

  const { data, error } = await query;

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

  if (qFilter) {
    logs = logs.filter((entry) => {
      const hay = [
        entry.action,
        entry.actor_role ?? "",
        entry.target_table,
        entry.target_id ?? "",
        entry.new_data ? JSON.stringify(entry.new_data) : "",
        entry.old_data ? JSON.stringify(entry.old_data) : "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(qFilter);
    });
  }

  return jsonWithCors(request, { logs: logs.slice(0, 150) });
}
