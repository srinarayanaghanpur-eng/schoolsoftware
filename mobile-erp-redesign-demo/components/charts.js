/* ==========================================================================
   Interactive SVG Charts & Progress Ring Widgets
   ========================================================================== */
(function () {
  window.App = window.App || {};

  /**
   * 7-day interactive collection bar chart inside Ledger Hero.
   */
  window.App.renderBarChart = function renderBarChart(buckets, selectedIndex, onSelectAction) {
    const max = Math.max(1, ...buckets.map((b) => b.value));
    const sel = buckets[selectedIndex] || buckets[buckets.length - 1];
    const fmt = window.App.fmtMoney;

    return `
      <div class="chart-wrap">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--ledger-mute)">
          <span>7-DAY COLLECTION TREND</span>
          <span class="mono" style="color:var(--ledger-accent);font-weight:600">${sel.fullDate}: ${fmt(sel.value)}</span>
        </div>
        <div class="chart-bars" role="list" aria-label="7-day fee collections">
          ${buckets.map((b, idx) => {
            const pct = Math.max(8, Math.round((b.value / max) * 100));
            const isSel = idx === selectedIndex;
            const isPeak = b.value === max && b.value > 0;
            return `
              <button type="button"
                class="chart-col ${isSel ? "selected" : ""} ${isPeak ? "peak" : ""}"
                data-action="${onSelectAction}"
                data-index="${idx}"
                aria-label="${b.fullDate}: ${fmt(b.value)}">
                <div class="chart-bar" style="height:${pct}%"></div>
                <span class="chart-lbl">${b.label}</span>
              </button>
            `;
          }).join("")}
        </div>
      </div>
    `;
  };

  /**
   * Crisp circular SVG attendance ring.
   */
  window.App.renderProgressRing = function renderProgressRing(percent, centerTop, centerBottom) {
    const clamped = Math.max(0, Math.min(100, percent));
    const r = 46;
    const c = 2 * Math.PI * r;
    const offset = c * (1 - clamped / 100);
    return `
      <div class="ring-wrap">
        <svg width="112" height="112" viewBox="0 0 112 112" style="position:absolute;inset:0" aria-hidden="true">
          <circle cx="56" cy="56" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="8" />
          <circle cx="56" cy="56" r="${r}" fill="none" stroke="var(--brand)" stroke-width="8"
            stroke-linecap="round"
            stroke-dasharray="${c.toFixed(2)}"
            stroke-dashoffset="${offset.toFixed(2)}"
            transform="rotate(-90 56 56)" />
        </svg>
        <div class="ring-center">
          <div class="mono" style="font-size:17px;font-weight:700;color:var(--ink)">${centerTop}</div>
          <div class="t-caption">${centerBottom}</div>
        </div>
      </div>
    `;
  };
})();
