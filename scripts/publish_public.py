#!/usr/bin/env python3
"""Zet een schone momentopname van deze (prive) repo in de werkmap van de openbare repo.

    python3 scripts/publish_public.py ../vcc-openbaar --branch main --ref v0.10.0 --message "Release 0.10.0"
    python3 scripts/publish_public.py ../vcc-openbaar --branch beta --ref develop --message "Beta 0.11.0b3"

De openbare repo krijgt geen geschiedenis van hier: elke publicatie is een commit met de inhoud van
--ref, zonder interne notities. Het script weigert te publiceren als er een verboden woord (een naam)
of een gewoon mailadres in zit. De woordenlijst staat buiten git, een woord per regel, in
.local_ha/forbidden.txt. Het script pusht niet: dat doe je zelf na het nakijken.
"""
from __future__ import annotations

import argparse
import io
import os
import re
import shutil
import subprocess
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INTERNAL = ("CLAUDE.md", "docs/VERTREKPUNT.md", "docs/testlijst-*.md", "docs/design", "docs/ROADMAP.md",
            "docs/dashboard-richtlijnen.md", ".github/dependabot.yml", ".github/workflows/compat.yml",
            "custom_components/virtual_climate_controller/frontend/vcc-panel.js")
LINK = re.compile(r"(?<!!)\[([^\]]*)\]\(([^)\s]+)\)")
EMAIL = re.compile(r"[\w.+-]+@(?!users\.noreply\.|example\.|anthropic\.com)[\w-]+\.(?:nl|com|org|net|eu)\b")
TEXT = {".py", ".js", ".mjs", ".md", ".json", ".yaml", ".yml", ".sh", ".txt", ".csv", ".html", ".svg", ""}


def git(cwd, *args, **kwargs):
    return subprocess.run(["git", "-C", str(cwd), *args], check=True, capture_output=True, **kwargs).stdout


def problems(tree: Path, message: str, words):
    """(waar, wat) voor elk verboden woord of mailadres in de bestanden en het commitbericht."""
    pattern = re.compile("|".join(map(re.escape, words)), re.IGNORECASE)
    texts = [("commitbericht", message)]
    texts += [(str(p.relative_to(tree)), p.read_text(encoding="utf-8", errors="ignore"))
              for p in sorted(tree.rglob("*"))
              if p.is_file() and ".git" not in p.relative_to(tree).parts and p.suffix in TEXT]
    found = []
    for where, text in texts:
        for match in list(pattern.finditer(text))[:3] + list(EMAIL.finditer(text))[:3]:
            found.append((where, match.group(0)))
    return found


def leave_out(tree: Path):
    """Haal de interne bestanden weg en maak van een markdownlink daarnaar gewone tekst."""
    removed = []
    for pattern in INTERNAL:
        for path in list(tree.glob(pattern)):
            removed.append(path.resolve())
            shutil.rmtree(path) if path.is_dir() else path.unlink()
    for doc in tree.rglob("*.md"):
        if ".git" in doc.relative_to(tree).parts:
            continue

        def unlink(match, folder=doc.parent):
            goal = match.group(2).split("#")[0]
            if not goal or ":" in goal:
                return match.group(0)
            goal = (folder / goal).resolve()
            gone = any(goal == path or path in goal.parents for path in removed)
            return match.group(1) if gone else match.group(0)

        text = doc.read_bytes().decode("utf-8")
        changed = LINK.sub(unlink, text)
        if changed != text:
            doc.write_bytes(changed.encode("utf-8"))


def publish(target: Path, branch: str, ref: str, message: str, words, source: Path = ROOT):
    if not words:
        sys.exit("Geen woordenlijst: zet de namen die nooit openbaar mogen in .local_ha/forbidden.txt")
    target.mkdir(parents=True, exist_ok=True)
    if not (target / ".git").exists():
        git(target, "init", "-q", "-b", "main")
    existing = git(target, "branch", "--list", "--format=%(refname:short)").decode().split()
    if branch in existing:
        git(target, "checkout", "-q", branch)
    elif existing:
        git(target, "checkout", "-q", "-b", branch, "main")
    else:
        git(target, "symbolic-ref", "HEAD", f"refs/heads/{branch}")
    for item in target.iterdir():
        if item.name != ".git":
            shutil.rmtree(item) if item.is_dir() else item.unlink()
    with tarfile.open(fileobj=io.BytesIO(git(source, "archive", ref))) as archive:
        archive.extractall(target, filter="data")
    leave_out(target)
    found = problems(target, message, words)
    if found:
        sys.exit("Niet gepubliceerd:\n" + "\n".join(f"  {where}: {what}" for where, what in found))
    name = os.environ.get("VCC_PUBLISH_NAME", "wilpatat")
    email = os.environ.get("VCC_PUBLISH_EMAIL", "67073597+wilpatat@users.noreply.github.com")
    env = {**os.environ, "GIT_AUTHOR_NAME": name, "GIT_AUTHOR_EMAIL": email,
           "GIT_COMMITTER_NAME": name, "GIT_COMMITTER_EMAIL": email}
    git(target, "add", "-A")
    git(target, "commit", "-q", "-m", message, env=env)
    return git(target, "rev-parse", "--short", "HEAD").decode().strip()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("target", type=Path)
    parser.add_argument("--branch", required=True, choices=("main", "beta"))
    parser.add_argument("--ref", required=True)
    parser.add_argument("--message", required=True)
    parser.add_argument("--words", type=Path, default=ROOT / ".local_ha" / "forbidden.txt")
    args = parser.parse_args(argv)
    words = []
    if args.words.exists():
        words = [w.strip() for w in args.words.read_text(encoding="utf-8").splitlines() if w.strip()]
    commit = publish(args.target.resolve(), args.branch, args.ref, args.message, words)
    print(f"Klaar in {args.target} ({args.branch} {commit}). Nakijken, daarna zelf pushen.")


if __name__ == "__main__":
    main()
