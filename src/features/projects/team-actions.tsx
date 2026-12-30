"use client";
import { Crown, Ellipsis, GraduationCap, LogOut, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from "@/components/ui/dropdown";
import { useAction } from "@/lib/use-action";
import { handOverLead, joinAsMentor, leaveProject, removeTeamMember } from "@/server/actions/projects";

/** Per-member menu for leads: make lead (hand over or add a co-lead), or remove from the team. */
export function TeamMemberMenu({
  projectId,
  memberId,
  name,
  viewerIsLead,
  canAddCoLead,
}: {
  projectId: string;
  memberId: string;
  name: string;
  viewerIsLead: boolean;
  canAddCoLead: boolean;
}) {
  const lead = useAction(handOverLead);
  const remove = useAction(removeTeamMember);
  const first = name.split(" ")[0] ?? name;
  return (
    <Dropdown>
      <DropdownTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Manage ${name}`}
          disabled={lead.pending || remove.pending}
        >
          <Ellipsis />
        </Button>
      </DropdownTrigger>
      <DropdownContent>
        {viewerIsLead ? (
          <DropdownItem
            icon={<Crown />}
            onSelect={() =>
              void lead.run({ projectId, memberId, stepDown: true }, { success: `${first} leads it now.` })
            }
          >
            Hand over lead to {first}
          </DropdownItem>
        ) : null}
        {canAddCoLead ? (
          <DropdownItem
            icon={<Crown />}
            onSelect={() =>
              void lead.run(
                { projectId, memberId, stepDown: false },
                { success: `${first} is now a co-lead.` },
              )
            }
          >
            Make {first} a co-lead
          </DropdownItem>
        ) : null}
        <DropdownItem
          icon={<UserMinus />}
          danger
          onSelect={() => void remove.run({ projectId, memberId }, { success: `${first} is off the team.` })}
        >
          Remove from team
        </DropdownItem>
      </DropdownContent>
    </Dropdown>
  );
}

export function LeaveProjectButton({
  projectId,
  blockedReason,
}: {
  projectId: string;
  blockedReason: string | null;
}) {
  const { run, pending } = useAction(leaveProject);
  return (
    <div className="flex flex-col gap-1">
      <Button
        variant="ghost"
        size="sm"
        className="self-start text-fg-muted"
        disabled={pending || !!blockedReason}
        onClick={() => void run({ projectId }, { success: "You left the project." })}
      >
        <LogOut /> Leave project
      </Button>
      {blockedReason ? <p className="text-xs text-fg-subtle">{blockedReason}</p> : null}
    </div>
  );
}

export function MentorButton({ projectId }: { projectId: string }) {
  const { run, pending } = useAction(joinAsMentor);
  return (
    <Button
      variant="secondary"
      className="w-full"
      disabled={pending}
      onClick={() => void run({ projectId }, { success: "You're mentoring this one. The leads know." })}
    >
      <GraduationCap /> Mentor this project
    </Button>
  );
}
