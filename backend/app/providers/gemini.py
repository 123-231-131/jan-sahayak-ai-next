from __future__ import annotations

import hashlib
import json
import logging
import re
import time
from collections import OrderedDict
from typing import Any, Dict, Optional

from app.config import settings
from app.modules.moderation import validate_llm_output
from app.providers.groq_client import GroqError, groq_client

logger = logging.getLogger("jan_sahayak.llm")


class GeminiError(RuntimeError):
    def __init__(self, message: str, fallback_eligible: bool = False) -> None:
        super().__init__(message)
        self.fallback_eligible = fallback_eligible


def _is_fallback_eligible_error(exc: Exception) -> bool:
    """
    Strictly classify whether an error qualifies for Groq backup fallback:
    YES: HTTP 429, quota/resource_exhausted, 500/502/503/504, unavailable, overloaded, timeout, network drop.
    NO:  400 invalid input, 401/403/404 permanent config error, ordinary application ValueError.
    """
    msg = str(exc).lower()
    if any(code in msg for code in ("400", "401", "403", "404", "api_key_invalid", "invalid_argument")):
        return False
    return any(
        tok in msg
        for tok in (
            "429",
            "resource_exhausted",
            "quota",
            "rate limit",
            "rate_limit",
            "500",
            "502",
            "503",
            "504",
            "unavailable",
            "overloaded",
            "timeout",
            "timed out",
            "deadline",
            "connection reset",
            "connection error",
            "temporary",
        )
    )


def extract_json_object(raw_text: str) -> Dict[str, Any]:
    """Safely parse a JSON object from LLM text, handling markdown fences."""
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, flags=re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1)
    else:
        brace_start = cleaned.find("{")
        brace_end = cleaned.rfind("}")
        if brace_start != -1 and brace_end != -1 and brace_end > brace_start:
            cleaned = cleaned[brace_start : brace_end + 1]
    parsed = json.loads(cleaned)
    if not isinstance(parsed, dict):
        raise ValueError("Expected a JSON object from model.")
    return parsed


class GeminiClient:
    """
    Backend-only Gemini API adapter using the official google-genai SDK.
    Includes:
      - Model name strictly from GEMINI_MODEL in .env (not hardcoded)
      - TTL response cache for identical requests (respects free-tier limits)
      - Timeout + max 2 retries with backoff
      - 1 extra retry when JSON output is malformed
      - Audio transcription support for uploaded voice files
    Never logs API keys or raw sensitive document contents.
    """

    def __init__(self, cache_max_size: int = 128, cache_ttl_sec: float = 600.0) -> None:
        self._client = None
        self._cache: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self._cache_max_size = cache_max_size
        self._cache_ttl_sec = cache_ttl_sec
        self.last_provider_used: str = "none"

    @property
    def is_configured(self) -> bool:
        return settings.gemini_configured

    @property
    def any_llm_configured(self) -> bool:
        return settings.gemini_configured or groq_client.is_configured

    @property
    def model_name(self) -> str:
        return settings.gemini_model

    def _get_client(self):
        if not self.is_configured:
            raise GeminiError("GEMINI_API_KEY is not configured on backend.")
        if self._client is None:
            try:
                from google import genai  # type: ignore

                self._client = genai.Client(api_key=settings.gemini_api_key.strip())
            except Exception as exc:
                raise GeminiError(f"Failed to initialize google-genai SDK: {exc}") from exc
        return self._client

    def _cache_key(self, kind: str, content: str, extra: str = "") -> str:
        raw = f"{self.model_name}|{kind}|{extra}|{content}".encode("utf-8", errors="ignore")
        return hashlib.sha256(raw).hexdigest()

    def _cache_get(self, key: str) -> Optional[Any]:
        item = self._cache.get(key)
        if not item:
            return None
        ts, val = item
        if time.time() - ts > self._cache_ttl_sec:
            self._cache.pop(key, None)
            return None
        self._cache.move_to_end(key)
        return val

    def _cache_set(self, key: str, value: Any) -> None:
        self._cache[key] = (time.time(), value)
        self._cache.move_to_end(key)
        while len(self._cache) > self._cache_max_size:
            self._cache.popitem(last=False)

    def _call_with_retry(self, contents: Any, config: Dict[str, Any], max_retries: int = 2) -> str:
        client = self._get_client()
        last_err: Optional[Exception] = None
        for attempt in range(max_retries + 1):
            t0 = time.perf_counter()
            try:
                response = client.models.generate_content(
                    model=self.model_name,
                    contents=contents,
                    config=config,
                )
                text = getattr(response, "text", None) or ""
                if not text.strip():
                    raise GeminiError("Gemini returned an empty response.", fallback_eligible=True)
                self.last_provider_used = f"gemini:{self.model_name}"
                logger.info(
                    "LLM served by provider=gemini model=%s latency_ms=%s",
                    self.model_name,
                    round((time.perf_counter() - t0) * 1000, 1),
                )
                return text.strip()
            except Exception as exc:
                last_err = exc
                msg = str(exc).lower()
                # Do not retry permanent client auth/404/400 errors
                if any(tok in msg for tok in ("400", "401", "403", "404", "api_key_invalid", "invalid_argument")):
                    break
                if attempt < max_retries:
                    is_rate_limit = "429" in msg or "resource_exhausted" in msg or "quota" in msg or "rate" in msg
                    sleep_s = (1.5 * (attempt + 1)) if is_rate_limit else (0.5 * (attempt + 1))
                    time.sleep(sleep_s)
        eligible = _is_fallback_eligible_error(last_err or Exception(""))
        raise GeminiError(f"Gemini call failed: {last_err}", fallback_eligible=eligible) from last_err

    def _try_groq_backup(
        self,
        *,
        user_prompt: str,
        system_prompt: Optional[str],
        temperature: float,
        json_mode: bool,
        reason: str,
    ) -> str:
        if not groq_client.is_configured:
            raise GeminiError(
                f"Both providers unavailable (Gemini: {reason}; Groq: not configured).",
                fallback_eligible=False,
            )
        logger.warning("Triggering Groq backup LLM due to Gemini transient error: %s", reason[:120])
        try:
            text = groq_client.generate(
                user_prompt=user_prompt,
                system_prompt=system_prompt,
                temperature=temperature,
                json_mode=json_mode,
            )
            text, _ = validate_llm_output(text)
            self.last_provider_used = f"groq:{groq_client.model_name}"
            return text
        except GroqError as gexc:
            raise GeminiError(
                f"Both AI providers are temporarily unavailable (Gemini: {reason}; Groq: {gexc}).",
                fallback_eligible=False,
            ) from gexc

    def generate_json(self, system_prompt: str, user_prompt: str) -> Dict[str, Any]:
        ck = self._cache_key("json", user_prompt, system_prompt)
        cached = self._cache_get(ck)
        if cached is not None:
            return cached

        prompt = f"{system_prompt}\n\nUSER INPUT:\n{user_prompt}"
        config = {"response_mime_type": "application/json", "temperature": 0.1}

        if self.is_configured:
            last_err: Optional[Exception] = None
            for json_attempt in range(2):
                cur_prompt = (
                    prompt
                    if json_attempt == 0
                    else f"{prompt}\n\nCRITICAL: Previous reply was invalid JSON. Return ONLY one valid JSON object."
                )
                try:
                    raw_text = self._call_with_retry(cur_prompt, config=config, max_retries=1)
                    raw_text, _ = validate_llm_output(raw_text)
                except GeminiError as exc:
                    if exc.fallback_eligible and groq_client.is_configured:
                        raw_groq = self._try_groq_backup(
                            user_prompt=user_prompt,
                            system_prompt=system_prompt,
                            temperature=0.1,
                            json_mode=True,
                            reason=str(exc),
                        )
                        parsed = extract_json_object(raw_groq)
                        self._cache_set(ck, parsed)
                        return parsed
                    raise
                try:
                    parsed = extract_json_object(raw_text)
                    self._cache_set(ck, parsed)
                    return parsed
                except (json.JSONDecodeError, ValueError) as exc:
                    last_err = exc
            raise GeminiError(f"Malformed JSON from Gemini after retry: {last_err}", fallback_eligible=False)

        if groq_client.is_configured:
            raw_groq = self._try_groq_backup(
                user_prompt=user_prompt,
                system_prompt=system_prompt,
                temperature=0.1,
                json_mode=True,
                reason="GEMINI_API_KEY not configured",
            )
            parsed = extract_json_object(raw_groq)
            self._cache_set(ck, parsed)
            return parsed

        raise GeminiError("Neither GEMINI_API_KEY nor GROQ_API_KEY is configured on backend.", fallback_eligible=False)

    def generate_text(self, prompt: str, temperature: float = 0.2, system_prompt: Optional[str] = None) -> str:
        ck = self._cache_key("text", prompt, f"t={temperature}|s={bool(system_prompt)}")
        cached = self._cache_get(ck)
        if cached is not None:
            return cached

        full_prompt = f"{system_prompt}\n\n{prompt}" if system_prompt else prompt
        if self.is_configured:
            try:
                text = self._call_with_retry(full_prompt, config={"temperature": temperature}, max_retries=1)
                text, _ = validate_llm_output(text)
                self._cache_set(ck, text)
                return text
            except GeminiError as exc:
                if exc.fallback_eligible and groq_client.is_configured:
                    text = self._try_groq_backup(
                        user_prompt=prompt,
                        system_prompt=system_prompt,
                        temperature=temperature,
                        json_mode=False,
                        reason=str(exc),
                    )
                    self._cache_set(ck, text)
                    return text
                raise

        if groq_client.is_configured:
            text = self._try_groq_backup(
                user_prompt=prompt,
                system_prompt=system_prompt,
                temperature=temperature,
                json_mode=False,
                reason="GEMINI_API_KEY not configured",
            )
            self._cache_set(ck, text)
            return text

        raise GeminiError("Neither GEMINI_API_KEY nor GROQ_API_KEY is configured on backend.", fallback_eligible=False)

    def transcribe_audio_bytes(self, audio_bytes: bytes, mime_type: str = "audio/wav") -> str:
        """Transcribe uploaded audio clip using Gemini multimodal input."""
        if not audio_bytes:
            raise GeminiError("Empty audio bytes passed for transcription.")
        try:
            from google.genai import types  # type: ignore

            part = types.Part.from_bytes(data=audio_bytes, mime_type=mime_type)
            prompt = (
                "Transcribe this Indian speech accurately in its original spoken language "
                "(Hindi in Devanagari, English in Latin, or Hinglish/regional mix as spoken). "
                "Do NOT translate, summarize, or invent words. Return ONLY the transcript."
            )
            return self._call_with_retry([part, prompt], config={"temperature": 0.0}, max_retries=2)
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError(f"Gemini audio transcription failed: {exc}") from exc

    def extract_document_fields_vision(
        self,
        image_bytes: bytes,
        mime_type: str,
        prompt: str,
    ) -> Dict[str, Any]:
        """
        Opt-in Vision OCR. Caller MUST verify explicit user consent
        and display external-processing disclosure before invoking.
        """
        try:
            from google.genai import types  # type: ignore

            part = types.Part.from_bytes(data=image_bytes, mime_type=mime_type)
            raw_text = self._call_with_retry(
                [part, prompt],
                config={"response_mime_type": "application/json", "temperature": 0.0},
                max_retries=2,
            )
            return extract_json_object(raw_text)
        except json.JSONDecodeError as exc:
            raise GeminiError(f"Malformed JSON from Gemini Vision: {exc}") from exc
        except GeminiError:
            raise
        except Exception as exc:
            raise GeminiError(f"Gemini Vision OCR failed: {exc}") from exc


gemini_client = GeminiClient()
