import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import {
  findDuration,
  looksLikeReport,
  parseAttendanceCsv,
  parseCsvDate,
  parseFreeText,
  parseMeetReport,
  parsePastedReport,
  readCsv,
} from "@/server/services/attendance/parse";

const opts = { rollNoPattern: DEFAULT_SETTINGS.rollNoPattern };

describe("freeText parser (docs/modules/02 §3.1)", () => {
  it("strips numbering, bullets, ticks and present markers", () => {
    const { rows } = parseFreeText(
      [
        "1. Arjun Nair",
        "2) Sara Khan ✓",
        "• Dev Khanna",
        "- Meher Gill (present)",
        "05 Riya Malhotra - P",
        "Kabir Sethi | present",
      ].join("\n"),
      opts,
    );
    expect(rows.map((r) => r.name)).toEqual([
      "Arjun Nair",
      "Sara Khan",
      "Dev Khanna",
      "Meher Gill",
      "Riya Malhotra",
      "Kabir Sethi",
    ]);
  });

  it("pulls out emails and roll numbers in any spacing", () => {
    const { rows } = parseFreeText(
      [
        "Arjun Nair arjun.nair@Example.com",
        "2k22 / co / 101",
        "Sara Khan - 23/CS/045",
        "MEHER.GILL@EXAMPLE.COM",
      ].join("\n"),
      opts,
    );
    expect(rows[0]).toMatchObject({ name: "Arjun Nair", email: "arjun.nair@example.com", rollNo: null });
    expect(rows[1]).toMatchObject({ name: null, rollNo: "2K22/CO/101" });
    expect(rows[2]).toMatchObject({ name: "Sara Khan", rollNo: "23/CS/045" });
    expect(rows[3]).toMatchObject({ name: null, email: "meher.gill@example.com" });
  });

  it("splits several names on one line, but not a name with its roll number", () => {
    const { rows } = parseFreeText(
      ["Pooja Reddy, Vikram Singh; Isha Kapoor", "Aman Gupta, 2K25/CO/120"].join("\n"),
      opts,
    );
    expect(rows.map((r) => r.name)).toEqual(["Pooja Reddy", "Vikram Singh", "Isha Kapoor", "Aman Gupta"]);
    expect(rows.map((r) => r.key)).toEqual(["L1.1", "L1.2", "L1.3", "L2"]);
    expect(rows[3]?.rollNo).toBe("2K25/CO/120");
  });

  it("surfaces headings and junk as ignored lines with a reason, never silently", () => {
    const { rows, ignored } = parseFreeText(
      [
        "Attendance - GBM 14 Jan 2027",
        "S.No. Name Roll No. Email",
        "Arjun Nair",
        "Total: 58",
        "-----",
        "Neel Joshi - A",
        "this is a sentence that is far too long to be a name",
        "Attendance: 2nd year meet",
      ].join("\n"),
      opts,
    );
    expect(rows.map((r) => r.name)).toEqual(["Arjun Nair"]);
    expect(ignored.map((i) => i.line)).toEqual([1, 2, 4, 5, 6, 7, 8]);
    expect(ignored.find((i) => i.line === 6)?.reason).toBe("Marked absent in the list");
    expect(ignored.every((i) => i.reason.length > 0)).toBe(true);
  });

  it("keeps names that contain month words", () => {
    const { rows, ignored } = parseFreeText(
      "Mayank Sharma\nJunaid Khan\nAugustine Paul - 3 March 2027\nMarch 3 Session",
      opts,
    );
    expect(rows.map((r) => r.name)).toEqual(["Mayank Sharma", "Junaid Khan", "Augustine Paul"]);
    expect(ignored[0]).toMatchObject({ line: 4, reason: "Looks like a heading" });
  });

  it("reads tab-separated spreadsheet pastes column by column", () => {
    const { rows, ignored } = parseFreeText(
      ["Name\tRoll No\tEmail", "Arjun Nair\t2K26/CO/101\tarjun@example.com", "Sara Khan\t\tP"].join("\n"),
      opts,
    );
    expect(ignored).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Arjun Nair", rollNo: "2K26/CO/101", email: "arjun@example.com" });
    expect(rows[1]).toMatchObject({ name: "Sara Khan" });
  });

  it("warns instead of crashing when the roll-number setting is an invalid regex", () => {
    const res = parseFreeText("Arjun Nair 2K22/CO/101", { rollNoPattern: "([" });
    expect(res.warnings[0]).toMatch(/roll-number pattern/);
    expect(res.rows[0]?.rollNo).toBeNull();
  });
});

describe("durations and the Meet report parser [Open D7]", () => {
  it("reads common duration formats", () => {
    expect(findDuration("Arjun 45 min")).toBe(45);
    expect(findDuration("1h 5m")).toBe(65);
    expect(findDuration("1 hr 20 mins")).toBe(80);
    expect(findDuration("10:02:15  11:01:40  00:59:25")).toBe(59);
    expect(findDuration("joined 10:02 AM left 11:01 AM")).toBe(59);
    expect(findDuration("Arjun Nair")).toBeNull();
  });

  it("parses report-shaped text, drops headers and clock times, and flags itself as best-effort", () => {
    const text = [
      "Meeting code: abc-defg-hij",
      "Name\tFirst seen\tLast seen\tDuration",
      "Arjun Nair\t6:31 PM\t7:58 PM\t1h 27m",
      "sara khan (Guest)\t6:40 PM\t6:52 PM\t12 min",
      "Page 1 of 1",
    ].join("\n");
    const res = parseMeetReport(text, opts);
    expect(res.warnings[0]).toMatch(/best-effort/);
    expect(res.rows.map((r) => [r.name, r.durationMinutes])).toEqual([
      ["Arjun Nair", 87],
      ["sara khan", 12],
    ]);
    expect(res.ignored.map((i) => i.line)).toEqual([1, 2, 5]);
  });
});

describe("pasted reports", () => {
  it("spots a pasted Meet report by its durations, not a plain list", () => {
    expect(looksLikeReport("Arjun Nair 55 min\nSara Khan 25 min\nMeher Gill 8 min")).toBe(true);
    expect(looksLikeReport("Name\tDuration\nArjun Nair\t00:52:10\nSara Khan\t00:12:40")).toBe(true);
    expect(looksLikeReport("1. Arjun Nair\n2. Sara Khan\n5 Meher Gill\nDev Khanna 2K24/CO/101")).toBe(false);
    expect(looksLikeReport("Arjun Nair 55 min")).toBe(false);
  });

  it("reads names and durations, with its own note", () => {
    const res = parsePastedReport("Arjun Nair 55 min\nSara Khan (Guest) 25 min", opts);
    expect(res.rows.map((r) => [r.name, r.durationMinutes])).toEqual([
      ["Arjun Nair", 55],
      ["Sara Khan", 25],
    ]);
    expect(res.warnings).toEqual(["This looks like a Meet attendance report, so durations were read too."]);
  });
});

describe("past attendance CSV (docs/modules/02 §6)", () => {
  it("reads quoted fields with commas and newlines", () => {
    expect(readCsv('a,"b, c","d ""e"""\n1,2,3').map((r) => r.cells)).toEqual([
      ["a", "b, c", 'd "e"'],
      ["1", "2", "3"],
    ]);
  });

  it("accepts the common date formats and rejects impossible dates", () => {
    expect(parseCsvDate("2026-09-12")).toBe("2026-09-12");
    expect(parseCsvDate("12/09/2026")).toBe("2026-09-12");
    expect(parseCsvDate("12 Sep 2026")).toBe("2026-09-12");
    expect(parseCsvDate("31/02/2026")).toBeNull();
  });

  it("parses rows, skips the header, and explains bad rows", () => {
    const res = parseAttendanceCsv(
      [
        "meet title,date,type,member email or roll no,status",
        "GBM #4,2026-09-12,gbm,arjun.nair@example.com,present",
        "GBM #4,2026-09-12,gbm,2K24/CO/112,A",
        "Socials,2026-09-20,Mixer,sara@example.com,yes",
        "Broken,not-a-date,gbm,x@example.com,present",
        "Short,2026-09-12",
      ].join("\n"),
      { ...opts, meetTypes: DEFAULT_SETTINGS.meetTypes.map((t) => t.key) },
    );
    expect(res.rows).toHaveLength(3);
    expect(res.rows[0]).toMatchObject({
      meetTitle: "GBM #4",
      meetDate: "2026-09-12",
      meetType: "gbm",
      email: "arjun.nair@example.com",
      status: "present",
    });
    expect(res.rows[1]).toMatchObject({ rollNo: "2K24/CO/112", status: "absent" });
    expect(res.rows[2]).toMatchObject({ meetType: "other" });
    expect(res.warnings[0]).toMatch(/Mixer/);
    expect(res.ignored.map((i) => i.reason)).toEqual([
      "Couldn't read the date (use YYYY-MM-DD)",
      "Needs 5 columns: title, date, type, email or roll no, status",
    ]);
  });
});
