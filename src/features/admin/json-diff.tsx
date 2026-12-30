import { formatDateTime } from "@/lib/dates";
import { cn } from "@/lib/utils";

/**
 * Before/after view for an audit entry: one row per field, changed fields marked. Values render as
 * plain text (never HTML), so whatever was stored can't inject markup.
 */
function show(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return /^\d{4}-\d{2}-\d{2}T/.test(v) ? formatDateTime(v) : v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(v);
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function JsonDiff({ before, after }: { before: unknown; after: unknown }) {
  if (!isRecord(before) && !isRecord(after)) {
    return (
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
        <dt className="text-fg-subtle">Before</dt>
        <dd className="break-words">{show(before)}</dd>
        <dt className="text-fg-subtle">After</dt>
        <dd className="break-words">{show(after)}</dd>
      </dl>
    );
  }
  const b = isRecord(before) ? before : {};
  const a = isRecord(after) ? after : {};
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-left text-sm">
        <thead className="text-fg-subtle">
          <tr>
            <th className="py-1 pr-4 font-medium">Field</th>
            <th className="py-1 pr-4 font-medium">Before</th>
            <th className="py-1 font-medium">After</th>
          </tr>
        </thead>
        <tbody className="align-top">
          {keys.map((k) => {
            const changed = JSON.stringify(b[k]) !== JSON.stringify(a[k]);
            return (
              <tr key={k} className="border-t border-border">
                <td className={cn("py-1.5 pr-4 font-medium", changed ? "text-fg" : "text-fg-muted")}>
                  {changed ? <span aria-hidden>• </span> : null}
                  {k}
                  {changed ? <span className="sr-only"> (changed)</span> : null}
                </td>
                <td className={cn("py-1.5 pr-4 break-words", changed && k in b && "text-danger")}>
                  {k in b ? show(b[k]) : "—"}
                </td>
                <td className={cn("py-1.5 break-words", changed && "font-medium text-success")}>
                  {k in a ? show(a[k]) : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
