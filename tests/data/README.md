# Test data

Real measurements and generated scenarios, without names, users, entity ids or addresses. The
tests read them; keep every file, they are how the control and learning code is checked against
reality.

## Only the data

To check out just this folder (for example to feed another tool):

```bash
git clone --filter=blob:none --sparse https://github.com/wilpatat/ha-virtual-climate-controller.git vcc-testdata
cd vcc-testdata && git sparse-checkout set tests/data
```

## Adding a measurement

1. In the panel open a room, **Instellingen**, and choose **Regelpad exporteren**. The file is
   anonymised already: no names or ids, numbers untouched.
2. `python3 scripts/add_testdata.py vcc-meting.json koude_start --note "What this is for"`.
   It anonymises again, writes `tests/data/koude_start_<date>.json` and lists jumps in the room
   temperature.
3. Give every unexplained jump an entry under `anomalies` (`sample_index`, `label`, `reason`).
4. Run `python -m pytest tests/test_data_captures.py`.

`tests/test_data_captures.py` fails when a file here still holds anything the anonymiser would
remove, so personal data cannot slip in unnoticed.

**Never upload a raw export to GitHub.** The repository is public and history keeps everything.
