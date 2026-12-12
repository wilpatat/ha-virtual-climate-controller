#!/usr/bin/env bash
# Starts the local test Home Assistant set up by setup_local_ha.sh.
# See docs/LOCAL_HA.md.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
STATE_DIR="$REPO_ROOT/.local_ha"
VENV_DIR="$STATE_DIR/venv"
CONFIG_DIR="$STATE_DIR/config"

if [ ! -x "$VENV_DIR/bin/python" ] || [ ! -d "$CONFIG_DIR/.storage" ]; then
  echo "Not set up yet. Run scripts/local_ha/setup_local_ha.sh first." >&2
  exit 1
fi

echo "Starting on http://localhost:8123  (admin / localtest123, viewer / localtest123)"
# Run from the config dir, not the repo root: the repo root has its own
# custom_components/ (just virtual_climate_controller, no mock_eurom), and
# "custom_components" is a namespace package, so running with the repo
# root as cwd silently merges in — or even shadows — the config dir's copy.
cd "$CONFIG_DIR"
exec "$VENV_DIR/bin/python" -m homeassistant --config "$CONFIG_DIR" "$@"
