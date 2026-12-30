"use client";
import { Archive, Ellipsis, Globe, Lock, Pause, Pencil, Play, Rocket } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { useAction } from "@/lib/use-action";
import { completeProject, setProjectPublic, setProjectStatus } from "@/server/actions/projects";
import { ProjectLinksEditor, type LinkDraft } from "./form-parts";
import type { ProjectStatus } from "./logic";

type ManageProject = {
  id: string;
  slug: string;
  title: string;
  status: ProjectStatus;
  coverUrl: string | null;
  isPublic: boolean;
  links: LinkDraft[];
};

/**
 * The lead's toolbox: edit, ship, pause/resume, archive (with Undo, since it's reversible), and the
 * council-only public toggle. Everything is re-checked on the server.
 */
export function ManageMenu({
  project,
  canPublishPublic,
  canManage,
}: {
  project: ManageProject;
  canPublishPublic: boolean;
  canManage: boolean;
}) {
  const [shipping, setShipping] = useState(false);
  const status = useAction(setProjectStatus);
  const publicToggle = useAction(setProjectPublic);
  const live = project.status === "active" || project.status === "paused";

  function archive() {
    void status.run(
      { projectId: project.id, status: "archived" },
      {
        onSuccess: () =>
          toast("Project archived.", {
            action: {
              label: "Undo",
              onClick: () => void status.run({ projectId: project.id, status: "active" }),
            },
          }),
      },
    );
  }

  return (
    <>
      {canManage && live ? (
        <Button onClick={() => setShipping(true)} className="flex-1 sm:flex-none">
          <Rocket /> Mark as shipped
        </Button>
      ) : null}
      <Dropdown>
        <DropdownTrigger asChild>
          <Button
            variant="secondary"
            size={canManage && live ? "icon" : "md"}
            aria-label="Manage project"
            disabled={status.pending || publicToggle.pending}
          >
            <Ellipsis />
            {canManage && live ? null : <span>Manage</span>}
          </Button>
        </DropdownTrigger>
        <DropdownContent>
          {canManage ? (
            <>
              <DropdownItem asChild icon={<Pencil />}>
                <Link href={`/projects/${project.slug}/edit`}>Edit details</Link>
              </DropdownItem>
              {project.status === "active" ? (
                <DropdownItem
                  icon={<Pause />}
                  onSelect={() =>
                    void status.run(
                      { projectId: project.id, status: "paused" },
                      { success: "Paused. Resume whenever you're ready." },
                    )
                  }
                >
                  Pause project
                </DropdownItem>
              ) : null}
              {project.status === "paused" || project.status === "archived" ? (
                <DropdownItem
                  icon={<Play />}
                  onSelect={() =>
                    void status.run(
                      { projectId: project.id, status: "active" },
                      { success: "Back in action." },
                    )
                  }
                >
                  {project.status === "archived" ? "Restore project" : "Resume project"}
                </DropdownItem>
              ) : null}
              {live ? (
                <>
                  <DropdownSeparator />
                  <DropdownItem icon={<Archive />} danger onSelect={archive}>
                    Archive
                  </DropdownItem>
                </>
              ) : null}
            </>
          ) : null}
          {canPublishPublic ? (
            <>
              {canManage ? <DropdownSeparator /> : null}
              <DropdownItem
                icon={project.isPublic ? <Lock /> : <Globe />}
                onSelect={() =>
                  void publicToggle.run(
                    { projectId: project.id, isPublic: !project.isPublic },
                    {
                      success: project.isPublic
                        ? "Back to members only."
                        : "Marked OK to show publicly once public showcase pages launch.",
                    },
                  )
                }
              >
                {project.isPublic ? "Make members-only" : "Allow public showcase"}
              </DropdownItem>
            </>
          ) : null}
        </DropdownContent>
      </Dropdown>
      {canManage && live ? <ShipSheet project={project} open={shipping} onOpenChange={setShipping} /> : null}
    </>
  );
}

function ShipSheet({
  project,
  open,
  onOpenChange,
}: {
  project: ManageProject;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [summary, setSummary] = useState("");
  const [outcome, setOutcome] = useState("");
  const [coverUrl, setCoverUrl] = useState(project.coverUrl ?? "");
  const [links, setLinks] = useState<LinkDraft[]>(project.links);
  const [shareWin, setShareWin] = useState(false);
  const { run, pending, errorFor } = useAction(completeProject);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Ship it"
      description="This goes on the showcase. Everyone on the team gets the Shipped It badge."
      footer={
        <Button
          className="w-full"
          disabled={pending}
          onClick={() =>
            void run(
              {
                projectId: project.id,
                summary,
                outcome: outcome || undefined,
                coverUrl: coverUrl || undefined,
                links: links
                  .filter((l) => l.url.trim())
                  .map((l) => ({ kind: l.kind, url: l.url.trim(), label: l.label || undefined })),
                shareWin,
              },
              {
                success: "Shipped 🚀 Badges are on their way to the team.",
                onSuccess: () => onOpenChange(false),
              },
            )
          }
        >
          {pending ? "Shipping…" : "Mark as shipped"}
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <Field
          label="What did you build?"
          htmlFor="ship-summary"
          error={errorFor("summary")}
          hint="A line or two for the showcase card."
        >
          <Textarea
            id="ship-summary"
            value={summary}
            maxLength={600}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="A WhatsApp bot that answers mess menu questions, used by 300 people in Hostel 4."
          />
        </Field>
        <Field label="Outcome" htmlFor="ship-outcome" optional error={errorFor("outcome")}>
          <Input
            id="ship-outcome"
            value={outcome}
            maxLength={600}
            onChange={(e) => setOutcome(e.target.value)}
            placeholder="2nd place at HackDTU, paper at a workshop…"
          />
        </Field>
        <Field label="Links" optional error={errorFor("links")} hint="Repo and demo make the showcase page.">
          <ProjectLinksEditor links={links} onChange={setLinks} />
        </Field>
        <Field
          label="Cover image URL"
          htmlFor="ship-cover"
          optional
          error={errorFor("coverUrl")}
          hint="Skip it and we'll use the generated cover."
        >
          <Input
            id="ship-cover"
            inputMode="url"
            value={coverUrl}
            onChange={(e) => setCoverUrl(e.target.value)}
            placeholder="https://"
          />
        </Field>
        <label
          htmlFor="ship-win"
          className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3"
        >
          <Checkbox
            id="ship-win"
            checked={shareWin}
            onCheckedChange={(v) => setShareWin(v === true)}
            className="mt-0.5"
          />
          <span className="flex flex-col">
            <span className="text-sm font-medium">Share it in Wins</span>
            <span className="text-sm text-fg-subtle">
              Posts a celebration on everyone’s Home. Only tick this if the team’s happy to be shouted out.
            </span>
          </span>
        </label>
      </div>
    </Sheet>
  );
}
