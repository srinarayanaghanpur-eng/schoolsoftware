"use client";

import Link from "next/link";
import { ClipboardList, ShieldCheck, Smartphone, Users, Wallet } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { BiometricLogsPanel } from "@/components/BiometricLogsPanel";
import { useAdminSession } from "@/components/AdminSessionContext";

export default function BiometricPage() {
  const { role, loading, hasPermission } = useAdminSession();
  const isAllowedRole =
    role === "super_admin" || role === "admin" || role === "principal" || role === "accountant";
  const canView =
    isAllowedRole &&
    (hasPermission("attendance.view") ||
      hasPermission("payroll.view") ||
      hasPermission("salary.view") ||
      hasPermission("reports.view"));

  return (
    <>
      <PageHeader
        title="eSSL Biometric Logs & Devices"
        description="Review live eSSL machine punches across Teaching Faculty, Drivers, and Office/Support Staff, inspect unmapped Bio IDs, and verify attendance sync."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/staff"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dfe3f1] bg-white px-3.5 text-sm font-bold text-[#303247] hover:bg-[#f6f7fc]"
            >
              <Users size={15} /> Staff Directory
            </Link>
            <Link
              href="/admin/attendance"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dfe3f1] bg-white px-3.5 text-sm font-bold text-[#303247] hover:bg-[#f6f7fc]"
            >
              <ClipboardList size={15} /> Staff Attendance
            </Link>
            <Link
              href="/admin/face-attendance"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dfe3f1] bg-white px-3.5 text-sm font-bold text-[#303247] hover:bg-[#f6f7fc]"
            >
              <Smartphone size={15} /> Face Attendance
            </Link>
            <Link
              href="/admin/salary"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dfe3f1] bg-white px-3.5 text-sm font-bold text-[#303247] hover:bg-[#f6f7fc]"
            >
              <Wallet size={15} /> Salary &amp; Payroll
            </Link>
          </div>
        }
      />

      <section className="p-4 md:p-7">
        {loading ? (
          <div className="card p-6 text-sm font-semibold text-[#7d86a8]">Checking permissions...</div>
        ) : !canView ? (
          <div className="card flex items-start gap-3 border border-rose-200 bg-rose-50 p-6 text-sm font-semibold text-rose-700">
            <ShieldCheck size={18} className="mt-0.5 shrink-0" />
            <div>
              <p>Access denied.</p>
              <p className="mt-0.5 text-xs font-medium text-rose-600">
                You need `attendance.view` or `payroll.view` permission to view eSSL biometric punch logs.
              </p>
            </div>
          </div>
        ) : (
          <BiometricLogsPanel />
        )}
      </section>
    </>
  );
}
