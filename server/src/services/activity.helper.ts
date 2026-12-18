import type { DbClient } from '../db/index.js';

/**
 * Records a short activity entry for a lead's timeline.
 * Best-effort: never throws to block the primary CRM write if logging fails.
 */
export async function logLeadActivity(
  db: DbClient,
  ownerId: number,
  leadId: number,
  type: string,
  summary: string
): Promise<void> {
  try {
    await db.run(
      `INSERT INTO lead_activities (lead_id, owner_id, type, summary, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [leadId, ownerId, type.slice(0, 60), summary.slice(0, 400), new Date().toISOString()]
    );
  } catch (err) {
    console.warn('[activity] Failed to record lead activity:', (err as Error)?.message);
  }
}
