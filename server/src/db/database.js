import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { Pool } = pg;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SQLITE_SCHEMA_PATH = path.join(__dirname, 'schema.sql');
const PG_SCHEMA_PATH = path.join(__dirname, 'schema.pg.sql');

function toPgSql(sql) {
  let index = 0;
  let inSingleQuote = false;
  let out = '';

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      index += 1;
      out += `$${index}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function createSqliteAdapter(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const raw = new DatabaseSync(dbPath);
  const schema = fs.readFileSync(SQLITE_SCHEMA_PATH, 'utf8');
  raw.exec(schema);

  const adapter = {
    dialect: 'sqlite',
    raw,
    async ready() {},
    async get(sql, ...params) {
      return raw.prepare(sql).get(...params);
    },
    async all(sql, ...params) {
      return raw.prepare(sql).all(...params);
    },
    async run(sql, ...params) {
      const info = raw.prepare(sql).run(...params);
      return {
        changes: Number(info.changes ?? 0),
        lastInsertRowid: info.lastInsertRowid ? Number(info.lastInsertRowid) : undefined,
      };
    },
    async exec(sql) {
      raw.exec(sql);
    },
    async transaction(fn) {
      raw.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(adapter);
        raw.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          raw.exec('ROLLBACK');
        } catch {
          // ignore rollback error
        }
        throw err;
      }
    },
    async close() {
      raw.close();
    },
  };

  return adapter;
}

function createPgAdapter(connectionString) {
  const isLocal =
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1');

  const pool = new Pool({
    connectionString,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 10,
  });

  let initPromise = null;

  async function ensureSchema() {
    if (!initPromise) {
      initPromise = (async () => {
        const schemaSql = fs.readFileSync(PG_SCHEMA_PATH, 'utf8');
        await pool.query(schemaSql);
      })().catch((err) => {
        initPromise = null;
        throw err;
      });
    }
    return initPromise;
  }

  function makeExecutor(clientOrPool) {
    return {
      dialect: 'postgres',
      async get(sql, ...params) {
        await ensureSchema();
        const res = await clientOrPool.query(toPgSql(sql), params);
        return res.rows[0];
      },
      async all(sql, ...params) {
        await ensureSchema();
        const res = await clientOrPool.query(toPgSql(sql), params);
        return res.rows;
      },
      async run(sql, ...params) {
        await ensureSchema();
        const res = await clientOrPool.query(toPgSql(sql), params);
        return {
          changes: res.rowCount ?? 0,
          lastInsertRowid: res.rows?.[0]?.id ? Number(res.rows[0].id) : undefined,
        };
      },
      async exec(sql) {
        await ensureSchema();
        await clientOrPool.query(sql);
      },
    };
  }

  const base = makeExecutor(pool);

  return {
    ...base,
    pool,
    async ready() {
      await ensureSchema();
    },
    async transaction(fn) {
      await ensureSchema();
      const client = await pool.connect();
      const tx = makeExecutor(client);
      try {
        await client.query('BEGIN');
        const result = await fn(tx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // ignore rollback error
        }
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

export function createDatabase(config) {
  if (typeof config === 'string') {
    if (config.startsWith('postgres://') || config.startsWith('postgresql://')) {
      return createPgAdapter(config);
    }
    return createSqliteAdapter(config);
  }

  const databaseUrl = config?.databaseUrl ?? process.env.DATABASE_URL;
  if (databaseUrl && (databaseUrl.startsWith('postgres://') || databaseUrl.startsWith('postgresql://'))) {
    return createPgAdapter(databaseUrl);
  }

  return createSqliteAdapter(config?.dbPath || ':memory:');
}

export async function runInTransaction(db, fn) {
  return db.transaction(fn);
}
