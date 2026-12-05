const { execFile } = require("child_process");
const fs = require("fs/promises");
const path = require("path");
const env = require("../config/env.config");
const { HttpError } = require("../utils/httpError");

// Only these fixed messages cross the process boundary. Never retain raw errors.
const engineFailure = (stderr) => {
  if (stderr.includes("file too large"))
    return new HttpError(413, "File is too large to process");
  if (
    stderr.includes("invalid file format") ||
    stderr.includes("could not read or parse")
  ) {
    return new HttpError(400, "Not a valid .veil file");
  }
  if (
    stderr.includes("authentication failed") ||
    stderr.includes("decryption failed")
  ) {
    return new HttpError(401, "Wrong password or corrupted file");
  }
  if (stderr.includes("input file name is not valid"))
    return new HttpError(400, "That file name is not supported");
  return new HttpError(500, "Something went wrong during processing");
};

const run = (operation) => async (inputFilename, password, cwd, job) => {
  if (job.signal.aborted) throw new HttpError(400, "Request cancelled");
  const release = job.hold();
  await new Promise((resolve, reject) => {
    let child;
    try {
      child = execFile(
        env.VEILCRYPT_BINARY_PATH,
        [operation, inputFilename, "--password-stdin"],
        {
          cwd,
          timeout: 30000,
          killSignal: "SIGKILL",
          maxBuffer: 8192,
          signal: job.signal,
        },
        (error, _stdout, stderr) =>
          error ? reject(engineFailure(stderr || "")) : resolve(),
      );
    } catch {
      release();
      reject(new HttpError(500, "Something went wrong during processing"));
      return;
    }
    // Abort callbacks can precede process exit. Keep its directory until close.
    child.once("close", release);
    child.stdin.on("error", () => {}); // Process completion determines the safe error response.
    const bytes = Buffer.from(password, "utf8");
    child.stdin.end(bytes, () => bytes.fill(0));
  });
  if (job.signal.aborted) throw new HttpError(400, "Request cancelled");
  const outputs = (await fs.readdir(cwd)).filter(
    (name) => name !== inputFilename,
  );
  if (outputs.length !== 1)
    throw new HttpError(500, "Could not retrieve processed file");
  const output = path.join(cwd, outputs[0]);
  const stat = await fs.lstat(output);
  if (!stat.isFile() || stat.isSymbolicLink())
    throw new HttpError(500, "Could not retrieve processed file");
  return output;
};

module.exports = { encryptFile: run("encrypt"), decryptFile: run("decrypt") };
