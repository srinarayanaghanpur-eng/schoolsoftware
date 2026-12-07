/* ==========================================================================
   Reusable UI Helpers & Shared Formatters
   ========================================================================== */
(function () {
  window.App = window.App || {};

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtMoney(val) {
    const num = Number(val || 0);
    return "₹" + num.toLocaleString("en-IN", { maximumFractionDigits: 0 });
  }

  function fmtMoneyShort(val) {
    const amount = Number(val || 0);
    if (amount >= 10000000) return "₹" + (amount / 10000000).toFixed(1) + "Cr";
    if (amount >= 100000) return "₹" + (amount / 100000).toFixed(1) + "L";
    if (amount >= 1000) return "₹" + Math.round(amount / 1000) + "K";
    return "₹" + amount;
  }

  function fmtDate(iso) {
    if (!iso) return "—";
    const d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  }

  function fmtDateFull(iso) {
    if (!iso) return "—";
    const d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }

  function fmtTime(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  }

  function greeting() {
    const h = new Date().getHours();
    if (h < 12) return "Good morning";
    if (h < 17) return "Good afternoon";
    return "Good evening";
  }

  function dateLabel() {
    return new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  }

  function initials(name) {
    return String(name || "?")
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join("")
      .toUpperCase() || "?";
  }

  function secHead(title, trailingHtml = "") {
    return `
      <div class="sec-head">
        <span class="sec-title">${esc(title)}</span>
        ${trailingHtml}
      </div>
    `;
  }

  function metricStrip(cells, cols = 3) {
    return `
      <div class="metric-strip cols-${cols}">
        ${cells
          .map((c) => {
            const tag = c.action ? "button" : "div";
            const attrs = c.action
              ? `type="button" data-action="${c.action}" ${c.route ? `data-route="${c.route}"` : ""}`
              : "";
            return `
              <${tag} class="metric-cell" ${attrs}>
                <span class="metric-val ${c.tone || ""}">${esc(c.value)}</span>
                <span class="metric-lbl">${esc(c.label)}</span>
              </${tag}>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function meterRow(label, percent, valueLabel, tone = "") {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    return `
      <div class="meter-row">
        <div class="meter-head">
          <span class="t-strong">${esc(label)}</span>
          <span class="mono t-sub" style="font-weight:600">${esc(valueLabel || clamped + "%")}</span>
        </div>
        <div class="meter-track" role="progressbar" aria-valuenow="${clamped}" aria-valuemin="0" aria-valuemax="100">
          <div class="meter-fill ${tone}" style="width:${clamped}%"></div>
        </div>
      </div>
    `;
  }

  function emptyState(iconName, label) {
    return `
      <div class="state-box">
        <span style="color:var(--faint)">${window.App.icon(iconName, 26)}</span>
        <span class="t-sub">${esc(label)}</span>
      </div>
    `;
  }

  function build7DayBuckets(payments) {
    const buckets = [];
    const today = new Date();
    for (let back = 6; back >= 0; back -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - back);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const value = payments
        .filter((p) => p.status !== "cancelled" && String(p.createdAt || "").slice(0, 10) === key)
        .reduce((sum, p) => sum + Number(p.amountPaid || 0), 0);
      buckets.push({
        label: d.toLocaleDateString("en-US", { weekday: "narrow" }),
        fullDate: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
        value
      });
    }
    return buckets;
  }

  function buildTransactions(payments, expenses, filter = "All") {
    const matches = (method) => {
      if (filter === "All") return true;
      const m = String(method || "").toLowerCase();
      if (filter === "Cash") return m === "cash";
      if (filter === "Online") return m === "upi" || m === "card" || m === "bank" || m === "online" || m === "bank_transfer";
      return m === filter.toLowerCase();
    };
    const rows = [];
    for (const p of payments) {
      if (!matches(p.paymentMethod)) continue;
      rows.push({
        id: `inc-${p.id}`,
        kind: "income",
        title: `${p.studentName} · ${p.class}${p.section ? " " + p.section : ""}`,
        subtitle: `${p.paymentMethod}${p.receiptNumber ? " · " + p.receiptNumber : ""}`,
        amount: p.amountPaid,
        date: p.createdAt,
        status: p.status,
        paymentId: p.id
      });
    }
    for (const e of expenses) {
      if (!matches(e.paymentMethod)) continue;
      rows.push({
        id: `exp-${e.id}`,
        kind: "expense",
        title: e.vendor || e.description,
        subtitle: `${e.category} · ${e.paymentMethod}`,
        amount: e.amount,
        date: e.date,
        status: e.status
      });
    }
    rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return rows;
  }

  function renderMonthCalendar(records) {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const today = now.getDate();
    const first = new Date(year, month - 1, 1);
    const lead = (first.getDay() + 6) % 7; // Monday first
    const days = new Date(year, month, 0).getDate();

    const marks = {};
    for (const r of records) {
      const [y, m, d] = String(r.date || "").split("-").map(Number);
      if (y !== year || m !== month) continue;
      if (r.status === "present" || r.status === "checked_in") marks[d] = "P";
      else if (r.status === "absent") marks[d] = "A";
      else if (r.status === "late" || r.status === "cl" || r.status === "half_day") marks[d] = "L";
    }

    const heads = ["M", "T", "W", "T", "F", "S", "S"].map((h) => `<div class="cal-head">${h}</div>`).join("");
    let cells = "";
    for (let i = 0; i < lead; i += 1) cells += `<div></div>`;
    for (let d = 1; d <= days; d += 1) {
      const m = marks[d] || "";
      const cls = [m, d === today ? "today" : ""].filter(Boolean).join(" ");
      cells += `<div class="cal-cell ${cls}">${d}</div>`;
    }

    return `
      <div>
        <div class="cal-grid">${heads}${cells}</div>
        <div class="cal-legend">
          <span class="cal-legend-item"><span class="cal-dot" style="background:var(--ok)"></span>Present</span>
          <span class="cal-legend-item"><span class="cal-dot" style="background:var(--bad)"></span>Absent</span>
          <span class="cal-legend-item"><span class="cal-dot" style="background:var(--warn)"></span>Late / Leave</span>
        </div>
      </div>
    `;
  }

  window.App.esc = esc;
  window.App.fmtMoney = fmtMoney;
  window.App.fmtMoneyShort = fmtMoneyShort;
  window.App.fmtDate = fmtDate;
  window.App.fmtDateFull = fmtDateFull;
  window.App.fmtTime = fmtTime;
  window.App.greeting = greeting;
  window.App.dateLabel = dateLabel;
  window.App.initials = initials;
  window.App.secHead = secHead;
  window.App.metricStrip = metricStrip;
  window.App.meterRow = meterRow;
  window.App.emptyState = emptyState;
  window.App.build7DayBuckets = build7DayBuckets;
  window.App.buildTransactions = buildTransactions;
  window.App.renderMonthCalendar = renderMonthCalendar;
})();
