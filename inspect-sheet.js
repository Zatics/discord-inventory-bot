import 'dotenv/config';
import { google } from 'googleapis';

const auth = new google.auth.GoogleAuth({
  keyFile: process.env.GOOGLE_APPLICATION_CREDENTIALS,
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const sheets = google.sheets({ version: 'v4', auth });
const name = process.env.GOOGLE_SHEET_NAME;
const response = await sheets.spreadsheets.values.get({
  spreadsheetId: process.env.GOOGLE_SPREADSHEET_ID,
  range: `'${name.replace(/'/g, "''")}'`,
});
console.log(JSON.stringify((response.data.values ?? []).slice(0, 30), null, 2));
