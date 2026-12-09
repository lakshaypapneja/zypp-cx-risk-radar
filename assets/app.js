/* Zypp Pilot App Friction Radar — Focused 100% Live Play Store Dashboard */

let DATA = { playstore: null, meta: null };

const THEME_LABELS = {
  wallet_deposit: "Wallet & Deposit Disputes",
  battery_swap: "Battery Swap & Range",
  app_kyc_otp: "App, OTP & KYC Friction",
  vehicle_sos: "Breakdowns & SOS Support",
  hub_staff: "Hub Ops & Staff Friction",
  other: "General / Uncategorised",
};

const QUICK_FIXES = [
  {
    num: "Fix #1 · #1 Theme (47.3% of Low-Star)",
    title: "In-App Breakdown SLA + Auto-Rental Freeze After 30 Min",
    desc: "Breakdowns & slow SOS support drive nearly half of all 1★–2★ reviews (89 mentions). Auto-pause daily rental if a verified breakdown ticket isn't resolved within 30 minutes, and surface live mechanic ETA.",
    kpi: "Impact: Cuts repeat 1★ support escalations & retains active riders.",
  },
  {
    num: "Fix #2 · #2 Theme (27.1% of Low-Star)",
    title: "Automated 48-Hour Deposit Refund Tracker + Photo Handover Receipt",
    desc: "Deposit & wallet deduction disputes (51 mentions) are the sharpest trust-breaker. Send an automated timestamped return-inspection photo + UPI refund status tracker right inside the app & WhatsApp.",
    kpi: "Impact: Eliminates 'scam/fraud' review language & hub return disputes.",
  },
  {
    num: "Fix #3 · #3 Theme (18.6% of Low-Star)",
    title: "Pre-Handover 5-Point Scooter Readiness Checklist at Hubs",
    desc: "Riders report pre-booked scooters handed over with bad brakes/tyres or zero ready units at slot time (35 mentions). Gate hub allotment behind a 30-second digital readiness sign-off.",
    kpi: "Impact: Prevents Day-1 rider drop-off & immediate post-handover tickets.",
  },
  {
    num: "Fix #4 · #4 Theme (13.8% of Low-Star)",
    title: "Live Swap-Rack Telemetry + Peak-Hour Wait Warnings",
    desc: "Riders cite 45–60 min peak queues and ghost battery availability (26 mentions). Sync real-time charged-pack counts and flag offline racks before riders spend 15 minutes riding there.",
    kpi: "Impact: Recovers 25–40 productive delivery minutes per rider shift.",
  },
  {
    num: "Fix #5 · App & Release Hygiene",
    title: "Canary Rollouts + Vernacular Support (Add Telugu / Regional Parity)",
    desc: "1★ share spiked to 26.3% on v9.4.1 before recovering to 11.2% on v9.5.3. Add 5% staged rollouts, clarify the Bluetooth/location prompt, and add Telugu for Hyderabad pilots.",
    kpi: "Impact: Prevents release-driven 1★ waves & boosts Tier-1/South adoption.",
  },
];

async function init() {
  try {
    const [playstore, meta] = await Promise.all([
      fetch("data/playstore.json").then((r) => r.json()),
      fetch("data/meta.json").then((r) => r.json()),
    ]);
    DATA = { playstore, meta };

    setupTabs();
    renderHeader();
    renderOverviewTab();
    renderReviewsTab();
    renderFixesTab();
  } catch (err) {
    console.error("Failed to load Play Store data:", err);
    document.querySelector(".container").innerHTML = `
      <div class="card">
        <h3>Unable to load local JSON data</h3>
        <p>Serve this folder over HTTP (e.g. <code>python3 -m http.server 8080</code>) rather than opening <code>index.html</code> via <code>file://</code>.</p>
      </div>`;
  }
}

function setupTabs() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`tab-${target}`).classList.add("active");
    });
  });
}

function renderHeader() {
  const { playstore, meta } = DATA;
  const psBadge = document.getElementById("badge-playstore");
  psBadge.textContent = `Play Store: LIVE (${playstore.sample_size} reviews)`;
  psBadge.className = "badge badge-live";

  document.getElementById("footer-meta").textContent =
    `Data refreshed: ${meta.generated_at_utc} · Source: Google Play Store (com.zyppdelivery, 100% Live) · Prepared by ${meta.prepared_by}`;
}

function renderOverviewTab() {
  const ps = DATA.playstore;
  const topTheme = ps.themes[0] || { label: "N/A", short_label: "N/A", low_star_mentions: 0, pct_of_low_star: 0 };
  const gap = (ps.store_score - ps.sample_avg_rating).toFixed(2);

  document.getElementById("app-subtitle").textContent =
    `${ps.app_title} (${ps.installs} installs · ${ps.store_ratings_total.toLocaleString()} all-time ratings · Current v${ps.current_version}) — analysing the ${ps.sample_size} latest public reviews.`;

  document.getElementById("headline-gap-banner").innerHTML = `
    <div>
      <strong>Executive Signal:</strong> Headline Play Store score looks strong at <strong>${ps.store_score}★</strong>,
      but the latest ${ps.sample_size} reviews average <strong>${ps.sample_avg_rating}★</strong> (<strong>-${gap}★</strong> gap) with
      <strong>${ps.one_star_share_pct}% 1★ reviews</strong>. Nearly half of all low-star complaints cite <strong>${topTheme.label}</strong> (${topTheme.low_star_mentions} mentions).
    </div>
    <span class="badge badge-live">1 Churned Rider = Idle EV</span>
  `;

  document.getElementById("app-kpis").innerHTML = `
    <div class="kpi-card accent-green">
      <div class="kpi-label">Headline Store Score</div>
      <div class="kpi-value">${ps.store_score} ★</div>
      <div class="kpi-sub">${ps.store_ratings_total.toLocaleString()} all-time ratings (${ps.installs})</div>
    </div>
    <div class="kpi-card accent-warn">
      <div class="kpi-label">Latest ${ps.sample_size}-Review Avg</div>
      <div class="kpi-value">${ps.sample_avg_rating} ★</div>
      <div class="kpi-sub">${gap > 0 ? `-${gap}★ below headline rating` : "Tracking headline"}</div>
    </div>
    <div class="kpi-card accent-danger">
      <div class="kpi-label">1★ Review Share</div>
      <div class="kpi-value">${ps.one_star_share_pct}%</div>
      <div class="kpi-sub">${ps.one_star_count} one-star reviews (${ps.low_star_count} total 1★–2★)</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">#1 Pain Theme</div>
      <div class="kpi-value" style="font-size:1.15rem;line-height:1.25;">${topTheme.short_label}</div>
      <div class="kpi-sub">${topTheme.low_star_mentions} mentions (${topTheme.pct_of_low_star}% of 1★–2★)</div>
    </div>
  `;

  // Monthly Trend Chart
  const months = ps.monthly_trend.map((m) => `${m.month} (v${m.dominant_version})`);
  new Chart(document.getElementById("chart-monthly"), {
    type: "bar",
    data: {
      labels: months,
      datasets: [
        {
          type: "line",
          label: "Avg Rating (★)",
          data: ps.monthly_trend.map((m) => m.avg_rating),
          borderColor: "#00b853",
          backgroundColor: "#00b853",
          borderWidth: 3,
          tension: 0.25,
          yAxisID: "yRating",
        },
        {
          type: "bar",
          label: "1★ Share (%)",
          data: ps.monthly_trend.map((m) => m.one_star_pct),
          backgroundColor: "rgba(220, 38, 38, 0.22)",
          borderColor: "#dc2626",
          borderWidth: 1.5,
          borderRadius: 6,
          yAxisID: "yPct",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        yRating: { type: "linear", position: "left", min: 1, max: 5, title: { display: true, text: "Avg Rating ★" } },
        yPct: { type: "linear", position: "right", min: 0, max: 60, grid: { drawOnChartArea: false }, title: { display: true, text: "1★ Share %" } },
      },
    },
  });

  // Pain Themes Horizontal Bar Chart
  new Chart(document.getElementById("chart-themes"), {
    type: "bar",
    data: {
      labels: ps.themes.map((t) => t.short_label),
      datasets: [
        {
          label: "1★–2★ Mentions",
          data: ps.themes.map((t) => t.low_star_mentions),
          backgroundColor: ["#dc2626", "#f59e0b", "#2563eb", "#0f766e", "#64748b"],
          borderRadius: 6,
        },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { x: { beginAtZero: true } },
    },
  });

  // Star Distribution Chart
  const dist = ps.star_distribution || {};
  new Chart(document.getElementById("chart-stars"), {
    type: "bar",
    data: {
      labels: ["1★", "2★", "3★", "4★", "5★"],
      datasets: [
        {
          label: "Reviews",
          data: [dist["1"] || 0, dist["2"] || 0, dist["3"] || 0, dist["4"] || 0, dist["5"] || 0],
          backgroundColor: ["#dc2626", "#f97316", "#eab308", "#22c55e", "#00b853"],
          borderRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true } },
    },
  });

  // Version Table
  document.getElementById("version-table-body").innerHTML = ps.version_stats
    .slice(0, 7)
    .map((v) => {
      const flag =
        v.one_star_pct >= 22
          ? `<span class="tag tag-red">High Friction</span>`
          : v.one_star_pct >= 16
          ? `<span class="tag tag-amber">Watch</span>`
          : `<span class="tag tag-green">Improved</span>`;
      return `<tr>
        <td><strong>v${escapeHtml(v.version)}</strong></td>
        <td>${v.count}</td>
        <td>${v.avg_rating} ★</td>
        <td><strong>${v.one_star_pct}%</strong></td>
        <td>${flag}</td>
      </tr>`;
    })
    .join("");

  // Theme Impact Table
  document.getElementById("theme-impact-body").innerHTML = ps.themes
    .map(
      (t) => `<tr>
        <td><strong>${escapeHtml(t.label)}</strong></td>
        <td><strong>${t.low_star_mentions}</strong> (${t.one_star_mentions} one-star)</td>
        <td><span class="tag ${t.pct_of_low_star >= 25 ? "tag-red" : "tag-amber"}">${t.pct_of_low_star}%</span></td>
        <td>${escapeHtml(t.fleet_impact)}</td>
      </tr>`
    )
    .join("");
}

function renderReviewsTab() {
  const ps = DATA.playstore;
  const themeSelect = document.getElementById("quote-theme-filter");
  const versionSelect = document.getElementById("quote-version-filter");

  ps.themes.forEach((t) => {
    const opt = document.createElement("option");
    opt.value = t.key;
    opt.textContent = `${t.short_label} (${t.low_star_mentions})`;
    themeSelect.appendChild(opt);
  });

  const versions = [...new Set(ps.quotes.map((q) => q.version))].sort().reverse();
  versions.forEach((v) => {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = `v${v}`;
    versionSelect.appendChild(opt);
  });

  const renderQuotes = () => {
    const q = document.getElementById("quote-search").value.trim().toLowerCase();
    const theme = themeSelect.value;
    const ver = versionSelect.value;

    const filtered = ps.quotes.filter((item) => {
      const matchTheme = theme === "all" || item.themes.includes(theme);
      const matchVer = ver === "all" || item.version === ver;
      const matchText = !q || item.text.toLowerCase().includes(q) || item.version.toLowerCase().includes(q);
      return matchTheme && matchVer && matchText;
    });

    document.getElementById("quote-count-label").textContent = `${filtered.length} live quotes`;
    document.getElementById("quotes-list").innerHTML = filtered
      .slice(0, 36)
      .map(
        (item) => `
      <div class="quote-card">
        <div class="quote-meta">
          <span><strong>${escapeHtml(item.author)}</strong> · ${escapeHtml(item.date)} · v${escapeHtml(item.version)}</span>
          <span class="quote-stars">${"★".repeat(item.rating)}${"☆".repeat(5 - item.rating)}</span>
        </div>
        <p class="quote-text">“${escapeHtml(item.text)}”</p>
        <div class="tag-row">
          ${item.themes.map((t) => `<span class="tag">${escapeHtml(THEME_LABELS[t] || t)}</span>`).join("")}
          ${item.thumbs_up > 0 ? `<span class="tag tag-green">👍 ${item.thumbs_up}</span>` : ""}
        </div>
      </div>`
      )
      .join("");
  };

  document.getElementById("quote-search").addEventListener("input", renderQuotes);
  themeSelect.addEventListener("change", renderQuotes);
  versionSelect.addEventListener("change", renderQuotes);
  renderQuotes();
}

function renderFixesTab() {
  document.getElementById("quick-fixes-grid").innerHTML = QUICK_FIXES.map(
    (f) => `
    <div class="fix-card">
      <div class="fix-num">${escapeHtml(f.num)}</div>
      <h4>${escapeHtml(f.title)}</h4>
      <p>${escapeHtml(f.desc)}</p>
      <span class="tag tag-green">${escapeHtml(f.kpi)}</span>
    </div>`
  ).join("");
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

document.addEventListener("DOMContentLoaded", init);
