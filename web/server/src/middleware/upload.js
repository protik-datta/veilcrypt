const path = require("path");
const multer = require("multer");
const { createTempDir, removeTempDir } = require("../utils/tempDir");
const { HttpError } = require("../utils/httpError");
const env = require("../config/env.config");

// Creates this request's private temp folder and guarantees it is deleted when
// the response ends for ANY reason (success, error, client disconnect, multer
// rejection). Must run before multer.
const tempScope = (req, res, next) => {
  req.tempDir = createTempDir();
  res.on("close", () => removeTempDir(req.tempDir));
  next();
};

// Keeps the name a plain, short file name the C engine will accept.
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

const hasVeilExtension = (name) => path.extname(name).toLowerCase() === ".veil";

const makeUpload = (kind) =>
  multer({
    defParamCharset: "utf8", // browsers send file names as UTF-8 (multer defaults to latin1)
    storage: multer.diskStorage({
      destination: (req, _file, cb) => cb(null, req.tempDir),
      filename: (_req, file, cb) =>
        // Decrypt output name comes from the .veil header, so the upload name is irrelevant.
        cb(
          null,
          kind === "decrypt"
            ? "upload.veil"
            : safeUploadName(file.originalname),
        ),
    }),
    fileFilter: (_req, file, cb) => {
      const isVeil = hasVeilExtension(file.originalname || "");
      if (kind === "decrypt" && !isVeil) {
        return cb(new HttpError(400, "Please upload a .veil file"));
      }
      if (kind === "encrypt" && isVeil) {
        return cb(new HttpError(400, "This file is already a .veil file"));
      }
      cb(null, true);
    },
    limits: {
      fileSize: env.MAX_FILE_SIZE_MB * 1024 * 1024,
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
