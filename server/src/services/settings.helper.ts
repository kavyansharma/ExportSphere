import { config } from '../config.js';
import type { DbClient } from '../db/index.js';

export async function getAllSettings(
  db: DbClient,
  ownerId: number
): Promise<Record<string, string>> {
  const rows = await db.query<{ key: string; value: string }>(
    'SELECT key, value FROM exporter_settings WHERE owner_id = ?',
    [ownerId]
  );
  const map: Record<string, string> = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

export async function getSetting(
  db: DbClient,
  ownerId: number,
  key: string,
  fallback = ''
): Promise<string> {
  const row = await db.get<{ value: string }>(
    'SELECT value FROM exporter_settings WHERE owner_id = ? AND key = ?',
    [ownerId, key]
  );
  return row ? row.value : fallback;
}

export async function setSetting(
  db: DbClient,
  ownerId: number,
  key: string,
  value: string
): Promise<void> {
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO exporter_settings (owner_id, key, value, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(owner_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [ownerId, key, value, now]
  );
}

export async function getGeminiModel(db: DbClient, ownerId: number): Promise<string> {
  return (await getSetting(db, ownerId, 'gemini_model')) || config.gemini.defaultModel;
}
