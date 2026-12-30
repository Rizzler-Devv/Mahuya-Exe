# FCA Integration and Safe Operation

Both `facebook-api-mcp` and `nexus-fca` are installed, but only one provider owns authentication and MQTT per process.

- Default provider: `FCA_PROVIDER=mcp`.
- Explicit alternative: `FCA_PROVIDER=nexus`.
- Do not run two deployments or bot processes against the same Facebook account/session.
- Provider switching is an operator action; the application does not silently fall back between providers.
- Failed login or expired/checkpointed session errors stop the child with exit code `78`. The dashboard will not automatically relaunch it. Review the account status and logs before a deliberate manual restart.
- Nexus session lock is a local/shared-volume process guard only. It cannot prevent Facebook restrictions.
- No user-agent rotation, proxy rotation, artificial activity shaping, or detection-evasion settings are enabled by this integration.

## Render
Build command: `npm install`  
Start command: `npm start`

Keep credentials and session files private and out of Git. If Facebook has suspended or checkpointed the account, resolve that with Facebook first; do not keep retrying login.

## Credits
Facebook API: MCP (FCA) by Tas33n  
Nexus-FCA integration: Nexus-FCA  
Original Credits: Al Amin / Nexus-FCA
