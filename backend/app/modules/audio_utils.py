from __future__ import annotations

import io
import os
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Tuple

import numpy as np

from app.config import settings
from app.schemas import AudioDiagnostics


SUPPORTED_AUDIO_EXTENSIONS = {".wav", ".webm", ".ogg", ".opus", ".mp3", ".m4a", ".flac"}


def _find_ffmpeg() -> str | None:
    path = shutil.which("ffmpeg")
    if path:
        return path
    try:
        import imageio_ffmpeg  # type: ignore

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


def _convert_to_wav_16k_mono(raw_bytes: bytes, ext: str) -> Tuple[bytes, bool, str | None]:
    """
    Convert WebM/Opus, MP3, OGG, M4A, or non-16k WAV into 16kHz mono PCM WAV.
    Falls back cleanly if ffmpeg/imageio-ffmpeg is unavailable.
    """
    ffmpeg_exe = _find_ffmpeg()
    if not ffmpeg_exe:
        if ext == ".wav":
            return raw_bytes, False, "ffmpeg not installed; using uploaded WAV as-is."
        return (
            b"",
            False,
            f"Format '{ext}' requires ffmpeg (or imageio-ffmpeg) to convert to 16kHz mono WAV.",
        )

    in_path = None
    out_path = None
    try:
        with tempfile.NamedTemporaryFile(suffix=ext or ".bin", delete=False) as f_in:
            f_in.write(raw_bytes)
            in_path = f_in.name
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f_out:
            out_path = f_out.name

        cmd = [
            ffmpeg_exe,
            "-y",
            "-i",
            in_path,
            "-ac",
            "1",
            "-ar",
            "16000",
            "-sample_fmt",
            "s16",
            out_path,
        ]
        proc = subprocess.run(cmd, capture_output=True, timeout=25)
        if proc.returncode != 0:
            return b"", False, f"Audio conversion failed for '{ext}'."
        converted = Path(out_path).read_bytes()
        return converted, True, None
    except Exception as exc:
        return b"", False, f"Audio conversion error: {exc}"
    finally:
        for p in (in_path, out_path):
            if p and os.path.exists(p):
                try:
                    os.remove(p)
                except OSError:
                    pass


def _analyze_pcm_wav(wav_bytes: bytes) -> Tuple[np.ndarray, int, int]:
    """Read WAV bytes into float32 mono numpy array in [-1, 1]."""
    try:
        import soundfile as sf  # type: ignore

        data, sr = sf.read(io.BytesIO(wav_bytes), dtype="float32")
        if data.ndim > 1:
            channels = data.shape[1]
            data = np.mean(data, axis=1)
        else:
            channels = 1
        return data, int(sr), int(channels)
    except Exception:
        with wave.open(io.BytesIO(wav_bytes), "rb") as wf:
            channels = wf.getnchannels()
            sr = wf.getframerate()
            sampwidth = wf.getsampwidth()
            frames = wf.readframes(wf.getnframes())
        if sampwidth == 2:
            arr = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
        elif sampwidth == 1:
            arr = (np.frombuffer(frames, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
        else:
            arr = np.frombuffer(frames, dtype=np.int32).astype(np.float32) / 2147483648.0
        if channels > 1:
            arr = arr.reshape(-1, channels).mean(axis=1)
        return arr, int(sr), int(channels)


def preprocess_audio(raw_bytes: bytes, filename: str = "audio.wav") -> Tuple[bytes, AudioDiagnostics]:
    """
    Validate, convert, normalize (16kHz mono WAV), and inspect audio quality:
    duration, empty detection, silence ratio, RMS energy, estimated SNR, noise warnings.
    """
    ext = Path(filename or "audio.wav").suffix.lower() or ".wav"
    size_bytes = len(raw_bytes)
    warnings: list[str] = []

    if size_bytes == 0:
        return b"", AudioDiagnostics(
            original_format=ext.lstrip(".") or "unknown",
            file_size_bytes=0,
            is_empty=True,
            is_too_short=True,
            warnings=["Uploaded audio file is empty (0 bytes)."],
        )

    max_bytes = settings.max_audio_size_mb * 1024 * 1024
    if size_bytes > max_bytes:
        return b"", AudioDiagnostics(
            original_format=ext.lstrip("."),
            file_size_bytes=size_bytes,
            warnings=[f"Audio exceeds maximum allowed size of {settings.max_audio_size_mb} MB."],
        )

    if ext not in SUPPORTED_AUDIO_EXTENSIONS:
        warnings.append(f"Uncommon audio extension '{ext}'; attempting conversion anyway.")

    wav_bytes, converted, conv_warn = _convert_to_wav_16k_mono(raw_bytes, ext)
    if conv_warn:
        warnings.append(conv_warn)

    if not wav_bytes:
        return b"", AudioDiagnostics(
            original_format=ext.lstrip("."),
            converted_to_wav=False,
            file_size_bytes=size_bytes,
            warnings=warnings,
        )

    try:
        samples, sr, channels = _analyze_pcm_wav(wav_bytes)
    except Exception as exc:
        warnings.append(f"Could not decode audio waveform: {exc}")
        return wav_bytes, AudioDiagnostics(
            original_format=ext.lstrip("."),
            converted_to_wav=converted,
            file_size_bytes=size_bytes,
            warnings=warnings,
        )

    duration = float(len(samples) / sr) if sr > 0 else 0.0
    is_empty = len(samples) == 0 or float(np.max(np.abs(samples))) < 1e-5
    is_too_short = duration < settings.min_audio_duration_sec

    if is_empty:
        warnings.append("Audio contains no audible signal (silent/empty waveform).")
    if is_too_short:
        warnings.append(
            f"Audio duration ({duration:.2f}s) is shorter than minimum {settings.min_audio_duration_sec}s."
        )
    if duration > settings.max_audio_duration_sec:
        warnings.append(
            f"Audio duration ({duration:.1f}s) exceeds maximum {settings.max_audio_duration_sec}s."
        )

    rms = float(np.sqrt(np.mean(samples ** 2))) if len(samples) else 0.0

    # Frame-based silence ratio & rough SNR estimation
    frame_size = max(1, int(sr * 0.025))
    n_frames = len(samples) // frame_size
    silence_ratio = 1.0
    estimated_snr_db = None
    is_noisy = False

    if n_frames >= 4:
        frames = samples[: n_frames * frame_size].reshape(n_frames, frame_size)
        frame_rms = np.sqrt(np.mean(frames ** 2, axis=1))
        silence_thresh = max(0.008, float(np.percentile(frame_rms, 90)) * 0.1)
        silence_ratio = float(np.mean(frame_rms < silence_thresh))

        noise_floor = max(float(np.percentile(frame_rms, 15)), 1e-6)
        signal_level = max(float(np.percentile(frame_rms, 90)), 1e-6)
        estimated_snr_db = round(float(20.0 * np.log10(signal_level / noise_floor)), 1)

        if estimated_snr_db < 8.0 and not is_empty:
            is_noisy = True
            warnings.append(
                f"Low estimated SNR ({estimated_snr_db} dB) — background noise may degrade ASR & dialect ID."
            )
        if float(np.max(np.abs(samples))) >= 0.99:
            warnings.append("Audio clipping detected; move slightly farther from the microphone.")

    if silence_ratio > 0.92 and not is_empty:
        warnings.append(f"High silence ratio ({silence_ratio * 100:.0f}%); speech may be too quiet.")

    return wav_bytes, AudioDiagnostics(
        original_format=ext.lstrip("."),
        converted_to_wav=converted,
        file_size_bytes=size_bytes,
        duration_sec=round(duration, 2),
        sample_rate=sr,
        channels=channels,
        rms_energy=round(rms, 5),
        silence_ratio=round(silence_ratio, 3),
        estimated_snr_db=estimated_snr_db,
        is_empty=is_empty,
        is_too_short=is_too_short,
        is_noisy=is_noisy,
        warnings=warnings,
    )
