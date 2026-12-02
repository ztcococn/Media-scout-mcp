/**
 * D1Database adapter backed by Node 24 built-in `node:sqlite` (DatabaseSync)
 * for local / Docker standalone deployments.
 */
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { SQLInputValue } from "node:sqlite";
import { DatabaseSync } from "node:sqlite";

function toSqlValue(value: unknown): SQLInputValue {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
    return value;
  }
  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }
  if (value instanceof Uint8Array) {
    return value;
  }
  return JSON.stringify(value);
}

function toPlainRecord(row: unknown): Record<string, unknown> {
  if (typeof row !== "object" || row === null) {
    return {};
  }
  return { ...row };
}

function normalizePositionalSql(
  sql: string,
  params: readonly SQLInputValue[]
): { sql: string; params: SQLInputValue[] } {
  if (!/\?\d+/.test(sql)) {
    return { sql, params: [...params] };
  }
  const remapped: SQLInputValue[] = [];
  let inSingleQuote = false;
  let out = "";
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i] ?? "";
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'";
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }
    if (!inSingleQuote && ch === "?") {
      let j = i + 1;
      while (j < sql.length) {
        const digit = sql[j] ?? "";
        if (digit >= "0" && digit <= "9") {
          j += 1;
        } else {
          break;
        }
      }
      if (j > i + 1) {
        const idx = Number.parseInt(sql.slice(i + 1, j), 10) - 1;
        out += "?";
        remapped.push(params[idx] ?? null);
        i = j - 1;
        continue;
      }
    }
    out += ch;
  }
  return { sql: out, params: remapped };
}

class SqliteD1PreparedStatement implements D1PreparedStatement {
  private readonly db: DatabaseSync;
  private readonly sql: string;
  private readonly params: SQLInputValue[];

  constructor(db: DatabaseSync, sql: string, params: SQLInputValue[] = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }

  bind(...values: unknown[]): D1PreparedStatement {
    return new SqliteD1PreparedStatement(this.db, this.sql, values.map(toSqlValue));
  }

  first<T = unknown>(colName?: string): Promise<T | null> {
    const norm = normalizePositionalSql(this.sql, this.params);
    const stmt = this.db.prepare(norm.sql);
    const raw = stmt.get(...norm.params);
    if (!raw) {
      return Promise.resolve(null);
    }
    const row = toPlainRecord(raw);
    if (colName) {
      const value: unknown = row[colName] ?? null;
      return Promise.resolve(value as T | null);
    }
    const value: unknown = row;
    return Promise.resolve(value as T);
  }

  all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const started = performance.now();
    const norm = normalizePositionalSql(this.sql, this.params);
    const stmt = this.db.prepare(norm.sql);
    const rows = stmt.all(...norm.params).map(toPlainRecord);
    const results: unknown = rows;
    return Promise.resolve({
      results: results as T[],
      success: true,
      meta: {
        duration: performance.now() - started,
        size_after: 0,
        rows_read: rows.length,
        rows_written: 0,
        last_row_id: 0,
        changed_db: false,
        changes: 0
      }
    });
  }

  run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const started = performance.now();
    const norm = normalizePositionalSql(this.sql, this.params);
    const stmt = this.db.prepare(norm.sql);
    const info = stmt.run(...norm.params);
    const changes = Number(info.changes ?? 0);
    return Promise.resolve({
      results: [],
      success: true,
      meta: {
        duration: performance.now() - started,
        size_after: 0,
        rows_read: 0,
        rows_written: changes,
        last_row_id: Number(info.lastInsertRowid ?? 0),
        changed_db: changes > 0,
        changes
      }
    });
  }

  raw<T = unknown[]>(options: { columnNames: true }): Promise<[string[], ...T[]]>;
  raw<T = unknown[]>(options?: { columnNames?: false }): Promise<T[]>;
  raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[] | [string[], ...T[]]> {
    const norm = normalizePositionalSql(this.sql, this.params);
    const stmt = this.db.prepare(norm.sql);
    const rows = stmt.all(...norm.params).map(toPlainRecord);
    const firstRow = rows[0];
    const columns = firstRow ? Object.keys(firstRow) : [];
    const matrix: unknown = rows.map((r) => columns.map((c) => r[c]));
    if (options?.columnNames) {
      return Promise.resolve([columns, ...(matrix as T[])]);
    }
    return Promise.resolve(matrix as T[]);
  }
}

export class SqliteD1Database implements D1Database {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ":memory:") {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA busy_timeout = 5000;");
  }

  applyMigrations(migrationsDir: string): void {
    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of files) {
      const sql = readFileSync(join(migrationsDir, file), "utf8");
      this.db.exec(sql);
    }
  }

  prepare(query: string): D1PreparedStatement {
    return new SqliteD1PreparedStatement(this.db, query);
  }

  async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    const results: D1Result<T>[] = [];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const stmt of statements) {
        results.push(await stmt.run<T>());
      }
      this.db.exec("COMMIT");
      return results;
    } catch (err: unknown) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  dump(): Promise<ArrayBuffer> {
    return Promise.resolve(new ArrayBuffer(0));
  }

  exec(query: string): Promise<D1ExecResult> {
    this.db.exec(query);
    return Promise.resolve({ count: 0, duration: 0 });
  }

  withSession(_constraintOrBookmark?: string): D1DatabaseSession {
    throw new Error("withSession is not supported in SqliteD1Database");
  }

  close(): void {
    this.db.close();
  }
}
