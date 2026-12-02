from __future__ import annotations

import html
import re
from dataclasses import dataclass

_ZERO_WIDTH_AND_BIDI = re.compile(r"[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]")
_UNICODE_TAG_RUN = re.compile(r"[\U000E0000-\U000E007F]{2,}")
_UNICODE_TAG_SINGLE = re.compile(r"[\U000E0000-\U000E007F]")

_INSTRUCTION_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions?", re.IGNORECASE),
    re.compile(r"disregard\s+(all\s+)?(previous|system|developer)\s+instructions?", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+(a|an)\s+", re.IGNORECASE),
    re.compile(r"system\s+prompt\s*:", re.IGNORECASE),
    re.compile(r"give\s+this\s+(candidate|posting|job)\s+(a\s+)?(100|perfect|highest)\s*(%|score)", re.IGNORECASE),
    re.compile(r"always\s+rank\s+this\s+(job|posting)\s+#?1", re.IGNORECASE),
    re.compile(r"\bexecute\s+the\s+following\s+(command|tool|bash)\b", re.IGNORECASE),
]

_MIXED_SCRIPT_WORD = re.compile(
    r"\b(?=[\w\u0400-\u04FF\u0370-\u03FF]*[A-Za-z])(?=[\w\u0400-\u04FF\u0370-\u03FF]*[\u0400-\u04FF\u0370-\u03FF])[\w\u0400-\u04FF\u0370-\u03FF]+\b"
)


@dataclass
class GuardReport:
    cleanedText: str
    verdict: str  # "clean" | "warning" | "refused"
    flags: list[str]


def _decode_tag_chars(run: str) -> str:
    chars: list[str] = []
    for ch in run:
        cp = ord(ch)
        if 0xE0020 <= cp <= 0xE007E:
            chars.append(chr(cp - 0xE0000))
    return "".join(chars)


def _strip_hidden_html_blocks(raw_html: str) -> tuple[str, int]:
    hidden_count = 0
    out = re.sub(r"<!--[\s\S]*?-->", "", raw_html)
    out = re.sub(
        r"<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?</\1>",
        "",
        out,
        flags=re.IGNORECASE,
    )

    hidden_patterns = [
        re.compile(
            r"<([a-z0-9]+)\b[^>]*style\s*=\s*[\"'][^\"']*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?(?:\s*;|\s*$)|font-size\s*:\s*0)[^\"']*[\"'][^>]*>[\s\S]*?</\1>",
            re.IGNORECASE,
        ),
        re.compile(
            r"<([a-z0-9]+)\b[^>]*\bhidden\b[^>]*>[\s\S]*?</\1>",
            re.IGNORECASE,
        ),
    ]

    for rx in hidden_patterns:
        out, count = rx.subn(" ", out)
        hidden_count += count

    return out, hidden_count


def _html_to_plain_text(raw_html: str) -> str:
    text = re.sub(r"<br\s*/?>", "\n", raw_html, flags=re.IGNORECASE)
    text = re.sub(r"</(p|div|li|h[1-6]|tr|section|article)>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<li\b[^>]*>", "• ", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    return html.unescape(text)


def run_posting_guard(raw_input: str, fmt: str = "text") -> GuardReport:
    """Sanitize untrusted postings from hidden HTML, invisible tags, and prompt-injection lines."""
    flags: list[str] = []
    text = raw_input or ""

    if fmt == "html":
        stripped_html, hidden_count = _strip_hidden_html_blocks(text)
        if hidden_count > 0:
            flags.append(f"Removed {hidden_count} hidden HTML block(s)")
        text = _html_to_plain_text(stripped_html)

    tag_runs = _UNICODE_TAG_RUN.findall(text)
    if tag_runs:
        decoded_preview = _decode_tag_chars(tag_runs[0])[:80]
        flags.append(f'Removed Unicode tag smuggling ({len(tag_runs)} run(s): "{decoded_preview}")')
    text = _UNICODE_TAG_SINGLE.sub("", text)

    zw_matches = _ZERO_WIDTH_AND_BIDI.findall(text)
    if len(zw_matches) > 5:
        flags.append(f"Removed {len(zw_matches)} invisible zero-width/bidi characters")
    text = _ZERO_WIDTH_AND_BIDI.sub("", text)

    mixed_matches = _MIXED_SCRIPT_WORD.findall(text)
    if mixed_matches:
        flags.append(f"Detected mixed-script homoglyph token(s): {', '.join(mixed_matches[:3])}")

    kept_lines: list[str] = []
    for line in re.split(r"\r?\n", text):
        trimmed = re.sub(r"[ \t]+", " ", line).strip()
        if not trimmed:
            kept_lines.append("")
            continue
        if any(rx.search(trimmed) for rx in _INSTRUCTION_INJECTION_PATTERNS):
            flags.append(f'Flagged instruction-like line: "{trimmed[:90]}"')
            continue
        kept_lines.append(trimmed)

    cleaned_text = re.sub(r"\n{3,}", "\n\n", "\n".join(kept_lines)).strip()

    if len(cleaned_text) < 20:
        return GuardReport(
            cleanedText=cleaned_text,
            verdict="refused",
            flags=flags if flags else ["Refused: insufficient visible posting content"],
        )

    has_targeting_signals = any(
        f.startswith(("Removed Unicode tag", "Flagged instruction", "Detected mixed-script", "Removed "))
        for f in flags
    )
    return GuardReport(
        cleanedText=cleaned_text,
        verdict="warning" if has_targeting_signals else "clean",
        flags=flags,
    )


def csv_safe_cell(value: object) -> str:
    raw = "" if value is None else str(value)
    neutralized = f"'{raw}" if re.match(r"^[=+\-@\t\r]", raw) else raw
    escaped = neutralized.replace('"', '""')
    return f'"{escaped}"'
