import { createApp } from "../src/server/app.js";
import { loadConfig } from "../src/server/config.js";
import { createDatabase } from "../src/server/db/index.js";

const config = loadConfig();
const database = createDatabase(config.databaseUrl, { poolMax: config.dbPoolMax });

export default createApp(database, config);
