"""
Clean updated_data.csv and merge ALL unique government schemes (zero dropped!)
into Jan-Sahayak's verified local RAG knowledge base (data/schemes.json),
plus save a clean standalone CSV (data/cleaned_schemes.csv).
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import List

import pandas as pd

BACKEND_DIR = Path(__file__).resolve().parent.parent
WORKSPACE_DIR = BACKEND_DIR.parent.parent
SRC_CSV = WORKSPACE_DIR / "updated_data.csv"
CLEAN_CSV = BACKEND_DIR / "data" / "cleaned_schemes.csv"
SCHEMES_JSON = BACKEND_DIR / "data" / "schemes.json"

INVISIBLE_RE = re.compile(r"[\ufeff\u200b\u200c\u200d\u2060]+")
URL_RE = re.compile(r"https?://[^\s\)\]\>,;\"']+")


def clean_text(val: str) -> str:
    if not val:
        return ""
    s = INVISIBLE_RE.sub("", str(val))
    s = s.replace("\xa0", " ").replace("\r\n", "\n").replace("\r", "\n")
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def split_items(text: str, max_items: int = 20) -> List[str]:
    if not text:
        return []
    # Split on Step markers or bullet/newlines or numbered sentences cleanly
    raw = re.split(r"(?:\n+|(?=(?:Step\s*\d+\s*[:\.-])))", text, flags=re.IGNORECASE)
    out = [clean_text(x).lstrip("-•* ").strip() for x in raw]
    out = [x for x in out if len(x) >= 3]
    if not out:
        return [text[:600]]
    return out[:max_items]


def primary_category(raw_cat: str) -> str:
    if not raw_cat:
        return "General"
    first = raw_cat.split(",")[0].strip()
    low = first.lower()
    if "education" in low:
        return "Education"
    if "health" in low:
        return "Healthcare"
    if "agriculture" in low or "rural" in low:
        return "Agriculture"
    if "housing" in low or "shelter" in low:
        return "Housing"
    if "water" in low or "utility" in low or "civic" in low:
        return "Civic Services"
    return first


def extract_official_url(application_text: str, details_text: str) -> str:
    for blob in (application_text, details_text):
        for match in URL_RE.findall(blob or ""):
            cleaned = match.rstrip(".,;:)")
            if cleaned.startswith("https://"):
                return cleaned
            if cleaned.startswith("http://") and ".gov.in" in cleaned:
                return cleaned
    return "https://www.myscheme.gov.in"


def main() -> None:
    if not SRC_CSV.exists():
        raise FileNotFoundError(f"Source CSV not found: {SRC_CSV}")

    df = pd.read_csv(SRC_CSV, dtype=str, keep_default_na=False)
    raw_rows = len(df)

    # Drop completely empty column(s)
    drop_cols = [c for c in df.columns if c.startswith("Unnamed") and (df[c].str.strip() == "").all()]
    if drop_cols:
        df = df.drop(columns=drop_cols)

    # Clean every cell
    for col in df.columns:
        df[col] = df[col].map(clean_text)

    # Remove exact duplicate slugs (keep first non-empty record)
    df["slug_norm"] = df["slug"].str.lower().str.strip()
    before_dedup = len(df)
    df = df.drop_duplicates(subset=["slug_norm"], keep="first").drop(columns=["slug_norm"])
    df = df.reset_index(drop=True)

    # Save cleaned standalone CSV
    CLEAN_CSV.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(CLEAN_CSV, index=False, encoding="utf-8")

    # Load existing flagship verified schemes (keep all 6 intact!)
    existing = json.loads(SCHEMES_JSON.read_text(encoding="utf-8")) if SCHEMES_JSON.exists() else []
    flagship = [s for s in existing if s.get("source") != "updated_data_csv"]
    existing_ids = {s["scheme_id"] for s in flagship}

    imported = []
    for idx, row in df.iterrows():
        slug = row["slug"].strip() or f"csv-scheme-{idx}"
        scheme_id = slug
        if scheme_id in existing_ids:
            scheme_id = f"csv-{slug}"
        existing_ids.add(scheme_id)

        name = row["scheme_name"]
        details = row["details"] or "TO_VERIFY — see official portal."
        benefits = row["benefits"] or "TO_VERIFY — see official portal."
        eligibility_txt = row["eligibility"] or "TO_VERIFY — see official portal."
        application_txt = row["application"] or "TO_VERIFY — visit official portal."
        documents_txt = row["documents"] or "TO_VERIFY — confirm required documents on official portal."
        level = row["level"] or "State"
        raw_cat = row["schemeCategory"] or "General"
        cat = primary_category(raw_cat)
        tags_list = [t.strip() for t in row["tags"].split(",") if t.strip()]

        keywords = list(
            dict.fromkeys(
                [k.lower() for k in tags_list[:12]]
                + [w.lower() for w in re.findall(r"[A-Za-z]{3,}", name)[:10]]
                + [raw_cat.lower()]
            )
        )

        url = extract_official_url(application_txt, details)
        url_verified = url != "https://www.myscheme.gov.in"

        imported.append(
            {
                "scheme_id": scheme_id,
                "name": name,
                "short_name": name[:55] + ("…" if len(name) > 55 else ""),
                "category": cat,
                "raw_category": raw_cat,
                "level": level,
                "department": f"{level} Government Scheme (from CSV dataset)",
                "state_scope": f"{level} Scheme — confirm exact state applicability",
                "official_url": url,
                "url_status": "extracted_from_dataset" if url_verified else "general_portal_fallback_TO_VERIFY",
                "last_updated": "2026-12-27",
                "source": "updated_data_csv",
                "is_grievance_info": False,
                "tags": tags_list,
                "keywords": keywords,
                "summary": details[:420] + ("…" if len(details) > 420 else ""),
                "details_full": details,
                "benefits": benefits[:600] + ("…" if len(benefits) > 600 else ""),
                "benefits_full": benefits,
                "limitations": "Imported from updated_data.csv — confirm latest rules, deadlines & amounts on the official portal.",
                "eligibility_rules": {},
                "eligibility_criteria": split_items(eligibility_txt, max_items=12),
                "required_documents": split_items(documents_txt, max_items=12),
                "application_steps": split_items(application_txt, max_items=12),
            }
        )

    combined = flagship + imported
    SCHEMES_JSON.write_text(json.dumps(combined, ensure_ascii=False), encoding="utf-8")

    print(f"RAW_ROWS={raw_rows}")
    print(f"EXACT_DUPLICATES_REMOVED={before_dedup - len(df)}")
    print(f"CLEANED_UNIQUE_CSV_SCHEMES={len(df)}")
    print(f"FLAGSHIP_KEPT={len(flagship)}")
    print(f"TOTAL_IN_SCHEMES_JSON={len(combined)}")
    print(f"CLEAN_CSV_PATH={CLEAN_CSV}")
    print(f"SCHEMES_JSON_SIZE_MB={SCHEMES_JSON.stat().st_size / (1024*1024):.2f}")


if __name__ == "__main__":
    main()
