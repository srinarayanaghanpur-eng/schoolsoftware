/* ==========================================================================
   Teacher Workspace Screens (Home, Attendance, Academics, Homework, Tasks, History, Inbox, Exams Stub, Face Kiosk, Profile)
   ========================================================================== */
(function () {
  window.App = window.App || {};

  let hwForm = { subject: "Mathematics", className: "10", section: "A", title: "", description: "", dueDate: "" };
  let facePhase = "scanning"; // "scanning" | "liveness_done" | "recognized" | "success"
  let faceBlink = false;
  let faceTurn = false;
  let faceAutoMode = true;
  let facePunchMode = "smart"; // "smart" | "checkin" | "checkout"
  let faceSuccessMsg = "";

  function getTeacherProfile() {
    return window.App.store.data.staffDirectory.teachers[0];
  }

  /* ------------------------------------------------------------ Teacher Home */
  function renderTeacherHome() {
    const { store, icon, esc, fmtDate, fmtTime, greeting, dateLabel, secHead, metricStrip } = window.App;
    const tchr = getTeacherProfile();
    const sum = window.App.computeTeacherSummary();
    const openTasks = store.data.tasks.filter((t) => t.teacherId === tchr.id && t.status === "assigned").slice(0, 2);
    const todayKey = sum.todayKey;
    const nextHol = store.data.holidays.filter((h) => h.date >= todayKey).sort((a, b) => a.date.localeCompare(b.date))[0];

    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:12px">
          <div>
            <div class="t-sub">${esc(greeting())} · ${esc(dateLabel())}</div>
            <div class="t-display">${esc(tchr.fullName)}</div>
          </div>
          <span class="tag brand">${esc(tchr.subject)}</span>
        </div>

        ${sum.checkedIn ? `
          <div class="panel panel-pad" style="background:var(--ok-bg);border-color:transparent;display:flex;align-items:center;gap:12px">
            <span class="glyph-box" style="background:var(--surface);color:var(--ok)">${icon("check", 18)}</span>
            <div style="flex:1;min-width:0">
              <div class="t-strong" style="color:var(--ok)">Checked in · ${fmtTime(sum.today.checkInTime)}</div>
              <div class="t-sub" style="color:var(--ok)">Active campus shift today</div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-action="nav" data-route="/teacher/attendance">Check out</button>
          </div>
        ` : `
          <div class="ledger-hero">
            <div class="ledger-hero-top">
              <div>
                <div class="ledger-eyebrow">${sum.checkedOut ? "Shift Status" : "Daily Check-In"}</div>
                <div class="t-h2" style="color:var(--ledger-ink);margin-top:4px">${sum.checkedOut ? "Day complete" : "You haven't checked in"}</div>
                <div class="ledger-sub">${sum.checkedOut ? `Checked out at ${fmtTime(sum.today.checkOutTime)}` : "Location is verified before attendance is saved"}</div>
              </div>
              <button type="button" class="ledger-btn solid" data-action="nav" data-route="/teacher/attendance">
                ${sum.checkedOut ? "View" : "Check in"}
              </button>
            </div>
          </div>
        `}

        ${metricStrip([
          { value: `${sum.percentage}%`, label: "Attendance", tone: "brand" },
          { value: sum.present, label: "Present Days", tone: "ok" },
          { value: sum.late, label: "Late Marks", tone: sum.late > 0 ? "warn" : "" }
        ])}

        <div>
          ${secHead("TODAY'S CLASSES", `<button type="button" class="sec-link" data-action="nav" data-route="/teacher/academics">Timetable ${icon("chevronRight", 13)}</button>`)}
          <div class="panel">${window.App.emptyState("calendar", "Your timetable will appear here once the school publishes it.")}</div>
        </div>

        <div>
          ${secHead("TASKS", `<button type="button" class="sec-link" data-action="nav" data-route="/teacher/tasks">View all ${icon("chevronRight", 13)}</button>`)}
          <div class="panel">
            ${openTasks.length === 0 ? window.App.emptyState("checkSquare", "No tasks assigned to you right now.") : openTasks.map((tk) => `
              <button type="button" class="row-item" data-action="nav" data-route="/teacher/tasks">
                <span class="glyph-box warn">${icon("clipboard", 16)}</span>
                <div class="row-body">
                  <div class="row-title truncate">${esc(tk.title)}</div>
                  <div class="row-sub">${tk.dueDate ? `Due ${esc(tk.dueDate)}` : "No due date"}</div>
                </div>
                <span class="row-chev">${icon("chevronRight", 18)}</span>
              </button>
            `).join("")}
          </div>
        </div>

        <div>
          ${secHead("QUICK ACTIONS")}
          <div class="action-matrix">
            <button type="button" class="action-cell" data-action="nav" data-route="/teacher/attendance">
              <span class="glyph-box ok">${icon("gps", 17)}</span>
              <div><div class="t-strong">Attendance</div><div class="t-caption">Check in / out</div></div>
            </button>
            <button type="button" class="action-cell" data-action="nav" data-route="/teacher/homework">
              <span class="glyph-box warn">${icon("book", 17)}</span>
              <div><div class="t-strong">Post Homework</div><div class="t-caption">Notify parents</div></div>
            </button>
            <button type="button" class="action-cell" data-action="nav" data-route="/teacher/tasks">
              <span class="glyph-box brand">${icon("checkSquare", 17)}</span>
              <div><div class="t-strong">Tasks</div><div class="t-caption">From Principal</div></div>
            </button>
            <button type="button" class="action-cell" data-action="nav" data-route="/teacher/inbox">
              <span class="glyph-box info">${icon("mail", 17)}</span>
              <div><div class="t-strong">Inbox</div><div class="t-caption">Office notices</div></div>
            </button>
          </div>
        </div>

        <div>
          ${secHead("NOTICES & EVENTS")}
          <div class="panel">
            ${nextHol ? `
              <div class="row-item">
                <span class="glyph-box bad">${icon("megaphone", 16)}</span>
                <div class="row-body"><div class="row-title">${esc(nextHol.title)}</div><div class="row-sub">${fmtDate(nextHol.date)}</div></div>
              </div>
            ` : `<div class="panel-pad t-sub">No notices right now.</div>`}
            <button type="button" class="row-item" data-action="nav" data-route="/teacher/academics">
              <span class="glyph-box brand">${icon("calendar", 16)}</span>
              <div class="row-body"><div class="row-title">View full school calendar</div><div class="row-sub">Holidays, exams and events</div></div>
              <span class="row-chev">${icon("chevronRight", 18)}</span>
            </button>
          </div>
        </div>

        <button type="button" class="btn btn-secondary btn-block" data-action="nav" data-route="/teacher/history">
          ${icon("clock", 15)} View full attendance history
        </button>
      </div>
    `;
  }

  /* ------------------------------------------------------ Teacher Attendance */
  function renderTeacherAttendance() {
    const { store, icon, esc, fmtTime, secHead, metricStrip, renderProgressRing, renderMonthCalendar } = window.App;
    const sum = window.App.computeTeacherSummary();
    const ta = store.data.teacherAttendance;

    const proxMap = {
      ok: { cls: "ok", icon: "mapPin", text: "You're at campus (within 150m geofence)", pct: 92, can: true },
      near: { cls: "warn", icon: "gps", text: "You're about 200 m from campus", pct: 45, can: false },
      far: { cls: "bad", icon: "gps", text: "You're outside campus. Go to the school to check in.", pct: 0, can: false },
      weak: { cls: "warn", icon: "gps", text: "Weak GPS signal. Move to an open area and tap Refresh location.", pct: 20, can: false },
      denied: { cls: "bad", icon: "alert", text: "Location permission is off, so attendance can't be marked.", pct: 0, can: false }
    };
    const pState = ta.bypassGps
      ? { cls: "ok", icon: "shield", text: "Location and time checks are temporarily off. You can mark attendance any time.", pct: 100, can: true }
      : proxMap[ta.gpsSim] || proxMap.ok;

    const canCheckIn = pState.can && !sum.checkedIn && !sum.checkedOut;

    return `
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-display">Attendance</div>
          <div class="t-sub">GPS campus verification & monthly log</div>
        </div>

        <div class="panel ring-panel">
          ${renderProgressRing(sum.percentage, fmtTime(sum.today?.checkInTime), sum.checkedIn ? "Checked in" : sum.checkedOut ? "Completed" : "Not marked")}
          <div style="flex:1;display:flex;flex-direction:column;gap:8px">
            <div style="display:flex;justify-content:space-between"><span class="t-sub">Check in</span><span class="mono t-strong">${fmtTime(sum.today?.checkInTime)}</span></div>
            <div style="display:flex;justify-content:space-between"><span class="t-sub">Check out</span><span class="mono t-strong">${fmtTime(sum.today?.checkOutTime)}</span></div>
            <div style="display:flex;justify-content:space-between"><span class="t-sub">Month rate</span><span class="mono t-strong" style="color:var(--brand)">${sum.percentage}%</span></div>
          </div>
        </div>

        <div class="notice-banner ${pState.cls}">
          ${icon(pState.icon, 17)}
          <div style="flex:1">
            <div style="font-weight:600">${esc(pState.text)}</div>
            ${!ta.bypassGps && (ta.gpsSim === "ok" || ta.gpsSim === "near") ? `
              <div class="meter-track" style="margin-top:8px;background:rgba(0,0,0,0.08)">
                <div class="meter-fill ${pState.cls}" style="width:${pState.pct}%"></div>
              </div>
            ` : ""}
          </div>
          ${ta.gpsSim === "denied" && !ta.bypassGps ? `<button type="button" class="btn btn-secondary btn-sm" id="tch-open-settings">Settings</button>` : ""}
        </div>

        ${ta.pendingOffline > 0 ? `
          <div class="notice-banner warn">
            ${icon("wifiOff", 16)}
            <span style="flex:1">${ta.pendingOffline} attempt(s) pending sync</span>
            <button type="button" class="btn btn-secondary btn-sm" id="tch-retry-sync">Retry now</button>
          </div>
        ` : ""}

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <button type="button" class="btn btn-primary" id="tch-checkin-btn" ${canCheckIn ? "" : "disabled"}>
            ${icon("checkCircle", 16)} Check in
          </button>
          <button type="button" class="btn btn-secondary" id="tch-checkout-btn" ${sum.checkedIn ? "" : "disabled"}>
            ${icon("logout", 16)} Check out
          </button>
        </div>

        ${!ta.bypassGps ? `
          <button type="button" class="btn btn-secondary btn-block" id="tch-refresh-loc-btn">
            ${icon("gps", 15)} Refresh location
          </button>
        ` : ""}

        ${metricStrip([
          { value: sum.present, label: "Present", tone: "ok" },
          { value: sum.absent, label: "Absent", tone: "bad" },
          { value: sum.cl + sum.late, label: "Leave / Late", tone: "warn" }
        ])}

        <div>
          ${secHead("THIS MONTH")}
          <div class="panel panel-pad">${renderMonthCalendar(ta.records)}</div>
        </div>

        <div>
          ${secHead("PROTOTYPE SIMULATION CONTROLS")}
          <div class="panel panel-pad" style="display:flex;flex-direction:column;gap:10px">
            <div class="t-caption">Test GPS geofence states, selfie policy & unlinked Face Kiosk screen:</div>
            <div class="chip-strip">
              ${[["ok", "On Campus"], ["near", "~200m"], ["far", "Outside"], ["weak", "Weak GPS"], ["denied", "Denied"]].map(([k, lbl]) => `
                <button type="button" class="chip ${ta.gpsSim === k && !ta.bypassGps ? "active" : ""}" data-gps-sim="${k}">${lbl}</button>
              `).join("")}
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between">
              <span class="t-strong">Require Attendance Selfie</span>
              <button type="button" class="switch ${ta.requireSelfie ? "on" : ""}" id="tch-selfie-sw" aria-label="Toggle require selfie"></button>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between">
              <span class="t-strong">GPS & Time Bypass Flag</span>
              <button type="button" class="switch ${ta.bypassGps ? "on" : ""}" id="tch-bypass-sw" aria-label="Toggle GPS bypass"></button>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-action="nav" data-route="/teacher/face">
              ${icon("face", 15)} Open Face Kiosk Screen (Unlinked Route)
            </button>
          </div>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------- Teacher Academics */
  function renderTeacherAcademics() {
    const { store, icon, esc, fmtDate, secHead, meterRow } = window.App;
    const tchr = getTeacherProfile();
    const sum = window.App.computeTeacherSummary();
    const todayKey = sum.todayKey;
    const upcoming = store.data.holidays.filter((h) => h.date >= todayKey).sort((a, b) => a.date.localeCompare(b.date));

    return `
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-display">Academics</div>
          <div class="t-sub">Assignment, homework, exam timetables & school calendar</div>
        </div>

        <div>
          ${secHead("MY ASSIGNMENT")}
          <div class="panel">
            <div class="row-item"><span class="glyph-box brand">${icon("school", 16)}</span><div class="row-body"><div class="row-title">${esc(tchr.subject)}</div><div class="row-sub">Employee ${esc(tchr.employeeId)}</div></div></div>
            <div class="row-item"><span class="glyph-box">${icon("clipboard", 16)}</span><div class="row-body"><div class="row-title">${esc(tchr.employmentType.replace(/_/g, " "))}</div><div class="row-sub">Employment type</div></div></div>
          </div>
        </div>

        <div class="panel panel-pad" style="display:flex;flex-direction:column;gap:12px">
          <div class="t-overline">THIS MONTH</div>
          ${meterRow("Attendance", sum.percentage, `${sum.percentage}%`, sum.percentage >= 90 ? "ok" : "warn")}
          ${meterRow("Days recorded", sum.total === 0 ? 0 : (sum.present / sum.total) * 100, `${sum.present} / ${sum.total}`)}
        </div>

        <div>
          ${secHead("CLASSROOM ACTIONS")}
          <div class="panel">
            <button type="button" class="row-item" data-action="nav" data-route="/teacher/homework">
              <span class="glyph-box brand">${icon("book", 16)}</span>
              <div class="row-body"><div class="row-title">Post homework</div><div class="row-sub">Parents are notified automatically</div></div>
              <span class="row-chev">${icon("chevronRight", 18)}</span>
            </button>
            <button type="button" class="row-item" data-action="nav" data-route="/teacher/exams">
              <span class="glyph-box brand">${icon("school", 16)}</span>
              <div class="row-body"><div class="row-title">View exam timetables</div><div class="row-sub">Schedules and hall tickets per exam</div></div>
              <span class="row-chev">${icon("chevronRight", 18)}</span>
            </button>
          </div>
        </div>

        <div>
          ${secHead("TODAY'S TIMETABLE (BACKLOG)")}
          <div class="panel">${window.App.emptyState("calendar", "Your timetable will appear here once the school publishes it.")}</div>
        </div>

        <div>
          ${secHead("SYLLABUS PROGRESS (BACKLOG)")}
          <div class="panel">${window.App.emptyState("book", "Syllabus tracking arrives with the next school release.")}</div>
        </div>

        <div>
          ${secHead("HOMEWORK TO REVIEW (BACKLOG)")}
          <div class="panel">${window.App.emptyState("clipboard", "Homework awaiting review will appear here.")}</div>
        </div>

        <div>
          ${secHead("SCHOOL CALENDAR")}
          <div class="panel">
            ${upcoming.length === 0 ? `<div class="panel-pad t-sub">No holidays scheduled in the coming weeks.</div>` : upcoming.map((h) => `
              <div class="row-item">
                <span class="glyph-box ${h.type === "public" ? "bad" : h.type === "exam" ? "warn" : "brand"}">${icon("calendar", 16)}</span>
                <div class="row-body"><div class="row-title">${esc(h.title)}</div><div class="row-sub">${fmtDate(h.date)} · ${esc(h.type.replace(/_/g, " "))}</div></div>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* -------------------------------------------------------- Teacher Homework */
  function renderTeacherHomework() {
    const { store, icon, esc, secHead } = window.App;
    const classes = ["Nur", "LKG", "UKG", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
    const sections = ["A", "B", "C", "D", "E"];
    if (!hwForm.dueDate) {
      const tom = new Date();
      tom.setDate(tom.getDate() + 1);
      hwForm.dueDate = tom.toISOString().slice(0, 10);
    }

    return `
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-display">Homework</div>
          <div class="t-sub">Academic year ${esc(store.data.school.academicYear)} · Parents are notified automatically</div>
        </div>

        <form class="panel panel-pad" id="post-hw-form" style="display:flex;flex-direction:column;gap:11px">
          <div class="t-overline">POST HOMEWORK</div>
          <div class="field-group"><label class="field-label">Subject *</label><div class="input-box"><input id="hw-subj" value="${esc(hwForm.subject)}" placeholder="Subject" /></div></div>
          <div class="field-group">
            <label class="field-label">Class *</label>
            <div class="chip-strip">
              ${classes.map((c) => `<button type="button" class="chip ${hwForm.className === c ? "active" : ""}" data-hw-cls="${c}">${c}</button>`).join("")}
            </div>
          </div>
          <div class="field-group">
            <label class="field-label">Section (Optional)</label>
            <div class="chip-strip">
              ${sections.map((s) => `<button type="button" class="chip ${hwForm.section === s ? "active" : ""}" data-hw-sec="${s}">${s}</button>`).join("")}
            </div>
          </div>
          <div class="field-group"><label class="field-label">Title *</label><div class="input-box"><input id="hw-title" value="${esc(hwForm.title)}" placeholder="E.g. Exercise 4.2, Q1–Q10" /></div></div>
          <div class="field-group"><label class="field-label">Description *</label><div class="input-box"><textarea id="hw-desc" placeholder="Homework instructions">${esc(hwForm.description)}</textarea></div></div>
          <div class="field-group"><label class="field-label">Due Date (YYYY-MM-DD) *</label><div class="input-box"><input id="hw-due" value="${esc(hwForm.dueDate)}" placeholder="YYYY-MM-DD" /></div></div>
          <button type="submit" class="btn btn-primary btn-block">${icon("send", 15)} Post homework</button>
        </form>

        <div>
          ${secHead("RECENTLY POSTED")}
          <div class="panel">
            ${store.data.homework.map((hw) => `
              <div class="row-item">
                <span class="glyph-box brand">${icon("book", 16)}</span>
                <div class="row-body">
                  <div class="row-title">${esc(hw.title)}</div>
                  <div class="row-sub">${esc(hw.subject)} · Class ${esc(hw.className)}${esc(hw.section || "")} · Due ${esc(hw.dueDate)}</div>
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* ----------------------------------------------------------- Teacher Tasks */
  function renderTeacherTasks() {
    const { store, icon, esc } = window.App;
    const tchr = getTeacherProfile();
    const myTasks = store.data.tasks.filter((t) => t.teacherId === tchr.id);
    const open = myTasks.filter((t) => t.status === "assigned");
    const done = myTasks.filter((t) => t.status !== "assigned");

    return `
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-display">Tasks</div>
          <div class="t-sub">${open.length} task${open.length === 1 ? "" : "s"} to do${done.length > 0 ? ` · ${done.length} done` : ""}</div>
        </div>

        <div class="panel">
          ${myTasks.length === 0 ? window.App.emptyState("checkSquare", "No tasks assigned to you.") : myTasks.map((tk) => {
            const isDone = tk.status !== "assigned";
            return `
              <div class="row-item">
                <span class="glyph-box ${isDone ? "ok" : "warn"}">${icon(isDone ? "checkCircle" : "clipboard", 16)}</span>
                <div class="row-body">
                  <div class="row-title">${esc(tk.title)}</div>
                  <div class="row-sub">${esc(tk.description || "No details")}${tk.dueDate ? ` · Due ${esc(tk.dueDate)}` : ""}</div>
                </div>
                ${!isDone
                  ? `<button type="button" class="btn btn-primary btn-sm" data-action="teacher-done-task" data-id="${tk.id}">${icon("check", 13)} Mark done</button>`
                  : `<span class="tag ok">Done</span>`}
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  /* --------------------------------------------------------- Teacher History */
  function renderTeacherHistory() {
    const { store, icon, esc, fmtDate, fmtTime, metricStrip } = window.App;
    const sum = window.App.computeTeacherSummary();
    const filter = store.ui.teacherHistoryFilter;
    const list = store.data.teacherAttendance.records.filter((r) => filter === "All" || r.status === filter.toLowerCase());

    return `
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-display">Attendance History</div>
          <div class="t-sub">Month-to-date biometric & GPS check-in logs</div>
        </div>

        ${metricStrip([
          { value: `${sum.percentage}%`, label: "Month", tone: "brand" },
          { value: sum.present, label: "Present", tone: "ok" },
          { value: sum.late, label: "Late", tone: "warn" },
          { value: sum.absent, label: "Absent", tone: "bad" }
        ], 4)}

        <div class="chip-strip">
          ${["All", "Present", "Late", "Absent"].map((f) => `
            <button type="button" class="chip ${filter === f ? "active" : ""}" data-action="set-tch-history-filter" data-filter="${f}">${f}</button>
          `).join("")}
        </div>

        <div class="panel">
          ${list.length === 0 ? window.App.emptyState("calendar", `No ${filter.toLowerCase()} days in this period.`) : list.map((r) => `
            <div class="row-item">
              <span class="glyph-box ${r.status === "present" ? "ok" : r.status === "late" ? "warn" : "bad"}">${icon(r.status === "absent" ? "close" : r.status === "late" ? "clock" : "check", 15)}</span>
              <div class="row-body">
                <div class="row-title">${fmtDate(r.date)}</div>
                <div class="row-sub">${r.checkInTime ? `${fmtTime(r.checkInTime)} – ${fmtTime(r.checkOutTime)}` : "No check-in recorded"}</div>
              </div>
              <span class="tag ${r.status === "present" ? "ok" : r.status === "late" ? "warn" : "bad"}">${esc(r.status.toUpperCase())}</span>
            </div>
          `).join("")}
        </div>
        <div class="t-caption" style="text-align:center">Corrections are handled by the school office.</div>
      </div>
    `;
  }

  /* ----------------------------------------------------------- Teacher Inbox */
  function renderTeacherInbox() {
    const { store, icon, esc, fmtDate, secHead } = window.App;
    const todayKey = window.App.computeTeacherSummary().todayKey;
    const announcements = store.data.holidays.filter((h) => h.date >= todayKey && h.type === "management_declared");
    const events = store.data.holidays.filter((h) => h.date >= todayKey && h.type !== "management_declared");

    return `
      <div class="screen-pad screen-enter">
        <div>
          <div class="t-display">Messages</div>
          <div class="t-sub">School office announcements & upcoming events</div>
        </div>

        <div>
          ${secHead("FROM THE OFFICE")}
          <div class="panel">
            ${announcements.length === 0 ? window.App.emptyState("mail", "No new announcements. You're all caught up.") : announcements.map((a) => `
              <div class="row-item">
                <span class="avatar">SO</span>
                <div class="row-body"><div class="row-title">${esc(a.title)}</div><div class="row-sub">School office · ${fmtDate(a.date)}</div></div>
              </div>
            `).join("")}
          </div>
        </div>

        <div>
          ${secHead("NOTICES & EVENTS")}
          <div class="panel">
            ${events.length === 0 ? `<div class="panel-pad t-sub">Nothing scheduled right now.</div>` : events.map((ev) => `
              <div class="row-item">
                <span class="glyph-box brand">${icon("megaphone", 16)}</span>
                <div class="row-body"><div class="row-title">${esc(ev.title)}</div><div class="row-sub">${fmtDate(ev.date)}</div></div>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* ----------------------------------------------------------- Teacher Exams */
  function renderTeacherExamsStub() {
    return `
      <div class="screen-pad screen-enter">
        <div class="t-display">Teacher Exams</div>
        <div class="panel panel-pad" style="text-align:center;padding:32px 20px;display:flex;flex-direction:column;gap:8px">
          <div class="t-h2">Teacher Exams</div>
          <div class="t-sub" style="line-height:1.5">
            Timetable view only — create/edit actions are restricted to administrators.
          </div>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------ Teacher Face Kiosk */
  function renderTeacherFace() {
    const { icon } = window.App;
    const tchr = getTeacherProfile();
    const ready = faceAutoMode ? true : (faceBlink && faceTurn);
    const resolvedAutoEvent =
      facePunchMode === "checkin" || facePunchMode === "checkout"
        ? facePunchMode
        : new Date().getHours() >= 13
          ? "checkout"
          : "checkin";

    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <div>
            <div class="t-display" style="font-size:20px">Face Biometric Kiosk</div>
            <div class="t-sub">${faceAutoMode ? "Hands-free Auto Biometric Mode" : "Manual MobileFaceNet check"}</div>
          </div>
          <button type="button" class="tag ${faceAutoMode ? "ok" : ""}" id="face-auto-toggle" style="border:0;cursor:pointer">
            ${faceAutoMode ? "Auto: ON" : "Manual"}
          </button>
        </div>

        <div class="chip-strip">
          ${[
            ["smart", "Smart Auto Punch"],
            ["checkin", "Check-In Only"],
            ["checkout", "Check-Out Only"]
          ].map(([k, lbl]) => `
            <button type="button" class="chip ${facePunchMode === k ? "active" : ""}" data-face-mode="${k}">
              ${lbl}
            </button>
          `).join("")}
        </div>

        <div class="viewfinder">
          <div class="face-oval ${ready || facePhase === "recognized" || facePhase === "success" ? "ready" : ""}"></div>
          <div style="position:absolute;top:12px;background:rgba(15,18,25,0.75);color:#FFF;padding:5px 12px;border-radius:999px;font-size:11.5px;font-weight:600">
            ${facePhase === "recognized" ? `Matched: ${tchr.fullName}` : facePhase === "success" ? faceSuccessMsg : faceAutoMode ? "1 Face Locked · Ready for Auto Punch" : ready ? "Face ready — tap Verify" : "Complete liveness steps below"}
          </div>
        </div>

        <div class="panel panel-pad" style="display:flex;flex-direction:column;gap:12px">
          ${facePhase === "scanning" ? `
            ${faceAutoMode ? `
              <div class="notice-banner ok" style="margin:0">
                ${icon("face", 16)}
                <span>Hands-free lock-on active — detects steady face and records <b>${resolvedAutoEvent === "checkin" ? "Check-In" : "Check-Out"}</b> automatically.</span>
              </div>
              <button type="button" class="btn btn-primary btn-block" id="face-auto-scan-btn">
                ${icon("face", 16)} Simulate Auto Face Lock-On
              </button>
            ` : `
              <div class="t-overline">LIVENESS CHECKS (TAP TO SIMULATE)</div>
              <div style="display:flex;flex-direction:column;gap:8px">
                <button type="button" class="row-item" style="border:1px solid var(--border);border-radius:8px" id="face-sim-blink">
                  <span style="color:${faceBlink ? "var(--ok)" : "var(--faint)"}">${icon("checkCircle", 18)}</span>
                  <span class="row-body t-strong">Blink once</span>
                  <span class="tag ${faceBlink ? "ok" : ""}">${faceBlink ? "Passed" : "Tap"}</span>
                </button>
                <button type="button" class="row-item" style="border:1px solid var(--border);border-radius:8px" id="face-sim-turn">
                  <span style="color:${faceTurn ? "var(--ok)" : "var(--faint)"}">${icon("checkCircle", 18)}</span>
                  <span class="row-body t-strong">Turn head left, then right</span>
                  <span class="tag ${faceTurn ? "ok" : ""}">${faceTurn ? "Passed" : "Tap"}</span>
                </button>
                <div class="row-item" style="border:1px solid var(--border);border-radius:8px">
                  <span style="color:var(--ok)">${icon("checkCircle", 18)}</span>
                  <span class="row-body t-strong">One face in frame</span>
                  <span class="tag ok">Ready</span>
                </div>
              </div>
              <button type="button" class="btn btn-primary btn-block" id="face-verify-btn" ${ready ? "" : "disabled"}>
                ${icon("face", 16)} Verify face
              </button>
            `}
          ` : facePhase === "recognized" ? `
            <div style="display:flex;align-items:center;gap:12px">
              <span class="glyph-box brand" style="width:44px;height:44px">${icon("face", 22)}</span>
              <div style="flex:1"><div class="t-h2">${tchr.fullName}</div><div class="t-sub">Match 94% · ${tchr.employeeId}</div></div>
              <span class="tag ok">Verified</span>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <button type="button" class="btn btn-primary" id="face-ci-btn">Check in</button>
              <button type="button" class="btn btn-ok" id="face-co-btn">Check out</button>
            </div>
          ` : `
            <div class="notice-banner ok">${icon("checkCircle", 17)}<span>${faceSuccessMsg}</span></div>
            <button type="button" class="btn btn-primary btn-block" id="face-reset-btn">Scan next teacher</button>
          `}
        </div>
      </div>
    `;
  }

  /* --------------------------------------------------------- Teacher Profile */
  function renderTeacherProfile() {
    const { store, icon, esc, initials, secHead, metricStrip, meterRow } = window.App;
    const tchr = getTeacherProfile();
    const sum = window.App.computeTeacherSummary();

    return `
      <div class="screen-pad screen-enter">
        <div class="ledger-hero">
          <div style="display:flex;align-items:center;gap:14px">
            <span class="avatar lg" style="background:var(--ledger-surface);color:var(--ledger-ink)">${esc(initials(tchr.fullName))}</span>
            <div style="flex:1;min-width:0">
              <div class="t-h2" style="color:var(--ledger-ink)">${esc(tchr.fullName)}</div>
              <div class="ledger-sub">Teacher · ${esc(tchr.subject)}</div>
              <div class="ledger-sub mono">${esc(tchr.employeeId)}</div>
            </div>
          </div>
        </div>

        ${metricStrip([
          { value: `${sum.percentage}%`, label: "Attendance", tone: "brand" },
          { value: sum.present, label: "Present", tone: "ok" },
          { value: sum.late, label: "Late", tone: "warn" }
        ])}

        <div class="panel panel-pad">
          ${meterRow("This Month Attendance Rate", sum.percentage, `${sum.percentage}%`, sum.percentage >= 90 ? "ok" : "warn")}
        </div>

        <div>
          ${secHead("MY DETAILS")}
          <div class="panel">
            <div class="row-item"><span class="glyph-box brand">${icon("ledger", 16)}</span><div class="row-body"><div class="row-title">Employee ID</div><div class="row-sub mono">${esc(tchr.employeeId)}</div></div></div>
            <div class="row-item"><span class="glyph-box warn">${icon("phone", 16)}</span><div class="row-body"><div class="row-title">Phone</div><div class="row-sub mono">${esc(tchr.phone)}</div></div></div>
            <div class="row-item"><span class="glyph-box ok">${icon("face", 16)}</span><div class="row-body"><div class="row-title">Biometric ID</div><div class="row-sub mono">${esc(tchr.biometricUserId || "Not enrolled")}</div></div></div>
          </div>
        </div>

        <div>
          ${secHead("MORE")}
          <div class="panel">
            <button type="button" class="row-item" data-action="nav" data-route="/teacher/history"><span class="glyph-box brand">${icon("clock", 16)}</span><div class="row-body"><div class="row-title">Attendance history</div></div><span class="row-chev">${icon("chevronRight", 18)}</span></button>
            <button type="button" class="row-item" data-action="nav" data-route="/teacher/tasks"><span class="glyph-box brand">${icon("checkSquare", 16)}</span><div class="row-body"><div class="row-title">My tasks</div><div class="row-sub">Assigned by the principal</div></div><span class="row-chev">${icon("chevronRight", 18)}</span></button>
            <button type="button" class="row-item" data-action="open-website" data-path="/teacher/salary" data-label="Documents & payslips"><span class="glyph-box warn">${icon("ledger", 16)}</span><div class="row-body"><div class="row-title">Documents & payslips</div><div class="row-sub">Opens the website in your browser</div></div><span class="row-chev">${icon("chevronRight", 18)}</span></button>
            <button type="button" class="row-item" data-action="nav" data-route="/support"><span class="glyph-box bad">${icon("help", 16)}</span><div class="row-body"><div class="row-title">Help & support</div></div><span class="row-chev">${icon("chevronRight", 18)}</span></button>
          </div>
        </div>

        <div class="t-caption" style="text-align:center">Your details are managed by the school office.</div>

        <button type="button" class="btn btn-danger btn-block" data-action="confirm-logout">
          ${icon("logout", 16)} Logout from this device
        </button>
      </div>
    `;
  }

  function recordTeacherAttendance(eventType) {
    const { store } = window.App;
    const sum = window.App.computeTeacherSummary();
    const nowIso = new Date().toISOString();
    const existing = store.data.teacherAttendance.records.find((r) => r.date === sum.todayKey);

    if (store.offline) {
      store.data.teacherAttendance.pendingOffline += 1;
      window.App.showToast("No connection — saved offline. Tap Retry now when online.");
      window.App.emit();
      return;
    }

    if (eventType === "checkin") {
      if (existing) {
        existing.status = "checked_in";
        existing.checkInTime = nowIso;
      } else {
        store.data.teacherAttendance.records.unshift({
          date: sum.todayKey,
          status: "checked_in",
          checkInTime: nowIso
        });
      }
      window.App.showToast("Checked in — have a great day!");
    } else {
      if (existing) {
        existing.status = "present";
        existing.checkOutTime = nowIso;
      }
      window.App.showToast("Checked out · see you tomorrow");
    }
    window.App.emit();
  }

  function bindTeacherEvents(root) {
    const { store } = window.App;
    root.querySelectorAll("[data-gps-sim]").forEach((b) => {
      b.addEventListener("click", () => {
        store.data.teacherAttendance.gpsSim = b.getAttribute("data-gps-sim");
        window.App.emit();
      });
    });
    const selfieSw = root.querySelector("#tch-selfie-sw");
    if (selfieSw) {
      selfieSw.addEventListener("click", () => {
        store.data.teacherAttendance.requireSelfie = !store.data.teacherAttendance.requireSelfie;
        window.App.emit();
      });
    }
    const bypassSw = root.querySelector("#tch-bypass-sw");
    if (bypassSw) {
      bypassSw.addEventListener("click", () => {
        store.data.teacherAttendance.bypassGps = !store.data.teacherAttendance.bypassGps;
        window.App.emit();
      });
    }
    const ci = root.querySelector("#tch-checkin-btn");
    if (ci) {
      ci.addEventListener("click", () => {
        if (store.data.teacherAttendance.requireSelfie) {
          window.App.openSelfieModal("checkin", () => recordTeacherAttendance("checkin"));
        } else {
          recordTeacherAttendance("checkin");
        }
      });
    }
    const co = root.querySelector("#tch-checkout-btn");
    if (co) {
      co.addEventListener("click", () => {
        if (store.data.teacherAttendance.requireSelfie) {
          window.App.openSelfieModal("checkout", () => recordTeacherAttendance("checkout"));
        } else {
          recordTeacherAttendance("checkout");
        }
      });
    }
    const refLoc = root.querySelector("#tch-refresh-loc-btn");
    if (refLoc) refLoc.addEventListener("click", () => window.App.showToast("GPS coordinates refreshed"));
    const openSet = root.querySelector("#tch-open-settings");
    if (openSet) openSet.addEventListener("click", () => {
      store.data.teacherAttendance.gpsSim = "ok";
      window.App.showToast("Location permission granted");
      window.App.emit();
    });
    const retrySync = root.querySelector("#tch-retry-sync");
    if (retrySync) {
      retrySync.addEventListener("click", () => {
        if (store.offline) {
          window.App.showToast("Still offline — turn off Offline Mode to sync.");
          return;
        }
        const n = store.data.teacherAttendance.pendingOffline;
        store.data.teacherAttendance.pendingOffline = 0;
        window.App.showToast(`Synced ${n} pending attempt(s).`);
        window.App.emit();
      });
    }

    // Homework form
    const hwFormEl = root.querySelector("#post-hw-form");
    if (hwFormEl) {
      root.querySelector("#hw-subj").addEventListener("input", (e) => { hwForm.subject = e.target.value; });
      root.querySelector("#hw-title").addEventListener("input", (e) => { hwForm.title = e.target.value; });
      root.querySelector("#hw-desc").addEventListener("input", (e) => { hwForm.description = e.target.value; });
      root.querySelector("#hw-due").addEventListener("input", (e) => { hwForm.dueDate = e.target.value; });
      root.querySelectorAll("[data-hw-cls]").forEach((b) => {
        b.addEventListener("click", () => { hwForm.className = b.getAttribute("data-hw-cls"); window.App.render(); });
      });
      root.querySelectorAll("[data-hw-sec]").forEach((b) => {
        b.addEventListener("click", () => {
          const sec = b.getAttribute("data-hw-sec");
          hwForm.section = hwForm.section === sec ? "" : sec;
          window.App.render();
        });
      });
      hwFormEl.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!hwForm.subject.trim() || !hwForm.className || !hwForm.title.trim() || !hwForm.description.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(hwForm.dueDate.trim())) {
          window.App.showToast("Fill class, subject, title, description and due date (YYYY-MM-DD).");
          return;
        }
        store.data.homework.unshift({
          id: "hw_" + Date.now(),
          title: hwForm.title.trim(),
          description: hwForm.description.trim(),
          subject: hwForm.subject.trim(),
          className: hwForm.className,
          section: hwForm.section,
          assignedDate: new Date().toISOString().slice(0, 10),
          dueDate: hwForm.dueDate.trim()
        });
        hwForm.title = "";
        hwForm.description = "";
        window.App.showToast("Homework posted · Parents notified.");
        window.App.emit();
      });
    }

    // Face kiosk bindings
    const autoToggle = root.querySelector("#face-auto-toggle");
    if (autoToggle) {
      autoToggle.addEventListener("click", () => { faceAutoMode = !faceAutoMode; facePhase = "scanning"; window.App.render(); });
    }
    root.querySelectorAll("[data-face-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        facePunchMode = btn.getAttribute("data-face-mode");
        window.App.render();
      });
    });
    const autoScanBtn = root.querySelector("#face-auto-scan-btn");
    if (autoScanBtn) {
      autoScanBtn.addEventListener("click", () => {
        const ev =
          facePunchMode === "checkin" || facePunchMode === "checkout"
            ? facePunchMode
            : new Date().getHours() >= 13
              ? "checkout"
              : "checkin";
        recordTeacherAttendance(ev);
        facePhase = "success";
        faceSuccessMsg = `Auto ${ev === "checkin" ? "Checked in" : "Checked out"} — ${getTeacherProfile().fullName} (95%)`;
        window.App.showToast(faceSuccessMsg);
        window.App.render();
      });
    }
    const simB = root.querySelector("#face-sim-blink");
    const simT = root.querySelector("#face-sim-turn");
    const verBtn = root.querySelector("#face-verify-btn");
    const ciBtn = root.querySelector("#face-ci-btn");
    const coBtn = root.querySelector("#face-co-btn");
    const rstBtn = root.querySelector("#face-reset-btn");
    if (simB) simB.addEventListener("click", () => { faceBlink = !faceBlink; window.App.render(); });
    if (simT) simT.addEventListener("click", () => { faceTurn = !faceTurn; window.App.render(); });
    if (verBtn) verBtn.addEventListener("click", () => { facePhase = "recognized"; window.App.render(); });
    if (ciBtn) ciBtn.addEventListener("click", () => {
      recordTeacherAttendance("checkin");
      facePhase = "success";
      faceSuccessMsg = `Checked in — ${getTeacherProfile().fullName}`;
      window.App.render();
    });
    if (coBtn) coBtn.addEventListener("click", () => {
      recordTeacherAttendance("checkout");
      facePhase = "success";
      faceSuccessMsg = `Checked out — ${getTeacherProfile().fullName}`;
      window.App.render();
    });
    if (rstBtn) rstBtn.addEventListener("click", () => {
      facePhase = "scanning"; faceBlink = false; faceTurn = false; faceSuccessMsg = "";
      window.App.render();
    });
  }

  window.App.screens = window.App.screens || {};
  window.App.screens.teacher = {
    renderTeacherHome,
    renderTeacherAttendance,
    renderTeacherAcademics,
    renderTeacherHomework,
    renderTeacherTasks,
    renderTeacherHistory,
    renderTeacherInbox,
    renderTeacherExamsStub,
    renderTeacherFace,
    renderTeacherProfile,
    bindTeacherEvents
  };
})();
