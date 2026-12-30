from __future__ import annotations

import re
from typing import List, Tuple

# Devanagari digits -> ASCII digits
DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

# Common Hindi (Devanagari + Roman) number words for citizen income, age, and land size
UNIT_WORDS = {
    "zero": 0, "shunya": 0, "शून्य": 0,
    "one": 1, "ek": 1, "एक": 1,
    "two": 2, "do": 2, "दो": 2,
    "three": 3, "teen": 3, "तीन": 3,
    "four": 4, "char": 4, "chaar": 4, "चार": 4,
    "five": 5, "panch": 5, "paanch": 5, "पांच": 5, "पाँच": 5,
    "six": 6, "chhe": 6, "che": 6, "chhah": 6, "छह": 6, "छे": 6,
    "seven": 7, "saat": 7, "sat": 7, "सात": 7,
    "eight": 8, "aath": 8, "ath": 8, "आठ": 8,
    "nine": 9, "nau": 9, "नौ": 9,
    "ten": 10, "das": 10, "दस": 10,
    "eleven": 11, "gyarah": 11, "ग्यारह": 11,
    "twelve": 12, "barah": 12, "बारह": 12,
    "fifteen": 15, "pandrah": 15, "पंद्रह": 15, "पन्द्रह": 15,
    "twenty": 20, "bees": 20, "bis": 20, "बीस": 20,
    "twenty five": 25, "pachis": 25, "pachchis": 25, "पच्चीस": 25,
    "thirty": 30, "tees": 30, "तीस": 30,
    "forty": 40, "chalis": 40, "chaalis": 40, "चालीस": 40,
    "fifty": 50, "pachas": 50, "pachaas": 50, "पचास": 50,
    "sixty": 60, "saath": 60, "sath": 60, "साठ": 60,
    "seventy": 70, "sattar": 70, "सत्तर": 70,
    "eighty": 80, "assi": 80, "अस्सी": 80,
    "ninety": 90, "nabbe": 90, "नब्बे": 90,
}

# Fractional Hindi words often used with lakh/hazaar
FRACTION_PREFIXES = {
    "dedh": 1.5, "डेढ़": 1.5, "डेढ़": 1.5,
    "dhai": 2.5, "dhhai": 2.5, "ढाई": 2.5,
    "sawa": 1.25, "सवा": 1.25,
}

SCALE_WORDS = {
    "sau": 100, "hundred": 100, "सौ": 100,
    "hazaar": 1000, "hajar": 1000, "hazar": 1000, "thousand": 1000, "हजार": 1000, "हज़ार": 1000,
    "lakh": 100000, "lac": 100000, "laakh": 100000, "लाख": 100000,
    "crore": 10000000, "karod": 10000000, "करोड़": 10000000,
}


def normalize_devanagari_digits(text: str) -> str:
    """Convert Devanagari digits (०-९) to standard ASCII digits (0-9)."""
    return (text or "").translate(DEVANAGARI_DIGITS)


def normalize_hindi_numbers(text: str) -> Tuple[str, List[dict]]:
    """
    Normalize Devanagari digits and Hindi/Roman number words into integers.
    Examples:
      - '५०,०००' -> '50000'
      - 'pachaas hazaar' -> '50000'
      - 'do lakh' -> '200000'
      - 'dedh lakh' -> '150000'
      - '2.5 lakh' -> '250000'
    Returns (normalized_text, extracted_numbers_list).
    """
    if not text:
        return "", []

    working = normalize_devanagari_digits(text)
    extracted: List[dict] = []

    # 1. Replace comma-formatted numbers like 50,000 or 2,50,000 -> 50000 / 250000
    def _strip_commas(m: re.Match) -> str:
        raw = m.group(0)
        val = raw.replace(",", "")
        extracted.append({"original": raw, "value": int(val)})
        return val

    working = re.sub(r"\b\d{1,3}(?:,\d{2,3})+\b", _strip_commas, working)

    # 2. Numeric + scale word (e.g., "2 lakh", "2.5 लाख", "50 hazaar")
    scale_pat = "|".join(re.escape(k) for k in sorted(SCALE_WORDS, key=len, reverse=True))

    def _num_scale(m: re.Match) -> str:
        num = float(m.group(1))
        sc_word = m.group(2).lower()
        val = int(round(num * SCALE_WORDS[sc_word]))
        extracted.append({"original": m.group(0), "value": val})
        return str(val)

    working = re.sub(
        rf"(?<!\S)(\d+(?:\.\d+)?)\s*({scale_pat})(?!\S)",
        _num_scale,
        working,
        flags=re.IGNORECASE,
    )

    # 3. Fractional prefix + scale word (e.g., "dedh lakh" -> 150000, "dhai lakh" -> 250000)
    frac_pat = "|".join(re.escape(k) for k in sorted(FRACTION_PREFIXES, key=len, reverse=True))

    def _frac_scale(m: re.Match) -> str:
        mult = FRACTION_PREFIXES[m.group(1).lower()]
        sc = SCALE_WORDS[m.group(2).lower()]
        val = int(round(mult * sc))
        extracted.append({"original": m.group(0), "value": val})
        return str(val)

    working = re.sub(
        rf"(?<!\S)({frac_pat})\s+({scale_pat})(?!\S)",
        _frac_scale,
        working,
        flags=re.IGNORECASE,
    )

    # 4. Word + scale word (e.g., "pachaas hazaar" -> 50000, "do lakh" -> 200000, "दो लाख" -> 200000)
    unit_pat = "|".join(re.escape(k) for k in sorted(UNIT_WORDS, key=len, reverse=True))

    def _word_scale(m: re.Match) -> str:
        unit_val = UNIT_WORDS[m.group(1).lower()]
        sc_val = SCALE_WORDS[m.group(2).lower()]
        val = int(unit_val * sc_val)
        extracted.append({"original": m.group(0), "value": val})
        return str(val)

    working = re.sub(
        rf"(?<!\S)({unit_pat})\s+({scale_pat})(?!\S)",
        _word_scale,
        working,
        flags=re.IGNORECASE,
    )

    return working, extracted
