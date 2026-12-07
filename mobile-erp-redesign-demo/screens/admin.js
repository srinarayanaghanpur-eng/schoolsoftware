/* ==========================================================================
   Admin, Super Admin & Shared Management Screens
   ========================================================================== */
(function () {
  window.App = window.App || {};

  function baseForCurrentRole() {
    const r = window.App.store.session.role;
    if (r === "principal") return "/principal";
    if (r === "accountant") return "/accountant";
    return "/admin";
  }

  function canManageNotices() {
    return ["super_admin", "admin", "settings_manager", "principal"].includes(window.App.store.session.role);
  }

  /* ------------------------------------------------------------- Admin Home */
  function renderAdminHome() {
    const { store, icon, esc, fmtMoney, fmtMoneyShort, fmtDate, greeting, dateLabel, secHead, metricStrip, meterRow, build7DayBuckets, buildTransactions, renderBarChart } = window.App;
    const stats = window.App.computeFinanceStats();
    const staff = window.App.computeStaffStats();
    const pendingLeave = store.data.leaveRequests.filter((l) => l.status === "pending");
    const pendingChanges = store.data.changeRequests.filter((c) => c.status === "pending");
    const totalPending = pendingLeave.length + pendingChanges.length;
    const buckets = build7DayBuckets(store.data.payments);
    const txns = buildTransactions(store.data.payments, [], "All").slice(0, 4);
    const collectionRate = stats.totalFeeAmount > 0 ? Math.round((stats.totalFeeCollected / stats.totalFeeAmount) * 100) : 0;
    const user = store.session.user;

    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:12px">
          <div>
            <div class="t-sub">${esc(greeting())} · ${esc(dateLabel())}</div>
            <div class="t-display">${esc(user.displayName)}</div>
          </div>
          <span class="tag brand">${user.role === "super_admin" ? "SUPER ADMIN" : "ADMIN"}</span>
        </div>

        <div class="ledger-hero">
          <div class="ledger-hero-top">
            <div>
              <div class="ledger-eyebrow">Collected This Month</div>
              <div class="ledger-figure">${fmtMoney(stats.monthlyCollection)}</div>
              <div class="ledger-sub">${collectionRate}% of ${fmtMoneyShort(stats.totalFeeAmount)} annual demand</div>
            </div>
            <button type="button" class="ledger-btn solid" data-action="nav" data-route="/admin/fees">
              Ledger ${icon("chevronRight", 14)}
            </button>
          </div>
          ${renderBarChart(buckets, store.ui.selectedChartDayIndex, "select-chart-day")}
        </div>

        ${metricStrip([
          { value: stats.totalStudents, label: "Students", action: "nav", route: "/admin/students" },
          { value: `${staff.present}/${staff.total}`, label: "Staff In", tone: "ok", action: "nav", route: "/admin/staff" },
          { value: fmtMoneyShort(stats.totalFeeOutstanding), label: "Fee Due", tone: "bad", action: "nav", route: "/admin/dues" }
        ])}

        <div>
          ${secHead("FEE COLLECTION & CASHFLOW", `<button type="button" class="sec-link" data-action="nav" data-route="/admin/fees">Details ${icon("chevronRight", 13)}</button>`)}
          <div class="panel">
            <div class="panel-pad" style="border-bottom:1px solid var(--border)">
              ${meterRow("Collected against demand", collectionRate, `${fmtMoneyShort(stats.totalFeeCollected)} / ${fmtMoneyShort(stats.totalFeeAmount)}`, collectionRate >= 75 ? "ok" : "warn")}
            </div>
            <button type="button" class="row-item" data-action="nav" data-route="/admin/dues">
              <span class="glyph-box bad">${icon("clock", 17)}</span>
              <div class="row-body">
                <div class="row-title">${stats.studentsWithOutstandingFees} students with dues</div>
                <div class="row-sub">${fmtMoney(stats.totalFeeOutstanding)} outstanding balance</div>
              </div>
              <span class="row-chev">${icon("chevronRight", 18)}</span>
            </button>
            <button type="button" class="row-item" data-action="nav" data-route="/admin/expenses">
              <span class="glyph-box warn">${icon("wallet", 17)}</span>
              <div class="row-body">
                <div class="row-title">Expenses & cashflow</div>
                <div class="row-sub">Spending, cash book & debit vouchers</div>
              </div>
              <span class="row-chev">${icon("chevronRight", 18)}</span>
            </button>
          </div>
        </div>

        <div>
          ${secHead("PENDING APPROVALS", `<span class="tag ${totalPending > 0 ? "warn" : "ok"}">${totalPending} pending</span>`)}
          <div class="panel">
            ${pendingLeave.length === 0 ? `
              <div class="panel-pad t-sub">Nothing waiting on you. All caught up.</div>
            ` : pendingLeave.slice(0, 3).map((req) => `
              <button type="button" class="row-item" data-action="nav" data-route="/admin/approvals">
                <span class="avatar">${esc(window.App.initials(req.teacherName))}</span>
                <div class="row-body">
                  <div class="row-title truncate">${esc(req.teacherName)}</div>
                  <div class="row-sub">${esc(req.leaveType)} · ${fmtDate(req.fromDate)}</div>
                </div>
                <span class="tag warn">Leave</span>
                <span class="row-chev">${icon("chevronRight", 18)}</span>
              </button>
            `).join("")}
          </div>
        </div>

        <div>
          ${secHead("QUICK OPERATIONS")}
          <div class="action-matrix">
            <button type="button" class="action-cell" data-action="nav" data-route="/admin/students">
              <span class="glyph-box brand">${icon("users", 17)}</span>
              <div><div class="t-strong">Students</div><div class="t-caption">${stats.totalStudents} enrolled</div></div>
            </button>
            <button type="button" class="action-cell" data-action="nav" data-route="/admin/staff">
              <span class="glyph-box ok">${icon("user", 17)}</span>
              <div><div class="t-strong">Staff</div><div class="t-caption">${staff.total} on roll</div></div>
            </button>
            <button type="button" class="action-cell" data-action="nav" data-route="/admin/approvals">
              <span class="glyph-box warn">${icon("checkSquare", 17)}</span>
              <div><div class="t-strong">Approvals</div><div class="t-caption">${totalPending} awaiting</div></div>
            </button>
            <button type="button" class="action-cell" data-action="nav" data-route="/admin/tasks">
              <span class="glyph-box info">${icon("clipboard", 17)}</span>
              <div><div class="t-strong">Assign Task</div><div class="t-caption">Delegate work</div></div>
            </button>
          </div>
        </div>

        <div>
          ${secHead("RECENT PAYMENTS", `<button type="button" class="sec-link" data-action="nav" data-route="/admin/fees">View all ${icon("chevronRight", 13)}</button>`)}
          <div class="panel">
            ${txns.length === 0 ? `<div class="panel-pad t-sub">No payments recorded yet.</div>` : txns.map((row) => `
              <button type="button" class="row-item" data-action="nav" data-route="/admin/receipt/${row.paymentId}">
                <span class="glyph-box ${row.status === "cancelled" ? "bad" : "ok"}">${icon("rupee", 16)}</span>
                <div class="row-body">
                  <div class="row-title truncate">${esc(row.title)}</div>
                  <div class="row-sub">${esc(row.subtitle)} · ${fmtDate(row.date)}</div>
                </div>
                <div class="row-end">
                  <span class="mono t-strong" style="color:${row.status === "cancelled" ? "var(--mute);text-decoration:line-through" : "var(--ok)"}">${fmtMoney(row.amount)}</span>
                  ${row.status === "cancelled" ? `<span class="tag bad">Cancelled</span>` : ""}
                </div>
                <span class="row-chev">${icon("chevronRight", 18)}</span>
              </button>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* ---------------------------------------------------- Finance / Collections */
  function renderFinanceScreen(isAccountant = false) {
    const { store, icon, esc, fmtMoney, fmtMoneyShort, fmtDate, secHead, metricStrip, meterRow, buildTransactions } = window.App;
    const base = baseForCurrentRole();
    const stats = window.App.computeFinanceStats();
    const filter = store.ui.adminFinanceFilter;
    const allTxns = buildTransactions(store.data.payments, store.data.expenses, filter);
    const shown = allTxns.slice(0, store.ui.adminFinanceShown);
    const hasMore = shown.length < allTxns.length;
    const collectionRate = stats.totalFeeAmount > 0 ? Math.round((stats.totalFeeCollected / stats.totalFeeAmount) * 100) : 0;
    const incomeTotal = allTxns.filter((r) => r.kind === "income").reduce((s, r) => s + r.amount, 0);

    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <div>
            <div class="t-display">${isAccountant ? "Collections" : "Finance"}</div>
            <div class="t-sub">${isAccountant ? "Read-only fee receipts & cashflow" : "Fee collections, dues & net ledger"}</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="nav" data-route="${base}/dues">Dues</button>
        </div>

        ${isAccountant ? metricStrip([
          { value: allTxns.length, label: "Transactions" },
          { value: fmtMoneyShort(incomeTotal), label: `${filter} Inflow`, tone: "ok" }
        ], 2) : metricStrip([
          { value: fmtMoneyShort(stats.totalFeeCollected), label: "Collected", tone: "ok" },
          { value: fmtMoneyShort(stats.totalFeeOutstanding), label: "Due", tone: "bad", action: "nav", route: "/admin/dues" },
          { value: fmtMoneyShort(stats.monthlyCollection), label: "This Month", tone: "brand" }
        ])}

        ${!isAccountant ? `
          <div class="panel panel-pad" style="display:flex;flex-direction:column;gap:10px">
            ${meterRow("Against total demand", collectionRate, `${collectionRate}%`, collectionRate >= 75 ? "ok" : "warn")}
            <div class="t-sub">${fmtMoney(stats.totalFeeCollected)} of ${fmtMoney(stats.totalFeeAmount)} · ${stats.studentsWithOutstandingFees} students still owe</div>
          </div>

          <div>
            ${secHead("FINANCE POSITION", `<button type="button" class="sec-link" data-action="nav" data-route="/admin/expenses">Expenses ${icon("chevronRight", 13)}</button>`)}
            <div class="panel">
              <div class="row-item">
                <span class="glyph-box ok">${icon("rupee", 17)}</span>
                <div class="row-body"><div class="row-title">${fmtMoney(stats.income.total)}</div><div class="row-sub">Total income (Fees + Other)</div></div>
              </div>
              <div class="row-item">
                <span class="glyph-box bad">${icon("wallet", 17)}</span>
                <div class="row-body"><div class="row-title">${fmtMoney(stats.expense.total)}</div><div class="row-sub">Salary ${fmtMoneyShort(stats.expense.salary)} · General ${fmtMoneyShort(stats.expense.general)}</div></div>
              </div>
              <div class="row-item">
                <span class="glyph-box brand">${icon("ledger", 17)}</span>
                <div class="row-body"><div class="row-title">${fmtMoney(stats.net)}</div><div class="row-sub">Net position</div></div>
              </div>
            </div>
          </div>
        ` : ""}

        <div>
          ${secHead("TRANSACTIONS", `<span class="t-caption mono">${allTxns.length} records</span>`)}
          <div class="chip-strip" style="margin-bottom:10px">
            ${["All", "Cash", "Online"].map((f) => `
              <button type="button" class="chip ${filter === f ? "active" : ""}" data-action="set-finance-filter" data-filter="${f}">${f}</button>
            `).join("")}
          </div>

          <div class="panel">
            ${shown.length === 0 ? window.App.emptyState("ledger", `No ${filter.toLowerCase()} transactions in this period.`) : shown.map((row) => {
              const isInc = row.kind === "income";
              const tag = isInc ? "button" : "div";
              const attrs = isInc ? `type="button" data-action="nav" data-route="${base}/receipt/${row.paymentId}"` : "";
              return `
                <${tag} class="row-item" ${attrs}>
                  <span class="glyph-box ${isInc ? (row.status === "cancelled" ? "bad" : "ok") : "bad"}">
                    ${icon(isInc ? "ledger" : "wallet", 16)}
                  </span>
                  <div class="row-body">
                    <div class="row-title truncate">${esc(row.title)}</div>
                    <div class="row-sub">${esc(row.subtitle)}</div>
                  </div>
                  <div class="row-end">
                    <span class="mono t-strong" style="color:${isInc ? (row.status === "cancelled" ? "var(--mute);text-decoration:line-through" : "var(--ok)") : "var(--bad)"}">
                      ${isInc ? fmtMoney(row.amount) : "− " + fmtMoney(row.amount)}
                    </span>
                    <span class="t-caption">${fmtDate(row.date)}</span>
                  </div>
                  ${isInc ? `<span class="row-chev">${icon("chevronRight", 18)}</span>` : ""}
                </${tag}>
              `;
            }).join("")}
          </div>

          ${hasMore ? `
            <button type="button" class="btn btn-secondary btn-block" style="margin-top:10px" data-action="load-more-finance">
              Load more transactions
            </button>
          ` : ""}
        </div>
      </div>
    `;
  }

  /* --------------------------------------------------------------- Dues List */
  function renderDues() {
    const { store, icon, esc, fmtMoney, fmtMoneyShort, initials, secHead, metricStrip, meterRow } = window.App;
    const base = baseForCurrentRole();
    const stats = window.App.computeFinanceStats();
    const dueStudents = store.data.students.filter((s) => s.totalFeesDue > 0);
    const avgDue = dueStudents.length > 0 ? Math.round(stats.totalFeeOutstanding / dueStudents.length) : 0;
    const rate = stats.totalFeeAmount > 0 ? Math.round((stats.totalFeeCollected / stats.totalFeeAmount) * 100) : 0;

    const byClass = new Map();
    dueStudents.forEach((s) => {
      byClass.set(s.class, [...(byClass.get(s.class) || []), s]);
    });
    const groups = [...byClass.entries()].sort((a, b) => a[0].localeCompare(b[0]));

    return `
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-display">Outstanding Dues</div>
          <div class="t-sub">Class-wise fee balances · Tap any student for full ledger</div>
        </div>

        ${metricStrip([
          { value: fmtMoneyShort(stats.totalFeeOutstanding), label: "Total Due", tone: "bad" },
          { value: dueStudents.length, label: "Students", tone: "warn" },
          { value: fmtMoneyShort(avgDue), label: "Avg Due" }
        ])}

        <div class="panel panel-pad">
          ${meterRow("Collection Progress", rate, `${fmtMoneyShort(stats.totalFeeCollected)} of ${fmtMoneyShort(stats.totalFeeAmount)}`, rate >= 75 ? "ok" : "warn")}
        </div>

        ${groups.length === 0 ? `<div class="panel">${window.App.emptyState("checkCircle", "No outstanding dues. Every student is paid up.")}</div>` : groups.map(([cls, list]) => {
          const clsDue = list.reduce((sum, st) => sum + st.totalFeesDue, 0);
          return `
            <div>
              ${secHead(`CLASS ${cls.toUpperCase()} · ${list.length}`, `<span class="mono t-caption" style="color:var(--bad);font-weight:700">${fmtMoney(clsDue)}</span>`)}
              <div class="panel">
                ${list.map((st) => `
                  <button type="button" class="row-item" data-action="nav" data-route="${base}/student/${st.id}">
                    <span class="avatar">${esc(initials(st.studentName))}</span>
                    <div class="row-body">
                      <div class="row-title">${esc(st.studentName)}</div>
                      <div class="row-sub">${esc(st.fatherName)} · ${esc(st.phone)}</div>
                    </div>
                    <span class="mono t-strong" style="color:var(--bad)">${fmtMoney(st.totalFeesDue)}</span>
                    <span class="row-chev">${icon("chevronRight", 18)}</span>
                  </button>
                `).join("")}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  /* ---------------------------------------------------------------- Expenses */
  function renderExpenses() {
    const { store, icon, esc, fmtMoney, fmtMoneyShort, fmtDate, secHead, metricStrip } = window.App;
    const stats = window.App.computeFinanceStats();
    const expList = store.data.expenses;

    return `
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-display">Expenses</div>
          <div class="t-sub">Cash book position · Tap any expense to inspect debit vouchers</div>
        </div>

        ${metricStrip([
          { value: fmtMoneyShort(stats.income.total), label: "Income", tone: "ok" },
          { value: fmtMoneyShort(stats.expense.total), label: "Expense", tone: "bad" },
          { value: fmtMoneyShort(stats.net), label: "Balance", tone: stats.net >= 0 ? "brand" : "bad" }
        ])}

        <div>
          ${secHead("RECENT EXPENSES · TAP FOR VOUCHERS")}
          <div class="panel">
            ${expList.length === 0 ? window.App.emptyState("wallet", "No expenses recorded yet.") : expList.map((e) => {
              const expanded = store.ui.expandedExpenseId === e.id;
              return `
                <div style="border-bottom:1px solid var(--border)">
                  <button type="button" class="row-item" style="border-bottom:none" data-action="toggle-expense" data-id="${e.id}">
                    <span class="glyph-box bad">${icon("wallet", 16)}</span>
                    <div class="row-body">
                      <div class="row-title truncate">${esc(e.vendor)}</div>
                      <div class="row-sub">${esc(e.category)} · ${fmtDate(e.date)}</div>
                    </div>
                    <span class="mono t-strong" style="color:var(--bad)">− ${fmtMoney(e.amount)}</span>
                    <span class="row-chev">${icon("chevronRight", 18)}</span>
                  </button>
                  ${expanded ? `
                    <div style="padding:0 14px 12px 58px;display:flex;flex-direction:column;gap:6px">
                      <div class="t-caption">${esc(e.paymentMethod)} · ${esc(e.status)} · Voucher #${e.voucherNo}</div>
                      <div class="t-sub">${esc(e.description)}</div>
                      ${e.vouchers.length === 0 ? `<div class="t-caption">No debit vouchers linked yet.</div>` : e.vouchers.map((v) => `
                        <div style="display:flex;justify-content:space-between;background:var(--surface-2);padding:7px 10px;border-radius:6px;font-size:12px">
                          <span><strong class="mono">#${v.voucherNo}</strong> · ${esc(v.paidTo)}</span>
                          <span class="mono" style="color:var(--ok);font-weight:700">${fmtMoney(v.amount)}</span>
                        </div>
                      `).join("")}
                    </div>
                  ` : ""}
                </div>
              `;
            }).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* ---------------------------------------------------------- Student Search */
  function renderStudents() {
    const { store, icon, esc, fmtMoneyShort, initials, secHead } = window.App;
    const base = baseForCurrentRole();
    const q = store.ui.studentQuery.trim().toLowerCase();
    const filtered = store.data.students.filter((st) => {
      if (!q) return true;
      return [st.studentName, st.admissionNumber, st.phone, st.fatherName, st.class]
        .some((f) => String(f || "").toLowerCase().includes(q));
    });

    const byClass = new Map();
    filtered.forEach((st) => {
      byClass.set(st.class, [...(byClass.get(st.class) || []), st]);
    });
    const groups = [...byClass.entries()].sort((a, b) => a[0].localeCompare(b[0]));

    return `
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-display">Students</div>
          <div class="t-sub">${store.data.students.length} students on roll · Read-only mobile lookup</div>
        </div>

        <form class="search-row" id="student-search-form">
          <div class="input-box" style="flex:1">
            <span style="color:var(--mute)">${icon("search", 16)}</span>
            <input id="student-search-input" type="search" placeholder="Name, admission no. or phone" value="${esc(store.ui.studentQueryInput)}" />
          </div>
          <button type="submit" class="btn btn-primary">Search</button>
        </form>

        ${store.ui.studentQuery ? `
          <button type="button" class="sec-link" data-action="clear-student-search">
            ${icon("close", 13)} Clear search · "${esc(store.ui.studentQuery)}"
          </button>
        ` : ""}

        ${groups.length === 0 ? `<div class="panel">${window.App.emptyState("school", `No students match "${store.ui.studentQuery}".`)}</div>` : groups.map(([cls, list]) => `
          <div>
            ${secHead(`CLASS ${cls.toUpperCase()} · ${list.length}`)}
            <div class="panel">
              ${list.map((st) => `
                <button type="button" class="row-item" data-action="nav" data-route="${base}/student/${st.id}">
                  <span class="avatar">${esc(initials(st.studentName))}</span>
                  <div class="row-body">
                    <div class="row-title">${esc(st.studentName)}</div>
                    <div class="row-sub"><span class="mono">${esc(st.admissionNumber)}</span> · ${esc(st.fatherName)}</div>
                  </div>
                  ${st.totalFeesDue > 0
                    ? `<span class="mono t-caption" style="color:var(--bad);font-weight:700">${fmtMoneyShort(st.totalFeesDue)} due</span>`
                    : `<span class="tag ok">Paid</span>`}
                  <span class="row-chev">${icon("chevronRight", 18)}</span>
                </button>
              `).join("")}
            </div>
          </div>
        `).join("")}
      </div>
    `;
  }

  /* ---------------------------------------------------------- Student Detail */
  function renderStudentDetail(studentId) {
    const { store, icon, esc, fmtMoney, fmtMoneyShort, fmtDate, initials, secHead, metricStrip } = window.App;
    const base = baseForCurrentRole();
    const st = store.data.students.find((s) => s.id === studentId);
    if (!st) return `<div class="screen-pad"><div class="panel">${window.App.emptyState("user", "Student not found.")}</div></div>`;

    const payHistory = store.data.payments.filter((p) => p.studentId === st.id);
    const hasDue = st.totalFeesDue > 0;

    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:center;gap:12px">
          <span class="avatar lg solid">${esc(initials(st.studentName))}</span>
          <div style="flex:1;min-width:0">
            <div class="t-display" style="font-size:20px">${esc(st.studentName)}</div>
            <div class="t-sub"><span class="mono">${esc(st.admissionNumber)}</span> · Class ${esc(st.class)} ${esc(st.section)}</div>
            <div style="margin-top:5px">
              <span class="tag ${hasDue ? "bad" : "ok"}">${hasDue ? "Dues pending" : "Fees paid"}</span>
              <span class="tag" style="margin-left:4px">Read-only</span>
            </div>
          </div>
        </div>

        ${metricStrip([
          { value: fmtMoneyShort(st.totalFeeAmount), label: "Total Fee" },
          { value: fmtMoneyShort(st.totalFeesPaid), label: "Paid", tone: "ok" },
          { value: fmtMoneyShort(st.totalFeesDue), label: "Due", tone: hasDue ? "bad" : "ok" }
        ])}

        <div>
          ${secHead("STUDENT DETAILS")}
          <div class="panel">
            <div class="row-item"><span class="glyph-box brand">${icon("ledger", 16)}</span><div class="row-body"><div class="row-title mono">${esc(st.admissionNumber)}</div><div class="row-sub">Admission number</div></div></div>
            <div class="row-item"><span class="glyph-box">${icon("user", 16)}</span><div class="row-body"><div class="row-title">${esc(st.gender)}</div><div class="row-sub">Date of birth · ${fmtDate(st.dateOfBirth)}</div></div></div>
            <div class="row-item"><span class="glyph-box">${icon("users", 16)}</span><div class="row-body"><div class="row-title">${esc(st.fatherName)}</div><div class="row-sub">Mother · ${esc(st.motherName || "—")}</div></div></div>
            <div class="row-item"><span class="glyph-box ok">${icon("phone", 16)}</span><div class="row-body"><div class="row-title mono">${esc(st.phone)}</div><div class="row-sub">Other number · ${esc(st.motherPhone || "—")}</div></div></div>
            <div class="row-item"><span class="glyph-box">${icon("mapPin", 16)}</span><div class="row-body"><div class="row-title">${esc(st.address)}</div><div class="row-sub">Address</div></div></div>
          </div>
        </div>

        <div>
          ${secHead("FEE SUMMARY & HEADS")}
          <div class="panel">
            <div class="row-item"><div class="row-body"><div class="row-title">Committed total fee</div></div><span class="mono t-strong">${fmtMoney(st.totalFeeAmount)}</span></div>
            <div class="row-item"><div class="row-body"><div class="row-title">Paid to date</div></div><span class="mono t-strong" style="color:var(--ok)">${fmtMoney(st.totalFeesPaid)}</span></div>
            <div class="row-item"><div class="row-body"><div class="row-title">Concession</div></div><span class="mono t-strong">${fmtMoney(st.totalConcessionAmount)}</span></div>
            <div class="row-item"><div class="row-body"><div class="row-title">Outstanding due</div></div><span class="mono t-strong" style="color:${hasDue ? "var(--bad)" : "var(--ok)"}">${fmtMoney(st.totalFeesDue)}</span></div>
          </div>
        </div>

        ${st.feeHeads.length > 0 ? `
          <div>
            ${secHead("FEE BREAKDOWN")}
            <div class="panel">
              ${st.feeHeads.map((h) => `
                <div class="row-item">
                  <div class="row-body"><div class="row-title">${esc(h.name)}</div></div>
                  <span class="mono t-strong">${fmtMoney(h.committed)}</span>
                </div>
              `).join("")}
            </div>
          </div>
        ` : ""}

        <div>
          ${secHead(`PAYMENT HISTORY · ${payHistory.length}`)}
          <div class="panel">
            ${payHistory.length === 0 ? `<div class="panel-pad t-sub">No payments recorded yet.</div>` : payHistory.map((p) => `
              <button type="button" class="row-item" data-action="nav" data-route="${base}/receipt/${p.id}">
                <span class="glyph-box ${p.status === "cancelled" ? "bad" : "ok"}">${icon("rupee", 16)}</span>
                <div class="row-body">
                  <div class="row-title mono" style="${p.status === "cancelled" ? "text-decoration:line-through;color:var(--mute)" : ""}">${fmtMoney(p.amountPaid)}</div>
                  <div class="row-sub">${esc(p.paymentType)} · ${esc(p.paymentMethod)} · ${fmtDate(p.createdAt)}</div>
                </div>
                ${p.status === "cancelled" ? `<span class="tag bad">Cancelled</span>` : ""}
                <span class="row-chev">${icon("chevronRight", 18)}</span>
              </button>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* ---------------------------------------------------------- Receipt Detail */
  function renderReceiptDetail(paymentId) {
    const { store, icon, esc, fmtMoney, fmtDate, initials, secHead } = window.App;
    const base = baseForCurrentRole();
    const r = store.data.payments.find((p) => p.id === paymentId);
    if (!r) return `<div class="screen-pad"><div class="panel">${window.App.emptyState("ledger", "Receipt not found.")}</div></div>`;

    const isCancelled = r.status === "cancelled";
    const otherPayments = store.data.payments.filter((p) => p.studentId === r.studentId);

    return `
      <div class="screen-pad screen-enter">
        <div class="ledger-hero">
          <div class="ledger-hero-top">
            <div>
              <div class="ledger-eyebrow">Receipt Number</div>
              <div class="mono" style="font-size:18px;font-weight:700;margin-top:2px">${esc(r.receiptNumber)}</div>
              <div class="ledger-sub">${fmtDate(r.createdAt)} · Academic Year ${esc(r.academicYear)}</div>
            </div>
            <span class="tag ${isCancelled ? "bad" : "ok"}">${isCancelled ? "Cancelled" : "Issued"}</span>
          </div>
          <div style="border-top:1px solid var(--ledger-border);padding-top:10px;display:flex;align-items:baseline;justify-content:space-between">
            <div>
              <div class="ledger-eyebrow">Amount Paid</div>
              <div class="ledger-figure" style="${isCancelled ? "text-decoration:line-through;color:var(--bad)" : ""}">${fmtMoney(r.amountPaid)}</div>
            </div>
            <div style="text-align:right">
              <div class="ledger-eyebrow">Balance After</div>
              <div class="mono" style="font-size:15px;font-weight:700">${fmtMoney(r.balanceDue)}</div>
            </div>
          </div>
        </div>

        <button type="button" class="btn btn-primary btn-block" id="share-receipt-btn" data-id="${r.id}" ${isCancelled ? "disabled" : ""}>
          ${icon("share", 16)} ${isCancelled ? "Receipt cancelled" : "Share receipt link"}
        </button>

        <div>
          ${secHead("STUDENT & PAYMENT")}
          <div class="panel">
            <button type="button" class="row-item" data-action="nav" data-route="${base}/student/${r.studentId}">
              <span class="avatar">${esc(initials(r.studentName))}</span>
              <div class="row-body">
                <div class="row-title">${esc(r.studentName)}</div>
                <div class="row-sub"><span class="mono">${esc(r.admissionNo)}</span> · Class ${esc(r.class)} ${esc(r.section)}</div>
              </div>
              <span class="row-chev">${icon("chevronRight", 18)}</span>
            </button>
            <div class="row-item"><span class="glyph-box">${icon("user", 16)}</span><div class="row-body"><div class="row-title">${esc(r.parentName)}</div><div class="row-sub mono">${esc(r.mobile)}</div></div></div>
            <div class="row-item"><span class="glyph-box ok">${icon("rupee", 16)}</span><div class="row-body"><div class="row-title">${esc(r.paymentMethod)}${r.transactionId ? ` · ${esc(r.transactionId)}` : ""}</div><div class="row-sub">Recorded by ${esc(r.createdByUsername)}</div></div></div>
          </div>
        </div>

        <div>
          ${secHead("FEE ITEMS")}
          <div class="panel">
            ${r.feeItems.map((fi) => `
              <div class="row-item">
                <span class="glyph-box brand">${icon("ledger", 15)}</span>
                <div class="row-body"><div class="row-title">${esc(fi.name)}</div><div class="row-sub">${esc(fi.periodOrMonth)}</div></div>
                <span class="mono t-strong">${fmtMoney(fi.amount)}</span>
              </div>
            `).join("")}
          </div>
        </div>

        <div>
          ${secHead(`STUDENT PAYMENT HISTORY · ${otherPayments.length}`)}
          <div class="panel">
            ${otherPayments.map((p) => {
              const same = p.id === r.id;
              const tag = same ? "div" : "button";
              const attrs = same ? "" : `type="button" data-action="nav" data-route="${base}/receipt/${p.id}"`;
              return `
                <${tag} class="row-item" ${attrs}>
                  <span class="glyph-box ${p.status === "cancelled" ? "bad" : "ok"}">${icon("check", 15)}</span>
                  <div class="row-body">
                    <div class="row-title mono">${fmtMoney(p.amountPaid)} ${same ? `<span class="tag brand" style="margin-left:4px">Current</span>` : ""}</div>
                    <div class="row-sub">${esc(p.paymentType)} · ${esc(p.paymentMethod)} · ${fmtDate(p.createdAt)}</div>
                  </div>
                  ${!same ? `<span class="row-chev">${icon("chevronRight", 18)}</span>` : ""}
                </${tag}>
              `;
            }).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* --------------------------------------------------------- Staff Directory */
  function renderStaff() {
    const { store, icon, esc, initials, secHead, metricStrip, meterRow } = window.App;
    const base = baseForCurrentRole();
    const staffStats = window.App.computeStaffStats();
    const dir = store.data.staffDirectory;
    const filter = store.ui.staffFilter;
    const q = store.ui.staffQuery.trim().toLowerCase();
    const rate = staffStats.total > 0 ? Math.round((staffStats.present / staffStats.total) * 100) : 0;

    const matchStatus = (m) => {
      if (filter === "All") return true;
      const st = (m.status || "active").toLowerCase();
      return filter === "Active" ? st === "active" : st !== "active";
    };
    const matchQ = (m) => {
      if (!q) return true;
      return Object.values(m).some((v) => String(v || "").toLowerCase().includes(q));
    };

    const teaching = dir.teachers.filter((m) => matchStatus(m) && matchQ(m));
    const drivers = dir.drivers.filter((m) => matchStatus(m) && matchQ(m));
    const support = [...dir.office, ...dir.other].filter((m) => ["accountant", "settings_manager", "clerk"].includes(m.role) && matchStatus(m) && matchQ(m));
    const office = dir.office.filter((m) => ["super_admin", "admin", "principal"].includes(m.role) && matchStatus(m) && matchQ(m));

    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div>
            <div class="t-display">Staff Directory</div>
            <div class="t-sub">${staffStats.total} on roll across 4 groups</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-action="nav" data-route="${base}/tasks">
            ${icon("plus", 14)} Assign task
          </button>
        </div>

        ${metricStrip([
          { value: staffStats.present, label: "Present", tone: "ok" },
          { value: staffStats.late, label: "Late", tone: "warn" },
          { value: staffStats.absent, label: "Absent", tone: "bad" },
          { value: staffStats.total, label: "On Roll" }
        ], 4)}

        <div class="panel panel-pad">
          ${meterRow("Today's Staff Attendance", rate, `${staffStats.present} / ${staffStats.total}`, rate >= 90 ? "ok" : "warn")}
        </div>

        <div class="input-box">
          <span style="color:var(--mute)">${icon("search", 16)}</span>
          <input id="staff-search-input" type="search" placeholder="Search staff by name, role, ID or phone" value="${esc(store.ui.staffQuery)}" />
        </div>

        <div class="chip-strip">
          ${["All", "Active", "Inactive"].map((f) => `
            <button type="button" class="chip ${filter === f ? "active" : ""}" data-action="set-staff-filter" data-filter="${f}">${f}</button>
          `).join("")}
        </div>

        ${teaching.length + drivers.length + support.length + office.length === 0 ? `<div class="panel">${window.App.emptyState("users", "No staff match your filter.")}</div>` : ""}

        ${teaching.length > 0 ? `
          <div>
            ${secHead(`TEACHING · ${teaching.length}`)}
            <div class="panel">
              ${teaching.map((t) => `
                <button type="button" class="row-item" data-action="nav" data-route="${base}/staff/${t.id}">
                  <span class="avatar">${esc(initials(t.fullName))}</span>
                  <div class="row-body">
                    <div class="row-title">${esc(t.fullName)}</div>
                    <div class="row-sub">${esc(t.subject)} · <span class="mono">${esc(t.employeeId)}</span></div>
                  </div>
                  <span class="tag ${t.status === "active" ? "ok" : ""}">${t.status === "active" ? "Active" : "Inactive"}</span>
                  <span class="row-chev">${icon("chevronRight", 18)}</span>
                </button>
              `).join("")}
            </div>
          </div>
        ` : ""}

        ${drivers.length > 0 ? `
          <div>
            ${secHead(`DRIVERS · ${drivers.length}`)}
            <div class="panel">
              ${drivers.map((d) => `
                <div class="row-item">
                  <span class="avatar">${esc(initials(d.name))}</span>
                  <div class="row-body">
                    <div class="row-title">${esc(d.name)}</div>
                    <div class="row-sub"><span class="mono">${esc(d.vehicleNo)}</span> · ${esc(d.phone)}</div>
                  </div>
                  <span class="tag ok">Active</span>
                </div>
              `).join("")}
            </div>
          </div>
        ` : ""}

        ${support.length > 0 ? `
          <div>
            ${secHead(`SUPPORT & ACCOUNTS · ${support.length}`)}
            <div class="panel">
              ${support.map((m) => `
                <div class="row-item">
                  <span class="avatar">${esc(initials(m.displayName))}</span>
                  <div class="row-body">
                    <div class="row-title">${esc(m.displayName)}</div>
                    <div class="row-sub">${esc(m.role.replace("_", " "))} · ${esc(m.email)}</div>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        ` : ""}

        ${office.length > 0 ? `
          <div>
            ${secHead(`ADMIN / OFFICE · ${office.length}`)}
            <div class="panel">
              ${office.map((m) => `
                <div class="row-item">
                  <span class="avatar">${esc(initials(m.displayName))}</span>
                  <div class="row-body">
                    <div class="row-title">${esc(m.displayName)}</div>
                    <div class="row-sub">${esc(m.role.replace("_", " "))} · ${esc(m.email)}</div>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        ` : ""}
      </div>
    `;
  }

  function renderStaffDetail(teacherId) {
    const { store, icon, esc, fmtMoney, fmtMoneyShort, fmtDate, fmtTime, initials, secHead, metricStrip, meterRow } = window.App;
    const tchr = store.data.staffDirectory.teachers.find((t) => t.id === teacherId);
    if (!tchr) return `<div class="screen-pad"><div class="panel">${window.App.emptyState("users", "Staff member not found.")}</div></div>`;

    const records = store.data.teacherAttendance.records.slice(0, 12);
    const present = records.filter((r) => r.status === "present").length;
    const late = records.filter((r) => r.status === "late").length;
    const absent = records.filter((r) => r.status === "absent").length;
    const rate = records.length > 0 ? Math.round(((present + late) / records.length) * 100) : 0;

    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:center;gap:12px">
          <span class="avatar lg solid">${esc(initials(tchr.fullName))}</span>
          <div style="flex:1;min-width:0">
            <div class="t-display" style="font-size:20px">${esc(tchr.fullName)}</div>
            <div class="t-sub">${esc(tchr.subject)} · <span class="mono">${esc(tchr.employeeId)}</span></div>
            <div style="margin-top:5px"><span class="tag ${tchr.status === "active" ? "ok" : ""}">${tchr.status === "active" ? "Active" : "Inactive"}</span></div>
          </div>
        </div>

        ${metricStrip([
          { value: fmtMoneyShort(tchr.baseSalary), label: "Base Salary" },
          { value: present, label: "Present", tone: "ok" },
          { value: absent, label: "Absent", tone: "bad" }
        ])}

        <div>
          ${secHead("SALARY & EMPLOYMENT")}
          <div class="panel">
            <div class="row-item"><span class="glyph-box ok">${icon("rupee", 16)}</span><div class="row-body"><div class="row-title mono">${fmtMoney(tchr.baseSalary)}</div><div class="row-sub">Monthly base salary</div></div></div>
            <div class="row-item"><span class="glyph-box brand">${icon("calendar", 16)}</span><div class="row-body"><div class="row-title">${fmtDate(tchr.joiningDate)}</div><div class="row-sub">Joining date</div></div></div>
            <div class="row-item"><span class="glyph-box">${icon("clipboard", 16)}</span><div class="row-body"><div class="row-title">${esc(tchr.employmentType.replace(/_/g, " "))}</div><div class="row-sub">Employment type</div></div></div>
            <div class="row-item"><span class="glyph-box">${icon("phone", 16)}</span><div class="row-body"><div class="row-title mono">${esc(tchr.phone)}</div><div class="row-sub">Contact number</div></div></div>
          </div>
        </div>

        <div>
          ${secHead("ATTENDANCE THIS MONTH")}
          <div class="panel">
            <div class="panel-pad" style="border-bottom:1px solid var(--border)">
              ${meterRow(`${present} present · ${late} late · ${absent} absent`, rate, `${rate}%`, rate >= 90 ? "ok" : "warn")}
            </div>
            ${records.map((r) => `
              <div class="row-item">
                <span class="glyph-box ${r.status === "late" ? "warn" : r.status === "absent" ? "bad" : "ok"}">${icon(r.status === "absent" ? "close" : r.status === "late" ? "clock" : "check", 15)}</span>
                <div class="row-body">
                  <div class="row-title">${fmtDate(r.date)}</div>
                  <div class="row-sub">${esc(r.status)}${r.checkInTime ? ` · in ${fmtTime(r.checkInTime)}` : ""}${r.checkOutTime ? ` · out ${fmtTime(r.checkOutTime)}` : ""}</div>
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* --------------------------------------------------------------- Approvals */
  function renderApprovals() {
    const { store, icon, esc, fmtDate, initials } = window.App;
    const tab = store.ui.approvalsTab;
    const filter = store.ui.approvalsFilter;
    const statusKey = filter.toLowerCase();
    const showLeave = tab === "Leave";
    const items = showLeave
      ? store.data.leaveRequests.filter((r) => r.status === statusKey)
      : store.data.changeRequests.filter((c) => c.status === statusKey);

    return `
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-display">Approvals</div>
          <div class="t-sub">Review staff leave requests & data change requests</div>
        </div>

        <div class="seg-bar">
          ${["Leave", "Changes"].map((t) => `
            <button type="button" class="seg-btn ${tab === t ? "active" : ""}" data-action="set-approvals-tab" data-tab="${t}">${t}</button>
          `).join("")}
        </div>

        <div class="chip-strip">
          ${["Pending", "Approved", "Rejected"].map((f) => `
            <button type="button" class="chip ${filter === f ? "active" : ""}" data-action="set-approvals-filter" data-filter="${f}">${f}</button>
          `).join("")}
        </div>

        ${items.length === 0 ? `<div class="panel">${window.App.emptyState("checkSquare", `No ${statusKey} ${showLeave ? "leave" : "change"} requests.`)}</div>` : items.map((item) => {
          if (showLeave) {
            return `
              <div class="panel panel-pad" style="display:flex;flex-direction:column;gap:10px">
                <div style="display:flex;align-items:center;justify-content:space-between">
                  <span class="tag brand">${esc(item.leaveType.toUpperCase())}</span>
                  <span class="t-caption">${fmtDate(item.requestedAt)}</span>
                </div>
                <div style="display:flex;align-items:center;gap:10px">
                  <span class="avatar">${esc(initials(item.teacherName))}</span>
                  <div>
                    <div class="t-strong">${esc(item.teacherName)}</div>
                    <div class="t-sub">${fmtDate(item.fromDate)} – ${fmtDate(item.toDate)}</div>
                  </div>
                </div>
                <div class="t-body" style="color:var(--ink-2)">${esc(item.reason)}</div>
                ${filter === "Pending" ? `
                  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:2px">
                    <button type="button" class="btn btn-primary btn-sm" data-action="decide-leave" data-id="${item.id}" data-status="approved">${icon("check", 14)} Approve</button>
                    <button type="button" class="btn btn-danger-soft btn-sm" data-action="decide-leave" data-id="${item.id}" data-status="rejected">${icon("close", 14)} Reject</button>
                  </div>
                ` : ""}
              </div>
            `;
          }
          const patchEntries = Object.entries(item.patch || {});
          return `
            <div class="panel panel-pad" style="display:flex;flex-direction:column;gap:10px">
              <div style="display:flex;align-items:center;justify-content:space-between">
                <span class="tag ${item.action === "delete" ? "bad" : "warn"}">${esc(item.action.toUpperCase())} · ${esc(item.entity.replace(/_/g, " ").toUpperCase())}</span>
                <span class="t-caption">${fmtDate(item.createdAt)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:10px">
                <span class="avatar">${esc(initials(item.requestedByName))}</span>
                <div>
                  <div class="t-strong">${esc(item.requestedByName)}</div>
                  <div class="t-sub">${esc(item.note)}</div>
                </div>
              </div>
              ${item.action === "edit" && patchEntries.length > 0 ? `
                <div style="background:var(--surface-2);border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:3px">
                  ${patchEntries.map(([k, v]) => `<div class="mono" style="font-size:11px;color:var(--ink-2)">${esc(k)}: <strong>${esc(v)}</strong></div>`).join("")}
                </div>
              ` : ""}
              ${filter === "Pending" ? `
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                  <button type="button" class="btn btn-primary btn-sm" data-action="decide-change" data-id="${item.id}" data-status="approved">${icon("check", 14)} Approve</button>
                  <button type="button" class="btn btn-danger-soft btn-sm" data-action="decide-change" data-id="${item.id}" data-status="rejected">${icon("close", 14)} Reject</button>
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  /* ------------------------------------------------------------------- Tasks */
  let taskTeacherQuery = "";
  let taskSelectedId = "";
  let taskSelectedName = "";
  let taskTitle = "";
  let taskDesc = "";
  let taskDue = "";

  function renderTasksAssign() {
    const { store, icon, esc, initials, secHead } = window.App;
    const teachers = store.data.staffDirectory.teachers;
    const q = taskTeacherQuery.trim().toLowerCase();
    const matches = q ? teachers.filter((t) => `${t.fullName} ${t.employeeId} ${t.subject}`.toLowerCase().includes(q)).slice(0, 6) : [];
    const openTasks = store.data.tasks.filter((t) => t.status === "assigned");

    return `
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-display">Assign Task</div>
          <div class="t-sub">Delegate work directly to teaching staff</div>
        </div>

        <form class="panel panel-pad" id="assign-task-form" style="display:flex;flex-direction:column;gap:11px">
          <div class="t-overline">NEW TASK</div>
          <div class="field-group">
            <label class="field-label">Select Teacher *</label>
            <div class="input-box">
              <span style="color:var(--mute)">${icon("search", 15)}</span>
              <input id="task-teacher-q" placeholder="Search teacher by name, ID or subject" value="${esc(taskTeacherQuery)}" />
            </div>
          </div>
          ${matches.length > 0 && taskSelectedName !== taskTeacherQuery ? `
            <div class="panel">
              ${matches.map((m) => `
                <button type="button" class="row-item" data-pick-teacher="${m.id}" data-pick-name="${esc(m.fullName)}">
                  <span class="avatar">${esc(initials(m.fullName))}</span>
                  <div class="row-body"><div class="row-title">${esc(m.fullName)}</div><div class="row-sub">${esc(m.subject)} · ${esc(m.employeeId)}</div></div>
                </button>
              `).join("")}
            </div>
          ` : ""}
          ${taskSelectedId ? `<div class="tag ok" style="align-self:flex-start">To: ${esc(taskSelectedName)}</div>` : ""}

          <div class="field-group">
            <label class="field-label">Title *</label>
            <div class="input-box"><input id="task-title-inp" placeholder="E.g. Decorate the notice board" value="${esc(taskTitle)}" /></div>
          </div>
          <div class="field-group">
            <label class="field-label">Details (Optional)</label>
            <div class="input-box"><textarea id="task-desc-inp" placeholder="Additional instructions">${esc(taskDesc)}</textarea></div>
          </div>
          <div class="field-group">
            <label class="field-label">Due Date (YYYY-MM-DD, Optional)</label>
            <div class="input-box"><input id="task-due-inp" placeholder="2026-12-15" value="${esc(taskDue)}" /></div>
          </div>
          <button type="submit" class="btn btn-primary btn-block">${icon("send", 15)} Assign task</button>
        </form>

        <div>
          ${secHead(`OPEN TASKS · ${openTasks.length}`)}
          <div class="panel">
            ${openTasks.length === 0 ? window.App.emptyState("checkSquare", "No open tasks.") : openTasks.map((t) => `
              <div class="row-item">
                <span class="glyph-box warn">${icon("clipboard", 16)}</span>
                <div class="row-body">
                  <div class="row-title">${esc(t.title)}</div>
                  <div class="row-sub">${esc(t.teacherName)}${t.dueDate ? ` · Due ${t.dueDate}` : ""}</div>
                </div>
                <button type="button" class="btn btn-danger-soft btn-sm" data-action="cancel-task" data-id="${t.id}">Cancel</button>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------- Exams */
  function renderExams() {
    const { store, icon, esc } = window.App;
    const exams = store.data.exams;
    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <div>
            <div class="t-display">Exams</div>
            <div class="t-sub">${exams.length} scheduled · Tap an exam to view timetable</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-action="open-exam-modal">
            ${icon("plus", 14)} New exam
          </button>
        </div>

        ${exams.length === 0 ? `<div class="panel">${window.App.emptyState("school", "No exams scheduled yet.")}</div>` : exams.map((ex) => {
          const open = store.ui.expandedExamId === ex.id;
          const papers = ex.timetable || [];
          return `
            <div class="panel">
              <button type="button" class="row-item" style="border-bottom:${open ? "1px solid var(--border)" : "none"}" data-action="toggle-exam" data-id="${ex.id}">
                <span class="glyph-box brand">${icon("school", 17)}</span>
                <div class="row-body">
                  <div style="display:flex;align-items:center;gap:6px">
                    <span class="tag brand">${esc(ex.examType.replace("_", " ").toUpperCase())}</span>
                    <span class="t-caption mono">${esc(ex.startDate)}</span>
                  </div>
                  <div class="row-title" style="margin-top:3px">${esc(ex.name)}</div>
                  <div class="row-sub">Class ${esc(ex.className)}${ex.section ? " " + esc(ex.section) : ""} · ${papers.length} papers · Max ${ex.maxMarks}</div>
                </div>
                <span class="row-chev">${icon("chevronRight", 18)}</span>
              </button>
              ${open ? `
                <div class="panel-pad" style="display:flex;flex-direction:column;gap:8px;background:var(--bg)">
                  ${papers.length === 0 ? `<div class="t-sub">Timetable not published yet.</div>` : papers.map((p) => `
                    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;background:var(--surface);border:1px solid var(--border);border-radius:8px">
                      <span class="t-strong">${esc(p.subject)}</span>
                      <span class="mono t-caption">${esc(p.date)} · ${esc(p.time)}</span>
                    </div>
                  `).join("")}
                  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px">
                    <button type="button" class="btn btn-secondary btn-sm" data-action="open-exam-modal" data-id="${ex.id}">${icon("edit", 14)} Edit exam</button>
                    <button type="button" class="btn btn-danger-soft btn-sm" data-action="delete-exam" data-id="${ex.id}">${icon("trash", 14)} Delete</button>
                  </div>
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  function openExamSheet(examId) {
    const { store } = window.App;
    const editing = examId ? store.data.exams.find((e) => e.id === examId) : null;
    const types = [
      { value: "unit_test", label: "Unit test" },
      { value: "midterm", label: "Midterm" },
      { value: "final", label: "Final" },
      { value: "olympiad", label: "Olympiad" },
      { value: "other", label: "Other" }
    ];
    let selectedType = editing ? editing.examType : "unit_test";

    window.App.openBottomSheet({
      title: editing ? "Edit exam" : "New exam",
      bodyHtml: `
        <div class="field-group"><label class="field-label">Exam Name *</label><div class="input-box"><input id="ex-name" placeholder="E.g. Half yearly" value="${window.App.esc(editing?.name || "")}" /></div></div>
        <div class="field-group"><label class="field-label">Class *</label><div class="input-box"><input id="ex-class" placeholder="E.g. 10" value="${window.App.esc(editing?.className || "")}" /></div></div>
        <div class="field-group">
          <label class="field-label">Exam Type</label>
          <div class="chip-strip" id="ex-type-chips">
            ${types.map((t) => `<button type="button" class="chip ${selectedType === t.value ? "active" : ""}" data-ex-type="${t.value}">${t.label}</button>`).join("")}
          </div>
        </div>
        <div class="field-group"><label class="field-label">Start Date (YYYY-MM-DD) *</label><div class="input-box"><input id="ex-start" placeholder="2026-12-20" value="${window.App.esc(editing?.startDate || "")}" /></div></div>
        <div class="field-group"><label class="field-label">End Date (Optional)</label><div class="input-box"><input id="ex-end" placeholder="2026-12-25" value="${window.App.esc(editing?.endDate || "")}" /></div></div>
        <div class="field-group"><label class="field-label">Maximum Marks *</label><div class="input-box"><input id="ex-marks" type="number" value="${editing?.maxMarks || 100}" /></div></div>
      `,
      primaryLabel: editing ? "Save changes" : "Create exam",
      onPrimary: () => {
        const name = document.getElementById("ex-name").value.trim();
        const className = document.getElementById("ex-class").value.trim();
        const startDate = document.getElementById("ex-start").value.trim();
        const endDate = document.getElementById("ex-end").value.trim();
        const maxMarks = Number(document.getElementById("ex-marks").value);
        if (!name || !className || !startDate) {
          window.App.showToast("Enter the exam name, class and start date.");
          return;
        }
        if (!Number.isFinite(maxMarks) || maxMarks <= 0) {
          window.App.showToast("Enter valid maximum marks.");
          return;
        }
        if (editing) {
          Object.assign(editing, { name, className, examType: selectedType, startDate, endDate, maxMarks });
        } else {
          store.data.exams.unshift({
            id: "ex_" + Date.now(),
            name, className, section: "", examType: selectedType,
            startDate, endDate, maxMarks, status: "scheduled", timetable: [], instructions: []
          });
        }
        window.App.closeModal();
        window.App.showToast(editing ? "Exam updated." : "Exam created.");
        window.App.emit();
      },
      onMount: (host) => {
        host.querySelectorAll("[data-ex-type]").forEach((b) => {
          b.addEventListener("click", () => {
            selectedType = b.getAttribute("data-ex-type");
            host.querySelectorAll("[data-ex-type]").forEach((x) => x.classList.toggle("active", x === b));
          });
        });
      }
    });
  }

  /* ----------------------------------------------------------------- Notices */
  function renderNotices() {
    const { store, icon, esc, fmtDate } = window.App;
    const canManage = canManageNotices();
    const notices = store.data.notices;
    const visible = store.ui.noticesShowAll ? notices : notices.slice(0, 10);

    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div>
            <div class="t-display">Notices</div>
            <div class="t-sub">${notices.length} published${canManage ? "" : " · Read-only view"}</div>
          </div>
          ${canManage ? `
            <button type="button" class="btn btn-primary btn-sm" data-action="open-notice-modal">
              ${icon("plus", 14)} New notice
            </button>
          ` : `<span class="tag">Read-only</span>`}
        </div>

        <div class="panel">
          ${visible.length === 0 ? window.App.emptyState("megaphone", "No notices published yet.") : visible.map((n) => {
            const tag = canManage ? "button" : "div";
            const attrs = canManage ? `type="button" data-action="open-notice-modal" data-id="${n.id}"` : "";
            return `
              <${tag} class="row-item" ${attrs}>
                <span class="glyph-box ${n.category === "emergency" ? "bad" : n.category === "fee" ? "warn" : "brand"}">${icon("megaphone", 16)}</span>
                <div class="row-body">
                  <div class="row-title">${esc(n.title)}</div>
                  <div class="row-sub">${esc(n.category.toUpperCase())} · ${fmtDate(n.createdAt)}</div>
                </div>
                ${canManage ? `<span class="row-chev">${icon("chevronRight", 18)}</span>` : ""}
              </${tag}>
            `;
          }).join("")}
        </div>

        ${notices.length > 10 ? `
          <button type="button" class="btn btn-secondary btn-block" data-action="toggle-notices-all">
            ${store.ui.noticesShowAll ? "Show less" : `View all ${notices.length} notices`}
          </button>
        ` : ""}
      </div>
    `;
  }

  function openNoticeSheet(noticeId) {
    const { store } = window.App;
    const editing = noticeId ? store.data.notices.find((n) => n.id === noticeId) : null;
    const cats = ["school", "holiday", "exam", "event", "fee", "emergency"];
    const audiences = ["Everyone", "Staff", "Teachers", "Drivers", "Accountant", "Parents"];
    let selCat = editing?.category || "school";
    const rolesToAudience = (roles = []) => {
      if (roles.includes("teacher") && roles.includes("driver")) return "Staff";
      if (roles.includes("parent")) return "Parents";
      if (roles.includes("driver")) return "Drivers";
      if (roles.includes("accountant")) return "Accountant";
      if (roles.includes("teacher")) return "Teachers";
      return "Everyone";
    };
    const audienceToRoles = (lbl) => {
      if (lbl === "Parents") return ["parent"];
      if (lbl === "Teachers") return ["teacher"];
      if (lbl === "Drivers") return ["driver"];
      if (lbl === "Accountant") return ["accountant"];
      if (lbl === "Staff") return ["teacher", "driver", "accountant"];
      return [];
    };
    let selAud = editing ? rolesToAudience(editing.audienceRoles) : "Everyone";

    window.App.openBottomSheet({
      title: editing ? "Edit notice" : "New notice",
      bodyHtml: `
        <div class="field-group"><label class="field-label">Title *</label><div class="input-box"><input id="nt-title" placeholder="Notice title" value="${window.App.esc(editing?.title || "")}" /></div></div>
        <div class="field-group"><label class="field-label">Circular Message *</label><div class="input-box"><textarea id="nt-body" placeholder="Write the circular…">${window.App.esc(editing?.body || "")}</textarea></div></div>
        <div class="field-group">
          <label class="field-label">Category</label>
          <div class="chip-strip">
            ${cats.map((c) => `<button type="button" class="chip ${selCat === c ? "active" : ""}" data-nt-cat="${c}">${c[0].toUpperCase() + c.slice(1)}</button>`).join("")}
          </div>
        </div>
        <div class="field-group">
          <label class="field-label">Audience</label>
          <div class="chip-strip">
            ${audiences.map((a) => `<button type="button" class="chip ${selAud === a ? "active" : ""}" data-nt-aud="${a}">${a}</button>`).join("")}
          </div>
        </div>
        ${editing ? `<button type="button" class="btn btn-danger-soft btn-block" id="nt-delete-btn">${window.App.icon("trash", 15)} Delete notice</button>` : ""}
      `,
      primaryLabel: editing ? "Save changes" : "Publish notice",
      onPrimary: () => {
        const title = document.getElementById("nt-title").value.trim();
        const body = document.getElementById("nt-body").value.trim();
        if (!title || !body) {
          window.App.showToast("Enter a notice title and message.");
          return;
        }
        if (editing) {
          Object.assign(editing, { title, body, category: selCat, audienceRoles: audienceToRoles(selAud) });
        } else {
          store.data.notices.unshift({
            id: "nt_" + Date.now(),
            title, body, category: selCat,
            audienceRoles: audienceToRoles(selAud),
            createdAt: new Date().toISOString().slice(0, 10)
          });
        }
        window.App.closeModal();
        window.App.showToast(editing ? "Notice updated." : "Notice published.");
        window.App.emit();
      },
      onMount: (host) => {
        host.querySelectorAll("[data-nt-cat]").forEach((b) => {
          b.addEventListener("click", () => {
            selCat = b.getAttribute("data-nt-cat");
            host.querySelectorAll("[data-nt-cat]").forEach((x) => x.classList.toggle("active", x === b));
          });
        });
        host.querySelectorAll("[data-nt-aud]").forEach((b) => {
          b.addEventListener("click", () => {
            selAud = b.getAttribute("data-nt-aud");
            host.querySelectorAll("[data-nt-aud]").forEach((x) => x.classList.toggle("active", x === b));
          });
        });
        const delBtn = host.querySelector("#nt-delete-btn");
        if (delBtn && editing) {
          delBtn.addEventListener("click", () => {
            window.App.closeModal();
            window.App.openConfirmDialog({
              title: "Delete notice?",
              message: `"${editing.title}" will be removed for everyone.`,
              confirmLabel: "Delete",
              cancelLabel: "Keep",
              iconName: "trash",
              onConfirm: () => {
                store.data.notices = store.data.notices.filter((n) => n.id !== editing.id);
                window.App.showToast("Notice deleted.");
                window.App.emit();
              }
            });
          });
        }
      }
    });
  }

  /* ------------------------------------------------------ Management Profile */
  function renderManagementProfile() {
    const { store, icon, esc, fmtMoneyShort, initials, secHead, metricStrip } = window.App;
    const role = store.session.role;
    const user = store.session.user;
    const base = baseForCurrentRole();
    const stats = window.App.computeFinanceStats();
    const staff = window.App.computeStaffStats();

    const manageLinks = role === "accountant"
      ? [
          { icon: "ledger", title: "Collections", sub: "Receipts & filter", route: `${base}/collections` },
          { icon: "clock", title: "Outstanding dues", sub: `${stats.studentsWithOutstandingFees} students`, route: `${base}/dues` }
        ]
      : role === "principal"
        ? [
            { icon: "users", title: "Staff directory", sub: `${staff.total} on roll`, route: `${base}/staff` },
            { icon: "checkSquare", title: "Leave approvals", sub: "Verify requests", route: `${base}/approvals` }
          ]
        : [
            { icon: "users", title: "Staff directory", sub: `${staff.total} on roll`, route: `${base}/staff` },
            { icon: "checkSquare", title: "Leave approvals", sub: "Leave & changes", route: `${base}/approvals` },
            { icon: "rupee", title: "Fee collection", sub: "Ledger & receipts", route: `${base}/fees` },
            { icon: "megaphone", title: "Notices", sub: "School circulars", route: `${base}/notices` }
          ];

    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:center;gap:12px">
          <span class="avatar lg solid">${esc(initials(user.displayName))}</span>
          <div style="flex:1;min-width:0">
            <div class="t-display" style="font-size:20px">${esc(user.displayName)}</div>
            <div class="t-sub">${esc(user.roleLabel)} · <span class="mono">${esc(user.employeeId)}</span></div>
            <div class="t-caption">${esc(user.email)}</div>
          </div>
        </div>

        ${role === "super_admin" ? `
          <div class="notice-banner brand">
            ${icon("shield", 16)}
            <span>Super Admin uses the same mobile workspace as Admin. Role matrix & system settings live on the web portal.</span>
          </div>
        ` : ""}

        ${metricStrip([
          { value: stats.totalStudents, label: "Students", action: "nav", route: `${base}/students` },
          { value: role === "accountant" ? stats.studentsWithOutstandingFees : staff.total, label: role === "accountant" ? "With Dues" : "Staff", action: role === "accountant" ? undefined : "nav", route: `${base}/staff` },
          { value: fmtMoneyShort(stats.monthlyCollection), label: "This Month", tone: "ok", action: role === "principal" ? undefined : "nav", route: role === "accountant" ? `${base}/collections` : `${base}/fees` }
        ])}

        <div>
          ${secHead("MANAGE")}
          <div class="action-matrix">
            ${manageLinks.map((lnk) => `
              <button type="button" class="action-cell" data-action="nav" data-route="${lnk.route}">
                <span class="glyph-box brand">${icon(lnk.icon, 17)}</span>
                <div style="min-width:0"><div class="t-strong truncate">${esc(lnk.title)}</div><div class="t-caption">${esc(lnk.sub)}</div></div>
              </button>
            `).join("")}
          </div>
        </div>

        <div>
          ${secHead("MORE")}
          <div class="panel">
            <button type="button" class="row-item" data-action="open-website" data-path="/admin/reports" data-label="Reports & exports">
              <span class="glyph-box brand">${icon("external", 16)}</span>
              <div class="row-body"><div class="row-title">Reports & exports</div><div class="row-sub">Opens the website in your browser</div></div>
              <span class="row-chev">${icon("chevronRight", 18)}</span>
            </button>
            <button type="button" class="row-item" data-action="nav" data-route="/support">
              <span class="glyph-box warn">${icon("help", 16)}</span>
              <div class="row-body"><div class="row-title">Help & support</div><div class="row-sub">Contact school administrator</div></div>
              <span class="row-chev">${icon("chevronRight", 18)}</span>
            </button>
            <button type="button" class="row-item" data-action="trigger-applock">
              <span class="glyph-box">${icon("lock", 16)}</span>
              <div class="row-body"><div class="row-title">Preview Biometric App Lock</div><div class="row-sub">Test native startup/timeout lock screen</div></div>
              <span class="row-chev">${icon("chevronRight", 18)}</span>
            </button>
          </div>
        </div>

        <button type="button" class="btn btn-danger btn-block" data-action="confirm-logout">
          ${icon("logout", 16)} Logout from this device
        </button>
      </div>
    `;
  }

  function bindManagementEvents(root) {
    const sForm = root.querySelector("#student-search-form");
    if (sForm) {
      sForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const inp = root.querySelector("#student-search-input");
        window.App.store.ui.studentQueryInput = inp.value;
        window.App.store.ui.studentQuery = inp.value;
        window.App.emit();
      });
    }
    const sInp = root.querySelector("#student-search-input");
    if (sInp) {
      sInp.addEventListener("input", (e) => {
        window.App.store.ui.studentQueryInput = e.target.value;
      });
    }
    const stfInp = root.querySelector("#staff-search-input");
    if (stfInp) {
      stfInp.addEventListener("input", (e) => {
        window.App.store.ui.staffQuery = e.target.value;
        const caret = e.target.selectionStart;
        window.App.render();
        const nextInp = document.querySelector("#staff-search-input");
        if (nextInp) {
          nextInp.focus();
          nextInp.setSelectionRange(caret, caret);
        }
      });
    }
    const shareBtn = root.querySelector("#share-receipt-btn");
    if (shareBtn) {
      shareBtn.addEventListener("click", () => {
        const id = shareBtn.getAttribute("data-id");
        const r = window.App.store.data.payments.find((p) => p.id === id);
        if (!r) return;
        window.App.openBottomSheet({
          title: `Share Receipt ${r.receiptNumber}`,
          bodyHtml: `
            <div style="background:var(--surface-2);padding:12px;border-radius:10px;font-family:var(--font-mono);font-size:11.5px;line-height:1.55">
              Dear Parent,<br/>
              Fee payment receipt <strong>${window.App.esc(r.receiptNumber)}</strong> for <strong>${window.App.esc(r.studentName)}</strong>.<br/>
              Amount paid: <strong>${window.App.fmtMoney(r.amountPaid)}</strong><br/>
              View receipt: https://snhssoftware.vercel.app/r/${window.App.esc(r.id)}
            </div>
          `,
          primaryLabel: "Copy & Share Link",
          onPrimary: () => {
            window.App.closeModal();
            window.App.showToast(`Receipt link shared for ${r.receiptNumber}`);
          }
        });
      });
    }

    const taskForm = root.querySelector("#assign-task-form");
    if (taskForm) {
      const qInp = root.querySelector("#task-teacher-q");
      if (qInp) {
        qInp.addEventListener("input", (e) => {
          taskTeacherQuery = e.target.value;
          const caret = e.target.selectionStart;
          window.App.render();
          const nextQ = document.querySelector("#task-teacher-q");
          if (nextQ) {
            nextQ.focus();
            nextQ.setSelectionRange(caret, caret);
          }
        });
      }
      root.querySelectorAll("[data-pick-teacher]").forEach((btn) => {
        btn.addEventListener("click", () => {
          taskSelectedId = btn.getAttribute("data-pick-teacher");
          taskSelectedName = btn.getAttribute("data-pick-name");
          taskTeacherQuery = taskSelectedName;
          window.App.render();
        });
      });
      const tTitle = root.querySelector("#task-title-inp");
      const tDesc = root.querySelector("#task-desc-inp");
      const tDue = root.querySelector("#task-due-inp");
      if (tTitle) tTitle.addEventListener("input", (e) => { taskTitle = e.target.value; });
      if (tDesc) tDesc.addEventListener("input", (e) => { taskDesc = e.target.value; });
      if (tDue) tDue.addEventListener("input", (e) => { taskDue = e.target.value; });

      taskForm.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!taskSelectedId || !taskTitle.trim()) {
          window.App.showToast("Pick a teacher and enter a title.");
          return;
        }
        if (taskDue.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(taskDue.trim())) {
          window.App.showToast("Due date must be YYYY-MM-DD (or leave empty).");
          return;
        }
        window.App.store.data.tasks.unshift({
          id: "tsk_" + Date.now(),
          teacherId: taskSelectedId,
          teacherName: taskSelectedName,
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          dueDate: taskDue.trim(),
          status: "assigned"
        });
        const assignedTo = taskSelectedName;
        taskTitle = "";
        taskDesc = "";
        taskDue = "";
        window.App.showToast(`Task assigned to ${assignedTo}`);
        window.App.emit();
      });
    }
  }

  window.App.screens = window.App.screens || {};
  window.App.screens.admin = {
    renderAdminHome,
    renderFinanceScreen,
    renderDues,
    renderExpenses,
    renderStudents,
    renderStudentDetail,
    renderReceiptDetail,
    renderStaff,
    renderStaffDetail,
    renderApprovals,
    renderTasksAssign,
    renderExams,
    openExamSheet,
    renderNotices,
    openNoticeSheet,
    renderManagementProfile,
    bindManagementEvents
  };
})();
