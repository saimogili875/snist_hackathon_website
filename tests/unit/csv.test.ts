import { describe, expect, it } from "vitest";
import { buildSafeCsv, escapeCsvCell, neutralizeSpreadsheetCell } from "@/lib/csv";

describe("CSV / Excel formula-injection escaping", () => {
  it.each([
    ["=CMD|'/C calc'!A0", "'=CMD|'/C calc'!A0"],
    ["+1+1", "'+1+1"],
    ["-2+3", "'-2+3"],
    ["@SUM(1+1)", "'@SUM(1+1)"],
    ["\t=1+1", "'\t=1+1"],
    ["\r=1+1", "'\r=1+1"],
    ["  =HYPERLINK(\"http://evil\")", "'  =HYPERLINK(\"http://evil\")"],
  ])("prefixes dangerous value %j", (input, expected) => {
    expect(neutralizeSpreadsheetCell(input)).toBe(expected);
  });

  it("leaves normal strings untouched", () => {
    expect(neutralizeSpreadsheetCell("NS27-HK-0001")).toBe("NS27-HK-0001");
    expect(neutralizeSpreadsheetCell("Team Root Builders")).toBe("Team Root Builders");
    expect(neutralizeSpreadsheetCell(null)).toBe("");
  });

  it("properly quotes commas, quotes, and newlines in RFC 4180 CSV", () => {
    expect(escapeCsvCell('Hello, "World"')).toBe('"Hello, ""World"""');
    const csv = buildSafeCsv(["Team Name", "Formula"], [["Alpha, Beta", "=1+1"]]);
    expect(csv).toBe('Team Name,Formula\r\n"Alpha, Beta",\'=1+1\r\n');
  });
});
