from __future__ import annotations

import hashlib
import re
import time
from collections import OrderedDict
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import httpx

from app.config import settings

OFFICIAL_DOMAINS = [
    "gov.in",
    "nic.in",
    "myscheme.gov.in",
    "pib.gov.in",
    "india.gov.in",
]

LIVE_TRIGGER_RE = re.compile(
    r"\b(latest|today|yesterday|news|update|updates|current|live|search|deadline|last\s+date|2025|2026|2027|recent|new\s+scheme|launched|notification|circular|status|online)\b|ताजा|आज|लेटेस्ट|नई\s*योजना|अंतिम\s*तिथि|अपडेट|खबर",
    flags=re.IGNORECASE,
)

# Civic / government scheme keywords (Devanagari + Roman + Indic scripts)
CIVIC_OR_SCHEME_RE = re.compile(
    r"\b(yojana|yojna|scheme|pm|cm|pradhan\s*mantri|mukhyamantri|govt|government|sarkari|pension|"
    r"scholarship|chhatravritti|wajeefa|loan|subsidy|bima|insurance|ration|aadhaar|aadhar|pan|"
    r"passport|license|gst|tax|hospital|health|ayushman|pmjay|cancer|ilaj|kisan|farmer|krishi|"
    r"awas|pmay|makan|housing|solar|bijli|water|jal|handpump|grievance|complaint|apply|"
    r"registration|portal|eligibility|certificate|ladli|subhadra|maiya|vishwakarma|kamal|"
    r"kanya|sumangala|ujjwala|mudra|abhyudaya|surya\s*ghar|ups|kcc|epfo|digilocker|voter)\b|"
    r"योजना|सरकारी|छात्रवृत्ति|वजीफा|पेंशन|ऋण|लोन|सब्सिडी|बीमा|राशन|आधार|अस्पताल|इलाज|"
    r"किसान|आवास|मकान|पानी|नल|जल|शिकायत|आवेदन|पात्रता|कार्ड|मुख्यमंत्री|प्रधानमंत्री|बिजली|सोलर|"
    r"योजना|शेतकरी|આયુષ્માન|બનાવવું|বৃত্তি|குடிநீர்",
    flags=re.IGNORECASE,
)

# Obvious non-civic / absurd queries that should never burn search credits
NON_CIVIC_NOISE_RE = re.compile(
    r"\b(biryani|recipe|pizza|burger|movie|cricket\s+score|ipl|song|lyrics|joke|weather|mars\s+(?:colony|rocket)|alien|ufo|spaceship|rocket\s+(?:ticket|launch))\b",
    flags=re.IGNORECASE,
)


def should_trigger_live_search(
    query: str,
    kb_info_available: bool,
    force_web: bool = False,
    intent_category: Optional[str] = None,
) -> bool:
    if settings.search_provider.strip().lower() == "off":
        return False
    if force_web:
        return True
    q = (query or "").strip()
    if not q:
        return False
    # Never burn Tavily credits on clearly non-civic noise like biryani recipes or Mars rockets
    if NON_CIVIC_NOISE_RE.search(q):
        return False
    if not kb_info_available:
        # If intent is Unknown and query has no civic/scheme keywords, skip paid web search
        if intent_category == "Unknown" and not CIVIC_OR_SCHEME_RE.search(q):
            return False
        return True
    return bool(LIVE_TRIGGER_RE.search(q))


def format_web_sources_fallback(web_sources: List[Dict[str, Any]], max_items: int = 3) -> str:
    """Honest fallback summary when Tavily returned live .gov.in sources but Gemini summary is temporarily unavailable."""
    if not web_sources:
        return ""
    lines = ["[Live Web Search — Official Sources Found (AI summary temporarily unavailable)]"]
    for item in web_sources[:max_items]:
        tag = "[GOV] " if item.get("is_gov_domain") else ""
        title = str(item.get("title") or "Source").strip()
        url = str(item.get("url") or "").strip()
        snip = str(item.get("snippet") or "").strip()[:220]
        lines.append(f"- {tag}{title}: {snip} ({url})")
    lines.append("Note: Verify exact current eligibility and deadlines on the official portal links above.")
    return "\n".join(lines)


def _is_official_domain(url: str) -> bool:
    try:
        host = (urlparse(url or "").hostname or "").lower().rstrip(".")
    except Exception:
        return False
    if not host:
        return False
    return any(host == dom or host.endswith(f".{dom}") for dom in OFFICIAL_DOMAINS)


class WebSearchClient:
    """
    Cost-efficient Live Web Search adapter with:
      - 24-hour TTL cache (avoids paying twice for identical queries)
      - Waterfall: Tavily (preferred, free 1k/mo no card) -> Serper (2.5k trial) -> Gemini Grounding
      - Prioritizes official Indian government domains (.gov.in / .nic.in / myscheme.gov.in)
    """

    def __init__(self, max_cache: int = 256) -> None:
        self._cache: OrderedDict[str, tuple[float, Dict[str, Any]]] = OrderedDict()
        self._max_cache = max_cache

    @property
    def active_provider_label(self) -> str:
        mode = settings.search_provider.strip().lower()
        if mode == "off":
            return "off"
        if settings.tavily_api_key.strip() and mode in ("auto", "tavily"):
            return "tavily"
        if settings.serper_api_key.strip() and mode in ("auto", "serper"):
            return "serper"
        if mode == "gemini_grounding":
            return "gemini_grounding"
        return "not_configured"

    def _cache_key(self, query: str, gov_only: bool) -> str:
        raw = f"{query.strip().lower()}|gov={gov_only}".encode("utf-8", errors="ignore")
        return hashlib.sha256(raw).hexdigest()

    def _get_cached(self, key: str) -> Optional[Dict[str, Any]]:
        item = self._cache.get(key)
        if not item:
            return None
        ts, data = item
        ttl_sec = max(60, settings.web_search_cache_ttl_hours * 3600)
        if time.time() - ts > ttl_sec:
            self._cache.pop(key, None)
            return None
        self._cache.move_to_end(key)
        cached_copy = dict(data)
        cached_copy["cached"] = True
        return cached_copy

    def _set_cache(self, key: str, value: Dict[str, Any]) -> None:
        self._cache[key] = (time.time(), value)
        self._cache.move_to_end(key)
        while len(self._cache) > self._max_cache:
            self._cache.popitem(last=False)

    def _search_tavily(self, query: str, max_results: int, gov_only: bool) -> List[Dict[str, Any]]:
        payload: Dict[str, Any] = {
            "api_key": settings.tavily_api_key.strip(),
            "query": query,
            "search_depth": "basic",  # 1 credit/search (cost-efficient!)
            "max_results": max_results,
            "include_answer": False,
        }
        if gov_only:
            payload["include_domains"] = OFFICIAL_DOMAINS

        with httpx.Client(timeout=settings.web_search_timeout_seconds) as client:
            resp = client.post("https://api.tavily.com/search", json=payload)
            resp.raise_for_status()
            data = resp.json()

        results: List[Dict[str, Any]] = []
        for item in data.get("results") or []:
            url = str(item.get("url") or "").strip()
            if not url:
                continue
            results.append(
                {
                    "title": str(item.get("title") or url)[:140],
                    "url": url,
                    "snippet": str(item.get("content") or "")[:360],
                    "is_gov_domain": _is_official_domain(url),
                }
            )
        return results

    def _search_serper(self, query: str, max_results: int, gov_only: bool) -> List[Dict[str, Any]]:
        scoped_query = f"{query} site:gov.in OR site:myscheme.gov.in" if gov_only else query
        headers = {
            "X-API-KEY": settings.serper_api_key.strip(),
            "Content-Type": "application/json",
        }
        payload = {"q": scoped_query, "gl": "in", "num": max_results}
        with httpx.Client(timeout=settings.web_search_timeout_seconds) as client:
            resp = client.post("https://google.serper.dev/search", headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()

        results: List[Dict[str, Any]] = []
        for item in data.get("organic") or []:
            url = str(item.get("link") or "").strip()
            if not url:
                continue
            results.append(
                {
                    "title": str(item.get("title") or url)[:140],
                    "url": url,
                    "snippet": str(item.get("snippet") or "")[:360],
                    "is_gov_domain": _is_official_domain(url),
                }
            )
        return results

    def search(self, query: str, max_results: int = 5, gov_first: bool = True) -> Dict[str, Any]:
        cleaned = (query or "").strip()
        if not cleaned:
            return {"provider": "none", "cached": False, "results": [], "error": "Empty query."}

        mode = settings.search_provider.strip().lower()
        if mode == "off":
            return {"provider": "off", "cached": False, "results": [], "error": "Web search disabled."}

        ck = self._cache_key(cleaned, gov_first)
        cached = self._get_cached(ck)
        if cached:
            return cached

        errors: List[str] = []

        # 1. Tavily (preferred for AI RAG)
        if settings.tavily_api_key.strip() and mode in ("auto", "tavily"):
            try:
                hits = self._search_tavily(cleaned, max_results, gov_only=gov_first)
                if gov_first and not hits:
                    # Retry without strict domain filter if official domains returned zero hits
                    hits = self._search_tavily(cleaned, max_results, gov_only=False)
                out = {"provider": "tavily-live-web", "cached": False, "results": hits, "error": None}
                self._set_cache(ck, out)
                return out
            except Exception as exc:
                errors.append(f"Tavily: {exc}")

        # 2. Serper.dev (Google SERP)
        if settings.serper_api_key.strip() and mode in ("auto", "serper"):
            try:
                hits = self._search_serper(cleaned, max_results, gov_only=gov_first)
                if gov_first and not hits:
                    hits = self._search_serper(cleaned, max_results, gov_only=False)
                out = {"provider": "serper-live-web", "cached": False, "results": hits, "error": None}
                self._set_cache(ck, out)
                return out
            except Exception as exc:
                errors.append(f"Serper: {exc}")

        return {
            "provider": "web-search-not-configured" if not errors else "web-search-error",
            "cached": False,
            "results": [],
            "error": (
                "No live web search API key configured (add TAVILY_API_KEY or SERPER_API_KEY in backend/.env). "
                "Gemini built-in google_search grounding returned 429 on this free-tier key."
                if not errors
                else "; ".join(errors)
            ),
        }


web_search_client = WebSearchClient()
