import { z } from "zod";

export const attendanceEventTypeSchema = z.enum(["checkin", "checkout"]);
export const attendanceSourceSchema = z.enum(["mobile", "biometric", "admin", "system"]);
export const verificationTypeSchema = z.enum(["face", "fingerprint", "card", "pin", "unknown"]);
export const attendanceStatusSchema = z.enum(["present", "late", "cl", "holiday", "absent", "not_marked"]);
export const requestStatusSchema = z.enum(["open", "resolved", "rejected"]);
export const leaveRequestStatusSchema = z.enum(["pending", "approved", "rejected"]);

export const mobileAttendancePayloadSchema = z.object({
  teacherId: z.string().min(1),
  eventType: attendanceEventTypeSchema,
  timestamp: z.string().datetime(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  accuracyMeters: z.number().optional(),
  // Android reports whether the OS location fix was mocked. Admins may still
  // submit test records; non-admin marks with this flag are rejected.
  isMockLocation: z.boolean().optional(),
  // Firebase Storage path for the optional attendance selfie. The server
  // stores the path only — never a public URL.
  selfieStoragePath: z.string().trim().max(500).optional(),
  deviceInfo: z.string().min(1),
  // Deterministic idempotency key minted by the mobile client
  // (teacherId:eventType:timestamp). Retries carry the same key so the
  // server can return the existing record instead of logging twice.
  clientRequestId: z.string().trim().min(1).max(200).optional(),
  // Offline-queue capture time (Phase 5). The server validates it against
  // server time and runs geofence/window checks against it, not sync time.
  capturedAt: z.string().datetime().optional()
});

export const biometricPayloadSchema = z.object({
  deviceId: z.string().min(1),
  biometricUserId: z.string().min(1),
  timestamp: z.string(),
  verificationType: verificationTypeSchema,
  eventType: attendanceEventTypeSchema
});

export const faceAttendanceSettingsSchema = z.object({
  enabled: z.boolean(),
  matchThreshold: z.number().min(0.3).max(0.99),
  requireLiveness: z.boolean(),
  allowSharedDevices: z.boolean(),
  allowSelfOnUnapprovedDevices: z.boolean(),
  modelVersion: z.string().trim().min(1).max(64)
});

export const faceEmbeddingSchema = z
  .array(z.number().finite())
  .min(64)
  .max(2048);

export const faceDeviceRegisterSchema = z.object({
  deviceId: z.string().trim().min(8).max(160),
  name: z.string().trim().min(1).max(120),
  platform: z.string().trim().min(1).max(40),
  appVersion: z.string().trim().max(40).optional()
});

export const faceDeviceActionSchema = z.object({
  deviceId: z.string().trim().min(8).max(160),
  action: z.enum(["approve", "reject", "revoke"])
});

export const faceEnrollmentSchema = z.object({
  teacherId: z.string().trim().min(1).max(160),
  embedding: faceEmbeddingSchema,
  modelVersion: z.string().trim().min(1).max(64),
  sampleCount: z.coerce.number().int().min(1).max(10),
  quality: z.number().min(0).max(1).optional()
});

export const faceAttendancePayloadSchema = mobileAttendancePayloadSchema.extend({
  deviceId: z.string().trim().min(8).max(160),
  observedEmbedding: faceEmbeddingSchema,
  modelVersion: z.string().trim().min(1).max(64),
  matchConfidence: z.number().min(0).max(1),
  livenessPassed: z.boolean().optional(),
  livenessScore: z.number().min(0).max(1).optional()
});

export const salaryRulesSchema = z.object({
  lateDeductionMode: z.enum(["none", "half_day", "fixed", "after_3_lates_one_day"]).optional(),
  fixedLateDeductionAmount: z.number().finite().min(0).optional(),
  afterLateCountDeductDays: z.number().int().min(1).max(30).optional(),
  manualDeductionDefault: z.number().finite().min(0).optional(),
  bonusDefault: z.number().finite().min(0).optional(),
  payrollCalculationMode: z.enum(["standard_monthly", "elapsed_till_date"]).optional(),
  deductOnlyMarkedAbsent: z.boolean().optional(),
  blockPaidClWhenZeroPresent: z.boolean().optional(),
  sandwichLeaveRule: z.boolean().optional(),
  lateDeductionEnabled: z.boolean().optional()
});

export const academicYearCreateSchema = z.object({
  name: z.string().trim().min(4), // e.g. "2026-27"
  startDate: z.string().trim().min(8),
  endDate: z.string().trim().min(8),
  isActive: z.boolean().optional().default(false)
});

const teacherBaseSchema = z.object({
  fullName: z.string().trim().min(2),
  phone: z.string().trim().optional().default(""),
  subject: z.string().trim().min(2),
  employeeId: z.string().trim().min(1),
  biometricUserId: z.string().trim().optional().default(""),
  baseSalary: z.coerce.number().nonnegative(),
  joiningDate: z.string().trim().optional().default(""),
  status: z.enum(["active", "inactive"]),
  employmentType: z.enum(["full_time", "part_time_morning", "part_time_afternoon"]).optional().default("full_time"),
  allowedCLPerMonth: z.coerce.number().int().min(0).optional().default(3),
  lateDeductionRule: z.enum(["none", "half_day", "fixed", "after_3_lates_one_day"]).optional().default("after_3_lates_one_day")
});

export const teacherFormSchema = teacherBaseSchema;

export const teacherLoginCreateSchema = teacherFormSchema
  .extend({
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string().min(8, "Confirm password must be at least 8 characters")
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Password and confirm password must match",
    path: ["confirmPassword"]
  });

export const teacherLoginUpdateSchema = teacherBaseSchema.extend({
  joiningDate: z.string().trim().optional(),
  allowedCLPerMonth: z.coerce.number().int().min(0).optional(),
  lateDeductionRule: z.enum(["none", "half_day", "fixed", "after_3_lates_one_day"]).optional()
});

export const passwordResetSchema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string().min(8, "Confirm password must be at least 8 characters")
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Password and confirm password must match",
    path: ["confirmPassword"]
  });

export const passwordResetRequestCreateSchema = z.object({
  loginId: z.string().trim().min(1, "Employee ID or Admin ID is required")
});

export const passwordResetRequestUpdateSchema = z.object({
  status: requestStatusSchema,
  adminNote: z.string().trim().optional().default("")
});

export const leaveRequestCreateSchema = z
  .object({
    startDate: z.string().trim().min(1),
    endDate: z.string().trim().min(1),
    reason: z.string().trim().min(3, "Leave reason is required")
  })
  .refine((value) => value.endDate >= value.startDate, {
    message: "End date must be after start date",
    path: ["endDate"]
  });

export const leaveRequestReviewSchema = z.object({
  status: z.enum(["approved", "rejected"]),
  adminNote: z.string().trim().optional().default("")
});

export const attendanceEditSchema = z.object({
  attendanceId: z.string().trim().min(1),
  teacherId: z.string().trim().min(1),
  date: z.string().trim().min(1),
  status: attendanceStatusSchema,
  checkInTime: z.string().trim().optional().default(""),
  checkOutTime: z.string().trim().optional().default(""),
  lateMinutes: z.coerce.number().int().min(0).optional().default(0),
  remarks: z.string().trim().optional().default(""),
  reason: z.string().trim().min(3, "Audit reason is required")
});

// ===== Phase 2 schemas =====
export const examTypeSchema = z.enum(["unit_test", "midterm", "final", "olympiad", "other"]);

export const examTimetableEntrySchema = z.object({
  subject: z.string().trim().min(1),
  date: z.string().trim().min(8),
  time: z.string().trim().min(1),
  maxMarks: z.coerce.number().positive().optional()
});

export const examCreateSchema = z.object({
  name: z.string().trim().min(1),
  academicYearId: z.string().trim().min(1),
  className: z.string().trim().min(1),
  section: z.string().trim().optional().default(""),
  examType: examTypeSchema,
  startDate: z.string().trim().min(8),
  endDate: z.string().trim().optional().default(""),
  maxMarks: z.coerce.number().positive(),
  timetable: z.array(examTimetableEntrySchema).optional().default([]),
  status: z.enum(["scheduled", "ongoing", "completed", "published"]).optional().default("scheduled")
});

export const examMarkEntrySchema = z.object({
  studentId: z.string().trim().min(1),
  subject: z.string().trim().min(1),
  marksObtained: z.coerce.number().min(0),
  maxMarks: z.coerce.number().positive(),
  grade: z.string().trim().optional().default(""),
  remarks: z.string().trim().optional().default("")
});

export const examMarksBulkSchema = z.object({
  marks: z.array(examMarkEntrySchema).min(1)
});

export const noticeChannelSchema = z.enum(["app", "whatsapp", "email"]);
export const noticeCategorySchema = z.enum(["school", "branch", "class", "holiday", "exam", "event", "fee", "emergency"]);

export const noticeCreateSchema = z.object({
  title: z.string().trim().min(1),
  body: z.string().trim().min(1),
  category: noticeCategorySchema.optional().default("school"),
  audienceRoles: z.array(z.string()).optional().default([]),
  audienceClasses: z.array(z.string()).optional().default([]),
  branch: z.string().trim().optional().default(""),
  channels: z.array(noticeChannelSchema).optional().default(["app"]),
  academicYearId: z.string().trim().optional().default("")
});

// ===== Phase 3 schemas =====
export const feeHeadSchema = z.object({
  name: z.string().trim().min(1),
  amount: z.coerce.number().nonnegative()
});

export const feeStructureCreateSchema = z.object({
  academicYearId: z.string().trim().min(1),
  className: z.string().trim().min(1),
  heads: z.array(feeHeadSchema).min(1)
});

export const paymentOrderSchema = z.object({
  studentId: z.string().trim().min(1),
  amount: z.coerce.number().positive(),
  paymentType: z.string().trim().optional().default("tuition"),
  feeType: z.string().trim().optional().default("tuition"),
  note: z.string().trim().optional().default(""),
  bankAccountId: z.string().trim().optional().default("")
});

export const paymentConfirmSchema = z.object({
  orderId: z.string().trim().min(1),
  transactionId: z.string().trim().optional().default(""),
  method: z.string().trim().optional().default("online"),
  bankAccountId: z.string().trim().optional().default("")
});

export const userStudentsLinkSchema = z.object({
  studentIds: z.array(z.string().trim().min(1))
});

// ===== Finance schemas =====
export const financePaymentMethodSchema = z.enum(["cash", "bank", "upi", "cheque", "card", "other"]);

export const expenseCreateSchema = z.object({
  category: z.string().trim().min(1),
  amount: z.coerce.number().positive(),
  date: z.string().trim().min(8),
  description: z.string().trim().min(1),
  vendor: z.string().trim().optional().default(""),
  paymentMethod: financePaymentMethodSchema.optional().default("cash"),
  academicYearId: z.string().trim().optional().default(""),
  bankAccountId: z.string().trim().optional().default("")
});

export const debitVoucherStatusSchema = z.enum(["active", "cancelled"]);

export const debitVoucherCreateSchema = z.object({
  date: z.string().trim().min(8),
  paidTo: z.string().trim().min(1, "Paid to is required"),
  towards: z.string().trim().min(1, "Towards / purpose is required"),
  expenseCategory: z.string().trim().min(1, "Expense category is required"),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  paymentMode: financePaymentMethodSchema.optional().default("cash"),
  notes: z.string().trim().optional().default(""),
  academicYearId: z.string().trim().optional().default(""),
  academicYear: z.string().trim().optional().default(""),
  cashAccountId: z.string().trim().optional().default(""),
  bankAccountId: z.string().trim().optional().default("")
});

export const expenseStatusUpdateSchema = z.object({
  status: z.enum(["approved", "rejected"])
});

export const incomeCreateSchema = z.object({
  category: z.string().trim().min(1),
  amount: z.coerce.number().positive(),
  date: z.string().trim().min(8),
  description: z.string().trim().min(1),
  source: z.string().trim().optional().default(""),
  paymentMethod: financePaymentMethodSchema.optional().default("cash"),
  academicYearId: z.string().trim().optional().default(""),
  bankAccountId: z.string().trim().optional().default("")
});

export const salaryAdvanceCreateSchema = z.object({
  teacherId: z.string().trim().min(1),
  amount: z.coerce.number().positive(),
  date: z.string().trim().min(8),
  reason: z.string().trim().optional().default("")
});

// ===== Finance (vendors/purchases/banking/invoices) schemas =====
export const vendorCreateSchema = z.object({
  name: z.string().trim().min(1),
  contact: z.string().trim().optional().default(""),
  phone: z.string().trim().optional().default(""),
  address: z.string().trim().optional().default(""),
  gstin: z.string().trim().optional().default("")
});

export const purchaseItemSchema = z.object({
  name: z.string().trim().min(1),
  qty: z.coerce.number().positive(),
  rate: z.coerce.number().nonnegative()
});

export const purchaseCreateSchema = z.object({
  vendorId: z.string().trim().min(1),
  billNo: z.string().trim().optional().default(""),
  date: z.string().trim().min(8),
  items: z.array(purchaseItemSchema).optional().default([]),
  amount: z.coerce.number().positive(),
  category: z.string().trim().optional().default("")
});

export const purchasePaySchema = z.object({
  amount: z.coerce.number().positive(),
  method: z.string().trim().optional().default("cash")
});

export const bankAccountCreateSchema = z.object({
  name: z.string().trim().min(1),
  bankName: z.string().trim().optional().default(""),
  accountNumber: z.string().trim().optional().default(""),
  openingBalance: z.coerce.number().optional().default(0)
});

export const bankTxnSchema = z.object({
  type: z.enum(["deposit", "withdrawal", "transfer"]),
  amount: z.coerce.number().positive(),
  date: z.string().trim().min(8),
  description: z.string().trim().optional().default(""),
  toAccountId: z.string().trim().optional().default("")
});

// ===== Installment schemas =====
export const installmentSchema = z.object({
  number: z.coerce.number().int().positive(),
  amount: z.coerce.number().positive(),
  dueDate: z.string().trim().min(8),
  status: z.enum(["pending", "paid", "overdue", "cancelled"]).optional().default("pending"),
  paidDate: z.string().trim().optional().default(""),
  paymentId: z.string().trim().optional().default("")
});

export const installmentPlanCreateSchema = z.object({
  studentId: z.string().trim().min(1),
  totalAmount: z.coerce.number().positive(),
  installments: z.array(installmentSchema).min(1),
  academicYearId: z.string().trim().min(1)
});

export const invoiceItemSchema = z.object({ name: z.string().trim().min(1), amount: z.coerce.number().nonnegative() });
export const invoiceCreateSchema = z.object({
  studentId: z.string().trim().min(1),
  items: z.array(invoiceItemSchema).min(1),
  date: z.string().trim().optional().default("")
});

// ===== Phase 4 schemas =====
export const vehicleCreateSchema = z.object({ regNo: z.string().trim().min(1), model: z.string().trim().optional().default(""), capacity: z.coerce.number().int().positive(), driverName: z.string().trim().optional().default(""), driverPhone: z.string().trim().optional().default("") });
export const routeStopSchema = z.object({ name: z.string().trim().min(1), fee: z.coerce.number().nonnegative() });
export const transportRouteCreateSchema = z.object({ name: z.string().trim().min(1), vehicleId: z.string().trim().optional().default(""), stops: z.array(routeStopSchema).min(1) });
export const transportAssignmentSchema = z.object({ studentId: z.string().trim().min(1), routeId: z.string().trim().min(1), stopName: z.string().trim().min(1), fee: z.coerce.number().nonnegative() });
export const fuelLogCreateSchema = z.object({ vehicleId: z.string().trim().min(1), date: z.string().trim().min(1), liters: z.coerce.number().positive(), costPerLiter: z.coerce.number().positive(), odometerReading: z.coerce.number().int().nonnegative().optional(), station: z.string().trim().optional().default(""), notes: z.string().trim().optional().default("") });
export const dailyKmLogCreateSchema = z.object({ vehicleId: z.string().trim().min(1), date: z.string().trim().min(1), startOdometer: z.coerce.number().int().nonnegative(), endOdometer: z.coerce.number().int().nonnegative(), notes: z.string().trim().optional().default("") });
export const maintenanceLogCreateSchema = z.object({ vehicleId: z.string().trim().min(1), date: z.string().trim().min(1), type: z.enum(["service", "repair", "parts", "other"]), description: z.string().trim().optional().default(""), cost: z.coerce.number().nonnegative(), mechanic: z.string().trim().optional().default(""), notes: z.string().trim().optional().default("") });
export const insuranceRecordCreateSchema = z.object({ vehicleId: z.string().trim().min(1), provider: z.string().trim().min(1), policyNo: z.string().trim().optional().default(""), premium: z.coerce.number().nonnegative(), startDate: z.string().trim().min(1), renewalDate: z.string().trim().min(1), notes: z.string().trim().optional().default("") });
export const driverCreateSchema = z.object({ name: z.string().trim().min(1), phone: z.string().trim().optional().default(""), salary: z.coerce.number().nonnegative().optional(), licenseExpiry: z.string().trim().optional().default(""), vehicleId: z.string().trim().optional().default(""), routeId: z.string().trim().optional().default(""), mode: z.enum(["first_day", "daily", "combined"]).optional().default("daily"), uid: z.string().trim().optional().default(""), status: z.enum(["active", "inactive"]).optional().default("active"), notes: z.string().trim().optional().default("") });
export const driverUpdateSchema = driverCreateSchema.partial();

export const transportTripModeSchema = z.enum(["first_day", "daily", "combined"]);
export const transportTripCreateSchema = z.object({
  direction: z.enum(["pickup", "drop"]),
  date: z.string().trim().min(8).optional()
});
export const transportTripStopSchema = z.object({
  stopIndex: z.coerce.number().int().nonnegative(),
  stopName: z.string().trim().min(1),
  boarded: z.coerce.number().int().nonnegative().default(0),
  alighted: z.coerce.number().int().nonnegative().default(0)
});
export const transportBaselineStopSchema = z.object({
  stopIndex: z.coerce.number().int().nonnegative(),
  stopName: z.string().trim().min(1),
  count: z.coerce.number().int().nonnegative()
});
export const transportBaselineSchema = z.object({
  routeId: z.string().trim().min(1),
  baselineDate: z.string().trim().min(8),
  stopCounts: z.array(transportBaselineStopSchema).min(1)
});

export const bookCreateSchema = z.object({ title: z.string().trim().min(1), author: z.string().trim().optional().default(""), isbn: z.string().trim().optional().default(""), category: z.string().trim().optional().default(""), copies: z.coerce.number().int().positive() });
export const bookUpdateSchema = bookCreateSchema.partial();
export const libraryIssueSchema = z.object({ bookId: z.string().trim().min(1), memberType: z.enum(["student", "staff"]), memberId: z.string().trim().min(1), memberName: z.string().trim().optional().default(""), dueDate: z.string().trim().min(8) });
export const libraryReturnSchema = z.object({ fine: z.coerce.number().nonnegative().optional().default(0) });

export const hostelRoomCreateSchema = z.object({ number: z.string().trim().min(1), type: z.string().trim().optional().default(""), capacity: z.coerce.number().int().positive() });
export const hostelRoomUpdateSchema = hostelRoomCreateSchema.partial();
export const hostelAllotmentSchema = z.object({ studentId: z.string().trim().min(1), roomId: z.string().trim().min(1), fromDate: z.string().trim().min(8) });
export const hostelAllotmentTransferSchema = z.object({ roomId: z.string().trim().min(1), fromDate: z.string().trim().optional().default("") });

export const inventoryItemCreateSchema = z.object({ name: z.string().trim().min(1), category: z.string().trim().optional().default(""), stock: z.coerce.number().int().nonnegative(), unitPrice: z.coerce.number().nonnegative(), minStock: z.coerce.number().int().nonnegative().optional().default(5) });
export const inventoryItemUpdateSchema = inventoryItemCreateSchema.partial();
export const inventoryStockAdjustSchema = z.object({ delta: z.coerce.number().int().refine((value) => value !== 0, "Adjustment cannot be zero"), reason: z.string().trim().optional().default("") });
export const inventorySaleSchema = z.object({ itemId: z.string().trim().min(1), qty: z.coerce.number().int().positive(), buyer: z.string().trim().optional().default(""), date: z.string().trim().optional().default("") });

// ===== Phase 4: Promotion =====
export const promotionTypeSchema = z.enum(["promote", "detain", "section_change"]);

export const promotionCreateSchema = z.object({
  promotionType: promotionTypeSchema,
  academicYearId: z.string().trim().min(1, "Target academic year is required"),
  studentIds: z.array(z.string().trim().min(1)).min(1, "At least one student must be selected"),
  fromClass: z.string().trim().min(1),
  fromSection: z.string().trim().optional().default(""),
  toClass: z.string().trim().optional().default(""),
  toSection: z.string().trim().optional().default(""),
  feeBalanceCarryForward: z.boolean().optional().default(false),
  requireApproval: z.boolean().optional().default(false),
  notes: z.string().trim().optional().default("")
});

// ===== Phase 0: Audit Log =====
export const auditLogSchema = z.object({
  action: z.string().trim().min(1),
  entityType: z.string().trim().min(1),
  entityId: z.string().trim().min(1),
  actorId: z.string().trim().min(1),
  actorRole: z.string().trim().min(1),
  oldValues: z.record(z.unknown()).optional().default({}),
  newValues: z.record(z.unknown()).optional().default({}),
  reason: z.string().trim().optional().default(""),
  branch: z.string().trim().optional().default(""),
  deviceInfo: z.string().trim().optional().default(""),
  ipAddress: z.string().trim().optional().default(""),
  approvalId: z.string().trim().optional().default(""),
  academicYearId: z.string().trim().optional().default("")
});

// ===== Phase 0: Approval Workflow =====
export const approvalRequestCreateSchema = z.object({
  requestType: z.string().trim().min(1),
  entityType: z.string().trim().min(1),
  entityId: z.string().trim().min(1),
  title: z.string().trim().min(1),
  description: z.string().trim().optional().default(""),
  payload: z.record(z.unknown()).optional().default({}),
  branch: z.string().trim().optional().default(""),
  academicYearId: z.string().trim().optional().default("")
});

export const approvalRequestReviewSchema = z.object({
  status: z.enum(["approved", "rejected"]),
  notes: z.string().trim().optional().default("")
});

// ===== Phase 0: Parent–Student Link =====
export const parentStudentLinkSchema = z.object({
  parentUid: z.string().trim().min(1),
  studentId: z.string().trim().min(1),
  relationship: z.enum(["father", "mother", "guardian", "other"]),
  isPrimary: z.boolean().optional().default(false)
});

// ===== Parent Account Management =====
export const parentCreateSchema = z.object({
  fullName: z.string().trim().min(2, "Name must be at least 2 characters"),
  phone: z.string().trim().min(10, "Phone must be at least 10 digits"),
  loginId: z.string().trim().min(3, "Login ID must be at least 3 characters"),
  email: z.string().email().optional().or(z.literal("")),
  password: z.string().min(8, "Password must be at least 8 characters"),
  confirmPassword: z.string().min(8, "Confirm password must be at least 8 characters")
}).refine((value) => value.password === value.confirmPassword, {
  message: "Password and confirm password must match",
  path: ["confirmPassword"]
});

export const parentUpdateSchema = z.object({
  fullName: z.string().trim().min(2).optional(),
  phone: z.string().trim().min(10).optional(),
  email: z.string().email().optional().or(z.literal(""))
});

// ===== Parent Messages =====
export const parentMessageTypeSchema = z.enum(["enquiry", "support_ticket", "complaint", "meeting_request"]);
export const parentMessageStatusSchema = z.enum(["open", "in_progress", "resolved"]);

export const parentMessageCreateSchema = z.object({
  parentUid: z.string().trim().optional(),
  studentId: z.string().trim().min(1),
  type: parentMessageTypeSchema,
  subject: z.string().trim().min(1, "Subject is required"),
  body: z.string().trim().min(1, "Message body is required")
});

export const parentMessageReplySchema = z.object({
  status: parentMessageStatusSchema,
  reply: z.string().trim().min(1, "Reply is required")
});

// ===== Homework (Phase 3) =====
export const homeworkStatusSchema = z.enum(["active", "completed", "cancelled"]);
export const homeworkSubmissionStatusSchema = z.enum(["pending", "submitted", "graded"]);

export const homeworkAttachmentSchema = z.object({
  name: z.string().trim().min(1),
  url: z.string().url().or(z.string().trim().min(1)),
});

export const homeworkCreateSchema = z.object({
  title: z.string().trim().min(1, "Title is required"),
  description: z.string().trim().min(1, "Description is required"),
  subject: z.string().trim().min(1, "Subject is required"),
  className: z.string().trim().min(1, "Class is required"),
  section: z.string().trim().optional().default(""),
  assignedDate: z.string().trim().min(8),
  dueDate: z.string().trim().min(8, "Due date is required"),
  attachments: z.array(homeworkAttachmentSchema).optional().default([]),
  status: homeworkStatusSchema.optional().default("active"),
  academicYearId: z.string().trim().min(1),
});

export const homeworkUpdateSchema = homeworkCreateSchema.partial();

export const homeworkSubmissionCreateSchema = z.object({
  homeworkId: z.string().trim().min(1),
  content: z.string().trim().optional().default(""),
  attachments: z.array(homeworkAttachmentSchema).optional().default([]),
});

export const homeworkSubmissionGradeSchema = z.object({
  status: homeworkSubmissionStatusSchema,
  grade: z.string().trim().optional().default(""),
  remarks: z.string().trim().optional().default(""),
});

// ===== Fee Reminder =====
export const feeReminderCreateSchema = z.object({
  studentId: z.string().trim().min(1),
  amount: z.coerce.number().positive(),
  dueDate: z.string().trim().min(8),
  note: z.string().trim().optional().default("")
});

// ===== Timetable (Phase 4) =====
export const dayOfWeekSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]);

export const timetableEntryCreateSchema = z.object({
  className: z.string().trim().min(1, "Class is required"),
  section: z.string().trim().optional().default(""),
  academicYearId: z.string().trim().min(1),
  dayOfWeek: dayOfWeekSchema,
  periodNumber: z.number().int().min(1, "Period number is required"),
  startTime: z.string().trim().regex(/^\d{2}:\d{2}$/, "Invalid time format (HH:MM)"),
  endTime: z.string().trim().regex(/^\d{2}:\d{2}$/, "Invalid time format (HH:MM)"),
  subject: z.string().trim().min(1, "Subject is required"),
  teacherId: z.string().trim().optional().default(""),
  teacherName: z.string().trim().optional().default(""),
  room: z.string().trim().optional().default(""),
  isBreak: z.boolean().optional().default(false),
});

export const timetableEntryUpdateSchema = timetableEntryCreateSchema.partial();

export const timetableBulkCreateSchema = z.object({
  entries: z.array(timetableEntryCreateSchema).min(1),
  replaceExisting: z.boolean().optional().default(false),
});

// ===== Certificates (Phase 9) =====
export const certificateTypeSchema = z.enum(["transfer", "character", "bonafide", "conduct", "general", "studyConductDob"]);
export const certificateStatusSchema = z.enum(["draft", "issued", "cancelled"]);

export const certificateCreateSchema = z.object({
  certificateType: certificateTypeSchema,
  certificateNumber: z.string().trim().optional().default(""),
  studentId: z.string().trim().min(1),
  studentName: z.string().trim().min(1, "Student name is required"),
  className: z.string().trim().min(1, "Class is required"),
  section: z.string().trim().optional().default(""),
  academicYearId: z.string().trim().min(1),
  issueDate: z.string().trim().min(8),
  template: z.string().trim().optional().default(""),
  data: z.record(z.string()).optional().default({}),
  status: certificateStatusSchema.optional().default("draft"),
  issuedByName: z.string().trim().optional().default(""),
  remarks: z.string().trim().optional().default(""),
});

export const certificateUpdateSchema = certificateCreateSchema.partial();

// ===== Online Exams =====
export const onlineExamQuestionSchema = z.object({
  id: z.string().trim().optional(),
  prompt: z.string().trim().min(1, "Question text is required"),
  options: z.array(z.string().trim()).min(2, "At least two options are required").max(6),
  correctIndex: z.coerce.number().int().min(0),
  marks: z.coerce.number().positive().optional().default(1)
});

export const onlineExamCreateSchema = z.object({
  title: z.string().trim().min(1, "Title is required"),
  description: z.string().trim().optional().default(""),
  academicYearId: z.string().trim().min(1),
  className: z.string().trim().min(1),
  section: z.string().trim().optional().default(""),
  subject: z.string().trim().optional().default(""),
  durationMinutes: z.coerce.number().int().min(5).max(300).optional().default(30),
  startAt: z.string().trim().optional().default(""),
  endAt: z.string().trim().optional().default(""),
  status: z.enum(["draft", "published", "closed"]).optional().default("draft"),
  negativeMarking: z.coerce.number().min(0).max(1).optional().default(0),
  questions: z.array(onlineExamQuestionSchema).min(1, "Add at least one question").max(100)
});

export const onlineExamUpdateSchema = onlineExamCreateSchema.partial();

export const onlineExamSubmitSchema = z.object({
  answers: z.record(z.coerce.number().int().min(0))
});
