#!/usr/bin/env bash
set -Eeuo pipefail

trap 'printf "Installation failed near line %s.\n" "$LINENO" >&2' ERR

dry_run=false
if [[ "${1:-}" == "--dry-run" ]]; then
  dry_run=true
  shift
fi
if [[ $# -ne 0 ]]; then
  printf "Usage: %s [--dry-run]\n" "${0##*/}" >&2
  exit 2
fi

source_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
node_bin="$(command -v node || true)"

if [[ -z "$node_bin" ]]; then
  printf "Node.js 20 or newer is required.\n" >&2
  exit 1
fi

node_major="$("$node_bin" -p 'Number(process.versions.node.split(".")[0])')"
if [[ "$node_major" -lt 20 ]]; then
  printf "Node.js 20 or newer is required; found %s.\n" "$("$node_bin" --version)" >&2
  exit 1
fi

data_home="${XDG_DATA_HOME:-$HOME/.local/share}"
config_home="${XDG_CONFIG_HOME:-$HOME/.config}"
bin_home="${XDG_BIN_HOME:-$HOME/.local/bin}"
install_dir="$data_home/codex-usage-monitor"
applications_dir="$data_home/applications"
autostart_dir="$config_home/autostart"
launcher_path="$bin_home/codex-usage-monitor"
desktop_path="$applications_dir/codex-usage-monitor.desktop"
autostart_path="$autostart_dir/codex-usage-monitor.desktop"

for target in "$install_dir" "$applications_dir" "$autostart_dir" "$bin_home"; do
  if [[ "$target" != /* || "$target" == "/" ]]; then
    printf "Refusing unsafe installation path: %s\n" "$target" >&2
    exit 1
  fi
done

if "$dry_run"; then
  printf "Would install application: %s\n" "$install_dir"
  printf "Would install launcher:    %s\n" "$launcher_path"
  printf "Would install menu entry:  %s\n" "$desktop_path"
  printf "Would install autostart:   %s\n" "$autostart_path"
  exit 0
fi

temp_dir="$(mktemp -d)"
cleanup() {
  rm -r -- "$temp_dir"
}
trap cleanup EXIT

install -d -m 0755 \
  "$install_dir/public" \
  "$install_dir/lib" \
  "$bin_home" \
  "$applications_dir" \
  "$autostart_dir"

install -m 0644 \
  "$source_dir/server.mjs" \
  "$source_dir/launcher.mjs" \
  "$source_dir/pricing.json" \
  "$source_dir/package.json" \
  "$source_dir/LICENSE" \
  "$source_dir/README.md" \
  "$install_dir/"
cp -R -- "$source_dir/public/." "$install_dir/public/"
cp -R -- "$source_dir/lib/." "$install_dir/lib/"
printf "codex-usage-monitor\n" > "$install_dir/.installed-by-codex-usage-monitor"

escaped_install_dir="$(printf "%q" "$install_dir")"
escaped_node_bin="$(printf "%q" "$node_bin")"
cat > "$temp_dir/launcher" <<EOF
#!/usr/bin/env bash
set -Eeuo pipefail
exec $escaped_node_bin $escaped_install_dir/launcher.mjs "\$@"
EOF
install -m 0755 "$temp_dir/launcher" "$launcher_path"

desktop_quote() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  printf '"%s"' "$value"
}

launcher_exec="$(desktop_quote "$launcher_path")"
node_exec="$(desktop_quote "$node_bin")"
server_exec="$(desktop_quote "$install_dir/server.mjs")"

cat > "$temp_dir/application.desktop" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Codex Usage Monitor
GenericName=Token Usage Dashboard
Comment=Monitor Codex CLI token usage locally
Exec=$launcher_exec
Icon=utilities-system-monitor
Terminal=false
Categories=Development;
Keywords=Codex;OpenAI;Tokens;Usage;Monitor;
StartupNotify=true
EOF
install -m 0644 "$temp_dir/application.desktop" "$desktop_path"

cat > "$temp_dir/autostart.desktop" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Codex Usage Monitor
Comment=Start the local Codex CLI usage dashboard
Exec=$node_exec $server_exec
Icon=utilities-system-monitor
Terminal=false
Hidden=false
NoDisplay=true
X-GNOME-Autostart-enabled=true
StartupNotify=false
EOF
install -m 0644 "$temp_dir/autostart.desktop" "$autostart_path"

printf "Installed Codex Usage Monitor.\n"
printf "Run: %s\n" "$launcher_path"
printf "Autostart will take effect at the next desktop login.\n"
