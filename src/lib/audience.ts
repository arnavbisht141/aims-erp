import { z } from "zod";
import { TIERS } from "./tiers";

/**
 * Who is *expected* at a meet, or who can see an announcement or poll.
 * `all` means all active members (never alumni for meets, docs/modules/02 §1).
 */
export const audienceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("tiers"), tiers: z.array(z.enum(TIERS)).min(1) }),
  z.object({ kind: z.literal("years"), years: z.array(z.number().int().min(1).max(5)).min(1) }),
  z.object({ kind: z.literal("project"), projectId: z.uuid() }),
  z.object({ kind: z.literal("custom") }),
]);

export type Audience = z.infer<typeof audienceSchema>;

export const AUDIENCE_ALL: Audience = { kind: "all" };
