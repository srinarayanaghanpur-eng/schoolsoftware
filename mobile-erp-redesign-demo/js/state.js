/* ==========================================================================
   NarayanaOS — Reactive Local Frontend State Store
   ========================================================================== */
(function () {
  window.App = window.App || {};

  const THEME_KEY = "narayana_redesign_theme";
  const REMEMBER_KEY = "narayana_redesign_remember";

  function loadTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  }

  const initialData = window.App.createInitialData();

  const store = {
    theme: loadTheme(),
    viewportWidth: 390,
    offline: false,
    appLocked: false,
    booting: false,
    rememberMe: true,
    session: {
      authenticated: true,
      role: "admin",
      user: initialData.users.admin
    },
    route: "/admin",
    history: [],
    ui: {
      adminFinanceFilter: "All",
      adminFinanceShown: 8,
      adminPeopleSegment: "students", // "students" | "staff"
      adminOpsSegment: "approvals", // "approvals" | "exams" | "notices"
      approvalsTab: "Leave",
      approvalsFilter: "Pending",
      staffFilter: "All",
      staffQuery: "",
      studentQueryInput: "",
      studentQuery: "",
      studentShown: 25,
      duesShown: 25,
      noticesShowAll: false,
      expandedExamId: "ex_01",
      expandedExpenseId: null,
      expandedParentExamId: null,
      teacherHistoryFilter: "All",
      teacherClassTab: "overview", // "overview" | "homework" | "tasks"
      parentFeesFilter: "All",
      driverModeChoice: "morning",
      selectedChartDayIndex: 6
    },
    data: initialData
  };

  const listeners = new Set();

  function emit() {
    listeners.forEach((fn) => fn(store));
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function setTheme(mode) {
    store.theme = mode === "dark" ? "dark" : "light";
    try {
      localStorage.setItem(THEME_KEY, store.theme);
    } catch {
      // ignore storage errors
    }
    emit();
  }

  function toggleTheme() {
    setTheme(store.theme === "dark" ? "light" : "dark");
  }

  function resetAllData() {
    store.data = window.App.createInitialData();
    store.ui.expandedExamId = "ex_01";
    store.ui.expandedExpenseId = null;
    store.ui.expandedParentExamId = null;
    store.ui.studentQueryInput = "";
    store.ui.studentQuery = "";
    store.ui.staffQuery = "";
    emit();
  }

  function dashboardForRole(role) {
    switch (role) {
      case "super_admin":
      case "admin":
        return "/admin";
      case "principal":
        return "/principal";
      case "accountant":
        return "/accountant";
      case "teacher":
        return "/teacher";
      case "parent":
        return "/parent";
      case "driver":
        return "/driver";
      case "settings_manager":
        return "/desktop";
      default:
        return "/login";
    }
  }

  function loginAsRole(role, targetRoute) {
    const user = store.data.users[role] || store.data.users.admin;
    store.session = {
      authenticated: true,
      role: user.role,
      user
    };
    try {
      localStorage.setItem(REMEMBER_KEY, store.rememberMe ? "1" : "0");
    } catch {
      // ignore
    }
    store.history = [];
    store.route = targetRoute || dashboardForRole(user.role);
    emit();
  }

  function logout() {
    store.session = {
      authenticated: false,
      role: null,
      user: null
    };
    store.appLocked = false;
    store.history = [];
    store.route = "/login";
    emit();
  }

  function computeFinanceStats() {
    const { students, payments, expenses } = store.data;
    const totalFeeAmount = students.reduce((s, st) => s + st.totalFeeAmount, 0);
    const totalFeeCollected = students.reduce((s, st) => s + st.totalFeesPaid, 0);
    const totalFeeOutstanding = students.reduce((s, st) => s + st.totalFeesDue, 0);
    const studentsWithOutstandingFees = students.filter((st) => st.totalFeesDue > 0).length;
    const completedPayments = payments.filter((p) => p.status !== "cancelled");
    const monthlyCollection = completedPayments.reduce((s, p) => s + p.amountPaid, 0);
    const expenseTotal = expenses.reduce((s, e) => s + e.amount, 0);
    const salaryExpense = 175000;
    const totalExpense = expenseTotal + salaryExpense;
    const totalIncome = totalFeeCollected + 18500;
    return {
      totalStudents: students.length,
      totalFeeAmount,
      totalFeeCollected,
      totalFeeOutstanding,
      studentsWithOutstandingFees,
      monthlyCollection,
      income: { fees: totalFeeCollected, other: 18500, total: totalIncome },
      expense: { general: expenseTotal, salary: salaryExpense, advances: 0, total: totalExpense },
      net: totalIncome - totalExpense
    };
  }

  function computeStaffStats() {
    const { teachers, drivers, office, other } = store.data.staffDirectory;
    const total = teachers.length + drivers.length + office.length + other.length;
    const present = Math.max(0, total - 2);
    const late = 1;
    const absent = 1;
    return { total, present, late, absent };
  }

  function computeTeacherSummary() {
    const records = store.data.teacherAttendance.records;
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const today = records.find((r) => r.date === todayKey) || null;
    const present = records.filter((r) => r.status === "present" || r.status === "late").length;
    const late = records.filter((r) => r.status === "late").length;
    const absent = records.filter((r) => r.status === "absent").length;
    const cl = records.filter((r) => r.status === "cl").length;
    const total = records.length;
    const percentage = total > 0 ? Math.round((present / total) * 100) : 0;
    const checkedIn = today?.status === "checked_in";
    const checkedOut = Boolean(today?.checkOutTime);
    return { percentage, present, late, absent, cl, total, today, checkedIn, checkedOut, todayKey };
  }

  window.App.store = store;
  window.App.subscribe = subscribe;
  window.App.emit = emit;
  window.App.setTheme = setTheme;
  window.App.toggleTheme = toggleTheme;
  window.App.resetAllData = resetAllData;
  window.App.dashboardForRole = dashboardForRole;
  window.App.loginAsRole = loginAsRole;
  window.App.logout = logout;
  window.App.computeFinanceStats = computeFinanceStats;
  window.App.computeStaffStats = computeStaffStats;
  window.App.computeTeacherSummary = computeTeacherSummary;
})();
