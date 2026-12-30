import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export type PersonRef = { id: string; name: string; avatarUrl?: string | null };

export function PersonChip({
  person,
  className,
  subtle,
}: {
  person: PersonRef;
  className?: string;
  subtle?: boolean;
}) {
  return (
    <Link
      href={`/people/${person.id}`}
      className={cn(
        "inline-flex min-w-0 items-center gap-2 text-sm font-medium text-fg hover:underline",
        subtle && "text-fg-muted",
        className,
      )}
    >
      <Avatar name={person.name} src={person.avatarUrl} size="xs" />
      <span className="truncate">{person.name}</span>
    </Link>
  );
}
