const fs = require("fs");
const app = require("./app");
const env = require("./src/config/env.config");
const { sweepStaleTempDirs } = require("./src/utils/tempDir");

if (!fs.existsSync(env.UPLOAD_ROOT)) {
  fs.mkdirSync(env.UPLOAD_ROOT, { recursive: true });
}

// Nothing is in flight at startup, so remove every leftover request folder.
const removedAtBoot = sweepStaleTempDirs(0);
if (removedAtBoot > 0)
  console.log(`Removed ${removedAtBoot} stale temp folder(s)`);

// Safety net: delete anything older than an hour (cleanup normally happens per request).
setInterval(() => sweepStaleTempDirs(60 * 60 * 1000), 10 * 60 * 1000).unref();

app.listen(env.PORT, () => {
  console.log(`Server is running on port ${env.PORT}`);
  console.log(`Using C engine binary at: ${env.VEILCRYPT_BINARY_PATH}`);
});
