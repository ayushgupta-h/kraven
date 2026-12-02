type LogLevel = "info" | "warn" | "error";

const SECRET_PATTERNS = [
  /(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi,
  /\b(gsk_[A-Za-z0-9]{10,})\b/g,
  /\b(sk-or-v1-[A-Za-z0-9]{10,})\b/g,
  /\b(fc-[A-Za-z0-9]{10,})\b/g,
  /\b(AQ\.[A-Za-z0-9_\-]{10,})\b/g,
  /\b(AIza[A-Za-z0-9_\-]{10,})\b/g,
  /([?&]key=)[^&\s"']+/gi,
];

export function redactSecrets(input: string): string {
  let out = input;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, (_match, prefix) => {
      if (typeof prefix === "string" && (prefix.toLowerCase().startsWith("bearer") || prefix.includes("key="))) {
        return `${prefix}[REDACTED]`;
      }
      return "[REDACTED]";
    });
  }
  return out;
}

function sanitizeValue(value: unknown): unknown {
  if (typeof value === "string") return redactSecrets(value);
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactSecrets(value.message),
    };
  }
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (/key|secret|password|token|authorization/i.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitizeValue(v);
      }
    }
    return out;
  }
  return value;
}

export function logEvent(level: LogLevel, event: string, meta?: Record<string, unknown>): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(meta ? (sanitizeValue(meta) as Record<string, unknown>) : {}),
  };
  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
}
