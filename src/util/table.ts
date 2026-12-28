export function renderTable(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): string {
  const normalized = rows.map((row) =>
    headers.map((_, i) => String(row[i] ?? "")),
  );
  const widths = headers.map((header, i) =>
    Math.max(header.length, ...normalized.map((row) => row[i]?.length ?? 0), 0),
  );
  const line = (cols: string[]) =>
    cols.map((col, i) => col.padEnd(widths[i] ?? col.length)).join("  ");
  const divider = widths.map((w) => "-".repeat(w)).join("  ");
  return [line(headers), divider, ...normalized.map(line)].join("\n");
}

export function jsonText(value: unknown): string {
  return JSON.stringify(value, null, 2);
}
