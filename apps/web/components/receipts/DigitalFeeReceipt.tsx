import { SCHOOL_CONTACT } from "@sri-narayana/shared";
import { numberToIndianWords } from "@/lib/amountInWords";
import type { DigitalFeeReceiptRecord } from "@/lib/receiptService";

function formatINR(value: number) {
  return `₹${Number(value || 0).toLocaleString("en-IN")}`;
}

function formatDate(value: string) {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata"
  });
}

function formatPrinted(value: string | undefined, username: string) {
  const date = value ? new Date(value) : new Date();
  const valid = Number.isNaN(date.getTime()) ? new Date() : date;
  const time = valid.toLocaleTimeString("en-GB", { hour12: false, timeZone: "Asia/Kolkata" });
  return `${username || "USER"}-${time} ${valid.toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" })}`;
}

export function DigitalFeeReceipt({
  receipt,
  copyLabel,
  qrDataUrl
}: {
  receipt: DigitalFeeReceiptRecord;
  copyLabel?: string;
  qrDataUrl?: string;
}) {
  const classSection = [receipt.className, receipt.section].filter(Boolean).join(" / ") || "--";
  const amountWords = numberToIndianWords(receipt.totalPaid);

  return (
    <article className="digital-fee-receipt">
      <header className="dfr-school">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/sri-narayana-high-school-logo.jpg" alt={`${SCHOOL_CONTACT.name} logo`} className="dfr-logo" />
        <div className="dfr-school-text">
          <h1>{SCHOOL_CONTACT.name.toUpperCase()}</h1>
          <p>{SCHOOL_CONTACT.address}</p>
          <p>
            Phone: {SCHOOL_CONTACT.phone} <span>|</span> Academic Year: {receipt.academicYear}
          </p>
        </div>
        <div className="dfr-qr-slot">
          {qrDataUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={qrDataUrl} alt="Receipt verification QR" className="dfr-qr" />
          ) : copyLabel ? (
            <span className="dfr-copy-pill">{copyLabel}</span>
          ) : null}
        </div>
      </header>

      <div className="dfr-title">
        <span>DIGITAL FEE RECEIPT</span>
        {copyLabel && <span className="dfr-copy-tag">{copyLabel}</span>}
      </div>

      <section className="dfr-top-grid">
        <div>
          <span>Receipt No.</span>
          <b>{receipt.receiptNo}</b>
        </div>
        <div>
          <span>Date</span>
          <b>{formatDate(receipt.paymentDate)}</b>
        </div>
      </section>

      <section className="dfr-details">
        <div>
          <span>Student Name</span>
          <b>{receipt.studentName || "--"}</b>
        </div>
        <div>
          <span>Class / Sec</span>
          <b>{classSection}</b>
        </div>
        <div>
          <span>Parent Name</span>
          <b>{receipt.parentName || "--"}</b>
        </div>
        <div>
          <span>Mobile</span>
          <b>{receipt.mobile || "--"}</b>
        </div>
        <div>
          <span>Admission No.</span>
          <b>{receipt.admissionNo || "--"}</b>
        </div>
        <div>
          <span>Mode</span>
          <b>{receipt.paymentMode || "--"}</b>
        </div>
      </section>

      <table className="dfr-fees">
        <thead>
          <tr>
            <th>Particulars</th>
            <th>Period / Month</th>
            <th>Amount (₹)</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>
          {receipt.feeItems.map((item) => (
            <tr key={item.type}>
              <td>{item.type}</td>
              <td>{item.periodOrMonth || "--"}</td>
              <td className="dfr-amount">{item.amount > 0 ? `₹${Number(item.amount).toLocaleString("en-IN")}` : "--"}</td>
              <td>{item.remarks || "--"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="dfr-total">
        <div>
          <span>TOTAL PAID</span>
          <b>{formatINR(receipt.totalPaid)}</b>
        </div>
        <p>Balance Due: {formatINR(receipt.balanceDue)}</p>
      </section>

      <div className="dfr-words-row">
        <div className="dfr-words">
          <span>Amount in Words:</span> <b>{amountWords}</b>
        </div>
        <div className="dfr-sign">Authorized Signatory</div>
      </div>

      <footer className="dfr-footer">
        <span>This is a computer-generated valid receipt.</span>
        <span>
          Powered by NarayanaOS · Printed: {formatPrinted(receipt.printedAt, receipt.createdByUsername)}
        </span>
      </footer>
    </article>
  );
}
