import { migrate } from "drizzle-orm/node-postgres/migrator";
import { assertLogiPulseDatabase, connect } from "./db";

async function main() {
  const { db, pool } = connect();
  console.log("Running migrations...");
  try {
    await assertLogiPulseDatabase(pool);
    await migrate(db, { migrationsFolder: "./drizzle" });
    console.log("Migrations complete.");
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
