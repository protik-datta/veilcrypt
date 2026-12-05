const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { pipeline } = require("stream/promises");
const multer = require("multer");
const { createTempDir, removeTempDir } = require("../utils/tempDir");
const { acquireJobSlot } = require("../utils/jobGate");
const { HttpError } = require("../utils/httpError");
const env = require("../config/env.config");

// Admission includes upload and download, so waiting uploads cannot exhaust disk.
const tempScope = async (req, res, next) => {
  const releaseSlot = acquireJobSlot();
  try {
    req.tempDir = await createTempDir();
  } catch {
    releaseSlot();
    throw new HttpError(500, "Could not prepare processing");
  }
  const abort = new AbortController();
  let pending = 0;
  let closed = false;
  let cleaning = false;
  const clean = async () => {
    if (!closed || pending || cleaning) return;
    cleaning = true;
    await removeTempDir(req.tempDir);
    releaseSlot();
  };
  const close = () => {
    clearTimeout(deadline);
    closed = true;
    abort.abort();
    void clean();
  };
  // An absolute deadline covers upload, child processing, and slow downloads.
  // Socket inactivity timeouts alone can be kept alive by trickling bytes.
  const deadline = setTimeout(() => {
    close();
    res.destroy();
    req.destroy();
  }, env.JOB_TIMEOUT_MS);
  deadline.unref();
  req.job = {
    signal: abort.signal,
    hold() {
      pending++;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        pending--;
        void clean();
      };
    },
  };
  req.once("aborted", close);
  req.once("error", close);
  res.once("finish", close);
  res.once("close", close);
  res.once("error", close);
  if (req.aborted || res.destroyed) return close();
  next();
};

const safeUploadName = (original) => {
  let name = path
    .basename(String(original || "").replace(/\\/g, "/"))
    .replace(/[\x00-\x1f\x7f]/g, "_")
    .trim();
  if (!name || name === "." || name === "..") name = "file";
  const ext = path.extname(name).slice(0, 20);
  let base = path.basename(name, ext);
  while (Buffer.byteLength(base + ext) > 200 && base.length > 1) {
    base = Array.from(base).slice(0, -1).join("");
  }
  return base + ext;
};

// A small disk-storage adapter gives writes explicit permissions and cancellation.
const storage = (kind) => ({
  _handleFile(req, file, cb) {
    const release = req.job.hold();
    const filename =
      kind === "decrypt"
        ? `${crypto.randomUUID()}.veil`
        : safeUploadName(file.originalname);
    const destination = req.tempDir;
    const filePath = path.join(destination, filename);
    const output = fs.createWriteStream(filePath, { flags: "wx", mode: 0o600 });
    pipeline(file.stream, output, { signal: req.job.signal })
      .then(
        () =>
          cb(null, {
            destination,
            filename,
            path: filePath,
            size: output.bytesWritten,
          }),
        () => cb(new HttpError(400, "Invalid upload")),
      )
      .finally(release);
  },
  _removeFile(_req, file, cb) {
    fs.rm(file.path, { force: true }, cb);
  },
});

const makeUpload = (kind) =>
  multer({
    defParamCharset: "utf8",
    storage: storage(kind),
    fileFilter: (_req, file, cb) => {
      const isVeil =
        path.extname(file.originalname || "").toLowerCase() === ".veil";
      if (kind === "decrypt" && !isVeil)
        return cb(new HttpError(400, "Please upload a .veil file"));
      if (kind === "encrypt" && isVeil)
        return cb(new HttpError(400, "This file is already a .veil file"));
      cb(null, true);
    },
    limits: {
      // VLT1's two-byte length permits historical path metadata up to 65535 bytes.
      fileSize:
        env.MAX_FILE_SIZE_MB * 1024 * 1024 +
        (kind === "decrypt" ? 48 + 2 + 65535 : 0),
      files: 1,
      fields: 2,
      fieldSize: 4096,
      parts: 4,
    },
  }).single("file");

module.exports = {
  tempScope,
  uploadForEncrypt: makeUpload("encrypt"),
  uploadForDecrypt: makeUpload("decrypt"),
};
