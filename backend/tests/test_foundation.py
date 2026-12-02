import json
from datetime import datetime, timezone

import pytest

from app.ai.orchestrator import extract_json_substring, parse_provider_order
from app.auth.crypto import decrypt_secret, encrypt_secret, hash_password, verify_password
from app.db.client import get_db_client
from app.security.logger import redact_secrets


def test_password_hashing_and_verification():
    hashed = hash_password("SuperSecurePass!99")
    assert verify_password("SuperSecurePass!99", hashed) is True
    assert verify_password("wrong-password", hashed) is False
    assert verify_password("SuperSecurePass!99", "malformed") is False


def test_aes_256_gcm_encrypt_decrypt():
    secret = "gsk_example_secret_token_12345"
    enc = encrypt_secret(secret)
    assert secret not in enc
    assert decrypt_secret(enc) == secret


@pytest.mark.asyncio
async def test_in_memory_db_crud():
    db = get_db_client()
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    await db.table("kraven_profiles").insert(
        {
            "user_id": "u1",
            "headline": "AI Intern Candidate",
            "skills_json": json.dumps(["Python", "TypeScript"]),
            "updated_at": now,
        }
    ).execute()
    profile = (
        await db.table("kraven_profiles")
        .select("user_id, headline")
        .eq("user_id", "u1")
        .maybe_single()
        .execute()
    )
    assert profile == {"user_id": "u1", "headline": "AI Intern Candidate"}


def test_secret_redaction_in_logs():
    msg = (
        "Failed calling Groq gsk_1234567890abcdef and OpenRouter sk-or-v1-abcdef1234567890 "
        "and Gemini AQ.Ab8RN6JjD8_qtGR and Firecrawl fc-1234567890abcdef"
    )
    redacted = redact_secrets(msg)
    assert "gsk_1234567890abcdef" not in redacted
    assert "sk-or-v1-abcdef1234567890" not in redacted
    assert "AQ.Ab8RN6JjD8_qtGR" not in redacted
    assert "fc-1234567890abcdef" not in redacted


def test_json_substring_and_provider_order():
    raw = 'Here is the output:\n```json\n{"score": 88, "fit": "Strong Fit"}\n```'
    assert json.loads(extract_json_substring(raw)) == {"score": 88, "fit": "Strong Fit"}
    assert parse_provider_order("openrouter, groq") == ["openrouter", "groq", "gemini"]
