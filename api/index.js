import os from 'node:os';
import path from 'node:path';
import { createDatabase } from '../server/src/db/database.js';
import { createApp } from '../server/src/app.js';

let cachedDb = null;
let cachedApp = null;

function getAppAndDb() {
  if (!cachedDb) {
    cachedDb = createDatabase({
      databaseUrl: process.env.DATABASE_URL,
      dbPath: process.env.DB_PATH || path.join(os.tmpdir(), 'manito.db'),
    });
    cachedApp = createApp(cachedDb, { serveStatic: false });
  }
  return { db: cachedDb, app: cachedApp };
}

export default async function handler(req, res) {
  const { db, app } = getAppAndDb();
  await db.ready();
  return app(req, res);
}
