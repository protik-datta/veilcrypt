const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../../.env"), quiet: true });

const integer = (name, fallback, min, max) => {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`Invalid configuration: ${name}`);
  }
  return value;
};

module.exports = {
  PORT: integer("PORT", 5005, 0, 65535),
  VEILCRYPT_BINARY_PATH: path.resolve(
    process.env.VEILCRYPT_BINARY_PATH ||
      path.resolve(__dirname, "../../../../veilcrypt-engine/build/veilcrypt"),
  ),
  UPLOAD_ROOT: path.resolve(
    process.env.UPLOAD_ROOT || path.resolve(__dirname, "../../uploads"),
  ),
  MAX_FILE_SIZE_MB: integer("MAX_FILE_SIZE_MB", 100, 1, 1024),
  RATE_LIMIT_MAX: integer("RATE_LIMIT_MAX", 40, 1, 100000),
  RATE_LIMIT_WINDOW_MIN: integer("RATE_LIMIT_WINDOW_MIN", 15, 1, 1440),
  MAX_CONCURRENT_JOBS: integer("MAX_CONCURRENT_JOBS", 2, 1, 32),
  JOB_TIMEOUT_MS: integer("JOB_TIMEOUT_MS", 180000, 1000, 3600000),
  TRUST_PROXY: integer("TRUST_PROXY", 0, 0, 10),
};
