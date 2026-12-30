import { z } from "zod";

/**
 * Shared Zod building blocks with the friendly copy carried over from the prototype
 * (docs/reference/prototype-nextjs/lib-validation.ts).
 */
export const requiredText = (message: string, max = 200) =>
  z.string().trim().min(1, message).max(max, `Keep it under ${max} characters.`);

export const optionalText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters.`)
    .optional()
    .transform((v) => (v ? v : null));

export function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.includes(".");
  } catch {
    return false;
  }
}

export const urlField = (message = "Enter a full web address starting with https://") =>
  z.string().trim().refine(isValidUrl, message);

export const optionalUrl = (message = "Enter a full web address starting with https://") =>
  z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || isValidUrl(v), message);

export const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address, such as name@example.com."));

export const uuidField = z.uuid();

export const chipList = (max = 15) =>
  z
    .array(z.string())
    .default([])
    .transform((list) => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const raw of list) {
        const v = raw.trim().replace(/\s+/g, " ").slice(0, 40);
        if (!v || seen.has(v.toLowerCase())) continue;
        seen.add(v.toLowerCase());
        out.push(v);
      }
      return out.slice(0, max);
    });

/** E.164-ish; bare 10-digit Indian numbers get +91. */
export function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, "");
  if (!digits) return null;
  if (/^\d{10}$/.test(digits)) return `+91${digits}`;
  if (/^\+\d{8,15}$/.test(digits)) return digits;
  if (/^91\d{10}$/.test(digits)) return `+${digits}`;
  return null;
}

/** HTML date input value (YYYY-MM-DD) or empty → null. */
export const optionalDateString = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Pick a date.");
