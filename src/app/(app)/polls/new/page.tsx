import type { Metadata } from "next";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { PollForm } from "@/features/polls/poll-form";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";

export const metadata: Metadata = { title: "New poll" };

export default function NewPollPage() {
  return (
    <>
      <PageHeader title="Create a poll" description="One question, a few options, one tap to vote." />
      <Suspense fallback={<DetailSkeleton />}>
        <Content />
      </Suspense>
    </>
  );
}

async function Content() {
  const viewer = await requireViewer();
  if (!can(viewer, "poll.create")) return <NotForYou who="council and poll managers" />;
  return <PollForm now={new Date().toISOString()} />;
}
