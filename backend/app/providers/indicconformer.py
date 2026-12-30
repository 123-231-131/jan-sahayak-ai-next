from __future__ import annotations

import base64
import httpx

from app.config import settings


class IndicConformerUnavailable(RuntimeError):
    pass


class IndicConformerAdapter:
    """
    Optional pluggable adapter for a locally hosted or privately deployed
    AI4Bharat IndicConformer ASR server.

    NOTE: We do NOT assume IndicConformer is automatically available as a free
    hosted API. This adapter only activates when INDICCONFORMER_LOCAL_ENABLED=true
    and INDICCONFORMER_ENDPOINT_URL is configured.
    """

    @property
    def is_available(self) -> bool:
        return bool(settings.indicconformer_local_enabled and settings.indicconformer_endpoint_url.strip())

    async def transcribe(self, wav_bytes: bytes, language_code: str = "hi") -> str:
        if not self.is_available:
            raise IndicConformerUnavailable(
                "AI4Bharat IndicConformer local endpoint is not configured/enabled."
            )
        payload = {
            "audio_base64": base64.b64encode(wav_bytes).decode("ascii"),
            "language": language_code,
            "sampling_rate": 16000,
        }
        async with httpx.AsyncClient(timeout=settings.bhashini_timeout_seconds) as client:
            resp = await client.post(settings.indicconformer_endpoint_url.strip(), json=payload)
            resp.raise_for_status()
            data = resp.json()
            text = (data.get("transcript") or data.get("text") or "").strip()
            if not text:
                raise IndicConformerUnavailable("IndicConformer endpoint returned an empty transcript.")
            return text


indicconformer_adapter = IndicConformerAdapter()
