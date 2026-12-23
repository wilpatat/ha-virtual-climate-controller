"""Run the panel's pure JS module tests (tests/js/*.mjs) as part of pytest.

CI only runs pytest, so without this the JS tests (pipes, sensor rules, wizard,
house charts, colours) only ran on a developer's machine. Node is on GitHub's
runners; locally a missing node skips instead of failing.
"""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest

JS_DIR = Path(__file__).parent / "js"
NODE = shutil.which("node") or (str(Path.home() / ".local/node/bin/node") if (Path.home() / ".local/node/bin/node").exists() else None)


@pytest.mark.parametrize("script", sorted(JS_DIR.glob("*.mjs")), ids=lambda p: p.name)
def test_js_module(script: Path) -> None:
    if NODE is None:
        pytest.skip("node is not installed")
    result = subprocess.run([NODE, str(script)], capture_output=True, text=True, timeout=60, check=False)
    assert result.returncode == 0, result.stdout + result.stderr


def test_js_tests_exist() -> None:
    assert len(list(JS_DIR.glob("*.mjs"))) >= 5
