import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import { databaseReady } from "./setup.js";
import { auth } from "./auth.js";
import { destinations, trips } from "./routes.js";
import { destinationTools } from "./destination-tools.js";
import { features } from "./feature-routes.js";

import { companions } from "./companions.js";
import { travelHistory } from "./travel-history.js";
import { feedback } from "./feedback.js";
import { discovery } from "./discovery.js";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const index = fileURLToPath(new URL("../dist/index.html", import.meta.url));

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if (process.env.TRUST_PROXY) {
    const hops = Number(process.env.TRUST_PROXY);
    if (!Number.isInteger(hops) || hops < 1) throw new Error("TRUST_PROXY must be a positive number of proxy hops.");
    app.set("trust proxy", hops);
  }

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        imgSrc: ["'self'", "data:", "https:"],
        frameSrc: ["https://www.google.com"],
        upgradeInsecureRequests: null,
      },
    },
  }));

  const api = express.Router();
  api.use((_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });
  const allowedOrigins = new Set((process.env.CORS_ORIGINS || "").split(",").map(value => value.trim()).filter(Boolean));
  api.use((request, response, next) => {
    const origin = request.get('Origin');
    if (allowedOrigins.size) response.vary('Origin');
    if (origin && allowedOrigins.has(origin)) {
      response.set('Access-Control-Allow-Origin', origin);
      response.set('Access-Control-Allow-Credentials', 'true');
      response.set('Access-Control-Allow-Headers', 'Content-Type');
      response.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }
    if (request.method === 'OPTIONS') return response.sendStatus(allowedOrigins.has(origin) ? 204 : 403);
    next();
  });
  api.use(express.json({ limit: "512kb" }));
  api.get("/health", async (_request, response) => {
    if (!await databaseReady()) {
      return response.status(503).json({ status: "unavailable" });
    }
    response.json({ status: "ok" });
  });
  api.use("/auth", auth);
  api.use("/destinations", destinations);
  api.use("/trips", trips);
  api.use("/discovery", discovery);
  api.use("/features", features, destinationTools);
  api.use("/feedback", feedback);
  api.use("/history", travelHistory);
  api.use("/companions", companions);
  api.use((_request, response) => response.status(404).json({ message: "Endpoint could not be found." }));
  app.use("/api", api);

  if (existsSync(index)) {
    app.use(express.static(dist));
    app.get("/{*path}", (_request, response) => response.sendFile(index));
  }

  app.use((_request, response) => response.status(404).send("Page could not be found."));
  app.use((error, _request, response, next) => {
    if (response.headersSent) return next(error);
    if (error.code === 11000 && error.keyPattern?.email) {
      return response.status(409).json({ message: "That email is already registered." });
    }
    if (error.type === "entity.parse.failed") {
      return response.status(400).json({ message: "The request contains invalid JSON." });
    }
    if (error.type === "entity.too.large") {
      return response.status(413).json({ message: "The request is too large." });
    }
    if (error.name === "ValidationError") {
      return response.status(400).json({ message: "Check the entered values and try again." });
    }
    const status = Number(error.status);
    if (status >= 400 && status < 500) {
      return response.status(status).json({ message: error.message });
    }
    console.error(error);
    response.status(500).json({ message: "A server error occurred. Try again." });
  });

  return app;
}

