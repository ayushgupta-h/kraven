from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

# Ensure backend/ is importable as `app.*`
_BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.db.client import reset_db_for_tests  # noqa: E402


@pytest.fixture(autouse=True)
def _in_memory_db_env(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DATABASE_PATH", ":memory:")
    monkeypatch.setenv("APP_SECRET", "test-secret-key-for-unit-tests-only-123456")
    monkeypatch.setenv("GROQ_API_KEY", "")
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    reset_db_for_tests()
    yield
    reset_db_for_tests()
