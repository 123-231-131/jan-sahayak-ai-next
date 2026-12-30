from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

from app.config import DATA_DIR
from app.modules.docs_m5 import mask_pii
from app.modules.moderation import validate_llm_output

HISTORY_FILE = DATA_DIR / "conversations.json"


class HistoryMessage(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    text: str = Field(min_length=1, max_length=6000)
    timestamp: Optional[str] = None
    meta: Dict[str, Any] = Field(default_factory=dict)


class SaveConversationRequest(BaseModel):
    client_conv_id: Optional[str] = Field(default=None, max_length=80)
    title: Optional[str] = Field(default=None, max_length=120)
    messages: List[HistoryMessage] = Field(default_factory=list, max_length=200)
    language: str = "hi"


class RenameConversationRequest(BaseModel):
    title: str = Field(min_length=1, max_length=120)


class MigrateHistoryRequest(BaseModel):
    conversations: List[SaveConversationRequest] = Field(default_factory=list, max_length=100)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_all() -> List[dict]:
    if not HISTORY_FILE.exists():
        return []
    try:
        data = json.loads(HISTORY_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _save_all(items: List[dict]) -> None:
    HISTORY_FILE.parent.mkdir(parents=True, exist_ok=True)
    HISTORY_FILE.write_text(json.dumps(items, indent=2, ensure_ascii=False), encoding="utf-8")


def _auto_title(messages: List[HistoryMessage], explicit_title: Optional[str]) -> str:
    if explicit_title and explicit_title.strip():
        return explicit_title.strip()[:80]
    for m in messages:
        if m.role == "user" and m.text.strip():
            clean = " ".join(m.text.strip().split())
            return clean[:52] + ("…" if len(clean) > 52 else "")
    return "New Conversation"


def _sanitize_messages(messages: List[HistoryMessage]) -> List[dict]:
    """Never persist raw Aadhaar/PAN/phone or accidental API keys in conversation history."""
    out: List[dict] = []
    for m in messages:
        txt, _ = mask_pii(m.text)
        txt, _ = validate_llm_output(txt)
        # Strip any sensitive keys from meta if ever passed
        safe_meta = {
            k: v
            for k, v in (m.meta or {}).items()
            if not any(bad in k.lower() for bad in ("token", "secret", "api_key", "password", "authorization"))
        }
        out.append(
            {
                "role": m.role,
                "text": txt,
                "timestamp": m.timestamp or _now_iso(),
                "meta": safe_meta,
            }
        )
    return out


def list_user_conversations(owner_user_id: str, query: str = "") -> List[dict]:
    all_items = _load_all()
    mine = [c for c in all_items if c.get("owner_user_id") == owner_user_id]
    if query.strip():
        ql = query.strip().lower()
        mine = [
            c
            for c in mine
            if ql in (c.get("title") or "").lower()
            or any(ql in (m.get("text") or "").lower() for m in (c.get("messages") or []))
        ]
    mine.sort(key=lambda c: c.get("updated_at") or c.get("created_at") or "", reverse=True)
    return [
        {
            "conv_id": c["conv_id"],
            "client_conv_id": c.get("client_conv_id"),
            "title": c.get("title") or "New Conversation",
            "language": c.get("language") or "hi",
            "message_count": len(c.get("messages") or []),
            "preview": ((c.get("messages") or [{}])[-1].get("text") or "")[:90],
            "created_at": c.get("created_at"),
            "updated_at": c.get("updated_at"),
        }
        for c in mine
    ]


def get_user_conversation(owner_user_id: str, conv_id: str) -> Optional[dict]:
    for c in _load_all():
        if c.get("conv_id") == conv_id and c.get("owner_user_id") == owner_user_id:
            return c
    return None


def upsert_user_conversation(owner_user_id: str, req: SaveConversationRequest) -> tuple[dict, bool]:
    """
    Create or update a conversation strictly owned by owner_user_id.
    If client_conv_id already exists for this owner, updates it cleanly (prevents duplicates!).
    Returns (record, created_bool).
    """
    all_items = _load_all()
    now = _now_iso()
    safe_msgs = _sanitize_messages(req.messages)
    title = _auto_title(req.messages, req.title)

    if req.client_conv_id:
        for c in all_items:
            if c.get("owner_user_id") == owner_user_id and c.get("client_conv_id") == req.client_conv_id:
                c["messages"] = safe_msgs
                if req.title and req.title.strip():
                    c["title"] = req.title.strip()[:80]
                elif not c.get("title"):
                    c["title"] = title
                c["language"] = req.language or c.get("language", "hi")
                c["updated_at"] = now
                _save_all(all_items)
                return c, False

    record = {
        "conv_id": f"conv_{secrets.token_hex(8)}",
        "client_conv_id": req.client_conv_id or f"cli_{secrets.token_hex(8)}",
        "owner_user_id": owner_user_id,
        "title": title,
        "language": req.language or "hi",
        "messages": safe_msgs,
        "created_at": now,
        "updated_at": now,
    }
    all_items.append(record)
    _save_all(all_items)
    return record, True


def update_user_conversation(
    owner_user_id: str,
    conv_id: str,
    *,
    title: Optional[str] = None,
    messages: Optional[List[HistoryMessage]] = None,
    language: Optional[str] = None,
) -> Optional[dict]:
    all_items = _load_all()
    for c in all_items:
        if c.get("conv_id") == conv_id and c.get("owner_user_id") == owner_user_id:
            if title and title.strip():
                c["title"] = title.strip()[:80]
            if messages is not None:
                c["messages"] = _sanitize_messages(messages)
            if language:
                c["language"] = language
            c["updated_at"] = _now_iso()
            _save_all(all_items)
            return c
    return None


def delete_user_conversation(owner_user_id: str, conv_id: str) -> bool:
    all_items = _load_all()
    kept = [c for c in all_items if not (c.get("conv_id") == conv_id and c.get("owner_user_id") == owner_user_id)]
    if len(kept) == len(all_items):
        return False
    _save_all(kept)
    return True


def clear_user_conversations(owner_user_id: str) -> int:
    all_items = _load_all()
    kept = [c for c in all_items if c.get("owner_user_id") != owner_user_id]
    removed = len(all_items) - len(kept)
    _save_all(kept)
    return removed


def migrate_guest_conversations(owner_user_id: str, req: MigrateHistoryRequest) -> dict:
    """
    Idempotent Guest -> Account migration.
    Skips empty conversations and duplicates matching existing client_conv_id for this user!
    """
    existing = _load_all()
    existing_client_ids = {
        c.get("client_conv_id")
        for c in existing
        if c.get("owner_user_id") == owner_user_id and c.get("client_conv_id")
    }
    imported = 0
    skipped = 0
    now = _now_iso()

    for conv in req.conversations:
        if not conv.messages:
            skipped += 1
            continue
        cid = conv.client_conv_id or ""
        if cid and cid in existing_client_ids:
            skipped += 1
            continue
        new_cid = cid or f"mig_{secrets.token_hex(8)}"
        existing.append(
            {
                "conv_id": f"conv_{secrets.token_hex(8)}",
                "client_conv_id": new_cid,
                "owner_user_id": owner_user_id,
                "title": _auto_title(conv.messages, conv.title),
                "language": conv.language or "hi",
                "messages": _sanitize_messages(conv.messages),
                "created_at": now,
                "updated_at": now,
                "migrated_from_guest": True,
            }
        )
        existing_client_ids.add(new_cid)
        imported += 1

    if imported:
        _save_all(existing)
    total = sum(1 for c in existing if c.get("owner_user_id") == owner_user_id)
    return {"imported": imported, "skipped": skipped, "total": total}
