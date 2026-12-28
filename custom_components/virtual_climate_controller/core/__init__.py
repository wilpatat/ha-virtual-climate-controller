"""Control core: pure Python, no Home Assistant imports.

Everything here takes plain values in and gives plain values out, so it can
run in unit tests and in the simulator. Stages are only chosen at the end;
advisers work in percent of full power.
"""
