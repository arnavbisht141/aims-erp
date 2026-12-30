import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { isProduction } from "@/server/env";
import { runDailyCron } from "@/server/services/cron";
import { logError } from "@/server/services/log";

/** Digest + reminders + housekeeping for ~200 members fits well inside a minute. */
export const maxDuration = 60;

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Vercel Cron calls this once a day (vercel.json) with `Authorization: Bearer $CRON_SECRET`.
 * Anyone else gets a 401. A missing secret in production is a misconfiguration (500), never an
 * open door. The proxy lets /api/cron through without a session; this check is the gate.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    if (isProduction()) {
      logError("cron", new Error("CRON_SECRET is not set"));
      return Response.json({ ok: false, error: "Cron is not configured." }, { status: 500 });
    }
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const report = await runDailyCron(new Date());
  return Response.json(report, { status: report.ok ? 200 : 500 });
}
