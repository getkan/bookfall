import { sql } from "kysely";
import { hashPassword } from "../auth.js";
import type { Database } from "../db/index.js";

export class AdminProvisioningError extends Error {}

export async function provisionAdmin(
  { db, dialect }: Database,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const username = env.ADMIN_USERNAME;
  const password = env.ADMIN_PASSWORD;
  if (!username?.trim() || !password?.trim()) {
    throw new AdminProvisioningError("ADMIN_USERNAME and ADMIN_PASSWORD must be set");
  }
  const digest = hashPassword(password);

  await db.transaction().execute(async (trx) => {
    // Lock before reading: a row lock cannot protect an initially empty table.
    if (dialect === "postgres") await sql`LOCK TABLE bookfall_users IN SHARE ROW EXCLUSIVE MODE`.execute(trx);
    const admin = await trx.selectFrom("bookfall_users").select("id").where("is_admin", "=", dialect === "postgres" ? true : 1).executeTakeFirst();
    if (admin) throw new AdminProvisioningError("An admin already exists; provisioning will not overwrite it");
    const existing = await trx.selectFrom("bookfall_users").select("id").where("username", "=", username).executeTakeFirst();
    if (existing) {
      throw new AdminProvisioningError("The configured username already exists; provisioning will not promote it");
    }
    await trx
      .insertInto("bookfall_users")
      .values({ username, password_digest: digest, is_admin: dialect === "postgres" ? true : 1 })
      .execute();
  });
}
