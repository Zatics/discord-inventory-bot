import 'dotenv/config';
import { getSheets } from './src/sheets.js';

const sheets = await getSheets();
const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID;
const auditName = process.env.INVENTORY_AUDIT_SHEET_NAME || 'Inventory Audit';

const metadata = await sheets.spreadsheets.get({ spreadsheetId });
const sheet = metadata.data.sheets?.find((entry) => entry.properties?.title === auditName);
if (!sheet) {
  console.log(JSON.stringify({ exists: false, auditName }));
  process.exit(0);
}

const response = await sheets.spreadsheets.values.get({
  spreadsheetId,
  range: `'${auditName.replace(/'/g, "''")}'!A1:L5`,
});

console.log(JSON.stringify({ exists: true, auditName, rows: response.data.values ?? [] }, null, 2));
