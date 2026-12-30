# Branches and releases

Changes are collected on `develop` and released in bundles to `main`. Small pull requests stay easy to review; you get one release per bundle instead of one per fix.

```
feature PR ──► develop ──(beta 0.8.0b1, optional)──► main ──► release 0.8.0
```

## Branches

| Branch | What lives there |
|---|---|
| `main` | Released versions only. Every version on `main` is a GitHub release and an update in Home Assistant. |
| `develop` | The next release being built. All feature and fix pull requests target `develop`. |
| `claude/...`, other topic branches | One change each, merged into `develop` through a pull request. |

Tests (pytest, hassfest, HACS validation) run on every pull request and on every push to `main` and `develop`.

## Pull requests to develop

- Do not change the version in `manifest.json`.
- Add your change under a `## <next version> - <title> (unreleased)` section at the top of `CHANGELOG.md`, for example `## 0.8.0 - Learning heat control (unreleased)`. Create it if it does not exist yet.

## Beta release (optional, to test on your own Home Assistant)

1. On `develop`, set `version` in `manifest.json` to a beta, for example `0.8.0b1`, `0.8.0b2`, and `VCC_VERSION` at the top of `frontend/vcc-panel-dev.js` to the same value (`tests/test_panel_version.py` fails when they differ).
2. Push or merge to `develop`. The Release workflow creates the GitHub pre-release `v0.8.0b1`, with the notes of the `## 0.8.0` section (or a `## 0.8.0b1` section if there is one).
3. In Home Assistant, turn on the **Pre-release** switch of this repository in HACS (Settings → Devices & services → HACS → the *Virtual Climate Controller* device; the switch is disabled by default and must be enabled first). The beta then appears as an update. Without that switch HACS only offers final releases.

## Final release

1. On `develop`, set `version` (and `VCC_VERSION`) to the final number (`0.8.0`) and remove `(unreleased)` from the changelog title.
2. Open a pull request from `develop` to `main` and merge it with a merge commit (not squash, and not a hand-recreated commit with `main` as its only parent). A squashed or recreated commit breaks the shared history between `main` and `develop`: the next release then hits spurious conflicts everywhere, and any fix that only exists on `main` (e.g. from a hotfix) can silently diverge from `develop` instead of being carried forward. If GitHub's merge button only offers "Squash and merge" or "Rebase and merge" for this PR, merge it from the command line instead (`git merge --no-ff`) so the merge commit has both `main` and `develop` as parents.
3. The Release workflow creates `v0.8.0` as the latest release. Home Assistant and HACS show it with its release notes.

The workflow only releases final versions from `main` and beta versions (`a`, `b` or `rc` suffix) from `develop`; anything else is skipped with a note in the workflow log.

If `main` and `develop` have already diverged (a release merge used `git log --graph` shows `main`'s release commit with only one parent), resolve any logic conflicts by keeping `develop`'s version, since `develop` is always the newer, more complete code — then merge normally to restore shared history.

## Publishing to the public repository

Development happens in a private repository; the public one gets only `main` (releases) and `beta`,
as clean snapshots without history. `python3 scripts/publish_public.py <public-checkout> --branch beta
--ref develop --message "Beta 0.11.0b3"` prepares such a commit. It leaves out internal notes and
refuses when a name from `.local_ha/forbidden.txt` or a personal mail address is in it. It does not
push; pushing `main` or `beta` there makes the release.

## Hotfix

An urgent fix for the released version can go to `main` directly as a pull request with a patch version (for example `0.7.3`) and its changelog section. Afterwards merge `main` back into `develop`.
