import mongoose from "mongoose";

import { repository } from './database/repository.js';

const { Schema } = mongoose;
const model = (name, schema) => repository(mongoose.model(name, schema));

const userSchema = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  homeCountryCode: { type: String, default: "" },
  visitedCountries: { type: [String], default: [] },
  passwordHash: { type: String, required: true, select: false },
  passwordVersion: { type: Number, default: 0, select: false },
  role: { type: String, enum: ["user", "admin"], default: "user" },
}, { versionKey: false });

const sessionSchema = new Schema({
  _id: { type: String, required: true },
  user: { type: Schema.Types.ObjectId, required: true, ref: "User" },
  passwordVersion: { type: Number, required: true },
  expiresAt: { type: Date, required: true },
}, { versionKey: false });

sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const destinationActivitySchema = new Schema({
  name: { type: String, required: true },
  category: { type: String, required: true },
  cost: { type: Number, required: true },
}, { _id: false });

const destinationSchema = new Schema({
  name: { type: String, required: true },
  region: { type: String, required: true },
  description: { type: String, required: true },
  image: { type: String, default: "" },
  categories: [String],
  accommodation: { type: Number, required: true },
  food: { type: Number, required: true },
  transportation: { type: Number, required: true },
  estimatedCost: { type: Number, required: true },
  activities: [destinationActivitySchema],
}, { versionKey: false });

const tripActivitySchema = new Schema({
  name: { type: String, required: true },
  category: { type: String, default: "" },
  cost: { type: Number, required: true },
  time: { type: String, default: "" },
  googlePlaceId: { type: String, default: "" },
  aiSuggested: Boolean,
  location: { type: new Schema({ lat: Number, lon: Number }, { _id: false }), default: undefined },
}, { _id: false });

const daySchema = new Schema({
  date: { type: String, required: true },
  activities: [tripActivitySchema],
}, { _id: false });

const costSchema = new Schema({
  accommodation: { type: Number, required: true },
  food: { type: Number, required: true },
  transportation: { type: Number, required: true },
}, { _id: false });

const tripSchema = new Schema({
  owner: { type: Schema.Types.ObjectId, required: true, ref: "User" },
  title: { type: String, required: true },
  destinationId: { type: Schema.Types.ObjectId, default: null, ref: "Destination" },
  destinationName: { type: String, required: true },
  destinationCountryCode: { type: String, default: '' },
  destinationCity: { type: String, default: "" },
  destinationKey: { type: String, default: '' },
  travelMode: { type: String, enum: ['private', 'match'], default: 'private' },
  completedAt: { type: Date, default: null },
  visitedCity: { type: String, default: "" },
  visitedCountryCode: { type: String, default: '' },
  startDate: { type: String, required: true },
  endDate: { type: String, required: true },
  travelers: { type: Number, required: true },
  budget: { type: Number, required: true },
  preferences: [String],
  costs: { type: costSchema, required: true },
  days: [daySchema],
}, {
  timestamps: true,
  versionKey: false,
  toJSON: {
    transform(_document, trip) {
      delete trip.owner;
      delete trip.destinationKey;
      return trip;
    },
  },
});

tripSchema.index({ owner: 1, updatedAt: -1 });
tripSchema.index({ travelMode: 1, destinationCountryCode: 1, completedAt: 1, endDate: 1 });
tripSchema.index({ travelMode: 1, destinationKey: 1, completedAt: 1, endDate: 1 });

export const User = model("User", userSchema);
export const Session = model("Session", sessionSchema);
export const Destination = model("Destination", destinationSchema);
export const Trip = model("Trip", tripSchema);

const countryReviewSchema = new Schema({
  user: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  countryCode: { type: String, required: true, uppercase: true, match: /^[A-Z]{2}$/ },
  rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
  text: { type: String, required: true, minlength: 15, maxlength: 1500 },
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });
countryReviewSchema.index({ countryCode: 1, createdAt: -1 });
countryReviewSchema.index({ user: 1, countryCode: 1 }, { unique: true });

const walletExpenseSchema = new Schema({
  user: { type: Schema.Types.ObjectId, required: true, ref: 'User', index: true },
  amount: { type: Number, required: true, min: 0.01 },
  currency: { type: String, required: true, uppercase: true, match: /^[A-Z]{3}$/ },
  description: { type: String, required: true, minlength: 2, maxlength: 100 },
  category: { type: String, default: 'Other', maxlength: 40 },
  spentAt: { type: Date, default: Date.now },
}, { timestamps: true, versionKey: false });
walletExpenseSchema.index({ user: 1, spentAt: -1 });

const placeReviewSchema = countryReviewSchema.clone();
placeReviewSchema.clearIndexes();
placeReviewSchema.add({ placeKey: { type: String, required: true, maxlength: 150 } });
placeReviewSchema.index({ countryCode: 1, placeKey: 1, createdAt: -1 });
placeReviewSchema.index({ user: 1, countryCode: 1, placeKey: 1 }, { unique: true });

export const PlaceReview = model('PlaceReview', placeReviewSchema);
export const CountryReview = model('CountryReview', countryReviewSchema);
export const WalletExpense = model('WalletExpense', walletExpenseSchema);

const feedbackEventSchema = new Schema({
  actor: { type: String, enum: ['admin', 'traveller'], required: true },
  text: String,
  status: String,
  sentAt: { type: Date, default: Date.now },
}, { _id: false });

const siteFeedbackSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User' },
  trackingId: String,
  status: { type: String, default: 'Submitted' },
  featureRatings: { type: Map, of: Number, default: {} },
  answers: { type: Map, of: String, default: {} },
  reaction: String,
  events: { type: [feedbackEventSchema], default: [] },
  notificationVersion: { type: Number, default: 0 },
  seenVersion: { type: Number, default: 0 },
  topic: { type: String, required: true },
  email: { type: String, default: '', maxlength: 254 },
  message: { type: String, default: '', maxlength: 2000 },
  usedFor: String,
  ease: String,
  bookingStatus: String,
  rating: { type: Number, min: 1, max: 5 },
  bookingScore: { type: Number, min: 1, max: 10 },
}, { timestamps: true, versionKey: false });
siteFeedbackSchema.index({ createdAt: -1 });
siteFeedbackSchema.index({ trackingId: 1 }, { unique: true, sparse: true });
siteFeedbackSchema.index({ user: 1, createdAt: -1 });
export const SiteFeedback = model('SiteFeedback', siteFeedbackSchema);

const ownerField = { type: Schema.Types.ObjectId, ref: 'User', required: true };

const visitSchema = new Schema({
  user: ownerField,
  countryCode: { type: String, required: true },
  city: { type: String, default: '' },
  cityKey: { type: String, default: '' },
  visitedOn: { type: String, default: '' },
}, { timestamps: true, versionKey: false });
visitSchema.index({ user: 1, countryCode: 1, cityKey: 1, visitedOn: 1 }, { unique: true });

const rankingSchema = new Schema({
  user: ownerField,
  countryCode: { type: String, required: true },
  cityKey: { type: String, default: '' },
  scores: { type: Map, of: Number, required: true },
}, { timestamps: true, versionKey: false });
rankingSchema.index({ user: 1, countryCode: 1, cityKey: 1 }, { unique: true });

const companionPlanFields = {
  destinationCountryCode: { type: String, required: true },
  destinationCity: { type: String, required: true },
  startDate: { type: String, required: true },
  endDate: { type: String, required: true },
  travelers: { type: Number, required: true },
  budget: { type: Number, required: true },
  preferences: [String],
};
const companionPlanSchema = new Schema(companionPlanFields, { _id: false });
const companionListingSchema = new Schema({
  ...companionPlanFields,
  owner: ownerField,
  withdrawnAt: { type: Date, default: null },
}, { timestamps: true, versionKey: false });
companionListingSchema.index({ owner: 1 }, { unique: true });
companionListingSchema.index({ destinationCountryCode: 1, withdrawnAt: 1, endDate: 1 });

const companionRequestSchema = new Schema({
  sender: ownerField,
  recipient: ownerField,
  senderTrip: { type: Schema.Types.ObjectId, ref: 'Trip' },
  recipientTrip: { type: Schema.Types.ObjectId, ref: 'Trip' },
  recipientListing: { type: Schema.Types.ObjectId, ref: 'CompanionListing' },
  senderPlan: { type: companionPlanSchema, default: undefined },
  countryCode: { type: String, required: true },
  pair: { type: String, required: true },
  activeKey: String,
  acceptedAt: Date,
  senderSeenAt: Date,
  recipientSeenAt: Date,
  decisionAt: Date,
  kind: { type: String, enum: ['companion', 'join'], default: 'companion' },
  status: { type: String, enum: ['pending', 'accepted', 'rejected', 'cancelled'], default: 'pending' },
}, { timestamps: true, versionKey: false });
companionRequestSchema.index({ activeKey: 1 }, { unique: true, sparse: true });
companionRequestSchema.index({ sender: 1, updatedAt: -1 });
companionRequestSchema.index({ recipient: 1, updatedAt: -1 });
companionRequestSchema.index({ sender: 1, recipient: 1, status: 1, decisionAt: -1 });

const companionMessageSchema = new Schema({
  request: { type: Schema.Types.ObjectId, ref: 'CompanionRequest', required: true },
  sender: ownerField,
  text: { type: String, required: true, maxlength: 1500 },
}, { timestamps: true, versionKey: false });
companionMessageSchema.index({ request: 1, _id: -1 });

const companionBlockSchema = new Schema({
  blocker: ownerField,
  blocked: ownerField,
  pair: { type: String, required: true, index: true },
}, { timestamps: true, versionKey: false });
companionBlockSchema.index({ blocker: 1, blocked: 1 }, { unique: true });

const companionReportSchema = new Schema({
  reporter: ownerField,
  reported: ownerField,
  request: { type: Schema.Types.ObjectId, ref: 'CompanionRequest' },
  reason: { type: String, required: true, maxlength: 1000 },
}, { timestamps: true, versionKey: false });

export const TravelVisit = model('TravelVisit', visitSchema);
export const TravelRanking = model('TravelRanking', rankingSchema);
export const CompanionListing = model('CompanionListing', companionListingSchema);
export const CompanionRequest = model('CompanionRequest', companionRequestSchema);
export const CompanionMessage = model('CompanionMessage', companionMessageSchema);
export const CompanionBlock = model('CompanionBlock', companionBlockSchema);
export const CompanionReport = model('CompanionReport', companionReportSchema);
