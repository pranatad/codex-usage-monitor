# Security Policy

## Supported versions

Security fixes are applied to the latest release on the default branch.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting or Security Advisories for this repository. Do not open a public issue for a vulnerability that could expose local Codex data.

Never attach:

- Codex JSONL session files
- `~/.codex/auth.json`
- API keys, access tokens, cookies, or request headers
- Screenshots containing private project or account information

Provide a minimal synthetic reproduction instead. Include the affected version, operating system, impact, and steps to reproduce.

## Security boundaries

Codex Usage Monitor is intended for a single user on a local machine. Its default `127.0.0.1` binding is part of the security model. Authentication and multi-user network deployment are out of scope.
