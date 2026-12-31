"use client";

import { useCallback, useEffect, useState } from "react";
import { staffFetch } from "@/lib/staff-api-client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { SectionWindowStatus } from "@/lib/attendance-schedule";
import type { ScheduleGroup, StudentGroup, WeeklySessionType } from "@/types/uniflow";

export interface OfficialTimetableSection {
  id: string;
  course_id: string;
  course_code: string;
  course_name: string;
  course_color: string;
  section_type: string;
  session_type: WeeklySessionType;
  target_group: string;
  group_name: ScheduleGroup;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room_name: string;
  instructor_name: string;
  is_enrolled: boolean;
  has_open_session: boolean;
  open_session_title: string | null;
  is_override_session: boolean;
  window_status: SectionWindowStatus;
}

export interface OfficialCourseItem {
  id: string;
  code: string;
  name: string;
  color: string;
  credit_hours: number;
  instructor: string;
  drive_folder_url: string;
}

export interface OfficialTimetablePayload {
  term: { id: string; name: string } | null;
  adenNow?: { date: string; dayOfWeek: number; time: string };
  student: {
    academic_id: string;
    full_name: string;
    theory_group: string;
    practical_group: StudentGroup;
  } | null;
  studentGroup: StudentGroup;
  courses: OfficialCourseItem[];
  sections: OfficialTimetableSection[];
  hasOpenAttendanceSession: boolean;
  openAttendanceSections: Array<{
    section_id: string;
    course_name: string;
    course_code: string;
    target_group: string;
    room_name: string;
    session_title: string | null;
  }>;
}

const CACHE_KEY = "uniflow_official_timetable_cache_v1";

function readCachedTimetable(): OfficialTimetablePayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as OfficialTimetablePayload;
  } catch {
    return null;
  }
}

export function useOfficialTimetable() {
  const [data, setData] = useState<OfficialTimetablePayload | null>(() =>
    readCachedTimetable()
  );
  const [loading, setLoading] = useState<boolean>(() => !readCachedTimetable());
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const res = await staffFetch<OfficialTimetablePayload>(
      "/api/student/timetable"
    );
    if (res.ok && res.data) {
      setData(res.data);
      try {
        window.localStorage.setItem(CACHE_KEY, JSON.stringify(res.data));
      } catch {
        // ignore storage quota errors
      }
    } else if (!data) {
      setError(res.error ?? "تعذر تحميل الجدول الدراسي الرسمي.");
    }
    setLoading(false);
  }, [data]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    void staffFetch<OfficialTimetablePayload>("/api/student/timetable").then(
      (res) => {
        if (!active) return;
        if (res.ok && res.data) {
          setData(res.data);
          try {
            window.localStorage.setItem(CACHE_KEY, JSON.stringify(res.data));
          } catch {
            // ignore
          }
        }
        setLoading(false);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  return {
    data,
    sections: data?.sections ?? [],
    courses: data?.courses ?? [],
    term: data?.term ?? null,
    studentGroupFromRoster: data?.studentGroup ?? null,
    hasOpenAttendanceSession: data?.hasOpenAttendanceSession ?? false,
    openAttendanceSections: data?.openAttendanceSections ?? [],
    loading,
    error,
    refresh,
  };
}
