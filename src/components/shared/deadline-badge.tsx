import { Clock } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { relativeDays } from "@/lib/dates";

/** "closes in 3 days": warning colour inside a week, neutral after, muted when passed. */
export function DeadlineBadge({
  deadline,
  now,
  prefix = "closes",
}: {
  deadline: Date | null;
  now: Date;
  prefix?: string;
}) {
  if (!deadline) return <Chip tone="outline">Rolling</Chip>;
  const ms = deadline.getTime() - now.getTime();
  const days = ms / 86_400_000;
  const tone = ms < 0 ? "neutral" : days <= 3 ? "danger" : days <= 7 ? "warning" : "outline";
  const label = ms < 0 ? `Closed ${relativeDays(deadline, now)}` : `${prefix} ${relativeDays(deadline, now)}`;
  return (
    <Chip tone={tone} icon={<Clock aria-hidden />}>
      {label.charAt(0).toUpperCase() + label.slice(1)}
    </Chip>
  );
}
