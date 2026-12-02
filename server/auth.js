import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { fail, requestBody } from "./http.js";
import { Session, User } from "./models.js";

const cookieName = "tripcraft_session";
const sessionLength = 7 * 24 * 60 * 60 * 1000;
const credentials = "+passwordHash +passwordVersion";
const unusedHash = bcrypt.hash("tripcraft-invalid-password", 12);

function emailAddress(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
    fail(400, "Enter a valid email address.");
  }
  return email;
}

export function accountDetails({ name, email }) {
  const cleanName = typeof name === "string" ? name.trim() : "";
  if (cleanName.length < 2 || cleanName.length > 100) {
    fail(400, "Enter a name between 2 and 100 characters.");
  }
  return { name: cleanName, email: emailAddress(email) };
}

function passwordLength(password) {
  return typeof password === "string" ? Buffer.byteLength(password, "utf8") : 0;
}

export async function hashPassword(password) {
  const length = passwordLength(password);
  if (length < 8 || length > 72) {
    fail(400, "Enter a password between 8 and 72 bytes.");
  }
  return bcrypt.hash(password, 12);
}

function publicUser({ _id, name, email, role }) {
  return { _id, name, email, role };
}

function cookieOptions() {
  const secure = process.env.COOKIE_SECURE ?? (process.env.NODE_ENV === "production" ? "true" : "false");
  const crossSite = process.env.COOKIE_SAME_SITE === 'none';
  return { httpOnly: true, sameSite: crossSite ? 'none' : 'lax', secure: crossSite || secure === "true", path: "/" };
}

function digest(token) {
  return createHash("sha256").update(token).digest("hex");
}

function sessionId(request) {
  const token = request.get("cookie")?.match(/(?:^|;\s*)tripcraft_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
  return token ? digest(token) : null;
}

async function openSession(response, user) {
  const token = randomBytes(32).toString("base64url");
  await Session.create({
    _id: digest(token),
    user: user._id,
    passwordVersion: user.passwordVersion,
    expiresAt: new Date(Date.now() + sessionLength),
  });
  response.cookie(cookieName, token, { ...cookieOptions(), maxAge: sessionLength });
}

export async function readUser(request) {
  const id = sessionId(request);
  if (!id) return null;

  const session = await Session.findOne({ _id: id, expiresAt: { $gt: new Date() } }).lean();
  if (!session) return null;

  return User.findOne({ _id: session.user, passwordVersion: session.passwordVersion });
}

export async function requireUser(request, _response, next) {
  request.user = await readUser(request);
  if (!request.user) fail(401, "Log in to continue.");
  next();
}

export function requireAdmin(request, _response, next) {
  if (request.user.role !== "admin") fail(403, "Administrator access is required.");
  next();
}

const limitAccess = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { message: "Too many attempts. Try again in a few minutes." },
});

export const auth = Router();

auth.get("/me", async (request, response) => {
  const user = await readUser(request);
  response.json({ user: user ? publicUser(user) : null });
});

auth.post("/register", limitAccess, async (request, response) => {
  const body = requestBody(request);
  const details = accountDetails(body);
  const passwordHash = await hashPassword(body.password);
  const user = await User.create({ ...details, passwordHash });

  await openSession(response, user);
  response.status(201).json({ user: publicUser(user) });
});

auth.post("/login", limitAccess, async (request, response) => {
  const { email, password } = requestBody(request);
  const address = emailAddress(email);
  if (passwordLength(password) < 1 || passwordLength(password) > 72) {
    fail(400, "Enter your password.");
  }

  const user = await User.findOne({ email: address }).select(credentials);
  const matches = await bcrypt.compare(password, user?.passwordHash || await unusedHash);
  if (!user || !matches) fail(401, "The email or password is incorrect.");

  await openSession(response, user);
  response.json({ user: publicUser(user) });
});

auth.post("/logout", async (request, response) => {
  const id = sessionId(request);
  if (id) await Session.deleteOne({ _id: id });
  response.clearCookie(cookieName, cookieOptions()).status(204).end();
});

auth.put("/me", requireUser, async (request, response) => {
  const body = requestBody(request);
  const details = accountDetails(body);
  const filter = { _id: request.user._id };
  const update = { $set: details };
  const changePassword = body.password !== undefined && body.password !== "";

  if (changePassword) {
    const user = await User.findById(request.user._id).select(credentials);
    const currentLength = passwordLength(body.currentPassword);
    if (!user || currentLength < 1 || currentLength > 72 ||
        !await bcrypt.compare(body.currentPassword, user.passwordHash)) {
      fail(400, "The current password is incorrect.");
    }

    filter.passwordVersion = user.passwordVersion;
    details.passwordHash = await hashPassword(body.password);
    update.$inc = { passwordVersion: 1 };
  }

  const user = await User.findOneAndUpdate(filter, update, { new: true, runValidators: true })
    .select("+passwordVersion");
  if (!user) fail(409, "Your account changed. Log in again and retry.");

  if (changePassword) {
    await openSession(response, user);
    await Session.deleteOne({ _id: sessionId(request) });
  }

  response.json({ user: publicUser(user) });
});
