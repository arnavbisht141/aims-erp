/**
 * Add-to-calendar (docs/modules/02 §1): an RFC 5545 .ics file and a Google Calendar template link.
 * Pure, so both are unit-tested. Times go out in UTC ("Z"); calendars show them in local time.
 */

export type CalendarMeet = {
  id: string;
  title: string;
  description: string | null;
  startsAt: Date;
  endsAt: Date;
  location: string | null;
  meetLink: string | null;
};

const stamp = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");

/** Escape text values (RFC 5545 §3.3.11). */
const esc = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Fold lines longer than 75 octets (RFC 5545 §3.1). */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(current);
      current = "";
      size = 0;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join("\r\n ");
}

export function buildIcs(m: CalendarMeet, url: string, now = new Date()): string {
  const description = [m.description ?? "", m.meetLink ? `Join: ${m.meetLink}` : "", url]
    .filter(Boolean)
    .join("\n\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AIMS DTU//Workspace//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${m.id}@aims-workspace`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(m.startsAt)}`,
    `DTEND:${stamp(m.endsAt)}`,
    `SUMMARY:${esc(m.title)}`,
    `DESCRIPTION:${esc(description)}`,
    ...(m.location || m.meetLink ? [`LOCATION:${esc(m.location ?? m.meetLink ?? "")}`] : []),
    `URL:${url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function googleCalendarUrl(m: CalendarMeet, url: string): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: m.title,
    dates: `${stamp(m.startsAt)}/${stamp(m.endsAt)}`,
    details: [m.description ?? "", m.meetLink ? `Join: ${m.meetLink}` : "", url].filter(Boolean).join("\n\n"),
    location: m.location ?? m.meetLink ?? "",
    ctz: "Asia/Kolkata",
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}
