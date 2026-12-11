import { getSheets } from './sheets.js';

const TAB = 'Inventory Permissions';

export async function getPermissionConfig(guildId) {
  const sheets = await getSheets();
  const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID;

  try {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: { requests: [{ addSheet: { properties: { title: TAB } } }] },
    });
  } catch {}

  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${TAB}'!A1:E500`,
  });
  const rows = response.data.values ?? [];

  if (!rows.length) {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${TAB}'!A1:E1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [['Guild ID','Role ID','Access','Blocked Category IDs','Updated At']] },
    });
  }

  return (rows.slice(1) || []).filter((row) => String(row[0] ?? '') === String(guildId)).map((row) => ({
    guildId: String(row[0] ?? ''),
    roleId: String(row[1] ?? ''),
    access: String(row[2] ?? 'restricted').toLowerCase(),
    blockedCategoryIds: String(row[3] ?? '').split(',').map((value) => value.trim()).filter(Boolean),
  }));
}

export async function setRolePermission(guildId, roleId, access, blockedCategoryIds) {
  const sheets = await getSheets();
  const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID;
  const config = await getPermissionConfig(guildId);
  const existingIndex = config.findIndex((entry) => entry.roleId === String(roleId));

  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${TAB}'!A1:E500`,
  });
  const rows = response.data.values ?? [];
  let rowIndex = -1;

  for (let index = 1; index < rows.length; index++) {
    if (String(rows[index]?.[0] ?? '') === String(guildId) && String(rows[index]?.[1] ?? '') === String(roleId)) {
      rowIndex = index + 1;
      break;
    }
  }

  const record = [[
    String(guildId), String(roleId), access,
    blockedCategoryIds.join(','),
    new Date().toISOString(),
  ]];

  if (rowIndex > 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${TAB}'!A${rowIndex}:E${rowIndex}`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: record },
    });
  } else {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: `'${TAB}'!A:E`,
      valueInputOption: 'USER_ENTERED',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: record },
    });
  }

  return existingIndex >= 0 ? 'updated' : 'created';
}

export async function removeRolePermission(guildId, roleId) {
  const sheets = await getSheets();
  const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID;
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${TAB}'!A1:E500`,
  });
  const rows = response.data.values ?? [];
  const index = rows.findIndex((row, rowIndex) =>
    rowIndex > 0 && String(row[0] ?? '') === String(guildId) && String(row[1] ?? '') === String(roleId)
  );
  if (index < 0) return false;

  const metadata = await sheets.spreadsheets.get({ spreadsheetId });
  const sheet = metadata.data.sheets?.find((entry) => entry.properties?.title === TAB);
  const sheetId = sheet?.properties?.sheetId;
  if (sheetId === undefined) return false;

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: index, endIndex: index + 1 } } }] },
  });
  return true;
}
