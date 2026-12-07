import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { DEFAULT_SETTINGS, salaryRulesSchema } from "@sri-narayana/shared";
import { adminDb, verifyBearerToken } from "@/lib/firebaseAdmin";
import { errorMessage, json, resolveRole } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { getSchoolSettings, invalidateSchoolSettingsCache } from "@/lib/firestoreServer";
import { normalizePortalConfig } from "@/lib/portalConfig";
import { getPortalConfigServer, setPortalConfigServerCache } from "@/lib/portalConfigServer";

export const dynamic = "force-dynamic";

const payrollSettingsPatchSchema = z.object({
  salaryRules: salaryRulesSchema.optional(),
  payrollModuleEnabled: z.boolean().optional(),
  teacherSalaryTabEnabled: z.boolean().optional(),
  payrollPages: z
    .object({
      salaryGeneration: z.boolean().optional(),
      salaryAdvances: z.boolean().optional(),
      salaryApprovals: z.boolean().optional(),
      salarySlipsPrint: z.boolean().optional()
    })
    .optional()
});

/**
 * GET /api/settings/payroll
 * Readable by authenticated back-office/teacher callers so UI displays live synced rules.
 */
export async function GET(req: Request) {
  const token = await verifyBearerToken(req);
  if (!token) {
    return json({ ok: false, error: "Authentication required" }, { status: 401 });
  }
  const role = await resolveRole(token);
  if (!role) {
    return json({ ok: false, error: "Access denied" }, { status: 403 });
  }

  try {
    const [schoolSettings, portalConfig] = await Promise.all([
      getSchoolSettings(),
      getPortalConfigServer()
    ]);
    return json({
      ok: true,
      salaryRules: {
        ...DEFAULT_SETTINGS.salaryRules,
        ...(schoolSettings.salaryRules ?? {})
      },
      payrollModuleEnabled: portalConfig.modules.payroll,
      teacherSalaryTabEnabled: portalConfig.teacherTabs.salary,
      payrollPages: portalConfig.payrollPages,
      canEditPayrollSettings: role === "settings_manager"
    });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to load payroll settings") }, { status: 500 });
  }
}

/**
 * PATCH /api/settings/payroll
 * Settings Manager ONLY: updates salaryRules + synced payroll page switches.
 */
export async function PATCH(req: Request) {
  const token = await verifyBearerToken(req);
  if (!token) {
    return json({ ok: false, error: "Authentication required" }, { status: 401 });
  }
  const role = await resolveRole(token);
  if (role !== "settings_manager") {
    return json(
      { ok: false, error: "Only Settings Manager may modify payroll switches and rules." },
      { status: 403 }
    );
  }

  try {
    const parsed = payrollSettingsPatchSchema.parse(await req.json());
    const [currentSchool, currentPortals] = await Promise.all([
      getSchoolSettings(),
      getPortalConfigServer()
    ]);

    const nextSalaryRules = {
      ...DEFAULT_SETTINGS.salaryRules,
      ...(currentSchool.salaryRules ?? {}),
      ...(parsed.salaryRules ?? {})
    };

    const nextPortals = normalizePortalConfig({
      ...currentPortals,
      modules: {
        ...currentPortals.modules,
        ...(typeof parsed.payrollModuleEnabled === "boolean" ? { payroll: parsed.payrollModuleEnabled } : {})
      },
      teacherTabs: {
        ...currentPortals.teacherTabs,
        ...(typeof parsed.teacherSalaryTabEnabled === "boolean" ? { salary: parsed.teacherSalaryTabEnabled } : {})
      },
      payrollPages: {
        ...currentPortals.payrollPages,
        ...(parsed.payrollPages ?? {})
      }
    });

    const db = adminDb();
    await Promise.all([
      db
        .collection("settings")
        .doc("school")
        .set(
          {
            salaryRules: nextSalaryRules,
            updatedBy: token.uid,
            updatedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        ),
      db
        .collection("settings")
        .doc("portals")
        .set(
          {
            ...nextPortals,
            updatedBy: token.uid,
            updatedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        )
    ]);

    invalidateSchoolSettingsCache();
    setPortalConfigServerCache(nextPortals);

    await writeAuditLog({
      action: "settings.payroll_updated",
      entityType: "settings",
      entityId: "payroll",
      actorId: token.uid,
      actorRole: role,
      newValues: {
        salaryRules: nextSalaryRules,
        payrollModuleEnabled: nextPortals.modules.payroll,
        teacherSalaryTabEnabled: nextPortals.teacherTabs.salary,
        payrollPages: nextPortals.payrollPages
      }
    }).catch(() => undefined);

    return json({
      ok: true,
      salaryRules: nextSalaryRules,
      payrollModuleEnabled: nextPortals.modules.payroll,
      teacherSalaryTabEnabled: nextPortals.teacherTabs.salary,
      payrollPages: nextPortals.payrollPages
    });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to save payroll settings") }, { status: 400 });
  }
}
