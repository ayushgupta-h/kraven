import fs from "node:fs";
import path from "node:path";
import { SCHEMA_SQL } from "./schema";

export interface SqlStatement {
  all: (...params: unknown[]) => unknown[];
  get: (...params: unknown[]) => unknown;
  run: (...params: unknown[]) => { changes: number | bigint; lastInsertRowid: number | bigint };
}

export interface DatabaseSyncLike {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqlStatement;
  close: () => void;
}

interface NodeSqliteModule {
  DatabaseSync: new (filename: string) => DatabaseSyncLike;
}

const globalForDb = globalThis as unknown as {
  __internopsDb?: DatabaseSyncLike;
  __internopsDbPath?: string;
};

function loadNodeSqlite(): NodeSqliteModule {
  // Use dynamic eval('require') so Next.js webpack never attempts to polyfill built-in node:sqlite.
  const req = eval("require") as NodeRequire;
  return req("node:sqlite") as NodeSqliteModule;
}

function normalizeRow<T>(row: unknown): T {
  if (!row || typeof row !== "object") return row as T;
  return Object.assign({}, row) as T;
}

function ensureColumn(
  db: DatabaseSyncLike,
  table: string,
  column: string,
  sqlDef: string
): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name?: string }>;
  const exists = cols.some((c) => c.name === column);
  if (!exists) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${sqlDef};`);
  }
}

export function getDb(): DatabaseSyncLike {
  const defaultPath = process.env.VERCEL ? "/tmp/internops.db" : "./data/internops.db";
  const configuredPath = process.env.DATABASE_PATH || defaultPath;
  const resolvedPath =
    configuredPath === ":memory:" ? ":memory:" : path.resolve(process.cwd(), configuredPath);

  if (globalForDb.__internopsDb && globalForDb.__internopsDbPath === resolvedPath) {
    return globalForDb.__internopsDb;
  }

  if (resolvedPath !== ":memory:") {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const { DatabaseSync } = loadNodeSqlite();
  const db = new DatabaseSync(resolvedPath);
  if (resolvedPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA_SQL);
  ensureColumn(db, "internships", "opportunity_type", "TEXT NOT NULL DEFAULT 'internship'");
  ensureColumn(db, "discovery_runs", "opportunity_type", "TEXT NOT NULL DEFAULT 'internship'");
  ensureColumn(db, "skill_gap_snapshots", "opportunity_type", "TEXT NOT NULL DEFAULT 'internship'");
  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_internships_user_type_status ON internships(user_id, opportunity_type, status);"
  );

  globalForDb.__internopsDb = db;
  globalForDb.__internopsDbPath = resolvedPath;
  return db;
}

export function resetDbForTests(): void {
  if (globalForDb.__internopsDb) {
    try {
      globalForDb.__internopsDb.close();
    } catch {
      // ignore close errors during test teardown
    }
    globalForDb.__internopsDb = undefined;
    globalForDb.__internopsDbPath = undefined;
  }
}

export function dbAll<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[] {
  const stmt = getDb().prepare(sql);
  return stmt.all(...params).map((r) => normalizeRow<T>(r));
}

export function dbGet<T = Record<string, unknown>>(
  sql: string,
  ...params: unknown[]
): T | undefined {
  const stmt = getDb().prepare(sql);
  const row = stmt.get(...params);
  return row ? normalizeRow<T>(row) : undefined;
}

export function dbRun(
  sql: string,
  ...params: unknown[]
): { changes: number | bigint; lastInsertRowid: number | bigint } {
  const stmt = getDb().prepare(sql);
  return stmt.run(...params);
}
