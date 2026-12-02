import pg from 'pg';

let pool;
export const useSupabase = () => Boolean(process.env.SUPABASE_DATABASE_URL);

export function postgresPool() {
  if (!pool) {
    let address;
    try {
      address = new URL(process.env.SUPABASE_DATABASE_URL);
    } catch {
      throw new Error('SUPABASE_DATABASE_URL must be a PostgreSQL connection URI.');
    }
    if (!['postgres:', 'postgresql:'].includes(address.protocol) || address.searchParams.has('sslmode') &&
        !['require', 'verify-ca', 'verify-full', 'disable'].includes(address.searchParams.get('sslmode'))) {
      throw new Error('SUPABASE_DATABASE_URL must be a PostgreSQL connection URI.');
    }
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(address.hostname);
    for (const key of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'ssl']) address.searchParams.delete(key);
    const ca = process.env.SUPABASE_DATABASE_CA?.replace(/\\n/g, '\n');
    pool = new pg.Pool({
      connectionString: address.href,
      ssl: loopback ? false : { rejectUnauthorized: true, ...(ca && { ca }) },
      max: 3,
      connectionTimeoutMillis: 8000,
      idleTimeoutMillis: 15_000,
      allowExitOnIdle: true,
    });
    pool.on('error', error => console.error('Idle database connection lost.', error.code || 'unknown'));
  }
  return pool;
}

export async function closePostgres() {
  const active = pool;
  pool = undefined;
  if (active) await active.end();
}

export async function transaction(execute) {
  const client = await postgresPool().connect();
  try {
    await client.query('BEGIN');
    const result = await execute(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') {
      error.code = 11000;
      if (error.constraint === 'tripper_unique_email') error.keyPattern = { email: 1 };
    }
    throw error;
  } finally {
    client.release();
  }
}
