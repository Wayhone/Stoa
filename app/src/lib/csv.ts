/**
 * Deterministic RFC 4180 CSV parser & exact cent/decimal math helpers.
 */

export function parseCsv(content: string): { headers: string[]; rows: Record<string, string>[] } {
  const clean = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  const records: string[][] = [];
  let currentField = "";
  let currentRow: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < clean.length && clean[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField);
      currentField = "";
    } else if (ch === "\n") {
      currentRow.push(currentField);
      records.push(currentRow);
      currentField = "";
      currentRow = [];
    } else if (ch === "\r") {
      // Ignore CR in CRLF or standalone CR
      if (i + 1 < clean.length && clean[i + 1] === "\n") {
        continue;
      }
      currentRow.push(currentField);
      records.push(currentRow);
      currentField = "";
      currentRow = [];
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    records.push(currentRow);
  }

  // Filter trailing completely empty line if any
  const nonEmptyRecords = records.filter(
    (r, idx) => !(idx === records.length - 1 && r.length === 1 && r[0] === "")
  );

  if (nonEmptyRecords.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = nonEmptyRecords[0].map((h) => h.trim());
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < nonEmptyRecords.length; i++) {
    const rawRow = nonEmptyRecords[i];
    if (rawRow.length === 1 && rawRow[0].trim() === "") continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = rawRow[c] ?? "";
    }
    rows.push(obj);
  }

  return { headers, rows };
}

export function parseOptionalNumber(val: string | undefined): number | null {
  if (val === undefined || val.trim() === "") return null;
  const num = Number(val);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid numeric value: "${val}"`);
  }
  return num;
}

export function normalizeDecimalString(val: string | undefined): string {
  if (!val || val.trim() === "") return "";
  const trimmed = val.trim();
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return trimmed;
  if (Object.is(num, -0) || num === 0) return "0";
  if (!trimmed.includes(".")) return String(num);
  return trimmed.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
}

export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

export function fromCents(cents: number): number {
  const val = cents / 100;
  return Object.is(val, -0) ? 0 : val;
}

export function round2(val: number): number {
  const res = Math.round((val + Number.EPSILON) * 100) / 100;
  return Object.is(res, -0) ? 0 : res;
}

export function expandMonthRange(startMonth: string, endMonth: string): string[] {
  const startMatch = /^(\d{4})-(\d{2})$/.exec(startMonth);
  const endMatch = /^(\d{4})-(\d{2})$/.exec(endMonth);
  if (!startMatch || !endMatch) return [];

  let year = Number(startMatch[1]);
  let month = Number(startMatch[2]);
  const endYear = Number(endMatch[1]);
  const endM = Number(endMatch[2]);

  const months: string[] = [];
  let guard = 0;
  while ((year < endYear || (year === endYear && month <= endM)) && guard < 240) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    month++;
    if (month > 12) {
      month = 1;
      year++;
    }
    guard++;
  }
  return months;
}
