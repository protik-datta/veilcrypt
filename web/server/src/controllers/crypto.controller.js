const path = require("path");
const { encryptFile, decryptFile } = require("../services/veilcrypt.service");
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

  delete req.body.password;
  const outputPath = await operation(
    file.filename,
    password,
    req.tempDir,
    req.job,
  );
  if (res.destroyed || req.job.signal.aborted) return;
  res.set("Cache-Control", "private, no-store");
  // The service returns one verified regular file from this request's directory.
  // Dotfiles such as .env are valid outputs, not paths into the application.
  res.download(
    outputPath,
    path.basename(outputPath),
    { dotfiles: "allow" },
    (err) => {
      if (!err || res.destroyed) return;
      if (res.headersSent) return res.destroy();
      res.status(500).json({ error: "Could not send processed file" });
    },
  );
};

module.exports = {
  handleEncrypt: run(encryptFile),
  handleDecrypt: run(decryptFile),
};
