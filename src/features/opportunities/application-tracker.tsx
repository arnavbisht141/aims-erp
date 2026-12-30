"use client";
import { Lock, PartyPopper } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardSection } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { StatusBadge } from "@/components/ui/status";
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type OpportunityType,
} from "@/lib/schemas/opportunities";
import { useAction } from "@/lib/use-action";
import { setApplicationStatus, shareWin } from "@/server/actions/opportunities";
import { applicationLabel, applicationStatusDef } from "./meta";

const BADGE_NAMES: Partial<Record<OpportunityType, string>> = {
  internship: "Got the Internship",
  job: "Got the Internship",
  hackathon: "Hackathon Winner",
  competition: "Hackathon Winner",
};

/**
 * Your own application tracker (module 04). Private by default: only you and
 * `opportunity.view_applications` see your status. "Selected" offers "Share the win?", the only
 * way an outcome becomes public (03 §5.6).
 */
export function ApplicationTracker({
  opportunityId,
  title,
  type,
  initial,
}: {
  opportunityId: string;
  title: string;
  type: OpportunityType;
  initial: { status: ApplicationStatus; sharePublicly: boolean } | null;
}) {
  const [status, setStatus] = useState<ApplicationStatus | null>(initial?.status ?? null);
  const [shared, setShared] = useState(initial?.sharePublicly ?? false);
  const [shareOpen, setShareOpen] = useState(false);
  const track = useAction(setApplicationStatus);
  const share = useAction(shareWin);

  function update(next: ApplicationStatus | null) {
    const prev = status;
    setStatus(next);
    void track
      .run(
        { opportunityId, status: next },
        {
          success:
            next === null
              ? "Stopped tracking."
              : next === "applied" && prev === null
                ? "Tracking it. Good luck."
                : undefined,
          onSuccess: (data) => {
            if (data.promptShare) setShareOpen(true);
          },
        },
      )
      .then((res) => {
        if (!res.ok) setStatus(prev);
      });
  }

  const badge = BADGE_NAMES[type];

  return (
    <Card>
      <CardSection className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Your application</h2>
          {status ? <StatusBadge status={applicationStatusDef(status, type)} /> : null}
        </div>
        {status === null ? (
          <>
            <p className="text-sm text-fg-muted">Applied? Track it here and update it as you hear back.</p>
            <Button variant="soft" onClick={() => update("applied")} disabled={track.pending}>
              I applied
            </Button>
          </>
        ) : (
          <>
            <label className="flex flex-col gap-2 text-sm font-medium">
              Status
              <Select
                value={status}
                onChange={(e) => update(e.target.value as ApplicationStatus)}
                disabled={track.pending}
              >
                {APPLICATION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {applicationLabel(s, type)}
                  </option>
                ))}
              </Select>
            </label>
            {status === "selected" && !shared ? (
              <Button onClick={() => setShareOpen(true)}>
                <PartyPopper aria-hidden /> Share the win
              </Button>
            ) : null}
            {status === "selected" && shared ? (
              <p className="text-sm text-success">Shared with AIMS. Congrats again 🎉</p>
            ) : null}
            <Button
              variant="link"
              className="self-start"
              onClick={() => update(null)}
              disabled={track.pending}
            >
              Stop tracking
            </Button>
          </>
        )}
        <p className="flex items-start gap-2 text-xs text-fg-subtle">
          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Only you, council and honorable members see your status. Everyone else sees totals.
        </p>
      </CardSection>

      <Sheet
        open={shareOpen}
        onOpenChange={setShareOpen}
        title="Share the win? 🎉"
        description={`You got ${applicationLabel("selected", type).toLowerCase()} for ${title}. Want to tell AIMS?`}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setShareOpen(false)}>
              Keep it private
            </Button>
            <Button
              disabled={share.pending}
              onClick={() =>
                void share.run(
                  { opportunityId },
                  {
                    onSuccess: () => {
                      setShared(true);
                      setShareOpen(false);
                      toast.success("Posted. Enjoy the congrats 🎉");
                    },
                  },
                )
              }
            >
              {share.pending ? "Sharing…" : "Share it"}
            </Button>
          </div>
        }
      >
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm text-fg-muted">
          <li>A celebration post goes up on everyone&apos;s Home.</li>
          {badge ? <li>You get the {badge} badge on your profile.</li> : null}
          <li>Your other applications stay private.</li>
        </ul>
      </Sheet>
    </Card>
  );
}
