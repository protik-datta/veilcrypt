const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const env = require("../config/env.config");

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const activeDirs = new Set();

const createTempDir = async () => {
  const fullPath = path.join(env.UPLOAD_ROOT, crypto.randomUUID());
  await fs.mkdir(fullPath, { mode: 0o700 });
  activeDirs.add(fullPath);
  return fullPath;
};

const removeTempDir = async (dirPath) => {
  if (!dirPath) return;
  try {
    await fs.rm(dirPath, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 50,
    });
  } catch {
    console.error("TEMP_CLEANUP_FAILED");
  } finally {
    activeDirs.delete(dirPath);
  }
};

const sweepStaleTempDirs = async (maxAgeMs) => {
  let entries;
  try {
    entries = await fs.readdir(env.UPLOAD_ROOT, { withFileTypes: true });
  } catch {
    return 0;
  }
  let removed = 0;
  for (const entry of entries) {
    if (!entry.isDirectory() || !UUID_RE.test(entry.name)) continue;
    const full = path.join(env.UPLOAD_ROOT, entry.name);
    if (activeDirs.has(full)) continue;
    try {
      const stat = await fs.lstat(full);
      if (!stat.isSymbolicLink() && Date.now() - stat.mtimeMs >= maxAgeMs) {
        await fs.rm(full, { recursive: true, force: true });
        removed++;
      }
    } catch {
      // Missing entries are normal when request cleanup wins the race.
    }
  }
  return removed;
};

module.exports = { createTempDir, removeTempDir, sweepStaleTempDirs };
