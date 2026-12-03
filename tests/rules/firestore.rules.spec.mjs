import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test, { after, before, beforeEach } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from "firebase/firestore";

const PROJECT_ID = "teacher-nara";
const RULES_PATH = path.resolve(process.cwd(), "firestore.rules");

let testEnv;

function ctx(uid, claims) {
  return testEnv.authenticatedContext(uid, claims).firestore();
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync(RULES_PATH, "utf8")
    }
  });
});

after(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (adminCtx) => {
    const db = adminCtx.firestore();
    await setDoc(doc(db, "users", "super-1"), { uid: "super-1", role: "super_admin", status: "active" });
    await setDoc(doc(db, "users", "admin-1"), { uid: "admin-1", role: "admin", status: "active" });
    await setDoc(doc(db, "users", "admin-inactive"), { uid: "admin-inactive", role: "admin", status: "inactive" });
    await setDoc(doc(db, "users", "principal-1"), { uid: "principal-1", role: "principal", status: "active" });
    await setDoc(doc(db, "users", "accountant-1"), { uid: "accountant-1", role: "accountant", status: "active" });
    await setDoc(doc(db, "users", "settings-1"), { uid: "settings-1", role: "settings_manager", status: "active" });
    await setDoc(doc(db, "users", "teacher-1"), { uid: "teacher-1", role: "teacher", teacherId: "t-1", status: "active" });
    await setDoc(doc(db, "users", "teacher-inactive"), { uid: "teacher-inactive", role: "teacher", teacherId: "t-2", status: "inactive" });
    await setDoc(doc(db, "users", "teacher-null"), { uid: "teacher-null", role: "teacher", status: "active" });
    await setDoc(doc(db, "users", "driver-1"), { uid: "driver-1", role: "driver", driverId: "d-1", status: "active" });
    await setDoc(doc(db, "users", "parent-1"), { uid: "parent-1", role: "parent", status: "active" });
    await setDoc(doc(db, "users", "parent-2"), { uid: "parent-2", role: "parent", status: "active" });
    await setDoc(doc(db, "users", "parent-inactive"), { uid: "parent-inactive", role: "parent", status: "inactive" });
    await setDoc(doc(db, "users", "admin-legacy"), { uid: "admin-legacy", role: "admin" });

    await setDoc(doc(db, "roles", "teacher"), { permissions: ["dashboard.view"] });
    await setDoc(doc(db, "roles", "admin"), { permissions: ["*"] });
    await setDoc(doc(db, "settings", "school"), { schoolName: "SNHS", biometricApiSecret: "secret-abc" });
    await setDoc(doc(db, "settings", "payment"), { upiId: "school@upi", payeeName: "SNHS" });
    await setDoc(doc(db, "teacher_faces", "t-1"), { teacherId: "t-1", embeddingEncrypted: "enc:v1:abc" });
    await setDoc(doc(db, "communication_settings", "sms"), { smsApiKey: "enc:v1:secret" });
    await setDoc(doc(db, "fee_reminder_settings", "main"), { whatsappApiKey: "enc:v1:secret" });
    await setDoc(doc(db, "telegram_admin_settings", "main"), { botToken: "enc:v1:secret" });
    await setDoc(doc(db, "approvals", "apr-1"), { entity: "student", status: "pending" });
    await setDoc(doc(db, "tasks", "tsk-1"), { title: "Internal task" });
    await setDoc(doc(db, "student_qr_tokens", "tok-1"), { details: { name: "Aarav" } });
    await setDoc(doc(db, "push_tokens", "ptok-1"), { uid: "parent-1", token: "expo-token" });
    await setDoc(doc(db, "teachers", "t-1"), { uid: "teacher-1", fullName: "Teacher One", status: "active" });
    await setDoc(doc(db, "teachers", "t-2"), { uid: "teacher-inactive", fullName: "Teacher Two", status: "inactive" });
    await setDoc(doc(db, "attendance", "t-1_2026-12-01"), { teacherId: "t-1", status: "present" });
    await setDoc(doc(db, "attendance", "null_doc"), { teacherId: null, status: "present" });
    await setDoc(doc(db, "students", "s-1"), { studentName: "Aarav", teacherId: "t-1" });
    await setDoc(doc(db, "students", "s-2"), { studentName: "Diya", teacherId: "t-2" });
    await setDoc(doc(db, "parent_student_links", "l-1"), { parentUid: "parent-1", studentId: "s-1" });
    await setDoc(doc(db, "parent_messages", "m-1"), { parentUid: "parent-1", body: "Hello" });
    await setDoc(doc(db, "homework_submissions", "sub-1"), { homeworkId: "hw-1", teacherId: "t-1", studentId: "s-1", parentUid: "parent-1" });
    await setDoc(doc(db, "surveys", "surv-1"), { title: "Staff Survey" });
    await setDoc(doc(db, "gallery_albums", "alb-1"), { title: "Internal Staff Event", visibility: "staff" });
    await setDoc(doc(db, "ptm_meetings", "ptm-1"), { title: "Class 5 PTM" });
    await setDoc(doc(db, "bank_accounts", "ba-1"), { bankName: "SBI", accountNumber: "enc:v1:123" });
    await setDoc(doc(db, "salary_reports", "sal-1"), { teacherId: "t-1", netSalary: 25000 });
    await setDoc(doc(db, "concessions", "con-1"), { studentId: "s-1", status: "pending", concessionAmount: 500 });
    await setDoc(doc(db, "drivers", "d-1"), { uid: "driver-1", name: "Driver One" });
    await setDoc(doc(db, "drivers", "d-2"), { uid: "driver-2", name: "Driver Two" });
    await setDoc(doc(db, "transport_trips", "trip-1"), { driverUid: "driver-1", routeId: "r-1" });
    await setDoc(doc(db, "transport_trips", "trip-2"), { driverUid: "driver-2", routeId: "r-2" });
    await setDoc(doc(db, "transport_trip_stops", "stop-1"), { driverUid: "driver-1", tripId: "trip-1" });
    await setDoc(doc(db, "transport_trip_stops", "stop-2"), { driverUid: "driver-2", tripId: "trip-2" });
    await setDoc(doc(db, "audit_logs", "aud-1"), { action: "user.role_changed" });
    await setDoc(doc(db, "activity_logs", "act-1"), { action: "api.request" });
    await setDoc(doc(db, "holidays", "hol-1"), { date: "2026-12-25", title: "Christmas" });
    await setDoc(doc(db, "notices", "not-1"), { title: "Holiday Notice" });
    await setDoc(doc(db, "exams", "ex-1"), { name: "Term 1" });
  });
});

test("unauthenticated clients cannot read or write any collection", async () => {
  const unauth = testEnv.unauthenticatedContext().firestore();
  for (const [col, id] of [
    ["users", "admin-1"],
    ["students", "s-1"],
    ["surveys", "surv-1"],
    ["gallery_albums", "alb-1"],
    ["ptm_meetings", "ptm-1"],
    ["settings", "school"],
    ["notices", "not-1"],
    ["holidays", "hol-1"],
    ["teacher_faces", "t-1"]
  ]) {
    await assertFails(getDoc(doc(unauth, col, id)));
  }
  await assertFails(setDoc(doc(unauth, "notices", "x"), { title: "pwn" }));
});

test("surveys, gallery_albums, and ptm_meetings block parents and drivers while allowing active staff", async () => {
  const parent = ctx("parent-1", { role: "parent", status: "active" });
  const driver = ctx("driver-1", { role: "driver", driverId: "d-1", status: "active" });
  const teacher = ctx("teacher-1", { role: "teacher", teacherId: "t-1", status: "active" });
  const principal = ctx("principal-1", { role: "principal", status: "active" });

  for (const col of [["surveys", "surv-1"], ["gallery_albums", "alb-1"], ["ptm_meetings", "ptm-1"]]) {
    await assertFails(getDoc(doc(parent, col[0], col[1])));
    await assertFails(getDoc(doc(driver, col[0], col[1])));
    await assertSucceeds(getDoc(doc(teacher, col[0], col[1])));
    await assertSucceeds(getDoc(doc(principal, col[0], col[1])));
  }
});

test("sensitive collections (settings, teacher_faces, audit_logs, activity_logs, salary_reports, bank_accounts) are strictly protected", async () => {
  const admin = ctx("admin-1", { role: "admin", status: "active" });
  const superAdmin = ctx("super-1", { role: "super_admin", status: "active" });
  const principal = ctx("principal-1", { role: "principal", status: "active" });
  const accountant = ctx("accountant-1", { role: "accountant", status: "active" });
  const settingsMgr = ctx("settings-1", { role: "settings_manager", status: "active" });
  const teacher = ctx("teacher-1", { role: "teacher", teacherId: "t-1", status: "active" });

  await assertFails(getDoc(doc(superAdmin, "settings", "school")));
  await assertFails(setDoc(doc(settingsMgr, "settings", "payment"), { upiId: "evil@upi" }, { merge: true }));
  await assertFails(getDoc(doc(superAdmin, "teacher_faces", "t-1")));
  await assertFails(getDoc(doc(superAdmin, "audit_logs", "aud-1")));
  await assertFails(getDoc(doc(superAdmin, "activity_logs", "act-1")));

  await assertSucceeds(getDoc(doc(admin, "bank_accounts", "ba-1")));
  await assertFails(getDoc(doc(principal, "bank_accounts", "ba-1")));
  await assertFails(getDoc(doc(accountant, "bank_accounts", "ba-1")));
  await assertFails(setDoc(doc(admin, "bank_accounts", "ba-2"), { bankName: "Fake" }));

  await assertSucceeds(getDoc(doc(admin, "salary_reports", "sal-1")));
  await assertFails(getDoc(doc(teacher, "salary_reports", "sal-1")));
  await assertFails(getDoc(doc(accountant, "salary_reports", "sal-1")));

  await assertFails(getDoc(doc(teacher, "communication_settings", "sms")));
  await assertFails(getDoc(doc(superAdmin, "fee_reminder_settings", "main")));
  await assertFails(getDoc(doc(superAdmin, "telegram_admin_settings", "main")));
  await assertFails(getDoc(doc(superAdmin, "approvals", "apr-1")));
  await assertFails(getDoc(doc(superAdmin, "tasks", "tsk-1")));
  await assertFails(getDoc(doc(superAdmin, "student_qr_tokens", "tok-1")));
  await assertFails(getDoc(doc(superAdmin, "push_tokens", "ptok-1")));

  // Role doc isolation: teacher reads own role doc, cannot enumerate admin role doc
  await assertSucceeds(getDoc(doc(teacher, "roles", "teacher")));
  await assertFails(getDoc(doc(teacher, "roles", "admin")));

  // Legacy token without status claim falls back cleanly to users/{uid} (defaults active unless inactive)
  const legacyAdmin = ctx("admin-legacy", { role: "admin" });
  const legacyInactiveParent = ctx("parent-inactive", { role: "parent" });
  await assertSucceeds(getDoc(doc(legacyAdmin, "students", "s-1")));
  await assertFails(getDoc(doc(legacyInactiveParent, "parent_messages", "m-1")));
});

test("inactive/disabled accounts are denied across all roles", async () => {
  const inactiveAdmin = ctx("admin-inactive", { role: "admin", status: "inactive" });
  const inactiveTeacher = ctx("teacher-inactive", { role: "teacher", teacherId: "t-2", status: "inactive" });
  const inactiveParent = ctx("parent-inactive", { role: "parent", status: "inactive" });

  await assertFails(getDoc(doc(inactiveAdmin, "students", "s-1")));
  await assertFails(getDoc(doc(inactiveAdmin, "bank_accounts", "ba-1")));
  await assertFails(getDoc(doc(inactiveTeacher, "teachers", "t-2")));
  await assertFails(getDoc(doc(inactiveTeacher, "holidays", "hol-1")));
  await assertFails(getDoc(doc(inactiveParent, "parent_messages", "m-1")));
  await assertFails(getDoc(doc(inactiveParent, "notices", "not-1")));
});

test("teacher isolation and null teacherId protection", async () => {
  const teacher1 = ctx("teacher-1", { role: "teacher", teacherId: "t-1", status: "active" });
  const teacherNull = ctx("teacher-null", { role: "teacher", status: "active" });

  await assertSucceeds(getDoc(doc(teacher1, "teachers", "t-1")));
  await assertFails(getDoc(doc(teacher1, "teachers", "t-2")));
  await assertFails(setDoc(doc(teacher1, "teachers", "t-1"), { baseSalary: 999999 }, { merge: true }));

  await assertSucceeds(getDoc(doc(teacher1, "students", "s-1")));
  await assertFails(getDoc(doc(teacher1, "students", "s-2")));

  await assertSucceeds(getDoc(doc(teacher1, "attendance", "t-1_2026-12-01")));
  await assertFails(getDoc(doc(teacherNull, "attendance", "null_doc")));
});

test("driver ownership and cross-user isolation", async () => {
  const driver1 = ctx("driver-1", { role: "driver", driverId: "d-1", status: "active" });

  await assertSucceeds(getDoc(doc(driver1, "drivers", "d-1")));
  await assertFails(getDoc(doc(driver1, "drivers", "d-2")));
  await assertSucceeds(getDoc(doc(driver1, "transport_trips", "trip-1")));
  await assertFails(getDoc(doc(driver1, "transport_trips", "trip-2")));
  await assertSucceeds(getDoc(doc(driver1, "transport_trip_stops", "stop-1")));
  await assertFails(getDoc(doc(driver1, "transport_trip_stops", "stop-2")));
  await assertFails(getDoc(doc(driver1, "students", "s-1")));
  await assertFails(getDoc(doc(driver1, "exams", "ex-1")));
});

test("parent ownership isolation and server-only writes enforcement", async () => {
  const parent1 = ctx("parent-1", { role: "parent", status: "active" });
  const parent2 = ctx("parent-2", { role: "parent", status: "active" });
  const principal = ctx("principal-1", { role: "principal", status: "active" });
  const teacher1 = ctx("teacher-1", { role: "teacher", teacherId: "t-1", status: "active" });

  await assertSucceeds(getDoc(doc(parent1, "parent_student_links", "l-1")));
  await assertFails(getDoc(doc(parent2, "parent_student_links", "l-1")));
  await assertSucceeds(getDoc(doc(parent1, "parent_messages", "m-1")));
  await assertFails(getDoc(doc(parent2, "parent_messages", "m-1")));
  await assertFails(setDoc(doc(parent1, "parent_messages", "m-2"), { parentUid: "parent-1", body: "Direct write" }));
  await assertFails(getDoc(doc(parent1, "students", "s-1")));

  await assertFails(setDoc(doc(parent1, "homework_submissions", "sub-2"), { parentUid: "parent-1", status: "graded" }));
  await assertFails(getDoc(doc(teacher1, "homework_submissions", "sub-1")));
  await assertFails(updateDoc(doc(teacher1, "homework_submissions", "sub-1"), { marks: 100 }));
  await assertFails(updateDoc(doc(principal, "concessions", "con-1"), { status: "approved", concessionAmount: 99999 }));
  await assertFails(deleteDoc(doc(ctx("super-1", { role: "super_admin", status: "active" }), "concessions", "con-1")));
});
