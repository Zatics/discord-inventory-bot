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
  const values = row.map((value) => String(value).trim()).filter(Boolean);
  if (!values.length) continue;
  if (/raw|limestone|mats|item/i.test(values.join(' '))) {
    console.log(`${index + 1}: ${JSON.stringify(row)}`);
  }
}
