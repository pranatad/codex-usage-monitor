#!/usr/bin/env bash
set -Eeuo pipefail

trap 'printf "Uninstall failed near line %s.\n" "$LINENO" >&2' ERR

dry_run=false
if [[ "${1:-}" == "--dry-run" ]]; then
  dry_run=true
  shift
fi
if [[ $# -ne 0 ]]; then
  printf "Usage: %s [--dry-run]\n" "${0##*/}" >&2
  exit 2
fi

data_home="${XDG_DATA_HOME:-$HOME/.local/share}"
config_home="${XDG_CONFIG_HOME:-$HOME/.config}"
bin_home="${XDG_BIN_HOME:-$HOME/.local/bin}"
install_dir="$data_home/codex-usage-monitor"
launcher_path="$bin_home/codex-usage-monitor"
desktop_path="$data_home/applications/codex-usage-monitor.desktop"
autostart_path="$config_home/autostart/codex-usage-monitor.desktop"
marker="$install_dir/.installed-by-codex-usage-monitor"

if [[ "$install_dir" != "$data_home/codex-usage-monitor" || "$install_dir" != /* || "$install_dir" == "/" ]]; then
  printf "Refusing unsafe installation path: %s\n" "$install_dir" >&2
  exit 1
fi

if [[ ! -f "$marker" ]] || [[ "$(<"$marker")" != "codex-usage-monitor" ]]; then
  printf "Refusing to remove unrecognized directory: %s\n" "$install_dir" >&2
  exit 1
fi

if "$dry_run"; then
  printf "Would remove: %s\n" "$launcher_path"
  printf "Would remove: %s\n" "$desktop_path"
  printf "Would remove: %s\n" "$autostart_path"
  printf "Would remove: %s\n" "$install_dir"
  exit 0
fi

rm -f -- "$launcher_path" "$desktop_path" "$autostart_path"
rm -r -- "$install_dir"

printf "Uninstalled Codex Usage Monitor.\n"
printf "A currently running server may continue until logout or manual termination.\n"
