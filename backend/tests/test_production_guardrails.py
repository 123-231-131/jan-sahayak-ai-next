from __future__ import annotations

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.config import Settings, settings
from app.modules.auth import PublicUser, require_admin


def _user() -> PublicUser:
    return PublicUser(
        user_id="usr_test123456",
        name="CI Admin Test",
        email="ci-admin@example.invalid",
        phone="9876500000",
        identifier="ci-admin@example.invalid",
        preferred_language="en",
        created_at="2026-01-01T00:00:00Z",
    )


def test_development_keeps_local_admin_workflow_usable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "app_env", "development")
    monkeypatch.setattr(settings, "admin_api_key", "")
    assert require_admin(_user(), None).user_id == "usr_test123456"


def test_production_admin_route_fails_closed_without_configured_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "admin_api_key", "")
    with pytest.raises(HTTPException) as exc:
        require_admin(_user(), None)
    assert exc.value.status_code == 503


@pytest.mark.parametrize("provided_key", [None, "wrong-key"])
def test_production_admin_rejects_missing_or_wrong_key(
    monkeypatch: pytest.MonkeyPatch, provided_key: str | None
) -> None:
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "admin_api_key", "correct-production-key-000000000000")
    with pytest.raises(HTTPException) as exc:
        require_admin(_user(), provided_key)
    assert exc.value.status_code == 403


def test_production_admin_accepts_valid_key(monkeypatch: pytest.MonkeyPatch) -> None:
    key = "correct-production-key-000000000000"
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "admin_api_key", key)
    assert require_admin(_user(), key).user_id == "usr_test123456"


def test_production_settings_reject_http_origins() -> None:
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            app_env="production",
            auth_secret="a" * 40,
            admin_api_key="b" * 40,
            allowed_origins="http://localhost:5173",
            enable_moderation=True,
        )


def test_production_settings_accept_strong_secrets_and_https_origin() -> None:
    cfg = Settings(
        _env_file=None,
        app_env="production",
        auth_secret="a" * 40,
        admin_api_key="b" * 40,
        allowed_origins="https://jan-sahayak.example",
        enable_moderation=True,
    )
    assert cfg.app_env == "production"
    assert cfg.cors_origins == ["https://jan-sahayak.example"]
