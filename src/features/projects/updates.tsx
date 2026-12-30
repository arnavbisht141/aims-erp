"use client";
import { Send, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { useAction } from "@/lib/use-action";
import { deleteProjectUpdate, postProjectUpdate } from "@/server/actions/projects";

/** "What changed this week?" Updates keep projects alive (and keep the stale hint away). */
export function UpdateComposer({ projectId, stale }: { projectId: string; stale: boolean }) {
  const [body, setBody] = useState("");
  const { run, pending, errorFor } = useAction(postProjectUpdate);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void run({ projectId, bodyMd: body }, { success: "Update posted.", onSuccess: () => setBody("") });
      }}
    >
      <label htmlFor="pj-update" className="sr-only">
        Post an update
      </label>
      <Textarea
        id="pj-update"
        value={body}
        maxLength={2000}
        onChange={(e) => setBody(e.target.value)}
        placeholder={stale ? "It's been quiet. What's the latest?" : "What changed? Demos, blockers, wins…"}
        className="min-h-20"
        aria-invalid={!!errorFor("bodyMd")}
      />
      {errorFor("bodyMd") ? (
        <p role="alert" className="text-sm text-danger">
          {errorFor("bodyMd")}
        </p>
      ) : null}
      <Button type="submit" size="sm" disabled={pending || !body.trim()} className="self-end">
        <Send /> {pending ? "Posting…" : "Post update"}
      </Button>
    </form>
  );
}

export function DeleteUpdateButton({ updateId }: { updateId: string }) {
  const { run, pending } = useAction(deleteProjectUpdate);
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Delete update"
      disabled={pending}
      onClick={() => void run({ updateId }, { success: "Update deleted." })}
    >
      <Trash2 />
    </Button>
  );
}
