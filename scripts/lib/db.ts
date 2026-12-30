import { config } from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../../src/server/db/schema";

config({ path: ".env.local" });
config();

/**
 * Scripts build their own connection and import only the schema (never `server-only` modules).
 * Prefer the direct (non-pooled) URL for one-off scripts.
 */
export function scriptDb() {
  const url = process.env.DATABASE_URL_DIRECT ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");
  const pool = new Pool({ connectionString: url, max: 2 });
  return { db: drizzle(pool, { schema }), pool, url };
}

export type ScriptDb = ReturnType<typeof scriptDb>["db"];

export function describeTarget(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname}`;
  } catch {
    return "(unparseable DATABASE_URL)";
  }
}
