"""
Open Dataset Label-Mapping Helper for Jan-Sahayak Dialect ID.

Supports preparing local manifests from open Indic speech datasets
(e.g., AI4Bharat IndicVoices, Kathbath, IISc Vaani) once downloaded under
each dataset's own license and access terms.

IMPORTANT: Not all open datasets carry explicit labels for our 4 target
classes (Standard Hindi, Bhojpuri, Awadhi, Braj). Unmapped records are
skipped rather than falsely relabelled.
"""

from __future__ import annotations

import csv
import shutil
from pathlib import Path

RAW_LABEL_MAP = {
    "standard hindi": "standard_hindi",
    "hindi": "standard_hindi",
    "hi": "standard_hindi",
    "khariboli": "standard_hindi",
    "bhojpuri": "bhojpuri",
    "bho": "bhojpuri",
    "awadhi": "awadhi",
    "awa": "awadhi",
    "braj": "braj",
    "braj bhasha": "braj",
    "bra": "braj",
}


def ingest_manifest(manifest_csv: Path, output_audio_root: Path) -> dict:
    """
    Expected CSV columns: audio_path,speaker_id,label
    Copies mapped audio files into output_audio_root/<class>/<speaker_id>_<filename>.wav
    """
    copied, skipped = 0, 0
    with manifest_csv.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            raw_label = (row.get("label") or "").strip().lower()
            target_dir = RAW_LABEL_MAP.get(raw_label)
            src = Path((row.get("audio_path") or "").strip())
            speaker_id = (row.get("speaker_id") or "spk").strip().replace("_", "-")
            if not target_dir or not src.exists():
                skipped += 1
                continue
            dst_dir = output_audio_root / target_dir
            dst_dir.mkdir(parents=True, exist_ok=True)
            dst = dst_dir / f"{speaker_id}_{src.name}"
            shutil.copy2(src, dst)
            copied += 1
    return {"copied": copied, "skipped_unmapped_or_missing": skipped}


if __name__ == "__main__":
    print("Use ingest_manifest(Path('manifest.csv'), Path('data/dialects/audio')) after downloading an authorized open dataset.")
