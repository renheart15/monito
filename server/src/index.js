import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase } from './db/database.js';
import { createApp } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.resolve(__dirname, '../data/manito.db');

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = process.env.DB_PATH || DEFAULT_DB_PATH;
const DATABASE_URL = process.env.DATABASE_URL;

const db = createDatabase({ databaseUrl: DATABASE_URL, dbPath: DB_PATH });
await db.ready();

const app = createApp(db);

function getLanUrls(port) {
  const urls = [];
  const nets = os.networkInterfaces();
  for (const iface of Object.values(nets)) {
    if (!iface) continue;
    for (const addr of iface) {
      if (addr.family === 'IPv4' && !addr.internal) {
        urls.push(`http://${addr.address}:${port}`);
      }
    }
  }
  return urls;
}

app.listen(PORT, HOST, () => {
  console.log(`Manito-Manita server (${db.dialect}) running locally: http://localhost:${PORT}`);
  const lanUrls = getLanUrls(PORT);
  if (lanUrls.length > 0) {
    console.log(`Mobile / LAN access URL(s): ${lanUrls.join(', ')}`);
  }
});
