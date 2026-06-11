from __future__ import annotations

import asyncio
import json
import shutil
import subprocess
import wave
from pathlib import Path

import edge_tts


ROOT = Path(__file__).resolve().parents[1]
SEGMENTS_PATH = ROOT / "remotion" / "narration-segments.json"
WORK_DIR = ROOT / "artifacts" / "interview-video-package" / "remotion" / "narration-work"
PUBLIC_OUT = ROOT / "public" / "remotion-assets" / "narration.wav"
ARTIFACT_OUT = ROOT / "artifacts" / "interview-video-package" / "remotion" / "narration.wav"
FFMPEG = (
    ROOT
    / "artifacts"
    / "interview-video-package"
    / ".pydeps"
    / "imageio_ffmpeg"
    / "binaries"
    / "ffmpeg-win-x86_64-v7.1.exe"
)


async def synthesize_segment(segment: dict, mp3_path: Path) -> None:
    communicate = edge_tts.Communicate(
        text=segment["text"],
        voice=segment["voice"],
        rate=segment["rate"],
        pitch=segment["pitch"],
        volume="+0%",
    )
    await communicate.save(str(mp3_path))


def convert_to_wav(mp3_path: Path, wav_path: Path) -> None:
    subprocess.run(
        [
            str(FFMPEG),
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(mp3_path),
            "-ac",
            "1",
            "-ar",
            "48000",
            "-sample_fmt",
            "s16",
            str(wav_path),
        ],
        check=True,
    )


def append_wav(target: wave.Wave_write, wav_path: Path, pause_after: float) -> int:
    with wave.open(str(wav_path), "rb") as source:
        frames = source.readframes(source.getnframes())
        target.writeframes(frames)
        frame_rate = source.getframerate()
        channels = source.getnchannels()
        sample_width = source.getsampwidth()

    silence_frames = int(frame_rate * pause_after)
    target.writeframes(b"\x00" * silence_frames * channels * sample_width)
    return len(frames) // (channels * sample_width) + silence_frames


async def main() -> None:
    segments = json.loads(SEGMENTS_PATH.read_text(encoding="utf-8"))
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_OUT.parent.mkdir(parents=True, exist_ok=True)
    ARTIFACT_OUT.parent.mkdir(parents=True, exist_ok=True)

    wav_paths: list[Path] = []
    for index, segment in enumerate(segments, start=1):
        mp3_path = WORK_DIR / f"{index:02d}-{segment['id']}.mp3"
        wav_path = WORK_DIR / f"{index:02d}-{segment['id']}.wav"
        await synthesize_segment(segment, mp3_path)
        convert_to_wav(mp3_path, wav_path)
        wav_paths.append(wav_path)

    with wave.open(str(PUBLIC_OUT), "wb") as target:
        target.setnchannels(1)
        target.setsampwidth(2)
        target.setframerate(48000)
        total_frames = 0
        for segment, wav_path in zip(segments, wav_paths, strict=True):
            total_frames += append_wav(target, wav_path, float(segment["pauseAfter"]))

    shutil.copyfile(PUBLIC_OUT, ARTIFACT_OUT)
    duration = total_frames / 48000
    print(f"wrote {PUBLIC_OUT}")
    print(f"duration {duration:.2f}s")


if __name__ == "__main__":
    asyncio.run(main())
