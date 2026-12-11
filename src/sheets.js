import { google } from 'googleapis';
import { existsSync } from 'node:fs';
import { categories, normalizeCategoryName } from './categories.js';

const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID;

function getAuth() {
  if (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY) {
    return new google.auth.GoogleAuth({
      credentials: {
        client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
        private_key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      },
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
  }

  const applicationCredentials = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (applicationCredentials && existsSync(applicationCredentials)) {
    return new google.auth.GoogleAuth({
      keyFile: applicationCredentials,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
  }

  throw new Error('Set GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY in Render, or GOOGLE_APPLICATION_CREDENTIALS for local use');
}

export async function getSheets() {
  const auth = getAuth();
  return google.sheets({ version: 'v4', auth });
}

export async function resolveSheetName() {
  if (process.env.GOOGLE_SHEET_NAME) return process.env.GOOGLE_SHEET_NAME;
  const sheets = await getSheets();
  const metadata = await sheets.spreadsheets.get({ spreadsheetId });
  const first = metadata.data.sheets?.[0];
  if (!first?.properties?.title) throw new Error('Could not find a sheet tab');
  return first.properties.title;
}

function columnLetters(index) {
  let result = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    result = String.fromCharCode(65 + ((n - 1) % 26)) + result;
  }
  return result;
}

export async function readInventory() {
  const sheets = await getSheets();
  const sheetName = await resolveSheetName();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${sheetName.replace(/'/g, "''")}'`,
    valueRenderOption: 'UNFORMATTED_VALUE',
  });
  const rows = response.data.values ?? [];

  const formulaResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${sheetName.replace(/'/g, "''")}'`,
    valueRenderOption: 'FORMULA',
  });
  const formulaRows = formulaResponse.data.values ?? [];

  if (!rows.length) return { sheetName, headers: [], items: [] };

  const items = [];
  const reservedStartRow = 118;
  const reservedEndRow = 150;
  const reservedItemColumn = 1;
  const reservedQuantityColumn = 3;
  for (let headerRow = 0; headerRow < rows.length; headerRow++) {
    const header = rows[headerRow] ?? [];

    for (let itemIndex = 0; itemIndex < header.length; itemIndex++) {
      if (!/^item(s)?$/i.test(String(header[itemIndex] ?? '').trim())) continue;

      let quantityIndex = -1;
      for (let index = itemIndex + 1; index < header.length; index++) {
        const title = String(header[index] ?? '').trim();
        if (/^qty$/i.test(title) || /^quantity$/i.test(title)) {
          quantityIndex = index;
          break;
        }
        if (/^item(s)?$/i.test(title)) break;
      }
      if (quantityIndex < 0) continue;

      for (let index = headerRow + 1; index < reservedStartRow - 1 && index < rows.length; index++) {
        const row = rows[index] ?? [];
        const formulaRow = formulaRows[index] ?? [];
        const metadata = parseItemFormula(formulaRow[itemIndex]);
        const name = metadata?.name || String(row[itemIndex] ?? '').trim();
        if (!name || /^item(s)?$/i.test(name)) continue;

        let itemQuantityIndex = quantityIndex;
        if (metadata?.quantityOffset !== undefined && Number.isSafeInteger(metadata.quantityOffset)) {
          itemQuantityIndex = itemIndex + metadata.quantityOffset;
        }
        const quantity = Number(String(row[itemQuantityIndex] ?? '').replace(/,/g, '').trim()) || 0;
        items.push({
          rowNumber: index + 1,
          quantityIndex: itemQuantityIndex,
          name,
          quantity,
          categories: metadata?.categories ?? [],
          tableWidth: metadata?.tableWidth ?? null,
        });
      }
    }
  }

  for (let index = reservedStartRow - 1; index < Math.min(reservedEndRow, rows.length); index++) {
    const row = rows[index] ?? [];
    const formulaRow = formulaRows[index] ?? [];
    const metadata = parseItemFormula(formulaRow[reservedItemColumn]);
    const name = metadata?.name || String(row[reservedItemColumn] ?? '').trim();
    if (!name || /^item(s)?$/i.test(name)) continue;

    let itemQuantityIndex = reservedQuantityColumn;
    if (metadata?.quantityOffset !== undefined && Number.isSafeInteger(metadata.quantityOffset)) {
      itemQuantityIndex = reservedItemColumn + metadata.quantityOffset;
    }
    const quantity = Number(String(row[itemQuantityIndex] ?? '').replace(/,/g, '').trim()) || 0;
    items.push({
      rowNumber: index + 1,
      quantityIndex: itemQuantityIndex,
      name,
      quantity,
      categories: metadata?.categories ?? [],
      tableWidth: metadata?.tableWidth ?? null,
    });
  }

  if (!items.length) throw new Error('No item tables with Item and Qty headers were found');

  const seen = new Set();
  const uniqueItems = items.filter((item) => {
    const key = `${item.rowNumber}:${item.quantityIndex}:${item.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return { sheetName, headers: [], items: uniqueItems };
}

export async function setQuantity(rowNumber, quantityIndex, quantity) {
  const sheets = await getSheets();
  const inventory = await readInventory();
  const column = columnLetters(quantityIndex);
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${inventory.sheetName.replace(/'/g, "''")}'!${column}${rowNumber}`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [[quantity]] },
  });
}

export async function appendAuditLog(entry) {
  const sheets = await getSheets();
  const metadata = await sheets.spreadsheets.get({ spreadsheetId });
  const auditName = process.env.INVENTORY_AUDIT_SHEET_NAME || 'Inventory Audit';
  const exists = metadata.data.sheets?.some((sheet) => sheet.properties?.title === auditName);

  if (!exists) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{ addSheet: { properties: { title: auditName } } }],
      },
    });
  }

  const headerResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${auditName.replace(/'/g, "''")}'!A1:L1`,
  });
  if (!(headerResponse.data.values?.[0]?.length)) {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${auditName.replace(/'/g, "''")}'!A1:L1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [[
          'Timestamp', 'Discord User ID', 'Discord Username', 'Action', 'Material / Item',
          'Amount Changed', 'Quantity Before', 'Quantity After', 'Guild ID', 'Channel ID', 'Result', 'Category',
        ]],
      },
    });
  }

  if (headerResponse.data.values?.[0]?.[11] !== 'Category') {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${auditName.replace(/'/g, "''")}'!L1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [['Category']] },
    });
  }

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `'${auditName.replace(/'/g, "''")}'!A:L`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: {
      values: [[
        entry.timestamp,
        entry.userId,
        entry.username,
        entry.action,
        entry.item,
        entry.amount,
        entry.quantityBefore,
        entry.quantityAfter,
        entry.guildId,
        entry.channelId,
        entry.message,
        entry.categories || '',
      ]],
    },
  });
}

export async function addNewInventoryItem(name, quantity) {
  const cleanName = String(name).trim();
  if (!cleanName) throw new Error('Item name cannot be empty');
  if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > 1_000_000_000) {
    throw new Error('Quantity must be a whole number from 0 to 1,000,000,000');
  }

  const sheets = await getSheets();
  const sheetName = await resolveSheetName();
  const range = `'${sheetName.replace(/'/g, "''")}'!B118:E150`;
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range,
  });
  const rows = response.data.values ?? [];
  const formulaResponse = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range,
    valueRenderOption: 'FORMULA',
  });
  const formulaRows = formulaResponse.data.values ?? [];

  for (let offset = 0; offset <= 32; offset++) {
    const row = rows[offset] ?? [];
    const formulaMetadata = parseItemFormula(formulaRows[offset]?.[0]);
    const existingName = formulaMetadata?.name || String(row[0] ?? '').trim();
    if (existingName && existingName.toLowerCase() === cleanName.toLowerCase()) {
      throw new Error(`“${cleanName}” already exists in the inventory`);
    }
  }

  let targetRow = null;
  for (let offset = 0; offset <= 32; offset++) {
    const row = rows[offset] ?? [];
    if (!String(row[0] ?? '').trim()) {
      targetRow = 118 + offset;
      break;
    }
  }
  if (!targetRow) throw new Error('The B118:E150 new-item area is full');

  const matchingCategories = categories
    .filter((category) => category.names.some((entry) => normalizeCategoryName(entry) === normalizeCategoryName(cleanName)))
    .map((category) => category.name);
  const categoryText = matchingCategories.length ? matchingCategories.join(',') : 'New Things';
  const escapedName = cleanName.replace(/"/g, '""');
  const formula = `=LET(item,"${escapedName}",category,"${categoryText}",qty_offset,2,category_range,"B:E",item)`;

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${sheetName.replace(/'/g, "''")}'!B${targetRow}:E${targetRow}`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [[formula, '', quantity, '']] },
  });

  return {
    name: cleanName,
    quantity,
    rowNumber: targetRow,
    categories: matchingCategories.length ? matchingCategories : ['New Things'],
  };
}

function parseItemFormula(formula) {
  const text = String(formula ?? '').trim();
  if (!text.startsWith('=')) return null;
  const isLetMetadata = /\bLET\s*\(/i.test(text) && /\b(?:item|category|qty_offset|amount_col_offset|category_range|range|span|table_width)\s*,/i.test(text);
  const isPipeMetadata = /\|category=/i.test(text);
  if (!isLetMetadata && !isPipeMetadata) return null;

  const metadata = {};
  const assignments = /\b(item|category|categories|qty_offset|amount_col_offset|category_range|range|span|table_width)\s*,\s*(?:"([^"]*)"|(-?\d+(?:\.\d)?))/gi;
  let match;
  while ((match = assignments.exec(text))) {
    const key = match[1].toLowerCase();
    const value = match[2] !== undefined ? match[2] : match[3];
    if (key === 'categories') metadata.categories = value;
    else if (key === 'category') metadata.category = value;
    else if (key === 'item') metadata.name = value;
    else if (key === 'qty_offset' || key === 'amount_col_offset') metadata.quantityOffset = Number(value);
    else if (key === 'category_range' || key === 'range') metadata.range = value;
    else if (key === 'span' || key === 'table_width') metadata.tableWidth = Number(value);
  }

  const pipeMatch = text.match(/item[^;]*?\|category=([^|;&]+)(?:\|qty_offset=(\d+))?(?:\|range=([^|;&"]+))?/i);
  if (pipeMatch) {
    metadata.category = pipeMatch[1];
    if (pipeMatch[2]) metadata.quantityOffset = Number(pipeMatch[2]);
    if (pipeMatch[3]) metadata.range = pipeMatch[3];
  }

  if (!metadata.name) {
    const pipeName = text.match(/"([^"]+)\|category=/i);
    if (pipeName) metadata.name = pipeName[1];
  }

  if (metadata.category) {
    metadata.categories = String(metadata.category).split(',').map((value) => value.trim()).filter(Boolean);
  }

  if (metadata.range) {
    const letters = metadata.range.match(/^([A-Z]+):([A-Z]+)$/i);
    if (letters) {
      const start = letters[1].toUpperCase();
      const end = letters[2].toUpperCase();
      const letterToIndex = (lettersText) => {
        let index = 0;
        for (const letter of lettersText) index = index * 26 + letter.charCodeAt(0) - 64;
        return index;
      };
      metadata.tableWidth = letterToIndex(end) - letterToIndex(start) + 1;
    }
  }

  return metadata.name || metadata.categories?.length || metadata.quantityOffset !== undefined || metadata.range ? metadata : null;
}
