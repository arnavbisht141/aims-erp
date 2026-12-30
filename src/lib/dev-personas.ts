/** Fictional seed personas for local dev and Playwright (scripts/seed.ts creates them). */
export const DEV_PERSONAS = [
  { email: "arjun.nair@example.com", name: "Arjun Nair", label: "1st year" },
  { email: "dev.khanna@example.com", name: "Dev Khanna", label: "Co-head (2nd year)" },
  { email: "ananya.iyer@example.com", name: "Ananya Iyer", label: "Council (3rd year)" },
  { email: "riya.malhotra@example.com", name: "Riya Malhotra", label: "Honorable (4th year)" },
  { email: "meher.gill@example.com", name: "Meher Gill", label: "1st year + attendance manager" },
  { email: "arnav.admin@example.com", name: "Arnav Admin", label: "Tech admin" },
  { email: "nia.joiner@example.com", name: "Nia Joiner", label: "Not onboarded yet" },
] as const;
