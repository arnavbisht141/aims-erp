"use client";
import { Ellipsis, Eye, EyeOff, Flag } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from "@/components/ui/dropdown";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { REPORT_LABELS, REPORT_REASONS, type ReportReason } from "@/lib/schemas/opportunities";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { reportOpportunity, setOpportunityHidden } from "@/server/actions/opportunities";

/**
 * "More" menu on an opportunity: anyone (but the poster) can report it; moderators can hide or
 * unhide it. Hiding takes an optional reason that only the poster and moderators see.
 */
export function OpportunityMenu({
  id,
  canReport,
  canModerate,
  hidden,
  myReport,
}: {
  id: string;
  canReport: boolean;
  canModerate: boolean;
  hidden: boolean;
  myReport: ReportReason | null;
}) {
  const [reportOpen, setReportOpen] = useState(false);
  const [hideOpen, setHideOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(myReport);
  const [hideReason, setHideReason] = useState("");
  const report = useAction(reportOpportunity);
  const hide = useAction(setOpportunityHidden);

  if (!canReport && !canModerate) return null;

  return (
    <>
      <Dropdown>
        <DropdownTrigger asChild>
          <Button variant="secondary" size="icon" aria-label="More options">
            <Ellipsis />
          </Button>
        </DropdownTrigger>
        <DropdownContent>
          {canReport ? (
            <DropdownItem icon={<Flag />} onSelect={() => setReportOpen(true)}>
              {myReport ? "Update your report" : "Report this post"}
            </DropdownItem>
          ) : null}
          {canModerate && !hidden ? (
            <DropdownItem icon={<EyeOff />} danger onSelect={() => setHideOpen(true)}>
              Hide post
            </DropdownItem>
          ) : null}
          {canModerate && hidden ? (
            <DropdownItem
              icon={<Eye />}
              onSelect={() => void hide.run({ id, hidden: false }, { success: "Visible to everyone again." })}
            >
              Unhide post
            </DropdownItem>
          ) : null}
        </DropdownContent>
      </Dropdown>

      <Sheet
        open={reportOpen}
        onOpenChange={setReportOpen}
        title="Report this post"
        description="Moderators will take a look. The poster won't see who reported it."
        footer={
          <Button
            className="w-full sm:w-auto"
            disabled={!reason || report.pending}
            onClick={() =>
              reason &&
              void report.run(
                { id, reason },
                { success: "Thanks. Moderators will take a look.", onSuccess: () => setReportOpen(false) },
              )
            }
          >
            {report.pending ? "Sending…" : "Send report"}
          </Button>
        }
      >
        <div role="radiogroup" aria-label="Reason" className="flex flex-col gap-2">
          {REPORT_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={reason === r}
              onClick={() => setReason(r)}
              className={cn(
                "flex min-h-12 items-center rounded-lg border px-4 text-left text-sm font-medium transition-colors",
                reason === r
                  ? "border-accent bg-accent-soft text-accent-ink"
                  : "border-border hover:border-border-strong",
              )}
            >
              {REPORT_LABELS[r]}
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet
        open={hideOpen}
        onOpenChange={setHideOpen}
        title="Hide this post?"
        description="It disappears for everyone except the poster and moderators. You can unhide it later."
        footer={
          <Button
            variant="danger"
            className="w-full sm:w-auto"
            disabled={hide.pending}
            onClick={() =>
              void hide.run(
                { id, hidden: true, reason: hideReason || undefined },
                {
                  success: "Hidden. Only the poster and moderators can see it now.",
                  onSuccess: () => setHideOpen(false),
                },
              )
            }
          >
            {hide.pending ? "Hiding…" : "Hide post"}
          </Button>
        }
      >
        <Field
          label="Tell the poster why"
          htmlFor="hide-reason"
          optional
          hint="They'll see this on their post."
        >
          <Textarea
            id="hide-reason"
            value={hideReason}
            maxLength={300}
            onChange={(e) => setHideReason(e.target.value)}
          />
        </Field>
      </Sheet>
    </>
  );
}
