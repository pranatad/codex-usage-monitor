import { promises as fs } from "node:fs";
import path from "node:path";

const EMPTY_USAGE = Object.freeze({
  input_tokens: 0,
  cached_input_tokens: 0,
  output_tokens: 0,
  reasoning_output_tokens: 0,
  total_tokens: 0,
});

function number(value) {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

function normalizeUsage(raw = {}) {
  const input = number(raw.input_tokens);
  const cached = Math.min(input, number(raw.cached_input_tokens));
  const output = number(raw.output_tokens);
  return {
    input_tokens: input,
    cached_input_tokens: cached,
    output_tokens: output,
    reasoning_output_tokens: number(raw.reasoning_output_tokens),
    total_tokens: number(raw.total_tokens) || input + output,
  };
}

function usageDelta(current, previous) {
  if (!current || !previous) return null;
  const delta = {};
  for (const key of Object.keys(EMPTY_USAGE)) {
    delta[key] = Math.max(0, number(current[key]) - number(previous[key]));
  }
  return delta.total_tokens > 0 ? delta : null;
}

function localDayKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function hourKey(date) {
  return `${localDayKey(date)}T${String(date.getHours()).padStart(2, "0")}:00`;
}

function startForRange(range, now = new Date()) {
  const start = new Date(now);
  if (range === "today") {
    start.setHours(0, 0, 0, 0);
    return start.getTime();
  }
  const hours = { "24h": 24, "7d": 24 * 7, "30d": 24 * 30 }[range];
  return hours ? now.getTime() - hours * 60 * 60 * 1000 : 0;
}

async function listJsonlFiles(root) {
  const files = [];
  async function visit(directory) {
    let entries;
    try {
      entries = await fs.readdir(directory, { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") return;
      throw error;
    }
    for (const entry of entries) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(target);
      else if (entry.isFile() && entry.name.endsWith(".jsonl")) files.push(target);
    }
  }
  await visit(root);
  return files;
}

function emptyFileState(filePath) {
  return {
    filePath,
    size: 0,
    mtimeMs: 0,
    remainder: "",
    session: {
      id: path.basename(filePath, ".jsonl"),
      startedAt: null,
      cwd: null,
      project: "unknown",
      source: "codex",
      originator: "codex",
      cliVersion: null,
    },
    currentModel: "unknown",
    previousTotal: null,
    requests: [],
    rateLimit: null,
  };
}

export function parseEventLine(state, line) {
  if (!line.trim()) return;
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    return;
  }

  const payload = event.payload || {};
  if (event.type === "session_meta") {
    state.session.id = payload.id || state.session.id;
    state.session.startedAt = payload.timestamp || event.timestamp || state.session.startedAt;
    state.session.cwd = payload.cwd || state.session.cwd;
    state.session.project = payload.cwd ? path.basename(payload.cwd) || payload.cwd : state.session.project;
    state.session.source = payload.source || state.session.source;
    state.session.originator = payload.originator || state.session.originator;
    state.session.cliVersion = payload.cli_version || state.session.cliVersion;
    return;
  }

  if (event.type === "turn_context") {
    state.currentModel = payload.model || state.currentModel;
    if (payload.cwd) {
      state.session.cwd = payload.cwd;
      state.session.project = path.basename(payload.cwd) || payload.cwd;
    }
    return;
  }

  if (event.type !== "event_msg" || payload.type !== "token_count") return;
  const info = payload.info;
  if (payload.rate_limits) {
    state.rateLimit = {
      timestamp: event.timestamp,
      ...payload.rate_limits,
    };
  }
  if (!info) return;

  const currentTotal = info.total_token_usage ? normalizeUsage(info.total_token_usage) : null;
  let usage = info.last_token_usage ? normalizeUsage(info.last_token_usage) : null;
  if (!usage || usage.total_tokens <= 0) usage = usageDelta(currentTotal, state.previousTotal);
  if (currentTotal) state.previousTotal = currentTotal;
  if (!usage || usage.total_tokens <= 0) return;

  state.requests.push({
    id: `${state.session.id}:${state.requests.length + 1}`,
    sessionId: state.session.id,
    timestamp: event.timestamp || state.session.startedAt,
    model: state.currentModel || "unknown",
    project: state.session.project,
    source: state.session.source,
    originator: state.session.originator,
    ...usage,
  });
}

function parseChunk(state, chunk, isFinal = false) {
  const combined = state.remainder + chunk;
  const lines = combined.split(/\r?\n/);
  state.remainder = isFinal ? "" : lines.pop() || "";
  for (const line of lines) parseEventLine(state, line);
  if (isFinal && state.remainder) {
    parseEventLine(state, state.remainder);
    state.remainder = "";
  }
}

async function updateFileState(cached, filePath, stat) {
  let state = cached;
  if (!state || stat.size < state.size) state = emptyFileState(filePath);
  if (stat.size === state.size && stat.mtimeMs === state.mtimeMs) return state;

  const handle = await fs.open(filePath, "r");
  try {
    const length = stat.size - state.size;
    if (length > 0) {
      const buffer = Buffer.allocUnsafe(length);
      const { bytesRead } = await handle.read(buffer, 0, length, state.size);
      parseChunk(state, buffer.subarray(0, bytesRead).toString("utf8"));
    }
    state.size = stat.size;
    state.mtimeMs = stat.mtimeMs;
    return state;
  } finally {
    await handle.close();
  }
}

function findPrice(model, pricing) {
  if (!model) return null;
  const models = pricing.models || {};
  if (models[model]) return models[model];
  const normalized = model.replace(/^openai\//, "").replace(/-high$|-xhigh$|-medium$|-low$/, "");
  return models[normalized] || null;
}

export function estimateRequestCost(request, pricing) {
  const price = findPrice(request.model, pricing);
  if (!price) return null;
  const input = number(request.input_tokens);
  const cached = Math.min(input, number(request.cached_input_tokens));
  const uncached = Math.max(0, input - cached);
  const long = price.long_context_threshold && input > price.long_context_threshold;
  const inputMultiplier = long ? number(price.long_context_input_multiplier) || 1 : 1;
  const outputMultiplier = long ? number(price.long_context_output_multiplier) || 1 : 1;
  return (
    ((uncached * number(price.input) + cached * number(price.cached_input)) * inputMultiplier +
      number(request.output_tokens) * number(price.output) * outputMultiplier) /
    1_000_000
  );
}

function aggregateRows(requests, pricing, keyOf) {
  const groups = new Map();
  for (const request of requests) {
    const key = keyOf(request);
    const row = groups.get(key) || {
      key,
      requests: 0,
      inputTokens: 0,
      cachedTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      totalTokens: 0,
      estimatedCost: 0,
      unpricedRequests: 0,
      lastAt: null,
    };
    const cost = estimateRequestCost(request, pricing);
    row.requests += 1;
    row.inputTokens += request.input_tokens;
    row.cachedTokens += request.cached_input_tokens;
    row.outputTokens += request.output_tokens;
    row.reasoningTokens += request.reasoning_output_tokens;
    row.totalTokens += request.total_tokens;
    if (cost == null) row.unpricedRequests += 1;
    else row.estimatedCost += cost;
    if (!row.lastAt || Date.parse(request.timestamp) > Date.parse(row.lastAt)) row.lastAt = request.timestamp;
    groups.set(key, row);
  }
  return [...groups.values()];
}

function summarize(requests, pricing) {
  const [summary] = aggregateRows(requests, pricing, () => "summary");
  const result = summary || {
    requests: 0,
    inputTokens: 0,
    cachedTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
    estimatedCost: 0,
    unpricedRequests: 0,
  };
  result.uncachedTokens = Math.max(0, result.inputTokens - result.cachedTokens);
  result.cacheRate = result.inputTokens ? result.cachedTokens / result.inputTokens : 0;
  return result;
}

export class UsageStore {
  constructor({ codexHome, pricing }) {
    this.codexHome = codexHome;
    this.pricing = pricing;
    this.fileCache = new Map();
    this.syncPromise = null;
  }

  async sync() {
    if (this.syncPromise) return this.syncPromise;
    this.syncPromise = this.#syncFiles().finally(() => {
      this.syncPromise = null;
    });
    return this.syncPromise;
  }

  async #syncFiles() {
    const roots = [path.join(this.codexHome, "sessions"), path.join(this.codexHome, "archived_sessions")];
    const files = (await Promise.all(roots.map(listJsonlFiles))).flat();
    const live = new Set(files);
    for (const filePath of files) {
      const stat = await fs.stat(filePath);
      const state = await updateFileState(this.fileCache.get(filePath), filePath, stat);
      this.fileCache.set(filePath, state);
    }
    for (const filePath of this.fileCache.keys()) {
      if (!live.has(filePath)) this.fileCache.delete(filePath);
    }
  }

  async snapshot(range = "today") {
    await this.sync();
    const allowedRange = ["today", "24h", "7d", "30d", "all"].includes(range) ? range : "today";
    const from = startForRange(allowedRange);
    const allStates = [...this.fileCache.values()];
    const allRequests = allStates.flatMap((state) => state.requests);
    const requests = allRequests
      .filter((request) => request.timestamp && Date.parse(request.timestamp) >= from)
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

    const models = aggregateRows(requests, this.pricing, (request) => request.model)
      .map((row) => ({ ...row, model: row.key }))
      .sort((a, b) => b.totalTokens - a.totalTokens);

    const sessions = aggregateRows(requests, this.pricing, (request) => request.sessionId)
      .map((row) => {
        const request = requests.find((candidate) => candidate.sessionId === row.key);
        return { ...row, sessionId: row.key, model: request?.model || "unknown", project: request?.project || "unknown" };
      })
      .sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt));

    const hourly = allowedRange === "today" || allowedRange === "24h";
    const timeline = aggregateRows(requests, this.pricing, (request) => {
      const date = new Date(request.timestamp);
      return hourly ? hourKey(date) : localDayKey(date);
    })
      .map((row) => ({ ...row, uncachedTokens: Math.max(0, row.inputTokens - row.cachedTokens) }))
      .sort((a, b) => a.key.localeCompare(b.key));

    const latestRateLimit = allStates
      .map((state) => state.rateLimit)
      .filter(Boolean)
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0] || null;

    return {
      range: allowedRange,
      generatedAt: new Date().toISOString(),
      summary: summarize(requests, this.pricing),
      timeline,
      models,
      sessions: sessions.slice(0, 30),
      recent: requests.slice(0, 40).map((request) => ({
        ...request,
        estimatedCost: estimateRequestCost(request, this.pricing),
      })),
      rateLimit: latestRateLimit,
      meta: {
        scannedFiles: this.fileCache.size,
        totalKnownRequests: allRequests.length,
        pricingAsOf: this.pricing.as_of,
        costMode: "api_equivalent_estimate",
        privacy: "Only session metadata and token counters are parsed. Prompt and response content are never returned.",
      },
    };
  }
}

export { emptyFileState, parseChunk, normalizeUsage, startForRange };
