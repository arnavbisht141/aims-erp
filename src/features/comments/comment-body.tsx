import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { splitMentions } from "./schema";

const URL_RE = /(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"])/g;

function autolink(text: string, key: string): ReactNode[] {
  return text.split(URL_RE).map((seg, i) => {
    if (!seg) return null;
    if (/^https?:\/\//.test(seg)) {
      return (
        <a
          key={`${key}-${i}`}
          href={seg}
          target="_blank"
          rel="noreferrer"
          className="break-all text-accent-ink underline underline-offset-2"
        >
          {seg.replace(/^https?:\/\//, "")}
        </a>
      );
    }
    return <Fragment key={`${key}-${i}`}>{seg}</Fragment>;
  });
}

/**
 * A comment is plain text: line breaks kept, URLs auto-linked, @mentions linked to profiles.
 * Rendered as React nodes, never raw HTML, so nothing a member types can inject markup.
 */
export function CommentBody({ body, className }: { body: string; className?: string }) {
  return (
    <p className={cn("text-sm leading-relaxed break-words whitespace-pre-wrap text-fg", className)}>
      {splitMentions(body).map((s, i) =>
        s.kind === "mention" ? (
          <Link
            key={i}
            href={`/people/${s.memberId}`}
            className="font-medium text-accent-ink hover:underline"
          >
            @{s.name}
          </Link>
        ) : (
          <Fragment key={i}>{autolink(s.text, String(i))}</Fragment>
        ),
      )}
    </p>
  );
}
