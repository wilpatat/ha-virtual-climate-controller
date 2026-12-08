#!/usr/bin/env bash
# Sets up a local Python 3.14 virtualenv to run the test suite.
# pytest-homeassistant (tests/requirements) needs Python >= 3.14.2.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v uv >/dev/null 2>&1; then
    echo "uv is required: https://docs.astral.sh/uv/getting-started/installation/" >&2
    exit 1
fi

uv python install 3.14
uv venv --python 3.14 .venv
uv pip install --python .venv/bin/python -r requirements_test.txt pytest

echo "Done. Run the tests with: .venv/bin/python -m pytest -q"
