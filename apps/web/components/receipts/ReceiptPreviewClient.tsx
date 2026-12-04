"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { ArrowLeft, Clipboard, Columns2, Download, Link2, MessageCircle, Printer, Send } from "lucide-react";
import { DocumentTemplateRenderer } from "@/components/templates/DocumentTemplateRenderer";
import type { DigitalFeeReceiptRecord } from "@/lib/receiptService";
import { adminApiRequest } from "@/lib/adminApiClient";
import { printCurrentPage, savePagePdf } from "@/lib/desktopBridge";
import { buildTemplateValues } from "@/lib/templatePlaceholders";
import { useActiveTemplate } from "@/lib/useActiveTemplate";
import { SCHOOL_CONTACT } from "@sri-narayana/shared";
import { ReceiptA4Page } from "./ReceiptA4Page";

function formatINR(value: number) {
  return Number(value || 0).toLocaleString("en-IN");
}

function formatDate(value: string) {
  const date = value ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? value.slice(0, 10) : date.toLocaleDateString("en-GB");
}

function parentMobileForLink(value: string) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";
  const tenDigit = digits.length > 10 ? digits.slice(-10) : digits;
  return tenDigit.length === 10 ? `91${tenDigit}` : tenDigit;
}

function buildParentMessage(receipt: DigitalFeeReceiptRecord, receiptUrl?: string) {
  return [
    "Dear Parent,",
    `Fee payment received for ${receipt.studentName || "student"}.`,
    "",
    `Receipt No: ${receipt.receiptNo}`,
    `Amount Paid: ₹${formatINR(receipt.totalPaid)}`,
    `Balance Due: ₹${formatINR(receipt.balanceDue)}`,
    `Date: ${formatDate(receipt.paymentDate)}`,
    ...(receiptUrl ? ["", `View receipt: ${receiptUrl}`] : []),
    "",
    "Sri Narayana High School"
  ].join("\n");
}

export function ReceiptPreviewClient({
  receiptId,
  autoPrint = false,
  autoDownload = false,
  printOnly = false,
  showShareActions = true,
  backHref = "/admin/payments",
  backLabel = "Back to Fee Collection"
}: {
  receiptId: string;
  autoPrint?: boolean;
  autoDownload?: boolean;
  printOnly?: boolean;
  showShareActions?: boolean;
  backHref?: string;
  backLabel?: string;
}) {
  const [receipt, setReceipt] = useState<DigitalFeeReceiptRecord | null>(null);
  const [canPrint, setCanPrint] = useState(false);
  const [canMarkPrinted, setCanMarkPrinted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [openwaSending, setOpenwaSending] = useState(false);
  const [openwaSentMsg, setOpenwaSentMsg] = useState<string | null>(null);
  const [receiptUrl, setReceiptUrl] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [layoutMode, setLayoutMode] = useState<"dual" | "single">("dual");
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [hasAutoPrinted, setHasAutoPrinted] = useState(false);
  const [hasAutoDownloaded, setHasAutoDownloaded] = useState(false);
  const [useCustomTemplate, setUseCustomTemplate] = useState(true);
  const { template: activeReceiptTemplate, isCustomOverride } = useActiveTemplate("fee_receipt");
  const receiptDocId = receipt?.id ?? "";

  useEffect(() => {
    if (!receiptId) return;
    setLoading(true);
    setError(null);
    adminApiRequest<{ ok: true; receipt: DigitalFeeReceiptRecord; canPrint?: boolean; canMarkPrinted?: boolean }>(`/api/receipts/${encodeURIComponent(receiptId)}`, undefined, { fresh: true })
      .then((result) => {
        setReceipt(result.receipt);
        setCanPrint(Boolean(result.canPrint));
        setCanMarkPrinted(result.canMarkPrinted === undefined ? Boolean(result.canPrint) : Boolean(result.canMarkPrinted));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load receipt."))
      .finally(() => setLoading(false));
  }, [receiptId]);

  useEffect(() => {
    if (!receiptDocId || !showShareActions || printOnly) {
      setReceiptUrl("");
      return;
    }
    let cancelled = false;
    adminApiRequest<{ ok: true; url: string }>(
      `/api/receipts/${encodeURIComponent(receiptDocId)}/share-link`,
      { method: "POST", body: JSON.stringify({}) }
    )
      .then((result) => {
        if (!cancelled && typeof result.url === "string") setReceiptUrl(result.url);
      })
      .catch(() => {
        if (!cancelled) setReceiptUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [printOnly, receiptDocId, showShareActions]);

  const message = useMemo(() => receipt ? buildParentMessage(receipt, receiptUrl || undefined) : "", [receipt, receiptUrl]);
  const mobile = useMemo(() => receipt ? parentMobileForLink(receipt.mobile) : "", [receipt]);
  const whatsappUrl = mobile && message ? `https://wa.me/${mobile}?text=${encodeURIComponent(message)}` : "";
  const smsUrl = mobile && message ? `sms:${mobile}?body=${encodeURIComponent(message)}` : "";

  const markPrinted = useCallback(async () => {
    if (!receipt || !canMarkPrinted) return receipt;
    const result = await adminApiRequest<{ ok: true; receipt: DigitalFeeReceiptRecord }>(
      `/api/receipts/${encodeURIComponent(receipt.id)}`,
      { method: "PATCH", body: JSON.stringify({ action: "markPrinted" }) }
    );
    setReceipt(result.receipt);
    return result.receipt;
  }, [canMarkPrinted, receipt]);

  const handlePrint = useCallback(async () => {
    if (!canPrint) return;
    await markPrinted().catch(() => undefined);
    await printCurrentPage();
  }, [canPrint, markPrinted]);

  const handleDownloadPdf = useCallback(async () => {
    if (!canPrint) return;
    await markPrinted().catch(() => undefined);
    const receiptNo = receipt?.receiptNo || receiptId;
    const fileName = `Receipt-${receiptNo}.pdf`;
    const pdf = await savePagePdf(fileName);
    if (pdf) {
      if (!pdf.ok && !pdf.canceled) setError(pdf.error || "Could not save the PDF.");
      return;
    }
    const previousTitle = document.title;
    document.title = `Receipt-${receiptNo}`;
    try {
      await printCurrentPage();
    } finally {
      window.setTimeout(() => {
        document.title = previousTitle;
      }, 600);
    }
  }, [canPrint, markPrinted, receipt?.receiptNo, receiptId]);

  useEffect(() => {
    if (!autoPrint || autoDownload || hasAutoPrinted || !receipt || !canPrint) return;
    setHasAutoPrinted(true);
    setTimeout(() => {
      handlePrint();
    }, 250);
  }, [autoDownload, autoPrint, canPrint, handlePrint, hasAutoPrinted, receipt]);

  useEffect(() => {
    if (!autoDownload || hasAutoDownloaded || !receipt || !canPrint) return;
    setHasAutoDownloaded(true);
    setTimeout(() => {
      void handleDownloadPdf();
    }, 250);
  }, [autoDownload, canPrint, handleDownloadPdf, hasAutoDownloaded, receipt]);

  const copySmsText = async () => {
    if (!message) return;
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Clipboard access was blocked by the browser.");
    }
  };

  const copyReceiptLink = async () => {
    if (!receiptUrl) return;
    try {
      await navigator.clipboard.writeText(receiptUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setError("Clipboard access was blocked by the browser.");
    }
  };

  const sendViaOpenWa = async () => {
    if (!receipt || !mobile || !message || openwaSending) return;
    setOpenwaSending(true);
    setError(null);
    setOpenwaSentMsg(null);
    try {
      const res = await adminApiRequest<{ sent: number; failed: number; results: Array<{ ok: boolean; error?: string }> }>(
        "/api/admin/openwa/send",
        {
          method: "POST",
          body: JSON.stringify({
            message,
            recipients: [
              {
                name: receipt.studentName,
                parentName: receipt.parentName,
                admissionNumber: receipt.admissionNo,
                className: receipt.className,
                section: receipt.section,
                dueAmount: receipt.balanceDue,
                phone: receipt.mobile,
                studentId: receipt.studentId
              }
            ]
          })
        }
      );
      if (res.sent > 0) setOpenwaSentMsg("Sent via OpenWA");
      else setError(res.results?.[0]?.error || "OpenWA could not deliver this message.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "OpenWA gateway is unavailable or not configured.");
    } finally {
      setOpenwaSending(false);
    }
  };

  useEffect(() => {
    if (!receipt) {
      setQrDataUrl("");
      return;
    }
    const payload = receiptUrl || `RECEIPT:${receipt.receiptNo}|ADM:${receipt.admissionNo}|PAID:${receipt.totalPaid}`;
    let cancelled = false;
    QRCode.toDataURL(payload, { margin: 1, width: 120 })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [receipt, receiptUrl]);

  if (loading) {
    return (
      <div className="erp-app flex min-h-screen items-center justify-center bg-background text-foreground">
        <div className="text-sm font-semibold text-muted-foreground">Loading receipt...</div>
      </div>
    );
  }

  if (error || !receipt) {
    return (
      <div className="erp-app flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
        <div className="card max-w-md p-8 text-center">
          <p className="text-sm font-semibold text-destructive">{error || "Receipt not found"}</p>
          <Link href={backHref} className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-primary hover:underline">
            <ArrowLeft size={16} /> {backLabel}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={printOnly ? "erp-app min-h-screen bg-white print:min-h-0 print:h-auto" : "erp-app min-h-screen bg-background text-foreground print:min-h-0 print:h-auto print:bg-white"}>
      {!printOnly && (
        <div className="no-print mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-4 py-5">
          <Link href={backHref} className="inline-flex items-center gap-2 text-sm font-bold text-primary hover:underline">
            <ArrowLeft size={16} /> {backLabel}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            {activeReceiptTemplate && (
              <span className="rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
                Template: {activeReceiptTemplate.name}
              </span>
            )}
            <button
              type="button"
              onClick={() => setLayoutMode((m) => (m === "dual" ? "single" : "dual"))}
              className="btn-secondary text-xs"
              title="Toggle between Office + Student Dual Copy and Single Copy"
            >
              <Columns2 size={14} /> {layoutMode === "dual" ? "Dual Copy" : "Single Copy"}
            </button>
            {layoutMode === "dual" && (
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === "portrait" ? "landscape" : "portrait"))}
                className="btn-secondary text-xs"
              >
                {orientation === "portrait" ? "Portrait A4" : "Landscape A4"}
              </button>
            )}
            {isCustomOverride && activeReceiptTemplate && activeReceiptTemplate.format !== "docx" && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-primary">
                <input
                  type="checkbox"
                  checked={useCustomTemplate}
                  onChange={(e) => setUseCustomTemplate(e.target.checked)}
                />
                Use custom layout
              </label>
            )}
            {canPrint && (
              <>
                <button onClick={handlePrint} className="btn-primary text-sm">
                  <Printer size={16} /> Print Receipt
                </button>
                <button onClick={handleDownloadPdf} className="btn-secondary text-sm">
                  <Download size={16} /> Download PDF
                </button>
              </>
            )}
            {showShareActions && whatsappUrl && (
              <>
                <button
                  type="button"
                  onClick={() => void sendViaOpenWa()}
                  disabled={openwaSending}
                  className="btn-secondary text-sm"
                  title="Send receipt directly using self-hosted OpenWA Gateway"
                >
                  <Send size={15} /> {openwaSending ? "Sending…" : openwaSentMsg ?? "Auto-Send OpenWA"}
                </button>
                <a href={whatsappUrl} target="_blank" rel="noreferrer" className="btn-secondary text-sm">
                  <MessageCircle size={16} /> Send via wa.me
                </a>
              </>
            )}
            {showShareActions && smsUrl && (
              <a href={smsUrl} className="btn-secondary text-sm">
                <Send size={16} /> Send SMS
              </a>
            )}
            {showShareActions && receiptUrl && (
              <button type="button" onClick={copyReceiptLink} className="btn-secondary text-sm">
                <Link2 size={16} /> {linkCopied ? "Link Copied" : "Copy Receipt Link"}
              </button>
            )}
            {showShareActions && (
              <button type="button" onClick={copySmsText} className="btn-secondary text-sm">
                <Clipboard size={16} /> {copied ? "Copied" : "Copy SMS Text"}
              </button>
            )}
          </div>
        </div>
      )}
      {isCustomOverride && activeReceiptTemplate && activeReceiptTemplate.format !== "docx" && useCustomTemplate ? (
        <div id="receipt-print-area" className="mx-auto max-w-[210mm] bg-white p-4 shadow-sm print:m-0 print:p-0 print:shadow-none">
          <DocumentTemplateRenderer
            template={activeReceiptTemplate}
            values={buildTemplateValues({
              receipt: {
                ...receipt,
                receiptNumber: receipt.receiptNumber || receipt.receiptNo,
                amountPaid: receipt.totalPaid,
                balanceDue: receipt.balanceDue,
                paymentMethod: receipt.paymentMode,
                paymentType: receipt.feeItems?.map((f) => f.type).filter(Boolean).join(", "),
                paymentDate: receipt.paymentDate
              },
              student: {
                studentName: receipt.studentName,
                admissionNumber: receipt.admissionNo,
                className: receipt.className,
                section: receipt.section,
                fatherName: receipt.parentName,
                parentMobile: receipt.mobile,
                academicYearName: receipt.academicYear
              },
              school: SCHOOL_CONTACT
            })}
          />
        </div>
      ) : (
        <div className="overflow-x-auto pb-8 print:overflow-visible print:pb-0">
          <ReceiptA4Page
            receipt={receipt}
            layoutMode={layoutMode}
            orientation={layoutMode === "single" ? "portrait" : orientation}
            qrDataUrl={qrDataUrl}
          />
        </div>
      )}
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #receipt-print-area,
          #receipt-print-area * {
            visibility: visible !important;
          }
          #receipt-print-area {
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
          }
        }
      `}</style>
    </div>
  );
}
