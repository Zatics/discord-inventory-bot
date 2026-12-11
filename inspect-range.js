import 'dotenv/config';
import { google } from 'googleapis';

const auth = new google.auth.GoogleAuth({
  keyFile: process.env.GOOGLE_APPLICATION_CREDENTIALS,
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const sheets = google.sheets({ version: 'v4', auth });
const sheet = process.env.GOOGLE_SHEET_NAME;
const range = `'${sheet.replace(/'/g, "''")}'!B118:E150`;
const result = await sheets.spreadsheets.values.get({
  spreadsheetId: process.env.GOOGLE_SPREADSHEET_ID,
  range,
});
console.log(JSON.stringify(result.data.values ?? [], null, 2));
