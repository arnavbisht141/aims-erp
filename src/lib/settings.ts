import { z } from "zod";

/**
 * Admin-editable settings with defaults (docs/modules/11). Stored as one jsonb row per key in
 * `settings`; anything missing falls back to the default here. Pure: safe for client and server.
 */
export const settingsSchema = z.object({
  /** Academic year rollover in IST [Open A11, default 1 Aug]. */
  rollover: z.object({ month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) }),
  /** Days after a meet during which an absent member can submit a reason [Open C11, default 7]. */
  excuseWindowDays: z.number().int().min(0).max(60),
  /** Online present threshold: present if duration ≥ max(minMinutes, fraction × meet length) [Open C11]. */
  presentThreshold: z.object({ minMinutes: z.number().int().min(0), fraction: z.number().min(0).max(1) }),
  meetTypes: z.array(z.object({ key: z.string().min(1), label: z.string().min(1) })).min(1),
  resourceTopics: z.array(z.string().min(1)).min(1),
  /** DTU roll-number pattern [Open D7]. Matched after uppercasing and stripping spaces. */
  rollNoPattern: z.string().min(1),
  emailEnabled: z.boolean(),
  /** Tech-admin handover checklist state (docs/04 §6). Edited in Admin → Handover, not in Settings. */
  handover: z.object({
    items: z.record(z.string(), z.object({ done: z.boolean(), note: z.string().max(1000) })),
  }),
});

export type Settings = z.infer<typeof settingsSchema>;
export type SettingKey = keyof Settings;

export const DEFAULT_SETTINGS: Settings = {
  rollover: { month: 8, day: 1 },
  excuseWindowDays: 7,
  presentThreshold: { minMinutes: 10, fraction: 0.5 },
  meetTypes: [
    { key: "gbm", label: "GBM" },
    { key: "workshop", label: "Workshop" },
    { key: "council", label: "Council meet" },
    { key: "year_meet", label: "Year meet" },
    { key: "project_meet", label: "Project meet" },
    { key: "other", label: "Other" },
  ],
  resourceTopics: [
    "Machine Learning",
    "Deep Learning",
    "Python",
    "Web Development",
    "Competitive Programming",
    "Research",
    "Data Science",
    "MLOps",
  ],
  // Covers 2K22/CO/123, 2K22CO123 and 23/CS/045 styles.
  rollNoPattern: "\\b(?:2K\\d{2}|\\d{2})\\/?[A-Z]{2,4}\\/?\\d{2,4}\\b",
  emailEnabled: true,
  handover: { items: {} },
};

/** Keys the Settings page edits (settings.manage). The handover checklist has its own page. */
export const EDITABLE_SETTING_KEYS = [
  "rollover",
  "excuseWindowDays",
  "presentThreshold",
  "meetTypes",
  "resourceTopics",
  "rollNoPattern",
  "emailEnabled",
] as const satisfies readonly SettingKey[];
export type EditableSettingKey = (typeof EDITABLE_SETTING_KEYS)[number];

/** The yearly handover checklist (docs/04 §6), ticked off in Admin → Handover. */
export const HANDOVER_ITEMS = [
  {
    id: "accounts_owned",
    title: "The society owns every account",
    body: "Google Cloud project (OAuth client), Vercel team, Neon project, Resend and its domain, GitHub org, PostHog and Sentry all belong to the society Google account, not a student's.",
  },
  {
    id: "incoming_added",
    title: "Incoming tech admins are in",
    body: "Make them tech admins here, and members or owners of every service above.",
  },
  {
    id: "outgoing_removed",
    title: "Outgoing tech admins are out",
    body: "Remove them from each service and take away their tech admin flag. They keep honorable or alumni access.",
  },
  {
    id: "secrets_rotated",
    title: "Secrets are rotated",
    body: "BETTER_AUTH_SECRET, the database password, CRON_SECRET and API keys. Rotating the auth secret signs everyone out, which is fine at handover.",
  },
  {
    id: "docs_walkthrough",
    title: "You walked through docs/ together",
    body: "Read the docs as a pair, then record the handover below so it lands in the audit log.",
  },
] as const;
export type HandoverItemId = (typeof HANDOVER_ITEMS)[number]["id"];
