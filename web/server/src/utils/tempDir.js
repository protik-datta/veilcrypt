const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const env = require("../config/env.config");

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const createTempDir = () => {
  const dirName = crypto.randomUUID();
  const fullPath = path.join(env.UPLOAD_ROOT, dirName);
  fs.mkdirSync(fullPath, { recursive: true });
  return fullPath;
};

// Safe to call more than once
const removeTempDir = (dirPath) => {
  if (!dirPath) return;
  fs.rm(dirPath, { recursive: true, force: true }, (err) => {
    if (err)
      console.error(`Failed to clean up temp dir ${dirPath}:`, err.message);
  });
};

// Removes leftover per-request folders (crash, restart, killed connection).
// Only touches UUID-named folders, so a wrong UPLOAD_ROOT can't delete other data.
const sweepStaleTempDirs = (maxAgeMs) => {
  let entries;
  try {
    entries = fs.readdirSync(env.UPLOAD_ROOT, { withFileTypes: true });
  } catch {
    return 0;
  }

  let removed = 0;
  const now = Date.now();
  for (const entry of entries) {
    if (!entry.isDirectory() || !UUID_RE.test(entry.name)) continue;
    const full = path.join(env.UPLOAD_ROOT, entry.name);
    try {
      if (now - fs.statSync(full).mtimeMs >= maxAgeMs) {
        fs.rmSync(full, { recursive: true, force: true });
        removed++;
      }
    } catch {
      /* folder vanished between readdir and stat: fine */
    }
  }
  return removed;
};

module.exports = { createTempDir, removeTempDir, sweepStaleTempDirs };
