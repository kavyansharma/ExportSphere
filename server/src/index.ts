import { config } from './config.js';
import { initDb } from './db/index.js';
import { runMigrations } from './db/schema.js';
import { seedDatabase } from './db/seed.js';
import { purgeExpiredGooglePlacesResults } from './services/discoveryProviders.service.js';
import { createApp } from './app.js';

async function bootstrap() {
  const db = await initDb();
  await runMigrations(db);
  await seedDatabase(db);

  // Enforce 24-hour TTL on cached Google Places results at startup and hourly
  const purged = await purgeExpiredGooglePlacesResults(db).catch(() => 0);
  if (purged > 0) {
    console.log(`[cleanup] Purged ${purged} expired Google Places discovery result(s)`);
  }
  const purgeTimer = setInterval(() => {
    purgeExpiredGooglePlacesResults(db).catch(() => {});
  }, 60 * 60 * 1000);
  purgeTimer.unref();

  const app = createApp();
  app.listen(config.port, () => {
    console.log(`[server] ExportSphere API listening on http://localhost:${config.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('[server] Failed to start:', err);
  process.exit(1);
});
