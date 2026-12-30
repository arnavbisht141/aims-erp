"use client";
import { Check, Ellipsis, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChipInput } from "@/components/ui/chip-input";
import { Chip } from "@/components/ui/chip";
import {
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownSeparator,
  DropdownTrigger,
} from "@/components/ui/dropdown";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { pluralise } from "@/lib/format";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import {
  deleteOpenRole,
  requestToJoin,
  saveOpenRole,
  setOpenRoleStatus,
  withdrawJoinRequest,
} from "@/server/actions/projects";
import { Stepper } from "./form-parts";

type Role = {
  id: string;
  title: string;
  skills: string[];
  slots: number;
  status: "open" | "filled" | "closed";
};

/**
 * Open roles on the project page: members ask to join with an optional note; leads add, edit,
 * close and reopen roles. A `?join=<roleId>` link (from the Open roles tab) opens the request sheet.
 */
export function RolesPanel({
  projectId,
  roles,
  myRequest,
  canRequestJoin,
  canManage,
  autoOpenRoleId,
  skillSuggestions,
  mySkills,
}: {
  projectId: string;
  roles: Role[];
  myRequest: { id: string; roleId: string | null; roleTitle: string | null } | null;
  canRequestJoin: boolean;
  canManage: boolean;
  autoOpenRoleId: string | null;
  skillSuggestions: string[];
  mySkills: string[];
}) {
  const autoRole =
    autoOpenRoleId && canRequestJoin && !myRequest
      ? (roles.find((r) => r.id === autoOpenRoleId && r.status === "open") ?? null)
      : null;
  const [asking, setAsking] = useState<Role | null>(autoRole);
  const [editing, setEditing] = useState<Role | "new" | null>(null);
  const withdraw = useAction(withdrawJoinRequest);
  const status = useAction(setOpenRoleStatus);
  const remove = useAction(deleteOpenRole);
  const mine = new Set(mySkills.map((s) => s.toLowerCase()));

  return (
    <div className="flex flex-col gap-3">
      {roles.length === 0 ? (
        <p className="text-sm text-fg-subtle">
          {canManage ? "No open roles. Add one when you need people." : "No open roles right now."}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {roles.map((r) => {
            const isMine = myRequest?.roleId === r.id;
            const open = r.status === "open" && r.slots > 0;
            return (
              <li
                key={r.id}
                className={cn(
                  "rounded-xl border border-border bg-surface p-3",
                  !open && "bg-surface-sunken/60",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">{r.title}</p>
                    <p className="tabular text-sm text-fg-subtle">
                      {open
                        ? `${pluralise(r.slots, "spot")} left`
                        : r.status === "filled"
                          ? "Filled"
                          : "Closed"}
                    </p>
                  </div>
                  {canManage ? (
                    <Dropdown>
                      <DropdownTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Manage ${r.title}`}
                          disabled={status.pending || remove.pending}
                        >
                          <Ellipsis />
                        </Button>
                      </DropdownTrigger>
                      <DropdownContent>
                        <DropdownItem icon={<Pencil />} onSelect={() => setEditing(r)}>
                          Edit role
                        </DropdownItem>
                        {r.status === "open" ? (
                          <DropdownItem
                            icon={<X />}
                            onSelect={() =>
                              void status.run(
                                { projectId, roleId: r.id, status: "closed" },
                                { success: "Role closed." },
                              )
                            }
                          >
                            Close role
                          </DropdownItem>
                        ) : (
                          <DropdownItem
                            icon={<RotateCcw />}
                            onSelect={() =>
                              void status.run(
                                { projectId, roleId: r.id, status: "open" },
                                { success: "Role reopened." },
                              )
                            }
                          >
                            Reopen role
                          </DropdownItem>
                        )}
                        <DropdownSeparator />
                        <DropdownItem
                          icon={<Trash2 />}
                          danger
                          onSelect={() =>
                            void remove.run({ projectId, roleId: r.id }, { success: "Role deleted." })
                          }
                        >
                          Delete role
                        </DropdownItem>
                      </DropdownContent>
                    </Dropdown>
                  ) : null}
                </div>
                {r.skills.length ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {r.skills.map((s) => {
                      const match = mine.has(s.toLowerCase());
                      return (
                        <span
                          key={s}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs",
                            match ? "bg-accent-soft text-accent-ink" : "border border-border text-fg-muted",
                          )}
                        >
                          {match ? <Check className="size-3" aria-label="You have this skill" /> : null}
                          {s}
                        </span>
                      );
                    })}
                  </div>
                ) : null}
                {canRequestJoin && open ? (
                  <div className="mt-3">
                    {isMine ? (
                      <div className="flex items-center justify-between gap-2">
                        <Chip tone="warning">Requested. Waiting on the leads</Chip>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={withdraw.pending}
                          onClick={() =>
                            myRequest &&
                            void withdraw.run({ requestId: myRequest.id }, { success: "Request withdrawn." })
                          }
                        >
                          Withdraw
                        </Button>
                      </div>
                    ) : myRequest ? (
                      <p className="text-sm text-fg-subtle">
                        You’ve asked to join as {myRequest.roleTitle ?? "another role"}.
                      </p>
                    ) : (
                      <Button variant="soft" className="w-full" onClick={() => setAsking(r)}>
                        Request to join
                      </Button>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {canManage ? (
        <Button variant="secondary" size="sm" className="self-start" onClick={() => setEditing("new")}>
          <Plus /> Add a role
        </Button>
      ) : null}
      <RequestSheet projectId={projectId} role={asking} onClose={() => setAsking(null)} />
      {editing ? (
        <RoleSheet
          projectId={projectId}
          role={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          skillSuggestions={skillSuggestions}
        />
      ) : null}
    </div>
  );
}

function RequestSheet({
  projectId,
  role,
  onClose,
}: {
  projectId: string;
  role: Role | null;
  onClose: () => void;
}) {
  const [message, setMessage] = useState("");
  const { run, pending, errorFor } = useAction(requestToJoin);
  return (
    <Sheet
      open={!!role}
      onOpenChange={(o) => !o && onClose()}
      title={role ? `Join as ${role.title}` : "Request to join"}
      description="The leads get a notification and decide. Say why you'd be good at it."
      footer={
        <Button
          className="w-full"
          disabled={pending || !role}
          onClick={() =>
            role &&
            void run(
              { projectId, roleId: role.id, message: message || undefined },
              {
                success: "Request sent. The leads will get back to you.",
                onSuccess: () => {
                  setMessage("");
                  onClose();
                },
              },
            )
          }
        >
          {pending ? "Sending…" : "Send request"}
        </Button>
      }
    >
      <Field label="A note for the leads" htmlFor="join-msg" optional error={errorFor("message")}>
        <Textarea
          id="join-msg"
          value={message}
          maxLength={400}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="I've done two FastAPI projects and I'm free on weekends."
        />
      </Field>
    </Sheet>
  );
}

function RoleSheet({
  projectId,
  role,
  onClose,
  skillSuggestions,
}: {
  projectId: string;
  role: Role | null;
  onClose: () => void;
  skillSuggestions: string[];
}) {
  const [title, setTitle] = useState(role?.title ?? "");
  const [skills, setSkills] = useState<string[]>(role?.skills ?? []);
  const [slots, setSlots] = useState(Math.max(1, role?.slots ?? 1));
  const { run, pending, errorFor } = useAction(saveOpenRole);
  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={role ? "Edit role" : "Add an open role"}
      description="Open roles show on the board, and to people whose skills match."
      footer={
        <Button
          className="w-full"
          disabled={pending}
          onClick={() =>
            void run(
              { projectId, roleId: role?.id, title, skills, slots },
              { success: role ? "Role updated." : "Role added.", onSuccess: onClose },
            )
          }
        >
          {pending ? "Saving…" : role ? "Save role" : "Add role"}
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Role" htmlFor="role-title" error={errorFor("title")}>
          <Input
            id="role-title"
            value={title}
            maxLength={60}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Frontend dev"
          />
        </Field>
        <Field label="Skills that help" htmlFor="role-skills" optional error={errorFor("skills")}>
          <ChipInput
            id="role-skills"
            value={skills}
            onChange={setSkills}
            suggestions={skillSuggestions}
            max={8}
          />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">How many people?</span>
          <Stepper label="Slots" value={slots} onChange={setSlots} />
        </div>
        {errorFor("slots") ? (
          <p role="alert" className="text-sm text-danger">
            {errorFor("slots")}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}
