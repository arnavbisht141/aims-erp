import { Clapperboard, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { LinkTabs } from "@/components/ui/tabs";
import { ContentBoard } from "@/features/content/board";
import { ContentCalendar } from "@/features/content/calendar";
import { CONTENT_STATUSES } from "@/features/content/schema";
import { istDateString } from "@/lib/dates";
import { oneOf, str, type SP } from "@/lib/search-params";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { listContentBoard, listContentForMonth } from "@/server/data/content";

export const metadata: Metadata = { title: "Content calendar" };

const DESCRIPTION = "What's going out on AIMS socials, and when.";

export default function ContentPage(props: PageProps<"/content">) {
  return (
    <>
      <Suspense fallback={<PageHeader title="Content calendar" description={DESCRIPTION} />}>
        <Header />
      </Suspense>
      <Suspense fallback={<ListSkeleton rows={6} />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Header() {
  const viewer = await requireViewer();
  return (
    <PageHeader
      title="Content calendar"
      description={DESCRIPTION}
      actions={
        can(viewer, "content.manage") ? (
          <Button asChild>
            <Link href="/content/new">
              <Plus /> Add content
            </Link>
          </Button>
        ) : null
      }
    />
  );
}

function parseMonth(value: string | undefined, today: string): { year: number; month: number } {
  const m = value?.match(/^(\d{4})-(\d{2})$/);
  const year = Number(m?.[1] ?? today.slice(0, 4));
  const month = Number(m?.[2] ?? today.slice(5, 7));
  if (year < 2000 || year > 2100 || month < 1 || month > 12)
    return { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
  return { year, month };
}

async function Content({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  if (!can(viewer, "content.view")) return <NotForYou who="AIMS members" />;
  const sp = await searchParams;
  const view = oneOf(sp, "view", ["calendar", "board"] as const) ?? "calendar";
  const today = istDateString(new Date());
  const { year, month } = parseMonth(str(sp, "month"), today);
  const monthParam = `${year}-${String(month).padStart(2, "0")}`;

  const tabs = (
    <LinkTabs
      label="Content views"
      items={[
        { href: `/content?month=${monthParam}`, label: "Calendar", active: view === "calendar" },
        { href: "/content?view=board", label: "Board", active: view === "board" },
      ]}
    />
  );

  if (view === "board") {
    const board = await listContentBoard(viewer);
    if (!board) return <NotForYou who="AIMS members" />;
    const total = CONTENT_STATUSES.reduce((n, s) => n + board[s].length, 0);
    return (
      <>
        {tabs}
        {total === 0 ? (
          <EmptyState
            icon={Clapperboard}
            title="Nothing in the pipeline"
            body="Got an idea for a reel? Reel managers can add it here."
          />
        ) : (
          <ContentBoard board={board} />
        )}
      </>
    );
  }

  const data = await listContentForMonth(viewer, year, month);
  if (!data) return <NotForYou who="AIMS members" />;
  return (
    <>
      {tabs}
      <ContentCalendar
        year={year}
        month={month}
        items={data.items}
        unscheduled={data.unscheduled}
        today={today}
        hrefFor={(m) => `/content?month=${m}`}
      />
    </>
  );
}
