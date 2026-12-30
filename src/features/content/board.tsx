"use client";
import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition, type DragEvent } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { useMediaQuery } from "@/components/ui/use-media-query";
import { formatShortDate } from "@/lib/dates";
import { firstName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { updateContentStatus } from "@/server/actions/content";
import type { ContentCard } from "@/server/data/content";
import { CONTENT_PLATFORM_LABELS, CONTENT_STATUSES, type ContentStatus } from "./schema";
import { CONTENT_STATUS_DEFS } from "./status";
import { StatusMenu } from "./status-menu";

type Move = { id: string; status: ContentStatus };

/** Move an item along the pipeline with an optimistic update and a toast. Shared by the board and the detail page. */
export function useContentMove() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  function move(id: string, status: ContentStatus, optimistic: (m: Move) => void) {
    startTransition(async () => {
      optimistic({ id, status });
      const res = await updateContentStatus({ itemId: id, status });
      if (!res.ok) {
        if (res.error.code === "unauthenticated") router.push("/sign-in");
        else toast.error(res.error.message);
        return;
      }
      toast.success(
        status === "posted"
          ? "Marked as posted. Nice."
          : `Moved to ${CONTENT_STATUS_DEFS[status].label.toLowerCase()}.`,
      );
    });
  }
  return { move, pending };
}

/**
 * Columns by status. A status menu on every card you can edit (the phone way, docs/modules/09 §3),
 * plus drag and drop between columns where there's a mouse.
 */
export function ContentBoard({ board }: { board: Record<ContentStatus, ContentCard[]> }) {
  const all = CONTENT_STATUSES.flatMap((s) => board[s]);
  const [cards, apply] = useOptimistic(all, (state, m: Move) =>
    state.map((c) => (c.id === m.id ? { ...c, status: m.status } : c)),
  );
  const { move } = useContentMove();
  const canDrag = useMediaQuery("(pointer: fine)");
  const [over, setOver] = useState<ContentStatus | null>(null);

  function onDrop(e: DragEvent, status: ContentStatus) {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("application/x-content-id");
    const card = cards.find((c) => c.id === id);
    if (card && card.canEdit && card.status !== status) move(id, status, apply);
  }

  return (
    <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0">
      {CONTENT_STATUSES.map((status) => {
        const def = CONTENT_STATUS_DEFS[status];
        const Icon = def.icon;
        const column = cards.filter((c) => c.status === status);
        return (
          <div
            key={status}
            className={cn(
              "flex w-[82vw] max-w-80 shrink-0 snap-start flex-col rounded-xl bg-surface-sunken p-2 transition-colors sm:w-72",
              over === status && "ring-2 ring-accent/40",
            )}
            onDragOver={
              canDrag
                ? (e) => {
                    if (!e.dataTransfer.types.includes("application/x-content-id")) return;
                    e.preventDefault();
                    if (over !== status) setOver(status);
                  }
                : undefined
            }
            onDragLeave={
              canDrag
                ? (e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(null)
                : undefined
            }
            onDrop={canDrag ? (e) => onDrop(e, status) : undefined}
          >
            <h2 className="flex items-center gap-2 px-2 py-2 text-sm font-semibold">
              <Icon className="size-4 text-fg-subtle" aria-hidden />
              {def.label}
              <span className="tabular font-normal text-fg-subtle">{column.length}</span>
            </h2>
            <ul className="flex min-h-24 flex-col gap-2">
              {column.map((c) => (
                <li
                  key={c.id}
                  draggable={canDrag && c.canEdit}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("application/x-content-id", c.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => setOver(null)}
                  className={cn(
                    "rounded-lg border border-border bg-surface p-3",
                    canDrag && c.canEdit && "cursor-grab active:cursor-grabbing",
                  )}
                >
                  <Link
                    href={`/content/${c.id}`}
                    className="block text-sm font-medium text-fg hover:underline"
                  >
                    {c.title}
                  </Link>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-subtle">
                    <span>{CONTENT_PLATFORM_LABELS[c.platform]}</span>
                    {c.plannedFor ? (
                      <span className="inline-flex items-center gap-1">
                        · <CalendarDays className="size-3.5" aria-hidden /> {formatShortDate(c.plannedFor)}
                      </span>
                    ) : null}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    {c.canEdit ? (
                      <StatusMenu
                        status={c.status}
                        label={c.title}
                        onChange={(next) => move(c.id, next, apply)}
                      />
                    ) : (
                      <span />
                    )}
                    {c.owner ? (
                      <span
                        className="inline-flex items-center gap-1.5 text-xs text-fg-muted"
                        title={`Owner: ${c.owner.name}`}
                      >
                        <Avatar name={c.owner.name} src={c.owner.avatarUrl} size="xs" />
                        <span className="max-w-24 truncate">{firstName(c.owner.name)}</span>
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
