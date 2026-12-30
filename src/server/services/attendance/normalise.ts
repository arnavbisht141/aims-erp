/**
 * Normalisation shared by the parser, the matcher and alias storage (docs/modules/02 §3.2).
 * Pure: no database, no server-only imports, so it is unit-tested directly.
 */

/** Lowercase, strip diacritics and punctuation, collapse whitespace: "  Arnav  B." → "arnav b". */
export function normaliseName(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Token-sorted form so "Nair Arjun" and "Arjun Nair" compare equal. */
export function sortedTokens(normalised: string): string {
  return normalised.split(" ").filter(Boolean).sort().join(" ");
}

/**
 * Roll numbers compare without case, spaces or separators: "2k22 / co / 101" = "2K22CO101".
 * Stored roll numbers keep their slashes for display; only comparisons use this form.
 */
export function normaliseRoll(input: string): string {
  return input.toUpperCase().replace(/[\s/\\\-_.]/g, "");
}

export function normaliseEmail(input: string): string {
  return input.trim().toLowerCase();
}

/** "arjun.nair2004@gmail.com" → "arjun nair": a last-resort name hint for fuzzy matching. */
export function nameFromEmail(email: string): string | null {
  const local = email.split("@")[0] ?? "";
  const name = normaliseName(local.replace(/[._\-+]+/g, " ").replace(/\d+/g, " "));
  return name.length >= 3 ? name : null;
}
