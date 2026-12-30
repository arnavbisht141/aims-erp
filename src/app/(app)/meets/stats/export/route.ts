import type { NextRequest } from "next/server";
import { TIERS } from "@/lib/tiers";
import { can, getViewer } from "@/server/authz/viewer";
import { getAttendanceCsv, type GridFilters } from "@/server/data/attendance";

/** GET /meets/stats/export?… → the attendance grid as CSV (attendance.view_all only; flags, never reasons). */
export async function GET(request: NextRequest) {
  const viewer = await getViewer();
  if (!viewer || !can(viewer, "attendance.view_all")) return new Response("Not found", { status: 404 });
  const sp = request.nextUrl.searchParams;
  const tier = sp.get("tier");
  const year = Number(sp.get("year"));
  const below = Number(sp.get("below"));
  const filters: GridFilters = {
    tier: TIERS.find((t) => t === tier),
    year: year >= 1 && year <= 4 ? year : undefined,
    type: sp.get("type") || undefined,
    below: below > 0 && below <= 100 ? below : undefined,
    range: sp.get("range") === "all" ? "all" : "year",
  };
  const csv = await getAttendanceCsv(viewer, filters);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="aims-attendance-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
