"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { useAction } from "@/lib/use-action";
import { awardManualBadge } from "@/server/actions/admin";
import { MemberPicker, type MemberOption } from "./member-picker";

const MESSAGE_MAX = 280;

/**
 * A council shout-out (D-028): pick a person and a badge, and say why. The message is required and
 * shows on their profile. Only automatic badges are off limits: those are earned, not given.
 */
export function AwardBadgeForm({
  members,
  badges,
  canCreate,
}: {
  members: MemberOption[];
  badges: { key: string; name: string }[];
  /** badge.manage_catalog: may name a brand-new shout-out. */
  canCreate: boolean;
}) {
  const act = useAction(awardManualBadge);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [mode, setMode] = useState<"existing" | "new">(badges.length ? "existing" : "new");
  const [badgeKey, setBadgeKey] = useState(badges[0]?.key ?? "");
  const [newName, setNewName] = useState("");
  const [message, setMessage] = useState("");
  const person = members.find((m) => m.id === memberId);

  if (!badges.length && !canCreate) {
    return (
      <p className="text-sm text-fg-muted">
        There are no shout-out badges in the catalogue yet. Ask someone who manages it to add one.
      </p>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void act.run(
          {
            memberId: memberId ?? "",
            badgeKey: mode === "existing" ? badgeKey : undefined,
            newBadgeName: mode === "new" ? newName : undefined,
            message,
          },
          {
            success: `${person?.name ?? "They"} got the badge. We let them know.`,
            onSuccess: () => {
              setMemberId(null);
              setMessage("");
              setNewName("");
            },
          },
        );
      }}
    >
      <Field label="Who" htmlFor="award-member" error={act.errorFor("memberId")}>
        <MemberPicker
          id="award-member"
          options={members}
          value={memberId}
          onChange={setMemberId}
          invalid={Boolean(act.errorFor("memberId"))}
        />
      </Field>
      {canCreate && badges.length ? (
        <Segmented<"existing" | "new">
          label="Badge"
          value={mode}
          onValueChange={setMode}
          className="w-full sm:w-auto"
          options={[
            { value: "existing", label: "From the catalogue" },
            { value: "new", label: "Name a new one" },
          ]}
        />
      ) : null}
      {mode === "existing" ? (
        <Field label="Badge" htmlFor="award-badge" error={act.errorFor("badgeKey")}>
          <Select id="award-badge" value={badgeKey} onChange={(e) => setBadgeKey(e.target.value)}>
            {badges.map((b) => (
              <option key={b.key} value={b.key}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : (
        <Field
          label="Badge name"
          htmlFor="award-new"
          error={act.errorFor("newBadgeName") ?? act.errorFor("badgeKey")}
          hint="It joins the catalogue, so you can give it to others later."
        >
          <Input
            id="award-new"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="MVP of TechFest 2027"
            maxLength={60}
          />
        </Field>
      )}
      <Field
        label="Why they earned it"
        htmlFor="award-message"
        error={act.errorFor("message")}
        hint={`Shown on their profile. ${MESSAGE_MAX - message.length} characters left.`}
      >
        <Textarea
          id="award-message"
          className="min-h-24"
          value={message}
          maxLength={MESSAGE_MAX}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Ran the registration desk for all three days of TechFest."
        />
      </Field>
      <div>
        <Button type="submit" disabled={act.pending || !memberId || !message.trim()}>
          Give badge
        </Button>
      </div>
    </form>
  );
}
