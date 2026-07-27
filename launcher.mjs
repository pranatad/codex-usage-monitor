import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const port = Number(process.env.CODEX_USAGE_PORT || 4319);
const APP_URL = `http://127.0.0.1:${port}`;
const appDir = dirname(fileURLToPath(import.meta.url));
const serverPath = join(appDir, 'server.mjs');

async function isMonitorRunning() {
  try {
    const response = await fetch(`${APP_URL}/api/health`, {
      signal: AbortSignal.timeout(750),
    });
    if (!response.ok) return false;
    const health = await response.json();
    return health.ok === true && health.mode === 'read-only';
  } catch {
    return false;
  }
}

async function waitForMonitor() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (await isMonitorRunning()) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

if (!(await isMonitorRunning())) {
  const server = spawn(process.execPath, [serverPath], {
    cwd: appDir,
    detached: true,
    stdio: 'ignore',
  });
  server.unref();

  if (!(await waitForMonitor())) {
    process.exitCode = 1;
    throw new Error(`Codex Usage Monitor gagal berjalan di ${APP_URL}`);
  }
}

const openCommand = process.platform === 'darwin'
  ? { command: 'open', args: [APP_URL] }
  : process.platform === 'win32'
    ? { command: 'cmd', args: ['/c', 'start', '', APP_URL] }
    : { command: 'xdg-open', args: [APP_URL] };

const browser = spawn(openCommand.command, openCommand.args, {
  detached: true,
  stdio: 'ignore',
});
browser.unref();
