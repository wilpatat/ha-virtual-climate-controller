#!/usr/bin/env bash
# Een commando voor de lokale ronde: de test-HA herstarten (alleen het eigen proces), wachten tot hij
# antwoordt, en de checks die voor een push nodig zijn. Verandert niets in git.
#
# Gebruik:
#   bash scripts/local_ha/checks.sh              herstart + checks
#   bash scripts/local_ha/checks.sh --checks     alleen checks (test-HA blijft draaien)
#   bash scripts/local_ha/checks.sh --restart    alleen herstart + wachten
#
# Na een wijziging in de frontend moet ook de browser de bestanden opnieuw ophalen.
set -u
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO" || exit 2
STATE="$REPO/.local_ha"

DO_RESTART=1
DO_CHECKS=1
case "${1:-}" in
  --checks) DO_RESTART=0 ;;
  --restart) DO_CHECKS=0 ;;
  "") ;;
  *) echo "onbekende optie: $1"; exit 2 ;;
esac

FAIL=0
OUT="$(mktemp)"
trap 'rm -f "$OUT"' EXIT

if [ "$DO_RESTART" -eq 1 ]; then
  PID=$(pgrep -f "homeassistant --config $STATE" | head -1)
  if [ -n "$PID" ]; then
    kill "$PID"
    for _ in $(seq 1 40); do kill -0 "$PID" 2>/dev/null || break; sleep 1; done
    echo "test-HA gestopt (pid $PID)"
  fi
  mkdir -p "$STATE"
  nohup setsid scripts/local_ha/start_local_ha.sh > "$STATE/ha_run.log" 2>&1 < /dev/null &
  code=000
  for _ in $(seq 1 120); do
    code=$(curl -s -o /dev/null -w '%{http_code}' http://localhost:8123/api/)
    if [ "$code" = "200" ] || [ "$code" = "401" ]; then break; fi
    sleep 2
  done
  if [ "$code" = "200" ] || [ "$code" = "401" ]; then
    echo "test-HA antwoordt (HTTP $code)"
  else
    echo "FOUT: test-HA antwoordt niet na 4 minuten; zie .local_ha/ha_run.log"
    FAIL=1
  fi
fi

if [ "$DO_CHECKS" -eq 1 ]; then
  NODE="$(command -v node || echo "$HOME/.local/node/bin/node")"
  UVX="$(command -v uvx || echo "$HOME/.local/bin/uvx")"
  run() {
    local name=$1
    shift
    if "$@" > "$OUT" 2>&1; then echo "ok   - $name"; else echo "FOUT - $name"; tail -12 "$OUT"; FAIL=1; fi
  }
  run "pytest" .venv/bin/python -m pytest -q -n auto -p no:warnings
  run "ruff (F)" "$UVX" ruff check --select F custom_components tests
  for f in tests/js/*.mjs; do run "node $f" "$NODE" "$f"; done
  # node --check geeft op sommige versies exit 0 bij een SyntaxError: kijk naar de tekst.
  for f in custom_components/virtual_climate_controller/frontend/*.js custom_components/virtual_climate_controller/frontend/panel/*.js; do
    if "$NODE" --check "$f" 2>&1 | grep -q "SyntaxError"; then
      echo "FOUT - node --check $f"
      FAIL=1
    fi
  done
fi

if [ "$FAIL" -eq 0 ]; then echo "klaar: alles groen"; else echo "klaar: er zijn fouten"; fi
exit "$FAIL"
