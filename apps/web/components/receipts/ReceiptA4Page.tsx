import type { DigitalFeeReceiptRecord } from "@/lib/receiptService";
import { DigitalFeeReceipt } from "./DigitalFeeReceipt";

export function ReceiptA4Page({
  receipt,
  layoutMode = "dual",
  orientation = "portrait",
  qrDataUrl
}: {
  receipt: DigitalFeeReceiptRecord;
  layoutMode?: "dual" | "single";
  orientation?: "portrait" | "landscape";
  qrDataUrl?: string;
}) {
  const isLandscape = orientation === "landscape";
  const isDual = layoutMode === "dual";

  return (
    <>
      <div
        id="receipt-print-area"
        className={`receipt-a4-page theme-preserve-light ${isLandscape ? "is-landscape" : "is-portrait"} ${
          isDual ? "is-dual" : "is-single"
        }`}
      >
        <DigitalFeeReceipt receipt={receipt} copyLabel={isDual ? "OFFICE COPY" : undefined} qrDataUrl={qrDataUrl} />
        {isDual && (
          <>
            <div className="receipt-cut-line" aria-hidden="true">
              <span>✂ Fold / Tear Here</span>
            </div>
            <DigitalFeeReceipt receipt={receipt} copyLabel="STUDENT COPY" qrDataUrl={qrDataUrl} />
          </>
        )}
      </div>
      <style jsx global>{`
        .receipt-a4-page {
          width: 210mm;
          min-height: 297mm;
          margin: 0 auto;
          background: #fff;
          padding: 7mm 8mm;
          color: #111827;
          box-sizing: border-box;
          font-family: Arial, Helvetica, sans-serif;
        }
        .receipt-a4-page.is-landscape.is-dual {
          width: 297mm;
          min-height: 210mm;
          display: grid;
          grid-template-columns: 1fr auto 1fr;
          align-items: stretch;
          gap: 3mm;
        }
        .digital-fee-receipt {
          min-height: 112mm;
          height: auto;
          overflow: visible;
          border: 1.2px solid #111827;
          padding: 3.5mm 4.5mm;
          box-sizing: border-box;
          font-size: 10px;
          line-height: 1.25;
          background: #fff;
          color: #111827;
        }
        .dfr-school {
          display: grid;
          grid-template-columns: 16mm 1fr 16mm;
          align-items: center;
          gap: 2.5mm;
          text-align: center;
        }
        .dfr-logo {
          width: 14mm;
          height: 14mm;
          object-fit: contain;
        }
        .dfr-school-text {
          grid-column: 2;
        }
        .dfr-school-text h1 {
          margin: 0;
          font-size: 14.5px;
          line-height: 1.08;
          font-weight: 900;
          letter-spacing: 0;
        }
        .dfr-school-text p {
          margin: 1px 0 0;
          font-size: 9.5px;
          font-weight: 700;
        }
        .dfr-school-text span {
          padding: 0 4px;
        }
        .dfr-qr-slot {
          display: flex;
          align-items: center;
          justify-content: flex-end;
        }
        .dfr-qr {
          width: 14mm;
          height: 14mm;
          object-fit: contain;
          border: 1px solid #d1d5db;
          padding: 0.5mm;
          background: #fff;
        }
        .dfr-copy-pill {
          border: 1px solid #111827;
          padding: 0.8mm 1.5mm;
          font-size: 8px;
          font-weight: 900;
        }
        .dfr-title {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-top: 1.8mm;
          border: 1px solid #111827;
          background: #eef2ff;
          padding: 1mm 2mm;
          text-align: center;
          font-size: 11px;
          font-weight: 900;
        }
        .dfr-copy-tag {
          position: absolute;
          right: 2mm;
          font-size: 8.5px;
          font-weight: 900;
          color: #1e3a8a;
        }
        .dfr-top-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 2.5mm;
          margin-top: 1.8mm;
        }
        .dfr-top-grid div,
        .dfr-details div {
          display: grid;
          grid-template-columns: 24mm 1fr;
          align-items: center;
          min-height: 5.5mm;
          border: 1px solid #d1d5db;
          padding: 0.8mm 1.5mm;
        }
        .dfr-top-grid span,
        .dfr-details span {
          color: #374151;
          font-weight: 800;
        }
        .dfr-top-grid b,
        .dfr-details b {
          min-width: 0;
          overflow-wrap: anywhere;
          font-weight: 900;
        }
        .dfr-details {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 1.2mm 2.5mm;
          margin-top: 1.2mm;
        }
        .dfr-fees {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
          margin-top: 1.8mm;
          font-size: 9.5px;
        }
        .dfr-fees th,
        .dfr-fees td {
          border: 1px solid #111827;
          padding: 1mm 1.5mm;
          text-align: left;
          vertical-align: middle;
          overflow-wrap: anywhere;
        }
        .dfr-fees th {
          background: #f3f4f6;
          font-weight: 900;
        }
        .dfr-fees th:nth-child(1) { width: 35%; }
        .dfr-fees th:nth-child(2) { width: 22%; }
        .dfr-fees th:nth-child(3) { width: 18%; }
        .dfr-fees th:nth-child(4) { width: 25%; }
        .dfr-amount {
          text-align: right !important;
          font-weight: 800;
        }
        .dfr-total {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 4mm;
          margin-top: 1.8mm;
          border: 1px solid #111827;
          padding: 1.2mm 2mm;
          font-weight: 900;
        }
        .dfr-total div {
          display: flex;
          gap: 3mm;
          align-items: baseline;
        }
        .dfr-total span {
          font-size: 10.5px;
        }
        .dfr-total b {
          font-size: 12.5px;
        }
        .dfr-total p {
          margin: 0;
          font-size: 10.5px;
        }
        .dfr-words-row {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 4mm;
          margin-top: 1.6mm;
          font-size: 9px;
        }
        .dfr-words {
          flex: 1;
          color: #1f2937;
        }
        .dfr-words span {
          font-weight: 700;
          color: #4b5563;
        }
        .dfr-sign {
          min-width: 34mm;
          border-top: 1px solid #374151;
          padding-top: 0.8mm;
          text-align: center;
          font-weight: 800;
          color: #111827;
        }
        .dfr-footer {
          display: flex;
          justify-content: space-between;
          gap: 4mm;
          margin-top: 1.4mm;
          color: #374151;
          font-size: 8.8px;
          font-weight: 700;
        }
        .receipt-cut-line {
          height: 7mm;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #4b5563;
          font-size: 9px;
          font-weight: 900;
          letter-spacing: 0.04em;
        }
        .receipt-cut-line::before,
        .receipt-cut-line::after {
          content: "";
          flex: 1;
          border-top: 1px dashed #6b7280;
          margin: 0 3mm;
        }
        .receipt-a4-page.is-landscape.is-dual .receipt-cut-line {
          height: auto;
          width: 6mm;
          writing-mode: vertical-rl;
          text-orientation: mixed;
        }
        .receipt-a4-page.is-landscape.is-dual .receipt-cut-line::before,
        .receipt-a4-page.is-landscape.is-dual .receipt-cut-line::after {
          border-top: 0;
          border-left: 1px dashed #6b7280;
          margin: 2mm 0;
        }
        @media print {
          @page {
            size: ${isLandscape ? "A4 landscape" : "A4 portrait"};
            margin: 7mm;
          }
          html, body {
            height: auto !important;
            min-height: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            background: #fff !important;
          }
          body * {
            visibility: hidden;
          }
          #receipt-print-area,
          #receipt-print-area * {
            visibility: visible;
          }
          #receipt-print-area {
            position: static !important;
            left: auto !important;
            top: auto !important;
            width: 100% !important;
            min-height: 0 !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .no-print,
          nav,
          aside {
            display: none !important;
          }
          #receipt-print-area .dfr-school {
            display: grid !important;
          }
          #receipt-print-area .dfr-footer {
            display: flex !important;
          }
          .digital-fee-receipt {
            min-height: 108mm;
            height: auto;
            overflow: visible;
            break-inside: avoid;
            page-break-inside: avoid;
          }
          .dfr-title,
          .dfr-fees th {
            background: #fff;
          }
        }
      `}</style>
    </>
  );
}
