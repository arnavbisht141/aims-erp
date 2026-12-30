import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { drizzle } from "drizzle-orm/pglite";
import { __setDbForTests, type Db } from "@/server/db";
import * as schema from "@/server/db/schema";
import { TEMPLATE_PATH } from "./template-path";

let template: Promise<Buffer> | undefined;

/**
 * A fresh in-process Postgres (PGlite) per test file, booted from the schema snapshot that
 * tests/global-setup.ts builds once per run. Tests never depend on migration files being regenerated;
 * tests/integration/migrations.test.ts separately checks the committed migrations match the schema.
 */
export async function createTestDb(): Promise<{ db: Db; client: PGlite; close: () => Promise<void> }> {
  template ??= readFile(TEMPLATE_PATH);
  const client = new PGlite({
    extensions: { pg_trgm },
    loadDataDir: new Blob([new Uint8Array(await template)]),
  });
  await client.waitReady;
  // PGlite and node-postgres drizzle instances share the same query-builder API.
  const db = drizzle(client, { schema }) as unknown as Db;
  __setDbForTests(db);
  return {
    db,
    client,
    close: async () => {
      __setDbForTests(undefined);
      await client.close();
    },
  };
}
