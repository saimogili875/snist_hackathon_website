const FORMULA_PREFIX_PATTERN = /^[=+\-@\t\r]/;

/**
 * Neutralize spreadsheet formula injection in CSV/Excel cell values.
 * Checks both raw first character and first non-whitespace character so padded
 * payloads like "  =CMD|..." are also escaped.
 */
export function neutralizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const raw =
    value instanceof Date
      ? value.toISOString()
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);

  if (FORMULA_PREFIX_PATTERN.test(raw) || FORMULA_PREFIX_PATTERN.test(raw.trimStart())) {
    return `'${raw}`;
  }
  return raw;
}

/**
 * RFC 4180 CSV field serializer with formula-injection escaping.
 */
export function escapeCsvCell(value: unknown): string {
  const safe = neutralizeSpreadsheetCell(value);
  if (safe.includes(",") || safe.includes('"') || safe.includes("\n") || safe.includes("\r")) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildSafeCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): string {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return lines.join("\r\n") + "\r\n";
}
