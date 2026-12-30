import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Markdown-lite rendered to React nodes (never raw HTML, so user text can't inject markup):
 * paragraphs, "- " bullet lists, "1. " numbered lists, **bold**, `code`, and auto-linked URLs.
 */
const URL_RE = /(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"])/g;

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  parts.forEach((part, i) => {
    if (!part) return;
    if (part.startsWith("**") && part.endsWith("**")) {
      out.push(<strong key={`${key}-b${i}`}>{part.slice(2, -2)}</strong>);
    } else if (part.startsWith("`") && part.endsWith("`")) {
      out.push(
        <code key={`${key}-c${i}`} className="rounded bg-surface-sunken px-1 py-0.5 font-mono text-[0.9em]">
          {part.slice(1, -1)}
        </code>,
      );
    } else {
      part.split(URL_RE).forEach((seg, j) => {
        if (!seg) return;
        if (URL_RE.test(seg)) {
          URL_RE.lastIndex = 0;
          out.push(
            <a
              key={`${key}-a${i}-${j}`}
              href={seg}
              target="_blank"
              rel="noreferrer"
              className="break-words text-accent-ink underline underline-offset-2"
            >
              {seg.replace(/^https?:\/\//, "")}
            </a>,
          );
        } else out.push(<Fragment key={`${key}-t${i}-${j}`}>{seg}</Fragment>);
      });
    }
  });
  return out;
}

export function RichText({ text, className }: { text: string | null | undefined; className?: string }) {
  if (!text?.trim()) return null;
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return (
    <div className={cn("flex flex-col gap-3 leading-relaxed text-pretty", className)}>
      {blocks.map((block, bi) => {
        const lines = block.split("\n");
        if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
          return (
            <ul key={bi} className="ml-5 list-disc space-y-1">
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\s*[-*•]\s+/, ""), `${bi}-${li}`)}</li>
              ))}
            </ul>
          );
        }
        if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
          return (
            <ol key={bi} className="ml-5 list-decimal space-y-1">
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\s*\d+[.)]\s+/, ""), `${bi}-${li}`)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={bi}>
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li > 0 ? <br /> : null}
                {inline(l, `${bi}-${li}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
