export const fleetCsvColumns = [
  'vehicle_name',
  'plate_number',
  'vehicle_type',
  'mileage',
  'battery_age',
  'vehicle_age',
  'last_service_date',
  'insurance_expiry',
  'psv_expiry',
  'inspection_expiry',
  'driver_phone',
  'status',
] as const;

export type FleetCsvColumn = typeof fleetCsvColumns[number];
export type FleetCsvImportRow = Record<FleetCsvColumn, string>;

export type FleetCsvPreviewRow = {
  rowNumber: number;
  data: FleetCsvImportRow;
  errors: string[];
};

export type FleetCsvImportPayloadRow = FleetCsvImportRow & {
  rowNumber: number;
};

export type FleetCsvParseResult = {
  rows: FleetCsvPreviewRow[];
  missingColumns: string[];
};

const templateRows = [
  [
    'Toyota Hilux',
    'KDA234A',
    'truck',
    '5200',
    '18',
    '4',
    '2026-02-15',
    '2026-08-30',
    '2026-07-15',
    '2026-06-20',
    '+254712345678',
    'active',
  ],
  [
    'Toyota Fortuner',
    'KDC546Y',
    'suv',
    '0',
    '4',
    '0',
    '2026-05-01',
    '2026-12-31',
    '2026-11-30',
    '2026-10-15',
    '+254722000111',
    'active',
  ],
];

function createEmptyFleetCsvRow(): FleetCsvImportRow {
  return fleetCsvColumns.reduce((row, column) => {
    row[column] = '';
    return row;
  }, {} as FleetCsvImportRow);
}

function escapeCsvCell(value: string) {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function buildFleetCsvTemplate() {
  return [
    fleetCsvColumns.join(','),
    ...templateRows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\n');
}

function parseCsvText(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const nextCharacter = text[index + 1];

    if (quoted) {
      if (character === '"' && nextCharacter === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        value += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ',') {
      row.push(value);
      value = '';
    } else if (character === '\n') {
      row.push(value);
      rows.push(row);
      row = [];
      value = '';
    } else if (character !== '\r') {
      value += character;
    }
  }

  row.push(value);
  rows.push(row);

  return rows.filter((cells) => cells.some((cell) => cell.trim()));
}

function normalizeHeader(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, '_');
}

function normalizePlate(value: string) {
  return value.replace(/[^a-z0-9]/gi, '').toUpperCase();
}

function getNonNegativeNumberError(column: FleetCsvColumn, value: string) {
  const trimmed = value.trim();
  if (!trimmed) return `Missing ${column}`;

  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) return `Invalid number in ${column}: "${value}". Use 0 or a positive number.`;
  if (numberValue < 0) return `${column} cannot be negative. Use 0 or a positive number.`;

  return '';
}

function getIsoDateError(column: FleetCsvColumn, value: string, required = false) {
  const trimmed = value.trim();
  if (!trimmed) return required ? `Missing ${column}` : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `Invalid date in ${column}: "${value}". Use YYYY-MM-DD.`;

  const date = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== trimmed) {
    return `Invalid date in ${column}: "${value}". Use a real calendar date in YYYY-MM-DD format.`;
  }

  return '';
}

export function validateFleetCsvRow(row: FleetCsvImportRow) {
  const errors: string[] = [];
  const status = row.status.trim().toLowerCase();
  const numberErrors = [
    getNonNegativeNumberError('mileage', row.mileage),
    getNonNegativeNumberError('battery_age', row.battery_age),
    getNonNegativeNumberError('vehicle_age', row.vehicle_age),
  ].filter(Boolean);
  const dateErrors = [
    getIsoDateError('last_service_date', row.last_service_date, true),
    getIsoDateError('insurance_expiry', row.insurance_expiry, true),
    getIsoDateError('psv_expiry', row.psv_expiry, true),
    getIsoDateError('inspection_expiry', row.inspection_expiry, true),
  ].filter(Boolean);

  if (!row.vehicle_name.trim()) errors.push('Missing vehicle_name');
  if (!normalizePlate(row.plate_number)) errors.push('Missing plate_number');
  errors.push(...numberErrors, ...dateErrors);
  if (status && !['active', 'maintenance', 'inactive'].includes(status)) {
    errors.push(`Invalid status "${row.status}". Use active, maintenance, or inactive.`);
  }

  return errors;
}

export function addDuplicatePlateErrors(rows: FleetCsvPreviewRow[]) {
  const rowNumbersByPlate = rows.reduce((plateRows, row) => {
    const plate = normalizePlate(row.data.plate_number);
    if (plate) plateRows.set(plate, [...(plateRows.get(plate) || []), row.rowNumber]);
    return plateRows;
  }, new Map<string, number[]>());

  return rows.map((row) => {
    const plate = normalizePlate(row.data.plate_number);
    const duplicateRows = rowNumbersByPlate.get(plate) || [];
    if (!plate || duplicateRows.length <= 1) return row;
    return {
      ...row,
      errors: [
        ...row.errors,
        `Duplicate plate_number "${plate}" also appears on row(s): ${duplicateRows.filter((rowNumber) => rowNumber !== row.rowNumber).join(', ')}`,
      ],
    };
  });
}

export function parseFleetCsv(text: string): FleetCsvParseResult {
  const parsedRows = parseCsvText(text);
  const headers = (parsedRows[0] || []).map(normalizeHeader);
  const missingColumns = fleetCsvColumns.filter((column) => !headers.includes(column));

  const rows = parsedRows.slice(1).map((cells, rowIndex) => {
    const data = createEmptyFleetCsvRow();

    fleetCsvColumns.forEach((column) => {
      const columnIndex = headers.indexOf(column);
      data[column] = columnIndex >= 0 ? String(cells[columnIndex] || '').trim() : '';
    });

    return {
      rowNumber: rowIndex + 2,
      data,
      errors: validateFleetCsvRow(data),
    };
  });

  return {
    rows: addDuplicatePlateErrors(rows),
    missingColumns,
  };
}

export function getValidFleetCsvRows(rows: FleetCsvPreviewRow[]) {
  return rows
    .filter((row) => row.errors.length === 0)
    .map((row) => ({
      ...row.data,
      rowNumber: row.rowNumber,
    }));
}
