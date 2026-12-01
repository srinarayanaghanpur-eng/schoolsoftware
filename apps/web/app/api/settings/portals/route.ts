import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb, verifyBearerToken } from "@/lib/firebaseAdmin";
import { errorMessage, json, requirePermission } from "@/lib/apiUtils";
import { normalizePortalConfig } from "@/lib/portalConfig";
import { getPortalConfigServer, setPortalConfigServerCache } from "@/lib/portalConfigServer";
import { getSchoolId } from "@/lib/schoolScope";

export const dynamic = "force-dynamic";

const COLLECTION = "settings";
const DOC_ID = "portals";

const boolMapSchema = z.record(z.boolean()).optional();

const portalConfigSchema = z.object({
  portals: boolMapSchema,
  parentTabs: boolMapSchema,
  teacherTabs: boolMapSchema,
  modules: boolMapSchema
});

export async function GET(req: Request) {
  const token = await verifyBearerToken(req);
  if (!token) {
    return json({ ok: false, error: "Authentication required" }, { status: 401 });
  }

  try {
    const config = await getPortalConfigServer();
    return json({ ok: true, config });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to load portal settings") }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const auth = await requirePermission(req, "settings.edit");
  if (!auth) {
    return json({ ok: false, error: "Access denied" }, { status: 403 });
  }

  try {
    const parsed = portalConfigSchema.parse(await req.json());
    const nextConfig = normalizePortalConfig(parsed);
    await adminDb()
      .collection(COLLECTION)
      .doc(DOC_ID)
      .set(
        {
          ...nextConfig,
          schoolId: getSchoolId(auth),
          updatedBy: auth.uid,
          updatedByName: String(auth.name || auth.email || ""),
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
    setPortalConfigServerCache(nextConfig);
    return json({ ok: true, config: nextConfig });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to save portal settings") }, { status: 400 });
  }
}
