"""
Generate clearly marked SYNTHETIC sample documents (PNG + TXT) for safe hackathon demos.
Never use real citizens' Aadhaar numbers or personal documents.
"""

from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = Path(__file__).resolve().parent.parent / "data" / "sample_docs"


def _render_card(title: str, lines: list[str], out_path: Path, header_color: str = "#1E3A8A") -> None:
    img = Image.new("RGB", (900, 520), color="#FFFFFF")
    draw = ImageDraw.Draw(img)
    draw.rectangle([0, 0, 900, 74], fill=header_color)
    draw.rectangle([2, 2, 898, 518], outline="#94A3B8", width=3)

    font_title = ImageFont.load_default()
    font_body = ImageFont.load_default()
    draw.text((28, 28), f"{title}  [SYNTHETIC SAMPLE - NOT REAL]", fill="#FFFFFF", font=font_title)

    y = 115
    for line in lines:
        draw.text((38, y), line, fill="#0F172A", font=font_body)
        y += 46

    draw.text((38, 470), "DEMO DOCUMENT FOR JAN-SAHAYAK HACKATHON TESTING ONLY", fill="#B91C1C", font=font_body)
    img.save(out_path)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    docs = [
        (
            "sample_aadhaar_priya",
            "AADHAAR CARD (SAMPLE)",
            [
                "Name: Priya Kumari",
                "DOB: 14/05/2010",
                "Gender: Female",
                "ID: 9999 8888 1234",
                "Address: Lucknow, Uttar Pradesh",
            ],
            "#1E40AF",
        ),
        (
            "sample_income_cert_priya",
            "INCOME CERTIFICATE (SAMPLE)",
            [
                "Certificate No: UP-INC-2026-00421",
                "Name: Priya Devi",
                "Date: 02/11/2026",
                "Annual Income: Rs. 180000",
                "Authority: Tehsildar Office (Sample)",
            ],
            "#0F766E",
        ),
        (
            "sample_marksheet_priya",
            "MARKSHEET (SAMPLE)",
            [
                "Name: Priya Kumari",
                "Roll No: UP20261098",
                "Board: UP Board High School",
                "Percentage: 84.5%",
                "Result: PASS",
            ],
            "#7C2D12",
        ),
    ]

    for stem, title, lines, color in docs:
        _render_card(title, lines, OUT_DIR / f"{stem}.png", header_color=color)
        (OUT_DIR / f"{stem}.txt").write_text("\n".join([title] + lines), encoding="utf-8")

    print(f"Generated {len(docs)} synthetic sample documents (PNG + TXT) in {OUT_DIR}")


if __name__ == "__main__":
    main()
