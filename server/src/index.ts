import express from 'express';
import { config, isVercel } from './config.js';
import { getDb, initDb } from './db/index.js';
import { runMigrations } from './db/schema.js';
import { seedDatabase } from './db/seed.js';
import { purgeExpiredGooglePlacesResults } from './services/discoveryProviders.service.js';
import { createApp } from './app.js';

void express;

let initPromise: Promise<void> | null = null;

function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const db = await initDb();
      await runMigrations(db);
      await seedDatabase(db);

      // Enforce 24-hour TTL on cached Google Places results on startup / cold start
      const purged = await purgeExpiredGooglePlacesResults(db).catch(() => 0);
      if (purged > 0) {
        console.log(`[cleanup] Purged ${purged} expired Google Places discovery result(s)`);
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

const app = createApp({ ensureReady: ensureInitialized });

// On Vercel, export the Express app for the serverless runtime without calling app.listen().
if (!isVercel) {
  ensureInitialized()
    .then(() => {
      const purgeTimer = setInterval(() => {
        purgeExpiredGooglePlacesResults(getDb()).catch(() => {});
      }, 60 * 60 * 1000);
      purgeTimer.unref();

      app.listen(config.port, () => {
        console.log(`[server] ExportSphere API listening on http://localhost:${config.port}`);
      });
    })
    .catch((err) => {
      console.error('[server] Failed to start:', err);
      process.exit(1);
    });
}

export default app;
