import 'dotenv/config';
import { getSheets } from './src/sheets.js';
import { readInventory } from './src/sheets.js';

const sheets = await getSheets();
const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID;
const auditName = process.env.INVENTORY_AUDIT_SHEET_NAME || 'Inventory Audit';

await sheets.spreadsheets.values.update({
  spreadsheetId,
  range: `'${auditName.replace(/'/g, "''")}'!L1`,
  valueInputOption: 'USER_ENTERED',
  requestBody: { values: [['Category']] },
});

const inventory = await readInventory();
const response = await sheets.spreadsheets.values.get({
  spreadsheetId,
  range: `'${auditName.replace(/'/g, "''")}'!A2:L5000`,
});

const rows = response.data.values ?? [];
const updates = [];
for (let index = 0; index < rows.length; index++) {
  const row = rows[index];
  const itemName = String(row[4] ?? '').trim();
  if (!itemName) continue;

  const matches = inventory.items.filter((item) =>
    item.name.toLowerCase() === itemName.toLowerCase()
  );
  const categoryNames = [...new Set(matches.flatMap((item) => item.categories || []))];
  updates.push({
    range: `'${auditName.replace(/'/g, "''")}'!L${index + 2}`,
    values: [[categoryNames.join(', ') || 'Uncategorized']],
  });
}

if (updates.length) {
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: 'USER_ENTERED',
      data: updates,
    },
  });
}

console.log(`Repaired Category header and backfilled ${updates.length} audit rows.`);
