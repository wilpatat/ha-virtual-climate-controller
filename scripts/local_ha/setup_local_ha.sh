#!/usr/bin/env bash
# Sets up a local, disposable test Home Assistant for Virtual Climate Controller.
# See docs/LOCAL_HA.md. Safe to re-run; it reuses what already exists.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
STATE_DIR="$REPO_ROOT/.local_ha"
VENV_DIR="$STATE_DIR/venv"
CONFIG_DIR="$STATE_DIR/config"
HA_VERSION="2026.12.1"  # kept in step with requirements_test.txt's pytest-homeassistant pin
PYTHON_VERSION="3.14"

if ! command -v uv >/dev/null 2>&1; then
  echo "uv is required (https://docs.astral.sh/uv/). Install it first." >&2
  exit 1
fi

mkdir -p "$STATE_DIR"

if [ ! -x "$VENV_DIR/bin/python" ]; then
  echo "==> Creating venv ($PYTHON_VERSION) at $VENV_DIR"
  uv venv "$VENV_DIR" --python "$PYTHON_VERSION"
else
  echo "==> Reusing venv at $VENV_DIR"
fi

PY="$VENV_DIR/bin/python"

if ! "$PY" -c "import pyric" >/dev/null 2>&1; then
  echo "==> Building the PyRIC stub (real PyRIC's setup.py does not build on current Python; VCC's test setup never uses Bluetooth)"
  uv pip install --python "$PY" build >/dev/null
  rm -rf "$SCRIPT_DIR/pyric_stub/dist"
  (cd "$SCRIPT_DIR/pyric_stub" && "$PY" -m build --wheel --outdir dist >/dev/null)
  uv pip install --python "$PY" "$SCRIPT_DIR"/pyric_stub/dist/*.whl
fi

if ! "$PY" -c "import pymicro_vad" >/dev/null 2>&1; then
  echo "==> Building the pymicro-vad stub (the real one needs a C toolchain and does not build on current Python; assist_pipeline's voice VAD is never used here)"
  uv pip install --python "$PY" build >/dev/null
  rm -rf "$SCRIPT_DIR/pymicro_vad_stub/dist"
  (cd "$SCRIPT_DIR/pymicro_vad_stub" && "$PY" -m build --wheel --outdir dist >/dev/null)
  uv pip install --python "$PY" "$SCRIPT_DIR"/pymicro_vad_stub/dist/*.whl
fi

if ! "$PY" -c "import pyspeex_noise" >/dev/null 2>&1; then
  echo "==> Building the pyspeex-noise stub (the real one needs a C toolchain and does not build on current Python; assist_pipeline's noise suppression is never used here)"
  uv pip install --python "$PY" build >/dev/null
  rm -rf "$SCRIPT_DIR/pyspeex_noise_stub/dist"
  (cd "$SCRIPT_DIR/pyspeex_noise_stub" && "$PY" -m build --wheel --outdir dist >/dev/null)
  uv pip install --python "$PY" "$SCRIPT_DIR"/pyspeex_noise_stub/dist/*.whl
fi

if ! "$PY" -c "import homeassistant; assert homeassistant.const.__version__ == '$HA_VERSION'" >/dev/null 2>&1; then
  echo "==> Installing homeassistant==$HA_VERSION (this takes a few minutes)"
  uv pip install --python "$PY" "homeassistant==$HA_VERSION"
else
  echo "==> homeassistant==$HA_VERSION already installed"
fi

if ! "$PY" -c "import numpy" >/dev/null 2>&1; then
  # Service-schema validation imports homeassistant.components.camera, which
  # imports numpy, even though nothing here uses a camera.
  echo "==> Installing numpy (indirectly needed by Home Assistant's service validation)"
  uv pip install --python "$PY" numpy
fi

echo "==> Writing configuration to $CONFIG_DIR"
mkdir -p "$CONFIG_DIR"
cp "$SCRIPT_DIR"/config_template/*.yaml "$CONFIG_DIR/"
mkdir -p "$CONFIG_DIR/python_scripts"
cp "$SCRIPT_DIR"/config_template/python_scripts/*.py "$CONFIG_DIR/python_scripts/"
# The big generated house (gen_extra_mocks.py) lives only in the config directory: put it back.
if [ -f "$STATE_DIR/big_house" ]; then "$PY" "$SCRIPT_DIR/gen_extra_mocks.py"; fi

# Symlinked, not copied, so a code change is picked up on the next restart
# with no extra step, and so there is no copy right before Home Assistant
# starts scanning custom_components (that race intermittently made it
# report the integration as "not found").
rm -rf "$CONFIG_DIR/custom_components"
mkdir -p "$CONFIG_DIR/custom_components"
ln -s "$REPO_ROOT/custom_components/virtual_climate_controller" "$CONFIG_DIR/custom_components/virtual_climate_controller"
ln -s "$SCRIPT_DIR/custom_components/mock_eurom" "$CONFIG_DIR/custom_components/mock_eurom"
ln -s "$SCRIPT_DIR/custom_components/mock_setpoint_thermostat" "$CONFIG_DIR/custom_components/mock_setpoint_thermostat"
ln -s "$SCRIPT_DIR/custom_components/mock_electric_thermostat" "$CONFIG_DIR/custom_components/mock_electric_thermostat"
# Third-party integrations (SAT = Alexwijn/SAT, advanced_climate) are not in this repo.
# Their code lives in .local_ha/vendor/<domain> (gitignored), copied there once from a
# working install. Their config entries stay in .storage, so without the code their
# entities go unavailable: re-link every vendor folder on each setup.
for vendor in "$REPO_ROOT"/.local_ha/vendor/*/; do
  [ -d "$vendor" ] || continue
  ln -s "${vendor%/}" "$CONFIG_DIR/custom_components/$(basename "$vendor")"
done
if [ ! -d "$REPO_ROOT/.local_ha/vendor/sat" ]; then
  echo "WARNING: $REPO_ROOT/.local_ha/vendor/sat is missing; SAT will not load in the test HA."
fi

if [ ! -f "$CONFIG_DIR/.storage/auth" ]; then
  echo "==> Creating the admin and viewer users"
  "$PY" "$SCRIPT_DIR/seed_users.py" "$CONFIG_DIR"
else
  echo "==> Users already created (admin / localtest123, viewer / localtest123)"
fi

echo
echo "Setup done. Start it with: scripts/local_ha/start_local_ha.sh"
