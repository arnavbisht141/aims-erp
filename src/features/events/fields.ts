import { z } from "zod";
import { parseIstLocal } from "@/lib/dates";

/** Date and date-time form fields (values from `<input type="date">` / `datetime-local`, read as IST). */
export const requiredDate = (message: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, message);

const LOCAL_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export const requiredLocalDateTime = (message: string) =>
  z
    .string()
    .regex(LOCAL_RE, message)
    .transform((v) => parseIstLocal(v));

export const optionalLocalDateTime = (message = "Pick a date and time.") =>
  z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || LOCAL_RE.test(v), message)
    .transform((v) => (v ? parseIstLocal(v) : null));

export const optionalUuid = z
  .union([z.uuid(), z.literal("")])
  .nullable()
  .optional()
  .transform((v) => (v ? v : null));
