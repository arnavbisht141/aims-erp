"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Chip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { useAction } from "@/lib/use-action";
import { grantRole, revokeRole, saveRoleDefinition } from "@/server/actions/admin";
import { ADMIN_ONLY, PERMISSION_GROUPS, PERMISSIONS, type Permission } from "@/server/authz/permissions";
import { ConfirmButton } from "./confirm-button";
import { MemberPicker, type MemberOption } from "./member-picker";
import { formatUntil } from "./options";

/** "attendance.excuse_review" → "Attendance: excuse review". */
export function permissionLabel(p: string): string {
  const [noun = "", verb = ""] = p.split(".");
  const n = noun.charAt(0).toUpperCase() + noun.slice(1);
  return `${n}: ${verb.replace(/_/g, " ")}`;
}

const GROUPED = PERMISSION_GROUPS.map((g) => ({
  label: g.label,
  permissions: PERMISSIONS.filter((p) => g.prefixes.some((prefix) => p.startsWith(prefix))),
})).filter((g) => g.permissions.length > 0);

const toKey = (label: string) =>
  label
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(\d)/, "r_$1")
    .slice(0, 40);

/**
 * Create or edit a role. You can only put in permissions you hold yourself, and only a tech admin can
 * add the tech-admin-only ones (03 §7.2). The server enforces both; the form just greys them out.
 */
export function RoleForm({
  mode,
  initial,
  held,
  isTechAdmin,
}: {
  mode: "create" | "update";
  initial?: { key: string; label: string; description: string; permissions: Permission[] };
  /** Permissions the viewer holds. */
  held: Permission[];
  isTechAdmin: boolean;
}) {
  const act = useAction(saveRoleDefinition);
  const [label, setLabel] = useState(initial?.label ?? "");
  const [key, setKey] = useState(initial?.key ?? "");
  const [keyTouched, setKeyTouched] = useState(mode === "update");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [picked, setPicked] = useState<Set<Permission>>(new Set(initial?.permissions ?? []));
  const heldSet = new Set(held);
  const adminOnly = new Set<Permission>(ADMIN_ONLY);
  const canInclude = (p: Permission) => heldSet.has(p) && (isTechAdmin || !adminOnly.has(p));

  function toggle(p: Permission, on: boolean) {
    setPicked((cur) => {
      const next = new Set(cur);
      if (on) next.add(p);
      else next.delete(p);
      return next;
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void act.run(
      { mode, key: keyTouched ? key : toKey(label), label, description, permissions: [...picked] },
      {
        success: mode === "create" ? "Role created." : "Role saved.",
        redirectTo: (d) => `/admin/roles/${d.key}`,
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <Field label="Name" htmlFor="role-label" error={act.errorFor("label")}>
          <Input
            id="role-label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Attendance manager"
          />
        </Field>
        {mode === "create" ? (
          <Field
            label="Key"
            htmlFor="role-key"
            error={act.errorFor("key")}
            hint="Used in links and the audit log. It can't change later."
          >
            <Input
              id="role-key"
              className="font-mono"
              value={keyTouched ? key : toKey(label)}
              onChange={(e) => {
                setKeyTouched(true);
                setKey(e.target.value);
              }}
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
        ) : null}
        <Field label="What it's for" htmlFor="role-desc" optional error={act.errorFor("description")}>
          <Textarea
            id="role-desc"
            className="min-h-20"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
      </div>

      <fieldset className="flex flex-col gap-5">
        <legend className="text-sm font-medium">Permissions</legend>
        <p className="-mt-3 text-sm text-fg-subtle">
          {isTechAdmin
            ? "Pick what holders of this role can do."
            : "You can include only permissions you hold yourself."}
        </p>
        {act.errorFor("permissions") ? (
          <p role="alert" className="-mt-3 text-sm text-danger">
            {act.errorFor("permissions")}
          </p>
        ) : null}
        {GROUPED.map((g) => (
          <div key={g.label}>
            <p className="mb-1 text-xs font-medium text-fg-subtle">{g.label}</p>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {g.permissions.map((p) => {
                const allowed = canInclude(p);
                const id = `perm-${p}`;
                return (
                  <li key={p}>
                    <label
                      htmlFor={id}
                      className={`flex min-h-12 items-center gap-3 px-3 py-2 ${allowed ? "cursor-pointer" : "opacity-60"}`}
                    >
                      <Checkbox
                        id={id}
                        checked={picked.has(p)}
                        disabled={!allowed && !picked.has(p)}
                        onCheckedChange={(v) => toggle(p, v === true)}
                      />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-sm">{permissionLabel(p)}</span>
                        <span className="truncate font-mono text-xs text-fg-subtle">{p}</span>
                      </span>
                      {adminOnly.has(p) ? <Chip tone="warning">Tech admin only</Chip> : null}
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </fieldset>

      <div className="flex gap-2">
        <Button type="submit" disabled={act.pending}>
          {mode === "create" ? "Create role" : "Save role"}
        </Button>
      </div>
    </form>
  );
}

/* ---------------- Granting ---------------- */

type Expiry = "rollover" | "permanent" | "date";

export function GrantRoleForm({
  roleKey: fixedRole,
  roles,
  memberId: fixedMember,
  members,
  rolloverDate,
}: {
  roleKey?: string;
  roles?: { key: string; label: string }[];
  memberId?: string;
  members?: MemberOption[];
  /** The next rollover, the default end of every grant (B4). */
  rolloverDate: string;
}) {
  const act = useAction(grantRole);
  const [roleKey, setRoleKey] = useState(fixedRole ?? "");
  const [memberId, setMemberId] = useState<string | null>(fixedMember ?? null);
  const [expiry, setExpiry] = useState<Expiry>("rollover");
  const [until, setUntil] = useState("");

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void act.run(
          { memberId: memberId ?? "", roleKey, expiry, until: expiry === "date" ? until : "" },
          {
            success: (d) =>
              d.expiresAt ? `Granted until ${formatUntil(d.expiresAt)}.` : "Granted, with no end date.",
            onSuccess: () => {
              if (!fixedMember) setMemberId(null);
              if (!fixedRole) setRoleKey("");
              setExpiry("rollover");
              setUntil("");
            },
          },
        );
      }}
    >
      {!fixedMember && members ? (
        <Field label="Who" htmlFor="grant-member" error={act.errorFor("memberId")}>
          <MemberPicker
            id="grant-member"
            options={members}
            value={memberId}
            onChange={setMemberId}
            invalid={Boolean(act.errorFor("memberId"))}
          />
        </Field>
      ) : null}
      {!fixedRole && roles ? (
        <Field label="Role" htmlFor="grant-role" error={act.errorFor("roleKey")}>
          <Select id="grant-role" value={roleKey} onChange={(e) => setRoleKey(e.target.value)}>
            <option value="">Pick a role</option>
            {roles.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Until</span>
        <Segmented<Expiry>
          label="How long they hold it"
          value={expiry}
          onValueChange={setExpiry}
          className="w-full sm:w-auto"
          options={[
            { value: "rollover", label: "Rollover" },
            { value: "date", label: "A date" },
            { value: "permanent", label: "No end" },
          ]}
        />
        <p className="text-sm text-fg-subtle">
          {expiry === "rollover"
            ? `Ends at the yearly rollover, ${rolloverDate}.`
            : expiry === "permanent"
              ? "Stays until someone revokes it. Use sparingly."
              : "Ends at the end of the day you pick (IST)."}
        </p>
      </div>
      {expiry === "date" ? (
        <Field label="Last day" htmlFor="grant-until" error={act.errorFor("until")}>
          <Input id="grant-until" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        </Field>
      ) : null}
      <div>
        <Button type="submit" disabled={act.pending || !memberId || !roleKey}>
          Grant role
        </Button>
      </div>
    </form>
  );
}

export function RevokeGrantButton({ grantId, who, role }: { grantId: string; who: string; role: string }) {
  const act = useAction(revokeRole);
  return (
    <ConfirmButton
      variant="ghost"
      size="sm"
      label="Revoke"
      title={`Take ${role} away from ${who}?`}
      body="It stops working on their next page load. You can grant it again any time."
      confirmLabel="Revoke"
      run={async () => (await act.run({ grantId }, { success: "Revoked." })).ok}
    />
  );
}
