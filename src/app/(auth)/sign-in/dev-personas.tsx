import { DEV_PERSONAS } from "@/lib/dev-personas";

/** Only rendered when the dev login is enabled (never in production). */
export function DevPersonas({ next }: { next: string }) {
  return (
    <div className="mt-8 rounded-xl border border-dashed border-warning bg-warning-soft/40 p-4">
      <p className="text-sm font-semibold text-warning">Dev login (local only)</p>
      <ul className="mt-3 grid grid-cols-2 gap-2">
        {DEV_PERSONAS.map((p) => (
          <li key={p.email}>
            <a
              href={`/api/dev/sign-in-as?email=${encodeURIComponent(p.email)}&next=${encodeURIComponent(next)}`}
              className="flex flex-col rounded-lg border border-border bg-surface px-3 py-2 text-sm hover:border-border-strong"
            >
              <span className="font-medium">{p.name}</span>
              <span className="text-fg-subtle">{p.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
