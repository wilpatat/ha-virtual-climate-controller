"""scripts/publish_public.py: the public snapshot leaves internal files out and refuses personal data."""
import importlib.util
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "publish_public.py"
SPEC = importlib.util.spec_from_file_location("publish_public", SCRIPT)
publish_public = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(publish_public)


def _source(tmp_path: Path, files: dict[str, str]) -> Path:
    source = tmp_path / "source"
    for name, text in files.items():
        path = source / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    for args in (["init", "-q"], ["config", "user.name", "test"], ["config", "user.email", "test@example.com"],
                 ["add", "-A"], ["commit", "-q", "-m", "start"]):
        subprocess.run(["git", "-C", str(source), *args], check=True)
    return source


def test_internal_files_stay_behind_and_links_to_them_become_text(tmp_path: Path) -> None:
    source = _source(tmp_path, {
        "CLAUDE.md": "notes",
        "docs/design/plan.md": "plan",
        "docs/user/guide.md": "guide",
        "README.md": "[plan](docs/design/plan.md#a), [notes](CLAUDE.md) and [guide](docs/user/guide.md)",
    })
    target = tmp_path / "public"
    publish_public.publish(target, "main", "HEAD", "Release", ["verboden"], source=source)

    assert not (target / "CLAUDE.md").exists()
    assert not (target / "docs" / "design").exists()
    assert (target / "README.md").read_text(encoding="utf-8") == "plan, notes and [guide](docs/user/guide.md)"


@pytest.mark.parametrize("text", ["door Verboden gemaakt", "mail naar iemand@" + "bedrijf.nl"])
def test_a_forbidden_word_or_mail_address_stops_publishing(tmp_path: Path, text: str) -> None:
    source = _source(tmp_path, {"README.md": text})
    with pytest.raises(SystemExit):
        publish_public.publish(tmp_path / "public", "main", "HEAD", "Release", ["verboden"], source=source)
