import 'dotenv/config';
import { getSheets, resolveSheetName } from './src/sheets.js';
import { categories, normalizeCategoryName } from './src/categories.js';

const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID;
const dryRun = process.argv.includes('--dry-run');

function columnLetters(index) {
  let result = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    result = String.fromCharCode(65 + ((n - 1) % 26)) + result;
  }
  return result;
}

function escapeFormulaText(value) {
  return String(value).replace(/"/g, '""');
}

const sheets = await getSheets();
const sheetName = await resolveSheetName();
const response = await sheets.spreadsheets.values.get({
  spreadsheetId,
  range: `'${sheetName.replace(/'/g, "''")}'`,
  valueRenderOption: 'UNFORMATTED_VALUE',
});
const rows = response.data.values ?? [];

const updates = [];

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

    const startColumn = itemIndex;
    let endColumn = header.length - 1;
    for (let index = itemIndex + 1; index < header.length; index++) {
      if (/^item(s)?$/i.test(String(header[index] ?? '').trim())) {
        endColumn = index - 1;
        break;
      }
    }

    for (let rowIndex = headerRow + 1; rowIndex < rows.length && rowIndex < 117; rowIndex++) {
      const name = String(rows[rowIndex]?.[itemIndex] ?? '').trim();
      if (!name || /^=/.test(name) || /^item(s)?$/i.test(name)) continue;

      const normalizedName = normalizeCategoryName(name);
      const matchingCategories = categories
        .filter((category) => category.names.some((entry) => normalizeCategoryName(entry) === normalizedName))
        .map((category) => category.name);

      if (!matchingCategories.length) continue;

      const categoryText = matchingCategories.join(',');
      const quantityOffset = quantityIndex - itemIndex;
      const range = `${columnLetters(startColumn)}:${columnLetters(endColumn)}`;
      const formula = `=LET(item,"${escapeFormulaText(name)}",category,"${escapeFormulaText(categoryText)}",qty_offset,${quantityOffset},category_range,"${range}",item)`;

      updates.push({
        range: `'${sheetName.replace(/'/g, "''")}'!${columnLetters(itemIndex)}${rowIndex + 1}`,
        values: [[formula]],
      });
    }
  }
}

for (let rowIndex = 117; rowIndex < Math.min(rows.length, 150); rowIndex++) {
  const row = rows[rowIndex] ?? [];
  for (let itemIndex = 0; itemIndex < row.length; itemIndex++) {
    const name = String(row[itemIndex] ?? '').trim();
    if (!name || /^item(s)?$/i.test(name)) continue;

    const normalizedName = normalizeCategoryName(name);
    const matchingCategories = categories
      .filter((category) => category.names.some((entry) => normalizeCategoryName(entry) === normalizedName))
      .map((category) => category.name);

    if (!matchingCategories.length) continue;

    const quantityIndex = itemIndex + 2;
    const quantityHeader = String(rows[117]?.[quantityIndex] ?? '').trim();
    const categoryText = matchingCategories.join(',');
    const range = `${columnLetters(itemIndex)}:${columnLetters(itemIndex + 6)}`;
    const formula = `=LET(item,"${escapeFormulaText(name)}",category,"${escapeFormulaText(categoryText)}",qty_offset,2,category_range,"${range}",item)`;

    const key = `${rowIndex + 1}:${itemIndex}`;
    const duplicate = updates.some((update) => update.range.endsWith(`${columnLetters(itemIndex)}${rowIndex + 1}`));
    if (!duplicate) {
      updates.push({
        range: `'${sheetName.replace(/'/g, "''")}'!${columnLetters(itemIndex)}${rowIndex + 1}`,
        values: [[formula]],
      });
    }
  }
}

if (!updates.length) {
  console.log('No matching items found to categorize.');
  process.exit(0);
}

if (dryRun) {
  console.log('Dry run: the following updates would be made:');
  console.table(updates.map((update) => ({ range: update.range, formula: update.values[0][0] })));
} else {
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: 'USER_ENTERED',
      data: updates,
    },
  });

  console.log(`Categorized ${updates.length} item cells with formulas.`);
}
