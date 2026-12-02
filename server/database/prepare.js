import 'dotenv/config';
import { closeDatabase, initializeDatabase } from '../setup.js';
import { useSupabase } from './postgres.js';

try {
  if (!useSupabase()) throw new Error('Set SUPABASE_DATABASE_URL before preparing Supabase.');
  await initializeDatabase({ migrate: true });
  console.log('Tripper database schema and starter destinations are ready.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
