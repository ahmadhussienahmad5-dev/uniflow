"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  getStaffDashboardPath,
  isStaffRole,
  requiresMfaForRole,
} from "@/lib/attendance-auth";

export default function StaffRootRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    let active = true;

    const resolveRoute = async () => {
      if (!isSupabaseConfigured()) {
        router.replace("/login");
        return;
      }

      const supabase = createClient();
      if (!supabase) {
        router.replace("/login");
        return;
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!active) return;

      if (!user) {
        router.replace("/login");
        return;
      }

      const { data: roleRow } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!active) return;
      const role = roleRow?.role ?? null;

      if (!isStaffRole(role)) {
        router.replace("/");
        return;
      }

      const { data: aalData } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (!active) return;

      const currentAal = aalData?.currentLevel ?? "aal1";
      const nextAal = aalData?.nextLevel ?? "aal1";

      if (
        (requiresMfaForRole(role) && currentAal !== "aal2") ||
        (nextAal === "aal2" && currentAal !== "aal2")
      ) {
        router.replace("/staff/login?mfa=required");
        return;
      }

      router.replace(getStaffDashboardPath(role) ?? "/staff/lecturer");
    };

    void resolveRoute();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#F5F7FA] dark:bg-[#0B1120]">
      <div className="w-12 h-12 rounded-2xl bg-[#1E40AF] dark:bg-[#3B82F6] flex items-center justify-center text-white animate-pulse">
        <ShieldCheck className="w-6 h-6" />
      </div>
      <p className="text-xs font-semibold text-[#475569] dark:text-[#94A3B8]">
        جارٍ التوجيه إلى لوحة التحكم المخصصة لدورك...
      </p>
    </div>
  );
}
