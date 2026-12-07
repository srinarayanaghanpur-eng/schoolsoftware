/* ==========================================================================
   Accountant Workspace — Money-First Strictly Read-Only Ledger
   ========================================================================== */
(function () {
  window.App = window.App || {};

  function renderAccountantHome() {
    const { store, icon, esc, fmtMoney, fmtMoneyShort, fmtDate, greeting, dateLabel, secHead, metricStrip, meterRow, build7DayBuckets, buildTransactions, renderBarChart } = window.App;
    const stats = window.App.computeFinanceStats();
    const buckets = build7DayBuckets(store.data.payments);
    const txns = buildTransactions(store.data.payments, store.data.expenses, "All").slice(0, 4);
    const rate = stats.totalFeeAmount > 0 ? Math.round((stats.totalFeeCollected / stats.totalFeeAmount) * 100) : 0;
    const user = store.session.user;

    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:12px">
          <div>
            <div class="t-sub">${esc(greeting())} · ${esc(dateLabel())}</div>
            <div class="t-display">${esc(user.displayName)}</div>
          </div>
          <span class="tag">READ-ONLY MOBILE</span>
        </div>

        <div class="ledger-hero">
          <div class="ledger-hero-top">
            <div>
              <div class="ledger-eyebrow">Collected This Month</div>
              <div class="ledger-figure">${fmtMoney(stats.monthlyCollection)}</div>
              <div class="ledger-sub">Recording payments is restricted to web portal</div>
            </div>
            <button type="button" class="ledger-btn solid" data-action="nav" data-route="/accountant/collections">
              Receipts ${icon("chevronRight", 14)}
            </button>
          </div>
          ${renderBarChart(buckets, store.ui.selectedChartDayIndex, "select-chart-day")}
        </div>

        ${metricStrip([
          { value: fmtMoneyShort(stats.totalFeeCollected), label: "Collected", tone: "ok", action: "nav", route: "/accountant/collections" },
          { value: fmtMoneyShort(stats.totalFeeOutstanding), label: "Due", tone: "bad", action: "nav", route: "/accountant/dues" },
          { value: stats.studentsWithOutstandingFees, label: "With Dues", tone: "warn", action: "nav", route: "/accountant/dues" }
        ])}

        <div class="panel panel-pad">
          ${meterRow("Collection Progress", rate, `${rate}%`, rate >= 75 ? "ok" : "warn")}
        </div>

        <div>
          ${secHead("QUICK ACCESS")}
          <div class="action-matrix cols-3">
            <button type="button" class="action-cell action-cell-col" data-action="nav" data-route="/accountant/collections">
              <span class="glyph-box ok">${icon("ledger", 17)}</span>
              <span class="t-strong">Collections</span>
            </button>
            <button type="button" class="action-cell action-cell-col" data-action="nav" data-route="/accountant/dues">
              <span class="glyph-box warn">${icon("clock", 17)}</span>
              <span class="t-strong">Dues</span>
            </button>
            <button type="button" class="action-cell action-cell-col" data-action="nav" data-route="/accountant/students">
              <span class="glyph-box brand">${icon("users", 17)}</span>
              <span class="t-strong">Students</span>
            </button>
          </div>
        </div>

        <div>
          ${secHead("INCOME VS EXPENSE")}
          <div class="panel">
            <div class="row-item"><span class="glyph-box ok">${icon("rupee", 16)}</span><div class="row-body"><div class="row-title mono">${fmtMoney(stats.income.total)}</div><div class="row-sub">Fees ${fmtMoneyShort(stats.income.fees)} · Other ${fmtMoneyShort(stats.income.other)}</div></div></div>
            <div class="row-item"><span class="glyph-box bad">${icon("wallet", 16)}</span><div class="row-body"><div class="row-title mono">${fmtMoney(stats.expense.total)}</div><div class="row-sub">Salary ${fmtMoneyShort(stats.expense.salary)} · General ${fmtMoneyShort(stats.expense.general)}</div></div></div>
            <div class="row-item"><span class="glyph-box brand">${icon("ledger", 16)}</span><div class="row-body"><div class="row-title mono">${fmtMoney(stats.net)}</div><div class="row-sub">Net position</div></div></div>
            <button type="button" class="row-item" data-action="nav" data-route="/accountant/expenses">
              <span class="glyph-box warn">${icon("wallet", 16)}</span>
              <div class="row-body"><div class="row-title">Expenses & cashflow</div><div class="row-sub">Spending, balance and debit vouchers</div></div>
              <span class="row-chev">${icon("chevronRight", 18)}</span>
            </button>
          </div>
        </div>

        <div>
          ${secHead("RECENT RECEIPTS", `<button type="button" class="sec-link" data-action="nav" data-route="/accountant/collections">View all ${icon("chevronRight", 13)}</button>`)}
          <div class="panel">
            ${txns.map((row) => {
              const isInc = row.kind === "income";
              const tag = isInc ? "button" : "div";
              const attrs = isInc ? `type="button" data-action="nav" data-route="/accountant/receipt/${row.paymentId}"` : "";
              return `
                <${tag} class="row-item" ${attrs}>
                  <span class="glyph-box ${isInc ? "ok" : "bad"}">${icon(isInc ? "ledger" : "wallet", 16)}</span>
                  <div class="row-body">
                    <div class="row-title truncate">${esc(row.title)}</div>
                    <div class="row-sub">${esc(row.subtitle)} · ${fmtDate(row.date)}</div>
                  </div>
                  <span class="mono t-strong" style="color:${isInc ? "var(--ok)" : "var(--bad)"}">${isInc ? fmtMoney(row.amount) : "− " + fmtMoney(row.amount)}</span>
                  ${isInc ? `<span class="row-chev">${icon("chevronRight", 18)}</span>` : ""}
                </${tag}>
              `;
            }).join("")}
          </div>
        </div>
      </div>
    `;
  }

  window.App.screens = window.App.screens || {};
  window.App.screens.accountant = { renderAccountantHome };
})();
