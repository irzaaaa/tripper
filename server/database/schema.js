import { readFile } from 'node:fs/promises';
import { postgresPool } from './postgres.js';
import { documents } from './sql.js';

export async function applySupabaseSchema() {
  const source = await readFile(new URL('../../supabase/migrations/001_tripper.sql', import.meta.url), 'utf8');
  await postgresPool().query(source.replace(/^\uFEFF/, ''));
}

export async function checkSupabaseSchema() {
  const { rows } = await postgresPool().query('SELECT to_regclass($1) AS table_name', [documents]);
  if (!rows[0]?.table_name) throw new Error('Tripper database tables are missing. Run npm run db:setup before deploying.');
}
