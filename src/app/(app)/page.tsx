import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { BadgeCelebration } from "@/features/home/badge-celebration";
import { Announcements, ForYou, Greeting, NeedsYou, RunTheSociety, UpNext } from "@/features/home/sections";
import { requireViewer } from "@/server/authz/viewer";
import { getHomeFeed } from "@/server/data/home";

/**
 * Home (docs/08 §6): a personal feed, not a KPI dashboard. Greeting → Up next → Needs you → For you →
 * Announcements and wins, then "Run the society" for people who run something, below their own items.
 */
export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const viewer = await requireViewer();
  const now = new Date();
  const feed = await getHomeFeed(viewer, now);
  return (
    <div className="flex flex-col gap-8">
      <Greeting name={viewer.name} needsYou={feed.needsYou.length} now={now} />
      <UpNext meet={feed.upNext} now={now} />
      <NeedsYou items={feed.needsYou} now={now} />
      <ForYou forYou={feed.forYou} now={now} />
      <Announcements
        items={feed.announcements}
        shipped={feed.shipped}
        now={now}
        canPost={feed.canPostAnnouncement}
      />
      {feed.canSeeSociety ? <RunTheSociety items={feed.society} /> : null}
      <BadgeCelebration badges={feed.badges} />
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-label="Loading your home">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-5 w-56" />
      </div>
      <Skeleton className="h-28 w-full rounded-xl" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    </div>
  );
}
