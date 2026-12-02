import 'dotenv/config';
import mongoose from 'mongoose';
import { documentModels, importDocument } from './repository.js';
import { closePostgres, transaction, useSupabase } from './postgres.js';
import { applySupabaseSchema } from './schema.js';
import '../models.js';

async function importMongo() {
  if (!process.env.MONGODB_URI || !useSupabase()) throw new Error('Set MONGODB_URI and SUPABASE_DATABASE_URL to import records.');
  const source = await mongoose.createConnection(process.env.MONGODB_URI, {
    autoIndex: false, serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  try {
    await applySupabaseSchema();
    for (const model of documentModels()) {
      const collection = model.collection.name;
      const filter = collection === 'sessions' ? { expiresAt: { $gt: new Date() } } : {};
      let batch = [];
      let processed = 0;
      async function writeBatch() {
        await transaction(async client => {
          for (const item of batch) await importDocument(client, model, item);
        });
        processed += batch.length;
        batch = [];
      }
      for await (const item of source.collection(collection).find(filter)) {
        batch.push(item);
        if (batch.length === 100) await writeBatch();
      }
      if (batch.length) await writeBatch();
      console.log(collection + ': processed ' + processed);
    }
  } finally {
    await source.close();
  }
}

try {
  await importMongo();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await closePostgres();
}
