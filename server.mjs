import http from "node:http";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UsageStore } from "./lib/usage-store.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(root, "public");
const userHome = process.env.HOME;
if (!process.env.CODEX_HOME && !userHome) {
  throw new Error("Set CODEX_HOME or HOME before starting Codex Usage Monitor.");
}
const codexHome = process.env.CODEX_HOME || path.join(userHome, ".codex");
const pricing = JSON.parse(await fs.readFile(path.join(root, "pricing.json"), "utf8"));
const store = new UsageStore({ codexHome, pricing });
const host = process.env.CODEX_USAGE_HOST || "127.0.0.1";
const port = Number(process.env.CODEX_USAGE_PORT || 4319);

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

function sendJson(response, status, data) {
  response.writeHead(status, {
    "content-type": contentTypes[".json"],
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify(data));
}

async function serveStatic(pathname, response) {
  const requested = pathname === "/" ? "index.html" : pathname.slice(1);
  const target = path.resolve(publicDir, requested);
  if (!target.startsWith(`${publicDir}${path.sep}`) && target !== path.join(publicDir, "index.html")) {
    sendJson(response, 403, { error: "Forbidden" });
    return;
  }
  try {
    const body = await fs.readFile(target);
    response.writeHead(200, {
      "content-type": contentTypes[path.extname(target)] || "application/octet-stream",
      "cache-control": target.endsWith("index.html") ? "no-cache" : "public, max-age=300",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "content-security-policy": "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'",
    });
    response.end(body);
  } catch (error) {
    if (error.code === "ENOENT") sendJson(response, 404, { error: "Not found" });
    else throw error;
  }
}

const server = http.createServer(async (request, response) => {
  try {
    if (request.method !== "GET") {
      sendJson(response, 405, { error: "Method not allowed" });
      return;
    }
    const url = new URL(request.url, `http://${request.headers.host || `${host}:${port}`}`);
    if (url.pathname === "/api/health") {
      sendJson(response, 200, { ok: true, mode: "read-only" });
      return;
    }
    if (url.pathname === "/api/usage") {
      const snapshot = await store.snapshot(url.searchParams.get("range") || "today");
      sendJson(response, 200, snapshot);
      return;
    }
    await serveStatic(url.pathname, response);
  } catch (error) {
    console.error("[codex-usage]", error);
    sendJson(response, 500, { error: "Unable to read Codex usage data" });
  }
});

server.listen(port, host, () => {
  console.log(`Codex Usage Monitor: http://${host}:${port}`);
  console.log(`Reading counters from: ${codexHome}`);
  store.sync().catch((error) => console.error("Initial usage scan failed:", error));
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
