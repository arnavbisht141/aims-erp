import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";

/**
 * The committed migrations in drizzle/ are what production runs (docs/07 §5), while other
 * integration tests build their tables straight from the schema. This test keeps the two honest:
 * every migration applies cleanly to an empty Postgres, and the last snapshot equals the schema.
 */
const DIR = path.resolve(__dirname, "../../drizzle");

type Journal = { entries: { idx: number; tag: string }[] };
const journal = JSON.parse(readFileSync(path.join(DIR, "meta/_journal.json"), "utf8")) as Journal;

let client: PGlite;

beforeAll(async () => {
  client = new PGlite({ extensions: { pg_trgm } });
});
afterAll(async () => {
  await client.close();
});

describe("migrations", () => {
  it("apply in order to an empty database", async () => {
    expect(journal.entries.length).toBeGreaterThan(0);
    for (const entry of journal.entries) {
      const sqlText = readFileSync(path.join(DIR, `${entry.tag}.sql`), "utf8");
      for (const stmt of sqlText.split("--> statement-breakpoint")) {
        if (stmt.trim()) await client.exec(stmt);
      }
    }
    const { rows } = await client.query<{ n: number }>(
      "select count(*)::int as n from information_schema.tables where table_schema = 'public'",
    );
    expect(rows[0]?.n).toBeGreaterThan(40);
  }, 180_000);

  it("enable pg_trgm before the fuzzy-name indexes need it", async () => {
    const { rows } = await client.query<{ extname: string }>(
      "select extname from pg_extension where extname = 'pg_trgm'",
    );
    expect(rows).toHaveLength(1);
  });

  it("match the current Drizzle schema (run pnpm db:generate if this fails)", async () => {
    const last = journal.entries.at(-1)!;
    const prefix = String(last.idx).padStart(4, "0");
    const snapshot = JSON.parse(
      readFileSync(path.join(DIR, `meta/${prefix}_snapshot.json`), "utf8"),
    ) as Parameters<typeof generateMigration>[0];
    const pending = await generateMigration(snapshot, generateDrizzleJson(schema as Record<string, unknown>));
    expect(pending).toEqual([]);
  });
});
