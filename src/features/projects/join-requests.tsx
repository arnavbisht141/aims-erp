"use client";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useAction } from "@/lib/use-action";
import { decideJoinRequest } from "@/server/actions/projects";

type Request = {
  id: string;
  member: { id: string; name: string; avatarUrl: string | null; skills: string[] };
  roleTitle: string | null;
  message: string | null;
  ago: string;
};

/** Pending join requests, for leads and council only (the DAL sends an empty list to everyone else). */
export function JoinRequestList({ requests }: { requests: Request[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {requests.map((r) => (
        <JoinRequestItem key={r.id} r={r} />
      ))}
    </ul>
  );
}

function JoinRequestItem({ r }: { r: Request }) {
  const { run, pending } = useAction(decideJoinRequest);
  const first = r.member.name.split(" ")[0] ?? r.member.name;
  return (
    <li className="rounded-xl border border-border bg-surface p-3">
      <div className="flex items-start gap-3">
        <Avatar name={r.member.name} src={r.member.avatarUrl} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="text-sm">
            <Link href={`/people/${r.member.id}`} className="font-medium hover:underline">
              {r.member.name}
            </Link>
            <span className="text-fg-subtle"> wants to join{r.roleTitle ? ` as ${r.roleTitle}` : ""}</span>
          </p>
          <p className="text-xs text-fg-subtle">{r.ago}</p>
        </div>
      </div>
      {r.message ? (
        <p className="mt-2 rounded-lg bg-surface-sunken px-3 py-2 text-sm text-pretty">“{r.message}”</p>
      ) : null}
      {r.member.skills.length ? (
        <p className="mt-2 truncate text-xs text-fg-subtle">{r.member.skills.slice(0, 5).join(" · ")}</p>
      ) : null}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            void run({ requestId: r.id, decision: "accept" }, { success: `${first}'s on the team.` })
          }
        >
          Accept
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() =>
            void run(
              { requestId: r.id, decision: "decline" },
              { success: "Declined. We'll let them know gently." },
            )
          }
        >
          Decline
        </Button>
      </div>
    </li>
  );
}
