import { LinkTabs } from "@/components/ui/tabs";
import type { ProjectTab } from "./logic";

/** One tab bar for /projects and /projects/showcase. Proposals only for reviewers (project.view_proposals). */
export function ProjectTabs({
  active,
  counts,
}: {
  active: ProjectTab;
  counts: { proposals: number | null; yours: number };
}) {
  const items = [
    { href: "/projects", label: "Active", active: active === "active" },
    { href: "/projects?tab=roles", label: "Open roles", active: active === "roles" },
    { href: "/projects/showcase", label: "Showcase", active: active === "showcase" },
    {
      href: "/projects?tab=yours",
      label: "Yours",
      count: counts.yours || undefined,
      active: active === "yours",
    },
  ];
  if (counts.proposals !== null) {
    items.push({
      href: "/projects?tab=proposals",
      label: "Proposals",
      count: counts.proposals,
      active: active === "proposals",
    });
  }
  return <LinkTabs items={items} label="Project lists" />;
}
