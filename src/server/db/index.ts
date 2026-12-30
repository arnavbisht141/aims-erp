import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import type { Db } from "./types";

export * from "./types";
export { schema };

/**
 * One node-postgres pool per server instance. node-postgres supports interactive transactions
 * (the old app's neon-http driver did not). On Neon, point DATABASE_URL at the pooled host.
 * There is deliberately no fallback: a misconfigured database fails loudly (docs/09 lesson 6).
 */
let instance: Db | undefined;

function createDb(): Db {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  const pool = new Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL_MAX ?? 5) });
  return drizzle(pool, { schema });
}

export function getDb(): Db {
  instance ??= createDb();
  return instance;
}

/** Lazily-initialised handle so importing this module never needs a database (e.g. during `next build`). */
export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real) as unknown;
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(real) : value;
  },
});

/** Test hook: swap in a PGlite-backed instance. Refuses to run outside tests. */
export function __setDbForTests(next: Db | undefined) {
  if (process.env.NODE_ENV !== "test") throw new Error("__setDbForTests is test-only");
  instance = next;
}
