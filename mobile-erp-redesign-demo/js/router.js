/* ==========================================================================
   NarayanaOS — Role-Guarded Router, Shell Chrome & Quick Route Directory
   ========================================================================== */
(function () {
  window.App = window.App || {};

  function getTabsForRole(role) {
    const { store } = window.App;
    const pendingLeaves = store.data.leaveRequests.filter((l) => l.status === "pending").length;
    const pendingChanges = store.data.changeRequests.filter((c) => c.status === "pending").length;
    const pendingTotal = pendingLeaves + pendingChanges;

    if (role === "admin" || role === "super_admin") {
      return [
        { href: "/admin", match: ["/admin"], icon: "home", label: "Home" },
        { href: "/admin/fees", match: ["/admin/fees"], icon: "rupee", label: "Finance" },
        { href: "/admin/exams", match: ["/admin/exams"], icon: "school", label: "Exams" },
        { href: "/admin/notices", match: ["/admin/notices"], icon: "megaphone", label: "Notices" },
        { href: "/admin/profile", match: ["/admin/profile"], icon: "user", label: "Profile" }
      ];
    }
    if (role === "principal") {
      return [
        { href: "/principal", match: ["/principal"], icon: "home", label: "Home" },
        { href: "/principal/approvals", match: ["/principal/approvals"], icon: "checkSquare", label: "Verify", badge: pendingTotal },
        { href: "/principal/staff", match: ["/principal/staff"], icon: "users", label: "Staff" },
        { href: "/principal/exams", match: ["/principal/exams"], icon: "school", label: "Exams" },
        { href: "/principal/profile", match: ["/principal/profile"], icon: "user", label: "Profile" }
      ];
    }
    if (role === "accountant") {
      return [
        { href: "/accountant", match: ["/accountant"], icon: "home", label: "Home" },
        { href: "/accountant/collections", match: ["/accountant/collections"], icon: "ledger", label: "Collections" },
        { href: "/accountant/dues", match: ["/accountant/dues"], icon: "clock", label: "Dues" },
        { href: "/accountant/notices", match: ["/accountant/notices"], icon: "megaphone", label: "Notices" },
        { href: "/accountant/profile", match: ["/accountant/profile"], icon: "user", label: "Profile" }
      ];
    }
    if (role === "teacher") {
      return [
        { href: "/teacher", match: ["/teacher"], icon: "home", label: "Home" },
        { href: "/teacher/attendance", match: ["/teacher/attendance"], icon: "gps", label: "Attend." },
        { href: "/teacher/academics", match: ["/teacher/academics"], icon: "school", label: "Academics" },
        { href: "/teacher/inbox", match: ["/teacher/inbox"], icon: "mail", label: "Inbox" },
        { href: "/teacher/profile", match: ["/teacher/profile"], icon: "user", label: "Profile" }
      ];
    }
    if (role === "parent") {
      return [
        { href: "/parent", match: ["/parent"], icon: "home", label: "Home" },
        { href: "/parent/fees", match: ["/parent/fees"], icon: "rupee", label: "Finance" },
        { href: "/parent/attendance", match: ["/parent/attendance"], icon: "calendar", label: "Attend." },
        { href: "/parent/homework", match: ["/parent/homework"], icon: "book", label: "Homework" },
        { href: "/parent/profile", match: ["/parent/profile"], icon: "user", label: "Profile" }
      ];
    }
    if (role === "driver") {
      return [
        { href: "/driver", match: ["/driver"], icon: "bus", label: "Duty" },
        { href: "/driver/route", match: ["/driver/route"], icon: "route", label: "Route" },
        { href: "/driver/profile", match: ["/driver/profile"], icon: "user", label: "Profile" }
      ];
    }
    return [];
  }

  function getQuickRoutesForRole(role) {
    if (role === "admin" || role === "super_admin") {
      return [
        ["Home", "/admin"],
        ["Finance", "/admin/fees"],
        ["Outstanding Dues", "/admin/dues"],
        ["Expenses", "/admin/expenses"],
        ["Students Search", "/admin/students"],
        ["Student Profile", "/admin/student/stu_101"],
        ["Receipt Detail", "/admin/receipt/pay_901"],
        ["Staff Directory", "/admin/staff"],
        ["Staff Detail", "/admin/staff/tch_104"],
        ["Approvals", "/admin/approvals"],
        ["Assign Task", "/admin/tasks"],
        ["Exams CRUD", "/admin/exams"],
        ["Notices CRUD", "/admin/notices"],
        ["Profile", "/admin/profile"],
        ["Support", "/support"]
      ];
    }
    if (role === "principal") {
      return [
        ["Home", "/principal"],
        ["Approvals", "/principal/approvals"],
        ["Staff Directory", "/principal/staff"],
        ["Staff Detail", "/principal/staff/tch_104"],
        ["Assign Task", "/principal/tasks"],
        ["Exams CRUD", "/principal/exams"],
        ["Notices CRUD", "/principal/notices"],
        ["Expenses", "/principal/expenses"],
        ["Students Search", "/principal/students"],
        ["Student Detail", "/principal/student/stu_101"],
        ["Receipt Detail", "/principal/receipt/pay_901"],
        ["Profile", "/principal/profile"],
        ["Support", "/support"]
      ];
    }
    if (role === "accountant") {
      return [
        ["Home", "/accountant"],
        ["Collections", "/accountant/collections"],
        ["Dues List", "/accountant/dues"],
        ["Expenses", "/accountant/expenses"],
        ["Students Search", "/accountant/students"],
        ["Student Detail", "/accountant/student/stu_101"],
        ["Receipt Detail", "/accountant/receipt/pay_901"],
        ["Notices (Read-Only)", "/accountant/notices"],
        ["Profile", "/accountant/profile"],
        ["Support", "/support"]
      ];
    }
    if (role === "teacher") {
      return [
        ["Home", "/teacher"],
        ["GPS Attendance", "/teacher/attendance"],
        ["Academics", "/teacher/academics"],
        ["Post Homework", "/teacher/homework"],
        ["Tasks", "/teacher/tasks"],
        ["Attendance History", "/teacher/history"],
        ["Inbox", "/teacher/inbox"],
        ["Exams (Stub)", "/teacher/exams"],
        ["Face Kiosk (Unlinked)", "/teacher/face"],
        ["Profile", "/teacher/profile"],
        ["Support", "/support"]
      ];
    }
    if (role === "parent") {
      return [
        ["Home", "/parent"],
        ["Finance & Receipts", "/parent/fees"],
        ["Attendance", "/parent/attendance"],
        ["Homework", "/parent/homework"],
        ["Hall Ticket", "/parent/hall-ticket"],
        ["Messages", "/parent/messages"],
        ["Profile & Settings", "/parent/profile"],
        ["Support", "/support"]
      ];
    }
    if (role === "driver") {
      return [
        ["Duty Home", "/driver"],
        ["Route Timeline", "/driver/route"],
        ["Profile", "/driver/profile"]
      ];
    }
    if (role === "settings_manager") {
      return [
        ["Desktop Gate", "/desktop"],
        ["Support", "/support"]
      ];
    }
    return [
      ["Login", "/login"],
      ["New User Request", "/new-user"]
    ];
  }

  function navigate(route, opts = {}) {
    const { store } = window.App;
    if (!route || route === store.route) return;
    if (!opts.replace) {
      store.history.push(store.route);
    }
    store.route = route;
    window.App.emit();
    const scroller = document.getElementById("app-scroll-body");
    if (scroller) scroller.scrollTop = 0;
  }

  function goBack() {
    const { store } = window.App;
    if (store.history.length > 0) {
      store.route = store.history.pop();
    } else if (store.session.authenticated) {
      store.route = window.App.dashboardForRole(store.session.role);
    } else {
      store.route = "/login";
    }
    window.App.emit();
  }

  function resolveRoute(route) {
    const s = window.App.screens;
    const role = window.App.store.session.role;
    const auth = window.App.store.session.authenticated;

    // Public routes
    if (route === "/login") return { chrome: false, render: s.auth.renderLogin, bind: s.auth.bindLogin };
    if (route === "/new-user") return { chrome: false, render: s.auth.renderNewUser, bind: s.auth.bindNewUser };

    if (!auth) {
      return { chrome: false, render: s.auth.renderLogin, bind: s.auth.bindLogin };
    }

    if (route === "/support") {
      return { chrome: "header-only", back: true, subtitle: "Help & support", render: s.auth.renderSupport, bind: s.auth.bindSupport };
    }
    if (route === "/desktop") {
      return { chrome: false, render: s.auth.renderDesktopOnly, bind: s.auth.bindDesktopOnly };
    }

    // Dynamic detail routes
    const studentMatch = /^\/(admin|principal|accountant)\/student\/([^/]+)$/.exec(route);
    if (studentMatch) {
      return { chrome: "shell", back: true, render: () => s.admin.renderStudentDetail(studentMatch[2]), bind: s.admin.bindManagementEvents };
    }
    const receiptMatch = /^\/(admin|principal|accountant)\/receipt\/([^/]+)$/.exec(route);
    if (receiptMatch) {
      return { chrome: "shell", back: true, render: () => s.admin.renderReceiptDetail(receiptMatch[2]), bind: s.admin.bindManagementEvents };
    }
    const staffMatch = /^\/(admin|principal)\/staff\/([^/]+)$/.exec(route);
    if (staffMatch) {
      return { chrome: "shell", back: true, render: () => s.admin.renderStaffDetail(staffMatch[2]), bind: s.admin.bindManagementEvents };
    }

    // Workspace routes
    switch (route) {
      // Admin / Super Admin
      case "/admin":
        return { chrome: "shell", render: s.admin.renderAdminHome, bind: s.admin.bindManagementEvents };
      case "/admin/fees":
        return { chrome: "shell", render: () => s.admin.renderFinanceScreen(false), bind: s.admin.bindManagementEvents };
      case "/admin/dues":
        return { chrome: "shell", back: true, render: s.admin.renderDues, bind: s.admin.bindManagementEvents };
      case "/admin/expenses":
        return { chrome: "shell", back: true, render: s.admin.renderExpenses, bind: s.admin.bindManagementEvents };
      case "/admin/students":
        return { chrome: "shell", back: true, render: s.admin.renderStudents, bind: s.admin.bindManagementEvents };
      case "/admin/staff":
        return { chrome: "shell", back: true, render: s.admin.renderStaff, bind: s.admin.bindManagementEvents };
      case "/admin/approvals":
        return { chrome: "shell", back: true, render: s.admin.renderApprovals, bind: s.admin.bindManagementEvents };
      case "/admin/tasks":
        return { chrome: "shell", back: true, render: s.admin.renderTasksAssign, bind: s.admin.bindManagementEvents };
      case "/admin/exams":
        return { chrome: "shell", render: s.admin.renderExams, bind: s.admin.bindManagementEvents };
      case "/admin/notices":
        return { chrome: "shell", render: s.admin.renderNotices, bind: s.admin.bindManagementEvents };
      case "/admin/profile":
        return { chrome: "shell", render: s.admin.renderManagementProfile, bind: s.admin.bindManagementEvents };

      // Principal
      case "/principal":
        return { chrome: "shell", render: s.principal.renderPrincipalHome, bind: s.admin.bindManagementEvents };
      case "/principal/approvals":
        return { chrome: "shell", render: s.admin.renderApprovals, bind: s.admin.bindManagementEvents };
      case "/principal/staff":
        return { chrome: "shell", render: s.admin.renderStaff, bind: s.admin.bindManagementEvents };
      case "/principal/exams":
        return { chrome: "shell", render: s.admin.renderExams, bind: s.admin.bindManagementEvents };
      case "/principal/notices":
        return { chrome: "shell", back: true, render: s.admin.renderNotices, bind: s.admin.bindManagementEvents };
      case "/principal/tasks":
        return { chrome: "shell", back: true, render: s.admin.renderTasksAssign, bind: s.admin.bindManagementEvents };
      case "/principal/expenses":
        return { chrome: "shell", back: true, render: s.admin.renderExpenses, bind: s.admin.bindManagementEvents };
      case "/principal/students":
        return { chrome: "shell", back: true, render: s.admin.renderStudents, bind: s.admin.bindManagementEvents };
      case "/principal/profile":
        return { chrome: "shell", render: s.admin.renderManagementProfile, bind: s.admin.bindManagementEvents };

      // Accountant
      case "/accountant":
        return { chrome: "shell", render: s.accountant.renderAccountantHome, bind: s.admin.bindManagementEvents };
      case "/accountant/collections":
        return { chrome: "shell", render: () => s.admin.renderFinanceScreen(true), bind: s.admin.bindManagementEvents };
      case "/accountant/dues":
        return { chrome: "shell", render: s.admin.renderDues, bind: s.admin.bindManagementEvents };
      case "/accountant/expenses":
        return { chrome: "shell", back: true, render: s.admin.renderExpenses, bind: s.admin.bindManagementEvents };
      case "/accountant/students":
        return { chrome: "shell", back: true, render: s.admin.renderStudents, bind: s.admin.bindManagementEvents };
      case "/accountant/notices":
        return { chrome: "shell", render: s.admin.renderNotices, bind: s.admin.bindManagementEvents };
      case "/accountant/profile":
        return { chrome: "shell", render: s.admin.renderManagementProfile, bind: s.admin.bindManagementEvents };

      // Teacher
      case "/teacher":
        return { chrome: "shell", render: s.teacher.renderTeacherHome, bind: s.teacher.bindTeacherEvents };
      case "/teacher/attendance":
        return { chrome: "shell", render: s.teacher.renderTeacherAttendance, bind: s.teacher.bindTeacherEvents };
      case "/teacher/academics":
        return { chrome: "shell", render: s.teacher.renderTeacherAcademics, bind: s.teacher.bindTeacherEvents };
      case "/teacher/homework":
        return { chrome: "shell", back: true, render: s.teacher.renderTeacherHomework, bind: s.teacher.bindTeacherEvents };
      case "/teacher/tasks":
        return { chrome: "shell", back: true, render: s.teacher.renderTeacherTasks, bind: s.teacher.bindTeacherEvents };
      case "/teacher/history":
        return { chrome: "shell", back: true, render: s.teacher.renderTeacherHistory, bind: s.teacher.bindTeacherEvents };
      case "/teacher/inbox":
        return { chrome: "shell", render: s.teacher.renderTeacherInbox, bind: s.teacher.bindTeacherEvents };
      case "/teacher/exams":
        return { chrome: "shell", back: true, render: s.teacher.renderTeacherExamsStub, bind: s.teacher.bindTeacherEvents };
      case "/teacher/face":
        return { chrome: "header-only", back: true, subtitle: "Teacher · Face Kiosk", render: s.teacher.renderTeacherFace, bind: s.teacher.bindTeacherEvents };
      case "/teacher/profile":
        return { chrome: "shell", render: s.teacher.renderTeacherProfile, bind: s.teacher.bindTeacherEvents };

      // Parent
      case "/parent":
        return { chrome: "shell", render: s.parent.renderParentHome, bind: s.parent.bindParentEvents };
      case "/parent/fees":
        return { chrome: "shell", render: s.parent.renderParentFees, bind: s.parent.bindParentEvents };
      case "/parent/attendance":
        return { chrome: "shell", render: s.parent.renderParentAttendance, bind: s.parent.bindParentEvents };
      case "/parent/homework":
        return { chrome: "shell", render: s.parent.renderParentHomework, bind: s.parent.bindParentEvents };
      case "/parent/hall-ticket":
        return { chrome: "shell", back: true, render: s.parent.renderParentHallTicket, bind: s.parent.bindParentEvents };
      case "/parent/messages":
        return { chrome: "shell", back: true, render: s.parent.renderParentMessages, bind: s.parent.bindParentEvents };
      case "/parent/profile":
        return { chrome: "shell", render: s.parent.renderParentProfile, bind: s.parent.bindParentEvents };

      // Driver
      case "/driver":
        return { chrome: "shell", render: s.driver.renderDriverHome, bind: s.driver.bindDriverEvents };
      case "/driver/route":
        return { chrome: "shell", render: s.driver.renderDriverRoute, bind: s.driver.bindDriverEvents };
      case "/driver/profile":
        return { chrome: "shell", render: s.driver.renderDriverProfile, bind: s.driver.bindDriverEvents };

      default: {
        const fb = window.App.dashboardForRole(role);
        return { chrome: "shell", render: () => `<div class="screen-pad"><div class="t-sub">Redirecting to ${fb}...</div></div>` };
      }
    }
  }

  window.App.getTabsForRole = getTabsForRole;
  window.App.getQuickRoutesForRole = getQuickRoutesForRole;
  window.App.navigate = navigate;
  window.App.goBack = goBack;
  window.App.resolveRoute = resolveRoute;
})();
