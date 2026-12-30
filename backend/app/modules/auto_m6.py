from __future__ import annotations

import io
import json
import random
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from xml.sax.saxutils import escape as xml_escape

from app.config import DATA_DIR
from app.modules.docs_m5 import mask_pii
from app.modules.rag_m4 import rag_engine
from app.schemas import DemoApplicationInput, DemoApplicationRecord, TrackingEvent

APPS_FILE = DATA_DIR / "applications.json"
DEMO_BANNER = "DEMO SUBMISSION — NOT SUBMITTED TO GOVERNMENT PORTAL"


def _load_records() -> List[dict]:
    if not APPS_FILE.exists():
        return []
    try:
        return json.loads(APPS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return []


def _save_records(records: List[dict]) -> None:
    APPS_FILE.parent.mkdir(parents=True, exist_ok=True)
    APPS_FILE.write_text(json.dumps(records, indent=2, ensure_ascii=False), encoding="utf-8")


def _generate_tracking_id() -> str:
    year = datetime.now(timezone.utc).year
    rand = random.randint(10000, 99999)
    return f"JS-DEMO-{year}-{rand}"


def create_demo_application(payload: DemoApplicationInput, owner_user_id: Optional[str] = None) -> DemoApplicationRecord:
    """
    Module 6: Simulated submission ONLY.
    Persists masked demo application locally and creates a simulated tracking timeline.
    """
    if payload.aadhaar_masked:
        payload.aadhaar_masked, _ = mask_pii(payload.aadhaar_masked)
    if payload.bank_account_masked:
        payload.bank_account_masked, _ = mask_pii(payload.bank_account_masked)
    if payload.phone_masked:
        payload.phone_masked, _ = mask_pii(payload.phone_masked)

    scheme = rag_engine.get_scheme_by_id(payload.scheme_id)
    portal_url = scheme["official_url"] if scheme else "https://www.myscheme.gov.in"
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    tracking_id = _generate_tracking_id()

    record = DemoApplicationRecord(
        tracking_id=tracking_id,
        owner_user_id=owner_user_id,
        demo_banner=DEMO_BANNER,
        created_at=now_iso,
        status="Submitted (Simulated)",
        data=payload,
        official_portal_url=portal_url,
        timeline=[
            TrackingEvent(
                stage="Demo Draft Created & Citizen Reviewed",
                status="completed",
                timestamp=now_iso,
                note="Fields reviewed and confirmed locally in Jan-Sahayak prototype.",
            ),
            TrackingEvent(
                stage="Automated Document Consistency Check",
                status="completed" if payload.documents_checked else "pending",
                timestamp=now_iso if payload.documents_checked else "Pending",
                note=(
                    f"Checked documents: {', '.join(payload.documents_checked)}"
                    if payload.documents_checked
                    else "Optional — attach sample documents in Module 5."
                ),
            ),
            TrackingEvent(
                stage="Department Review (Simulated)",
                status="in_progress",
                timestamp="Simulated Queue",
                note="No data was transmitted to any real government portal.",
            ),
            TrackingEvent(
                stage="Final Official Filing (External)",
                status="pending",
                timestamp="Action Required",
                note=f"To apply for real, submit directly on official portal: {portal_url}",
            ),
        ],
    )

    records = _load_records()
    records.insert(0, record.model_dump())
    _save_records(records)
    return record


def list_demo_applications(owner_user_id: Optional[str] = None) -> List[dict]:
    records = _load_records()
    if not owner_user_id:
        return records
    return [r for r in records if r.get("owner_user_id") == owner_user_id]


def get_demo_application(tracking_id: str, owner_user_id: Optional[str] = None) -> Optional[dict]:
    for r in _load_records():
        if r.get("tracking_id") == tracking_id:
            if owner_user_id and r.get("owner_user_id") and r.get("owner_user_id") != owner_user_id:
                return None
            return r
    return None


def generate_application_pdf(payload: DemoApplicationInput, tracking_id: Optional[str] = None) -> bytes:
    """
    Generate a clean ReportLab PDF summary with prominent DEMO banner,
    masked identifiers, and verified official scheme portal citation.
    """
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        rightMargin=1.8 * cm,
        leftMargin=1.8 * cm,
        topMargin=1.6 * cm,
        bottomMargin=1.6 * cm,
    )
    styles = getSampleStyleSheet()
    banner_style = ParagraphStyle(
        "DemoBanner",
        parent=styles["Heading2"],
        textColor=colors.white,
        backColor=colors.HexColor("#B91C1C"),
        fontSize=10,
        leading=14,
        spaceAfter=10,
        alignment=1,
    )
    title_style = ParagraphStyle(
        "AppTitle",
        parent=styles["Title"],
        textColor=colors.HexColor("#0F172A"),
        fontSize=16,
        spaceAfter=6,
    )
    sub_style = ParagraphStyle(
        "Sub",
        parent=styles["Normal"],
        textColor=colors.HexColor("#475569"),
        fontSize=9,
        spaceAfter=12,
    )

    scheme = rag_engine.get_scheme_by_id(payload.scheme_id)
    portal_url = scheme["official_url"] if scheme else "https://www.myscheme.gov.in"
    last_updated = scheme["last_updated"] if scheme else "N/A"

    aadhaar_safe = mask_pii(payload.aadhaar_masked or "Not provided")[0]
    acct_safe = mask_pii(payload.bank_account_masked or "Not provided")[0]
    phone_safe = mask_pii(payload.phone_masked or "Not provided")[0]

    story = [
        Paragraph(f"&nbsp;{DEMO_BANNER}&nbsp;", banner_style),
        Spacer(1, 0.2 * cm),
        Paragraph("Jan-Sahayak — Citizen Application Draft PDF", title_style),
        Paragraph(
            f"Demo Tracking ID: <b>{xml_escape(tracking_id or 'DRAFT (NOT SUBMITTED)')}</b> &nbsp;|&nbsp; "
            f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
            sub_style,
        ),
    ]

    rows = [
        ["Field", "Value (Masked / Citizen Reviewed)"],
        ["Scheme Name", payload.scheme_name],
        ["Official Portal (Real Filing)", portal_url],
        ["Scheme KB Last Updated", last_updated],
        ["Applicant Name", payload.applicant_name],
        ["Beneficiary Name", payload.beneficiary_name or payload.applicant_name],
        ["Guardian Name", payload.guardian_name or "N/A"],
        ["State / District", f"{payload.state} / {payload.district}"],
        [
            "Annual Family Income",
            f"INR {payload.annual_income_inr:,}" if payload.annual_income_inr is not None else "Not provided",
        ],
        ["Category", payload.category or "Not provided"],
        ["Phone (Masked)", phone_safe],
        ["Aadhaar (Masked)", aadhaar_safe],
        ["Bank Account (Masked)", acct_safe],
        ["Documents Checked (Consistency Only)", ", ".join(payload.documents_checked) or "None uploaded"],
        ["Citizen Confirmed", "Yes" if payload.citizen_confirmed else "Pending"],
    ]

    table = Table(rows, colWidths=[6.2 * cm, 10.8 * cm])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A8A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(table)
    story.append(Spacer(1, 0.6 * cm))
    story.append(
        Paragraph(
            "<b>Important Notice:</b> This PDF is generated by the Jan-Sahayak hackathon prototype "
            "for demonstration and review only. It is NOT an official government acknowledgement and "
            "does NOT certify eligibility or document authenticity. Submit your actual application "
            f"only through the official government portal: <u>{portal_url}</u>.",
            sub_style,
        )
    )

    doc.build(story)
    return buf.getvalue()
