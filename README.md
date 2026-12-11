# Discord + Google Sheets Inventory

This bot reads a Google Sheet and lets authorized Discord users add or remove stock without opening Sheets.

## 1. Sheet format

The first sheet/tab is used unless `GOOGLE_SHEET_NAME` is set. Required headers:

- `Item` or `Name`
- `Quantity`, `Qty`, or `Stock`

Optional:

- `Updated At`, `Updated`, or `Last Updated` — automatically timestamped

## 2. Google credentials

1. Open Google Cloud Console → APIs & Services → Enable APIs.
2. Enable **Google Sheets API**.
3. Create a Service Account and generate a JSON key.
4. Share the Google Sheet with the service-account email as **Editor**.
5. Copy the email and private key into `.env`.

## 3. Discord setup

1. Create an application at https://discord.com/developers/applications
2. Add a bot and copy its token.
3. Enable `applications.commands` and install the bot with the `bot` and `applications.commands` scopes.
4. Grant the bot permission to view/send in the inventory channel.
5. Copy the application ID, server/guild ID, authorized role ID, and channel ID into `.env`.

Configured values:

- Inventory channel: `1579468964524720240`
- Authorized role: `1579468812854493315`
- Sheet ID: `1HYGfGWXp9OYqqbYqNjT6lpP9uu7sf_5Qr_KoDWNLp6o`

## 4. Run

```powershell
Copy-Item .env.example .env
npm install
npm run deploy
npm start
```

Enter `/inventory` in the configured channel. Use the dropdown, then choose Add amount or Remove amount.

## 5. Render deployment

Deploy this repository to Render as a **Background Worker** (or Blueprint using `render.yaml`). Use Node.js 20.

Set these environment variables in Render:

- `DISCORD_TOKEN`
- `DISCORD_CLIENT_ID`
- `DISCORD_GUILD_ID`
- `INVENTORY_CHANNEL_ID`
- `AUTHORIZED_ROLE_ID` or `AUTHORIZED_ROLE_IDS`
- `CONFIG_ROLE_ID` or `CONFIG_ROLE_IDS`
- `GOOGLE_SPREADSHEET_ID`
- `GOOGLE_SHEET_NAME=Inventory`
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_PRIVATE_KEY`

Render build command:

```sh
npm install
```

Render start command:

```sh
npm run render-start
```

The private key must be entered as an environment variable exactly as a PEM key, including the header and footer. Do not upload `.env`, credentials JSON files, or secrets to GitHub.

### Prevent Render free-plan sleeping

Render web services need regular HTTP traffic to stay awake. After deployment, configure UptimeRobot or Better Stack to send a `GET` request every 5 minutes to:

```text
https://YOUR-SERVICE-NAME.onrender.com/health
```

The endpoint returns bot readiness and uptime as JSON. Configure the Render service URL there after deployment.

## Security

Never commit `.env` or the Google JSON key. The bot prevents removals from reducing stock below zero.
