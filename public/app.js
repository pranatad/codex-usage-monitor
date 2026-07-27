const state = {
  range: "today",
  chart: "tokens",
  data: null,
  loading: false,
  poller: null,
};

const elements = Object.fromEntries([
  "liveState", "refreshButton", "scanMeta", "requestMetric", "sessionMetric",
  "inputMetric", "uncachedMetric", "cachedMetric", "cacheRateMetric", "outputMetric",
  "reasoningMetric", "costMetric", "chartLegend", "chartWrap", "planChip", "limitOrbit",
  "limitValue", "limitWindow", "limitReset", "modelRows", "recentRows", "footerTime", "toast",
].map((id) => [id, document.getElementById(id)]));

const numberFormat = new Intl.NumberFormat("en-US");
const compactFormat = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const moneyFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });
const relativeFormat = new Intl.RelativeTimeFormat("id-ID", { numeric: "auto" });

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatTokens(value, compact = false) {
  const numeric = Number(value || 0);
  return compact && numeric >= 10_000 ? compactFormat.format(numeric) : numberFormat.format(numeric);
}

function formatMoney(value) {
  return moneyFormat.format(Number(value || 0));
}

function relativeTime(timestamp) {
  const deltaSeconds = (Date.parse(timestamp) - Date.now()) / 1000;
  const units = [
    ["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1],
  ];
  for (const [unit, seconds] of units) {
    if (Math.abs(deltaSeconds) >= seconds || unit === "second") {
      return relativeFormat.format(Math.round(deltaSeconds / seconds), unit);
    }
  }
  return "baru saja";
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  window.setTimeout(() => elements.toast.classList.remove("is-visible"), 4200);
}

function setLoading(loading) {
  state.loading = loading;
  elements.refreshButton.classList.toggle("is-loading", loading);
  elements.refreshButton.disabled = loading;
  if (loading && !state.data) {
    elements.liveState.className = "live-state";
    elements.liveState.lastElementChild.textContent = "SYNCING";
  }
}

async function loadData({ silent = false } = {}) {
  if (state.loading) return;
  setLoading(true);
  try {
    const response = await fetch(`/api/usage?range=${encodeURIComponent(state.range)}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.data = await response.json();
    render();
    elements.liveState.className = "live-state is-live";
    elements.liveState.lastElementChild.textContent = "LIVE";
  } catch (error) {
    elements.liveState.className = "live-state is-error";
    elements.liveState.lastElementChild.textContent = "OFFLINE";
    if (!silent) showToast(`Dashboard gagal membaca usage: ${error.message}`);
  } finally {
    setLoading(false);
  }
}

function renderSummary() {
  const { summary, sessions } = state.data;
  elements.requestMetric.textContent = formatTokens(summary.requests);
  elements.sessionMetric.textContent = `${formatTokens(sessions.length)} sesi aktif`;
  elements.inputMetric.textContent = formatTokens(summary.inputTokens, true);
  elements.uncachedMetric.textContent = `${formatTokens(summary.uncachedTokens, true)} uncached`;
  elements.cachedMetric.textContent = formatTokens(summary.cachedTokens, true);
  elements.cacheRateMetric.textContent = `${(summary.cacheRate * 100).toFixed(1)}% cache rate`;
  elements.outputMetric.textContent = formatTokens(summary.outputTokens, true);
  elements.reasoningMetric.textContent = `${formatTokens(summary.reasoningTokens, true)} reasoning`;
  elements.costMetric.textContent = formatMoney(summary.estimatedCost);
}

function createSvgElement(tag, attributes = {}, text = null) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text != null) element.textContent = text;
  return element;
}

function renderChart() {
  const rows = state.data.timeline;
  if (!rows.length) {
    elements.chartWrap.innerHTML = '<div class="empty-chart">Belum ada request pada rentang ini.</div>';
    return;
  }

  const width = 900;
  const height = 280;
  const margin = { top: 16, right: 16, bottom: 38, left: 58 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const isCost = state.chart === "cost";
  const valueOf = (row) => isCost ? row.estimatedCost : row.uncachedTokens + row.cachedTokens + row.outputTokens;
  const maxValue = Math.max(...rows.map(valueOf), 1);
  const barSlot = plotWidth / rows.length;
  const barWidth = Math.max(3, Math.min(24, barSlot * .62));

  const svg = createSvgElement("svg", {
    class: "usage-chart",
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": isCost ? "Grafik estimasi biaya" : "Grafik token input, cache dan output",
  });

  for (let index = 0; index <= 4; index += 1) {
    const y = margin.top + (plotHeight / 4) * index;
    const value = maxValue * (1 - index / 4);
    svg.append(createSvgElement("line", { x1: margin.left, x2: width - margin.right, y1: y, y2: y, class: "chart-grid" }));
    svg.append(createSvgElement("text", { x: margin.left - 9, y: y + 4, "text-anchor": "end", class: "chart-axis-label" }, isCost ? `$${value.toFixed(value < 1 ? 2 : 0)}` : compactFormat.format(value)));
  }

  const labelStep = Math.max(1, Math.ceil(rows.length / 8));
  rows.forEach((row, index) => {
    const x = margin.left + barSlot * index + (barSlot - barWidth) / 2;
    if (isCost) {
      const barHeight = (row.estimatedCost / maxValue) * plotHeight;
      svg.append(createSvgElement("rect", { x, y: margin.top + plotHeight - barHeight, width: barWidth, height: Math.max(1, barHeight), fill: "#f0c75e", class: "chart-bar", rx: 1 }));
    } else {
      const segments = [
        [row.uncachedTokens, "#ff795f"],
        [row.cachedTokens, "#68a8ff"],
        [row.outputTokens, "#55d98b"],
      ];
      let bottom = margin.top + plotHeight;
      for (const [value, color] of segments) {
        const segmentHeight = (value / maxValue) * plotHeight;
        if (segmentHeight <= 0) continue;
        bottom -= segmentHeight;
        svg.append(createSvgElement("rect", { x, y: bottom, width: barWidth, height: Math.max(1, segmentHeight), fill: color, class: "chart-bar", rx: 1 }));
      }
    }
    if (index % labelStep === 0 || index === rows.length - 1) {
      const label = row.key.includes("T") ? row.key.slice(11, 16) : row.key.slice(5);
      svg.append(createSvgElement("text", { x: x + barWidth / 2, y: height - 12, "text-anchor": "middle", class: "chart-axis-label" }, label));
    }
  });

  elements.chartWrap.replaceChildren(svg);
  elements.chartLegend.innerHTML = isCost
    ? '<span><i class="legend-output" style="background:var(--yellow)"></i>API-equivalent estimate</span>'
    : '<span><i class="legend-uncached"></i>Uncached</span><span><i class="legend-cached"></i>Cached</span><span><i class="legend-output"></i>Output</span>';
}

function renderLimit() {
  const rate = state.data.rateLimit;
  const primary = rate?.primary;
  if (!primary) {
    elements.planChip.textContent = "NO DATA";
    elements.limitValue.textContent = "—";
    elements.limitWindow.textContent = "—";
    elements.limitReset.textContent = "—";
    elements.limitOrbit.style.setProperty("--usage", "0deg");
    return;
  }
  const used = Math.max(0, Math.min(100, Number(primary.used_percent || 0)));
  elements.planChip.textContent = rate.plan_type || "Codex";
  elements.limitValue.textContent = `${used.toFixed(0)}%`;
  elements.limitWindow.textContent = primary.window_minutes >= 10080 ? `${Math.round(primary.window_minutes / 10080)} minggu` : `${Math.round(primary.window_minutes / 60)} jam`;
  elements.limitReset.textContent = primary.resets_at
    ? new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(primary.resets_at * 1000))
    : "—";
  elements.limitOrbit.style.setProperty("--usage", `${used * 3.6}deg`);
}

function renderModels() {
  if (!state.data.models.length) {
    elements.modelRows.innerHTML = '<tr><td colspan="5" class="table-empty">Belum ada usage pada rentang ini.</td></tr>';
    return;
  }
  elements.modelRows.innerHTML = state.data.models.map((row) => `
    <tr>
      <td><span class="model-dot"></span><span class="model-name">${escapeHtml(row.model)}</span></td>
      <td>${formatTokens(row.requests)}</td>
      <td>${formatTokens(row.inputTokens, true)}</td>
      <td>${formatTokens(row.outputTokens, true)}</td>
      <td>${row.unpricedRequests === row.requests ? "—" : formatMoney(row.estimatedCost)}</td>
    </tr>
  `).join("");
}

function renderRecent() {
  if (!state.data.recent.length) {
    elements.recentRows.innerHTML = '<tr><td colspan="3" class="table-empty">Belum ada request pada rentang ini.</td></tr>';
    return;
  }
  elements.recentRows.innerHTML = state.data.recent.map((row) => `
    <tr>
      <td><span class="model-name">${escapeHtml(row.model)}</span><span class="project-name">${escapeHtml(row.project)}</span></td>
      <td><span class="token-in">${formatTokens(row.input_tokens, true)}</span> · <span class="token-cache">${formatTokens(row.cached_input_tokens, true)}</span> · <span class="token-out">${formatTokens(row.output_tokens, true)}</span></td>
      <td title="${escapeHtml(new Date(row.timestamp).toLocaleString("id-ID"))}">${escapeHtml(relativeTime(row.timestamp))}</td>
    </tr>
  `).join("");
}

function render() {
  renderSummary();
  renderChart();
  renderLimit();
  renderModels();
  renderRecent();
  const { meta, generatedAt } = state.data;
  elements.scanMeta.textContent = `${meta.scannedFiles} SESSION FILES · ${numberFormat.format(meta.totalKnownRequests)} KNOWN REQUESTS · AUTO 8S`;
  elements.footerTime.textContent = `UPDATED ${new Date(generatedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
}

document.querySelectorAll("[data-range]").forEach((button) => {
  button.addEventListener("click", () => {
    state.range = button.dataset.range;
    document.querySelectorAll("[data-range]").forEach((candidate) => candidate.setAttribute("aria-pressed", String(candidate === button)));
    loadData();
  });
});

document.querySelectorAll("[data-chart]").forEach((button) => {
  button.addEventListener("click", () => {
    state.chart = button.dataset.chart;
    document.querySelectorAll("[data-chart]").forEach((candidate) => candidate.setAttribute("aria-pressed", String(candidate === button)));
    if (state.data) renderChart();
  });
});

elements.refreshButton.addEventListener("click", () => loadData());
window.addEventListener("focus", () => loadData({ silent: true }));
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) loadData({ silent: true });
});

loadData();
state.poller = window.setInterval(() => {
  if (!document.hidden) loadData({ silent: true });
}, 8000);
