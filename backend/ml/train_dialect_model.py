"""
Speaker-wise Acoustic Dialect Identification Trainer for Jan-Sahayak (Module 1).

Directory structure expected:
  backend/data/dialects/audio/
    standard_hindi/<speakerId>_<clipId>.wav
    bhojpuri/<speakerId>_<clipId>.wav
    awadhi/<speakerId>_<clipId>.wav
    braj/<speakerId>_<clipId>.wav

Key safeguards:
  - Speaker-wise GroupShuffleSplit (prevents speaker data leakage between train/test!)
  - Reports Accuracy, Precision, Recall, Macro F1, and Confusion Matrix
  - Emits explicit warning when total clips or unique speakers are too small
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import List, Tuple

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.config import ARTIFACTS_DIR, DIALECT_AUDIO_DIR  # noqa: E402
from app.modules.voice_m1 import extract_acoustic_features  # noqa: E402

FOLDER_TO_LABEL = {
    "standard_hindi": "Standard Hindi",
    "bhojpuri": "Bhojpuri",
    "awadhi": "Awadhi",
    "braj": "Braj",
}


def load_dataset(audio_root: Path) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    X: List[np.ndarray] = []
    y: List[str] = []
    groups: List[str] = []

    for folder_name, label in FOLDER_TO_LABEL.items():
        folder = audio_root / folder_name
        if not folder.exists():
            continue
        for wav_path in sorted(folder.glob("*.wav")):
            speaker_id = wav_path.stem.split("_")[0] if "_" in wav_path.stem else wav_path.stem
            feats = extract_acoustic_features(wav_path.read_bytes())
            if feats is not None:
                X.append(feats)
                y.append(label)
                groups.append(f"{folder_name}:{speaker_id}")

    return np.array(X), np.array(y), np.array(groups)


def main() -> None:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    DIALECT_AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    for folder_name in FOLDER_TO_LABEL:
        (DIALECT_AUDIO_DIR / folder_name).mkdir(parents=True, exist_ok=True)

    X, y, groups = load_dataset(DIALECT_AUDIO_DIR)
    unique_classes = sorted(set(y.tolist())) if len(y) else []
    unique_speakers = sorted(set(groups.tolist())) if len(groups) else []

    if len(X) < 12 or len(unique_classes) < 2 or len(unique_speakers) < 4:
        report = {
            "model_trained": False,
            "status": "insufficient_audio_data",
            "total_clips": int(len(X)),
            "unique_speakers": int(len(unique_speakers)),
            "classes_present": unique_classes,
            "message": (
                "Need at least 12 clips across >=2 dialect classes and >=4 distinct speakers "
                "for a valid speaker-wise train/test evaluation. Currently running lexical baseline."
            ),
            "note": "Do NOT claim high accuracy using only 5-10 recordings.",
        }
        (ARTIFACTS_DIR / "dialect_evaluation.json").write_text(
            json.dumps(report, indent=2), encoding="utf-8"
        )
        print(json.dumps(report, indent=2))
        return

    gss = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=42)
    train_idx, test_idx = next(gss.split(X, y, groups))
    X_train, X_test = X[train_idx], X[test_idx]
    y_train, y_test = y[train_idx], y[test_idx]

    candidates = {
        "logistic_regression": Pipeline([
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(max_iter=1000, class_weight="balanced")),
        ]),
        "random_forest": Pipeline([
            ("scaler", StandardScaler()),
            ("clf", RandomForestClassifier(n_estimators=200, random_state=42, class_weight="balanced")),
        ]),
    }

    best_name, best_pipe, best_f1 = None, None, -1.0
    results = {}
    for name, pipe in candidates.items():
        pipe.fit(X_train, y_train)
        preds = pipe.predict(X_test)
        acc = accuracy_score(y_test, preds)
        prec, rec, f1, _ = precision_recall_fscore_support(
            y_test, preds, average="macro", zero_division=0
        )
        cm = confusion_matrix(y_test, preds, labels=unique_classes).tolist()
        results[name] = {
            "accuracy": round(float(acc), 4),
            "precision_macro": round(float(prec), 4),
            "recall_macro": round(float(rec), 4),
            "f1_macro": round(float(f1), 4),
            "confusion_matrix": cm,
        }
        if f1 > best_f1:
            best_f1 = float(f1)
            best_name = name
            best_pipe = pipe

    assert best_pipe is not None and best_name is not None
    joblib.dump(best_pipe, ARTIFACTS_DIR / "dialect_model.joblib")

    warning = None
    if len(X) < 120 or len(unique_speakers) < 12:
        warning = (
            f"Small dataset warning ({len(X)} clips, {len(unique_speakers)} speakers). "
            "Treat metrics as preliminary development diagnostics, not production accuracy."
        )

    report = {
        "model_trained": True,
        "status": "trained_speaker_wise_split",
        "selected_model": best_name,
        "total_clips": int(len(X)),
        "train_clips": int(len(X_train)),
        "test_clips": int(len(X_test)),
        "unique_speakers": int(len(unique_speakers)),
        "classes": unique_classes,
        "metrics": results[best_name],
        "all_models": results,
        "warning": warning,
        "split_strategy": "GroupShuffleSplit by speaker ID (prevents speaker leakage)",
    }
    (ARTIFACTS_DIR / "dialect_evaluation.json").write_text(
        json.dumps(report, indent=2), encoding="utf-8"
    )
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
