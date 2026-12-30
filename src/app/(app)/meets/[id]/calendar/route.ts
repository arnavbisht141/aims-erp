import type { NextRequest } from "next/server";
import { buildIcs } from "@/features/meets/calendar";
import { slugify } from "@/lib/format";
import { getViewer } from "@/server/authz/viewer";
import { getMeetCalendarData } from "@/server/data/meets";
import { appUrl } from "@/server/env";

/** GET /meets/:id/calendar → an .ics file for meets the viewer can see (404 otherwise, never 403). */
export async function GET(_request: NextRequest, ctx: RouteContext<"/meets/[id]/calendar">) {
  const viewer = await getViewer();
  const { id } = await ctx.params;
  if (!viewer || !/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const meet = await getMeetCalendarData(viewer, id);
  if (!meet) return new Response("Not found", { status: 404 });
  return new Response(buildIcs(meet, `${appUrl()}/meets/${meet.id}`), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slugify(meet.title) || "meet"}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
