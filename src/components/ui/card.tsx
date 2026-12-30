import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A border for most surfaces; no shadow (shadows are for floating layers only, docs/08 §4). */
export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("rounded-xl border border-border bg-surface", className)} {...props} />;
}

export function CardSection({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("p-4 sm:p-6", className)} {...props} />;
}
