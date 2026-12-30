import { PersonChip } from "@/components/shared/person-chip";
import { Card, CardSection } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status";
import { pluralise } from "@/lib/format";
import { PROGRESS_DEFS } from "@/features/learning/status";
import type { AssignOption, ResourceDetail } from "@/server/data/resources";
import { AssignSheet } from "./assign-sheet";

const SHOWN = 8;

/**
 * Who it's assigned to (assigners and learning.view_all holders). Per-person status appears only
 * when the server included it, i.e. for learning.view_all (03 §5.8).
 */
export function AssignPanel({
  r,
  options,
  today,
}: {
  r: ResourceDetail;
  options: AssignOption[] | null;
  today: string;
}) {
  const assignees = r.assignees ?? [];
  const done = assignees.filter((a) => a.status === "completed").length;
  return (
    <Card>
      <CardSection className="flex flex-col gap-4">
        <div>
          <h2 className="text-base font-semibold">Assigned to</h2>
          <p className="tabular text-sm text-fg-muted">
            {assignees.length === 0
              ? "Nobody yet."
              : r.assigneeStatusVisible
                ? `${pluralise(assignees.length, "person", "people")} · ${done} done`
                : pluralise(assignees.length, "person", "people")}
          </p>
        </div>
        {assignees.length ? (
          <ul className="flex flex-col gap-2">
            {assignees.slice(0, SHOWN).map((a) => (
              <li key={a.id} className="flex min-h-9 items-center justify-between gap-2">
                <PersonChip person={a} />
                {a.status ? <StatusBadge status={PROGRESS_DEFS[a.status]} /> : null}
              </li>
            ))}
            {assignees.length > SHOWN ? (
              <li className="text-sm text-fg-subtle">and {assignees.length - SHOWN} more</li>
            ) : null}
          </ul>
        ) : null}
        {r.canAssign && options ? (
          <AssignSheet resourceId={r.id} title={r.title} options={options} today={today} />
        ) : null}
        {r.assigneeStatusVisible ? (
          <p className="text-xs text-fg-subtle">
            Progress is visible to the person, co-heads, council and honorable members.
          </p>
        ) : null}
      </CardSection>
    </Card>
  );
}
