"use client";
import { Plus, Star, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { SwitchRow } from "@/components/ui/switch";
import { TIERS, TIER_LABELS, type Tier } from "@/lib/tiers";
import { useAction } from "@/lib/use-action";
import {
  addMember,
  addMemberEmail,
  makePrimaryEmail,
  removeMemberEmail,
  setMemberStatus,
  setTechAdmin,
  setTierOverride,
  updateMember,
} from "@/server/actions/admin";
import { ConfirmButton } from "./confirm-button";
import { MemberPicker, type MemberOption } from "./member-picker";

const splitEmails = (raw: string) =>
  raw
    .split(/[\s,;]+/)
    .map((e) => e.trim())
    .filter(Boolean);

/* ---------------- Add one member ---------------- */

export function AddMemberButton() {
  const [open, setOpen] = useState(false);
  const act = useAction(addMember);
  const [form, setForm] = useState({
    name: "",
    email: "",
    altEmails: "",
    gradYear: "",
    rollNo: "",
    phone: "",
    title: "",
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    void act.run(
      { ...form, altEmails: splitEmails(form.altEmails), gradYear: form.gradYear },
      {
        success: `${form.name.trim() || "Member"} is on the list.`,
        redirectTo: (d) => `/admin/members/${d.id}`,
        onSuccess: () => setOpen(false),
      },
    );
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Add member
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Add a member"
        description="They can sign in with Google using any email you list here."
        footer={
          <Button type="submit" form="add-member" className="w-full sm:w-auto" disabled={act.pending}>
            Add to the list
          </Button>
        }
      >
        <form id="add-member" onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Name" htmlFor="am-name" error={act.errorFor("name")}>
            <Input id="am-name" value={form.name} onChange={set("name")} autoComplete="off" />
          </Field>
          <Field
            label="Email"
            htmlFor="am-email"
            error={act.errorFor("email")}
            hint="Their main email. Digests go here."
          >
            <Input
              id="am-email"
              type="email"
              inputMode="email"
              value={form.email}
              onChange={set("email")}
              autoComplete="off"
            />
          </Field>
          <Field
            label="Other emails"
            htmlFor="am-alt"
            optional
            error={act.errorFor("altEmails")}
            hint="DTU or personal Gmail, separated by commas."
          >
            <Input id="am-alt" value={form.altEmails} onChange={set("altEmails")} autoComplete="off" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Grad year" htmlFor="am-grad" error={act.errorFor("gradYear")}>
              <Input
                id="am-grad"
                inputMode="numeric"
                placeholder="2030"
                value={form.gradYear}
                onChange={set("gradYear")}
              />
            </Field>
            <Field label="Roll no." htmlFor="am-roll" optional error={act.errorFor("rollNo")}>
              <Input id="am-roll" value={form.rollNo} onChange={set("rollNo")} autoCapitalize="characters" />
            </Field>
          </div>
          <Field label="Phone" htmlFor="am-phone" optional error={act.errorFor("phone")}>
            <Input id="am-phone" type="tel" inputMode="tel" value={form.phone} onChange={set("phone")} />
          </Field>
          <Field
            label="Title"
            htmlFor="am-title"
            optional
            error={act.errorFor("title")}
            hint="Shown instead of the tier label, e.g. “Co-head, Design”."
          >
            <Input id="am-title" value={form.title} onChange={set("title")} />
          </Field>
        </form>
      </Sheet>
    </>
  );
}

/* ---------------- Edit details ---------------- */

export function MemberDetailsForm({
  member,
}: {
  member: {
    id: string;
    name: string;
    gradYear: number;
    rollNo: string | null;
    phone: string | null;
    title: string | null;
  };
}) {
  const act = useAction(updateMember);
  const [form, setForm] = useState({
    name: member.name,
    gradYear: String(member.gradYear),
    rollNo: member.rollNo ?? "",
    phone: member.phone ?? "",
    title: member.title ?? "",
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void act.run(
          { memberId: member.id, ...form, gradYear: form.gradYear },
          { success: (d) => (d.changed ? "Saved." : "Nothing changed.") },
        );
      }}
    >
      <Field label="Name" htmlFor="md-name" error={act.errorFor("name")}>
        <Input id="md-name" value={form.name} onChange={set("name")} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Grad year" htmlFor="md-grad" error={act.errorFor("gradYear")} hint="Sets their tier.">
          <Input id="md-grad" inputMode="numeric" value={form.gradYear} onChange={set("gradYear")} />
        </Field>
        <Field label="Roll no." htmlFor="md-roll" optional error={act.errorFor("rollNo")}>
          <Input id="md-roll" value={form.rollNo} onChange={set("rollNo")} autoCapitalize="characters" />
        </Field>
      </div>
      <Field label="Phone" htmlFor="md-phone" optional error={act.errorFor("phone")}>
        <Input id="md-phone" type="tel" inputMode="tel" value={form.phone} onChange={set("phone")} />
      </Field>
      <Field label="Title" htmlFor="md-title" optional error={act.errorFor("title")}>
        <Input id="md-title" value={form.title} onChange={set("title")} />
      </Field>
      <div>
        <Button type="submit" disabled={act.pending}>
          Save details
        </Button>
      </div>
    </form>
  );
}

/* ---------------- Emails ---------------- */

export function EmailsEditor({
  memberId,
  emails,
}: {
  memberId: string;
  emails: { email: string; isPrimary: boolean }[];
}) {
  const add = useAction(addMemberEmail);
  const remove = useAction(removeMemberEmail);
  const primary = useAction(makePrimaryEmail);
  const [draft, setDraft] = useState("");
  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y divide-border rounded-lg border border-border">
        {emails.map((e) => (
          <li key={e.email} className="flex min-h-12 items-center gap-2 py-1 pr-1 pl-3">
            <span className="min-w-0 flex-1 truncate text-sm">{e.email}</span>
            {e.isPrimary ? (
              <Chip tone="accent">Primary</Chip>
            ) : (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Make ${e.email} primary`}
                title="Make primary"
                disabled={primary.pending}
                onClick={() =>
                  void primary.run({ memberId, email: e.email }, { success: "Primary email updated." })
                }
              >
                <Star aria-hidden />
              </Button>
            )}
            {emails.length > 1 ? (
              <ConfirmButton
                variant="ghost"
                size="icon-sm"
                label={<Trash2 aria-label={`Remove ${e.email}`} />}
                title={`Remove ${e.email}?`}
                body="They won't be able to sign in with this Google account any more, and any session on it ends now."
                confirmLabel="Remove email"
                run={async () =>
                  (await remove.run({ memberId, email: e.email }, { success: "Email removed." })).ok
                }
              />
            ) : null}
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(ev) => {
          ev.preventDefault();
          void add.run(
            { memberId, email: draft },
            { success: "Email added.", onSuccess: () => setDraft("") },
          );
        }}
      >
        <div className="flex-1">
          <label htmlFor="add-email" className="sr-only">
            Add an email
          </label>
          <Input
            id="add-email"
            type="email"
            inputMode="email"
            placeholder="another@email.com"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-invalid={Boolean(add.errorFor("email")) || undefined}
          />
          {add.errorFor("email") ? (
            <p role="alert" className="mt-1 text-sm text-danger">
              {add.errorFor("email")}
            </p>
          ) : null}
        </div>
        <Button type="submit" variant="secondary" disabled={add.pending || !draft.trim()}>
          Add
        </Button>
      </form>
    </div>
  );
}

/* ---------------- Status ---------------- */

export function MemberStatusControl({
  memberId,
  name,
  status,
  isSelf,
}: {
  memberId: string;
  name: string;
  status: string;
  isSelf: boolean;
}) {
  const act = useAction(setMemberStatus);
  if (status === "inactive") {
    return (
      <Button
        variant="secondary"
        disabled={act.pending}
        onClick={() =>
          void act.run({ memberId, status: "active" }, { success: `${name} can sign in again.` })
        }
      >
        Reactivate
      </Button>
    );
  }
  return (
    <ConfirmButton
      label="Deactivate"
      disabled={isSelf}
      title={`Deactivate ${name}?`}
      body="They're signed out on every device right away and can't sign in until you reactivate them. Their profile, projects and history stay."
      confirmLabel="Deactivate"
      run={async () =>
        (
          await act.run(
            { memberId, status: "inactive" },
            {
              success: (d) =>
                `Done. ${d.sessionsEnded} ${d.sessionsEnded === 1 ? "session" : "sessions"} ended.`,
            },
          )
        ).ok
      }
    />
  );
}

/* ---------------- Tech admin flag ---------------- */

export function TechAdminToggle({
  memberId,
  name,
  value,
  isSelf,
}: {
  memberId: string;
  name: string;
  value: boolean;
  isSelf: boolean;
}) {
  const act = useAction(setTechAdmin);
  if (!value) {
    return (
      <ConfirmButton
        danger={false}
        label="Make tech admin"
        title={`Make ${name} a tech admin?`}
        body="Tech admins can do everything: members, roles, settings, imports. Keep it to one or two people."
        confirmLabel="Make tech admin"
        run={async () =>
          (await act.run({ memberId, value: true }, { success: `${name} is a tech admin.` })).ok
        }
      />
    );
  }
  return (
    <ConfirmButton
      label={isSelf ? "Step down as tech admin" : "Remove tech admin"}
      title={isSelf ? "Step down as tech admin?" : `Remove ${name} as tech admin?`}
      body="At least one tech admin has to remain, so this is refused if they're the last one."
      confirmLabel={isSelf ? "Step down" : "Remove"}
      run={async () => (await act.run({ memberId, value: false }, { success: "Tech admin removed." })).ok}
    />
  );
}

export function AddTechAdmin({ options }: { options: MemberOption[] }) {
  const [memberId, setMemberId] = useState<string | null>(null);
  const act = useAction(setTechAdmin);
  const picked = options.find((o) => o.id === memberId);
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <div className="flex-1">
        <MemberPicker
          id="new-tech-admin"
          options={options}
          value={memberId}
          onChange={setMemberId}
          placeholder="Find the incoming tech admin"
        />
      </div>
      <ConfirmButton
        danger={false}
        variant="primary"
        disabled={!memberId}
        label="Make tech admin"
        title={`Make ${picked?.name ?? "them"} a tech admin?`}
        body="Tech admins can do everything: members, roles, settings, imports. Keep it to one or two people."
        confirmLabel="Make tech admin"
        run={async () => {
          const res = await act.run(
            { memberId: memberId!, value: true },
            { success: `${picked?.name ?? "They"} can now manage everything.` },
          );
          if (res.ok) setMemberId(null);
          return res.ok;
        }}
      />
    </div>
  );
}

/* ---------------- Tier override ---------------- */

export function TierOverrideForm({
  memberId: fixedMemberId,
  options,
  current,
  derivedTier,
}: {
  memberId?: string;
  options?: MemberOption[];
  current?: { tier: Tier | null; reason: string | null; until: string | null };
  derivedTier?: Tier;
}) {
  const act = useAction(setTierOverride);
  const [memberId, setMemberId] = useState<string | null>(fixedMemberId ?? null);
  const [tier, setTier] = useState<Tier | "">(current?.tier ?? "");
  const [reason, setReason] = useState(current?.reason ?? "");
  const [until, setUntil] = useState(current?.until ?? "");
  const [hasEnd, setHasEnd] = useState(Boolean(current?.until));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!memberId) return;
        void act.run(
          { memberId, tier: tier || null, reason, until: hasEnd ? until : "" },
          {
            success: tier ? `Override saved: ${TIER_LABELS[tier]}.` : "Override cleared.",
            onSuccess: () => {
              if (!fixedMemberId) {
                setMemberId(null);
                setTier("");
                setReason("");
                setUntil("");
              }
            },
          },
        );
      }}
    >
      {!fixedMemberId && options ? (
        <Field label="Member" htmlFor="to-member" error={act.errorFor("memberId")}>
          <MemberPicker id="to-member" options={options} value={memberId} onChange={setMemberId} />
        </Field>
      ) : null}
      <Field
        label="Tier"
        htmlFor="to-tier"
        hint={
          derivedTier
            ? `By grad year they're ${TIER_LABELS[derivedTier]}.`
            : "Leave on “By grad year” to clear an override."
        }
      >
        <Select id="to-tier" value={tier} onChange={(e) => setTier(e.target.value as Tier | "")}>
          <option value="">By grad year (no override)</option>
          {TIERS.map((t) => (
            <option key={t} value={t}>
              {TIER_LABELS[t]}
            </option>
          ))}
        </Select>
      </Field>
      {tier ? (
        <>
          <Field label="Why" htmlFor="to-reason" error={act.errorFor("reason")}>
            <Textarea
              id="to-reason"
              className="min-h-20"
              placeholder="Lateral entry, took a year off, acting council…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <div className="rounded-lg border border-border px-3">
            <SwitchRow
              id="to-has-end"
              label="Ends on a date"
              description="Otherwise it stays until someone clears it."
              checked={hasEnd}
              onCheckedChange={setHasEnd}
            />
          </div>
          {hasEnd ? (
            <Field label="Last day" htmlFor="to-until" error={act.errorFor("until")}>
              <Input id="to-until" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
            </Field>
          ) : null}
        </>
      ) : null}
      <div>
        <Button type="submit" disabled={act.pending || !memberId || (!tier && !current?.tier)}>
          {tier ? "Save override" : current?.tier ? "Clear override" : "Save"}
        </Button>
      </div>
    </form>
  );
}
