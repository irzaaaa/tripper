import mongoose from "mongoose";

export function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

export function requestBody(request) {
  const body = request.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    fail(400, "A JSON object is required.");
  }
  return body;
}

export function objectId(value, message = "Invalid ID.") {
  if (typeof value !== "string" || !mongoose.isObjectIdOrHexString(value)) {
    fail(400, message);
  }
  return value.toLowerCase();
}
