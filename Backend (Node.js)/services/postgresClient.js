const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const DATABASE_URL = String(process.env.DATABASE_URL || '').trim();
let pool = null;
let schemaPromise = null;

function isPostgresConfigured() {
  return Boolean(DATABASE_URL);
}

function getPostgresPool() {
  if (!DATABASE_URL) return null;
  if (!pool) {
    const useSsl = process.env.PGSSLMODE === 'require' || /sslmode=require/i.test(DATABASE_URL);
    const sslCaPath = String(process.env.PGSSLROOTCERT || '').trim();
    const sslConfig = useSsl
      ? {
        rejectUnauthorized: true,
        ...(sslCaPath && fs.existsSync(sslCaPath) ? { ca: fs.readFileSync(sslCaPath, 'utf8') } : {}),
      }
      : undefined;
    pool = new Pool({
      connectionString: DATABASE_URL,
      max: Number(process.env.PG_POOL_MAX || 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS || 5000),
      ...(sslConfig ? { ssl: sslConfig } : {}),
    });
  }
  return pool;
}

async function ensureSchema() {
  const activePool = getPostgresPool();
  if (!activePool) return false;
  if (!schemaPromise) {
    const schemaPath = path.join(__dirname, '..', 'db', 'schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf8');
    schemaPromise = activePool.query(sql).then(() => true).catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}

async function query(text, params = []) {
  const activePool = getPostgresPool();
  if (!activePool) {
    const error = new Error('PostgreSQL is not configured');
    error.statusCode = 503;
    throw error;
  }
  await ensureSchema();
  return activePool.query(text, params);
}

async function postgresHealth() {
  if (!DATABASE_URL) {
    return { configured: false, status: 'disabled' };
  }
  try {
    await ensureSchema();
    await getPostgresPool().query('SELECT 1');
    return { configured: true, status: 'ok' };
  } catch {
    return { configured: true, status: 'unavailable' };
  }
}

module.exports = {
  ensureSchema,
  getPostgresPool,
  isPostgresConfigured,
  postgresHealth,
  query,
};
