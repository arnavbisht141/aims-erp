"use client";
import { useEffect } from "react";
import { markAnnouncementsSeen } from "@/server/actions/announcements";

/**
 * Clears the "new" dots a moment after the feed is on screen, so people still notice what's new.
 * Fire-and-forget: a failure only means the dot shows again next time.
 */
export function MarkSeen({ ids }: { ids: string[] }) {
  const key = ids.join(",");
  useEffect(() => {
    if (!key) return;
    const timer = setTimeout(() => void markAnnouncementsSeen({ ids: key.split(",") }), 1500);
    return () => clearTimeout(timer);
  }, [key]);
  return null;
}
