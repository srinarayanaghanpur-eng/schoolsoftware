/**
 * Parent portal data layer — all reads/writes go through the web app's
 * /api/portal/* endpoints (server-side RBAC + aggregation). No Firestore
 * client reads in the parent workspace.
 */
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

export type PortalStudent = { id: string; name: string; className: string; section: string; admissionNo: string };
export type PortalFees = { total: number; paid: number; due: number; status?: string; feeBalanceCarriedForward: number };
export type PortalMark = { examName: string; subject: string; marksObtained: number; maxMarks: number; grade: string };
export type PortalNotice = { title: string; body: string; createdAt?: string };
export type PortalPayment = { id: string; amountPaid: number; paymentMethod: string; receiptNumber: string; createdAt: string };
export type PortalHoliday = { title: string; date: string; type: string };

export type PortalSummary = {
  student: PortalStudent;
  fees: PortalFees;
  marks: PortalMark[];
  notices: PortalNotice[];
  recentPayments: PortalPayment[];
  upcomingHolidays: PortalHoliday[];
};

export type PortalHomework = {
  id: string;
  title: string;
  subject: string;
  description?: string;
  dueDate?: string;
  assignedDate?: string;
};

export type PortalPaymentFull = {
  id: string;
  amountPaid: number;
  paymentType: string;
  paymentMethod: string;
  transactionId: string;
  status: string;
  receiptNumber: string;
  createdAt: string;
};

export type PortalReceiptStudent = {
  id: string;
  name: string;
  admissionNo: string;
  className: string;
  section: string;
  fatherName: string;
} | null;

export type PortalReceipt = {
  receiptNo: string;
  paymentId: string;
  schoolName: string;
  schoolAddress: string;
  date: string;
  student: PortalReceiptStudent;
  amount: number;
  paymentType: string;
  paymentMethod: string;
  transactionId: string;
  status: string;
};

export type PortalAttendanceDay = {
  id: string;
  date: string;
  status: string;
  checkIn?: string;
  checkOut?: string;
};

export type PortalAttendanceResponse = {
  student: PortalStudent;
  summary: { present: number; absent: number; late: number; total: number; percentage: number };
  attendance: PortalAttendanceDay[];
};

async function portalGet<T>(path: string): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in again.");
  if (!API_REQUESTS_AVAILABLE) throw new Error("API URL not configured. Please set EXPO_PUBLIC_WEB_API_URL.");
  // Screens mount together and ask for the same URLs — share one request.
  return deduped(`GET ${path}`, async () => {
    const token = await user.getIdToken();
    const response = await apiFetch(
      `${API_BASE_URL}${path}`,
      { headers: { Authorization: `Bearer ${token}` } },
      { retry: true }
    );
    if (!response.ok) throw await responseError(response);
    const result = await readJson<{ ok?: boolean; error?: string } & Record<string, unknown>>(response);
    if (result.ok === false) {
      throw new ApiRequestError(result.error ?? "Request failed. Please try again.", "server");
    }
    return result as T;
  });
}

async function portalPut<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in again.");
  if (!API_REQUESTS_AVAILABLE) throw new Error("API URL not configured. Please set EXPO_PUBLIC_WEB_API_URL.");
  const token = await user.getIdToken();
  const response = await apiFetch(`${API_BASE_URL}${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw await responseError(response);
  const result = await readJson<{ ok?: boolean; error?: string } & Record<string, unknown>>(response);
  if (result.ok === false) {
    throw new ApiRequestError(result.error ?? "Request failed. Please try again.", "server");
  }
  return result as T;
}

export type PushPrefs = {
  fees: boolean;
  attendance: boolean;
  homework: boolean;
  notices: boolean;
  exams: boolean;
};

export async function fetchPushPreferences() {
  return portalGet<{ prefs: PushPrefs }>(`/api/push/preferences`);
}

export async function updatePushPreferences(prefs: Partial<PushPrefs>) {
  return portalPut<{ prefs: PushPrefs }>(`/api/push/preferences`, { prefs });
}

export async function fetchSummary(studentId?: string) {
  const qs = studentId ? `?studentId=${encodeURIComponent(studentId)}` : "";
  return portalGet<{ summary: PortalSummary; linkedStudents: PortalStudent[] }>(`/api/portal/summary${qs}`);
}

export async function fetchHomework(studentId: string) {
  return portalGet<{ homework: PortalHomework[] }>(`/api/portal/homework?studentId=${encodeURIComponent(studentId)}`);
}

export async function fetchAttendance(studentId: string, month?: string) {
  const qs = month ? `&month=${encodeURIComponent(month)}` : "";
  return portalGet<PortalAttendanceResponse>(
    `/api/portal/attendance?studentId=${encodeURIComponent(studentId)}${qs}`
  );
}

export async function fetchPayments(studentId?: string) {
  const qs = studentId ? `?studentId=${encodeURIComponent(studentId)}` : "";
  return portalGet<{ payments: PortalPaymentFull[]; linkedStudents: PortalStudent[] }>(
    `/api/portal/payments${qs}`
  );
}

export async function fetchReceipt(paymentId: string) {
  return portalGet<{ receipt: PortalReceipt }>(
    `/api/portal/payments/${encodeURIComponent(paymentId)}/receipt`
  );
}

export type PortalExam = {
  id: string;
  name?: string;
  examType?: string;
  className?: string;
  startDate?: string;
  endDate?: string;
  timetable?: { subject?: string; date?: string; time?: string; maxMarks?: number }[];
};

export type PortalHallTicket = {
  examName?: string;
  examType?: string;
  startDate?: string;
  endDate?: string;
  studentName?: string;
  className?: string;
  section?: string;
  admissionNo?: string;
  studentPhoto?: string | null;
  timetable?: PortalExam["timetable"];
  generalInstructions?: string[];
};

export async function fetchExams(studentId: string) {
  return portalGet<{ exams: PortalExam[] }>(
    `/api/portal/exams?studentId=${encodeURIComponent(studentId)}`
  );
}

export async function fetchHallTicket(examId: string, studentId: string) {
  return portalGet<{ hallTicket: PortalHallTicket }>(
    `/api/portal/hall-ticket?examId=${encodeURIComponent(examId)}&studentId=${encodeURIComponent(studentId)}`
  );
}

export type PortalExamDetailResponse = {
  timetable: { id: string; name: string; examType: string; status: string; startDate: string; endDate: string }[];
  marks: { id: string; examId: string; examName: string; subject: string; marksObtained: number; maxMarks: number; grade: string; remarks: string }[];
  subjectPerformance: { subject: string; total: number; obtained: number; percentage: number; exams: number }[];
  exams: PortalExam[];
};

export async function fetchPortalExamsDetail(studentId: string) {
  return portalGet<PortalExamDetailResponse>(`/api/portal/exams?studentId=${encodeURIComponent(studentId)}`);
}

export type PortalOnlineExamItem = {
  id: string;
  title: string;
  description: string;
  subject: string;
  section: string;
  durationMinutes: number;
  totalMarks: number;
  questionCount: number;
  startAt: string;
  endAt: string;
  window: "upcoming" | "open" | "closed" | string;
};

export type PortalOnlineExamAttempt = {
  examId: string;
  obtainedMarks: number;
  totalMarks: number;
  percent: number;
  submittedAt: string | null;
};

export type PortalOnlineExamQuestion = {
  id: string;
  prompt: string;
  options: string[];
  marks: number;
};

export async function fetchOnlineExams(studentId: string) {
  return portalGet<{ exams: PortalOnlineExamItem[]; attempts: PortalOnlineExamAttempt[] }>(
    `/api/portal/online-exams?studentId=${encodeURIComponent(studentId)}`
  );
}

export async function fetchOnlineExamPaper(examId: string, studentId: string) {
  return portalGet<{
    alreadySubmitted?: boolean;
    result?: { obtainedMarks: number; totalMarks: number; correct: number; wrong: number; unanswered: number };
    exam: PortalOnlineExamItem;
    questions?: PortalOnlineExamQuestion[];
  }>(`/api/portal/online-exams/${encodeURIComponent(examId)}?studentId=${encodeURIComponent(studentId)}`);
}

export async function submitOnlineExam(
  examId: string,
  input: { studentId: string; answers: Record<string, number> }
) {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await apiFetch(`${API_BASE_URL}/api/portal/online-exams/${encodeURIComponent(examId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(input)
  });
  if (!response.ok) throw await responseError(response, "Unable to submit exam");
  const result = await readJson<{ ok?: boolean; error?: string; result?: Record<string, unknown> }>(response);
  if (result.ok === false) {
    throw new ApiRequestError(result.error ?? "Unable to submit exam", "server");
  }
  return result;
}

export type PortalCalendarHoliday = { id: string; title: string; date: string; type: string; description: string };
export type PortalCalendarExam = { id: string; title: string; startDate: string; endDate: string; type: string; className: string };

export async function fetchPortalCalendar(studentId: string, year?: string) {
  const qs = new URLSearchParams({ studentId });
  if (year) qs.set("year", year);
  return portalGet<{ holidays: PortalCalendarHoliday[]; exams: PortalCalendarExam[] }>(
    `/api/portal/calendar?${qs.toString()}`
  );
}

export type PortalTransportResponse = {
  transport: {
    route: { id: string; name: string; driverName: string | null; driverPhone: string | null } | null;
    stop: { name: string; time?: string; pickupTime?: string; dropTime?: string } | null;
    vehicle: { number: string; model: string; type: string; capacity?: number } | null;
    activeTrip: { id: string; direction: string; status: string } | null;
    liveLocation: {
      latitude: number;
      longitude: number;
      speed: number | null;
      heading: number | null;
      lastSeenMs: number | null;
      online: boolean;
    } | null;
  } | null;
  message?: string;
};

export async function fetchPortalTransport(studentId: string) {
  return portalGet<PortalTransportResponse>(`/api/portal/transport?studentId=${encodeURIComponent(studentId)}`);
}

export type PortalPtmItem = {
  id: string;
  title?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  className?: string;
  venue?: string;
  notes?: string;
};

export type PortalDownloadItem = {
  id: string;
  title: string;
  description?: string;
  fileUrl?: string;
  fileSize?: string;
  category?: string;
};

export type PortalGalleryAlbum = {
  id: string;
  title: string;
  category: string;
  eventDate: string;
  coverUrl: string;
  photoUrls: string[];
};

export async function fetchPortalCampusData(studentId: string) {
  const [ptmRes, dlRes, galRes] = await Promise.all([
    portalGet<{ meetings?: PortalPtmItem[] }>("/api/portal/ptm").catch(() => ({ meetings: [] as PortalPtmItem[] })),
    portalGet<{ downloads?: PortalDownloadItem[] }>(`/api/portal/downloads?studentId=${encodeURIComponent(studentId)}`).catch(() => ({
      downloads: [] as PortalDownloadItem[]
    })),
    portalGet<{ albums?: PortalGalleryAlbum[] }>("/api/portal/gallery").catch(() => ({ albums: [] as PortalGalleryAlbum[] }))
  ]);
  return {
    meetings: ptmRes.meetings ?? [],
    downloads: dlRes.downloads ?? [],
    albums: galRes.albums ?? []
  };
}

/**
 * Send a parent → school message (POST /api/portal/messages).
 * NOTE: there is currently no GET endpoint for a parent inbox; the Messages tab
 * lists school notices from the summary payload. When a thread/inbox endpoint
 * exists (Phase 5 backlog), swap it in here.
 */
export async function sendParentMessage(input: { studentId?: string; type: string; subject: string; body: string }) {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await apiFetch(`${API_BASE_URL}/api/portal/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ parentUid: user.uid, ...input })
  });
  if (!response.ok) throw await responseError(response, "Unable to send message");
  const result = await readJson<{ ok?: boolean; error?: string }>(response);
  if (result.ok === false) {
    throw new ApiRequestError(result.error ?? "Unable to send message", "server");
  }
  return result;
}
