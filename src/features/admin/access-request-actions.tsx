"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/lib/use-action";
import { decideAccessRequest } from "@/server/actions/admin";

/**
 * Approve in one tap when the request carries a grad year (docs/04 §3); otherwise ask for it inline.
 * Declining is quiet: nobody is emailed, and they can ask again.
 */
export function AccessRequestActions({
  id,
  name,
  gradYear,
}: {
  id: string;
  name: string;
  gradYear: number | null;
}) {
  const act = useAction(decideAccessRequest);
  const [year, setYear] = useState(gradYear ? String(gradYear) : "");
  const needsYear = !gradYear;
  const yearId = `ar-year-${id}`;

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
      {needsYear ? (
        <div className="sm:w-32">
          <label htmlFor={yearId} className="sr-only">
            Graduation year for {name}
          </label>
          <Input
            id={yearId}
            inputMode="numeric"
            placeholder="Grad year"
            value={year}
            onChange={(e) => setYear(e.target.value)}
            aria-invalid={Boolean(act.errorFor("gradYear")) || undefined}
          />
          {act.errorFor("gradYear") ? (
            <p role="alert" className="mt-1 text-sm text-danger">
              {act.errorFor("gradYear")}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="flex gap-2">
        <Button
          className="flex-1 sm:flex-none"
          disabled={act.pending || (needsYear && !year.trim())}
          onClick={() =>
            void act.run(
              { id, decision: "approve", gradYear: year.trim() ? Number(year) : undefined },
              {
                success: (d) =>
                  d.emailed ? `${name} is on the list. We emailed them.` : `${name} is on the list.`,
              },
            )
          }
        >
          Approve
        </Button>
        <Button
          variant="ghost"
          className="flex-1 sm:flex-none"
          disabled={act.pending}
          onClick={() => void act.run({ id, decision: "decline" }, { success: "Declined." })}
        >
          Decline
        </Button>
      </div>
    </div>
  );
}
