import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isAction } from "@/server/actions/_action";

/**
 * docs/03 §9.5: every exported server action must be built with action()/publicAction(), which
 * forces validation, the session viewer and a transaction. Fails if a raw function slips in.
 */
const dir = path.resolve(__dirname, "../../src/server/actions");
const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.startsWith("_"));

describe("action guard coverage", () => {
  it("finds action modules", () => expect(files.length).toBeGreaterThan(0));

  it.each(files)("%s exports only wrapped actions", async (file) => {
    const mod = (await import(path.join(dir, file))) as Record<string, unknown>;
    const raw = Object.entries(mod)
      .filter(([, v]) => typeof v === "function" && !isAction(v))
      .map(([k]) => k);
    expect(raw, `unwrapped exports in ${file}`).toEqual([]);
  });
});
