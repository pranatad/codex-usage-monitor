# Codex Usage Monitor

A local, read-only usage dashboard for Codex CLI. It reads token counters from local Codex session files without proxying requests, changing your model provider, or requiring an API key.

> [!IMPORTANT]
> This is an independent community project. It is not affiliated with, endorsed by, or supported by OpenAI.

[Bahasa Indonesia](README.id.md)

## What it shows

- Input, cached input, output, and reasoning tokens
- Requests grouped by model and session
- Today, 24-hour, 7-day, 30-day, and all-time views
- The latest Codex usage-limit event available in the session metadata
- API-equivalent cost estimates from a versioned local pricing file
- Recent request metadata without prompt or response text

## Privacy model

The server binds to `127.0.0.1` by default and does not send telemetry.

It scans:

- `${CODEX_HOME:-~/.codex}/sessions/**/*.jsonl`
- `${CODEX_HOME:-~/.codex}/archived_sessions/**/*.jsonl`

Only session metadata and token-count events are parsed. Prompt and response content are never returned by the dashboard API. Project names and model names are still local metadata, so do not expose the server to an untrusted network.

Codex session storage is an implementation detail and may change in a future Codex release. The project is tested against the event shapes represented in `test/`.

## Requirements

- Node.js 20 or newer
- Codex CLI with local session history
- Linux with an XDG-compatible desktop for the optional installer

No production npm dependencies are required.

## Run from source

```bash
npm test
npm start
```

Open <http://127.0.0.1:4319>.

Environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `CODEX_HOME` | `~/.codex` | Codex data directory |
| `CODEX_USAGE_HOST` | `127.0.0.1` | Listen address |
| `CODEX_USAGE_PORT` | `4319` | Listen port |

## Linux desktop installation

```bash
./scripts/install-linux.sh
```

The installer copies the application to the XDG data directory, adds a menu entry, and enables login autostart. It does not open the browser during login.

Run `codex-usage-monitor` or choose **Codex Usage Monitor** from your application menu.

Preview changes without installing:

```bash
./scripts/install-linux.sh --dry-run
```

Uninstall:

```bash
./scripts/uninstall-linux.sh
```

The uninstaller only removes an installation containing this project's marker file.

## Cost estimates

Costs are API-equivalent estimates, not actual ChatGPT subscription charges. Prices are stored in `pricing.json` with an `as_of` date and official source links.

The estimate currently includes uncached input, cached input, output, and documented long-context multipliers. It does not include cache-write charges, tool-call fees, Priority processing, Scale Tier, Batch discounts, negotiated pricing, taxes, or credits.

Unknown models remain visible but are excluded from the estimated total.

## Security

- No API key is needed.
- The application does not read `~/.codex/auth.json`.
- The dashboard has no write endpoints.
- No prompt or response content is exposed by its API.
- Do not attach real Codex session files to public issues.

See [SECURITY.md](SECURITY.md) before reporting a vulnerability.

## Development

```bash
npm test
npm run check
```

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT
