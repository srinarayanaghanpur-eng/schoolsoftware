import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/apiUtils";
import { aiLog } from "@/lib/ai/aiLogger";
import { AI_PERMISSIONS } from "@/lib/ai/aiPermissions";
import { buildLiveErpContext } from "@/lib/ai/liveContext";
import { getSchoolId } from "@/lib/schoolScope";
import { checkQuotaBeforeOp } from "@/lib/quota/firebaseQuotaGuard";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const token = await requirePermission(req, AI_PERMISSIONS.SUMMARIZE_REPORTS);
    if (!token) {
      return NextResponse.json({ ok: false, error: "Access denied. Missing permission: ai_agent.summarize_reports" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { className, academicYearId, refresh } = body as {
      className?: string;
      academicYearId?: string;
      refresh?: boolean;
    };
    const schoolId = getSchoolId(token);

    const fbQuota = await checkQuotaBeforeOp(schoolId, 10);
    if (!fbQuota.allowed) {
      return NextResponse.json({
        ok: false,
        error: fbQuota.message || "Firebase quota protection active.",
        mode: fbQuota.mode
      }, { status: 429 });
    }

    const live = await buildLiveErpContext({ schoolId, academicYearId, refresh: Boolean(refresh) });
    const summaryData = live.fee.summary;

    let classWiseDue = summaryData.classWiseDue;
    let topDueCases = summaryData.topDueCases;
    if (className) {
      classWiseDue = classWiseDue[className] ? { [className]: classWiseDue[className] } : {};
      topDueCases = topDueCases.filter((item) => item.className === className);
    }

    const classWiseSummary = Object.entries(classWiseDue)
      .map(([cls, data]) => ({
        class: cls,
        studentCount: data.count,
        totalDue: data.total
      }))
      .sort((a, b) => b.totalDue - a.totalDue);

    const totalDueAmount = className
      ? classWiseSummary.reduce((sum, row) => sum + row.totalDue, 0)
      : summaryData.totalDueAmount;
    const totalStudents = className
      ? classWiseSummary.reduce((sum, row) => sum + row.studentCount, 0)
      : summaryData.totalDueStudents;

    const reminderPlan =
      totalStudents > 0
        ? `Send reminders to ${totalStudents} student(s) with total dues of ₹${totalDueAmount.toLocaleString("en-IN")} (${live.academicYearName}). Prioritize ${classWiseSummary[0] ? `Class ${classWiseSummary[0].class} (₹${classWiseSummary[0].totalDue.toLocaleString("en-IN")})` : "highest due classes"} first.`
        : `No pending fee dues found for ${live.academicYearName}.`;

    const summary = {
      totalStudents,
      totalDueAmount,
      classWiseSummary,
      topDueCases,
      suggestedReminderPlan: reminderPlan,
      summaryUpdatedAt: live.syncedAt,
      academicYearName: live.academicYearName
    };

    await aiLog({
      schoolId,
      userId: token.uid,
      userName: (token.name as string) || "Unknown",
      role: (token.role as string) || "unknown",
      feature: "dues_summary",
      promptType: "summarize_dues",
      inputPreview: `Summarize dues (${live.academicYearName}, class=${className || "all"})`,
      outputPreview: `Students: ${totalStudents}, Due: Rs ${totalDueAmount}`,
      status: "success"
    });

    return NextResponse.json({
      ok: true,
      summary,
      filters: { className, academicYearId: live.academicYearId }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to summarize dues";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
