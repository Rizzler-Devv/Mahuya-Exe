"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
function nowIso() { return new Date().toISOString(); }
function readJsonSafe(file) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { return null; } }
function pidAlive(pid) { if (!Number.isInteger(Number(pid)) || Number(pid) <= 0) return false; try { process.kill(Number(pid), 0); return true; } catch (error) { return error && error.code === "EPERM"; } }
class SingleSessionGuard {
  constructor(options = {}) {
    const baseDir = options.dataDir || process.env.NEXUS_DATA_DIR || process.env.RENDER_DATA_DIR || process.cwd();
    this.lockPath = options.lockPath || process.env.NEXUS_SESSION_LOCK_PATH || path.join(baseDir, "nexus-session.lock");
    this.ttlMs = Number(options.ttlMs || process.env.NEXUS_SESSION_TTL_MS || 180000);
    this.heartbeatMs = Number(options.heartbeatMs || 30000);
    this.sessionId = options.sessionId || `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    this._hbTimer = null; this._acquired = false; this._exitHooksInstalled = false;
  }
  _isLive(lock) {
    if (!lock || !lock.pid || !lock.host) return false;
    if (lock.host === os.hostname()) return pidAlive(Number(lock.pid));
    const updated = Date.parse(lock.updatedAt || "");
    return Number.isFinite(updated) && Date.now() - updated <= this.ttlMs;
  }
  acquire() {
    fs.mkdirSync(path.dirname(this.lockPath), { recursive: true });
    const payload = { pid: process.pid, host: os.hostname(), sessionId: this.sessionId, startedAt: nowIso(), updatedAt: nowIso() };
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const fd = fs.openSync(this.lockPath, "wx", 0o600);
        try { fs.writeFileSync(fd, JSON.stringify(payload, null, 2)); } finally { fs.closeSync(fd); }
        this._acquired = true; this._startHeartbeat(); this._installExitHooks(); return true;
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
        const existing = readJsonSafe(this.lockPath);
        if (this._isLive(existing)) {
          const active = new Error(`Another Nexus-FCA process owns the session lock (${existing.host}:${existing.pid}).`);
          active.code = "NEXUS_MULTIPLE_SESSIONS"; throw active;
        }
        try { fs.unlinkSync(this.lockPath); } catch (_) {}
      }
    }
    const error = new Error("Could not acquire Nexus-FCA session lock after stale-lock cleanup.");
    error.code = "NEXUS_LOCK_ACQUIRE_FAILED"; throw error;
  }
  _startHeartbeat() {
    this._clearHeartbeat();
    this._hbTimer = setInterval(() => {
      if (!this._acquired) return;
      const current = readJsonSafe(this.lockPath);
      if (!current || current.sessionId !== this.sessionId) { this._acquired = false; this._clearHeartbeat(); return; }
      current.updatedAt = nowIso();
      try { fs.writeFileSync(this.lockPath, JSON.stringify(current, null, 2), { mode: 0o600 }); } catch (_) {}
    }, this.heartbeatMs);
    this._hbTimer.unref?.();
  }
  _clearHeartbeat() { if (this._hbTimer) { clearInterval(this._hbTimer); this._hbTimer = null; } }
  _installExitHooks() {
    if (this._exitHooksInstalled) return; this._exitHooksInstalled = true;
    const release = () => this.release();
    process.once("SIGINT", release); process.once("SIGTERM", release); process.once("exit", release);
  }
  release() {
    this._clearHeartbeat(); if (!this._acquired) return; this._acquired = false;
    const current = readJsonSafe(this.lockPath);
    if (current && current.sessionId === this.sessionId) { try { fs.unlinkSync(this.lockPath); } catch (_) {} }
  }
}
module.exports = { SingleSessionGuard };
