import { Plus, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterChip, FilterRow, ResultCount, withParam } from "@/components/shared/filter-link";
import { SearchInput } from "@/components/shared/search-input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { LinkTabs } from "@/components/ui/tabs";
import { CollabCard } from "@/features/collab/collab-card";
import { COLLAB_KIND_LABELS } from "@/features/collab/kinds";
import { COLLAB_KINDS, COLLAB_TABS } from "@/features/projects/logic";
import { bool, list, oneOf, str, type SP } from "@/lib/search-params";
import { requireViewer } from "@/server/authz/viewer";
import { listCollabPosts } from "@/server/data/collab";

export const metadata: Metadata = { title: "Collab board" };

export default function CollabPage(props: PageProps<"/collab">) {
  return (
    <>
      <PageHeader
        title="Collab board"
        description="Find people to build, research or hack with. Tap “I'm interested” and they'll reach out."
        actions={
          <Button asChild>
            <Link href="/collab/new">
              <Plus /> Post
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<ListSkeleton rows={5} />}>
        <Board searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Board({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const tab = oneOf(sp, "tab", COLLAB_TABS) ?? "open";
  const kind = oneOf(sp, "kind", COLLAB_KINDS);
  const skills = list(sp, "skill");
  const matches = bool(sp, "matches");
  const q = str(sp, "q");
  const posts = await listCollabPosts(viewer, { tab, kind, skills, matches, q });
  const now = new Date();
  const filtered = Boolean(kind || skills.length || matches || q);
  const href = (key: string, value: string | null) => withParam("/collab", sp, key, value);
  const tabHref = (t: string) => (t === "open" ? "/collab" : `/collab?tab=${t}`);

  return (
    <>
      <LinkTabs
        label="Collab lists"
        items={[
          { href: tabHref("open"), label: "Open posts", active: tab === "open" },
          { href: tabHref("yours"), label: "Yours", active: tab === "yours" },
          { href: tabHref("interested"), label: "Interested", active: tab === "interested" },
        ]}
      />
      <Suspense fallback={<div className="mb-3 h-11" />}>
        <SearchInput placeholder="Search posts and skills" className="mb-3" />
      </Suspense>
      <FilterRow className="mb-4">
        <FilterChip href={href("matches", matches ? null : "1")} active={matches}>
          Matches my skills
        </FilterChip>
        {COLLAB_KINDS.map((k) => (
          <FilterChip key={k} href={href("kind", kind === k ? null : k)} active={kind === k}>
            {COLLAB_KIND_LABELS[k]}
          </FilterChip>
        ))}
        {skills.map((s) => (
          <FilterChip key={s} href={href("skill", skills.filter((x) => x !== s).join(",") || null)} active>
            {s} ×
          </FilterChip>
        ))}
      </FilterRow>
      <ResultCount count={posts.length} noun={["post", "posts"]} clearHref={filtered ? tabHref(tab) : null} />
      {posts.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title={
            filtered
              ? "Nothing matches that"
              : tab === "yours"
                ? "You haven't posted yet"
                : tab === "interested"
                  ? "You haven't tapped “I'm interested” yet"
                  : "The board's quiet"
          }
          body={
            filtered
              ? matches
                ? "No open posts want your skills right now. Add more skills to your profile, or post your own."
                : "Try fewer filters."
              : "Need a teammate, a research partner or a hackathon squad? Post it. Takes a minute."
          }
          action={
            <Button asChild variant={filtered ? "secondary" : "primary"}>
              <Link href="/collab/new">
                <Plus /> Post on the board
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {posts.map((p) => (
            <CollabCard key={p.id} post={p} now={now} />
          ))}
        </div>
      )}
    </>
  );
}
