/**
 * Teacher workspace API helpers. Uses Firebase Auth ID token against the web
 * backend's strict RBAC endpoints so teachers only see and modify permitted data.
 */
import type { SalaryReport } from "@sri-narayana/shared";
import { auth } from "@/lib/firebase";
import {
  API_BASE_URL,
  API_REQUESTS_AVAILABLE,
  ApiRequestError,
  apiFetch,
  readJson,
  responseError
} from "@/lib/api";
import { deduped } from "@/lib/fetchDedupe";

async function teacherRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in again.");
  if (!API_REQUESTS_AVAILABLE) {
    throw new Error("API URL not configured. Please set EXPO_PUBLIC_WEB_API_URL.");
  }
  const token = await user.getIdToken();
  const isGet = !init?.method || init.method === "GET";
  const response = await apiFetch(
    `${API_BASE_URL}${path}`,
    {
      ...init,
      headers: {
        ...(init?.headers ?? {}),
        Authorization: `Bearer ${token}`,
        ...(init?.body ? { "Content-Type": "application/json" } : {})
      }
    },
    { retry: isGet }
  );
  if (!response.ok) throw await responseError(response);
  const result = await readJson<{ ok?: boolean; success?: boolean; error?: string } & Record<string, unknown>>(
    response
  );
  if (result.ok === false || result.success === false) {
    throw new ApiRequestError(result.error ?? "Request failed. Please try again.", "server");
  }
  return result as T;
}

function teacherGet<T>(path: string): Promise<T> {
  return deduped(`TEACHER_GET ${path}`, () => teacherRequest<T>(path));
}

export type TeacherLeaveRequest = {
  id: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  adminNote?: string;
  requestedAt?: string;
  reviewedAt?: string;
};

export async function getTeacherLeaves(): Promise<TeacherLeaveRequest[]> {
  const res = await teacherGet<{ requests?: TeacherLeaveRequest[] }>("/api/leave-requests");
  return res.requests ?? [];
}

export async function submitTeacherLeave(input: {
  startDate: string;
  endDate: string;
  reason: string;
}): Promise<{ requestId: string; message?: string }> {
  return teacherRequest("/api/leave-requests", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function getTeacherSalaryReports(month: string): Promise<SalaryReport[]> {
  const res = await teacherGet<{ reports?: SalaryReport[] }>(
    `/api/teacher/salary?month=${encodeURIComponent(month)}`
  );
  return res.reports ?? [];
}

export type TeacherAssignmentItem = {
  id: string;
  kind: "subject" | "elective" | "class_teacher";
  className: string;
  section?: string;
  subjectName?: string;
  periodsPerWeek?: number;
};

export async function getTeacherAssignments(): Promise<{
  teacherName: string;
  assignments: TeacherAssignmentItem[];
}> {
  const res = await teacherGet<{ teacherName?: string; assignments?: TeacherAssignmentItem[] }>(
    "/api/teacher/assignments"
  );
  return { teacherName: res.teacherName ?? "", assignments: res.assignments ?? [] };
}

export type TimetableEntryItem = {
  id: string;
  className: string;
  section?: string;
  dayOfWeek: number;
  periodNumber: number;
  subject: string;
  teacherId?: string;
  teacherName?: string;
  startTime?: string;
  endTime?: string;
  room?: string;
};

export async function getTeacherTimetable(dayOfWeek?: number): Promise<TimetableEntryItem[]> {
  const query = typeof dayOfWeek === "number" ? `?dayOfWeek=${dayOfWeek}` : "";
  const res = await teacherGet<{ entries?: TimetableEntryItem[] }>(`/api/admin/timetable${query}`);
  return res.entries ?? [];
}

export type LessonPlanItem = {
  id: string;
  className: string;
  section?: string;
  subject: string;
  topic: string;
  date: string;
  objectives?: string;
  status: string;
  createdBy?: string;
};

export async function getTeacherLessonPlans(): Promise<LessonPlanItem[]> {
  const res = await teacherGet<{ items?: LessonPlanItem[] }>("/api/admin/masters/lesson-plans");
  return res.items ?? [];
}

export async function createTeacherLessonPlan(input: {
  className: string;
  section?: string;
  subject: string;
  topic: string;
  date: string;
  objectives?: string;
}): Promise<{ id: string }> {
  return teacherRequest("/api/admin/masters/lesson-plans", {
    method: "POST",
    body: JSON.stringify({ ...input, status: "planned" })
  });
}

export async function updateTeacherLessonPlanStatus(
  id: string,
  status: "planned" | "completed"
): Promise<{ ok: boolean }> {
  return teacherRequest(`/api/admin/masters/lesson-plans/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ status })
  });
}

export async function getClassSectionsMap(): Promise<Record<string, string[]>> {
  const res = await teacherGet<{ sections?: Record<string, string[]> }>("/api/admin/class-sections");
  return res.sections ?? {};
}

export type StudentAttendanceStatusValue = "present" | "absent" | "late" | "leave" | "half_day" | "holiday";

export type StudentAttendanceRow = {
  studentId: string;
  studentName: string;
  admissionNumber: string;
  rollNumber: string;
  status: StudentAttendanceStatusValue | "";
  remark: string;
  markedBy?: string;
  markedByName?: string;
};

export async function getStudentAttendanceRoster(params: {
  date: string;
  className: string;
  section: string;
}): Promise<{
  locked: boolean;
  submittedByName?: string;
  submittedAt?: string;
  students: StudentAttendanceRow[];
  summary: { present: number; absent: number; late: number; leave?: number; half_day?: number; unmarked: number };
}> {
  const qs = new URLSearchParams({
    date: params.date,
    class: params.className,
    section: params.section
  });
  const res = await teacherGet<{
    locked?: boolean;
    submittedByName?: string;
    submittedAt?: string;
    students?: StudentAttendanceRow[];
    summary?: { present: number; absent: number; late: number; leave?: number; half_day?: number; unmarked: number };
  }>(`/api/admin/student-attendance?${qs.toString()}`);
  return {
    locked: Boolean(res.locked),
    submittedByName: res.submittedByName,
    submittedAt: res.submittedAt,
    students: res.students ?? [],
    summary: res.summary ?? { present: 0, absent: 0, late: 0, leave: 0, unmarked: 0 }
  };
}

export async function saveStudentAttendanceRoster(input: {
  date: string;
  className: string;
  section: string;
  records: Array<{ studentId: string; status: StudentAttendanceStatusValue; remark?: string }>;
}): Promise<{ written: number }> {
  return teacherRequest("/api/admin/student-attendance", {
    method: "POST",
    body: JSON.stringify({
      date: input.date,
      class: input.className,
      section: input.section,
      records: input.records
    })
  });
}

export type TeacherExamItem = {
  id: string;
  name: string;
  className: string;
  examType?: string;
  startDate: string;
  endDate?: string;
  published?: boolean;
  timetable?: Array<{ subject: string; date: string; time: string; maxMarks?: number }>;
};

export type TeacherOnlineExamItem = {
  id: string;
  title: string;
  className: string;
  subject: string;
  status: string;
  startAt?: string;
  endAt?: string;
  durationMinutes?: number;
  questionCount?: number;
  totalMarks?: number;
  window?: string;
};

export async function getTeacherExams(): Promise<{
  exams: TeacherExamItem[];
  onlineExams: TeacherOnlineExamItem[];
}> {
  const [examsRes, onlineRes] = await Promise.all([
    teacherGet<{ exams?: TeacherExamItem[] }>("/api/admin/exams?pageSize=30"),
    teacherGet<{ exams?: TeacherOnlineExamItem[] }>("/api/admin/online-exams?pageSize=30").catch(() => ({
      exams: [] as TeacherOnlineExamItem[]
    }))
  ]);
  return {
    exams: examsRes.exams ?? [],
    onlineExams: onlineRes.exams ?? []
  };
}
