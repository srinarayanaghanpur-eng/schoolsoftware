/* ==========================================================================
   Toast, Bottom Sheet, Center Dialog, Web Redirect, Selfie, Face & Tutorial Modals
   ========================================================================== */
(function () {
  window.App = window.App || {};

  let toastTimer = null;

  function showToast(msg) {
    const host = document.getElementById("toast-host");
    if (!host) return;
    if (toastTimer) clearTimeout(toastTimer);
    host.innerHTML = `
      <div class="toast-pill" role="status" aria-live="polite">
        <span style="color:var(--ok)">${window.App.icon("checkCircle", 16)}</span>
        <span>${window.App.esc(msg)}</span>
      </div>
    `;
    toastTimer = setTimeout(() => {
      host.innerHTML = "";
    }, 2600);
  }

  function closeModal() {
    const host = document.getElementById("modal-host");
    if (host) host.innerHTML = "";
  }

  function openBottomSheet({ title, bodyHtml, primaryLabel, primaryId, onPrimary, onMount }) {
    const host = document.getElementById("modal-host");
    if (!host) return;
    host.innerHTML = `
      <div class="modal-scrim" data-modal-scrim="1">
        <div class="sheet-drawer" role="dialog" aria-modal="true" aria-label="${window.App.esc(title)}">
          <div class="sheet-handle"></div>
          <div class="sheet-head">
            <span class="t-h2">${window.App.esc(title)}</span>
            <button type="button" class="icon-btn" id="modal-close-btn" aria-label="Close">
              ${window.App.icon("close", 18)}
            </button>
          </div>
          <div class="sheet-body">
            ${bodyHtml}
            ${primaryLabel ? `<button type="button" class="btn btn-primary btn-block" id="${primaryId || "modal-primary-btn"}">${window.App.esc(primaryLabel)}</button>` : ""}
          </div>
        </div>
      </div>
    `;
    host.querySelector("[data-modal-scrim]").addEventListener("click", (e) => {
      if (e.target.hasAttribute("data-modal-scrim")) closeModal();
    });
    document.getElementById("modal-close-btn").addEventListener("click", closeModal);
    if (primaryLabel && onPrimary) {
      document.getElementById(primaryId || "modal-primary-btn").addEventListener("click", onPrimary);
    }
    if (onMount) onMount(host);
  }

  function openConfirmDialog({ title, message, confirmLabel = "Confirm", cancelLabel = "Cancel", destructive = true, iconName = "alert", onConfirm }) {
    const host = document.getElementById("modal-host");
    if (!host) return;
    const tone = destructive ? "bad" : "brand";
    const btnCls = destructive ? "btn-danger" : "btn-primary";
    host.innerHTML = `
      <div class="modal-scrim center" data-modal-scrim="1">
        <div class="dialog-box" role="alertdialog" aria-modal="true" aria-label="${window.App.esc(title)}">
          <div class="glyph-box ${tone}" style="width:46px;height:46px;border-radius:12px">
            ${window.App.icon(iconName, 22)}
          </div>
          <div class="t-h2">${window.App.esc(title)}</div>
          <div class="t-sub" style="line-height:1.45">${window.App.esc(message)}</div>
          <div class="dialog-actions">
            <button type="button" class="btn btn-secondary" id="dlg-cancel">${window.App.esc(cancelLabel)}</button>
            <button type="button" class="btn ${btnCls}" id="dlg-confirm">${window.App.esc(confirmLabel)}</button>
          </div>
        </div>
      </div>
    `;
    host.querySelector("[data-modal-scrim]").addEventListener("click", (e) => {
      if (e.target.hasAttribute("data-modal-scrim")) closeModal();
    });
    document.getElementById("dlg-cancel").addEventListener("click", closeModal);
    document.getElementById("dlg-confirm").addEventListener("click", () => {
      closeModal();
      if (onConfirm) onConfirm();
    });
  }

  function openWebsiteModal(path, label) {
    openConfirmDialog({
      title: "You are redirecting to the website",
      message: `Press Continue to open ${label} (${path}) in your external browser.`,
      confirmLabel: "Continue",
      cancelLabel: "Cancel",
      destructive: false,
      iconName: "external",
      onConfirm: () => showToast(`Opened web portal: ${label}`)
    });
  }

  function openSelfieModal(eventType, onCaptured) {
    openBottomSheet({
      title: "Attendance Selfie Verification",
      bodyHtml: `
        <div class="t-sub">Your school policy requires a front-camera selfie for ${eventType === "checkin" ? "check-in" : "check-out"}.</div>
        <div class="viewfinder">
          <div class="face-oval ready"></div>
          <div style="position:absolute;bottom:12px;left:12px;right:12px;text-align:center;color:#E5E7EB;font-size:11.5px;font-weight:600">
            Front Camera Preview (Simulated)
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <button type="button" class="btn btn-secondary" id="selfie-cancel">Cancel</button>
          <button type="button" class="btn btn-primary" id="selfie-snap">
            ${window.App.icon("camera", 16)} Take Selfie
          </button>
        </div>
      `,
      onMount: () => {
        document.getElementById("selfie-cancel").addEventListener("click", closeModal);
        document.getElementById("selfie-snap").addEventListener("click", () => {
          closeModal();
          onCaptured();
        });
      }
    });
  }

  function openDriverFaceModal(onVerified) {
    let scanning = false;
    openBottomSheet({
      title: "Driver Face Attendance (Demo)",
      bodyHtml: `
        <div class="t-sub">Look at the front camera and hold steady.</div>
        <div class="viewfinder" id="drv-face-vf">
          <div class="face-oval" id="drv-face-oval"></div>
          <div id="drv-face-status" style="position:absolute;bottom:12px;left:12px;right:12px;text-align:center;color:#E5E7EB;font-size:11.5px;font-weight:600">
            Ready to scan
          </div>
        </div>
        <div class="notice-banner warn">
          ${window.App.icon("alert", 16)}
          <span>Demo verification only. Production validates the frame on the server before marking attendance.</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <button type="button" class="btn btn-secondary" id="drv-face-cancel">Cancel</button>
          <button type="button" class="btn btn-primary" id="drv-face-scan">
            ${window.App.icon("face", 16)} Scan Face
          </button>
        </div>
      `,
      onMount: () => {
        document.getElementById("drv-face-cancel").addEventListener("click", closeModal);
        document.getElementById("drv-face-scan").addEventListener("click", () => {
          if (scanning) return;
          scanning = true;
          const vf = document.getElementById("drv-face-vf");
          const oval = document.getElementById("drv-face-oval");
          const status = document.getElementById("drv-face-status");
          const btn = document.getElementById("drv-face-scan");
          btn.disabled = true;
          btn.textContent = "Scanning...";
          if (vf) vf.insertAdjacentHTML("beforeend", `<div class="scan-line" id="drv-scan-line"></div>`);
          if (status) status.textContent = "Verifying face on device...";
          setTimeout(() => {
            const line = document.getElementById("drv-scan-line");
            if (line) line.remove();
            if (oval) oval.classList.add("ready");
            if (status) status.textContent = "Face matched — On-device preview check";
            btn.className = "btn btn-ok";
            btn.textContent = "Verified";
            setTimeout(() => {
              closeModal();
              onVerified();
            }, 650);
          }, 1100);
        });
      }
    });
  }

  function openLocationTutorialModal() {
    const rows = [
      { label: "While using the app", desc: "Tracking pauses when screen locks", sel: false },
      { label: "Only this time", desc: "Not suitable for a full bus trip", sel: false },
      { label: "Don't allow", desc: "GPS cannot start", sel: false },
      { label: "Allow all the time", desc: "Recommended for screen-off bus duty", sel: true },
      { label: "Use precise location", desc: "Keep toggled ON for live bus map", sel: true }
    ];
    openBottomSheet({
      title: "Allow Location All the Time",
      bodyHtml: `
        <div class="t-sub">Android requires selecting <strong>Allow all the time</strong> and <strong>Use precise location</strong> in system settings so tracking continues with screen off.</div>
        <div class="panel" style="border-width:2px;border-color:var(--ink)">
          <div style="background:var(--ink);color:var(--bg);padding:5px 12px;font-size:10px;font-family:var(--font-mono);display:flex;justify-content:space-between">
            <span>9:41</span><span>ANDROID SETTINGS PREVIEW</span>
          </div>
          <div style="padding:10px 12px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:8px">
            ${window.App.icon("bus", 16)}
            <span class="t-strong">NarayanaOS · Location Permission</span>
          </div>
          <div class="row-list">
            ${rows.map((r) => `
              <div class="row-item" style="${r.sel ? "background:var(--surface-tint)" : ""}">
                <div style="width:14px;height:14px;border-radius:50%;border:2px solid ${r.sel ? "var(--brand)" : "var(--border-strong)"};background:${r.sel ? "var(--brand)" : "transparent"}"></div>
                <div class="row-body">
                  <div class="row-title" style="${r.sel ? "color:var(--brand)" : ""}">${r.label}</div>
                  <div class="row-sub">${r.desc}</div>
                </div>
                ${r.sel ? `<span class="tag brand">Select</span>` : ""}
              </div>
            `).join("")}
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <button type="button" class="btn btn-secondary" id="tut-done">Done</button>
          <button type="button" class="btn btn-primary" id="tut-settings">Open Settings</button>
        </div>
      `,
      onMount: () => {
        document.getElementById("tut-done").addEventListener("click", closeModal);
        document.getElementById("tut-settings").addEventListener("click", () => {
          window.App.store.data.driver.location = {
            permission: "background",
            precise: true,
            accuracy: 10,
            speed: 0,
            lastFixAt: Date.now()
          };
          closeModal();
          showToast("Screen-off precise GPS enabled");
          window.App.emit();
        });
      }
    });
  }

  window.App.showToast = showToast;
  window.App.closeModal = closeModal;
  window.App.openBottomSheet = openBottomSheet;
  window.App.openConfirmDialog = openConfirmDialog;
  window.App.openWebsiteModal = openWebsiteModal;
  window.App.openSelfieModal = openSelfieModal;
  window.App.openDriverFaceModal = openDriverFaceModal;
  window.App.openLocationTutorialModal = openLocationTutorialModal;
})();
