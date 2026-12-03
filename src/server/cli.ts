import { loadConfig } from "./config.js";
import { createDatabase, migrate } from "./db/index.js";
import { AdminProvisioningError, provisionAdmin } from "./services/adminProvisioning.js";
import { syncBookEvents } from "./services/bookEventSync.js";
import { loadStagingSeeds } from "./services/stagingSeeds.js";
import { refreshTimeline } from "./services/timeline.js";

const commands: Record<string, string> = {
  "db:migrate": "Apply pending migrations (uses DATABASE_URL_UNPOOLED when set)",
  "db:seed": "Idempotently create staging Books",
  "admin:provision": "Create the initial admin from ADMIN_USERNAME and ADMIN_PASSWORD",
  "book-events:sync": "Synchronize changed Books into BookEvents and publish a timeline revision",
  "book-events:refresh-cache": "Publish a fresh timeline revision without invalidating pinned revisions",
};

async function main(command: string | undefined): Promise<void> {
  if (!command || !(command in commands)) {
    console.error(`Usage: cli <command>\n${Object.entries(commands).map(([n, d]) => `  ${n}  ${d}`).join("\n")}`);
    process.exit(1);
  }
  const config = loadConfig();
  const url = command === "db:migrate" ? process.env.DATABASE_URL_UNPOOLED || config.databaseUrl : config.databaseUrl;
  const database = createDatabase(url, { poolMax: 1 });
  try {
    switch (command) {
      case "db:migrate": {
        const applied = await migrate(database);
        console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database is up to date");
        break;
      }
      case "db:seed":
        console.log(`Created ${await loadStagingSeeds(database)} books`);
        break;
      case "admin:provision":
        await provisionAdmin(database);
        console.log("Initial admin provisioned");
        break;
      case "book-events:sync": {
        const checkpoint = await syncBookEvents(database);
        console.log(`Synchronized ${checkpoint.books_processed} books`);
        break;
      }
      case "book-events:refresh-cache":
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
