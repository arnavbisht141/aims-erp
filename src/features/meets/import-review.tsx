"use client";
import {
  CircleAlert,
  CircleHelp,
  EllipsisVertical,
  EyeOff,
  RotateCcw,
  TriangleAlert,
  UserSearch,
} from "lucide-react";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Chip } from "@/components/ui/chip";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from "@/components/ui/dropdown";
import { SectionHeader } from "@/components/ui/page-header";
import { Switch } from "@/components/ui/switch";
import { formatDate } from "@/lib/dates";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import {
  commitImport,
  commitMigrationImport,
  discardImport,
  setImportOverwrite,
  updateImportRows,
} from "@/server/actions/attendance";
import type { ImportReview, ReviewRow } from "@/server/data/attendance";
import { MemberPicker } from "./member-picker";

const METHOD_LABELS: Record<string, string> = {
  email: "Email",
  roll: "Roll no.",
  alias: "Known name",
  name: "Name",
  fuzzy: "Close match",
  manual: "Picked",
};

type Update = {
  key: string;
  decision?: { kind: "member"; memberId: string; remember: boolean } | { kind: "ignore" } | { kind: "reset" };
  statusOverride?: "present" | "absent" | null;
};

/**
 * Step 4 (docs/modules/02 §3.3): needs-attention first, then matched, absent, ignored. Every
 * decision is saved to the draft on the server; the summary and sections re-render from it.
 */
export function ImportReviewScreen({ review, backHref }: { review: ImportReview; backHref: string }) {
  const migration = review.source === "csv_migration";
  const update = useAction(updateImportRows);
  const overwrite = useAction(setImportOverwrite);
  const commitMeet = useAction(commitImport);
  const commitPast = useAction(commitMigrationImport);
  const commit = migration
    ? {
        pending: commitPast.pending,
        run: (importId: string, opts: Parameters<typeof commitPast.run>[1]) =>
          commitPast.run({ importId }, opts),
      }
    : {
        pending: commitMeet.pending,
        run: (importId: string, opts: Parameters<typeof commitMeet.run>[1]) =>
          commitMeet.run({ importId }, opts),
      };
  const discard = useAction(discardImport);
  const readOnly = review.status !== "draft";
  const busy = update.pending || commit.pending || discard.pending;
  const send = (updates: Update[]) => void update.run({ importId: review.importId, updates });

  return (
    <div className="flex flex-col gap-8">
      {readOnly ? (
        <p className="rounded-xl border border-border bg-surface-sunken p-4 text-sm text-fg-muted">
          {review.status === "committed"
            ? `Committed${review.committedAt ? ` on ${formatDate(review.committedAt)}` : ""}. This is what was saved.`
            : "This import was discarded. Nothing from it was saved."}
        </p>
      ) : null}
      {review.warnings.length ? (
        <div className="flex gap-3 rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm text-fg">
          <TriangleAlert className="size-5 shrink-0 text-warning" aria-hidden />
          <ul className="flex flex-col gap-1">
            {review.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {review.attention.length ? (
        <section aria-label="Needs you">
          <SectionHeader title="Needs you" count={review.attention.length} />
          <ul className="flex flex-col gap-3">
            {review.attention.map((r) => (
              <AttentionCard key={r.key} row={r} review={review} disabled={busy || readOnly} send={send} />
            ))}
          </ul>
        </section>
      ) : !readOnly ? (
        <p className="flex items-center gap-2 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-sm text-success">
          Every row is sorted. Check the lists below, then commit.
        </p>
      ) : null}

      {review.changes.length ? (
        <section>
          <SectionHeader title="Changes to saved attendance" count={review.changes.length} />
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {review.changes.map((c) => (
              <li key={c.member.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={c.member.name} src={c.member.avatarUrl} size="sm" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{c.member.name}</span>
                    <span className="block text-sm text-fg-subtle">
                      {c.from} → {c.to}
                      {c.manual ? " · marked by hand" : ""}
                    </span>
                  </span>
                </span>
                {c.manual ? (
                  <label className="flex min-h-11 items-center gap-3 text-sm">
                    <Switch
                      checked={c.apply}
                      disabled={overwrite.pending || readOnly}
                      onCheckedChange={(v) =>
                        void overwrite.run({
                          importId: review.importId,
                          memberIds: [c.member.id],
                          overwrite: v,
                        })
                      }
                    />
                    {c.apply ? "Overwrite" : "Keep hand-marked"}
                  </label>
                ) : (
                  <Chip tone="info">Will update</Chip>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {migration && review.groups.length ? (
        <section>
          <SectionHeader title="Meets to create" count={review.groups.length} />
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {review.groups.map((g) => (
              <li key={g.key} className="flex min-h-14 items-center gap-3 px-4 py-2">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{g.title}</span>
                  <span className="text-sm text-fg-subtle">
                    {formatDate(`${g.date}T06:30:00Z`)} · {g.type.replace(/_/g, " ")}
                  </span>
                </span>
                <span className="tabular shrink-0 text-sm text-fg-muted">
                  {g.present} present · {g.absent} absent
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <SectionHeader
          title={migration ? "Matched rows" : "Matched"}
          count={review.matched.filter((r) => r.state === "matched").length}
        />
        {review.matched.length ? (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {review.matched.map((r) => (
              <MatchedRow key={r.key} row={r} review={review} disabled={busy || readOnly} send={send} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-fg-subtle">No matches yet.</p>
        )}
      </section>

      {!migration ? (
        <section>
          <SectionHeader title="Absent (expected, not on the list)" count={review.absentees.length} />
          {review.absentees.length ? (
            <ul className="flex flex-wrap gap-2">
              {review.absentees.map((p) => (
                <li
                  key={p.id}
                  className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface pr-3 pl-1.5 text-sm"
                >
                  <Avatar name={p.name} src={p.avatarUrl} size="xs" />
                  {p.name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-fg-subtle">Everyone expected is on the list.</p>
          )}
        </section>
      ) : null}

      {review.ignoredRows.length || review.ignoredLines.length ? (
        <section>
          <SectionHeader
            title="Ignored lines"
            count={review.ignoredRows.length + review.ignoredLines.length}
          />
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {review.ignoredRows.map((r) => (
              <li key={r.key} className="flex min-h-12 items-center gap-3 px-4 py-2">
                <EyeOff className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-sm">{r.raw}</span>
                  <span className="block text-sm text-fg-subtle">You ignored this</span>
                </span>
                {!readOnly ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => send([{ key: r.key, decision: { kind: "reset" } }])}
                  >
                    <RotateCcw /> Restore
                  </Button>
                ) : null}
              </li>
            ))}
            {review.ignoredLines.map((l) => (
              <li key={`line-${l.line}`} className="flex min-h-12 items-center gap-3 px-4 py-2">
                <span className="tabular w-8 shrink-0 text-right text-sm text-fg-subtle">{l.line}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-sm">{l.raw}</span>
                  <span className="block text-sm text-fg-subtle">{l.reason}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!readOnly ? (
        <div className="sticky bottom-20 z-10 -mx-4 flex flex-col gap-3 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:flex-row sm:items-center sm:justify-between lg:bottom-0">
          <p className="tabular text-sm font-medium" aria-live="polite">
            {migration ? `${review.summary.meets ?? 0} meets · ` : ""}
            {review.summary.present} present · {review.summary.absent} absent ·{" "}
            <span className={review.summary.needYou ? "text-danger" : "text-fg-subtle"}>
              {review.summary.needYou} need you
            </span>
          </p>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() =>
                void discard.run(
                  { importId: review.importId },
                  { success: "Import discarded.", redirectTo: backHref },
                )
              }
            >
              Discard
            </Button>
            <Button
              disabled={busy || review.summary.needYou > 0}
              onClick={() =>
                void commit.run(review.importId, {
                  success: migration
                    ? "Past attendance imported."
                    : `Attendance saved: ${review.summary.present} present, ${review.summary.absent} absent.`,
                  redirectTo: migration
                    ? "/admin/imports/attendance"
                    : review.meet
                      ? `/meets/${review.meet.id}`
                      : backHref,
                })
              }
            >
              {commit.pending
                ? "Saving…"
                : review.summary.needYou
                  ? `Sort ${review.summary.needYou} first`
                  : "Commit attendance"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function RawLine({ row }: { row: ReviewRow }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="font-mono text-sm break-all">{row.raw}</span>
      {row.durationMinutes !== null ? (
        <Chip tone="outline" className="tabular">
          {row.durationMinutes} min
        </Chip>
      ) : null}
      {row.csv ? (
        <Chip tone={row.csv.status === "present" ? "success" : "neutral"}>{row.csv.status}</Chip>
      ) : null}
    </span>
  );
}

function AttentionCard({
  row,
  review,
  disabled,
  send,
}: {
  row: ReviewRow;
  review: ImportReview;
  disabled: boolean;
  send: (u: Update[]) => void;
}) {
  const [searching, setSearching] = useState(row.attention === "unmatched");
  const [remember, setRemember] = useState(Boolean(row.name));
  const pick = (memberId: string) =>
    send([{ key: row.key, decision: { kind: "member", memberId, remember: remember && Boolean(row.name) } }]);
  const Icon =
    row.attention === "borderline" ? TriangleAlert : row.attention === "ambiguous" ? CircleHelp : CircleAlert;
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        <Icon
          className={cn(
            "mt-0.5 size-5 shrink-0",
            row.attention === "unmatched" ? "text-danger" : "text-warning",
          )}
          aria-hidden
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <RawLine row={row} />
          <span className="text-sm text-fg-muted">
            {row.attention === "borderline"
              ? `${row.member?.name ?? "Matched"} was there ${row.durationMinutes} min. Present counts from ${review.thresholdMinutes} min.`
              : row.attention === "ambiguous"
                ? "Could be one of these. Who is it?"
                : "No match on the roster."}
            <span className="text-fg-subtle"> Line {row.line}.</span>
          </span>
        </div>
      </div>

      {row.attention === "borderline" ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={disabled}
            onClick={() => send([{ key: row.key, statusOverride: "present" }])}
          >
            Count as present
          </Button>
          <Button
            variant="secondary"
            disabled={disabled}
            onClick={() => send([{ key: row.key, statusOverride: "absent" }])}
          >
            Mark absent
          </Button>
        </div>
      ) : (
        <>
          {row.candidates.length ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {row.candidates.map((c) => (
                <Button
                  key={c.id}
                  variant="secondary"
                  disabled={disabled}
                  onClick={() => pick(c.id)}
                  className="justify-start"
                >
                  <Avatar name={c.name} src={c.avatarUrl} size="xs" />
                  {c.name}
                  <span className="tabular text-fg-subtle">{Math.round(c.score * 100)}%</span>
                </Button>
              ))}
            </div>
          ) : null}
          {searching ? (
            <MemberPicker
              people={review.people}
              onPick={(p) => pick(p.id)}
              initialQuery={row.name?.split(" ")[0] ?? ""}
              placeholder="Search the roster"
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {!searching ? (
              <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setSearching(true)}>
                <UserSearch /> Someone else
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => send([{ key: row.key, decision: { kind: "ignore" } }])}
            >
              <EyeOff /> Ignore
            </Button>
            {row.name ? (
              <label className="ml-auto flex min-h-11 items-center gap-2 text-sm text-fg-muted">
                <Checkbox checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
                Remember this name
              </label>
            ) : null}
          </div>
        </>
      )}
    </li>
  );
}

function MatchedRow({
  row,
  review,
  disabled,
  send,
}: {
  row: ReviewRow;
  review: ImportReview;
  disabled: boolean;
  send: (u: Update[]) => void;
}) {
  const [changing, setChanging] = useState(false);
  const merged = row.state === "merged";
  const remembered = row.decision?.kind === "member" && row.decision.remember;
  const canRemember = Boolean(row.name) && (row.method === "fuzzy" || row.method === "manual") && row.member;
  return (
    <li className={cn("flex flex-col gap-2 px-4 py-3", merged && "bg-surface-sunken/60")}>
      <div className="flex items-center gap-3">
        {row.member ? <Avatar name={row.member.name} src={row.member.avatarUrl} size="sm" /> : null}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{row.member?.name ?? "Unknown"}</span>
          <span className="truncate font-mono text-xs text-fg-subtle">{row.raw}</span>
        </span>
        <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
          {merged ? <Chip tone="outline">Duplicate, merged</Chip> : null}
          {row.method ? (
            <Chip tone={row.method === "fuzzy" ? "warning" : "neutral"}>
              {METHOD_LABELS[row.method]}
              {row.method === "fuzzy" && row.score ? ` ${Math.round(row.score * 100)}%` : ""}
            </Chip>
          ) : null}
          {row.durationMinutes !== null ? (
            <span className="tabular text-sm text-fg-subtle">{row.durationMinutes}m</span>
          ) : null}
          {!merged && row.status === "absent" ? <Chip tone="danger">Too short</Chip> : null}
          {!merged && row.extra && row.status === "present" ? <Chip tone="info">Extra</Chip> : null}
        </span>
        {!disabled ? (
          <Dropdown>
            <DropdownTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Options for ${row.member?.name ?? "row"}`}>
                <EllipsisVertical />
              </Button>
            </DropdownTrigger>
            <DropdownContent>
              <DropdownItem onSelect={() => setChanging(true)} icon={<UserSearch aria-hidden />}>
                Wrong person
              </DropdownItem>
              {row.verdict === "short" || row.verdict === "borderline" ? (
                <DropdownItem
                  onSelect={() =>
                    send([{ key: row.key, statusOverride: row.status === "present" ? "absent" : "present" }])
                  }
                >
                  {row.status === "present" ? "Mark absent" : "Count as present"}
                </DropdownItem>
              ) : null}
              {row.decision ? (
                <DropdownItem
                  onSelect={() => send([{ key: row.key, decision: { kind: "reset" }, statusOverride: null }])}
                  icon={<RotateCcw aria-hidden />}
                >
                  Undo my changes
                </DropdownItem>
              ) : null}
              <DropdownItem
                onSelect={() => send([{ key: row.key, decision: { kind: "ignore" } }])}
                icon={<EyeOff aria-hidden />}
              >
                Ignore this line
              </DropdownItem>
            </DropdownContent>
          </Dropdown>
        ) : null}
      </div>
      {canRemember && !disabled ? (
        <label className="flex min-h-11 items-center gap-2 self-start text-sm text-fg-muted">
          <Checkbox
            checked={remembered}
            onCheckedChange={(v) =>
              send([
                {
                  key: row.key,
                  decision: { kind: "member", memberId: row.member!.id, remember: v === true },
                },
              ])
            }
          />
          Remember &ldquo;{row.name}&rdquo; as {row.member!.name}
        </label>
      ) : null}
      {changing ? (
        <div className="flex flex-col gap-2">
          <MemberPicker
            people={review.people}
            autoFocus
            onPick={(p) => {
              send([
                { key: row.key, decision: { kind: "member", memberId: p.id, remember: Boolean(row.name) } },
              ]);
              setChanging(false);
            }}
            placeholder="Who is it really?"
          />
          <Button variant="ghost" size="sm" className="self-start" onClick={() => setChanging(false)}>
            Cancel
          </Button>
        </div>
      ) : null}
    </li>
  );
}
