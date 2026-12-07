/* ==========================================================================
   NarayanaOS — Realistic Indian School Mock Dataset (Zero Backend)
   ========================================================================== */
(function () {
  window.App = window.App || {};

  function isoDaysAgo(days) {
    const d = new Date();
    d.setDate(d.getDate() - days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function isoDaysAhead(days) {
    return isoDaysAgo(-days);
  }

  function buildMonthTeacherAttendance() {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const today = now.getDate();
    const records = [];
    const pattern = ["present", "present", "present", "late", "present", "present", "present", "absent", "present", "cl"];
    for (let d = 1; d < today; d += 1) {
      const dateObj = new Date(year, month - 1, d);
      if (dateObj.getDay() === 0) continue; // Skip Sundays
      const st = pattern[(d - 1) % pattern.length];
      const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      records.push({
        date: dateStr,
        status: st,
        checkInTime: st === "absent" || st === "cl" ? undefined : st === "late" ? `${dateStr}T09:14:00` : `${dateStr}T08:48:00`,
        checkOutTime: st === "absent" || st === "cl" ? undefined : `${dateStr}T16:42:00`
      });
    }
    return records.reverse();
  }

  function buildParentAttendanceMonth(monthKey, seedOffset) {
    const [yStr, mStr] = monthKey.split("-");
    const year = Number(yStr);
    const month = Number(mStr);
    const now = new Date();
    const isCurrentMonth = year === now.getFullYear() && month === now.getMonth() + 1;
    const maxDay = isCurrentMonth ? Math.max(1, now.getDate() - 1) : new Date(year, month, 0).getDate();
    const list = [];
    let present = 0;
    let absent = 0;
    let late = 0;
    for (let d = maxDay; d >= 1; d -= 1) {
      const dt = new Date(year, month - 1, d);
      if (dt.getDay() === 0) continue;
      const mod = (d + seedOffset) % 13;
      const status = mod === 0 ? "absent" : mod === 5 ? "late" : "present";
      if (status === "present") present += 1;
      else if (status === "absent") absent += 1;
      else if (status === "late") late += 1;
      const dateStr = `${yStr}-${mStr}-${String(d).padStart(2, "0")}`;
      list.push({
        id: `pa-${monthKey}-${d}`,
        date: dateStr,
        status,
        checkIn: status === "absent" ? undefined : status === "late" ? "09:12 AM" : "08:45 AM",
        checkOut: status === "absent" ? undefined : "04:10 PM"
      });
    }
    const total = present + absent + late;
    const percentage = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
    return { summary: { present, absent, late, total, percentage }, attendance: list };
  }

  window.App.buildParentAttendanceMonth = buildParentAttendanceMonth;

  window.App.createInitialData = function createInitialData() {
    const now = new Date();
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    const users = {
      super_admin: {
        uid: "u_super_01",
        role: "super_admin",
        displayName: "Raghavendra Rao",
        employeeId: "SUPER01",
        email: "super@srinarayana.edu.in",
        roleLabel: "Super Admin",
        workspaceSubtitle: "Administrator"
      },
      admin: {
        uid: "u_admin_01",
        role: "admin",
        displayName: "Srinivas Reddy",
        employeeId: "ADM001",
        email: "admin@srinarayana.edu.in",
        roleLabel: "Admin",
        workspaceSubtitle: "Administrator"
      },
      principal: {
        uid: "u_principal_01",
        role: "principal",
        displayName: "Dr. Padmavathi Devi",
        employeeId: "PRN001",
        email: "principal@srinarayana.edu.in",
        roleLabel: "Principal",
        workspaceSubtitle: "Principal"
      },
      accountant: {
        uid: "u_accountant_01",
        role: "accountant",
        displayName: "Venkatesh Sharma",
        employeeId: "ACC001",
        email: "accounts@srinarayana.edu.in",
        roleLabel: "Accountant",
        workspaceSubtitle: "Accountant"
      },
      teacher: {
        uid: "u_teacher_104",
        role: "teacher",
        teacherId: "tch_104",
        displayName: "Anitha Kumari",
        employeeId: "TCH104",
        email: "TCH104@srinarayana.local",
        roleLabel: "Teacher",
        workspaceSubtitle: "Teacher"
      },
      parent: {
        uid: "u_parent_201",
        role: "parent",
        displayName: "Ramesh Goud",
        employeeId: "PAR201",
        email: "ramesh.goud@gmail.com",
        roleLabel: "Parent",
        workspaceSubtitle: "Parent portal"
      },
      driver: {
        uid: "u_driver_012",
        role: "driver",
        driverId: "drv_012",
        vehicleId: "veh_04",
        displayName: "Mahesh Yadav",
        employeeId: "DRV012",
        email: "DRV012@srinarayana.local",
        roleLabel: "Driver",
        workspaceSubtitle: "Driver"
      },
      settings_manager: {
        uid: "u_set_001",
        role: "settings_manager",
        displayName: "Kiran Kumar",
        employeeId: "SET001",
        email: "settings@srinarayana.edu.in",
        roleLabel: "Settings Manager",
        workspaceSubtitle: "Desktop only"
      }
    };

    const students = [
      {
        id: "stu_101",
        studentName: "Karthik Goud",
        admissionNumber: "SN2026-104",
        class: "10",
        section: "A",
        gender: "Male",
        dateOfBirth: "2011-06-14",
        fatherName: "Ramesh Goud",
        motherName: "Lakshmi Goud",
        phone: "9849012345",
        motherPhone: "9849012346",
        address: "Main Road, Ghanpur, Bhupalpally",
        totalFeeAmount: 32000,
        totalFeesPaid: 22000,
        totalConcessionAmount: 0,
        totalFeesDue: 10000,
        feeStatus: "partial",
        feeHeads: [
          { name: "Tuition Fee", committed: 20000 },
          { name: "Transport Fee", committed: 8000 },
          { name: "Books & Supplies", committed: 2500 },
          { name: "Examination Fee", committed: 1500 }
        ]
      },
      {
        id: "stu_102",
        studentName: "Sahithi Goud",
        admissionNumber: "SN2026-318",
        class: "7",
        section: "B",
        gender: "Female",
        dateOfBirth: "2014-03-21",
        fatherName: "Ramesh Goud",
        motherName: "Lakshmi Goud",
        phone: "9849012345",
        motherPhone: "9849012346",
        address: "Main Road, Ghanpur, Bhupalpally",
        totalFeeAmount: 24000,
        totalFeesPaid: 24000,
        totalConcessionAmount: 0,
        totalFeesDue: 0,
        feeStatus: "paid",
        feeHeads: [
          { name: "Tuition Fee", committed: 16000 },
          { name: "Transport Fee", committed: 6000 },
          { name: "Examination Fee", committed: 2000 }
        ]
      },
      {
        id: "stu_103",
        studentName: "Harshitha Reddy",
        admissionNumber: "SN2026-089",
        class: "10",
        section: "A",
        gender: "Female",
        dateOfBirth: "2011-09-04",
        fatherName: "Prabhakar Reddy",
        motherName: "Sujatha Reddy",
        phone: "9440199821",
        motherPhone: "9440199822",
        address: "Gandhi Nagar, Ghanpur",
        totalFeeAmount: 32000,
        totalFeesPaid: 18000,
        totalConcessionAmount: 2000,
        totalFeesDue: 12000,
        feeStatus: "partial",
        feeHeads: [
          { name: "Tuition Fee", committed: 20000 },
          { name: "Transport Fee", committed: 8000 },
          { name: "Books & Supplies", committed: 2500 },
          { name: "Examination Fee", committed: 1500 }
        ]
      },
      {
        id: "stu_104",
        studentName: "Sai Charan Teja",
        admissionNumber: "SN2026-142",
        class: "9",
        section: "A",
        gender: "Male",
        dateOfBirth: "2012-11-18",
        fatherName: "Venkanna Teja",
        motherName: "Padma Teja",
        phone: "9912045671",
        motherPhone: "",
        address: "Station Colony, Ghanpur",
        totalFeeAmount: 28000,
        totalFeesPaid: 28000,
        totalConcessionAmount: 0,
        totalFeesDue: 0,
        feeStatus: "paid",
        feeHeads: [
          { name: "Tuition Fee", committed: 18500 },
          { name: "Transport Fee", committed: 7500 },
          { name: "Examination Fee", committed: 2000 }
        ]
      },
      {
        id: "stu_105",
        studentName: "Niharika Verma",
        admissionNumber: "SN2026-205",
        class: "9",
        section: "B",
        gender: "Female",
        dateOfBirth: "2012-01-29",
        fatherName: "Satyanarayana Verma",
        motherName: "Anuradha Verma",
        phone: "9848234510",
        motherPhone: "9848234511",
        address: "Vidya Nagar, Bhupalpally",
        totalFeeAmount: 28000,
        totalFeesPaid: 12000,
        totalConcessionAmount: 0,
        totalFeesDue: 16000,
        feeStatus: "partial",
        feeHeads: [
          { name: "Tuition Fee", committed: 18500 },
          { name: "Transport Fee", committed: 7500 },
          { name: "Examination Fee", committed: 2000 }
        ]
      },
      {
        id: "stu_106",
        studentName: "Rohan Kumar Naik",
        admissionNumber: "SN2026-411",
        class: "5",
        section: "A",
        gender: "Male",
        dateOfBirth: "2016-08-12",
        fatherName: "Bikshapathi Naik",
        motherName: "Kavitha Naik",
        phone: "9000188234",
        motherPhone: "",
        address: "Peddapur Thanda, Ghanpur",
        totalFeeAmount: 21000,
        totalFeesPaid: 14000,
        totalConcessionAmount: 1000,
        totalFeesDue: 6000,
        feeStatus: "partial",
        feeHeads: [
          { name: "Tuition Fee", committed: 14000 },
          { name: "Books & Supplies", committed: 4000 },
          { name: "Transport Fee", committed: 3000 }
        ]
      },
      {
        id: "stu_107",
        studentName: "Ananya Sree",
        admissionNumber: "SN2026-509",
        class: "7",
        section: "A",
        gender: "Female",
        dateOfBirth: "2014-05-07",
        fatherName: "Murali Krishna",
        motherName: "Swathi Krishna",
        phone: "9701442290",
        motherPhone: "9701442291",
        address: "Temple Street, Ghanpur",
        totalFeeAmount: 24000,
        totalFeesPaid: 15000,
        totalConcessionAmount: 0,
        totalFeesDue: 9000,
        feeStatus: "partial",
        feeHeads: [
          { name: "Tuition Fee", committed: 16000 },
          { name: "Transport Fee", committed: 6000 },
          { name: "Examination Fee", committed: 2000 }
        ]
      },
      {
        id: "stu_108",
        studentName: "Devansh Patel",
        admissionNumber: "SN2026-612",
        class: "Nur",
        section: "A",
        gender: "Male",
        dateOfBirth: "2021-10-03",
        fatherName: "Mahendar Patel",
        motherName: "Pooja Patel",
        phone: "9618229011",
        motherPhone: "",
        address: "New Colony, Ghanpur",
        totalFeeAmount: 16000,
        totalFeesPaid: 16000,
        totalConcessionAmount: 0,
        totalFeesDue: 0,
        feeStatus: "paid",
        feeHeads: [
          { name: "Tuition Fee", committed: 13000 },
          { name: "Books & Supplies", committed: 3000 }
        ]
      },
      {
        id: "stu_109",
        studentName: "Kaveri Chary",
        admissionNumber: "SN2026-277",
        class: "8",
        section: "A",
        gender: "Female",
        dateOfBirth: "2013-07-19",
        fatherName: "Rama Chary",
        motherName: "Saritha Chary",
        phone: "9949877123",
        motherPhone: "",
        address: "Subhash Nagar, Ghanpur",
        totalFeeAmount: 26000,
        totalFeesPaid: 0,
        totalConcessionAmount: 0,
        totalFeesDue: 26000,
        feeStatus: "pending",
        feeHeads: [
          { name: "Tuition Fee", committed: 18000 },
          { name: "Transport Fee", committed: 6000 },
          { name: "Examination Fee", committed: 2000 }
        ]
      },
      {
        id: "stu_110",
        studentName: "Vikramaditya Rao",
        admissionNumber: "SN2026-198",
        class: "10",
        section: "B",
        gender: "Male",
        dateOfBirth: "2011-04-26",
        fatherName: "Narasimha Rao",
        motherName: "Vani Rao",
        phone: "9866311904",
        motherPhone: "9866311905",
        address: "Bypass Road, Bhupalpally",
        totalFeeAmount: 32000,
        totalFeesPaid: 32000,
        totalConcessionAmount: 0,
        totalFeesDue: 0,
        feeStatus: "paid",
        feeHeads: [
          { name: "Tuition Fee", committed: 20000 },
          { name: "Transport Fee", committed: 8000 },
          { name: "Books & Supplies", committed: 2500 },
          { name: "Examination Fee", committed: 1500 }
        ]
      }
    ];

    const payments = [
      {
        id: "pay_901",
        studentId: "stu_101",
        studentName: "Karthik Goud",
        class: "10",
        section: "A",
        admissionNo: "SN2026-104",
        parentName: "Ramesh Goud",
        mobile: "9849012345",
        amountPaid: 12000,
        balanceDue: 10000,
        paymentMethod: "UPI",
        paymentType: "Term 2 Fee",
        receiptNumber: "RCP-2026-0418",
        transactionId: "UPI4189027311",
        status: "completed",
        createdAt: isoDaysAgo(0),
        createdByUsername: "Venkatesh Sharma",
        academicYear: "2026-27",
        feeItems: [
          { name: "Tuition Fee", periodOrMonth: "Term 2", amount: 9000 },
          { name: "Transport Fee", periodOrMonth: "Oct–Dec", amount: 3000 }
        ]
      },
      {
        id: "pay_902",
        studentId: "stu_104",
        studentName: "Sai Charan Teja",
        class: "9",
        section: "A",
        admissionNo: "SN2026-142",
        parentName: "Venkanna Teja",
        mobile: "9912045671",
        amountPaid: 14000,
        balanceDue: 0,
        paymentMethod: "Cash",
        paymentType: "Final Term",
        receiptNumber: "RCP-2026-0417",
        transactionId: "",
        status: "completed",
        createdAt: isoDaysAgo(1),
        createdByUsername: "Venkatesh Sharma",
        academicYear: "2026-27",
        feeItems: [
          { name: "Tuition Fee", periodOrMonth: "Term 3", amount: 10000 },
          { name: "Transport Fee", periodOrMonth: "Jan–Mar", amount: 4000 }
        ]
      },
      {
        id: "pay_903",
        studentId: "stu_102",
        studentName: "Sahithi Goud",
        class: "7",
        section: "B",
        admissionNo: "SN2026-318",
        parentName: "Ramesh Goud",
        mobile: "9849012345",
        amountPaid: 10000,
        balanceDue: 0,
        paymentMethod: "Bank",
        paymentType: "Term 3 Fee",
        receiptNumber: "RCP-2026-0416",
        transactionId: "NEFT9902184",
        status: "completed",
        createdAt: isoDaysAgo(2),
        createdByUsername: "Srinivas Reddy",
        academicYear: "2026-27",
        feeItems: [
          { name: "Tuition Fee", periodOrMonth: "Final", amount: 8000 },
          { name: "Examination Fee", periodOrMonth: "Annual", amount: 2000 }
        ]
      },
      {
        id: "pay_904",
        studentId: "stu_107",
        studentName: "Ananya Sree",
        class: "7",
        section: "A",
        admissionNo: "SN2026-509",
        parentName: "Murali Krishna",
        mobile: "9701442290",
        amountPaid: 9500,
        balanceDue: 9000,
        paymentMethod: "Cash",
        paymentType: "Term 2 Fee",
        receiptNumber: "RCP-2026-0415",
        transactionId: "",
        status: "completed",
        createdAt: isoDaysAgo(3),
        createdByUsername: "Venkatesh Sharma",
        academicYear: "2026-27",
        feeItems: [
          { name: "Tuition Fee", periodOrMonth: "Term 2", amount: 7500 },
          { name: "Transport Fee", periodOrMonth: "Term 2", amount: 2000 }
        ]
      },
      {
        id: "pay_905",
        studentId: "stu_105",
        studentName: "Niharika Verma",
        class: "9",
        section: "B",
        admissionNo: "SN2026-205",
        parentName: "Satyanarayana Verma",
        mobile: "9848234510",
        amountPaid: 12000,
        balanceDue: 16000,
        paymentMethod: "Card",
        paymentType: "Term 1 Fee",
        receiptNumber: "RCP-2026-0414",
        transactionId: "POS882104",
        status: "completed",
        createdAt: isoDaysAgo(4),
        createdByUsername: "Venkatesh Sharma",
        academicYear: "2026-27",
        feeItems: [
          { name: "Tuition Fee", periodOrMonth: "Term 1", amount: 12000 }
        ]
      },
      {
        id: "pay_906",
        studentId: "stu_103",
        studentName: "Harshitha Reddy",
        class: "10",
        section: "A",
        admissionNo: "SN2026-089",
        parentName: "Prabhakar Reddy",
        mobile: "9440199821",
        amountPaid: 8500,
        balanceDue: 12000,
        paymentMethod: "UPI",
        paymentType: "Tuition Fee",
        receiptNumber: "RCP-2026-0413",
        transactionId: "UPI77120344",
        status: "completed",
        createdAt: isoDaysAgo(5),
        createdByUsername: "Srinivas Reddy",
        academicYear: "2026-27",
        feeItems: [
          { name: "Tuition Fee", periodOrMonth: "Installment 2", amount: 8500 }
        ]
      },
      {
        id: "pay_907",
        studentId: "stu_106",
        studentName: "Rohan Kumar Naik",
        class: "5",
        section: "A",
        admissionNo: "SN2026-411",
        parentName: "Bikshapathi Naik",
        mobile: "9000188234",
        amountPaid: 7000,
        balanceDue: 6000,
        paymentMethod: "Cash",
        paymentType: "Term 2 Fee",
        receiptNumber: "RCP-2026-0412",
        transactionId: "",
        status: "completed",
        createdAt: isoDaysAgo(6),
        createdByUsername: "Venkatesh Sharma",
        academicYear: "2026-27",
        feeItems: [
          { name: "Tuition Fee", periodOrMonth: "Term 2", amount: 7000 }
        ]
      },
      {
        id: "pay_908",
        studentId: "stu_101",
        studentName: "Karthik Goud",
        class: "10",
        section: "A",
        admissionNo: "SN2026-104",
        parentName: "Ramesh Goud",
        mobile: "9849012345",
        amountPaid: 10000,
        balanceDue: 22000,
        paymentMethod: "Cash",
        paymentType: "Term 1 Fee",
        receiptNumber: "RCP-2026-0304",
        transactionId: "",
        status: "completed",
        createdAt: isoDaysAgo(24),
        createdByUsername: "Venkatesh Sharma",
        academicYear: "2026-27",
        feeItems: [
          { name: "Tuition Fee", periodOrMonth: "Term 1", amount: 7500 },
          { name: "Books & Supplies", periodOrMonth: "Annual", amount: 2500 }
        ]
      },
      {
        id: "pay_909",
        studentId: "stu_101",
        studentName: "Karthik Goud",
        class: "10",
        section: "A",
        admissionNo: "SN2026-104",
        parentName: "Ramesh Goud",
        mobile: "9849012345",
        amountPaid: 5000,
        balanceDue: 32000,
        paymentMethod: "Cheque",
        paymentType: "Admission Deposit",
        receiptNumber: "RCP-2026-0211",
        transactionId: "CHQ004192",
        status: "cancelled",
        createdAt: isoDaysAgo(40),
        createdByUsername: "Venkatesh Sharma",
        academicYear: "2026-27",
        feeItems: [
          { name: "Tuition Fee", periodOrMonth: "Cancelled Entry", amount: 5000 }
        ]
      },
      {
        id: "pay_910",
        studentId: "stu_102",
        studentName: "Sahithi Goud",
        class: "7",
        section: "B",
        admissionNo: "SN2026-318",
        parentName: "Ramesh Goud",
        mobile: "9849012345",
        amountPaid: 14000,
        balanceDue: 10000,
        paymentMethod: "UPI",
        paymentType: "Term 1 & 2 Fee",
        receiptNumber: "RCP-2026-0288",
        transactionId: "UPI1109234",
        status: "completed",
        createdAt: isoDaysAgo(32),
        createdByUsername: "Venkatesh Sharma",
        academicYear: "2026-27",
        feeItems: [
          { name: "Tuition Fee", periodOrMonth: "Term 1 & 2", amount: 8000 },
          { name: "Transport Fee", periodOrMonth: "Annual", amount: 6000 }
        ]
      }
    ];

    const expenses = [
      {
        id: "exp_01",
        vendor: "TSNPDCL Electricity Board",
        description: "Monthly campus power bill",
        category: "Electricity",
        amount: 14800,
        date: isoDaysAgo(1),
        paymentMethod: "Online",
        status: "paid",
        voucherNo: 214,
        vouchers: [
          { id: "dv_214", voucherNo: 214, paidTo: "TSNPDCL Ghanpur", amount: 14800 }
        ]
      },
      {
        id: "exp_02",
        vendor: "Sri Sai Fuels",
        description: "Diesel refill for Bus 4 & Bus 2",
        category: "Transport Diesel",
        amount: 18500,
        date: isoDaysAgo(2),
        paymentMethod: "Cash",
        status: "paid",
        voucherNo: 213,
        vouchers: [
          { id: "dv_213", voucherNo: 213, paidTo: "Sri Sai Fuels Pump", amount: 18500 }
        ]
      },
      {
        id: "exp_03",
        vendor: "Navabharat Stationers",
        description: "Exam answer booklets & chalk",
        category: "Stationery",
        amount: 6400,
        date: isoDaysAgo(4),
        paymentMethod: "Cash",
        status: "paid",
        voucherNo: 212,
        vouchers: [
          { id: "dv_212", voucherNo: 212, paidTo: "Navabharat Stationers", amount: 6400 }
        ]
      },
      {
        id: "exp_04",
        vendor: "Telangana Science Suppliers",
        description: "Physics & Chemistry lab glassware",
        category: "Lab Supplies",
        amount: 11200,
        date: isoDaysAgo(8),
        paymentMethod: "Online",
        status: "paid",
        voucherNo: 211,
        vouchers: []
      },
      {
        id: "exp_05",
        vendor: "Ramesh Electrical Works",
        description: "Classroom ceiling fan & wiring repair",
        category: "Maintenance",
        amount: 3900,
        date: isoDaysAgo(11),
        paymentMethod: "Cash",
        status: "paid",
        voucherNo: 210,
        vouchers: [
          { id: "dv_210", voucherNo: 210, paidTo: "Ramesh Electricals", amount: 3900 }
        ]
      }
    ];

    const staffDirectory = {
      teachers: [
        {
          id: "tch_104",
          fullName: "Anitha Kumari",
          subject: "Mathematics",
          employeeId: "TCH104",
          status: "active",
          phone: "9848011223",
          biometricUserId: "BIO-104",
          baseSalary: 38000,
          joiningDate: "2021-06-15",
          employmentType: "full_time"
        },
        {
          id: "tch_105",
          fullName: "Suresh Babu",
          subject: "Physical Science",
          employeeId: "TCH105",
          status: "active",
          phone: "9848022334",
          biometricUserId: "BIO-105",
          baseSalary: 36000,
          joiningDate: "2022-07-01",
          employmentType: "full_time"
        },
        {
          id: "tch_106",
          fullName: "Lakshmi Narayana",
          subject: "English",
          employeeId: "TCH106",
          status: "active",
          phone: "9848033445",
          biometricUserId: "BIO-106",
          baseSalary: 34500,
          joiningDate: "2020-06-10",
          employmentType: "full_time"
        },
        {
          id: "tch_107",
          fullName: "Praveen Kumar",
          subject: "Social Studies",
          employeeId: "TCH107",
          status: "active",
          phone: "9848044556",
          biometricUserId: "BIO-107",
          baseSalary: 32000,
          joiningDate: "2023-06-12",
          employmentType: "part_time_morning"
        },
        {
          id: "tch_108",
          fullName: "Meena Joshi",
          subject: "Hindi",
          employeeId: "TCH108",
          status: "inactive",
          phone: "9848055667",
          biometricUserId: "",
          baseSalary: 29000,
          joiningDate: "2022-08-05",
          employmentType: "part_time_afternoon"
        }
      ],
      drivers: [
        { id: "drv_012", name: "Mahesh Yadav", phone: "9849100201", vehicleNo: "TS-20-UA-4412", licenseNo: "TG20201800412", status: "active" },
        { id: "drv_013", name: "Raju Naik", phone: "9849100202", vehicleNo: "TS-20-UA-4419", licenseNo: "TG20191400289", status: "active" }
      ],
      office: [
        { id: "off_01", displayName: "Raghavendra Rao", role: "super_admin", email: "super@srinarayana.edu.in", status: "active" },
        { id: "off_02", displayName: "Srinivas Reddy", role: "admin", email: "admin@srinarayana.edu.in", status: "active" },
        { id: "off_03", displayName: "Dr. Padmavathi Devi", role: "principal", email: "principal@srinarayana.edu.in", status: "active" },
        { id: "off_04", displayName: "Venkatesh Sharma", role: "accountant", email: "accounts@srinarayana.edu.in", status: "active" },
        { id: "off_05", displayName: "Kiran Kumar", role: "settings_manager", email: "settings@srinarayana.edu.in", status: "active" }
      ],
      other: [
        { id: "oth_01", displayName: "Malleshwari Devi", role: "clerk", email: "office@srinarayana.edu.in", status: "active" }
      ]
    };

    const leaveRequests = [
      {
        id: "lr_01",
        teacherId: "tch_105",
        teacherName: "Suresh Babu",
        leaveType: "Casual Leave",
        fromDate: isoDaysAhead(2),
        toDate: isoDaysAhead(3),
        reason: "Attending sister's wedding ceremony in Warangal.",
        status: "pending",
        requestedAt: isoDaysAgo(1)
      },
      {
        id: "lr_02",
        teacherId: "tch_107",
        teacherName: "Praveen Kumar",
        leaveType: "Medical Leave",
        fromDate: isoDaysAhead(1),
        toDate: isoDaysAhead(1),
        reason: "Follow-up dental checkup in morning hours.",
        status: "pending",
        requestedAt: isoDaysAgo(0)
      },
      {
        id: "lr_03",
        teacherId: "tch_106",
        teacherName: "Lakshmi Narayana",
        leaveType: "Casual Leave",
        fromDate: isoDaysAgo(5),
        toDate: isoDaysAgo(5),
        reason: "Personal bank documentation work.",
        status: "approved",
        requestedAt: isoDaysAgo(7)
      },
      {
        id: "lr_04",
        teacherId: "tch_108",
        teacherName: "Meena Joshi",
        leaveType: "Earned Leave",
        fromDate: isoDaysAgo(10),
        toDate: isoDaysAgo(8),
        reason: "Outstation travel during exam week.",
        status: "rejected",
        requestedAt: isoDaysAgo(12)
      }
    ];

    const changeRequests = [
      {
        id: "cr_01",
        entity: "student_fee",
        entityId: "stu_103_harshitha",
        action: "edit",
        patch: { totalConcessionAmount: 2000, reason: "Merit scholarship", updatedPhone: "9440199821" },
        note: "Apply merit concession for Class 10 topper",
        status: "pending",
        requestedByName: "Venkatesh Sharma",
        createdAt: isoDaysAgo(1)
      },
      {
        id: "cr_02",
        entity: "fee_payment",
        entityId: "pay_909_chq",
        action: "delete",
        note: "Remove duplicate cancelled cheque entry RCP-2026-0211",
        status: "pending",
        requestedByName: "Venkatesh Sharma",
        createdAt: isoDaysAgo(2)
      },
      {
        id: "cr_03",
        entity: "student_profile",
        entityId: "stu_106_rohan",
        action: "edit",
        patch: { address: "Peddapur Thanda, Ghanpur", busRoute: "R-04" },
        note: "Updated residential stop details",
        status: "approved",
        requestedByName: "Malleshwari Devi",
        createdAt: isoDaysAgo(5)
      }
    ];

    const tasks = [
      {
        id: "tsk_01",
        teacherId: "tch_104",
        teacherName: "Anitha Kumari",
        title: "Verify Class 10 Math SA-1 notebooks",
        description: "Check Section A & B registers before Friday inspection.",
        dueDate: isoDaysAhead(2),
        status: "assigned"
      },
      {
        id: "tsk_02",
        teacherId: "tch_104",
        teacherName: "Anitha Kumari",
        title: "Prepare Olympiad practice worksheet",
        description: "15 algebra & trigonometry problems for top 10 students.",
        dueDate: isoDaysAhead(4),
        status: "assigned"
      },
      {
        id: "tsk_03",
        teacherId: "tch_105",
        teacherName: "Suresh Babu",
        title: "Inspect Science Lab safety kits",
        description: "Confirm first-aid box & fire extinguisher expiry dates.",
        dueDate: isoDaysAhead(3),
        status: "assigned"
      },
      {
        id: "tsk_04",
        teacherId: "tch_104",
        teacherName: "Anitha Kumari",
        title: "Submit monthly syllabus completion log",
        description: "Chapters 1–6 signed by HOD.",
        dueDate: isoDaysAgo(2),
        status: "done"
      }
    ];

    const exams = [
      {
        id: "ex_01",
        name: "Midterm Assessment 2026",
        examType: "midterm",
        className: "10",
        section: "A",
        academicYearId: "ay_2026",
        startDate: isoDaysAhead(10),
        endDate: isoDaysAhead(15),
        maxMarks: 100,
        status: "published",
        timetable: [
          { subject: "Telugu", date: isoDaysAhead(10), time: "09:30 AM – 12:30 PM", maxMarks: 100 },
          { subject: "English", date: isoDaysAhead(11), time: "09:30 AM – 12:30 PM", maxMarks: 100 },
          { subject: "Mathematics", date: isoDaysAhead(12), time: "09:30 AM – 12:30 PM", maxMarks: 100 },
          { subject: "Physical Science", date: isoDaysAhead(14), time: "09:30 AM – 12:30 PM", maxMarks: 100 },
          { subject: "Social Studies", date: isoDaysAhead(15), time: "09:30 AM – 12:30 PM", maxMarks: 100 }
        ],
        instructions: [
          "Report to the examination hall 20 minutes before the bell.",
          "Carry school ID card and blue/black ballpoint pens only.",
          "Electronic watches and calculators are not permitted."
        ]
      },
      {
        id: "ex_02",
        name: "Unit Test 2",
        examType: "unit_test",
        className: "10",
        section: "",
        academicYearId: "ay_2026",
        startDate: isoDaysAhead(28),
        endDate: isoDaysAhead(30),
        maxMarks: 25,
        status: "scheduled",
        timetable: [
          { subject: "Mathematics", date: isoDaysAhead(28), time: "10:00 AM – 11:00 AM", maxMarks: 25 },
          { subject: "Science", date: isoDaysAhead(29), time: "10:00 AM – 11:00 AM", maxMarks: 25 }
        ],
        instructions: [
          "Regular classes continue after 11:15 AM."
        ]
      },
      {
        id: "ex_03",
        name: "Quarterly Assessment",
        examType: "midterm",
        className: "7",
        section: "B",
        academicYearId: "ay_2026",
        startDate: isoDaysAhead(12),
        endDate: isoDaysAhead(16),
        maxMarks: 80,
        status: "published",
        timetable: [
          { subject: "English", date: isoDaysAhead(12), time: "09:30 AM – 12:00 PM", maxMarks: 80 },
          { subject: "Mathematics", date: isoDaysAhead(14), time: "09:30 AM – 12:00 PM", maxMarks: 80 },
          { subject: "General Science", date: isoDaysAhead(16), time: "09:30 AM – 12:00 PM", maxMarks: 80 }
        ],
        instructions: [
          "Parents must clear Term 2 dues before collecting printed progress reports."
        ]
      }
    ];

    const notices = [
      {
        id: "nt_01",
        title: "Midterm Examination Hall Tickets Published",
        body: "Hall tickets for Class 7 and Class 10 Midterm Assessments are now live in the Parent Portal. Students must carry printed copies or show digital verification.",
        category: "exam",
        audienceRoles: ["parent", "teacher"],
        createdAt: isoDaysAgo(0)
      },
      {
        id: "nt_02",
        title: "Parent-Teacher Review — Saturday 10 AM",
        body: "Class teachers will review SA-1 notebooks and attendance progress with parents from 10:00 AM to 1:30 PM in respective classrooms.",
        category: "event",
        audienceRoles: [],
        createdAt: isoDaysAgo(1)
      },
      {
        id: "nt_03",
        title: "Term 2 Fee Installment Reminder",
        body: "Kindly clear pending Term 2 tuition and transport installments at the school accounts counter or web portal before the 15th of this month.",
        category: "fee",
        audienceRoles: ["parent"],
        createdAt: isoDaysAgo(2)
      },
      {
        id: "nt_04",
        title: "Campus Security & Biometric Punctuality",
        body: "All teaching staff are requested to mark attendance via GPS or campus kiosk before 09:00 AM sharp.",
        category: "school",
        audienceRoles: ["teacher"],
        createdAt: isoDaysAgo(4)
      },
      {
        id: "nt_05",
        title: "Second Saturday Declared Working for Class 10",
        body: "Special revision classes for SSC board students will run from 08:45 AM to 01:00 PM on Second Saturday.",
        category: "holiday",
        audienceRoles: ["teacher", "parent"],
        createdAt: isoDaysAgo(6)
      },
      {
        id: "nt_06",
        title: "Bus Route R-04 Minor Diversion Near Market",
        body: "Due to road widening near Ghanpur Cross, morning pickup at Market Junction will halt 50m ahead of the regular shed.",
        category: "emergency",
        audienceRoles: ["driver", "parent"],
        createdAt: isoDaysAgo(7)
      },
      {
        id: "nt_07",
        title: "Science Exhibition Project Submissions",
        body: "Students participating in District Science Fair must submit working model abstracts to Mr. Suresh Babu by Wednesday.",
        category: "event",
        audienceRoles: ["teacher", "parent"],
        createdAt: isoDaysAgo(9)
      },
      {
        id: "nt_08",
        title: "Annual Sports Day House Selections",
        body: "Physical Education selections for Classes 6–10 begin Monday afternoon during the 7th period.",
        category: "event",
        audienceRoles: [],
        createdAt: isoDaysAgo(11)
      },
      {
        id: "nt_09",
        title: "Accounts Audit & Voucher Reconciliation",
        body: "All petty cash debit vouchers for this month must be counter-signed by the Principal before Friday 4 PM.",
        category: "school",
        audienceRoles: ["accountant"],
        createdAt: isoDaysAgo(13)
      },
      {
        id: "nt_10",
        title: "Library Book Return Drive",
        body: "Students holding reference books for over 14 days must return or renew them prior to midterm exams.",
        category: "school",
        audienceRoles: ["parent", "teacher"],
        createdAt: isoDaysAgo(16)
      },
      {
        id: "nt_11",
        title: "Water Tank Cleaning & Campus Maintenance",
        body: "Routine overhead tank sanitization scheduled this Sunday; drinking water dispensers refilled Monday morning.",
        category: "school",
        audienceRoles: ["teacher", "driver", "accountant"],
        createdAt: isoDaysAgo(19)
      }
    ];

    const holidays = [
      { id: "hol_01", date: isoDaysAhead(3), title: "Staff Academic Review Briefing (3:30 PM)", type: "management_declared" },
      { id: "hol_02", date: isoDaysAhead(5), title: "Parent-Teacher Meeting — Half Day", type: "management_declared" },
      { id: "hol_03", date: isoDaysAhead(8), title: "Second Saturday Holiday (Classes 1–9)", type: "school" },
      { id: "hol_04", date: isoDaysAhead(10), title: "Midterm Examinations Commence", type: "exam" },
      { id: "hol_05", date: isoDaysAhead(18), title: "Public Holiday — Regional Festival", type: "public" }
    ];

    const homework = [
      {
        id: "hw_01",
        title: "Exercise 4.2 — Quadratic Equations (Q1–Q8)",
        description: "Solve using factorization method in your Classwork register. Show verification steps.",
        subject: "Mathematics",
        className: "10",
        section: "A",
        assignedDate: isoDaysAgo(1),
        dueDate: isoDaysAhead(1)
      },
      {
        id: "hw_02",
        title: "Refraction of Light — Ray Diagrams",
        description: "Draw neat labeled ray diagrams for convex lens cases 2 and 4.",
        subject: "Science",
        className: "10",
        section: "A",
        assignedDate: isoDaysAgo(2),
        dueDate: isoDaysAhead(0)
      },
      {
        id: "hw_03",
        title: "Formal Letter Writing Practice",
        description: "Write a letter to the Municipal Commissioner regarding street lighting.",
        subject: "English",
        className: "10",
        section: "A",
        assignedDate: isoDaysAgo(5),
        dueDate: isoDaysAgo(1)
      },
      {
        id: "hw_04",
        title: "Fractions & Decimals Worksheet #6",
        description: "Complete problems 1 to 12 in Mathematics practice notebook.",
        subject: "Mathematics",
        className: "7",
        section: "B",
        assignedDate: isoDaysAgo(1),
        dueDate: isoDaysAhead(2)
      },
      {
        id: "hw_05",
        title: "Nutrition in Plants — Short Notes",
        description: "Read Chapter 1 and write 5 key definitions.",
        subject: "Science",
        className: "7",
        section: "B",
        assignedDate: isoDaysAgo(3),
        dueDate: isoDaysAhead(3)
      }
    ];

    const teacherAttendanceRecords = buildMonthTeacherAttendance();

    const driver = {
      profile: {
        name: "Mahesh Yadav",
        employeeId: "DRV012",
        phone: "9849100201",
        licenseNo: "TG20201800412",
        licenseExpiry: "2029-08-31",
        busNo: "TS-20-UA-4412",
        busModel: "Eicher Skyline 42S",
        routeName: "Ghanpur – Bhupalpally",
        routeCode: "R-04",
        capacity: 42,
        routeKm: 18.4
      },
      stops: [
        { id: "0", name: "Bhupalpally Bus Stand", eta: "07:20 AM", landmark: "Main Arch" },
        { id: "1", name: "Vidya Nagar Cross", eta: "07:32 AM", landmark: "Water Tank" },
        { id: "2", name: "Peddapur Thanda", eta: "07:45 AM", landmark: "Panchayat Office" },
        { id: "3", name: "Ghanpur Market Junction", eta: "07:58 AM", landmark: "Old Clock Shed" },
        { id: "4", name: "Sri Narayana Campus", eta: "08:15 AM", landmark: "School Main Gate" }
      ],
      attendance: { marked: false, at: null },
      location: { permission: "background", precise: true, accuracy: 12, speed: 0, lastFixAt: Date.now() - 4000 },
      journey: {
        status: "idle", // "idle" | "active" | "completed"
        mode: "morning",
        startedAt: null,
        endedAt: null,
        nextStopIndex: 0,
        counts: {},
        distanceKm: 0
      }
    };

    return {
      school: {
        name: "Sri Narayana High School",
        address: "Ghanpur, Jayashankar Bhupalpally-506135",
        adminPhone: "6300038389",
        academicYear: "2026-27"
      },
      users,
      students,
      payments,
      expenses,
      staffDirectory,
      leaveRequests,
      changeRequests,
      tasks,
      exams,
      notices,
      holidays,
      homework,
      teacherAttendance: {
        records: teacherAttendanceRecords,
        requireSelfie: false,
        bypassGps: false,
        gpsSim: "ok", // "ok" | "near" | "far" | "weak" | "denied"
        pendingOffline: 0
      },
      parent: {
        linkedIds: ["stu_101", "stu_102"],
        selectedChildId: "stu_101",
        attendanceMonth: currentMonthKey,
        pushPrefs: {
          fees: true,
          attendance: true,
          homework: true,
          notices: true,
          exams: true
        }
      },
      driver,
      portalConfig: {
        parentPortal: true,
        teacherPortal: true,
        driverPortal: true
      }
    };
  };
})();
