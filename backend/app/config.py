import os
from pathlib import Path
from dotenv import load_dotenv

# Load root .env.local for local dev when running uvicorn directly from backend/ or repo root.
_ROOT_DIR = Path(__file__).resolve().parents[2]
for env_file in (_ROOT_DIR / "backend" / ".env", _ROOT_DIR / ".env.local", _ROOT_DIR / ".env"):
    if env_file.exists():
        load_dotenv(env_file, override=False)


def get_supabase_config() -> tuple[str, str]:
    url = os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL") or ""
    key = (
        os.getenv("SUPABASE_PUBLISHABLE_KEY")
        or os.getenv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")
        or os.getenv("SUPABASE_ANON_KEY")
        or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY")
        or ""
    )
    if not url or not key:
        raise RuntimeError(
            "Missing SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY environment variable."
        )
    return url.rstrip("/"), key


def is_in_memory_test_db() -> bool:
    return os.getenv("DATABASE_PATH") == ":memory:"


def get_allowed_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS", "")
    defaults = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "https://kraven-theta.vercel.app",
    ]
    if not raw.strip():
        return defaults
    extra = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    seen: list[str] = []
    for item in [*defaults, *extra]:
        if item not in seen:
            seen.append(item)
    return seen
