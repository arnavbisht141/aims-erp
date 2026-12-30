import "server-only";
import { cache } from "react";
import { db, type Queryable } from "@/server/db";
import { settings } from "@/server/db/schema";
import { DEFAULT_SETTINGS, settingsSchema, type Settings } from "@/lib/settings";

/** Merge stored rows over defaults, dropping anything that fails validation. */
export async function loadSettings(q: Queryable = db): Promise<Settings> {
  const rows = await q.select({ key: settings.key, value: settings.value }).from(settings);
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (!(r.key in DEFAULT_SETTINGS)) continue;
    const field = settingsSchema.shape[r.key as keyof Settings];
    const parsed = field.safeParse(r.value);
    if (parsed.success) merged[r.key] = parsed.data;
  }
  return merged as Settings;
}

/** One read per request. Settings aren't personal, but they change rarely and cheaply. */
export const getSettings = cache(() => loadSettings());
