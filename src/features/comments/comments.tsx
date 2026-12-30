import { SectionHeader } from "@/components/ui/page-header";
import type { Viewer } from "@/server/authz/access";
import { listComments } from "@/server/data/comments";
import type { CommentParentType } from "./schema";
import { CommentThread } from "./thread";

export type { CommentParentType } from "./schema";

/**
 * Comment thread for any parent (docs/modules/06). Async server component: loads comments through
 * the comments DAL (which re-checks the parent's visibility) and renders the client thread.
 * Renders nothing when the viewer can't see the parent.
 * CONTRACT: other modules embed `<Comments viewer={viewer} parentType="meet" parentId={id} />`.
 */
export async function Comments({
  viewer,
  parentType,
  parentId,
}: {
  viewer: Viewer;
  parentType: CommentParentType;
  parentId: string;
}) {
  const thread = await listComments(viewer, parentType, parentId);
  if (!thread) return null;
  return (
    <section aria-label="Comments" className="flex flex-col">
      <SectionHeader title="Comments" count={thread.comments.length} />
      <CommentThread
        parentType={parentType}
        parentId={parentId}
        comments={thread.comments}
        canPost={thread.canPost}
        mentionOptions={thread.mentionOptions}
        now={new Date().toISOString()}
        viewer={{
          id: viewer.memberId,
          name: viewer.name,
          avatarUrl: viewer.avatarUrl,
          honorable: viewer.tier === "honorable",
        }}
      />
    </section>
  );
}
