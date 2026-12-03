import { loadConfig } from "./config.js";
import { createDatabase, migrate } from "./db/index.js";
import { AdminProvisioningError, provisionAdmin } from "./services/adminProvisioning.js";
import { loadLocalSeeds } from "./services/localSeeds.js";
import { refreshTimeline } from "./services/timeline.js";

const commands: Record<string, string> = {
  "db:migrate": "Apply pending migrations (uses DATABASE_URL_UNPOOLED when set)",
  "dev:setup": "Prepare the local SQLite schema and sample readings",
  "db:seed": "Create missing local sample readings",
  "admin:provision": "Create the initial admin from ADMIN_USERNAME and ADMIN_PASSWORD",
  "reading_events:refresh": "Refresh the public timeline from canonical readings",
};

async function main(command: string | undefined): Promise<void> {
  if (!command || !(command in commands)) {
    console.error(`Usage: cli <command>\n${Object.entries(commands).map(([n, d]) => `  ${n}  ${d}`).join("\n")}`);
    process.exit(1);
  }
  const config = loadConfig();
  const url = command === "db:migrate" ? process.env.DATABASE_URL_UNPOOLED || config.databaseUrl : config.databaseUrl;
  if ((command === "db:seed" || command === "dev:setup") &&
      (config.nodeEnv !== "development" || !/^sqlite:/.test(url) || process.env.VERCEL)) {
    throw new Error("Local setup and sample seeds require development mode and a local SQLite database");
  }
  if (config.nodeEnv === "production" && !/^postgres(ql)?:\/\//.test(url)) throw new Error("Production requires PostgreSQL");
  const database = createDatabase(url, { poolMax: 1 });
  try {
    switch (command) {
      case "db:migrate": {
        const applied = await migrate(database);
        console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database is up to date");
        break;
      }
      case "dev:setup":
      case "db:seed":
        if (command === "dev:setup") await migrate(database);
        console.log(`Created ${await loadLocalSeeds(database)} sample readings`);
        break;
      case "admin:provision":
        await provisionAdmin(database);
        console.log("Initial admin provisioned");
        break;
      case "reading_events:refresh":
        await refreshTimeline(database.db);
        console.log("Timeline revision published");
        break;
    }
  } finally {
    await database.db.destroy();
  }
}

main(process.argv[2]).catch((error: unknown) => {
  if (error instanceof AdminProvisioningError) console.error(error.message);
  else console.error(error);
  process.exit(1);
});
