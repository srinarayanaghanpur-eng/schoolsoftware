/* ==========================================================================
   Driver Workspace Screens (Home Duty, Route Timeline, Profile)
   ========================================================================== */
(function () {
  window.App = window.App || {};

  let tripTicker = null;

  function fmtTimer(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function totalStudentsCounted(counts) {
    return Object.values(counts || {}).reduce((s, n) => s + Number(n || 0), 0);
  }

  function openStopCountModal(stop) {
    const { store, icon, esc } = window.App;
    const j = store.data.driver.journey;
    let count = j.counts[stop.id] ?? 0;

    window.App.openBottomSheet({
      title: stop.name,
      bodyHtml: `
        <div class="t-sub" style="text-align:center">${j.mode === "morning" ? "Students picked up at this stop" : "Students dropped at this stop"}</div>
        <div class="stepper-row">
          <button type="button" class="stepper-btn" id="stp-dec" aria-label="Decrease">${icon("minus", 20)}</button>
          <div class="stepper-val" id="stp-val">${count}</div>
          <button type="button" class="stepper-btn" id="stp-inc" aria-label="Increase">${icon("plus", 20)}</button>
        </div>
        <div class="t-caption" style="text-align:center">Zero is allowed. Aggregate counts only; no student names or IDs are shown to drivers.</div>
      `,
      primaryLabel: "Save count",
      onPrimary: () => {
        j.counts[stop.id] = count;
        const idx = store.data.driver.stops.findIndex((s) => s.id === stop.id);
        if (idx >= j.nextStopIndex) j.nextStopIndex = idx + 1;
        j.distanceKm = Math.round((j.nextStopIndex / store.data.driver.stops.length) * store.data.driver.profile.routeKm * 10) / 10;
        window.App.closeModal();
        window.App.showToast(`${stop.name}: ${count} student${count === 1 ? "" : "s"}`);
        window.App.emit();
      },
      onMount: () => {
        document.getElementById("stp-dec").addEventListener("click", () => {
          count = Math.max(0, count - 1);
          document.getElementById("stp-val").textContent = String(count);
        });
        document.getElementById("stp-inc").addEventListener("click", () => {
          count += 1;
          document.getElementById("stp-val").textContent = String(count);
        });
      }
    });
  }

  function confirmStartModal() {
    const { store } = window.App;
    const drv = store.data.driver;
    const mode = store.ui.driverModeChoice;
    if (drv.location.permission !== "background" || !drv.location.precise) {
      window.App.showToast("Enable screen-off precise location first.");
      window.App.openLocationTutorialModal();
      return;
    }
    window.App.openBottomSheet({
      title: `Start ${mode === "morning" ? "morning pickup" : "evening drop"}?`,
      bodyHtml: `
        <div class="t-strong">${window.App.esc(drv.profile.busNo)} · ${window.App.esc(drv.profile.routeName)}</div>
        <div class="t-sub">${drv.stops.length} stops · ${drv.profile.routeKm.toFixed(1)} km · ${drv.profile.capacity} seats</div>
        <div class="t-caption">Location updates every 20s while the journey is active.</div>
      `,
      primaryLabel: "Start journey",
      onPrimary: () => {
        drv.journey = {
          status: "active",
          mode,
          startedAt: Date.now(),
          endedAt: null,
          nextStopIndex: 0,
          counts: {},
          distanceKm: 0
        };
        if (tripTicker) clearInterval(tripTicker);
        tripTicker = setInterval(() => {
          if (window.App.store.route === "/driver" && window.App.store.data.driver.journey.status === "active") {
            const el = document.getElementById("drv-live-timer");
            if (el) el.textContent = fmtTimer(Math.floor((Date.now() - drv.journey.startedAt) / 1000));
          }
        }, 1000);
        window.App.closeModal();
        window.App.showToast(`${mode === "morning" ? "Morning pickup" : "Evening drop"} started`);
        window.App.emit();
      }
    });
  }

  function confirmEndModal() {
    const { store } = window.App;
    const drv = store.data.driver;
    const elapsed = drv.journey.startedAt ? Math.floor((Date.now() - drv.journey.startedAt) / 1000) : 0;
    const totalStu = totalStudentsCounted(drv.journey.counts);

    window.App.openBottomSheet({
      title: "End journey?",
      bodyHtml: `
        <div class="t-strong mono">${fmtTimer(elapsed)} · ${drv.journey.distanceKm.toFixed(1)} km</div>
        <div class="t-sub">${drv.journey.nextStopIndex} of ${drv.stops.length} stops completed · ${totalStu} students counted</div>
      `,
      primaryLabel: "End journey",
      onPrimary: () => {
        drv.journey.status = "completed";
        drv.journey.endedAt = Date.now();
        if (tripTicker) { clearInterval(tripTicker); tripTicker = null; }
        window.App.closeModal();
        window.App.showToast("Journey ended");
        window.App.emit();
      }
    });
  }

  /* ------------------------------------------------------------- Driver Home */
  function renderDriverHome() {
    const { store, icon, esc, secHead, metricStrip, meterRow } = window.App;
    const drv = store.data.driver;
    const p = drv.profile;
    const j = drv.journey;
    const gpsReady = drv.location.permission === "background" && drv.location.precise;
    const nextStop = drv.stops[j.nextStopIndex];
    const progress = drv.stops.length > 0 ? Math.round((j.nextStopIndex / drv.stops.length) * 100) : 0;
    const elapsed = j.startedAt ? Math.max(0, Math.floor(((j.endedAt || Date.now()) - j.startedAt) / 1000)) : 0;
    const totalStu = totalStudentsCounted(j.counts);

    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:flex-end;justify-content:space-between">
          <div>
            <div class="t-sub">DRIVER DUTY</div>
            <div class="t-display">Hi, ${esc(p.name.split(" ")[0])}</div>
          </div>
          <span class="tag brand mono">${esc(p.routeCode)}</span>
        </div>

        <div class="ledger-hero">
          <div class="ledger-hero-top">
            <div>
              <div class="ledger-eyebrow">Assigned Bus</div>
              <div class="ledger-figure mono" style="font-size:24px">${esc(p.busNo)}</div>
              <div class="ledger-sub">${esc(p.busModel)} · ${p.capacity} seats · ${esc(p.routeName)}</div>
            </div>
            <span class="glyph-box" style="background:var(--ledger-surface);color:var(--ledger-ink);width:42px;height:42px">${icon("bus", 22)}</span>
          </div>
        </div>

        <div>
          ${secHead("DRIVER ATTENDANCE", drv.attendance.marked ? `<span class="tag ok">PRESENT</span>` : "")}
          <div class="panel panel-pad" style="display:flex;align-items:center;gap:12px">
            <span class="glyph-box ${drv.attendance.marked ? "ok" : "brand"}">${icon(drv.attendance.marked ? "checkCircle" : "face", 19)}</span>
            <div style="flex:1">
              <div class="t-strong">${drv.attendance.marked ? "Face attendance marked" : "Mark driver attendance"}</div>
              <div class="t-caption">${drv.attendance.marked ? `At ${drv.attendance.at} · on-device check` : "Optional face check stays on this device"}</div>
            </div>
            ${!drv.attendance.marked ? `<button type="button" class="btn btn-primary btn-sm" id="drv-face-btn">${icon("face", 14)} Verify</button>` : ""}
          </div>
        </div>

        <div>
          ${secHead("LOCATION ACCESS", `<span class="tag ${gpsReady ? "ok" : "warn"}">${gpsReady ? "SCREEN-OFF READY" : "ACTION NEEDED"}</span>`)}
          <div class="panel panel-pad" style="display:flex;flex-direction:column;gap:10px">
            <div style="display:flex;align-items:center;gap:10px">
              <span class="glyph-box ${gpsReady ? "ok" : "warn"}">${icon("mapPin", 18)}</span>
              <div style="flex:1">
                <div class="t-strong">${gpsReady ? "Precise screen-off tracking ready" : "Allow all the time + Precise GPS"}</div>
                <div class="t-caption">Live bus map stays active with screen off (±${drv.location.accuracy}m GPS).</div>
              </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <button type="button" class="btn ${gpsReady ? "btn-ok" : "btn-primary"} btn-sm" id="drv-gps-toggle">${gpsReady ? "Permission ready" : "Enable location"}</button>
              <button type="button" class="btn btn-secondary btn-sm" id="drv-how-to-btn">How to</button>
            </div>
          </div>
        </div>

        <div>
          ${secHead(j.status === "idle" ? "START ROUTE" : "TODAY'S JOURNEY")}
          <div class="panel panel-pad" style="display:flex;flex-direction:column;gap:12px">
            ${j.status === "idle" ? `
              <div class="seg-bar">
                <button type="button" class="seg-btn ${store.ui.driverModeChoice === "morning" ? "active" : ""}" data-drv-mode="morning">Morning pickup</button>
                <button type="button" class="seg-btn ${store.ui.driverModeChoice === "evening" ? "active" : ""}" data-drv-mode="evening">Evening drop</button>
              </div>
              <div class="swipe-track ${!gpsReady ? "disabled" : ""}" id="swipe-start-track">
                <div class="swipe-fill" id="swipe-start-fill"></div>
                <div class="swipe-label">Swipe right to start ${store.ui.driverModeChoice === "morning" ? "morning pickup" : "evening drop"}</div>
                <button type="button" class="swipe-knob" id="swipe-start-knob" aria-label="Swipe to start journey">${icon("arrowRight", 18)}</button>
              </div>
              <div class="t-caption">Route ${esc(p.routeCode)} · ${drv.stops.length} stops · ${p.routeKm.toFixed(1)} km (or tap arrow to start)</div>
            ` : j.status === "active" ? `
              <div style="display:flex;align-items:center;gap:10px">
                <span class="pulse-dot"></span>
                <div style="flex:1">
                  <div class="t-strong">${j.mode === "morning" ? "Morning pickup" : "Evening drop"} in progress</div>
                  <div class="t-caption">Last GPS fix 4s ago · ±${drv.location.accuracy}m</div>
                </div>
                <div class="mono t-h2" id="drv-live-timer">${fmtTimer(elapsed)}</div>
              </div>
              ${meterRow("Route Progress", progress, `${j.nextStopIndex}/${drv.stops.length} stops`, "ok")}
              ${nextStop ? `
                <div style="display:flex;align-items:center;gap:10px;padding:10px;background:var(--surface-2);border-radius:10px">
                  <span class="step-node next">${j.nextStopIndex + 1}</span>
                  <div style="flex:1;min-width:0">
                    <div class="t-strong truncate">${esc(nextStop.name)}</div>
                    <div class="t-caption">${esc(nextStop.eta)} · ${j.counts[nextStop.id] != null ? `${j.counts[nextStop.id]} students` : "Count pending"}</div>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" id="drv-next-stop-btn">${j.counts[nextStop.id] != null ? "Update" : "Count"}</button>
                </div>
              ` : `<div class="notice-banner ok">${icon("checkCircle", 16)}<span>All route stops completed!</span></div>`}
              <div class="swipe-track danger" id="swipe-end-track">
                <div class="swipe-fill" id="swipe-end-fill"></div>
                <div class="swipe-label">Swipe right to end journey</div>
                <button type="button" class="swipe-knob" id="swipe-end-knob" aria-label="Swipe to end journey">${icon("arrowRight", 18)}</button>
              </div>
            ` : `
              <div style="display:flex;align-items:center;gap:10px">
                <span class="glyph-box ok">${icon("checkCircle", 20)}</span>
                <div style="flex:1">
                  <div class="t-strong">${j.mode === "morning" ? "Morning pickup" : "Evening drop"} completed</div>
                  <div class="t-caption mono">${fmtTimer(elapsed)} · ${j.distanceKm.toFixed(1)} km · ${totalStu} students</div>
                </div>
              </div>
              <button type="button" class="btn btn-primary btn-block" id="drv-start-evening-btn">Start evening drop</button>
            `}
          </div>
        </div>

        ${metricStrip([
          { value: `${j.distanceKm.toFixed(1)} km`, label: "Distance", tone: "brand" },
          { value: `${j.nextStopIndex}/${drv.stops.length}`, label: "Stops", tone: "warn" },
          { value: totalStu, label: "Students", tone: "ok" }
        ])}
      </div>
    `;
  }

  /* ------------------------------------------------------------ Driver Route */
  function renderDriverRoute() {
    const { store, icon, esc, secHead, metricStrip, meterRow } = window.App;
    const drv = store.data.driver;
    const j = drv.journey;
    const progress = drv.stops.length > 0 ? Math.round((j.nextStopIndex / drv.stops.length) * 100) : 0;
    const totalStu = totalStudentsCounted(j.counts);

    return `
      <div class="screen-pad screen-enter">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <div>
            <div class="t-display">Route ${esc(drv.profile.routeCode)}</div>
            <div class="t-sub">${esc(drv.profile.routeName)} · ${esc(drv.profile.busNo)}</div>
          </div>
          <span class="tag ${j.status === "active" ? "ok" : "brand"}">${esc(j.status.toUpperCase())}</span>
        </div>

        <div class="panel panel-pad" style="display:flex;flex-direction:column;gap:10px">
          ${meterRow(`Stop ${Math.min(j.nextStopIndex + 1, drv.stops.length)} of ${drv.stops.length}`, progress, `${progress}% complete`, "ok")}
          ${j.status === "idle" ? `<div class="t-caption" style="color:var(--warn)">Start the journey from Duty tab to begin stop counts.</div>` : ""}
        </div>

        ${metricStrip([
          { value: j.distanceKm.toFixed(1), label: "km today", tone: "brand" },
          { value: `${j.nextStopIndex}/${drv.stops.length}`, label: "Stops", tone: "warn" },
          { value: totalStu, label: "Students", tone: "ok" }
        ])}

        <div>
          ${secHead("STOP TIMELINE")}
          <div class="panel">
            ${drv.stops.map((st, idx) => {
              const done = idx < j.nextStopIndex;
              const next = idx === j.nextStopIndex && j.status === "active";
              const saved = j.counts[st.id];
              return `
                <button type="button" class="timeline-row ${next ? "next" : ""}" data-route-stop="${st.id}">
                  <span class="step-node ${done ? "done" : next ? "next" : ""}">${done ? icon("check", 13) : idx + 1}</span>
                  <div style="flex:1;min-width:0">
                    <div class="t-strong">${esc(st.name)}</div>
                    <div class="t-caption">${esc(st.eta)} · ${esc(st.landmark)}</div>
                  </div>
                  <div style="text-align:right">
                    ${saved != null ? `<span class="tag ok">${saved} students</span>` : `<span class="t-caption">${next ? "Next" : "Pending"}</span>`}
                    <div class="t-caption" style="color:var(--brand);margin-top:2px">Edit</div>
                  </div>
                </button>
              `;
            }).join("")}
          </div>
        </div>

        <button type="button" class="btn btn-secondary btn-block" id="drv-correct-stop-btn">
          ${icon("edit", 15)} Correct a stop count
        </button>
      </div>
    `;
  }

  /* ---------------------------------------------------------- Driver Profile */
  function renderDriverProfile() {
    const { store, icon, esc, initials, secHead, metricStrip } = window.App;
    const drv = store.data.driver;
    const p = drv.profile;
    const gpsReady = drv.location.permission === "background" && drv.location.precise;

    return `
      <div class="screen-pad screen-enter">
        <div class="ledger-hero">
          <div style="display:flex;align-items:center;gap:14px">
            <span class="avatar lg" style="background:var(--ledger-surface);color:var(--ledger-ink)">${esc(initials(p.name))}</span>
            <div style="flex:1">
              <div class="t-h2" style="color:var(--ledger-ink)">${esc(p.name)}</div>
              <div class="ledger-sub">Driver · <span class="mono">${esc(p.employeeId)}</span></div>
              <div style="display:flex;gap:6px;margin-top:6px">
                <span class="tag">${esc(p.busNo)}</span>
                <span class="tag">${esc(p.routeCode)}</span>
              </div>
            </div>
          </div>
        </div>

        ${metricStrip([
          { value: drv.attendance.marked ? "Present" : "Not marked", label: "Attendance", tone: drv.attendance.marked ? "ok" : "" },
          { value: drv.journey.status === "idle" ? "Idle" : drv.journey.status === "active" ? "On route" : "Done", label: "Journey", tone: "brand" },
          { value: gpsReady ? "Ready" : "Needed", label: "Location", tone: gpsReady ? "ok" : "warn" }
        ])}

        <div>
          ${secHead("DRIVER DETAILS")}
          <div class="panel">
            <div class="row-item"><span class="glyph-box brand">${icon("ledger", 16)}</span><div class="row-body"><div class="row-title">Employee ID</div><div class="row-sub mono">${esc(p.employeeId)}</div></div></div>
            <div class="row-item"><span class="glyph-box ok">${icon("phone", 16)}</span><div class="row-body"><div class="row-title">Phone</div><div class="row-sub mono">${esc(p.phone)}</div></div></div>
            <div class="row-item"><span class="glyph-box warn">${icon("ticket", 16)}</span><div class="row-body"><div class="row-title">Driving licence</div><div class="row-sub mono">${esc(p.licenseNo)} · valid to ${esc(p.licenseExpiry)}</div></div></div>
            <div class="row-item"><span class="glyph-box brand">${icon("bus", 16)}</span><div class="row-body"><div class="row-title">Assigned bus</div><div class="row-sub">${esc(p.busNo)} · ${esc(p.busModel)}</div></div></div>
            <div class="row-item"><span class="glyph-box brand">${icon("route", 16)}</span><div class="row-body"><div class="row-title">Assigned route</div><div class="row-sub">${esc(p.routeCode)} · ${esc(p.routeName)}</div></div></div>
          </div>
        </div>

        <div>
          ${secHead("LOCATION PERMISSION")}
          <div class="panel panel-pad" style="display:flex;flex-direction:column;gap:10px">
            <div class="t-sub">Choose <strong>Allow all the time</strong> in Android settings so location access stays ready during a journey.</div>
            <button type="button" class="btn btn-secondary btn-block" id="drv-how-to-btn">${icon("help", 15)} Show me how</button>
          </div>
        </div>

        <button type="button" class="btn btn-danger btn-block" data-action="confirm-logout">
          ${icon("logout", 16)} Sign out
        </button>
      </div>
    `;
  }

  function attachSwipe(trackId, knobId, fillId, disabled, onComplete) {
    const track = document.getElementById(trackId);
    const knob = document.getElementById(knobId);
    const fill = document.getElementById(fillId);
    if (!track || !knob || disabled) return;

    let dragging = false;
    let startX = 0;
    let moved = 0;

    const maxTravel = () => Math.max(40, track.clientWidth - 50);

    knob.addEventListener("pointerdown", (e) => {
      dragging = true;
      startX = e.clientX;
      moved = 0;
      knob.setPointerCapture(e.pointerId);
    });
    knob.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = Math.max(0, Math.min(maxTravel(), e.clientX - startX));
      moved = dx;
      knob.style.transform = `translateX(${dx}px)`;
      if (fill) fill.style.width = `${dx + 46}px`;
    });
    const finish = () => {
      if (!dragging) return;
      dragging = false;
      const max = maxTravel();
      if (moved >= max * 0.65 || moved < 4) {
        // Supports both swipe >= 65% and single accessible tap on knob
        knob.style.transform = `translateX(${max}px)`;
        setTimeout(() => onComplete(), 110);
      } else {
        knob.style.transform = "translateX(0)";
        if (fill) fill.style.width = "0";
      }
    };
    knob.addEventListener("pointerup", finish);
    knob.addEventListener("pointercancel", finish);
  }

  function bindDriverEvents(root) {
    const { store } = window.App;
    const drv = store.data.driver;
    const gpsReady = drv.location.permission === "background" && drv.location.precise;

    const faceBtn = root.querySelector("#drv-face-btn");
    if (faceBtn) {
      faceBtn.addEventListener("click", () => {
        window.App.openDriverFaceModal(() => {
          drv.attendance.marked = true;
          drv.attendance.at = new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
          window.App.showToast("Face attendance marked");
          window.App.emit();
        });
      });
    }
    const gpsBtn = root.querySelector("#drv-gps-toggle");
    if (gpsBtn) {
      gpsBtn.addEventListener("click", () => {
        if (gpsReady) {
          drv.location.permission = "foreground";
          window.App.showToast("Simulated: Switched to While Using Only");
        } else {
          drv.location.permission = "background";
          drv.location.precise = true;
          window.App.showToast("Precise screen-off location enabled");
        }
        window.App.emit();
      });
    }
    root.querySelectorAll("#drv-how-to-btn").forEach((b) => {
      b.addEventListener("click", () => window.App.openLocationTutorialModal());
    });
    root.querySelectorAll("[data-drv-mode]").forEach((b) => {
      b.addEventListener("click", () => {
        store.ui.driverModeChoice = b.getAttribute("data-drv-mode");
        window.App.emit();
      });
    });

    attachSwipe("swipe-start-track", "swipe-start-knob", "swipe-start-fill", !gpsReady, confirmStartModal);
    attachSwipe("swipe-end-track", "swipe-end-knob", "swipe-end-fill", false, confirmEndModal);

    const nextStopBtn = root.querySelector("#drv-next-stop-btn");
    if (nextStopBtn) {
      nextStopBtn.addEventListener("click", () => {
        const stop = drv.stops[drv.journey.nextStopIndex];
        if (stop) openStopCountModal(stop);
      });
    }
    const startEvBtn = root.querySelector("#drv-start-evening-btn");
    if (startEvBtn) {
      startEvBtn.addEventListener("click", () => {
        store.ui.driverModeChoice = "evening";
        confirmStartModal();
      });
    }
    root.querySelectorAll("[data-route-stop]").forEach((b) => {
      b.addEventListener("click", () => {
        if (drv.journey.status !== "active") {
          window.App.showToast("Start a journey before entering stop counts.");
          return;
        }
        const stop = drv.stops.find((s) => s.id === b.getAttribute("data-route-stop"));
        if (stop) openStopCountModal(stop);
      });
    });
    const corBtn = root.querySelector("#drv-correct-stop-btn");
    if (corBtn) {
      corBtn.addEventListener("click", () => {
        if (drv.journey.status !== "active") {
          window.App.showToast("Start a journey before entering stop counts.");
          return;
        }
        const first = drv.stops.find((s) => drv.journey.counts[s.id] != null) || drv.stops[0];
        if (first) openStopCountModal(first);
      });
    }
  }

  window.App.screens = window.App.screens || {};
  window.App.screens.driver = {
    renderDriverHome,
    renderDriverRoute,
    renderDriverProfile,
    bindDriverEvents
  };
})();
