/* ==========================================================================
   Auth, Registration, Desktop-Only Role Gate & Support Screens
   ========================================================================== */
(function () {
  window.App = window.App || {};

  let loginId = "";
  let loginPassword = "";
  let showPass = false;
  let loginError = "";
  let loginLoading = false;

  let newUserForm = {
    fullName: "",
    loginId: "",
    phone: "",
    email: "",
    role: "teacher",
    subject: "",
    address: "",
    password: "",
    confirmPassword: ""
  };
  let newUserShowPass = false;
  let newUserError = "";
  let newUserSuccess = null;

  function renderLogin() {
    const { store, icon, esc } = window.App;
    const isDark = store.theme === "dark";
    const quickRoles = [
      { role: "super_admin", label: "Super Admin", id: "SUPER01" },
      { role: "admin", label: "Admin", id: "ADM001" },
      { role: "principal", label: "Principal", id: "PRN001" },
      { role: "accountant", label: "Accountant", id: "ACC001" },
      { role: "teacher", label: "Teacher", id: "TCH104" },
      { role: "parent", label: "Parent", id: "PAR201" },
      { role: "driver", label: "Driver", id: "DRV012" },
      { role: "settings_manager", label: "Settings Mgr", id: "SET001" }
    ];

    return `
      <div class="auth-screen screen-enter">
        <div class="auth-top">
          <div class="auth-brand-row">
            <img src="assets/logo.svg" alt="NarayanaOS Crest" />
            <div>
              <div style="font-size:13.5px;font-weight:750;letter-spacing:-0.01em">NARAYANAOS</div>
              <div class="t-caption">Sri Narayana High School</div>
            </div>
          </div>
          <button type="button" class="icon-btn bordered" data-action="toggle-theme" aria-label="Toggle theme">
            ${icon(isDark ? "sun" : "moon", 17)}
          </button>
        </div>

        <div class="auth-title-block">
          <h1>Sign in to workspace</h1>
          <p>Use your institutional ID or registered email to continue.</p>
        </div>

        <form class="auth-form-card" id="login-form" novalidate>
          <div class="field-group">
            <label class="field-label" for="login-id-input">Login ID or Email</label>
            <div class="input-box">
              <span style="color:var(--mute)">${icon("user", 16)}</span>
              <input id="login-id-input" type="text" autocomplete="username" placeholder="E.g. TCH104 or PAR201" value="${esc(loginId)}" />
            </div>
          </div>

          <div class="field-group">
            <label class="field-label" for="login-pass-input">Password</label>
            <div class="input-box">
              <span style="color:var(--mute)">${icon("lock", 16)}</span>
              <input id="login-pass-input" type="${showPass ? "text" : "password"}" autocomplete="current-password" placeholder="Enter password" value="${esc(loginPassword)}" />
              <button type="button" class="icon-btn" style="width:28px;height:28px" id="login-eye-btn" aria-label="${showPass ? "Hide password" : "Show password"}">
                ${icon(showPass ? "eyeOff" : "eye", 16)}
              </button>
            </div>
          </div>

          ${loginError ? `
            <div class="notice-banner bad" role="alert">
              ${icon("alert", 16)}
              <span>${esc(loginError)}</span>
            </div>
          ` : ""}

          <div class="auth-row-between">
            <button type="button" class="check-row" id="remember-toggle-btn" role="checkbox" aria-checked="${store.rememberMe}">
              <span class="check-box ${store.rememberMe ? "checked" : ""}">
                ${store.rememberMe ? icon("check", 12) : ""}
              </span>
              <span>Remember me</span>
            </button>
            <button type="button" style="color:var(--brand);font-weight:600" id="forgot-pass-btn">
              Forgot password?
            </button>
          </div>

          <button type="submit" class="btn btn-primary btn-block" ${loginLoading ? "disabled" : ""}>
            ${loginLoading ? "Verifying session..." : `Sign in ${icon("arrowRight", 16)}`}
          </button>

          <button type="button" class="btn btn-secondary btn-block" data-action="nav" data-route="/new-user">
            New user? Request an account
          </button>

          <div class="auth-quick-panel">
            <div class="t-overline">Demo Quick Sign-In (8 Roles)</div>
            <div class="chip-strip">
              ${quickRoles.map((r) => `
                <button type="button" class="chip" data-action="quick-login" data-role="${r.role}" title="Sign in as ${r.label} (${r.id})">
                  <span>${esc(r.label)}</span>
                  <span class="mono" style="font-size:10px;opacity:0.65">${r.id}</span>
                </button>
              `).join("")}
            </div>
          </div>
        </form>

        <div class="auth-motto">LEARN · GROW · ACHIEVE</div>
      </div>
    `;
  }

  function bindLogin(root) {
    const idInput = root.querySelector("#login-id-input");
    const passInput = root.querySelector("#login-pass-input");
    const form = root.querySelector("#login-form");
    if (idInput) {
      idInput.addEventListener("input", (e) => {
        const val = e.target.value;
        loginId = val.includes("@") ? val : val.toUpperCase();
        e.target.value = loginId;
      });
    }
    if (passInput) {
      passInput.addEventListener("input", (e) => {
        loginPassword = e.target.value;
      });
    }
    const eye = root.querySelector("#login-eye-btn");
    if (eye) {
      eye.addEventListener("click", () => {
        showPass = !showPass;
        window.App.render();
      });
    }
    const rem = root.querySelector("#remember-toggle-btn");
    if (rem) {
      rem.addEventListener("click", () => {
        window.App.store.rememberMe = !window.App.store.rememberMe;
        window.App.emit();
      });
    }
    const forgot = root.querySelector("#forgot-pass-btn");
    if (forgot) {
      forgot.addEventListener("click", () => {
        window.App.showToast("Contact the school office to reset your password.");
      });
    }
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!loginId.trim() || !loginPassword.trim()) {
          loginError = "Please enter your Login ID and password.";
          window.App.render();
          const card = document.querySelector("#login-form");
          if (card) card.classList.add("anim-shake");
          return;
        }
        loginError = "";
        loginLoading = true;
        window.App.render();

        const norm = loginId.trim().toUpperCase();
        const users = window.App.store.data.users;
        const matched = Object.values(users).find(
          (u) => u.employeeId.toUpperCase() === norm || u.email.toUpperCase() === norm
        );
        setTimeout(() => {
          loginLoading = false;
          if (!matched && loginPassword.length < 4) {
            loginError = "Wrong login ID or password. Please try again.";
            window.App.render();
            const card = document.querySelector("#login-form");
            if (card) card.classList.add("anim-shake");
            return;
          }
          const role = matched ? matched.role : "teacher";
          loginId = "";
          loginPassword = "";
          window.App.loginAsRole(role);
          window.App.showToast(`Signed in as ${window.App.store.session.user.displayName}`);
        }, 280);
      });
    }
  }

  function renderNewUser() {
    const { icon, esc } = window.App;
    const roles = [
      { value: "teacher", label: "Teacher" },
      { value: "parent", label: "Parent" },
      { value: "accountant", label: "Accountant" },
      { value: "driver", label: "Driver" },
      { value: "principal", label: "Principal" }
    ];

    if (newUserSuccess) {
      return `
        <div class="auth-screen screen-enter">
          <button type="button" class="btn btn-secondary btn-sm" style="align-self:flex-start" data-action="nav" data-route="/login">
            ${icon("arrowLeft", 15)} Back to login
          </button>
          <div class="panel panel-pad" style="margin-top:16px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:12px;padding:24px 18px">
            <div class="glyph-box ok" style="width:52px;height:52px;border-radius:14px">${icon("checkCircle", 26)}</div>
            <div class="t-display" style="font-size:20px">Waiting for admin approval</div>
            <div class="t-sub" style="line-height:1.5">${esc(newUserSuccess.message)}</div>
            <div class="notice-banner brand" style="width:100%;text-align:left">
              ${icon("shield", 16)}
              <span>Request ID: <strong class="mono">${esc(newUserSuccess.requestId)}</strong>. You can login with the same Login ID after the admin approves your account.</span>
            </div>
            <button type="button" class="btn btn-primary btn-block" id="nu-done-btn">Back to login</button>
          </div>
        </div>
      `;
    }

    return `
      <div class="auth-screen screen-enter">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <button type="button" class="btn btn-secondary btn-sm" data-action="nav" data-route="/login">
            ${icon("arrowLeft", 15)} Back to login
          </button>
          <span class="tag brand">NEW USER</span>
        </div>

        <div class="auth-title-block">
          <h1>Request an account</h1>
          <p>Enter your details. Admin will verify the request and activate your login.</p>
        </div>

        <form class="auth-form-card" id="new-user-form" novalidate>
          <div class="field-group">
            <label class="field-label">Full Name *</label>
            <div class="input-box"><input data-nu="fullName" placeholder="Enter full name" value="${esc(newUserForm.fullName)}" /></div>
          </div>
          <div class="field-group">
            <label class="field-label">Login ID *</label>
            <div class="input-box"><input data-nu="loginId" placeholder="Example: TCH1042" value="${esc(newUserForm.loginId)}" /></div>
          </div>
          <div class="field-group">
            <label class="field-label">Phone Number *</label>
            <div class="input-box"><input data-nu="phone" type="tel" placeholder="10-digit mobile number" value="${esc(newUserForm.phone)}" /></div>
          </div>
          <div class="field-group">
            <label class="field-label">Email (Optional)</label>
            <div class="input-box"><input data-nu="email" type="email" placeholder="name@email.com" value="${esc(newUserForm.email)}" /></div>
          </div>
          <div class="field-group">
            <label class="field-label">Role *</label>
            <div class="chip-strip">
              ${roles.map((r) => `
                <button type="button" class="chip ${newUserForm.role === r.value ? "active" : ""}" data-nu-role="${r.value}">
                  ${r.label}
                </button>
              `).join("")}
            </div>
          </div>
          <div class="field-group">
            <label class="field-label">${newUserForm.role === "teacher" ? "Subject *" : "Subject (Optional)"}</label>
            <div class="input-box"><input data-nu="subject" placeholder="Example: Mathematics" value="${esc(newUserForm.subject)}" /></div>
          </div>
          <div class="field-group">
            <label class="field-label">Address (Optional)</label>
            <div class="input-box"><input data-nu="address" placeholder="Village / town" value="${esc(newUserForm.address)}" /></div>
          </div>
          <div class="field-group">
            <label class="field-label">Password *</label>
            <div class="input-box">
              <input data-nu="password" type="${newUserShowPass ? "text" : "password"}" placeholder="At least 8 characters" value="${esc(newUserForm.password)}" />
              <button type="button" class="icon-btn" style="width:28px;height:28px" id="nu-eye-btn">
                ${icon(newUserShowPass ? "eyeOff" : "eye", 16)}
              </button>
            </div>
          </div>
          <div class="field-group">
            <label class="field-label">Confirm Password *</label>
            <div class="input-box">
              <input data-nu="confirmPassword" type="${newUserShowPass ? "text" : "password"}" placeholder="Re-enter password" value="${esc(newUserForm.confirmPassword)}" />
            </div>
          </div>

          ${newUserError ? `
            <div class="notice-banner bad" role="alert">
              ${icon("alert", 16)}
              <span>${esc(newUserError)}</span>
            </div>
          ` : ""}

          <button type="submit" class="btn btn-primary btn-block">Send request to admin</button>
          <div class="t-caption" style="text-align:center;line-height:1.45">
            The account stays disabled until an admin approves it. You will use this same Login ID and password after approval.
          </div>
        </form>
      </div>
    `;
  }

  function bindNewUser(root) {
    if (newUserSuccess) {
      const done = root.querySelector("#nu-done-btn");
      if (done) {
        done.addEventListener("click", () => {
          newUserSuccess = null;
          newUserError = "";
          window.App.navigate("/login", { replace: true });
        });
      }
      return;
    }

    root.querySelectorAll("[data-nu]").forEach((inp) => {
      inp.addEventListener("input", (e) => {
        const key = e.target.getAttribute("data-nu");
        let val = e.target.value;
        if (key === "loginId") {
          val = val.toUpperCase();
          e.target.value = val;
        }
        newUserForm[key] = val;
      });
    });

    root.querySelectorAll("[data-nu-role]").forEach((btn) => {
      btn.addEventListener("click", () => {
        newUserForm.role = btn.getAttribute("data-nu-role");
        window.App.render();
      });
    });

    const eye = root.querySelector("#nu-eye-btn");
    if (eye) {
      eye.addEventListener("click", () => {
        newUserShowPass = !newUserShowPass;
        window.App.render();
      });
    }

    const form = root.querySelector("#new-user-form");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!newUserForm.fullName.trim() || !newUserForm.loginId.trim() || !newUserForm.phone.trim()) {
          newUserError = "Please enter your full name, Login ID and phone number.";
          window.App.render();
          return;
        }
        if (newUserForm.role === "teacher" && !newUserForm.subject.trim()) {
          newUserError = "Please enter the subject you teach.";
          window.App.render();
          return;
        }
        if (newUserForm.password.length < 8) {
          newUserError = "Password must be at least 8 characters.";
          window.App.render();
          return;
        }
        if (newUserForm.password !== newUserForm.confirmPassword) {
          newUserError = "Password and confirm password must match.";
          window.App.render();
          return;
        }
        newUserError = "";
        newUserSuccess = {
          requestId: "REQ-" + Math.floor(1000 + Math.random() * 9000),
          message: "Request sent to admin. Your account can be used after approval."
        };
        newUserForm = {
          fullName: "", loginId: "", phone: "", email: "",
          role: "teacher", subject: "", address: "", password: "", confirmPassword: ""
        };
        window.App.render();
      });
    }
  }

  function renderDesktopOnly() {
    const { store, icon, esc, initials } = window.App;
    const user = store.session.user || store.data.users.settings_manager;
    return `
      <div class="screen-pad screen-enter" style="padding-top:24px">
        <div style="display:flex;align-items:center;gap:12px">
          <div class="avatar lg">${esc(initials(user.displayName))}</div>
          <div style="flex:1;min-width:0">
            <div class="t-h2 truncate">${esc(user.displayName)}</div>
            <div class="t-sub">Desktop only · ${esc(user.employeeId)}</div>
          </div>
          <span class="tag warn">SETTINGS MANAGER</span>
        </div>

        <div>
          ${window.App.secHead("THIS ROLE IS DESKTOP ONLY")}
          <div class="panel">
            <div class="panel-pad" style="border-bottom:1px solid var(--border);display:flex;flex-direction:column;gap:8px">
              <div style="display:flex;align-items:center;gap:10px">
                <div class="glyph-box brand">${icon("monitor", 18)}</div>
                <div class="t-strong">Full Web Dashboard Required</div>
              </div>
              <div class="t-body" style="color:var(--ink-2)">
                Settings management needs the full dashboard — school configuration, roles and permissions aren't available on mobile. Sign in on a computer to continue.
              </div>
            </div>
            <button type="button" class="row-item" id="desktop-web-btn">
              <span class="glyph-box brand">${icon("external", 17)}</span>
              <div class="row-body">
                <div class="row-title">Open the web dashboard</div>
                <div class="row-sub">Use the same login details</div>
              </div>
              <span class="row-chev">${icon("chevronRight", 18)}</span>
            </button>
          </div>
        </div>

        <button type="button" class="btn btn-danger btn-block" id="desktop-logout-btn">
          ${icon("logout", 16)} Logout from this device
        </button>
      </div>
    `;
  }

  function bindDesktopOnly(root) {
    const webBtn = root.querySelector("#desktop-web-btn");
    if (webBtn) {
      webBtn.addEventListener("click", () => window.App.openWebsiteModal("/", "the web dashboard"));
    }
    const outBtn = root.querySelector("#desktop-logout-btn");
    if (outBtn) {
      outBtn.addEventListener("click", () => {
        window.App.logout();
        window.App.showToast("Logged out from this device");
      });
    }
  }

  function renderSupport() {
    const { store, icon, esc } = window.App;
    const phone = store.data.school.adminPhone;
    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;flex-direction:column;align-items:center;text-align:center;gap:8px;padding:12px 0">
          <div class="glyph-box brand" style="width:52px;height:52px;border-radius:14px">${icon("help", 24)}</div>
          <div class="t-display">Help & support</div>
          <div class="t-sub" style="max-width:280px">Questions about fees, attendance or the app? Contact the school admin.</div>
        </div>

        <div>
          ${window.App.secHead("CONTACT THE ADMIN")}
          <div class="panel panel-pad" style="display:flex;flex-direction:column;gap:14px">
            <div style="display:flex;align-items:center;gap:12px">
              <div class="glyph-box ok" style="width:44px;height:44px">${icon("phone", 20)}</div>
              <div>
                <div class="t-overline">School Admin</div>
                <div class="mono" style="font-size:21px;font-weight:700;letter-spacing:0.04em;color:var(--ink)">${esc(phone)}</div>
                <div class="t-caption">Tap below to call</div>
              </div>
            </div>
            <button type="button" class="btn btn-ok btn-block" id="support-call-btn">
              ${icon("phone", 16)} Call ${esc(phone)}
            </button>
          </div>
        </div>

        <div class="t-caption" style="text-align:center">
          For anything urgent, please visit the school office directly (${esc(store.data.school.address)}).
        </div>
      </div>
    `;
  }

  function bindSupport(root) {
    const btn = root.querySelector("#support-call-btn");
    if (btn) {
      btn.addEventListener("click", () => {
        window.App.showToast(`Dialing school admin (${window.App.store.data.school.adminPhone})...`);
      });
    }
  }

  window.App.screens = window.App.screens || {};
  window.App.screens.auth = {
    renderLogin, bindLogin,
    renderNewUser, bindNewUser,
    renderDesktopOnly, bindDesktopOnly,
    renderSupport, bindSupport
  };
})();
