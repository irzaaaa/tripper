import { createHash, randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import mongoose from "mongoose";
import { accountDetails, hashPassword } from "./auth.js";
import { closePostgres, postgresPool, useSupabase } from "./database/postgres.js";
import { applySupabaseSchema, checkSupabaseSchema } from "./database/schema.js";
import { sampleDestinations } from "./destinations.js";
import { CompanionBlock, CompanionListing, CompanionMessage, CompanionReport, CompanionRequest, TravelRanking, TravelVisit, CountryReview, Destination, PlaceReview, Session, SiteFeedback, Trip, User, WalletExpense } from "./models.js";

async function provisionAdmin() {
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL && !ADMIN_PASSWORD) return;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    throw new Error("Set both ADMIN_EMAIL and ADMIN_PASSWORD to create an administrator.");
  }

  const details = accountDetails({ name: ADMIN_NAME || "Tripper Admin", email: ADMIN_EMAIL });
  let user = await User.findOne({ email: details.email });
  if (!user) {
    const passwordHash = await hashPassword(ADMIN_PASSWORD);
    try {
      user = await User.create({ ...details, passwordHash, role: "admin" });
    } catch (error) {
      if (error.code !== 11000) throw error;
      user = await User.findOne({ email: details.email });
    }
  }

  if (user?.role !== "admin") {
    throw new Error("ADMIN_EMAIL belongs to an existing traveller account. Choose a different email.");
  }
}

async function seedDestinations() {
  const settings = mongoose.connection.collection("settings");
  const id = "starter-destinations";
  try {
    await settings.updateOne({ _id: id }, { $setOnInsert: { seededAt: null } }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }

  const token = randomUUID();
  while (true) {
    const now = new Date();
    const job = await settings.findOneAndUpdate({
      _id: id,
      seededAt: null,
      $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }],
    }, { $set: { token, leaseUntil: new Date(now.getTime() + 60_000) } });
    if (job) break;
    if (await settings.findOne({ _id: id, seededAt: { $type: "date" } })) {
      await Destination.bulkWrite(sampleDestinations.map((destination) => {
        const key = createHash("sha256").update(destination.name + ":" + destination.region).digest("hex").slice(0, 24);
        return { updateOne: { filter: { _id: new mongoose.Types.ObjectId(key) }, update: { $setOnInsert: destination }, upsert: true } };
      }), { timeoutMS: 30_000 });
      return;
    }
    await setTimeout(250);
  }

  const lock = { _id: id, token };
  try {
    await Destination.bulkWrite(sampleDestinations.map((destination) => {
      const key = createHash("sha256").update(destination.name + ":" + destination.region).digest("hex").slice(0, 24);
      return {
        updateOne: {
          filter: { _id: new mongoose.Types.ObjectId(key) },
          update: { $setOnInsert: destination },
          upsert: true,
        },
      };
    }), { timeoutMS: 30_000 });

    await settings.updateOne(lock, {
      $set: { seededAt: new Date() },
      $unset: { token: "", leaseUntil: "" },
    });
  } catch (error) {
    await settings.updateOne(lock, { $unset: { token: "", leaseUntil: "" } }).catch(() => {});
    throw error;
  }
}

export async function databaseReady() {
  if (!useSupabase()) return mongoose.connection.readyState === 1;
  try {
    await postgresPool().query('SELECT 1 FROM tripper.documents LIMIT 0');
    return true;
  } catch {
    return false;
  }
}

export async function closeDatabase() {
  await Promise.all([closePostgres(), mongoose.disconnect()]);
}

export async function initializeDatabase({ bootstrap = true, migrate = false } = {}) {
  if (useSupabase()) {
    if (migrate) await applySupabaseSchema();
    else await checkSupabaseSchema();
    if (!bootstrap) return;
    await provisionAdmin();
    await Destination.bulkWrite(sampleDestinations.map(destination => {
      const key = createHash("sha256").update(destination.name + ":" + destination.region).digest("hex").slice(0, 24);
      return { updateOne: { filter: { _id: key }, update: { $setOnInsert: destination }, upsert: true } };
    }));
    return;
  }
  if (process.env.NODE_ENV === 'production') throw new Error('SUPABASE_DATABASE_URL is required for production.');
  const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/tripcraft";
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  await Promise.all([User.init(), Session.init(), Destination.init(), Trip.init(), CountryReview.init(), PlaceReview.init(), WalletExpense.init(), SiteFeedback.init(), TravelVisit.init(), TravelRanking.init(),
    CompanionBlock.init(), CompanionListing.init(), CompanionMessage.init(), CompanionReport.init(), CompanionRequest.init()]);
  if (!bootstrap) return;
  await provisionAdmin();
  await seedDestinations();
}
