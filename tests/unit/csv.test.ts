import { describe, expect, it } from "vitest";
import { CsvError, MAX_IMPORT_ROWS, parseCsv, parseMemberCsv } from "@/features/admin/member-csv";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, commas and newlines inside quotes", () => {
    expect(parseCsv('a,"b, c","say ""hi""","line\nbreak"')).toEqual([
      ["a", "b, c", 'say "hi"', "line\nbreak"],
    ]);
  });

  it("accepts CRLF, a BOM and blank lines, and trims unquoted cells", () => {
    expect(parseCsv("\uFEFFname,email\r\n\r\n Asha , asha@example.com \r\n")).toEqual([
      ["name", "email"],
      ["Asha", "asha@example.com"],
    ]);
  });

  it("keeps a literal quote in the middle of a value, and spaces around a quoted value", () => {
    expect(parseCsv('5\'11",x\n "quoted" ,y')).toEqual([
      ["5'11\"", "x"],
      ["quoted", "y"],
    ]);
  });

  it("keeps empty trailing cells", () => {
    expect(parseCsv("a,b,\n,,")).toEqual([
      ["a", "b", ""],
      ["", "", ""],
    ]);
  });

  it("throws a friendly error for an unclosed quote", () => {
    expect(() => parseCsv('a,"never closes')).toThrow(CsvError);
  });
});

describe("parseMemberCsv", () => {
  const header = "name,email,alt_emails,grad_year,roll_no,phone,title";

  it("parses a valid row with normalised values", () => {
    const res = parseMemberCsv(
      `${header}\nAsha Verma,Asha@Example.com,"asha@dtu.example.com; ASHA@example.com",2029, 2k25/co/12 ,98765 43210,Co-head`,
    );
    expect(res.fileErrors).toEqual([]);
    expect(res.rows[0]).toMatchObject({
      line: 2,
      errors: [],
      data: {
        name: "Asha Verma",
        email: "asha@example.com",
        altEmails: ["asha@dtu.example.com"],
        gradYear: 2029,
        rollNo: "2K25/CO/12",
        phone: "+919876543210",
        title: "Co-head",
      },
    });
  });

  it("understands common header spellings and reports unknown columns", () => {
    const res = parseMemberCsv("Full Name,Primary Email,Graduation Year,Hostel\nA B,a@example.com,2030,H1");
    expect(res.fileErrors).toEqual([]);
    expect(res.ignoredColumns).toEqual(["Hostel"]);
    expect(res.rows[0]?.data?.gradYear).toBe(2030);
  });

  it("validates every row and says what's wrong", () => {
    const res = parseMemberCsv(`${header}\n,bad-email,also bad,19,,123,\nOk Person,ok@example.com,,2030,,,`);
    const [bad, ok] = res.rows;
    expect(bad?.data).toBeNull();
    expect(bad?.errors).toEqual([
      "Name is missing.",
      "“bad-email” isn't a valid email.",
      "Alternate email “also bad” isn't valid.",
      "Grad year “19” should be a year like 2029.",
      "Phone “123” should be 10 digits or start with a country code.",
    ]);
    expect(ok?.errors).toEqual([]);
  });

  it("never lets one file mention the same email or roll number twice", () => {
    const res = parseMemberCsv(
      `${header}\nA,a@example.com,,2030,2K26/CO/1,,\nB,b@example.com,A@example.com,2030,,,\nC,c@example.com,,2030,2k26/co/1,,`,
    );
    expect(res.rows[1]?.errors).toEqual(["a@example.com is also on line 2."]);
    expect(res.rows[2]?.errors).toEqual(["Roll number 2K26/CO/1 is also on line 2."]);
  });

  it("rejects files without the required header, empty files and oversized files", () => {
    expect(parseMemberCsv("").fileErrors[0]).toMatch(/empty/);
    expect(parseMemberCsv("name,phone\nA,1").fileErrors[0]).toMatch(/“email”, “grad_year”/);
    expect(parseMemberCsv(header).fileErrors[0]).toMatch(/no member rows/);
    const big = [
      header,
      ...Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `P${i},p${i}@example.com,,2030,,,`),
    ].join("\n");
    expect(parseMemberCsv(big).fileErrors[0]).toMatch(/at most 1000/);
    expect(parseMemberCsv('name,email,grad_year\n"oops').fileErrors[0]).toMatch(/never closes/);
  });
});
