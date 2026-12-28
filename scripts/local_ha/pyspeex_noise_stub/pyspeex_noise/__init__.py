"""Stub for pyspeex-noise. See pyproject.toml. Never used: VCC's test Home
Assistant has no Assist voice pipeline configured."""

from dataclasses import dataclass


@dataclass
class _Processed:
    audio: bytes


class AudioProcessor:
    def __init__(self, auto_gain: int, noise_suppression: int) -> None:
        pass

    def Process10ms(self, audio: bytes) -> _Processed:
        return _Processed(audio=audio)
