import hashlib
import re
import unicodedata

_COMPANY_MAX = 40
_TITLE_MAX = 60
_HASH_LEN = 6

_LATIN_FOLDS: dict[str, str] = {
    "æ": "ae",
    "Æ": "AE",
    "œ": "oe",
    "Œ": "OE",
    "ø": "o",
    "Ø": "O",
    "ß": "ss",
    "ð": "d",
    "Ð": "D",
    "þ": "th",
    "Þ": "TH",
    "ł": "l",
    "Ł": "L",
    "đ": "d",
    "Đ": "D",
    "ı": "i",
    "İ": "I",
    "ŋ": "n",
    "Ŋ": "N",
    "ĸ": "q",
}


def _fold_to_ascii(text: str) -> str:
    folded = "".join(_LATIN_FOLDS.get(ch, ch) for ch in text)
    normalized = unicodedata.normalize("NFKD", folded)
    stripped = "".join(ch for ch in normalized if unicodedata.category(ch) != "Mn")
    return "".join(ch for ch in stripped if ord(ch) <= 0x7F)


def _slugify_half(text: str, max_len: int) -> tuple[str, bool, bool]:
    original_letters = sum(1 for ch in text if unicodedata.category(ch).startswith("L"))
    ascii_text = _fold_to_ascii(text).lower()
    ascii_letters = sum(1 for ch in ascii_text if "a" <= ch <= "z")
    dropped_non_ascii = original_letters > 0 and ascii_letters < original_letters

    full_slug = re.sub(r"[^a-z0-9]+", "-", ascii_text).strip("-")
    if len(full_slug) <= max_len:
        return full_slug, False, dropped_non_ascii
    truncated = full_slug[:max_len].rstrip("-")
    return truncated, True, dropped_non_ascii


def _extract_url_fallback_id(url: str | None) -> str:
    if not url:
        return ""
    m = re.search(r"(\d{6,})", url)
    if m:
        return m.group(1)
    return hashlib.sha256(url.strip().encode("utf-8")).hexdigest()[:8]


def make_canonical_job_key(company: str, title: str, url: str | None = None) -> str:
    """Deterministic canonical deduplication key."""
    c_slug, c_trunc, c_dropped = _slugify_half(company or "unknown", _COMPANY_MAX)
    t_slug, t_trunc, t_dropped = _slugify_half(title or "internship", _TITLE_MAX)

    company_slug = c_slug or "company"
    title_slug = t_slug

    needs_hash = c_trunc or t_trunc or c_dropped or t_dropped or not title_slug
    if not title_slug:
        title_slug = _extract_url_fallback_id(url) or "role"

    base = f"{company_slug}_{title_slug}"
    if not needs_hash:
        return base

    hash_input = f"{(company or '').strip().lower()}|{(title or '').strip().lower()}"
    disambiguator = hashlib.sha256(hash_input.encode("utf-8")).hexdigest()[:_HASH_LEN]
    return f"{base}-{disambiguator}"
