import { z } from "zod";
import { COLLAB_KINDS } from "@/features/projects/logic";
import { chipList, optionalText, requiredText } from "@/lib/validation";

/** Collab board validation (docs/modules/03 §2), shared by the form and the actions. */
export const saveCollabPostSchema = z.object({
  postId: z.uuid().optional(),
  kind: z.enum(COLLAB_KINDS, "Pick what you're looking for."),
  title: requiredText("Say what you're looking for in one line.", 120),
  body: z.string().trim().max(3000, "Keep it under 3000 characters.").default(""),
  skills: chipList(10),
  commitment: optionalText(80),
  projectId: z.uuid().optional().nullable(),
  opportunityId: z.uuid().optional().nullable(),
});
export type SaveCollabPostInput = z.input<typeof saveCollabPostSchema>;

export const collabPostIdSchema = z.object({ postId: z.uuid() });

export const expressInterestSchema = z.object({
  postId: z.uuid(),
  note: optionalText(400),
});

export const setCollabStatusSchema = z.object({
  postId: z.uuid(),
  status: z.enum(["open", "closed"]),
});
