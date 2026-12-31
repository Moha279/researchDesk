// CSV for "Download CSV" buttons: opens in Excel and Google Sheets.

/**
 * One CSV text from rows of cells. Text starting with = + - @ gets a leading ' so a spreadsheet
 * shows it instead of running it as a formula; such cells, and cells with , " or line breaks, are quoted.
 */
export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null): string => {
    if (v === null) return '';
    if (typeof v === 'number') return String(v);
    const formula = /^[=+\-@\t\r]/.test(v);
    const text = formula ? `'${v}` : v;
    return formula || /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
