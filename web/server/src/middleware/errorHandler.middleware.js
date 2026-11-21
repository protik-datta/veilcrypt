const multer = require("multer");

// Messages printed by the C engine -> HTTP responses.
const ENGINE_ERRORS = [
  {
    match: "invalid file format",
    status: 400,
    error: "Not a valid .veil file",
  },
  { match: "bad magic bytes", status: 400, error: "Not a valid .veil file" },
  {
    match: "could not read or parse",
    status: 400,
    error: "Not a valid .veil file",
  },
  {
    match: "authentication failed",
    status: 401,
    error: "Wrong password or corrupted file",
  },
  {
    match: "decryption failed",
    status: 401,
    error: "Wrong password or corrupted file",
  },
  {
    match: "password cannot be empty",
    status: 400,
    error: "Password cannot be empty",
  },
  {
    match: "could not read input file",
    status: 400,
    error: "Could not process the uploaded file",
  },
  {
    match: "input file name is not valid",
    status: 400,
    error: "That file name is not supported",
  },
  {
    match: "file too large",
    status: 413,
    error: "File is too large to process",
  },
];

const errorHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "File is too large" });
    }
    return res.status(400).json({ error: "Invalid upload" });
  }

  if (err.status && err.status < 500) {
    return res.status(err.status).json({ error: err.message });
  }

  if (err.status === 503) {
    if (err.retryAfter) res.set("Retry-After", String(err.retryAfter));
    return res.status(503).json({ error: err.message });
  }

  const message = String(err.message || "");
  const rule = ENGINE_ERRORS.find((r) => message.includes(r.match));
  if (rule) return res.status(rule.status).json({ error: rule.error });

  console.error("Unhandled error:", message);
  res.status(500).json({ error: "Something went wrong during processing" });
};

module.exports = { errorHandler };
