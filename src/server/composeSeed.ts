import { seedComposeDatabase } from "./services/composeSeeds.js";

try {
  if (process.argv.length !== 2) throw new Error("Compose PostgreSQL seeding takes no arguments");
  console.log(`Created ${seedComposeDatabase(process.env)} sample readings`);
} catch (error: unknown) {
  console.error(error instanceof Error ? error.message : "Compose PostgreSQL seeding failed");
  process.exitCode = 1;
}
