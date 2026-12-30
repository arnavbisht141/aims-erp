/**
 * pnpm db:local: a real Postgres server for local development with nothing to install.
 *
 * It runs PGlite (Postgres compiled to WebAssembly, the same engine the integration tests use) behind
 * the Postgres wire protocol, so the app, drizzle-kit and psql connect to it like any other database.
 * Data persists in .pglite/dev (gitignored); pass --memory for a throwaway database.
 *
 *   pnpm db:local                      # terminal 1
 *   DATABASE_URL=postgres://postgres@127.0.0.1:5433/postgres pnpm db:migrate && pnpm db:seed --reset
 *
 * Caveat: PGlite is single-session. Connections are multiplexed, and while one connection is inside a
 * transaction the others wait, so code that reads through the global `db` from inside an action's
 * transaction will hang here (and in tests) even though it would work on Neon. Use `ctx.tx` in actions.
 * For production-like behaviour use a Neon dev branch or Postgres in Docker instead.
 */
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const memory = process.argv.includes("--memory");
const port = Number(process.env.LOCAL_DB_PORT ?? 5433);
const dataDir = memory ? undefined : ".pglite/dev";

function portIsFree(p: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer()
      .once("error", () => resolve(false))
      .once("listening", () => probe.close(() => resolve(true)))
      .listen(p, "127.0.0.1");
  });
}

if (!(await portIsFree(port))) {
  console.error(
    `Port ${port} is already in use. Is another \`pnpm db:local\` running? Stop it, or set LOCAL_DB_PORT.`,
  );
  process.exit(1);
}

if (dataDir) {
  await mkdir(dataDir, { recursive: true });
  // A server killed without a clean shutdown (closed terminal, killed process) leaves its lock file
  // behind and Postgres then refuses to start. The port check above shows nothing is using it, so it is stale.
  const lock = `${dataDir}/postmaster.pid`;
  if (existsSync(lock)) {
    await rm(lock);
    console.log("Removed a stale lock file left by an earlier run that did not shut down cleanly.");
  }
}

let db: PGlite;
try {
  db = await PGlite.create({ dataDir, extensions: { pg_trgm } });
} catch (err) {
  console.error(`\nCould not start PGlite: ${String(err)}`);
  if (dataDir) {
    console.error(
      `The data in ${dataDir} may be damaged. It only holds seed data, so move it aside and start fresh:\n` +
        `  1. rename ${dataDir} to ${dataDir}.old\n  2. pnpm db:local\n  3. pnpm db:migrate && pnpm db:seed --reset`,
    );
  }
  process.exit(1);
}
const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 32 });
await server.start();
console.log(`Local Postgres (PGlite${memory ? ", in memory" : `, data in ${dataDir}`}) ready.`);
console.log(`DATABASE_URL=postgres://postgres@127.0.0.1:${port}/postgres`);

async function shutdown() {
  await server.stop();
  await db.close();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
// Windows sends SIGHUP when the terminal window is closed; shutting down here keeps the data consistent.
process.on("SIGHUP", () => void shutdown());
