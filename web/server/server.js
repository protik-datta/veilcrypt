const fs = require("fs/promises");
const app = require("./app");
const env = require("./src/config/env.config");
const { sweepStaleTempDirs } = require("./src/utils/tempDir");

(async () => {
  await fs.mkdir(env.UPLOAD_ROOT, { recursive: true, mode: 0o700 });
  await fs.chmod(env.UPLOAD_ROOT, 0o700);
  await sweepStaleTempDirs(0);
  let sweeping = false;
  setInterval(async () => {
    if (sweeping) return;
    sweeping = true;
    try {
      await sweepStaleTempDirs(10 * 60 * 1000);
    } finally {
      sweeping = false;
    }
  }, 60 * 1000).unref();
  app.listen(env.PORT, () => console.log("SERVER_READY"));
})().catch((err) => {
  console.error("SERVER_START_FAILED", err.code, err.syscall, err.path, err.message);
  console.error("UPLOAD ROOT = ", env.UPLOAD_ROOT);
  process.exitCode = 1;
});
