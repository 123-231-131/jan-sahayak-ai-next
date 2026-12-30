from __future__ import annotations

import asyncio
import base64
import io
import json
import re
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np

from app.config import ARTIFACTS_DIR, DATA_DIR, settings
from app.modules.audio_utils import preprocess_audio
from app.providers.bhashini import BhashiniError, bhashini_client
from app.providers.gemini import GeminiError, gemini_client
from app.providers.indicconformer import IndicConformerUnavailable, indicconformer_adapter
from app.schemas import (
    ASRResult,
    AudioDiagnostics,
    DialectPrediction,
    LanguageDetectionResult,
    Module1Result,
    ProviderMeta,
    TTSResult,
)

DIALECT_CLASSES = ["Standard Hindi", "Bhojpuri", "Awadhi", "Braj"]
DIALECT_PHRASES_PATH = DATA_DIR / "dialects" / "dialect_phrases.json"
MODEL_ARTIFACT_PATH = ARTIFACTS_DIR / "dialect_model.joblib"
EVAL_REPORT_PATH = ARTIFACTS_DIR / "dialect_evaluation.json"

ENGLISH_STOPWORDS = {
    "the", "is", "are", "was", "were", "have", "has", "for", "and", "with", "want", "need",
    "please", "sir", "area", "water", "supply", "check", "eligibility", "scholarship", "apply",
    "how", "can", "my", "family", "house", "health", "card", "government", "scheme", "form",
    "hello", "hi", "does", "not", "own", "annual", "income",
}
ROMAN_HINDI_STOPWORDS = {
    "mujhe", "apni", "apna", "beti", "mera", "mere", "meri", "nahi", "nhi", "chahiye", "chahi",
    "hai", "hain", "hoon", "kya", "kaise", "kab", "kaha", "yojana", "paisa", "kist", "ghar",
    "makan", "khet", "kisan", "pani", "paani", "ilaj", "batao", "bataiye", "karna", "karein",
    "hamra", "hamar", "hamka", "bate", "naikhe", "ahai", "moy", "moko", "hato", "naay",
    "teen", "din", "se", "aa", "rahi", "raha", "mein", "ki", "ke", "ka", "ko", "aur", "rehte",
    "lakh", "banwana", "banwano", "kagaz",
}


def _load_dialect_lexicon() -> Dict:
    return json.loads(DIALECT_PHRASES_PATH.read_text(encoding="utf-8"))


def _load_acoustic_model():
    if MODEL_ARTIFACT_PATH.exists():
        try:
            import joblib  # type: ignore

            return joblib.load(MODEL_ARTIFACT_PATH)
        except Exception:
            return None
    return None


def extract_acoustic_features(wav_bytes: bytes) -> Optional[np.ndarray]:
    """
    Extract MFCC (13 mean + 13 std + 13 delta mean) + spectral centroid/rolloff/bandwidth
    + zero-crossing rate + RMS energy = 44-dim acoustic vector.
    """
    try:
        import librosa  # type: ignore
        import soundfile as sf  # type: ignore

        y, sr = sf.read(io.BytesIO(wav_bytes), dtype="float32")
        if y.ndim > 1:
            y = np.mean(y, axis=1)
        if sr != 16000:
            y = librosa.resample(y, orig_sr=sr, target_sr=16000)
            sr = 16000
        if len(y) < 1600:
            return None

        mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=13)
        mfcc_delta = librosa.feature.delta(mfcc) if mfcc.shape[1] >= 9 else np.zeros_like(mfcc)
        spec_cent = librosa.feature.spectral_centroid(y=y, sr=sr)
        spec_roll = librosa.feature.spectral_rolloff(y=y, sr=sr)
        spec_bw = librosa.feature.spectral_bandwidth(y=y, sr=sr)
        zcr = librosa.feature.zero_crossing_rate(y=y)
        rms = librosa.feature.rms(y=y)

        feats = np.concatenate([
            np.mean(mfcc, axis=1),
            np.std(mfcc, axis=1),
            np.mean(mfcc_delta, axis=1),
            [
                float(np.mean(spec_cent)),
                float(np.mean(spec_roll)),
                float(np.mean(spec_bw)),
                float(np.mean(zcr)),
                float(np.mean(rms)),
            ],
        ])
        return feats.astype(np.float32)
    except Exception:
        return None


def detect_language_local(text: str) -> LanguageDetectionResult:
    """
    Language Detection (strictly separate from Dialect ID).
    Classifies Hindi / English / Hinglish (code-mixed) / Unknown.
    """
    cleaned = (text or "").strip()
    if not cleaned:
        return LanguageDetectionResult(
            detected_language="Unknown",
            language_code="unknown",
            confidence=0.0,
            meta=ProviderMeta(
                provider="local-script-detector",
                is_fallback=True,
                fallback_reason="No text or BHASHINI ALD result available.",
            ),
        )

    # Detect non-Devanagari Indian Unicode scripts first!
    indic_scripts = [
        ("Bengali / Assamese", "bn", r"[\u0980-\u09FF]"),
        ("Punjabi (Gurmukhi)", "pa", r"[\u0A00-\u0A7F]"),
        ("Gujarati", "gu", r"[\u0A80-\u0AFF]"),
        ("Odia", "or", r"[\u0B00-\u0B7F]"),
        ("Tamil", "ta", r"[\u0B80-\u0BFF]"),
        ("Telugu", "te", r"[\u0C00-\u0C7F]"),
        ("Kannada", "kn", r"[\u0C80-\u0CFF]"),
        ("Malayalam", "ml", r"[\u0D00-\u0D7F]"),
        ("Urdu / Sindhi / Kashmiri", "ur", r"[\u0600-\u06FF]"),
        ("Santali (Ol Chiki)", "sat", r"[\u1C50-\u1C7F]"),
        ("Manipuri (Meitei Mayek)", "mni", r"[\uABC0-\uABFF]"),
    ]
    for sc_name, sc_code, sc_pat in indic_scripts:
        sc_count = len(re.findall(sc_pat, cleaned))
        if sc_count >= 2:
            return LanguageDetectionResult(
                detected_language=sc_name,
                language_code=sc_code,
                is_code_mixed=False,
                confidence=0.92,
                script_breakdown={sc_code: 1.0},
                meta=ProviderMeta(
                    provider="local-unicode-script-detector",
                    is_fallback=True,
                    fallback_reason="BHASHINI ALD is planned; detected via Unicode script range.",
                ),
            )

    dev_chars = len(re.findall(r"[\u0900-\u097F]", cleaned))
    lat_chars = len(re.findall(r"[A-Za-z]", cleaned))
    total_alpha = dev_chars + lat_chars
    dev_ratio = round(dev_chars / total_alpha, 3) if total_alpha else 0.0
    lat_ratio = round(lat_chars / total_alpha, 3) if total_alpha else 0.0

    tokens = [t.lower() for t in re.findall(r"[A-Za-z\u0900-\u097F]+", cleaned)]
    en_hits = sum(1 for t in tokens if t in ENGLISH_STOPWORDS)
    hi_roman_hits = sum(1 for t in tokens if t in ROMAN_HINDI_STOPWORDS)

    if dev_ratio >= 0.70 and en_hits == 0:
        lang, code, mixed, conf = "Hindi", "hi", False, min(0.95, 0.70 + dev_ratio * 0.25)
    elif dev_ratio >= 0.20 and lat_ratio >= 0.15:
        lang, code, mixed, conf = "Hinglish", "hi-en", True, 0.86
    elif lat_ratio >= 0.70 and hi_roman_hits > 0 and en_hits > 0:
        lang, code, mixed, conf = "Hinglish", "hi-en", True, 0.84
    elif lat_ratio >= 0.70 and hi_roman_hits >= 2:
        lang, code, mixed, conf = "Hinglish", "hi-en", True, 0.80
    elif lat_ratio >= 0.70 and (en_hits > 0 or hi_roman_hits == 0):
        lang, code, mixed, conf = "English", "en", False, 0.82
    else:
        lang, code, mixed, conf = "Hindi", "hi", False, 0.65

    return LanguageDetectionResult(
        detected_language=lang,
        language_code=code,
        is_code_mixed=mixed,
        confidence=round(conf, 2),
        script_breakdown={"devanagari": dev_ratio, "latin": lat_ratio},
        meta=ProviderMeta(
            provider="local-script-code-mix-detector",
            is_fallback=True,
            fallback_reason="BHASHINI ALD not configured or text-only input.",
        ),
    )


def score_lexical_dialect(text: str) -> Tuple[Dict[str, float], Dict[str, List[str]], float]:
    """
    Score dialect cues using regional vocabulary & morphology markers.
    Returns (probabilities, matched_markers_per_dialect, total_evidence_weight).
    """
    lexicon = _load_dialect_lexicon()
    tokens = set(re.findall(r"[\u0900-\u097FA-Za-z]+", (text or "").lower()))
    lowered = (text or "").lower()

    raw_scores: Dict[str, float] = {cls: 0.0 for cls in DIALECT_CLASSES}
    matches: Dict[str, List[str]] = {cls: [] for cls in DIALECT_CLASSES}

    for cls in DIALECT_CLASSES:
        cfg = lexicon["markers"].get(cls, {})
        for w in cfg.get("high_weight", []):
            wl = w.lower()
            if (" " in wl and wl in lowered) or wl in tokens:
                raw_scores[cls] += 2.2
                matches[cls].append(w)
        for w in cfg.get("medium_weight", []):
            wl = w.lower()
            if (" " in wl and wl in lowered) or wl in tokens:
                raw_scores[cls] += 0.9
                matches[cls].append(w)

    total = sum(raw_scores.values())
    if total <= 0.0:
        uniform = {cls: round(1.0 / len(DIALECT_CLASSES), 3) for cls in DIALECT_CLASSES}
        return uniform, matches, 0.0

    # Mild temperature softmax-style normalization with Laplace smoothing
    smoothed = {cls: raw_scores[cls] + 0.35 for cls in DIALECT_CLASSES}
    s_total = sum(smoothed.values())
    probs = {cls: round(smoothed[cls] / s_total, 4) for cls in DIALECT_CLASSES}
    return probs, matches, round(total, 2)


def _gemini_dialect_guess(text: str) -> Tuple[Dict[str, float], bool]:
    """Second evidence: Gemini contextual dialect probability guess (strictly validated)."""
    if not gemini_client.is_configured or len((text or "").strip()) < 6:
        return {}, False
    sys_prompt = (
        "Estimate whether this Hindi-belt utterance belongs to Standard Hindi, Bhojpuri, Awadhi, or Braj. "
        "Dialect vocabulary is part of the Hindi family context, not a separate unrelated language. "
        "Return STRICT JSON ONLY with probabilities summing roughly to 1.0:\n"
        '{"Standard Hindi": 0.0, "Bhojpuri": 0.0, "Awadhi": 0.0, "Braj": 0.0}'
    )
    try:
        data = gemini_client.generate_json(sys_prompt, text)
        parsed: Dict[str, float] = {}
        for cls in DIALECT_CLASSES:
            try:
                parsed[cls] = max(0.0, min(1.0, float(data.get(cls, 0.0))))
            except (TypeError, ValueError):
                parsed[cls] = 0.0
        total = sum(parsed.values())
        if total <= 0:
            return {}, False
        return {k: round(v / total, 4) for k, v in parsed.items()}, True
    except GeminiError:
        return {}, False


def identify_dialect(
    text: str,
    wav_bytes: Optional[bytes] = None,
    confidence_threshold: Optional[float] = None,
    margin_threshold: Optional[float] = None,
    use_gemini_evidence: bool = True,
) -> DialectPrediction:
    """
    Hybrid Dialect Identification:
      - Lexical dialect marker scorer (needs native-speaker review)
      - Gemini contextual dialect guess as second evidence (when configured)
      - Optional acoustic ML model (when trained artifact exists & audio provided)
      - Uncertainty handling via confidence threshold (default 0.55) + top-2 margin (default 0.12)
    """
    conf_thresh = (
        confidence_threshold
        if confidence_threshold is not None
        else settings.dialect_confidence_threshold
    )
    margin_thresh = (
        margin_threshold
        if margin_threshold is not None
        else settings.dialect_top2_margin_threshold
    )

    lex_probs, matches, evidence_weight = score_lexical_dialect(text)

    gemini_probs: Dict[str, float] = {}
    gemini_used = False
    if use_gemini_evidence and evidence_weight >= 0.8:
        gemini_probs, gemini_used = _gemini_dialect_guess(text)

    acoustic_probs: Dict[str, float] = {}
    acoustic_available = False
    model = _load_acoustic_model()
    if model is not None and wav_bytes:
        feats = extract_acoustic_features(wav_bytes)
        if feats is not None:
            try:
                classes = list(model.classes_)
                probs_arr = model.predict_proba(feats.reshape(1, -1))[0]
                acoustic_probs = {str(c): round(float(p), 4) for c, p in zip(classes, probs_arr)}
                acoustic_available = True
            except Exception:
                acoustic_available = False

    # Fuse available evidence sources cleanly
    weights: List[Tuple[float, Dict[str, float]]] = [(0.50, lex_probs)]
    if gemini_used:
        weights.append((0.50, gemini_probs))
    if acoustic_available:
        weights.append((settings.dialect_acoustic_weight, acoustic_probs))

    w_sum = sum(w for w, _ in weights) or 1.0
    combined = {
        cls: round(sum(w * src.get(cls, 0.25) for w, src in weights) / w_sum, 4)
        for cls in DIALECT_CLASSES
    }

    # Re-normalize
    total_p = sum(combined.values()) or 1.0
    combined = {cls: round(v / total_p, 4) for cls, v in combined.items()}

    ranked = sorted(combined.items(), key=lambda x: x[1], reverse=True)
    top_label, top_prob = ranked[0]
    second_prob = ranked[1][1] if len(ranked) > 1 else 0.0
    margin = round(top_prob - second_prob, 4)

    # Extra guard: very short / zero-evidence utterances must trigger Uncertain!
    no_evidence = (not acoustic_available) and (not gemini_used) and evidence_weight < 1.5
    is_uncertain = no_evidence or (top_prob < conf_thresh) or (margin < margin_thresh)

    if is_uncertain:
        return DialectPrediction(
            predicted_dialect="Uncertain",
            status="uncertain",
            top_candidate=top_label,
            confidence=round(top_prob, 4),
            top2_margin=margin,
            probabilities=combined,
            acoustic_probabilities=acoustic_probs,
            lexical_probabilities=lex_probs,
            gemini_probabilities=gemini_probs,
            lexical_matches=matches,
            fallback_dialect="Standard Hindi",
            user_message=(
                "Dialect could not be reliably identified (low confidence or narrow top-2 margin). "
                "Using Standard Hindi fallback for downstream understanding."
            ),
            acoustic_model_available=acoustic_available,
            gemini_evidence_used=gemini_used,
            threshold_used=conf_thresh,
            margin_threshold_used=margin_thresh,
        )

    return DialectPrediction(
        predicted_dialect=top_label,
        status="identified",
        top_candidate=top_label,
        confidence=round(top_prob, 4),
        top2_margin=margin,
        probabilities=combined,
        acoustic_probabilities=acoustic_probs,
        lexical_probabilities=lex_probs,
        gemini_probabilities=gemini_probs,
        lexical_matches=matches,
        fallback_dialect=None,
        user_message=(
            f"Predicted dialect: {top_label} (fused heuristic score {top_prob:.2f}, margin {margin:.2f})."
        ),
        acoustic_model_available=acoustic_available,
        gemini_evidence_used=gemini_used,
        threshold_used=conf_thresh,
        margin_threshold_used=margin_thresh,
    )


async def run_module1_voice(
    audio_bytes: Optional[bytes] = None,
    filename: str = "recording.webm",
    provided_transcript: Optional[str] = None,
    preferred_language_hint: Optional[str] = None,
) -> Module1Result:
    """
    Executes Module 1A (Preprocessing), 1B (Language Detection),
    1C (ASR), and Custom Dialect ID cleanly with honest provider metadata.
    """
    audio_diag: Optional[AudioDiagnostics] = None
    wav_bytes: Optional[bytes] = None

    if audio_bytes is not None:
        wav_bytes, audio_diag = preprocess_audio(audio_bytes, filename)

    # 1B: Language Detection (BHASHINI ALD primary when configured + valid WAV)
    ald_result: Optional[LanguageDetectionResult] = None
    if wav_bytes and audio_diag and not audio_diag.is_empty and bhashini_client.is_configured:
        t0 = time.perf_counter()
        try:
            ald = await bhashini_client.detect_audio_language(wav_bytes)
            code = ald["language_code"]
            label_map = {"hi": "Hindi", "en": "English", "bn": "Bengali", "mr": "Marathi", "ta": "Tamil"}
            ald_result = LanguageDetectionResult(
                detected_language=label_map.get(code, code),
                language_code=code,
                is_code_mixed=False,
                confidence=min(1.0, max(0.0, ald["confidence"])),
                meta=ProviderMeta(
                    provider="bhashini-ald",
                    is_fallback=False,
                    latency_ms=round((time.perf_counter() - t0) * 1000, 1),
                ),
            )
        except BhashiniError as exc:
            ald_result = None
            if audio_diag:
                audio_diag.warnings.append(f"BHASHINI ALD fallback triggered: {exc}")

    # 1C: Speech-to-Text (BHASHINI ASR -> optional IndicConformer -> provided transcript fallback)
    asr_result: Optional[ASRResult] = None
    asr_lang = (
        ald_result.language_code
        if ald_result and ald_result.language_code in ("hi", "en")
        else (preferred_language_hint or "hi")
    )

    if wav_bytes and audio_diag and not audio_diag.is_empty:
        # Gemini audio transcription first when active (BHASHINI/IndicConformer are planned stubs unless configured)
        if bhashini_client.is_configured:
            t0 = time.perf_counter()
            try:
                transcript = await bhashini_client.transcribe_asr(wav_bytes, source_language=asr_lang)
                asr_result = ASRResult(
                    transcript=transcript,
                    language_code=asr_lang,
                    meta=ProviderMeta(
                        provider="bhashini-asr",
                        is_fallback=False,
                        latency_ms=round((time.perf_counter() - t0) * 1000, 1),
                    ),
                )
            except BhashiniError as exc:
                if gemini_client.is_configured:
                    try:
                        t_g = time.perf_counter()
                        transcript = gemini_client.transcribe_audio_bytes(wav_bytes, "audio/wav")
                        asr_result = ASRResult(
                            transcript=transcript,
                            language_code=asr_lang,
                            meta=ProviderMeta(
                                provider="gemini-audio-stt",
                                is_fallback=True,
                                fallback_reason=f"BHASHINI ASR failed: {exc}",
                                latency_ms=round((time.perf_counter() - t_g) * 1000, 1),
                            ),
                        )
                    except GeminiError as g_exc:
                        asr_result = ASRResult(
                            transcript=provided_transcript or "",
                            language_code=asr_lang,
                            meta=ProviderMeta(
                                provider="client-transcript-fallback",
                                is_fallback=True,
                                fallback_reason=f"BHASHINI: {exc}; Gemini: {g_exc}",
                                demo_label="FALLBACK TRANSCRIPT",
                            ),
                        )
                else:
                    asr_result = ASRResult(
                        transcript=provided_transcript or "",
                        language_code=asr_lang,
                        meta=ProviderMeta(
                            provider="client-transcript-fallback",
                            is_fallback=True,
                            fallback_reason=str(exc),
                            demo_label="FALLBACK TRANSCRIPT (BHASHINI ASR UNAVAILABLE)",
                        ),
                    )
        elif gemini_client.is_configured:
            t_g = time.perf_counter()
            try:
                transcript = gemini_client.transcribe_audio_bytes(wav_bytes, "audio/wav")
                asr_result = ASRResult(
                    transcript=transcript,
                    language_code=asr_lang,
                    meta=ProviderMeta(
                        provider="gemini-audio-stt",
                        is_fallback=False,
                        latency_ms=round((time.perf_counter() - t_g) * 1000, 1),
                    ),
                )
            except GeminiError as g_exc:
                asr_result = ASRResult(
                    transcript=provided_transcript or "",
                    language_code=asr_lang,
                    meta=ProviderMeta(
                        provider="client-transcript-fallback",
                        is_fallback=True,
                        fallback_reason=str(g_exc),
                        demo_label="FALLBACK TRANSCRIPT (GEMINI AUDIO FAILED)",
                    ),
                )
        elif indicconformer_adapter.is_available:
            try:
                t1 = time.perf_counter()
                transcript = await indicconformer_adapter.transcribe(wav_bytes, asr_lang)
                asr_result = ASRResult(
                    transcript=transcript,
                    language_code=asr_lang,
                    meta=ProviderMeta(
                        provider="indicconformer-local",
                        is_fallback=False,
                        latency_ms=round((time.perf_counter() - t1) * 1000, 1),
                    ),
                )
            except IndicConformerUnavailable as exc:
                asr_result = ASRResult(
                    transcript=provided_transcript or "",
                    language_code=asr_lang,
                    meta=ProviderMeta(
                        provider="client-transcript-fallback",
                        is_fallback=True,
                        fallback_reason=str(exc),
                        demo_label="FALLBACK TRANSCRIPT",
                    ),
                )
        else:
            asr_result = ASRResult(
                transcript=provided_transcript or "",
                language_code=asr_lang,
                meta=ProviderMeta(
                    provider="no-asr-configured-fallback",
                    is_fallback=True,
                    fallback_reason="BHASHINI keys not set and local IndicConformer not enabled.",
                    demo_label=(
                        "BROWSER / DEMO TRANSCRIPT" if provided_transcript else "NO TRANSCRIPT AVAILABLE"
                    ),
                ),
            )
    elif provided_transcript is not None:
        asr_result = ASRResult(
            transcript=provided_transcript,
            language_code=preferred_language_hint or "hi",
            meta=ProviderMeta(
                provider="text-or-preset-input",
                is_fallback=False,
            ),
        )

    effective_text = (asr_result.transcript if asr_result else "") or (provided_transcript or "")

    # Always refine code-mixing from transcript even when ALD detected primary spoken language
    local_lang = detect_language_local(effective_text)
    if ald_result is None:
        language_result = local_lang
    elif local_lang.is_code_mixed:
        language_result = LanguageDetectionResult(
            detected_language="Hinglish",
            language_code="hi-en",
            is_code_mixed=True,
            confidence=max(ald_result.confidence, local_lang.confidence),
            script_breakdown=local_lang.script_breakdown,
            meta=ald_result.meta,
        )
    else:
        language_result = ald_result

    dialect_pred = identify_dialect(effective_text, wav_bytes=wav_bytes)

    return Module1Result(
        audio=audio_diag,
        language=language_result,
        asr=asr_result,
        dialect=dialect_pred,
    )


async def synthesize_speech(text: str, language_code: str = "hi") -> TTSResult:
    """
    BHASHINI TTS primary (planned stub) -> optional edge-tts fallback -> browser SpeechSynthesis fallback.
    """
    tts_lang = (language_code or "hi").strip()
    if tts_lang == "hi-en":
        tts_lang = "hi"
    clean_text = (text or "").strip()[:1200]
    if not clean_text:
        return TTSResult(
            audio_base64=None,
            language_code=tts_lang,
            use_browser_speech_synthesis=False,
            meta=ProviderMeta(provider="none", is_fallback=True, fallback_reason="Empty text."),
        )

    # 1. BHASHINI TTS primary
    if bhashini_client.is_configured:
        t0 = time.perf_counter()
        try:
            b64_audio, mime = await bhashini_client.synthesize_tts(clean_text, source_language=tts_lang)
            return TTSResult(
                audio_base64=b64_audio,
                mime_type=mime,
                language_code=tts_lang,
                use_browser_speech_synthesis=False,
                meta=ProviderMeta(
                    provider="bhashini-tts",
                    is_fallback=False,
                    latency_ms=round((time.perf_counter() - t0) * 1000, 1),
                ),
            )
        except BhashiniError as exc:
            fallback_reason = f"BHASHINI TTS failed: {exc}"
    else:
        fallback_reason = "BHASHINI credentials not configured."

    # 2. Optional edge-tts fallback (only if package installed)
    if settings.enable_edge_tts_fallback:
        try:
            import edge_tts  # type: ignore

            voice = "en-IN-NeerjaNeural" if tts_lang == "en" else "hi-IN-SwaraNeural"
            t1 = time.perf_counter()
            communicate = edge_tts.Communicate(clean_text, voice)
            buf = bytearray()
            async for chunk in communicate.stream():
                if chunk["type"] == "audio":
                    buf.extend(chunk["data"])
            if buf:
                return TTSResult(
                    audio_base64=base64.b64encode(bytes(buf)).decode("ascii"),
                    mime_type="audio/mpeg",
                    language_code=tts_lang,
                    use_browser_speech_synthesis=False,
                    meta=ProviderMeta(
                        provider="edge-tts",
                        is_fallback=True,
                        fallback_reason=fallback_reason,
                        demo_label="FALLBACK TTS (Microsoft Edge-TTS Neural Voice)",
                        latency_ms=round((time.perf_counter() - t1) * 1000, 1),
                    ),
                )
        except Exception as exc:
            fallback_reason = f"{fallback_reason}; edge-tts unavailable: {exc}"

    # 3. Browser SpeechSynthesis fallback
    return TTSResult(
        audio_base64=None,
        language_code=tts_lang,
        use_browser_speech_synthesis=True,
        meta=ProviderMeta(
            provider="browser-speech-synthesis",
            is_fallback=True,
            fallback_reason=fallback_reason,
            demo_label="BROWSER TTS FALLBACK",
        ),
    )


def get_dialect_evaluation_report() -> Dict:
    if EVAL_REPORT_PATH.exists():
        try:
            return json.loads(EVAL_REPORT_PATH.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {
        "model_trained": False,
        "status": "lexical_baseline_only",
        "message": (
            "Acoustic dialect ML model has not been trained yet. Place multi-speaker labelled .wav files "
            "in backend/data/dialects/audio/<dialect>/ (naming format: <speakerId>_<clip>.wav) "
            "and run: python ml/train_dialect_model.py"
        ),
        "classes": DIALECT_CLASSES,
        "note": "Do NOT claim high accuracy on small datasets (e.g., 5-10 clips).",
    }
