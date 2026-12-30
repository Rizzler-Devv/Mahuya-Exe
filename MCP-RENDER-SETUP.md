# GOAT-BOT-UPDATED — Facebook API MCP setup

This build vendors the exact `facebook-api-mcp` source ZIP supplied for this task (version `3.5.0-rc.3`) under `vendor/facebook-api-mcp`. The bot imports it as a Node.js library; it does **not** start the standalone MCP stdio server.

## Architecture

- Facebook API engine: `facebook-api-mcp` by Tas33n.
- Original lineage/credits: Al Amin / Nexus-016 (Nexus-FCA), facebook-chat-api lineage, and listed FCA contributors; see `vendor/facebook-api-mcp/ATTRIBUTION.md`.
- GOAT-BOT owns account selection, session checkpoint writes, and refresh scheduling.
- The provider is configured with `cookieRefreshIntervalMs: 0`; no provider-owned appState path is configured.
- Session snapshots are accepted only when `c_user` matches `api.getCurrentUserID()` and are atomically written to the selected account file.

## Render

Recommended: deploy on Render as a Docker Web Service using the included Dockerfile (Node 22 + native build libraries for `canvas`/`sqlite3`). The container starts with `npm start` and listens on Render's `PORT`. If using the native Node runtime instead, use Node 22, build command `npm install`, and start command `npm start`; native image/database dependencies may need system libraries. If the host restarts or redeploys, attach a Render persistent disk (for example mount path `/var/data`) and set `BOT_DATA_DIR=/var/data`. The bot and dashboard then read/write `account.txt`, `account2.txt`, and `active_account.json` there. Render disk creation/mounting is a dashboard action; this archive cannot create it automatically.

The stale source lockfile was from a different dependency graph and was removed; `npm install` will resolve the project manifest and the bundled local MCP package on Render. Do not use `npm ci` until a fresh lockfile has been generated and committed. Keep Node.js on the declared 22.x runtime.

Set private values as Render environment variables as needed:

- `MONGODB_URI`
- `FACEBOOK_ACCESS_TOKEN` (optional; native access-token login; otherwise use `account.txt` / `account2.txt` AppState)
- `FACEBOOK_TOKEN_USER_ID` (optional identity hint for token login)
- `FACEBOOK_SESSION_REFRESH_INTERVAL_MS` (optional; default 1800000)
- `BOT_HEARTBEAT_INTERVAL_MS` (optional; default 20000)
- `BOT_HEARTBEAT_TIMEOUT_MS` (optional; default 120000)
- `BOT_MQTT_DISCONNECT_TIMEOUT_MS` (optional; default 480000; process recovery fallback after sustained MQTT disconnect)
- `DASHBOARD_PASSWORD`
- `GMAIL_ACCOUNT`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_API_KEY` (only if Gmail notification features are used)
- `RECAPTCHA_SITE_KEY`, `RECAPTCHA_SECRET_KEY` (only if the dashboard verification flow needs them)
- `UPTIME_VERIFY_TOKEN` (only if uptime socket is enabled)

The distributed `config.json` contains the complete bot configuration structure and safe defaults. Private values (MongoDB URI, Gmail OAuth secrets, reCAPTCHA secret, dashboard password, uptime token, and Facebook login credentials) are intentionally blank and must be supplied through Render Environment Variables. Provide a valid Facebook AppState in `account.txt`/`account2.txt` on a persistent disk, or configure `FACEBOOK_ACCESS_TOKEN`. Without one of those Facebook login sources, the bot cannot authenticate. Never commit Facebook cookies, account files, `.env`, or live credentials to a public repository.

## Login modes

1. Cookie/AppState: leave `FACEBOOK_ACCESS_TOKEN` empty and place the private cookie array in `account.txt` (or `account2.txt`).
2. Access Token: set `FACEBOOK_ACCESS_TOKEN` in Render. The provider exchanges it for cookies and GOAT-BOT checkpoints the resulting cookies to the selected account file.

The native Facebook token exchange is not a guarantee that a token is eligible or that Facebook will accept the resulting web session. No live login was performed during this offline build.
