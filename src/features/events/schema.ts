import { z } from "zod";
import { optionalText, requiredText } from "@/lib/validation";
import { requiredDate, requiredLocalDateTime } from "./fields";

/** Client-safe event and volunteer-slot schemas (docs/modules/09 §2, minimal per Open C12). */
export const EVENT_STATUSES = ["planning", "live", "done"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  planning: "Planning",
  live: "Live",
  done: "Done",
};

const eventFields = z.object({
  name: requiredText("Give the event a name.", 120),
  descriptionMd: z.string().trim().max(5000, "Keep it under 5000 characters.").default(""),
  startsOn: requiredDate("Pick a start date."),
  endsOn: requiredDate("Pick an end date."),
  venue: optionalText(200),
  status: z.enum(EVENT_STATUSES).default("planning"),
  organizerIds: z.array(z.uuid()).max(20, "Twenty organizers is plenty.").default([]),
});

const endsAfterStart = (v: { startsOn: string; endsOn: string }) => v.endsOn >= v.startsOn;
const endsMessage = { path: ["endsOn"], message: "The end date can't be before the start date." };

export const createEventSchema = eventFields.refine(endsAfterStart, endsMessage);
export const updateEventSchema = eventFields
  .extend({ eventId: z.uuid() })
  .refine(endsAfterStart, endsMessage);
export const deleteEventSchema = z.object({ eventId: z.uuid() });

export const createSlotSchema = z
  .object({
    eventId: z.uuid(),
    title: requiredText("Name the slot, like “Registration desk”.", 100),
    startsAt: requiredLocalDateTime("Pick a start time."),
    endsAt: requiredLocalDateTime("Pick an end time."),
    capacity: z
      .number()
      .int()
      .min(1, "A slot needs at least one person.")
      .max(200, "That's a lot of people. Split it into smaller slots."),
  })
  .refine((v) => v.endsAt.getTime() > v.startsAt.getTime(), {
    path: ["endsAt"],
    message: "The slot has to end after it starts.",
  });

export const slotIdSchema = z.object({ slotId: z.uuid() });
