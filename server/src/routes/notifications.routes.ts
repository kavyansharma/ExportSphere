import { Router } from 'express';
import { getDb } from '../db/index.js';
import {
  getUnreadNotificationCount,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notifications.service.js';
import { parsePositiveId } from '../utils/helpers.js';

const router = Router();

// All routes here are mounted behind requireAuth in app.ts and strictly filter by req.user.id.

router.get('/', async (req, res, next) => {
  try {
    const db = getDb();
    const userId = req.user!.id;
    const unreadOnly = String(req.query.unread_only || '') === 'true';
    const limit = Number(req.query.limit || 30);

    const [items, unreadCount] = await Promise.all([
      listUserNotifications(db, userId, { limit, unreadOnly }),
      getUnreadNotificationCount(db, userId),
    ]);

    res.json({
      items: items.map((n) => ({
        ...n,
        is_read: Number(n.is_read) === 1,
      })),
      unreadCount,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/unread-count', async (req, res, next) => {
  try {
    const db = getDb();
    const unreadCount = await getUnreadNotificationCount(db, req.user!.id);
    res.json({ unreadCount });
  } catch (err) {
    next(err);
  }
});

router.patch('/read-all', async (req, res, next) => {
  try {
    const db = getDb();
    const updated = await markAllNotificationsRead(db, req.user!.id);
    res.json({ updated, unreadCount: 0 });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', async (req, res, next) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    const db = getDb();
    const updated = await markNotificationRead(db, req.user!.id, id);
    if (!updated) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    const unreadCount = await getUnreadNotificationCount(db, req.user!.id);
    res.json({
      notification: { ...updated, is_read: Number(updated.is_read) === 1 },
      unreadCount,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
