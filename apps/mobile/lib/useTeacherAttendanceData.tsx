import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where
} from "firebase/firestore";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import type { AttendanceRecord, AttendanceSource, AttendanceStatus, Holiday, Teacher } from "@sri-narayana/shared";
import { mobileCache } from "@/lib/cache/mobileCache";
import { db } from "@/lib/firebase";
import { useMobileSession } from "@/lib/mobileSession";

type TeacherAttendanceState = {
  teacher: Teacher | null;
  records: AttendanceRecord[];
  holidays: Holiday[];
  loading: boolean;
  error: string | null;
  refresh: () => void;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function asIsoString(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  const maybeTimestamp = asRecord(value);
  if (typeof maybeTimestamp.toDate === "function") {
    return (maybeTimestamp.toDate() as Date).toISOString();
  }
  return undefined;
}

function asStatus(value: unknown): AttendanceStatus {
  const statuses: AttendanceStatus[] = [
    "present",
    "late",
    "cl",
    "holiday",
    "absent",
    "not_marked",
    "checked_in",
    "half_day",
    "short_hours"
  ];
  return statuses.includes(value as AttendanceStatus) ? (value as AttendanceStatus) : "not_marked";
}

function asSource(value: unknown): AttendanceSource {
  const sources: AttendanceSource[] = ["mobile", "biometric", "admin", "system"];
  return sources.includes(value as AttendanceSource) ? (value as AttendanceSource) : "mobile";
}

function normalizeAttendanceRecord(data: Record<string, unknown>): AttendanceRecord {
  const date = String(data.date ?? "");
  const source = asSource(data.source);
  const sourcesUsed = Array.isArray(data.sourcesUsed) ? (data.sourcesUsed as AttendanceSource[]) : [source];

  return {
    ...(data as Partial<AttendanceRecord>),
    teacherId: String(data.teacherId ?? ""),
    date,
    month: String(data.month ?? date.slice(0, 7)),
    year: Number(data.year ?? date.slice(0, 4) ?? new Date().getFullYear()),
    status: asStatus(data.status),
    checkInTime: asIsoString(data.checkInTime),
    checkOutTime: asIsoString(data.checkOutTime),
    source,
    sourcesUsed,
    lateMinutes: Number(data.lateMinutes ?? 0),
    isLate: Boolean(data.isLate),
    adminEdited: Boolean(data.adminEdited),
    createdAt: asIsoString(data.createdAt) ?? "",
    updatedAt: asIsoString(data.updatedAt) ?? ""
  };
}

function normalizeTeacher(id: string, data: Record<string, unknown>): Teacher {
  return {
    ...(data as Partial<Teacher>),
    id,
    fullName: String(data.fullName ?? "Teacher"),
    internalEmail: String(data.internalEmail ?? data.email ?? ""),
    phone: String(data.phone ?? ""),
    subject: String(data.subject ?? ""),
    employeeId: String(data.employeeId ?? ""),
    baseSalary: Number(data.baseSalary ?? 0),
    joiningDate: String(data.joiningDate ?? ""),
    status: data.status === "inactive" ? "inactive" : "active",
    allowedCLPerMonth: Number(data.allowedCLPerMonth ?? 0),
    lateDeductionRule: (data.lateDeductionRule as Teacher["lateDeductionRule"]) ?? "after_3_lates_one_day",
    casualLeaveBalance: Number(data.casualLeaveBalance ?? 0),
    casualLeaveUsedThisMonth: Number(data.casualLeaveUsedThisMonth ?? 0),
    lateEntriesThisMonth: Number(data.lateEntriesThisMonth ?? 0),
    absentDaysThisMonth: Number(data.absentDaysThisMonth ?? 0),
    createdAt: asIsoString(data.createdAt) ?? "",
    updatedAt: asIsoString(data.updatedAt) ?? ""
  };
}

function normalizeHoliday(id: string, data: Record<string, unknown>): Holiday {
  return {
    id,
    date: String(data.date ?? ""),
    title: String(data.title ?? "Holiday"),
    type: (data.type as Holiday["type"]) ?? "school",
    createdAt: asIsoString(data.createdAt) ?? ""
  };
}

async function resolveTeacherId(user: User): Promise<string | null> {
  const token = await user.getIdTokenResult();
  if (typeof token.claims.teacherId === "string" && token.claims.teacherId.trim()) {
    return token.claims.teacherId;
  }

  const userSnapshot = await getDoc(doc(db, "users", user.uid));
  const userData = userSnapshot.exists() ? asRecord(userSnapshot.data()) : {};
  if (typeof userData.teacherId === "string" && userData.teacherId.trim()) {
    return userData.teacherId;
  }

  const teacherSnapshot = await getDocs(
    query(collection(db, "teachers"), where("uid", "==", user.uid), limit(1))
  );
  return teacherSnapshot.empty ? null : teacherSnapshot.docs[0].id;
}

type CachedTeacherData = {
  teacher: Teacher;
  records: AttendanceRecord[];
  holidays: Holiday[];
};

const TEACHER_DATA_CACHE_TTL_MINUTES = 3;

function teacherDataCacheKey(id: string) {
  return `teacher-attendance-data:${id}`;
}

const TeacherDataContext = createContext<TeacherAttendanceState | null>(null);

/**
 * Mounted once in the teacher layout. Loads teacher, recent attendance and
 * holidays once; pull-to-refresh is explicit so screens do not create live
 * Firestore listeners.
 */
export function TeacherDataProvider({ children }: { children: React.ReactNode }) {
  const session = useMobileSession();
  const liveStatus = session.status;
  const liveUser = session.user;
  const liveTeacherId = session.profile?.teacherId;
  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  const runIdRef = useRef(0);
  const refresh = useCallback(() => setGeneration((g) => g + 1), []);

  useEffect(() => {
    let disposed = false;
    const currentRunId = ++runIdRef.current;

    const load = async () => {
      if (liveStatus === "checking") {
        setLoading(true);
        return;
      }

      setError(null);

      if (!liveUser) {
        setTeacher(null);
        setRecords([]);
        setHolidays([]);
        setLoading(false);
        setError("Please sign in to continue.");
        return;
      }

      const isForcedRefresh = generation > 0;
      let hasCached = false;
      let cacheFresh = false;
      const initialCacheKey = teacherDataCacheKey(liveTeacherId ?? liveUser.uid);
      if (!isForcedRefresh) {
        const initialCached = await mobileCache.getStale<CachedTeacherData>(initialCacheKey);
        if (disposed || currentRunId !== runIdRef.current) return;
        if (initialCached?.data?.teacher) {
          hasCached = true;
          cacheFresh = !initialCached.expired;
          setTeacher(initialCached.data.teacher);
          setRecords(initialCached.data.records);
          setHolidays(initialCached.data.holidays);
          setLoading(false);
          if (cacheFresh) return;
        }
      }

      if (!hasCached) setLoading(true);
      try {
        const teacherId = liveTeacherId ?? (await resolveTeacherId(liveUser));
        if (!teacherId) {
          throw new Error("Teacher profile not found.");
        }
        if (disposed || currentRunId !== runIdRef.current) return;

        if (!isForcedRefresh && teacherDataCacheKey(teacherId) !== initialCacheKey) {
          const resolvedCached = await mobileCache.getStale<CachedTeacherData>(teacherDataCacheKey(teacherId));
          if (disposed || currentRunId !== runIdRef.current) return;
          if (resolvedCached?.data?.teacher) {
            hasCached = true;
            setTeacher(resolvedCached.data.teacher);
            setRecords(resolvedCached.data.records);
            setHolidays(resolvedCached.data.holidays);
            setLoading(false);
            if (!resolvedCached.expired) return;
          }
        }

        const [teacherSnapshot, recordsSnapshot, holidaysSnapshot] = await Promise.all([
          getDoc(doc(db, "teachers", teacherId)),
          getDocs(
            query(
              collection(db, "attendance"),
              where("teacherId", "==", teacherId),
              orderBy("date", "desc"),
              limit(60)
            )
          ),
          getDocs(query(collection(db, "holidays"), orderBy("date", "desc"), limit(30)))
        ]);
        if (disposed || currentRunId !== runIdRef.current) return;

        const nextTeacher = teacherSnapshot.exists()
          ? normalizeTeacher(teacherSnapshot.id, asRecord(teacherSnapshot.data()))
          : null;
        const nextRecords = recordsSnapshot.docs.map((item: QueryDocumentSnapshot) =>
          normalizeAttendanceRecord(asRecord(item.data()))
        );
        const nextHolidays = holidaysSnapshot.docs.map((item: QueryDocumentSnapshot) =>
          normalizeHoliday(item.id, asRecord(item.data()))
        );

        if (!nextTeacher) {
          setTeacher(null);
          setError("Teacher profile not found.");
        } else {
          setTeacher(nextTeacher);
        }
        setRecords(nextRecords);
        setHolidays(nextHolidays);

        if (nextTeacher) {
          void mobileCache.set<CachedTeacherData>(
            teacherDataCacheKey(teacherId),
            { teacher: nextTeacher, records: nextRecords, holidays: nextHolidays },
            TEACHER_DATA_CACHE_TTL_MINUTES
          ).catch(() => undefined);
        }
      } catch (err) {
        if (!disposed && currentRunId === runIdRef.current) {
          setError(err instanceof Error ? err.message : "Unable to load attendance data.");
        }
      } finally {
        if (!disposed && currentRunId === runIdRef.current) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      disposed = true;
    };
  }, [liveStatus, liveUser, liveTeacherId, generation]);

  const value = useMemo(
    () => ({ teacher, records, holidays, loading, error, refresh }),
    [teacher, records, holidays, loading, error, refresh]
  );

  return (
    <TeacherDataContext.Provider value={value}>
      {children}
    </TeacherDataContext.Provider>
  );
}

export function useTeacherAttendanceData(): TeacherAttendanceState {
  const context = useContext(TeacherDataContext);
  if (!context) {
    throw new Error("useTeacherAttendanceData must be used inside TeacherDataProvider");
  }
  return context;
}
