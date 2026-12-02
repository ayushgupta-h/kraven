export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT PRIMARY KEY,
  provider_order TEXT NOT NULL DEFAULT 'groq,openrouter,gemini',
  encrypted_groq_key TEXT DEFAULT '',
  encrypted_openrouter_key TEXT DEFAULT '',
  encrypted_gemini_key TEXT DEFAULT '',
  encrypted_firecrawl_key TEXT DEFAULT '',
  groq_model TEXT NOT NULL DEFAULT 'qwen/qwen3.8-27b',
  openrouter_model TEXT NOT NULL DEFAULT 'nvidia/nemotron-3.5-lightning:free',
  gemini_model TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS candidate_profiles (
  user_id TEXT PRIMARY KEY,
  headline TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  location TEXT DEFAULT '',
  academic_year TEXT DEFAULT '',
  graduation_date TEXT DEFAULT '',
  gpa TEXT DEFAULT '',
  degree TEXT DEFAULT '',
  institution TEXT DEFAULT '',
  major TEXT DEFAULT '',
  github_url TEXT DEFAULT '',
  linkedin_url TEXT DEFAULT '',
  portfolio_url TEXT DEFAULT '',
  work_authorization_json TEXT NOT NULL DEFAULT '{}',
  languages_json TEXT NOT NULL DEFAULT '[]',
  education_json TEXT NOT NULL DEFAULT '[]',
  projects_json TEXT NOT NULL DEFAULT '[]',
  experience_json TEXT NOT NULL DEFAULT '[]',
  skills_json TEXT NOT NULL DEFAULT '[]',
  target_domains_json TEXT NOT NULL DEFAULT '[]',
  target_regions_json TEXT NOT NULL DEFAULT '[]',
  preferred_work_modes_json TEXT NOT NULL DEFAULT '[]',
  dealbreakers_json TEXT NOT NULL DEFAULT '[]',
  resume_filename TEXT DEFAULT '',
  resume_raw_text TEXT DEFAULT '',
  recommended_roles_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS internships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  opportunity_type TEXT NOT NULL DEFAULT 'internship',
  canonical_key TEXT NOT NULL,
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_url TEXT NOT NULL,
  apply_url TEXT NOT NULL,
  domain_tags_json TEXT NOT NULL DEFAULT '[]',
  work_mode TEXT NOT NULL DEFAULT 'onsite',
  region TEXT NOT NULL DEFAULT 'Global',
  location TEXT NOT NULL DEFAULT 'Not specified',
  is_paid TEXT NOT NULL DEFAULT 'unspecified',
  stipend_min REAL,
  stipend_max REAL,
  stipend_currency TEXT DEFAULT '',
  stipend_text TEXT DEFAULT '',
  duration TEXT DEFAULT '',
  required_skills_json TEXT NOT NULL DEFAULT '[]',
  experience_level TEXT NOT NULL DEFAULT 'Student / Undergrad',
  eligibility_notes TEXT DEFAULT '',
  academic_requirement TEXT DEFAULT '',
  deadline TEXT,
  is_accepting_applications INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active',
  unreachable_attempts INTEGER NOT NULL DEFAULT 0,
  first_unreachable_at TEXT,
  last_checked_at TEXT,
  guard_verdict TEXT NOT NULL DEFAULT 'clean',
  guard_flags_json TEXT NOT NULL DEFAULT '[]',
  cleaned_description TEXT NOT NULL DEFAULT '',
  contact_email TEXT DEFAULT '',
  discovered_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, canonical_key),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_internships_user_status ON internships(user_id, status);

CREATE TABLE IF NOT EXISTS discovery_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  opportunity_type TEXT NOT NULL DEFAULT 'internship',
  query TEXT NOT NULL DEFAULT '',
  domains_json TEXT NOT NULL DEFAULT '[]',
  regions_json TEXT NOT NULL DEFAULT '[]',
  sources_json TEXT NOT NULL DEFAULT '[]',
  custom_urls_json TEXT NOT NULL DEFAULT '[]',
  total_found INTEGER NOT NULL DEFAULT 0,
  new_added INTEGER NOT NULL DEFAULT 0,
  duplicates_skipped INTEGER NOT NULL DEFAULT 0,
  expired_flagged INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'running',
  error TEXT DEFAULT '',
  started_at TEXT NOT NULL,
  completed_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS background_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  progress INTEGER NOT NULL DEFAULT 0,
  stage_message TEXT NOT NULL DEFAULT 'Queued',
  payload_json TEXT NOT NULL DEFAULT '{}',
  result_json TEXT,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_jobs_user ON background_jobs(user_id, created_at);

CREATE TABLE IF NOT EXISTS match_evaluations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  internship_id TEXT NOT NULL,
  overall_score REAL NOT NULL,
  fit_band TEXT NOT NULL,
  technical_score REAL NOT NULL,
  eligibility_score REAL NOT NULL,
  domain_score REAL NOT NULL,
  logistics_score REAL NOT NULL,
  eligibility_gate TEXT NOT NULL DEFAULT 'PASS',
  eligibility_reason TEXT NOT NULL DEFAULT '',
  language_gate TEXT NOT NULL DEFAULT 'PASS',
  language_reason TEXT NOT NULL DEFAULT '',
  deadline_gate TEXT NOT NULL DEFAULT 'PASS',
  matching_skills_json TEXT NOT NULL DEFAULT '[]',
  missing_skills_json TEXT NOT NULL DEFAULT '[]',
  strengths_json TEXT NOT NULL DEFAULT '[]',
  gaps_json TEXT NOT NULL DEFAULT '[]',
  explanation TEXT NOT NULL DEFAULT '',
  ai_provider TEXT NOT NULL DEFAULT 'deterministic',
  evaluated_at TEXT NOT NULL,
  UNIQUE(user_id, internship_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (internship_id) REFERENCES internships(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  internship_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'saved',
  applied_at TEXT,
  deadline TEXT,
  next_interview_at TEXT,
  notes TEXT NOT NULL DEFAULT '',
  follow_up_count INTEGER NOT NULL DEFAULT 0,
  last_activity_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, internship_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (internship_id) REFERENCES internships(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS application_events (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS generated_documents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  internship_id TEXT NOT NULL,
  doc_type TEXT NOT NULL,
  title TEXT NOT NULL,
  content_md TEXT NOT NULL,
  ats_score REAL,
  ats_report_json TEXT,
  ai_provider TEXT NOT NULL DEFAULT 'deterministic',
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (internship_id) REFERENCES internships(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS interview_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  internship_id TEXT NOT NULL,
  role_title TEXT NOT NULL,
  company TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'Technical',
  questions_json TEXT NOT NULL DEFAULT '[]',
  messages_json TEXT NOT NULL DEFAULT '[]',
  feedback_json TEXT,
  overall_rating REAL,
  status TEXT NOT NULL DEFAULT 'active',
  ai_provider TEXT NOT NULL DEFAULT 'deterministic',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (internship_id) REFERENCES internships(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS skill_gap_snapshots (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  opportunity_type TEXT NOT NULL DEFAULT 'internship',
  analyzed_count INTEGER NOT NULL DEFAULT 0,
  excluded_vetoed_count INTEGER NOT NULL DEFAULT 0,
  missing_skills_json TEXT NOT NULL DEFAULT '[]',
  roadmap_json TEXT NOT NULL DEFAULT '[]',
  recommended_projects_json TEXT NOT NULL DEFAULT '[]',
  ai_provider TEXT NOT NULL DEFAULT 'deterministic',
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ai_call_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  task_type TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL,
  latency_ms INTEGER NOT NULL,
  fallback_from TEXT DEFAULT '',
  error TEXT DEFAULT '',
  created_at TEXT NOT NULL
);
`;
