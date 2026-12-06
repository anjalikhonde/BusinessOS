import { config } from './config/env';
import { getDb, runMigrations } from './db/sqlite';
import { seedDemoDatabase } from './db/seed';
import { SqliteDataStore } from './repositories/sqliteRepo';
import { createApp } from './app';

const db = getDb(config.sqlitePath);
runMigrations(db);
seedDemoDatabase(db);

const store = new SqliteDataStore(db);
const app = createApp(store);

const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(
    `BusinessOS Backend listening on http://0.0.0.0:${config.port} (store=${config.dataStore}, auth=${config.authMode})`
  );
});

function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore close errors
    }
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

export default app;
