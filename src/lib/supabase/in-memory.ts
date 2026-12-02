type Row = Record<string, unknown>;

const UNIQUE_CONSTRAINTS: Record<string, string[]> = {
  kraven_settings: ["user_id"],
  kraven_profiles: ["user_id"],
  kraven_internships: ["user_id", "canonical_key"],
  kraven_match_evaluations: ["user_id", "internship_id"],
  kraven_applications: ["user_id", "internship_id"],
};

const ON_CONFLICT_CONSTRAINTS: Record<string, string[][]> = {
  kraven_settings: [["user_id"]],
  kraven_profiles: [["user_id"]],
  kraven_internships: [["id"], ["user_id", "canonical_key"]],
  kraven_match_evaluations: [["id"], ["user_id", "internship_id"]],
  kraven_applications: [["id"], ["user_id", "internship_id"]],
};

const TABLE_DEFAULTS: Record<string, Record<string, unknown>> = {
  kraven_settings: {
    provider_order: "groq,openrouter,gemini",
    encrypted_groq_key: "",
    encrypted_openrouter_key: "",
    encrypted_gemini_key: "",
    encrypted_firecrawl_key: "",
    groq_model: "qwen/qwen3.8-27b",
    openrouter_model: "nvidia/nemotron-3.5-lightning:free",
    gemini_model: "gemini-2.5-flash",
  },
  kraven_profiles: {
    headline: "",
    phone: "",
    location: "",
    academic_year: "",
    graduation_date: "",
    gpa: "",
    degree: "",
    institution: "",
    major: "",
    github_url: "",
    linkedin_url: "",
    portfolio_url: "",
    work_authorization_json: "{}",
    languages_json: "[]",
    education_json: "[]",
    projects_json: "[]",
    experience_json: "[]",
    skills_json: "[]",
    target_domains_json: "[]",
    target_regions_json: "[]",
    preferred_work_modes_json: "[]",
    dealbreakers_json: "[]",
    resume_filename: "",
    resume_raw_text: "",
    recommended_roles_json: "[]",
  },
  kraven_internships: {
    opportunity_type: "internship",
    domain_tags_json: "[]",
    work_mode: "onsite",
    region: "Global",
    location: "Not specified",
    is_paid: "unspecified",
    stipend_min: null,
    stipend_max: null,
    stipend_currency: "",
    stipend_text: "",
    duration: "",
    required_skills_json: "[]",
    experience_level: "Student / Undergrad",
    eligibility_notes: "",
    academic_requirement: "",
    deadline: null,
    is_accepting_applications: 1,
    status: "active",
    unreachable_attempts: 0,
    first_unreachable_at: null,
    last_checked_at: null,
    guard_verdict: "clean",
    guard_flags_json: "[]",
    cleaned_description: "",
    contact_email: "",
  },
  kraven_jobs: {
    status: "queued",
    progress: 0,
    stage_message: "Queued",
    payload_json: "{}",
    result_json: null,
    error: null,
    attempts: 0,
    completed_at: null,
  },
};

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

class InMemoryQueryBuilder implements PromiseLike<{ data: unknown; error: { message: string } | null }> {
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private payload: Row[] = [];
  private updatePatch: Row = {};
  private onConflictCols: string[] = [];
  private returnData = false;
  private selectCols: string[] | null = null;
  private singleMode: "none" | "single" | "maybeSingle" = "none";
  private filters: Array<(row: Row) => boolean> = [];
  private orderBy: { col: string; ascending: boolean } | null = null;
  private limitCount: number | null = null;

  constructor(private readonly store: Map<string, Row[]>, private readonly table: string) {}

  private rows(): Row[] {
    let arr = this.store.get(this.table);
    if (!arr) {
      arr = [];
      this.store.set(this.table, arr);
    }
    return arr;
  }

  select(cols = "*") {
    this.returnData = true;
    const trimmed = cols.trim();
    if (trimmed && trimmed !== "*") {
      this.selectCols = trimmed
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
    } else {
      this.selectCols = null;
    }
    return this;
  }

  insert(values: Row | Row[]) {
    this.op = "insert";
    this.payload = Array.isArray(values) ? values : [values];
    return this;
  }

  upsert(values: Row | Row[], opts?: { onConflict?: string }) {
    this.op = "upsert";
    this.payload = Array.isArray(values) ? values : [values];
    this.onConflictCols = (opts?.onConflict || "id")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return this;
  }

  update(patch: Row) {
    this.op = "update";
    this.updatePatch = patch;
    return this;
  }

  delete() {
    this.op = "delete";
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push((r) => r[col] === val);
    return this;
  }

  neq(col: string, val: unknown) {
    this.filters.push((r) => r[col] !== val);
    return this;
  }

  in(col: string, vals: unknown[]) {
    const set = new Set(vals);
    this.filters.push((r) => set.has(r[col]));
    return this;
  }

  is(col: string, val: null) {
    this.filters.push((r) => (r[col] ?? null) === val);
    return this;
  }

  gte(col: string, val: number | string) {
    this.filters.push((r) => {
      const cur = r[col];
      if (cur === null || cur === undefined) return false;
      return (cur as number | string) >= val;
    });
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy = { col, ascending: opts?.ascending ?? true };
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  single() {
    this.singleMode = "single";
    this.returnData = true;
    return this;
  }

  maybeSingle() {
    this.singleMode = "maybeSingle";
    this.returnData = true;
    return this;
  }

  private projectRow(row: Row): Row {
    if (!this.selectCols) return clone(row);
    const projected: Row = {};
    for (const col of this.selectCols) {
      if (col in row) projected[col] = clone(row[col]);
    }
    return projected;
  }

  private applyFiltersAndSort(input: Row[]): Row[] {
    let out = input.filter((r) => this.filters.every((fn) => fn(r)));
    if (this.orderBy) {
      const { col, ascending } = this.orderBy;
      out = [...out].sort((a, b) => {
        const av = String(a[col] ?? "");
        const bv = String(b[col] ?? "");
        return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
      });
    }
    if (this.limitCount !== null) {
      out = out.slice(0, this.limitCount);
    }
    return out.map((r) => this.projectRow(r));
  }

  private execute(): { data: unknown; error: { message: string } | null } {
    try {
      const tableRows = this.rows();
      const defaults = TABLE_DEFAULTS[this.table] || {};

      if (this.op === "select") {
        const matched = this.applyFiltersAndSort(tableRows);
        if (this.singleMode === "maybeSingle") {
          return { data: matched[0] ?? null, error: null };
        }
        if (this.singleMode === "single") {
          if (!matched[0]) return { data: null, error: { message: "Row not found" } };
          return { data: matched[0], error: null };
        }
        return { data: matched, error: null };
      }

      if (this.op === "insert") {
        const inserted: Row[] = [];
        for (const item of this.payload) {
          const row = { ...clone(defaults), ...clone(item) };
          const pkCols = UNIQUE_CONSTRAINTS[this.table];
          if (pkCols && tableRows.some((r) => pkCols.every((c) => r[c] === row[c]))) {
            return { data: null, error: { message: `Duplicate key violation on ${this.table}` } };
          }
          if (row.id !== undefined && tableRows.some((r) => r.id === row.id)) {
            return { data: null, error: { message: `Duplicate id on ${this.table}` } };
          }
          tableRows.push(row);
          inserted.push(this.projectRow(row));
        }
        if (!this.returnData) return { data: null, error: null };
        return {
          data: this.singleMode !== "none" ? inserted[0] ?? null : inserted,
          error: null,
        };
      }

      if (this.op === "upsert") {
        const resultRows: Row[] = [];
        const conflictSets =
          this.onConflictCols.length > 0
            ? [this.onConflictCols]
            : ON_CONFLICT_CONSTRAINTS[this.table] || [["id"]];

        for (const item of this.payload) {
          const row = { ...clone(defaults), ...clone(item) };
          const idx = tableRows.findIndex((existing) =>
            conflictSets.some((cols) => cols.every((c) => existing[c] !== undefined && existing[c] === row[c]))
          );
          if (idx >= 0) {
            const merged = { ...tableRows[idx], ...clone(item) };
            tableRows[idx] = merged;
            resultRows.push(this.projectRow(merged));
          } else {
            tableRows.push(row);
            resultRows.push(this.projectRow(row));
          }
        }
        if (!this.returnData) return { data: null, error: null };
        return {
          data: this.singleMode !== "none" ? resultRows[0] ?? null : resultRows,
          error: null,
        };
      }

      if (this.op === "update") {
        const updated: Row[] = [];
        for (let i = 0; i < tableRows.length; i++) {
          if (this.filters.every((fn) => fn(tableRows[i]))) {
            tableRows[i] = { ...tableRows[i], ...clone(this.updatePatch) };
            updated.push(this.projectRow(tableRows[i]));
          }
        }
        if (!this.returnData) return { data: null, error: null };
        return {
          data: this.singleMode !== "none" ? updated[0] ?? null : updated,
          error: null,
        };
      }

      if (this.op === "delete") {
        const remaining = tableRows.filter((r) => !this.filters.every((fn) => fn(r)));
        this.store.set(this.table, remaining);
        return { data: null, error: null };
      }

      return { data: null, error: null };
    } catch (err) {
      return { data: null, error: { message: err instanceof Error ? err.message : String(err) } };
    }
  }

  then<TResult1 = { data: unknown; error: { message: string } | null }, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: unknown; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

export class InMemorySupabaseClient {
  private readonly store = new Map<string, Row[]>();

  from(table: string) {
    return new InMemoryQueryBuilder(this.store, table);
  }

  reset() {
    this.store.clear();
  }
}

const globalForInMemory = globalThis as unknown as {
  __kravenInMemoryDb?: InMemorySupabaseClient;
};

export function getInMemorySupabase(): InMemorySupabaseClient {
  if (!globalForInMemory.__kravenInMemoryDb) {
    globalForInMemory.__kravenInMemoryDb = new InMemorySupabaseClient();
  }
  return globalForInMemory.__kravenInMemoryDb;
}

export function resetInMemorySupabase(): void {
  if (globalForInMemory.__kravenInMemoryDb) {
    globalForInMemory.__kravenInMemoryDb.reset();
  }
}
