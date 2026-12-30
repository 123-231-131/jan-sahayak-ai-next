from __future__ import annotations

import asyncio
import base64
import time
from typing import Any, Dict, Optional

import httpx

from app.config import settings


class BhashiniError(RuntimeError):
    pass


class BhashiniClient:
    """
    Official 2-step BHASHINI ULCA / Dhruva client:
      1. Pipeline Config Discovery: POST getModelsPipeline
         Headers: userID, ulcaApiKey
      2. Pipeline Compute Inference: POST callbackUrl (dhruva-api.bhashini.gov.in)
         Header: Authorization: <inferenceApiKey>  (RAW value, NO 'Bearer ' prefix)

    Credentials are strictly backend-only. All calls enforce timeouts & capped retries.
    """

    def __init__(self) -> None:
        self._pipeline_cache: Optional[Dict[str, Any]] = None
        self._cache_ts: float = 0.0
        self._cache_ttl_sec: float = 1800.0  # 30 minutes

    @property
    def is_configured(self) -> bool:
        return settings.bhashini_configured

    async def _post_with_retry(
        self,
        url: str,
        headers: Dict[str, str],
        payload: Dict[str, Any],
    ) -> Dict[str, Any]:
        last_err: Optional[Exception] = None
        attempts = max(1, settings.bhashini_max_retries + 1)

        async with httpx.AsyncClient(timeout=settings.bhashini_timeout_seconds) as client:
            for attempt in range(attempts):
                try:
                    resp = await client.post(url, headers=headers, json=payload)
                    resp.raise_for_status()
                    return resp.json()
                except (httpx.TimeoutException, httpx.HTTPStatusError, httpx.RequestError) as exc:
                    last_err = exc
                    if isinstance(exc, httpx.HTTPStatusError) and 400 <= exc.response.status_code < 500:
                        # Do not retry client configuration/auth errors.
                        break
                    if attempt < attempts - 1:
                        await asyncio.sleep(0.5 * (attempt + 1))

        raise BhashiniError(f"BHASHINI request failed: {last_err}")

    async def get_pipeline_config(self, force_refresh: bool = False) -> Dict[str, Any]:
        if not self.is_configured:
            raise BhashiniError("BHASHINI_USER_ID / BHASHINI_API_KEY not configured on backend.")

        now = time.time()
        if not force_refresh and self._pipeline_cache and (now - self._cache_ts) < self._cache_ttl_sec:
            return self._pipeline_cache

        headers = {
            "Content-Type": "application/json",
            "userID": settings.bhashini_user_id.strip(),
            "ulcaApiKey": settings.bhashini_api_key.strip(),
        }
        payload = {
            "pipelineTasks": [
                {"taskType": "audio-lang-detection"},
                {"taskType": "asr"},
                {"taskType": "translation"},
                {"taskType": "tts"},
            ],
            "pipelineRequestConfig": {
                "pipelineId": settings.bhashini_pipeline_id.strip(),
            },
        }
        data = await self._post_with_retry(settings.bhashini_config_url, headers, payload)
        self._pipeline_cache = data
        self._cache_ts = now
        return data

    def _extract_endpoint_and_key(self, config_data: Dict[str, Any]) -> tuple[str, str, str]:
        ep = config_data.get("pipelineInferenceAPIEndPoint") or {}
        callback_url = ep.get("callbackUrl") or settings.bhashini_inference_url
        key_info = ep.get("inferenceApiKey") or {}
        key_name = key_info.get("name") or "Authorization"
        key_val = key_info.get("value") or ""
        if not key_val:
            raise BhashiniError("BHASHINI config response missing inferenceApiKey.value.")
        return callback_url, key_name, key_val

    def _find_service_id(
        self,
        config_data: Dict[str, Any],
        task_type: str,
        source_language: Optional[str] = None,
    ) -> Optional[str]:
        for entry in config_data.get("pipelineResponseConfig", []) or []:
            if entry.get("taskType") != task_type:
                continue
            configs = entry.get("config") or []
            if not configs:
                continue
            if source_language:
                for c in configs:
                    lang = (c.get("language") or {}).get("sourceLanguage")
                    if lang == source_language and c.get("serviceId"):
                        return c["serviceId"]
            # Fallback to first serviceId for the task
            if configs[0].get("serviceId"):
                return configs[0]["serviceId"]
        return None

    async def _compute(
        self,
        task_payload: Dict[str, Any],
        input_data: Dict[str, Any],
    ) -> Dict[str, Any]:
        cfg = await self.get_pipeline_config()
        callback_url, key_name, key_val = self._extract_endpoint_and_key(cfg)
        headers = {
            "Content-Type": "application/json",
            key_name: key_val,  # Official doc: raw key value, NO "Bearer " prefix
        }
        payload = {
            "pipelineTasks": [task_payload],
            "inputData": input_data,
        }
        return await self._post_with_retry(callback_url, headers, payload)

    async def detect_audio_language(self, wav_bytes: bytes) -> Dict[str, Any]:
        cfg = await self.get_pipeline_config()
        service_id = self._find_service_id(cfg, "audio-lang-detection")
        if not service_id:
            raise BhashiniError("No audio-lang-detection serviceId returned by pipeline config.")

        task_cfg: Dict[str, Any] = {"serviceId": service_id}
        b64 = base64.b64encode(wav_bytes).decode("ascii")
        resp = await self._compute(
            {"taskType": "audio-lang-detection", "config": task_cfg},
            {"audio": [{"audioContent": b64}]},
        )
        outputs = resp.get("pipelineResponse") or []
        if not outputs:
            raise BhashiniError("Empty pipelineResponse from BHASHINI ALD.")
        out_list = outputs[0].get("output") or []
        if not out_list:
            raise BhashiniError("No language prediction returned by BHASHINI ALD.")
        lang_pred = out_list[0].get("langPrediction") or []
        if not lang_pred:
            return {"language_code": "unknown", "confidence": 0.0, "raw": out_list[0]}
        top = lang_pred[0]
        return {
            "language_code": top.get("langCode", "unknown"),
            "confidence": float(top.get("score", 0.0) or 0.0),
            "raw": top,
        }

    async def transcribe_asr(
        self,
        wav_bytes: bytes,
        source_language: str = "hi",
        sampling_rate: int = 16000,
        audio_format: str = "wav",
    ) -> str:
        cfg = await self.get_pipeline_config()
        service_id = self._find_service_id(cfg, "asr", source_language)
        if not service_id:
            raise BhashiniError(f"No ASR serviceId available for language '{source_language}'.")

        b64 = base64.b64encode(wav_bytes).decode("ascii")
        resp = await self._compute(
            {
                "taskType": "asr",
                "config": {
                    "language": {"sourceLanguage": source_language},
                    "serviceId": service_id,
                    "audioFormat": audio_format,
                    "samplingRate": sampling_rate,
                },
            },
            {"audio": [{"audioContent": b64}]},
        )
        outputs = resp.get("pipelineResponse") or []
        if not outputs or not (outputs[0].get("output") or []):
            raise BhashiniError("Empty transcript returned by BHASHINI ASR.")
        return (outputs[0]["output"][0].get("source") or "").strip()

    async def synthesize_tts(
        self,
        text: str,
        source_language: str = "hi",
        gender: str = "female",
    ) -> tuple[str, str]:
        cfg = await self.get_pipeline_config()
        service_id = self._find_service_id(cfg, "tts", source_language)
        if not service_id:
            raise BhashiniError(f"No TTS serviceId available for language '{source_language}'.")

        resp = await self._compute(
            {
                "taskType": "tts",
                "config": {
                    "language": {"sourceLanguage": source_language},
                    "gender": gender,
                    "serviceId": service_id,
                },
            },
            {"input": [{"source": text}]},
        )
        outputs = resp.get("pipelineResponse") or []
        audio_items = (outputs[0].get("audio") or []) if outputs else []
        if not audio_items or not audio_items[0].get("audioContent"):
            raise BhashiniError("Empty audio returned by BHASHINI TTS.")
        return audio_items[0]["audioContent"], "audio/wav"

    async def translate_nmt(
        self,
        text: str,
        source_language: str = "hi",
        target_language: str = "en",
    ) -> str:
        """
        Official BHASHINI NMT (translation) task.
        Note: maps code-mixed 'hi-en' to 'hi' for pipeline config compatibility.
        """
        src = "hi" if source_language == "hi-en" else source_language
        tgt = "hi" if target_language == "hi-en" else target_language
        if src == tgt:
            return text

        cfg = await self.get_pipeline_config()
        service_id = None
        for entry in cfg.get("pipelineResponseConfig", []) or []:
            if entry.get("taskType") != "translation":
                continue
            for c in entry.get("config") or []:
                lang = c.get("language") or {}
                if lang.get("sourceLanguage") == src and lang.get("targetLanguage") == tgt and c.get("serviceId"):
                    service_id = c["serviceId"]
                    break
            if not service_id and (entry.get("config") or []):
                service_id = entry["config"][0].get("serviceId")
        if not service_id:
            raise BhashiniError(f"No translation serviceId returned for '{src}' -> '{tgt}'.")

        resp = await self._compute(
            {
                "taskType": "translation",
                "config": {
                    "language": {"sourceLanguage": src, "targetLanguage": tgt},
                    "serviceId": service_id,
                },
            },
            {"input": [{"source": text}]},
        )
        outputs = resp.get("pipelineResponse") or []
        out_list = (outputs[0].get("output") or []) if outputs else []
        if not out_list or not out_list[0].get("target"):
            raise BhashiniError("Empty translation returned by BHASHINI NMT.")
        return str(out_list[0]["target"]).strip()


bhashini_client = BhashiniClient()
