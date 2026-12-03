import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createDatabase } from "./db/index.js";

const config = loadConfig();
const database = createDatabase(config.databaseUrl, { poolMax: config.dbPoolMax });
const server = createApp(database, config).listen(config.port, () => {
  console.log(`Miss Micros Bookfall API listening on port ${config.port}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => { void database.db.destroy().then(() => process.exit(0)); });
  });
}
