"use client";
import { Ban, CalendarPlus, ChevronDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from "@/components/ui/dropdown";
import { Sheet } from "@/components/ui/sheet";
import { useAction } from "@/lib/use-action";
import { cancelMeet } from "@/server/actions/meets";

export function AddToCalendar({ icsHref, googleHref }: { icsHref: string; googleHref: string }) {
  return (
    <Dropdown>
      <DropdownTrigger asChild>
        <Button variant="secondary">
          <CalendarPlus /> Add to calendar <ChevronDown className="text-fg-subtle" />
        </Button>
      </DropdownTrigger>
      <DropdownContent align="start">
        <DropdownItem asChild>
          <a href={googleHref} target="_blank" rel="noreferrer">
            Google Calendar
          </a>
        </DropdownItem>
        <DropdownItem asChild>
          <a href={icsHref} download>
            Apple, Outlook (.ics)
          </a>
        </DropdownItem>
      </DropdownContent>
    </Dropdown>
  );
}

/** Cancelling tells the whole audience, so it gets one confirm (docs/08 §6: confirm only the irreversible). */
export function CancelMeetButton({ meetId, title }: { meetId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const { run, pending } = useAction(cancelMeet);
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        <Ban /> Cancel meet
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Cancel this meet?"
        description={`Everyone expected at ${title} gets a "Cancelled" notification. This can't be undone.`}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              disabled={pending}
              onClick={() =>
                void run(
                  { meetId },
                  { success: "Meet cancelled. The audience has been told.", onSuccess: () => setOpen(false) },
                )
              }
            >
              {pending ? "Cancelling…" : "Cancel meet"}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-fg-muted">
          If it&apos;s just moving, edit the time instead. People get a &quot;Moved&quot; note.
        </p>
      </Sheet>
    </>
  );
}
