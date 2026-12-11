import { read, utils, write } from 'xlsx';

const numberFormat = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 15 });
const collator = new Intl.Collator('th', { numeric: true, sensitivity: 'base' });

function readSheet(name, worksheet) {
  const rows = new Map();
  let firstColumn = Infinity;
  let lastColumn = 0;
  for (const [address, cell] of Object.entries(worksheet)) {
    if (address.startsWith('!') || cell.v == null || cell.v === '') continue;
    const { r, c } = utils.decode_cell(address);
    firstColumn = Math.min(firstColumn, c);
    lastColumn = Math.max(lastColumn, c);
    if (!rows.has(r)) rows.set(r, []);
    rows.get(r)[c] = cell.t === 'e' ? (cell.w ?? '#ERROR!') : cell.v;
  }
  if (rows.size === 0) return { name, headers: [], rows: [] };
  const rowNumbers = [...rows.keys()].sort((a, b) => a - b);
  const headerRow = rows.get(rowNumbers.shift());
  const columns = Array.from({ length: lastColumn - firstColumn + 1 }, (_, index) => firstColumn + index);
  return {
    name,
    headers: columns.map(column => display(headerRow[column]).trim() || `คอลัมน์ ${utils.encode_col(column)}`),
    rows: rowNumbers.map(index => ({ number: index + 1, values: rows.get(index).slice(firstColumn, lastColumn + 1) })),
  };
}

export function loadWorkbook(name, buffer) {
  const options = { cellDates: true };
  const data = name.toLowerCase().endsWith('.csv')
    ? new TextDecoder().decode(buffer)
    : buffer;
  const source = read(data, typeof data === 'string' ? { ...options, type: 'string', raw: true } : options);
  const sheets = source.SheetNames.map(sheetName => readSheet(sheetName, source.Sheets[sheetName]));
  if (!sheets.some(sheet => sheet.headers.length)) throw new Error('empty workbook');
  return { name, sheets };
}

export function display(value) {
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'number') return numberFormat.format(value);
  return String(value);
}

export function numeric(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value.trim())) {
    const number = Number(value.replaceAll(',', ''));
    return Number.isFinite(number) ? number : null;
  }
  return null;
}

export function cellText(value) {
  return typeof value === 'number' ? String(value) : display(value);
}

function isoDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && display(date) === text ? date : null;
}

export function dateKey(value) {
  if (value instanceof Date && Number.isFinite(value.getTime())) return display(value);
  if (typeof value === 'string' && isoDate(value)) return value;
  return '';
}

export function editedValue(text, previous) {
  if (text === cellText(previous)) return previous;
  if (text === '') return null;
  if (typeof previous === 'boolean' && /^(true|false)$/i.test(text)) return text.toLowerCase() === 'true';
  if (previous instanceof Date) return isoDate(text) ?? text;
  if (typeof previous === 'number' || (previous == null && /^[-+]?(?:0(?:\.|$)|[1-9])/.test(text))) {
    return numeric(text) ?? text;
  }
  return text;
}

export function visibleRows(rows, query, filters) {
  const search = query.trim().toLocaleLowerCase();
  if (!search && filters.size === 0) return rows;
  return rows.filter(row => {
    for (const [column, { selected, from, to }] of filters) {
      const value = row.values[column];
      if (selected && !selected.has(display(value))) return false;
      if (from || to) {
        const date = dateKey(value);
        if (!date || (from && date < from) || (to && date > to)) return false;
      }
    }
    return !search || row.values.some(value => display(value).toLocaleLowerCase().includes(search) || cellText(value).toLocaleLowerCase().includes(search));
  });
}

export function availableValues(rows, column) {
  return [...new Set(rows.map(row => display(row.values[column])))].sort(collator.compare);
}

export function chartGroups(rows, category, metric) {
  const totals = new Map();
  for (const row of rows) {
    const value = metric === -1 ? 1 : numeric(row.values[metric]);
    if (value == null) continue;
    const key = display(row.values[category]);
    totals.set(key, (totals.get(key) ?? 0) + value);
  }
  return [...totals].map(([label, value]) => ({ label: label || '(ว่าง)', value }));
}

function csvCell(value) {
  let text = cellText(value);
  if (typeof value === 'string' && /^\s*[=+\-@]|^[\t\r\n]/.test(text) && numeric(text) == null) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function exportRows(sheet, rows, format) {
  const data = [sheet.headers, ...rows.map(row => row.values)];
  if (format === 'csv') {
    const lines = data.map(row => sheet.headers.map((_, index) => csvCell(row[index])).join(','));
    return new Blob(['\uFEFF', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  }
  const workbook = utils.book_new();
  const name = sheet.name.replace(/[\\/?*\[\]:]/g, '_').slice(0, 31) || 'Sheet1';
  utils.book_append_sheet(workbook, utils.aoa_to_sheet(data, { cellDates: true, dateNF: 'yyyy-mm-dd' }), name);
  return new Blob([write(workbook, { bookType: 'xlsx', type: 'array', compression: true })], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
