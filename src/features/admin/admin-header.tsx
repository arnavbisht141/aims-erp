import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";

/** Page header for admin sub-pages, with a way back to the admin index (or a parent section). */
export function AdminHeader({
  title,
  description,
  actions,
  back = { href: "/admin", label: "Admin" },
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <PageHeader
      eyebrow={
        <Link
          href={back.href}
          className="-ml-1 inline-flex min-h-11 items-center gap-1 pr-2 font-medium text-fg-muted hover:text-fg sm:min-h-0"
        >
          <ChevronLeft className="size-4" aria-hidden />
          {back.label}
        </Link>
      }
      title={title}
      description={description}
      actions={actions}
    />
  );
}
