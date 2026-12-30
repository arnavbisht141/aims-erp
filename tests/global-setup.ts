import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import * as schema from "../src/server/db/schema";
import { TEMPLATE_PATH } from "./helpers/template-path";

/**
 * Runs once per `vitest run`: builds an empty database with the current schema and saves a snapshot
 * of its data directory. Each integration test file then boots its own PGlite from that snapshot
 * (tests/helpers/db.ts) instead of replaying ~900 DDL statements, which keeps a 40-file suite fast and
 * stops CPU contention from timing out hooks. tests/integration/migrations.test.ts still applies the
 * real migration files from scratch, so the snapshot never hides a broken migration.
 */
export default async function setup() {
  const client = new PGlite({ extensions: { pg_trgm } });
  await client.exec("CREATE EXTENSION IF NOT EXISTS pg_trgm;");
  const ddl = await generateMigration(
    generateDrizzleJson({}),
    generateDrizzleJson(schema as Record<string, unknown>),
  );
  for (const stmt of ddl) await client.exec(stmt);
  const dump = await client.dumpDataDir("gzip");
  await client.close();
  await mkdir(path.dirname(TEMPLATE_PATH), { recursive: true });
  await writeFile(TEMPLATE_PATH, Buffer.from(await dump.arrayBuffer()));
}
