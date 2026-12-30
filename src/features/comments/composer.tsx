"use client";
import { AtSign } from "lucide-react";
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { activeQuery, type Draft } from "./draft";
import { COMMENT_MAX } from "./schema";

export type MentionOption = { id: string; name: string; avatarUrl: string | null };

/**
 * Comment composer with @mention suggestions. Typing "@" (or tapping the @ button) shows matching
 * people right under the box; picking one inserts their name. Ctrl/⌘+Enter posts.
 */
export function Composer({
  draft,
  onDraftChange,
  onSubmit,
  onCancel,
  pending,
  mentionOptions,
  submitLabel = "Post",
  placeholder = "Add a comment",
  autoFocus,
  label = "Comment",
}: {
  draft: Draft;
  onDraftChange: (d: Draft) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  pending?: boolean;
  mentionOptions: MentionOption[];
  submitLabel?: string;
  placeholder?: string;
  autoFocus?: boolean;
  label?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState(draft.text.length);
  const [highlight, setHighlight] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const q = activeQuery(draft.text, caret);
  const matches = useMemo(() => {
    if (!q) return [];
    const needle = q.query.trim().toLowerCase();
    return mentionOptions.filter((m) => !needle || m.name.toLowerCase().includes(needle)).slice(0, 6);
  }, [q, mentionOptions]);
  const open = !dismissed && !!q && matches.length > 0;

  function pick(m: MentionOption) {
    if (!q) return;
    const insert = `@${m.name} `;
    const text = draft.text.slice(0, q.start) + insert + draft.text.slice(caret);
    onDraftChange({ text, mentions: { ...draft.mentions, [m.name]: m.id } });
    const next = q.start + insert.length;
    setCaret(next);
    setHighlight(0);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(next, next);
    });
  }

  function startMention() {
    const el = ref.current;
    const at = el?.selectionStart ?? draft.text.length;
    const needsSpace = at > 0 && !/\s/.test(draft.text[at - 1] ?? "");
    const insert = `${needsSpace ? " " : ""}@`;
    onDraftChange({ ...draft, text: draft.text.slice(0, at) + insert + draft.text.slice(at) });
    const next = at + insert.length;
    setCaret(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(next, next);
    });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (open) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlight((h) => (h + 1) % matches.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlight((h) => (h - 1 + matches.length) % matches.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        const m = matches[highlight];
        if (m) {
          e.preventDefault();
          pick(m);
          return;
        }
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setDismissed(true);
        return;
      }
    }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      onSubmit();
    }
  }

  const empty = draft.text.trim().length === 0;

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        ref={ref}
        aria-label={label}
        value={draft.text}
        placeholder={placeholder}
        maxLength={COMMENT_MAX}
        autoFocus={autoFocus}
        rows={2}
        className="[field-sizing:content] max-h-60 min-h-20 resize-none"
        aria-autocomplete="list"
        aria-controls={open ? listId : undefined}
        aria-expanded={open}
        onChange={(e) => {
          onDraftChange({ ...draft, text: e.target.value });
          setCaret(e.target.selectionStart);
          setHighlight(0);
          setDismissed(false);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onKeyDown={onKeyDown}
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="People to mention"
          className="overflow-hidden rounded-xl border border-border bg-surface-raised"
        >
          {matches.map((m, i) => (
            <li key={m.id} role="option" aria-selected={i === highlight}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(m)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-3 px-3 text-left text-sm hover:bg-surface-sunken",
                  i === highlight && "bg-surface-sunken",
                )}
              >
                <Avatar name={m.name} src={m.avatarUrl} size="xs" />
                <span className="truncate">{m.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="icon" aria-label="Mention someone" onClick={startMention}>
          <AtSign />
        </Button>
        <div className="flex items-center gap-2">
          {onCancel ? (
            <Button variant="ghost" onClick={onCancel} disabled={pending}>
              Cancel
            </Button>
          ) : null}
          <Button onClick={onSubmit} disabled={pending || empty}>
            {pending ? "Posting…" : submitLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
