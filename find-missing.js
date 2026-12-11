import 'dotenv/config';
import { getSheets, resolveSheetName } from './src/sheets.js';

const sheets = await getSheets();
const sheetName = await resolveSheetName();
const result = await sheets.spreadsheets.values.get({
  spreadsheetId: process.env.GOOGLE_SPREADSHEET_ID,
  range: `'${sheetName.replace(/'/g, "''")}'`,
  valueRenderOption: 'UNFORMATTED_VALUE',
});

for (const [index, row] of (result.data.values ?? []).entries()) {
  const text = row.map((value) => String(value).trim()).filter(Boolean).join(' ');
  if (/Metal Panel|Mulderite|Hydraulic Cutter|Halloween Buckets|Christmas Gifts|Christmas Lights|Easter Eggs|Mule/i.test(text)) {
    console.log(`${index + 1}: ${JSON.stringify(row)}`);
  }
}
