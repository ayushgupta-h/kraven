import crypto from "node:crypto";

const COMPANY_MAX = 40;
const TITLE_MAX = 60;
const HASH_LEN = 6;

const LATIN_FOLDS: Record<string, string> = {
  æ: "ae",
  Æ: "AE",
  œ: "oe",
  Œ: "OE",
  ø: "o",
  Ø: "O",
  ß: "ss",
  ð: "d",
  Ð: "D",
  þ: "th",
  Þ: "TH",
  ł: "l",
  Ł: "L",
  đ: "d",
  Đ: "D",
  ı: "i",
  İ: "I",
  ŋ: "n",
  Ŋ: "N",
  ĸ: "q",
};

function foldToAscii(input: string): string {
  let out = "";
  for (const ch of input) {
    out += LATIN_FOLDS[ch] ?? ch;
  }
  return out
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x00-\x7F]/g, "");
}

function slugifyHalf(input: string, maxLen: number): { slug: string; wasTruncated: boolean; droppedNonAscii: boolean } {
  const originalLetters = (input.match(/\p{L}/gu) ?? []).length;
  const ascii = foldToAscii(input).toLowerCase();
  const asciiLetters = (ascii.match(/[a-z]/g) ?? []).length;
  const droppedNonAscii = originalLetters > 0 && asciiLetters < originalLetters;

  const fullSlug = ascii.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (fullSlug.length <= maxLen) {
    return { slug: fullSlug, wasTruncated: false, droppedNonAscii };
  }
  const truncated = fullSlug.slice(0, maxLen).replace(/-+$/g, "");
  return { slug: truncated, wasTruncated: true, droppedNonAscii };
}

function extractUrlFallbackId(url?: string): string {
  if (!url) return "";
  const m = url.match(/(\d{6,})/);
  if (m) return m[1];
  return crypto.createHash("sha256").update(url.trim()).digest("hex").slice(0, 8);
}

/**
 * Deterministic canonical deduplication key ported from ai-job-search/tools/job_key.py.
 * Prevents duplicate postings across discovery runs and avoids filesystem/CSV-unsafe tokens.
 */
export function makeCanonicalJobKey(company: string, title: string, url?: string): string {
  const c = slugifyHalf(company || "unknown", COMPANY_MAX);
  const t = slugifyHalf(title || "internship", TITLE_MAX);

  const companySlug = c.slug || "company";
  let titleSlug = t.slug;

  const needsHash =
    c.wasTruncated || t.wasTruncated || c.droppedNonAscii || t.droppedNonAscii || !titleSlug;

  if (!titleSlug) {
    titleSlug = extractUrlFallbackId(url) || "role";
  }

  const base = `${companySlug}_${titleSlug}`;
  if (!needsHash) {
    return base;
  }

  const hashInput = `${(company || "").trim().toLowerCase()}|${(title || "").trim().toLowerCase()}`;
  const disambiguator = crypto
    .createHash("sha256")
    .update(hashInput, "utf8")
    .digest("hex")
    .slice(0, HASH_LEN);

  return `${base}-${disambiguator}`;
}
