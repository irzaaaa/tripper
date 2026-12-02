import "dotenv/config";
import { createApp } from "./app.js";
import { closeDatabase, initializeDatabase } from "./setup.js";

async function start() {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be between 1 and 65535.");
  }

  const host = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
  const app = createApp();
  await initializeDatabase();
  const server = app.listen(port, host, function (error) {
    if (error) {
      console.error(error.message);
      closeDatabase().finally(() => { process.exitCode = 1; });
      return;
    }
    console.log("Tripper API listening on " + host + ":" + port);
  });

  function stop() {
    server.close(() => closeDatabase());
  }

  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

start().catch(async (error) => {
  console.error("Could not start Tripper:", error.message);
  await closeDatabase();
  process.exitCode = 1;
});
