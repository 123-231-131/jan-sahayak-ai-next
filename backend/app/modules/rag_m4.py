from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from rank_bm25 import BM25Okapi
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.config import DATA_DIR
from app.schemas import EligibilityCheckItem, Module4RAGResult, SchemeMatch

SCHEMES_PATH = DATA_DIR / "schemes.json"


def _tokenize(text: str) -> List[str]:
    return re.findall(r"[\u0900-\u097FA-Za-z0-9]+", (text or "").lower())


# Indian government scheme abbreviations, Devanagari/Hinglish/dialect concept bridges
ABBREVIATION_MAP = {
    "cm": ["mukhyamantri", "chief minister"],
    "pm": ["pradhan mantri", "pm-"],
    "up": ["uttar pradesh"],
    "mp": ["madhya pradesh"],
    "uk": ["uttarakhand"],
    "mh": ["maharashtra"],
    "tn": ["tamil nadu"],
    "wb": ["west bengal"],
    "ap": ["andhra pradesh"],
    "hp": ["himachal pradesh"],
    "rj": ["rajasthan"],
    "jh": ["jharkhand"],
    "od": ["odisha"],
    "yojna": ["yojana"],
    "yojn": ["yojana"],
    "chhatravritti": ["scholarship", "chatravriti"],
    "wajeefa": ["scholarship", "fellowship"],
    "वजीफा": ["scholarship", "fellowship"],
    "छात्रवृत्ति": ["scholarship", "chatravriti"],
    "पढ़ाई": ["education", "scholarship", "student"],
    "बिटिया": ["girl", "daughter", "kanya", "scholarship"],
    "beti": ["girl", "daughter", "kanya"],
    "pension": ["pension", "vriddhavastha", "widow"],
    "पेंशन": ["pension", "vriddhavastha", "widow"],
    "kisan": ["kisan", "farmer", "agriculture"],
    "किसान": ["kisan", "farmer", "agriculture", "pm-kisan"],
    "awas": ["awas", "housing", "house", "pmay"],
    "आवास": ["awas", "housing", "house", "pmay"],
    "makan": ["housing", "awas", "house", "pmay"],
    "मकान": ["housing", "awas", "house", "pmay"],
    "घर": ["housing", "awas", "house", "pmay"],
    "kamgar": ["kamgar", "labour", "worker", "shramik"],
    "ilaj": ["health", "hospital", "treatment", "ayushman", "pm-jay"],
    "इलाज": ["health", "hospital", "treatment", "ayushman", "pm-jay"],
    "hospital": ["health", "ayushman", "pm-jay", "medical"],
    "cancer": ["health", "ayushman", "cancer", "treatment", "medical"],
    "pani": ["water", "jal jeevan", "drinking water"],
    "पानी": ["water", "jal jeevan", "drinking water"],
    "नल": ["water", "jal jeevan", "tap"],
    "handpump": ["water", "jal jeevan", "handpump", "drinking water"],
    "solar": ["solar", "rooftop", "surya ghar", "electricity"],
    "बिजली": ["electricity", "solar", "surya ghar"],
    "kcc": ["kisan credit card", "farmer", "agriculture"],
}


def _expand_query(query: str) -> str:
    tokens = _tokenize(query)
    extras: List[str] = []
    for t in tokens:
        if t in ABBREVIATION_MAP:
            extras.extend(ABBREVIATION_MAP[t])
    return f"{query} {' '.join(extras)}".strip() if extras else query


class GovernmentKnowledgeEngine:
    """
    Module 4: Verified local RAG engine (BM25 + TF-IDF + keyword boosting).
    Zero hallucinated rules — every eligibility check and citation comes
    strictly from data/schemes.json.
    """

    def __init__(self, schemes_path: Path = SCHEMES_PATH) -> None:
        self.schemes_path = schemes_path
        self.schemes: List[Dict[str, Any]] = []
        self._bm25: Optional[BM25Okapi] = None
        self._tfidf: Optional[TfidfVectorizer] = None
        self._tfidf_matrix = None
        self.reload()

    def reload(self) -> int:
        self.schemes = json.loads(self.schemes_path.read_text(encoding="utf-8"))
        corpus_texts = [self._build_doc_text(s) for s in self.schemes]
        tokenized = [_tokenize(t) for t in corpus_texts]
        self._bm25 = BM25Okapi(tokenized) if tokenized else None
        self._tfidf = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)
        self._tfidf_matrix = self._tfidf.fit_transform(corpus_texts) if corpus_texts else None
        return len(self.schemes)

    def _build_doc_text(self, s: Dict[str, Any]) -> str:
        parts = [
            s.get("name", ""),
            s.get("short_name", ""),
            s.get("category", ""),
            s.get("summary", ""),
            s.get("benefits", ""),
            " ".join(s.get("keywords", [])),
            " ".join(s.get("eligibility_criteria", [])),
        ]
        return " ".join(parts)

    def list_schemes(
        self,
        query: str = "",
        category: str = "",
        level: str = "",
    ) -> List[Dict[str, Any]]:
        results = self.schemes
        if level.strip():
            lv = level.strip().lower()
            results = [s for s in results if str(s.get("level", "")).lower() == lv]
        if category.strip():
            cat = category.strip().lower()
            results = [
                s
                for s in results
                if str(s.get("category", "")).lower() == cat
                or cat in str(s.get("raw_category", "")).lower()
            ]
        if query.strip():
            raw_tokens = [
                t for t in _tokenize(query)
                if t not in {"the", "and", "for", "of", "in", "yojna", "yojana", "scheme"}
            ]
            q_low = query.strip().lower()
            matched: List[Dict[str, Any]] = []
            for s in results:
                hay = " ".join([
                    str(s.get("name", "")),
                    str(s.get("summary", "")),
                    str(s.get("details_full", ""))[:800],
                    str(s.get("category", "")),
                    str(s.get("raw_category", "")),
                    " ".join(str(t) for t in s.get("tags", [])),
                ]).lower()
                if q_low in hay:
                    matched.append(s)
                    continue
                if raw_tokens:
                    # Match when all tokens (or their abbreviation expansions) appear!
                    ok = True
                    for t in raw_tokens:
                        alts = [t] + ABBREVIATION_MAP.get(t, [])
                        if not any(a in hay for a in alts):
                            ok = False
                            break
                    if ok:
                        matched.append(s)
            results = matched
        return results

    def list_categories(self) -> List[str]:
        counts: Dict[str, int] = {}
        for s in self.schemes:
            c = str(s.get("category") or "General")
            counts[c] = counts.get(c, 0) + 1
        return [k for k, _ in sorted(counts.items(), key=lambda x: x[1], reverse=True)]

    def get_scheme_by_id(self, scheme_id: str) -> Optional[Dict[str, Any]]:
        for s in self.schemes:
            if s["scheme_id"] == scheme_id:
                return s
        return None

    def upsert_scheme(self, scheme_data: Dict[str, Any]) -> Dict[str, Any]:
        """Local KB update mechanism (requires official_url and last_updated)."""
        required = ("scheme_id", "name", "category", "official_url", "last_updated", "summary")
        missing = [k for k in required if not scheme_data.get(k)]
        if missing:
            raise ValueError(f"Missing required scheme metadata fields: {missing}")

        updated = False
        for idx, existing in enumerate(self.schemes):
            if existing["scheme_id"] == scheme_data["scheme_id"]:
                self.schemes[idx] = scheme_data
                updated = True
                break
        if not updated:
            self.schemes.append(scheme_data)

        self.schemes_path.write_text(
            json.dumps(self.schemes, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        self.reload()
        return scheme_data

    def _evaluate_eligibility(
        self,
        scheme: Dict[str, Any],
        entities: Dict[str, Any],
    ) -> tuple[List[EligibilityCheckItem], str]:
        if scheme.get("is_grievance_info"):
            return (
                [
                    EligibilityCheckItem(
                        criterion="Service Type",
                        status="met",
                        detail="Infrastructure / grievance guidance (not an individual cash-grant scheme).",
                    )
                ],
                "informational",
            )

        rules = scheme.get("eligibility_rules") or {}
        checks: List[EligibilityCheckItem] = []

        # State domicile rule
        state_req = rules.get("state_required")
        if state_req:
            user_state = str(entities.get("state") or "").strip()
            if not user_state:
                checks.append(
                    EligibilityCheckItem(
                        criterion=f"State Domicile ({state_req})",
                        status="needs_info",
                        detail=f"Please confirm whether your family is a permanent resident of {state_req}.",
                    )
                )
            elif user_state.lower() == state_req.lower():
                checks.append(
                    EligibilityCheckItem(
                        criterion=f"State Domicile ({state_req})",
                        status="met",
                        detail=f"Confirmed {user_state} matches scheme domicile requirement.",
                    )
                )
            else:
                checks.append(
                    EligibilityCheckItem(
                        criterion=f"State Domicile ({state_req})",
                        status="not_met",
                        detail=f"Provided state '{user_state}' does not match required '{state_req}'.",
                    )
                )

        # Annual income rule
        max_inc = rules.get("max_annual_income_inr")
        if max_inc is not None:
            user_inc = entities.get("income_inr")
            if user_inc is None:
                checks.append(
                    EligibilityCheckItem(
                        criterion=f"Annual Family Income <= ₹{max_inc:,}",
                        status="needs_info",
                        detail="Share annual family income to check this verified cap.",
                    )
                )
            else:
                try:
                    inc_val = int(user_inc)
                    if inc_val <= int(max_inc):
                        checks.append(
                            EligibilityCheckItem(
                                criterion=f"Annual Family Income <= ₹{max_inc:,}",
                                status="met",
                                detail=f"Reported ₹{inc_val:,} is within the ₹{int(max_inc):,} ceiling.",
                            )
                        )
                    else:
                        checks.append(
                            EligibilityCheckItem(
                                criterion=f"Annual Family Income <= ₹{max_inc:,}",
                                status="not_met",
                                detail=f"Reported ₹{inc_val:,} exceeds the ₹{int(max_inc):,} ceiling.",
                            )
                        )
                except (TypeError, ValueError):
                    checks.append(
                        EligibilityCheckItem(
                            criterion=f"Annual Family Income <= ₹{max_inc:,}",
                            status="needs_info",
                            detail="Could not parse income figure clearly.",
                        )
                    )

        # Landholding check
        if rules.get("requires_landholding"):
            checks.append(
                EligibilityCheckItem(
                    criterion="Cultivable Land Record (Khatauni/RoR)",
                    status="needs_info",
                    detail="Must verify cultivable land ownership and non-exclusion status on pmkisan.gov.in.",
                )
            )

        if not checks:
            checks.append(
                EligibilityCheckItem(
                    criterion="Official Database Verification",
                    status="needs_info",
                    detail=rules.get("notes") or f"Check live status at {scheme['official_url']}.",
                )
            )

        statuses = {c.status for c in checks}
        if "not_met" in statuses:
            overall = "not_eligible"
        elif "needs_info" in statuses:
            overall = "needs_info"
        else:
            overall = "likely_eligible"
        return checks, overall

    def retrieve(
        self,
        query: str,
        category_hint: Optional[str] = None,
        entities: Optional[Dict[str, Any]] = None,
        top_k: int = 3,
        raw_user_query: Optional[str] = None,
    ) -> Module4RAGResult:
        entities = entities or {}
        if not self.schemes or not query.strip():
            return Module4RAGResult(
                query_used=query,
                matched_schemes=[],
                verified_facts_summary="No verified scheme information matched this empty query.",
                general_guidance_note="Please specify a government scheme or citizen service need.",
                info_available=False,
                missing_info_message="No matching record found in local verified scheme database.",
            )

        expanded_query = _expand_query(query)
        q_tokens = _tokenize(expanded_query)
        q_low = expanded_query.lower()

        bm25_scores = [float(x) for x in self._bm25.get_scores(q_tokens)] if (self._bm25 and q_tokens) else [0.0] * len(self.schemes)
        max_bm25 = max(bm25_scores) if bm25_scores else 0.0

        tfidf_scores = [0.0] * len(self.schemes)
        if self._tfidf and self._tfidf_matrix is not None:
            q_vec = self._tfidf.transform([expanded_query])
            tfidf_scores = cosine_similarity(q_vec, self._tfidf_matrix)[0].tolist()

        # Extract specific scheme-name tokens (e.g. 'kamal' in 'cm kamal yojna up',
        # 'subhadra' in 'subhadra yojana odisha', 'vishwakarma' in 'pm vishwakarma yojana')
        # so unknown named schemes NEVER get hijacked by a state name or generic word!
        GENERIC_SCHEME_WORDS = {
            "the", "and", "for", "with", "from", "that", "this", "are", "was", "have",
            "want", "need", "help", "can", "how", "what", "please", "sir", "mujhe",
            "meri", "mere", "mera", "hai", "hain", "kya", "kaise", "karna", "chahiye",
            "yojana", "yojna", "yojn", "scheme", "subsidy", "apply", "registration", "form",
            "mein", "cm", "pm", "up", "mp", "uk", "mh", "tn", "wb", "ap", "hp", "rj", "jh", "od",
            "mukhyamantri", "pradhan", "mantri", "chief", "minister", "uttar", "pradesh",
            "madhya", "govt", "government", "sarkari", "state", "central", "card", "portal",
            "about", "tell", "info", "details", "know", "batao", "bataiye", "jaankari",
            "aur", "ke", "ki", "ka", "ko", "se", "par", "wala", "wali", "kitna", "kitne",
            "milta", "milte", "milega", "banaye", "banwana", "karwana", "karwani", "bilkul",
            "nahi", "aa", "rahi", "raha", "kisko", "paise", "paisa", "latest", "update",
            "eligibility", "fees", "free", "buy", "roof", "house", "college", "student",
            "area", "gaon", "kharab", "supply", "rate", "interest", "link", "bharein",
            "salana", "saal", "income", "mahine", "tailor", "maa", "beti", "daughter",
            "best", "good", "loan", "toolkit", "ticket", "online", "money", "benefit", "benefits",
            "plan", "program", "programme", "india", "indian", "new", "old", "all", "list",
            # State/city tokens must NOT satisfy a missing proper-noun scheme name (e.g. 'subhadra' != 'odisha')
            "odisha", "jharkhand", "bihar", "maharashtra", "gujarat", "kerala", "assam",
            "punjab", "haryana", "rajasthan", "karnataka", "tamil", "nadu", "telangana",
            "andhra", "bengal", "west", "himachal", "uttarakhand", "chhattisgarh", "goa",
            "lucknow", "delhi", "mumbai", "kolkata", "chennai", "patna", "bhopal", "jaipur",
            "योजना", "सरकारी", "सहायता", "नियम", "बतावा", "चाहिए", "खातिर", "अपनो", "मोय",
            "हमरा", "हमार", "हमरी", "कौनो", "कउनो", "होइ", "सालाना", "हजार", "पचास", "कौन",
            "मेरा", "मेरी", "और", "आय", "aadhaar", "aadhar", "आधार", "बनवायबो", "बनावें", "मिल", "सके", "बा", "के",
        }
        raw_tokens_all = _tokenize(raw_user_query or query)
        # Ignore the visible redaction marker when matching scheme names and scoring.
        pii_placeholders = {"xxxx", "redacted", "masked", "pii"}
        masked_aadhaar = re.search(r"\bX{4}[- ]X{4}[- ](\d{4})\b", raw_user_query or query, re.IGNORECASE)
        masked_aadhaar_tail = masked_aadhaar.group(1) if masked_aadhaar else None
        # Skip RAG cleanly on obvious non-civic / absurd queries (biryani, Mars rocket, etc.)
        from app.providers.web_search import NON_CIVIC_NOISE_RE
        if NON_CIVIC_NOISE_RE.search(raw_user_query or query):
            return Module4RAGResult(
                query_used=query,
                matched_schemes=[],
                verified_facts_summary="No verified Indian government scheme matches this non-civic query.",
                general_guidance_note="Please ask about an Indian government scheme, registration, or civic service.",
                citations=[],
                info_available=False,
                missing_info_message="No matching government scheme found.",
            )

        raw_distinctive = [
            t for t in raw_tokens_all
            if len(t) >= 3
            and t not in GENERIC_SCHEME_WORDS
            and t not in ABBREVIATION_MAP
            and t not in pii_placeholders
            and t != masked_aadhaar_tail
            and not re.fullmatch(r"[\u0900-\u097F0-9]+", t)
        ]
        # Does the user appear to be naming a specific scheme (e.g. 'subhadra yojana', 'pm vishwakarma', 'cm kamal')?
        raw_low = (raw_user_query or query).lower()
        is_named_scheme_query = bool(re.search(r"\b(yojana|yojna|yojn|scheme|samman|pradhan\s*mantri|mukhyamantri|pm|cm)\b", raw_low))

        q_content_tokens = {
            t for t in q_tokens
            if len(t) >= 3
            and t not in GENERIC_SCHEME_WORDS
            and t not in pii_placeholders
            and t != masked_aadhaar_tail
            and not re.fullmatch(r"[\u0900-\u097F]+", t)
        }

        scored: List[tuple[float, Dict[str, Any], int, float, float, float]] = []
        for idx, s in enumerate(self.schemes):
            raw_b = bm25_scores[idx]
            b_norm = (raw_b / max_bm25) if (max_bm25 >= 1.0 and raw_b > 0) else 0.0
            t_score = float(tfidf_scores[idx])
            kw_hits = sum(1 for kw in s.get("keywords", []) if kw.lower() in q_low)
            doc_low = self._build_doc_text(s).lower()
            title_low = f"{s.get('name', '')} {s.get('short_name', '')}".lower()
            # Strict guard:
            # - For named scheme queries (e.g. 'subhadra yojana', 'pm vishwakarma', 'cm kamal yojna'),
            #   require EVERY distinctive scheme-name token in the scheme's TITLE/NAME (or keywords)!
            # - Otherwise require at least one distinctive token in doc_low.
            if raw_distinctive:
                if is_named_scheme_query:
                    kw_low = " ".join(s.get("keywords", [])).lower()
                    if not all((tok in title_low or tok in kw_low) for tok in raw_distinctive):
                        continue
                elif not any(tok in doc_low for tok in raw_distinctive):
                    continue
            token_overlap = (
                sum(1 for tok in q_content_tokens if tok in doc_low) / len(q_content_tokens)
                if q_content_tokens
                else 0.0
            )
            kw_boost = min(0.55, kw_hits * 0.18)
            cat_boost = 0.25 if (category_hint and s.get("category") == category_hint) else 0.0
            total_score = round(0.45 * b_norm + 0.35 * t_score + kw_boost + cat_boost, 4)
            scored.append((total_score, s, kw_hits, t_score, raw_b, token_overlap))

        scored.sort(key=lambda x: x[0], reverse=True)
        # Filter out weak/irrelevant matches so we never fabricate or hijack unrelated queries
        relevant = [
            (sc, s)
            for sc, s, kw_hits, t_score, raw_b, token_overlap in scored[:top_k]
            if sc >= 0.32
            and (
                (t_score >= 0.22 and token_overlap >= 0.30)
                or (kw_hits >= 2 and token_overlap >= 0.25)
                or (category_hint and kw_hits >= 1 and token_overlap >= 0.25)
            )
        ]

        if not relevant:
            return Module4RAGResult(
                query_used=query,
                matched_schemes=[],
                verified_facts_summary=(
                    "Verified information for this specific request is NOT available in the current "
                    "3,403-scheme Jan-Sahayak knowledge base."
                ),
                general_guidance_note=(
                    "General guidance: Please visit https://www.myscheme.gov.in or your nearest CSC "
                    "center to check additional central and state government schemes."
                ),
                citations=[],
                info_available=False,
                missing_info_message=(
                    "I do not have verified scheme rules for this query, so I will not invent eligibility criteria."
                ),
            )

        matches: List[SchemeMatch] = []
        citations: List[Dict[str, str]] = []
        for sc, s in relevant:
            checks, overall = self._evaluate_eligibility(s, entities)
            matches.append(
                SchemeMatch(
                    scheme_id=s["scheme_id"],
                    name=s["name"],
                    short_name=s["short_name"],
                    category=s["category"],
                    department=s["department"],
                    state_scope=s["state_scope"],
                    official_url=s["official_url"],
                    last_updated=s["last_updated"],
                    retrieval_score=sc,
                    is_grievance_info=bool(s.get("is_grievance_info", False)),
                    summary=s["summary"],
                    benefits=s["benefits"],
                    limitations=s["limitations"],
                    eligibility_criteria=s["eligibility_criteria"],
                    required_documents=s["required_documents"],
                    application_steps=s["application_steps"],
                    eligibility_checks=checks,
                    overall_eligibility=overall,
                )
            )
            citations.append(
                {
                    "scheme": s["short_name"],
                    "url": s["official_url"],
                    "last_updated": s["last_updated"],
                    "type": "official_government_portal",
                }
            )

        top = matches[0]
        verified_summary = (
            f"Verified match: {top.name} ({top.official_url}, updated {top.last_updated}). "
            f"{top.summary}"
        )
        guidance_note = (
            "General guidance: Confirm exact sub-scheme rules, active deadlines, and document lists "
            "on the official portal before submitting any real application."
        )

        return Module4RAGResult(
            query_used=query,
            matched_schemes=matches,
            verified_facts_summary=verified_summary,
            general_guidance_note=guidance_note,
            citations=citations,
            info_available=True,
        )


rag_engine = GovernmentKnowledgeEngine()
