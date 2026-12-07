/* ==========================================================================
   Principal Workspace — Staff-First Command Overview
   ========================================================================== */
(function () {
  window.App = window.App || {};

  function renderPrincipalHome() {
    const { store, icon, esc, fmtMoneyShort, fmtDate, greeting, dateLabel, initials, secHead, metricStrip, meterRow } = window.App;
    const stats = window.App.computeFinanceStats();
    const staff = window.App.computeStaffStats();
    const pendingLeave = store.data.leaveRequests.filter((l) => l.status === "pending");
    const rate = staff.total > 0 ? Math.round((staff.present / staff.total) * 100) : 0;
    const user = store.session.user;

    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:12px">
          <div>
            <div class="t-sub">${esc(greeting())} · ${esc(dateLabel())}</div>
            <div class="t-display">${esc(user.displayName)}</div>
          </div>
          <span class="tag brand">PRINCIPAL</span>
        </div>

        <div class="ledger-hero">
          <div class="ledger-hero-top">
            <div>
              <div class="ledger-eyebrow">Today's Staff Attendance</div>
              <div class="ledger-figure">${staff.present} / ${staff.total} Present</div>
              <div class="ledger-sub">${staff.late} late · ${staff.absent} absent</div>
            </div>
            <button type="button" class="ledger-btn solid" data-action="nav" data-route="/principal/staff">
              Roster ${icon("chevronRight", 14)}
            </button>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;background:var(--ledger-surface);border:1px solid var(--ledger-border);border-radius:10px;padding:10px 12px;gap:10px">
            <div>
              <div style="font-size:13px;font-weight:650">Delegate Teacher Task</div>
              <div style="font-size:11px;color:var(--ledger-mute)">Assign directly to any teacher</div>
            </div>
            <button type="button" class="ledger-btn" data-action="nav" data-route="/principal/tasks">
              ${icon("plus", 14)} New task
            </button>
          </div>
        </div>

        ${metricStrip([
          { value: store.data.staffDirectory.teachers.length, label: "Teachers", action: "nav", route: "/principal/staff" },
          { value: stats.totalStudents, label: "Students", action: "nav", route: "/principal/students" },
          { value: pendingLeave.length, label: "Awaiting", tone: pendingLeave.length > 0 ? "warn" : "ok", action: "nav", route: "/principal/approvals" }
        ])}

        <div class="panel panel-pad">
          ${meterRow("Staff Attendance Rate", rate, `${rate}%`, rate >= 90 ? "ok" : "warn")}
        </div>

        <div>
          ${secHead("LEAVE APPROVALS", `<span class="tag ${pendingLeave.length > 0 ? "warn" : "ok"}">${pendingLeave.length} pending</span>`)}
          <div class="panel">
            ${pendingLeave.length === 0 ? `<div class="panel-pad t-sub">Nothing waiting on you. All caught up.</div>` : pendingLeave.slice(0, 3).map((req) => `
              <button type="button" class="row-item" data-action="nav" data-route="/principal/approvals">
                <span class="avatar">${esc(initials(req.teacherName))}</span>
                <div class="row-body">
                  <div class="row-title">${esc(req.teacherName)}</div>
                  <div class="row-sub">${esc(req.leaveType)} · ${fmtDate(req.fromDate)}</div>
                </div>
                <span class="row-chev">${icon("chevronRight", 18)}</span>
              </button>
            `).join("")}
          </div>
        </div>

        <div>
          ${secHead("QUICK ACTIONS")}
          <div class="action-matrix">
            <button type="button" class="action-cell" data-action="nav" data-route="/principal/staff">
              <span class="glyph-box brand">${icon("users", 17)}</span>
              <div><div class="t-strong">Staff</div><div class="t-caption">Directory & logs</div></div>
            </button>
            <button type="button" class="action-cell" data-action="nav" data-route="/principal/approvals">
              <span class="glyph-box warn">${icon("checkSquare", 17)}</span>
              <div><div class="t-strong">Approvals</div><div class="t-caption">Leave & changes</div></div>
            </button>
            <button type="button" class="action-cell" data-action="nav" data-route="/principal/exams">
              <span class="glyph-box ok">${icon("school", 17)}</span>
              <div><div class="t-strong">Exams</div><div class="t-caption">Schedules</div></div>
            </button>
            <button type="button" class="action-cell" data-action="nav" data-route="/principal/notices">
              <span class="glyph-box info">${icon("megaphone", 17)}</span>
              <div><div class="t-strong">Notices</div><div class="t-caption">Broadcasts</div></div>
            </button>
          </div>
        </div>

        <div>
          ${secHead("RECENT NOTICES", `<button type="button" class="sec-link" data-action="nav" data-route="/principal/notices">View all ${icon("chevronRight", 13)}</button>`)}
          <div class="panel">
            ${store.data.notices.slice(0, 3).map((n) => `
              <div class="row-item">
                <span class="glyph-box brand">${icon("megaphone", 16)}</span>
                <div class="row-body">
                  <div class="row-title truncate">${esc(n.title)}</div>
                  <div class="row-sub">${esc(n.category)} · ${fmtDate(n.createdAt)}</div>
                </div>
              </div>
            `).join("")}
          </div>
          <button type="button" class="btn btn-secondary btn-block" style="margin-top:8px" data-action="nav" data-route="/principal/notices">
            ${icon("megaphone", 15)} Send announcement to all staff
          </button>
        </div>

        <div>
          ${secHead("FEE POSITION (SECONDARY)")}
          <div class="panel">
            <div class="row-item"><span class="glyph-box ok">${icon("rupee", 16)}</span><div class="row-body"><div class="row-title mono">${fmtMoneyShort(stats.totalFeeCollected)}</div><div class="row-sub">Collected to date</div></div></div>
            <div class="row-item"><span class="glyph-box bad">${icon("clock", 16)}</span><div class="row-body"><div class="row-title mono">${fmtMoneyShort(stats.totalFeeOutstanding)}</div><div class="row-sub">${stats.studentsWithOutstandingFees} students with dues</div></div></div>
            <button type="button" class="row-item" data-action="nav" data-route="/principal/expenses">
              <span class="glyph-box warn">${icon("wallet", 16)}</span>
              <div class="row-body"><div class="row-title">Expenses & cashflow</div><div class="row-sub">Spending, balance and receipts</div></div>
              <span class="row-chev">${icon("chevronRight", 18)}</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  window.App.screens = window.App.screens || {};
  window.App.screens.principal = { renderPrincipalHome };
})();
