/* ==========================================================================
   NarayanaOS Mobile ERP — Application Bootstrap, Event Delegation & Workbench
   ========================================================================== */
(function () {
  window.App = window.App || {};

  function renderWorkbench() {
    const { store, esc, icon } = window.App;
    const activeRole = store.session.authenticated ? store.session.role : "logged_out";
    const roles = [
      { role: "super_admin", label: "Super Admin", id: "SUPER01" },
      { role: "admin", label: "Admin", id: "ADM001" },
      { role: "principal", label: "Principal", id: "PRN001" },
      { role: "accountant", label: "Accountant", id: "ACC001" },
      { role: "teacher", label: "Teacher", id: "TCH104" },
      { role: "parent", label: "Parent", id: "PAR201" },
      { role: "driver", label: "Driver", id: "DRV012" },
      { role: "settings_manager", label: "Settings Mgr", id: "SET001" }
    ];
    const quickRoutes = window.App.getQuickRoutesForRole(store.session.authenticated ? store.session.role : null);

    const rail = document.getElementById("wb-rail");
    if (rail) {
      rail.innerHTML = `
        <div class="wb-brand">
          <img class="wb-brand-logo" src="assets/logo.svg" alt="NarayanaOS" />
          <div>
            <div class="wb-brand-name">NarayanaOS ERP</div>
            <div class="wb-brand-sub">Standalone Mobile Redesign Demo</div>
          </div>
        </div>

        <div class="wb-block">
          <div class="wb-block-title">Switch Role (8 Roles)</div>
          <div class="wb-role-grid">
            ${roles.map((r) => `
              <button type="button" class="wb-role-btn ${activeRole === r.role ? "active" : ""}" data-wb-role="${r.role}">
                <span class="wb-role-name">${esc(r.label)}</span>
                <span class="wb-role-id">${r.id}</span>
              </button>
            `).join("")}
          </div>
        </div>

        <div class="wb-block">
          <div class="wb-block-title">Prototype Controls</div>
          <div class="wb-controls-grid">
            <button type="button" class="wb-chip ${!store.session.authenticated ? "on" : ""}" id="wb-auth-btn">
              ${icon("lock", 13)} ${store.session.authenticated ? "Login Screen" : "Signed Out"}
            </button>
            <button type="button" class="wb-chip ${store.theme === "dark" ? "on" : ""}" data-action="toggle-theme">
              ${icon(store.theme === "dark" ? "sun" : "moon", 13)} ${store.theme === "dark" ? "Light UI" : "Dark UI"}
            </button>
            <button type="button" class="wb-chip ${store.offline ? "on" : ""}" id="wb-offline-btn">
              ${icon("wifiOff", 13)} Offline: ${store.offline ? "ON" : "OFF"}
            </button>
            <button type="button" class="wb-chip ${store.appLocked ? "on" : ""}" id="wb-lock-btn">
              ${icon("shield", 13)} AppLock
            </button>
            <button type="button" class="wb-chip" id="wb-reset-btn">
              ${icon("refresh", 13)} Reset Data
            </button>
          </div>
        </div>

        <div class="wb-block">
          <div class="wb-block-title">Android Viewport Width</div>
          <div class="wb-controls-grid">
            ${[360, 390, 428].map((w) => `
              <button type="button" class="wb-chip ${store.viewportWidth === w ? "on" : ""}" data-wb-width="${w}">${w}px</button>
            `).join("")}
          </div>
        </div>

        <div class="wb-block">
          <div class="wb-block-title">Active Route & Jump</div>
          <div class="wb-route-box">
            <div class="wb-route-path">${esc(store.route)}</div>
            <div class="wb-quick-routes">
              ${quickRoutes.map(([lbl, path]) => `
                <button type="button" class="wb-route-link ${store.route === path ? "active" : ""}" data-action="nav" data-route="${path}">
                  <span>${esc(lbl)}</span>
                  <span>${esc(path)}</span>
                </button>
              `).join("")}
            </div>
          </div>
        </div>
      `;
    }

    const mobBar = document.getElementById("mobile-bar");
    if (mobBar) {
      mobBar.innerHTML = `
        <button type="button" class="wb-chip ${!store.session.authenticated ? "on" : ""}" id="mob-login-btn">Login</button>
        ${roles.map((r) => `
          <button type="button" class="wb-chip ${activeRole === r.role ? "on" : ""}" data-wb-role="${r.role}">${esc(r.label)}</button>
        `).join("")}
        <button type="button" class="wb-chip" data-action="toggle-theme">${store.theme === "dark" ? "Light" : "Dark"}</button>
      `;
    }
  }

  function renderDevice() {
    const { store, esc, icon } = window.App;
    document.documentElement.setAttribute("data-theme", store.theme);

    const shell = document.getElementById("device-shell");
    if (shell) {
      shell.className = `device-shell w-${store.viewportWidth}`;
    }

    const resolved = window.App.resolveRoute(store.route);
    const root = document.getElementById("app-root");
    if (!root) return;

    const user = store.session.user;
    const role = store.session.role;
    const tabs = resolved.chrome === "shell" ? window.App.getTabsForRole(role) : [];
    const subtitle = resolved.subtitle || user?.workspaceSubtitle || "NarayanaOS";

    let headerHtml = "";
    if (resolved.chrome === "shell" || resolved.chrome === "header-only") {
      headerHtml = `
        <header class="app-header">
          ${resolved.back ? `
            <button type="button" class="app-header-back" data-action="back" aria-label="Go back">
              ${icon("arrowLeft", 18)}
            </button>
          ` : `<img class="app-header-mark" src="assets/logo.svg" alt="SN" />`}
          <div class="app-header-titles">
            <div class="app-header-title truncate">Sri Narayana High School</div>
            <div class="app-header-role">
              <span class="app-header-role-dot"></span>
              <span>${esc(subtitle)}</span>
            </div>
          </div>
          <div class="app-header-actions">
            ${role === "teacher" && resolved.chrome === "shell" ? `
              <button type="button" class="icon-btn" data-action="nav" data-route="/teacher/inbox" aria-label="Inbox">
                ${icon("bell", 18)}
                <span class="icon-btn-dot"></span>
              </button>
            ` : ""}
            <button type="button" class="icon-btn bordered" data-action="toggle-theme" aria-label="Toggle theme">
              ${icon(store.theme === "dark" ? "sun" : "moon", 16)}
            </button>
          </div>
        </header>
      `;
    }

    const offlineHtml = store.offline && store.session.authenticated ? `
      <div class="offline-strip">
        ${icon("wifiOff", 14)}
        <span>Offline — changes will queue and sync later</span>
      </div>
    ` : "";

    const bodyHtml = resolved.render ? resolved.render() : "";

    const dockHtml = tabs.length > 0 ? `
      <nav class="bottom-dock" aria-label="Workspace navigation">
        ${tabs.map((tab) => {
          const active = tab.match.includes(store.route);
          return `
            <button type="button" class="dock-tab ${active ? "active" : ""}" data-action="tab" data-route="${tab.href}" aria-selected="${active}">
              <span class="dock-icon-wrap">
                ${icon(tab.icon, 19)}
                ${tab.badge && tab.badge > 0 ? `<span class="dock-badge">${tab.badge > 9 ? "9+" : tab.badge}</span>` : ""}
              </span>
              <span class="dock-label">${esc(tab.label)}</span>
            </button>
          `;
        }).join("")}
      </nav>
    ` : "";

    const lockHtml = store.appLocked && store.session.authenticated ? `
      <div class="applock-screen" role="dialog" aria-modal="true" aria-label="NarayanaOS locked">
        <div class="glyph-box brand" style="width:64px;height:64px;border-radius:18px">${icon("lock", 28)}</div>
        <div class="t-display" style="font-size:21px">NarayanaOS is locked</div>
        <div class="t-sub" style="max-width:260px">Use your phone's face or biometric unlock to continue.</div>
        <div style="width:100%;max-width:260px;display:flex;flex-direction:column;gap:8px;margin-top:6px">
          <button type="button" class="btn btn-primary btn-block" id="applock-unlock-btn">${icon("face", 16)} Unlock</button>
          <button type="button" class="btn btn-ghost btn-block" id="applock-logout-btn">Sign out</button>
        </div>
      </div>
    ` : "";

    root.innerHTML = `
      ${headerHtml}
      ${offlineHtml}
      <main class="app-scroll" id="app-scroll-body">
        ${bodyHtml}
      </main>
      ${dockHtml}
      <div id="toast-host" class="toast-host"></div>
      <div id="modal-host"></div>
      ${lockHtml}
    `;

    if (resolved.bind) {
      resolved.bind(root);
    }

    const unlockBtn = root.querySelector("#applock-unlock-btn");
    if (unlockBtn) {
      unlockBtn.addEventListener("click", () => {
        store.appLocked = false;
        window.App.showToast("Biometric unlock verified");
        window.App.emit();
      });
    }
    const lockOutBtn = root.querySelector("#applock-logout-btn");
    if (lockOutBtn) {
      lockOutBtn.addEventListener("click", () => {
        window.App.logout();
      });
    }
  }

  function render() {
    renderWorkbench();
    renderDevice();
  }

  function bindGlobalClicks() {
    document.addEventListener("click", (e) => {
      const target = e.target.closest("[data-action], [data-wb-role], [data-wb-width]");
      if (!target) return;
      const { store } = window.App;

      if (target.hasAttribute("data-wb-role")) {
        const r = target.getAttribute("data-wb-role");
        window.App.loginAsRole(r);
        window.App.showToast(`Switched to ${window.App.store.session.user.roleLabel}`);
        return;
      }

      if (target.hasAttribute("data-wb-width")) {
        store.viewportWidth = Number(target.getAttribute("data-wb-width"));
        window.App.emit();
        return;
      }

      const action = target.getAttribute("data-action");
      switch (action) {
        case "toggle-theme":
          window.App.toggleTheme();
          break;
        case "nav":
          window.App.navigate(target.getAttribute("data-route"));
          break;
        case "tab":
          window.App.navigate(target.getAttribute("data-route"), { replace: true });
          break;
        case "back":
          window.App.goBack();
          break;
        case "quick-login":
          window.App.loginAsRole(target.getAttribute("data-role"));
          window.App.showToast(`Signed in as ${window.App.store.session.user.displayName}`);
          break;
        case "select-chart-day":
          store.ui.selectedChartDayIndex = Number(target.getAttribute("data-index"));
          window.App.emit();
          break;
        case "set-finance-filter":
          store.ui.adminFinanceFilter = target.getAttribute("data-filter");
          window.App.emit();
          break;
        case "load-more-finance":
          store.ui.adminFinanceShown += 6;
          window.App.emit();
          break;
        case "toggle-expense": {
          const id = target.getAttribute("data-id");
          store.ui.expandedExpenseId = store.ui.expandedExpenseId === id ? null : id;
          window.App.emit();
          break;
        }
        case "clear-student-search":
          store.ui.studentQueryInput = "";
          store.ui.studentQuery = "";
          window.App.emit();
          break;
        case "set-staff-filter":
          store.ui.staffFilter = target.getAttribute("data-filter");
          window.App.emit();
          break;
        case "set-approvals-tab":
          store.ui.approvalsTab = target.getAttribute("data-tab");
          window.App.emit();
          break;
        case "set-approvals-filter":
          store.ui.approvalsFilter = target.getAttribute("data-filter");
          window.App.emit();
          break;
        case "decide-leave": {
          const id = target.getAttribute("data-id");
          const status = target.getAttribute("data-status");
          const req = store.data.leaveRequests.find((r) => r.id === id);
          if (req) {
            req.status = status;
            window.App.showToast(status === "approved" ? "Leave approved ✓" : "Leave rejected");
            window.App.emit();
          }
          break;
        }
        case "decide-change": {
          const id = target.getAttribute("data-id");
          const status = target.getAttribute("data-status");
          const chg = store.data.changeRequests.find((c) => c.id === id);
          if (!chg) break;
          if (status === "approved" && chg.action === "delete") {
            window.App.openConfirmDialog({
              title: "Approve delete?",
              message: `Delete ${chg.entity.replace(/_/g, " ")} (${chg.entityId})?`,
              confirmLabel: "Delete",
              iconName: "trash",
              onConfirm: () => {
                chg.status = "approved";
                window.App.showToast("Change applied ✓");
                window.App.emit();
              }
            });
          } else {
            chg.status = status;
            window.App.showToast(status === "approved" ? "Change applied ✓" : "Change rejected");
            window.App.emit();
          }
          break;
        }
        case "cancel-task": {
          const id = target.getAttribute("data-id");
          const t = store.data.tasks.find((x) => x.id === id);
          if (t) {
            t.status = "cancelled";
            window.App.showToast("Task cancelled.");
            window.App.emit();
          }
          break;
        }
        case "teacher-done-task": {
          const id = target.getAttribute("data-id");
          const t = store.data.tasks.find((x) => x.id === id);
          if (t) {
            t.status = "done";
            window.App.showToast("Task completed ✓");
            window.App.emit();
          }
          break;
        }
        case "toggle-exam": {
          const id = target.getAttribute("data-id");
          store.ui.expandedExamId = store.ui.expandedExamId === id ? null : id;
          window.App.emit();
          break;
        }
        case "open-exam-modal":
          window.App.screens.admin.openExamSheet(target.getAttribute("data-id"));
          break;
        case "delete-exam": {
          const id = target.getAttribute("data-id");
          const ex = store.data.exams.find((e) => e.id === id);
          if (!ex) break;
          window.App.openConfirmDialog({
            title: "Delete exam?",
            message: `"${ex.name}" and its marks will be removed permanently.`,
            confirmLabel: "Delete",
            cancelLabel: "Keep",
            iconName: "trash",
            onConfirm: () => {
              store.data.exams = store.data.exams.filter((e) => e.id !== id);
              window.App.showToast("Exam deleted.");
              window.App.emit();
            }
          });
          break;
        }
        case "open-notice-modal":
          window.App.screens.admin.openNoticeSheet(target.getAttribute("data-id"));
          break;
        case "toggle-notices-all":
          store.ui.noticesShowAll = !store.ui.noticesShowAll;
          window.App.emit();
          break;
        case "set-tch-history-filter":
          store.ui.teacherHistoryFilter = target.getAttribute("data-filter");
          window.App.emit();
          break;
        case "select-child":
          store.data.parent.selectedChildId = target.getAttribute("data-id");
          window.App.emit();
          break;
        case "set-parent-fees-filter":
          store.ui.parentFeesFilter = target.getAttribute("data-filter");
          window.App.emit();
          break;
        case "toggle-parent-exam": {
          const id = target.getAttribute("data-id");
          store.ui.expandedParentExamId = store.ui.expandedParentExamId === id ? null : id;
          window.App.emit();
          break;
        }
        case "open-website":
          window.App.openWebsiteModal(target.getAttribute("data-path"), target.getAttribute("data-label"));
          break;
        case "trigger-applock":
          store.appLocked = true;
          window.App.emit();
          break;
        case "confirm-logout":
          window.App.openConfirmDialog({
            title: "Log out?",
            message: "You are getting logged out from this device.",
            confirmLabel: "Log out",
            iconName: "logout",
            onConfirm: () => {
              window.App.logout();
              window.App.showToast("Signed out");
            }
          });
          break;
      }
    });

    // Workbench direct buttons
    document.addEventListener("click", (e) => {
      const { store } = window.App;
      if (e.target.closest("#wb-auth-btn") || e.target.closest("#mob-login-btn")) {
        window.App.logout();
      } else if (e.target.closest("#wb-offline-btn")) {
        store.offline = !store.offline;
        window.App.emit();
      } else if (e.target.closest("#wb-lock-btn")) {
        if (!store.session.authenticated) {
          window.App.showToast("Sign in to test AppLock");
          return;
        }
        store.appLocked = !store.appLocked;
        window.App.emit();
      } else if (e.target.closest("#wb-reset-btn")) {
        window.App.resetAllData();
        window.App.showToast("Mock data reset to defaults");
      }
    });
  }

  window.App.render = render;

  document.addEventListener("DOMContentLoaded", () => {
    window.App.subscribe(render);
    bindGlobalClicks();
    render();
  });
})();
