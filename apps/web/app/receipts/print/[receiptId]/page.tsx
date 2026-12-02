"use client";

import { AuthGate } from "@/components/AuthGate";
import { ReceiptPreviewClient } from "@/components/receipts/ReceiptPreviewClient";
import { ROLES } from "@sri-narayana/shared";
import { useParams, useSearchParams } from "next/navigation";

export default function ReceiptPrintPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const receiptId = params?.receiptId as string;
  const autoDownload = searchParams.get("download") === "1";
  return (
    <AuthGate roles={ROLES}>
      <ReceiptPreviewClient
        receiptId={receiptId}
        autoPrint={!autoDownload}
        autoDownload={autoDownload}
        showShareActions={false}
      />
    </AuthGate>
  );
}
