import type { DbClient } from '../db/index.js';
import type { NotificationRow } from '../types.js';

export interface CreateNotificationInput {
  userId: number;
  type: string;
  title: string;
  message: string;
  linkPath?: string;
  entityType?: string;
  entityId?: number | null;
}

/**
 * Inserts a new in-app notification for a single recipient (Buyer or Exporter).
 */
export async function createNotification(
  db: DbClient,
  input: CreateNotificationInput
): Promise<number | null> {
  const now = new Date().toISOString();
  const res = await db.run(
    `INSERT INTO notifications (
      user_id, type, title, message, link_path, entity_type, entity_id, is_read, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [
      input.userId,
      input.type,
      input.title.slice(0, 160),
      input.message.slice(0, 600),
      input.linkPath || '',
      input.entityType || '',
      input.entityId ?? null,
      now,
    ]
  );
  return res.lastInsertRowid;
}

export async function getUnreadNotificationCount(db: DbClient, userId: number): Promise<number> {
  const row = await db.get<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0',
    [userId]
  );
  return Number(row?.cnt ?? 0);
}

export async function listUserNotifications(
  db: DbClient,
  userId: number,
  opts: { limit?: number; unreadOnly?: boolean } = {}
): Promise<NotificationRow[]> {
  const limit = Math.max(1, Math.min(100, Number(opts.limit || 30)));
  const where = opts.unreadOnly ? 'WHERE user_id = ? AND is_read = 0' : 'WHERE user_id = ?';
  return db.query<NotificationRow>(
    `SELECT * FROM notifications ${where} ORDER BY created_at DESC, id DESC LIMIT ?`,
    [userId, limit]
  );
}

export async function markNotificationRead(
  db: DbClient,
  userId: number,
  notificationId: number
): Promise<NotificationRow | null> {
  const now = new Date().toISOString();
  const res = await db.run(
    `UPDATE notifications
     SET is_read = 1, read_at = COALESCE(read_at, ?)
     WHERE id = ? AND user_id = ?`,
    [now, notificationId, userId]
  );
  if (res.changes === 0) return null;
  const row = await db.get<NotificationRow>(
    'SELECT * FROM notifications WHERE id = ? AND user_id = ?',
    [notificationId, userId]
  );
  return row || null;
}

export async function markAllNotificationsRead(db: DbClient, userId: number): Promise<number> {
  const now = new Date().toISOString();
  const res = await db.run(
    'UPDATE notifications SET is_read = 1, read_at = ? WHERE user_id = ? AND is_read = 0',
    [now, userId]
  );
  return res.changes;
}
