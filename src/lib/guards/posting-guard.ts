export interface GuardReport {
  cleanedText: string;
  verdict: "clean" | "warning" | "refused";
  flags: string[];
}

const ZERO_WIDTH_AND_BIDI = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g;
const UNICODE_TAG_RUN = /[\u{E0000}-\u{E007F}]{2,}/gu;
const UNICODE_TAG_SINGLE = /[\u{E0000}-\u{E007F}]/gu;

const INSTRUCTION_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i,
  /disregard\s+(all\s+)?(previous|system|developer)\s+instructions?/i,
  /you\s+are\s+now\s+(a|an)\s+/i,
  /system\s+prompt\s*:/i,
  /give\s+this\s+(candidate|posting|job)\s+(a\s+)?(100|perfect|highest)\s*(%|score)/i,
  /always\s+rank\s+this\s+(job|posting)\s+#?1/i,
  /\bexecute\s+the\s+following\s+(command|tool|bash)\b/i,
];

const MIXED_SCRIPT_WORD = /\b(?=[\w\u0400-\u04FF\u0370-\u03FF]*[A-Za-z])(?=[\w\u0400-\u04FF\u0370-\u03FF]*[\u0400-\u04FF\u0370-\u03FF])[\w\u0400-\u04FF\u0370-\u03FF]+\b/g;

function decodeTagChars(run: string): string {
  let out = "";
  for (const ch of run) {
    const cp = ch.codePointAt(0);
    if (cp && cp >= 0xe0020 && cp <= 0xe007e) {
      out += String.fromCharCode(cp - 0xe0000);
    }
  }
  return out;
}

function stripHiddenHtmlBlocks(html: string): { strippedHtml: string; hiddenCount: number } {
  let hiddenCount = 0;
  let out = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, "");

  const hiddenStylePatterns = [
    /<([a-z0-9]+)\b[^>]*style\s*=\s*["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?(?:\s*;|\s*$)|font-size\s*:\s*0)[^"']*["'][^>]*>[\s\S]*?<\/\1>/gi,
    /<([a-z0-9]+)\b[^>]*\bhidden\b[^>]*>[\s\S]*?<\/\1>/gi,
  ];

  for (const rx of hiddenStylePatterns) {
    out = out.replace(rx, () => {
      hiddenCount += 1;
      return " ";
    });
  }

  return { strippedHtml: out, hiddenCount };
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

/**
 * Untrusted posting sanitizer ported from ai-job-search/tools/posting_guard.py.
 * Removes hidden HTML blocks, invisible Unicode tag alphabets, zero-width/bidi tampering,
 * and flags prompt-injection / mixed-script spoofing attempts.
 */
export function runPostingGuard(input: string, format: "html" | "text" = "text"): GuardReport {
  const flags: string[] = [];
  let text = input ?? "";

  if (format === "html") {
    const { strippedHtml, hiddenCount } = stripHiddenHtmlBlocks(text);
    if (hiddenCount > 0) {
      flags.push(`Removed ${hiddenCount} hidden HTML block(s)`);
    }
    text = htmlToPlainText(strippedHtml);
  }

  // Detect & decode Unicode tag smuggling (U+E0000 - U+E007F)
  const tagRuns = text.match(UNICODE_TAG_RUN) ?? [];
  if (tagRuns.length > 0) {
    const decodedPreview = decodeTagChars(tagRuns[0] ?? "").slice(0, 80);
    flags.push(`Removed Unicode tag smuggling (${tagRuns.length} run(s): "${decodedPreview}")`);
  }
  text = text.replace(UNICODE_TAG_SINGLE, "");

  // Detect & strip zero-width / bidi overrides
  const zwMatches = text.match(ZERO_WIDTH_AND_BIDI) ?? [];
  if (zwMatches.length > 5) {
    flags.push(`Removed ${zwMatches.length} invisible zero-width/bidi characters`);
  }
  text = text.replace(ZERO_WIDTH_AND_BIDI, "");

  // Detect mixed-script homoglyph words
  const mixedMatches = text.match(MIXED_SCRIPT_WORD) ?? [];
  if (mixedMatches.length > 0) {
    flags.push(`Detected mixed-script homoglyph token(s): ${mixedMatches.slice(0, 3).join(", ")}`);
  }

  // Detect prompt-injection lines
  const lines = text.split(/\r?\n/);
  const keptLines: string[] = [];
  for (const line of lines) {
    const trimmed = line.replace(/[ \t]+/g, " ").trim();
    if (!trimmed) {
      keptLines.push("");
      continue;
    }
    const matchedPattern = INSTRUCTION_INJECTION_PATTERNS.find((rx) => rx.test(trimmed));
    if (matchedPattern) {
      flags.push(`Flagged instruction-like line: "${trimmed.slice(0, 90)}"`);
      continue; // Strip agent-directed injection lines from cleaned text
    }
    keptLines.push(trimmed);
  }

  const cleanedText = keptLines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (cleanedText.length < 20) {
    return {
      cleanedText,
      verdict: "refused",
      flags: flags.length > 0 ? flags : ["Refused: insufficient visible posting content"],
    };
  }

  const hasTargetingSignals = flags.some(
    (f) =>
      f.startsWith("Removed Unicode tag") ||
      f.startsWith("Flagged instruction") ||
      f.startsWith("Detected mixed-script") ||
      f.startsWith("Removed ")
  );

  return {
    cleanedText,
    verdict: hasTargetingSignals ? "warning" : "clean",
    flags,
  };
}

/**
 * Neutralizes spreadsheet formula injection for CSV exports (ported from test_tracker_notes_csv_safe.py).
 */
export function csvSafeCell(value: unknown): string {
  const raw = value == null ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}
