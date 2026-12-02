import { NextRequest } from 'next/server';
import { adminDb } from "@/lib/firebaseAdmin";
import { requirePermission, json } from "@/lib/apiUtils";
import { createApprovalRequest } from "@/lib/approvalEngine";
import { decideConcessionRequest } from "@/lib/concessionApproval";
import { writeAuditLog } from "@/lib/auditLog";
import { syncTelegramApprovalCards } from "@/lib/telegram/telegramBot";

/**
 * GET /api/concessions/[id]
 * Get a specific concession
 */
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const db = adminDb();
  try {
    const auth = await requirePermission(request, "fees.view");
    if (!auth) return json({ success: false, error: "Unauthorized" }, { status: 401 });

    const docSnap = await db.collection('concessions').doc(params.id).get();

    if (!docSnap.exists) {
      return json(
        { success: false, error: 'Concession not found' },
        { status: 404 }
      );
    }

    return json({
      success: true,
      data: { id: docSnap.id, ...docSnap.data() }
    });
  } catch (error) {
    console.error('Error fetching concession:', error);
    return json(
      { success: false, error: 'Failed to fetch concession' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/concessions/[id]
 * Update concession (approve/reject or edit pending)
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const db = adminDb();
  try {
    const body = await request.json();
    const { status, approvalNotes, concessionAmount, validUpto } = body;
    const isDecision = status === "approved" || status === "rejected";
    const auth = await requirePermission(request, isDecision ? "fees.approve" : "fees.edit");
    if (!auth) {
      return json(
        { success: false, error: isDecision ? "Concession approval requires fees.approve permission." : "Access denied" },
        { status: 403 }
      );
    }

    const actorId = auth.uid;

    const docRef = db.collection('concessions').doc(params.id);
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      return json(
        { success: false, error: 'Concession not found' },
        { status: 404 }
      );
    }

    const concession = docSnap.data();
    if (!concession) {
      return json(
        { success: false, error: 'Concession data is unavailable' },
        { status: 500 }
      );
    }

    // Prepare update data
    const updateData: any = {
      updatedAt: new Date()
    };

    if (status && (status === "approved" || status === "rejected")) {
      const outcome = await decideConcessionRequest({
        concessionId: params.id,
        status,
        approvalNotes,
        actorId,
        actorRole: String(auth.role || "admin"),
        channel: "web"
      });

      if (!outcome.ok) {
        return json({ success: false, error: outcome.error }, { status: outcome.statusCode });
      }

      if (outcome.alreadyProcessed) {
        return json({ success: true, alreadyProcessed: true, data: outcome.data });
      }

      await createApprovalRequest({
        requestType: "concession",
        entityType: "concession",
        entityId: params.id,
        title: `Concession ${status} — ${String(outcome.data.studentName || outcome.data.studentId || params.id)}`,
        description: approvalNotes || `${status} by ${actorId}`,
        requestedBy: actorId,
        skipTelegramAlert: true,
        payload: {
          ...body,
          concessionData: outcome.data,
          finalStatus: status
        }
      });

      await syncTelegramApprovalCards({
        source: "concession",
        sourceId: params.id,
        decision: status,
        actorName: String(auth.name || auth.email || actorId),
        channelLabel: "Web / Desktop ERP"
      });

      return json({ success: true, data: outcome.data });
    }

    if (concession.status === 'pending') {
      // Edit pending concession
      const updates: any = {};
      if (concessionAmount !== undefined) {
        updates.concessionAmount = concessionAmount;
      }
      if (validUpto !== undefined) {
        updates.validUpto = new Date(validUpto);
      }

      updateData.history = [
        ...(concession.history || []),
        {
          action: 'edited',
          changedBy: actorId,
          changedAt: new Date(),
          oldData: { ...updates },
          newData: updates
        }
      ];

      Object.assign(updateData, updates);
    }

    await docRef.update(updateData);

    // Log audit
    await db.collection('feeAuditLogs').add({
      action: 'concession_updated',
      entityType: 'concession',
      entityId: params.id,
      studentId: concession.studentId,
      changes: {
        oldData: { status: concession.status },
        newData: { status: updateData.status || concession.status }
      },
      userId: actorId,
      timestamp: new Date()
    });

    await writeAuditLog({
      action: 'concession.updated',
      entityType: 'concession',
      entityId: params.id,
      actorId,
      actorRole: "admin",
      oldValues: { status: concession.status } as Record<string, unknown>,
      newValues: { status: updateData.status || concession.status } as Record<string, unknown>,
      reason: approvalNotes ?? undefined
    });

    return json({
      success: true,
      data: { id: params.id, ...concession, ...updateData }
    });
  } catch (error) {
    console.error('Error updating concession:', error);
    return json(
      { success: false, error: 'Failed to update concession' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/concessions/[id]
 * Delete concession (only pending)
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const db = adminDb();
  try {
    const auth = await requirePermission(request, "fees.delete");
    if (!auth) return json({ success: false, error: "Unauthorized" }, { status: 401 });

    const actorId = auth.uid;
    const docRef = db.collection('concessions').doc(params.id);
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      return json(
        { success: false, error: 'Concession not found' },
        { status: 404 }
      );
    }

    const concession = docSnap.data();
    if (!concession) {
      return json(
        { success: false, error: 'Concession data is unavailable' },
        { status: 500 }
      );
    }

    if (concession.status !== 'pending') {
      return json(
        { success: false, error: 'Can only delete pending concessions' },
        { status: 400 }
      );
    }

    // Mark as rejected instead of deleting
    await docRef.update({
      status: 'rejected',
      isActive: false,
      updatedAt: new Date(),
      history: [
        ...(concession.history || []),
        {
          action: 'deleted',
          changedBy: actorId,
          changedAt: new Date(),
          oldData: { status: concession.status },
          newData: { status: 'rejected' }
        }
      ]
    });

    // Log audit
    await db.collection('feeAuditLogs').add({
      action: 'concession_deleted',
      entityType: 'concession',
      entityId: params.id,
      studentId: concession.studentId,
      changes: {
        oldData: concession,
        newData: {}
      },
      userId: actorId,
      timestamp: new Date()
    });

    await writeAuditLog({
      action: "concession.deleted",
      entityType: "concession",
      entityId: params.id,
      actorId,
      actorRole: "admin",
      oldValues: { status: concession.status } as Record<string, unknown>,
      newValues: { status: "rejected" } as Record<string, unknown>
    });

    return json({ success: true });
  } catch (error) {
    console.error('Error deleting concession:', error);
    return json(
      { success: false, error: 'Failed to delete concession' },
      { status: 500 }
    );
  }
}

