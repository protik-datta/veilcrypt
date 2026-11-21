const path = require("path");
const { encryptFile, decryptFile } = require("../services/veilcrypt.service");
const { acquireJobSlot } = require("../utils/jobGate");
const { HttpError } = require("../utils/httpError");

// The C engine reads at most 1024 bytes of password and rejects NUL bytes,
// so reject them here instead of letting a long password be silently cut.
const MAX_PASSWORD_BYTES = 1024;

const validate = (req) => {
  const file = req.file;
  const password = req.body?.password;

  if (!file) throw new HttpError(400, "No file uploaded");
  if (typeof password !== "string" || password.trim().length === 0) {
    throw new HttpError(400, "Password is required");
  }
  if (
    Buffer.byteLength(password) > MAX_PASSWORD_BYTES ||
    password.includes("\0")
  ) {
    throw new HttpError(
      400,
      "Password is too long or contains invalid characters",
    );
  }
  return { file, password };
};

const run = (operation) => async (req, res) => {
  const { file, password } = validate(req);

  const release = acquireJobSlot(); // throws 503 when the server is busy
  let outputPath;
  try {
    outputPath = await operation(file.filename, password, req.tempDir);
  } finally {
    release();
  }

  // The temp folder is deleted by tempScope when this response closes.
  res.download(outputPath, path.basename(outputPath), (err) => {
    if (err) console.error("Error sending file:", err.message);
  });
};

module.exports = {
  handleEncrypt: run(encryptFile),
  handleDecrypt: run(decryptFile),
};
