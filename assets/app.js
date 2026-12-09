/* Zypp Pilot & Hub Friction Radar — Executive Dashboard Logic */

let DATA = { playstore: null, hubs: null, complaints: null, meta: null };
let mapInstance = null;
let mapMarkers = [];
let activeCity = "All";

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
    num: "Fix #1 · Highest Churn Impact",
    title: "Automated 48-Hour Deposit Refund Tracker + Photo Return Receipt",
    desc: "Wallet/deposit deductions are the #1 trust-breaker. Send an automated WhatsApp/SMS timestamped inspection photo + UPI refund ETA immediately at scooter return.",
    kpi: "Target: Cut deposit-related 1★ reviews & hub escalations by 60%.",
  },
  {
    num: "Fix #2 · Peak-Hour Utilization",
    title: "Live Swap-Cabinet Telemetry Sync + Evening Peak Rebalancing",
    desc: "Fix ghost-availability (app shows 6 batteries, rack is offline) and pre-stage charged packs at high-density Gurgaon/Delhi hubs between 6:30–9:30 PM.",
    kpi: "Target: Recover 25+ productive minutes/rider/shift.",
  },
  {
    num: "Fix #3 · Zero-App-Friction SOS",
    title: "Launch 1-Tap Hindi WhatsApp Bot for Breakdowns & Weekly Renewal",
    desc: "When the Zypp Pilot app freezes or logs out mid-shift, riders can't raise SOS. A WhatsApp fallback handles breakdown pin-drop, nearest swap, and UPI renewal in 3 taps.",
    kpi: "Target: Sub-15 min SOS triage; prevent full-shift idle EVs.",
  },
  {
    num: "Fix #4 · Public Lead-Gen + Ops Audit",
    title: "Publish a No-Login Pin-Code Swap & Hub Coverage Finder on zypp.app",
    desc: "Let prospective Swiggy/Zomato/Blinkit riders verify swap density in their pin code before downloading the app — while exposing coverage blind spots for Ops.",
    kpi: "Target: Higher Day-1 rider conversion & lower onboarding drop-off.",
  },
  {
    num: "Fix #5 · Quick Trust Cleanup",
    title: "Audit & Lock Official Phone Numbers Across Google Maps NCR Hubs",
    desc: "Replace stale TL mobile numbers and shifted warehouse pins with verified hub listings routed to central helpline (011-41071407) + WhatsApp bot.",
    kpi: "Target: Eliminate unreachable-hub complaints in 7 days.",
  },
];

async function init() {
  try {
    const [playstore, hubs, complaints, meta] = await Promise.all([
      fetch("data/playstore.json").then((r) => r.json()),
      fetch("data/hubs.json").then((r) => r.json()),
      fetch("data/complaints.json").then((r) => r.json()),
      fetch("data/meta.json").then((r) => r.json()),
    ]);
    DATA = { playstore, hubs, complaints, meta };

    setupTabs();
    renderHeaderBadges();
    renderAppTab();
    renderHubsTab();
    renderCrossTab();
    renderFixesTab();
    setupWhatsAppSimulator();
    setupPinChecker();
  } catch (err) {
    console.error("Failed to load dashboard data:", err);
    document.querySelector(".container").innerHTML = `
      <div class="card">
        <h3>Unable to load local JSON data</h3>
        <p>Serve this folder over HTTP (e.g. <code>python3 -m http.server 8080</code>) rather than opening <code>index.html</code> directly via <code>file://</code>.</p>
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
      if (target === "hubs" && mapInstance) {
        setTimeout(() => mapInstance.invalidateSize(), 150);
      }
    });
  });
}

function renderHeaderBadges() {
  const { playstore, hubs, meta } = DATA;
  const psBadge = document.getElementById("badge-playstore");
  psBadge.textContent = `Play Store: LIVE (${playstore.sample_size} reviews)`;
  psBadge.className = "badge badge-live";

  const hubBadge = document.getElementById("badge-hubs");
  if (hubs.data_source === "live") {
    hubBadge.textContent = `NCR Hubs: LIVE (${hubs.total_hubs} hubs)`;
    hubBadge.className = "badge badge-live";
    const pill = document.getElementById("hub-source-pill");
    pill.textContent = "Live Google Places Data";
    pill.className = "badge badge-light-live";
  } else {
    hubBadge.textContent = `NCR Hubs: SAMPLE (${hubs.total_hubs} hubs)`;
    hubBadge.className = "badge badge-sample";
  }

  document.getElementById("footer-meta").textContent =
    `Data refreshed: ${meta.generated_at_utc} · Play Store: ${playstore.data_source.toUpperCase()} · NCR Hubs: ${hubs.data_source.toUpperCase()} · Prepared by ${meta.prepared_by}`;
}

/* ── TAB 1: LIVE PLAY STORE ─────────────────────────────────────────────── */

function renderAppTab() {
  const ps = DATA.playstore;
  const topTheme = ps.themes[0] || { short_label: "N/A", low_star_mentions: 0 };
  const gap = (ps.store_score - ps.sample_avg_rating).toFixed(2);

  document.getElementById("app-subtitle").textContent =
    `${ps.app_title} (${ps.installs} installs · ${ps.store_ratings_total.toLocaleString()} total ratings · Current v${ps.current_version}) — analysing ${ps.sample_size} latest public reviews.`;

  document.getElementById("headline-gap-banner").innerHTML = `
    <div>
      <strong>Executive Signal:</strong> Play Store headline score looks healthy at <strong>${ps.store_score}★</strong>,
      but the latest ${ps.sample_size} reviews average <strong>${ps.sample_avg_rating}★</strong> (a <strong>-${gap}★</strong> drop) with
      <strong>${ps.one_star_share_pct}% 1★ reviews</strong>. Top rider churn driver: <strong>${topTheme.label}</strong> (${topTheme.low_star_mentions} mentions).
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
      <div class="kpi-label">Recent ${ps.sample_size}-Review Avg</div>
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

  // Pain Themes Bar Chart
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

  // Version Table
  const vBody = document.getElementById("version-table-body");
  vBody.innerHTML = ps.version_stats
    .map((v) => {
      const flag =
        v.one_star_pct >= 25
          ? `<span class="tag tag-red">High Friction Spike</span>`
          : v.one_star_pct >= 18
          ? `<span class="tag tag-amber">Watch</span>`
          : `<span class="tag tag-green">Stable</span>`;
      return `<tr>
        <td><strong>v${escapeHtml(v.version)}</strong></td>
        <td>${v.count}</td>
        <td>${v.avg_rating} ★</td>
        <td><strong>${v.one_star_pct}%</strong></td>
        <td>${flag}</td>
      </tr>`;
    })
    .join("");

  // Populate Theme Filter
  const select = document.getElementById("quote-theme-filter");
  ps.themes.forEach((t) => {
    const opt = document.createElement("option");
    opt.value = t.key;
    opt.textContent = `${t.short_label} (${t.low_star_mentions})`;
    select.appendChild(opt);
  });

  const renderQuotes = () => {
    const q = document.getElementById("quote-search").value.trim().toLowerCase();
    const theme = select.value;
    const filtered = ps.quotes.filter((item) => {
      const matchTheme = theme === "all" || item.themes.includes(theme);
      const matchText = !q || item.text.toLowerCase().includes(q) || item.version.toLowerCase().includes(q);
      return matchTheme && matchText;
    });
    document.getElementById("quote-count-label").textContent = `${filtered.length} quotes`;
    const list = document.getElementById("quotes-list");
    list.innerHTML = filtered
      .slice(0, 24)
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
  select.addEventListener("change", renderQuotes);
  renderQuotes();
}

/* ── TAB 2: GURGAON & NCR HUB AUDIT ─────────────────────────────────────── */

function renderHubsTab() {
  const hubsData = DATA.hubs;
  const cities = ["All", ...hubsData.city_summary.map((c) => c.city)];
  const pillRow = document.getElementById("city-filter-pills");
  pillRow.innerHTML = cities
    .map(
      (c) =>
        `<button class="pill ${c === "All" ? "active" : ""}" data-city="${escapeHtml(c)}">${
          c === "All" ? `All NCR (${hubsData.total_hubs})` : c
        }</button>`
    )
    .join("");

  pillRow.querySelectorAll(".pill").forEach((p) => {
    p.addEventListener("click", () => {
      activeCity = p.dataset.city;
      pillRow.querySelectorAll(".pill").forEach((x) => x.classList.remove("active"));
      p.classList.add("active");
      updateHubsView();
    });
  });

  // Init Leaflet Map
  mapInstance = L.map("hub-map").setView([28.53, 77.18], 10);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 18,
  }).addTo(mapInstance);

  updateHubsView();
}

function updateHubsView() {
  const allHubs = DATA.hubs.hubs;
  const filtered = activeCity === "All" ? allHubs : allHubs.filter((h) => h.city === activeCity);

  const avgRating = (filtered.reduce((s, h) => s + h.rating, 0) / (filtered.length || 1)).toFixed(2);
  const avg1Star = (filtered.reduce((s, h) => s + h.one_star_pct, 0) / (filtered.length || 1)).toFixed(1);
  const gaps = filtered.filter((h) => h.swap_density === "Gap").length;
  const flags = filtered.filter((h) => h.phone_mismatch || h.address_flag).length;

  document.getElementById("hub-kpis").innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Hubs Audited (${activeCity})</div>
      <div class="kpi-value">${filtered.length}</div>
      <div class="kpi-sub">Across Gurgaon &amp; Delhi-NCR</div>
    </div>
    <div class="kpi-card accent-warn">
      <div class="kpi-label">Average Hub Rating</div>
      <div class="kpi-value">${avgRating} ★</div>
      <div class="kpi-sub">Avg 1★ complaint density: ${avg1Star}%</div>
    </div>
    <div class="kpi-card accent-danger">
      <div class="kpi-label">Swap Coverage Gaps</div>
      <div class="kpi-value">${gaps}</div>
      <div class="kpi-sub">Hubs with &gt;3 km swap-station blind spots</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Phone / Pin Mismatches</div>
      <div class="kpi-value">${flags}</div>
      <div class="kpi-sub">Stale TL numbers or wrong Maps pins</div>
    </div>
  `;

  // Update Leaflet markers
  mapMarkers.forEach((m) => mapInstance.removeLayer(m));
  mapMarkers = [];

  const bounds = [];
  filtered.forEach((h) => {
    const color = h.one_star_pct >= 50 ? "#dc2626" : h.one_star_pct >= 35 ? "#d97706" : "#008f3f";
    const marker = L.circleMarker([h.lat, h.lng], {
      radius: 9,
      fillColor: color,
      color: "#ffffff",
      weight: 2,
      opacity: 1,
      fillOpacity: 0.9,
    }).addTo(mapInstance);

    marker.bindPopup(`
      <div style="min-width:210px;font-family:inherit;">
        <strong>${escapeHtml(h.name)}</strong><br/>
        <span style="color:#475569;font-size:12px;">${escapeHtml(h.city)} · Pin ${escapeHtml(h.pincode)}</span><br/>
        <div style="margin:6px 0;font-size:12px;">
          Rating: <strong>${h.rating}★</strong> (${h.reviews} reviews) · 1★: <strong style="color:${color}">${h.one_star_pct}%</strong><br/>
          Swap Density: <strong>${escapeHtml(h.swap_density)}</strong>
        </div>
        <div style="font-size:12px;color:#334155;border-top:1px solid #e2e8f0;padding-top:5px;">
          “${escapeHtml(h.quote)}”
        </div>
      </div>
    `);
    mapMarkers.push(marker);
    bounds.push([h.lat, h.lng]);
  });

  if (bounds.length) {
    mapInstance.fitBounds(bounds, { padding: [30, 30], maxZoom: 12 });
  }

  // Bottom 15 Table
  const bottom = [...filtered].sort((a, b) => b.one_star_pct - a.one_star_pct || a.rating - b.rating).slice(0, 15);
  document.getElementById("bottom-hubs-body").innerHTML = bottom
    .map((h) => {
      const swapTag =
        h.swap_density === "Gap"
          ? `<span class="tag tag-red">Coverage Gap</span>`
          : h.swap_density === "Medium"
          ? `<span class="tag tag-amber">Medium</span>`
          : `<span class="tag tag-green">High</span>`;
      const flagsList = [];
      if (h.phone_mismatch) flagsList.push(`<span class="tag tag-amber">Phone Mismatch</span>`);
      if (h.address_flag) flagsList.push(`<span class="tag tag-red">Pin/Address Flag</span>`);
      return `<tr>
        <td><strong>${escapeHtml(h.name)}</strong><br/><span style="color:#64748b;font-size:0.76rem;">Pin ${escapeHtml(h.pincode)}</span></td>
        <td>${escapeHtml(h.city)}</td>
        <td>${h.rating} ★</td>
        <td><strong style="color:${h.one_star_pct >= 50 ? "#dc2626" : "#b45309"}">${h.one_star_pct}%</strong></td>
        <td>${swapTag}</td>
        <td>${flagsList.length ? flagsList.join(" ") : `<span class="tag tag-green">Clean</span>`}</td>
        <td>${escapeHtml(THEME_LABELS[h.top_theme] || h.top_theme)}</td>
      </tr>`;
    })
    .join("");
}

/* ── TAB 3: CROSS-CHANNEL & FLEET IMPACT ────────────────────────────────── */

function renderCrossTab() {
  const themes = DATA.complaints.themes;

  new Chart(document.getElementById("chart-cross"), {
    type: "bar",
    data: {
      labels: themes.map((t) => t.short_label),
      datasets: [
        {
          label: "Play Store 1★–2★ Mentions (Live)",
          data: themes.map((t) => t.app_low_star_count),
          backgroundColor: "#0b1324",
          borderRadius: 6,
          yAxisID: "yApp",
        },
        {
          label: "NCR Hubs Where #1 Issue (Sample)",
          data: themes.map((t) => t.hub_primary_count),
          backgroundColor: "#00b853",
          borderRadius: 6,
          yAxisID: "yHub",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        yApp: { type: "linear", position: "left", beginAtZero: true, title: { display: true, text: "App Mentions" } },
        yHub: { type: "linear", position: "right", beginAtZero: true, grid: { drawOnChartArea: false }, title: { display: true, text: "NCR Hubs" } },
      },
    },
  });

  const container = document.getElementById("cross-themes-container");
  container.innerHTML = themes
    .map(
      (t) => `
    <div class="card">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
        <h3 style="margin:0;">${escapeHtml(t.label)}</h3>
        <div class="tag-row">
          <span class="tag tag-red">App 1★–2★: ${t.app_low_star_count}</span>
          <span class="tag tag-green">Primary at ${t.hub_primary_count} NCR Hubs</span>
        </div>
      </div>
      <p class="card-sub" style="margin-bottom:12px;"><strong>Fleet Utilization Leakage:</strong> ${escapeHtml(t.fleet_impact)}</p>
      <div class="quotes-grid">
        ${t.quotes
          .map(
            (q) => `
          <div class="quote-card">
            <div class="quote-meta">
              <span><strong>${escapeHtml(q.author)}</strong> · ${escapeHtml(q.channel)}</span>
              <span class="quote-stars">${"★".repeat(q.rating)}${"☆".repeat(5 - q.rating)}</span>
            </div>
            <p class="quote-text">“${escapeHtml(q.text)}”</p>
          </div>`
          )
          .join("")}
      </div>
    </div>`
    )
    .join("");
}

/* ── TAB 4: QUICK FIXES + INTERACTIVE PREVIEWS ──────────────────────────── */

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

function setupWhatsAppSimulator() {
  const msgBox = document.getElementById("wa-messages");

  const welcome = () => {
    msgBox.innerHTML = "";
    appendMsg(
      "bot",
      "नमस्ते Pilot जी! 🛵 Zypp Pilot Saathi में स्वागत है।\nबिना ऐप खोले 1 टैप में मदद पाएं — नीचे से चुनें:"
    );
  };

  const appendMsg = (who, text) => {
    const div = document.createElement("div");
    div.className = `wa-msg ${who === "bot" ? "wa-bot" : "wa-user"}`;
    div.textContent = text;
    msgBox.appendChild(div);
    msgBox.scrollTop = msgBox.scrollHeight;
  };

  const flows = {
    breakdown: {
      user: "1. गाड़ी खराब (Breakdown SOS)",
      bot:
        "🚨 SOS Ticket #ZYP-4821 दर्ज हो गया है!\n📍 लोकेशन मिली: Udyog Vihar Phase 4, Gurgaon\n🔧 नज़दीकी मोबाइल मैकेनिक (रवि · 1.4 km दूर) 18 मिनट में पहुँचेंगे।\n✅ अगर 30 मिनट में रिपेयर नहीं हुआ तो आज का रेंटल ऑटो-फ्रीज़ हो जाएगा।",
    },
    swap: {
      user: "2. नज़दीकी Swap Station",
      bot:
        "🔋 आपके पास 2 लाइव Swap Stations उपलब्ध हैं:\n1) DLF Cyber Park Rack — 0.9 km · 8 चार्ज्ड बैटरी ✅ (Wait: <2 min)\n2) Sector 14 Zypp Hub — 2.1 km · 14 चार्ज्ड बैटरी ✅\n⚠️ Udyog Vihar Rack अभी ऑफलाइन है — वहाँ न जाएं।",
    },
    renew: {
      user: "3. Weekly Rent UPI Renewal",
      bot:
        "💳 आपका Active Plan: Weekly B2B EV (₹1,199/week)\n📅 वैधता: आज रात 11:59 PM तक\n🔗 1-टैप UPI लिंक (PhonePe / GPay / Paytm): upi://pay?zypp=pilot-renew\n✅ पेमेंट के 10 सेकंड में रसीद यहीं WhatsApp पर मिलेगी (कोई डबल कटौती नहीं)।",
    },
  };

  document.querySelectorAll("#wa-actions .wa-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const f = flows[btn.dataset.flow];
      if (!f) return;
      appendMsg("user", f.user);
      setTimeout(() => appendMsg("bot", f.bot), 260);
    });
  });

  document.getElementById("wa-reset-btn").addEventListener("click", welcome);
  welcome();
}

function setupPinChecker() {
  const input = document.getElementById("pin-input");
  const resultBox = document.getElementById("pin-result");

  const lookup = (pinRaw) => {
    const pin = (pinRaw || "").replace(/\D/g, "").slice(0, 6);
    if (pin.length !== 6) {
      resultBox.innerHTML = `<p style="margin:0;color:#dc2626;font-size:0.85rem;">Please enter a valid 6-digit NCR pin code (e.g., 122015, 122001, 201301).</p>`;
      return;
    }

    const hubs = DATA.hubs.hubs;
    let match = hubs.find((h) => h.pincode === pin);
    let exact = true;
    if (!match) {
      exact = false;
      const prefix = pin.slice(0, 3);
      match = hubs.find((h) => h.pincode.startsWith(prefix)) || hubs[0];
    }

    const densityTag =
      match.swap_density === "Gap"
        ? `<span class="tag tag-red">Swap Coverage Gap (&gt;3 km)</span>`
        : match.swap_density === "Medium"
        ? `<span class="tag tag-amber">Medium Swap Density</span>`
        : `<span class="tag tag-green">High Swap Density (&lt;1.5 km)</span>`;

    const waText = encodeURIComponent(
      `Hi Zypp Team, I am a delivery rider in Pin ${pin} (${match.city}) looking for EV rental & nearest swap hub.`
    );

    resultBox.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
        <strong>Pin ${escapeHtml(pin)} · ${escapeHtml(match.city)}</strong>
        ${densityTag}
      </div>
      <p style="margin:6px 0 0;font-size:0.82rem;color:#475569;">
        ${exact ? "Direct Hub Match:" : "Nearest Audited Hub:"} <strong>${escapeHtml(match.name)}</strong> (Rating ${match.rating}★ · 1★ Density ${match.one_star_pct}%)
      </p>
      <div class="pin-metrics">
        <div class="pin-metric">
          <div class="val" style="color:#008f3f;">₹4,200+/mo</div>
          <div class="lbl">Est. Savings vs Petrol (100 km/day)</div>
        </div>
        <div class="pin-metric">
          <div class="val">${match.swap_density === "Gap" ? "4.2 km" : match.swap_density === "Medium" ? "2.1 km" : "0.9 km"}</div>
          <div class="lbl">Est. Nearest Swap Rack</div>
        </div>
        <div class="pin-metric">
          <div class="val">${match.swap_density === "Gap" ? "High Priority" : "Ready"}</div>
          <div class="lbl">Ops Expansion Signal</div>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
        <span style="font-size:0.78rem;color:#475569;">Sample Hub Signal: “${escapeHtml(match.quote)}”</span>
        <a class="btn btn-primary" style="text-decoration:none;font-size:0.78rem;padding:7px 12px;" target="_blank" rel="noopener" href="https://wa.me/911141071407?text=${waText}">
          1-Tap Rider WhatsApp Lead CTA
        </a>
      </div>
    `;
  };

  document.getElementById("pin-check-btn").addEventListener("click", () => lookup(input.value));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") lookup(input.value);
  });

  document.querySelectorAll("#pin-quick-chips .pill").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("#pin-quick-chips .pill").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      input.value = chip.dataset.pin;
      lookup(chip.dataset.pin);
    });
  });

  lookup(input.value);
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

document.addEventListener("DOMContentLoaded", init);
