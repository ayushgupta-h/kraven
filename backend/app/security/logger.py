import json
import logging
import re
from datetime import datetime, timezone
from typing import Any

_logger = logging.getLogger("internops")
if not _logger.handlers:
    _handler = logging.StreamHandler()
    _handler.setFormatter(logging.Formatter("%(message)s"))
    _logger.addHandler(_handler)
    _logger.setLevel(logging.INFO)

_SECRET_PATTERNS: list[tuple[re.Pattern[str], Any]] = [
    (re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"\b(gsk_[A-Za-z0-9]{10,})\b"), "[REDACTED]"),
    (re.compile(r"\b(sk-or-v1-[A-Za-z0-9]{10,})\b"), "[REDACTED]"),
    (re.compile(r"\b(fc-[A-Za-z0-9]{10,})\b"), "[REDACTED]"),
    (re.compile(r"\b(AQ\.[A-Za-z0-9_\-]{10,})\b"), "[REDACTED]"),
    (re.compile(r"\b(AIza[A-Za-z0-9_\-]{10,})\b"), "[REDACTED]"),
    (re.compile(r"([?&]key=)[^&\s\"']+", re.IGNORECASE), r"\1[REDACTED]"),
]


def redact_secrets(text: str) -> str:
    out = text
    for pattern, replacement in _SECRET_PATTERNS:
        out = pattern.sub(replacement, out)
    return out


def _sanitize_value(value: Any) -> Any:
    if isinstance(value, str):
        return redact_secrets(value)
    if isinstance(value, BaseException):
        return {"name": type(value).__name__, "message": redact_secrets(str(value))}
    if isinstance(value, list):
        return [_sanitize_value(v) for v in value]
    if isinstance(value, dict):
        out: dict[str, Any] = {}
        for k, v in value.items():
            if re.search(r"key|secret|password|token|authorization", str(k), re.IGNORECASE):
                out[k] = "[REDACTED]"
            else:
                out[k] = _sanitize_value(v)
        return out
    return value


def log_event(level: str, event: str, meta: dict[str, Any] | None = None) -> None:
    payload: dict[str, Any] = {
        "ts": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "level": level,
        "event": event,
    }
    if meta:
        sanitized = _sanitize_value(meta)
        if isinstance(sanitized, dict):
            payload.update(sanitized)
    line = json.dumps(payload)
    if level == "error":
        _logger.error(line)
    elif level == "warn":
        _logger.warning(line)
    else:
        _logger.info(line)
