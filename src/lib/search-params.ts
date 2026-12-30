/** Helpers for reading Next.js searchParams safely. */
export type SP = Record<string, string | string[] | undefined>;

export function str(sp: SP, key: string): string | undefined {
  const v = sp[key];
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() ? s.trim() : undefined;
}

export function list(sp: SP, key: string): string[] {
  const v = sp[key];
  if (!v) return [];
  return (Array.isArray(v) ? v : v.split(",")).map((s) => s.trim()).filter(Boolean);
}

export function bool(sp: SP, key: string): boolean {
  const v = str(sp, key);
  return v === "1" || v === "true";
}

export function oneOf<T extends string>(sp: SP, key: string, values: readonly T[]): T | undefined {
  const v = str(sp, key);
  return v && (values as readonly string[]).includes(v) ? (v as T) : undefined;
}
