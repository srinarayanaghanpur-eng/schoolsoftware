/* ==========================================================================
   Parent Portal Screens (Home, Finance, Attendance, Homework, Hall Ticket, Messages, Profile)
   ========================================================================== */
(function () {
  window.App = window.App || {};

  function getSelectedChild() {
    const { store } = window.App;
    const linked = store.data.students.filter((s) => store.data.parent.linkedIds.includes(s.id));
    const current = linked.find((s) => s.id === store.data.parent.selectedChildId) || linked[0];
    return { linked, child: current };
  }

  function renderChildSwitcher() {
    const { initials, esc } = window.App;
    const { linked, child } = getSelectedChild();
    if (linked.length < 2) return "";
    return `
      <div class="child-strip" role="tablist" aria-label="Linked children">
        ${linked.map((c) => {
          const active = c.id === child.id;
          return `
            <button type="button" class="child-pill ${active ? "active" : ""}" role="tab" aria-selected="${active}" data-action="select-child" data-id="${c.id}">
              <span class="child-pill-dot">${esc(initials(c.studentName))}</span>
              <span>${esc(c.studentName.split(" ")[0])} · ${esc(c.class)}${esc(c.section)}</span>
            </button>
          `;
        }).join("")}
      </div>
    `;
  }

  function dueBadge(dueDate) {
    if (!dueDate) return { label: "No due date", overdue: false };
    const d = new Date(dueDate + "T00:00:00");
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 86400000);
    if (diff < 0) return { label: "Overdue", overdue: true };
    if (diff === 0) return { label: "Due today", overdue: false };
    if (diff === 1) return { label: "Due tomorrow", overdue: false };
    return { label: `Due ${d.toLocaleDateString("en-IN", { weekday: "short" })}`, overdue: false };
  }

  function subjectCode(subj) {
    if (/math/i.test(subj)) return "MATH";
    if (/sci|phys|chem|bio/i.test(subj)) return "SCI";
    if (/eng/i.test(subj)) return "ENG";
    if (/hin/i.test(subj)) return "HIN";
    if (/soc|hist|geo/i.test(subj)) return "SOC";
    return subj.slice(0, 4).toUpperCase();
  }

  /* ------------------------------------------------------------- Parent Home */
  function renderParentHome() {
    const { store, icon, esc, fmtMoney, fmtDate, greeting, initials, secHead } = window.App;
    const { child } = getSelectedChild();
    const user = store.session.user;
    const payments = store.data.payments.filter((p) => p.studentId === child.id && p.status !== "cancelled").slice(0, 3);
    const homework = store.data.homework
      .filter((hw) => hw.className === child.class && (!hw.section || hw.section === child.section))
      .filter((hw) => !dueBadge(hw.dueDate).overdue)
      .slice(0, 2);
    const notices = store.data.notices.slice(0, 3);

    return `
      ${renderChildSwitcher()}
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-sub">Welcome · ${esc(greeting())}</div>
          <div class="t-display">${esc(user.displayName)}</div>
        </div>

        <div class="panel panel-pad" style="display:flex;align-items:center;gap:12px">
          <span class="avatar lg solid">${esc(initials(child.studentName))}</span>
          <div style="flex:1;min-width:0">
            <div class="t-h2 truncate">${esc(child.studentName)}</div>
            <div class="t-sub">Class ${esc(child.class)}${esc(child.section)} · <span class="mono">${esc(child.admissionNumber)}</span></div>
          </div>
          <span class="tag brand">Class ${esc(child.class)}${esc(child.section)}</span>
        </div>

        ${child.totalFeesDue > 0 ? `
          <div class="ledger-hero">
            <div class="ledger-hero-top">
              <div>
                <div class="ledger-eyebrow">Fees Due</div>
                <div class="ledger-figure">${fmtMoney(child.totalFeesDue)}</div>
                <div class="ledger-sub">Pay at the school office or web portal</div>
              </div>
              <button type="button" class="ledger-btn solid" id="parent-pay-now-btn">Pay now</button>
            </div>
          </div>
        ` : ""}

        <div>
          ${secHead("SERVICES")}
          <div class="action-matrix cols-3">
            <button type="button" class="action-cell action-cell-col" data-action="nav" data-route="/parent/fees">
              <span class="glyph-box brand">${icon("ledger", 17)}</span><span class="t-strong">Receipts</span>
            </button>
            <button type="button" class="action-cell action-cell-col" data-action="open-website" data-path="/portal/exams" data-label="Report card">
              <span class="glyph-box ok">${icon("school", 17)}</span><span class="t-strong">Report card</span>
            </button>
            <button type="button" class="action-cell action-cell-col" data-action="open-website" data-path="/portal/calendar" data-label="Timetable">
              <span class="glyph-box warn">${icon("calendar", 17)}</span><span class="t-strong">Timetable</span>
            </button>
            <button type="button" class="action-cell action-cell-col" data-action="nav" data-route="/parent/messages">
              <span class="glyph-box info">${icon("mail", 17)}</span><span class="t-strong">Message</span>
            </button>
            <button type="button" class="action-cell action-cell-col" data-action="nav" data-route="/parent/hall-ticket">
              <span class="glyph-box brand">${icon("ticket", 17)}</span><span class="t-strong">Hall ticket</span>
            </button>
          </div>
        </div>

        ${payments.length > 0 ? `
          <div>
            ${secHead("RECENT RECEIPTS", `<button type="button" class="sec-link" data-action="nav" data-route="/parent/fees">View all ${icon("chevronRight", 13)}</button>`)}
            <div class="panel">
              ${payments.map((p) => `
                <button type="button" class="row-item" data-action="nav" data-route="/parent/fees">
                  <span class="glyph-box ok">${icon("rupee", 16)}</span>
                  <div class="row-body">
                    <div class="row-title mono">${fmtMoney(p.amountPaid)} · ${esc(p.paymentMethod)}</div>
                    <div class="row-sub">${fmtDate(p.createdAt)} · ${esc(p.receiptNumber)}</div>
                  </div>
                  <span class="row-chev">${icon("chevronRight", 18)}</span>
                </button>
              `).join("")}
            </div>
          </div>
        ` : ""}

        <div>
          ${secHead("HOMEWORK", homework.length > 0 ? `<span class="tag warn">${homework.length} due</span>` : "")}
          <div class="panel">
            ${homework.length === 0 ? `<div class="panel-pad t-sub">No homework due — all caught up.</div>` : homework.map((hw) => `
              <button type="button" class="row-item" data-action="nav" data-route="/parent/homework">
                <span class="glyph-box brand mono" style="font-size:10px;font-weight:700">${esc(subjectCode(hw.subject))}</span>
                <div class="row-body">
                  <div class="row-title truncate">${esc(hw.title)}</div>
                  <div class="row-sub">${esc(hw.subject)} · ${esc(dueBadge(hw.dueDate).label)}</div>
                </div>
                <span class="row-chev">${icon("chevronRight", 18)}</span>
              </button>
            `).join("")}
          </div>
        </div>

        <div>
          ${secHead("SCHOOL NOTICES")}
          <div class="panel">
            ${notices.map((n) => `
              <div class="row-item" style="align-items:flex-start">
                <span class="glyph-box brand">${icon("megaphone", 16)}</span>
                <div class="row-body">
                  <div style="display:flex;justify-content:space-between;gap:8px">
                    <div class="row-title">${esc(n.title)}</div>
                    <span class="t-caption mono">${fmtDate(n.createdAt)}</span>
                  </div>
                  <div class="row-sub" style="margin-top:4px">${esc(n.body)}</div>
                </div>
              </div>
            `).join("")}
          </div>
        </div>

        <button type="button" class="btn btn-primary btn-block" data-action="nav" data-route="/parent/messages">
          ${icon("mail", 16)} Message the school
        </button>
      </div>
    `;
  }

  /* ------------------------------------------------------------- Parent Fees */
  function renderParentFees() {
    const { store, icon, esc, fmtMoney, fmtDate, secHead } = window.App;
    const { child } = getSelectedChild();
    const payments = store.data.payments.filter((p) => p.studentId === child.id);
    const methods = ["All", ...Array.from(new Set(payments.map((p) => p.paymentMethod)))];
    const filter = methods.includes(store.ui.parentFeesFilter) ? store.ui.parentFeesFilter : "All";
    const visible = filter === "All" ? payments : payments.filter((p) => p.paymentMethod === filter);

    return `
      ${renderChildSwitcher()}
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-display">Finance</div>
          <div class="t-sub">${esc(child.studentName)} · Class ${esc(child.class)}${esc(child.section)}</div>
        </div>

        <div class="ledger-hero">
          <div class="ledger-hero-top">
            <div>
              <div class="ledger-eyebrow">Outstanding</div>
              <div class="ledger-figure">${child.totalFeesDue > 0 ? fmtMoney(child.totalFeesDue) : "All clear"}</div>
              <div class="ledger-sub">${fmtMoney(child.totalFeesPaid)} paid of ${fmtMoney(child.totalFeeAmount)} · ${esc(child.feeStatus)}</div>
            </div>
            ${child.totalFeesDue > 0 ? `<button type="button" class="ledger-btn solid" id="parent-pay-now-btn">Pay now</button>` : ""}
          </div>
        </div>

        <div>
          ${secHead("PAYMENT HISTORY", `<span class="t-caption">Tap receipt to share</span>`)}
          ${methods.length > 2 ? `
            <div class="chip-strip" style="margin-bottom:10px">
              ${methods.map((m) => `<button type="button" class="chip ${filter === m ? "active" : ""}" data-action="set-parent-fees-filter" data-filter="${esc(m)}">${esc(m)}</button>`).join("")}
            </div>
          ` : ""}
          <div class="panel">
            ${visible.length === 0 ? window.App.emptyState("ledger", "No payments recorded yet.") : visible.map((p) => {
              const canc = p.status === "cancelled";
              const tag = canc ? "div" : "button";
              const attrs = canc ? "" : `type="button" data-parent-share-receipt="${p.id}"`;
              return `
                <${tag} class="row-item" ${attrs}>
                  <span class="glyph-box ${canc ? "bad" : "brand"}">${icon("rupee", 16)}</span>
                  <div class="row-body">
                    <div class="row-title">${esc(p.paymentMethod)} · <span class="mono">${esc(p.receiptNumber)}</span></div>
                    <div class="row-sub">${esc(p.paymentType)} · ${fmtDate(p.createdAt)}</div>
                  </div>
                  <div class="row-end">
                    <span class="mono t-strong" style="${canc ? "text-decoration:line-through;color:var(--mute)" : ""}">${fmtMoney(p.amountPaid)}</span>
                    ${canc ? `<span class="tag bad">Cancelled</span>` : ""}
                  </div>
                  ${!canc ? `<span class="row-chev">${icon("share", 15)}</span>` : ""}
                </${tag}>
              `;
            }).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------- Parent Attendance */
  function renderParentAttendance() {
    const { store, icon, esc, fmtDate, secHead, metricStrip } = window.App;
    const { child } = getSelectedChild();
    const mKey = store.data.parent.attendanceMonth;
    const [y, m] = mKey.split("-").map(Number);
    const mLabel = new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
    const now = new Date();
    const curKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const canNext = mKey < curKey;
    const rec = window.App.buildParentAttendanceMonth(mKey, child.id === "stu_101" ? 1 : 4);

    return `
      ${renderChildSwitcher()}
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <div>
            <div class="t-display">Attendance</div>
            <div class="t-sub">${esc(child.studentName)} · Class ${esc(child.class)}${esc(child.section)}</div>
          </div>
          <span class="tag brand">${rec.summary.percentage}% present</span>
        </div>

        <div class="month-nav">
          <button type="button" class="icon-btn" id="pa-prev-month" aria-label="Previous month">${icon("chevronLeft", 18)}</button>
          <span class="t-strong">${esc(mLabel)}</span>
          <button type="button" class="icon-btn" id="pa-next-month" aria-label="Next month" ${canNext ? "" : "disabled style='opacity:0.35'"}>${icon("chevronRight", 18)}</button>
        </div>

        ${metricStrip([
          { value: rec.summary.present, label: "Present", tone: "ok" },
          { value: rec.summary.absent, label: "Absent", tone: "bad" },
          { value: rec.summary.late, label: "Late", tone: "warn" },
          { value: `${rec.summary.percentage}%`, label: "Rate", tone: "brand" }
        ], 4)}

        <div>
          ${secHead("DAY BY DAY", `<span class="t-caption">${rec.summary.total} school days</span>`)}
          <div class="panel">
            ${rec.attendance.map((d) => `
              <div class="row-item">
                <span class="glyph-box ${d.status === "present" ? "ok" : d.status === "late" ? "warn" : "bad"}">${icon(d.status === "absent" ? "close" : d.status === "late" ? "clock" : "check", 15)}</span>
                <div class="row-body">
                  <div class="row-title">${fmtDate(d.date)}</div>
                  <div class="row-sub">${d.checkIn ? `In ${d.checkIn} · Out ${d.checkOut}` : "Absent"}</div>
                </div>
                <span class="tag ${d.status === "present" ? "ok" : d.status === "late" ? "warn" : "bad"}">${esc(d.status.toUpperCase())}</span>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* --------------------------------------------------------- Parent Homework */
  function renderParentHomework() {
    const { store, esc, fmtDate } = window.App;
    const { child } = getSelectedChild();
    const list = store.data.homework.filter((hw) => hw.className === child.class && (!hw.section || hw.section === child.section));

    return `
      ${renderChildSwitcher()}
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <div>
            <div class="t-display">Homework</div>
            <div class="t-sub">${esc(child.studentName)} · Class ${esc(child.class)}${esc(child.section)}</div>
          </div>
          <span class="tag brand">${list.length} given</span>
        </div>

        ${list.length === 0 ? `<div class="panel">${window.App.emptyState("book", "No homework has been assigned yet.")}</div>` : list.map((hw) => {
          const due = dueBadge(hw.dueDate);
          return `
            <div class="panel panel-pad" style="display:flex;flex-direction:column;gap:8px">
              <div style="display:flex;align-items:center;gap:10px">
                <span class="glyph-box brand mono" style="font-size:10px;font-weight:700">${esc(subjectCode(hw.subject))}</span>
                <div style="flex:1;min-width:0">
                  <div class="t-strong">${esc(hw.title)}</div>
                  <div class="t-caption">${esc(hw.subject)} · Assigned ${fmtDate(hw.assignedDate)}</div>
                </div>
                <span class="tag ${due.overdue ? "bad" : "warn"}">${esc(due.label)}</span>
              </div>
              ${hw.description ? `<div class="t-sub" style="color:var(--ink-2)">${esc(hw.description)}</div>` : ""}
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  /* ------------------------------------------------------ Parent Hall Ticket */
  function renderParentHallTicket() {
    const { store, icon, esc } = window.App;
    const { child } = getSelectedChild();
    const exams = store.data.exams.filter((e) => e.className === child.class && e.status === "published");

    return `
      ${renderChildSwitcher()}
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-display">Hall Ticket</div>
          <div class="t-sub">${esc(child.studentName)} · Published exam schedules</div>
        </div>

        ${exams.length === 0 ? `<div class="panel">${window.App.emptyState("ticket", "No published exams for this class yet.")}</div>` : exams.map((ex) => {
          const open = store.ui.expandedParentExamId === ex.id;
          return `
            <div class="panel">
              <button type="button" class="row-item" style="border-bottom:${open ? "1px solid var(--border)" : "none"}" data-action="toggle-parent-exam" data-id="${ex.id}">
                <span class="glyph-box brand">${icon("ticket", 17)}</span>
                <div class="row-body">
                  <div style="display:flex;align-items:center;gap:6px"><span class="tag brand">${esc(ex.examType.toUpperCase())}</span><span class="t-caption mono">${esc(ex.startDate)}</span></div>
                  <div class="row-title" style="margin-top:3px">${esc(ex.name)}</div>
                  <div class="row-sub">Class ${esc(ex.className)} · ${ex.timetable.length} papers</div>
                </div>
                <span class="row-chev">${icon("chevronRight", 18)}</span>
              </button>
              ${open ? `
                <div class="panel-pad" style="background:var(--bg);display:flex;flex-direction:column;gap:10px">
                  <div class="panel panel-pad" style="display:flex;flex-direction:column;gap:8px">
                    <div class="t-strong">${esc(child.studentName)} <span class="mono t-sub">(${esc(child.admissionNumber)})</span></div>
                    ${ex.timetable.map((p) => `
                      <div style="display:flex;justify-content:space-between;font-size:12px;border-top:1px solid var(--border);padding-top:6px">
                        <span class="t-strong">${esc(p.subject)}</span>
                        <span class="mono t-sub">${esc(p.date)} · ${esc(p.time)}</span>
                      </div>
                    `).join("")}
                    ${(ex.instructions || []).length > 0 ? `
                      <div style="border-top:1px solid var(--border);padding-top:8px;display:flex;flex-direction:column;gap:4px">
                        <div class="t-overline">General Instructions</div>
                        ${ex.instructions.map((line) => `<div class="t-caption">• ${esc(line)}</div>`).join("")}
                      </div>
                    ` : ""}
                  </div>
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  /* --------------------------------------------------------- Parent Messages */
  function renderParentMessages() {
    const { store, icon, esc, fmtDate, secHead } = window.App;
    const notices = store.data.notices;

    return `
      ${renderChildSwitcher()}
      <div class="screen-pad screen-enter" style="padding-bottom:72px">
        <div>
          <div class="t-display">Messages</div>
          <div class="t-sub">School announcements inbox & direct enquiry</div>
        </div>

        <div>
          ${secHead("SCHOOL INBOX")}
          <div class="panel">
            ${notices.length === 0 ? window.App.emptyState("mail", "No school messages yet.") : notices.map((n) => `
              <div class="row-item" style="align-items:flex-start">
                <span class="avatar">SA</span>
                <div class="row-body">
                  <div style="display:flex;justify-content:space-between;gap:8px">
                    <div class="row-title">${esc(n.title)}</div>
                    <span class="t-caption mono">${fmtDate(n.createdAt)}</span>
                  </div>
                  <div class="row-sub" style="margin-top:4px">${esc(n.body)}</div>
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
      <button type="button" class="fab-btn" id="parent-compose-fab" aria-label="Message the school">
        ${icon("edit", 16)} Message School
      </button>
    `;
  }

  /* ---------------------------------------------------------- Parent Profile */
  function renderParentProfile() {
    const { store, icon, esc, fmtMoney, fmtDate, initials, secHead } = window.App;
    const { linked, child } = getSelectedChild();
    const user = store.session.user;
    const prefs = store.data.parent.pushPrefs;
    const recent = store.data.payments.filter((p) => p.studentId === child.id).slice(0, 3);
    const prefRows = [
      ["fees", "Fee reminders", "Due dates and receipts"],
      ["attendance", "Attendance", "Absence alerts for your child"],
      ["homework", "Homework", "New homework assigned"],
      ["notices", "Notices", "School announcements"],
      ["exams", "Exam results", "Published results"]
    ];

    return `
      ${renderChildSwitcher()}
      <div class="screen-pad screen-enter">
        <div class="panel panel-pad" style="display:flex;align-items:center;gap:12px">
          <span class="avatar lg solid">${esc(initials(user.displayName))}</span>
          <div style="flex:1;min-width:0">
            <div class="t-h2">${esc(user.displayName)}</div>
            <div class="t-sub">Parent of ${esc(child.studentName)} · Class ${esc(child.class)}${esc(child.section)}</div>
            <div class="t-caption">${esc(user.email)}</div>
          </div>
        </div>

        ${linked.length > 1 ? `
          <div>
            ${secHead("MY CHILDREN")}
            <div class="panel">
              ${linked.map((c) => `
                <button type="button" class="row-item" data-action="select-child" data-id="${c.id}">
                  <span class="avatar">${esc(initials(c.studentName))}</span>
                  <div class="row-body"><div class="row-title">${esc(c.studentName)}</div><div class="row-sub">Class ${esc(c.class)}${esc(c.section)} · <span class="mono">${esc(c.admissionNumber)}</span></div></div>
                  ${c.id === child.id ? `<span class="tag ok">Active</span>` : ""}
                </button>
              `).join("")}
            </div>
          </div>
        ` : ""}

        <div>
          ${secHead("FEE RECEIPTS")}
          <div class="panel">
            ${recent.map((p) => `
              <div class="row-item">
                <span class="glyph-box ok">${icon("check", 15)}</span>
                <div class="row-body"><div class="row-title mono">${fmtMoney(p.amountPaid)} · ${esc(p.paymentMethod)}</div><div class="row-sub">${fmtDate(p.createdAt)} · ${esc(p.receiptNumber)}</div></div>
              </div>
            `).join("")}
            ${child.totalFeesDue > 0 ? `
              <div class="row-item">
                <span class="glyph-box warn">${icon("clock", 15)}</span>
                <div class="row-body"><div class="row-title mono">${fmtMoney(child.totalFeesDue)} outstanding</div><div class="row-sub">Pay at the school office or web portal</div></div>
              </div>
            ` : ""}
          </div>
        </div>

        <div>
          ${secHead("MESSAGE SETTINGS")}
          <div class="panel">
            ${prefRows.map(([key, title, sub]) => `
              <div class="row-item">
                <div class="row-body"><div class="row-title">${title}</div><div class="row-sub">${sub}</div></div>
                <button type="button" class="switch ${prefs[key] ? "on" : ""}" data-push-pref="${key}" aria-label="${title}"></button>
              </div>
            `).join("")}
          </div>
        </div>

        <div>
          ${secHead("MORE")}
          <div class="panel">
            <button type="button" class="row-item" data-action="open-website" data-path="/portal/downloads" data-label="Documents & receipts">
              <span class="glyph-box brand">${icon("ledger", 16)}</span>
              <div class="row-body"><div class="row-title">Documents & receipts</div><div class="row-sub">Opens the website in your browser</div></div>
              <span class="row-chev">${icon("chevronRight", 18)}</span>
            </button>
            <button type="button" class="row-item" data-action="nav" data-route="/support">
              <span class="glyph-box brand">${icon("help", 16)}</span>
              <div class="row-body"><div class="row-title">Help & support</div></div>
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

  function bindParentEvents(root) {
    const { store } = window.App;
    const payNow = root.querySelector("#parent-pay-now-btn");
    if (payNow) {
      payNow.addEventListener("click", () => window.App.showToast("Please pay at the school office or web portal."));
    }
    root.querySelectorAll("[data-parent-share-receipt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-parent-share-receipt");
        const p = store.data.payments.find((x) => x.id === id);
        if (!p) return;
        window.App.openBottomSheet({
          title: `Receipt ${p.receiptNumber}`,
          bodyHtml: `
            <div style="background:var(--surface-2);padding:12px;border-radius:10px;font-family:var(--font-mono);font-size:11.5px;line-height:1.55">
              ${window.App.esc(store.data.school.name)}<br/>
              Receipt: <strong>${window.App.esc(p.receiptNumber)}</strong><br/>
              Student: ${window.App.esc(p.studentName)} (${window.App.esc(p.admissionNo)})<br/>
              Amount: <strong>${window.App.fmtMoney(p.amountPaid)}</strong> (${window.App.esc(p.paymentMethod)})<br/>
              Date: ${window.App.esc(p.createdAt)}
            </div>
          `,
          primaryLabel: "Share Receipt",
          onPrimary: () => {
            window.App.closeModal();
            window.App.showToast(`Receipt ${p.receiptNumber} shared`);
          }
        });
      });
    });

    const shiftM = (delta) => {
      const [y, m] = store.data.parent.attendanceMonth.split("-").map(Number);
      const d = new Date(y, m - 1 + delta, 1);
      store.data.parent.attendanceMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      window.App.emit();
    };
    const prevM = root.querySelector("#pa-prev-month");
    const nextM = root.querySelector("#pa-next-month");
    if (prevM) prevM.addEventListener("click", () => shiftM(-1));
    if (nextM) nextM.addEventListener("click", () => shiftM(1));

    const fab = root.querySelector("#parent-compose-fab");
    if (fab) {
      fab.addEventListener("click", () => {
        const { child } = getSelectedChild();
        window.App.openBottomSheet({
          title: "Message the school",
          bodyHtml: `
            <div class="t-sub">About <strong>${window.App.esc(child.studentName)}</strong> · Class ${window.App.esc(child.class)} — goes to the school office and class teacher.</div>
            <div class="field-group"><label class="field-label">Message *</label><div class="input-box"><textarea id="parent-msg-body" placeholder="Type your message…"></textarea></div></div>
          `,
          primaryLabel: "Send message",
          onPrimary: () => {
            const body = document.getElementById("parent-msg-body").value.trim();
            if (!body) {
              window.App.showToast("Please type a message first.");
              return;
            }
            window.App.closeModal();
            window.App.showToast("Message sent to the school ✓");
          }
        });
      });
    }

    root.querySelectorAll("[data-push-pref]").forEach((sw) => {
      sw.addEventListener("click", () => {
        const key = sw.getAttribute("data-push-pref");
        store.data.parent.pushPrefs[key] = !store.data.parent.pushPrefs[key];
        window.App.showToast("Notification preference saved");
        window.App.emit();
      });
    });
  }

  window.App.screens = window.App.screens || {};
  window.App.screens.parent = {
    renderParentHome,
    renderParentFees,
    renderParentAttendance,
    renderParentHomework,
    renderParentHallTicket,
    renderParentMessages,
    renderParentProfile,
    bindParentEvents
  };
})();
