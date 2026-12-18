import fs from 'node:fs';
import { createRequire } from 'node:module';
import { Pool } from 'pg';
import { config, DATA_DIR, SQLITE_PATH, UPLOADS_DIR } from '../config.js';

export type DbDialect = 'sqlite' | 'postgres';

export interface RunResult {
  changes: number;
  lastInsertRowid: number | null;
}

export interface DbClient {
  dialect: DbDialect;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  run(sql: string, params?: unknown[]): Promise<RunResult>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

// All SQL queries in this project are written using SQLite-style "?" placeholders.
// When PostgreSQL is enabled via DATABASE_URL, this helper rewrites "?" to "$1, $2, ..."
// while skipping any "?" characters inside quoted strings.
function convertPlaceholdersToPg(sql: string): string {
  let index = 0;
  let inSingle = false;
  let inDouble = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      out += ch;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      out += ch;
    } else if (ch === '?' && !inSingle && !inDouble) {
      index += 1;
      out += `$${index}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function createSqliteClient(): DbClient {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  // Node 22.5+/24 built-in SQLite (no native compilation required on Windows)
  const require = createRequire(import.meta.url);
  const { DatabaseSync } = require('node:sqlite') as {
    DatabaseSync: new (path: string) => {
      exec(sql: string): void;
      prepare(sql: string): {
        all(...params: unknown[]): unknown[];
        get(...params: unknown[]): unknown;
        run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
      };
      close(): void;
    };
  };

  const sqlite = new DatabaseSync(SQLITE_PATH);
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec('PRAGMA foreign_keys = ON;');

  return {
    dialect: 'sqlite',
    async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      const stmt = sqlite.prepare(sql);
      return stmt.all(...params) as T[];
    },
    async get<T>(sql: string, params: unknown[] = []): Promise<T | undefined> {
      const stmt = sqlite.prepare(sql);
      const row = stmt.get(...params);
      return row as T | undefined;
    },
    async run(sql: string, params: unknown[] = []): Promise<RunResult> {
      const stmt = sqlite.prepare(sql);
      const res = stmt.run(...params);
      return {
        changes: Number(res.changes ?? 0),
        lastInsertRowid: res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : null,
      };
    },
    async exec(sql: string): Promise<void> {
      sqlite.exec(sql);
    },
    async close(): Promise<void> {
      sqlite.close();
    },
  };
}

function createPostgresClient(connectionString: string): DbClient {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  const pool = new Pool({ connectionString });

  return {
    dialect: 'postgres',
    async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      const pgSql = convertPlaceholdersToPg(sql);
      const res = await pool.query(pgSql, params);
      return res.rows as T[];
    },
    async get<T>(sql: string, params: unknown[] = []): Promise<T | undefined> {
      const pgSql = convertPlaceholdersToPg(sql);
      const res = await pool.query(pgSql, params);
      return res.rows[0] as T | undefined;
    },
    async run(sql: string, params: unknown[] = []): Promise<RunResult> {
      let pgSql = convertPlaceholdersToPg(sql).trim();
      const isInsert = /^insert\s+into\s+/i.test(pgSql);
      const hasReturning = /\breturning\b/i.test(pgSql);
      if (isInsert && !hasReturning) {
        // Attempt RETURNING id for tables with serial primary keys
        pgSql = pgSql.replace(/;$/, '') + ' RETURNING id';
        try {
          const res = await pool.query(pgSql, params);
          return {
            changes: res.rowCount ?? 0,
            lastInsertRowid: res.rows[0]?.id !== undefined ? Number(res.rows[0].id) : null,
          };
        } catch {
          // Fallback for tables without an id column (e.g. app_settings)
          const fallbackRes = await pool.query(convertPlaceholdersToPg(sql), params);
          return {
            changes: fallbackRes.rowCount ?? 0,
            lastInsertRowid: null,
          };
        }
      }
      const res = await pool.query(pgSql, params);
      return {
        changes: res.rowCount ?? 0,
        lastInsertRowid: res.rows[0]?.id !== undefined ? Number(res.rows[0].id) : null,
      };
    },
    async exec(sql: string): Promise<void> {
      await pool.query(sql);
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

let dbInstance: DbClient | null = null;

// Initializes a single shared database connection at startup.
// Uses PostgreSQL if DATABASE_URL is set, otherwise falls back to local SQLite.
export async function initDb(): Promise<DbClient> {
  if (dbInstance) return dbInstance;
  if (config.databaseUrl) {
    const pgClient = createPostgresClient(config.databaseUrl);
    await pgClient.get('SELECT 1 AS ok');
    dbInstance = pgClient;
    console.log('[db] Connected to PostgreSQL via DATABASE_URL');
  } else {
    dbInstance = createSqliteClient();
    console.log(`[db] Using local SQLite database at ${SQLITE_PATH}`);
  }
  return dbInstance;
}

export function getDb(): DbClient {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initDb() first.');
  }
  return dbInstance;
}
